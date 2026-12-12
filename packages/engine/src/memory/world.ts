/**
 * Pure Living World Bible CRUD, dangling-reference pruning, visibility toggling, and text search.
 * Provides IndexedDB solo search parity with M2 SQLite `memory_fts`.
 */
import type {
  FactionRecord,
  LocationRecord,
  MemoryEntityKind,
  MemoryRelationship,
  MemoryVisibility,
  NpcRecord,
  QuestRecord,
  SessionRecapRecord,
  TableRulingRecord,
  WorldMemory,
} from './types';

export function createEmptyWorldMemory(): WorldMemory {
  return {
    npcs: {},
    factions: {},
    locations: {},
    quests: {},
    recaps: {},
    rulings: {},
    relationships: [],
  };
}

export type MemoryEntityPayload =
  | { kind: 'npc'; record: NpcRecord }
  | { kind: 'faction'; record: FactionRecord }
  | { kind: 'location'; record: LocationRecord }
  | { kind: 'quest'; record: QuestRecord }
  | { kind: 'recap'; record: SessionRecapRecord }
  | { kind: 'ruling'; record: TableRulingRecord };

/** Purely upserts one entity into `WorldMemory`. */
export function upsertMemoryEntity(memory: WorldMemory, payload: MemoryEntityPayload): WorldMemory {
  switch (payload.kind) {
    case 'npc':
      return { ...memory, npcs: { ...memory.npcs, [payload.record.id]: payload.record } };
    case 'faction':
      return { ...memory, factions: { ...memory.factions, [payload.record.id]: payload.record } };
    case 'location':
      return { ...memory, locations: { ...memory.locations, [payload.record.id]: payload.record } };
    case 'quest':
      return { ...memory, quests: { ...memory.quests, [payload.record.id]: payload.record } };
    case 'recap':
      return { ...memory, recaps: { ...memory.recaps, [payload.record.id]: payload.record } };
    case 'ruling':
      return { ...memory, rulings: { ...memory.rulings, [payload.record.id]: payload.record } };
  }
}

/**
 * Deletes an entity from `WorldMemory` AND prunes every dangling relationship edge
 * plus any NPC `factionIds` / `locationId` references pointing to the deleted ID.
 */
export function deleteMemoryEntity(
  memory: WorldMemory,
  kind: MemoryEntityKind,
  id: string,
): { memory: WorldMemory; deleted: boolean; prunedRelationships: number } {
  let deleted = false;
  const next: WorldMemory = {
    npcs: { ...memory.npcs },
    factions: { ...memory.factions },
    locations: { ...memory.locations },
    quests: { ...memory.quests },
    recaps: { ...memory.recaps },
    rulings: { ...memory.rulings },
    relationships: memory.relationships,
  };

  switch (kind) {
    case 'npc':
      if (Object.hasOwn(next.npcs, id)) {
        delete next.npcs[id];
        deleted = true;
      }
      break;
    case 'faction':
      if (Object.hasOwn(next.factions, id)) {
        delete next.factions[id];
        deleted = true;
      }
      break;
    case 'location':
      if (Object.hasOwn(next.locations, id)) {
        delete next.locations[id];
        deleted = true;
      }
      break;
    case 'quest':
      if (Object.hasOwn(next.quests, id)) {
        delete next.quests[id];
        deleted = true;
      }
      break;
    case 'recap':
      if (Object.hasOwn(next.recaps, id)) {
        delete next.recaps[id];
        deleted = true;
      }
      break;
    case 'ruling':
      if (Object.hasOwn(next.rulings, id)) {
        delete next.rulings[id];
        deleted = true;
      }
      break;
  }

  if (!deleted) {
    return { memory, deleted: false, prunedRelationships: 0 };
  }

  // Prune dangling relationship edges
  const keptRelationships = memory.relationships.filter((rel) => rel.fromId !== id && rel.toId !== id);
  const prunedRelationships = memory.relationships.length - keptRelationships.length;
  next.relationships = keptRelationships;

  // Prune dangling NPC references to deleted faction or location
  if (kind === 'faction' || kind === 'location') {
    for (const [npcId, npc] of Object.entries(next.npcs)) {
      let changed = false;
      let factionIds = npc.factionIds;
      let locationId = npc.locationId;
      if (kind === 'faction' && factionIds?.includes(id)) {
        factionIds = factionIds.filter((fid) => fid !== id);
        changed = true;
      }
      if (kind === 'location' && locationId === id) {
        locationId = null;
        changed = true;
      }
      if (changed) {
        next.npcs[npcId] = {
          ...npc,
          ...(factionIds !== undefined ? { factionIds } : {}),
          ...(locationId !== undefined ? { locationId } : {}),
        };
      }
    }
  }

  return { memory: next, deleted: true, prunedRelationships };
}

