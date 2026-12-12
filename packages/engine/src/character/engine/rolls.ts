/**
 * Rolling: the RollEngine part of the engine contract (src/engine/types.ts), on top of derive,
 * evaluateRoll and the dice primitives. A port of the old sheet's roll dock and dice engine
 * (legacy/index.html 2483-2687) and of the roll buttons among its handlers (4249-4516).
 *
 * How a roll goes:
 *   1. plan    planRoll(character, context) / planDamage(character, attackId, { afterRoll })
 *              read the Character and decide everything; nothing is rolled or changed.
 *   2. roll    rollD20(plan, rng) / rollDamage(plan, rng) / applyLucky / applyFavored /
 *              rollFollowUp / rollHitDie / rollQuickDie take their dice from `rng` (the command context's
 *              ctx.rng) and return the result with its texts: title, total, tag, breakdown.
 *   3. commit  applyRoll(draft, result) / applyDamageRoll / applyHitDie / applyOutcome make the
 *              state changes the result lists (economy marks, Hidden, Inspiration, charges, pips).
 *              The rules commands wrap these with defineCommand.
 *   4. tell    rollReceipt(character, result) is the "[ROLL] ..." line, stateSnapshot(character)
 *              the "[STATE] ..." line (src/engine/receipts.ts).
 *
 * Every function is pure except the four `apply*`, which mutate the draft they are given.
 * Rule choices that differ from strict 2014 rules come from src/engine/rulings.ts; every
 * function that reads one takes the rulings as its last, optional argument.
 */
import { rollReceipt, stateSnapshot } from './receipts';
import { evaluateRoll } from './rollmods';
import { applyFavored, applyLucky, rollD20 } from './rolls/d20';
import { planDamage, rollDamage } from './rolls/damage';
import { planRoll } from './rolls/plan';
import type { RollEngine } from './types';

export { planRoll } from './rolls/plan';
export type { PlanRollOptions } from './rolls/plan';
export { applyFavored, applyLucky, rollD20 } from './rolls/d20';
export { followUpLabel, planDamage, rollDamage, rollFollowUp } from './rolls/damage';
export type { PlanDamageOptions } from './rolls/damage';
export { rollHitDie } from './rolls/hitdice';
export type { HitDieOptions } from './rolls/hitdice';
export { PAD_DICE, PAD_HEALING, rollAttackRider, rollPadHealing, rollQuickDie } from './rolls/pad';
export type { PadHealing } from './rolls/pad';
export { applyDamageRoll, applyHitDie, applyOutcome, applyRoll } from './rolls/apply';
export { damageButtonLabel, rollBoosts, toLegacyDock } from './rolls/dock';
export type { LegacyDock } from './rolls/dock';
export {
  CONCENTRATION_ROLL_RULES,
  DEATH_SAVE,
  FAVORED_DICE,
  FOLLOW_UPS,
  ROLL_BEHAVIOURS,
  SNEAK_ATTACK,
  TIMED_DAMAGE_RIDERS,
  rollBehaviour,
} from './rolls/registry';
export type { ConcentrationRollRule, DamageRider, FollowUpMath, FollowUpRule, RollBehaviour } from './rolls/registry';
export { rollKind } from './rolls/shared';
export type { RollKind } from './rolls/shared';
export { isD20Result, isDamageResult, isSimpleRoll } from './rolls/types';
export type { FollowUpRoll, HitDieRoll, RollOutcome, RolledGroup, SimpleRoll } from './rolls/types';
export { DM_POOLS, actionReceipt, receiptBody, rollReceipt, rollStatus, stateSnapshot, turnReceipt } from './receipts';

/** The RollEngine of the contract, as one object. */
export const rollEngine: RollEngine = {
  evaluateRoll,
  planRoll,
  rollD20,
  planDamage,
  rollDamage,
  applyLucky,
  applyFavored,
  rollReceipt,
  stateSnapshot,
};
