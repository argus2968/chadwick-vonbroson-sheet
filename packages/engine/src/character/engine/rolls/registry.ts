/**
 * Named behaviours of the roll stage, keyed by the strings the Character data uses: `builtin`
 * attack keys, concentration ids, timed effect keys and follow-up keys. Like the derive
 * registry (src/engine/derive/registry.ts), nothing here looks at a name or a list position.
 *
 * Scope: classic 5e, 2014 to 2023.
 */
import type { AbilityKey, AttackEntry, DamageType, DiceTerm, TimedEffectKey } from '../../model/types';
import { signed } from '../dice';
import type { FollowUpKey } from '../types';

// --- attack rows ------------------------------------------------------------------------------

export interface RollBehaviour {
  /** Save-based rows: the save the target makes against the spell DC. */
  saveAbility?: AbilityKey;
  /** Rolls offered after this row's damage roll. */
  followUps?: FollowUpKey[];
  /**
   * Rolls offered after this row's damage roll only while its movement dice are NOT already part
   * of the damage (Rulings.opportunityAttackAlwaysAddsMoveDice switched off).
   */
  followUpsWhenMoveDiceSeparate?: FollowUpKey[];
}

export const ROLL_BEHAVIOURS: Partial<Record<NonNullable<AttackEntry['builtin']>, RollBehaviour>> = {
  // legacy 2686: the "+Nd8 Moved!" button after Booming Blade damage
  'booming-blade': { followUps: ['booming-blade-move'] },
  // legacy 2686: the splash button after Green-Flame Blade damage
  'green-flame-blade': { followUps: ['green-flame-splash'] },
  'war-caster-oa': { followUpsWhenMoveDiceSeparate: ['booming-blade-move'] },
  // legacy 2665: "Mind Sliver (INT Save DC 14)"
  'mind-sliver': { saveAbility: 'INT' },
};

export function rollBehaviour(attack: Pick<AttackEntry, 'builtin'> | null | undefined): RollBehaviour {
  return (attack?.builtin && ROLL_BEHAVIOURS[attack.builtin]) || {};
}

// --- follow-up rolls --------------------------------------------------------------------------

export interface FollowUpMath {
  tier: 1 | 2 | 3 | 4;
  /** Spellcasting ability modifier. */
  spellMod: number;
}

export interface FollowUpRule {
  title: string;
  tag: string;
  damageType: DamageType;
  dice(m: FollowUpMath): DiceTerm;
  flat(m: FollowUpMath): number;
  /** The old dock button's text. */
  buttonLabel(m: FollowUpMath): string;
  /** The old breakdown text, given the dice part ("2d8[1+1]", or '' when no dice are rolled). */
  detail(m: FollowUpMath, diceText: string): string;
}

export const FOLLOW_UPS: Record<FollowUpKey, FollowUpRule> = {
  // legacy 4476-4479: the target moved 5 ft or more (TCoE p. 106). Never part of a crit.
  'booming-blade-move': {
    title: 'Booming Blade Move Trigger',
    tag: 'MOVED!',
    damageType: 'thunder',
    dice: (m) => ({ count: m.tier, sides: 8 }),
    flat: () => 0,
    buttonLabel: (m) => `+${m.tier}d8 Moved!`,
    detail: (_m, diceText) => `${diceText} Thunder`,
  },
  // legacy 4480-4483: fire to a second creature within 5 ft (TCoE p. 107). Never part of a crit.
  'green-flame-splash': {
    title: 'Green-Flame Secondary Splash',
    tag: 'SPLASH',
    damageType: 'fire',
    dice: (m) => ({ count: Math.max(0, m.tier - 1), sides: 8 }),
    flat: (m) => m.spellMod,
    buttonLabel: (m) => `+${m.tier > 1 ? `${m.tier - 1}d8` : ''}${signed(m.spellMod)} Splash`,
    detail: (m, diceText) => `${diceText ? `${diceText} + ` : ''}${m.spellMod} Fire (2nd foe in 5 ft)`,
  },
};

// --- concentration ----------------------------------------------------------------------------

/** Kinds of d20 roll a concentration spell can add a die to. */
export type ExtraDieOn = 'attack' | 'save' | 'death-save' | 'check';

export interface ConcentrationRollRule {
  extraDie: {
    dice: DiceTerm;
    /** Short label in the breakdown: "+3 Bless". */
    label: string;
    on: ExtraDieOn[];
    /** The spell ends once its die is used (Guidance). */
    endsWhenUsed?: boolean;
  };
}

export const CONCENTRATION_ROLL_RULES: Record<string, ConcentrationRollRule> = {
  // legacy 2595, 2568, 4327
  bless: { extraDie: { dice: { count: 1, sides: 4 }, label: 'Bless', on: ['attack', 'save', 'death-save'] } },
  // legacy 2596-2600
  guidance: { extraDie: { dice: { count: 1, sides: 4 }, label: 'Guid', on: ['check'], endsWhenUsed: true } },
};

// --- timed effects that ride on a damage roll -------------------------------------------------

export interface DamageRider {
  dice: DiceTerm;
  /** Short label in the breakdown: "1d6[4] Absorb". */
  label: string;
  /** Kinds of attack row it rides on. */
  on: AttackEntry['kind'][];
  doublesOnCrit: boolean;
}

export const TIMED_DAMAGE_RIDERS: Partial<Record<TimedEffectKey, DamageRider>> = {
  // legacy 2682: +1d6 on the next melee hit, then it is gone (XGtE p. 150)
  'absorb-elements': { dice: { count: 1, sides: 6 }, label: 'Absorb', on: ['melee'], doublesOnCrit: true },
};

// --- Sneak Attack, Lucky, Favored -------------------------------------------------------------

/** Sneak Attack dice are d6 (PHB p. 96); the old breakdown labels them "SA". */
export const SNEAK_ATTACK = { sides: 6, label: 'SA' } as const;

/** Favored by the Gods adds 2d4 (XGtE p. 50). */
export const FAVORED_DICE: DiceTerm = { count: 2, sides: 4 };

/** Death saves: DC 10, three pips each way (PHB p. 197). */
export const DEATH_SAVE = { dc: 10, pips: 3, natural1Failures: 2 } as const;
