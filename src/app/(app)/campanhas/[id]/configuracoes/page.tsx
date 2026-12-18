import { notFound } from "next/navigation";
import { ImageUploader } from "@/components/image-uploader";
import { Card, SectionTitle } from "@/components/ui";
import { requireMember } from "@/server/campaigns";
import { requireUser } from "@/server/session";
import { updateCampaignAction } from "../../actions";
import { CampaignForm } from "../../campaign-form";
import { DeleteCampaignForm, InviteLink } from "../members-client";

export default async function CampaignSettingsPage({ params }: PageProps<"/campanhas/[id]/configuracoes">) {
  const { id } = await params;
  const user = await requireUser();
  const { campaign, role } = requireMember(user.id, id);
  if (role !== "master") notFound();

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <CampaignForm action={updateCampaignAction.bind(null, id)} mode="edit" values={campaign} />
      <aside className="space-y-6">
        <Card>
          <ImageUploader target="campaign" id={id} uploadId={campaign.cover_upload_id} label="Imagem de capa" shape="cover" />
        </Card>
        <Card>
          <SectionTitle hint="Quem abrir o link e estiver logado entra como jogador.">Link de convite</SectionTitle>
          <InviteLink campaignId={id} code={campaign.invite_code} canRegenerate />
        </Card>
        {campaign.owner_id === user.id && (
          <Card>
            <DeleteCampaignForm campaignId={id} name={campaign.name} />
          </Card>
        )}
      </aside>
    </div>
  );
}
