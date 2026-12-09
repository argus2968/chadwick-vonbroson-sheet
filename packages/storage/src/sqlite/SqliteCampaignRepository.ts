/**
 * `SqliteCampaignRepository` — Authoritative Host SQLite Backend (`./data/table.sqlite`).
 *
 * Implements:
 * - `CampaignRepository` (transactional `campaigns` + `campaign_events` undo/redo sync + `memory_entries`/`memory_fts`)
 * - `HeroVaultRepository` (`heroes`)
 * - `CompendiumRepository` (`compendium_packs` + `compendium_entries` + sub-5ms `compendium_fts`)
 * - `RoomRepository` (`rooms` + `room_seats`)
 *
 * Security Invariant:
 * `searchCampaignMemory(..., { includeGmSecrets: false })` restricts SQL to `visibility = 'party'`,
 * restricts FTS5 MATCH strictly to `{name summary tags body_text}` (NEVER matching `gm_secrets`),
 * and omits `gmSecrets` from returned hits — zero oracle leaks!
 */
import { createHash } from 'node:crypto';
import {
  BUILTIN_PLAYER_OPTIONS_PACK_ID,
  buildBuiltinPlayerOptionsPack,
  classifySourceTier,
  compendiumEntrySchema,
  compendiumPackBundleSchema,
  compendiumPackMetaSchema,
  normalizeClassTags,
  normalizeFacetTags,
  normalizeRarity,
  restrictFts5QueryToColumns,
  sanitizeFts5Query,
  slugifyCompendiumId,
} from '@chadwick/compendium';
import type {
  CompendiumEntry,
  CompendiumKind,
  CompendiumPackBundle,
  CompendiumPackMeta,
  CompendiumSearchHit,
  CompendiumSearchQuery,
  CompendiumSourceFormat,
  CompendiumSourceTier,
} from '@chadwick/compendium';
import { parseCampaign, parseCharacter } from '@chadwick/core';
import type { Campaign, Character, MemoryEntityKind, MemoryVisibility } from '@chadwick/core';
import {
  canonicalizePackForHash,
  extractHeroSummaryFields,
  flattenWorldMemoryRows,
  unwrapCampaignParseResult,
  unwrapCharacterParseResult,
} from '../repository';
import type {
  CampaignSummary,
  CompendiumEntryRef,
  HeroVaultRecord,
  HostTableStorage,
  MemorySearchHit,
  MemorySearchQuery,
  RoomRecord,
  RoomSeatRecord,
  SaveCompendiumPackResult,
  SeedCoreCompendiumResult,
  StorageBackendKind,
} from '../repository';
import { DEFAULT_SQLITE_PATH, openSqliteDb } from './db';
import type { SqlDb, SqlParam, SqlStatement } from './db';
import { runSqliteMigrations } from './migrations';

export interface StoredCampaignEventRow {
  id: number;
  campaignId: string;
  seq: number;
  actorJson: string;
  commandName: string;
  commandArgsJson: string;
  inversePatchJson: string | null;
  forwardPatchJson: string | null;
  summary: string;
  undone: boolean;
  createdAt: number;
}

const PUBLIC_MEMORY_FTS_COLUMNS = ['name', 'summary', 'tags', 'body_text'] as const;

function formatClassTagsColumn(tags?: readonly string[]): string {
  const norm = normalizeClassTags(tags);
  return norm.length > 0 ? `,${norm.join(',')},` : '';
}

