/**
 * Semantic Spatial Combat Actions (`theater` | `zones` | `grid`).
 * Enforces locked edges (overrideable by non-player GM/AI-GM with `RuleWarning`),
 * flags difficult terrain & hazards, and detects Opportunity Attacks (honoring `Fancy Footwork` & `Sentinel`).
 * 100% pure ES2023 TypeScript.
 */
import type { RuleWarning } from '../character/store/commands';
import { isCombatantIncapacitated } from '../combat/combatant';
import type { Combatant } from '../combat/combatant';
import { RANGE_BAND_ORDER } from './types';
import type {
  GridPlacement,
  PreservedZoneGraph,
  RangeBand,
  SpatialCover,
  SpatialEdge,
  SpatialHazard,
  SpatialState,
  SpatialZone,
  TheaterPosition,
  ZonePlacement,
} from './types';

export interface SpatialMoveResult {
  ok: boolean;
  spatial: SpatialState;
  fromZoneId?: string | null;
  toZoneId?: string | null;
  fromBand?: RangeBand | null;
  toBand?: RangeBand | null;
  opportunityAttackProvokers: string[];
  hazardTriggered?: SpatialHazard | null;
  warnings: RuleWarning[];
  error?: string;
}

export type SpatialMoveRequest =
  | { kind: 'move_toward'; combatantId: string; targetCombatantId: string; override?: boolean }
  | { kind: 'move_to_zone'; combatantId: string; zoneId: string; override?: boolean }
  | { kind: 'engage'; combatantId: string; targetCombatantId: string; override?: boolean }
  | { kind: 'disengage'; combatantId: string; targetCombatantId?: string }
  | { kind: 'set_cover'; combatantId: string; cover: SpatialCover }
  | { kind: 'set_elevation'; combatantId: string; elevation: number }
  | { kind: 'set_band'; combatantId: string; band: RangeBand }
  | { kind: 'set_grid_pos'; combatantId: string; x: number; y: number; elevation?: number };

export interface SpatialContext {
  combatants?: Readonly<Record<string, Combatant>>;
  actorRole?: 'gm' | 'ai-gm' | 'player' | 'system';
}

function getEngagedList(spatial: SpatialState, combatantId: string): string[] {
  if (spatial.mode === 'theater') return spatial.positions[combatantId]?.engagedWith ?? [];
  if (spatial.mode === 'zones') return spatial.placements[combatantId]?.engagedWith ?? [];
  return spatial.placements[combatantId]?.engagedWith ?? [];
}

/**
 * Computes which hostile engaged combatants get an Opportunity Attack when `moverId` leaves engagement.
 * Honors:
 * - `disengaging` / `mover.economy.disengagedThisTurn`: avoids OA UNLESS foe has `Sentinel`!
 * - `Fancy Footwork`: exempts targets that `mover` made a melee attack against this turn!
 * - Incapacitated/dead/reaction-spent foes cannot take an OA.
 */
export function detectOpportunityAttackProvokers(
  moverId: string,
  engagedWith: readonly string[],
  combatants: Readonly<Record<string, Combatant>> | undefined,
  opts?: { isDisengaging?: boolean },
): string[] {
  if (!combatants || engagedWith.length === 0) return [];
  const mover = combatants[moverId];
  const isDisengaging = Boolean(opts?.isDisengaging || mover?.economy.disengagedThisTurn);
  const fancyExempt = new Set<string>(
    mover?.hasFancyFootwork ? (mover.economy.attackedTargetIdsThisTurn ?? []) : [],
  );

  const provokers: string[] = [];
  for (const foeId of engagedWith) {
    const foe = combatants[foeId];
    if (!foe) continue;
    if (mover && foe.side === mover.side) continue;
    if (isCombatantIncapacitated(foe)) continue;
    if (foe.economy.reactionUsed) continue;
    if (foe.conditions.includes('surprised')) continue;
    if (fancyExempt.has(foeId)) continue;
    const foeHasSentinel = foe.hasSentinel === true || foe.reactionAbilities.includes('sentinel');
    if (isDisengaging && !foeHasSentinel) continue;
    provokers.push(foeId);
  }
  return provokers;
}

