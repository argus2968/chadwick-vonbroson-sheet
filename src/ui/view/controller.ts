/**
 * The contract between the screens and whatever holds the character. Components use only
 * `usePlay()` (see PlayContext.tsx), which returns a PlayController. The adapter
 * (src/ui/view/adapter, `usePlayController`) implements it on the real store and engine. See docs/ADAPTER.md.
 */
import type { PlayState } from './feedback';
import type { AttackView, Cost, DamageKind, DamageType, ItemView, PlayView, RollSpec, Where } from './types';

export type RollMode = 'normal' | 'adv' | 'dis';
export type CentreTab = 'combat' | 'explore' | 'social';
export type PanelId = 'inventory' | 'spells' | 'features' | 'campaign' | 'levels' | 'sheet';
export type Theme = 'paper' | 'dark' | 'grimoire' | 'vellum';
export type StateGroup = 'conditions' | 'states' | 'targetStates';

/** How a d20 roll would be made right now. */
export interface RollOutlook {
  pool: 1 | 2 | 3;
  mode: RollMode;
  adv: string[];
  dis: string[];
  canceled: boolean;
  /** The Clockwork Amulet is armed and charged: no die, the d20 counts as 10 (disadvantage still counts for Sneak Attack). */
  flat10?: boolean;
}

/** One option of the roll mode bar. */
export interface RollBarOptionView {
  id: RollBarOption;
  label: string;
  /** Whether it can be used now. An unavailable option can still be chosen; the change reports a rule warning. */
  available: boolean;
  /** Why not, when it is not available. */
  reason?: string;
  /** A short note on what it does, e.g. "Attack rolls only". */
  note?: string;
  /** It stays set until it is used up or taken away (Inspiration that applies to the next roll by itself): choosing another option does not clear it. */
  sticky?: boolean;
  /** The character has nothing that offers this option (no Clockwork Amulet): a screen may leave it out. */
  absent?: boolean;
}
export type RollBarOption = 'dis' | 'normal' | 'adv' | 'clockwork' | 'inspiration';

/** The Sneak Attack control: add the dice when the rules allow, on the next damage roll whatever the rules say, or not until changed. */
export type SneakMode = 'auto' | 'apply' | 'hold';

/** A rule the last action bent; the action was done anyway. */
export interface RuleWarningView {
  code: string;
  text: string;
  source?: string;
  recordId?: string;
}

export interface SneakOutlook {
  applies: boolean;
  reason: string;
}

export interface D20Result {
  kind: 'd20';
  seq: number;
  title: string;
  spec: RollSpec;
  dice: number[];
  kept: number;
  outlook: RollOutlook;
  bonus: number;
  total: number;
  nat20: boolean;
  nat1: boolean;
  /** Dice spent on the roll after it was made (Lucky, Favored by the Gods). */
  boosts?: { name: string; sides: number; dice: number[]; kind: 'extra-d20' | 'add-dice' }[];
  /** Whether the roll boosts can still be spent on this roll, by the engine (a mount's own roll takes neither). Absent: both can. */
  can?: { lucky: boolean; favored: boolean };
  /** What else the roll decided, in a few words (a mount's attack rolls its damage with it: "Hit deals 11 (2+5+4 B)"). */
  note?: string;
  /** Dice rolled with the d20 and added to it (Bless, Guidance): part of `bonus`, listed so a screen can print them as dice. */
  extras?: { label: string; sides: number; dice: number[] }[];
}

export interface DiceGroup {
  label: string;
  kind: DamageKind;
  type?: DamageType;
  sides: number;
  dice: number[];
  /** On a critical hit: whether this group's dice were doubled. */
  doubled?: boolean;
}

export interface AmountResult {
  kind: 'damage' | 'healing';
  seq: number;
  title: string;
  groups: DiceGroup[];
  flat: number;
  total: number;
  crit: boolean;
  type: string;
  attackId?: string;
}

export type RollResult = D20Result | AmountResult;

export interface LogLine {
  seq: number;
  text: string;
  tone?: 'roll' | 'damage' | 'heal' | 'spend' | 'state';
}

