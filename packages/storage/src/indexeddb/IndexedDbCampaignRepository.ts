/**
 * `IndexedDbCampaignRepository` — Browser-Safe Solo Offline Persistence (`chadwick_v2_table`).
 *
 * Exact 6 Object Stores matching `PROJECT.md` Interface Contract #1 & spec §5.3:
 * 1. `campaigns` (`keyPath: 'id'`)
 * 2. `heroes` (`keyPath: 'id'`)
 * 3. `compendium_packs` (`keyPath: 'id'`)
 * 4. `compendium_entries` (`keyPath: ['kind', 'id', 'packId']`, indexes: `kind`, `name`, `source`, `cr`, `spellLevel`, `packId`)
 * 5. `ui_prefs` (`keyPath: 'key'`)
 * 6. `offline_cache` (`keyPath: 'key'`)
 *
 * STRICT BROWSER-SAFETY: ZERO `node:*` imports!
 */
import {
  BUILTIN_PLAYER_OPTIONS_PACK_ID,
  buildBuiltinPlayerOptionsPack,
  classifySourceTier,
  compendiumEntrySchema,
  compendiumPackBundleSchema,
  compendiumPackMetaSchema,
  extractSearchTokens,
  filterCompendiumEntries,
  normalizeClassTags,
  normalizeFacetTags,
  normalizeRarity,
  slugifyCompendiumId,
} from '@chadwick/compendium';
import type {
  CompendiumEntry,
  CompendiumKind,
  CompendiumPackBundle,
  CompendiumPackMeta,
  CompendiumSearchHit,
  CompendiumSearchQuery,
} from '@chadwick/compendium';
import { parseCampaign, parseCharacter } from '@chadwick/core';
import type { Campaign, Character, MemoryEntityKind } from '@chadwick/core';
import {
  computePackContentHashWeb,
  extractHeroSummaryFields,
  flattenWorldMemoryRows,
  unwrapCampaignParseResult,
  unwrapCharacterParseResult,
} from '../repository';
import type {
  CampaignSummary,
  CompendiumEntryRef,
  HeroVaultRecord,
  MemorySearchHit,
  MemorySearchQuery,
  SaveCompendiumPackResult,
  SeedCoreCompendiumResult,
  SoloTableStorage,
  StorageBackendKind,
} from '../repository';

export const INDEXEDDB_DATABASE_NAME = 'chadwick_v2_table' as const;
export const INDEXEDDB_SCHEMA_VERSION = 2 as const;

export const INDEXEDDB_OBJECT_STORES = [
  'campaigns',
  'heroes',
  'compendium_packs',
  'compendium_entries',
  'ui_prefs',
  'offline_cache',
] as const;

interface StoredCampaignRecord {
  id: string;
  name: string;
  schemaVersion: number;
  system: string;
  eventSeq: number;
  createdAt: number;
  updatedAt: number;
  campaign: Campaign;
}

