import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="mb-1 font-display text-xl font-bold">Entrar</h1>
      <p className="mb-6 text-sm text-muted">Acesse suas campanhas e fichas.</p>
      <AuthForm mode="login" next={typeof next === "string" ? next : undefined} />
    </>
  );
}
