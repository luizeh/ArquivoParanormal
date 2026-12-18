import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function RegisterPage({ searchParams }: PageProps<"/cadastro">) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="mb-1 font-display text-xl font-bold">Criar conta</h1>
      <p className="mb-6 text-sm text-muted">Mestres e jogadores usam a mesma conta.</p>
      <AuthForm mode="register" next={typeof next === "string" ? next : undefined} />
    </>
  );
}
