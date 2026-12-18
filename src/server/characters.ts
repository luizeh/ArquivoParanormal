import { all, get, newId, now, run, tx } from "./db";
import { AppError, forbidden, invalid, notFound } from "./errors";
import { currentRuleset, getCampaign, getRulesetVersion, requireMaster, requireMember, roleIn, type Role, type RulesetVersion } from "./campaigns";
import { deleteUpload, storeImage } from "./uploads";
import { blockingForSave, normalizeSheet, validateSheet, type Issue } from "@/lib/rules/engine";
import { diffSheets, needsReapproval, type Change } from "@/lib/rules/diff";
import { emptySheet, formatZodError, parseStoredSheet, sheetSchema, type Sheet } from "@/lib/rules/sheet";

export type CharacterStatus = "draft" | "pending" | "approved" | "changes_requested" | "rejected";

/** Status em que a ficha ainda está "em criação" e segue sempre as regras atuais. */
const IN_CREATION: CharacterStatus[] = ["draft", "changes_requested", "rejected"];

type CharacterRow = {
  id: string;
  campaign_id: string;
  owner_id: string;
  name: string;
  status: CharacterStatus;
  sheet: string;
  image_upload_id: string | null;
  ruleset_version_id: string;
  approved_revision_id: string | null;
  changed_after_approval: number;
  submitted_once: number;
  created_at: string;
  updated_at: string;
};

export type CharacterView = Omit<CharacterRow, "sheet" | "changed_after_approval" | "submitted_once"> & {
  sheet: Sheet;
  owner_name: string;
  changed_after_approval: boolean;
  submitted_once: boolean;
};

export type CharacterAccess = { character: CharacterView; role: Role; isOwner: boolean; canEdit: boolean };

function loadRow(id: string): CharacterRow {
  const row = get<CharacterRow>("SELECT * FROM characters WHERE id = ?", id);
  if (!row) throw notFound("Ficha não encontrada.");
  return row;
}

function toView(row: CharacterRow): CharacterView {
  const owner = get<{ name: string }>("SELECT name FROM users WHERE id = ?", row.owner_id);
  return {
    ...row,
    sheet: parseStoredSheet(row.sheet),
    owner_name: owner?.name ?? "—",
    changed_after_approval: row.changed_after_approval === 1,
    submitted_once: row.submitted_once === 1,
  };
}

/**
 * Regras de visibilidade:
 *  - mestre vê tudo; dono vê a própria ficha;
 *  - outros jogadores só veem fichas aprovadas, e só se o mestre liberou.
 * Para quem não pode ver, a ficha "não existe" (evita revelar IDs).
 */
export function accessCharacter(userId: string, characterId: string): CharacterAccess {
  const row = loadRow(characterId);
  const role = roleIn(userId, row.campaign_id);
  if (!role) throw notFound("Ficha não encontrada.");
  const isOwner = row.owner_id === userId;
  if (role !== "master" && !isOwner) {
    const c = getCampaign(row.campaign_id);
    if (!(c.settings.playersSeeApprovedSheets && row.status === "approved")) throw notFound("Ficha não encontrada.");
  }
  return { character: toView(row), role, isOwner, canEdit: role === "master" || isOwner };
}

function requireEditor(userId: string, characterId: string): CharacterAccess {
  const a = accessCharacter(userId, characterId);
  if (!a.canEdit) throw forbidden("Você não pode editar esta ficha.");
  return a;
}

/** Versão das regras aplicável à ficha no momento. */
export function rulesFor(character: Pick<CharacterRow, "campaign_id" | "status" | "ruleset_version_id">): RulesetVersion {
  return IN_CREATION.includes(character.status) ? currentRuleset(character.campaign_id) : getRulesetVersion(character.ruleset_version_id);
}

function addEvent(characterId: string, actorId: string, kind: string, message = "", revisionId: string | null = null) {
  run(
    "INSERT INTO character_events (id, character_id, actor_id, kind, message, revision_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    newId(), characterId, actorId, kind, message, revisionId, now(),
  );
}

