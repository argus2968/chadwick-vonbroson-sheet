/**
 * View model: what the screens show. Plain serialisable data, nothing about how it is computed.
 * The adapter (src/ui/view/adapter) builds it from the Character in the store and derive().
 * Components take only this plus callbacks. See docs/ADAPTER.md.
 *
 * `term` on an entity is its stable tooltip key: a glossary key when the record has rules text,
 * else a computed key ("roll:<roll id>", "card:<breakdown id>", "state:<id>", "item:<id>",
 * "feature:<id>", "pool:<id>", "spell:<id>").
 */

import type { RecordTerritory } from '../../model/types';

export type AbilityKey = 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';
export type Cost = 'action' | 'bonus' | 'reaction' | 'free';
export type Rarity = 'common' | 'uncommon' | 'rare';
export type Recharge = 'short rest' | 'long rest' | 'dawn' | 'sunset' | 'manual';
export type DamageKind = 'weapon' | 'thunder' | 'fire' | 'psychic' | 'sneak' | 'healing';

/** Universal 5e tags. Marks, impact motifs and reactive states key on these, never on a character's names. */
export type DamageType = 'acid' | 'bludgeoning' | 'cold' | 'fire' | 'force' | 'lightning' | 'necrotic' | 'piercing' | 'poison' | 'psychic' | 'radiant' | 'slashing' | 'thunder';
export type School = 'abjuration' | 'conjuration' | 'divination' | 'enchantment' | 'evocation' | 'illusion' | 'necromancy' | 'transmutation';
export type Delivery = 'melee' | 'ranged' | 'thrown' | 'spell';
export type MoveType = 'walk' | 'fly' | 'swim' | 'climb' | 'burrow';

/** One term of a bonus, e.g. "Stone of Good Luck +1". */
export interface BonusPart {
  label: string;
  value: number;
  term?: string;
}

/** Anything that rolls a d20. */
export interface RollSpec {
  id: string;
  label: string;
  kind: 'check' | 'save' | 'skill' | 'tool' | 'attack' | 'initiative';
  bonus: number;
  /** Ability the roll uses, for saves and for the rules that key on it. */
  ability?: AbilityKey;
  skill?: string;
  /** Elven Accuracy: 3d20 instead of 2d20 when the roll has advantage. */
  elvenAccuracy?: boolean;
  /** Standing source of advantage on this roll, e.g. "Sentinel Shield". */
  advantage?: string;
  attack?: { range: 'melee' | 'ranged'; id: string };
  /** What the bonus is made of, when the parts are known. They add up to `bonus`. */
  parts?: BonusPart[];
  /** Tooltip key of the number. */
  term?: string;
}

export interface DiceTerm {
  count: number;
  sides: number;
  kind: DamageKind;
  /** The 5e damage type of these dice. Left out for healing. */
  type?: DamageType;
  /** Shown on the token and in the breakdown, e.g. "thunder". */
  label: string;
  /** False for dice that never double on a critical hit. */
  critDoubles?: boolean;
}

export interface DamageSpec {
  terms: DiceTerm[];
  flat: number;
  type: string;
}

export interface Identity {
  name: string;
  /** The name split for display on two lines. */
  nameLines: string[];
  player: string;
  /**
   * The classes on the plate, from the engine's class list (never read out of the display label).
   * `name` is what the plate prints (the subclass when there is one, else the class); `id`,
   * `className` and `subclass` are the record's own fields, for the editor and the class commands.
   */
  classes: { name: string; level: number; id?: string; className?: string; subclass?: string }[];
  level: number;
  race: string;
  background: string;
  alignment: string;
  monogram: string;
  /**
   * Tooltip keys of the name plate (Milestone 3, additive): the class levels' breakdown, the race
   * (its first race feature's key), the alignment rules, the level (hit points by level).
   */
  terms?: { classes?: string; race?: string; alignment?: string; level?: string };
}

export interface MoveMode {
  id: 'foot' | 'boots' | 'mount';
  type: MoveType;
  name: string;
  speed: string;
  note: string;
}

export interface AcPart {
  label: string;
  value: number;
  term?: string;
}

