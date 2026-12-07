/**
 * Engine contract. Types and signatures only: the implementation is the next stage
 * (src/engine/derive.ts, rolls.ts, commands.ts ...). Everything here is pure: the engine
 * reads a Character and returns plain data; it never touches the DOM or storage.
 *
 * Parity target: the old sheet's computeDerived / evaluateRollMods / roll functions
 * (legacy/index.html 1569-1853 and 2555-2687) as recorded in tests/oracle/fixtures.json.
 * `LegacyDerivedView` below names every old field the port must reproduce.
 */
import type { Command, RuleWarning } from '../store/commands';
import type {
  AbilityKey,
  ActionCost,
  Character,
  CharacterClass,
  ConcentrationId,
  ConditionId,
  DamageType,
  DiceTerm,
  HitDieSize,
  ProfRank,
  RollMode,
  SelfStateId,
  SkillKey,
  TargetStateId,
} from '../model/types';

// ---------------------------------------------------------------------------------------------
// Numbers with their parts
// ---------------------------------------------------------------------------------------------

/** One contribution to a number, e.g. { label: 'Sentinel Shield', value: 2, sourceId: 'sentinel-shield' }. */
export interface Part {
  label: string;
  value: number;
  /** Id of the item, feature, spell or resource it comes from, when there is one. */
  sourceId?: string;
  sourceKind?: 'item' | 'feature' | 'spell' | 'ability' | 'proficiency' | 'state' | 'rule' | 'manual';
  /**
   * What kind of contribution this is, as a stable key for code that needs one slice of a total:
   * 'base', 'armor', 'ability', 'proficiency', 'shield', 'gift', 'style', 'feature', 'gear', 'cover',
   * 'manual', 'shield-spell', 'check-bonus', 'save-bonus', 'initiative-bonus', 'advantage',
   * 'disadvantage', 'concentration', 'magic', 'class', 'tough'.
   */
  key?: string;
}

/** A derived number and what it is made of. `total` always equals the sum of `parts`. */
export interface Total {
  total: number;
  parts: Part[];
}

// ---------------------------------------------------------------------------------------------
// derive(character): everything the screen shows that is not stored
// ---------------------------------------------------------------------------------------------

export interface DerivedAbility {
  score: number;
  mod: number;
}

/** Advantage / disadvantage verdict for one roll, with the reasons, in the old sheet's order. */
export interface RollVerdict {
  mode: 'normal' | 'advantage' | 'disadvantage';
  /** true when advantage and disadvantage were both present and cancelled to one die. */
  canceled: boolean;
  /** d20s rolled: 1, 2, or 3 (Elven Accuracy: advantage on a DEX/INT/WIS/CHA attack, not in 2d20 mode). */
  dice: 1 | 2 | 3;
  advantageReasons: string[];
  disadvantageReasons: string[];
}

export interface DerivedSave {
  ability: AbilityKey;
  proficient: boolean;
  /** Ability mod + proficiency + Stone of Good Luck + Blessing of Protection + cover (DEX only). */
  bonus: Total;
  roll: RollVerdict;
  /** Conditions that make this save fail automatically (STR/DEX while paralyzed, stunned, petrified, unconscious). */
  autoFail: ConditionId[];
}

export interface DerivedSkill {
  skill: SkillKey;
  name: string;
  ability: AbilityKey;
  rank: ProfRank;
  /** Ability mod + rank x proficiency + Stone of Good Luck (+10 Stealth under Pass without Trace). */
  bonus: Total;
  roll: RollVerdict;
  /** With Reliable Talent (level 15+, proficient): 10 + bonus; otherwise null. */
  reliableFloor: number | null;
}

export interface DerivedTool {
  id: string;
  name: string;
  ability: AbilityKey;
  rank: ProfRank;
  bonus: Total;
  roll: RollVerdict;
  /** 'permanent', or 'trance' for the two floating proficiencies. */
  origin: 'permanent' | 'trance';
}

export interface SneakAttackVerdict {
  eligible: boolean;
  dice: number;
  /** Why or why not: 'Advantage', 'Ally within 5 ft', 'Rakish Audacity', 'Disadvantage', 'Crowded: 2+ foes within 5 ft', 'Ranged: needs advantage or an ally', 'Switched off', 'Not a finesse or ranged weapon'. */
  reason: string;
}

