/**
 * Strict Wire-Security Viewer Projection (`projectCampaignForViewer`, `projectDomainEventForViewer`)
 * and Viewer-Safe Stage Mood computation (`computeStageMood`).
 *
 * Hostile Security Invariant:
 * For ANY `{ role: 'player', heroId? }`, `JSON.stringify(projectCampaignForViewer(campaign, viewer))`
 * contains ZERO GM secrets, ZERO `gmNotes`/`gmSecrets`, ZERO hidden combatant IDs/names,
 * ZERO unrevealed numeric enemy HP/maxHP/tempHP/AC values, ZERO secret rolls,
 * ZERO whispers addressed to other heroes, ZERO `pendingAiActions`, and ZERO raw `eventLog` patches/commands.
 *
 * 100% pure ES2023 TypeScript.
 */
import { derive } from '../character/engine/derive';
import type { AbilityKey, Character, ConditionId, SkillKey } from '../character/model/types';
import type { RuleWarning } from '../character/store/commands';
import type { AuditableValue } from '../combat/auditable';
import { effectiveMaxHp } from '../combat/combatant';
import type {
  Combatant,
  CombatantAction,
  CombatantKind,
  CombatantSide,
  CombatantTrait,
  CoverLevel,
  CreatureSize,
  DamageTrait,
  HpVisibility,
  ReactionId,
} from '../combat/combatant';
import type { EncounterTimedEffect } from '../combat/clock';
import type { InitiativeEntry } from '../combat/encounter';
import type {
  ChronicleEntry,
  FactionRecord,
  LocationRecord,
  MemoryRelationship,
  NpcRecord,
  QuestRecord,
  SessionRecapRecord,
  TableRulingRecord,
  WorldMemory,
} from '../memory/types';
import type { PendingAiAction, TablePrompt } from '../prompts/types';
import type { LightingTemp, Scene, SceneMood, SpatialState } from '../spatial/types';
import type {
  ActionActor,
  Campaign,
  CampaignDomainEvent,
  CampaignSettings,
  PartyStash,
} from '../campaign/types';

export type ViewerRole = { role: 'gm' } | { role: 'player'; heroId?: string };

export type ProjectedHp =
  | { mode: 'exact'; cur: number; max: number; temp: number }
  | { mode: 'bloodied'; status: 'healthy' | 'bloodied' | 'down' }
  | { mode: 'hidden'; status: 'unknown' | 'down' };

export interface ProjectedCombatant {
  id: string;
  name: string;
  kind: CombatantKind;
  side: CombatantSide;
  size: CreatureSize;
  characterId?: string;
  statblockId?: string;
  portrait?: string | null;
  cr?: number;

  hpView: ProjectedHp;
  usesDeathSaves: boolean;
  deathSaves?: Combatant['deathSaves'];
  exhaustion: Combatant['exhaustion'];

  /** `null` when viewer is player and `visibility.acVisible === false` (never leaks numeric AC or parts!). */
  ac: AuditableValue | null;
  cover: CoverLevel;
  shieldHeld: boolean;
  displaced: boolean;

  conditions: ConditionId[];
  grappledBy?: string | null;
  concentration: { spellId: string; spellName: string; pendingSave?: { dc: number; damage: number } | null } | null;
  economy: Combatant['economy'];
  hidden: boolean;
  dodging: boolean;
  silenced: boolean;

  /** Full stats exposed for PCs and GM view; omitted on player view for non-PCs to prevent statblock leaks. */
  abilities?: Combatant['abilities'];
  saves?: Record<AbilityKey, AuditableValue>;
  skills?: Record<SkillKey, AuditableValue>;
  initiativeBonus?: AuditableValue;
  passives?: Combatant['passives'];
  speed: Combatant['speed'];
  senses: Combatant['senses'];
  damageResistances?: DamageTrait[];
  damageImmunities?: DamageTrait[];
  damageVulnerabilities?: DamageTrait[];
  conditionImmunities?: ConditionId[];
  traits: CombatantTrait[];
  actions: CombatantAction[];
  bonusActions: CombatantAction[];
  reactions: CombatantAction[];
  reactionAbilities: ReactionId[];
  legendaryPool?: { cur: number; max: number };
  legendaryActions?: CombatantAction[];
  lairActions?: Combatant['lairActions'];
  spellcasting?: Combatant['spellcasting'];
  resources?: Combatant['resources'];

  visibility: {
    hidden: boolean;
    hpVisibility: HpVisibility;
    acVisible: boolean;
  };
  /** ONLY present for GM viewer. */
  gmNotes?: string;
}

export interface ProjectedEncounterState {
  id: string;
  name: string;
  active: boolean;
  round: number;
  /** Recomputed against the projected `order`; `-1` if the active combatant is hidden from the player. */
  turnIndex: number;
  /** `null` if the active combatant is hidden from the player. */
  activeCombatantId: string | null;
  order: InitiativeEntry[];
  combatants: Record<string, ProjectedCombatant>;
  timedEffects: EncounterTimedEffect[];
  skipDeadMonsters: boolean;
  gmNotes?: string;
}

export interface ProjectedEventLogEntry {
  id: string;
  seq: number;
  at: number;
  actorLabel: string;
  summary: string;
  warnings?: RuleWarning[];
  emittedEvents: CampaignDomainEvent[];
}

export interface StageMood {
  sceneMood: SceneMood;
  lightingTemp: LightingTemp;
  ambientHint: string | null;
  unseen: boolean;
  bloodied: boolean;
  critical: boolean;
  atZero: boolean;
  hpFraction: number;
  advantage: boolean;
  displaced: boolean;
  concentrating: boolean;
  flying: boolean;
  blessed: boolean;
  warded: boolean;
}

export interface CampaignView {
  id: string;
  name: string;
  schemaVersion: Campaign['schemaVersion'];
  system: Campaign['system'];
  createdAt: number;
  updatedAt: number;
  viewer: ViewerRole;
  settings: CampaignSettings;
  party: Record<string, Character>;
  partyStash: PartyStash;
  scenes: Record<string, Scene>;
  activeSceneId: string;
  encounter: ProjectedEncounterState | null;
  worldMemory: WorldMemory;
  chronicle: ChronicleEntry[];
  pendingPrompts: TablePrompt[];
  pendingAiActions: PendingAiAction[];
  homebrewPackId?: string;
  eventLog: ProjectedEventLogEntry[];
  undoCursor: number;
  stageMood: StageMood;
}

