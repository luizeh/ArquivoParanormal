import { z } from "zod";
import { ELEMENTS, slugify, type AttributeKey } from "@/lib/rules/catalog";
import { normalizeSheet } from "@/lib/rules/engine";
import { MUNDANO_ID, ordemParanormalTemplate, rulesetSchema, type Ruleset } from "@/lib/rules/ruleset";
import { emptySheet, sheetSchema, type Sheet } from "@/lib/rules/sheet";
import { createCampaign, saveRuleset } from "./campaigns";
import { setCampaignCover } from "./covers";
import { newId, now, run, tx } from "./db";
import { invalid } from "./errors";
import { storeImage } from "./uploads";

/**
 * Importação de campanhas exportadas do C.R.I.S. (Firestore).
 * O arquivo vem do navegador do usuário: tratamos tudo como dado não confiável,
 * lendo apenas os campos conhecidos e limitando tamanhos.
 */

// ---------------------------------------------------------------------------
// Formato do arquivo (somente o que usamos; o resto é ignorado)
// ---------------------------------------------------------------------------

const anyText = z.unknown().optional().transform((v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : ""));
const anyNum = z.unknown().optional().transform((v) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : 0;
});
const loose = <T extends z.ZodRawShape>(shape: T) => z.object(shape).loose();
const list = <T extends z.ZodType>(item: T) => z.array(z.unknown()).catch([]).transform((arr) => arr.slice(0, 200).flatMap((x) => {
  const p = item.safeParse(x);
  return p.success ? [p.data as z.infer<T>] : [];
}));

const crisCharacterSchema = loose({
  id: anyText,
  name: anyText,
  player: anyText,
  nex: anyText,
  className: anyText,
  backgroundName: anyText,
  trail: anyText.optional(),
  trailName: anyText.optional(),
  trilha: anyText.optional(),
  maxPv: anyNum,
  maxPe: anyNum,
  maxSan: anyNum,
  sheetPictureURL: anyText,
  attributes: loose({ str: anyNum, dex: anyNum, int: anyNum, con: anyNum, pre: anyNum }).catch({ str: 1, dex: 1, int: 1, con: 1, pre: 1 }),
  description: loose({ anotation: anyText, physical: anyText, personal: anyText, history: anyText, goal: anyText }).catch({ anotation: "", physical: "", personal: "", history: "", goal: "" }),
  skills: list(loose({ name: anyText, attribute: anyText, trainingDegree: anyText })),
  powers: list(loose({ name: anyText, description: anyText })),
  rituals: list(loose({ name: anyText, description: anyText, element: anyText, circle: anyText, execution: anyText, range: anyText, target: anyText, duration: anyText, resistance: anyText })),
  inventory: list(loose({
    name: anyText, description: anyText, category: anyText, slots: anyNum, quantity: anyNum.optional(),
    type: anyText, handling: anyText, damage: anyText, damageType: anyText, criticalRange: anyText, criticalMult: anyText, range: anyText,
  })),
});
export type CrisCharacter = z.infer<typeof crisCharacterSchema>;

const crisCampaignSchema = loose({
  id: anyText,
  name: anyText,
  description: anyText,
  pictureURL: anyText,
  characters: list(crisCharacterSchema),
});

export const crisExportSchema = loose({
  source: z.literal("cris"),
  campaigns: list(crisCampaignSchema),
  ownCharacters: list(crisCharacterSchema),
});
export type CrisExport = z.infer<typeof crisExportSchema>;

// ---------------------------------------------------------------------------
// Conversões
// ---------------------------------------------------------------------------

/** O C.R.I.S. usa um editor rico (HTML). Convertemos para texto simples. */
export function htmlToText(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Monta "Rótulo: valor" para os detalhes que o C.R.I.S. guarda em campos separados. */
function details(pairs: [string, string][], body: string): string {
  const head = pairs.filter(([, v]) => v.trim()).map(([k, v]) => `${k}: ${v.trim()}`).join(" · ");
  return [head, htmlToText(body)].filter(Boolean).join("\n\n");
}

const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max) : s);
const norm = (s: string) => slugify(s.trim());
const ATTR_FROM_CRIS: Record<string, AttributeKey> = { AGI: "agi", FOR: "for", INT: "int", PRE: "pre", VIG: "vig" };
const CATEGORY: Record<string, number> = { "0": 0, I: 1, II: 2, III: 3, IV: 4, "1": 1, "2": 2, "3": 3, "4": 4 };
const DEGREE: Record<string, number> = { "5": 1, "10": 2, "15": 3 };