/**
 * Something the player is pointing at or dragging, whose consequences the screen shows before
 * it happens. Nothing changes until the matching action is called.
 */
export type Preview =
  | { kind: 'state'; group: StateGroup; id: string }
  | { kind: 'reaction'; reactionId: string; sourceId?: string }
  | { kind: 'heal'; min: number; max: number }
  | { kind: 'hp'; value: number }
  | { kind: 'move'; itemId: string; where: Where };

export interface LiveState {
  theme: Theme;
  tab: CentreTab;
  panel: PanelId | null;
  pinned: boolean;
  pickerOpen: boolean;
  searchOpen: boolean;
  rollMode: RollMode;
  preview: Preview | null;

  hp: number;
  tempHp: number;
  ward: boolean;
  pools: Record<string, number>;
  ringStored: boolean[];
  hitDice: Record<string, number>;
  economy: Record<'action' | 'bonus' | 'reaction' | 'sneak', boolean>;

  conditions: string[];
  states: string[];
  targetStates: string[];
  shieldUp: boolean;
  cloakOn: boolean;
  /** What switched the cloak off: damage (back on your next turn) or a condition (back when it ends). */
  cloakOffBy: 'damage' | 'condition' | null;
  resistAll: boolean;
  moveMode: 'foot' | 'boots' | 'mount';
  concentration: string | null;
  concentrationDc: number | null;
  inspiration: boolean;
  cover: 0 | 2 | 5;
  exhaustion: number;

  items: ItemView[];
  selectedItemId: string | null;

  lastRoll: RollResult | null;
  lastAttack: D20Result | null;
  log: LogLine[];
  /** The lines Copy for DM copies: the last roll, or an attack with the damage rolled after it. */
  dmLines: string[];
  /** Copy each roll for the DM as it is made. */
  autoCopy: boolean;
  /** The roll whose lines are on the clipboard now. */
  copiedSeq: number | null;
  /** How many changes Undo can take back. */
  undoDepth: number;
  /** The next Undo takes End turn back. */
  undoEndsTurn: boolean;

  // ---- added with the adapter (docs/ADAPTER.md) ----
  /** How many undone changes Redo can bring back. */
  redoDepth: number;
  /** The roll mode bar: its value and each option with whether it is available. */
  rollBar: { value: RollBarOption; options: RollBarOptionView[] };
  /** The Sneak Attack control's setting. */
  sneakMode: SneakMode;
  /** Death save pips. */
  deathSaves: { successes: number; failures: number };
  /** At 0 hit points: the death save widget is shown. */
  atZero: boolean;
  /** The mount's hit points now, and whether it is summoned. */
  mountHp: number;
  mountSummoned: boolean;
  /** Stored spells of the spell-storing item, in order (each takes `level` pips). */
  ringSpells: { spell: string; name: string; level: number }[];
  /** Active conditions and states, for the list of what is on now. */
  active: { id: string; group: StateGroup | 'effect' | 'concentration'; name: string; tag: string; term?: string }[];
  /** Rules the last action bent (it was done anyway). Empty when it bent none. */
  warnings: RuleWarningView[];
  /** The last refusal (a command that could not be carried out, e.g. no uses left), or null. */
  refusal: string | null;
  /** What holds right now, for state-driven feedback (also published on the feedback bus). */
  playState: PlayState;
  /** Clockwork Amulet armed for the next attack roll. */
  clockworkArmed: boolean;
  /** For a weapon with a row per way of attacking (melee, thrown): the row the stage shows, by weapon id. Screen state. */
  attackModes: Record<string, string>;
  /** The exact text last put on the clipboard for the DM (a copy, or auto copy), or null. The caption is on the clipboard when this equals `dmText`. */
  copiedText: string | null;

