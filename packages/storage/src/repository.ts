/**
 * Unified backend-agnostic repository interfaces for `@chadwick/storage`.
 *
 * STRICT BROWSER-SAFETY RULE:
 * This module and `packages/storage/src/index.ts` MUST have ZERO `node:*` imports!
 */
import type {
  CompendiumEntry,
  CompendiumKind,
  CompendiumPackBundle,
  CompendiumPackMeta,
  CompendiumSearchHit,
  CompendiumSearchQuery,
} from '@chadwick/compendium';
import type {
  Campaign,
  CampaignParseResult,
  Character,
  MemoryEntityKind,
  MemoryVisibility,
  WorldMemory,
} from '@chadwick/core';

export const STORAGE_PACKAGE_VERSION = '2.0.0' as const;

export type StorageBackendKind = 'sqlite' | 'indexeddb';
export type StorageCompendiumKind = CompendiumKind;

export interface HeroVaultRecord {
  id: string;
  name: string;
  level: number;
  classLabel: string;
  portraitUrl: string | null;
  character: Character;
  createdAt: number;
  updatedAt: number;
}

export interface CampaignSummary {
  id: string;
  name: string;
  schemaVersion: number;
  system: string;
  heroCount: number;
  hasActiveEncounter: boolean;
  eventSeq: number;
  createdAt: number;
  updatedAt: number;
}

export interface RoomRecord {
  roomCode: string;
  campaignId: string;
  gmToken: string;
  mcpBearerToken: string;
  createdAt: number;
  active: boolean;
}

export interface RoomSeatRecord {
  seatCode: string;
  roomCode: string;
  role: 'gm' | 'player';
  heroId: string | null;
  playerName: string | null;
  claimedAt: number | null;
}

export interface MemorySearchQuery {
  query?: string;
  kind?: MemoryEntityKind;
  kinds?: readonly MemoryEntityKind[];
  /**
   * Security default is `false` (fail-closed): when `false`, only `visibility === 'party'`
   * entries are searched, `gm_secrets` is NEVER matched (zero oracle leak), and `gmSecrets`
   * is stripped from returned hits.
   */
  includeGmSecrets?: boolean;
  limit?: number;
}

export interface MemorySearchHit {
  id: string;
  kind: MemoryEntityKind;
  name: string;
  visibility: MemoryVisibility;
  summary: string;
  tags: string[];
  /** Present ONLY when `includeGmSecrets === true` and non-empty. */
  gmSecrets?: string;
  updatedAt: number;
}

export interface SeedCoreCompendiumResult {
  seededPacks: string[];
  skippedPacks: string[];
  totalEntries: number;
  durationMs: number;
}

export type SaveCompendiumPackResult = CompendiumPackMeta & { skipped?: boolean };

export interface CompendiumEntryRef {
  kind: CompendiumKind;
  id: string;
  packId?: string;
}

export interface CampaignRepository {
  saveCampaign(campaign: Campaign): Promise<void>;
  getCampaign(id: string): Promise<Campaign | null>;
  listCampaigns(): Promise<CampaignSummary[]>;
  deleteCampaign(id: string): Promise<boolean>;
  searchCampaignMemory(campaignId: string, query?: MemorySearchQuery): Promise<MemorySearchHit[]>;
}

export interface HeroVaultRepository {
  saveHero(
    id: string,
    character: Character,
    opts?: { portraitUrl?: string | null; createdAt?: number; updatedAt?: number },
  ): Promise<HeroVaultRecord>;
  getHero(id: string): Promise<HeroVaultRecord | null>;
  listHeroes(): Promise<HeroVaultRecord[]>;
  deleteHero(id: string): Promise<boolean>;
}

export interface CompendiumRepository {
  saveCompendiumPack(bundle: CompendiumPackBundle, opts?: { force?: boolean }): Promise<SaveCompendiumPackResult>;
  hasPackContentHash(packId: string, contentHash: string): Promise<boolean>;
  upsertCompendiumEntry(
    packMeta: Omit<CompendiumPackMeta, 'entryCount' | 'importedAt'> & { importedAt?: number },
    entry: CompendiumEntry,
  ): Promise<void>;
  listCompendiumPacks(opts?: { campaignId?: string | null; includeGlobal?: boolean }): Promise<CompendiumPackMeta[]>;
  deleteCompendiumPack(packId: string): Promise<boolean>;
  searchCompendium(query?: CompendiumSearchQuery): Promise<CompendiumSearchHit[]>;
  getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string): Promise<CompendiumEntry | null>;
  getCompendiumEntriesByIds(refs: ReadonlyArray<CompendiumEntryRef>): Promise<CompendiumEntry[]>;
  seedCoreCompendium(opts?: { force?: boolean }): Promise<SeedCoreCompendiumResult>;
}

