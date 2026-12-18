"use server";

import { redirect } from "next/navigation";
import { AppError } from "@/server/errors";
import { endSession, startSession } from "@/server/session";
import { authenticate, registerUser } from "@/server/users";

export type AuthState = { error?: string; email?: string; name?: string };

/** Só aceita redirecionamentos internos (evita open redirect). */
function safeNext(value: FormDataEntryValue | null): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/campanhas";
}

export async function loginAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "");
  try {
    const user = await authenticate(email, String(form.get("password") ?? ""));
    await startSession(user.id);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message, email };
    throw e;
  }
  redirect(safeNext(form.get("next")));
}

export async function registerAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "");
  const name = String(form.get("name") ?? "");
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) return { error: "As senhas não conferem.", email, name };
  try {
    const user = await registerUser({ name, email, password });
    await startSession(user.id);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message, email, name };
    throw e;
  }
  redirect(safeNext(form.get("next")));
}

export async function logoutAction() {
  await endSession();
  redirect("/entrar");
}
