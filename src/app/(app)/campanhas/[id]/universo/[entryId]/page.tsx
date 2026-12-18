import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, formatDate } from "@/components/ui";
import { AppError } from "@/server/errors";
import { LORE_CATEGORIES, getLore } from "@/server/lore";
import { requireUser } from "@/server/session";
import { DeleteLoreButton } from "../lore-form";

export default async function LoreEntryPage({ params }: PageProps<"/campanhas/[id]/universo/[entryId]">) {
  const { id, entryId } = await params;
  const user = await requireUser();
  let data;
  try {
    data = getLore(user.id, entryId);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const { entry, canEdit } = data;
  if (entry.campaign_id !== id) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/campanhas/${id}/universo`} className="text-xs text-faint hover:text-muted">
        ← Universo
      </Link>
      <Card className="overflow-hidden !p-0">
        {entry.upload_id && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/arquivos/${entry.upload_id}`} alt="" className="max-h-96 w-full border-b border-line object-cover" />
        )}
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">
                {LORE_CATEGORIES[entry.category]}
                {canEdit && ` · ${entry.visibility === "private" ? "Privado" : "Público"}`}
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold">{entry.title}</h2>
              {entry.summary && <p className="mt-1 text-muted">{entry.summary}</p>}
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <Link href={`/campanhas/${id}/universo/${entry.id}/editar`} className="btn-secondary btn-sm">
                  Editar
                </Link>
                <DeleteLoreButton campaignId={id} entryId={entry.id} />
              </div>
            )}
          </div>
          {entry.content && <p className="prose-text mt-6">{entry.content}</p>}
          <p className="mt-8 text-xs text-faint">Atualizado em {formatDate(entry.updated_at)}</p>
        </div>
      </Card>
    </div>
  );
}