export interface DamageTerm {
  dice: DiceTerm;
  /** Short label of the old sheet's breakdown: 'P', 'BB Th', 'GFB Fire', 'BB Hit', 'BB Move (no crit)', 'Sup', 'SA', 'Absorb', 'Psychic (-1d4 next save)'. */
  label: string;
  damageType: DamageType | null;
  doublesOnCrit: boolean;
  sourceId?: string;
}

export interface DerivedAttack {
  id: string;
  name: string;
  kind: 'melee' | 'ranged' | 'save';
  cost: ActionCost;
  /** null for save-based rows (Mind Sliver). */
  toHit: Total | null;
  /** Spell save DC for save-based rows, else null. */
  saveDc: number | null;
  roll: RollVerdict | null;
  /** The old sheet's hit button text: '+8', '+8 3d20↑', '+8 2d20↑', '+8 ▼', 'DC 14'. */
  hitLabel: string;
  /** The old sheet's damage label without Sneak Attack: '1d8+5 + 1d8 Th'. */
  damageLabel: string;
  damage: { terms: DamageTerm[]; flat: Total };
  sneakAttack: SneakAttackVerdict;
  /** Average damage as the old sheet shows it (one decimal). */
  average: number;
  /** The old sheet's note line under the attack. */
  note: string;
  /** Where the weapon is and what it costs to get it to hand, when it is not in a hand. */
  readiness: { ready: boolean; locationLabel: string | null; cost: ActionCost | null; note: string | null };
}

export interface DerivedResource {
  id: string;
  /** The pool's own spell slot level, when it states one (see slotLevelOfPool). */
  slotLevel?: number;
  name: string;
  cur: number;
  max: number;
  recharge: string;
  ck: string | null;
  ownerId: string;
}

export interface Derived {
  level: number;
  proficiencyBonus: number;
  cantripTier: 1 | 2 | 3 | 4;
  /** Class levels by class id. */
  classes: Record<string, number>;
  /** The classes in order (see buildFacts: the character's list, its label, or the old split). */
  classList: CharacterClass[];
  abilities: Record<AbilityKey, DerivedAbility>;

  /** Features that only matter as on/off to rules. */
  has: {
    alert: boolean;
    tough: boolean;
    evasion: boolean;
    reliableTalent: boolean;
    studentOfWar: boolean;
    elegantManeuver: boolean;
    blindFighting: boolean;
    defenseStyle: boolean;
  };

  ac: {
    /** AC without the Shield spell: armor + DEX + shield + items + gift + style + cover + manual. */
    base: Total;
    /** Current AC, including +5 while the Shield spell is up. */
    total: Total;
    /** What AC would be with the Shield spell (base + 5). */
    withShieldSpell: number;
    /** The old sheet's formula text: "14+4 +2 Shld +1 Gift = 21". */
    formula: string;
    armorItemId: string | null;
    shieldItemId: string | null;
    shieldHeld: boolean;
    cover: 0 | 2 | 5;
  };

  hp: {
    /** Stored maximum. */
    max: number;
    /** Halved at exhaustion 4+. */
    effectiveMax: number;
    /** Max hit die at every level (Charlie's house rule). */
    maxHpRule: Total;
    /** PHB fixed-average reference. */
    phbAverage: Total;
  };

  /** Hit dice pools, largest pool first, and the old sheet's texts ("5d8+1d10+1d6"; "0 HD" when empty). */
  hitDice: {
    pools: { die: HitDieSize; sides: number; cur: number; max: number }[];
    totalText: string;
    currentText: string;
  };

  saves: Record<AbilityKey, DerivedSave>;
  /** Stone of Good Luck + Blessing of Protection. */
  deathSave: { bonus: Total; roll: RollVerdict };
  /** Concentration save: CON save with War Caster advantage. */
  concentrationSave: { bonus: Total; roll: RollVerdict };

  skills: Record<SkillKey, DerivedSkill>;
  tools: DerivedTool[];

  initiative: { bonus: Total; roll: RollVerdict };
  passives: { perception: Total; insight: Total; investigation: Total };
  senses: { sense: string; range: number; sourceId: string }[];

  spellcasting: { ability: AbilityKey; saveDc: Total; attackBonus: Total; attackRoll: RollVerdict };
  sneakAttack: { dice: number; average: number };

  attunement: { count: number; limit: 3; itemIds: string[] };