function collectHiddenCombatantIds(campaign: Campaign): Set<string> {
  const hidden = new Set<string>();
  if (!campaign.encounter) return hidden;
  for (const c of Object.values(campaign.encounter.combatants)) {
    if (c.visibility.hidden) {
      hidden.add(c.id);
      hidden.add(`${c.id}:lair`);
    }
  }
  return hidden;
}

function collectStrippedMemoryIds(memory: WorldMemory): Set<string> {
  const stripped = new Set<string>();
  for (const r of Object.values(memory.npcs)) if (r.visibility === 'gm') stripped.add(r.id);
  for (const r of Object.values(memory.factions)) if (r.visibility === 'gm') stripped.add(r.id);
  for (const r of Object.values(memory.locations)) if (r.visibility === 'gm') stripped.add(r.id);
  for (const r of Object.values(memory.quests)) if (r.visibility === 'gm') stripped.add(r.id);
  for (const r of Object.values(memory.recaps)) if (r.visibility === 'gm') stripped.add(r.id);
  for (const r of Object.values(memory.rulings)) if (r.visibility === 'gm') stripped.add(r.id);
  return stripped;
}

function collectStrippedZoneIds(campaign: Campaign): Set<string> {
  const stripped = new Set<string>();
  for (const scene of Object.values(campaign.scenes)) {
    if (scene.spatial.mode === 'zones') {
      for (const z of Object.values(scene.spatial.zones)) {
        if (z.visibility === 'gm') stripped.add(z.id);
      }
    }
  }
  return stripped;
}

function actorLabelOf(actor: ActionActor): string {
  switch (actor.role) {
    case 'gm':
      return actor.name ?? 'GM';
    case 'ai-gm':
      return actor.name ?? 'AI-GM';
    case 'player':
      return actor.playerName ?? actor.heroId;
    case 'system':
      return 'System';
  }
}

function projectCombatant(c: Combatant, isGm: boolean, hiddenIds: ReadonlySet<string>): ProjectedCombatant {
  const effMax = effectiveMaxHp(c);
  const showExactHp = isGm || c.kind === 'pc' || c.visibility.hpVisibility === 'exact';
  const hpView: ProjectedHp = showExactHp
    ? { mode: 'exact', cur: c.hp, max: effMax, temp: c.tempHp }
    : c.visibility.hpVisibility === 'bloodied'
      ? {
          mode: 'bloodied',
          status: c.hp <= 0 || c.deathSaves.dead ? 'down' : c.hp <= Math.floor(effMax / 2) ? 'bloodied' : 'healthy',
        }
      : {
          mode: 'hidden',
          status: c.hp <= 0 || c.deathSaves.dead ? 'down' : 'unknown',
        };

  const showAc = isGm || c.kind === 'pc' || c.visibility.acVisible;
  const showFullStats = isGm || c.kind === 'pc';
  const grappledBy = c.grappledBy && !isGm && hiddenIds.has(c.grappledBy) ? null : (c.grappledBy ?? null);

  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    side: c.side,
    size: c.size,
    ...(c.characterId ? { characterId: c.characterId } : {}),
    ...(c.statblockId ? { statblockId: c.statblockId } : {}),
    ...(c.portrait !== undefined ? { portrait: c.portrait } : {}),
    ...(isGm && c.cr !== undefined ? { cr: c.cr } : {}),

    hpView,
    usesDeathSaves: c.usesDeathSaves,
    ...(showExactHp ? { deathSaves: { ...c.deathSaves } } : {}),
    exhaustion: c.exhaustion,

    ac: showAc ? { ...c.ac, parts: c.ac.parts.map((p) => ({ ...p })) } : null,
    cover: c.cover,
    shieldHeld: c.shieldHeld,
    displaced: c.displaced,

    conditions: [...c.conditions],
    grappledBy,
    concentration: c.concentration
      ? {
          spellId: c.concentration.spellId,
          spellName: c.concentration.spellName,
          ...(c.concentration.pendingSave ? { pendingSave: { ...c.concentration.pendingSave } } : {}),
        }
      : null,
    economy: {
      actionUsed: c.economy.actionUsed,
      bonusUsed: c.economy.bonusUsed,
      reactionUsed: c.economy.reactionUsed,
      sneakAttackUsed: c.economy.sneakAttackUsed,
      movementRemaining: c.economy.movementRemaining,
      movementMax: c.economy.movementMax,
      ...(c.economy.disengagedThisTurn !== undefined ? { disengagedThisTurn: c.economy.disengagedThisTurn } : {}),
    },
    hidden: c.hidden,
    dodging: c.dodging,
    silenced: c.silenced,

    ...(showFullStats
      ? {
          abilities: { ...c.abilities },
          saves: { ...c.saves },
          skills: { ...c.skills },
          initiativeBonus: { ...c.initiativeBonus },
          passives: { ...c.passives },
          damageResistances: c.damageResistances.map((t) => ({ ...t })),
          damageImmunities: c.damageImmunities.map((t) => ({ ...t })),
          damageVulnerabilities: c.damageVulnerabilities.map((t) => ({ ...t })),
          conditionImmunities: [...c.conditionImmunities],
          resources: c.resources.map((r) => ({ ...r })),
          ...(c.spellcasting ? { spellcasting: { ...c.spellcasting } } : {}),
          ...(c.legendaryPool ? { legendaryPool: { ...c.legendaryPool } } : {}),
          ...(c.legendaryActions ? { legendaryActions: c.legendaryActions.map((a) => ({ ...a })) } : {}),
          ...(c.lairActions ? { lairActions: { ...c.lairActions } } : {}),
        }
      : {}),
    speed: { ...c.speed },
    senses: c.senses.map((s) => ({ ...s })),
    traits: showFullStats ? c.traits.map((t) => ({ ...t })) : [],
    actions: showFullStats ? c.actions.map((a) => ({ ...a })) : [],
    bonusActions: showFullStats ? c.bonusActions.map((a) => ({ ...a })) : [],
    reactions: showFullStats ? c.reactions.map((a) => ({ ...a })) : [],
    reactionAbilities: showFullStats ? [...c.reactionAbilities] : [],

    visibility: {
      hidden: c.visibility.hidden,
      hpVisibility: c.visibility.hpVisibility,
      acVisible: c.visibility.acVisible,
    },
    ...(isGm && c.gmNotes !== undefined ? { gmNotes: c.gmNotes } : {}),
  };
}

