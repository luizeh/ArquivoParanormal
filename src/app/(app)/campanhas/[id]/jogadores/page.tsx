import Link from "next/link";
import { Card, SectionTitle, StatusBadge, formatDate } from "@/components/ui";
import { listMembers, requireMember } from "@/server/campaigns";
import { listCharacters } from "@/server/characters";
import { requireUser } from "@/server/session";
import { AddMemberForm, InviteLink, LeaveCampaignButton, RemoveMemberButton } from "../members-client";
import { NewCharacterButton } from "../new-character";

export default async function PlayersPage({ params }: PageProps<"/campanhas/[id]/jogadores">) {
  const { id } = await params;
  const user = await requireUser();
  const { campaign, role } = requireMember(user.id, id);
  const isMaster = role === "master";
  const members = listMembers(user.id, id);
  const characters = listCharacters(user.id, id);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-3">
        {members.map((m) => {
          const own = characters.filter((c) => c.owner_id === m.user_id);
          return (
            <Card key={m.user_id} className="!p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-full border border-line-strong bg-surface-2 font-display text-sm font-bold">
                    {m.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <p className="font-medium">
                      {m.name}
                      {m.user_id === user.id && <span className="text-faint"> (você)</span>}
                    </p>
                    <p className="text-xs text-faint">
                      {m.role === "master" ? "Mestre" : "Jogador"}
                      {m.email && ` · ${m.email}`} · desde {formatDate(m.joined_at).slice(0, 10)}
                    </p>
                  </div>
                </div>
                {isMaster && m.role === "player" && (
                  <div className="flex items-center gap-2">
                    <NewCharacterButton campaignId={id} players={[{ id: m.user_id, name: m.name }]} label="Criar ficha" />
                    <RemoveMemberButton campaignId={id} memberId={m.user_id} name={m.name} />
                  </div>
                )}
              </div>
              {(isMaster || m.user_id === user.id || own.length > 0) && (
                <div className="mt-4 border-t border-line pt-3">
                  {own.length ? (
                    <ul className="divide-y divide-line">
                      {own.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                          <Link href={`/fichas/${c.id}`} className="truncate text-sm hover:underline">
                            {c.name || "Sem nome"} <span className="text-faint">· NEX {c.nex}%</span>
                          </Link>
                          <StatusBadge status={c.status} changed={c.changed_after_approval} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-faint">Nenhuma ficha visível.</p>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <aside className="space-y-6">
        {isMaster ? (
          <>
            <Card>
              <SectionTitle hint="A pessoa precisa já ter uma conta.">Adicionar por e-mail</SectionTitle>
              <AddMemberForm campaignId={id} />
            </Card>
            <Card>
              <SectionTitle hint="Envie para os jogadores entrarem sozinhos.">Link de convite</SectionTitle>
              <InviteLink campaignId={id} code={campaign.invite_code} canRegenerate />
            </Card>
            <Card>
              <SectionTitle>Permissões</SectionTitle>
              <ul className="space-y-1.5 text-sm text-muted">
                <li>Criar fichas: {campaign.settings.allowPlayerCreate ? "liberado" : "bloqueado"}</li>
                <li>Limite por jogador: {campaign.settings.maxCharactersPerPlayer}</li>
                <li>Ver fichas aprovadas de colegas: {campaign.settings.playersSeeApprovedSheets ? "sim" : "não"}</li>
              </ul>
              <Link href={`/campanhas/${id}/configuracoes`} className="btn-secondary btn-sm mt-4 w-full">
                Alterar permissões
              </Link>
            </Card>
          </>
        ) : (
          <Card>
            <SectionTitle>Participação</SectionTitle>
            <LeaveCampaignButton campaignId={id} />
          </Card>
        )}
      </aside>
    </div>
  );
}
