import Link from "next/link";
import { notFound } from "next/navigation";
import { ImageUploader } from "@/components/image-uploader";
import { Card } from "@/components/ui";
import { AppError } from "@/server/errors";
import { getLore } from "@/server/lore";
import { requireUser } from "@/server/session";
import { updateLoreAction } from "../../actions";
import { LoreForm } from "../../lore-form";

export default async function EditLorePage({ params }: PageProps<"/campanhas/[id]/universo/[entryId]/editar">) {
  const { id, entryId } = await params;
  const user = await requireUser();
  let data;
  try {
    data = getLore(user.id, entryId);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  if (!data.canEdit || data.entry.campaign_id !== id) notFound();
  const { entry } = data;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/campanhas/${id}/universo/${entryId}`} className="text-xs text-faint hover:text-muted">
        ← {entry.title}
      </Link>
      <h2 className="font-display text-xl font-bold">Editar registro</h2>
      <Card>
        <ImageUploader target="lore" id={entryId} uploadId={entry.upload_id} label="Imagem (opcional)" shape="cover" />
      </Card>
      <LoreForm action={updateLoreAction.bind(null, id, entryId)} values={entry} />
    </div>
  );
}
