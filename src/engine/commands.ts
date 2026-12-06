/**
 * The rules commands: every state change that carries a rule, built with the store's
 * `defineCommand` so each one gets undo and a log line.
 *
 * - `RULES_COMMANDS` implements the contract `RulesCommands` (src/engine/types.ts).
 * - `COMMANDS` is that plus the smaller switches and settings of the old sheet.
 * - `makeCommands(rulings, plan)` builds the same set under other rulings or another level plan.
 *
 * A command refuses by throwing `CommandError` (the state is left as it was); its message is the
 * old sheet's toast where the old sheet had one. A command that rolls dice takes them from
 * `ctx.rng` and returns them as `CommandOutcome.roll`.
 *
 * The modules are in src/engine/commands/: hp, casting, items, states, rests, level, actions;
 * `rules.ts` holds the tables they read, `support.ts` the helpers.
 */
import { RULINGS } from './rulings';
import type { Rulings } from './rulings';
import type { RulesCommands } from './types';
import { actionCommands } from './commands/actions';
import { castingCommands } from './commands/casting';
import { hpCommands } from './commands/hp';
import { itemCommands } from './commands/items';
import { levelCommands } from './commands/level';
import { restCommands } from './commands/rests';
import { DEFAULT_LEVEL_PLAN } from './commands/rules';
import type { LevelPlan } from './commands/rules';
import { stateCommands } from './commands/states';

export function makeCommands(rulings: Rulings = RULINGS, plan: LevelPlan = DEFAULT_LEVEL_PLAN) {
  const casting = castingCommands(rulings);
  const { castSpell, storeSpellInRing, reloadRing, scribeScroll } = casting;
  return {
    ...hpCommands(rulings),
    castSpell,
    storeSpellInRing,
    reloadRing,
    scribeScroll,
    ...itemCommands(rulings, casting),
    ...stateCommands(rulings),
    ...restCommands(rulings, casting),
    ...levelCommands(rulings, plan),
    ...actionCommands(rulings),
  };
}

export type SheetCommands = ReturnType<typeof makeCommands>;

/** Every rules command, under the rulings the app runs with. */
export const COMMANDS: SheetCommands = makeCommands();

/** The contract of src/engine/types.ts. */
export const RULES_COMMANDS: RulesCommands = COMMANDS;

export const {
  // hit points
  applyDamage,
  heal,
  setTempHp,
  setHp,
  setMaxHp,
  secondWind,
  spendHitDie,
  recordDeathSave,
  setDeathSaves,
  // casting, the Ring, scrolls
  castSpell,
  storeSpellInRing,
  reloadRing,
  scribeScroll,
  // items
  useItem,
  unuseItem,
  setShieldHeld,
  setCoins,
  addCoins,
  // conditions, states, switches
  toggleCondition,
  toggleSelfState,
  toggleTargetState,
  setCover,
  setExhaustion,
  setConcentration,
  toggleGuidance,
  keepConcentration,
  dropConcentration,
  setRollMode,
  setMovementMode,
  setBootsMode,
  toggleEconomy,
  toggleEffect,
  setInspiration,
  setCloakOn,
  setSneakAttackOn,
  setCritNext,
  setClockworkArmed,
  // turn and rests
  newTurn,
  shortRest,
  longRest,
  // the character
  applyLevel,
  setAbilityScore,
  setFightingStyle,
  setSneakDice,
  setSkillRank,
  setToolRank,
  setSaveProficiency,
  setTranceTools,
  setBodyWeight,
  setMountHp,
  // named actions, reactions, finished rolls
  ravenQueenStep,
  uncannyDodge,
  reactionAttack,
  commitRoll,
} = COMMANDS;

export { applyDamageChanges, applyRollChanges } from './commands/actions';
export { pickSpellSource, planRingReload, planRingTopUp } from './commands/casting';
export type { ChosenSpellSource, RingEntry } from './commands/casting';
export type { Denomination } from './commands/coins';
export { concentrationAlertText, concentrationDc, markDeathSave } from './commands/hp';
export {
  CONCENTRATION_ID_OF_SPELL,
  DEFAULT_LEVEL_PLAN,
  FIGHTING_STYLE_OPTIONS,
  REACTION_ATTACK_RULES,
  SELF_STATE_RULES,
  TIMED_EFFECT_LIFE,
  durationText,
} from './commands/rules';
export type { EndsOn, LevelPlan, SelfStateRule, TimedEffectLife } from './commands/rules';
export { applyCommand, retrievalNote, rollLine } from './commands/support';
export type { ApplyResult } from './commands/support';
