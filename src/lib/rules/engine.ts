import { ATTRIBUTES, ATTRIBUTE_LABELS, CATEGORY_LABELS, DEGREE_LABELS, nexLevel, type AttributeKey, type StepKey } from "./catalog";
import { MUNDANO_ID, type ClassDef, type Ruleset } from "./ruleset";
import type { Sheet } from "./sheet";

/**
 * Motor de regras: funções puras usadas no navegador (orientação em tempo real)
 * e no servidor (bloqueio real). Nunca dependa de nada específico de um dos lados aqui.
 */

export type RuleKey =
  | "integrity"
  | "attributes"
  | "nex"
  | "origins"
  | "classes"
  | "skills"
  | "stats"
  | "abilities"
  | "inventory"
  | "requiredFields"
  | "restrictions";

export const RULE_LABELS: Record<Exclude<RuleKey, "integrity">, string> = {
  attributes: "Regras de atributos",
  nex: "Limite de NEX",
  origins: "Regras de origem",
  classes: "Regras de classe",
  skills: "Regras de perícias",
  stats: "Vida, sanidade e esforço",
  abilities: "Limites de habilidades",
  inventory: "Regras de inventário",
  requiredFields: "Campos obrigatórios",
  restrictions: "Restrições específicas",
};

export type Issue = {
  id: string;
  rule: RuleKey;
  step: StepKey;
  /** always: bloqueia até o rascunho. submit: bloqueia apenas o envio para aprovação. */
  blocking: "always" | "submit";
  message: string;
  field?: string;
};

export type ValidationContext = { hasImage: boolean };

/** Uma regra só vale se o interruptor geral e o da própria regra estiverem ligados. */
export function ruleActive(rules: Ruleset, rule: Exclude<RuleKey, "integrity">): boolean {
  return rules.validationEnabled && rules[rule].enabled;
}

// ---------------------------------------------------------------------------
// Resolução de origem e classe
// ---------------------------------------------------------------------------

export type ResolvedClass = Pick<ClassDef, "id" | "name" | "hp" | "pe" | "san" | "fixedSkills" | "skillGroups" | "extraSkills" | "trails">;

export function resolveClass(rules: Ruleset, sheet: Sheet): ResolvedClass | null {
  if (!sheet.classId) return null;
  if (sheet.classId === MUNDANO_ID) {
    const m = rules.classes.mundano;
    return { id: MUNDANO_ID, name: "Mundano", hp: m.hp, pe: m.pe, san: m.san, fixedSkills: [], skillGroups: [], extraSkills: m.extraSkills, trails: [] };
  }
  return rules.classes.list.find((c) => c.id === sheet.classId) ?? null;
}

export function resolveOrigin(rules: Ruleset, sheet: Sheet): { id: string; name: string; skills: string[]; custom: boolean } | null {
  if (sheet.customOrigin) {
    return { id: "custom", name: sheet.customOrigin.name || "Origem personalizada", skills: sheet.customOrigin.skills, custom: true };
  }
  if (!sheet.originId) return null;
  const o = rules.origins.list.find((x) => x.id === sheet.originId);
  return o ? { id: o.id, name: o.name, skills: o.skills, custom: false } : null;
}

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------

export type AttributeBudget = {
  /** Pontos da campanha + pontos devolvidos por atributos reduzidos. */
  available: number;
  used: number;
  remaining: number;
  reductions: number;
};

export function attributeBudget(rules: Ruleset, sheet: Sheet): AttributeBudget {
  const { base, points } = rules.attributes;
  let used = 0;
  let refunded = 0;
  let reductions = 0;
  for (const a of ATTRIBUTES) {
    const v = sheet.attributes[a];
    if (v > base) used += v - base;
    if (v < base) {
      refunded += base - v;
      reductions += 1;
    }
  }
  const available = points + refunded;
  return { available, used, remaining: available - used, reductions };
}

