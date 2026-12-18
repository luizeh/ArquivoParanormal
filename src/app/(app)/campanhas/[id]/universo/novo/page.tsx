import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/server/campaigns";
import { requireUser } from "@/server/session";
import { createLoreAction } from "../actions";
import { LoreForm } from "../lore-form";

export default async function NewLorePage({ params, searchParams }: PageProps<"/campanhas/[id]/universo/novo">) {
  const { id } = await params;
  const { categoria } = await searchParams;
  const user = await requireUser();
  if (requireMember(user.id, id).role !== "master") notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/campanhas/${id}/universo`} className="text-xs text-faint hover:text-muted">
        ← Universo
      </Link>
      <h2 className="font-display text-xl font-bold">Novo registro</h2>
      <p className="text-sm text-muted">A imagem pode ser adicionada depois de salvar.</p>
      <LoreForm action={createLoreAction.bind(null, id)} defaultCategory={typeof categoria === "string" ? categoria : undefined} />
    </div>
  );
}