  // ---- the table (docs/ADAPTER.md, "The table") ----
  /** This turn so far, and whose turn it is on the table. */
  turn: TurnView;
  /** What the table knows of the target's armor class. */
  target: TargetView;
  /** Whether the attack roll on the stage hit, when anything decides it: the dice, the target's armor class, or his answer. Null while nobody knows. */
  verdict: VerdictView | null;
  /**
   * At 0 hit points with the matter decided: three failed death saves (or damage that killed him
   * outright), or three passed ones (stable). Null while it is still open, and above 0.
   */
  fate: { kind: 'dead'; by: 'saves' | 'massive'; left?: number; max?: number } | { kind: 'stable' } | null;
  /** The table rulings (docs/RULES-REVIEW.md) the stage has to be honest about while they are not signed off. */
  rules: { luckyLeavesDeathMarks: boolean; sneakEveryAttack: boolean; zeroHpKeepsConcentration: boolean; luckyForgetsAdvantage: boolean; inspirationAuto: boolean; healingKeepsDeathMarks: boolean; moveDiceOnOpportunity: boolean };
}

/** One group of dice a damage roll will throw. */
export interface PlanTerm {
  count: number;
  sides: number;
  label: string;
  type: DamageType | null;
  sneak: boolean;
  /** Doubled because the roll is a critical hit. */
  doubled: boolean;
}

/**
 * The damage the attack roll on the stage will deal if it hit, by the engine and for the roll as
 * it was made: what the damage button prints is what the damage roll throws.
 */
export interface StagePlan {
  attackId: string;
  crit: boolean;
  terms: PlanTerm[];
  flat: number;
  /** Sneak Attack for this roll (its dice are in `terms` when it applies). Null: the attack has none. */
  sneak: {
    applies: boolean;
    reason: string;
    dice: number;
    usedThisTurn: boolean;
    /** Under the table's ruling, Lucky or Favored on this roll 'would' cost its Sneak Attack, or 'did'. */
    boostCost: 'would' | 'did' | null;
  } | null;
  /** Facts of the fiction that would add Sneak Attack to this roll without changing its dice (an ally beside the target). */
  asks: FactView[];
  /** Leading facts of the fiction that would take Sneak Attack off this roll (another creature within 5 ft of him). */
  denies: FactView[];
}

/** Whose turn it is on the table: his, or the other side's (after End turn, until his next turn starts). */
export type TurnPhase = 'mine' | 'theirs';

export interface TurnView {
  phase: TurnPhase;
  /** One line per thing that happened this turn, without the status block, oldest first. */
  lines: string[];
  /** The one line End turn writes and copies. */
  text: string;
}

export interface TargetView {
  /** The armor class, when he typed it or hits and misses pinned it. */
  ac: number | null;
  /** The lowest attack total known to hit, and the highest known to miss. */
  hitAt: number | null;
  missAt: number | null;
}

export interface VerdictView {
  result: 'hit' | 'miss';
  /** 'dice': a natural 20 or 1. 'ac': the target's armor class is known well enough. 'answer': he said so. */
  by: 'dice' | 'ac' | 'answer';
}

/**
 * A fact of the fiction (the target is prone, an ally stands beside it, he is hidden) and what it
 * would change for one attack if it were the other way. The table asks about a fact only when it
 * changes something.
 */
export interface FactView {
  group: StateGroup;
  id: string;
  name: string;
  /** A few words for a chip: "Ally within 5 ft". */
  short: string;
  tag: string;
  on: boolean;
  /** One of the facts of most fights (the view's `lead` states): the table offers these by name; the rest are in the picker. */
  lead: boolean;
  valence?: 'favour' | 'harm';
  /** The dice the attack would roll with the fact the other way, when they differ from now. */
  roll: RollOutlook | null;
  /** Whether Sneak Attack would apply with the fact the other way, when that differs from now. */
  sneak: SneakOutlook | null;
}

export interface PlayActions {
  setTheme(theme: Theme): void;
  setTab(tab: CentreTab): void;
  togglePanel(panel: PanelId): void;
  openPanel(panel: PanelId): void;
  closePanel(): void;
  setPinned(pinned: boolean): void;
  setPickerOpen(open: boolean): void;
  setSearchOpen(open: boolean): void;
  setRollMode(mode: RollMode): void;
  setPreview(preview: Preview | null): void;