export interface RoomRepository {
  createRoom(
    room: Omit<RoomRecord, 'createdAt' | 'active'> & { createdAt?: number; active?: boolean },
  ): Promise<RoomRecord>;
  getRoom(roomCode: string): Promise<RoomRecord | null>;
  listRoomsForCampaign(campaignId: string): Promise<RoomRecord[]>;
  setRoomActive(roomCode: string, active: boolean): Promise<boolean>;
  deleteRoom(roomCode: string): Promise<boolean>;
  upsertSeat(seat: RoomSeatRecord): Promise<RoomSeatRecord>;
  getSeat(seatCode: string): Promise<RoomSeatRecord | null>;
  listSeats(roomCode: string): Promise<RoomSeatRecord[]>;
  deleteSeat(seatCode: string): Promise<boolean>;
}

export interface UiPrefsStore {
  getUiPref<T = unknown>(key: string): Promise<T | null>;
  setUiPref<T = unknown>(key: string, value: T): Promise<void>;
  deleteUiPref(key: string): Promise<boolean>;
}

export interface OfflineCacheStore {
  getOfflineCache<T = unknown>(key: string): Promise<T | null>;
  setOfflineCache<T = unknown>(key: string, value: T): Promise<void>;
  deleteOfflineCache(key: string): Promise<boolean>;
  clearOfflineCache(): Promise<void>;
}

export interface TableStorage extends CampaignRepository, HeroVaultRepository, CompendiumRepository {
  readonly backend: StorageBackendKind;
  close(): Promise<void> | void;
}

export interface HostTableStorage extends TableStorage, RoomRepository {}

export interface SoloTableStorage extends TableStorage, UiPrefsStore, OfflineCacheStore {}

// -----------------------------------------------------------------------------
// Shared Pure Helpers (Used identically by SQLite and IndexedDB backends)
// -----------------------------------------------------------------------------

export interface FlattenedMemoryRow {
  id: string;
  kind: MemoryEntityKind;
  name: string;
  visibility: MemoryVisibility;
  summary: string;
  tags: string[];
  tagsText: string;
  /** Strictly public text — NEVER contains gmSecrets, gmNotes, or GM-only objectives. */
  bodyText: string;
  /** Strictly private GM text (gmSecrets + gmNotes + GM-only quest objectives). */
  gmSecrets: string;
  dataJson: string;
  updatedAt: number;
}

/**
 * Extracts normalized, leak-free rows from `campaign.worldMemory` separating public `bodyText`
 * from private `gmSecrets` consistently across SQLite `memory_fts` and IndexedDB solo search.
 */
export function flattenWorldMemoryRows(memory: WorldMemory): FlattenedMemoryRow[] {
  const rows: FlattenedMemoryRow[] = [];

  for (const npc of Object.values(memory.npcs)) {
    const tags = npc.tags ?? [];
    rows.push({
      id: npc.id,
      kind: 'npc',
      name: npc.name,
      visibility: npc.visibility,
      summary: npc.publicBio,
      tags,
      tagsText: tags.join(' '),
      bodyText: [npc.title, npc.species, npc.role, npc.publicBio].filter(Boolean).join(' '),
      gmSecrets: [npc.gmSecrets, npc.gmNotes].filter(Boolean).join(' ').trim(),
      dataJson: JSON.stringify(npc),
      updatedAt: npc.updatedAt,
    });
  }

  for (const faction of Object.values(memory.factions)) {
    const tags = faction.tags ?? [];
    rows.push({
      id: faction.id,
      kind: 'faction',
      name: faction.name,
      visibility: faction.visibility,
      summary: faction.summary,
      tags,
      tagsText: tags.join(' '),
      bodyText: [faction.disposition, faction.summary].filter(Boolean).join(' '),
      gmSecrets: [faction.gmSecrets, faction.gmNotes].filter(Boolean).join(' ').trim(),
      dataJson: JSON.stringify(faction),
      updatedAt: faction.updatedAt,
    });
  }

  for (const loc of Object.values(memory.locations)) {
    const tags = loc.tags ?? [];
    rows.push({
      id: loc.id,
      kind: 'location',
      name: loc.name,
      visibility: loc.visibility,
      summary: loc.description,
      tags,
      tagsText: tags.join(' '),
      bodyText: [loc.region, loc.description].filter(Boolean).join(' '),
      gmSecrets: [loc.gmSecrets, loc.gmNotes].filter(Boolean).join(' ').trim(),
      dataJson: JSON.stringify(loc),
      updatedAt: loc.updatedAt,
    });
  }

  for (const quest of Object.values(memory.quests)) {
    const tags = quest.tags ?? [];
    const partyObjs = quest.objectives.filter((o) => o.visibility === 'party').map((o) => o.text);
    const gmObjs = quest.objectives.filter((o) => o.visibility !== 'party').map((o) => o.text);
    rows.push({
      id: quest.id,
      kind: 'quest',
      name: quest.title,
      visibility: quest.visibility,
      summary: quest.summary,
      tags,
      tagsText: tags.join(' '),
      bodyText: [quest.status, quest.summary, ...partyObjs].filter(Boolean).join(' '),
      gmSecrets: [...gmObjs, quest.gmSecrets, quest.gmNotes].filter(Boolean).join(' ').trim(),
      dataJson: JSON.stringify(quest),
      updatedAt: quest.updatedAt,
    });
  }

  for (const recap of Object.values(memory.recaps)) {
    const tags = recap.tags ?? [];
    rows.push({
      id: recap.id,
      kind: 'recap',
      name: recap.title,
      visibility: recap.visibility,
      summary: recap.summary,
      tags,
      tagsText: tags.join(' '),
      bodyText: [`Session ${recap.sessionNumber}`, recap.summary].filter(Boolean).join(' '),
      gmSecrets: (recap.gmNotes ?? '').trim(),
      dataJson: JSON.stringify(recap),
      updatedAt: recap.createdAt,
    });
  }

  for (const ruling of Object.values(memory.rulings)) {
    const tags = ruling.tags ?? [];
    rows.push({
      id: ruling.id,
      kind: 'ruling',
      name: ruling.title,
      visibility: ruling.visibility,
      summary: ruling.ruling,
      tags,
      tagsText: tags.join(' '),
      bodyText: [ruling.ruling, ruling.source].filter(Boolean).join(' '),
      gmSecrets: (ruling.gmNotes ?? '').trim(),
      dataJson: JSON.stringify(ruling),
      updatedAt: ruling.updatedAt,
    });
  }

  return rows;
}

