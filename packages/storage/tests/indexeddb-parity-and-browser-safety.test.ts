import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createTavernAmbushCampaign, forgeCharacter } from '@chadwick/core';
import type { CompendiumEntry, CompendiumPackBundle } from '@chadwick/compendium';
import {
  exportCampaignBundle,
  exportHeroBundle,
  importCampaignBundle,
  importHeroBundle,
} from '@chadwick/storage';
import {
  INDEXEDDB_OBJECT_STORES,
  IndexedDbCampaignRepository,
} from '@chadwick/storage/indexeddb';
import { SqliteCampaignRepository } from '@chadwick/storage/sqlite';

const here = dirname(fileURLToPath(import.meta.url));
const storageRoot = resolve(here, '..');

function makeEntry(opts: {
  id: string;
  kind?: CompendiumEntry['kind'];
  packId: string;
  name: string;
  source: string;
  sourceTier: 0 | 1 | 2 | 3;
  canonicalSlug: string;
  facetTags?: string[];
  cr?: number;
}): CompendiumEntry {
  return {
    id: opts.id,
    kind: opts.kind ?? 'monster',
    packId: opts.packId,
    name: opts.name,
    source: opts.source,
    sourceTier: opts.sourceTier,
    ...(opts.facetTags ? { facetTags: opts.facetTags } : {}),
    canonicalSlug: opts.canonicalSlug,
    summary: `CR ${opts.cr ?? 0.25} Small humanoid · AC 15, HP 7`,
    cr: opts.cr ?? 0.25,
    creatureType: 'humanoid',
    searchText: `${opts.name} humanoid ${opts.source} nimble escape`,
    data: { id: opts.id, name: opts.name, source: opts.source },
  };
}

