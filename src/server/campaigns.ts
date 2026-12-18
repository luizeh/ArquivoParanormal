import { randomBytes } from "node:crypto";
import { z } from "zod";
import { all, get, newId, now, run, tx } from "./db";
import { AppError, forbidden, invalid, notFound } from "./errors";
import { getUserByEmail } from "./users";
import { blankRuleset, ordemParanormalTemplate, rulesetSchema, type Ruleset } from "@/lib/rules/ruleset";

export type Role = "master" | "player";

export const campaignSettingsSchema = z.object({
  allowPlayerCreate: z.boolean().default(true),
  maxCharactersPerPlayer: z.number().int().min(1).max(20).default(2),
  /** Jogadores podem ver fichas APROVADAS dos colegas. */
  playersSeeApprovedSheets: z.boolean().default(false),
});
export type CampaignSettings = z.infer<typeof campaignSettingsSchema>;

export type CampaignRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  setting: string;
  story: string;
  system: string;
  general_info: string;
  cover_upload_id: string | null;
  invite_code: string;
  settings: string;
  current_ruleset_id: string | null;
  created_at: string;
  updated_at: string;
};

export type Campaign = Omit<CampaignRow, "settings"> & { settings: CampaignSettings };

const parseCampaign = (row: CampaignRow): Campaign => ({
  ...row,
  settings: campaignSettingsSchema.parse(JSON.parse(row.settings || "{}")),
});

export const campaignInputSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome à campanha.").max(120),
  description: z.string().max(2000).default(""),
  setting: z.string().max(4000).default(""),
  story: z.string().max(30000).default(""),
  system: z.string().trim().max(80).default("Ordem Paranormal"),
  generalInfo: z.string().max(30000).default(""),
});

const inviteCode = () => randomBytes(9).toString("base64url");

// ---------------------------------------------------------------------------
// Acesso
// ---------------------------------------------------------------------------

export function roleIn(userId: string, campaignId: string): Role | null {
  const row = get<{ role: Role }>("SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?", campaignId, userId);
  return row?.role ?? null;
}

export function getCampaign(campaignId: string): Campaign {
  const row = get<CampaignRow>("SELECT * FROM campaigns WHERE id = ?", campaignId);
  if (!row) throw notFound("Campanha não encontrada.");
  return parseCampaign(row);
}

/** Garante que o usuário participa da campanha. Não membros recebem "não encontrada". */
export function requireMember(userId: string, campaignId: string): { campaign: Campaign; role: Role } {
  const role = roleIn(userId, campaignId);
  if (!role) throw notFound("Campanha não encontrada.");
  return { campaign: getCampaign(campaignId), role };
}

export function requireMaster(userId: string, campaignId: string): Campaign {
  const { campaign, role } = requireMember(userId, campaignId);
  if (role !== "master") throw forbidden("Apenas o mestre pode fazer isso.");
  return campaign;
}

// ---------------------------------------------------------------------------
// Campanhas
// ---------------------------------------------------------------------------