function projectPreservedZones(
  preserved: NonNullable<Extract<SpatialState, { mode: 'theater' }>['preservedZones']>,
  hiddenIds: ReadonlySet<string>,
): NonNullable<Extract<SpatialState, { mode: 'theater' }>['preservedZones']> {
  const strippedZones = new Set<string>();
  const zones: Extract<SpatialState, { mode: 'zones' }>['zones'] = {};
  for (const [zid, zone] of Object.entries(preserved.zones)) {
    if (zone.visibility === 'gm') {
      strippedZones.add(zid);
      continue;
    }
    zones[zid] = {
      id: zone.id,
      name: zone.name,
      ...(zone.description !== undefined ? { description: zone.description } : {}),
      elevation: zone.elevation,
      terrain: zone.terrain,
      light: zone.light,
      ...(zone.defaultCover !== undefined ? { defaultCover: zone.defaultCover } : {}),
      ...(zone.hazard ? { hazard: { ...zone.hazard } } : {}),
      ...(zone.pos ? { pos: { ...zone.pos } } : {}),
      visibility: zone.visibility,
    };
  }
  const edges = preserved.edges
    .filter((e) => !e.hidden && !strippedZones.has(e.fromZoneId) && !strippedZones.has(e.toZoneId))
    .map((e) => ({
      id: e.id,
      fromZoneId: e.fromZoneId,
      toZoneId: e.toZoneId,
      kind: e.kind,
      bidirectional: e.bidirectional,
      ...(e.label !== undefined ? { label: e.label } : {}),
      ...(e.dc !== undefined ? { dc: e.dc } : {}),
      ...(e.hazard ? { hazard: { ...e.hazard } } : {}),
    }));
  const combatantZones: Record<string, string> = {};
  for (const [cid, zid] of Object.entries(preserved.combatantZones)) {
    if (!hiddenIds.has(cid) && !strippedZones.has(zid)) {
      combatantZones[cid] = zid;
    }
  }
  return { zones, edges, combatantZones };
}

function projectSpatial(spatial: SpatialState, isGm: boolean, hiddenIds: ReadonlySet<string>): SpatialState {
  if (isGm) return JSON.parse(JSON.stringify(spatial)) as SpatialState;

  if (spatial.mode === 'theater') {
    const bands: Extract<SpatialState, { mode: 'theater' }>['bands'] = {};
    const positions: Extract<SpatialState, { mode: 'theater' }>['positions'] = {};
    for (const [cid, band] of Object.entries(spatial.bands)) {
      if (!hiddenIds.has(cid)) bands[cid] = band;
    }
    for (const [cid, pos] of Object.entries(spatial.positions)) {
      if (hiddenIds.has(cid)) continue;
      positions[cid] = {
        band: pos.band,
        engagedWith: pos.engagedWith.filter((id) => !hiddenIds.has(id)),
        cover: pos.cover,
        elevation: pos.elevation,
      };
    }
    return {
      mode: 'theater',
      bands,
      positions,
      ...(spatial.preservedZones ? { preservedZones: projectPreservedZones(spatial.preservedZones, hiddenIds) } : {}),
    };
  }

  if (spatial.mode === 'zones') {
    const strippedZones = new Set<string>();
    const zones: Extract<SpatialState, { mode: 'zones' }>['zones'] = {};
    for (const [zid, zone] of Object.entries(spatial.zones)) {
      if (zone.visibility === 'gm') {
        strippedZones.add(zid);
        continue;
      }
      zones[zid] = {
        id: zone.id,
        name: zone.name,
        ...(zone.description !== undefined ? { description: zone.description } : {}),
        elevation: zone.elevation,
        terrain: zone.terrain,
        light: zone.light,
        ...(zone.defaultCover !== undefined ? { defaultCover: zone.defaultCover } : {}),
        ...(zone.hazard ? { hazard: { ...zone.hazard } } : {}),
        ...(zone.pos ? { pos: { ...zone.pos } } : {}),
        visibility: zone.visibility,
      };
    }

    const edges = spatial.edges
      .filter((e) => !e.hidden && !strippedZones.has(e.fromZoneId) && !strippedZones.has(e.toZoneId))
      .map((e) => ({
        id: e.id,
        fromZoneId: e.fromZoneId,
        toZoneId: e.toZoneId,
        kind: e.kind,
        bidirectional: e.bidirectional,
        ...(e.label !== undefined ? { label: e.label } : {}),
        ...(e.dc !== undefined ? { dc: e.dc } : {}),
        ...(e.hazard ? { hazard: { ...e.hazard } } : {}),
      }));

    const placements: Extract<SpatialState, { mode: 'zones' }>['placements'] = {};
    for (const [cid, pl] of Object.entries(spatial.placements)) {
      if (hiddenIds.has(cid) || strippedZones.has(pl.zoneId)) continue;
      placements[cid] = {
        zoneId: pl.zoneId,
        engagedWith: pl.engagedWith.filter((id) => !hiddenIds.has(id)),
        cover: pl.cover,
        elevation: pl.elevation,
      };
    }
    return { mode: 'zones', zones, edges, placements };
  }

  const placements: Extract<SpatialState, { mode: 'grid' }>['placements'] = {};
  for (const [cid, pl] of Object.entries(spatial.placements)) {
    if (hiddenIds.has(cid)) continue;
    placements[cid] = {
      x: pl.x,
      y: pl.y,
      ...(pl.elevation !== undefined ? { elevation: pl.elevation } : {}),
      ...(pl.cover !== undefined ? { cover: pl.cover } : {}),
      ...(pl.engagedWith ? { engagedWith: pl.engagedWith.filter((id) => !hiddenIds.has(id)) } : {}),
    };
  }
  return {
    mode: 'grid',
    gridMeta: { ...spatial.gridMeta },
    placements,
    ...(spatial.preservedZones ? { preservedZones: projectPreservedZones(spatial.preservedZones, hiddenIds) } : {}),
  };
}

