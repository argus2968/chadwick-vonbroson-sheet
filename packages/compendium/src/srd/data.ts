/**
 * Dedicated lazy-loaded subpath entrypoint (`@chadwick/compendium/srd-data`) for the full
 * offline 2014 SRD 5.1 Core Pack.
 *
 * Kept strictly out of `@chadwick/compendium` root barrel so `apps/web` initial JS stays lean;
 * server loads it into SQLite FTS5 on startup, and offline solo mode lazy-imports it on demand.
 */
import type { CompendiumEntry, CompendiumPackBundle } from '../types';

export const SRD51_PACK_ID = 'srd-5.1-core' as const;
export const SRD51_PACK_VERSION = '5.1.0' as const;

let cachedBundle: CompendiumPackBundle | null = null;

/**
 * Lazily loads the complete offline SRD 5.1 Core Pack (monsters, spells, equipment,
 * magic items, conditions, and rules) via dynamic JSON imports.
 */
export async function loadSrd51CorePack(): Promise<CompendiumPackBundle> {
  if (cachedBundle) return cachedBundle;

  const [monstersMod, spellsMod, itemsMod, conditionsMod, rulesMod] = await Promise.all([
    import('../../data/srd51-monsters.json', { with: { type: 'json' } }),
    import('../../data/srd51-spells.json', { with: { type: 'json' } }),
    import('../../data/srd51-items.json', { with: { type: 'json' } }),
    import('../../data/srd51-conditions.json', { with: { type: 'json' } }),
    import('../../data/srd51-rules.json', { with: { type: 'json' } }),
  ]);

  const entries: CompendiumEntry[] = [
    ...(monstersMod.default as unknown as CompendiumEntry[]),
    ...(spellsMod.default as unknown as CompendiumEntry[]),
    ...(itemsMod.default as unknown as CompendiumEntry[]),
    ...(conditionsMod.default as unknown as CompendiumEntry[]),
    ...(rulesMod.default as unknown as CompendiumEntry[]),
  ];

  cachedBundle = {
    pack: {
      id: SRD51_PACK_ID,
      name: '5e SRD 5.1 Core Pack (2014)',
      sourceFormat: 'srd51',
      campaignId: null,
      version: SRD51_PACK_VERSION,
      entryCount: entries.length,
      importedAt: Date.now(),
    },
    entries,
  };

  return cachedBundle;
}
