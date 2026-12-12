/**
 * Single Local SQLite Database (`SoloTableDb`) via Node's built-in `node:sqlite` (`DatabaseSync`).
 *
 * Stores Campaigns, Hero Roster, Living World Bible (FTS5 w/ strict party/gm isolation),
 * and full 5e Compendium (SRD + 5etools + Homebrew) with sub-5ms FTS5 search.
 * Zero C++ native bindings, zero IndexedDB, zero Electron dependencies.
 */

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  buildBuiltinPlayerOptionsPack,
  classifySourceTier,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumPackBundle,
  type CompendiumPackMeta,
  type CompendiumSearchHit,
  type CompendiumSearchQuery,
} from '@table/compendium';
import { parseCampaign, parseCharacter, type Campaign, type Character, type MemoryVisibility } from '@table/engine';

export interface StoredCampaignSummary {
  id: string;
  name: string;
  activeHeroId: string | null;
  updatedAt: number;
}

export interface StoredHeroSummary {
  id: string;
  name: string;
  level: number;
  classLabel: string;
  updatedAt: number;
}

export interface MemoryEntryRow {
  id: string;
  campaignId: string;
  kind: 'npc' | 'faction' | 'location' | 'quest' | 'recap' | 'ruling' | 'secret';
  title: string;
  visibility: MemoryVisibility;
  tags: string[];
  body: string;
  data: Record<string, unknown>;
  updatedAt: number;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active_hero_id TEXT,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS campaign_events (
  campaign_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (campaign_id, seq),
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS heroes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  class_label TEXT NOT NULL,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS memory_entries (
  id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('party', 'gm')),
  tags_json TEXT NOT NULL DEFAULT '[]',
  body TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (campaign_id, id)
);

CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
  entry_id UNINDEXED,
  campaign_id UNINDEXED,
  kind,
  title,
  tags,
  body
);