function projectWorldMemory(
  memory: WorldMemory,
  isGm: boolean,
  strippedMemoryIds: ReadonlySet<string>,
  hiddenCombatantIds: ReadonlySet<string>,
): WorldMemory {
  if (isGm) return JSON.parse(JSON.stringify(memory)) as WorldMemory;

  const npcs: Record<string, NpcRecord> = {};
  for (const [id, npc] of Object.entries(memory.npcs)) {
    if (npc.visibility === 'gm') continue;
    npcs[id] = {
      id: npc.id,
      name: npc.name,
      ...(npc.title !== undefined ? { title: npc.title } : {}),
      ...(npc.species !== undefined ? { species: npc.species } : {}),
      ...(npc.role !== undefined ? { role: npc.role } : {}),
      disposition: npc.disposition,
      mood: npc.mood,
      ...(npc.bustSeed !== undefined ? { bustSeed: npc.bustSeed } : {}),
      ...(npc.portraitUrl !== undefined ? { portraitUrl: npc.portraitUrl } : {}),
      publicBio: npc.publicBio,
      ...(npc.factionIds ? { factionIds: npc.factionIds.filter((fid) => !strippedMemoryIds.has(fid)) } : {}),
      ...(npc.locationId !== undefined
        ? { locationId: npc.locationId && !strippedMemoryIds.has(npc.locationId) ? npc.locationId : null }
        : {}),
      ...(npc.combatantId !== undefined
        ? { combatantId: npc.combatantId && !hiddenCombatantIds.has(npc.combatantId) ? npc.combatantId : null }
        : {}),
      ...(npc.tags ? { tags: [...npc.tags] } : {}),
      visibility: npc.visibility,
      updatedAt: npc.updatedAt,
    };
  }

  const factions: Record<string, FactionRecord> = {};
  for (const [id, f] of Object.entries(memory.factions)) {
    if (f.visibility === 'gm') continue;
    factions[id] = {
      id: f.id,
      name: f.name,
      summary: f.summary,
      disposition: f.disposition,
      ...(f.tags ? { tags: [...f.tags] } : {}),
      visibility: f.visibility,
      updatedAt: f.updatedAt,
    };
  }

  const locations: Record<string, LocationRecord> = {};
  for (const [id, l] of Object.entries(memory.locations)) {
    if (l.visibility === 'gm') continue;
    locations[id] = {
      id: l.id,
      name: l.name,
      ...(l.region !== undefined ? { region: l.region } : {}),
      description: l.description,
      ...(l.tags ? { tags: [...l.tags] } : {}),
      visibility: l.visibility,
      updatedAt: l.updatedAt,
    };
  }

  const quests: Record<string, QuestRecord> = {};
  for (const [id, q] of Object.entries(memory.quests)) {
    if (q.visibility === 'gm') continue;
    quests[id] = {
      id: q.id,
      title: q.title,
      status: q.status,
      summary: q.summary,
      ...(q.pinned !== undefined ? { pinned: q.pinned } : {}),
      objectives: q.objectives.filter((o) => o.visibility !== 'gm').map((o) => ({ ...o })),
      ...(q.tags ? { tags: [...q.tags] } : {}),
      visibility: q.visibility,
      updatedAt: q.updatedAt,
    };
  }

  const recaps: Record<string, SessionRecapRecord> = {};
  for (const [id, r] of Object.entries(memory.recaps)) {
    if (r.visibility === 'gm') continue;
    recaps[id] = {
      id: r.id,
      sessionNumber: r.sessionNumber,
      title: r.title,
      summary: r.summary,
      ...(r.tags ? { tags: [...r.tags] } : {}),
      visibility: r.visibility,
      createdAt: r.createdAt,
    };
  }

  const rulings: Record<string, TableRulingRecord> = {};
  for (const [id, r] of Object.entries(memory.rulings)) {
    if (r.visibility === 'gm') continue;
    rulings[id] = {
      id: r.id,
      title: r.title,
      ruling: r.ruling,
      ...(r.source !== undefined ? { source: r.source } : {}),
      ...(r.tags ? { tags: [...r.tags] } : {}),
      visibility: r.visibility,
      updatedAt: r.updatedAt,
    };
  }

  const relationships: MemoryRelationship[] = memory.relationships
    .filter(
      (rel) =>
        rel.visibility !== 'gm' &&
        !strippedMemoryIds.has(rel.fromId) &&
        !strippedMemoryIds.has(rel.toId),
    )
    .map((rel) => ({
      id: rel.id,
      fromId: rel.fromId,
      fromKind: rel.fromKind,
      toId: rel.toId,
      toKind: rel.toKind,
      label: rel.label,
      visibility: rel.visibility,
    }));

  return { npcs, factions, locations, quests, recaps, rulings, relationships };
}

function replaceAllLiteral(text: string, needle: string | undefined, replacement: string): string {
  if (!needle) return text;
  if (!text.includes(needle)) return text;
  return text.split(needle).join(replacement);
}

function stripHiddenDcText(text: string): string {
  return text.replace(/\s*vs\s+DC\s+\d+/gi, '');
}

