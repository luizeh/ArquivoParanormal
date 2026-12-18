import { randomInt } from "node:crypto";
import { dieDef, indexOfLabel, symmetryRotation, type PhysicalDie } from "@/lib/dice/defs";
import {
  PHYSICAL_FOR,
  SIDES,
  STYLE_PATTERN,
  formatRoll,
  groupValue,
  rollInputSchema,
  type Keep,
  type RollDie,
  type RollEvent,
  type RollGroup,
  type RollRecord,
} from "@/lib/dice/roll";
import { ATTRIBUTE_LABELS, DEGREE_LABELS, type AttributeKey, type Degree } from "@/lib/rules/catalog";
import { skillSummary } from "@/lib/rules/engine";
import { requireMember } from "../campaigns";
import { accessCharacter, rulesFor } from "../characters";
import { all, get, newId, now, run } from "../db";
import { forbidden, invalid } from "../errors";
import { simulateThrow } from "./physics";
import { publish } from "./room";

/** Rótulos que os dados físicos devem mostrar para um valor oficial. */
function labelsFor(type: RollDie, value: number): string[] {
  if (type === "d100") {
    const tens = Math.floor((value % 100) / 10);
    return [`${tens}0`, String(value % 10)];
  }
  if (type === "d10") return [String(value % 10)];
  return [String(value)];
}

const g = globalThis as unknown as { __diceLastRoll?: Map<string, number> };
const lastRoll = (g.__diceLastRoll ??= new Map());

type Character = ReturnType<typeof accessCharacter>["character"];

/**
 * Teste pela ficha (regra de Ordem Paranormal): rola tantos d20 quanto o valor do atributo e
 * fica com o maior; com atributo 0, rola 2d20 e fica com o menor. Perícia treinada soma +5/+10/+15.
 * Tudo calculado a partir da ficha salva, nunca de valores enviados pelo navegador.
 */
function testDice(character: Character, test: { attribute?: AttributeKey; skill?: string }) {
  const sheet = character.sheet;
  const rules = rulesFor(character).config;
  let attribute = test.attribute;
  let bonus = 0;
  let label: string;
  if (test.skill) {
    const skill = rules.skills.catalog.find((s) => s.key === test.skill);
    if (!skill) throw invalid("Perícia desconhecida.");
    attribute = skill.attr;
    const trained = skillSummary(rules, sheet).trained.get(skill.key);
    if (trained) bonus = DEGREE_LABELS[trained.degree as Degree].bonus;
    label = `${skill.name} (${ATTRIBUTE_LABELS[attribute].short})`;
  } else if (attribute) {
    label = `Teste de ${ATTRIBUTE_LABELS[attribute].name}`;
  } else {
    throw invalid("Escolha um atributo ou uma perícia.");
  }
  const value = Math.max(0, Math.min(sheet.attributes[attribute], 10));
  const keep: Keep = value > 0 ? "highest" : "lowest";
  return { dice: [{ type: "d20" as const, count: value > 0 ? value : 2, keep }], bonus, label };
}

/**
 * Rolagem oficial: o resultado vem de `crypto.randomInt` e a física é ajustada a ele girando
 * o modelo por uma simetria do dado. Depois é salva e enviada à sala: pública para todos,
 * secreta só para as conexões do próprio mestre.
 */
