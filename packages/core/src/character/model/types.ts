/**
 * Character model, schema version 3.
 *
 * One record per thing. Everything here is plain JSON (no classes, no Dates, no undefined
 * inside arrays). Ids are stable kebab-case strings; rules key off ids, effect types and
 * `special` keys, never off display names or array positions.
 *
 * See docs/ARCHITECTURE.md for the reasoning and the list of intended differences from the
 * old single-file sheet.
 */

export const SCHEMA_VERSION = 3 as const;

// ---------------------------------------------------------------------------------------------
// Basics
// ---------------------------------------------------------------------------------------------

export type AbilityKey = 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';

export type SkillKey =
  | 'acrobatics'
  | 'animal-handling'
  | 'arcana'
  | 'athletics'
  | 'deception'
  | 'history'
  | 'insight'
  | 'intimidation'
  | 'investigation'
  | 'medicine'
  | 'nature'
  | 'perception'
  | 'performance'
  | 'persuasion'
  | 'religion'
  | 'sleight-of-hand'
  | 'stealth'
  | 'survival';

/** 0 = not proficient, 1 = proficient, 2 = expertise. */
export type ProfRank = 0 | 1 | 2;

export type ConditionId =
  | 'surprised'
  | 'prone'
  | 'frightened'
  | 'poisoned'
  | 'restrained'
  | 'blinded'
  | 'invisible'
  | 'grappled'
  | 'charmed'
  | 'deafened'
  | 'incapacitated'
  | 'paralyzed'
  | 'stunned'
  | 'petrified'
  | 'unconscious';

export type SelfStateId =
  | 'hidden'
  | 'steady-aim'
  | 'dodging'
  | 'lightly-obs'
  | 'heavy-fog'
  | 'heavy-obsc-far'
  | 'mounted'
  | 'squeezing'
  | 'silence'
  | 'underwater'
  | 'oil-fom';

export type TargetStateId =
  | 'target-adv'
  | 'target-prone-near'
  | 'target-prone-far'
  | 'ally-5ft'
  | 'crowded-melee'
  | 'long-range';

export type RollMode = 'normal' | 'adv2' | 'adv' | 'disadv';

/** A die term such as 3d6. `count` may be negative for subtracted dice in custom formulas. */
export interface DiceTerm {
  count: number;
  sides: number;
}

// ---------------------------------------------------------------------------------------------
// Effects: what an item or feature does mechanically
// ---------------------------------------------------------------------------------------------

/**
 * What a roll is, for `advantage` effects.
 * `skill:<SkillKey>`, `save:<AbilityKey>` and `tool:<name>` are open-ended on purpose.
 */
export type RollTag =
  | 'attack'
  | 'initiative'
  | 'concentration'
  | 'death-save'
  | 'save-vs-charmed'
  | 'save-vs-poison'
  | `skill:${SkillKey}`
  | `save:${AbilityKey}`
  | `tool:${string}`;

/**
 * Extra requirement for one effect, on top of the owner being active
 * (see docs/ARCHITECTURE.md "When effects apply").
 */
export type EffectWhen =
  | 'held' // the item is in main-hand or off-hand
  | 'attuned' // the item is attuned
  | 'armored' // an item with an ac.base effect is worn
  | 'load-within-capacity'; // carried load <= STR x 15

export type DamageType =
  | 'acid'
  | 'bludgeoning'
  | 'cold'
  | 'fire'
  | 'force'
  | 'lightning'
  | 'necrotic'
  | 'piercing'
  | 'poison'
  | 'psychic'
  | 'radiant'
  | 'slashing'
  | 'thunder';

export type AttackRange =
  | { kind: 'melee'; reach: number }
  | { kind: 'ranged'; normal: number; long: number }
  | { kind: 'thrown'; reach: number; normal: number; long: number };

/** Weapon data. The engine adds ability modifier, proficiency and situational modifiers. */
export interface AttackProfile {
  /** 'finesse' = the better of STR and DEX. */
  ability: AbilityKey | 'finesse';
  magicBonus: number;
  damage: DiceTerm[];
  damageType: DamageType;
  range: AttackRange;
  /** PHB weapon properties in lower case: finesse, light, thrown, two-handed, heavy, ammunition. */
  properties: string[];
  silvered: boolean;
  /** Item id of the ammunition this weapon draws from, if any. */
  ammunition: string | null;
}