function projectPrompt(
  prompt: TablePrompt,
  viewer: ViewerRole,
  hiddenIds: ReadonlySet<string>,
): TablePrompt | null {
  if (viewer.role === 'gm') return JSON.parse(JSON.stringify(prompt)) as TablePrompt;
  if (prompt.visibility === 'gm') return null;
  if (prompt.privateToTargets) {
    if (!viewer.heroId || !prompt.targetHeroIds.includes(viewer.heroId)) return null;
  }
  if (prompt.kind === 'concentration_save' && hiddenIds.has(prompt.combatantId)) return null;
  if (prompt.kind === 'incoming_attack' && hiddenIds.has(prompt.targetId)) return null;

  const targetHeroIds =
    prompt.privateToTargets && viewer.heroId ? [viewer.heroId] : [...prompt.targetHeroIds];

  const base = {
    id: prompt.id,
    createdAt: prompt.createdAt,
    status: prompt.status,
    visibility: prompt.visibility,
    ...(prompt.privateToTargets !== undefined ? { privateToTargets: prompt.privateToTargets } : {}),
    title: prompt.title,
    ...(prompt.description !== undefined ? { description: prompt.description } : {}),
    targetHeroIds,
    targetCombatantIds: prompt.targetCombatantIds.filter((id) => !hiddenIds.has(id)),
    eligibleReactions: prompt.eligibleReactions
      .filter((r) => !hiddenIds.has(r.combatantId))
      .map((r) => ({ ...r, warnings: r.warnings.map((w) => ({ ...w })) })),
    responses: prompt.responses.map((r) => ({ ...r })),
  };

  switch (prompt.kind) {
    case 'incoming_attack': {
      const attackerHidden = prompt.attackerId !== null && hiddenIds.has(prompt.attackerId);
      const redactAttacker = (s: string): string =>
        attackerHidden ? replaceAllLiteral(s, prompt.attackerName, 'Unseen Attacker') : s;
      const safeTitle = attackerHidden
        ? prompt.title.includes(prompt.attackerName)
          ? redactAttacker(prompt.title)
          : `Unseen Attacker's ${prompt.attackName} hits ${prompt.targetName} (${prompt.attackRoll})!`
        : prompt.title;
      const safeDescription =
        base.description !== undefined ? redactAttacker(base.description) : undefined;
      const safeReactions = base.eligibleReactions.map((r) =>
        attackerHidden
          ? {
              ...r,
              verdict: redactAttacker(r.verdict),
              summary: redactAttacker(r.summary),
              warnings: r.warnings.map((w) => ({ ...w, text: redactAttacker(w.text) })),
            }
          : r,
      );
      const safeResponses = base.responses.map((r) =>
        attackerHidden && r.verdict !== undefined ? { ...r, verdict: redactAttacker(r.verdict) } : r,
      );
      return {
        ...base,
        title: safeTitle,
        ...(safeDescription !== undefined ? { description: safeDescription } : {}),
        eligibleReactions: safeReactions,
        responses: safeResponses,
        kind: 'incoming_attack',
        attackerId: attackerHidden ? null : prompt.attackerId,
        attackerName: attackerHidden ? 'Unseen Attacker' : prompt.attackerName,
        targetId: prompt.targetId,
        targetName: prompt.targetName,
        attackName: prompt.attackName,
        attackKind: prompt.attackKind,
        attackRoll: prompt.attackRoll,
        ...(prompt.toHitBonus !== undefined ? { toHitBonus: prompt.toHitBonus } : {}),
        isCrit: prompt.isCrit,
        ...(prompt.isMagicMissile !== undefined ? { isMagicMissile: prompt.isMagicMissile } : {}),
        pendingDamage: prompt.pendingDamage,
        damageType: prompt.damageType,
        ...(prompt.isMagical !== undefined ? { isMagical: prompt.isMagical } : {}),
        ...(prompt.isSilvered !== undefined ? { isSilvered: prompt.isSilvered } : {}),
        ...(prompt.isAdamantine !== undefined ? { isAdamantine: prompt.isAdamantine } : {}),
        ...(prompt.applied !== undefined ? { applied: prompt.applied } : {}),
      };
    }
    case 'saving_throw': {
      const sourceHidden = prompt.sourceId != null && hiddenIds.has(prompt.sourceId);
      const hideDc = prompt.dcVisible === false;
      const redactSource = (s: string): string =>
        sourceHidden ? replaceAllLiteral(s, prompt.sourceName, 'Unseen Source') : s;
      const safeResponses = base.responses.map((r) => {
        if (r.verdict === undefined) return r;
        let v = redactSource(r.verdict);
        if (hideDc) v = stripHiddenDcText(v);
        return { ...r, verdict: v };
      });
      return {
        ...base,
        title: redactSource(base.title),
        ...(base.description !== undefined ? { description: redactSource(base.description) } : {}),
        responses: safeResponses,
        kind: 'saving_throw',
        ...(prompt.sourceId !== undefined ? { sourceId: sourceHidden ? null : prompt.sourceId } : {}),
        ...(prompt.sourceName !== undefined ? { sourceName: sourceHidden ? 'Unseen Source' : prompt.sourceName } : {}),
        ability: prompt.ability,
        ...(prompt.dcVisible !== false && prompt.dc !== undefined ? { dc: prompt.dc } : {}),
        ...(prompt.dcVisible !== undefined ? { dcVisible: prompt.dcVisible } : {}),
        ...(prompt.halfOnSuccess !== undefined ? { halfOnSuccess: prompt.halfOnSuccess } : {}),
        ...(prompt.damageFormula !== undefined ? { damageFormula: prompt.damageFormula } : {}),
        ...(prompt.damageType !== undefined ? { damageType: prompt.damageType } : {}),
        ...(prompt.onFailEffect !== undefined ? { onFailEffect: prompt.onFailEffect } : {}),
      };
    }
    case 'skill_check': {
      const hideDc = prompt.dcVisible === false;
      const safeResponses = hideDc
        ? base.responses.map((r) =>
            r.verdict !== undefined ? { ...r, verdict: stripHiddenDcText(r.verdict) } : r,
          )
        : base.responses;
      return {
        ...base,
        responses: safeResponses,
        kind: 'skill_check',
        ...(prompt.skill !== undefined ? { skill: prompt.skill } : {}),
        ability: prompt.ability,
        ...(prompt.dcVisible !== false && prompt.dc !== undefined ? { dc: prompt.dc } : {}),
        ...(prompt.dcVisible !== undefined ? { dcVisible: prompt.dcVisible } : {}),
        ...(prompt.stakes !== undefined ? { stakes: prompt.stakes } : {}),
      };
    }
    case 'concentration_save':
      return {
        ...base,
        kind: 'concentration_save',
        combatantId: prompt.combatantId,
        spellId: prompt.spellId,
        spellName: prompt.spellName,
        damageTaken: prompt.damageTaken,
        dc: prompt.dc,
      };
    case 'choice':
      return {
        ...base,
        kind: 'choice',
        options: prompt.options.map((o) => ({ ...o })),
        ...(prompt.allowMultiple !== undefined ? { allowMultiple: prompt.allowMultiple } : {}),
      };
  }
}

/**
 * Filters and redacts a single live `CampaignDomainEvent` for a specific viewer (shared by WS broadcast & eventLog).
 * Returns `null` when the event must NOT be sent to that viewer.
 */
