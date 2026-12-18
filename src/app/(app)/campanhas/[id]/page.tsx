import Link from "next/link";
import { CharacterCard } from "@/components/character-card";
import { Card, EmptyState, SectionTitle } from "@/components/ui";
import { listMembers, requireMember } from "@/server/campaigns";
import { listCharacters } from "@/server/characters";
import { requireUser } from "@/server/session";
import { NewCharacterButton } from "./new-character";

export default async function CampaignOverview({ params }: PageProps<"/campanhas/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const { campaign, role } = requireMember(user.id, id);
  const isMaster = role === "master";
  const members = listMembers(user.id, id);
  const characters = listCharacters(user.id, id);
  const mine = characters.filter((c) => c.owner_id === user.id);
  const master = members.find((m) => m.user_id === campaign.owner_id);
  const counts = {
    pending: characters.filter((c) => c.status === "pending").length,
    approved: characters.filter((c) => c.status === "approved").length,
    fixing: characters.filter((c) => c.status === "changes_requested" || c.status === "rejected").length,
    draft: characters.filter((c) => c.status === "draft").length,
  };

  const sections = [
    { title: "Ambientação", text: campaign.setting },
    { title: "História e contexto", text: campaign.story },
    { title: "Informações gerais", text: campaign.general_info },
  ].filter((s) => s.text.trim());

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        {isMaster && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Aguardando aprovação", counts.pending, "text-warning"],
              ["Aprovadas", counts.approved, "text-success"],
              ["Em correção", counts.fixing, "text-info"],
              ["Rascunhos", counts.draft, "text-muted"],
            ].map(([label, n, tone]) => (
              <Link key={label as string} href={`/campanhas/${id}/fichas`} className="card p-4 transition-colors hover:border-line-strong">
                <p className={`font-display text-2xl font-bold tabular-nums ${tone}`}>{n}</p>
                <p className="mt-0.5 text-xs text-muted">{label}</p>
              </Link>
            ))}
          </div>
        )}

        {!isMaster && (
          <Card>
            <SectionTitle actions={campaign.settings.allowPlayerCreate && mine.length < campaign.settings.maxCharactersPerPlayer ? <NewCharacterButton campaignId={id} /> : undefined}>
              Seus personagens
            </SectionTitle>
            {mine.length ? (
              <div className="grid gap-3">
                {mine.map((c) => (
                  <CharacterCard key={c.id} c={c} showOwner={false} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {campaign.settings.allowPlayerCreate ? "Você ainda não criou um personagem nesta campanha." : "O mestre ainda não liberou a criação de fichas."}
              </p>
            )}
          </Card>
        )}

        {sections.length ? (
          sections.map((s) => (
            <Card key={s.title}>
              <SectionTitle>{s.title}</SectionTitle>
              <p className="prose-text">{s.text}</p>
            </Card>
          ))
        ) : (
          <EmptyState
            title="Nenhuma informação sobre a campanha ainda"
            action={
              isMaster ? (
                <Link href={`/campanhas/${id}/configuracoes`} className="btn-secondary">
                  Preencher ambientação e história
                </Link>
              ) : undefined
            }
          >
            {isMaster ? "Descreva a ambientação, a história e os combinados da mesa." : "O mestre ainda não publicou a ambientação."}
          </EmptyState>
        )}
      </div>

      <aside className="space-y-6">
        <Card>
          <SectionTitle>Mesa</SectionTitle>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="eyebrow">Mestre</dt>
              <dd className="mt-0.5">{master?.name}</dd>
            </div>
            <div>
              <dt className="eyebrow">Sistema</dt>
              <dd className="mt-0.5">{campaign.system}</dd>
            </div>
            <div>
              <dt className="eyebrow">Jogadores</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {members.filter((m) => m.role === "player").map((m) => (
                  <span key={m.user_id} className="chip">
                    {m.name}
                  </span>
                ))}
                {!members.some((m) => m.role === "player") && <span className="text-muted">Nenhum ainda</span>}
              </dd>
            </div>
          </dl>
          <Link href={`/campanhas/${id}/jogadores`} className="btn-secondary btn-sm mt-5 w-full">
            {isMaster ? "Gerenciar jogadores" : "Ver jogadores"}
          </Link>
        </Card>
        <Card>
          <SectionTitle hint="Locais, organizações, NPCs e acontecimentos.">Universo</SectionTitle>
          <Link href={`/campanhas/${id}/universo`} className="btn-secondary btn-sm w-full">
            Abrir arquivo do universo
          </Link>
        </Card>
      </aside>
    </div>
  );
}
