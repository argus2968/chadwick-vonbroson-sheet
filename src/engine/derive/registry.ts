/**
 * Rule tables and named behaviours, keyed by the strings the Character data uses: class keys,
 * condition ids, timed effect keys, concentration ids, `special` keys and `builtin` attack keys.
 * The engine never looks at an item's or feature's name or position; a rule that belongs to one
 * named thing is registered here under that thing's key.
 *
 * Scope: classic 5e, 2014 to 2023.
 */
import type {
  AbilityKey,
  AttackEntry,
  AttackRange,
  ConditionId,
  DamageType,
  DiceTerm,
  Movement,
  RollTag,
  SkillKey,
  SpecialKey,
  TimedEffectKey,
} from '../../model/types';
import { diceText, signed } from '../dice';
import type { Rulings } from '../rulings';
import type { DamageTerm } from '../types';

// --- classes ----------------------------------------------------------------------------------

export type ClassKey = 'sorcerer' | 'fighter' | 'rogue';

/** Order in which class levels are listed and in which the first character level is looked for. */
export const CLASS_ORDER: ClassKey[] = ['sorcerer', 'fighter', 'rogue'];

/**
 * The old sheet's three classes, used only for a character that has no class list and whose label
 * names no known class (an old save): its levels are then split by level as the old sheet did.
 */
export const CLASS_RULES: Record<ClassKey, { name: string; hitDie: number; spellcasting: AbilityKey | null; saves: AbilityKey[] }> = {
  sorcerer: { name: 'Sorcerer', hitDie: 6, spellcasting: 'CHA', saves: ['CON', 'CHA'] },
  fighter: { name: 'Fighter', hitDie: 10, spellcasting: null, saves: ['STR', 'CON'] },
  rogue: { name: 'Rogue', hitDie: 8, spellcasting: null, saves: ['DEX', 'INT'] },
};

/** Spellcasting ability when no class with levels casts spells (the old sheet always used CHA). */
export const DEFAULT_SPELLCASTING_ABILITY: AbilityKey = 'CHA';

/** Sneak Attack dice by Rogue level (PHB p. 96): half the level, rounded up. */
export function sneakDiceForRogueLevel(rogueLevel: number): number {
  return rogueLevel > 0 ? Math.ceil(rogueLevel / 2) : 0;
}

/** Walking speed when no `speed` effect states one. */
export const DEFAULT_WALK_SPEED = 30;

/** Attunement limit (DMG p. 138). */
export const ATTUNEMENT_LIMIT = 3 as const;

// --- conditions -------------------------------------------------------------------------------

export interface ConditionRule {
  /** Speed becomes 0 (the old sheet's "speedZeroConds", legacy 1630-1633). */
  stopsMovement?: boolean;
  /** Cloak of Displacement stops working (same list in the old sheet). */
  suppressesCloak?: boolean;
  /** Saves that fail without a roll (legacy 2556-2561). */
  autoFailSaves?: AbilityKey[];
  /** Oil of Slipperiness cancels its effects (see Rulings.oilNegatesParalyzedAndRestrained). */
  oilNegates?: boolean;
  /** Dropping concentration and the like belong to the commands stage; listed for it. */
  incapacitates?: boolean;
}

const STR_DEX: AbilityKey[] = ['STR', 'DEX'];

export const CONDITION_RULES: Record<ConditionId, ConditionRule> = {
  surprised: {},
  prone: {},
  frightened: {},
  poisoned: {},
  restrained: { stopsMovement: true, suppressesCloak: true, oilNegates: true },
  blinded: {},
  invisible: {},
  grappled: { stopsMovement: true, suppressesCloak: true },
  charmed: {},
  deafened: {},
  incapacitated: { stopsMovement: true, suppressesCloak: true, incapacitates: true },
  paralyzed: { stopsMovement: true, suppressesCloak: true, autoFailSaves: STR_DEX, oilNegates: true, incapacitates: true },
  stunned: { stopsMovement: true, suppressesCloak: true, autoFailSaves: STR_DEX, incapacitates: true },
  petrified: { stopsMovement: true, suppressesCloak: true, autoFailSaves: STR_DEX, incapacitates: true },
  unconscious: { stopsMovement: true, suppressesCloak: true, autoFailSaves: STR_DEX, incapacitates: true },
};

