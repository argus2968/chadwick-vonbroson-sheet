/**
 * Encounter Lifecycle, Deterministic Initiative Sorting (incl. Lair at 20), Turn Advancement,
 * Legendary Actions, Lair Actions, and Recharge Rolls.
 * 100% pure ES2023 TypeScript.
 */
import type { Rng } from '../character/engine/types';
import type { ConditionId } from '../character/model/types';
import { rollCombatantD20 } from './auditable';
import {
  effectiveSpeed,
  isCloakSuppressed,
  rollRechargeDie,
} from './combatant';
import type { Combatant, CombatantKind } from './combatant';
import { pruneRemovedConditions, tickEncounterEffects } from './clock';
import type { EncounterTimedEffect } from './clock';

export interface InitiativeEntry {
  combatantId: string;
  initiative: number;
  dexMod: number;
  tieBreaker?: number;
  kind?: CombatantKind;
  isLairAction?: boolean;
  label?: string;
}

export interface CombatantTurnFlags {
  dashed?: boolean;
  aimed?: boolean;
  dodging?: boolean;
  attackedThisTurn?: boolean;
  helpedBy?: string[];
}

export interface InferredAcBounds {
  lo?: number;
  hi?: number;
  known?: boolean;
}

export interface EncounterStats {
  dealt: number;
  taken: number;
  crits: number;
  kills: string[];
  nat20Die: boolean;
  rounds: number;
}

/**
 * First-class combat tracker state persisted inside EncounterState (replacing shadow UI/referee Aux state).
 * Tracks active spell riders, per-turn movement/action flags, reveal stages, observed AC bounds,
 * per-combatant reaction availability, item/ability charges, and encounter stats.
 */
export interface CombatMark {
  seq: number;
  type: string;
  frac: number;
  crit: boolean;
}

export interface CombatTrackerState {
  /** targetId -> casterId for active Booming Blade movement-triggered thunder rider. */
  boomingTargetOf: Record<string, string>;
  /** targetId -> true when afflicted by Mind Sliver (-1d4 to next saving throw). */
  mindSliverPenalty: Record<string, boolean>;
  /** combatantId -> remaining movement feet for the current turn. */
  moveRemainingFt: Record<string, number>;
  /** combatantId -> per-turn tactical action flags (cleared on turn advance). */
  turnFlags: Record<string, CombatantTurnFlags>;
  /** combatantId -> player reveal tier (0 = unseen, 1 = suspected/pencil, 2 = seen/painted). */
  revealTier: Record<string, 0 | 1 | 2>;
  /** combatantId -> player-observed AC bounds learned from attack hits/misses. */
  inferredAc: Record<string, InferredAcBounds>;
  /** combatantId -> true when the combatant still has its reaction available this round. */
  reactionAvailable: Record<string, boolean>;
  /** combatantIds currently benefiting from Bless (+1d4 to attacks and saves). */
  blessedIds: string[];
  /** combatantId -> (itemId -> remaining uses). */
  itemUses: Record<string, Record<string, number>>;
  /** combatantId -> kill notch count in this encounter. */
  notches: Record<string, number>;
  /** combatantIds who yielded / surrendered. */
  yieldedIds: string[];
  /** B5: persisted wound marks per combatant (newest last, capped at 8). Survives reload/undo. */
  marksByCombatant?: Record<string, CombatMark[]>;
  /** B12: why a combatant left the fight (dead, fled, yielded). */
  outByCombatant?: Record<string, 'dead' | 'fled' | 'yielded'>;
  /** B7: optional mapping from encounter zoneId -> Place standing line id. */
  zoneStands?: Record<string, string>;
  /** Encounter-wide telemetry summary for victory/defeat cards. */
  stats: EncounterStats;
}

