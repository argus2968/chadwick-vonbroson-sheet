/**
 * View model: what the screens show. Plain serialisable data, nothing about how it is computed.
 * `defaultView.ts` fills it from the legacy sheet's default state; an adapter from the real
 * store and engine replaces that file later. Components take only this plus callbacks.
 */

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
  classes: { name: string; level: number }[];
  level: number;
  race: string;
  background: string;
  alignment: string;
  monogram: string;
}

export interface MoveMode {
  id: 'foot' | 'boots' | 'pegasus';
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
}

export interface HitDie {
  die: 'd6' | 'd8' | 'd10';
  max: number;
  source: string;
}

export interface AbilityView {
  key: AbilityKey;
  name: string;
  score: number;
  mod: number;
  roll: RollSpec;
}

export interface SaveView {
  key: AbilityKey;
  name: string;
  proficient: boolean;
  roll: RollSpec;
}

export interface SkillView {
  name: string;
  ability: AbilityKey;
  /** 0 none, 1 proficient, 2 expertise */
  rank: 0 | 1 | 2;
  use: string;
  roll: RollSpec;
}

export interface ToolView {
  name: string;
  note: string;
  roll: RollSpec;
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
}

export interface BonusActionView {
  id: string;
  name: string;
  effect: string;
  term?: string;
  poolId?: string;
  options?: string[];
  heal?: DamageSpec;
}

export interface SpellSource {
  id: string;
  kind: 'slot' | 'ring' | 'scroll';
  label: string;
  count: number;
  /** Set when the source cannot be used right now as written, e.g. scrolls in the Bag of Holding. */
  caveat?: string;
  poolId?: string;
}

export interface ReactionView {
  id: string;
  name: string;
  effect: string;
  term?: string;
  school?: School;
  sources?: SpellSource[];
  attackId?: string;
}

/** A feature in the index on the play screen: a name and a few words; the rule card holds the rest. */
export interface FeatureLine {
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
}