export interface Vitals {
  /** Ward shown on the hit point meter while it is active, e.g. Death Ward. */
  ward: { name: string; effect: string };
  hp: number;
  hpMax: number;
  tempHp: number;
  ac: number;
  acParts: AcPart[];
  shieldSpellBonus: number;
  cloak: { name: string; term: string };
  initiative: RollSpec;
  proficiencyBonus: number;
  passives: { label: string; value: number }[];
  moveModes: MoveMode[];
  moveMode: MoveMode['id'];
  spellSaveDc: number;
  spellAttack: number;
  concentrationOptions: { id: string; name: string }[];
  /** The save rolled to keep concentration after taking damage, with any standing advantage. */
  concentrationSave: RollSpec;
  senses: { name: string; range: string; source: string }[];
}

export interface StateDef {
  id: string;
  /** Mark tag: a 5e condition name or a situation key in the mark registry. */
  tag: string;
  name: string;
  /** A shorter name for the situation matrix, where the group heading already says whose state it is. */
  short?: string;
  /** Used in most fights: set larger on the rail. */
  lead?: boolean;
  /** Tooltip key ("state:<id>"). */
  term?: string;
  /** Whether the state helps or hurts the character. Left out when it does neither. */
  valence?: 'favour' | 'harm';
  effect: string;
}

export interface StateCatalog {
  conditions: StateDef[];
  self: StateDef[];
  target: StateDef[];
}

export interface Pool {
  id: string;
  name: string;
  max: number;
  recharge: Recharge;
  term?: string;
  /** Per-pip labels, e.g. the spells stored in the Ring of Spell Storing. */
  pips?: { label: string; title: string }[];
  note?: string;
  /** 'slots' for spell slots, 'storage' for a spell-storing item's levels, else a plain pool. */
  kind?: 'pool' | 'slots' | 'storage';
  /** Set when the pool comes from a die size (Superiority Dice: 8). */
  die?: number;
  /** What the pool's owner (a feature or an item) does, as effect tags of src/ui/theme/territory.ts: its colour territory reads them. */
  tags?: string[];
  /** The territory the pool's own record names (model `territory`): it wins over the tags. */
  territory?: RecordTerritory;
}

export interface HitDie {
  die: 'd6' | 'd8' | 'd10' | 'd12';
  max: number;
  source: string;
  term?: string;
}

export interface AbilityView {
  key: AbilityKey;
  name: string;
  score: number;
  mod: number;
  roll: RollSpec;
  term?: string;
}

export interface SaveView {
  key: AbilityKey;
  name: string;
  proficient: boolean;
  roll: RollSpec;
  term?: string;
}

export interface SkillView {
  name: string;
  ability: AbilityKey;
  /** 0 none, 1 proficient, 2 expertise */
  rank: 0 | 1 | 2;
  use: string;
  roll: RollSpec;
  term?: string;
}

export interface ToolView {
  name: string;
  note: string;
  roll: RollSpec;
  /** Tool id in the character's proficiencies. */
  id?: string;
  rank?: 0 | 1 | 2;
  term?: string;
}

export interface AttackView {
  id: string;
  name: string;
  weapon: string;
  range: string;
  cost: Cost;
  delivery: Delivery;
  school?: School;
  toHit?: RollSpec;
  save?: { ability: AbilityKey; dc: number; effect: string };
  damage: DamageSpec;
  /** Sneak Attack: 'melee' can use Rakish Audacity alone; 'ranged' needs advantage or an ally. */
  sneak?: { dice: number; rule: 'melee' | 'ranged' };
  riders?: { id: string; label: string; damage: DamageSpec }[];
  notes: string[];
  term?: string;
  /** Where the weapon is, when it is not in hand. */
  where?: string;
  /** "Melee" or "Thrown" when one weapon has a row for each way of attacking with it. */
  modeLabel?: string;
  /** The weapon is in hand and can attack now. */
  ready?: boolean;
  /** What getting the weapon ready costs, when it is not ready. */
  readiness?: string;
  /** The engine's to-hit label with the dice it rolls now: "+8", "+8 3d20↑", "DC 14". */
  hitLabel?: string;
  /** Average damage including Sneak Attack when it applies, as the rules card shows it. */
  average?: number;
  /** The attack row's own id in the character (same as `id`). */
  recordId?: string;
  /** The weapon item the row attacks with. Rows that share it and carry a `modeLabel` are one weapon's modes. */
  weaponId?: string;
}