export function createEmptyCombatTracker(round = 1): CombatTrackerState {
  return {
    boomingTargetOf: {},
    mindSliverPenalty: {},
    moveRemainingFt: {},
    turnFlags: {},
    revealTier: {},
    inferredAc: {},
    reactionAvailable: {},
    blessedIds: [],
    itemUses: {},
    notches: {},
    yieldedIds: [],
    marksByCombatant: {},
    outByCombatant: {},
    zoneStands: {},
    stats: { dealt: 0, taken: 0, crits: 0, kills: [], nat20Die: false, rounds: round },
  };
}

export interface EncounterState {
  id: string;
  name: string;
  active: boolean;
  round: number;
  turnIndex: number;
  order: InitiativeEntry[];
  combatants: Record<string, Combatant>;
  timedEffects: EncounterTimedEffect[];
  skipDeadMonsters: boolean;
  gmNotes?: string;
  tracker?: CombatTrackerState;
}

export interface RechargeRollResult {
  combatantId: string;
  actionId: string;
  actionName: string;
  roll: number;
  needed: number;
  recharged: boolean;
}

export interface AdvanceTurnOutcome {
  encounter: EncounterState;
  previousCombatantId: string | null;
  activeCombatantId: string | null;
  roundWrapped: boolean;
  isLairActionTurn: boolean;
  expiredEffects: EncounterTimedEffect[];
  removedConditions: Array<{ combatantId: string; condition: ConditionId }>;
  rechargeRolls: RechargeRollResult[];
  deathSaveDue: boolean;
  skippedDeadIds: string[];
}

/**
 * Deterministic 6-level initiative comparator:
 * 1. Highest initiative total first
 * 2. Lair Action loses ties (MM p. 11)
 * 3. Higher DEX modifier first
 * 4. Higher explicit tieBreaker first
 * 5. PCs before non-PCs
 * 6. Deterministic lexical `combatantId`
 */
export function sortInitiativeEntries(entries: readonly InitiativeEntry[]): InitiativeEntry[] {
  return [...entries].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    const aLair = a.isLairAction === true;
    const bLair = b.isLairAction === true;
    if (aLair !== bLair) return aLair ? 1 : -1;
    if (b.dexMod !== a.dexMod) return b.dexMod - a.dexMod;
    const tbDiff = (b.tieBreaker ?? 0) - (a.tieBreaker ?? 0);
    if (tbDiff !== 0) return tbDiff;
    const aPc = a.kind === 'pc' ? 0 : 1;
    const bPc = b.kind === 'pc' ? 0 : 1;
    if (aPc !== bPc) return aPc - bPc;
    return a.combatantId.localeCompare(b.combatantId);
  });
}

export function createEncounter(opts: {
  id: string;
  name: string;
  combatants?: readonly Combatant[];
  skipDeadMonsters?: boolean;
  gmNotes?: string;
}): EncounterState {
  const combatants: Record<string, Combatant> = {};
  for (const c of opts.combatants ?? []) {
    combatants[c.id] = c;
  }
  return {
    id: opts.id,
    name: opts.name,
    active: true,
    round: 1,
    turnIndex: 0,
    order: [],
    combatants,
    timedEffects: [],
    skipDeadMonsters: opts.skipDeadMonsters ?? true,
    ...(opts.gmNotes !== undefined ? { gmNotes: opts.gmNotes } : {}),
  };
}