  cloak: {
    /** A Cloak of Displacement is worn and attuned. */
    present: boolean;
    /** Displacement is working right now. */
    on: boolean;
    suppressed: boolean;
    /** The old sheet's reasons, e.g. ['grappled/restrained', 'Exh 5 (Speed 0)']. */
    reasons: string[];
  };

  load: {
    /** Everything on his person, lb. The old sheet's "worn weight". */
    carried: number;
    /** STR x 15. */
    capacity: number;
    withinCapacity: boolean;
    bodyWeight: number;
    /** x10 while petrified. */
    effectiveBodyWeight: number;
    /** "190 lb (266 lb w/ gear)". */
    weightText: string;
    coinCount: number;
    coinWeight: number;
    totalGp: number;
    containers: { id: string; name: string; contents: number; capacity: number }[];
    /** Items with no known weight that are on his person (the UI flags them). */
    unknownWeightIds: string[];
  };

  movement: {
    mode: 'foot' | 'boots' | 'mount';
    walk: number;
    /** Boots' flying speed right now (0 when over capacity, petrified, or without the boots). */
    fly: number;
    /** The same flying speed before exhaustion halves it or he is immobilized (the old sheet's `bootsFly`). */
    flyBase: number;
    hover: boolean;
    mountFly: number;
    immobilized: boolean;
    halved: boolean;
    /** The old sheet's speed text: "30' · Fly 30'", "30' (On Foot)", "Pegasus Fly 90'", "0' (Steady Aim)", "0' (Immobilized)". */
    text: string;
  };

  /** Pools with their maxima resolved. The Ring of Spell Storing appears here as a derived pool (id 'ring-levels'). */
  resources: DerivedResource[];
  ring: { itemId: string; levelsStored: number; capacity: number; spells: { spell: string; name: string; level: number; count: number }[] } | null;

  resistances: { damage: DamageType | 'all'; sourceId: string | null; label: string; temporary: boolean }[];

  /** For each spell he can cast right now: where from, and how many times. */
  casting: {
    spell: string;
    sources: { kind: 'slot' | 'ring' | 'scroll' | 'item' | 'at-will'; id: string | null; label: string; available: number; components: 'none' | 'normal'; blockedBy: string | null }[];
  }[];

  attacks: DerivedAttack[];

  /** null when the character has no mount. */
  mount: { ac: number; shieldShared: boolean; hp: number; maxHp: number } | null;

  /** Text lines for whatever is active, for the status strip (conditions, states, timed effects). */
  active: { id: string; label: string; kind: 'condition' | 'self-state' | 'target-state' | 'effect' | 'concentration'; text: string | null }[];
}

export type Derive = (character: Character) => Derived;

/**
 * The old sheet's derived fields under their old names, computed from the new Derived, so the
 * parity tests can compare with tests/oracle/fixtures.json field by field.
 */
export interface LegacyDerivedView {
  lv: number;
  pb: number;
  tier: number;
  sorcLv: number;
  ftrLv: number;
  rogLv: number;
  strMod: number;
  dexMod: number;
  conMod: number;
  intMod: number;
  wisMod: number;
  chaMod: number;
  stone: number;
  gift: number;
  attunedCount: number;
  armorBase: number;
  armorDex: number;
  shieldHeld: boolean;
  shieldAc: number;
  styleAc: number;
  cover: number;
  miscAc: number;
  shieldSpell: number;
  baseAc: number;
  totalAc: number;
  acFormula: string;
  baseMaxHp: number;
  effMaxHp: number;
  maxHpRuleHp: number;
  phbAvgHp: number;
  exh: number;
  hasAlert: boolean;
  hasTough: boolean;
  hasEvasion: boolean;
  hasReliableTalent: boolean;
  hasStudentOfWar: boolean;
  hasElegantManeuver: boolean;
  oilActive: boolean;
  cloakSuppressed: boolean;
  cloakSuppressReasons: string[];
  cloakEffectiveOn: boolean;
  isPetrified: boolean;
  coinCount: number;
  coinWt: number;
  totalGp: number;
  gearWt: number;
  bodyWt: number;
  effectiveBodyWt: number;
  rawCarryWt: number;
  strCap: number;
  hasBoots: boolean;
  bootsMode: string;
  bootsFly: number;
  walk: number;
  fly: number;
  pegFly: number;
  moveMode: string;
  speedStr: string;
  immob: boolean;
  halved: boolean;
  initBonus: number;
  spellDc: number;
  spellAtk: number;
  passPerc: number;
  passIns: number;
  passInv: number;
  stealthBonus: number;
}

