/**
 * Canonical 11-Table SQLite Host Schema (`./data/table.sqlite`, WAL + FTS5).
 * Matches `PROJECT.md` Interface Contract #1 & `spec_miner_v2_master/handoff.md` §5.2 verbatim.
 */

export const SQLITE_REQUIRED_TABLES = [
  'schema_migrations',
  'heroes',
  'campaigns',
  'campaign_events',
  'rooms',
  'room_seats',
  'compendium_packs',
  'compendium_entries',
  'compendium_fts',
  'memory_entries',
  'memory_fts',
] as const;

export const SQLITE_MIGRATION_V1_SQL = `
-- 1. Schema migrations tracker
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);

-- 2. Reusable Hero Vault (Schema v3 Character JSON)
CREATE TABLE IF NOT EXISTS heroes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  class_label TEXT NOT NULL,
  portrait_url TEXT,
  data_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 3. Campaigns (Schema v4 Campaign root)
CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 4,
  system TEXT NOT NULL DEFAULT 'dnd5e-2014',
  data_json TEXT NOT NULL,
  event_seq INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 4. Append-only Event Log (fast undo/redo/audit without rewriting giant blobs every tick)
CREATE TABLE IF NOT EXISTS campaign_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  actor_json TEXT NOT NULL,
  command_name TEXT NOT NULL,
  command_args_json TEXT NOT NULL,
  inverse_patch_json TEXT,
  forward_patch_json TEXT,
  summary TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(campaign_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_events_campaign_seq ON campaign_events(campaign_id, seq);

-- 5. Multiplayer Rooms & Seats
CREATE TABLE IF NOT EXISTS rooms (
  room_code TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  gm_token TEXT NOT NULL,
  mcp_bearer_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS room_seats (
  seat_code TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(room_code) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('gm', 'player')),
  hero_id TEXT,
  player_name TEXT,
  claimed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_seats_room ON room_seats(room_code);

-- 6. Compendium Packs & Entries (SRD 5.1, 18-book builtin, 5etools imports, Homebrew)
CREATE TABLE IF NOT EXISTS compendium_packs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_format TEXT NOT NULL,
  campaign_id TEXT,
  version TEXT,
  entry_count INTEGER NOT NULL DEFAULT 0,
  imported_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS compendium_entries (
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  pack_id TEXT NOT NULL REFERENCES compendium_packs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  summary TEXT NOT NULL,
  cr REAL,
  creature_type TEXT,
  spell_level INTEGER,
  school TEXT,
  class_tags TEXT,
  rarity TEXT,
  search_text TEXT NOT NULL,
  data_json TEXT NOT NULL,
  PRIMARY KEY (kind, id, pack_id)
);
CREATE INDEX IF NOT EXISTS idx_comp_filters ON compendium_entries(kind, cr, spell_level, school, rarity, source);
CREATE INDEX IF NOT EXISTS idx_comp_pack ON compendium_entries(pack_id);

CREATE VIRTUAL TABLE IF NOT EXISTS compendium_fts USING fts5(
  entry_key UNINDEXED,
  kind UNINDEXED,
  name,
  summary,
  source,
  search_text,
  tokenize = 'porter unicode61'
);

-- 7. Campaign Memory Index + FTS5 (keeps Session #50 as lean as Session #1)
CREATE TABLE IF NOT EXISTS memory_entries (
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('party', 'gm')),
  summary TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL,
  gm_secrets TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (campaign_id, id)
);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
  campaign_id UNINDEXED,
  entry_id UNINDEXED,
  kind UNINDEXED,
  visibility UNINDEXED,
  name,
  summary,
  tags,
  body_text,
  gm_secrets,
  tokenize = 'porter unicode61'
);
`;

export const SQLITE_MIGRATION_V2_SQL = `
ALTER TABLE compendium_packs ADD COLUMN content_hash TEXT;

CREATE TABLE IF NOT EXISTS compendium_entries_v2 (
  row_id INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  pack_id TEXT NOT NULL REFERENCES compendium_packs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  source_tier INTEGER NOT NULL DEFAULT 2,
  facet_tags TEXT NOT NULL DEFAULT '',
  canonical_slug TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  cr REAL,
  creature_type TEXT,
  spell_level INTEGER,
  school TEXT,
  class_tags TEXT,
  rarity TEXT,
  search_text TEXT NOT NULL,
  data_json TEXT NOT NULL,
  UNIQUE(kind, id, pack_id)
);

INSERT INTO compendium_entries_v2 (
  id, kind, pack_id, name, source, summary,
  cr, creature_type, spell_level, school, class_tags, rarity,
  search_text, data_json
)
SELECT
  id, kind, pack_id, name, source, summary,
  cr, creature_type, spell_level, school, class_tags, rarity,
  search_text, data_json
FROM compendium_entries;

DROP TABLE compendium_entries;
ALTER TABLE compendium_entries_v2 RENAME TO compendium_entries;

CREATE INDEX IF NOT EXISTS idx_comp_filters ON compendium_entries(kind, cr, spell_level, school, rarity, source);
CREATE INDEX IF NOT EXISTS idx_comp_slug ON compendium_entries(kind, canonical_slug, source_tier);
CREATE INDEX IF NOT EXISTS idx_comp_filters_v2 ON compendium_entries(kind, source_tier, cr, spell_level, school, rarity, source);
CREATE INDEX IF NOT EXISTS idx_comp_pack ON compendium_entries(pack_id);

DROP TABLE IF EXISTS compendium_fts;
CREATE VIRTUAL TABLE compendium_fts USING fts5(
  entry_key UNINDEXED,
  kind UNINDEXED,
  name,
  summary,
  source,
  search_text,
  tokenize = 'porter unicode61'
);

INSERT INTO compendium_fts (rowid, entry_key, kind, name, summary, source, search_text)
SELECT row_id, kind || ':' || id || ':' || pack_id, kind, name, summary, source, search_text
FROM compendium_entries;
`;