export function addCombatantToEncounter(
  encounter: EncounterState,
  combatant: Combatant,
  opts?: { initiative?: number; rng?: Rng; addLairEntry?: boolean },
): EncounterState {
  const activeBefore = encounter.order[encounter.turnIndex]?.combatantId ?? null;
  const nextCombatants = { ...encounter.combatants, [combatant.id]: combatant };
  let nextOrder = encounter.order.filter((e) => e.combatantId !== combatant.id);

  if (opts?.initiative !== undefined || opts?.rng) {
    const roll =
      opts.initiative !== undefined
        ? opts.initiative
        : rollCombatantD20(
            combatant.initiativeBonus.total,
            combatant.initiativeAdvantage ? 'advantage' : 'normal',
            opts.rng!,
          ).total;
    nextOrder.push({
      combatantId: combatant.id,
      initiative: roll,
      dexMod: combatant.abilities.DEX.mod,
      kind: combatant.kind,
    });
    if (opts?.addLairEntry !== false && combatant.lairActions && combatant.lairActions.actions.length > 0) {
      nextOrder.push({
        combatantId: `${combatant.id}:lair`,
        initiative: combatant.lairActions.initiative,
        dexMod: -99,
        isLairAction: true,
        label: `${combatant.name} (Lair Action)`,
      });
    }
    nextOrder = sortInitiativeEntries(nextOrder);
  }

  let nextTurnIndex = 0;
  if (nextOrder.length > 0) {
    if (activeBefore) {
      const idx = nextOrder.findIndex((e) => e.combatantId === activeBefore);
      nextTurnIndex = idx >= 0 ? idx : Math.min(encounter.turnIndex, nextOrder.length - 1);
    } else {
      nextTurnIndex = Math.min(encounter.turnIndex, nextOrder.length - 1);
    }
  }

  return {
    ...encounter,
    combatants: nextCombatants,
    order: nextOrder,
    turnIndex: nextTurnIndex,
  };
}

export function removeCombatantFromEncounter(encounter: EncounterState, combatantId: string): EncounterState {
  if (!Object.hasOwn(encounter.combatants, combatantId)) return encounter;
  const nextCombatants = { ...encounter.combatants };
  delete nextCombatants[combatantId];

  const activeBefore = encounter.order[encounter.turnIndex]?.combatantId ?? null;
  const nextOrder = encounter.order.filter(
    (e) => e.combatantId !== combatantId && e.combatantId !== `${combatantId}:lair`,
  );
  const removedEffects: EncounterTimedEffect[] = [];
  const nextTimedEffects: EncounterTimedEffect[] = [];
  for (const e of encounter.timedEffects) {
    if (e.targetId === combatantId || e.sourceId === combatantId) {
      removedEffects.push(e);
    } else {
      nextTimedEffects.push(e);
    }
  }
  const { combatants: cleanedCombatants } = pruneRemovedConditions(
    nextCombatants,
    nextTimedEffects,
    removedEffects,
  );

  let nextTurnIndex = 0;
  if (nextOrder.length > 0) {
    if (activeBefore && activeBefore !== combatantId && activeBefore !== `${combatantId}:lair`) {
      const idx = nextOrder.findIndex((e) => e.combatantId === activeBefore);
      nextTurnIndex = idx >= 0 ? idx : Math.min(encounter.turnIndex, nextOrder.length - 1);
    } else {
      nextTurnIndex = encounter.turnIndex % nextOrder.length;
    }
  }

  return {
    ...encounter,
    combatants: cleanedCombatants,
    order: nextOrder,
    timedEffects: nextTimedEffects,
    turnIndex: nextTurnIndex,
  };
}