/** How a consumable behaves when used. */
export type ConsumableUse =
  | { kind: 'heal'; dice: DiceTerm[]; flat: number }
  | { kind: 'timed-effect'; effect: TimedEffectKey; duration: Duration }
  | { kind: 'self-state'; state: SelfStateId; duration: Duration }
  | { kind: 'thrown-splash'; dice: DiceTerm[]; damageType: DamageType; note: string }
  | { kind: 'manual' };

/** Named behaviours the engine implements by key. Add a key here before using it in data. */
export type SpecialKey =
  | 'cloak-of-displacement'
  | 'clockwork-amulet'
  | 'ring-of-spell-storing'
  | 'sentinel-shield'
  | 'shadow-step-boots'
  | 'stone-of-good-luck'
  | 'oil-of-slipperiness'
  | 'death-ward'
  | 'bag-of-holding'
  | 'masque-charm'
  | 'shiftweave'
  | 'sneak-attack'
  | 'steady-aim'
  | 'cunning-action'
  | 'rakish-audacity'
  | 'fancy-footwork'
  | 'uncanny-dodge'
  | 'elven-accuracy'
  | 'lucky'
  | 'war-caster'
  | 'favored-by-the-gods'
  | 'second-wind'
  | 'blessing-of-the-raven-queen'
  | 'blind-fighting'
  | 'defense-style'
  | 'trance'
  | 'evasion'
  | 'action-surge'
  | 'battle-master'
  | 'student-of-war'
  | 'panache'
  | 'alert'
  | 'reliable-talent'
  | 'tough'
  | 'elegant-maneuver'
  | 'find-greater-steed'
  | 'archery-style'
  | 'dueling-style'
  | 'thrown-weapon-style'
  | 'unarmed-fighting'
  | 'agonizing-blast'
  | 'observant'
  | 'medium-armor-master'
  | 'heavy-armor-master';

export type Effect =
  /** Armor / Unarmored / Natural AC: AC = base + DEX (capped by dexCap) + optional extra ability mod (e.g. CON/WIS). */
  | { type: 'ac.base'; base: number; dexCap: number | null; ability?: AbilityKey; allowsShield?: boolean }
  | { type: 'ac.bonus'; value: number; when?: EffectWhen[] }
  /** `saves` omitted = all six. `deathSaves` says whether death saves get it too. */
  | { type: 'save.bonus'; value: number; saves?: AbilityKey[]; deathSaves: boolean }
  /** Ability checks: skills, tools and initiative. */
  | { type: 'check.bonus'; value: number }
  /** A number, or an ability whose modifier is added. */
  | { type: 'initiative.bonus'; value: number | AbilityKey }
  | { type: 'advantage'; on: RollTag[]; when?: EffectWhen[] }
  | { type: 'speed'; mode: 'walk' | 'fly' | 'swim' | 'climb'; value: number; hover?: boolean; when?: EffectWhen[] }
  | { type: 'sense'; sense: 'darkvision' | 'blindsight' | 'truesight' | 'tremorsense'; range: number }
  | { type: 'resistance'; damage: DamageType | 'all' }
  /**
   * Provenance only: says where a proficiency comes from. `Character.proficiencies` is the
   * single source of truth for what is proficient; the engine never adds these again.
   */
  | {
      type: 'proficiency';
      category: 'save' | 'skill' | 'tool' | 'armor' | 'weapon' | 'language';
      value: string;
      rank?: ProfRank;
    }
  /** Provenance only: an ability increase already included in `Character.abilities`. */
  | { type: 'ability.increase'; ability: AbilityKey; value: number }
  /** This owner provides the resource pool with that id. */
  | { type: 'resource'; pool: string }
  | { type: 'attack'; profile: AttackProfile }
  /**
   * Lets the owner cast a spell. components 'none' = no V, S or M (Ring of Spell Storing,
   * spellwrought tattoos); 'normal' = the spell's own components.
   * consumes: 'item' = one of the item is used up; 'pool' = spends the linked resource.
   */
  | { type: 'cast'; spell: string; components: 'none' | 'normal'; consumes: 'item' | 'pool' | 'nothing' }
  | { type: 'consumable'; use: ConsumableUse; action: ActionCost }
  | { type: 'special'; key: SpecialKey };

