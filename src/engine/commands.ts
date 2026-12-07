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
import type { Command } from '../store/commands';
import { RULINGS, rulingsOf } from './rulings';
import type { Rulings } from './rulings';
import type { RulesCommands } from './types';
import { actionCommands } from './commands/actions';
import { castingCommands } from './commands/casting';
import { editingCommands } from './commands/editing';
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
    ...editingCommands(rulings),
  };
}

export type SheetCommands = ReturnType<typeof makeCommands>;

/** Every rules command, under the rulings the app runs with. */
export const COMMANDS: SheetCommands = makeCommands();

const commandSets = new WeakMap<Readonly<Rulings>, SheetCommands>([[RULINGS, COMMANDS]]);

/** The rules commands under one set of rulings (built once per rulings object). */
export function commandsFor(rulings: Readonly<Rulings>): SheetCommands {
  let set = commandSets.get(rulings);
  if (!set) {
    set = makeCommands(rulings);
    commandSets.set(rulings, set);
  }
  return set;
}

/**
 * A rules command that runs under the rulings of the character it runs on
 * (`settings.rulings`, see rulingsOf). This is what the registry hands out, so a switch the
 * table flips takes effect on the next command, from the UI or from a remote caller alike.
 */
export function rulesCommand<K extends keyof SheetCommands>(name: K, args: Parameters<SheetCommands[K]>[0]): Command {
  type Factory = (a: unknown) => Command;
  const probe = (COMMANDS[name] as unknown as Factory)(args);
  return {
    name: probe.name,
    kind: probe.kind,
    run: (draft, ctx) => (commandsFor(rulingsOf(draft))[name] as unknown as Factory)(args).run(draft, ctx),
  };
}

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
  setSneakAttackMode,
  setCritNext,
  setClockworkArmed,
  // turn and rests
  newTurn,
  shortRest,
  longRest,
  rechargeAt,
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
  recordRoll,
  setRollBar,
  useFeature,
  // hand edits, rulings, campaign, the whole sheet
  setHouseRule,
  resetMaxHp,
  setRuling,
  resetRulings,
  setSpeed,
  setAcModifier,
  addTool,
  removeTool,
  renameTool,
  addProficiency,
  removeProficiency,
  setProficiencyList,
  updateIdentity,
  setItemCharges,
  setRodSegment,
  setCampaignText,
  setDmRulings,
  importCharacter,
  resetCharacter,
} = COMMANDS;
export { chargesPoolOf } from './commands/editing';
export type { IdentityPatch, ItemChargesArgs, ProficiencyList } from './commands/editing';

export { ROLL_BAR_OPTIONS, applyDamageChanges, applyRollChanges, rollBarValue } from './commands/actions';
export type { RollBarOption } from './commands/actions';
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