/** Rolls initiative for all (or unrolled) combatants, adds Lair Action slots (init 20), and sorts deterministically. */
export function rollEncounterInitiative(
  encounter: EncounterState,
  rng: Rng,
  opts?: { overrides?: Record<string, number>; rerollAll?: boolean },
): { encounter: EncounterState; rolls: Record<string, { d20s: number[]; bonus: number; total: number }> } {
  const rolls: Record<string, { d20s: number[]; bonus: number; total: number }> = {};
  const existingById = new Map<string, InitiativeEntry>();
  if (!opts?.rerollAll) {
    for (const e of encounter.order) existingById.set(e.combatantId, e);
  }

  const entries: InitiativeEntry[] = [];
  for (const c of Object.values(encounter.combatants)) {
    const override = opts?.overrides?.[c.id];
    const existing = existingById.get(c.id);
    if (override !== undefined) {
      entries.push({
        combatantId: c.id,
        initiative: override,
        dexMod: c.abilities.DEX.mod,
        kind: c.kind,
      });
      rolls[c.id] = { d20s: [], bonus: c.initiativeBonus.total, total: override };
    } else if (existing) {
      entries.push(existing);
    } else {
      const res = rollCombatantD20(
        c.initiativeBonus.total,
        c.initiativeAdvantage ? 'advantage' : 'normal',
        rng,
      );
      entries.push({
        combatantId: c.id,
        initiative: res.total,
        dexMod: c.abilities.DEX.mod,
        kind: c.kind,
      });
      rolls[c.id] = { d20s: res.rolls, bonus: c.initiativeBonus.total, total: res.total };
    }

    if (c.lairActions && c.lairActions.actions.length > 0) {
      entries.push({
        combatantId: `${c.id}:lair`,
        initiative: c.lairActions.initiative,
        dexMod: -99,
        isLairAction: true,
        label: `${c.name} (Lair Action)`,
      });
    }
  }

  const sorted = sortInitiativeEntries(entries);
  return {
    encounter: {
      ...encounter,
      order: sorted,
      round: Math.max(1, encounter.round),
      turnIndex: 0,
    },
    rolls,
  };
}

export function setCombatantInitiative(
  encounter: EncounterState,
  combatantId: string,
  initiative: number,
  tieBreaker?: number,
): EncounterState {
  const combatant = encounter.combatants[combatantId];
  if (!combatant) return encounter;

  const activeBefore = encounter.order[encounter.turnIndex]?.combatantId ?? null;
  const filtered = encounter.order.filter((e) => e.combatantId !== combatantId);
  filtered.push({
    combatantId,
    initiative,
    dexMod: combatant.abilities.DEX.mod,
    ...(tieBreaker !== undefined ? { tieBreaker } : {}),
    kind: combatant.kind,
  });
  const sorted = sortInitiativeEntries(filtered);
  const nextIdx = activeBefore ? Math.max(0, sorted.findIndex((e) => e.combatantId === activeBefore)) : 0;

  return {
    ...encounter,
    order: sorted,
    turnIndex: nextIdx,
  };
}

/**
 * Advances the encounter by one turn:
 * 1. Fires `end_of_turn` clock ticks for outgoing combatant and clears `'surprised'` (PHB p. 189).
 * 2. Advances `turnIndex` (wrapping `round += 1`).
 * 3. Safely ticks start/end clocks even across skipped dead monster slots (with infinite-loop guard).
 * 4. Resets economy, legendary pool, Cloak of Displacement, rolls Recharge `d6` via `rng`, fires `start_of_turn` ticks.
 */