function parseClassTagsColumn(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function formatFacetTagsColumn(tags?: readonly string[]): string {
  const norm = normalizeFacetTags(tags);
  return norm.length > 0 ? `,${norm.join(',')},` : '';
}

function parseFacetTagsColumn(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function escapeLikeLiteral(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function makeCompendiumEntryKey(kind: string, id: string, packId: string): string {
  return `${kind}:${id}:${packId}`;
}

function computePackSha256Node(bundle: CompendiumPackBundle): string {
  return createHash('sha256').update(canonicalizePackForHash(bundle)).digest('hex');
}

interface CompendiumEntryDbRow {
  row_id: number;
  id: string;
  kind: CompendiumKind;
  pack_id: string;
  name: string;
  source: string;
  source_tier: number;
  facet_tags: string;
  canonical_slug: string;
  summary: string;
  cr: number | null;
  creature_type: string | null;
  spell_level: number | null;
  school: string | null;
  class_tags: string | null;
  rarity: string | null;
  search_text: string;
  data_json: string;
}

function mapEntryRowToCompendiumEntry(row: CompendiumEntryDbRow): CompendiumEntry {
  const facetTags = parseFacetTagsColumn(row.facet_tags);
  const canonicalSlug = row.canonical_slug || slugifyCompendiumId(row.name, row.kind);
  return {
    id: row.id,
    kind: row.kind,
    packId: row.pack_id,
    name: row.name,
    source: row.source,
    sourceTier: (row.source_tier as CompendiumSourceTier) ?? classifySourceTier(row.source),
    ...(facetTags.length > 0 ? { facetTags } : {}),
    canonicalSlug,
    summary: row.summary,
    cr: row.cr,
    creatureType: row.creature_type,
    spellLevel: row.spell_level,
    school: row.school,
    classTags: parseClassTagsColumn(row.class_tags),
    rarity: row.rarity,
    searchText: row.search_text,
    data: JSON.parse(row.data_json) as Record<string, unknown>,
  };
}

export class SqliteCampaignRepository implements HostTableStorage {
  readonly backend: StorageBackendKind = 'sqlite';
  readonly db: SqlDb;
  private readonly preparedStmtCache = new Map<string, SqlStatement<unknown>>();

  constructor(dbOrPath: string | SqlDb = DEFAULT_SQLITE_PATH) {
    this.db = typeof dbOrPath === 'string' ? openSqliteDb(dbOrPath) : dbOrPath;
    runSqliteMigrations(this.db);
  }

  private prepareCached<TRow = Record<string, unknown>>(sql: string): SqlStatement<TRow> {
    let stmt = this.preparedStmtCache.get(sql);
    if (!stmt) {
      if (this.preparedStmtCache.size >= 64) {
        const oldestKey = this.preparedStmtCache.keys().next().value;
        if (oldestKey !== undefined) {
          this.preparedStmtCache.delete(oldestKey);
        }
      }
      stmt = this.db.prepare(sql);
      this.preparedStmtCache.set(sql, stmt);
    }
    return stmt as SqlStatement<TRow>;
  }

  getJournalMode(): string {
    return this.db.getJournalMode();
  }

  listTableNames(): string[] {
    const rows = this.db
      .prepare<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC`,
      )
      .all();
    return rows.map((r) => r.name);
  }

  close(): void {
    this.preparedStmtCache.clear();
    this.db.close();
  }

  // ---------------------------------------------------------------------------
  // CampaignRepository
  // ---------------------------------------------------------------------------

  async saveCampaign(campaign: Campaign): Promise<void> {
    // Strictly validate Schema v4 BEFORE touching SQLite
    const validated = unwrapCampaignParseResult(parseCampaign(campaign), 'Invalid Campaign in saveCampaign');
    const dataJson = JSON.stringify(validated);
    const maxSeq =
      validated.lastEventSeq ??
      validated.eventLog.reduce((max, ev) => (ev.seq > max ? ev.seq : max), 0);
    const memoryRows = flattenWorldMemoryRows(validated.worldMemory);

    this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO campaigns (id, name, schema_version, system, data_json, event_seq, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             schema_version = excluded.schema_version,
             system = excluded.system,
             data_json = excluded.data_json,
             event_seq = excluded.event_seq,
             updated_at = excluded.updated_at`,
        )
        .run(
          validated.id,
          validated.name,
          validated.schemaVersion,
          validated.system,
          dataJson,
          maxSeq,
          validated.createdAt,
          validated.updatedAt,
        );

      // Sync campaign_events cleanly (supports undo/redo AND undo+branch without UNIQUE(campaign_id, seq) collisions)
      const activeSeqs = new Set<number>(validated.eventLog.map((e) => e.seq));
      const existingSeqRows = this.db
        .prepare<{ seq: number }>('SELECT seq FROM campaign_events WHERE campaign_id = ?')
        .all(validated.id);
      const delEventStmt = this.db.prepare('DELETE FROM campaign_events WHERE campaign_id = ? AND seq = ?');
      for (const row of existingSeqRows) {
        if (!activeSeqs.has(row.seq)) {
          delEventStmt.run(validated.id, row.seq);
        }
      }

      const upsertEventStmt = this.db.prepare(
        `INSERT INTO campaign_events (
           campaign_id, seq, actor_json, command_name, command_args_json,
           inverse_patch_json, forward_patch_json, summary, undone, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(campaign_id, seq) DO UPDATE SET
           actor_json = excluded.actor_json,
           command_name = excluded.command_name,
           command_args_json = excluded.command_args_json,
           inverse_patch_json = excluded.inverse_patch_json,
           forward_patch_json = excluded.forward_patch_json,
           summary = excluded.summary,
           undone = excluded.undone`,
      );

      for (let i = 0; i < validated.eventLog.length; i++) {
        const ev = validated.eventLog[i]!;
        const undone = i >= validated.undoCursor ? 1 : 0;
        upsertEventStmt.run(
          validated.id,
          ev.seq,
          JSON.stringify(ev.actor),
          ev.command.type,
          JSON.stringify(ev.command),
          JSON.stringify(ev.inversePatches),
          JSON.stringify(ev.forwardPatches),
          ev.summary,
          undone,
          ev.at,
        );
      }

      // Re-index memory_entries and memory_fts atomically
      this.db.prepare('DELETE FROM memory_fts WHERE campaign_id = ?').run(validated.id);
      this.db.prepare('DELETE FROM memory_entries WHERE campaign_id = ?').run(validated.id);

      const insMemEntry = this.db.prepare(
        `INSERT INTO memory_entries (
           campaign_id, id, kind, name, visibility, summary, tags, body_text, gm_secrets, data_json, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insMemFts = this.db.prepare(
        `INSERT INTO memory_fts (
           campaign_id, entry_id, kind, visibility, name, summary, tags, body_text, gm_secrets
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const row of memoryRows) {
        insMemEntry.run(
          validated.id,
          row.id,
          row.kind,
          row.name,
          row.visibility,
          row.summary,
          row.tagsText,
          row.bodyText,
          row.gmSecrets,
          row.dataJson,
          row.updatedAt,
        );
        insMemFts.run(
          validated.id,
          row.id,
          row.kind,
          row.visibility,
          row.name,
          row.summary,
          row.tagsText,
          row.bodyText,
          row.gmSecrets,
        );
      }
    });
  }

  async getCampaign(id: string): Promise<Campaign | null> {
    const row = this.db
      .prepare<{ data_json: string }>('SELECT data_json FROM campaigns WHERE id = ?')
      .get(id);
    if (!row) return null;
    const raw = JSON.parse(row.data_json) as unknown;
    return unwrapCampaignParseResult(parseCampaign(raw), `Corrupt Campaign "${id}" in SQLite`);
  }

  async listCampaigns(): Promise<CampaignSummary[]> {
    const rows = this.db
      .prepare<{
        id: string;
        name: string;
        schema_version: number;
        system: string;
        data_json: string;
        event_seq: number;
        created_at: number;
        updated_at: number;
      }>('SELECT id, name, schema_version, system, data_json, event_seq, created_at, updated_at FROM campaigns ORDER BY updated_at DESC, name ASC')
      .all();

    return rows.map((r) => {
      let heroCount = 0;
      let hasActiveEncounter = false;
      try {
        const parsed = JSON.parse(r.data_json) as Partial<Campaign>;
        heroCount = parsed.party ? Object.keys(parsed.party).length : 0;
        hasActiveEncounter = Boolean(parsed.encounter?.active);
      } catch {
        // Fallback safely if summary inspection encounters legacy blob
      }
      return {
        id: r.id,
        name: r.name,
        schemaVersion: r.schema_version,
        system: r.system,
        heroCount,
        hasActiveEncounter,
        eventSeq: r.event_seq,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  async deleteCampaign(id: string): Promise<boolean> {
    let deleted = false;
    this.db.transaction(() => {
      // Virtual FTS5 tables do not receive ON DELETE CASCADE automatically
      this.db.prepare('DELETE FROM memory_fts WHERE campaign_id = ?').run(id);
      const res = this.db.prepare('DELETE FROM campaigns WHERE id = ?').run(id);
      deleted = Number(res.changes) > 0;
    });
    return deleted;
  }

  getCampaignEvents(campaignId: string): StoredCampaignEventRow[] {
    const rows = this.db
      .prepare<{
        id: number;
        campaign_id: string;
        seq: number;
        actor_json: string;
        command_name: string;
        command_args_json: string;
        inverse_patch_json: string | null;
        forward_patch_json: string | null;
        summary: string;
        undone: number;
        created_at: number;
      }>('SELECT * FROM campaign_events WHERE campaign_id = ? ORDER BY seq ASC')
      .all(campaignId);

    return rows.map((r) => ({
      id: r.id,
      campaignId: r.campaign_id,
      seq: r.seq,
      actorJson: r.actor_json,
      commandName: r.command_name,
      commandArgsJson: r.command_args_json,
      inversePatchJson: r.inverse_patch_json,
      forwardPatchJson: r.forward_patch_json,
      summary: r.summary,
      undone: r.undone === 1,
      createdAt: r.created_at,
    }));
  }

  async searchCampaignMemory(campaignId: string, query: MemorySearchQuery = {}): Promise<MemorySearchHit[]> {
    const includeGmSecrets = query.includeGmSecrets === true;
    const limit = Math.max(1, Math.min(100, Math.floor(query.limit ?? 12)));

    const kinds: MemoryEntityKind[] = [];
    if (query.kind) kinds.push(query.kind);
    if (query.kinds) {
      for (const k of query.kinds) {
        if (!kinds.includes(k)) kinds.push(k);
      }
    }

    const sanitized = query.query ? sanitizeFts5Query(query.query) : '';
    const hasRawQuery = Boolean(query.query && query.query.trim().length > 0);
    if (hasRawQuery && !sanitized) {
      return [];
    }

    const where: string[] = ['m.campaign_id = ?'];
    const params: SqlParam[] = [campaignId];

    if (!includeGmSecrets) {
      where.push(`m.visibility = 'party'`);
    }

    if (kinds.length > 0) {
      where.push(`m.kind IN (${kinds.map(() => '?').join(', ')})`);
      params.push(...kinds);
    }

    interface MemRow {
      id: string;
      kind: MemoryEntityKind;
      name: string;
      visibility: MemoryVisibility;
      summary: string;
      tags: string;
      gm_secrets: string;
      updated_at: number;
    }

    let rows: MemRow[];

    if (sanitized) {
      // CRITICAL SECURITY ENFORCEMENT:
      // When includeGmSecrets === false, FTS5 MATCH is strictly restricted to public columns
      // `{name summary tags body_text}` so players can NEVER oracle-probe `gm_secrets`!
      const ftsMatch = includeGmSecrets
        ? sanitized
        : restrictFts5QueryToColumns(sanitized, PUBLIC_MEMORY_FTS_COLUMNS);

      const sql = `
        SELECT m.id, m.kind, m.name, m.visibility, m.summary, m.tags, m.gm_secrets, m.updated_at
        FROM memory_fts f
        JOIN memory_entries m
          ON m.campaign_id = f.campaign_id AND m.id = f.entry_id
        WHERE f.campaign_id = ?
          AND memory_fts MATCH ?
          AND ${where.join(' AND ')}
        ORDER BY bm25(memory_fts, 0.0, 0.0, 0.0, 0.0, 10.0, 4.0, 3.0, 1.0, 1.0) ASC, m.updated_at DESC
        LIMIT ?
      `;
      rows = this.db.prepare<MemRow>(sql).all(campaignId, ftsMatch, ...params, limit);
    } else {
      const sql = `
        SELECT m.id, m.kind, m.name, m.visibility, m.summary, m.tags, m.gm_secrets, m.updated_at
        FROM memory_entries m
        WHERE ${where.join(' AND ')}
        ORDER BY m.updated_at DESC, m.name ASC
        LIMIT ?
      `;
      rows = this.db.prepare<MemRow>(sql).all(...params, limit);
    }

    return rows.map((r) => {
      const hit: MemorySearchHit = {
        id: r.id,
        kind: r.kind,
        name: r.name,
        visibility: r.visibility,
        summary: r.summary,
        tags: r.tags ? r.tags.split(/\s+/).filter(Boolean) : [],
        updatedAt: r.updated_at,
      };
      if (includeGmSecrets && r.gm_secrets) {
        hit.gmSecrets = r.gm_secrets;
      }
      return hit;
    });
  }

  // ---------------------------------------------------------------------------
  // HeroVaultRepository
  // ---------------------------------------------------------------------------

  async saveHero(
    id: string,
    character: Character,
    opts?: { portraitUrl?: string | null; createdAt?: number; updatedAt?: number },
  ): Promise<HeroVaultRecord> {
    const validated = unwrapCharacterParseResult(parseCharacter(character), `Invalid Character "${id}" in saveHero`);
    const meta = extractHeroSummaryFields(validated);
    const portraitUrl = opts?.portraitUrl !== undefined ? opts.portraitUrl : meta.portraitUrl;
    const now = opts?.updatedAt ?? Date.now();
    const existing = this.db
      .prepare<{ created_at: number }>('SELECT created_at FROM heroes WHERE id = ?')
      .get(id);
    const createdAt = existing?.created_at ?? opts?.createdAt ?? now;

    this.db
      .prepare(
        `INSERT INTO heroes (id, name, level, class_label, portrait_url, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           level = excluded.level,
           class_label = excluded.class_label,
           portrait_url = excluded.portrait_url,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .run(id, meta.name, meta.level, meta.classLabel, portraitUrl, JSON.stringify(validated), createdAt, now);

    return {
      id,
      name: meta.name,
      level: meta.level,
      classLabel: meta.classLabel,
      portraitUrl,
      character: validated,
      createdAt,
      updatedAt: now,
    };
  }

  async getHero(id: string): Promise<HeroVaultRecord | null> {
    const row = this.db
      .prepare<{
        id: string;
        name: string;
        level: number;
        class_label: string;
        portrait_url: string | null;
        data_json: string;
        created_at: number;
        updated_at: number;
      }>('SELECT * FROM heroes WHERE id = ?')
      .get(id);
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      level: row.level,
      classLabel: row.class_label,
      portraitUrl: row.portrait_url,
      character: unwrapCharacterParseResult(
        parseCharacter(JSON.parse(row.data_json)),
        `Corrupt Character "${row.id}" in SQLite`,
      ),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listHeroes(): Promise<HeroVaultRecord[]> {
    const rows = this.db
      .prepare<{
        id: string;
        name: string;
        level: number;
        class_label: string;
        portrait_url: string | null;
        data_json: string;
        created_at: number;
        updated_at: number;
      }>('SELECT * FROM heroes ORDER BY updated_at DESC, name ASC')
      .all();

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      level: row.level,
      classLabel: row.class_label,
      portraitUrl: row.portrait_url,
      character: unwrapCharacterParseResult(
        parseCharacter(JSON.parse(row.data_json)),
        `Corrupt Character "${row.id}" in SQLite`,
      ),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async deleteHero(id: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM heroes WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // ---------------------------------------------------------------------------
  // CompendiumRepository (Sub-5ms FTS5)
  // ---------------------------------------------------------------------------

  async hasPackContentHash(packId: string, contentHash: string): Promise<boolean> {
    if (!packId || !contentHash) return false;
    const row = this.db
      .prepare<{ ok: number }>('SELECT 1 AS ok FROM compendium_packs WHERE id = ? AND content_hash = ? LIMIT 1')
      .get(packId, contentHash);
    return Boolean(row);
  }

  async saveCompendiumPack(
    bundle: CompendiumPackBundle,
    opts?: { force?: boolean },
  ): Promise<SaveCompendiumPackResult> {
    const packMeta = compendiumPackMetaSchema.parse(bundle.pack);
    const packId = packMeta.id;
    const contentHash = packMeta.contentHash || computePackSha256Node(bundle);

    if (!opts?.force) {
      const existing = this.db
        .prepare<{
          id: string;
          name: string;
          source_format: CompendiumSourceFormat;
          campaign_id: string | null;
          version: string | null;
          content_hash: string | null;
          entry_count: number;
          imported_at: number;
        }>('SELECT id, name, source_format, campaign_id, version, content_hash, entry_count, imported_at FROM compendium_packs WHERE id = ?')
        .get(packId);

      if (
        existing &&
        existing.content_hash === contentHash &&
        existing.entry_count === bundle.entries.length
      ) {
        return {
          id: existing.id,
          name: existing.name,
          sourceFormat: existing.source_format,
          campaignId: existing.campaign_id,
          ...(existing.version ? { version: existing.version } : {}),
          ...(existing.content_hash ? { contentHash: existing.content_hash } : {}),
          entryCount: existing.entry_count,
          importedAt: existing.imported_at,
          skipped: true,
        };
      }
    }

    const validated = compendiumPackBundleSchema.parse(bundle) as CompendiumPackBundle;
    const importedAt = validated.pack.importedAt || Date.now();
    let finalCount = 0;

    this.db.transaction(() => {
      // Clean existing FTS rows for this pack via rowid B-tree lookup
      this.db
        .prepare(
          `DELETE FROM compendium_fts
           WHERE rowid IN (SELECT row_id FROM compendium_entries WHERE pack_id = ?)`,
        )
        .run(packId);
      this.db.prepare('DELETE FROM compendium_entries WHERE pack_id = ?').run(packId);

      this.db
        .prepare(
          `INSERT INTO compendium_packs (id, name, source_format, campaign_id, version, content_hash, entry_count, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             source_format = excluded.source_format,
             campaign_id = excluded.campaign_id,
             version = excluded.version,
             content_hash = excluded.content_hash,
             entry_count = excluded.entry_count,
             imported_at = excluded.imported_at`,
        )
        .run(
          packId,
          validated.pack.name,
          validated.pack.sourceFormat,
          validated.pack.campaignId ?? null,
          validated.pack.version ?? null,
          contentHash,
          validated.entries.length,
          importedAt,
        );

      const insEntry = this.db.prepare<{ row_id: number }>(
        `INSERT INTO compendium_entries (
           id, kind, pack_id, name, source, source_tier, facet_tags, canonical_slug, summary,
           cr, creature_type, spell_level, school, class_tags, rarity,
           search_text, data_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(kind, id, pack_id) DO UPDATE SET
           name = excluded.name,
           source = excluded.source,
           source_tier = excluded.source_tier,
           facet_tags = excluded.facet_tags,
           canonical_slug = excluded.canonical_slug,
           summary = excluded.summary,
           cr = excluded.cr,
           creature_type = excluded.creature_type,
           spell_level = excluded.spell_level,
           school = excluded.school,
           class_tags = excluded.class_tags,
           rarity = excluded.rarity,
           search_text = excluded.search_text,
           data_json = excluded.data_json
         RETURNING row_id`,
      );
      const insFts = this.db.prepare(
        `INSERT INTO compendium_fts (rowid, entry_key, kind, name, summary, source, search_text)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );

      // Deduplicate on (kind, id) within pack so FTS never receives duplicate entry_key rows
      const seen = new Set<string>();
      for (const entry of validated.entries) {
        const entryKey = makeCompendiumEntryKey(entry.kind, entry.id, packId);
        if (seen.has(entryKey)) continue;
        seen.add(entryKey);

        const sourceTier = entry.sourceTier ?? classifySourceTier(entry.source);
        const canonicalSlug = entry.canonicalSlug || slugifyCompendiumId(entry.name, entry.kind);
        const facetTags = formatFacetTagsColumn(entry.facetTags);

        const row = insEntry.get(
          entry.id,
          entry.kind,
          packId,
          entry.name,
          entry.source,
          sourceTier,
          facetTags,
          canonicalSlug,
          entry.summary,
          entry.cr ?? null,
          entry.creatureType ? entry.creatureType.toLowerCase() : null,
          entry.spellLevel ?? null,
          entry.school ? entry.school.toLowerCase() : null,
          formatClassTagsColumn(entry.classTags),
          normalizeRarity(entry.rarity),
          entry.searchText,
          JSON.stringify(entry.data),
        );
        insFts.run(row!.row_id, entryKey, entry.kind, entry.name, entry.summary, entry.source, entry.searchText);
      }

      finalCount = seen.size;
      if (finalCount !== validated.entries.length) {
        this.db.prepare('UPDATE compendium_packs SET entry_count = ? WHERE id = ?').run(finalCount, packId);
      }
    });

    return {
      ...validated.pack,
      contentHash,
      entryCount: finalCount,
      importedAt,
    };
  }

  async upsertCompendiumEntry(
    packMeta: Omit<CompendiumPackMeta, 'entryCount' | 'importedAt'> & { importedAt?: number },
    entry: CompendiumEntry,
  ): Promise<void> {
    const validated = compendiumEntrySchema.parse({ ...entry, packId: packMeta.id }) as CompendiumEntry;
    const packId = packMeta.id;
    const entryKey = makeCompendiumEntryKey(validated.kind, validated.id, packId);
    const now = packMeta.importedAt ?? Date.now();
    const sourceTier = validated.sourceTier ?? classifySourceTier(validated.source);
    const canonicalSlug = validated.canonicalSlug || slugifyCompendiumId(validated.name, validated.kind);
    const facetTags = formatFacetTagsColumn(validated.facetTags);

    this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO compendium_packs (id, name, source_format, campaign_id, version, content_hash, entry_count, imported_at)
           VALUES (?, ?, ?, ?, ?, NULL, 0, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             version = COALESCE(excluded.version, compendium_packs.version),
             content_hash = NULL,
             imported_at = excluded.imported_at`,
        )
        .run(packId, packMeta.name, packMeta.sourceFormat, packMeta.campaignId ?? null, packMeta.version ?? null, now);

      this.db
        .prepare(
          `DELETE FROM compendium_fts
           WHERE rowid IN (SELECT row_id FROM compendium_entries WHERE kind = ? AND id = ? AND pack_id = ?)`,
        )
        .run(validated.kind, validated.id, packId);

      const row = this.db
        .prepare<{ row_id: number }>(
          `INSERT INTO compendium_entries (
             id, kind, pack_id, name, source, source_tier, facet_tags, canonical_slug, summary,
             cr, creature_type, spell_level, school, class_tags, rarity,
             search_text, data_json
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(kind, id, pack_id) DO UPDATE SET
             name = excluded.name,
             source = excluded.source,
             source_tier = excluded.source_tier,
             facet_tags = excluded.facet_tags,
             canonical_slug = excluded.canonical_slug,
             summary = excluded.summary,
             cr = excluded.cr,
             creature_type = excluded.creature_type,
             spell_level = excluded.spell_level,
             school = excluded.school,
             class_tags = excluded.class_tags,
             rarity = excluded.rarity,
             search_text = excluded.search_text,
             data_json = excluded.data_json
           RETURNING row_id`,
        )
        .get(
          validated.id,
          validated.kind,
          packId,
          validated.name,
          validated.source,
          sourceTier,
          facetTags,
          canonicalSlug,
          validated.summary,
          validated.cr ?? null,
          validated.creatureType ? validated.creatureType.toLowerCase() : null,
          validated.spellLevel ?? null,
          validated.school ? validated.school.toLowerCase() : null,
          formatClassTagsColumn(validated.classTags),
          normalizeRarity(validated.rarity),
          validated.searchText,
          JSON.stringify(validated.data),
        );

      this.db
        .prepare(
          `INSERT INTO compendium_fts (rowid, entry_key, kind, name, summary, source, search_text)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(row!.row_id, entryKey, validated.kind, validated.name, validated.summary, validated.source, validated.searchText);

      const countRow = this.db
        .prepare<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM compendium_entries WHERE pack_id = ?')
        .get(packId);
      this.db.prepare('UPDATE compendium_packs SET entry_count = ? WHERE id = ?').run(countRow?.cnt ?? 0, packId);
    });
  }

  async listCompendiumPacks(opts?: { campaignId?: string | null; includeGlobal?: boolean }): Promise<CompendiumPackMeta[]> {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts?.campaignId) {
      if (opts.includeGlobal === false) {
        where.push('campaign_id = ?');
        params.push(opts.campaignId);
      } else {
        where.push('(campaign_id IS NULL OR campaign_id = ?)');
        params.push(opts.campaignId);
      }
    } else if (opts?.campaignId === null) {
      where.push('campaign_id IS NULL');
    }

    const sql = `SELECT * FROM compendium_packs ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY imported_at DESC, name ASC`;
    const rows = this.db
      .prepare<{
        id: string;
        name: string;
        source_format: CompendiumSourceFormat;
        campaign_id: string | null;
        version: string | null;
        content_hash: string | null;
        entry_count: number;
        imported_at: number;
      }>(sql)
      .all(...params);

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sourceFormat: r.source_format,
      campaignId: r.campaign_id,
      ...(r.version ? { version: r.version } : {}),
      ...(r.content_hash ? { contentHash: r.content_hash } : {}),
      entryCount: r.entry_count,
      importedAt: r.imported_at,
    }));
  }

  async deleteCompendiumPack(packId: string): Promise<boolean> {
    let deleted = false;
    this.db.transaction(() => {
      this.db
        .prepare(
          `DELETE FROM compendium_fts
           WHERE rowid IN (SELECT row_id FROM compendium_entries WHERE pack_id = ?)`,
        )
        .run(packId);
      const res = this.db.prepare('DELETE FROM compendium_packs WHERE id = ?').run(packId);
      deleted = Number(res.changes) > 0;
    });
    return deleted;
  }

  async searchCompendium(query: CompendiumSearchQuery = {}): Promise<CompendiumSearchHit[]> {
    const limit = Math.max(1, Math.min(200, Math.floor(query.limit ?? 20)));
    const collapseReprints = query.collapseReprints ?? true;
    const sanitized = query.query ? sanitizeFts5Query(query.query) : '';
    const hasRawQuery = Boolean(query.query && query.query.trim().length > 0);
    if (hasRawQuery && !sanitized) {
      return [];
    }

    const where: string[] = [];
    const params: SqlParam[] = [];

    if (query.kind) {
      where.push('e.kind = ?');
      params.push(query.kind);
    }
    if (query.crMin !== undefined) {
      where.push('e.cr IS NOT NULL AND e.cr >= ?');
      params.push(query.crMin);
    }
    if (query.crMax !== undefined) {
      where.push('e.cr IS NOT NULL AND e.cr <= ?');
      params.push(query.crMax);
    }
    if (query.creatureType) {
      where.push("e.creature_type IS NOT NULL AND LOWER(e.creature_type) LIKE ? ESCAPE '\\'");
      params.push(`%${escapeLikeLiteral(query.creatureType.trim().toLowerCase())}%`);
    }
    if (query.spellLevel !== undefined) {
      where.push('e.spell_level = ?');
      params.push(query.spellLevel);
    }
    if (query.school) {
      where.push('LOWER(e.school) = ?');
      params.push(query.school.trim().toLowerCase());
    }
    if (query.classTag) {
      where.push("LOWER(e.class_tags) LIKE ? ESCAPE '\\'");
      params.push(`%,${escapeLikeLiteral(query.classTag.trim().toLowerCase())},%`);
    }
    if (query.rarity) {
      const normRarity = normalizeRarity(query.rarity);
      if (normRarity) {
        where.push('LOWER(e.rarity) = ?');
        params.push(normRarity);
      }
    }
    if (query.source) {
      where.push('LOWER(e.source) = ?');
      params.push(query.source.trim().toLowerCase());
    }
    if (query.sourceTiers && query.sourceTiers.length > 0) {
      where.push(`e.source_tier IN (${query.sourceTiers.map(() => '?').join(', ')})`);
      params.push(...query.sourceTiers);
    }
    if (query.facetTags && query.facetTags.length > 0) {
      for (const tag of query.facetTags) {
        const clean = tag.trim().toLowerCase();
        if (clean) {
          where.push("LOWER(e.facet_tags) LIKE ? ESCAPE '\\'");
          params.push(`%,${escapeLikeLiteral(clean)},%`);
        }
      }
    }
    if (query.packIds && query.packIds.length > 0) {
      where.push(`e.pack_id IN (${query.packIds.map(() => '?').join(', ')})`);
      params.push(...query.packIds);
    }

    interface HitRow {
      kind: CompendiumKind;
      id: string;
      pack_id: string;
      name: string;
      source: string;
      summary: string;
      source_tier: number;
      canonical_slug: string;
      name_rank?: number;
      score?: number;
    }

    const fetchLimit = collapseReprints ? Math.min(2000, Math.max(limit * 8, 120)) : limit;
    let rows: HitRow[];

    if (sanitized) {
      const rawLower = query.query!.trim().toLowerCase();
      const isAsciiPlain = !/[%_\\]/.test(rawLower) && /^[\x00-\x7f]*$/.test(rawLower);
      const prefixPattern = isAsciiPlain ? `${rawLower}%` : `${escapeLikeLiteral(rawLower)}%`;
      const exactClause = isAsciiPlain ? 'e.name LIKE ?' : 'LOWER(e.name) = ?';
      const prefixClause = isAsciiPlain ? 'e.name LIKE ?' : "LOWER(e.name) LIKE ? ESCAPE '\\'";
      const filterClause = where.length > 0 ? `AND ${where.join(' AND ')}` : '';
      const sql = `
        SELECT e.kind, e.id, e.pack_id, e.name, e.source, e.summary, e.source_tier, e.canonical_slug,
               CASE
                 WHEN ${exactClause} THEN 0
                 WHEN ${prefixClause} THEN 1
                 ELSE 2
               END AS name_rank,
               bm25(compendium_fts, 0.0, 0.0, 10.0, 3.0, 1.0, 1.0) AS score
        FROM compendium_fts f
        JOIN compendium_entries e
          ON e.row_id = f.rowid
        WHERE compendium_fts MATCH ?
        ${filterClause}
        ORDER BY name_rank ASC, e.source_tier ASC, score ASC, LENGTH(e.name) ASC, e.name ASC
        LIMIT ?
      `;
      rows = this.prepareCached<HitRow>(sql).all(rawLower, prefixPattern, sanitized, ...params, fetchLimit);
    } else {
      const filterClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const sql = `
        SELECT e.kind, e.id, e.pack_id, e.name, e.source, e.summary, e.source_tier, e.canonical_slug
        FROM compendium_entries e
        ${filterClause}
        ORDER BY e.source_tier ASC, LENGTH(e.name) ASC, e.name ASC
        LIMIT ?
      `;
      rows = this.prepareCached<HitRow>(sql).all(...params, fetchLimit);
    }

    if (!collapseReprints) {
      return rows.slice(0, limit).map((r) => ({
        kind: r.kind,
        id: r.id,
        packId: r.pack_id,
        name: r.name,
        source: r.source,
        summary: r.summary,
        sourceTier: r.source_tier,
        ...(r.canonical_slug ? { canonicalSlug: r.canonical_slug } : {}),
      }));
    }

    // Group by (kind, canonical_slug) so tier-1 Core strictly beats tier-3 adventure reprints
    const groups = new Map<string, HitRow[]>();
    for (const r of rows) {
      const slug = r.canonical_slug || slugifyCompendiumId(r.name, r.kind);
      const groupKey = `${r.kind}:${slug}`;
      let list = groups.get(groupKey);
      if (!list) {
        list = [];
        groups.set(groupKey, list);
      }
      list.push(r);
    }

    const collapsed: Array<{ primary: HitRow; slug: string; reprintSources: string[] }> = [];
    for (const group of groups.values()) {
      group.sort(
        (a, b) =>
          a.source_tier - b.source_tier ||
          (a.name_rank ?? 2) - (b.name_rank ?? 2) ||
          (a.score ?? 0) - (b.score ?? 0) ||
          a.source.localeCompare(b.source),
      );
      const primary = group[0]!;
      const slug = primary.canonical_slug || slugifyCompendiumId(primary.name, primary.kind);
      const seenSources = new Set<string>([primary.source]);
      const reprintSources: string[] = [];
      for (let i = 1; i < group.length; i++) {
        const alt = group[i]!.source;
        if (!seenSources.has(alt)) {
          seenSources.add(alt);
          reprintSources.push(alt);
        }
      }
      collapsed.push({ primary, slug, reprintSources });
    }

    collapsed.sort(
      (a, b) =>
        (a.primary.name_rank ?? 2) - (b.primary.name_rank ?? 2) ||
        a.primary.source_tier - b.primary.source_tier ||
        (a.primary.score ?? 0) - (b.primary.score ?? 0) ||
        a.primary.name.length - b.primary.name.length ||
        a.primary.name.localeCompare(b.primary.name),
    );

    const top = collapsed.slice(0, limit);

    // For filter-only queries (no FTS query), backfill reprintSources via covering idx_comp_slug
    // in case tier-3 reprints lay beyond fetchLimit.
    if (!sanitized && top.length > 0) {
      const slugTargets = top.filter((t) => Boolean(t.primary.canonical_slug));
      if (slugTargets.length > 0) {
        const valueTuples = slugTargets.map(() => '(?, ?)').join(', ');
        const tupleParams: SqlParam[] = [];
        for (const t of slugTargets) {
          tupleParams.push(t.primary.kind, t.primary.canonical_slug);
        }
        const extraFilterClause = where.length > 0 ? `AND ${where.join(' AND ')}` : '';
        const altRows = this.db
          .prepare<{ kind: CompendiumKind; canonical_slug: string; source: string; source_tier: number }>(
            `SELECT e.kind, e.canonical_slug, e.source, e.source_tier
             FROM compendium_entries e
             WHERE (e.kind, e.canonical_slug) IN (VALUES ${valueTuples})
             ${extraFilterClause}
             ORDER BY e.source_tier ASC, e.source ASC`,
          )
          .all(...tupleParams, ...params);

        const bySlug = new Map<string, string[]>();
        for (const ar of altRows) {
          const k = `${ar.kind}:${ar.canonical_slug}`;
          let arr = bySlug.get(k);
          if (!arr) {
            arr = [];
            bySlug.set(k, arr);
          }
          arr.push(ar.source);
        }
        for (const item of top) {
          const k = `${item.primary.kind}:${item.primary.canonical_slug}`;
          const allSources = bySlug.get(k);
          if (allSources && allSources.length > 1) {
            const seen = new Set<string>([item.primary.source]);
            const merged: string[] = [];
            for (const s of allSources) {
              if (!seen.has(s)) {
                seen.add(s);
                merged.push(s);
              }
            }
            item.reprintSources = merged;
          }
        }
      }
    }

    return top.map(({ primary, slug, reprintSources }) => ({
      kind: primary.kind,
      id: primary.id,
      packId: primary.pack_id,
      name: primary.name,
      source: primary.source,
      summary: primary.summary,
      sourceTier: primary.source_tier,
      canonicalSlug: slug,
      ...(reprintSources.length > 0 ? { reprintSources } : {}),
    }));
  }

  async getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string): Promise<CompendiumEntry | null> {
    const row = packId
      ? this.db
          .prepare<CompendiumEntryDbRow>('SELECT * FROM compendium_entries WHERE kind = ? AND id = ? AND pack_id = ?')
          .get(kind, id, packId)
      : this.db
          .prepare<CompendiumEntryDbRow>(
            `SELECT e.* FROM compendium_entries e
             JOIN compendium_packs p ON p.id = e.pack_id
             WHERE e.kind = ? AND e.id = ?
             ORDER BY
               e.source_tier ASC,
               CASE p.source_format
                 WHEN 'homebrew' THEN 0
                 WHEN '5etools' THEN 1
                 WHEN 'srd51' THEN 2
                 WHEN 'open5e' THEN 3
                 ELSE 4
               END ASC,
               p.imported_at DESC
             LIMIT 1`,
          )
          .get(kind, id);

    if (!row) return null;
    return mapEntryRowToCompendiumEntry(row);
  }

  async getCompendiumEntriesByIds(refs: ReadonlyArray<CompendiumEntryRef>): Promise<CompendiumEntry[]> {
    if (refs.length === 0) return [];

    // Deduplicate requested refs while preserving caller order
    const uniqueRefs: CompendiumEntryRef[] = [];
    const seenReqKeys = new Set<string>();
    const kindIdPairs: Array<{ kind: CompendiumKind; id: string }> = [];
    const seenPairKeys = new Set<string>();

    for (const ref of refs) {
      const reqKey = `${ref.kind}\0${ref.id}\0${ref.packId ?? ''}`;
      if (seenReqKeys.has(reqKey)) continue;
      seenReqKeys.add(reqKey);
      uniqueRefs.push(ref);

      const pairKey = `${ref.kind}\0${ref.id}`;
      if (!seenPairKeys.has(pairKey)) {
        seenPairKeys.add(pairKey);
        kindIdPairs.push({ kind: ref.kind, id: ref.id });
      }
    }

    const exactMap = new Map<string, CompendiumEntry>();
    const bestMap = new Map<string, CompendiumEntry>();

    // Batch in chunks of 400 pairs so we stay well below SQLite's parameter cap
    const CHUNK_SIZE = 400;
    for (let offset = 0; offset < kindIdPairs.length; offset += CHUNK_SIZE) {
      const chunk = kindIdPairs.slice(offset, offset + CHUNK_SIZE);
      const valueTuples = chunk.map(() => '(?, ?)').join(', ');
      const queryParams: SqlParam[] = [];
      for (const p of chunk) {
        queryParams.push(p.kind, p.id);
      }

      const rows = this.db
        .prepare<CompendiumEntryDbRow>(
          `SELECT e.*
           FROM compendium_entries e
           JOIN compendium_packs p ON p.id = e.pack_id
           WHERE (e.kind, e.id) IN (VALUES ${valueTuples})
           ORDER BY
             e.source_tier ASC,
             CASE p.source_format
               WHEN 'homebrew' THEN 0
               WHEN '5etools' THEN 1
               WHEN 'srd51' THEN 2
               WHEN 'open5e' THEN 3
               ELSE 4
             END ASC,
             p.imported_at DESC`,
        )
        .all(...queryParams);

      for (const row of rows) {
        const entry = mapEntryRowToCompendiumEntry(row);
        const exactKey = `${entry.kind}\0${entry.id}\0${entry.packId}`;
        if (!exactMap.has(exactKey)) {
          exactMap.set(exactKey, entry);
        }
        const pairKey = `${entry.kind}\0${entry.id}`;
        if (!bestMap.has(pairKey)) {
          bestMap.set(pairKey, entry);
        }
      }
    }

    const out: CompendiumEntry[] = [];
    const emittedEntryKeys = new Set<string>();
    for (const ref of uniqueRefs) {
      const entry = ref.packId
        ? exactMap.get(`${ref.kind}\0${ref.id}\0${ref.packId}`)
        : bestMap.get(`${ref.kind}\0${ref.id}`);
      if (!entry) continue;
      const emittedKey = `${entry.kind}\0${entry.id}\0${entry.packId}`;
      if (emittedEntryKeys.has(emittedKey)) continue;
      emittedEntryKeys.add(emittedKey);
      out.push(entry);
    }
    return out;
  }

  /**
   * Idempotently seeds both the 18-book built-in player options pack AND the full offline
   * SRD 5.1 Core Pack (lazy-loaded strictly via `@chadwick/compendium/srd-data`) in `< 2s`.
   */
  async seedCoreCompendium(opts?: { force?: boolean }): Promise<SeedCoreCompendiumResult> {
    const start = performance.now();
    const seededPacks: string[] = [];
    const skippedPacks: string[] = [];
    let totalEntries = 0;

    const existing = new Map<string, { version: string | null; entry_count: number }>();
    const existingRows = this.db
      .prepare<{ id: string; version: string | null; entry_count: number }>(
        'SELECT id, version, entry_count FROM compendium_packs',
      )
      .all();
    for (const r of existingRows) {
      existing.set(r.id, { version: r.version, entry_count: r.entry_count });
    }

    // 1. 18-book built-in player options pack
    const builtinPack = buildBuiltinPlayerOptionsPack();
    const existingBuiltin = existing.get(BUILTIN_PLAYER_OPTIONS_PACK_ID);
    if (
      !opts?.force &&
      existingBuiltin &&
      existingBuiltin.version === builtinPack.pack.version &&
      existingBuiltin.entry_count === builtinPack.entries.length
    ) {
      skippedPacks.push(BUILTIN_PLAYER_OPTIONS_PACK_ID);
      totalEntries += existingBuiltin.entry_count;
    } else {
      await this.saveCompendiumPack(builtinPack);
      seededPacks.push(BUILTIN_PLAYER_OPTIONS_PACK_ID);
      totalEntries += builtinPack.entries.length;
    }

    // 2. Full SRD 5.1 Core Pack via dedicated `@chadwick/compendium/srd-data` subpath
    const srdModule = await import('@chadwick/compendium/srd-data');
    const srdPack = await srdModule.loadSrd51CorePack();
    const existingSrd = existing.get(srdModule.SRD51_PACK_ID);
    if (
      !opts?.force &&
      existingSrd &&
      existingSrd.version === srdPack.pack.version &&
      existingSrd.entry_count === srdPack.entries.length
    ) {
      skippedPacks.push(srdModule.SRD51_PACK_ID);
      totalEntries += existingSrd.entry_count;
    } else {
      await this.saveCompendiumPack(srdPack);
      seededPacks.push(srdModule.SRD51_PACK_ID);
      totalEntries += srdPack.entries.length;
    }

    return {
      seededPacks,
      skippedPacks,
      totalEntries,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  // ---------------------------------------------------------------------------
  // RoomRepository
  // ---------------------------------------------------------------------------

  async createRoom(
    room: Omit<RoomRecord, 'createdAt' | 'active'> & { createdAt?: number; active?: boolean },
  ): Promise<RoomRecord> {
    const createdAt = room.createdAt ?? Date.now();
    const active = room.active ?? true;
    this.db
      .prepare(
        `INSERT INTO rooms (room_code, campaign_id, gm_token, mcp_bearer_token, created_at, active)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(room_code) DO UPDATE SET
           campaign_id = excluded.campaign_id,
           gm_token = excluded.gm_token,
           mcp_bearer_token = excluded.mcp_bearer_token,
           active = excluded.active`,
      )
      .run(room.roomCode, room.campaignId, room.gmToken, room.mcpBearerToken, createdAt, active ? 1 : 0);

    return {
      roomCode: room.roomCode,
      campaignId: room.campaignId,
      gmToken: room.gmToken,
      mcpBearerToken: room.mcpBearerToken,
      createdAt,
      active,
    };
  }

  async getRoom(roomCode: string): Promise<RoomRecord | null> {
    const row = this.db
      .prepare<{
        room_code: string;
        campaign_id: string;
        gm_token: string;
        mcp_bearer_token: string;
        created_at: number;
        active: number;
      }>('SELECT * FROM rooms WHERE room_code = ?')
      .get(roomCode);
    if (!row) return null;
    return {
      roomCode: row.room_code,
      campaignId: row.campaign_id,
      gmToken: row.gm_token,
      mcpBearerToken: row.mcp_bearer_token,
      createdAt: row.created_at,
      active: row.active === 1,
    };
  }

  async listRoomsForCampaign(campaignId: string): Promise<RoomRecord[]> {
    const rows = this.db
      .prepare<{
        room_code: string;
        campaign_id: string;
        gm_token: string;
        mcp_bearer_token: string;
        created_at: number;
        active: number;
      }>('SELECT * FROM rooms WHERE campaign_id = ? ORDER BY created_at DESC')
      .all(campaignId);
    return rows.map((row) => ({
      roomCode: row.room_code,
      campaignId: row.campaign_id,
      gmToken: row.gm_token,
      mcpBearerToken: row.mcp_bearer_token,
      createdAt: row.created_at,
      active: row.active === 1,
    }));
  }

  async setRoomActive(roomCode: string, active: boolean): Promise<boolean> {
    const res = this.db.prepare('UPDATE rooms SET active = ? WHERE room_code = ?').run(active ? 1 : 0, roomCode);
    return Number(res.changes) > 0;
  }

  async deleteRoom(roomCode: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM rooms WHERE room_code = ?').run(roomCode);
    return Number(res.changes) > 0;
  }

  async upsertSeat(seat: RoomSeatRecord): Promise<RoomSeatRecord> {
    this.db
      .prepare(
        `INSERT INTO room_seats (seat_code, room_code, role, hero_id, player_name, claimed_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(seat_code) DO UPDATE SET
           room_code = excluded.room_code,
           role = excluded.role,
           hero_id = excluded.hero_id,
           player_name = excluded.player_name,
           claimed_at = excluded.claimed_at`,
      )
      .run(seat.seatCode, seat.roomCode, seat.role, seat.heroId ?? null, seat.playerName ?? null, seat.claimedAt ?? null);
    return { ...seat };
  }

  async getSeat(seatCode: string): Promise<RoomSeatRecord | null> {
    const row = this.db
      .prepare<{
        seat_code: string;
        room_code: string;
        role: 'gm' | 'player';
        hero_id: string | null;
        player_name: string | null;
        claimed_at: number | null;
      }>('SELECT * FROM room_seats WHERE seat_code = ?')
      .get(seatCode);
    if (!row) return null;
    return {
      seatCode: row.seat_code,
      roomCode: row.room_code,
      role: row.role,
      heroId: row.hero_id,
      playerName: row.player_name,
      claimedAt: row.claimed_at,
    };
  }

  async listSeats(roomCode: string): Promise<RoomSeatRecord[]> {
    const rows = this.db
      .prepare<{
        seat_code: string;
        room_code: string;
        role: 'gm' | 'player';
        hero_id: string | null;
        player_name: string | null;
        claimed_at: number | null;
      }>('SELECT * FROM room_seats WHERE room_code = ? ORDER BY role ASC, seat_code ASC')
      .all(roomCode);
    return rows.map((row) => ({
      seatCode: row.seat_code,
      roomCode: row.room_code,
      role: row.role,
      heroId: row.hero_id,
      playerName: row.player_name,
      claimedAt: row.claimed_at,
    }));
  }

  async deleteSeat(seatCode: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM room_seats WHERE seat_code = ?').run(seatCode);
    return Number(res.changes) > 0;
  }
}
