import { z } from "zod";
import { ATTRIBUTES, DEFAULT_SKILLS, type StepKey } from "./catalog";

const id = z.string().trim().min(1).max(60);
const text = (max: number) => z.string().max(max).default("");
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const skillKey = z.string().min(1).max(40);

const statFormula = z.object({
  base: int(0, 200),
  perLevel: int(0, 50),
});

export const trailSchema = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  description: text(4000),
});

export const classSchema = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  description: text(4000),
  hp: statFormula,
  pe: statFormula,
  san: statFormula,
  /** Perícias treinadas automaticamente. */
  fixedSkills: z.array(skillKey).max(40).default([]),
  /** Grupos "escolha N entre ...", ex.: Luta ou Pontaria. */
  skillGroups: z
    .array(z.object({ options: z.array(skillKey).min(1).max(40), count: int(1, 10) }))
    .max(10)
    .default([]),
  /** Perícias livres concedidas pela classe (somadas ao INT, se configurado). */
  extraSkills: int(0, 40),
  trails: z.array(trailSchema).max(30).default([]),
});

export const originSchema = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  description: text(4000),
  skills: z.array(skillKey).max(10).default([]),
  powerName: text(120),
  powerDescription: text(4000),
});

export const customFieldSchema = z.object({
  id,
  label: z.string().trim().min(1).max(200),
  help: text(1000),
  required: z.boolean().default(false),
  multiline: z.boolean().default(true),
});

export const restrictionSchema = z.object({
  id,
  text: z.string().trim().min(1).max(1000),
});

export const skillDefSchema = z.object({
  key: skillKey,
  name: z.string().trim().min(1).max(60),
  attr: z.enum(ATTRIBUTES),
});

const nullableLimit = int(0, 999).nullable().default(null);