/** Toggles visibility (`'party' | 'gm'`) on an entity or relationship edge. */
export function setMemoryVisibility(
  memory: WorldMemory,
  target: { kind: MemoryEntityKind | 'relationship'; id: string },
  visibility: MemoryVisibility,
): { memory: WorldMemory; updated: boolean } {
  if (target.kind === 'relationship') {
    const idx = memory.relationships.findIndex((r) => r.id === target.id);
    if (idx < 0) return { memory, updated: false };
    const updatedRels = memory.relationships.map((r, i) => (i === idx ? { ...r, visibility } : r));
    return { memory: { ...memory, relationships: updatedRels }, updated: true };
  }

  switch (target.kind) {
    case 'npc': {
      const rec = memory.npcs[target.id];
      if (!rec) return { memory, updated: false };
      return { memory: { ...memory, npcs: { ...memory.npcs, [target.id]: { ...rec, visibility } } }, updated: true };
    }
    case 'faction': {
      const rec = memory.factions[target.id];
      if (!rec) return { memory, updated: false };
      return { memory: { ...memory, factions: { ...memory.factions, [target.id]: { ...rec, visibility } } }, updated: true };
    }
    case 'location': {
      const rec = memory.locations[target.id];
      if (!rec) return { memory, updated: false };
      return { memory: { ...memory, locations: { ...memory.locations, [target.id]: { ...rec, visibility } } }, updated: true };
    }
    case 'quest': {
      const rec = memory.quests[target.id];
      if (!rec) return { memory, updated: false };
      return { memory: { ...memory, quests: { ...memory.quests, [target.id]: { ...rec, visibility } } }, updated: true };
    }
    case 'recap': {
      const rec = memory.recaps[target.id];
      if (!rec) return { memory, updated: false };
      return { memory: { ...memory, recaps: { ...memory.recaps, [target.id]: { ...rec, visibility } } }, updated: true };
    }
    case 'ruling': {
      const rec = memory.rulings[target.id];
      if (!rec) return { memory, updated: false };
      return { memory: { ...memory, rulings: { ...memory.rulings, [target.id]: { ...rec, visibility } } }, updated: true };
    }
  }
}

export function upsertMemoryRelationship(memory: WorldMemory, relationship: MemoryRelationship): WorldMemory {
  const existingIdx = memory.relationships.findIndex((r) => r.id === relationship.id);
  const relationships =
    existingIdx >= 0
      ? memory.relationships.map((r, i) => (i === existingIdx ? relationship : r))
      : [...memory.relationships, relationship];
  return { ...memory, relationships };
}

export function removeMemoryRelationship(
  memory: WorldMemory,
  relationshipId: string,
): { memory: WorldMemory; removed: boolean } {
  const filtered = memory.relationships.filter((r) => r.id !== relationshipId);
  if (filtered.length === memory.relationships.length) return { memory, removed: false };
  return { memory: { ...memory, relationships: filtered }, removed: true };
}

export interface WorldMemorySearchOptions {
  query?: string;
  kinds?: readonly MemoryEntityKind[];
  visibility?: MemoryVisibility | 'all';
  includeGmSecrets?: boolean;
  limit?: number;
}

export interface WorldMemorySearchHit {
  kind: MemoryEntityKind;
  id: string;
  title: string;
  visibility: MemoryVisibility;
  snippet: string;
  score: number;
}

function scoreTextMatch(tokens: readonly string[], title: string, body: string, tags: readonly string[]): number {
  if (tokens.length === 0) return 1;
  const tLow = title.toLowerCase();
  const bLow = body.toLowerCase();
  const tagLow = tags.join(' ').toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    let matched = false;
    if (tLow.includes(tok)) {
      score += tLow === tok ? 12 : tLow.startsWith(tok) ? 8 : 5;
      matched = true;
    }
    if (tagLow.includes(tok)) {
      score += 4;
      matched = true;
    }
    if (bLow.includes(tok)) {
      score += 2;
      matched = true;
    }
    if (!matched) return 0; // Require all query terms to match
  }
  return score;
}