export type ActionCost = 'action' | 'bonus' | 'reaction' | 'free' | 'object' | 'none';

// ---------------------------------------------------------------------------------------------
// Items and where they are
// ---------------------------------------------------------------------------------------------

export type SlotId =
  | 'main-hand'
  | 'off-hand'
  | 'armor'
  | 'cloak'
  | 'neck'
  | 'finger'
  | 'feet'
  | 'belt'
  | 'pocket'
  | 'worn'
  | 'skin';

/**
 * Exactly one of these:
 * - slot:      on Chadwick in a named place (counts toward load, effects active)
 * - carried:   on Chadwick but not in a slot (counts toward load, effects not active)
 * - container: inside another item (the Bag of Holding)
 * - stash:     left somewhere off his person (a `Place`)
 * - unplaced:  the old sheet never said where it is; Charlie places it
 */
export type ItemLoc =
  | { slot: SlotId }
  | { carried: true }
  | { container: string }
  | { stash: string }
  | { unplaced: true };

export type ItemKind =
  | 'weapon'
  | 'armor'
  | 'shield'
  | 'wondrous'
  | 'ring'
  | 'potion'
  | 'scroll'
  | 'tattoo'
  | 'tool'
  | 'gear'
  | 'ammo'
  | 'coin'
  | 'container'
  | 'clothing'
  | 'mount';

export type Rarity = 'mundane' | 'common' | 'uncommon' | 'rare' | 'very-rare' | 'legendary' | 'artifact';

/**
 * Where the unit weight came from.
 * - sheet: the old sheet stated it
 * - phb:   the old sheet gave none; taken from the 2014 PHB equipment table
 * - split: an equal share of one bundled row of the old sheet
 * - user:  typed in by Charlie in this app
 * - none:  weightless, or nothing states a weight (then `weight` is null or 0)
 */
export type WeightSource = 'sheet' | 'phb' | 'split' | 'user' | 'none';

/**
 * Where a record's content comes from. Absent = as it was built (the books, or the old sheet).
 * 'homebrew' = written or changed at the table; it is the same record type and the rules treat it
 * the same way (ARCHITECTURE "Content is data").
 */
export type RecordOrigin = 'official' | 'homebrew';

/**
 * The colour territory a record prints in, when it says so itself: healing (heal), spell sources
 * and planar magic (arcane), armor and wards (defence), attacks and harm (offence), the turn and
 * its rerolls (tempo). Absent = decided by what the record does (its effects, its damage, its
 * kind: src/ui/theme/territory.ts). A homebrew pool, feature or item whose effects say nothing
 * sets it here, through the same update commands as any other field.
 */
export type RecordTerritory = 'heal' | 'arcane' | 'defence' | 'offence' | 'tempo';

export interface StoredSpell {
  /** Spell id when the spell has a record in `Character.spells`, else a slug of the name. */
  spell: string;
  name: string;
  level: number;
}