export type ToLegacyDerivedView = (derived: Derived, character: Character) => LegacyDerivedView;

// ---------------------------------------------------------------------------------------------
// Rolls
// ---------------------------------------------------------------------------------------------

export type RollContext =
  | { kind: 'attack'; attackId: string }
  | { kind: 'spell-attack' }
  | { kind: 'save'; ability: AbilityKey; versus?: 'concentration' | 'charmed' | 'poison'; dc?: number }
  | { kind: 'skill'; skill: SkillKey }
  | { kind: 'tool'; toolId: string }
  /** A plain ability check with no skill (the old sheet's "STR Check" buttons). */
  | { kind: 'ability'; ability: AbilityKey }
  | { kind: 'initiative' }
  | { kind: 'death-save' }
  /**
   * The mount's own rolls: never touched by Chadwick's modes, conditions, Bless, Lucky or Favored.
   * A save without `ability` is the old sheet's one button for the mount's best saves ("DEX/WIS Save (+4)").
   */
  | { kind: 'mount-save'; ability?: AbilityKey }
  | { kind: 'mount-attack' };

/** Everything decided before dice are thrown. */
export interface RollPlan extends RollVerdict {
  context: RollContext;
  title: string;
  bonus: Total;
  /** Extra dice added to the d20 result: Bless 1d4 (attacks, saves, death saves), Guidance 1d4 (checks). */
  extraDice: { label: string; dice: DiceTerm; sourceId: string }[];
  /** Clockwork Amulet armed and charged: no d20, the die counts as 10. Disadvantage still blocks Sneak Attack. */
  flat10: boolean;
  /** Reliable Talent applies: a kept die below 10 counts as 10. */
  reliableTalent: boolean;
  /** Non-empty = no roll, the save fails. */
  autoFail: ConditionId[];
  dc: number | null;
  /** Only for attacks. */
  sneakAttack: SneakAttackVerdict | null;
  /** What making this roll uses up or marks. `steadyAim` is only ever true when Rulings.steadyAimLastsUntilNewTurn is off. */
  consumes: { inspiration: boolean; hidden: boolean; guidance: boolean; clockworkCharge: boolean; steadyAim?: boolean };
  marks: 'action' | 'reaction' | null;
  /** Ids of the pools this roll can draw on, read from the Character when it was planned (null = he has no such pool). */
  pools: { clockwork: string | null; lucky: string | null; favored: string | null };
  /** Death saves only: the pips marked when the roll was planned. */
  deathSaves?: { successes: number; failures: number };
  /** Mount attacks only: the damage, which the old sheet rolls together with the d20. `critDoubles`: a natural 20 doubles its dice (off while Rulings.mountCritKeepsNormalDice is on). */
  mountAttack?: { name: string; damage: DiceTerm[]; flat: number; damageType: DamageType; critDoubles: boolean };
}

/** The state changes that committing one roll makes. Applied by `applyRoll` (src/engine/rolls). */
export interface RollChanges {
  /** Inspiration is spent. */
  inspiration: boolean;
  /** The Hidden state ends. */
  hidden: boolean;
  /** The Steady Aim state ends (only when Rulings.steadyAimLastsUntilNewTurn is off). */
  steadyAim: boolean;
  /** Guidance, and concentration on it, ends. */
  guidance: boolean;
  /** The Clockwork Amulet is disarmed and this pool loses one charge. */
  clockworkPool: string | null;
  marks: 'action' | 'reaction' | null;
  /** Limited uses spent on the roll afterwards (Lucky, Favored by the Gods). */
  spend: { pool: string; amount: number }[];
  /**
   * Death saves: pips to add (negative to take back, when a Lucky or Favored re-marks them),
   * and on a natural 20 `revive`: at least 1 HP and all pips cleared.
   */
  deathSave: { successes: number; failures: number; revive: boolean } | null;
}

