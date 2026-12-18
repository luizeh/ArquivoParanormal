import { notFound } from "next/navigation";
import { CharacterEditor } from "@/components/editor/editor";
import { AppError } from "@/server/errors";
import { getCampaign } from "@/server/campaigns";
import { accessCharacter, lastReview, rulesFor } from "@/server/characters";
import { requireUser } from "@/server/session";

export const metadata = { title: "Editar ficha" };

export default async function EditCharacterPage({ params }: PageProps<"/fichas/[id]/editar">) {
  const { id } = await params;
  const user = await requireUser();
  let access;
  try {
    access = accessCharacter(user.id, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  if (!access.canEdit) notFound();
  const { character, role, isOwner } = access;
  const rules = rulesFor(character);
  const campaign = getCampaign(character.campaign_id);

  return (
    <CharacterEditor
      characterId={character.id}
      campaignId={campaign.id}
      campaignName={campaign.name}
      initialSheet={character.sheet}
      rules={rules.config}
      rulesVersion={rules.version}
      rulesUpdated={rules.id !== character.ruleset_version_id}
      status={character.status}
      changedAfterApproval={character.changed_after_approval}
      imageUploadId={character.image_upload_id}
      role={role}
      isOwner={isOwner}
      ownerName={character.owner_name}
      lastReview={lastReview(character.id)}
    />
  );
}
