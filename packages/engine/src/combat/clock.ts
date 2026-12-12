/**
 * Real 5e Turn & Duration Clock (`EffectExpiryTrigger`, `EncounterTimedEffect`).
 * Supports all 6 expiry triggers, off-by-one-free same-turn end guard, ref-counted condition cleanup,
 * dead-source clock ticking, and `breakConcentration`.
 * 100% pure ES2023 TypeScript.
 */
import type { ConditionId, DamageType } from '../character/model/types';
import type { Combatant, DamageTrait } from './combatant';

export type EffectExpiryTrigger =
  | 'start_of_source_turn'
  | 'end_of_source_turn'
  | 'start_of_target_turn'
  | 'end_of_target_turn'
  | 'concentration'
  | 'manual';

export interface EncounterTimedEffect {
  id: string;
  name: string;
  sourceId: string | null;
  sourceName?: string;
  targetId: string;
  visibility?: 'party' | 'gm';
  condition?: ConditionId;
  acBonus?: number;
  resistance?: DamageType | 'all';
  concentration?: boolean;
  expiryTrigger: EffectExpiryTrigger;
  remainingRounds?: number;
  appliedRound: number;
  appliedTurnIndex: number;
  tooltipId?: string;
  note?: string;
}

export interface EncounterClockHost {
  round: number;
  turnIndex: number;
  combatants: Record<string, Combatant>;
  timedEffects: EncounterTimedEffect[];
}

export interface ClockTickResult<T extends EncounterClockHost> {
  encounter: T;
  expiredEffects: EncounterTimedEffect[];
  removedConditions: Array<{ combatantId: string; condition: ConditionId }>;
}

/**
 * Removes `condition` from `target` ONLY IF no other remaining `EncounterTimedEffect`
 * on `target` still grants that same `condition` (ref-counted cleanup).
 */
export function pruneRemovedConditions(
  combatants: Record<string, Combatant>,
  remainingEffects: readonly EncounterTimedEffect[],
  expiredEffects: readonly EncounterTimedEffect[],
): { combatants: Record<string, Combatant>; removedConditions: Array<{ combatantId: string; condition: ConditionId }> } {
  const removedConditions: Array<{ combatantId: string; condition: ConditionId }> = [];
  let nextCombatants = combatants;

  for (const eff of expiredEffects) {
    if (!eff.condition) continue;
    const target = nextCombatants[eff.targetId];
    if (!target) continue;
    if (!target.conditions.includes(eff.condition)) continue;

    const stillHeld = remainingEffects.some(
      (other) => other.targetId === eff.targetId && other.condition === eff.condition,
    );
    if (stillHeld) continue;

    if (nextCombatants === combatants) {
      nextCombatants = { ...combatants };
    }
    nextCombatants[eff.targetId] = {
      ...target,
      conditions: target.conditions.filter((c) => c !== eff.condition),
      ...(eff.condition === 'grappled' ? { grappledBy: null } : {}),
    };
    removedConditions.push({ combatantId: eff.targetId, condition: eff.condition });
  }

  return { combatants: nextCombatants, removedConditions };
}

/**
 * Adds a timed effect to an encounter and applies its `condition` (if any and target not immune).
 */
export function addEncounterTimedEffect<T extends EncounterClockHost>(
  encounter: T,
  effect: EncounterTimedEffect,
): { encounter: T; conditionBlockedByImmunity: boolean } {
  const nextEffects = [...encounter.timedEffects.filter((e) => e.id !== effect.id), effect];
  let nextCombatants = encounter.combatants;
  let conditionBlockedByImmunity = false;

  if (effect.condition) {
    const target = encounter.combatants[effect.targetId];
    if (target) {
      if (target.conditionImmunities.includes(effect.condition)) {
        conditionBlockedByImmunity = true;
      } else if (!target.conditions.includes(effect.condition)) {
        nextCombatants = {
          ...encounter.combatants,
          [target.id]: {
            ...target,
            conditions: [...target.conditions, effect.condition],
          },
        };
      }
    }
  }

  return {
    encounter: {
      ...encounter,
      combatants: nextCombatants,
      timedEffects: nextEffects,
    },
    conditionBlockedByImmunity,
  };
}

/** Removes a single timed effect by ID with ref-counted condition cleanup. */
export function removeEncounterTimedEffect<T extends EncounterClockHost>(
  encounter: T,
  effectId: string,
): { encounter: T; removed: EncounterTimedEffect | null } {
  const removed = encounter.timedEffects.find((e) => e.id === effectId) ?? null;
  if (!removed) return { encounter, removed: null };
  const remaining = encounter.timedEffects.filter((e) => e.id !== effectId);
  const { combatants } = pruneRemovedConditions(encounter.combatants, remaining, [removed]);
  return {
    encounter: {
      ...encounter,
      combatants,
      timedEffects: remaining,
    },
    removed,
  };
}

/**
 * Ticks timed effects on `start_of_turn` or `end_of_turn` for `combatantId` at `(round, turnIndex)`.
 * Enforces the off-by-one-free Same-Turn End Guard:
 * - On `end_of_turn`: an effect applied on THIS exact `(round, turnIndex)` with `remainingRounds >= 1`
 *   does NOT decrement until the next matching turn end (e.g., Stunning Strike "until the end of your next turn").
 * - Passing `remainingRounds: 0` explicitly means "expires at the end of THIS current turn".
 */
