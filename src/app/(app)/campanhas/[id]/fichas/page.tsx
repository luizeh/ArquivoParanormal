import { CharacterCard } from "@/components/character-card";
import { EmptyState, SectionTitle } from "@/components/ui";
import { listMembers, requireMember } from "@/server/campaigns";
import { listCharacters, type CharacterListItem } from "@/server/characters";
import { requireUser } from "@/server/session";
import { NewCharacterButton } from "../new-character";

const GROUPS: { key: string; title: string; hint: string; match: (c: CharacterListItem) => boolean }[] = [
  { key: "pending", title: "Aguardando aprovação", hint: "Fichas enviadas, incluindo alterações feitas depois de aprovadas.", match: (c) => c.status === "pending" },
  { key: "fixing", title: "Precisam de correção", hint: "Você pediu ajustes ou reprovou; aguardando o jogador.", match: (c) => c.status === "changes_requested" || c.status === "rejected" },
  { key: "approved", title: "Aprovadas", hint: "Prontas para a mesa.", match: (c) => c.status === "approved" },
  { key: "draft", title: "Rascunhos", hint: "Ainda em preenchimento pelos jogadores.", match: (c) => c.status === "draft" },
];

export default async function CharactersPage({ params }: PageProps<"/campanhas/[id]/fichas">) {
  const { id } = await params;
  const user = await requireUser();
  const { campaign, role } = requireMember(user.id, id);
  const isMaster = role === "master";
  const characters = listCharacters(user.id, id);
  const players = isMaster ? listMembers(user.id, id).filter((m) => m.role === "player").map((m) => ({ id: m.user_id, name: m.name })) : undefined;
  const mine = characters.filter((c) => c.owner_id === user.id);
  const canCreate = isMaster || (campaign.settings.allowPlayerCreate && mine.length < campaign.settings.maxCharactersPerPlayer);

  if (!characters.length)
    return (
      <EmptyState title="Nenhuma ficha ainda" action={canCreate ? <NewCharacterButton campaignId={id} players={players} /> : undefined}>
        {isMaster
          ? "Os jogadores criam as fichas pelo formulário guiado. Você também pode criar uma ficha e vinculá-la a um jogador."
          : "Crie seu personagem pelo formulário guiado. As regras do mestre aparecem em cada etapa."}
      </EmptyState>
    );

  if (!isMaster) {
    const others = characters.filter((c) => c.owner_id !== user.id);
    return (
      <div className="space-y-8">
        <section>
          <SectionTitle actions={canCreate ? <NewCharacterButton campaignId={id} /> : undefined}>Seus personagens</SectionTitle>
          <div className="grid gap-3 md:grid-cols-2">
            {mine.map((c) => (
              <CharacterCard key={c.id} c={c} showOwner={false} />
            ))}
          </div>
          {!mine.length && <p className="text-sm text-muted">Você ainda não tem personagens aqui.</p>}
        </section>
        {others.length > 0 && (
          <section>
            <SectionTitle hint="Fichas aprovadas dos colegas.">Outros agentes</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              {others.map((c) => (
                <CharacterCard key={c.id} c={c} />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <NewCharacterButton campaignId={id} players={players} />
      </div>
      {GROUPS.map((g) => {
        const items = characters.filter(g.match);
        if (!items.length) return null;
        return (
          <section key={g.key}>
            <SectionTitle hint={g.hint}>
              {g.title} <span className="ml-1 text-faint">{items.length}</span>
            </SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              {items.map((c) => (
                <CharacterCard key={c.id} c={c} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
