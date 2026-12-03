import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trip_year INTEGER NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  is_sample INTEGER NOT NULL DEFAULT 0,
  main_quest_id TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  token_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('organizer','member')),
  joined_at TEXT NOT NULL,
  UNIQUE (group_id, token_hash)
);
CREATE INDEX IF NOT EXISTS members_token ON members(token_hash);
CREATE TABLE IF NOT EXISTS rounds (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  pitch_type TEXT NOT NULL CHECK (pitch_type IN ('trip','outing','custom')),
  limit_mode TEXT NOT NULL CHECK (limit_mode IN ('one_each','unlimited')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  deadline TEXT,
  winner_pitch_id TEXT,
  quest_id TEXT,
  author_id TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pitches (
  id TEXT PRIMARY KEY,
  round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES members(id),
  status TEXT NOT NULL CHECK (status IN ('draft','published')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ballots (
  round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  rankings_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (round_id, member_id)
);
CREATE TABLE IF NOT EXISTS quests (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('side','log')),
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  details_json TEXT,
  confirmed_option_id TEXT,
  source_pitch_id TEXT,
  source_round_id TEXT,
  author_id TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS date_options (
  id TEXT PRIMARY KEY,
  quest_id TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS date_votes (
  option_id TEXT NOT NULL REFERENCES date_options(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  PRIMARY KEY (option_id, member_id)
);
CREATE TABLE IF NOT EXISTS rsvps (
  quest_id TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  status TEXT NOT NULL CHECK (status IN ('going','maybe','cant','interested','not_for_me')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (quest_id, member_id)
);
CREATE TABLE IF NOT EXISTS reactions (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('like','dislike')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (target_type, target_id, member_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS comments_target ON comments(target_type, target_id);
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  category TEXT NOT NULL,
  payer_member_id TEXT NOT NULL REFERENCES members(id),
  date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  member_id TEXT REFERENCES members(id),
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS idempotency (
  key TEXT NOT NULL,
  scope TEXT NOT NULL,
  status INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (key, scope)
);
`;

/**
 * Additive, idempotent migrations for databases created by earlier versions.
 * Never drops or rewrites user data.
 */
function migrate(raw) {
  const cols = (table) => raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols('quests').includes('is_main')) {
    raw.exec('BEGIN');
    try {
      raw.exec('ALTER TABLE quests ADD COLUMN is_main INTEGER NOT NULL DEFAULT 0');
      // The old single "Main Quest" pin becomes a real Main Quest.
      raw.exec(`UPDATE quests SET is_main = 1
        WHERE id IN (SELECT main_quest_id FROM groups WHERE main_quest_id IS NOT NULL) AND kind = 'side'`);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  }
}

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  raw.exec(SCHEMA);
  migrate(raw);
  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) { s = raw.prepare(sql); cache.set(sql, s); }
    return s;
  };
  let depth = 0;
  return {
    raw,
    all: (sql, ...p) => stmt(sql).all(...p),
    get: (sql, ...p) => stmt(sql).get(...p),
    run: (sql, ...p) => stmt(sql).run(...p),
    /** Run fn inside a transaction (nested calls join the outer one). */
    tx(fn) {
      if (depth > 0) return fn();
      depth++;
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
    close: () => raw.close(),
  };
}

export const newId = () => randomBytes(9).toString('base64url');
export const now = () => new Date().toISOString();