export interface Item {
  id: string;
  name: string;
  kind: ItemKind;
  qty: number;
  /** Weight of one, in pounds. null = no source states it; counts as 0 and the UI flags it. */
  weight: number | null;
  weightSource: WeightSource;
  rarity: Rarity | null;
  /** null = the item never needs attunement. */
  attunement: { required: boolean; attuned: boolean } | null;
  /** Key of the rules text in the glossary (kept from the old sheet). */
  ck: string | null;
  note: string | null;
  /** Book reference as the old sheet gives it, e.g. "DMG p. 158". */
  source: string | null;
  loc: ItemLoc;
  effects: Effect[];
  /** Its colour territory, when its kind and effects cannot say (see RecordTerritory). null = cleared. */
  territory?: RecordTerritory | null;
  /** Only on containers. */
  container?: {
    capacityLb: number;
    /** false = contents add nothing to carried load (Bag of Holding). */
    contentsCountTowardLoad: boolean;
    /** What it costs to take something out. */
    retrieveCost: ActionCost;
  };
  /** Only on the Ring of Spell Storing: the spells in it are the single source of truth. */
  storage?: {
    capacityLevels: number;
    stored: StoredSpell[];
    /** Free text kept from the old sheet (planned upgrades). */
    note: string | null;
  };
  /** Only on coins. */
  coin?: { denomination: 'cp' | 'sp' | 'ep' | 'gp' | 'pp'; gpValue: number };
  /** A picture of the item the player added (a data: URL). Absent or null = none. */
  image?: string | null;
  origin?: RecordOrigin;
  /** Traceability to the old sheet. Never used by rules. */
  legacy?: {
    /** Row id, counter or text field this record came from. */
    from: string;
    /** Name of the bundled row, when this record is one part of it. */
    rowName?: string;
    /** Weight of the whole bundled row. */
    rowWeight?: number;
    /** The row's own note, verbatim, when it described several items at once. */
    rowNote?: string;
    /** Extra legacy notes that did not fit `note` (e.g. the second Death Ward row). */
    notes?: string[];
  };
}

/** A place off his person where items can be left. */
export interface Place {
  id: string;
  name: string;
  note: string | null;
}

// ---------------------------------------------------------------------------------------------
// Features, spells, attacks, resources
// ---------------------------------------------------------------------------------------------

export type FeatureSourceKind = 'class' | 'subclass' | 'race' | 'feat' | 'background' | 'gift' | 'custom';

/**
 * How a feature is used, when it is something he does (Misty Step from a feat, Second Wind, Action
 * Surge, a homebrew boon): what it costs, the pool it spends and the dice it rolls. Bonus-action
 * and reaction cards are built from it, and `useFeature` carries it out for any character.
 */
export interface FeatureActivation {
  cost: ActionCost;
  /** Pool spent per use. Absent: the pool the feature itself provides (its `resource` effect), if any. */
  pool?: string;
  /** Healing rolled and applied on use, e.g. "1d10+3". */
  heal?: string;
  /** Dice rolled and reported on use (damage, a bonus), e.g. "2d6". */
  roll?: string;
  /** Choices offered when it is used (Cunning Action: Dash, Disengage, Hide). */
  options?: string[];
}

export interface Feature {
  id: string;
  name: string;
  source: { kind: FeatureSourceKind; label: string; level?: number };
  ck: string | null;
  /** One line, plain text. */
  brief: string;
  /** Longer rules text from the old sheet; may contain its HTML and {{key|label}} links. */
  detail: string | null;
  /** For features that are a pick among options (Fighting Style). */
  choice?: string;
  effects: Effect[];
  /** How it is used, when it is used (see FeatureActivation). */
  activation?: FeatureActivation;
  /** Its colour territory, when its effects cannot say (see RecordTerritory). null = cleared. */
  territory?: RecordTerritory | null;
  origin?: RecordOrigin;
  legacy?: { from: string; rowName?: string };
}

export type SpellSchool = 'abjuration' | 'conjuration' | 'divination' | 'enchantment' | 'evocation' | 'illusion' | 'necromancy' | 'transmutation';

export interface Spell {
  id: string;
  name: string;
  level: number;
  /** School of magic (a universal 5e tag: marks and effects key on it). Absent = not recorded. */
  school?: SpellSchool;
  /** true = one of his Sorcerer spells (castable with a slot; cantrips at will). */
  known: boolean;
  /** How he has it: "Sorcerer 1", "Divine Magic (Law)", or null for spells only reachable through an item. */
  knownVia: string | null;
  /** 'long' = longer than one action (minutes). null = not stated (spells added by hand). */
  castingTime: ActionCost | 'long' | null;
  concentration: boolean;
  /** null = only ever cast through an item that needs no components. `material` is the old sheet's wording, or null when it names none. */
  components: { v: boolean; s: boolean; m: boolean; material: string | null } | null;
  /** The old sheet's one-line summary, verbatim (e.g. "1 React · Self · V,S · 1 rd"). */
  meta: string | null;
  ck: string | null;
  brief: string | null;
  detail: string | null;
  origin?: RecordOrigin;
  legacy?: { from: string; name?: string };
}