interface StoredKvRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface IndexedDbRepositoryOptions {
  dbName?: string;
  /** Optional injected `IDBFactory` (defaults to `globalThis.indexedDB`; enables deterministic testing via `fake-indexeddb`). */
  indexedDB?: IDBFactory;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function clonePlain<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function matchesTokenInText(textLower: string, token: string): boolean {
  if (textLower.includes(token)) return true;
  if (token.length >= 4 && token.endsWith('s') && textLower.includes(token.slice(0, -1))) return true;
  if (token.length >= 5 && token.endsWith('es') && textLower.includes(token.slice(0, -2))) return true;
  return false;
}

export class IndexedDbCampaignRepository implements SoloTableStorage {
  readonly backend: StorageBackendKind = 'indexeddb';
  readonly dbName: string;
  private readonly factory: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(opts: IndexedDbRepositoryOptions = {}) {
    this.dbName = opts.dbName ?? INDEXEDDB_DATABASE_NAME;
    const factory = opts.indexedDB ?? globalThis.indexedDB;
    if (!factory) {
      throw new Error('IndexedDB is not available in this environment');
    }
    this.factory = factory;
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = this.factory.open(this.dbName, INDEXEDDB_SCHEMA_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('campaigns')) {
          db.createObjectStore('campaigns', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('heroes')) {
          db.createObjectStore('heroes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('compendium_packs')) {
          db.createObjectStore('compendium_packs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('compendium_entries')) {
          const store = db.createObjectStore('compendium_entries', { keyPath: ['kind', 'id', 'packId'] });
          store.createIndex('kind', 'kind', { unique: false });
          store.createIndex('name', 'name', { unique: false });
          store.createIndex('source', 'source', { unique: false });
          store.createIndex('cr', 'cr', { unique: false });
          store.createIndex('spellLevel', 'spellLevel', { unique: false });
          store.createIndex('packId', 'packId', { unique: false });
          store.createIndex('sourceTier', 'sourceTier', { unique: false });
          store.createIndex('canonicalSlug', 'canonicalSlug', { unique: false });
        } else if (req.transaction) {
          const store = req.transaction.objectStore('compendium_entries');
          if (!store.indexNames.contains('sourceTier')) {
            store.createIndex('sourceTier', 'sourceTier', { unique: false });
          }
          if (!store.indexNames.contains('canonicalSlug')) {
            store.createIndex('canonicalSlug', 'canonicalSlug', { unique: false });
          }
        }
        if (!db.objectStoreNames.contains('ui_prefs')) {
          db.createObjectStore('ui_prefs', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('offline_cache')) {
          db.createObjectStore('offline_cache', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.dbPromise = null;
        reject(req.error ?? new Error(`Failed to open IndexedDB "${this.dbName}"`));
      };
    });
    return this.dbPromise;
  }

  async listObjectStoreNames(): Promise<string[]> {
    const db = await this.openDb();
    return Array.from(db.objectStoreNames).sort();
  }

  async close(): Promise<void> {
    if (!this.dbPromise) return;
    const db = await this.dbPromise;
    db.close();
    this.dbPromise = null;
  }

  // ---------------------------------------------------------------------------
  // CampaignRepository
  // ---------------------------------------------------------------------------

  async saveCampaign(campaign: Campaign): Promise<void> {
    const validated = unwrapCampaignParseResult(parseCampaign(campaign), 'Invalid Campaign in saveCampaign');
    const eventSeq =
      validated.lastEventSeq ??
      validated.eventLog.reduce((max, ev) => (ev.seq > max ? ev.seq : max), 0);

    const record: StoredCampaignRecord = {
      id: validated.id,
      name: validated.name,
      schemaVersion: validated.schemaVersion,
      system: validated.system,
      eventSeq,
      createdAt: validated.createdAt,
      updatedAt: validated.updatedAt,
      campaign: clonePlain(validated),
    };

    const db = await this.openDb();
    const tx = db.transaction('campaigns', 'readwrite');
    tx.objectStore('campaigns').put(record);
    await txDone(tx);
  }

  async getCampaign(id: string): Promise<Campaign | null> {
    const db = await this.openDb();
    const tx = db.transaction('campaigns', 'readonly');
    const row = (await reqToPromise(tx.objectStore('campaigns').get(id))) as StoredCampaignRecord | undefined;
    if (!row) return null;
    return unwrapCampaignParseResult(parseCampaign(row.campaign), `Corrupt Campaign "${id}" in IndexedDB`);
  }

  async listCampaigns(): Promise<CampaignSummary[]> {
    const db = await this.openDb();
    const tx = db.transaction('campaigns', 'readonly');
    const rows = (await reqToPromise(tx.objectStore('campaigns').getAll())) as StoredCampaignRecord[];
    return rows
      .map((r) => ({
        id: r.id,
        name: r.name,
        schemaVersion: r.schemaVersion,
        system: r.system,
        heroCount: r.campaign.party ? Object.keys(r.campaign.party).length : 0,
        hasActiveEncounter: Boolean(r.campaign.encounter?.active),
        eventSeq: r.eventSeq,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
  }

  async deleteCampaign(id: string): Promise<boolean> {
    const db = await this.openDb();
    const tx = db.transaction('campaigns', 'readwrite');
    const store = tx.objectStore('campaigns');
    const existing = await reqToPromise(store.get(id));
    if (!existing) {
      await txDone(tx);
      return false;
    }
    store.delete(id);
    await txDone(tx);
    return true;
  }

  /**
   * Solo offline memory search with exact security parity to SQLite `memory_fts`:
   * when `includeGmSecrets === false` (default), filters `visibility === 'party'`,
   * NEVER inspects `gmSecrets` (zero oracle leaks!), and strips `gmSecrets` from hits.
   */
  async searchCampaignMemory(campaignId: string, query: MemorySearchQuery = {}): Promise<MemorySearchHit[]> {
    const campaign = await this.getCampaign(campaignId);
    if (!campaign) return [];

    const includeGmSecrets = query.includeGmSecrets === true;
    const limit = Math.max(1, Math.min(100, Math.floor(query.limit ?? 12)));

    const kinds = new Set<MemoryEntityKind>();
    if (query.kind) kinds.add(query.kind);
    if (query.kinds) {
      for (const k of query.kinds) kinds.add(k);
    }

    const tokens = query.query ? extractSearchTokens(query.query) : [];
    const hasRawQuery = Boolean(query.query && query.query.trim().length > 0);
    if (hasRawQuery && tokens.length === 0) return [];

    const rows = flattenWorldMemoryRows(campaign.worldMemory);
    const scored: Array<{ hit: MemorySearchHit; score: number }> = [];

    for (const row of rows) {
      if (!includeGmSecrets && row.visibility !== 'party') continue;
      if (kinds.size > 0 && !kinds.has(row.kind)) continue;

      let score = 1;
      if (tokens.length > 0) {
        const nameLower = row.name.toLowerCase();
        const summaryLower = row.summary.toLowerCase();
        const tagsLower = row.tagsText.toLowerCase();
        const bodyLower = row.bodyText.toLowerCase();
        const secretsLower = includeGmSecrets ? row.gmSecrets.toLowerCase() : '';

        let matchedAll = true;
        score = 0;
        for (const tok of tokens) {
          let matched = false;
          if (matchesTokenInText(nameLower, tok)) {
            score += nameLower === tok ? 20 : 10;
            matched = true;
          }
          if (matchesTokenInText(summaryLower, tok)) {
            score += 4;
            matched = true;
          }
          if (matchesTokenInText(tagsLower, tok)) {
            score += 3;
            matched = true;
          }
          if (matchesTokenInText(bodyLower, tok)) {
            score += 2;
            matched = true;
          }
          if (includeGmSecrets && secretsLower && matchesTokenInText(secretsLower, tok)) {
            score += 2;
            matched = true;
          }
          if (!matched) {
            matchedAll = false;
            break;
          }
        }
        if (!matchedAll || score <= 0) continue;
      }

      const hit: MemorySearchHit = {
        id: row.id,
        kind: row.kind,
        name: row.name,
        visibility: row.visibility,
        summary: row.summary,
        tags: [...row.tags],
        updatedAt: row.updatedAt,
      };
      if (includeGmSecrets && row.gmSecrets) {
        hit.gmSecrets = row.gmSecrets;
      }
      scored.push({ hit, score });
    }

    scored.sort((a, b) => b.score - a.score || b.hit.updatedAt - a.hit.updatedAt || a.hit.name.localeCompare(b.hit.name));
    return scored.slice(0, limit).map((s) => s.hit);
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

    const db = await this.openDb();
    const tx = db.transaction('heroes', 'readwrite');
    const store = tx.objectStore('heroes');
    const existing = (await reqToPromise(store.get(id))) as HeroVaultRecord | undefined;
    const createdAt = existing?.createdAt ?? opts?.createdAt ?? now;

    const record: HeroVaultRecord = {
      id,
      name: meta.name,
      level: meta.level,
      classLabel: meta.classLabel,
      portraitUrl,
      character: clonePlain(validated),
      createdAt,
      updatedAt: now,
    };
    store.put(record);
    await txDone(tx);
    return record;
  }

  async getHero(id: string): Promise<HeroVaultRecord | null> {
    const db = await this.openDb();
    const tx = db.transaction('heroes', 'readonly');
    const row = (await reqToPromise(tx.objectStore('heroes').get(id))) as HeroVaultRecord | undefined;
    if (!row) return null;
    return {
      ...row,
      character: unwrapCharacterParseResult(parseCharacter(row.character), `Corrupt Character "${id}" in IndexedDB`),
    };
  }

  async listHeroes(): Promise<HeroVaultRecord[]> {
    const db = await this.openDb();
    const tx = db.transaction('heroes', 'readonly');
    const rows = (await reqToPromise(tx.objectStore('heroes').getAll())) as HeroVaultRecord[];
    return rows
      .map((r) => ({
        ...r,
        character: unwrapCharacterParseResult(parseCharacter(r.character), `Corrupt Character "${r.id}" in IndexedDB`),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
  }

  async deleteHero(id: string): Promise<boolean> {
    const db = await this.openDb();
    const tx = db.transaction('heroes', 'readwrite');
    const store = tx.objectStore('heroes');
    const existing = await reqToPromise(store.get(id));
    if (!existing) {
      await txDone(tx);
      return false;
    }
    store.delete(id);
    await txDone(tx);
    return true;
  }

  // ---------------------------------------------------------------------------
  // CompendiumRepository (Solo IndexedDB Search Parity)
  // ---------------------------------------------------------------------------

  async hasPackContentHash(packId: string, contentHash: string): Promise<boolean> {
    if (!packId || !contentHash) return false;
    const db = await this.openDb();
    const tx = db.transaction('compendium_packs', 'readonly');
    const pack = (await reqToPromise(tx.objectStore('compendium_packs').get(packId))) as CompendiumPackMeta | undefined;
    return Boolean(pack && pack.contentHash === contentHash);
  }

  async saveCompendiumPack(
    bundle: CompendiumPackBundle,
    opts?: { force?: boolean },
  ): Promise<SaveCompendiumPackResult> {
    const packMeta = compendiumPackMetaSchema.parse(bundle.pack);
    const packId = packMeta.id;
    const contentHash = packMeta.contentHash || (await computePackContentHashWeb(bundle));

    const db = await this.openDb();

    if (!opts?.force) {
      const readTx = db.transaction('compendium_packs', 'readonly');
      const existing = (await reqToPromise(readTx.objectStore('compendium_packs').get(packId))) as
        | CompendiumPackMeta
        | undefined;
      if (existing && existing.contentHash === contentHash && existing.entryCount === bundle.entries.length) {
        return { ...existing, skipped: true };
      }
    }

    const validated = compendiumPackBundleSchema.parse(bundle) as CompendiumPackBundle;
    const importedAt = validated.pack.importedAt || Date.now();

    const tx = db.transaction(['compendium_packs', 'compendium_entries'], 'readwrite');
    const packStore = tx.objectStore('compendium_packs');
    const entryStore = tx.objectStore('compendium_entries');

    // Remove previous entries belonging to this pack via `packId` index
    const idx = entryStore.index('packId');
    const oldKeys = await reqToPromise(idx.getAllKeys(packId));
    for (const key of oldKeys) {
      entryStore.delete(key);
    }

    const seen = new Set<string>();
    for (const rawEntry of validated.entries) {
      const dedupeKey = `${rawEntry.kind}:${rawEntry.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const sourceTier = rawEntry.sourceTier ?? classifySourceTier(rawEntry.source);
      const facetTags = normalizeFacetTags(rawEntry.facetTags);
      const canonicalSlug = rawEntry.canonicalSlug || slugifyCompendiumId(rawEntry.name, rawEntry.kind);
      const entry: CompendiumEntry = clonePlain({
        ...rawEntry,
        packId,
        sourceTier,
        ...(facetTags.length > 0 ? { facetTags } : {}),
        canonicalSlug,
        creatureType: rawEntry.creatureType ? rawEntry.creatureType.toLowerCase() : null,
        school: rawEntry.school ? rawEntry.school.toLowerCase() : null,
        classTags: normalizeClassTags(rawEntry.classTags),
        rarity: normalizeRarity(rawEntry.rarity),
      });
      entryStore.put(entry);
    }

    const meta: CompendiumPackMeta = {
      ...validated.pack,
      contentHash,
      entryCount: seen.size,
      importedAt,
    };
    packStore.put(clonePlain(meta));
    await txDone(tx);
    return meta;
  }

  async upsertCompendiumEntry(
    packMeta: Omit<CompendiumPackMeta, 'entryCount' | 'importedAt'> & { importedAt?: number },
    entry: CompendiumEntry,
  ): Promise<void> {
    const validated = compendiumEntrySchema.parse({ ...entry, packId: packMeta.id }) as CompendiumEntry;
    const packId = packMeta.id;
    const now = packMeta.importedAt ?? Date.now();
    const sourceTier = validated.sourceTier ?? classifySourceTier(validated.source);
    const facetTags = normalizeFacetTags(validated.facetTags);
    const canonicalSlug = validated.canonicalSlug || slugifyCompendiumId(validated.name, validated.kind);

    const db = await this.openDb();
    const tx = db.transaction(['compendium_packs', 'compendium_entries'], 'readwrite');
    const packStore = tx.objectStore('compendium_packs');
    const entryStore = tx.objectStore('compendium_entries');

    entryStore.put(
      clonePlain({
        ...validated,
        packId,
        sourceTier,
        ...(facetTags.length > 0 ? { facetTags } : {}),
        canonicalSlug,
        creatureType: validated.creatureType ? validated.creatureType.toLowerCase() : null,
        school: validated.school ? validated.school.toLowerCase() : null,
        classTags: normalizeClassTags(validated.classTags),
        rarity: normalizeRarity(validated.rarity),
      }),
    );

    const existingKeys = await reqToPromise(entryStore.index('packId').getAllKeys(packId));
    const existingPack = (await reqToPromise(packStore.get(packId))) as CompendiumPackMeta | undefined;
    packStore.put(
      clonePlain({
        id: packId,
        name: packMeta.name,
        sourceFormat: packMeta.sourceFormat,
        campaignId: packMeta.campaignId ?? existingPack?.campaignId ?? null,
        ...(packMeta.version ?? existingPack?.version ? { version: packMeta.version ?? existingPack?.version } : {}),
        entryCount: existingKeys.length,
        importedAt: now,
      }),
    );
    await txDone(tx);
  }

  async listCompendiumPacks(opts?: { campaignId?: string | null; includeGlobal?: boolean }): Promise<CompendiumPackMeta[]> {
    const db = await this.openDb();
    const tx = db.transaction('compendium_packs', 'readonly');
    const all = (await reqToPromise(tx.objectStore('compendium_packs').getAll())) as CompendiumPackMeta[];

    return all
      .filter((p) => {
        if (opts?.campaignId) {
          if (opts.includeGlobal === false) return p.campaignId === opts.campaignId;
          return !p.campaignId || p.campaignId === opts.campaignId;
        }
        if (opts?.campaignId === null) return !p.campaignId;
        return true;
      })
      .sort((a, b) => b.importedAt - a.importedAt || a.name.localeCompare(b.name));
  }

  async deleteCompendiumPack(packId: string): Promise<boolean> {
    const db = await this.openDb();
    const tx = db.transaction(['compendium_packs', 'compendium_entries'], 'readwrite');
    const packStore = tx.objectStore('compendium_packs');
    const entryStore = tx.objectStore('compendium_entries');
    const existing = await reqToPromise(packStore.get(packId));
    if (!existing) {
      await txDone(tx);
      return false;
    }
    const keys = await reqToPromise(entryStore.index('packId').getAllKeys(packId));
    for (const k of keys) entryStore.delete(k);
    packStore.delete(packId);
    await txDone(tx);
    return true;
  }

  async searchCompendium(query: CompendiumSearchQuery = {}): Promise<CompendiumSearchHit[]> {
    const db = await this.openDb();
    const tx = db.transaction('compendium_entries', 'readonly');
    const store = tx.objectStore('compendium_entries');

    let candidates: CompendiumEntry[];
    if (query.kind) {
      candidates = (await reqToPromise(store.index('kind').getAll(query.kind))) as CompendiumEntry[];
    } else if (query.packIds && query.packIds.length === 1) {
      candidates = (await reqToPromise(store.index('packId').getAll(query.packIds[0]!))) as CompendiumEntry[];
    } else {
      candidates = (await reqToPromise(store.getAll())) as CompendiumEntry[];
    }

    return filterCompendiumEntries(candidates, query);
  }

  async getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string): Promise<CompendiumEntry | null> {
    const db = await this.openDb();
    if (packId) {
      const tx = db.transaction('compendium_entries', 'readonly');
      const row = (await reqToPromise(tx.objectStore('compendium_entries').get([kind, id, packId]))) as CompendiumEntry | undefined;
      return row ?? null;
    }

    const tx = db.transaction(['compendium_entries', 'compendium_packs'], 'readonly');
    const kindRows = (await reqToPromise(
      tx.objectStore('compendium_entries').index('kind').getAll(kind),
    )) as CompendiumEntry[];
    const matching = kindRows.filter((e) => e.id === id);
    if (matching.length === 0) return null;
    if (matching.length === 1) return matching[0]!;

    const packs = (await reqToPromise(tx.objectStore('compendium_packs').getAll())) as CompendiumPackMeta[];
    const rankMap = new Map<string, { formatRank: number; importedAt: number }>();
    const fmtOrder: Record<string, number> = { homebrew: 0, '5etools': 1, srd51: 2, open5e: 3, builtin: 4 };
    for (const p of packs) {
      rankMap.set(p.id, { formatRank: fmtOrder[p.sourceFormat] ?? 5, importedAt: p.importedAt });
    }
    matching.sort((a, b) => {
      const tierDiff =
        (a.sourceTier ?? classifySourceTier(a.source)) - (b.sourceTier ?? classifySourceTier(b.source));
      if (tierDiff !== 0) return tierDiff;
      const ra = rankMap.get(a.packId);
      const rb = rankMap.get(b.packId);
      const fmtDiff = (ra?.formatRank ?? 5) - (rb?.formatRank ?? 5);
      if (fmtDiff !== 0) return fmtDiff;
      return (rb?.importedAt ?? 0) - (ra?.importedAt ?? 0);
    });
    return matching[0] ?? null;
  }

  async getCompendiumEntriesByIds(refs: ReadonlyArray<CompendiumEntryRef>): Promise<CompendiumEntry[]> {
    if (refs.length === 0) return [];

    const uniqueRefs: CompendiumEntryRef[] = [];
    const seenReq = new Set<string>();
    const unpinnedKinds = new Set<CompendiumKind>();
    const pinnedRefs: Array<CompendiumEntryRef & { packId: string }> = [];

    for (const ref of refs) {
      const key = `${ref.kind}\0${ref.id}\0${ref.packId ?? ''}`;
      if (seenReq.has(key)) continue;
      seenReq.add(key);
      uniqueRefs.push(ref);
      if (ref.packId) {
        pinnedRefs.push({ kind: ref.kind, id: ref.id, packId: ref.packId });
      } else {
        unpinnedKinds.add(ref.kind);
      }
    }

    const db = await this.openDb();
    const tx = db.transaction(['compendium_entries', 'compendium_packs'], 'readonly');
    const entryStore = tx.objectStore('compendium_entries');
    const packStore = tx.objectStore('compendium_packs');

    const [packs, pinnedRows, kindEntriesList] = await Promise.all([
      unpinnedKinds.size > 0
        ? (reqToPromise(packStore.getAll()) as Promise<CompendiumPackMeta[]>)
        : Promise.resolve([] as CompendiumPackMeta[]),
      Promise.all(
        pinnedRefs.map(
          (r) => reqToPromise(entryStore.get([r.kind, r.id, r.packId])) as Promise<CompendiumEntry | undefined>,
        ),
      ),
      Promise.all(
        Array.from(unpinnedKinds).map(
          (k) => reqToPromise(entryStore.index('kind').getAll(k)) as Promise<CompendiumEntry[]>,
        ),
      ),
    ]);

    const exactMap = new Map<string, CompendiumEntry>();
    for (const row of pinnedRows) {
      if (row) {
        exactMap.set(`${row.kind}\0${row.id}\0${row.packId}`, row);
      }
    }

    const rankMap = new Map<string, { formatRank: number; importedAt: number }>();
    const fmtOrder: Record<string, number> = { homebrew: 0, '5etools': 1, srd51: 2, open5e: 3, builtin: 4 };
    for (const p of packs) {
      rankMap.set(p.id, { formatRank: fmtOrder[p.sourceFormat] ?? 5, importedAt: p.importedAt });
    }

    const bestMap = new Map<string, CompendiumEntry>();
    for (const kindRows of kindEntriesList) {
      const byPair = new Map<string, CompendiumEntry[]>();
      for (const e of kindRows) {
        const pairKey = `${e.kind}\0${e.id}`;
        let list = byPair.get(pairKey);
        if (!list) {
          list = [];
          byPair.set(pairKey, list);
        }
        list.push(e);
      }
      for (const [pairKey, candidates] of byPair.entries()) {
        candidates.sort((a, b) => {
          const tierDiff =
            (a.sourceTier ?? classifySourceTier(a.source)) - (b.sourceTier ?? classifySourceTier(b.source));
          if (tierDiff !== 0) return tierDiff;
          const ra = rankMap.get(a.packId);
          const rb = rankMap.get(b.packId);
          const fmtDiff = (ra?.formatRank ?? 5) - (rb?.formatRank ?? 5);
          if (fmtDiff !== 0) return fmtDiff;
          return (rb?.importedAt ?? 0) - (ra?.importedAt ?? 0);
        });
        if (candidates[0]) {
          bestMap.set(pairKey, candidates[0]);
        }
      }
    }

    const out: CompendiumEntry[] = [];
    const emitted = new Set<string>();
    for (const ref of uniqueRefs) {
      const entry = ref.packId
        ? exactMap.get(`${ref.kind}\0${ref.id}\0${ref.packId}`)
        : bestMap.get(`${ref.kind}\0${ref.id}`);
      if (!entry) continue;
      const emittedKey = `${entry.kind}\0${entry.id}\0${entry.packId}`;
      if (emitted.has(emittedKey)) continue;
      emitted.add(emittedKey);
      out.push(entry);
    }
    return out;
  }

  async seedCoreCompendium(opts?: { force?: boolean }): Promise<SeedCoreCompendiumResult> {
    const start = performance.now();
    const seededPacks: string[] = [];
    const skippedPacks: string[] = [];
    let totalEntries = 0;

    const existingPacks = new Map<string, CompendiumPackMeta>();
    for (const p of await this.listCompendiumPacks()) {
      existingPacks.set(p.id, p);
    }

    const builtinPack = buildBuiltinPlayerOptionsPack();
    const existingBuiltin = existingPacks.get(BUILTIN_PLAYER_OPTIONS_PACK_ID);
    if (
      !opts?.force &&
      existingBuiltin &&
      existingBuiltin.version === builtinPack.pack.version &&
      existingBuiltin.entryCount === builtinPack.entries.length
    ) {
      skippedPacks.push(BUILTIN_PLAYER_OPTIONS_PACK_ID);
      totalEntries += existingBuiltin.entryCount;
    } else {
      await this.saveCompendiumPack(builtinPack);
      seededPacks.push(BUILTIN_PLAYER_OPTIONS_PACK_ID);
      totalEntries += builtinPack.entries.length;
    }

    const srdModule = await import('@chadwick/compendium/srd-data');
    const srdPack = await srdModule.loadSrd51CorePack();
    const existingSrd = existingPacks.get(srdModule.SRD51_PACK_ID);
    if (
      !opts?.force &&
      existingSrd &&
      existingSrd.version === srdPack.pack.version &&
      existingSrd.entryCount === srdPack.entries.length
    ) {
      skippedPacks.push(srdModule.SRD51_PACK_ID);
      totalEntries += existingSrd.entryCount;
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
  // UiPrefsStore (`ui_prefs`) & OfflineCacheStore (`offline_cache`)
  // ---------------------------------------------------------------------------

  async getUiPref<T = unknown>(key: string): Promise<T | null> {
    const db = await this.openDb();
    const tx = db.transaction('ui_prefs', 'readonly');
    const rec = (await reqToPromise(tx.objectStore('ui_prefs').get(key))) as StoredKvRecord | undefined;
    return rec ? (rec.value as T) : null;
  }

  async setUiPref<T = unknown>(key: string, value: T): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction('ui_prefs', 'readwrite');
    tx.objectStore('ui_prefs').put({ key, value: clonePlain(value), updatedAt: Date.now() } satisfies StoredKvRecord);
    await txDone(tx);
  }

  async deleteUiPref(key: string): Promise<boolean> {
    const db = await this.openDb();
    const tx = db.transaction('ui_prefs', 'readwrite');
    const store = tx.objectStore('ui_prefs');
    const existing = await reqToPromise(store.get(key));
    if (!existing) {
      await txDone(tx);
      return false;
    }
    store.delete(key);
    await txDone(tx);
    return true;
  }

  async getOfflineCache<T = unknown>(key: string): Promise<T | null> {
    const db = await this.openDb();
    const tx = db.transaction('offline_cache', 'readonly');
    const rec = (await reqToPromise(tx.objectStore('offline_cache').get(key))) as StoredKvRecord | undefined;
    return rec ? (rec.value as T) : null;
  }

  async setOfflineCache<T = unknown>(key: string, value: T): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction('offline_cache', 'readwrite');
    tx.objectStore('offline_cache').put({ key, value: clonePlain(value), updatedAt: Date.now() } satisfies StoredKvRecord);
    await txDone(tx);
  }

  async deleteOfflineCache(key: string): Promise<boolean> {
    const db = await this.openDb();
    const tx = db.transaction('offline_cache', 'readwrite');
    const store = tx.objectStore('offline_cache');
    const existing = await reqToPromise(store.get(key));
    if (!existing) {
      await txDone(tx);
      return false;
    }
    store.delete(key);
    await txDone(tx);
    return true;
  }

  async clearOfflineCache(): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction('offline_cache', 'readwrite');
    tx.objectStore('offline_cache').clear();
    await txDone(tx);
  }
}