export function extractHeroSummaryFields(character: Character): {
  name: string;
  level: number;
  classLabel: string;
  portraitUrl: string | null;
} {
  const sumClasses = character.classes?.reduce((acc, c) => acc + Math.max(0, Math.floor(c.level)), 0) ?? 0;
  const level = Math.max(1, sumClasses > 0 ? sumClasses : character.level ?? 1);
  const classLabel =
    character.identity.classLabel ||
    (character.classes && character.classes.length > 0
      ? character.classes.map((c) => `${c.name} ${c.level}`).join(' / ')
      : `Level ${level}`);
  return {
    name: character.identity.name || 'Unnamed Hero',
    level,
    classLabel,
    portraitUrl: character.identity.portrait ?? null,
  };
}

export function unwrapCampaignParseResult(
  res: CampaignParseResult,
  context = 'Invalid Campaign payload',
): Campaign {
  if (!res.ok) {
    throw new Error(`${context}: ${res.errors.join('; ')}`);
  }
  return res.campaign;
}

export function unwrapCharacterParseResult(
  res: { ok: true; character: Character } | { ok: false; errors: string[] },
  context = 'Invalid Character payload',
): Character {
  if (!res.ok) {
    throw new Error(`${context}: ${res.errors.join('; ')}`);
  }
  return res.character;
}

/**
 * Produces a deterministic JSON representation of a `CompendiumPackBundle` for
 * SHA-256 `contentHash` computation, excluding volatile `importedAt` / `contentHash`.
 */
export function canonicalizePackForHash(bundle: CompendiumPackBundle): string {
  const packHeader = {
    id: bundle.pack.id,
    name: bundle.pack.name,
    sourceFormat: bundle.pack.sourceFormat,
    campaignId: bundle.pack.campaignId ?? null,
    version: bundle.pack.version ?? null,
    entryCount: bundle.entries.length,
  };
  const entries = bundle.entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    name: e.name,
    source: e.source,
    sourceTier: e.sourceTier ?? null,
    facetTags: e.facetTags ?? [],
    canonicalSlug: e.canonicalSlug ?? null,
    summary: e.summary,
    cr: e.cr ?? null,
    creatureType: e.creatureType ?? null,
    spellLevel: e.spellLevel ?? null,
    school: e.school ?? null,
    classTags: e.classTags ?? [],
    rarity: e.rarity ?? null,
    searchText: e.searchText,
    data: e.data,
  }));
  return JSON.stringify({ pack: packHeader, entries });
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Pure browser-safe UTF-8 SHA-256 hex digest (identical to `node:crypto` SHA-256). */
export function sha256HexPure(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(off + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h[0]!, b = h[1]!, c = h[2]!, d = h[3]!;
    let e = h[4]!, f = h[5]!, g = h[6]!, hh = h[7]!;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }

  let hex = '';
  for (let i = 0; i < 8; i++) {
    hex += h[i]!.toString(16).padStart(8, '0');
  }
  return hex;
}

/** Computes a deterministic SHA-256 hex digest using WebCrypto when available or pure-TS SHA-256. */
export async function computePackContentHashWeb(bundle: CompendiumPackBundle): Promise<string> {
  const payload = canonicalizePackForHash(bundle);
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const bytes = new TextEncoder().encode(payload);
    const digest = await subtle.digest('SHA-256', bytes);
    const out = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < out.length; i++) {
      hex += out[i]!.toString(16).padStart(2, '0');
    }
    return hex;
  }
  return sha256HexPure(payload);
}