describe('IndexedDB Solo Parity & Browser-Safety Guardrail', () => {
  it('creates all 6 IndexedDB object stores and maintains full search, tier, hash & batch parity with SQLite', async () => {
    const idb = new IndexedDbCampaignRepository({
      dbName: 'chadwick_test_parity',
      indexedDB: new IDBFactory(),
    });
    const sql = new SqliteCampaignRepository(':memory:');

    try {
      const stores = await idb.listObjectStoreNames();
      expect(stores).toEqual([...INDEXEDDB_OBJECT_STORES].sort());

      const bundle: CompendiumPackBundle = {
        pack: {
          id: 'parity-pack',
          name: 'Parity Pack',
          sourceFormat: '5etools',
          entryCount: 4,
          importedAt: 1700000000000,
        },
        entries: [
          makeEntry({
            id: 'goblin--lmop',
            packId: 'parity-pack',
            name: 'Goblin',
            source: 'LMoP',
            sourceTier: 3,
            canonicalSlug: 'goblin',
            facetTags: ['environment:forest'],
          }),
          makeEntry({
            id: 'goblin',
            packId: 'parity-pack',
            name: 'Goblin',
            source: 'MM',
            sourceTier: 1,
            canonicalSlug: 'goblin',
            facetTags: ['environment:forest', 'environment:underdark'],
          }),
          makeEntry({
            id: 'bugbear',
            packId: 'parity-pack',
            name: 'Bugbear',
            source: 'MM',
            sourceTier: 1,
            canonicalSlug: 'bugbear',
            cr: 1,
          }),
          makeEntry({
            id: 'homebrew-shaman',
            packId: 'parity-pack',
            name: 'Goblin Shaman',
            source: 'HB',
            sourceTier: 0,
            canonicalSlug: 'goblin-shaman',
            cr: 2,
          }),
        ],
      };

      const idbSave1 = await idb.saveCompendiumPack(bundle);
      const sqlSave1 = await sql.saveCompendiumPack(bundle);
      expect(idbSave1.contentHash).toBe(sqlSave1.contentHash);
      expect(await idb.hasPackContentHash('parity-pack', idbSave1.contentHash!)).toBe(true);

      // Re-save identical bundle skips in both backends
      const idbSave2 = await idb.saveCompendiumPack(bundle);
      const sqlSave2 = await sql.saveCompendiumPack(bundle);
      expect(idbSave2.skipped).toBe(true);
      expect(sqlSave2.skipped).toBe(true);

      // Collapsed search parity (Goblin MM beats LMoP; top hits match SQLite)
      const idbGoblin = await idb.searchCompendium({ query: 'goblin', limit: 6 });
      const sqlGoblin = await sql.searchCompendium({ query: 'goblin', limit: 6 });
      expect(idbGoblin.slice(0, 2).map((h) => `${h.id}@${h.source}`)).toEqual(
        sqlGoblin.map((h) => `${h.id}@${h.source}`),
      );
      expect(idbGoblin[0]?.id).toBe('goblin');
      expect(idbGoblin[0]?.reprintSources).toEqual(['LMoP']);
      expect(sqlGoblin[0]?.id).toBe('goblin');
      expect(sqlGoblin[0]?.reprintSources).toEqual(['LMoP']);

      // Uncollapsed parity
      const idbAll = await idb.searchCompendium({ query: 'goblin', collapseReprints: false });
      const sqlAll = await sql.searchCompendium({ query: 'goblin', collapseReprints: false });
      expect(idbAll.map((h) => h.id)).toEqual(sqlAll.map((h) => h.id));
      expect(idbAll.length).toBe(3);

      // sourceTiers + facetTags parity
      const idbTier3 = await idb.searchCompendium({ sourceTiers: [3], facetTags: ['environment:forest'] });
      const sqlTier3 = await sql.searchCompendium({ sourceTiers: [3], facetTags: ['environment:forest'] });
      expect(idbTier3.map((h) => h.id)).toEqual(['goblin--lmop']);
      expect(sqlTier3.map((h) => h.id)).toEqual(['goblin--lmop']);

      // Batch hydration parity
      const refs = [
        { kind: 'monster' as const, id: 'bugbear' },
        { kind: 'monster' as const, id: 'goblin' },
        { kind: 'monster' as const, id: 'bugbear' },
        { kind: 'monster' as const, id: 'goblin--lmop' },
      ];
      const idbBatch = await idb.getCompendiumEntriesByIds(refs);
      const sqlBatch = await sql.getCompendiumEntriesByIds(refs);
      expect(idbBatch.map((e) => e.id)).toEqual(['bugbear', 'goblin', 'goblin--lmop']);
      expect(sqlBatch.map((e) => e.id)).toEqual(['bugbear', 'goblin', 'goblin--lmop']);
    } finally {
      await idb.close();
      sql.close();
    }
  });

  it('supports campaigns, leak-free memory search, heroes, bundles, ui_prefs, offline_cache & core seed in IndexedDB', async () => {
    const idb = new IndexedDbCampaignRepository({
      dbName: 'chadwick_test_solo_features',
      indexedDB: new IDBFactory(),
    });

    try {
      const camp = createTavernAmbushCampaign();
      const campBundle = exportCampaignBundle(camp, undefined, { exportedAt: 1700000000000 });
      const imported = await importCampaignBundle(campBundle, idb);
      expect(imported.ok).toBe(true);

      // Memory security parity in IndexedDB
      expect(await idb.searchCampaignMemory(camp.id, { query: 'false-bottom' })).toEqual([]);
      expect(await idb.searchCampaignMemory(camp.id, { query: 'Corvus' })).toEqual([]);
      const brennaPub = await idb.searchCampaignMemory(camp.id, { query: 'Brenna' });
      expect(brennaPub.length).toBeGreaterThanOrEqual(1);
      expect(brennaPub[0]?.name).toContain('Brenna');
      expect(brennaPub.every((h) => h.gmSecrets === undefined)).toBe(true);

      const corvusGm = await idb.searchCampaignMemory(camp.id, { query: 'Corvus', includeGmSecrets: true });
      expect(corvusGm.length).toBeGreaterThanOrEqual(1);

      // Hero Vault + bundle round-trip
      const hero = forgeCharacter({
        name: 'Margo Vance',
        classes: [{ className: 'Wizard', level: 5, subclass: 'Bladesinging' }],
        abilities: { STR: 8, DEX: 16, CON: 14, INT: 18, WIS: 12, CHA: 10 },
      });
      const heroRes = await importHeroBundle(exportHeroBundle(hero, { heroId: 'hero-margo' }), idb);
      expect(heroRes.ok).toBe(true);
      expect((await idb.getHero('hero-margo'))?.level).toBe(5);
      expect((await idb.listHeroes()).length).toBe(1);

      // UI prefs & offline cache
      await idb.setUiPref('theme', 'grimoire');
      expect(await idb.getUiPref<string>('theme')).toBe('grimoire');
      expect(await idb.deleteUiPref('theme')).toBe(true);

      await idb.setOfflineCache('last-briefing', { ok: true });
      expect(await idb.getOfflineCache<{ ok: boolean }>('last-briefing')).toEqual({ ok: true });
      await idb.clearOfflineCache();
      expect(await idb.getOfflineCache('last-briefing')).toBeNull();

      // Core compendium seeding + idempotent skip
      const seed1 = await idb.seedCoreCompendium();
      expect(seed1.seededPacks.length).toBe(2);
      expect(seed1.totalEntries).toBeGreaterThan(1500);
      const seed2 = await idb.seedCoreCompendium();
      expect(seed2.skippedPacks.length).toBe(2);
      expect(seed2.seededPacks.length).toBe(0);
    } finally {
      await idb.close();
    }
  });

  it('enforces browser-safety: root index.ts and indexeddb/** never import node:* modules', () => {
    const entrypoints = [resolve(storageRoot, 'src/index.ts'), resolve(storageRoot, 'src/indexeddb.ts')];
    const visited = new Set<string>();
    const queue = [...entrypoints];
    const importRe = /(?:from|import\s*\()\s*['"]([^'"]+)['"]/g;

    while (queue.length > 0) {
      const file = queue.pop()!;
      if (visited.has(file)) continue;
      visited.add(file);

      const src = readFileSync(file, 'utf8');
      expect(src, `${file} must NEVER import node:*`).not.toMatch(/['"]node:/);

      let m: RegExpExecArray | null;
      while ((m = importRe.exec(src)) !== null) {
        const spec = m[1]!;
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(file), spec);
        for (const cand of [base, `${base}.ts`, resolve(base, 'index.ts')]) {
          try {
            readFileSync(cand, 'utf8');
            queue.push(cand);
            break;
          } catch {
            // next
          }
        }
      }
    }

    expect(visited.size).toBeGreaterThanOrEqual(4);
  });
});
