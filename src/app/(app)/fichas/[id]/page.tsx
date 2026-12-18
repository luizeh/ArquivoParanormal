import Link from "next/link";
import { notFound } from "next/navigation";
import { SheetView, sheetHeadline } from "@/components/sheet-view";
import { Callout, Card, Portrait, SectionTitle, StatusBadge, formatDate } from "@/components/ui";
import { validateSheet } from "@/lib/rules/engine";
import { getCampaign, listMembers } from "@/server/campaigns";
import { accessCharacter, changesSinceApproval, lastReview, rulesFor } from "@/server/characters";
import { AppError } from "@/server/errors";
import { requireUser } from "@/server/session";
import { CheckCurrentRules, DeleteCharacterButton, ReviewPanel, TransferForm } from "./review-panel";
import { ChangeList } from "./change-list";

export async function generateMetadata({ params }: PageProps<"/fichas/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  try {
    return { title: accessCharacter(user.id, id).character.name || "Ficha" };
  } catch {
    return { title: "Ficha" };
  }
}

export default async function CharacterPage({ params }: PageProps<"/fichas/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  let access;
  try {
    access = accessCharacter(user.id, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const { character: c, role, isOwner, canEdit } = access;
  const isMaster = role === "master";
  const campaign = getCampaign(c.campaign_id);
  const rules = rulesFor(c);
  const review = isMaster || isOwner ? lastReview(c.id) : null;
  const issues = isMaster ? validateSheet(rules.config, c.sheet, { hasImage: !!c.image_upload_id }) : [];
  const diff = isMaster && c.changed_after_approval ? changesSinceApproval(user.id, c.id) : [];
  const players = isMaster ? listMembers(user.id, c.campaign_id).map((m) => ({ id: m.user_id, name: `${m.name}${m.role === "master" ? " (mestre)" : ""}` })) : [];

  return (
    <div>
      <Link href={`/campanhas/${campaign.id}/fichas`} className="text-xs text-faint hover:text-muted">
        ← {campaign.name}
      </Link>

      <div className="mt-3 mb-8 flex flex-col gap-6 sm:flex-row sm:items-end animate-fade-up">
        <Portrait uploadId={c.image_upload_id} name={c.name} size="xl" />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{sheetHeadline(rules.config, c.sheet)}</p>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight sm:text-4xl">{c.name || "Sem nome"}</h1>
          <p className="mt-1 text-sm text-muted">
            {[c.sheet.identity.age && `${c.sheet.identity.age} anos`, `Jogador: ${c.owner_name}`].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={c.status} changed={c.changed_after_approval} />
            <span className="text-xs text-faint">Regras v{rules.version} · atualizada em {formatDate(c.updated_at)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          {canEdit && (
            <Link href={`/fichas/${c.id}/editar`} className="btn-primary">
              {c.status === "draft" ? "Continuar preenchendo" : "Editar"}
            </Link>
          )}
          {(isMaster || isOwner) && (
            <Link href={`/fichas/${c.id}/historico`} className="btn-secondary">
              Histórico
            </Link>
          )}
        </div>
      </div>

      <div className={isMaster || isOwner ? "grid gap-6 lg:grid-cols-[1fr_21rem]" : ""}>
        <SheetView sheet={c.sheet} rules={rules.config} showNotes={isMaster || isOwner} />

        {(isMaster || isOwner) && (
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            {review && review.kind !== "approved" && c.status !== "approved" && (
              <Callout tone={review.kind === "rejected" ? "danger" : "info"} title={review.kind === "rejected" ? `Reprovada por ${review.actor_name}` : `${review.actor_name} pediu alterações`}>
                {review.message}
              </Callout>
            )}

            {isMaster ? (
              <>
                <Card>
                  <SectionTitle>Revisão do mestre</SectionTitle>
                  {issues.length > 0 ? (
                    <div className="mb-4">
                      <Callout tone="warning" title={`${issues.length} pendência(s) com as regras v${rules.version}`}>
                        {issues.map((i) => `• ${i.message}`).join("\n")}
                      </Callout>
                    </div>
                  ) : (
                    c.status !== "draft" && (
                      <div className="mb-4">
                        <Callout tone="success">Cumpre todas as regras da versão {rules.version}.</Callout>
                      </div>
                    )
                  )}
                  <ReviewPanel characterId={c.id} status={c.status} changedAfterApproval={c.changed_after_approval} />
                </Card>
                {diff.length > 0 && (
                  <Card>
                    <SectionTitle hint="Comparado com a versão aprovada.">Alterado após aprovação</SectionTitle>
                    <ChangeList changes={diff} />
                  </Card>
                )}
                <Card>
                  <SectionTitle>Administração</SectionTitle>
                  <div className="space-y-4">
                    <CheckCurrentRules characterId={c.id} />
                    <TransferForm characterId={c.id} campaignId={c.campaign_id} ownerId={c.owner_id} players={players} />
                    <DeleteCharacterButton characterId={c.id} small />
                  </div>
                </Card>
              </>
            ) : (
              <Card>
                <SectionTitle>Situação</SectionTitle>
                <p className="text-sm text-muted">
                  {
                    {
                      draft: "Rascunho: continue preenchendo e envie para aprovação na etapa Revisão.",
                      pending: "Enviada. Aguarde a análise do mestre.",
                      approved: "Aprovada pelo mestre. Alterações (exceto anotações) voltam para aprovação.",
                      changes_requested: "O mestre pediu alterações. Edite a ficha e reenvie.",
                      rejected: "A ficha foi reprovada. Veja o motivo, corrija e reenvie.",
                    }[c.status]
                  }
                </p>
                {c.status === "draft" && !c.submitted_once && (
                  <div className="mt-4">
                    <DeleteCharacterButton characterId={c.id} small />
                  </div>
                )}
              </Card>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
