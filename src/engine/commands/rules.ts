/**
 * Rule tables the commands need, keyed by the strings the Character data uses: timed effect keys,
 * self state ids, spell ids and fighting style choices. Like src/engine/derive/registry.ts, this is
 * where a behaviour that belongs to one named thing is written down; the commands themselves only
 * look things up here.
 *
 * Scope: classic 5e, 2014 to 2023.
 */
import {
  LEVEL_11_ATTACK,
  LEVEL_11_ATTACK_INDEX,
  LEVEL_8_EXPERTISE,
  LEVEL_FEATURES,
  LEVEL_RESOURCES,
  ROADMAP_BASE_CON_MOD,
} from '../../model/catalog/roadmap';
import { FEATURE_TEMPLATE_BY_ID, FIGHTING_STYLE_DEFENSE } from '../../model/templates';
import type {
  AttackEntry,
  Duration,
  Feature,
  Movement,
  ResourcePool,
  SelfStateId,
  SkillKey,
  TimedEffectKey,
} from '../../model/types';

// --- timed effects --------------------------------------------------------------------------------

export type EndsOn = 'new-turn' | 'short-rest' | 'long-rest';

export interface TimedEffectLife {
  /** How long it lasts when a command starts it and its source states no duration of its own. */
  duration: Duration;
  /** What the old sheet's New Turn, Short Rest and Long Rest buttons do to it (legacy 4427, 4521, 4541). */
  endsOn: EndsOn[];
  /** Dropping to 0 hit points leaves him at 1 instead and ends the effect (Death Ward, PHB p. 230; legacy 4269). */
  preventsDroppingToZero?: boolean;
}

/**
 * The durations are the ones the legacy migration gives the old flags. `endsOn` is the old
 * sheet's behaviour; Rulings.newTurnEndsAllResistance and Rulings.longRestKeepsTempHpAndEffects
 * change it in src/engine/commands/rests.ts.
 */
export const TIMED_EFFECT_LIFE: Record<TimedEffectKey, TimedEffectLife> = {
  // PHB p. 275: until the start of his next turn
  'shield-spell': { duration: { kind: 'until-next-turn' }, endsOn: ['new-turn', 'short-rest', 'long-rest'] },
  // MPMM p. 31: until the start of his next turn
  'raven-queen-resistance': { duration: { kind: 'until-next-turn' }, endsOn: ['new-turn', 'short-rest', 'long-rest'] },
  // DMG p. 188: 1 minute. The old sheet ends it at New Turn (one flag for every "resist all").
  'potion-of-invulnerability': { duration: { kind: 'rounds', total: 10, left: 10 }, endsOn: ['new-turn', 'short-rest', 'long-rest'] },
  'resistance-all-unknown': { duration: { kind: 'until-next-turn' }, endsOn: ['new-turn', 'short-rest', 'long-rest'] },
  // XGtE p. 150: the rider waits for his next melee hit. Only a Long Rest clears it in the old sheet.
  'absorb-elements': { duration: { kind: 'until-triggered' }, endsOn: ['long-rest'] },
  // PHB p. 230: 8 hours
  'death-ward': { duration: { kind: 'hours', total: 8 }, endsOn: [], preventsDroppingToZero: true },
  // PHB p. 151: 1 hour
  antitoxin: { duration: { kind: 'hours', total: 1 }, endsOn: [] },
};

/** "1 min (10 rounds)", "8 hrs", "1-hr": a duration the way the old sheet's messages word it. */
export function durationText(d: Duration, style: 'long' | 'short' = 'long'): string {
  switch (d.kind) {
    case 'rounds':
      return d.total % 10 === 0 ? `${d.total / 10} min (${d.total} rounds)` : `${d.total} rounds`;
    case 'minutes':
      return `${d.total} min`;
    case 'hours':
      return style === 'short' ? `${d.total}-hr` : `${d.total} hrs`;
    case 'until-next-turn':
      return 'until next turn';
    case 'until-triggered':
      return 'until it triggers';
    case 'manual':
      return 'until ended';
  }
}

// --- self states ----------------------------------------------------------------------------------