function addRevision(characterId: string, sheet: Sheet, rulesetVersionId: string, actorId: string, reason: string): string {
  const last = get<{ n: number | null }>("SELECT MAX(number) AS n FROM character_revisions WHERE character_id = ?", characterId);
  const id = newId();
  run(
    "INSERT INTO character_revisions (id, character_id, number, sheet, ruleset_version_id, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    id, characterId, (last?.n ?? 0) + 1, JSON.stringify(sheet), rulesetVersionId, actorId, reason, now(),
  );
  return id;
}

// ---------------------------------------------------------------------------
// Criação, listagem e exclusão
// ---------------------------------------------------------------------------

export function createCharacter(userId: string, campaignId: string, ownerId?: string): string {
  const { campaign, role } = requireMember(userId, campaignId);
  const owner = ownerId && ownerId !== userId ? ownerId : userId;
  if (role !== "master") {
    if (owner !== userId) throw forbidden();
    if (!campaign.settings.allowPlayerCreate) throw forbidden("O mestre não liberou a criação de fichas pelos jogadores.");
    const count = get<{ n: number }>("SELECT COUNT(*) AS n FROM characters WHERE campaign_id = ? AND owner_id = ?", campaignId, userId)!.n;
    if (count >= campaign.settings.maxCharactersPerPlayer)
      throw invalid(`O limite desta campanha é de ${campaign.settings.maxCharactersPerPlayer} ficha(s) por jogador.`);
  } else if (!roleIn(owner, campaignId)) {
    throw invalid("O jogador escolhido não participa da campanha.");
  }
  const rules = currentRuleset(campaignId);
  const sheet = emptySheet();
  const ownerName = get<{ name: string }>("SELECT name FROM users WHERE id = ?", owner)?.name ?? "";
  sheet.identity.playerName = ownerName;
  sheet.nex = rules.config.nex.min;
  for (const k of Object.keys(sheet.attributes) as (keyof Sheet["attributes"])[]) sheet.attributes[k] = rules.config.attributes.base;
  const id = newId();
  const ts = now();
  tx(() => {
    run(
      `INSERT INTO characters (id, campaign_id, owner_id, name, status, sheet, ruleset_version_id, created_at, updated_at)
       VALUES (?, ?, ?, '', 'draft', ?, ?, ?, ?)`,
      id, campaignId, owner, JSON.stringify(normalizeSheet(rules.config, sheet)), rules.id, ts, ts,
    );
    addEvent(id, userId, "created", owner !== userId ? `Criada pelo mestre para ${ownerName}.` : "");
  });
  return id;
}

export type CharacterListItem = {
  id: string;
  name: string;
  status: CharacterStatus;
  owner_id: string;
  owner_name: string;
  image_upload_id: string | null;
  nex: number;
  class_name: string;
  changed_after_approval: boolean;
  updated_at: string;
  ruleset_version: number;
};

export function listCharacters(userId: string, campaignId: string): CharacterListItem[] {
  const { campaign, role } = requireMember(userId, campaignId);
  const rows = all<CharacterRow & { owner_name: string; ruleset_version: number }>(
    `SELECT c.*, u.name AS owner_name, r.version AS ruleset_version
     FROM characters c JOIN users u ON u.id = c.owner_id JOIN ruleset_versions r ON r.id = c.ruleset_version_id
     WHERE c.campaign_id = ? ORDER BY c.updated_at DESC`,
    campaignId,
  );
  const rules = currentRuleset(campaignId).config;
  return rows
    .filter((r) => role === "master" || r.owner_id === userId || (campaign.settings.playersSeeApprovedSheets && r.status === "approved"))
    .map((r) => {
      const sheet = parseStoredSheet(r.sheet);
      const cls = sheet.classId === "mundano" ? "Mundano" : (rules.classes.list.find((c) => c.id === sheet.classId)?.name ?? "");
      return {
        id: r.id,
        name: r.name,
        status: r.status,
        owner_id: r.owner_id,
        owner_name: r.owner_name,
        image_upload_id: r.image_upload_id,
        nex: sheet.nex,
        class_name: cls,
        changed_after_approval: r.changed_after_approval === 1,
        updated_at: r.updated_at,
        ruleset_version: r.ruleset_version,
      };
    });
}