function cloneSpatial(spatial: SpatialState): SpatialState {
  return JSON.parse(JSON.stringify(spatial)) as SpatialState;
}

function clearEngagementsSymmetrically(spatial: SpatialState, combatantId: string, onlyTargetId?: string): void {
  const removeFrom = (list: string[], id: string): string[] => list.filter((x) => x !== id);

  if (spatial.mode === 'theater') {
    const pos = spatial.positions[combatantId];
    if (!pos) return;
    const targets = onlyTargetId ? [onlyTargetId] : [...pos.engagedWith];
    pos.engagedWith = onlyTargetId ? removeFrom(pos.engagedWith, onlyTargetId) : [];
    for (const tid of targets) {
      const other = spatial.positions[tid];
      if (other) other.engagedWith = removeFrom(other.engagedWith, combatantId);
    }
  } else if (spatial.mode === 'zones') {
    const pl = spatial.placements[combatantId];
    if (!pl) return;
    const targets = onlyTargetId ? [onlyTargetId] : [...pl.engagedWith];
    pl.engagedWith = onlyTargetId ? removeFrom(pl.engagedWith, onlyTargetId) : [];
    for (const tid of targets) {
      const other = spatial.placements[tid];
      if (other) other.engagedWith = removeFrom(other.engagedWith, combatantId);
    }
  } else {
    const pl = spatial.placements[combatantId];
    if (!pl || !pl.engagedWith) return;
    const targets = onlyTargetId ? [onlyTargetId] : [...pl.engagedWith];
    pl.engagedWith = onlyTargetId ? removeFrom(pl.engagedWith, onlyTargetId) : [];
    for (const tid of targets) {
      const other = spatial.placements[tid];
      if (other?.engagedWith) other.engagedWith = removeFrom(other.engagedWith, combatantId);
    }
  }
}

function findConnectingEdge(
  edges: readonly SpatialEdge[],
  fromZoneId: string,
  toZoneId: string,
  includeHidden = true,
): SpatialEdge | null {
  for (const edge of edges) {
    if (!includeHidden && edge.hidden) continue;
    if (edge.fromZoneId === fromZoneId && edge.toZoneId === toZoneId) return edge;
    if (edge.bidirectional && edge.fromZoneId === toZoneId && edge.toZoneId === fromZoneId) return edge;
  }
  return null;
}

export function addSpatialZone(spatial: SpatialState, zone: SpatialZone): SpatialState {
  if (spatial.mode !== 'zones') return spatial;
  return {
    ...spatial,
    zones: { ...spatial.zones, [zone.id]: zone },
  };
}

export function removeSpatialZone(spatial: SpatialState, zoneId: string): SpatialState {
  if (spatial.mode !== 'zones' || !Object.hasOwn(spatial.zones, zoneId)) return spatial;
  const nextZones = { ...spatial.zones };
  delete nextZones[zoneId];
  const nextEdges = spatial.edges.filter((e) => e.fromZoneId !== zoneId && e.toZoneId !== zoneId);
  const fallbackZoneId = Object.keys(nextZones)[0] ?? null;
  const nextPlacements: Record<string, ZonePlacement> = {};
  for (const [cid, pl] of Object.entries(spatial.placements)) {
    if (pl.zoneId === zoneId) {
      if (fallbackZoneId) {
        const fb = nextZones[fallbackZoneId]!;
        nextPlacements[cid] = { ...pl, zoneId: fallbackZoneId, elevation: fb.elevation, engagedWith: [] };
      }
    } else {
      nextPlacements[cid] = pl;
    }
  }
  return {
    mode: 'zones',
    zones: nextZones,
    edges: nextEdges,
    placements: nextPlacements,
  };
}

export function linkSpatialZones(spatial: SpatialState, edge: SpatialEdge): SpatialState {
  if (spatial.mode !== 'zones') return spatial;
  const filtered = spatial.edges.filter((e) => e.id !== edge.id);
  return {
    ...spatial,
    edges: [...filtered, edge],
  };
}