/** Exhaustion thresholds (PHB p. 291), as the old sheet applies them (legacy 1612, 1636, 1662-1663, 1754-1769). */
export const EXHAUSTION = {
  checkDisadvantage: 1,
  halfSpeed: 2,
  attackSaveDisadvantage: 3,
  halfMaxHp: 4,
  speedZero: 5,
  death: 6,
} as const;

/** Body weight multiplier while petrified (PHB p. 291). */
export const PETRIFIED_WEIGHT_FACTOR = 10;

// --- timed effects ----------------------------------------------------------------------------

export interface TimedEffectRule {
  /** Short text for the status strip and the [STATE] line, the old sheet's wording. */
  label: string;
  acBonus?: number;
  /** Spell id this effect is, for sharing with the mount. */
  spell?: string;
  resistance?: DamageType | 'all';
  /** Rolls it gives advantage on. */
  advantageOn?: RollTag[];
}

export const TIMED_EFFECT_RULES: Record<TimedEffectKey, TimedEffectRule> = {
  'shield-spell': { label: 'Shield +5 AC', acBonus: 5, spell: 'shield' },
  'raven-queen-resistance': { label: 'Resist ALL', resistance: 'all' },
  'potion-of-invulnerability': { label: 'Resist ALL', resistance: 'all' },
  'resistance-all-unknown': { label: 'Resist ALL', resistance: 'all' },
  'absorb-elements': { label: '+1d6 Absorb', spell: 'absorb-elements' },
  'death-ward': { label: 'Death Ward', spell: 'death-ward' },
  antitoxin: { label: 'Antitoxin (2d20↑ Poison)', advantageOn: ['save-vs-poison'] },
};

// --- concentration ----------------------------------------------------------------------------

export interface ConcentrationRule {
  /** Flat bonus to skill checks while it lasts. */
  skillBonus?: Partial<Record<SkillKey, number>>;
  /** Short tag for that bonus in the skill row ("+10"). */
  skillBonusLabel?: string;
  /** He is unseen: advantage on attack rolls, with this reason. */
  attackAdvantageReason?: string;
}

export const CONCENTRATION_RULES: Record<string, ConcentrationRule> = {
  'pass-without-trace': { skillBonus: { stealth: 10 }, skillBonusLabel: 'Pass without Trace' },
  'greater-invis': { attackAdvantageReason: 'Invisible' },
};

// --- special keys -----------------------------------------------------------------------------

export interface FlightInput {
  /** The owner's own `speed` effect value. */
  value: number;
  bootsMode: Movement['bootsMode'];
  carried: number;
  capacity: number;
  /** Body weight (x10 when petrified) plus carried load. */
  totalWeight: number;
  petrified: boolean;
}

export interface SpecialRule {
  /** Reason shown when one of the owner's `advantage` effects applies (default: "Advantage"). */
  advantageReason?: string;
  /** Replaces the owner's fly `speed` effect, including its `when` conditions. */
  flySpeed?(input: FlightInput): number;
  /** Extra maximum hit points per character level. */
  hpPerLevel?: number;
}

export const SPECIAL_RULES: Partial<Record<SpecialKey, SpecialRule>> = {
  'sentinel-shield': { advantageReason: 'Sentinel Shld' },
  'shadow-step-boots': {
    /**
     * Legacy 1654-1658. 'standard' is Charlie's ruling (the effect's flat speed while load is
     * within STR x 15), 'sprint50' the upgraded 50 ft, 'raw-broom' the DMG Broom of Flying
     * numbers (50 ft, 30 ft above 200 lb, none above 400 lb, body weight included).
     */
    flySpeed({ value, bootsMode, carried, capacity, totalWeight, petrified }) {
      if (petrified) return 0;
      if (bootsMode === 'raw-broom') return totalWeight > 400 ? 0 : totalWeight <= 200 ? 50 : 30;
      if (carried > capacity) return 0;
      return bootsMode === 'sprint50' ? 50 : value;
    },
  },
  tough: { hpPerLevel: 2 },
};