CREATE TABLE IF NOT EXISTS compendium_packs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_format TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0.0',
  entry_count INTEGER NOT NULL DEFAULT 0,
  imported_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS compendium_entries (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  source_tier INTEGER NOT NULL DEFAULT 3,
  summary TEXT NOT NULL,
  cr REAL,
  creature_type TEXT,
  spell_level INTEGER,
  school TEXT,
  rarity TEXT,
  class_tags_json TEXT NOT NULL DEFAULT '[]',
  facet_tags_json TEXT NOT NULL DEFAULT '[]',
  search_text TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL,
  PRIMARY KEY (kind, id),
  FOREIGN KEY (pack_id) REFERENCES compendium_packs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_compendium_kind_cr ON compendium_entries(kind, cr);
CREATE INDEX IF NOT EXISTS idx_compendium_kind_level ON compendium_entries(kind, spell_level);
CREATE INDEX IF NOT EXISTS idx_compendium_pack ON compendium_entries(pack_id);

CREATE VIRTUAL TABLE IF NOT EXISTS compendium_fts USING fts5(
  kind UNINDEXED,
  entry_id UNINDEXED,
  pack_id UNINDEXED,
  name,
  source,
  summary,
  search_text
);
`;

/** Convert arbitrary user/AI search text into a safe FTS5 prefix query with zero syntax-error crashes. */
export function buildSafeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/[^a-zA-Z0-9_']+/)
    .map((t) => t.replace(/'+/g, '').trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return '';
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

export class SoloTableDb {
  readonly path: string;
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath = ':memory:') {
    const isMemory = dbPath === ':memory:' || dbPath.startsWith('file:');
    this.path = isMemory ? dbPath : resolve(dbPath);
    if (!isMemory) {
      mkdirSync(dirname(this.path), { recursive: true });
    }
    this.db = new DatabaseSync(this.path);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.migrate();
    this.ensureBuiltinCompendiumSeeded();
  }

  private migrate(): void {
    this.db.exec(SCHEMA_SQL);
    const row = this.db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as { v?: number | null } | undefined;
    if (!row?.v) {
      this.db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(1, Date.now());
    }
  }

  private ensureBuiltinCompendiumSeeded(): void {
    const existing = this.db
      .prepare('SELECT id FROM compendium_packs WHERE id = ?')
      .get('builtin-18book-5e') as { id?: string } | undefined;
    if (!existing) {
      this.saveCompendiumPack(buildBuiltinPlayerOptionsPack());
    }
  }

  getJournalMode(): string {
    const row = this.db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;
    return String(row?.journal_mode ?? '').toLowerCase();
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Campaigns & Event Log
  // ---------------------------------------------------------------------------

  saveCampaign(campaign: Campaign, activeHeroId: string | null = null): void {
    const heroId = activeHeroId ?? Object.keys(campaign.party)[0] ?? null;
    this.db
      .prepare(
        `INSERT INTO campaigns (id, name, active_hero_id, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           active_hero_id = COALESCE(excluded.active_hero_id, campaigns.active_hero_id),
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`,
      )
      .run(campaign.id, campaign.name, heroId, JSON.stringify(campaign), campaign.updatedAt || Date.now());
  }

  loadCampaign(id: string): { campaign: Campaign; activeHeroId: string | null } | null {
    const row = this.db
      .prepare('SELECT active_hero_id, state_json FROM campaigns WHERE id = ?')
      .get(id) as { active_hero_id: string | null; state_json: string } | undefined;
    if (!row) return null;
    const parsed = parseCampaign(JSON.parse(row.state_json));
    if (!parsed.ok) {
      throw new Error(`Corrupt campaign ${id}: ${parsed.errors.join('; ')}`);
    }
    return { campaign: parsed.campaign, activeHeroId: row.active_hero_id };
  }

  loadLatestCampaign(): { campaign: Campaign; activeHeroId: string | null } | null {
    const row = this.db
      .prepare('SELECT id FROM campaigns ORDER BY updated_at DESC LIMIT 1')
      .get() as { id: string } | undefined;
    return row ? this.loadCampaign(row.id) : null;
  }

  listCampaigns(): StoredCampaignSummary[] {
    const rows = this.db
      .prepare('SELECT id, name, active_hero_id, updated_at FROM campaigns ORDER BY updated_at DESC')
      .all() as Array<{ id: string; name: string; active_hero_id: string | null; updated_at: number }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      activeHeroId: r.active_hero_id,
      updatedAt: r.updated_at,
    }));
  }

  appendCampaignEvent(campaignId: string, seq: number, kind: string, summary: string, payload: unknown): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO campaign_events (campaign_id, seq, kind, summary, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(campaignId, seq, kind, summary, JSON.stringify(payload ?? {}), Date.now());
  }

  // ---------------------------------------------------------------------------
  // Standalone Hero Roster
  // ---------------------------------------------------------------------------

  saveHero(id: string, hero: Character): void {
    this.db
      .prepare(
        `INSERT INTO heroes (id, name, level, class_label, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           level = excluded.level,
           class_label = excluded.class_label,
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`,
      )
      .run(id, hero.identity.name, hero.level, hero.identity.classLabel || `Level ${hero.level}`, JSON.stringify(hero), Date.now());
  }

  loadHero(id: string): Character | null {
    const row = this.db.prepare('SELECT state_json FROM heroes WHERE id = ?').get(id) as { state_json: string } | undefined;
    if (!row) return null;
    const parsed = parseCharacter(JSON.parse(row.state_json));
    return parsed.ok ? parsed.character : null;
  }

  listHeroes(): StoredHeroSummary[] {
    const rows = this.db
      .prepare('SELECT id, name, level, class_label, updated_at FROM heroes ORDER BY updated_at DESC')
      .all() as Array<{ id: string; name: string; level: number; class_label: string; updated_at: number }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      level: r.level,
      classLabel: r.class_label,
      updatedAt: r.updated_at,
    }));
  }

  // ---------------------------------------------------------------------------
  // World Bible Memory (FTS5 + Strict Party/GM Visibility Isolation)
  // ---------------------------------------------------------------------------

  upsertMemory(entry: Omit<MemoryEntryRow, 'updatedAt'> & { updatedAt?: number }): MemoryEntryRow {
    const now = entry.updatedAt ?? Date.now();
    const row: MemoryEntryRow = {
      id: entry.id,
      campaignId: entry.campaignId,
      kind: entry.kind,
      title: entry.title,
      visibility: entry.visibility,
      tags: entry.tags,
      body: entry.body,
      data: entry.data,
      updatedAt: now,
    };

    this.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO memory_entries (id, campaign_id, kind, title, visibility, tags_json, body, data_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(campaign_id, id) DO UPDATE SET
             kind = excluded.kind,
             title = excluded.title,
             visibility = excluded.visibility,
             tags_json = excluded.tags_json,
             body = excluded.body,
             data_json = excluded.data_json,
             updated_at = excluded.updated_at`,
        )
        .run(
          row.id,
          row.campaignId,
          row.kind,
          row.title,
          row.visibility,
          JSON.stringify(row.tags),
          row.body,
          JSON.stringify(row.data),
          row.updatedAt,
        );
      this.db.prepare('DELETE FROM memory_fts WHERE campaign_id = ? AND entry_id = ?').run(row.campaignId, row.id);
      this.db
        .prepare('INSERT INTO memory_fts (entry_id, campaign_id, kind, title, tags, body) VALUES (?, ?, ?, ?, ?, ?)')
        .run(row.id, row.campaignId, row.kind, row.title, row.tags.join(' '), row.body);
    });

    return row;
  }

  deleteMemory(campaignId: string, id: string): boolean {
    let deleted = false;
    this.transaction(() => {
      const res = this.db.prepare('DELETE FROM memory_entries WHERE campaign_id = ? AND id = ?').run(campaignId, id);
      this.db.prepare('DELETE FROM memory_fts WHERE campaign_id = ? AND entry_id = ?').run(campaignId, id);
      deleted = Number(res.changes) > 0;
    });
    return deleted;
  }

  /**
   * Search World Bible entries via FTS5.
   * When `includeGmSecrets` is false, SQL enforces `m.visibility = 'party'` so GM secrets
   * NEVER match queries and CANNOT be probed via FTS5 search-oracle leaks.
   */
  searchMemory(
    campaignId: string,
    opts: { query?: string; kind?: string; includeGmSecrets: boolean; limit?: number },
  ): MemoryEntryRow[] {
    const limit = Math.max(1, Math.min(50, opts.limit ?? 12));
    const ftsQuery = opts.query ? buildSafeFtsQuery(opts.query) : '';
    const params: Array<string | number> = [campaignId];
    const where: string[] = ['m.campaign_id = ?'];

    if (!opts.includeGmSecrets) {
      where.push(`m.visibility = 'party'`);
    }
    if (opts.kind) {
      where.push('m.kind = ?');
      params.push(opts.kind);
    }

    let sql: string;
    if (ftsQuery) {
      sql = `
        SELECT m.*
        FROM memory_fts f
        JOIN memory_entries m ON m.campaign_id = f.campaign_id AND m.id = f.entry_id
        WHERE memory_fts MATCH ? AND ${where.join(' AND ')}
        ORDER BY bm25(memory_fts), m.updated_at DESC
        LIMIT ?
      `;
      params.unshift(ftsQuery);
    } else {
      sql = `
        SELECT m.*
        FROM memory_entries m
        WHERE ${where.join(' AND ')}
        ORDER BY m.updated_at DESC
        LIMIT ?
      `;
    }
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as Array<{
      id: string;
      campaign_id: string;
      kind: MemoryEntryRow['kind'];
      title: string;
      visibility: MemoryVisibility;
      tags_json: string;
      body: string;
      data_json: string;
      updated_at: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      campaignId: r.campaign_id,
      kind: r.kind,
      title: r.title,
      visibility: r.visibility,
      tags: JSON.parse(r.tags_json || '[]') as string[],
      body: r.body,
      data: JSON.parse(r.data_json || '{}') as Record<string, unknown>,
      updatedAt: r.updated_at,
    }));
  }

  // ---------------------------------------------------------------------------
  // Compendium (SRD + 5etools + Homebrew) — Sub-5ms SQLite FTS5
  // ---------------------------------------------------------------------------

  saveCompendiumPack(bundle: CompendiumPackBundle): { packId: string; importedCount: number } {
    const { pack, entries } = bundle;
    this.transaction(() => {
      this.db.prepare('DELETE FROM compendium_fts WHERE pack_id = ?').run(pack.id);
      this.db.prepare('DELETE FROM compendium_entries WHERE pack_id = ?').run(pack.id);
      this.db
        .prepare(
          `INSERT INTO compendium_packs (id, name, source_format, version, entry_count, imported_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             source_format = excluded.source_format,
             version = excluded.version,
             entry_count = excluded.entry_count,
             imported_at = excluded.imported_at`,
        )
        .run(pack.id, pack.name, pack.sourceFormat, pack.version ?? '1.0.0', entries.length, pack.importedAt || Date.now());

      const insertEntry = this.db.prepare(
        `INSERT OR REPLACE INTO compendium_entries (
           kind, id, pack_id, name, source, source_tier, summary, cr, creature_type,
           spell_level, school, rarity, class_tags_json, facet_tags_json, search_text, data_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const deleteFtsRow = this.db.prepare('DELETE FROM compendium_fts WHERE kind = ? AND entry_id = ?');
      const insertFts = this.db.prepare(
        `INSERT INTO compendium_fts (kind, entry_id, pack_id, name, source, summary, search_text)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const e of entries) {
        const tier = e.sourceTier ?? classifySourceTier(e.source);
        insertEntry.run(
          e.kind,
          e.id,
          pack.id,
          e.name,
          e.source,
          tier,
          e.summary,
          e.cr ?? null,
          e.creatureType ?? null,
          e.spellLevel ?? null,
          e.school ?? null,
          e.rarity ?? null,
          JSON.stringify(e.classTags ?? []),
          JSON.stringify(e.facetTags ?? []),
          e.searchText,
          JSON.stringify(e.data ?? {}),
        );
        deleteFtsRow.run(e.kind, e.id);
        insertFts.run(e.kind, e.id, pack.id, e.name, e.source, e.summary, e.searchText);
      }
    });

    return { packId: pack.id, importedCount: entries.length };
  }

  listCompendiumPacks(): CompendiumPackMeta[] {
    const rows = this.db
      .prepare('SELECT id, name, source_format, version, entry_count, imported_at FROM compendium_packs ORDER BY imported_at DESC')
      .all() as Array<{
      id: string;
      name: string;
      source_format: CompendiumPackMeta['sourceFormat'];
      version: string;
      entry_count: number;
      imported_at: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sourceFormat: r.source_format,
      version: r.version,
      entryCount: r.entry_count,
      importedAt: r.imported_at,
    }));
  }

  searchCompendium(query: CompendiumSearchQuery): CompendiumSearchHit[] {
    const limit = Math.max(1, Math.min(100, query.limit ?? 20));
    const where: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (query.kind) {
      where.push('e.kind = ?');
      params.push(query.kind);
    }
    if (query.crMin !== undefined) {
      where.push('e.cr >= ?');
      params.push(query.crMin);
    }
    if (query.crMax !== undefined) {
      where.push('e.cr <= ?');
      params.push(query.crMax);
    }
    if (query.creatureType) {
      where.push('LOWER(e.creature_type) = LOWER(?)');
      params.push(query.creatureType);
    }
    if (query.spellLevel !== undefined) {
      where.push('e.spell_level = ?');
      params.push(query.spellLevel);
    }
    if (query.school) {
      where.push('LOWER(e.school) = LOWER(?)');
      params.push(query.school);
    }
    if (query.rarity) {
      where.push('LOWER(e.rarity) = LOWER(?)');
      params.push(query.rarity);
    }
    if (query.source) {
      where.push('LOWER(e.source) = LOWER(?)');
      params.push(query.source);
    }
    if (query.classTag) {
      where.push('LOWER(e.class_tags_json) LIKE LOWER(?)');
      params.push(`%"${query.classTag}"%`);
    }

    const ftsQuery = query.query ? buildSafeFtsQuery(query.query) : '';
    let sql: string;
    if (ftsQuery) {
      sql = `
        SELECT e.kind, e.id, e.pack_id, e.name, e.source, e.summary, e.source_tier
        FROM compendium_fts f
        JOIN compendium_entries e ON e.kind = f.kind AND e.id = f.entry_id
        WHERE compendium_fts MATCH ? AND ${where.join(' AND ')}
        ORDER BY bm25(compendium_fts), e.source_tier ASC, e.name ASC
        LIMIT ?
      `;
      params.unshift(ftsQuery);
    } else {
      sql = `
        SELECT e.kind, e.id, e.pack_id, e.name, e.source, e.summary, e.source_tier
        FROM compendium_entries e
        WHERE ${where.join(' AND ')}
        ORDER BY e.source_tier ASC, e.name ASC
        LIMIT ?
      `;
    }
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as Array<{
      kind: CompendiumKind;
      id: string;
      pack_id: string;
      name: string;
      source: string;
      summary: string;
      source_tier: number;
    }>;

    return rows.map((r) => ({
      kind: r.kind,
      id: r.id,
      packId: r.pack_id,
      name: r.name,
      source: r.source,
      summary: r.summary,
      sourceTier: r.source_tier,
    }));
  }

  getCompendiumEntry(kind: CompendiumKind, id: string): CompendiumEntry | null {
    const row = this.db
      .prepare('SELECT * FROM compendium_entries WHERE kind = ? AND id = ?')
      .get(kind, id) as
      | {
          kind: CompendiumKind;
          id: string;
          pack_id: string;
          name: string;
          source: string;
          source_tier: number;
          summary: string;
          cr: number | null;
          creature_type: string | null;
          spell_level: number | null;
          school: string | null;
          rarity: string | null;
          class_tags_json: string;
          facet_tags_json: string;
          search_text: string;
          data_json: string;
        }
      | undefined;
    if (!row) return null;
    return {
      kind: row.kind,
      id: row.id,
      packId: row.pack_id,
      name: row.name,
      source: row.source,
      sourceTier: row.source_tier as CompendiumEntry['sourceTier'],
      summary: row.summary,
      cr: row.cr,
      creatureType: row.creature_type,
      spellLevel: row.spell_level,
      school: row.school,
      rarity: row.rarity,
      classTags: JSON.parse(row.class_tags_json || '[]') as string[],
      facetTags: JSON.parse(row.facet_tags_json || '[]') as string[],
      searchText: row.search_text,
      data: JSON.parse(row.data_json || '{}') as Record<string, unknown>,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