export function createCampaign(
  userId: string,
  input: z.input<typeof campaignInputSchema>,
  template: "ordem" | "blank" = "ordem",
): Campaign {
  const parsed = campaignInputSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues[0].message);
  const d = parsed.data;
  const id = newId();
  const ts = now();
  const rules = template === "ordem" ? ordemParanormalTemplate() : blankRuleset();
  tx(() => {
    run(
      `INSERT INTO campaigns (id, owner_id, name, description, setting, story, system, general_info, invite_code, settings, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, userId, d.name, d.description, d.setting, d.story, d.system || "Ordem Paranormal", d.generalInfo, inviteCode(),
      JSON.stringify(campaignSettingsSchema.parse({})), ts, ts,
    );
    run("INSERT INTO campaign_members (campaign_id, user_id, role, joined_at) VALUES (?, ?, 'master', ?)", id, userId, ts);
    insertRulesetVersion(id, userId, rules, "Versão inicial");
  });
  return getCampaign(id);
}

export function updateCampaign(userId: string, campaignId: string, input: z.input<typeof campaignInputSchema>, settings?: unknown) {
  requireMaster(userId, campaignId);
  const parsed = campaignInputSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues[0].message);
  const d = parsed.data;
  const s = settings === undefined ? undefined : campaignSettingsSchema.safeParse(settings);
  if (s && !s.success) throw invalid("Configurações inválidas.");
  run(
    `UPDATE campaigns SET name = ?, description = ?, setting = ?, story = ?, system = ?, general_info = ?,
       settings = COALESCE(?, settings), updated_at = ? WHERE id = ?`,
    d.name, d.description, d.setting, d.story, d.system || "Ordem Paranormal", d.generalInfo,
    s ? JSON.stringify(s.data) : null, now(), campaignId,
  );
}

export function deleteCampaign(userId: string, campaignId: string, confirmName: string): string[] {
  const c = requireMaster(userId, campaignId);
  if (c.owner_id !== userId) throw forbidden("Apenas o criador pode excluir a campanha.");
  if (confirmName.trim() !== c.name) throw invalid("Digite o nome exato da campanha para confirmar.");
  const files = all<{ file_name: string }>("SELECT file_name FROM uploads WHERE campaign_id = ?", campaignId).map((f) => f.file_name);
  tx(() => {
    // Remove referências circulares antes de apagar.
    run("UPDATE campaigns SET cover_upload_id = NULL WHERE id = ?", campaignId);
    run("DELETE FROM character_revisions WHERE character_id IN (SELECT id FROM characters WHERE campaign_id = ?)", campaignId);
    run("DELETE FROM character_events WHERE character_id IN (SELECT id FROM characters WHERE campaign_id = ?)", campaignId);
    run("DELETE FROM characters WHERE campaign_id = ?", campaignId);
    run("DELETE FROM lore_entries WHERE campaign_id = ?", campaignId);
    run("DELETE FROM ruleset_versions WHERE campaign_id = ?", campaignId);
    run("DELETE FROM uploads WHERE campaign_id = ?", campaignId);
    run("DELETE FROM campaigns WHERE id = ?", campaignId);
  });
  return files;
}

export type CampaignListItem = Campaign & { role: Role; master_name: string; players: number; characters: number };

export function listCampaignsForUser(userId: string): CampaignListItem[] {
  const rows = all<CampaignRow & { role: Role; master_name: string; players: number; characters: number }>(
    `SELECT c.*, m.role, u.name AS master_name,
       (SELECT COUNT(*) FROM campaign_members x WHERE x.campaign_id = c.id AND x.role = 'player') AS players,
       (SELECT COUNT(*) FROM characters ch WHERE ch.campaign_id = c.id) AS characters
     FROM campaign_members m
     JOIN campaigns c ON c.id = m.campaign_id
     JOIN users u ON u.id = c.owner_id
     WHERE m.user_id = ?
     ORDER BY c.updated_at DESC`,
    userId,
  );
  return rows.map((r) => ({ ...parseCampaign(r), role: r.role, master_name: r.master_name, players: r.players, characters: r.characters }));
}

// ---------------------------------------------------------------------------
// Membros
// ---------------------------------------------------------------------------

export type Member = { user_id: string; name: string; email: string; role: Role; joined_at: string; characters: number };

export function listMembers(userId: string, campaignId: string): Member[] {
  const { role } = requireMember(userId, campaignId);
  const rows = all<Member>(
    `SELECT m.user_id, u.name, u.email, m.role, m.joined_at,
       (SELECT COUNT(*) FROM characters c WHERE c.campaign_id = m.campaign_id AND c.owner_id = m.user_id) AS characters
     FROM campaign_members m JOIN users u ON u.id = m.user_id
     WHERE m.campaign_id = ? ORDER BY m.role, u.name`,
    campaignId,
  );
  // E-mails dos outros participantes são visíveis apenas para o mestre.
  return role === "master" ? rows : rows.map((r) => ({ ...r, email: r.user_id === userId ? r.email : "" }));
}

export function addMemberByEmail(userId: string, campaignId: string, email: string) {
  requireMaster(userId, campaignId);
  const user = getUserByEmail(email);
  if (!user) throw invalid("Nenhuma conta encontrada com este e-mail. Peça para o jogador se cadastrar ou envie o link de convite.");
  if (roleIn(user.id, campaignId)) throw new AppError("Esta pessoa já participa da campanha.", "conflict");
  run("INSERT INTO campaign_members (campaign_id, user_id, role, joined_at) VALUES (?, ?, 'player', ?)", campaignId, user.id, now());
}

export function removeMember(userId: string, campaignId: string, memberId: string) {
  const c = requireMaster(userId, campaignId);
  if (memberId === c.owner_id) throw invalid("O mestre não pode ser removido da própria campanha.");
  if (!roleIn(memberId, campaignId)) throw notFound("Participante não encontrado.");
  // As fichas continuam na campanha (sob controle do mestre), mas o jogador perde o acesso.
  run("DELETE FROM campaign_members WHERE campaign_id = ? AND user_id = ?", campaignId, memberId);
}

export function leaveCampaign(userId: string, campaignId: string) {
  const { campaign, role } = requireMember(userId, campaignId);
  if (role === "master" && campaign.owner_id === userId) throw invalid("O mestre não pode sair da própria campanha.");
  run("DELETE FROM campaign_members WHERE campaign_id = ? AND user_id = ?", campaignId, userId);
}

export function findByInvite(code: string): Campaign | null {
  const row = get<CampaignRow>("SELECT * FROM campaigns WHERE invite_code = ?", code);
  return row ? parseCampaign(row) : null;
}

export function joinByInvite(userId: string, code: string): Campaign {
  const c = findByInvite(code);
  if (!c) throw notFound("Convite inválido ou expirado.");
  if (!roleIn(userId, c.id))
    run("INSERT INTO campaign_members (campaign_id, user_id, role, joined_at) VALUES (?, ?, 'player', ?)", c.id, userId, now());
  return c;
}

export function regenerateInvite(userId: string, campaignId: string): string {
  requireMaster(userId, campaignId);
  const code = inviteCode();
  run("UPDATE campaigns SET invite_code = ? WHERE id = ?", code, campaignId);
  return code;
}

// ---------------------------------------------------------------------------
// Regras de criação (versionadas)
// ---------------------------------------------------------------------------

export type RulesetVersion = { id: string; campaign_id: string; version: number; config: Ruleset; note: string; created_by: string; created_at: string };
type RulesetRow = Omit<RulesetVersion, "config"> & { config: string };

const parseRuleset = (row: RulesetRow): RulesetVersion => ({ ...row, config: rulesetSchema.parse(JSON.parse(row.config)) });

function insertRulesetVersion(campaignId: string, userId: string, config: Ruleset, note: string): RulesetVersion {
  const last = get<{ v: number | null }>("SELECT MAX(version) AS v FROM ruleset_versions WHERE campaign_id = ?", campaignId);
  const version = (last?.v ?? 0) + 1;
  const id = newId();
  run(
    "INSERT INTO ruleset_versions (id, campaign_id, version, config, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    id, campaignId, version, JSON.stringify(config), note, userId, now(),
  );
  run("UPDATE campaigns SET current_ruleset_id = ?, updated_at = ? WHERE id = ?", id, now(), campaignId);
  return { id, campaign_id: campaignId, version, config, note, created_by: userId, created_at: now() };
}

export function getRulesetVersion(id: string): RulesetVersion {
  const row = get<RulesetRow>("SELECT * FROM ruleset_versions WHERE id = ?", id);
  if (!row) throw notFound("Versão das regras não encontrada.");
  return parseRuleset(row);
}

export function currentRuleset(campaignId: string): RulesetVersion {
  const c = getCampaign(campaignId);
  if (!c.current_ruleset_id) throw notFound("A campanha ainda não tem regras.");
  return getRulesetVersion(c.current_ruleset_id);
}

export function listRulesetVersions(userId: string, campaignId: string) {
  requireMaster(userId, campaignId);
  return all<{ id: string; version: number; note: string; created_at: string; author: string; characters: number }>(
    `SELECT r.id, r.version, r.note, r.created_at, u.name AS author,
       (SELECT COUNT(*) FROM characters c WHERE c.ruleset_version_id = r.id) AS characters
     FROM ruleset_versions r JOIN users u ON u.id = r.created_by
     WHERE r.campaign_id = ? ORDER BY r.version DESC`,
    campaignId,
  );
}

/** Salva as regras como nova versão. Fichas já enviadas continuam presas à versão com que foram enviadas. */
export function saveRuleset(userId: string, campaignId: string, config: unknown, note = ""): RulesetVersion {
  requireMaster(userId, campaignId);
  const parsed = rulesetSchema.safeParse(config);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    throw invalid(i.message, parsed.error.issues.map((x) => ({ path: x.path.join("."), message: x.message })));
  }
  const current = currentRuleset(campaignId);
  if (JSON.stringify(current.config) === JSON.stringify(parsed.data)) return current;
  return tx(() => insertRulesetVersion(campaignId, userId, parsed.data, note.slice(0, 300)));
}