function parseNex(v: string): number {
  const n = Number.parseInt(v.replace("%", ""), 10);
  if (!Number.isFinite(n)) return 5;
  if (n >= 99) return 99;
  return Math.max(0, Math.min(95, Math.round(n / 5) * 5));
}

const clampAttr = (n: number) => Math.max(0, Math.min(10, Math.round(n)));
const trailOf = (c: CrisCharacter) => (c.trail || c.trailName || c.trilha || "").trim();

/**
 * Ajusta as regras da campanha importada para conhecer tudo que as fichas usam:
 * origens, classes, trilhas e perícias que não existirem no modelo são adicionadas.
 */
export function rulesForImport(characters: CrisCharacter[]): Ruleset {
  const r = ordemParanormalTemplate();
  // Preserva PV/PE/SAN exatamente como estavam no C.R.I.S.
  r.stats.mode = "manual";

  const uniqueId = (raw: string, taken: string[], max = 60) => {
    const base = clip(raw, max - 4) || `item-${taken.length + 1}`;
    let id = base;
    let i = 2;
    while (taken.includes(id)) id = `${base}-${i++}`;
    return id;
  };

  for (const c of characters) {
    for (const s of c.skills) {
      if (!s.name.trim() || r.skills.catalog.length >= 80 || r.skills.catalog.some((k) => norm(k.name) === norm(s.name))) continue;
      r.skills.catalog.push({ key: uniqueId(norm(s.name), r.skills.catalog.map((k) => k.key), 40), name: clip(s.name.trim(), 60), attr: ATTR_FROM_CRIS[s.attribute.toUpperCase()] ?? "int" });
    }
    const bg = c.backgroundName.trim();
    if (bg && r.origins.list.length < 200 && !r.origins.list.some((o) => norm(o.name) === norm(bg)))
      r.origins.list.push({ id: uniqueId(norm(bg), r.origins.list.map((o) => o.id)), name: clip(bg, 80), description: "", skills: [], powerName: "", powerDescription: "" });

    const cls = c.className.trim();
    if (norm(cls) === MUNDANO_ID) r.classes.allowMundano = true;
    else if (cls && r.classes.list.length < 30 && !r.classes.list.some((k) => norm(k.name) === norm(cls)))
      r.classes.list.push({
        id: uniqueId(norm(cls), [...r.classes.list.map((k) => k.id), MUNDANO_ID]),
        name: clip(cls, 80),
        description: "Classe trazida de uma ficha do C.R.I.S. Revise os valores antes de usá-la em novas fichas.",
        hp: { base: 0, perLevel: 0 },
        pe: { base: 0, perLevel: 0 },
        san: { base: 0, perLevel: 0 },
        fixedSkills: [],
        skillGroups: [],
        extraSkills: 0,
        trails: [],
      });

    const trail = trailOf(c);
    const target = r.classes.list.find((k) => norm(k.name) === norm(cls));
    if (trail && target && target.trails.length < 30 && !target.trails.some((t) => norm(t.name) === norm(trail)))
      target.trails.push({ id: uniqueId(norm(trail), target.trails.map((t) => t.id)), name: clip(trail, 80), description: "" });
  }
  return rulesetSchema.parse(r);
}