/** Default reason for an `advantage` effect, the old sheet's wording for its forced-advantage buttons. */
export const DEFAULT_ADVANTAGE_REASON = 'Advantage';

// --- attacks ----------------------------------------------------------------------------------

/** What a behaviour gets to work with. All of it is read from the Character. */
export interface AttackMath {
  attack: AttackEntry;
  tier: 1 | 2 | 3 | 4;
  /** Dice of the weapon the row points at (1d8 when the row has no weapon). */
  weaponDice: DiceTerm[];
  weaponType: DamageType | null;
  weaponId: string | null;
  range: AttackRange | null;
  silvered: boolean;
  /** Ability modifier plus the weapon's magic bonus: the old sheet's `dx`. */
  flat: number;
  /** Spellcasting ability modifier. */
  spellMod: number;
  spellDc: number;
  sneakDice: number;
  shieldHeld: boolean;
  /** Size of the superiority die, when he has such a pool. */
  superiorityDie: number | null;
  has(key: SpecialKey): boolean;
  rulings: Rulings;
}

export interface AttackBehaviour {
  /** No attack roll: the target saves against the spell DC. */
  saveBased?: boolean;
  /** The flat modifier (ability + magic) is added to damage. Default true. */
  addsFlat?: boolean;
  /** Exempt from the underwater penalty (legacy 1753). */
  underwaterSafe?: boolean;
  terms(m: AttackMath): DamageTerm[];
  /** The old sheet's damage button text, without Sneak Attack. */
  label(m: AttackMath): string;
  /** The old sheet's note under the row, used when the row has no note of its own. */
  note(m: AttackMath): string;
}

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

function weaponTerms(m: AttackMath): DamageTerm[] {
  const label = m.weaponType ? m.weaponType[0]!.toUpperCase() : '';
  return m.weaponDice.map((dice) => ({
    dice,
    label,
    damageType: m.weaponType,
    doublesOnCrit: true,
    ...(m.weaponId ? { sourceId: m.weaponId } : {}),
  }));
}

const weaponText = (m: AttackMath): string => m.weaponDice.map(diceText).join(' + ');
const rangeText = (m: AttackMath): string =>
  m.range && m.range.kind !== 'melee' ? `${m.range.normal}/${m.range.long}'` : '';

/** A plain weapon attack: the weapon's dice plus the modifier. Also the base of the named rows. */
export const WEAPON_ATTACK: AttackBehaviour = {
  terms: weaponTerms,
  label: (m) => `${weaponText(m)}${signed(m.flat)}${m.weaponType ? ` ${cap(m.weaponType)}` : ''}`,
  note: () => '',
};

/** Cantrip dice that ride on a weapon hit: (tier - 1)d8 at tiers 2 to 4 (TCoE p. 106, p. 107). */
function riderOnHit(m: AttackMath, label: string, damageType: DamageType, spell: string): DamageTerm[] {
  return m.tier >= 2
    ? [{ dice: { count: m.tier - 1, sides: 8 }, label, damageType, doublesOnCrit: true, sourceId: spell }]
    : [];
}

