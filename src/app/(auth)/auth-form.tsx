"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Callout, Field } from "@/components/ui";
import { loginAction, registerAction, type AuthState } from "./actions";

export function AuthForm({ mode, next }: { mode: "login" | "register"; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? loginAction : registerAction, {});
  const isLogin = mode === "login";
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && <Callout tone="danger">{state.error}</Callout>}
      {!isLogin && (
        <Field label="Seu nome" htmlFor="name">
          <input id="name" name="name" className="input" required minLength={2} maxLength={60} defaultValue={state.name} autoComplete="name" />
        </Field>
      )}
      <Field label="E-mail" htmlFor="email">
        <input id="email" name="email" type="email" className="input" required defaultValue={state.email} autoComplete="email" />
      </Field>
      <Field label="Senha" htmlFor="password" hint={!isLogin ? "Mínimo de 8 caracteres." : undefined}>
        <input id="password" name="password" type="password" className="input" required minLength={isLogin ? 1 : 8} autoComplete={isLogin ? "current-password" : "new-password"} />
      </Field>
      {!isLogin && (
        <Field label="Confirme a senha" htmlFor="confirm">
          <input id="confirm" name="confirm" type="password" className="input" required minLength={8} autoComplete="new-password" />
        </Field>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Aguarde..." : isLogin ? "Entrar" : "Criar conta"}
      </button>
      <p className="text-center text-sm text-muted">
        {isLogin ? "Ainda não tem conta? " : "Já tem conta? "}
        <Link href={(isLogin ? "/cadastro" : "/entrar") + suffix} className="font-medium text-ink underline-offset-4 hover:underline">
          {isLogin ? "Cadastre-se" : "Entrar"}
        </Link>
      </p>
    </form>
  );
}