export function advanceEncounterTurn(encounter: EncounterState, rng: Rng): AdvanceTurnOutcome {
  if (encounter.order.length === 0) {
    return {
      encounter,
      previousCombatantId: null,
      activeCombatantId: null,
      roundWrapped: false,
      isLairActionTurn: false,
      expiredEffects: [],
      removedConditions: [],
      rechargeRolls: [],
      deathSaveDue: false,
      skippedDeadIds: [],
    };
  }

  let state: EncounterState = {
    ...encounter,
    combatants: { ...encounter.combatants },
    timedEffects: [...encounter.timedEffects],
  };

  const expiredEffects: EncounterTimedEffect[] = [];
  const removedConditions: Array<{ combatantId: string; condition: ConditionId }> = [];
  const rechargeRolls: RechargeRollResult[] = [];
  const skippedDeadIds: string[] = [];

  // 1. Outgoing combatant end-of-turn
  const prevEntry = state.order[state.turnIndex];
  const previousCombatantId = prevEntry?.combatantId ?? null;
  if (prevEntry && !prevEntry.isLairAction) {
    const endTick = tickEncounterEffects(state, 'end_of_turn', prevEntry.combatantId, state.round, state.turnIndex);
    state = endTick.encounter;
    expiredEffects.push(...endTick.expiredEffects);
    removedConditions.push(...endTick.removedConditions);

    // PHB p. 189: Surprised ends at the end of the creature's first turn
    const outgoing = state.combatants[prevEntry.combatantId];
    if (outgoing && outgoing.conditions.includes('surprised')) {
      state = {
        ...state,
        combatants: {
          ...state.combatants,
          [outgoing.id]: {
            ...outgoing,
            conditions: outgoing.conditions.filter((c) => c !== 'surprised'),
          },
        },
      };
    }
  }

  // 2. Advance turn index with infinite-loop guard for all-dead encounters
  let roundWrapped = false;
  let nextTurnIndex = state.turnIndex;
  let nextRound = state.round;
  let activeEntry: InitiativeEntry | undefined;

  for (let step = 0; step < state.order.length; step++) {
    nextTurnIndex = (nextTurnIndex + 1) % state.order.length;
    if (nextTurnIndex === 0) {
      nextRound += 1;
      roundWrapped = true;
    }
    state = { ...state, round: nextRound, turnIndex: nextTurnIndex };

    const candidate = state.order[nextTurnIndex];
    if (!candidate) break;

    if (candidate.isLairAction) {
      // Check if owning creature is dead -> skip lair action if dead
      const ownerId = candidate.combatantId.replace(/:lair$/, '');
      const owner = state.combatants[ownerId];
      if (owner && owner.deathSaves.dead && state.skipDeadMonsters) {
        skippedDeadIds.push(candidate.combatantId);
        continue;
      }
      activeEntry = candidate;
      break;
    }

    const combatant = state.combatants[candidate.combatantId];
    if (combatant && state.skipDeadMonsters && !combatant.usesDeathSaves && combatant.deathSaves.dead) {
      // Dead-source clock safety: STILL tick start & end effects sourced by dead combatant!
      skippedDeadIds.push(combatant.id);
      const deadStart = tickEncounterEffects(state, 'start_of_turn', combatant.id, nextRound, nextTurnIndex);
      state = deadStart.encounter;
      expiredEffects.push(...deadStart.expiredEffects);
      removedConditions.push(...deadStart.removedConditions);

      const deadEnd = tickEncounterEffects(state, 'end_of_turn', combatant.id, nextRound, nextTurnIndex);
      state = deadEnd.encounter;
      expiredEffects.push(...deadEnd.expiredEffects);
      removedConditions.push(...deadEnd.removedConditions);
      continue;
    }

    activeEntry = candidate;
    break;
  }

  if (!activeEntry) {
    return {
      encounter: state,
      previousCombatantId,
      activeCombatantId: state.order[state.turnIndex]?.combatantId ?? null,
      roundWrapped,
      isLairActionTurn: false,
      expiredEffects,
      removedConditions,
      rechargeRolls,
      deathSaveDue: false,
      skippedDeadIds,
    };
  }

  // 3. Lair Action turn
  if (activeEntry.isLairAction) {
    return {
      encounter: state,
      previousCombatantId,
      activeCombatantId: activeEntry.combatantId,
      roundWrapped,
      isLairActionTurn: true,
      expiredEffects,
      removedConditions,
      rechargeRolls,
      deathSaveDue: false,
      skippedDeadIds,
    };
  }

  // 4. Normal combatant start-of-turn resets, Recharge rolls, & start-of-turn ticks
  const incoming = state.combatants[activeEntry.combatantId];
  let deathSaveDue = false;

  if (incoming) {
    const startTick = tickEncounterEffects(state, 'start_of_turn', incoming.id, state.round, state.turnIndex);
    state = startTick.encounter;
    expiredEffects.push(...startTick.expiredEffects);
    removedConditions.push(...startTick.removedConditions);

    const refreshed = state.combatants[incoming.id] ?? incoming;
    const spd = effectiveSpeed(refreshed);

    // Deterministic Recharge d6 rolls for unready actions
    const updatedActions = refreshed.actions.map((act) => {
      if (!act.recharge || act.recharge.ready) return act;
      const res = rollRechargeDie(rng, act.recharge.min);
      rechargeRolls.push({
        combatantId: refreshed.id,
        actionId: act.id,
        actionName: act.name,
        roll: res.roll,
        needed: act.recharge.min,
        recharged: res.recharged,
      });
      return res.recharged ? { ...act, recharge: { ...act.recharge, ready: true } } : act;
    });

    const nextIncoming: Combatant = {
      ...refreshed,
      dodging: false,
      economy: {
        actionUsed: false,
        bonusUsed: false,
        reactionUsed: false,
        sneakAttackUsed: false,
        movementRemaining: spd.walk,
        movementMax: spd.walk,
        disengagedThisTurn: false,
        attackedTargetIdsThisTurn: [],
      },
      displaced: refreshed.hasCloakOfDisplacement ? !isCloakSuppressed(refreshed) : refreshed.displaced,
      ...(refreshed.legendaryPool
        ? { legendaryPool: { cur: refreshed.legendaryPool.max, max: refreshed.legendaryPool.max } }
        : {}),
      actions: updatedActions,
    };

    deathSaveDue =
      nextIncoming.usesDeathSaves &&
      nextIncoming.hp === 0 &&
      !nextIncoming.deathSaves.stable &&
      !nextIncoming.deathSaves.dead;

    state = {
      ...state,
      combatants: {
        ...state.combatants,
        [nextIncoming.id]: nextIncoming,
      },
    };
  }

  return {
    encounter: state,
    previousCombatantId,
    activeCombatantId: activeEntry.combatantId,
    roundWrapped,
    isLairActionTurn: false,
    expiredEffects,
    removedConditions,
    rechargeRolls,
    deathSaveDue,
    skippedDeadIds,
  };
}

