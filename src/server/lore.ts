import { z } from "zod";
import { all, get, newId, now, run } from "./db";
import { invalid, notFound } from "./errors";
import { requireMaster, requireMember } from "./campaigns";
import { deleteUpload, storeImage } from "./uploads";

export const LORE_CATEGORIES = {
  local: "Locais",
  organizacao: "Organizações",
  personagem: "Personagens importantes",
  evento: "Acontecimentos históricos",
  mundo: "Informações sobre o mundo",
  nota: "Anotações gerais",
} as const;
export type LoreCategory = keyof typeof LORE_CATEGORIES;

export const loreInputSchema = z.object({
  category: z.enum(Object.keys(LORE_CATEGORIES) as [LoreCategory, ...LoreCategory[]]),
  title: z.string().trim().min(1, "Dê um título.").max(160),
  summary: z.string().max(500).default(""),
  content: z.string().max(50000).default(""),
  visibility: z.enum(["public", "private"]),
});

export type LoreEntry = {
  id: string;
  campaign_id: string;
  category: LoreCategory;
  title: string;
  summary: string;
  content: string;
  visibility: "public" | "private";
  upload_id: string | null;
  created_at: string;
  updated_at: string;
};

export function listLore(userId: string, campaignId: string): LoreEntry[] {
  const { role } = requireMember(userId, campaignId);
  return all<LoreEntry>(
    `SELECT * FROM lore_entries WHERE campaign_id = ? ${role === "master" ? "" : "AND visibility = 'public'"} ORDER BY category, title COLLATE NOCASE`,
    campaignId,
  );
}

export function getLore(userId: string, entryId: string): { entry: LoreEntry; canEdit: boolean } {
  const entry = get<LoreEntry>("SELECT * FROM lore_entries WHERE id = ?", entryId);
  if (!entry) throw notFound("Registro não encontrado.");
  const { role } = requireMember(userId, entry.campaign_id);
  if (role !== "master" && entry.visibility !== "public") throw notFound("Registro não encontrado.");
  return { entry, canEdit: role === "master" };
}

function parse(input: unknown) {
  const p = loreInputSchema.safeParse(input);
  if (!p.success) throw invalid(p.error.issues[0].message);
  return p.data;
}

export function createLore(userId: string, campaignId: string, input: unknown): string {
  requireMaster(userId, campaignId);
  const d = parse(input);
  const id = newId();
  const ts = now();
  run(
    `INSERT INTO lore_entries (id, campaign_id, category, title, summary, content, visibility, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, campaignId, d.category, d.title, d.summary, d.content, d.visibility, userId, ts, ts,
  );
  return id;
}

export function updateLore(userId: string, entryId: string, input: unknown) {
  const { entry } = getLore(userId, entryId);
  requireMaster(userId, entry.campaign_id);
  const d = parse(input);
  run(
    "UPDATE lore_entries SET category = ?, title = ?, summary = ?, content = ?, visibility = ?, updated_at = ? WHERE id = ?",
    d.category, d.title, d.summary, d.content, d.visibility, now(), entryId,
  );
}

export function deleteLore(userId: string, entryId: string): string {
  const { entry } = getLore(userId, entryId);
  requireMaster(userId, entry.campaign_id);
  run("DELETE FROM lore_entries WHERE id = ?", entryId);
  deleteUpload(entry.upload_id);
  return entry.campaign_id;
}

export function setLoreImage(userId: string, entryId: string, bytes: Uint8Array | null) {
  const { entry } = getLore(userId, entryId);
  requireMaster(userId, entry.campaign_id);
  const up = bytes ? storeImage(userId, entry.campaign_id, bytes) : null;
  run("UPDATE lore_entries SET upload_id = ?, updated_at = ? WHERE id = ?", up?.id ?? null, now(), entryId);
  deleteUpload(entry.upload_id);
}