export interface BonusActionView {
  id: string;
  name: string;
  effect: string;
  term?: string;
  poolId?: string;
  options?: string[];
  heal?: DamageSpec;
  /** The feature record this action comes from. */
  featureId?: string;
  /** The territory the feature's own record names (model `territory`). */
  territory?: RecordTerritory;
}

export interface SpellSource {
  id: string;
  kind: 'slot' | 'ring' | 'scroll';
  label: string;
  count: number;
  /** Set when the source cannot be used right now as written, e.g. scrolls in the Bag of Holding. */
  caveat?: string;
  poolId?: string;
  /** The item the cast comes from (the spell-storing item, a scroll, a tattoo). */
  itemId?: string;
  /** Set when casting from this source would be refused right now (a verbal spell inside Silence). */
  blockedBy?: string;
}

export interface ReactionView {
  id: string;
  name: string;
  effect: string;
  term?: string;
  school?: School;
  sources?: SpellSource[];
  attackId?: string;
  /** A feature used as a reaction (from its activation record): useFeature carries it out. */
  featureId?: string;
  /** The pool it spends. */
  poolId?: string;
  /** The territory the feature's own record names (model `territory`). */
  territory?: RecordTerritory;
}

/** A feature in the index on the play screen: a name and a few words; the rule card holds the rest. */
export interface FeatureLine {
  /** The feature record's id. */
  id?: string;
  name: string;
  brief: string;
  source: string;
  term?: string;
}

/** Something that can be spent on a d20 roll after it is made, e.g. Lucky. */
export interface RollBoost {
  id: string;
  name: string;
  poolId: string;
  /** 'extra-d20': roll another d20 and use the higher. 'add-dice': add dice to the total. */
  kind: 'extra-d20' | 'add-dice';
  dice?: { count: number; sides: number };
  appliesTo: RollSpec['kind'][];
  /** Only offered once the roll is known to have failed or missed. */
  onFailOnly?: boolean;
  hotkey?: string;
  effect: string;
}

export interface CheckCard {
  roll: RollSpec;
  name: string;
  ability: AbilityKey;
  rank: 0 | 1 | 2;
  use: string;
}

export interface KitLine {
  itemId?: string;
  name: string;
  detail: string;
  where?: string;
  term?: string;
}

export type ItemKind =
  | 'weapon'
  | 'ranged weapon'
  | 'ammunition'
  | 'armor'
  | 'shield'
  | 'wondrous item'
  | 'ring'
  | 'clothing'
  | 'potion'
  | 'scroll'
  | 'tattoo'
  | 'tool'
  | 'gear'
  | 'container'
  | 'coin'
  | 'mount';

export type Where =
  | { at: 'worn'; slot: string }
  | { at: 'skin' }
  | { at: 'carried'; slot?: string }
  | { at: 'container'; id: string }
  | { at: 'stash'; place: string }
  | { at: 'unplaced' };

export interface ItemView {
  id: string;
  name: string;
  kind: ItemKind;
  qty: number;
  /** Pounds for one. Left out when no source states it. */
  weight?: number;
  /** Where the weight figure comes from, when it is not stated per item on the old sheet. */
  weightNote?: string;
  rarity?: Rarity;
  attuned?: boolean;
  where: Where;
  summary?: string;
  term?: string;
  use?: { label: string; cost: Cost; heal?: DamageSpec; effect?: 'death-ward' };
  /** The territory the item's own record names (model `territory`). */
  territory?: RecordTerritory;
  /** What using the item does, as effect tags of src/ui/theme/territory.ts (where its kind would not say). */
  tags?: string[];
  /** For containers: capacity in pounds and the flat weight it counts as when carried. */
  container?: { capacity: number; retrieve: string };
}

