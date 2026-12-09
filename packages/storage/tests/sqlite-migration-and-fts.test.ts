import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { CompendiumEntry, CompendiumPackBundle } from '@chadwick/compendium';
import {
  DEFAULT_SQLITE_PATH,
  SQLITE_MIGRATION_V1_SQL,
  SQLITE_REQUIRED_TABLES,
  SqliteCampaignRepository,
  openSqliteDb,
  runSqliteMigrations,
} from '@chadwick/storage/sqlite';
import { canonicalizePackForHash, sha256HexPure } from '@chadwick/storage';

const tempDirs: string[] = [];

function makeTempDbPath(filename = 'test-table.sqlite'): string {
  const dir = mkdtempSync(join(tmpdir(), 'chadwick-storage-test-'));
  tempDirs.push(dir);
  return join(dir, filename);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeMonsterEntry(opts: {
  id: string;
  packId: string;
  name: string;
  source: string;
  sourceTier?: 0 | 1 | 2 | 3;
  canonicalSlug?: string;
  facetTags?: string[];
  cr?: number;
  creatureType?: string;
  summary?: string;
  searchText?: string;
}): CompendiumEntry {
  return {
    id: opts.id,
    kind: 'monster',
    packId: opts.packId,
    name: opts.name,
    source: opts.source,
    ...(opts.sourceTier !== undefined ? { sourceTier: opts.sourceTier } : {}),
    ...(opts.facetTags ? { facetTags: opts.facetTags } : {}),
    ...(opts.canonicalSlug ? { canonicalSlug: opts.canonicalSlug } : {}),
    summary: opts.summary ?? `CR ${opts.cr ?? 0.25} Small ${opts.creatureType ?? 'humanoid'} · AC 15, HP 7`,
    cr: opts.cr ?? 0.25,
    creatureType: opts.creatureType ?? 'humanoid',
    searchText: opts.searchText ?? `${opts.name} ${opts.creatureType ?? 'humanoid'} ${opts.source} scimitar shortbow`,
    data: {
      id: opts.id,
      name: opts.name,
      source: opts.source,
      cr: opts.cr ?? 0.25,
    },
  };
}

describe('SQLite v2 Schema, Migrations, Sub-5ms FTS5, Content Hash & Batch Lookup', () => {
  it('resolves DEFAULT_SQLITE_PATH cleanly as an absolute cross-platform path and creates 11 WAL tables', () => {
    expect(isAbsolute(DEFAULT_SQLITE_PATH)).toBe(true);

    const dbPath = makeTempDbPath('wal-check.sqlite');
    const repo = new SqliteCampaignRepository(dbPath);
    try {
      expect(repo.getJournalMode()).toBe('wal');
      const tables = repo.listTableNames();
      for (const req of SQLITE_REQUIRED_TABLES) {
        expect(tables).toContain(req);
      }
      expect(tables.length).toBeGreaterThanOrEqual(11);

      const migs = repo.db
        .prepare<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version ASC')
        .all();
      expect(migs.map((m) => m.version)).toEqual([1, 2]);
    } finally {
      repo.close();
    }
  });

  it('safely upgrades an existing populated v1 database to v2 idempotently', async () => {
    const dbPath = makeTempDbPath('upgrade-v1-v2.sqlite');
    const db = openSqliteDb(dbPath);
    try {
      // Simulate an authentic pre-M2A v1 database
      db.exec(SQLITE_MIGRATION_V1_SQL);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (1, ?, ?)').run(
        '001_initial_v2_table_schema',
        1700000000000,
      );
      db.prepare(
        `INSERT INTO compendium_packs (id, name, source_format, campaign_id, version, entry_count, imported_at)
         VALUES ('legacy-pack', 'Legacy v1 Pack', '5etools', NULL, '1.0.0', 2, 1700000000000)`,
      ).run();
      db.prepare(
        `INSERT INTO compendium_entries (
           id, kind, pack_id, name, source, summary, cr, creature_type, search_text, data_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'goblin',
        'monster',
        'legacy-pack',
        'Goblin',
        'MM',
        'CR 1/4 Small humanoid · AC 15, HP 7',
        0.25,
        'humanoid',
        'Goblin humanoid MM nimble escape scimitar',
        JSON.stringify({ id: 'goblin', name: 'Goblin', source: 'MM' }),
      );
      db.prepare(
        `INSERT INTO compendium_entries (
           id, kind, pack_id, name, source, summary, cr, creature_type, search_text, data_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'goblin--lmop',
        'monster',
        'legacy-pack',
        'Goblin',
        'LMoP',
        'CR 1/4 Small humanoid · AC 15, HP 7',
        0.25,
        'humanoid',
        'Goblin humanoid LMoP cragmaw hideout',
        JSON.stringify({ id: 'goblin--lmop', name: 'Goblin', source: 'LMoP' }),
      );
      db.prepare(
        `INSERT INTO compendium_fts (entry_key, kind, name, summary, source, search_text)
         VALUES ('monster:goblin:legacy-pack', 'monster', 'Goblin', 'CR 1/4 Small humanoid', 'MM', 'Goblin humanoid MM')`,
      ).run();
    } finally {
      db.close();
    }

    // Open with v2 repository — must upgrade v1 -> v2 seamlessly
    const repo = new SqliteCampaignRepository(dbPath);
    try {
      const migs = repo.db
        .prepare<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version ASC')
        .all();
      expect(migs.map((m) => m.version)).toEqual([1, 2]);

      // Re-running migrations must be a clean 0-op
      expect(runSqliteMigrations(repo.db)).toEqual([]);

      // Existing rows preserved with row_id, source_tier, canonical_slug & rebuilt FTS5
      const collapsed = await repo.searchCompendium({ query: 'goblin', kind: 'monster' });
      expect(collapsed.length).toBe(1);
      expect(collapsed[0]?.id).toBe('goblin');
      expect(collapsed[0]?.source).toBe('MM');
      expect(collapsed[0]?.sourceTier).toBe(1);
      expect(collapsed[0]?.canonicalSlug).toBe('goblin');
      expect(collapsed[0]?.reprintSources).toEqual(['LMoP']);

      const all = await repo.searchCompendium({ query: 'goblin', kind: 'monster', collapseReprints: false });
      expect(all.length).toBe(2);
    } finally {
      repo.close();
    }
  });

  it('delivers sub-5ms FTS5 queries across 8,500+ rows with BM25 and source_tier ranking', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      const entries: CompendiumEntry[] = [];
      for (let i = 0; i < 8500; i++) {
        const isDrake = i % 100 === 0;
        const hasDarkvision = i % 25 === 0;
        entries.push(
          makeMonsterEntry({
            id: `synth-creature-${i}`,
            packId: 'bench-pack',
            name: isDrake ? `Shadow Drake ${i}` : `Dungeon Denizen ${i}`,
            source: i % 2 === 0 ? 'VGM' : 'MTF',
            sourceTier: 2,
            canonicalSlug: `synth-creature-${i}`,
            cr: (i % 20) + 1,
            creatureType: isDrake ? 'dragon' : 'monstrosity',
            searchText: `Denizen ${i} claw bite multiattack${hasDarkvision ? ' darkvision' : ''}`,
          }),
        );
      }
      entries.push(
        makeMonsterEntry({
          id: 'goblin--lmop',
          packId: 'bench-pack',
          name: 'Goblin',
          source: 'LMoP',
          sourceTier: 3,
          canonicalSlug: 'goblin',
          facetTags: ['environment:forest', 'cr-tier:low'],
          searchText: 'Goblin goblinoid LMoP cragmaw scimitar shortbow',
        }),
        makeMonsterEntry({
          id: 'goblin',
          packId: 'bench-pack',
          name: 'Goblin',
          source: 'MM',
          sourceTier: 1,
          canonicalSlug: 'goblin',
          facetTags: ['environment:forest', 'environment:underdark', 'cr-tier:low'],
          searchText: 'Goblin goblinoid MM nimble escape scimitar shortbow',
        }),
        makeMonsterEntry({
          id: 'goblin-boss',
          packId: 'bench-pack',
          name: 'Goblin Boss',
          source: 'MM',
          sourceTier: 1,
          canonicalSlug: 'goblin-boss',
          cr: 1,
          searchText: 'Goblin Boss goblinoid MM multiattack scimitar javelin redirect attack',
        }),
      );

      await repo.saveCompendiumPack({
        pack: {
          id: 'bench-pack',
          name: '8500+ Entry Benchmark Pack',
          sourceFormat: '5etools',
          entryCount: entries.length,
          importedAt: 1700000000000,
        },
        entries,
      });

      const queries = ['goblin', 'shadow drake', '+1 Goblin', "Goblin's", 'darkvision'] as const;
      // Warm up queries once (JIT + page cache), then assert < 5ms per query across 8,500+ rows
      for (const q of queries) {
        await repo.searchCompendium({ query: q, limit: 6 });
      }
      for (const q of queries) {
        const t0 = performance.now();
        const res = await repo.searchCompendium({ query: q, limit: 6 });
        const elapsedMs = performance.now() - t0;
        expect(res.length).toBeGreaterThan(0);
        expect(elapsedMs, `FTS5 query "${q}" took ${elapsedMs.toFixed(2)}ms`).toBeLessThan(5);
      }

      // Verify Goblin (MM) strictly outranks Goblin (LMoP) and collapses reprints
      const goblinCollapsed = await repo.searchCompendium({ query: 'goblin', limit: 6 });
      expect(goblinCollapsed[0]?.id).toBe('goblin');
      expect(goblinCollapsed[0]?.source).toBe('MM');
      expect(goblinCollapsed[0]?.reprintSources).toEqual(['LMoP']);

      // Verify facetTags + sourceTiers filtering
      const underdarkTier1 = await repo.searchCompendium({
        sourceTiers: [1],
        facetTags: ['environment:underdark'],
        limit: 10,
      });
      expect(underdarkTier1.map((h) => h.id)).toEqual(['goblin']);

      // Verify hostile FTS5 inputs return cleanly without syntax errors
      expect(await repo.searchCompendium({ query: '***:::^^^' })).toEqual([]);
      expect(await repo.searchCompendium({ query: 'AND OR NOT NEAR' })).toEqual([]);
    } finally {
      repo.close();
    }
  });

  it('ranks exact-name tier-1 Goblin (MM) #1 ahead of Goblin Commoner (TftYP) even when Goblin Commoner has stronger BM25', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      await repo.saveCompendiumPack({
        pack: {
          id: 'ranking-pack',
          name: 'Ranking Regression Pack',
          sourceFormat: '5etools',
          entryCount: 4,
          importedAt: 1700000000000,
        },
        entries: [
          makeMonsterEntry({
            id: 'goblin-commoner--tftyp',
            packId: 'ranking-pack',
            name: 'Goblin Commoner',
            source: 'TftYP',
            sourceTier: 3,
            canonicalSlug: 'goblin-commoner',
            summary: 'Goblin Commoner CR 0',
            searchText: 'Goblin Commoner goblin goblin',
          }),
          makeMonsterEntry({
            id: 'goblin--lmop',
            packId: 'ranking-pack',
            name: 'Goblin',
            source: 'LMoP',
            sourceTier: 3,
            canonicalSlug: 'goblin',
            searchText: 'Goblin humanoid LMoP nimble escape scimitar shortbow stealth darkvision cragmaw',
          }),
          makeMonsterEntry({
            id: 'goblin',
            packId: 'ranking-pack',
            name: 'Goblin',
            source: 'MM',
            sourceTier: 1,
            canonicalSlug: 'goblin',
            searchText: 'Goblin humanoid MM nimble escape scimitar shortbow stealth darkvision',
          }),
          makeMonsterEntry({
            id: 'goblin-boss',
            packId: 'ranking-pack',
            name: 'Goblin Boss',
            source: 'MM',
            sourceTier: 1,
            canonicalSlug: 'goblin-boss',
            cr: 1,
            searchText: 'Goblin Boss humanoid MM multiattack scimitar javelin redirect attack',
          }),
        ],
      });

      // Confirm raw BM25 alone favors Goblin Commoner (reproducing the M2 gate defect)
      const rawBm25 = repo.db
        .prepare<{ id: string; score: number }>(
          `SELECT e.id, bm25(compendium_fts, 0.0, 0.0, 10.0, 3.0, 1.0, 1.0) AS score
           FROM compendium_fts f
           JOIN compendium_entries e ON e.row_id = f.rowid
           WHERE compendium_fts MATCH '("goblin" OR "goblin"*)'
           ORDER BY score ASC`,
        )
        .all();
      expect(rawBm25[0]?.id).toBe('goblin-commoner--tftyp');

      // Collapsed search must rank exact-name tier-1 Goblin (MM) #1, then tier-1 prefix Goblin Boss, then tier-3 Goblin Commoner
      const collapsed = await repo.searchCompendium({ query: 'goblin', kind: 'monster' });
      expect(collapsed.map((h) => `${h.id}@${h.source}`)).toEqual([
        'goblin@MM',
        'goblin-boss@MM',
        'goblin-commoner--tftyp@TftYP',
      ]);
      expect(collapsed[0]?.reprintSources).toEqual(['LMoP']);

      // Uncollapsed search must also keep exact-name tier-1 Goblin (MM) strictly #1
      const uncollapsed = await repo.searchCompendium({
        query: 'goblin',
        kind: 'monster',
        collapseReprints: false,
      });
      expect(uncollapsed.map((h) => `${h.id}@${h.source}`)).toEqual([
        'goblin@MM',
        'goblin--lmop@LMoP',
        'goblin-boss@MM',
        'goblin-commoner--tftyp@TftYP',
      ]);
    } finally {
      repo.close();
    }
  });

  it('skips unchanged packs in ~0ms via deterministic SHA-256 content_hash unless force=true', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      const bundle: CompendiumPackBundle = {
        pack: {
          id: 'hash-pack',
          name: 'Hash Test Pack',
          sourceFormat: '5etools',
          version: '2014',
          entryCount: 2,
          importedAt: 1700000000000,
        },
        entries: [
          makeMonsterEntry({ id: 'kobold', packId: 'hash-pack', name: 'Kobold', source: 'MM', sourceTier: 1 }),
          makeMonsterEntry({ id: 'orc', packId: 'hash-pack', name: 'Orc', source: 'MM', sourceTier: 1, cr: 0.5 }),
        ],
      };

      const expectedSha = createHash('sha256').update(canonicalizePackForHash(bundle)).digest('hex');
      expect(sha256HexPure(canonicalizePackForHash(bundle))).toBe(expectedSha);

      const first = await repo.saveCompendiumPack(bundle);
      expect(first.skipped).toBeUndefined();
      expect(first.contentHash).toBe(expectedSha);
      expect(await repo.hasPackContentHash('hash-pack', expectedSha)).toBe(true);
      expect(await repo.hasPackContentHash('hash-pack', 'deadbeef')).toBe(false);

      const rowIdBefore = repo.db
        .prepare<{ row_id: number }>("SELECT row_id FROM compendium_entries WHERE pack_id = 'hash-pack' AND id = 'kobold'")
        .get()!.row_id;

      // Re-save identical content with different volatile importedAt -> must skip!
      const secondBundle: CompendiumPackBundle = {
        ...bundle,
        pack: { ...bundle.pack, importedAt: Date.now() + 9999 },
      };
      const t0 = performance.now();
      const second = await repo.saveCompendiumPack(secondBundle);
      const skipMs = performance.now() - t0;
      expect(second.skipped).toBe(true);
      expect(skipMs).toBeLessThan(10);

      const rowIdAfterSkip = repo.db
        .prepare<{ row_id: number }>("SELECT row_id FROM compendium_entries WHERE pack_id = 'hash-pack' AND id = 'kobold'")
        .get()!.row_id;
      expect(rowIdAfterSkip).toBe(rowIdBefore);

      // Force rewrite replaces rows
      const forced = await repo.saveCompendiumPack(secondBundle, { force: true });
      expect(forced.skipped).toBeUndefined();
      const rowIdAfterForce = repo.db
        .prepare<{ row_id: number }>("SELECT row_id FROM compendium_entries WHERE pack_id = 'hash-pack' AND id = 'kobold'")
        .get()!.row_id;
      expect(rowIdAfterForce).toBeGreaterThan(rowIdBefore);
    } finally {
      repo.close();
    }
  });

  it('batch-hydrates getCompendiumEntriesByIds preserving caller order, deduplication, and tier priority', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      await repo.saveCompendiumPack({
        pack: {
          id: 'adv-pack',
          name: 'Adventure Pack',
          sourceFormat: '5etools',
          entryCount: 1,
          importedAt: 1700000001000,
        },
        entries: [
          makeMonsterEntry({ id: 'bugbear', packId: 'adv-pack', name: 'Bugbear', source: 'LMoP', sourceTier: 3, cr: 1 }),
        ],
      });
      await repo.saveCompendiumPack({
        pack: {
          id: 'core-pack',
          name: 'Core Pack',
          sourceFormat: '5etools',
          entryCount: 2,
          importedAt: 1700000000000,
        },
        entries: [
          makeMonsterEntry({ id: 'bugbear', packId: 'core-pack', name: 'Bugbear', source: 'MM', sourceTier: 1, cr: 1 }),
          makeMonsterEntry({ id: 'owlbear', packId: 'core-pack', name: 'Owlbear', source: 'MM', sourceTier: 1, cr: 3 }),
        ],
      });

      const batch = await repo.getCompendiumEntriesByIds([
        { kind: 'monster', id: 'owlbear' },
        { kind: 'monster', id: 'bugbear' },
        { kind: 'monster', id: 'owlbear' }, // duplicate
        { kind: 'monster', id: 'does-not-exist' },
        { kind: 'monster', id: 'bugbear', packId: 'adv-pack' },
      ]);

      expect(batch.map((e) => `${e.id}@${e.packId}`)).toEqual([
        'owlbear@core-pack',
        'bugbear@core-pack',
        'bugbear@adv-pack',
      ]);
      expect(batch[1]?.source).toBe('MM');
      expect(batch[2]?.source).toBe('LMoP');
    } finally {
      repo.close();
    }
  });
});