export function unlinkSpatialZones(spatial: SpatialState, edgeId: string): SpatialState {
  if (spatial.mode !== 'zones') return spatial;
  return {
    ...spatial,
    edges: spatial.edges.filter((e) => e.id !== edgeId),
  };
}

/** Smoothly switches between `'theater' | 'zones' | 'grid'` while preserving combatant cover, elevation, engagements & zone graph. */
export function switchSpatialMode(
  spatial: SpatialState,
  targetMode: SpatialState['mode'],
  opts?: { defaultZone?: SpatialZone; gridMeta?: { cellFeet: number; width: number; height: number } },
): SpatialState {
  if (spatial.mode === targetMode) return spatial;

  // Extract common combatant list & metadata
  const ids = new Set<string>();
  const meta = new Map<string, { cover: SpatialCover; elevation: number; engagedWith: string[] }>();

  let preservedZones: PreservedZoneGraph | undefined;
  if (spatial.mode === 'zones') {
    const combatantZones: Record<string, string> = {};
    for (const [id, p] of Object.entries(spatial.placements)) {
      combatantZones[id] = p.zoneId;
      ids.add(id);
      meta.set(id, { cover: p.cover, elevation: p.elevation, engagedWith: [...p.engagedWith] });
    }
    preservedZones = {
      zones: JSON.parse(JSON.stringify(spatial.zones)) as Record<string, SpatialZone>,
      edges: JSON.parse(JSON.stringify(spatial.edges)) as SpatialEdge[],
      combatantZones,
    };
  } else if (spatial.mode === 'theater') {
    preservedZones = spatial.preservedZones
      ? (JSON.parse(JSON.stringify(spatial.preservedZones)) as PreservedZoneGraph)
      : undefined;
    for (const [id, p] of Object.entries(spatial.positions)) {
      ids.add(id);
      meta.set(id, { cover: p.cover, elevation: p.elevation, engagedWith: [...p.engagedWith] });
    }
    for (const id of Object.keys(spatial.bands)) ids.add(id);
  } else {
    preservedZones = spatial.preservedZones
      ? (JSON.parse(JSON.stringify(spatial.preservedZones)) as PreservedZoneGraph)
      : undefined;
    for (const [id, p] of Object.entries(spatial.placements)) {
      ids.add(id);
      meta.set(id, { cover: p.cover ?? 'none', elevation: p.elevation ?? 0, engagedWith: [...(p.engagedWith ?? [])] });
    }
  }

  if (targetMode === 'theater') {
    const bands: Record<string, RangeBand> = {};
    const positions: Record<string, TheaterPosition> = {};
    for (const id of ids) {
      const m = meta.get(id) ?? { cover: 'none' as const, elevation: 0, engagedWith: [] };
      const band: RangeBand = m.engagedWith.length > 0 ? 'engaged' : 'near';
      bands[id] = band;
      positions[id] = { band, engagedWith: m.engagedWith, cover: m.cover, elevation: m.elevation };
    }
    return {
      mode: 'theater',
      bands,
      positions,
      ...(preservedZones ? { preservedZones } : {}),
    };
  }

  if (targetMode === 'zones') {
    if (!opts?.defaultZone && preservedZones && Object.keys(preservedZones.zones).length > 0) {
      const firstZoneId = Object.keys(preservedZones.zones)[0]!;
      const placements: Record<string, ZonePlacement> = {};
      for (const id of ids) {
        const prevZoneId = preservedZones.combatantZones[id];
        const zoneId = prevZoneId && preservedZones.zones[prevZoneId] ? prevZoneId : firstZoneId;
        const zone = preservedZones.zones[zoneId]!;
        const m = meta.get(id) ?? { cover: zone.defaultCover ?? ('none' as const), elevation: zone.elevation, engagedWith: [] };
        placements[id] = {
          zoneId,
          engagedWith: m.engagedWith,
          cover: m.cover,
          elevation: m.elevation,
        };
      }
      return {
        mode: 'zones',
        zones: preservedZones.zones,
        edges: preservedZones.edges,
        placements,
      };
    }

    const defaultZone: SpatialZone = opts?.defaultZone ?? {
      id: 'zone-main',
      name: 'Main Area',
      elevation: 0,
      terrain: 'normal',
      light: 'bright',
      pos: { x: 0.5, y: 0.5 },
      visibility: 'party',
    };
    const placements: Record<string, ZonePlacement> = {};
    for (const id of ids) {
      const m = meta.get(id) ?? { cover: 'none' as const, elevation: defaultZone.elevation, engagedWith: [] };
      placements[id] = {
        zoneId: defaultZone.id,
        engagedWith: m.engagedWith,
        cover: m.cover,
        elevation: m.elevation,
      };
    }
    return {
      mode: 'zones',
      zones: { [defaultZone.id]: defaultZone },
      edges: [],
      placements,
    };
  }

  const gridMeta = opts?.gridMeta ?? { cellFeet: 5, width: 20, height: 15 };
  const placements: Record<string, GridPlacement> = {};
  let idx = 0;
  for (const id of ids) {
    const m = meta.get(id) ?? { cover: 'none' as const, elevation: 0, engagedWith: [] };
    placements[id] = {
      x: (idx * 2) % gridMeta.width,
      y: Math.floor((idx * 2) / gridMeta.width),
      elevation: m.elevation,
      cover: m.cover,
      engagedWith: m.engagedWith,
    };
    idx += 1;
  }
  return {
    mode: 'grid',
    gridMeta,
    placements,
    ...(preservedZones ? { preservedZones } : {}),
  };
}

