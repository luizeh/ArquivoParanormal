import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader, formatDate } from "@/components/ui";
import { accessCharacter, characterHistory } from "@/server/characters";
import { AppError } from "@/server/errors";
import { requireUser } from "@/server/session";
import { ChangeList } from "../change-list";

export const metadata = { title: "Histórico da ficha" };

const KIND: Record<string, { label: string; tone: string }> = {
  created: { label: "Ficha criada", tone: "bg-faint" },
  submitted: { label: "Enviada para aprovação", tone: "bg-warning" },
  approved: { label: "Aprovada", tone: "bg-success" },
  changes_requested: { label: "Alterações solicitadas", tone: "bg-info" },
  rejected: { label: "Reprovada", tone: "bg-danger" },
  player_edit: { label: "Editada pelo jogador", tone: "bg-muted" },
  master_edit: { label: "Editada pelo mestre", tone: "bg-violet" },
  edited_after_approval: { label: "Alterada após aprovação", tone: "bg-violet" },
  transferred: { label: "Vínculo alterado", tone: "bg-cyan" },
  image: { label: "Imagem", tone: "bg-cyan" },
  imported: { label: "Importada do C.R.I.S.", tone: "bg-success" },
};

export default async function HistoryPage({ params }: PageProps<"/fichas/[id]/historico">) {
  const { id } = await params;
  const user = await requireUser();
  let character, events;
  try {
    character = accessCharacter(user.id, id).character;
    events = characterHistory(user.id, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/fichas/${id}`} className="text-xs text-faint hover:text-muted">
        ← {character.name || "Ficha"}
      </Link>
      <PageHeader title="Histórico de alterações" description="Cada envio, revisão e alteração feita depois do primeiro envio fica registrada aqui." />
      {events.length === 0 ? (
        <EmptyState title="Sem registros" />
      ) : (
        <ol className="relative space-y-4 border-l border-line pl-6">
          {events.map((e) => {
            const k = KIND[e.kind] ?? { label: e.kind, tone: "bg-faint" };
            return (
              <li key={e.id} className="relative animate-fade-up">
                <span className={`absolute top-1.5 -left-[1.95rem] size-3 rounded-full ring-4 ring-black ${k.tone}`} />
                <div className="card p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {k.label}
                      {e.revision_number !== null && <span className="ml-2 text-xs font-normal text-faint">revisão {e.revision_number}</span>}
                    </p>
                    <p className="text-xs text-faint">
                      {e.actor_name} · {formatDate(e.created_at)}
                    </p>
                  </div>
                  {e.message && !e.changes.length && <p className="mt-2 text-sm whitespace-pre-wrap text-muted">{e.message}</p>}
                  {e.kind !== "approved" && e.changes.length > 0 && (
                    <details className="group mt-3">
                      <summary className="cursor-pointer text-xs text-muted select-none hover:text-ink">
                        {e.changes.length} campo(s) alterado(s): {e.changes.map((c) => c.label).join(", ")}
                      </summary>
                      <div className="mt-3">
                        <ChangeList changes={e.changes} />
                      </div>
                    </details>
                  )}
                  {(e.kind === "approved" || e.kind === "imported") && e.message && <p className="mt-2 text-sm whitespace-pre-wrap text-muted">{e.message}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