export function mapCrisCharacter(c: CrisCharacter, rules: Ruleset): Sheet {
  const s = emptySheet();
  const d = c.description;
  s.identity = {
    name: clip(c.name.trim(), 80),
    playerName: clip(c.player.trim(), 80),
    age: "",
    appearance: clip(htmlToText(d.physical), 6000),
    personality: clip(htmlToText(d.personal), 6000),
    history: clip(htmlToText(d.history), 30000),
    objective: clip(htmlToText(d.goal), 6000),
  };
  s.notes = clip(htmlToText(d.anotation), 30000);
  s.nex = parseNex(c.nex);
  const a = c.attributes;
  s.attributes = { agi: clampAttr(a.dex), for: clampAttr(a.str), int: clampAttr(a.int), pre: clampAttr(a.pre), vig: clampAttr(a.con) };

  s.originId = rules.origins.list.find((o) => norm(o.name) === norm(c.backgroundName))?.id ?? null;
  const cls = rules.classes.list.find((k) => norm(k.name) === norm(c.className));
  s.classId = cls?.id ?? (norm(c.className) === MUNDANO_ID ? MUNDANO_ID : null);
  const trail = trailOf(c);
  s.trailId = cls?.trails.find((t) => norm(t.name) === norm(trail))?.id ?? null;

  const skillKey = (name: string) => rules.skills.catalog.find((k) => norm(k.name) === norm(name))?.key;
  const trained: string[] = [];
  for (const sk of c.skills) {
    const degree = DEGREE[sk.trainingDegree.trim()];
    const key = skillKey(sk.name);
    if (!degree || !key || trained.includes(key)) continue;
    trained.push(key);
    if (degree > 1) s.skillDegrees[key] = degree;
  }
  // Perícias treinadas que atendem às escolhas da classe (ex.: Luta ou Pontaria) vão para o grupo.
  const used = new Set<string>();
  s.skillGroupPicks = (cls?.skillGroups ?? []).map((g) => {
    const picks = g.options.filter((k) => trained.includes(k) && !used.has(k)).slice(0, g.count);
    picks.forEach((k) => used.add(k));
    return picks;
  });
  s.freeSkills = trained.filter((k) => !used.has(k)).slice(0, 80);

  s.stats = { hp: clampStat(c.maxPv), pe: clampStat(c.maxPe), san: clampStat(c.maxSan) };
  const entry = () => newId();
  s.powers = c.powers.filter((p) => p.name.trim()).slice(0, 100).map((p) => ({ id: entry(), name: clip(p.name.trim(), 120), description: clip(htmlToText(p.description), 4000) }));
  s.rituals = c.rituals.filter((p) => p.name.trim()).slice(0, 100).map((p) => {
    const known = (ELEMENTS as readonly string[]).includes(p.element.trim());
    return {
    id: entry(),
    name: clip(p.name.trim(), 120),
    description: clip(details([
      // Elementos fora da lista (ex.: "Varia") ficam registrados no texto.
      ["Elemento", known ? "" : p.element],
      ["Execução", p.execution], ["Alcance", p.range], ["Alvo", p.target], ["Duração", p.duration], ["Resistência", p.resistance],
    ], p.description), 4000),
    element: known ? (p.element.trim() as (typeof ELEMENTS)[number]) : "Conhecimento",
    circle: Math.max(1, Math.min(4, Number.parseInt(p.circle, 10) || 1)),
    };
  });
  s.inventory = c.inventory.filter((i) => i.name.trim()).slice(0, 100).map((i) => ({
    id: entry(),
    name: clip(i.name.trim(), 120),
    description: clip(details([
      ["Tipo", i.type], ["Empunhadura", i.handling], ["Dano", [i.damage, i.damageType].filter(Boolean).join(" ")],
      ["Crítico", i.damage ? [i.criticalRange, i.criticalMult && `x${i.criticalMult}`].filter(Boolean).join("/") : ""], ["Alcance", i.range],
    ], i.description), 4000),
    category: CATEGORY[i.category.trim().toUpperCase()] ?? 0,
    slots: Math.max(0, Math.min(20, i.slots)),
    quantity: Math.max(1, Math.min(999, Math.round(i.quantity ?? 1) || 1)),
  }));

  // Passa pelo esquema de integridade e pela normalização, como qualquer ficha salva.
  return normalizeSheet(rules, sheetSchema.parse(s));
}

const clampStat = (n: number) => Math.max(0, Math.min(999, Math.round(n)));

// ---------------------------------------------------------------------------
// Imagens (somente do armazenamento do Firebase)
// ---------------------------------------------------------------------------

const ALLOWED_IMAGE_HOSTS = new Set(["firebasestorage.googleapis.com", "storage.googleapis.com"]);