export function deleteCharacter(userId: string, characterId: string) {
  const { character, role, isOwner } = requireEditor(userId, characterId);
  if (role !== "master" && !(isOwner && character.status === "draft" && !character.submitted_once))
    throw forbidden("Apenas rascunhos nunca enviados podem ser excluídos pelo jogador. Peça ao mestre.");
  tx(() => {
    run("UPDATE characters SET image_upload_id = NULL WHERE id = ?", characterId);
    run("DELETE FROM character_revisions WHERE character_id = ?", characterId);
    run("DELETE FROM character_events WHERE character_id = ?", characterId);
    run("DELETE FROM characters WHERE id = ?", characterId);
    deleteUpload(character.image_upload_id);
  });
  return character.campaign_id;
}

export function transferCharacter(userId: string, characterId: string, newOwnerId: string) {
  const row = loadRow(characterId);
  requireMaster(userId, row.campaign_id);
  if (!roleIn(newOwnerId, row.campaign_id)) throw invalid("Este usuário não participa da campanha.");
  if (newOwnerId === row.owner_id) return;
  const name = get<{ name: string }>("SELECT name FROM users WHERE id = ?", newOwnerId)?.name ?? "";
  run("UPDATE characters SET owner_id = ?, updated_at = ? WHERE id = ?", newOwnerId, now(), characterId);
  addEvent(characterId, userId, "transferred", `Ficha vinculada a ${name}.`);
}

// ---------------------------------------------------------------------------
// Salvar e enviar
// ---------------------------------------------------------------------------

export type SaveResult = { status: CharacterStatus; issues: Issue[]; changed: boolean; reopened: boolean };

function parseSheetInput(input: unknown): Sheet {
  const parsed = sheetSchema.safeParse(input);
  if (!parsed.success) throw invalid(`Ficha com dados inválidos: ${formatZodError(parsed.error)}`);
  return parsed.data;
}

export function saveCharacter(userId: string, characterId: string, input: unknown): SaveResult {
  const access = requireEditor(userId, characterId);
  const { character, role } = access;
  const rules = rulesFor(character);
  const sheet = normalizeSheet(rules.config, parseSheetInput(input));
  const issues = validateSheet(rules.config, sheet, { hasImage: !!character.image_upload_id });

  // Jogadores são bloqueados por regras "always"; o mestre vê os avisos mas não é bloqueado.
  const blocking = blockingForSave(issues);
  if (role !== "master" && blocking.length)
    throw new AppError(blocking[0].message, "invalid", { issues });

  const changes = diffSheets(character.sheet, sheet, rules.config);
  const rulesChanged = rules.id !== character.ruleset_version_id;
  if (!changes.length && !rulesChanged) return { status: character.status, issues, changed: false, reopened: false };

  let status = character.status;
  let reopened = false;
  const actorIsMaster = role === "master";

  tx(() => {
    if (character.status === "approved" && !actorIsMaster && needsReapproval(changes)) {
      status = "pending";
      reopened = true;
    }
    run(
      `UPDATE characters SET sheet = ?, name = ?, status = ?, ruleset_version_id = ?, updated_at = ?,
         changed_after_approval = CASE WHEN ? THEN 1 ELSE changed_after_approval END
       WHERE id = ?`,
      JSON.stringify(sheet), sheet.identity.name.trim(), status, rules.id, now(), reopened ? 1 : 0, characterId,
    );
    // Depois do primeiro envio, toda alteração vira revisão rastreável.
    if (character.submitted_once && changes.length) {
      const revId = addRevision(characterId, sheet, rules.id, userId, actorIsMaster ? "master_edit" : "player_edit");
      const summary = changes.map((c) => c.label).join(", ");
      if (actorIsMaster) addEvent(characterId, userId, "master_edit", `Alterou: ${summary}`, revId);
      else if (reopened) addEvent(characterId, userId, "edited_after_approval", `Alterou após aprovação: ${summary}`, revId);
      else addEvent(characterId, userId, "player_edit", `Alterou: ${summary}`, revId);
    }
  });
  return { status, issues, changed: true, reopened };
}