export async function rollDice(userId: string, campaignId: string, input: unknown): Promise<RollEvent> {
  const { role } = requireMember(userId, campaignId);
  const parsed = rollInputSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues[0].message);
  const req = parsed.data;

  let character: Character | null = null;
  if (req.characterId) {
    const access = accessCharacter(userId, req.characterId);
    if (access.character.campaign_id !== campaignId || !(access.isOwner || access.role === "master")) throw forbidden("Você não pode rolar por este personagem.");
    character = access.character;
  }

  let dice: { type: RollDie; count: number; keep?: Keep }[] = req.dice;
  let modifier = req.modifier;
  let label = "";
  if (req.test) {
    if (!character) throw invalid("Escolha o personagem para fazer o teste.");
    const t = testDice(character, req.test);
    dice = t.dice;
    modifier += t.bonus;
    label = t.label;
  }

  const time = Date.now();
  if (time - (lastRoll.get(userId) ?? 0) < 800) throw invalid("Calma: espere os dados pararem.");
  lastRoll.set(userId, time);

  const groups: RollGroup[] = dice.map((d) => ({
    type: d.type,
    values: Array.from({ length: d.count }, () => randomInt(1, SIDES[d.type] + 1)),
    ...(d.keep ? { keep: d.keep } : {}),
  }));
  const physical: { type: PhysicalDie; label: string; display: string }[] = groups.flatMap((grp) =>
    grp.values.flatMap((value) =>
      PHYSICAL_FOR[grp.type].map((type, i) => {
        const face = labelsFor(grp.type, value)[i];
        return { type, label: face, display: grp.type === "d10" ? String(value) : face };
      }),
    ),
  );

  const sim = await simulateThrow(physical.map((p) => p.type));
  const playbackDice = sim.dice.map((d, i) => {
    const def = dieDef(d.type);
    const q = symmetryRotation(def, indexOfLabel(def, physical[i].label), d.up);
    return { type: d.type, up: d.up, label: physical[i].label, display: physical[i].display, frames: d.frames, relabel: [q.x, q.y, q.z, q.w] as [number, number, number, number] };
  });

  const user = get<{ name: string; dice_style: string }>("SELECT name, dice_style FROM users WHERE id = ?", userId)!;
  const record: RollRecord = {
    id: newId(),
    user: { id: userId, name: user.name },
    character: character ? { id: character.id, name: character.sheet.identity.name || character.name } : null,
    visibility: role === "master" ? req.visibility : "public",
    label,
    notation: formatRoll({ dice, modifier }),
    groups,
    modifier,
    total: groups.reduce((s, grp) => s + groupValue(grp), 0) + modifier,
    style: req.style,
    createdAt: now(),
  };

  run(
    `INSERT INTO dice_rolls (id, campaign_id, user_id, character_id, character_name, visibility, label, notation, result, total, style, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.id, campaignId, userId, record.character?.id ?? null, record.character?.name ?? "", record.visibility, record.label, record.notation,
    JSON.stringify({ groups, modifier }), record.total, record.style, record.createdAt,
  );
  if (user.dice_style !== req.style) run("UPDATE users SET dice_style = ? WHERE id = ?", req.style, userId);

  const event: RollEvent = { ...record, playback: { ticks: sim.ticks, dice: playbackDice, impacts: sim.impacts } };
  publish(campaignId, "roll", event, record.visibility === "private" ? (c) => c.userId === userId : undefined);
  return event;
}

type RollRow = { id: string; user_id: string; user_name: string; character_id: string | null; character_name: string; visibility: "public" | "private"; label: string; notation: string; result: string; total: number; style: string; created_at: string };

const toRecord = (r: RollRow): RollRecord => {
  const { groups, modifier } = JSON.parse(r.result) as { groups: RollGroup[]; modifier: number };
  return {
    id: r.id,
    user: { id: r.user_id, name: r.user_name },
    character: r.character_name ? { id: r.character_id, name: r.character_name } : null,
    visibility: r.visibility,
    label: r.label,
    notation: r.notation,
    groups,
    modifier,
    total: r.total,
    style: r.style,
    createdAt: r.created_at,
  };
};

/** Histórico: o público para todos; o secreto só com as rolagens secretas do próprio mestre. */
export function rollHistory(userId: string, campaignId: string, limit = 60): { public: RollRecord[]; private: RollRecord[] } {
  const { role } = requireMember(userId, campaignId);
  const q = (visibility: "public" | "private", extra = "", ...args: string[]) =>
    all<RollRow>(
      `SELECT d.*, u.name AS user_name FROM dice_rolls d JOIN users u ON u.id = d.user_id
       WHERE d.campaign_id = ? AND d.visibility = ? ${extra} ORDER BY d.created_at DESC LIMIT ${limit}`,
      campaignId, visibility, ...args,
    ).map(toRecord);
  return { public: q("public"), private: role === "master" ? q("private", "AND d.user_id = ?", userId) : [] };
}

export function saveDiceStyle(userId: string, style: string) {
  if (!STYLE_PATTERN.test(style)) throw invalid("Estilo inválido.");
  run("UPDATE users SET dice_style = ? WHERE id = ?", style, userId);
}

export function diceStyleOf(userId: string): string {
  return get<{ dice_style: string }>("SELECT dice_style FROM users WHERE id = ?", userId)?.dice_style ?? "";
}

/** Personagens pelos quais o usuário pode rolar, com o que a tela de testes precisa. */
export function rollableCharacters(userId: string, campaignId: string) {
  const { role } = requireMember(userId, campaignId);
  const rows = all<{ id: string }>(
    role === "master" ? "SELECT id FROM characters WHERE campaign_id = ? ORDER BY name" : "SELECT id FROM characters WHERE campaign_id = ? AND owner_id = ? ORDER BY name",
    ...(role === "master" ? [campaignId] : [campaignId, userId]),
  );
  return rows.map(({ id }) => {
    const { character } = accessCharacter(userId, id);
    const rules = rulesFor(character).config;
    const trained = skillSummary(rules, character.sheet).trained;
    return {
      id,
      name: character.sheet.identity.name || character.name || "Sem nome",
      owner: character.owner_name,
      attributes: character.sheet.attributes,
      skills: rules.skills.catalog.map((s) => {
        const t = trained.get(s.key);
        return { key: s.key, name: s.name, attr: s.attr, bonus: t ? DEGREE_LABELS[t.degree as Degree].bonus : 0 };
      }),
    };
  });
}
export type RollableCharacter = ReturnType<typeof rollableCharacters>[number];