  roll(spec: RollSpec): void;
  rollDamage(attackId: string): void;
  rollRider(attackId: string, riderId: string): void;
  copyLastRoll(): Promise<boolean>;
  /** Puts the result slip away. The roll stays in the log. */
  dismissRoll(): void;
  /** Spends a roll boost (see PlayView.rollBoosts) on the last d20 roll. */
  boostRoll(boostId: string): void;
  rest(kind: 'short' | 'long'): void;
  toggleAutoCopy(): void;
  /** Takes back the last change to the character (hit points, pools, states, items). */
  undo(): void;

  toggleState(group: StateGroup, id: string): void;
  setPool(id: string, value: number): void;
  setRingStored(index: number, stored: boolean): void;
  setHitDie(die: string, value: number): void;
  /** Spends one hit die, rolls it plus Constitution and heals. */
  rollHitDie(die: string): void;
  toggleEconomy(key: 'action' | 'bonus' | 'reaction' | 'sneak'): void;
  newTurn(): void;

  damage(amount: number, note?: string): void;
  heal(amount: number, note?: string): void;
  setTempHp(amount: number): void;
  toggleShieldSpell(): void;
  useBonusAction(id: string, option?: string): void;
  castReaction(reactionId: string, sourceId?: string): void;
  resolveDefense(optionId: string, sourceId: string | undefined, damage: number | null): void;
  answerConcentration(kept: boolean): void;

  setMoveMode(mode: 'foot' | 'boots' | 'mount'): void;
  setConcentration(id: string | null): void;
  toggleInspiration(): void;
  setCover(cover: 0 | 2 | 5): void;
  setExhaustion(level: number): void;

  selectItem(id: string | null): void;
  moveItem(id: string, where: Where): void;
  useItem(id: string): void;