export const ATTACK_BEHAVIOURS: Record<NonNullable<AttackEntry['builtin']>, AttackBehaviour> = {
  // legacy 1817, 1830, 2646-2648
  'booming-blade': {
    terms: (m) => [...weaponTerms(m), ...riderOnHit(m, 'BB Th', 'thunder', 'booming-blade')],
    label: (m) => `${weaponText(m)}${signed(m.flat)}${m.tier >= 2 ? ` + ${m.tier - 1}d8 Th` : ''}`,
    note: (m) => `+${m.tier}d8 Th if target moves 5+ ft${m.has('fancy-footwork') ? ' · Fancy Footwork (no OA)' : ''}`,
  },
  // legacy 1818, 1831, 2649-2651
  'green-flame-blade': {
    terms: (m) => [...weaponTerms(m), ...riderOnHit(m, 'GFB Fire', 'fire', 'green-flame-blade')],
    label: (m) => `${weaponText(m)}${signed(m.flat)}${m.tier >= 2 ? ` + ${m.tier - 1}d8 Fire` : ''}`,
    note: (m) => `+${m.tier > 1 ? `${m.tier - 1}d8` : ''}${signed(m.spellMod)} Fire splash to 2nd foe in 5 ft`,
  },
  // legacy 1819, 1832, 2652-2656. The movement dice never double on a critical hit.
  'war-caster-oa': {
    terms: (m) => [
      ...weaponTerms(m),
      ...riderOnHit(m, 'BB Hit', 'thunder', 'booming-blade'),
      ...(m.rulings.opportunityAttackAlwaysAddsMoveDice
        ? [
            {
              dice: { count: m.tier, sides: 8 },
              label: 'BB Move (no crit)',
              damageType: 'thunder' as const,
              doublesOnCrit: false,
              sourceId: 'booming-blade',
            },
          ]
        : []),
    ],
    label: (m) => `${weaponText(m)}${signed(m.flat)} + ${m.tier - 1}d8 Hit (+${m.tier}d8 Move)`,
    note: (m) => `Reaction · 2nd ${m.sneakDice}d6 SA + ${m.tier}d8 move Th (move never crits!)`,
  },
  // legacy 1820, 1833, 2657-2659
  'riposte-brace': {
    terms: (m) => [
      ...weaponTerms(m),
      { dice: { count: 1, sides: m.superiorityDie ?? 8 }, label: 'Sup', damageType: m.weaponType, doublesOnCrit: true },
    ],
    label: (m) => `${weaponText(m)}${signed(m.flat)} + 1d${m.superiorityDie ?? 8} Sup`,
    note: (m) => `Reaction on melee miss/approach · +1d${m.superiorityDie ?? 8} Sup + 2nd ${m.sneakDice}d6 SA!`,
  },
  // legacy 1821, 1834, 2660-2666. Not an attack roll, so its dice never double.
  'mind-sliver': {
    saveBased: true,
    addsFlat: false,
    terms: (m) => [
      {
        dice: { count: m.tier, sides: 6 },
        label: 'Psychic (-1d4 next save)',
        damageType: 'psychic',
        doublesOnCrit: false,
        sourceId: 'mind-sliver',
      },
    ],
    label: (m) => `${m.tier}d6 Psychic`,
    note: (m) => `INT Save DC ${m.spellDc} · -1d4 next save · Ignores ½ & ¾ cover`,
  },
  // legacy 1822, 1835, 2667-2668
  longbow: {
    terms: weaponTerms,
    label: WEAPON_ATTACK.label,
    note: (m) =>
      m.shieldHeld
        ? `${rangeText(m)} · ⚠ Doff Shield (1 Act) for 2H! Needs Adv/Ally for SA`
        : `${rangeText(m)} · Shield doffed · Steady Aim/Hidden → 3d20↑ + SA`,
  },
  // legacy 1823, 1836, 2669-2670
  dagger: {
    underwaterSafe: true,
    terms: weaponTerms,
    label: WEAPON_ATTACK.label,
    note: (m) => `${rangeText(m)} · Keep Shield ON · Underwater-safe${m.silvered ? ' · Silvered' : ''}`,
  },
};

/** The behaviour of an attack row; rows without a `builtin` key are plain weapon attacks. */
export function attackBehaviour(attack: Pick<AttackEntry, 'builtin'> | null | undefined): AttackBehaviour {
  return (attack?.builtin && ATTACK_BEHAVIOURS[attack.builtin]) || WEAPON_ATTACK;
}
