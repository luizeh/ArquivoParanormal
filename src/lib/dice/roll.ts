import { z } from "zod";
import { ATTRIBUTES } from "@/lib/rules/catalog";
import type { PhysicalDie } from "./defs";

/** Dimensões da mesa, iguais na física (servidor) e no desenho (navegador). */
export const TABLE = { width: 20, depth: 12.5, rimHeight: 0.9 };
/** Taxa dos quadros gravados da simulação. */
export const TICK_RATE = 60;
export const MAX_DICE_PER_ROLL = 20;

export const ROLL_DICE = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"] as const;
export type RollDie = (typeof ROLL_DICE)[number];
export const SIDES: Record<RollDie, number> = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20, d100: 100 };

/** Dados físicos usados por cada tipo de rolagem (o d100 usa dois d10). */
export const PHYSICAL_FOR: Record<RollDie, PhysicalDie[]> = {
  d4: ["d4"],
  d6: ["d6"],
  d8: ["d8"],
  d10: ["d10"],
  d12: ["d12"],
  d20: ["d20"],
  d100: ["d10t", "d10"],
};

/** Estilo: "id" de um modelo, ou "id:#corpo:#números" com cores próprias. */
export const STYLE_PATTERN = /^[a-z]{2,20}(:#[0-9a-f]{6}:#[0-9a-f]{6})?$/;

export const rollInputSchema = z
  .object({
    dice: z
      .array(z.object({ type: z.enum(ROLL_DICE), count: z.number().int().min(1).max(MAX_DICE_PER_ROLL) }))
      .max(ROLL_DICE.length)
      .default([]),
    modifier: z.number().int().min(-999).max(999).default(0),
    style: z.string().regex(STYLE_PATTERN).catch("abissal"),
    /** Só vale para o mestre; jogadores sempre rolam em público. */
    visibility: z.enum(["public", "private"]).default("public"),
    characterId: z.string().max(60).nullable().default(null),
    /** Teste pela ficha: os dados são definidos no servidor a partir da ficha. */
    test: z.object({ attribute: z.enum(ATTRIBUTES).optional(), skill: z.string().max(40).optional() }).nullable().default(null),
  })
  .refine((r) => r.test || r.dice.length > 0, "Escolha pelo menos um dado.")
  .refine((r) => physicalCount(r.dice) <= MAX_DICE_PER_ROLL, `No máximo ${MAX_DICE_PER_ROLL} dados por vez (o d100 conta como dois).`);
export type RollInput = z.input<typeof rollInputSchema>;

export function physicalCount(dice: { type: RollDie; count: number }[]): number {
  return dice.reduce((s, d) => s + d.count * PHYSICAL_FOR[d.type].length, 0);
}

export type Keep = "highest" | "lowest";

export function formatRoll(r: { dice: { type: RollDie; count: number; keep?: Keep }[]; modifier: number }): string {
  const dice = r.dice.map((d) => `${d.count}${d.type}${d.keep ? (d.keep === "highest" ? " (maior)" : " (menor)") : ""}`).join(" + ");
  return r.modifier ? `${dice} ${r.modifier > 0 ? "+" : "−"} ${Math.abs(r.modifier)}` : dice;
}

/** Quadros: [tick, px, py, pz, qx, qy, qz, qw] repetidos; posição ×1000 e rotação ×10000, inteiros. */
export type PlaybackDie = {
  type: PhysicalDie;
  /** Índice da face (ou vértice) que ficou para cima. */
  up: number;
  label: string;
  /** Texto mostrado acima do dado (no d10 sozinho, "0" vale 10). */
  display: string;
  frames: number[];
  /** Rotação de simetria aplicada ao modelo para mostrar o resultado oficial. */
  relabel: [number, number, number, number];
};

export type Impact = { t: number; die: number; kind: "table" | "wall" | "die"; strength: number };

export type Playback = { ticks: number; dice: PlaybackDie[]; impacts: Impact[] };

/** Valores de um grupo; com `keep`, vale só o maior (ou o menor). */
export type RollGroup = { type: RollDie; values: number[]; keep?: Keep };

export const groupValue = (g: RollGroup) =>
  g.keep === "highest" ? Math.max(...g.values) : g.keep === "lowest" ? Math.min(...g.values) : g.values.reduce((a, b) => a + b, 0);

/** Registro de uma rolagem, como aparece no histórico. */
export type RollRecord = {
  id: string;
  user: { id: string; name: string };
  character: { id: string | null; name: string } | null;
  visibility: "public" | "private";
  label: string;
  notation: string;
  groups: RollGroup[];
  modifier: number;
  total: number;
  style: string;
  createdAt: string;
};

/** Rolagem ao vivo: o registro mais a trajetória para animar. */
export type RollEvent = RollRecord & { playback: Playback };

export type Participant = { userId: string; name: string; role: "master" | "player" };

export const POS_SCALE = 1000;
export const ROT_SCALE = 10000;
export const FRAME_STRIDE = 8;