/**
 * A row in the attack list. Built-in rows point at a weapon item and/or a spell and the
 * engine computes hit and damage from those. Custom rows carry their own formula.
 */
export interface AttackEntry {
  id: string;
  name: string;
  kind: 'melee' | 'ranged' | 'save';
  /** Item id of the weapon used, if any. */
  weapon: string | null;
  /** Spell id of the cantrip or spell that rides on or is the attack, if any. */
  spell: string | null;
  /** How it is taken. 'reaction' for the War Caster opportunity attack. */
  cost: ActionCost;
  /** Engine behaviour key for the built-in rows; null for custom rows. */
  builtin:
    | 'booming-blade'
    | 'green-flame-blade'
    | 'war-caster-oa'
    | 'riposte-brace'
    | 'mind-sliver'
    | 'longbow'
    | 'dagger'
    | null;
  sneak: boolean;
  /** Elven Accuracy applies (DEX/INT/WIS/CHA attack roll). */
  elven: boolean;
  ck: string | null;
  note: string;
  /** Only for custom rows (see CustomAttack). */
  custom: CustomAttack | null;
  origin?: RecordOrigin;
  legacy?: { from: string };
}

/**
 * The formula of a row the player wrote. `stat`: the ability whose modifier is added to hit and
 * damage; 'SAVE' = a save-based attack against the spell save DC; 'none' = no ability, only
 * `bonus`. `bonus` is added to hit and damage (a magic weapon's +1, or the whole flat bonus).
 * The optional fields describe the attack for the screen, the receipts and the effects; absent
 * means not stated.
 */
export interface CustomAttack {
  stat: AbilityKey | 'SAVE' | 'none';
  bonus: number;
  /** Damage formula as typed: "1d8+3", "2d6 + 1d4". The ability modifier is added by the engine. */
  damage: string;
  /** false = the proficiency bonus is not added to hit. Absent = added (the old sheet's rows). */
  proficient?: boolean;
  /** Damage types, in the order of the dice in `damage`; one type covers every die. */
  damageTypes?: DamageType[];
  /** Range as text: "5 ft", "80/320 ft". */
  range?: string;
  /** Weapon properties in lower case: finesse, light, thrown, two-handed, heavy, ammunition, reach, loading, versatile. */
  properties?: string[];
  /** Extra rolls that follow a hit (Booming Blade's move damage, a poison's extra dice). */
  riders?: AttackRider[];
  /** For 'SAVE' rows: which saving throw the target makes. */
  saveAbility?: AbilityKey;
}

export interface AttackRider {
  id: string;
  name: string;
  /** Dice formula: "2d8", "1d6+2". */
  dice: string;
  damageType?: DamageType | null;
  /** When it applies, in plain words: "if the target moves 5 ft or more". */
  note?: string;
}

export type Recharge = 'short' | 'long' | 'dawn' | 'dusk' | 'manual';

export interface ResourcePool {
  id: string;
  name: string;
  /** The pool holds spell slots of this level (1 to 9). Absent: read from an id ending "-slots-N", else not slots. */
  slotLevel?: number;
  owner: { kind: 'feature' | 'item'; id: string };
  /** 'pb' = equals the proficiency bonus. */
  max: number | 'pb';
  cur: number;
  /** What the rules text says. */
  recharge: Recharge;
  /** What the old sheet's rest buttons did with it; parity tests use this. */
  legacyRest: 'short' | 'long' | 'manual';
  /** Key of this pool in the old sheet's `trackers` object. */
  legacyKey: string;
  ck: string | null;
  /** Size of the die when the pool is dice (Superiority Dice). */
  die?: number;
  /** Its colour territory, when its owner's effects cannot say (see RecordTerritory). null = cleared. */
  territory?: RecordTerritory | null;
  origin?: RecordOrigin;
}

