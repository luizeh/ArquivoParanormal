import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center animate-fade-up">
      <p className="eyebrow">404</p>
      <h1 className="font-display text-2xl font-bold">Nada encontrado aqui</h1>
      <p className="max-w-sm text-sm text-muted">A página não existe ou você não tem acesso a ela.</p>
      <Link href="/campanhas" className="btn-secondary mt-2">
        Voltar para as campanhas
      </Link>
    </main>
  );
}
