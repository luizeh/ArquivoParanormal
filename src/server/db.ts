import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

/**
 * Banco relacional SQLite usando o módulo nativo do Node (node:sqlite).
 * Migrações são aplicadas em ordem e registradas em PRAGMA user_version.
 */

const MIGRATIONS: string[] = [
  /* 1 — esquema inicial */ `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE uploads (
    id TEXT PRIMARY KEY,
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
    uploader_id TEXT NOT NULL REFERENCES users(id),
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE campaigns (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    setting TEXT NOT NULL DEFAULT '',
    story TEXT NOT NULL DEFAULT '',
    system TEXT NOT NULL DEFAULT 'Ordem Paranormal',
    general_info TEXT NOT NULL DEFAULT '',
    cover_upload_id TEXT REFERENCES uploads(id) ON DELETE SET NULL,
    invite_code TEXT NOT NULL UNIQUE,
    settings TEXT NOT NULL DEFAULT '{}',
    current_ruleset_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE campaign_members (
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('master', 'player')),
    joined_at TEXT NOT NULL,
    PRIMARY KEY (campaign_id, user_id)
  );
  CREATE INDEX members_user ON campaign_members(user_id);

  CREATE TABLE ruleset_versions (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    config TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    UNIQUE (campaign_id, version)
  );

  CREATE TABLE characters (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL REFERENCES users(id),
    name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'approved', 'changes_requested', 'rejected')),
    sheet TEXT NOT NULL,
    image_upload_id TEXT REFERENCES uploads(id) ON DELETE SET NULL,
    ruleset_version_id TEXT NOT NULL REFERENCES ruleset_versions(id),
    approved_revision_id TEXT,
    changed_after_approval INTEGER NOT NULL DEFAULT 0,
    submitted_once INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX characters_campaign ON characters(campaign_id);
  CREATE INDEX characters_owner ON characters(owner_id);

  CREATE TABLE character_revisions (
    id TEXT PRIMARY KEY,
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    sheet TEXT NOT NULL,
    ruleset_version_id TEXT NOT NULL,
    actor_id TEXT NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (character_id, number)
  );

  CREATE TABLE character_events (
    id TEXT PRIMARY KEY,
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    actor_id TEXT NOT NULL REFERENCES users(id),
    kind TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    revision_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX events_character ON character_events(character_id, created_at);

  CREATE TABLE lore_entries (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    upload_id TEXT REFERENCES uploads(id) ON DELETE SET NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX lore_campaign ON lore_entries(campaign_id, category);
  `,
  // 2: mesa de dados (histórico de rolagens e aparência dos dados de cada usuário)
  `
  CREATE TABLE dice_rolls (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id),
    character_id TEXT REFERENCES characters(id) ON DELETE SET NULL,
    character_name TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    label TEXT NOT NULL DEFAULT '',
    notation TEXT NOT NULL,
    result TEXT NOT NULL,
    total INTEGER NOT NULL,
    style TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX dice_rolls_campaign ON dice_rolls(campaign_id, visibility, created_at);
  ALTER TABLE users ADD COLUMN dice_style TEXT NOT NULL DEFAULT '';
  `,
];

function migrate(db: DatabaseSync) {
  const { user_version: current } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

function open(file: string): DatabaseSync {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON");
  if (file !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA busy_timeout = 5000");
  }
  migrate(db);
  return db;
}

const globalForDb = globalThis as unknown as { __rpgDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!globalForDb.__rpgDb) {
    const file = process.env.DATABASE_PATH || path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "app.db");
    globalForDb.__rpgDb = open(file);
  }
  return globalForDb.__rpgDb;
}

/** Usado nos testes para recomeçar com um banco vazio. */
export function resetDbForTests() {
  globalForDb.__rpgDb?.close();
  globalForDb.__rpgDb = open(":memory:");
}

let txDepth = 0;
/** Executa fn numa transação; transações aninhadas reutilizam a externa. */
export function tx<T>(fn: () => T): T {
  const d = db();
  if (txDepth > 0) return fn();
  d.exec("BEGIN IMMEDIATE");
  txDepth++;
  try {
    const out = fn();
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  } finally {
    txDepth--;
  }
}

// node:sqlite devolve objetos sem protótipo; convertemos para objetos comuns (serializáveis pelo React).
export function get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
  const row = db().prepare(sql).get(...params);
  return row ? ({ ...row } as T) : undefined;
}

export function all<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return db().prepare(sql).all(...params).map((r) => ({ ...r }) as T);
}

export function run(sql: string, ...params: SQLInputValue[]) {
  return db().prepare(sql).run(...params);
}

export const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();