export interface RollResult {
  plan: RollPlan;
  /** The dock title: the plan's title, plus " (Lucky)" or " + Favored" once those are used. */
  title: string;
  /** Every d20 thrown, in order. */
  d20s: number[];
  /** The die that counts, before Reliable Talent. */
  kept: number;
  /** The die value used (10 with Reliable Talent or the Clockwork Amulet). */
  used: number;
  extra: { label: string; rolls: number[]; total: number }[];
  total: number;
  natural20: boolean;
  natural1: boolean;
  /** Attack natural 20. */
  critical: boolean;
  /** Versus `plan.dc`, when there is one. */
  passed: boolean | null;
  /** The old sheet's tag: 'NAT 20 CRIT!', 'NAT 1', 'PASS DC 15', 'FAIL DC 15', 'RELIABLE 10', 'DISADV', '3d20↑ EA', '2d20↑ ADV', 'FLAT 10', 'AUTO-FAIL', ''. */
  tag: string;
  /** May Favored by the Gods (+2d4) or Lucky be used on this roll. */
  canFavored: boolean;
  canLucky: boolean;
  /** The old sheet's breakdown text without markup: "2d20↓ [7] 17 +8", "1d20 [8] →10 RT +16". */
  detail: string;
  /** Colour of the tag in the old dock. */
  tone: RollTone;
  /**
   * What a damage roll paired with this attack roll goes by for Sneak Attack. The roll's own mode,
   * except that advantage is dropped after Lucky or Favored while Rulings.luckyFavoredForgetAdvantage is on.
   */
  pairedMode: RollVerdict['mode'];
  /** Dice added after the roll was made, in the order they were used. */
  boosts: { kind: 'lucky' | 'favored'; sides: number; rolls: number[] }[];
  /** What committing this result changes. A Lucky or Favored result only lists the use it spent. */
  changes: RollChanges;
  /** Mount attacks only: the damage rolled with the attack. */
  mountDamage?: { rolls: number[]; flat: number; total: number; damageType: DamageType };
}

export type RollTone = 'crit' | 'fail' | 'info' | '';

export interface DamagePlan {
  attackId: string;
  title: string;
  crit: boolean;
  terms: DamageTerm[];
  flat: Total;
  sneakAttack: SneakAttackVerdict;
  /** Absorb Elements +1d6 is waiting and this is a melee hit. */
  absorbRider: boolean;
  /** Buttons to offer afterwards. */
  followUps: FollowUpKey[];
  /** The attack roll this damage belongs to (a d20 roll of the same attack row), else null. */
  paired: RollResult | null;
  /** Save-based rows that are a spell (Mind Sliver): the save the target makes. Such a roll never crits and adds no riders. */
  save: { ability: AbilityKey; dc: number } | null;
  /** Non-null: the roll is refused, with this message (a verbal spell inside Silence). */
  blockedBy: string | null;
  /** How many leading terms come before the flat modifier in the breakdown (the weapon's own dice). */
  flatAfter: number;
  changes: DamageChanges;
  /** Rules this roll bends (Sneak Attack applied by hand). Absent = none. */
  warnings?: RuleWarning[];
}

export type FollowUpKey = 'booming-blade-move' | 'green-flame-splash';

/** The state changes that committing one damage roll makes. Applied by `applyDamageRoll` (src/engine/rolls). */
export interface DamageChanges {
  /** Sneak Attack dice were added: the "used this turn" marker is set. */
  sneakAttack: boolean;
  /** The Absorb Elements rider was added: its timed effect ends. */
  absorb: boolean;
  /** "Crit next" was armed: it is switched off. */
  critNext: boolean;
  /** A save-based cantrip is the action itself. */
  marks: 'action' | null;
  /** Sneak Attack was set to apply on this roll by hand: the setting is used up. Absent = false. */
  sneakAttackForce?: boolean;
}

export interface DamageResult {
  plan: DamagePlan;
  title: string;
  /** One entry per term of the plan, in order (already doubled on a crit where the term doubles; empty when the term rolls nothing). */
  rolls: { label: string; sides: number; rolls: number[]; total: number }[];
  total: number;
  /** The old sheet's breakdown text: "2d8[1+4] P + 5 + 2d8[4+6] BB Th + 6d6[3+5+4+2+1+4] SA". */
  detail: string;
  /** 'DMG', 'CRIT 2× DICE', or for a save-based cantrip the save: 'DC 14 INT'. */
  tag: 'DMG' | 'CRIT 2× DICE' | (string & {});
  tone: RollTone;
  changes: DamageChanges;
}

/** Returns a float in [0, 1). A die of n sides is floor(rng() * n) + 1, as in the old sheet. */
export type Rng = () => number;