export interface InventoryView {
  items: ItemView[];
  /** Named places off the character where things are kept. */
  stashes: string[];
  /** Heading for the worn-and-held column, e.g. "On Chadwick". */
  wornLabel: string;
  carryCapacity: number;
  flight: { item: string; rule: string };
  attunement: { max: number };
  bodyWeight: number;
}

export interface SocialView {
  checks: CheckCard[];
  kit: KitLine[];
  languages: string[];
  role: { title: string; place: string };
  traits: { label: string; text: string }[];
}

export interface ExploreView {
  checks: CheckCard[];
  kit: KitLine[];
  /** A concentration cantrip offered on the Explore tab; `id` is its concentration option. */
  guidance: { id: string; name: string; effect: string; term?: string };
}

/** A spell he can cast or that an item can cast, with every source it can come from right now. */
export interface SpellView {
  id: string;
  name: string;
  level: number;
  /** One of his own spells (cast with a slot; cantrips at will). */
  known: boolean;
  castingTime: Cost | 'long' | 'none';
  concentration: boolean;
  /** "V, S, M (Rapier)", or "None (item)" for spells only cast through an item. */
  components: string;
  school?: School;
  brief: string;
  term: string;
  /** Where it can be cast from now: slot, the spell-storing item, a scroll, a tattoo or other item. */
  sources: (Omit<SpellSource, 'kind'> & { kind: SpellSource['kind'] | 'item' | 'at-will' })[];
}

/** A spell-storing item (Ring of Spell Storing). */
export interface RingView {
  itemId: string;
  name: string;
  capacity: number;
  term: string;
  /** Spells that can be put in it: his own spells of 1st level and up. */
  storable: { spell: string; name: string; level: number }[];
}

/** A mount or companion with its own stat block (the Pegasus of Find Greater Steed). */
export interface MountView {
  id: string;
  name: string;
  hpMax: number;
  ac: number;
  /** AC with the Shield spell shared, when he shares it. */
  acWithShield: number | null;
  /** Its armor class now, as derive works it out (the Shield spell shared or not, by the ruling). */
  acNow: number;
  /** The Shield spell's bonus is on it now. */
  shieldShared: boolean;
  speed: string;
  size: string;
  creatureType: string;
  source: string;
  attack: { name: string; toHit: RollSpec; damage: DamageSpec };
  /** Its six saves (those it can be worked out for); `proficient` marks a stated save bonus. */
  saves: (RollSpec & { proficient: boolean })[];
  /** Spells he casts on himself that also affect the mount while he rides it. */
  sharedSpells: string[];
  /** The item that summons it. */
  sourceItemId: string | null;
  term: string;
}

/** Tooltip keys of the derived numbers the screens print. */
export interface DerivedTerms {
  ac: string;
  acBase: string;
  initiative: string;
  passivePerception: string;
  passiveInsight: string;
  passiveInvestigation: string;
  spellSaveDc: string;
  spellAttack: string;
  load: string;
  speed: string;
  fly: string;
  maxHp: string;
  proficiencyBonus: string;
  deathSave: string;
  concentrationSave: string;
}

export interface PlayView {
  identity: Identity;
  vitals: Vitals;
  states: StateCatalog;
  pools: Pool[];
  hitDice: HitDie[];
  abilities: AbilityView[];
  saves: SaveView[];
  saveNotes: string[];
  skills: SkillView[];
  tools: ToolView[];
  attacks: AttackView[];
  bonusActions: BonusActionView[];
  reactions: ReactionView[];
  features: FeatureLine[];
  rollBoosts: RollBoost[];
  explore: ExploreView;
  social: SocialView;
  quickItemIds: string[];
  inventory: InventoryView;
  /** Every spell with its sources (adapter). */
  spells?: SpellView[];
  /** The spell-storing item, when he has one (adapter). */
  ring?: RingView | null;
  /** The mount's stat block, when he has one (adapter). */
  mount?: MountView | null;
  /** The death save, with the bonuses that apply to it (adapter). */
  deathSave?: RollSpec;
  /** Tooltip keys of the derived numbers (adapter). */
  terms?: DerivedTerms;
  /** Die sizes of the quick dice pad (adapter). */
  dicePad?: number[];
}
