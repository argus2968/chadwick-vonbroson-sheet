/**
 * The rules engine. Pure functions over the Character: no DOM, no clock, no Math.random
 * (dice and time come from the command context).
 */
export type * from './types';

// derive: every number that is not stored, with its parts
export { UNLIMITED, derive, slotLevelOfPool } from './derive';
export { buildFacts, effectsOf, has, itemIsActive } from './derive/facts';
export type { EffectOwner, Facts, OwnedEffect } from './derive/facts';
export {
  ATTACK_BEHAVIOURS,
  ATTUNEMENT_LIMIT,
  CLASS_ORDER,
  CLASS_RULES,
  CONCENTRATION_RULES,
  CONDITION_RULES,
  EXHAUSTION,
  SPECIAL_RULES,
  TIMED_EFFECT_RULES,
  attackBehaviour,
  sneakDiceForRogueLevel,
} from './derive/registry';
export type { AttackBehaviour, AttackMath, ClassKey, ConditionRule, SpecialRule, TimedEffectRule } from './derive/registry';

// advantage / disadvantage and Sneak Attack
export {
  attackOf,
  evaluateRoll,
  evaluateRollWith,
  saveAutoFail,
  saveAutoFailWith,
  sneakAttackVerdict,
  sneakAttackWith,
} from './rollmods';

// dice primitives
export {
  averageOfTerms,
  critTerm,
  diceText,
  dieAverage,
  parseDamageFormula,
  rngFromValues,
  rollDice,
  rollDie,
  rollTerms,
  signed,
  valueForFace,
} from './dice';
export type { ParsedDamageFormula, RolledTerm } from './dice';

// rule choices that differ from strict 2014 rules
export { LEGACY_RULINGS, RULINGS, withRulings } from './rulings';
export type { Rulings } from './rulings';

// the old sheet's outputs under their old names, for the parity tests
export { toLegacyDerivedView, toLegacyDomView, toLegacyRollMod, toLegacyRollMods } from './legacyView';
export type { LegacyDomView, LegacyRollMod, LegacyRollMods } from './legacyView';