export function submitCharacter(userId: string, characterId: string, input: unknown): SaveResult {
  const { character, role, isOwner } = requireEditor(userId, characterId);
  if (!isOwner && role !== "master") throw forbidden();
  if (character.status === "approved" && !character.changed_after_approval)
    throw invalid("Esta ficha já está aprovada.");

  // Ao enviar, a ficha passa a usar as regras atuais da campanha.
  const rules = currentRuleset(character.campaign_id);
  const sheet = normalizeSheet(rules.config, parseSheetInput(input));
  const issues = validateSheet(rules.config, sheet, { hasImage: !!character.image_upload_id });
  if (issues.length) throw new AppError("A ficha ainda tem pendências. Corrija os itens indicados antes de enviar.", "invalid", { issues });

  tx(() => {
    run(
      `UPDATE characters SET sheet = ?, name = ?, status = 'pending', ruleset_version_id = ?, submitted_once = 1, updated_at = ? WHERE id = ?`,
      JSON.stringify(sheet), sheet.identity.name.trim(), rules.id, now(), characterId,
    );
    const revId = addRevision(characterId, sheet, rules.id, userId, "submit");
    addEvent(characterId, userId, "submitted", "", revId);
  });
  return { status: "pending", issues, changed: true, reopened: false };
}

// ---------------------------------------------------------------------------
// Revisão do mestre
// ---------------------------------------------------------------------------

export type ReviewDecision = "approve" | "request_changes" | "reject";

export function reviewCharacter(userId: string, characterId: string, decision: ReviewDecision, message: string) {
  const row = loadRow(characterId);
  requireMaster(userId, row.campaign_id);
  const msg = message.trim().slice(0, 4000);
  if (decision !== "approve" && !msg) throw invalid("Explique o motivo para o jogador saber o que corrigir.");
  if (row.status === "draft") throw invalid("O jogador ainda não enviou esta ficha.");
  if (decision === "approve" && row.status === "approved" && !row.changed_after_approval) throw invalid("Esta ficha já está aprovada.");

  tx(() => {
    if (decision === "approve") {
      const sheet = parseStoredSheet(row.sheet);
      const revId = addRevision(characterId, sheet, row.ruleset_version_id, userId, "approved");
      run(
        "UPDATE characters SET status = 'approved', approved_revision_id = ?, changed_after_approval = 0, updated_at = ? WHERE id = ?",
        revId, now(), characterId,
      );
      addEvent(characterId, userId, "approved", msg, revId);
    } else {
      const status: CharacterStatus = decision === "reject" ? "rejected" : "changes_requested";
      run("UPDATE characters SET status = ?, updated_at = ? WHERE id = ?", status, now(), characterId);
      addEvent(characterId, userId, decision === "reject" ? "rejected" : "changes_requested", msg);
    }
  });
}

// ---------------------------------------------------------------------------
// Imagem
// ---------------------------------------------------------------------------

export function setCharacterImage(userId: string, characterId: string, bytes: Uint8Array | null) {
  const { character } = requireEditor(userId, characterId);
  const old = character.image_upload_id;
  if (bytes) {
    const up = storeImage(userId, character.campaign_id, bytes);
    run("UPDATE characters SET image_upload_id = ?, updated_at = ? WHERE id = ?", up.id, now(), characterId);
  } else {
    run("UPDATE characters SET image_upload_id = NULL, updated_at = ? WHERE id = ?", now(), characterId);
  }
  deleteUpload(old);
  if (character.submitted_once) addEvent(characterId, userId, "image", bytes ? "Imagem substituída." : "Imagem removida.");
}

