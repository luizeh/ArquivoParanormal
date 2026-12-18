import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { AppError, type ActionResult } from "./errors";
import { createSession, deleteSession, userFromSession, type User } from "./users";

const COOKIE = "arquivo_session";

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const store = await cookies();
  return userFromSession(store.get(COOKIE)?.value);
});

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  return user;
}

export async function startSession(userId: string) {
  const { token, expires } = createSession(userId);
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    expires,
  });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) deleteSession(token);
  store.delete(COOKIE);
}

/**
 * Executa uma Server Action com o usuário logado e converte erros esperados
 * em um resultado serializável. Erros inesperados são registrados e escondidos.
 */
export async function withUser<T>(fn: (user: User) => T | Promise<T>): Promise<ActionResult<T>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
  try {
    const data = await fn(user);
    return { ok: true, data } as ActionResult<T>;
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) return { ok: false, error: e.message, details: e.details };
    console.error(e);
    return { ok: false, error: "Algo deu errado. Tente novamente." };
  }
}