/** Moves a combatant to a zone in `'zones'` mode, enforcing locked edges, hazards, difficult terrain, and OAs. */
export function moveToZone(
  spatial: SpatialState,
  combatantId: string,
  targetZoneId: string,
  opts?: { override?: boolean; context?: SpatialContext },
): SpatialMoveResult {
  if (spatial.mode !== 'zones') {
    return {
      ok: false,
      spatial,
      opportunityAttackProvokers: [],
      warnings: [],
      error: `Cannot move_to_zone when spatial mode is "${spatial.mode}".`,
    };
  }

  const isPlayer = opts?.context?.actorRole === 'player';
  const destZone = spatial.zones[targetZoneId];
  if (!destZone || (isPlayer && destZone.visibility === 'gm')) {
    return {
      ok: false,
      spatial,
      opportunityAttackProvokers: [],
      warnings: [],
      error: `Zone "${targetZoneId}" does not exist.`,
    };
  }

  const current = spatial.placements[combatantId];
  const fromZoneId = current?.zoneId ?? null;
  if (fromZoneId === targetZoneId) {
    return {
      ok: true,
      spatial,
      fromZoneId,
      toZoneId: targetZoneId,
      opportunityAttackProvokers: [],
      warnings: [],
    };
  }

  const warnings: RuleWarning[] = [];
  let hazardTriggered: SpatialHazard | null = null;
  const canOverride = Boolean(opts?.override && !isPlayer);

  if (fromZoneId) {
    const edge = findConnectingEdge(spatial.edges, fromZoneId, targetZoneId, !isPlayer);
    if (!edge) {
      if (!canOverride) {
        return {
          ok: false,
          spatial,
          fromZoneId,
          toZoneId: targetZoneId,
          opportunityAttackProvokers: [],
          warnings: [],
          error: `No open route links "${fromZoneId}" to "${destZone.name}".`,
        };
      }
      warnings.push({
        code: 'spatial-no-edge-override',
        text: `GM override moved directly from ${fromZoneId} to ${destZone.name} without a direct edge.`,
        severity: 'warning',
      });
    } else {
      if (edge.kind === 'locked') {
        if (!canOverride) {
          return {
            ok: false,
            spatial,
            fromZoneId,
            toZoneId: targetZoneId,
            opportunityAttackProvokers: [],
            warnings: [],
            error: `Path is locked: ${edge.label ?? edge.id}${edge.dc ? ` (DC ${edge.dc})` : ''}.`,
          };
        }
        warnings.push({
          code: 'spatial-locked-edge-override',
          text: `Override bypassed locked path "${edge.label ?? edge.id}"${edge.dc ? ` (DC ${edge.dc})` : ''}.`,
          severity: 'warning',
        });
      }
      if (edge.kind === 'difficult') {
        warnings.push({
          code: 'spatial-difficult-terrain',
          text: `Crossing "${edge.label ?? edge.id}" costs double movement (Difficult Terrain).`,
          source: 'PHB p. 190',
          severity: 'info',
        });
      }
      if (edge.kind === 'hazard') {
        hazardTriggered = edge.hazard ?? { name: edge.label ?? 'Hazardous Route' };
        warnings.push({
          code: 'spatial-hazard-entered',
          text: `Hazard triggered along "${edge.label ?? edge.id}": ${hazardTriggered.name}.`,
          severity: 'warning',
        });
      }
    }
  }

  if (destZone.terrain === 'difficult') {
    warnings.push({
      code: 'spatial-difficult-terrain',
      text: `${destZone.name} is Difficult Terrain (costs double movement).`,
      source: 'PHB p. 190',
      severity: 'info',
    });
  }
  if (destZone.terrain === 'hazard' || destZone.hazard) {
    hazardTriggered = destZone.hazard ?? hazardTriggered ?? { name: `${destZone.name} Hazard` };
    warnings.push({
      code: 'spatial-hazard-entered',
      text: `Entered hazardous zone ${destZone.name}: ${hazardTriggered.name}.`,
      severity: 'warning',
    });
  }

  const engagedBefore = current?.engagedWith ?? [];
  const opportunityAttackProvokers = detectOpportunityAttackProvokers(
    combatantId,
    engagedBefore,
    opts?.context?.combatants,
  );
  if (opportunityAttackProvokers.length > 0) {
    warnings.push({
      code: 'opportunity-attack-provoked',
      text: `Leaving engagement provokes Opportunity Attack(s) from: ${opportunityAttackProvokers.join(', ')}.`,
      source: 'PHB p. 195',
      severity: 'warning',
    });
  }

  const next = cloneSpatial(spatial) as Extract<SpatialState, { mode: 'zones' }>;
  clearEngagementsSymmetrically(next, combatantId);
  next.placements[combatantId] = {
    zoneId: targetZoneId,
    engagedWith: [],
    cover: destZone.defaultCover ?? 'none',
    elevation: destZone.elevation,
  };

  return {
    ok: true,
    spatial: next,
    fromZoneId,
    toZoneId: targetZoneId,
    opportunityAttackProvokers,
    hazardTriggered,
    warnings,
  };
}