// ---------------------------------------------------------------------------
// Histórico
// ---------------------------------------------------------------------------

export type HistoryEvent = { id: string; kind: string; message: string; actor_name: string; created_at: string; revision_number: number | null; changes: Change[] };

export function characterHistory(userId: string, characterId: string): HistoryEvent[] {
  const { character, role, isOwner } = accessCharacter(userId, characterId);
  if (role !== "master" && !isOwner) throw forbidden();
  const revisions = all<{ id: string; number: number; sheet: string; ruleset_version_id: string }>(
    "SELECT id, number, sheet, ruleset_version_id FROM character_revisions WHERE character_id = ? ORDER BY number",
    characterId,
  );
  const byId = new Map(revisions.map((r, i) => [r.id, { ...r, prev: revisions[i - 1] }]));
  const rulesCache = new Map<string, RulesetVersion>();
  const rulesOf = (id: string) => {
    if (!rulesCache.has(id)) rulesCache.set(id, getRulesetVersion(id));
    return rulesCache.get(id)!.config;
  };
  const events = all<{ id: string; kind: string; message: string; actor_name: string; created_at: string; revision_id: string | null }>(
    `SELECT e.id, e.kind, e.message, u.name AS actor_name, e.created_at, e.revision_id
     FROM character_events e JOIN users u ON u.id = e.actor_id
     WHERE e.character_id = ? ORDER BY e.created_at DESC, e.rowid DESC`,
    character.id,
  );
  return events.map((e) => {
    const rev = e.revision_id ? byId.get(e.revision_id) : undefined;
    const changes =
      rev && rev.prev ? diffSheets(parseStoredSheet(rev.prev.sheet), parseStoredSheet(rev.sheet), rulesOf(rev.ruleset_version_id)) : [];
    return { id: e.id, kind: e.kind, message: e.message, actor_name: e.actor_name, created_at: e.created_at, revision_number: rev?.number ?? null, changes };
  });
}

/** Diferenças entre a versão aprovada e a atual (para o mestre revisar alterações pós-aprovação). */
export function changesSinceApproval(userId: string, characterId: string): Change[] {
  const { character, role, isOwner } = accessCharacter(userId, characterId);
  if (role !== "master" && !isOwner) throw forbidden();
  if (!character.approved_revision_id) return [];
  const rev = get<{ sheet: string }>("SELECT sheet FROM character_revisions WHERE id = ?", character.approved_revision_id);
  if (!rev) return [];
  return diffSheets(parseStoredSheet(rev.sheet), character.sheet, rulesFor(character).config);
}

/** Verifica uma ficha contra as regras ATUAIS, sem alterar nada. */
export function checkAgainstCurrentRules(userId: string, characterId: string): { version: number; issues: Issue[] } {
  const { character } = accessCharacter(userId, characterId);
  const rules = currentRuleset(character.campaign_id);
  const sheet = normalizeSheet(rules.config, character.sheet);
  return { version: rules.version, issues: validateSheet(rules.config, sheet, { hasImage: !!character.image_upload_id }) };
}

/** Último parecer do mestre (aprovação, pedido de correção ou reprovação). Chame após checar o acesso. */
export function lastReview(characterId: string): { kind: string; message: string; actor_name: string; created_at: string } | null {
  return (
    get<{ kind: string; message: string; actor_name: string; created_at: string }>(
      `SELECT e.kind, e.message, u.name AS actor_name, e.created_at FROM character_events e JOIN users u ON u.id = e.actor_id
       WHERE e.character_id = ? AND e.kind IN ('approved', 'changes_requested', 'rejected')
       ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1`,
      characterId,
    ) ?? null
  );
}

export function pendingCountForMaster(userId: string, campaignId: string): number {
  if (roleIn(userId, campaignId) !== "master") return 0;
  return get<{ n: number }>("SELECT COUNT(*) AS n FROM characters WHERE campaign_id = ? AND status = 'pending'", campaignId)!.n;
}
