import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { get, newId, now, run } from "./db";
import { AppError, invalid } from "./errors";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export type User = { id: string; email: string; name: string; created_at: string };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, keyB64] = stored.split("$");
  if (algo !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const key = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(key, expected);
}

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(60),
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(200),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(200),
});

export async function registerUser(input: z.input<typeof registerSchema>): Promise<User> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues[0].message);
  const { name, email, password } = parsed.data;
  if (get("SELECT 1 FROM users WHERE email = ?", email)) throw new AppError("Já existe uma conta com este e-mail.", "conflict");
  const user: User = { id: newId(), email, name, created_at: now() };
  run(
    "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    user.id,
    email,
    name,
    await hashPassword(password),
    user.created_at,
  );
  return user;
}

// Limite simples de tentativas de login por e-mail (proteção contra força bruta).
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60 * 1000;

export async function authenticate(emailRaw: string, password: string): Promise<User> {
  const email = emailRaw.trim().toLowerCase();
  const a = attempts.get(email);
  if (a && a.until > Date.now() && a.count >= MAX_ATTEMPTS)
    throw invalid("Muitas tentativas. Aguarde alguns minutos e tente novamente.");

  const row = get<User & { password_hash: string }>("SELECT * FROM users WHERE email = ?", email);
  // Executa o hash mesmo sem usuário para não revelar quais e-mails existem pelo tempo de resposta.
  const ok = row ? await verifyPassword(password, row.password_hash) : (await hashPassword(password), false);
  if (!row || !ok) {
    const cur = a && a.until > Date.now() ? a : { count: 0, until: Date.now() + WINDOW_MS };
    attempts.set(email, { count: cur.count + 1, until: cur.until });
    throw invalid("E-mail ou senha incorretos.");
  }
  attempts.delete(email);
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}

export function getUserByEmail(email: string): User | undefined {
  return get<User>("SELECT id, email, name, created_at FROM users WHERE email = ?", email.trim().toLowerCase());
}

// ---------------------------------------------------------------------------
// Sessões (token aleatório no cookie; só o hash vai para o banco)
// ---------------------------------------------------------------------------

export const SESSION_DAYS = 30;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function createSession(userId: string): { token: string; expires: Date } {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  run("DELETE FROM sessions WHERE expires_at < ?", now());
  run("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)", hashToken(token), userId, expires.toISOString(), now());
  return { token, expires };
}

export function userFromSession(token: string | undefined): User | null {
  if (!token) return null;
  const row = get<User & { expires_at: string }>(
    `SELECT u.id, u.email, u.name, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    hashToken(token),
  );
  if (!row || row.expires_at < now()) return null;
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}

export function deleteSession(token: string) {
  run("DELETE FROM sessions WHERE token_hash = ?", hashToken(token));
}