/** Moves a combatant one step closer to a target combatant (theater band step or target's zone). */
export function moveToward(
  spatial: SpatialState,
  combatantId: string,
  targetCombatantId: string,
  opts?: { override?: boolean; context?: SpatialContext },
): SpatialMoveResult {
  if (spatial.mode === 'zones') {
    const targetPl = spatial.placements[targetCombatantId];
    if (!targetPl) {
      return {
        ok: false,
        spatial,
        opportunityAttackProvokers: [],
        warnings: [],
        error: `Target "${targetCombatantId}" has no zone placement.`,
      };
    }
    const curPl = spatial.placements[combatantId];
    if (curPl?.zoneId === targetPl.zoneId) {
      return engageCombatants(spatial, combatantId, targetCombatantId, opts);
    }
    return moveToZone(spatial, combatantId, targetPl.zoneId, opts);
  }

  if (spatial.mode === 'theater') {
    const cur = spatial.positions[combatantId] ?? {
      band: spatial.bands[combatantId] ?? 'near',
      engagedWith: [],
      cover: 'none' as const,
      elevation: 0,
    };
    const fromBand = cur.band;
    const idx = RANGE_BAND_ORDER.indexOf(fromBand);
    const nextBand = RANGE_BAND_ORDER[Math.max(0, idx - 1)] ?? 'engaged';
    const next = cloneSpatial(spatial) as Extract<SpatialState, { mode: 'theater' }>;
    next.bands[combatantId] = nextBand;
    next.positions[combatantId] = { ...cur, band: nextBand };
    if (nextBand === 'engaged') {
      return engageCombatants(next, combatantId, targetCombatantId, opts);
    }
    return {
      ok: true,
      spatial: next,
      fromBand,
      toBand: nextBand,
      opportunityAttackProvokers: [],
      warnings: [],
    };
  }

  // Grid mode: step 1 cell toward target
  const next = cloneSpatial(spatial) as Extract<SpatialState, { mode: 'grid' }>;
  const cur = next.placements[combatantId];
  const tgt = next.placements[targetCombatantId];
  if (!cur || !tgt) {
    return {
      ok: false,
      spatial,
      opportunityAttackProvokers: [],
      warnings: [],
      error: 'Both combatants need grid placements.',
    };
  }
  const dx = Math.sign(tgt.x - cur.x);
  const dy = Math.sign(tgt.y - cur.y);
  cur.x = Math.max(0, Math.min(next.gridMeta.width - 1, cur.x + dx));
  cur.y = Math.max(0, Math.min(next.gridMeta.height - 1, cur.y + dy));
  return { ok: true, spatial: next, opportunityAttackProvokers: [], warnings: [] };
}

