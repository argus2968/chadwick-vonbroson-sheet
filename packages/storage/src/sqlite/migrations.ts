/**
 * Versioned SQLite migration runner backed by `schema_migrations`.
 */
import { classifySourceTier, slugifyCompendiumId } from '@chadwick/compendium';
import type { SqlDb } from './db';
import { SQLITE_MIGRATION_V1_SQL, SQLITE_MIGRATION_V2_SQL } from './schema';

export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
  up?: (db: SqlDb) => void;
}

function getColumnNames(db: SqlDb, table: string): Set<string> {
  const rows = db.prepare<{ name: string }>(`PRAGMA table_info(${table})`).all();
  return new Set(rows.map((r) => r.name));
}

function applyMigrationV2(db: SqlDb): void {
  const packCols = getColumnNames(db, 'compendium_packs');
  if (!packCols.has('content_hash')) {
    db.exec('ALTER TABLE compendium_packs ADD COLUMN content_hash TEXT;');
  }

  const entryCols = getColumnNames(db, 'compendium_entries');
  if (!entryCols.has('row_id')) {
    db.exec(`
      CREATE TABLE compendium_entries_v2 (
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
    `);

    const existingRows = db
      .prepare<{
        id: string;
        kind: string;
        pack_id: string;
        name: string;
        source: string;
        summary: string;
        cr: number | null;
        creature_type: string | null;
        spell_level: number | null;
        school: string | null;
        class_tags: string | null;
        rarity: string | null;
        search_text: string;
        data_json: string;
      }>(
        `SELECT id, kind, pack_id, name, source, summary,
                cr, creature_type, spell_level, school, class_tags, rarity,
                search_text, data_json
         FROM compendium_entries`,
      )
      .all();

    if (existingRows.length > 0) {
      const ins = db.prepare(
        `INSERT INTO compendium_entries_v2 (
           id, kind, pack_id, name, source, source_tier, facet_tags, canonical_slug, summary,
           cr, creature_type, spell_level, school, class_tags, rarity, search_text, data_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const row of existingRows) {
        const tier = classifySourceTier(row.source);
        const slug = slugifyCompendiumId(row.name, row.kind);
        ins.run(
          row.id,
          row.kind,
          row.pack_id,
          row.name,
          row.source,
          tier,
          '',
          slug,
          row.summary,
          row.cr,
          row.creature_type,
          row.spell_level,
          row.school,
          row.class_tags,
          row.rarity,
          row.search_text,
          row.data_json,
        );
      }
    }

    db.exec('DROP TABLE compendium_entries;');
    db.exec('ALTER TABLE compendium_entries_v2 RENAME TO compendium_entries;');
  } else {
    if (!entryCols.has('source_tier')) {
      db.exec('ALTER TABLE compendium_entries ADD COLUMN source_tier INTEGER NOT NULL DEFAULT 2;');
    }
    if (!entryCols.has('facet_tags')) {
      db.exec("ALTER TABLE compendium_entries ADD COLUMN facet_tags TEXT NOT NULL DEFAULT '';");
    }
    if (!entryCols.has('canonical_slug')) {
      db.exec("ALTER TABLE compendium_entries ADD COLUMN canonical_slug TEXT NOT NULL DEFAULT '';");
    }
  }

  db.exec(`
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
  `);
}

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: '001_initial_v2_table_schema',
    sql: SQLITE_MIGRATION_V1_SQL,
  },
  {
    version: 2,
    name: '002_compendium_tiers_slugs_hashes',
    sql: SQLITE_MIGRATION_V2_SQL,
    up: applyMigrationV2,
  },
];

/**
 * Ensures `schema_migrations` exists and applies all pending migrations transactionally.
 * Returns the list of newly applied migration version numbers.
 */
export function runSqliteMigrations(db: SqlDb): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db
    .prepare<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version ASC')
    .all();
  const applied = new Set<number>(appliedRows.map((r) => Number(r.version)));
  const newlyApplied: number[] = [];

  for (const mig of SQLITE_MIGRATIONS) {
    if (applied.has(mig.version)) continue;
    db.transaction(() => {
      if (mig.up) {
        mig.up(db);
      } else {
        db.exec(mig.sql);
      }
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        mig.version,
        mig.name,
        Date.now(),
      );
    });
    newlyApplied.push(mig.version);
  }

  return newlyApplied;
}