export function projectDomainEventForViewer(
  event: CampaignDomainEvent,
  viewer: ViewerRole,
  campaign: Campaign,
): CampaignDomainEvent | null {
  if (viewer.role === 'gm') return JSON.parse(JSON.stringify(event)) as CampaignDomainEvent;

  if (event.visibility === 'gm') return null;

  const hiddenIds = collectHiddenCombatantIds(campaign);
  const strippedMemoryIds = collectStrippedMemoryIds(campaign.worldMemory);
  const strippedZoneIds = collectStrippedZoneIds(campaign);

  switch (event.kind) {
    case 'cinema:whisper':
      if (!viewer.heroId || !event.recipientHeroIds.includes(viewer.heroId)) return null;
      return { ...event, recipientHeroIds: [viewer.heroId] };

    case 'cinema:dialogue': {
      const copy = { ...event };
      if (copy.npcId && strippedMemoryIds.has(copy.npcId)) {
        delete copy.npcId;
      }
      return copy;
    }

    case 'cinema:scene': {
      const scene = campaign.scenes[event.sceneId];
      if (scene && scene.visibility === 'gm' && campaign.activeSceneId !== event.sceneId) return null;
      return { ...event };
    }

    case 'combat:attack': {
      if (hiddenIds.has(event.targetId)) return null;
      if (event.targetIds.length > 0 && event.targetIds.every((id) => hiddenIds.has(id))) return null;
      const attackerHidden = hiddenIds.has(event.attackerId);
      const redactAttacker = (s: string): string =>
        attackerHidden ? replaceAllLiteral(s, event.attackerName, 'Unseen Attacker') : s;
      const target = campaign.encounter?.combatants[event.targetId];
      const hideTargetAc = target !== undefined && target.kind !== 'pc' && !target.visibility.acVisible;
      const copy: CampaignDomainEvent = {
        ...event,
        attackerId: attackerHidden ? 'unseen' : event.attackerId,
        attackerName: attackerHidden ? 'Unseen Attacker' : event.attackerName,
        targetIds: event.targetIds.filter((id) => !hiddenIds.has(id)),
        reactionTriggers: event.reactionTriggers
          .filter((r) => !hiddenIds.has(r.combatantId))
          .map((r) =>
            attackerHidden
              ? {
                  ...r,
                  verdict: redactAttacker(r.verdict),
                  summary: redactAttacker(r.summary),
                  warnings: r.warnings.map((w) => ({ ...w, text: redactAttacker(w.text) })),
                }
              : { ...r, warnings: r.warnings.map((w) => ({ ...w })) },
          ),
      };
      if (hideTargetAc) {
        delete copy.targetAc;
      }
      return copy;
    }

    case 'combat:damage':
    case 'combat:heal':
      if (hiddenIds.has(event.targetId)) return null;
      return { ...event };

    case 'combat:check':
      if (hiddenIds.has(event.combatantId)) return null;
      if (event.targetId && hiddenIds.has(event.targetId)) return null;
      return { ...event };

    case 'combat:turn_advanced': {
      const activeHidden = event.activeCombatantId !== null && hiddenIds.has(event.activeCombatantId);
      return {
        kind: 'combat:turn_advanced',
        visibility: event.visibility,
        round: event.round,
        activeCombatantId: activeHidden ? null : event.activeCombatantId,
        isLairActionTurn: activeHidden ? false : event.isLairActionTurn,
        expiredEffectNames:
          event.publicExpiredEffectNames !== undefined ? [...event.publicExpiredEffectNames] : [],
        rechargeRolls: event.rechargeRolls.filter((r) => !hiddenIds.has(r.combatantId)),
        deathSaveDue: activeHidden ? false : event.deathSaveDue,
      };
    }

    case 'spatial:moved':
      if (hiddenIds.has(event.combatantId)) return null;
      if (event.toZoneId && strippedZoneIds.has(event.toZoneId)) return null;
      return {
        ...event,
        ...(event.fromZoneId && strippedZoneIds.has(event.fromZoneId) ? { fromZoneId: null } : {}),
        opportunityAttackProvokers: event.opportunityAttackProvokers.filter((id) => !hiddenIds.has(id)),
      };

    case 'prompt:pushed': {
      const prompt = campaign.pendingPrompts.find((p) => p.id === event.promptId);
      if (prompt?.visibility === 'gm') return null;
      const isPrivate = Boolean(event.privateToTargets ?? prompt?.privateToTargets);
      const targets = prompt?.targetHeroIds ?? event.targetHeroIds;
      if (isPrivate && (!viewer.heroId || !targets.includes(viewer.heroId))) return null;

      const concCombatantId =
        event.combatantId ?? (prompt?.kind === 'concentration_save' ? prompt.combatantId : undefined);
      if (event.promptKind === 'concentration_save' && concCombatantId && hiddenIds.has(concCombatantId)) {
        return null;
      }
      if (prompt?.kind === 'incoming_attack' && hiddenIds.has(prompt.targetId)) return null;

      const attackerId =
        event.attackerId !== undefined
          ? event.attackerId
          : prompt?.kind === 'incoming_attack'
            ? prompt.attackerId
            : null;
      const attackerName =
        event.attackerName ?? (prompt?.kind === 'incoming_attack' ? prompt.attackerName : undefined);
      const attackerHidden = attackerId !== null && hiddenIds.has(attackerId);

      let safeTitle = event.title;
      if (attackerHidden) {
        if (attackerName && safeTitle.includes(attackerName)) {
          safeTitle = replaceAllLiteral(safeTitle, attackerName, 'Unseen Attacker');
        } else if (prompt?.kind === 'incoming_attack') {
          safeTitle = `Unseen Attacker's ${prompt.attackName} hits ${prompt.targetName} (${prompt.attackRoll})!`;
        }
      }
      if (
        prompt?.kind === 'saving_throw' &&
        prompt.sourceId != null &&
        hiddenIds.has(prompt.sourceId) &&
        prompt.sourceName
      ) {
        safeTitle = replaceAllLiteral(safeTitle, prompt.sourceName, 'Unseen Source');
      }

      return {
        kind: 'prompt:pushed',
        visibility: event.visibility,
        promptId: event.promptId,
        promptKind: event.promptKind,
        title: safeTitle,
        targetHeroIds: isPrivate && viewer.heroId ? [viewer.heroId] : [...event.targetHeroIds],
        reactionCount: event.reactionCount,
        ...(isPrivate ? { privateToTargets: true } : {}),
        ...(event.attackerId !== undefined ? { attackerId: attackerHidden ? null : event.attackerId } : {}),
        ...(event.attackerName !== undefined
          ? { attackerName: attackerHidden ? 'Unseen Attacker' : event.attackerName }
          : {}),
        ...(event.combatantId !== undefined && !hiddenIds.has(event.combatantId)
          ? { combatantId: event.combatantId }
          : {}),
      };
    }

    case 'prompt:resolved': {
      const prompt = campaign.pendingPrompts.find((p) => p.id === event.promptId);
      if (prompt?.visibility === 'gm') return null;
      const isPrivate = Boolean(event.privateToTargets ?? prompt?.privateToTargets);
      const targets = prompt?.targetHeroIds ?? event.targetHeroIds ?? [];
      if (isPrivate && (!viewer.heroId || !targets.includes(viewer.heroId))) return null;
      if (prompt?.kind === 'concentration_save' && hiddenIds.has(prompt.combatantId)) return null;
      if (prompt?.kind === 'incoming_attack' && hiddenIds.has(prompt.targetId)) return null;

      let safeVerdict = event.verdict;
      if (prompt?.kind === 'incoming_attack' && prompt.attackerId !== null && hiddenIds.has(prompt.attackerId)) {
        safeVerdict = replaceAllLiteral(safeVerdict, prompt.attackerName, 'Unseen Attacker');
      }
      if (
        (prompt?.kind === 'saving_throw' || prompt?.kind === 'skill_check') &&
        prompt.dcVisible === false
      ) {
        safeVerdict = stripHiddenDcText(safeVerdict);
      }

      return {
        kind: 'prompt:resolved',
        visibility: event.visibility,
        promptId: event.promptId,
        responderHeroId: event.responderHeroId,
        ...(event.reactionId !== undefined ? { reactionId: event.reactionId } : {}),
        verdict: safeVerdict,
        ...(event.vfxSignature !== undefined ? { vfxSignature: event.vfxSignature } : {}),
        ...(isPrivate ? { privateToTargets: true } : {}),
        ...(isPrivate && viewer.heroId
          ? { targetHeroIds: [viewer.heroId] }
          : event.targetHeroIds !== undefined
            ? { targetHeroIds: [...event.targetHeroIds] }
            : {}),
      };
    }

    case 'loot:granted':
      return { ...event };
  }
}