export interface RollEngine {
  /** Advantage/disadvantage and reasons only (the old evaluateRollMods). */
  evaluateRoll(character: Character, context: RollContext): RollVerdict;
  planRoll(character: Character, context: RollContext): RollPlan;
  rollD20(plan: RollPlan, rng: Rng): RollResult;
  planDamage(character: Character, attackId: string, options?: { crit?: boolean; afterRoll?: RollResult }): DamagePlan;
  rollDamage(plan: DamagePlan, rng: Rng): DamageResult;
  /** Lucky: one more d20. On a roll that had disadvantage, the best of all three dice counts (PHB p. 167). */
  applyLucky(result: RollResult, character: Character, rng: Rng): RollResult;
  /** Favored by the Gods: +2d4 to the total. */
  applyFavored(result: RollResult, rng: Rng): RollResult;
  /** One-line receipt for the AI DM, the old "[ROLL] ..." format. */
  rollReceipt(character: Character, roll: RollResult, damage?: DamageResult): string;
  /** One-line "[STATE] ..." snapshot for the AI DM. */
  stateSnapshot(character: Character): string;
}

// ---------------------------------------------------------------------------------------------
// Rules commands: state changes that carry rules. Built with defineCommand (src/store/commands.ts)
// so they get undo and a log line like every other change.
// ---------------------------------------------------------------------------------------------

export type SpellSource =
  | { kind: 'slot' }
  | { kind: 'ring'; itemId: string }
  | { kind: 'scroll'; itemId: string }
  | { kind: 'item'; itemId: string }
  /** The old sheet's one-click order: the Ring if it holds the spell, else a spell slot (`pickSpellSource` in src/engine/commands). */
  | { kind: 'auto' };

export interface RulesCommands {
  /** Temp HP first, then HP. 'half' and 'quarter' round down at each step. Death Ward turns 0 into 1. Any damage switches the Cloak off and prompts a concentration save at DC max(10, floor(damage / 2)). */
  applyDamage(args: { amount: number; mode?: 'full' | 'half' | 'quarter' }): Command;
  heal(args: { amount: number }): Command;
  setTempHp(args: { amount: number }): Command;
  /** Uses one of a consumable item, wherever it is (the log says what getting it out costs). */
  useItem(args: { itemId: string }): Command;
  /** Casts a known or stored spell from a chosen source and applies its tracked effect (Shield, Absorb Elements, Bless...). Refuses verbal spells in Silence unless the source needs no components. */
  castSpell(args: { spell: string; source: SpellSource }): Command;
  /** Puts a spell into the Ring of Spell Storing (costs a slot when he casts it himself). */
  storeSpellInRing(args: { itemId: string; spell: string; level: number; fromSlot: boolean }): Command;
  secondWind(args: void): Command;
  ravenQueenStep(args: void): Command;
  /** `fallback`: when that size is spent, take the next size that has dice (the old dice pad's button). `rolled`: a die already thrown elsewhere, used instead of rolling. */
  spendHitDie(args: { die: 'd6' | 'd8' | 'd10'; fallback?: boolean; rolled?: number }): Command;
  toggleCondition(args: { id: ConditionId }): Command;
  toggleSelfState(args: { id: SelfStateId }): Command;
  toggleTargetState(args: { id: TargetStateId }): Command;
  setCover(args: { cover: 0 | 2 | 5 }): Command;
  setExhaustion(args: { level: number }): Command;
  setConcentration(args: { on: ConcentrationId | null }): Command;
  setRollMode(args: { mode: RollMode }): Command;
  setMovementMode(args: { mode: 'foot' | 'boots' | 'mount' }): Command;
  toggleEconomy(args: { slot: 'action' | 'bonus' | 'reaction' | 'sneakAttack' }): Command;
  /** Start of his turn: clears the turn economy and one-turn effects, re-enables the Cloak unless suppressed. */
  newTurn(args: void): Command;
  shortRest(args: void): Command;
  /** 4-hour trance. `storeUnusedSlots`: spells to put in the Ring from slots he did not use, before resting. */
  longRest(args: { storeUnusedSlots?: { spell: string; level: number }[] }): Command;
  setAbilityScore(args: { ability: AbilityKey; score: number }): Command;
  setFightingStyle(args: { style: 'blind-fighting' | 'defense' }): Command;
  /** Applies a roadmap level: class label, max HP, hit dice, sneak dice, DEX, expertise, features, pools, attacks. */
  applyLevel(args: { level: number }): Command;
  /** Records a finished roll (and what it used up) in the log. */
  commitRoll(args: { roll: RollResult; damage?: DamageResult }): Command;
}