/** Pure in-memory search across `WorldMemory` entities (IndexedDB / offline parity with M2 SQLite `memory_fts`). */
export function searchWorldMemory(memory: WorldMemory, opts: WorldMemorySearchOptions = {}): WorldMemorySearchHit[] {
  const kindSet = opts.kinds && opts.kinds.length > 0 ? new Set<MemoryEntityKind>(opts.kinds) : null;
  const visFilter = opts.visibility ?? 'all';
  const includeSecrets = opts.includeGmSecrets ?? visFilter !== 'party';
  const tokens = (opts.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  const limit = Math.max(1, opts.limit ?? 20);
  const hits: WorldMemorySearchHit[] = [];

  const allow = (kind: MemoryEntityKind, visibility: MemoryVisibility): boolean => {
    if (kindSet && !kindSet.has(kind)) return false;
    if (visFilter !== 'all' && visibility !== visFilter) return false;
    return true;
  };

  for (const npc of Object.values(memory.npcs)) {
    if (!allow('npc', npc.visibility)) continue;
    const body = [npc.title, npc.species, npc.role, npc.publicBio, includeSecrets ? npc.gmSecrets : '', includeSecrets ? npc.gmNotes : '']
      .filter(Boolean)
      .join(' ');
    const score = scoreTextMatch(tokens, npc.name, body, npc.tags ?? []);
    if (score > 0) {
      hits.push({
        kind: 'npc',
        id: npc.id,
        title: npc.name,
        visibility: npc.visibility,
        snippet: npc.publicBio.slice(0, 160),
        score,
      });
    }
  }

  for (const faction of Object.values(memory.factions)) {
    if (!allow('faction', faction.visibility)) continue;
    const body = [faction.summary, includeSecrets ? faction.gmSecrets : '', includeSecrets ? faction.gmNotes : '']
      .filter(Boolean)
      .join(' ');
    const score = scoreTextMatch(tokens, faction.name, body, faction.tags ?? []);
    if (score > 0) {
      hits.push({
        kind: 'faction',
        id: faction.id,
        title: faction.name,
        visibility: faction.visibility,
        snippet: faction.summary.slice(0, 160),
        score,
      });
    }
  }

  for (const loc of Object.values(memory.locations)) {
    if (!allow('location', loc.visibility)) continue;
    const body = [loc.region, loc.description, includeSecrets ? loc.gmSecrets : '', includeSecrets ? loc.gmNotes : '']
      .filter(Boolean)
      .join(' ');
    const score = scoreTextMatch(tokens, loc.name, body, loc.tags ?? []);
    if (score > 0) {
      hits.push({
        kind: 'location',
        id: loc.id,
        title: loc.name,
        visibility: loc.visibility,
        snippet: loc.description.slice(0, 160),
        score,
      });
    }
  }

  for (const quest of Object.values(memory.quests)) {
    if (!allow('quest', quest.visibility)) continue;
    const objTexts = quest.objectives
      .filter((o) => includeSecrets || o.visibility === 'party')
      .map((o) => o.text);
    const body = [quest.summary, ...objTexts, includeSecrets ? quest.gmSecrets : '', includeSecrets ? quest.gmNotes : '']
      .filter(Boolean)
      .join(' ');
    const score = scoreTextMatch(tokens, quest.title, body, quest.tags ?? []);
    if (score > 0) {
      hits.push({
        kind: 'quest',
        id: quest.id,
        title: quest.title,
        visibility: quest.visibility,
        snippet: quest.summary.slice(0, 160),
        score: score + (quest.pinned ? 1 : 0),
      });
    }
  }

  for (const recap of Object.values(memory.recaps)) {
    if (!allow('recap', recap.visibility)) continue;
    const body = [recap.summary, includeSecrets ? recap.gmNotes : ''].filter(Boolean).join(' ');
    const score = scoreTextMatch(tokens, recap.title, body, recap.tags ?? []);
    if (score > 0) {
      hits.push({
        kind: 'recap',
        id: recap.id,
        title: recap.title,
        visibility: recap.visibility,
        snippet: recap.summary.slice(0, 160),
        score,
      });
    }
  }

  for (const ruling of Object.values(memory.rulings)) {
    if (!allow('ruling', ruling.visibility)) continue;
    const body = [ruling.ruling, ruling.source, includeSecrets ? ruling.gmNotes : ''].filter(Boolean).join(' ');
    const score = scoreTextMatch(tokens, ruling.title, body, ruling.tags ?? []);
    if (score > 0) {
      hits.push({
        kind: 'ruling',
        id: ruling.id,
        title: ruling.title,
        visibility: ruling.visibility,
        snippet: ruling.ruling.slice(0, 160),
        score,
      });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return hits.slice(0, limit);
}