  // ---- added with the adapter (docs/ADAPTER.md) ----
  /** Brings back the last change Undo took back. */
  redo(): void;
  /** The roll mode bar. */
  setRollBar(option: RollBarOption): void;
  /** The Sneak Attack control. */
  setSneakMode(mode: SneakMode): void;
  /** Quick dice pad: `count` dice of `sides` (d4 to d100). */
  rollDice(sides: number, count?: number): void;
  /** Rolls a death save with the bonuses that apply; a natural 20 regains 1 hit point, a natural 1 counts as two failures. */
  rollDeathSave(): void;
  /** Sets the death save pips by hand. */
  setDeathSaves(successes: number, failures: number): void;
  /** The mount's rolls, isolated from his states and roll mode: its attack (with damage), or a save. */
  rollMount(which: 'attack' | 'save', ability?: 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA'): void;
  setMountHp(hp: number): void;
  /** Dawn or sunset: the pools that recharge then refill. */
  rechargeAt(when: 'dawn' | 'dusk'): void;
  /** Casts a spell from one of the sources in `view.spells[].sources` (by source id). */
  castSpell(spellId: string, sourceId: string): void;
  /** Puts a spell into the spell-storing item; `fromSlot` spends one of his slots for it. */
  storeSpellInRing(spellId: string, level: number, fromSlot: boolean): void;
  /** Scribes a 1st-level spell scroll for 25 gp. */
  scribeScroll(spell: string): void;
  /** Rolls a follow-up offered after a damage roll (Booming Blade movement, Green-Flame splash). Same as rollRider. */
  rollFollowUp(attackId: string, key: string): void;
  /** Any registered command by name with JSON arguments, the same call a remote caller makes (src/engine/registry.ts). */
  command(name: string, args?: unknown): { ok: true; text: string | null } | { ok: false; error: string };
  /** Clears the warnings and refusal of the last action. */
  dismissWarnings(): void;
  /** Picks which of a weapon's attack rows (melee, thrown) the stage shows. Screen state: no command, no undo step. */
  setAttackMode(weaponId: string, attackId: string): void;

  // ---- the table (docs/ADAPTER.md, "The table") ----
  /** His answer for the attack roll on the stage: it hit, or it missed. The table remembers what that says about the target's armor class. */
  judge(result: 'hit' | 'miss'): void;
  /** The target's armor class, when the DM says it. Null forgets it. */
  setTargetAc(ac: number | null): void;
  /** A new target: its armor class and every fact about the old one are forgotten. */
  newTarget(): void;
  /** Restores a specific foe's remembered armor class bounds and target fiction states when switching foes. */
  restoreTarget(target: TargetView, targetStates: string[]): void;
  /** Ends his turn: the turn's one line is written for the DM and copied. Resolves to whether it reached the clipboard. */
  endTurn(flavor?: string): Promise<boolean>;
  /** Starts his turn: tokens back, one-turn effects over. What happened off his turn is written as one line for the DM and copied. */
  startTurn(): void;
  /** A line of the table's own for the DM (what the DM rolled against him, a reaction named): joins the turn's entries. No character data changes. */
  note(text: string): void;
  /** The DM brought him back from death: the death save marks are cleared and he stands at 1 hit point. */
  revive(): void;
}

export interface LoadSummary {
  carried: number;
  capacity: number;
  canFly: boolean;
  reason: string;
}

export interface SpeedNow {
  value: number;
  unit: string;
  zero: boolean;
  reason?: string;
}

export interface DefenseOption {
  id: string;
  name: string;
  note: string;
  outcome: { kind: 'miss' } | { kind: 'hit' } | { kind: 'take'; amount: number };
  /** The option that saves the most. */
  best?: boolean;
  usesReaction: boolean;
  sources?: { id: string; label: string; count: number }[];
  unavailable?: string;
}

export interface Defense {
  verdict: 'hit' | 'miss' | null;
  ac: number;
  options: DefenseOption[];
}

/** What the current preview would change. Every field is null when it would not change. */
export interface PreviewEffects {
  active: boolean;
  outlook(spec: RollSpec): RollOutlook | null;
  sneak(attack: AttackView): SneakOutlook | null;
  ac: number | null;
  cloakOn: boolean | null;
  /** The condition that would suppress the cloak. */
  cloakSuppressedBy: string | null;
  speed: SpeedNow | null;
  load: LoadSummary | null;
  containerLoad(containerId: string): number | null;
  hp: { hp: number; tempHp: number; delta: number; concentrationDc: number | null; cloakOff: boolean; wardSpent: boolean } | null;
  heal: { min: number; max: number } | null;
  /** The pip that would be spent: a pool id and, for lettered pools, the pip index. */
  spend: { poolId: string; index: number } | null;
}

export interface PlayController {
  view: PlayView;
  live: LiveState;
  act: PlayActions;
  /** Armor class right now (cover and the Shield spell included). */
  ac: number;
  speed: SpeedNow;
  /** The name of the condition suppressing the cloak, when one is. */
  cloakSuppressedBy: string | null;
  outlook(spec: RollSpec): RollOutlook;
  sneak(attack: AttackView): SneakOutlook | null;
  load: LoadSummary;
  containerLoad(containerId: string): number;
  attunedCount: number;
  /** How many casts a source of a reaction has left. */
  sourceCount(reactionId: string, sourceId: string): number;
  defense(attackRoll: number | null, damage: number | null): Defense;
  /** The exact text Copy for DM puts on the clipboard. */
  dmText: string;
  preview: PreviewEffects;

  // ---- the table (docs/ADAPTER.md, "The table") ----
  /**
   * The facts of the fiction that would change this attack if they were the other way (its dice, or
   * whether Sneak Attack applies), and the ones that are on. Worked out on a copy; nothing changes.
   */
  facts(attackId: string): FactView[];
  /**
   * What the sheet would be after a registered command, worked out on a copy (no store, no log, no
   * undo step): the controller of that copy, with what the command would report. Null when the
   * command would be refused. Its `act` is the live one; a consideration is for reading only.
   */
  after(name: string, args?: unknown): Consideration | null;
  /** The damage of the attack roll on the stage, for the roll as it was made. Null: no attack roll is on the stage. */
  stagePlan: StagePlan | null;
}

export interface Consideration {
  controller: PlayController;
  /** The command's own log line. */
  text: string | null;
  warnings: RuleWarningView[];
}

export const COST_NAME: Record<Cost, string> = {
  action: 'Action',
  bonus: 'Bonus action',
  reaction: 'Reaction',
  free: 'Free',
};
