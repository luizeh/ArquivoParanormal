// Catálogo base do sistema Ordem Paranormal: apenas nomes e mecânicas estruturais.
// Tudo que é regra de mesa (pontos, limites, origens, classes) vive na configuração da campanha.

export const ATTRIBUTES = ["agi", "for", "int", "pre", "vig"] as const;
export type AttributeKey = (typeof ATTRIBUTES)[number];

export const ATTRIBUTE_LABELS: Record<AttributeKey, { short: string; name: string }> = {
  agi: { short: "AGI", name: "Agilidade" },
  for: { short: "FOR", name: "Força" },
  int: { short: "INT", name: "Intelecto" },
  pre: { short: "PRE", name: "Presença" },
  vig: { short: "VIG", name: "Vigor" },
};

export const DEGREES = [1, 2, 3] as const;
export type Degree = (typeof DEGREES)[number];
export const DEGREE_LABELS: Record<Degree, { name: string; bonus: number }> = {
  1: { name: "Treinado", bonus: 5 },
  2: { name: "Veterano", bonus: 10 },
  3: { name: "Expert", bonus: 15 },
};

export const ELEMENTS = ["Sangue", "Morte", "Conhecimento", "Energia", "Medo"] as const;

export const ITEM_CATEGORIES = [0, 1, 2, 3, 4] as const;
export const CATEGORY_LABELS = ["0", "I", "II", "III", "IV"];

export type SkillDef = { key: string; name: string; attr: AttributeKey };

export const DEFAULT_SKILLS: SkillDef[] = [
  { key: "acrobacia", name: "Acrobacia", attr: "agi" },
  { key: "adestramento", name: "Adestramento", attr: "pre" },
  { key: "artes", name: "Artes", attr: "pre" },
  { key: "atletismo", name: "Atletismo", attr: "for" },
  { key: "atualidades", name: "Atualidades", attr: "int" },
  { key: "ciencias", name: "Ciências", attr: "int" },
  { key: "crime", name: "Crime", attr: "agi" },
  { key: "diplomacia", name: "Diplomacia", attr: "pre" },
  { key: "enganacao", name: "Enganação", attr: "pre" },
  { key: "fortitude", name: "Fortitude", attr: "vig" },
  { key: "furtividade", name: "Furtividade", attr: "agi" },
  { key: "iniciativa", name: "Iniciativa", attr: "agi" },
  { key: "intimidacao", name: "Intimidação", attr: "pre" },
  { key: "intuicao", name: "Intuição", attr: "pre" },
  { key: "investigacao", name: "Investigação", attr: "int" },
  { key: "luta", name: "Luta", attr: "for" },
  { key: "medicina", name: "Medicina", attr: "int" },
  { key: "ocultismo", name: "Ocultismo", attr: "int" },
  { key: "percepcao", name: "Percepção", attr: "pre" },
  { key: "pilotagem", name: "Pilotagem", attr: "agi" },
  { key: "pontaria", name: "Pontaria", attr: "agi" },
  { key: "profissao", name: "Profissão", attr: "int" },
  { key: "reflexos", name: "Reflexos", attr: "agi" },
  { key: "religiao", name: "Religião", attr: "pre" },
  { key: "sobrevivencia", name: "Sobrevivência", attr: "int" },
  { key: "tatica", name: "Tática", attr: "int" },
  { key: "tecnologia", name: "Tecnologia", attr: "int" },
  { key: "vontade", name: "Vontade", attr: "pre" },
];

export const STEPS = [
  { key: "identidade", label: "Identidade" },
  { key: "atributos", label: "Atributos e NEX" },
  { key: "origem", label: "Origem" },
  { key: "classe", label: "Classe e trilha" },
  { key: "pericias", label: "Perícias" },
  { key: "habilidades", label: "Habilidades e rituais" },
  { key: "inventario", label: "Inventário" },
  { key: "detalhes", label: "Toques finais" },
  { key: "revisao", label: "Revisão" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

/** Nível de NEX: 5% → 1, 10% → 2 ... 95% → 19, 99% → 20. */
export function nexLevel(nex: number): number {
  if (nex >= 99) return 20;
  return Math.max(1, Math.floor(nex / 5));
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}