export interface SelfStateRule {
  /** Taking this state uses up his action or bonus action (legacy 2946-2947). */
  marks?: 'action' | 'bonus';
  /** New Turn and Short Rest end it (legacy 4428, 4522). */
  endsOnNewTurn?: boolean;
  /** A Long Rest leaves it on (legacy 4536). */
  survivesLongRest?: boolean;
  /** He is riding the mount: the movement mode follows (legacy 2948-2950, 4237-4238). */
  riding?: boolean;
  /** What the state does, for the message when a consumable starts it (legacy 3826). */
  startText?: string;
}

export const SELF_STATE_RULES: Partial<Record<SelfStateId, SelfStateRule>> = {
  // TCoE p. 62: a bonus action
  'steady-aim': { marks: 'bonus', endsOnNewTurn: true },
  // PHB p. 192: the Dodge action
  dodging: { marks: 'action', endsOnNewTurn: true },
  mounted: { riding: true },
  // DMG p. 184: 8 hours, longer than his 4-hour trance
  'oil-fom': { survivesLongRest: true, startText: 'Immune to Paralyzed, Restrained & Underwater penalties!' },
};

/** The movement mode that means "on the mount", and the one he goes back to when he gets off. */
export const RIDING_MODE: Movement['mode'] = 'pegasus';
export const DISMOUNTED_MODE: Movement['mode'] = 'boots';

// --- concentration --------------------------------------------------------------------------------

/**
 * The concentration id a spell uses, where it is not the spell's own id. The ids are the old
 * sheet's select values, which src/engine/derive/registry.ts keys its rules by.
 */
export const CONCENTRATION_ID_OF_SPELL: Record<string, string> = {
  'greater-invisibility': 'greater-invis',
};

export function concentrationIdOf(spellId: string): string {
  return CONCENTRATION_ID_OF_SPELL[spellId] ?? spellId;
}

// --- attacks made as a reaction -------------------------------------------------------------------

/** What using a built-in attack row as a reaction costs besides the reaction itself (legacy 3282-3286). */
export const REACTION_ATTACK_RULES: Partial<Record<NonNullable<AttackEntry['builtin']>, { spendsSuperiorityDie?: boolean }>> = {
  // PHB p. 74: Riposte and Brace each expend one superiority die
  'riposte-brace': { spendsSuperiorityDie: true },
};

// --- fighting style -------------------------------------------------------------------------------

type StyleFields = Pick<Feature, 'name' | 'ck' | 'brief' | 'detail' | 'choice' | 'effects'>;

function styleFields(f: Feature): StyleFields {
  return { name: f.name, ck: f.ck, brief: f.brief, detail: f.detail, choice: f.choice, effects: f.effects };
}

/** The options the old sheet's Fighting Style toggle offers (legacy 4150-4171), as feature records. */
export const FIGHTING_STYLE_OPTIONS: Record<'blind-fighting' | 'defense', StyleFields> = {
  'blind-fighting': styleFields(FEATURE_TEMPLATE_BY_ID['fighting-style']!),
  defense: FIGHTING_STYLE_DEFENSE,
};

/** The old toast's wording for each option (legacy 4170). */
export const FIGHTING_STYLE_TEXT: Record<'blind-fighting' | 'defense', string> = {
  'blind-fighting': "Fighting Style: Blind Fighting (10' Blindsight)",
  defense: 'Fighting Style: Defense (+1 AC)',
};

// --- the level plan -------------------------------------------------------------------------------

/**
 * What applying a planned level adds beyond the row of `Character.progression`: the features,
 * pools and attack rows that exist from a level on. Data, so another character brings another plan.
 */
export interface LevelPlan {
  features: { minLevel: number; feature: Feature }[];
  resources: { minLevel: number; pool: ResourcePool }[];
  /** `index`: where in the attack list the row is put (legacy 3708). */
  attacks: { minLevel: number; attack: AttackEntry; index: number }[];
  /** Goes to Expertise on the rows that say `expertiseUpgrade`, and back to proficient below them. */
  expertise: { skill: SkillKey; tool: string } | null;
  /** The CON modifier the rows' hit points assume. */
  baseConMod: number;
}

/** Chadwick's plan, level 7 to 17, from src/model/catalog/roadmap.ts. */
export const DEFAULT_LEVEL_PLAN: LevelPlan = {
  features: LEVEL_FEATURES,
  resources: LEVEL_RESOURCES,
  attacks: [{ minLevel: 11, attack: LEVEL_11_ATTACK, index: LEVEL_11_ATTACK_INDEX }],
  expertise: LEVEL_8_EXPERTISE,
  baseConMod: ROADMAP_BASE_CON_MOD,
};