/**
 * Computes viewer-safe `StageMood` flags purely from an already-projected `CampaignView`
 * (mathematically impossible to leak hidden GM secrets!).
 */
export function computeStageMood(
  view: Pick<CampaignView, 'scenes' | 'activeSceneId' | 'party' | 'encounter' | 'viewer'>,
  focusHeroId?: string,
): StageMood {
  const activeScene = view.scenes[view.activeSceneId];
  const sceneMood: SceneMood = activeScene?.mood ?? 'calm';
  const lightingTemp: LightingTemp = activeScene?.lightingTemp ?? 'warm';
  const ambientHint = activeScene?.ambientHint ?? null;

  let resolvedHeroId = focusHeroId;
  if (!resolvedHeroId) {
    if (view.viewer.role === 'player' && view.viewer.heroId) {
      resolvedHeroId = view.viewer.heroId;
    } else if (view.encounter?.activeCombatantId) {
      const activeC = view.encounter.combatants[view.encounter.activeCombatantId];
      if (activeC?.characterId) resolvedHeroId = activeC.characterId;
    }
    if (!resolvedHeroId) {
      resolvedHeroId = Object.keys(view.party)[0];
    }
  }

  const hero = resolvedHeroId ? view.party[resolvedHeroId] : undefined;
  const combatant = resolvedHeroId && view.encounter
    ? Object.values(view.encounter.combatants).find((c) => c.characterId === resolvedHeroId || c.id === resolvedHeroId)
    : undefined;

  if (!hero) {
    return {
      sceneMood,
      lightingTemp,
      ambientHint,
      unseen: false,
      bloodied: false,
      critical: false,
      atZero: false,
      hpFraction: 1,
      advantage: false,
      displaced: false,
      concentrating: false,
      flying: false,
      blessed: false,
      warded: false,
    };
  }

  const d = derive(hero);
  const effMax = Math.max(1, d.hp.effectiveMax);
  const curHp =
    combatant && combatant.hpView.mode === 'exact'
      ? combatant.hpView.cur
      : hero.vitals.hp;
  const hpFraction = Math.max(0, Math.min(1, curHp / effMax));
  const atZero = curHp <= 0;
  const critical = curHp > 0 && curHp <= Math.floor(effMax * 0.25);
  const bloodied = curHp > 0 && curHp <= Math.floor(effMax / 2);

  const unseen =
    hero.combat.selfStates.includes('hidden') ||
    hero.combat.conditions.includes('invisible') ||
    Boolean(combatant?.hidden) ||
    Boolean(combatant?.conditions.includes('invisible'));

  const displaced = d.cloak.on || Boolean(combatant?.displaced);
  const concentrating = hero.combat.concentration !== null || (combatant?.concentration !== null && combatant?.concentration !== undefined);
  const flying = hero.movement.mode === 'boots' || (combatant?.speed.fly ?? 0) > 0 && hero.movement.mode !== 'foot';

  const visibleEffects =
    view.encounter && combatant
      ? view.encounter.timedEffects.filter((e) => e.targetId === combatant.id)
      : [];
  const blessed =
    hero.combat.concentration === 'bless' ||
    combatant?.concentration?.spellId === 'bless' ||
    visibleEffects.some((e) => /bless/i.test(e.name));

  const warded =
    hero.combat.effects.some(
      (e) => e.key === 'shield-spell' || e.key === 'death-ward' || e.key === 'raven-queen-resistance',
    ) ||
    visibleEffects.some((e) => /shield|death ward|ward/i.test(e.name));

  const hasDisadvMode = hero.combat.rollMode === 'disadv';
  const hasAdvSource =
    hero.combat.rollMode === 'adv' ||
    hero.combat.rollMode === 'adv2' ||
    unseen ||
    hero.combat.selfStates.includes('steady-aim') ||
    hero.combat.targetStates.includes('target-adv') ||
    hero.combat.targetStates.includes('target-prone-near');
  const advantage = hasAdvSource && !hasDisadvMode;

  return {
    sceneMood,
    lightingTemp,
    ambientHint,
    unseen,
    bloodied,
    critical,
    atZero,
    hpFraction,
    advantage,
    displaced,
    concentrating,
    flying,
    blessed,
    warded,
  };
}

/**
 * Projects a Schema v4 `Campaign` strictly for `viewer` (`{ role: 'gm' }` or `{ role: 'player', heroId? }`).
 */