async function downloadImage(url: string): Promise<Uint8Array | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) return null;
  try {
    const res = await fetch(parsed, { signal: AbortSignal.timeout(15_000), redirect: "error" });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength > 0 && buf.byteLength <= 5 * 1024 * 1024 ? buf : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Importação
// ---------------------------------------------------------------------------

export type ImportResult = { campaignId: string; characters: number; images: number; warnings: string[] };

export async function importCrisCampaign(
  userId: string,
  input: unknown,
  opts: { campaignIndex: number | "own"; fetchImages?: boolean },
): Promise<ImportResult> {
  const parsed = crisExportSchema.safeParse(input);
  if (!parsed.success) throw invalid("Arquivo inválido: não parece uma exportação do C.R.I.S.");
  const data = parsed.data;

  const source =
    opts.campaignIndex === "own"
      ? { name: "Fichas importadas do C.R.I.S.", description: "", pictureURL: "", characters: data.ownCharacters }
      : data.campaigns[opts.campaignIndex];
  if (!source) throw invalid("Campanha não encontrada no arquivo.");
  if (!source.characters.length && opts.campaignIndex === "own") throw invalid("Nenhuma ficha no arquivo.");

  const warnings: string[] = [];
  const description = htmlToText(source.description);
  const created: { id: string; picture: string }[] = [];

  // Tudo ou nada: se algo falhar, nenhuma campanha pela metade fica para trás.
  const campaign = tx(() => {
    const campaign = createCampaign(userId, {
      name: source.name.trim().length >= 2 ? clip(source.name.trim(), 120) : "Campanha importada",
      description: clip(description, 2000),
      story: description.length > 2000 ? clip(description, 30000) : "",
      system: "Ordem Paranormal",
    });
    const version = saveRuleset(userId, campaign.id, rulesForImport(source.characters), "Ajustada para as fichas importadas do C.R.I.S.");

    for (const c of source.characters) {
      const sheet = mapCrisCharacter(c, version.config);
      if (!sheet.identity.name) sheet.identity.name = "Agente sem nome";
      const id = newId();
      const revId = newId();
      const ts = now();
      run(
        `INSERT INTO characters (id, campaign_id, owner_id, name, status, sheet, ruleset_version_id, approved_revision_id, submitted_once, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'approved', ?, ?, ?, 1, ?, ?)`,
        id, campaign.id, userId, sheet.identity.name, JSON.stringify(sheet), version.id, revId, ts, ts,
      );
      run(
        "INSERT INTO character_revisions (id, character_id, number, sheet, ruleset_version_id, actor_id, reason, created_at) VALUES (?, ?, 1, ?, ?, ?, 'imported', ?)",
        revId, id, JSON.stringify(sheet), version.id, userId, ts,
      );
      const player = c.player.trim();
      run(
        "INSERT INTO character_events (id, character_id, actor_id, kind, message, revision_id, created_at) VALUES (?, ?, ?, 'imported', ?, ?, ?)",
        newId(), id, userId, player ? `Jogador no C.R.I.S.: ${clip(player, 80)}` : "", revId, ts,
      );
      created.push({ id, picture: c.sheetPictureURL });
    }
    return campaign;
  });

  let images = 0;
  if (opts.fetchImages !== false) {
    for (const c of created) {
      if (!c.picture) continue;
      const bytes = await downloadImage(c.picture);
      try {
        if (!bytes) throw new Error();
        const up = storeImage(userId, campaign.id, bytes);
        run("UPDATE characters SET image_upload_id = ? WHERE id = ?", up.id, c.id);
        images++;
      } catch {
        warnings.push("Uma ou mais imagens de personagem não puderam ser baixadas; envie-as manualmente.");
      }
    }
    if (source.pictureURL) {
      const bytes = await downloadImage(source.pictureURL);
      try {
        if (!bytes) throw new Error();
        setCampaignCover(userId, campaign.id, bytes);
      } catch {
        warnings.push("A imagem de capa não pôde ser baixada.");
      }
    }
  }

  return { campaignId: campaign.id, characters: created.length, images, warnings: [...new Set(warnings)] };
}