export const rulesetSchema = z
  .object({
    /** Interruptor geral: "Validar criação de personagens". */
    validationEnabled: z.boolean().default(true),

    attributes: z.object({
      enabled: z.boolean().default(true),
      base: int(0, 10),
      points: int(0, 60),
      min: int(0, 10),
      max: int(0, 10),
      /** Quantos atributos podem ficar abaixo do valor inicial (devolvendo pontos). */
      maxReductions: int(0, 5),
      requireAllSpent: z.boolean().default(true),
    }),

    nex: z.object({
      enabled: z.boolean().default(true),
      min: int(0, 99),
      max: int(0, 99),
    }),

    origins: z.object({
      enabled: z.boolean().default(true),
      required: z.boolean().default(true),
      allowCustom: z.boolean().default(false),
      customSkillCount: int(0, 10),
      list: z.array(originSchema).max(200).default([]),
    }),

    classes: z.object({
      enabled: z.boolean().default(true),
      required: z.boolean().default(true),
      allowMundano: z.boolean().default(false),
      mundano: z.object({ hp: statFormula, pe: statFormula, san: statFormula, extraSkills: int(0, 40) }),
      trailMinNex: int(0, 99),
      list: z.array(classSchema).max(30).default([]),
    }),

    skills: z.object({
      enabled: z.boolean().default(true),
      catalog: z.array(skillDefSchema).min(1).max(80),
      /** "class": a classe define as escolhas livres; "custom": valor fixo da campanha. */
      pickSource: z.enum(["class", "custom"]).default("class"),
      customPicks: int(0, 40),
      addIntellect: z.boolean().default(true),
      maxDegree: int(1, 3),
      /** Pontos para promover perícias além de Treinado (Veterano custa 1, Expert custa 2). */
      upgradePoints: int(0, 40),
      requireAllPicks: z.boolean().default(true),
    }),

    stats: z.object({
      enabled: z.boolean().default(true),
      /** auto: PV/PE/SAN calculados pela classe. manual: o jogador informa. */
      mode: z.enum(["auto", "manual"]).default("auto"),
      hpAddsVigor: z.boolean().default(true),
      peAddsPresence: z.boolean().default(true),
    }),

    abilities: z.object({
      enabled: z.boolean().default(true),
      maxAbilities: nullableLimit,
      maxPowers: nullableLimit,
      maxRituals: nullableLimit,
      maxRitualCircle: int(1, 4),
      /** Classes que podem ter rituais na criação. Vazio = qualquer classe. */
      ritualClasses: z.array(id).max(30).default([]),
    }),

    inventory: z.object({
      enabled: z.boolean().default(true),
      slotsBase: int(0, 100),
      slotsPerStrength: int(0, 50),
      slotsMin: int(0, 100),
      maxCategory: int(0, 4),
      maxItems: nullableLimit,
    }),

    requiredFields: z.object({
      enabled: z.boolean().default(true),
      image: z.boolean().default(false),
      age: z.boolean().default(false),
      playerName: z.boolean().default(false),
      appearance: z.boolean().default(false),
      personality: z.boolean().default(false),
      history: z.boolean().default(false),
      objective: z.boolean().default(false),
      customFields: z.array(customFieldSchema).max(30).default([]),
    }),

    restrictions: z.object({
      enabled: z.boolean().default(true),
      items: z.array(restrictionSchema).max(30).default([]),
    }),

    /** Orientações exibidas no topo de cada etapa do formulário. */
    guidance: z.object({
      general: text(4000),
      identidade: text(2000),
      atributos: text(2000),
      origem: text(2000),
      classe: text(2000),
      pericias: text(2000),
      habilidades: text(2000),
      inventario: text(2000),
      detalhes: text(2000),
    }),
  })
  .superRefine((r, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });

    if (r.attributes.min > r.attributes.max)
      issue(["attributes", "min"], "O mínimo dos atributos não pode ser maior que o máximo.");
    if (r.attributes.base < r.attributes.min || r.attributes.base > r.attributes.max)
      issue(["attributes", "base"], "O valor inicial precisa estar entre o mínimo e o máximo.");
    if (r.nex.min > r.nex.max) issue(["nex", "min"], "O NEX mínimo não pode ser maior que o máximo.");

    const skillKeys = new Set(r.skills.catalog.map((s) => s.key));
    if (skillKeys.size !== r.skills.catalog.length)
      issue(["skills", "catalog"], "Existem perícias com identificador repetido.");

    const checkSkills = (keys: string[], path: (string | number)[]) => {
      for (const k of keys) if (!skillKeys.has(k)) issue(path, `Perícia desconhecida: ${k}.`);
    };

    const unique = (ids: string[], path: (string | number)[], what: string) => {
      if (new Set(ids).size !== ids.length) issue(path, `Existem ${what} com identificador repetido.`);
    };
    unique(r.origins.list.map((o) => o.id), ["origins", "list"], "origens");
    unique(r.classes.list.map((c) => c.id), ["classes", "list"], "classes");
    unique(r.requiredFields.customFields.map((c) => c.id), ["requiredFields", "customFields"], "campos");
    unique(r.restrictions.items.map((c) => c.id), ["restrictions", "items"], "restrições");

    r.origins.list.forEach((o, i) => checkSkills(o.skills, ["origins", "list", i, "skills"]));
    r.classes.list.forEach((c, i) => {
      if (c.id === MUNDANO_ID) issue(["classes", "list", i, "id"], `"${MUNDANO_ID}" é um identificador reservado.`);
      checkSkills(c.fixedSkills, ["classes", "list", i, "fixedSkills"]);
      c.skillGroups.forEach((g, gi) => {
        checkSkills(g.options, ["classes", "list", i, "skillGroups", gi]);
        if (g.count > g.options.length)
          issue(["classes", "list", i, "skillGroups", gi], `O grupo de perícias de ${c.name} pede mais escolhas do que opções.`);
      });
      unique(c.trails.map((t) => t.id), ["classes", "list", i, "trails"], "trilhas");
    });
  });

export type Ruleset = z.infer<typeof rulesetSchema>;
export type RulesetInput = z.input<typeof rulesetSchema>;
export type ClassDef = z.infer<typeof classSchema>;
export type OriginDef = z.infer<typeof originSchema>;
export type GuidanceKey = Exclude<StepKey, "revisao"> | "general";

export const MUNDANO_ID = "mundano";

/** Regras em branco: nada pré-definido além do catálogo de perícias. */
export function blankRuleset(): Ruleset {
  return rulesetSchema.parse({
    validationEnabled: true,
    attributes: { base: 1, points: 4, min: 0, max: 3, maxReductions: 1 },
    nex: { min: 5, max: 5 },
    origins: { customSkillCount: 2, allowCustom: true, list: [] },
    classes: {
      allowMundano: true,
      mundano: { hp: { base: 8, perLevel: 2 }, pe: { base: 1, perLevel: 1 }, san: { base: 8, perLevel: 2 }, extraSkills: 3 },
      trailMinNex: 10,
      list: [],
    },
    skills: { catalog: DEFAULT_SKILLS, customPicks: 3, maxDegree: 1, upgradePoints: 0 },
    stats: {},
    abilities: { maxRitualCircle: 1 },
    inventory: { slotsBase: 0, slotsPerStrength: 5, slotsMin: 2, maxCategory: 1 },
    requiredFields: {},
    restrictions: {},
    guidance: {},
  });
}