// ---------------------------------------------------------------------------------------------
// Live state
// ---------------------------------------------------------------------------------------------

export type HitDieSize = 'd6' | 'd8' | 'd10' | 'd12';

export interface Vitals {
  hp: number;
  maxHp: number;
  temp: number;
  hitDice: {
    d6: { cur: number; max: number };
    d8: { cur: number; max: number };
    d10: { cur: number; max: number };
    d12?: { cur: number; max: number };
  };
  deathSaves: { successes: number; failures: number };
  exhaustion: number;
  inspiration: boolean;
}

export type Duration =
  | { kind: 'until-next-turn' } // ends at the start of his next turn
  | { kind: 'rounds'; total: number; left: number }
  | { kind: 'minutes'; total: number }
  | { kind: 'hours'; total: number }
  | { kind: 'until-triggered' } // ends when it fires (Death Ward, Absorb Elements rider)
  | { kind: 'manual' };

export type TimedEffectKey =
  | 'shield-spell' // +5 AC
  | 'raven-queen-resistance' // resistance to all damage until his next turn
  | 'potion-of-invulnerability' // resistance to all damage, 1 minute
  | 'resistance-all-unknown' // migrated "Resist ALL" flag whose source the old sheet did not record
  | 'absorb-elements' // +1d6 on the next melee hit
  | 'death-ward'
  | 'antitoxin'; // advantage on saves against poison, 1 hour

export interface TimedEffect {
  id: string;
  key: TimedEffectKey;
  /** Item, feature or spell id that caused it, when known. */
  sourceId: string | null;
  duration: Duration;
}

/** Concentration targets the old sheet knows about, or any other spell name. */
export type ConcentrationId =
  | 'bless'
  | 'guidance'
  | 'wall-of-force'
  | 'greater-invis'
  | 'pass-without-trace'
  | 'ring'
  | (string & {});

export interface CombatState {
  conditions: ConditionId[];
  selfStates: SelfStateId[];
  targetStates: TargetStateId[];
  cover: 0 | 2 | 5;
  concentration: ConcentrationId | null;
  economy: { action: boolean; bonus: boolean; reaction: boolean; sneakAttack: boolean };
  rollMode: RollMode;
  effects: TimedEffect[];
  /** false after taking damage, until the start of his next turn. */
  cloakOn: boolean;
  /** Master switch for adding Sneak Attack dice to damage rolls. false = hold it for later. */
  sneakAttackOn: boolean;
  /**
   * Add Sneak Attack dice to the next damage roll even when the rules would not (the "Apply"
   * setting of the Sneak Attack control). Used up by that roll; the roll reports a rule warning.
   * Absent = false.
   */
  sneakAttackForce?: boolean;
  /** Treat the next damage roll as a critical hit. */
  critNext: boolean;
  /** Clockwork Amulet armed for the next attack roll. */
  clockworkArmed: boolean;
  /**
   * Spend Inspiration on the next attack, check or save. Only read while
   * Rulings.inspirationAppliesAutomatically is off (with it on, having Inspiration is enough).
   * Absent = false.
   */
  spendInspirationNext?: boolean;
  /**
   * A concentration save that damage has called for and that is not settled yet (the old sheet's
   * alert under the HP box). Absent or null = none pending. Set by the damage command, cleared when
   * he keeps or drops concentration.
   */
  concentrationCheck?: ConcentrationCheck | null;
}

/** DC max(10, half the damage taken), PHB p. 203. `damage` is what was taken after halving or quartering. */
export interface ConcentrationCheck {
  dc: number;
  damage: number;
  /**
   * The alert was answered (kept, dropped, or concentration ended). The DC stays for the next
   * concentration save until damage sets a new one, as the old page's `pendingConcDc` did (legacy 4252, 4273, 4284).
   */
  dismissed?: boolean;
}

