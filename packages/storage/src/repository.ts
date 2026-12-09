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
  saveCompendiumPack(bundle: CompendiumPackBundle): Promise<CompendiumPackMeta>;
  upsertCompendiumEntry(
    packMeta: Omit<CompendiumPackMeta, 'entryCount' | 'importedAt'> & { importedAt?: number },
    entry: CompendiumEntry,
  ): Promise<void>;
  listCompendiumPacks(opts?: { campaignId?: string | null; includeGlobal?: boolean }): Promise<CompendiumPackMeta[]>;
  deleteCompendiumPack(packId: string): Promise<boolean>;
  searchCompendium(query?: CompendiumSearchQuery): Promise<CompendiumSearchHit[]>;
  getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string): Promise<CompendiumEntry | null>;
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
  const level = Math.max(1, sumClasses > 0 ? sumClasses : character.identity.level ?? 1);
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