export function projectCampaignForViewer(campaign: Campaign, viewer: ViewerRole): CampaignView {
  const isGm = viewer.role === 'gm';
  const hiddenIds = collectHiddenCombatantIds(campaign);
  const strippedMemoryIds = collectStrippedMemoryIds(campaign.worldMemory);

  // 1. Scenes
  const scenes: Record<string, Scene> = {};
  for (const [sid, scene] of Object.entries(campaign.scenes)) {
    if (!isGm && scene.visibility === 'gm' && sid !== campaign.activeSceneId) continue;
    scenes[sid] = {
      id: scene.id,
      title: scene.title,
      ...(scene.subtitle !== undefined ? { subtitle: scene.subtitle } : {}),
      description: scene.description,
      mood: scene.mood,
      lightingTemp: scene.lightingTemp,
      ...(scene.ambientHint !== undefined ? { ambientHint: scene.ambientHint } : {}),
      spatial: projectSpatial(scene.spatial, isGm, hiddenIds),
      visibility: scene.visibility,
      ...(isGm && scene.gmNotes !== undefined ? { gmNotes: scene.gmNotes } : {}),
    };
  }

  // 2. Encounter
  let encounter: ProjectedEncounterState | null = null;
  if (campaign.encounter) {
    const enc = campaign.encounter;
    const combatants: Record<string, ProjectedCombatant> = {};
    for (const [cid, c] of Object.entries(enc.combatants)) {
      if (!isGm && c.visibility.hidden) continue;
      combatants[cid] = projectCombatant(c, isGm, hiddenIds);
    }

    const order = isGm
      ? enc.order.map((e) => ({ ...e }))
      : enc.order.filter((e) => !hiddenIds.has(e.combatantId)).map((e) => ({ ...e }));

    const rawActiveId = enc.order[enc.turnIndex]?.combatantId ?? null;
    const activeHidden = !isGm && rawActiveId !== null && hiddenIds.has(rawActiveId);
    const activeCombatantId = activeHidden ? null : rawActiveId;
    const turnIndex = activeCombatantId !== null ? order.findIndex((e) => e.combatantId === activeCombatantId) : -1;

    const timedEffects: EncounterTimedEffect[] = [];
    for (const eff of enc.timedEffects) {
      if (!isGm) {
        if (eff.visibility === 'gm') continue;
        if (hiddenIds.has(eff.targetId)) continue;
        const sourceHidden = eff.sourceId !== null && hiddenIds.has(eff.sourceId);
        timedEffects.push({
          ...eff,
          sourceId: sourceHidden ? null : eff.sourceId,
          ...(sourceHidden ? { sourceName: 'Unknown' } : {}),
        });
      } else {
        timedEffects.push({ ...eff });
      }
    }

    encounter = {
      id: enc.id,
      name: enc.name,
      active: enc.active,
      round: enc.round,
      turnIndex: isGm ? enc.turnIndex : turnIndex,
      activeCombatantId,
      order,
      combatants,
      timedEffects,
      skipDeadMonsters: enc.skipDeadMonsters,
      ...(isGm && enc.gmNotes !== undefined ? { gmNotes: enc.gmNotes } : {}),
    };
  }

  // 3. WorldMemory
  const worldMemory = projectWorldMemory(campaign.worldMemory, isGm, strippedMemoryIds, hiddenIds);

  // 4. Chronicle
  const chronicle: ChronicleEntry[] = [];
  for (const entry of campaign.chronicle) {
    if (!isGm) {
      if (entry.visibility === 'gm' || entry.kind === 'secret_roll') continue;
      if (entry.visibility === 'whisper') {
        if (!viewer.heroId || !entry.recipientHeroIds?.includes(viewer.heroId)) continue;
      }
      const cleanEntry: ChronicleEntry = {
        id: entry.id,
        at: entry.at,
        kind: entry.kind,
        visibility: entry.visibility,
        ...(entry.visibility === 'whisper' && viewer.heroId ? { recipientHeroIds: [viewer.heroId] } : {}),
        ...(entry.speaker !== undefined ? { speaker: entry.speaker } : {}),
        ...(entry.npcId !== undefined && !strippedMemoryIds.has(entry.npcId) ? { npcId: entry.npcId } : {}),
        ...(entry.combatantId !== undefined && !hiddenIds.has(entry.combatantId)
          ? { combatantId: entry.combatantId }
          : {}),
        ...(entry.mood !== undefined ? { mood: entry.mood } : {}),
        text: entry.text,
      };
      chronicle.push(cleanEntry);
    } else {
      chronicle.push(JSON.parse(JSON.stringify(entry)) as ChronicleEntry);
    }
  }

  // 5. Prompts
  const pendingPrompts: TablePrompt[] = [];
  for (const p of campaign.pendingPrompts) {
    const projected = projectPrompt(p, viewer, hiddenIds);
    if (projected) pendingPrompts.push(projected);
  }

  // 6. Pending AI Actions (ALWAYS [] for players!)
  const pendingAiActions: PendingAiAction[] = isGm
    ? (JSON.parse(JSON.stringify(campaign.pendingAiActions)) as PendingAiAction[])
    : [];

  // 7. Event Log (NEVER expose forwardPatches / inversePatches / command / rngDraws / GM summaries to players!)
  const eventLog: ProjectedEventLogEntry[] = [];
  const activeEvents = campaign.eventLog.slice(0, campaign.undoCursor);
  for (const ev of activeEvents) {
    if (!isGm) {
      if (ev.visibility === 'gm') continue;
      if (ev.visibility === 'whisper') {
        if (!viewer.heroId || !ev.recipientHeroIds?.includes(viewer.heroId)) continue;
      }
    }
    const projectedEvents: CampaignDomainEvent[] = [];
    for (const domEv of ev.emittedEvents) {
      const pe = projectDomainEventForViewer(domEv, viewer, campaign);
      if (pe) projectedEvents.push(pe);
    }
    eventLog.push({
      id: ev.id,
      seq: ev.seq,
      at: ev.at,
      actorLabel: actorLabelOf(ev.actor),
      summary: isGm ? ev.summary : (ev.publicSummary ?? 'Action resolved.'),
      ...(ev.warnings && ev.warnings.length > 0 ? { warnings: ev.warnings.map((w) => ({ ...w })) } : {}),
      emittedEvents: projectedEvents,
    });
  }

  const baseView = {
    id: campaign.id,
    name: campaign.name,
    schemaVersion: campaign.schemaVersion,
    system: campaign.system,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
    viewer,
    settings: { ...campaign.settings },
    party: JSON.parse(JSON.stringify(campaign.party)) as Record<string, Character>,
    partyStash: JSON.parse(JSON.stringify(campaign.partyStash)) as PartyStash,
    scenes,
    activeSceneId: campaign.activeSceneId,
    encounter,
    worldMemory,
    chronicle,
    pendingPrompts,
    pendingAiActions,
    ...(campaign.homebrewPackId !== undefined ? { homebrewPackId: campaign.homebrewPackId } : {}),
    eventLog,
    undoCursor: isGm ? campaign.undoCursor : 0,
  };

  return {
    ...baseView,
    stageMood: computeStageMood(baseView),
  };
}
