import { ATTRIBUTES, ATTRIBUTE_LABELS, CATEGORY_LABELS, DEGREE_LABELS } from "./catalog";
import { MUNDANO_ID, type Ruleset } from "./ruleset";
import type { Sheet } from "./sheet";

export type Change = { field: string; label: string; before: string; after: string };

/** Achata a ficha em campos legíveis para comparar duas versões. */
function flatten(sheet: Sheet, rules: Ruleset): Map<string, { label: string; value: string }> {
  const out = new Map<string, { label: string; value: string }>();
  const set = (field: string, label: string, value: string) => out.set(field, { label, value });
  const skillName = (k: string) => rules.skills.catalog.find((s) => s.key === k)?.name ?? k;

  const id = sheet.identity;
  set("identity.name", "Nome", id.name);
  set("identity.playerName", "Jogador", id.playerName);
  set("identity.age", "Idade", id.age);
  set("identity.appearance", "Aparência", id.appearance);
  set("identity.personality", "Personalidade", id.personality);
  set("identity.history", "História", id.history);
  set("identity.objective", "Objetivo", id.objective);
  set("nex", "NEX", `${sheet.nex}%`);
  for (const a of ATTRIBUTES) set(`attributes.${a}`, ATTRIBUTE_LABELS[a].name, String(sheet.attributes[a]));

  const origin = sheet.customOrigin
    ? `${sheet.customOrigin.name} (personalizada: ${sheet.customOrigin.skills.map(skillName).join(", ")})`
    : (rules.origins.list.find((o) => o.id === sheet.originId)?.name ?? sheet.originId ?? "");
  set("origin", "Origem", origin);
  const cls =
    sheet.classId === MUNDANO_ID ? "Mundano" : (rules.classes.list.find((c) => c.id === sheet.classId)?.name ?? sheet.classId ?? "");
  set("class", "Classe", cls);
  const trail = rules.classes.list.flatMap((c) => c.trails).find((t) => t.id === sheet.trailId)?.name ?? sheet.trailId ?? "";
  set("trail", "Trilha", trail);

  const skills = [...new Set([...sheet.skillGroupPicks.flat(), ...sheet.freeSkills])]
    .map((k) => `${skillName(k)}${(sheet.skillDegrees[k] ?? 1) > 1 ? ` (${DEGREE_LABELS[sheet.skillDegrees[k] as 2 | 3].name})` : ""}`)
    .sort()
    .join(", ");
  set("skills", "Perícias escolhidas", skills);
  const degrees = Object.entries(sheet.skillDegrees)
    .map(([k, d]) => `${skillName(k)}: ${DEGREE_LABELS[d as 1 | 2 | 3].name}`)
    .sort()
    .join(", ");
  set("skillDegrees", "Graus de perícia", degrees);

  set("stats.hp", "Vida", String(sheet.stats.hp));
  set("stats.pe", "Pontos de esforço", String(sheet.stats.pe));
  set("stats.san", "Sanidade", String(sheet.stats.san));

  const list = (items: { name: string; description: string }[], extra?: (i: never) => string) =>
    items.map((i) => `• ${i.name}${extra ? extra(i as never) : ""}${i.description ? ` — ${i.description}` : ""}`).join("\n");
  set("abilities", "Habilidades", list(sheet.abilities));
  set("powers", "Poderes", list(sheet.powers));
  set(
    "rituals",
    "Rituais",
    list(sheet.rituals, (r: Sheet["rituals"][number]) => ` [${r.element}, ${r.circle}º círculo]`),
  );
  set(
    "inventory",
    "Inventário",
    list(sheet.inventory, (i: Sheet["inventory"][number]) => ` [cat. ${CATEGORY_LABELS[i.category]}, ${i.slots} espaço(s), x${i.quantity}]`),
  );
  set("notes", "Anotações", sheet.notes);
  for (const f of rules.requiredFields.customFields) set(`custom.${f.id}`, f.label, sheet.customAnswers[f.id] ?? "");
  set("acknowledgements", "Restrições confirmadas", String(sheet.acknowledgements.length));
  return out;
}

export function diffSheets(before: Sheet, after: Sheet, rules: Ruleset): Change[] {
  const a = flatten(before, rules);
  const b = flatten(after, rules);
  const changes: Change[] = [];
  for (const [field, { label, value }] of b) {
    const prev = a.get(field)?.value ?? "";
    if (prev !== value) changes.push({ field, label, before: prev, after: value });
  }
  return changes;
}

/** Campos que o jogador pode alterar numa ficha aprovada sem reabrir a aprovação. */
export const FREE_FIELDS_AFTER_APPROVAL = new Set(["notes"]);

export function needsReapproval(changes: Change[]): boolean {
  return changes.some((c) => !FREE_FIELDS_AFTER_APPROVAL.has(c.field));
}