/** Diz se o jogador pode somar/subtrair 1 de um atributo, e por quê não. */
export function attributeStepCheck(
  rules: Ruleset,
  sheet: Sheet,
  attr: AttributeKey,
  delta: 1 | -1,
): { ok: true } | { ok: false; reason: string } {
  const next = sheet.attributes[attr] + delta;
  const label = ATTRIBUTE_LABELS[attr].short;
  if (next < 0 || next > 10) return { ok: false, reason: `${label} precisa ficar entre 0 e 10.` };
  if (!ruleActive(rules, "attributes")) return { ok: true };

  const r = rules.attributes;
  if (next > r.max) return { ok: false, reason: `O máximo permitido para ${label} é ${r.max}.` };
  if (next < r.min) return { ok: false, reason: `O mínimo permitido para ${label} é ${r.min}.` };

  const trial = { ...sheet, attributes: { ...sheet.attributes, [attr]: next } };
  const b = attributeBudget(rules, trial);
  if (b.reductions > r.maxReductions)
    return {
      ok: false,
      reason:
        r.maxReductions === 0
          ? `Nenhum atributo pode ficar abaixo de ${r.base}.`
          : `Apenas ${r.maxReductions} atributo(s) pode(m) ficar abaixo de ${r.base}.`,
    };
  if (b.remaining < 0) return { ok: false, reason: "Você não tem mais pontos de atributo para distribuir." };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Perícias
// ---------------------------------------------------------------------------

export type SkillSource = "origem" | "classe" | "grupo" | "livre";

export type SkillSummary = {
  /** Perícias concedidas automaticamente, com a fonte. */
  granted: { key: string; source: "origem" | "classe" }[];
  /** Perícias repetidas entre origem e classe viram escolhas livres extras. */
  duplicateBonus: number;
  groups: { options: string[]; count: number; picks: string[] }[];
  freeAllowed: number;
  freeUsed: number;
  /** Todas as perícias treinadas com grau final. */
  trained: Map<string, { degree: number; source: SkillSource }>;
  upgradeAvailable: number;
  upgradeUsed: number;
};

export function skillSummary(rules: Ruleset, sheet: Sheet): SkillSummary {
  const cls = resolveClass(rules, sheet);
  const origin = resolveOrigin(rules, sheet);

  const granted: SkillSummary["granted"] = [];
  const seen = new Set<string>();
  let duplicateBonus = 0;
  for (const k of origin?.skills ?? []) {
    if (seen.has(k)) continue;
    seen.add(k);
    granted.push({ key: k, source: "origem" });
  }
  for (const k of cls?.fixedSkills ?? []) {
    if (seen.has(k)) {
      duplicateBonus += 1;
      continue;
    }
    seen.add(k);
    granted.push({ key: k, source: "classe" });
  }

  const groups = (cls?.skillGroups ?? []).map((g, i) => ({
    options: g.options,
    count: g.count,
    picks: (sheet.skillGroupPicks[i] ?? []).filter((k, idx, arr) => arr.indexOf(k) === idx),
  }));

  const baseFree =
    rules.skills.pickSource === "custom" ? rules.skills.customPicks : cls ? cls.extraSkills : 0;
  const freeAllowed = Math.max(0, baseFree + (rules.skills.addIntellect ? sheet.attributes.int : 0) + duplicateBonus);

  const trained: SkillSummary["trained"] = new Map();
  const degreeOf = (k: string) => Math.min(3, Math.max(1, sheet.skillDegrees[k] ?? 1));
  for (const g of granted) trained.set(g.key, { degree: degreeOf(g.key), source: g.source });
  for (const g of groups) for (const k of g.picks) if (!trained.has(k)) trained.set(k, { degree: degreeOf(k), source: "grupo" });
  const free = sheet.freeSkills.filter((k, idx, arr) => arr.indexOf(k) === idx && !trained.has(k));
  for (const k of free) trained.set(k, { degree: degreeOf(k), source: "livre" });

  let upgradeUsed = 0;
  for (const { degree } of trained.values()) upgradeUsed += degree - 1;

  return {
    granted,
    duplicateBonus,
    groups,
    freeAllowed,
    freeUsed: free.length,
    trained,
    upgradeAvailable: rules.skills.upgradePoints,
    upgradeUsed,
  };
}

// ---------------------------------------------------------------------------
// Valores derivados
// ---------------------------------------------------------------------------

export type Derived = {
  level: number;
  hp: number | null;
  pe: number | null;
  san: number | null;
  defense: number;
  slots: number;
  slotsUsed: number;
};

export function derivedValues(rules: Ruleset, sheet: Sheet): Derived {
  const cls = resolveClass(rules, sheet);
  const level = nexLevel(sheet.nex);
  const { vig, pre, agi } = sheet.attributes;
  const extra = level - 1;
  let hp: number | null = null;
  let pe: number | null = null;
  let san: number | null = null;
  if (cls) {
    const v = rules.stats.hpAddsVigor ? vig : 0;
    const p = rules.stats.peAddsPresence ? pre : 0;
    hp = cls.hp.base + v + extra * (cls.hp.perLevel + v);
    pe = cls.pe.base + p + extra * (cls.pe.perLevel + p);
    san = cls.san.base + extra * cls.san.perLevel;
  }
  const inv = rules.inventory;
  const slots = Math.max(inv.slotsMin, inv.slotsBase + inv.slotsPerStrength * sheet.attributes.for);
  const slotsUsed = sheet.inventory.reduce((s, i) => s + i.slots * i.quantity, 0);
  return { level, hp, pe, san, defense: 10 + agi, slots, slotsUsed };
}

/** Valores finais de PV/PE/SAN mostrados na ficha. */
export function finalStats(rules: Ruleset, sheet: Sheet): { hp: number; pe: number; san: number } {
  if (rules.stats.mode === "auto") {
    const d = derivedValues(rules, sheet);
    if (d.hp !== null && d.pe !== null && d.san !== null) return { hp: d.hp, pe: d.pe, san: d.san };
  }
  return sheet.stats;
}

// ---------------------------------------------------------------------------
// Normalização (aplicada antes de salvar)
// ---------------------------------------------------------------------------

export function normalizeSheet(rules: Ruleset, sheet: Sheet): Sheet {
  const out: Sheet = structuredClone(sheet);
  const catalog = new Set(rules.skills.catalog.map((s) => s.key));
  const cls = resolveClass(rules, out);

  if (out.customOrigin) out.originId = null;
  if (!cls) out.skillGroupPicks = [];
  else out.skillGroupPicks = cls.skillGroups.map((_, i) => [...new Set(out.skillGroupPicks[i] ?? [])]);
  if (!cls || !cls.trails.some((t) => t.id === out.trailId)) {
    // Mantém a trilha inválida apenas se a classe não existe mais nas regras (para o mestre ver o problema).
    if (cls) out.trailId = null;
  }

  const summary = skillSummary(rules, out);
  out.freeSkills = [...new Set(out.freeSkills)].filter((k) => !summary.granted.some((g) => g.key === k) && !summary.groups.some((g) => g.picks.includes(k)));
  out.skillDegrees = Object.fromEntries(
    Object.entries(out.skillDegrees).filter(([k, d]) => d > 1 && summary.trained.has(k) && catalog.has(k)),
  );

  if (rules.stats.mode === "auto") out.stats = finalStats(rules, out);

  const fieldIds = new Set(rules.requiredFields.customFields.map((f) => f.id));
  out.customAnswers = Object.fromEntries(Object.entries(out.customAnswers).filter(([k]) => fieldIds.has(k)));
  const restrictionIds = new Set(rules.restrictions.items.map((r) => r.id));
  out.acknowledgements = [...new Set(out.acknowledgements)].filter((id) => restrictionIds.has(id));
  return out;
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

export function validateSheet(rules: Ruleset, sheet: Sheet, ctx: ValidationContext): Issue[] {
  const issues: Issue[] = [];
  const push = (i: Omit<Issue, "id"> & { id?: string }) =>
    issues.push({ ...i, id: i.id ?? `${i.rule}:${i.field ?? ""}:${issues.length}` });

  const skillName = new Map(rules.skills.catalog.map((s) => [s.key, s.name]));
  const nameOf = (k: string) => skillName.get(k) ?? k;
  const cls = resolveClass(rules, sheet);
  const origin = resolveOrigin(rules, sheet);
  const summary = skillSummary(rules, sheet);
  const derived = derivedValues(rules, sheet);

  // --- Integridade (sempre ativa) ---------------------------------------------
  if (!sheet.identity.name.trim())
    push({ rule: "integrity", step: "identidade", blocking: "submit", field: "identity.name", message: "Dê um nome ao personagem." });
  const allSkillRefs = [
    ...sheet.freeSkills,
    ...sheet.skillGroupPicks.flat(),
    ...(sheet.customOrigin?.skills ?? []),
    ...Object.keys(sheet.skillDegrees),
  ];
  for (const k of new Set(allSkillRefs))
    if (!skillName.has(k))
      push({ rule: "integrity", step: "pericias", blocking: "always", field: `skill.${k}`, message: `A perícia "${k}" não existe nesta campanha.` });
  const unnamed = (list: { name: string }[], step: StepKey, field: string, what: string) => {
    const n = list.filter((i) => !i.name.trim()).length;
    if (n) push({ rule: "integrity", step, blocking: "submit", field, message: `${n} ${what} sem nome.` });
  };
  unnamed(sheet.abilities, "habilidades", "abilities", "habilidade(s)");
  unnamed(sheet.powers, "habilidades", "powers", "poder(es)");
  unnamed(sheet.rituals, "habilidades", "rituals", "ritual(is)");
  unnamed(sheet.inventory, "inventario", "inventory", "item(ns)");

  if (!rules.validationEnabled) return issues;

  // --- Atributos ---------------------------------------------------------------
  if (rules.attributes.enabled) {
    const r = rules.attributes;
    for (const a of ATTRIBUTES) {
      const v = sheet.attributes[a];
      const label = ATTRIBUTE_LABELS[a].short;
      if (v > r.max) push({ rule: "attributes", step: "atributos", blocking: "always", field: `attributes.${a}`, message: `${label} está em ${v}, acima do máximo permitido (${r.max}).` });
      if (v < r.min) push({ rule: "attributes", step: "atributos", blocking: "always", field: `attributes.${a}`, message: `${label} está em ${v}, abaixo do mínimo permitido (${r.min}).` });
    }
    const b = attributeBudget(rules, sheet);
    if (b.reductions > r.maxReductions)
      push({
        rule: "attributes",
        step: "atributos",
        blocking: "always",
        field: "attributes",
        message: r.maxReductions === 0 ? `Nenhum atributo pode ficar abaixo de ${r.base}.` : `Apenas ${r.maxReductions} atributo(s) pode(m) ficar abaixo de ${r.base}; há ${b.reductions}.`,
      });
    if (b.remaining < 0)
      push({ rule: "attributes", step: "atributos", blocking: "always", field: "attributes", message: `Você usou ${b.used} pontos de atributo, mas só há ${b.available} disponíveis.` });
    else if (r.requireAllSpent && b.remaining > 0)
      push({ rule: "attributes", step: "atributos", blocking: "submit", field: "attributes", message: `Ainda ${b.remaining === 1 ? "resta 1 ponto" : `restam ${b.remaining} pontos`} de atributo para distribuir.` });
  }

  // --- NEX ---------------------------------------------------------------------
  if (rules.nex.enabled) {
    const { min, max } = rules.nex;
    if (sheet.nex < min || sheet.nex > max)
      push({ rule: "nex", step: "atributos", blocking: "always", field: "nex", message: min === max ? `O NEX inicial desta campanha é ${min}%.` : `O NEX inicial precisa estar entre ${min}% e ${max}%.` });
    if (sheet.nex !== 99 && sheet.nex % 5 !== 0)
      push({ rule: "nex", step: "atributos", blocking: "always", field: "nex", message: "O NEX deve ser múltiplo de 5% (ou 99%)." });
  }

  // --- Origem ------------------------------------------------------------------
  if (rules.origins.enabled) {
    const r = rules.origins;
    if (sheet.customOrigin) {
      if (!r.allowCustom)
        push({ rule: "origins", step: "origem", blocking: "always", field: "origin", message: "Esta campanha não permite origens personalizadas." });
      else {
        if (!sheet.customOrigin.name.trim())
          push({ rule: "origins", step: "origem", blocking: "submit", field: "origin.name", message: "Dê um nome à sua origem personalizada." });
        const n = new Set(sheet.customOrigin.skills).size;
        if (n > r.customSkillCount)
          push({ rule: "origins", step: "origem", blocking: "always", field: "origin.skills", message: `A origem personalizada pode conceder no máximo ${r.customSkillCount} perícia(s).` });
        else if (n < r.customSkillCount)
          push({ rule: "origins", step: "origem", blocking: "submit", field: "origin.skills", message: `Escolha ${r.customSkillCount - n} perícia(s) para a origem personalizada.` });
      }
    } else if (sheet.originId && !origin) {
      push({ rule: "origins", step: "origem", blocking: "always", field: "origin", message: "A origem escolhida não está mais disponível nesta campanha." });
    } else if (!sheet.originId && r.required) {
      push({ rule: "origins", step: "origem", blocking: "submit", field: "origin", message: "Escolha uma origem." });
    }
  }

  // --- Classe e trilha -----------------------------------------------------------
  if (rules.classes.enabled) {
    const r = rules.classes;
    if (sheet.classId === MUNDANO_ID && !r.allowMundano)
      push({ rule: "classes", step: "classe", blocking: "always", field: "class", message: "Esta campanha não permite começar como Mundano (sem classe)." });
    else if (sheet.classId && !cls)
      push({ rule: "classes", step: "classe", blocking: "always", field: "class", message: "A classe escolhida não está mais disponível nesta campanha." });
    else if (!sheet.classId && r.required)
      push({ rule: "classes", step: "classe", blocking: "submit", field: "class", message: "Escolha uma classe." });

    if (cls) {
      const trail = cls.trails.find((t) => t.id === sheet.trailId);
      if (sheet.trailId && !trail)
        push({ rule: "classes", step: "classe", blocking: "always", field: "trail", message: `A trilha escolhida não pertence à classe ${cls.name}.` });
      if (sheet.trailId && sheet.nex < r.trailMinNex)
        push({ rule: "classes", step: "classe", blocking: "always", field: "trail", message: `Trilhas só podem ser escolhidas a partir de NEX ${r.trailMinNex}%.` });
      if (!sheet.trailId && cls.trails.length > 0 && sheet.nex >= r.trailMinNex)
        push({ rule: "classes", step: "classe", blocking: "submit", field: "trail", message: `Com NEX ${sheet.nex}%, escolha uma trilha de ${cls.name}.` });
    }
  }

  // --- Perícias -------------------------------------------------------------------
  if (rules.skills.enabled) {
    const r = rules.skills;
    summary.groups.forEach((g, i) => {
      const label = g.options.map(nameOf).join(" ou ");
      const invalid = g.picks.filter((k) => !g.options.includes(k));
      if (invalid.length)
        push({ rule: "skills", step: "pericias", blocking: "always", field: `group.${i}`, message: `${invalid.map(nameOf).join(", ")} não faz parte da escolha "${label}".` });
      if (g.picks.length > g.count)
        push({ rule: "skills", step: "pericias", blocking: "always", field: `group.${i}`, message: `Escolha apenas ${g.count} entre ${label}.` });
      else if (g.picks.length < g.count)
        push({ rule: "skills", step: "pericias", blocking: "submit", field: `group.${i}`, message: `Escolha ${g.count} entre ${label}.` });
    });

    const grantedKeys = new Set([...summary.granted.map((g) => g.key), ...summary.groups.flatMap((g) => g.picks)]);
    const repeated = sheet.freeSkills.filter((k) => grantedKeys.has(k));
    if (repeated.length)
      push({ rule: "skills", step: "pericias", blocking: "always", field: "freeSkills", message: `${repeated.map(nameOf).join(", ")} já é treinada por outra fonte; escolha outra perícia.` });

    if (summary.freeUsed > summary.freeAllowed)
      push({ rule: "skills", step: "pericias", blocking: "always", field: "freeSkills", message: `Você escolheu ${summary.freeUsed} perícias livres, mas só pode escolher ${summary.freeAllowed}.` });
    else if (r.requireAllPicks && summary.freeUsed < summary.freeAllowed && (cls || r.pickSource === "custom"))
      push({ rule: "skills", step: "pericias", blocking: "submit", field: "freeSkills", message: `Ainda faltam ${summary.freeAllowed - summary.freeUsed} perícia(s) livre(s) para escolher.` });

    for (const [k, { degree }] of summary.trained)
      if (degree > r.maxDegree)
        push({ rule: "skills", step: "pericias", blocking: "always", field: `degree.${k}`, message: `${nameOf(k)} não pode ser ${DEGREE_LABELS[degree as 1 | 2 | 3].name} na criação (máximo: ${DEGREE_LABELS[r.maxDegree as 1 | 2 | 3].name}).` });
    if (summary.upgradeUsed > summary.upgradeAvailable)
      push({ rule: "skills", step: "pericias", blocking: "always", field: "degrees", message: `Você usou ${summary.upgradeUsed} pontos de treinamento, mas só há ${summary.upgradeAvailable}.` });
  }

  // --- PV / PE / SAN --------------------------------------------------------------
  if (rules.stats.enabled && rules.stats.mode === "manual") {
    for (const [k, label] of [["hp", "Vida"], ["pe", "Pontos de esforço"], ["san", "Sanidade"]] as const)
      if (sheet.stats[k] <= 0)
        push({ rule: "stats", step: "classe", blocking: "submit", field: `stats.${k}`, message: `Informe o valor de ${label}.` });
  }

  // --- Habilidades, poderes e rituais ---------------------------------------------
  if (rules.abilities.enabled) {
    const r = rules.abilities;
    const over = (count: number, max: number | null, what: string, field: string) => {
      if (max !== null && count > max)
        push({ rule: "abilities", step: "habilidades", blocking: "always", field, message: `Você tem ${count} ${what}; o limite desta campanha é ${max}.` });
    };
    over(sheet.abilities.length, r.maxAbilities, "habilidades", "abilities");
    over(sheet.powers.length, r.maxPowers, "poderes", "powers");
    over(sheet.rituals.length, r.maxRituals, "rituais", "rituals");
    for (const rit of sheet.rituals)
      if (rit.circle > r.maxRitualCircle)
        push({ rule: "abilities", step: "habilidades", blocking: "always", field: `ritual.${rit.id}`, message: `O ritual "${rit.name}" é de ${rit.circle}º círculo; o máximo na criação é ${r.maxRitualCircle}º.` });
    if (sheet.rituals.length && r.ritualClasses.length && !(sheet.classId && r.ritualClasses.includes(sheet.classId))) {
      const names = r.ritualClasses.map((id) => rules.classes.list.find((c) => c.id === id)?.name ?? id).join(", ");
      push({ rule: "abilities", step: "habilidades", blocking: "always", field: "rituals", message: `Somente ${names} pode(m) começar com rituais.` });
    }
  }

  // --- Inventário ------------------------------------------------------------------
  if (rules.inventory.enabled) {
    const r = rules.inventory;
    if (derived.slotsUsed > derived.slots)
      push({ rule: "inventory", step: "inventario", blocking: "always", field: "inventory", message: `O inventário ocupa ${derived.slotsUsed} espaços, mas a carga máxima é ${derived.slots}.` });
    if (r.maxItems !== null && sheet.inventory.length > r.maxItems)
      push({ rule: "inventory", step: "inventario", blocking: "always", field: "inventory", message: `São permitidos no máximo ${r.maxItems} itens na criação.` });
    for (const item of sheet.inventory)
      if (item.category > r.maxCategory)
        push({ rule: "inventory", step: "inventario", blocking: "always", field: `item.${item.id}`, message: `"${item.name}" é categoria ${CATEGORY_LABELS[item.category]}; o máximo na criação é ${CATEGORY_LABELS[r.maxCategory]}.` });
  }

  // --- Campos obrigatórios -----------------------------------------------------------
  if (rules.requiredFields.enabled) {
    const r = rules.requiredFields;
    const req = (on: boolean, value: string, step: StepKey, field: string, label: string) => {
      if (on && !value.trim()) push({ rule: "requiredFields", step, blocking: "submit", field, message: `${label} é obrigatório(a) nesta campanha.` });
    };
    if (r.image && !ctx.hasImage)
      push({ rule: "requiredFields", step: "identidade", blocking: "submit", field: "image", message: "A imagem do personagem é obrigatória nesta campanha." });
    req(r.age, sheet.identity.age, "identidade", "identity.age", "Idade");
    req(r.playerName, sheet.identity.playerName, "identidade", "identity.playerName", "Nome do jogador");
    req(r.appearance, sheet.identity.appearance, "detalhes", "identity.appearance", "Aparência");
    req(r.personality, sheet.identity.personality, "detalhes", "identity.personality", "Personalidade");
    req(r.history, sheet.identity.history, "detalhes", "identity.history", "História");
    req(r.objective, sheet.identity.objective, "detalhes", "identity.objective", "Objetivo");
    for (const f of r.customFields)
      req(f.required, sheet.customAnswers[f.id] ?? "", "detalhes", `custom.${f.id}`, `"${f.label}"`);
  }

  // --- Restrições específicas --------------------------------------------------------
  if (rules.restrictions.enabled) {
    for (const item of rules.restrictions.items)
      if (!sheet.acknowledgements.includes(item.id))
        push({ rule: "restrictions", step: "detalhes", blocking: "submit", field: `restriction.${item.id}`, message: `Confirme a restrição: "${item.text}"` });
  }

  return issues;
}

export function blockingForSave(issues: Issue[]): Issue[] {
  return issues.filter((i) => i.blocking === "always");
}

export function issuesByStep(issues: Issue[]): Map<StepKey, Issue[]> {
  const map = new Map<StepKey, Issue[]>();
  for (const i of issues) map.set(i.step, [...(map.get(i.step) ?? []), i]);
  return map;
}
