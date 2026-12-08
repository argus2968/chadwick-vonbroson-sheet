/**
 * Types of the roll stage that are not part of the engine contract (src/engine/types.ts):
 * rolls that are neither a d20 roll nor an attack's damage, and helpers to tell results apart.
 */
import type { HitDieSize } from '../../model/types';
import type { DamageResult, FollowUpKey, RollResult, RollTone } from '../types';

/** One group of dice as it was thrown. */
export interface RolledGroup {
  label: string;
  sides: number;
  rolls: number[];
  total: number;
}

/**
 * A roll that is not a d20 test and not an attack's damage: a follow-up to a damage roll, a hit
 * die. It carries the same four texts as every other roll (title, total, breakdown, tag), so it
 * can go through `rollReceipt` and the dock the same way. Later stages build their own healing
 * and consumable rolls in this shape.
 */
export interface SimpleRoll {
  kind: 'follow-up' | 'hit-die' | 'healing' | 'dice';
  title: string;
  total: number;
  /** Breakdown text without markup. */
  detail: string;
  tag: string;
  tone: RollTone;
  rolls: RolledGroup[];
}

export interface FollowUpRoll extends SimpleRoll {
  kind: 'follow-up';
  followUp: FollowUpKey;
  flat: number;
}

export interface HitDieRoll extends SimpleRoll {
  kind: 'hit-die';
  die: HitDieSize;
  /** Hit points regained before the cap at maximum (the total the dock shows). */
  heal: number;
  /** Effective maximum hit points when the die was rolled. */
  effectiveMaxHp: number;
  /** Hit points after the roll, capped. */
  hpAfter: number;
  /** Dice of this size left afterwards. */
  left: number;
}

/** Anything the roll stage produces. */
export type RollOutcome = RollResult | DamageResult | SimpleRoll;

export function isSimpleRoll(o: RollOutcome): o is SimpleRoll {
  return 'kind' in o;
}

export function isD20Result(o: RollOutcome): o is RollResult {
  return !('kind' in o) && 'd20s' in o;
}

export function isDamageResult(o: RollOutcome): o is DamageResult {
  return !('kind' in o) && !('d20s' in o);
}