export interface Movement {
  /** On foot, flying with an item that gives a fly speed, or riding the mount. */
  mode: 'foot' | 'boots' | 'mount';
  /** How the boots' flight is ruled. 'standard' is Charlie's ruling; the others are kept from the old sheet. */
  bootsMode: 'standard' | 'sprint50' | 'raw-broom';
  /** Free-text speed typed over the computed one; empty = use the computed speed. */
  speedOverride: string;
}

export interface Mount {
  id: string;
  name: string;
  /** Item id of the thing that summons it. */
  sourceItem: string | null;
  summoned: boolean;
  hp: number;
  maxHp: number;
  ac: number;
  size: string;
  creatureType: string;
  speed: { walk: number; fly: number };
  /** Only what the old sheet states; the rest is null until sourced. */
  abilities: Partial<Record<AbilityKey, number>>;
  saves: Partial<Record<AbilityKey, number>>;
  telepathy: string | null;
  attack: { name: string; toHit: number; damage: DiceTerm[]; flat: number; damageType: DamageType };
  /** Spells he casts on himself that also affect the mount while he rides it. */
  sharedSpells: string[];
  source: string;
}

// ---------------------------------------------------------------------------------------------
// Everything else
// ---------------------------------------------------------------------------------------------

export interface Identity {
  name: string;
  player: string;
  alignment: string;
  race: string;
  background: string;
  /** Header text for class and level, e.g. "Divine Soul 1 / Fighter 1 / Swashbuckler 5". */
  classLabel: string;
  /** Header texts kept from the old sheet. */
  experienceLabel: string;
  spellcastingLabel: string;
  details: {
    age: string;
    height: string;
    eyes: string;
    skin: string;
    hair: string;
    /** Body weight without gear. */
    bodyWeightLb: number;
  };
  roleplay: { personality: string; ideals: string; bonds: string; flaws: string };
  /** The portrait: a scaled image as a data URL (640 px on the long side), like `Item.image`. It travels with the export. */
  portrait?: string | null;
}

/**
 * One class the character has levels in. The list is the truth for class levels, hit dice per
 * level, the spellcasting ability and the saving throws of the first class (PHB p. 164: a
 * multiclass character gains the save proficiencies of the first class only).
 */
export interface CharacterClass {
  id: string;
  name: string;
  subclass?: string;
  level: number;
  /** Sides of the hit die: 6, 8, 10, 12. */
  hitDie: number;
  /** null = the class casts no spells. */
  spellcasting: AbilityKey | null;
  /** Saving throws the class gives when it is the first class. */
  saves: AbilityKey[];
}

export interface ToolProficiency {
  id: string;
  name: string;
  rank: ProfRank;
}

export interface Proficiencies {
  saves: AbilityKey[];
  skills: Record<SkillKey, ProfRank>;
  tools: ToolProficiency[];
  armor: string[];
  weapons: string[];
  languages: string[];
  /** The two floating proficiencies chosen after each trance. */
  tranceTools: [string, string];
}

export interface RoadmapLevel {
  level: number;
  classLabel: string;
  /** Class levels at this level of the plan, by class id. */
  classes: Record<string, number>;
  /** Max HP at CON 14 under the max-HP-per-level house rule, as the old sheet tabulates it. */
  hp: number;
  hitDice: { d6: number; d8: number; d10: number; d12?: number };
  sneakDice: number;
  dex: number;
  /** Thieves' Tools and Deception become Expertise (Rogue 6). */
  expertiseUpgrade: boolean;
  /** The old sheet's description; contains its HTML and {{key|label}} links. */
  description: string;
}

export interface Campaign {
  /** The tracker's segment states: 0 = unfound, 1 = located, 2 = secured; one per segment. */
  rodSegments: number[];
  /** The tracker's title and segment names. Absent = the shipped tracker (src/model/catalog/campaign.ts); null = no tracker. */
  tracker?: { title: string; segments: string[] } | null;
  /** Labels he gave the campaign's text fields and the franchise section ('franchise'); absent = the shipped labels. */
  labels?: Record<string, string>;
  /** Text fields he took off the campaign panel (their text is kept). */
  hidden?: string[];
  acqRole: string;
  acqHq: string;
  /** "Waterdeep, Acq Inc & Rod of Seven Parts ledger" box of the old sheet. */
  ledger: string;
  /** DM rulings to check, one per entry. */
  rulings: string[];
  sessionNotes: string;
  combatNotes: string;
  journal: JournalEntry[];
}