/**
 * Modelo inicial baseado na estrutura do livro básico de Ordem Paranormal.
 * É apenas um ponto de partida: o mestre revisa e adapta tudo em "Regras de criação".
 */
export function ordemParanormalTemplate(): Ruleset {
  const r = blankRuleset();
  r.origins.allowCustom = false;
  r.origins.list = (
    [
      ["Acadêmico", ["ciencias", "investigacao"]],
      ["Agente de Saúde", ["intuicao", "medicina"]],
      ["Amnésico", []],
      ["Artista", ["artes", "enganacao"]],
      ["Atleta", ["acrobacia", "atletismo"]],
      ["Chef", ["fortitude", "profissao"]],
      ["Criminoso", ["crime", "furtividade"]],
      ["Cultista Arrependido", ["ocultismo", "religiao"]],
      ["Desgarrado", ["fortitude", "sobrevivencia"]],
      ["Engenheiro", ["profissao", "tecnologia"]],
      ["Executivo", ["diplomacia", "profissao"]],
      ["Investigador", ["investigacao", "percepcao"]],
      ["Lutador", ["luta", "reflexos"]],
      ["Magnata", ["diplomacia", "pilotagem"]],
      ["Mercenário", ["iniciativa", "intimidacao"]],
      ["Militar", ["pontaria", "tatica"]],
      ["Operário", ["fortitude", "profissao"]],
      ["Policial", ["percepcao", "pontaria"]],
      ["Religioso", ["religiao", "vontade"]],
      ["Servidor Público", ["intuicao", "vontade"]],
      ["Teórico da Conspiração", ["investigacao", "ocultismo"]],
      ["T.I.", ["investigacao", "tecnologia"]],
      ["Trabalhador Rural", ["adestramento", "sobrevivencia"]],
      ["Trambiqueiro", ["crime", "enganacao"]],
      ["Universitário", ["atualidades", "investigacao"]],
      ["Vítima", ["reflexos", "vontade"]],
    ] as const
  ).map(([name, skills]) => ({
    id: name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    description: "",
    skills: [...skills],
    powerName: "",
    powerDescription: "",
  }));

  const trail = (name: string) => ({
    id: name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    description: "",
  });

  r.classes.list = [
    {
      id: "combatente",
      name: "Combatente",
      description: "",
      hp: { base: 20, perLevel: 4 },
      pe: { base: 2, perLevel: 2 },
      san: { base: 12, perLevel: 3 },
      fixedSkills: [],
      skillGroups: [
        { options: ["luta", "pontaria"], count: 1 },
        { options: ["fortitude", "reflexos"], count: 1 },
      ],
      extraSkills: 1,
      trails: ["Aniquilador", "Comandante de Campo", "Guerreiro", "Operações Especiais", "Tropa de Choque"].map(trail),
    },
    {
      id: "especialista",
      name: "Especialista",
      description: "",
      hp: { base: 16, perLevel: 3 },
      pe: { base: 3, perLevel: 3 },
      san: { base: 16, perLevel: 4 },
      fixedSkills: [],
      skillGroups: [],
      extraSkills: 7,
      trails: ["Atirador de Elite", "Infiltrador", "Médico de Campo", "Negociador", "Técnico"].map(trail),
    },
    {
      id: "ocultista",
      name: "Ocultista",
      description: "",
      hp: { base: 12, perLevel: 2 },
      pe: { base: 4, perLevel: 4 },
      san: { base: 20, perLevel: 5 },
      fixedSkills: ["ocultismo", "vontade"],
      skillGroups: [],
      extraSkills: 3,
      trails: ["Conduíte", "Flagelador", "Graduado", "Intuitivo", "Lâmina Paranormal"].map(trail),
    },
  ];
  r.classes.allowMundano = false;
  r.skills.pickSource = "class";
  r.abilities.ritualClasses = ["ocultista"];
  return rulesetSchema.parse(r);
}
