import { z } from "zod";
import { ATTRIBUTES, ELEMENTS } from "./catalog";

/**
 * Esquema de integridade da ficha. Estas validações são técnicas e NUNCA são desativadas
 * pelo interruptor de regras da campanha: tipos, tamanhos e limites absolutos.
 */

const str = (max: number) => z.string().max(max, `Texto muito longo (máximo ${max} caracteres).`).default("");
// Nome vazio é aceito no rascunho; o motor de regras exige o nome antes do envio.
const entryName = z.string().max(120).default("");

export const HARD_LIMITS = {
  attribute: { min: 0, max: 10 },
  nex: { min: 0, max: 99 },
  listItems: 100,
};

const featureSchema = z.object({
  id: z.string().min(1).max(40),
  name: entryName,
  description: str(4000),
});

const ritualSchema = featureSchema.extend({
  element: z.enum(ELEMENTS).default("Conhecimento"),
  circle: z.number().int().min(1).max(4).default(1),
});

const itemSchema = featureSchema.extend({
  category: z.number().int().min(0).max(4).default(0),
  slots: z.number().min(0).max(20).default(1),
  quantity: z.number().int().min(1).max(999).default(1),
});

export const sheetSchema = z.object({
  identity: z
    .object({
      name: str(80),
      playerName: str(80),
      age: str(20),
      appearance: str(6000),
      personality: str(6000),
      history: str(30000),
      objective: str(6000),
    })
    .default({ name: "", playerName: "", age: "", appearance: "", personality: "", history: "", objective: "" }),
  nex: z.number().int().min(HARD_LIMITS.nex.min).max(HARD_LIMITS.nex.max).default(5),
  attributes: z
    .object(
      Object.fromEntries(
        ATTRIBUTES.map((a) => [a, z.number().int().min(HARD_LIMITS.attribute.min).max(HARD_LIMITS.attribute.max).default(1)]),
      ) as Record<(typeof ATTRIBUTES)[number], z.ZodDefault<z.ZodNumber>>,
    )
    .default({ agi: 1, for: 1, int: 1, pre: 1, vig: 1 }),
  originId: z.string().max(60).nullable().default(null),
  customOrigin: z
    .object({ name: str(80), description: str(4000), skills: z.array(z.string().max(40)).max(10).default([]) })
    .nullable()
    .default(null),
  classId: z.string().max(60).nullable().default(null),
  trailId: z.string().max(60).nullable().default(null),
  /** Escolhas feitas em cada grupo da classe (mesmo índice de skillGroups). */
  skillGroupPicks: z.array(z.array(z.string().max(40)).max(40)).max(10).default([]),
  /** Perícias escolhidas livremente. */
  freeSkills: z.array(z.string().max(40)).max(80).default([]),
  /** Grau acima de Treinado (2 = Veterano, 3 = Expert). Ausente = Treinado. */
  skillDegrees: z.record(z.string().max(40), z.number().int().min(1).max(3)).default({}),
  stats: z
    .object({
      hp: z.number().int().min(0).max(999).default(0),
      pe: z.number().int().min(0).max(999).default(0),
      san: z.number().int().min(0).max(999).default(0),
    })
    .default({ hp: 0, pe: 0, san: 0 }),
  abilities: z.array(featureSchema).max(HARD_LIMITS.listItems).default([]),
  powers: z.array(featureSchema).max(HARD_LIMITS.listItems).default([]),
  rituals: z.array(ritualSchema).max(HARD_LIMITS.listItems).default([]),
  inventory: z.array(itemSchema).max(HARD_LIMITS.listItems).default([]),
  notes: str(30000),
  customAnswers: z.record(z.string().max(60), z.string().max(6000)).default({}),
  acknowledgements: z.array(z.string().max(60)).max(60).default([]),
});

export type Sheet = z.infer<typeof sheetSchema>;
export type Feature = z.infer<typeof featureSchema>;
export type Ritual = z.infer<typeof ritualSchema>;
export type Item = z.infer<typeof itemSchema>;

export function emptySheet(): Sheet {
  return sheetSchema.parse({});
}

/** Lê uma ficha salva, completando campos novos com valores padrão. */
export function parseStoredSheet(json: string): Sheet {
  const parsed = sheetSchema.safeParse(JSON.parse(json));
  return parsed.success ? parsed.data : emptySheet();
}

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Dados inválidos.";
  const path = first.path.join(".");
  return path ? `${first.message} (${path})` : first.message;
}