/** Symmetrically engages two combatants in melee (moving into the target's zone if needed in zones mode). */
export function engageCombatants(
  spatial: SpatialState,
  combatantId: string,
  targetCombatantId: string,
  opts?: { override?: boolean; context?: SpatialContext },
): SpatialMoveResult {
  if (combatantId === targetCombatantId) {
    return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: 'Cannot engage self.' };
  }

  let working = spatial;
  const warnings: RuleWarning[] = [];
  let opportunityAttackProvokers: string[] = [];
  let hazardTriggered: SpatialHazard | null = null;
  let fromZoneId: string | null | undefined;
  let toZoneId: string | null | undefined;

  if (working.mode === 'zones') {
    const tgt = working.placements[targetCombatantId];
    if (!tgt) {
      return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: 'Target not placed in a zone.' };
    }
    const cur = working.placements[combatantId];
    if (!cur || cur.zoneId !== tgt.zoneId) {
      const moved = moveToZone(working, combatantId, tgt.zoneId, opts);
      if (!moved.ok) return moved;
      working = moved.spatial;
      warnings.push(...moved.warnings);
      opportunityAttackProvokers = moved.opportunityAttackProvokers;
      hazardTriggered = moved.hazardTriggered ?? null;
      fromZoneId = moved.fromZoneId;
      toZoneId = moved.toZoneId;
    }
    const next = cloneSpatial(working) as Extract<SpatialState, { mode: 'zones' }>;
    const a = next.placements[combatantId]!;
    const b = next.placements[targetCombatantId]!;
    if (!a.engagedWith.includes(targetCombatantId)) a.engagedWith.push(targetCombatantId);
    if (!b.engagedWith.includes(combatantId)) b.engagedWith.push(combatantId);
    return {
      ok: true,
      spatial: next,
      ...(fromZoneId !== undefined ? { fromZoneId } : {}),
      ...(toZoneId !== undefined ? { toZoneId } : {}),
      opportunityAttackProvokers,
      hazardTriggered,
      warnings,
    };
  }

  if (working.mode === 'theater') {
    const next = cloneSpatial(working) as Extract<SpatialState, { mode: 'theater' }>;
    const a = next.positions[combatantId] ?? { band: 'engaged', engagedWith: [], cover: 'none', elevation: 0 };
    const b = next.positions[targetCombatantId] ?? { band: 'engaged', engagedWith: [], cover: 'none', elevation: 0 };
    const fromBand = a.band;
    a.band = 'engaged';
    b.band = 'engaged';
    if (!a.engagedWith.includes(targetCombatantId)) a.engagedWith.push(targetCombatantId);
    if (!b.engagedWith.includes(combatantId)) b.engagedWith.push(combatantId);
    next.positions[combatantId] = a;
    next.positions[targetCombatantId] = b;
    next.bands[combatantId] = 'engaged';
    next.bands[targetCombatantId] = 'engaged';
    return { ok: true, spatial: next, fromBand, toBand: 'engaged', opportunityAttackProvokers: [], warnings };
  }

  const next = cloneSpatial(working) as Extract<SpatialState, { mode: 'grid' }>;
  const a = next.placements[combatantId];
  const b = next.placements[targetCombatantId];
  if (!a || !b) {
    return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: 'Missing grid placement.' };
  }
  a.engagedWith = a.engagedWith ?? [];
  b.engagedWith = b.engagedWith ?? [];
  if (!a.engagedWith.includes(targetCombatantId)) a.engagedWith.push(targetCombatantId);
  if (!b.engagedWith.includes(combatantId)) b.engagedWith.push(combatantId);
  return { ok: true, spatial: next, opportunityAttackProvokers: [], warnings };
}