export interface JournalEntry {
  id: string;
  at: number;
  title: string;
  text: string;
}

/**
 * One card of the play guide (the old sheet's "Solo Combat & Intrigue Playbook"). Text may hold
 * the old sheet's {{key|label}} rules links and HTML emphasis, and live numbers written as
 * {=expression} or {=expression|format} (src/engine/playbook.ts lists the names).
 */
export interface PlaybookCard {
  id: string;
  name: string;
  /** Category id, e.g. 'offense'; labels are in src/model/catalog/playbook.ts. */
  category: string;
  badge: string;
  when: string;
  steps: string[];
  payoff: string;
  /** The rules reference line shown under the card. */
  raw: string;
  origin?: RecordOrigin;
}

/** A number the player added by hand, with a name, so the breakdown can list it. */
export interface ManualModifier {
  id: string;
  label: string;
  value: number;
}

export type Theme = 'dark' | 'paper' | 'grimoire' | 'vellum';

export interface Settings {
  theme: Theme;
  houseRules: {
    /** Max hit die at every level instead of the PHB fixed average. Charlie's rule; stays on. */
    maxHpPerLevel: boolean;
  };
  /** Manual corrections the old sheet offered. */
  manual: {
    acMisc: number;
    /** null = follow the roadmap / Rogue level. */
    sneakDiceOverride: number | null;
    /** Base walking speed typed in by the player; replaces the speed his features give. Absent or null = from the features. */
    walkSpeed?: number | null;
    /** Feet added to the walking speed (a bonus or a penalty). Absent = 0. */
    speedBonus?: number;
    /**
     * Named armor class modifiers added by hand (a table ruling, a boon, an effect the sheet does
     * not model). Each is added to AC and listed on its own line of the breakdown. Absent = none.
     */
    acModifiers?: ManualModifier[];
  };
  /**
   * The table's rulings: switches of src/engine/rulings.ts this character plays with, by id.
   * A switch that is absent keeps the app's default (the old sheet's behaviour).
   */
  rulings?: Record<string, boolean>;
  /**
   * One-time data upgrades already applied to this save (src/model/upgrade.ts), so each runs once:
   * a record the player deleted afterwards does not come back. Absent = none.
   */
  upgrades?: string[];
}

export type LogKind =
  | 'roll'
  | 'spend'
  | 'restore'
  | 'hp'
  | 'item'
  | 'condition'
  | 'effect'
  | 'rest'
  | 'turn'
  | 'edit'
  | 'level'
  | 'system';

export interface LogEntry {
  id: string;
  at: number;
  kind: LogKind;
  /** Name of the command that produced it. */
  command: string;
  /** One readable line. */
  text: string;
}

export interface Character {
  schemaVersion: typeof SCHEMA_VERSION;
  updatedAt: number;
  identity: Identity;
  level: number;
  /**
   * The classes and their levels. Absent in older saves: the engine then reads them from the
   * class label when every part is a known class, else from the old sheet's split by level.
   */
  classes?: CharacterClass[];
  abilities: Record<AbilityKey, number>;
  proficiencies: Proficiencies;
  items: Item[];
  places: Place[];
  features: Feature[];
  spells: Spell[];
  attacks: AttackEntry[];
  resources: ResourcePool[];
  vitals: Vitals;
  combat: CombatState;
  movement: Movement;
  /** The steed or companion he rides; null = none. */
  mount: Mount | null;
  campaign: Campaign;
  /** His planned build, level 7 to 17. Data, so the plan can be edited later. */
  progression: RoadmapLevel[];
  settings: Settings;
  /** Newest last. Capped by the store. */
  log: LogEntry[];
  /** Text from an old save that could not be turned into records. Never dropped silently. */
  migrationNotes: string[];
  /** The play guide's cards. Absent = none (older saves gain the defaults once, src/model/upgrade.ts). */
  playbook?: PlaybookCard[];
}