export function tickEncounterEffects<T extends EncounterClockHost>(
  encounter: T,
  phase: 'start_of_turn' | 'end_of_turn',
  combatantId: string,
  round: number = encounter.round,
  turnIndex: number = encounter.turnIndex,
): ClockTickResult<T> {
  const remaining: EncounterTimedEffect[] = [];
  const expired: EncounterTimedEffect[] = [];

  for (const eff of encounter.timedEffects) {
    const matches =
      phase === 'start_of_turn'
        ? (eff.expiryTrigger === 'start_of_source_turn' && eff.sourceId === combatantId) ||
          (eff.expiryTrigger === 'start_of_target_turn' && eff.targetId === combatantId)
        : (eff.expiryTrigger === 'end_of_source_turn' && eff.sourceId === combatantId) ||
          (eff.expiryTrigger === 'end_of_target_turn' && eff.targetId === combatantId);

    if (!matches || eff.remainingRounds === undefined) {
      remaining.push(eff);
      continue;
    }

    // Same-turn end guard: prevents "until the end of your next turn" effects applied on this turn
    // from expiring immediately when this same turn ends. `remainingRounds === 0` bypasses the guard.
    if (
      phase === 'end_of_turn' &&
      eff.appliedRound === round &&
      eff.appliedTurnIndex === turnIndex &&
      eff.remainingRounds >= 1
    ) {
      remaining.push(eff);
      continue;
    }

    const nextRounds = eff.remainingRounds - 1;
    if (nextRounds <= 0) {
      expired.push(eff);
    } else {
      remaining.push({ ...eff, remainingRounds: nextRounds });
    }
  }

  if (expired.length === 0 && remaining.every((e, i) => e === encounter.timedEffects[i])) {
    return { encounter, expiredEffects: [], removedConditions: [] };
  }

  const { combatants, removedConditions } = pruneRemovedConditions(encounter.combatants, remaining, expired);
  return {
    encounter: {
      ...encounter,
      combatants,
      timedEffects: remaining,
    },
    expiredEffects: expired,
    removedConditions,
  };
}

/**
 * Breaks concentration for `sourceId`: clears `source.concentration = null`, removes all
 * concentration-linked timed effects sourced by `sourceId`, and cleans up ref-counted conditions.
 */
export function breakConcentration<T extends EncounterClockHost>(
  encounter: T,
  sourceId: string,
): {
  encounter: T;
  droppedSpell: string | null;
  expiredEffects: EncounterTimedEffect[];
  removedConditions: Array<{ combatantId: string; condition: ConditionId }>;
} {
  const source = encounter.combatants[sourceId];
  const droppedSpell = source?.concentration?.spellName ?? null;

  const expiredEffects: EncounterTimedEffect[] = [];
  const remaining: EncounterTimedEffect[] = [];
  for (const eff of encounter.timedEffects) {
    if (eff.sourceId === sourceId && (eff.concentration === true || eff.expiryTrigger === 'concentration')) {
      expiredEffects.push(eff);
    } else {
      remaining.push(eff);
    }
  }

  let combatants = encounter.combatants;
  if (source && source.concentration !== null) {
    combatants = {
      ...combatants,
      [sourceId]: {
        ...source,
        concentration: null,
      },
    };
  }

  const pruned = pruneRemovedConditions(combatants, remaining, expiredEffects);
  return {
    encounter: {
      ...encounter,
      combatants: pruned.combatants,
      timedEffects: remaining,
    },
    droppedSpell,
    expiredEffects,
    removedConditions: pruned.removedConditions,
  };
}

/** Returns total active AC bonus from encounter timed effects targeting `combatantId`. */
export function activeEffectAcBonus(
  timedEffects: readonly EncounterTimedEffect[],
  combatantId: string,
): Array<{ label: string; value: number; sourceId?: string; tooltipId?: string }> {
  const out: Array<{ label: string; value: number; sourceId?: string; tooltipId?: string }> = [];
  for (const eff of timedEffects) {
    if (eff.targetId === combatantId && eff.acBonus && eff.acBonus !== 0) {
      out.push({
        label: eff.name,
        value: eff.acBonus,
        ...(eff.sourceId ? { sourceId: eff.sourceId } : {}),
        ...(eff.tooltipId ? { tooltipId: eff.tooltipId } : {}),
      });
    }
  }
  return out;
}

/** Returns temporary damage resistances granted by active encounter timed effects targeting `combatantId`. */
export function activeEffectResistances(
  timedEffects: readonly EncounterTimedEffect[],
  combatantId: string,
): DamageTrait[] {
  const out: DamageTrait[] = [];
  for (const eff of timedEffects) {
    if (eff.targetId === combatantId && eff.resistance) {
      out.push({
        type: eff.resistance,
        ...(eff.sourceId ? { sourceId: eff.sourceId } : {}),
        label: eff.name,
      });
    }
  }
  return out;
}
