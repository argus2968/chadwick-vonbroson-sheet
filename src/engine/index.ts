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
export { LEGACY_RULINGS, RULINGS, RULING_IDS, isRulingId, rulingsOf, withRulings } from './rulings';
export type { RulingId } from './rulings';
export type { Rulings } from './rulings';

// the old sheet's outputs under their old names, for the parity tests
export { toLegacyDerivedView, toLegacyDomView, toLegacyRollMod, toLegacyRollMods } from './legacyView';
export type { LegacyDomView, LegacyRollMod, LegacyRollMods } from './legacyView';

// panels: rule warnings, rulings and house rules, the level plan, the play guide
export { ABILITY_SCORE_CAP, introducedWarnings, ruleWarnings } from './warnings';
export type { RuleWarningEntry, WarningSeverity } from './warnings';
export { DATA_FIXES, RULING_INFO, listDataFixes, listHouseRules, listRulings } from './rulingsCatalog';
export type { DataFixId, DataFixView, HouseRuleId, HouseRuleView, ReviewVerdict, RulingInfo, RulingView } from './rulingsCatalog';
export { levelLadder, levelRoadmap, previewLevel } from './levels';
export type { Change, LadderRung, LevelPreview, LevelRow } from './levels';
export { previewCommand } from './preview';
export type { CommandPreview } from './preview';
export { evaluateExpression, playbookValues, playbookView, renderPlaybookText, unresolvedPlaceholders } from './playbook';
export type { PlaybookCardView, PlaybookValues, PlaybookView } from './playbook';
export { FEATURE_GROUPS, campaignLabel, campaignView, featureGroups, poolViews, trackerOf } from './panels';
export type { CampaignView, FeatureGroup, PoolView } from './panels';