/**
 * Disengages a combatant cleanly from melee engagement (still checks `Sentinel` foes!).
 */
export function disengageCombatant(
  spatial: SpatialState,
  combatantId: string,
  opts?: { targetCombatantId?: string; context?: SpatialContext },
): SpatialMoveResult {
  const engaged = getEngagedList(spatial, combatantId);
  const subset = opts?.targetCombatantId ? engaged.filter((id) => id === opts.targetCombatantId) : engaged;
  const provokers = detectOpportunityAttackProvokers(combatantId, subset, opts?.context?.combatants, {
    isDisengaging: true,
  });
  const warnings: RuleWarning[] = [];
  if (provokers.length > 0) {
    warnings.push({
      code: 'sentinel-oa-through-disengage',
      text: `Sentinel overrides Disengage! Opportunity Attack provoked from: ${provokers.join(', ')}.`,
      source: 'PHB p. 169',
      severity: 'warning',
    });
  }

  const next = cloneSpatial(spatial);
  clearEngagementsSymmetrically(next, combatantId, opts?.targetCombatantId);
  if (next.mode === 'theater') {
    const pos = next.positions[combatantId];
    if (pos && pos.engagedWith.length === 0 && pos.band === 'engaged') {
      pos.band = 'near';
      next.bands[combatantId] = 'near';
    }
  }
  return {
    ok: true,
    spatial: next,
    opportunityAttackProvokers: provokers,
    warnings,
  };
}

export function setSpatialCover(spatial: SpatialState, combatantId: string, cover: SpatialCover): SpatialMoveResult {
  const next = cloneSpatial(spatial);
  if (next.mode === 'theater') {
    const pos = next.positions[combatantId] ?? { band: next.bands[combatantId] ?? 'near', engagedWith: [], cover, elevation: 0 };
    pos.cover = cover;
    next.positions[combatantId] = pos;
    next.bands[combatantId] = pos.band;
  } else if (next.mode === 'zones') {
    const pl = next.placements[combatantId];
    if (!pl) {
      return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: `Combatant "${combatantId}" is not placed in any zone.` };
    }
    pl.cover = cover;
  } else {
    const pl = next.placements[combatantId];
    if (!pl) {
      return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: `Combatant "${combatantId}" is not placed on the grid.` };
    }
    pl.cover = cover;
  }
  return { ok: true, spatial: next, opportunityAttackProvokers: [], warnings: [] };
}

export function setSpatialElevation(spatial: SpatialState, combatantId: string, elevation: number): SpatialMoveResult {
  const next = cloneSpatial(spatial);
  if (next.mode === 'theater') {
    const pos = next.positions[combatantId] ?? { band: next.bands[combatantId] ?? 'near', engagedWith: [], cover: 'none', elevation };
    pos.elevation = elevation;
    next.positions[combatantId] = pos;
    next.bands[combatantId] = pos.band;
  } else if (next.mode === 'zones') {
    const pl = next.placements[combatantId];
    if (!pl) {
      return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: `Combatant "${combatantId}" is not placed in any zone.` };
    }
    pl.elevation = elevation;
  } else {
    const pl = next.placements[combatantId];
    if (!pl) {
      return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: `Combatant "${combatantId}" is not placed on the grid.` };
    }
    pl.elevation = elevation;
  }
  return { ok: true, spatial: next, opportunityAttackProvokers: [], warnings: [] };
}

