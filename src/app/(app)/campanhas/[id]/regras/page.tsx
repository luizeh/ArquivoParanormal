import { RulesEditor } from "@/components/rules/rules-editor";
import { Callout, Card, SectionTitle } from "@/components/ui";
import { CATEGORY_LABELS, DEGREE_LABELS } from "@/lib/rules/catalog";
import { ruleActive } from "@/lib/rules/engine";
import type { Ruleset } from "@/lib/rules/ruleset";
import { currentRuleset, listRulesetVersions, requireMember } from "@/server/campaigns";
import { requireUser } from "@/server/session";

export default async function RulesPage({ params }: PageProps<"/campanhas/[id]/regras">) {
  const { id } = await params;
  const user = await requireUser();
  const { role } = requireMember(user.id, id);
  const rules = currentRuleset(id);

  if (role === "master")
    return <RulesEditor campaignId={id} initial={rules.config} version={rules.version} versions={listRulesetVersions(user.id, id)} />;

  return <RulesOverview rules={rules.config} version={rules.version} />;
}

/** Resumo das regras para jogadores (somente leitura). */
function RulesOverview({ rules: r, version }: { rules: Ruleset; version: number }) {
  const blocks: { title: string; on: boolean; items: string[]; guidance?: string }[] = [
    {
      title: "Atributos",
      on: ruleActive(r, "attributes"),
      items: [
        `Todos começam em ${r.attributes.base}; mínimo ${r.attributes.min}, máximo ${r.attributes.max}.`,
        `${r.attributes.points} pontos para distribuir.`,
        r.attributes.maxReductions > 0 ? `Até ${r.attributes.maxReductions} atributo(s) podem ficar abaixo de ${r.attributes.base}, devolvendo pontos.` : "",
        r.attributes.requireAllSpent ? "Todos os pontos devem ser usados." : "",
      ],
      guidance: r.guidance.atributos,
    },
    { title: "NEX", on: ruleActive(r, "nex"), items: [r.nex.min === r.nex.max ? `NEX inicial: ${r.nex.min}%.` : `NEX inicial entre ${r.nex.min}% e ${r.nex.max}%.`] },
    {
      title: "Origens",
      on: ruleActive(r, "origins"),
      items: [
        r.origins.list.length ? `Disponíveis: ${r.origins.list.map((o) => o.name).join(", ")}.` : "Nenhuma origem cadastrada.",
        r.origins.allowCustom ? `Origem personalizada permitida (${r.origins.customSkillCount} perícias).` : "",
      ],
      guidance: r.guidance.origem,
    },
    {
      title: "Classes",
      on: ruleActive(r, "classes"),
      items: [
        r.classes.list.length ? `Disponíveis: ${r.classes.list.map((c) => `${c.name} (${c.trails.map((t) => t.name).join(", ") || "sem trilhas"})`).join("; ")}.` : "Nenhuma classe cadastrada.",
        r.classes.allowMundano ? "Pode começar como Mundano (sem classe)." : "",
        `Trilha a partir de NEX ${r.classes.trailMinNex}%.`,
      ],
      guidance: r.guidance.classe,
    },
    {
      title: "Perícias",
      on: ruleActive(r, "skills"),
      items: [
        r.skills.pickSource === "custom" ? `${r.skills.customPicks} perícias livres${r.skills.addIntellect ? " + INT" : ""}.` : `Perícias livres definidas pela classe${r.skills.addIntellect ? " + INT" : ""}.`,
        `Grau máximo: ${DEGREE_LABELS[r.skills.maxDegree as 1 | 2 | 3].name}.`,
        r.skills.upgradePoints ? `${r.skills.upgradePoints} pontos de treinamento.` : "",
      ],
      guidance: r.guidance.pericias,
    },
    {
      title: "Habilidades e rituais",
      on: ruleActive(r, "abilities"),
      items: [
        r.abilities.maxAbilities !== null ? `Até ${r.abilities.maxAbilities} habilidades.` : "",
        r.abilities.maxPowers !== null ? `Até ${r.abilities.maxPowers} poderes.` : "",
        r.abilities.maxRituals !== null ? `Até ${r.abilities.maxRituals} rituais.` : "",
        `Rituais até ${r.abilities.maxRitualCircle}º círculo.`,
        r.abilities.ritualClasses.length ? `Rituais só para: ${r.abilities.ritualClasses.map((id) => r.classes.list.find((c) => c.id === id)?.name ?? id).join(", ")}.` : "",
      ],
      guidance: r.guidance.habilidades,
    },
    {
      title: "Inventário",
      on: ruleActive(r, "inventory"),
      items: [`Carga: ${r.inventory.slotsBase ? `${r.inventory.slotsBase} + ` : ""}${r.inventory.slotsPerStrength} × FOR (mínimo ${r.inventory.slotsMin}).`, `Categoria máxima ${CATEGORY_LABELS[r.inventory.maxCategory]}.`, r.inventory.maxItems !== null ? `Até ${r.inventory.maxItems} itens.` : ""],
      guidance: r.guidance.inventario,
    },
    {
      title: "Campos obrigatórios",
      on: ruleActive(r, "requiredFields"),
      items: [
        [r.requiredFields.image && "imagem", r.requiredFields.age && "idade", r.requiredFields.playerName && "nome do jogador", r.requiredFields.appearance && "aparência", r.requiredFields.personality && "personalidade", r.requiredFields.history && "história", r.requiredFields.objective && "objetivo"]
          .filter(Boolean)
          .join(", ") || "Apenas o nome.",
        ...r.requiredFields.customFields.filter((f) => f.required).map((f) => `Pergunta: ${f.label}`),
      ],
      guidance: r.guidance.detalhes,
    },
    { title: "Restrições", on: ruleActive(r, "restrictions"), items: r.restrictions.items.map((i) => i.text) },
  ];

  return (
    <div className="space-y-6">
      {!r.validationEnabled ? (
        <Callout tone="info" title="Validação desativada">O mestre desativou a validação das regras: o preenchimento da ficha é livre.</Callout>
      ) : (
        <Callout tone="info" title={`Regras da campanha · versão ${version}`}>
          O formulário de criação aplica estas regras automaticamente e mostra orientações em cada etapa.
        </Callout>
      )}
      {r.guidance.general.trim() && (
        <Card>
          <SectionTitle>Orientações gerais</SectionTitle>
          <p className="prose-text">{r.guidance.general}</p>
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {blocks.map((b) => (
          <Card key={b.title}>
            <SectionTitle actions={!b.on ? <span className="chip">Livre</span> : undefined}>{b.title}</SectionTitle>
            <ul className="space-y-1.5 text-sm text-muted">
              {b.items.filter(Boolean).map((t) => (
                <li key={t}>• {t}</li>
              ))}
            </ul>
            {b.guidance?.trim() && <p className="mt-3 rounded-lg border border-line bg-bg-soft p-3 text-xs whitespace-pre-wrap text-ink/80">{b.guidance}</p>}
          </Card>
        ))}
      </div>
    </div>
  );
}