export function spendLegendaryAction(
  encounter: EncounterState,
  combatantId: string,
  actionId: string,
  opts?: { allowOverride?: boolean },
): { ok: boolean; encounter: EncounterState; cost: number; error?: string } {
  const c = encounter.combatants[combatantId];
  if (!c || !c.legendaryPool) {
    return { ok: false, encounter, cost: 0, error: 'Combatant has no legendary action pool.' };
  }
  const act = c.legendaryActions?.find((a) => a.id === actionId);
  const cost = Math.max(1, act?.legendaryCost ?? 1);
  if (c.legendaryPool.cur < cost && !opts?.allowOverride) {
    return {
      ok: false,
      encounter,
      cost,
      error: `${c.name} only has ${c.legendaryPool.cur}/${c.legendaryPool.max} legendary actions remaining (needs ${cost}).`,
    };
  }
  const nextCur = Math.max(0, c.legendaryPool.cur - cost);
  return {
    ok: true,
    cost,
    encounter: {
      ...encounter,
      combatants: {
        ...encounter.combatants,
        [c.id]: {
          ...c,
          legendaryPool: { ...c.legendaryPool, cur: nextCur },
        },
      },
    },
  };
}

export function triggerLairAction(
  encounter: EncounterState,
  combatantId: string,
  actionId: string,
): { ok: boolean; encounter: EncounterState; actionName?: string; error?: string } {
  const c = encounter.combatants[combatantId];
  if (!c || !c.lairActions) {
    return { ok: false, encounter, error: 'Combatant has no lair actions.' };
  }
  const act = c.lairActions.actions.find((a) => a.id === actionId);
  if (!act) {
    return { ok: false, encounter, error: `Lair action "${actionId}" not found on ${c.name}.` };
  }
  return {
    ok: true,
    actionName: act.name,
    encounter: {
      ...encounter,
      combatants: {
        ...encounter.combatants,
        [c.id]: {
          ...c,
          lairActions: {
            ...c.lairActions,
            lastUsedActionId: act.id,
          },
        },
      },
    },
  };
}