/** Unified dispatcher for all semantic spatial movement requests. */
export function applySpatialMove(
  spatial: SpatialState,
  req: SpatialMoveRequest,
  context?: SpatialContext,
): SpatialMoveResult {
  if (!req || typeof req !== 'object' || typeof (req as { kind?: unknown }).kind !== 'string') {
    return {
      ok: false,
      spatial,
      opportunityAttackProvokers: [],
      warnings: [],
      error: 'Malformed spatial move request.',
    };
  }
  switch (req.kind) {
    case 'move_to_zone':
      return moveToZone(spatial, req.combatantId, req.zoneId, { override: req.override, context });
    case 'move_toward':
      return moveToward(spatial, req.combatantId, req.targetCombatantId, { override: req.override, context });
    case 'engage':
      return engageCombatants(spatial, req.combatantId, req.targetCombatantId, { override: req.override, context });
    case 'disengage':
      return disengageCombatant(spatial, req.combatantId, { targetCombatantId: req.targetCombatantId, context });
    case 'set_cover':
      return setSpatialCover(spatial, req.combatantId, req.cover);
    case 'set_elevation':
      return setSpatialElevation(spatial, req.combatantId, req.elevation);
    case 'set_band': {
      if (spatial.mode !== 'theater') {
        return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: 'set_band requires theater mode.' };
      }
      const cur = spatial.positions[req.combatantId] ?? {
        band: spatial.bands[req.combatantId] ?? 'near',
        engagedWith: [],
        cover: 'none' as const,
        elevation: 0,
      };
      const fromBand = cur.band;
      const warnings: RuleWarning[] = [];
      let provokers: string[] = [];
      const next = cloneSpatial(spatial) as Extract<SpatialState, { mode: 'theater' }>;
      if (fromBand === 'engaged' && req.band !== 'engaged' && cur.engagedWith.length > 0) {
        provokers = detectOpportunityAttackProvokers(req.combatantId, cur.engagedWith, context?.combatants);
        if (provokers.length > 0) {
          warnings.push({
            code: 'opportunity-attack-provoked',
            text: `Leaving melee provokes Opportunity Attack(s) from: ${provokers.join(', ')}.`,
            source: 'PHB p. 195',
            severity: 'warning',
          });
        }
        clearEngagementsSymmetrically(next, req.combatantId);
      }
      next.bands[req.combatantId] = req.band;
      next.positions[req.combatantId] = { ...(next.positions[req.combatantId] ?? cur), band: req.band };
      return { ok: true, spatial: next, fromBand, toBand: req.band, opportunityAttackProvokers: provokers, warnings };
    }
    case 'set_grid_pos': {
      if (spatial.mode !== 'grid') {
        return { ok: false, spatial, opportunityAttackProvokers: [], warnings: [], error: 'set_grid_pos requires grid mode.' };
      }
      const next = cloneSpatial(spatial) as Extract<SpatialState, { mode: 'grid' }>;
      const prev = next.placements[req.combatantId];
      next.placements[req.combatantId] = {
        ...(prev ?? {}),
        x: Math.max(0, Math.min(next.gridMeta.width - 1, Math.floor(req.x))),
        y: Math.max(0, Math.min(next.gridMeta.height - 1, Math.floor(req.y))),
        ...(req.elevation !== undefined ? { elevation: req.elevation } : {}),
      };
      return { ok: true, spatial: next, opportunityAttackProvokers: [], warnings: [] };
    }
    default:
      return {
        ok: false,
        spatial,
        opportunityAttackProvokers: [],
        warnings: [],
        error: `Unsupported spatial move kind "${String((req as { kind?: unknown }).kind)}".`,
      };
  }
}
