/**
 * The contract between the screens and whatever holds the character. Components use only
 * `usePlay()` (see PlayContext.tsx), which returns a PlayController. Today `session/session.ts`
 * implements it on top of defaultView; the real store and engine replace that implementation.
 */
import type { AttackView, Cost, DamageKind, DamageType, ItemView, PlayView, RollSpec, Where } from './types';

export type RollMode = 'normal' | 'adv' | 'dis';
export type CentreTab = 'combat' | 'explore' | 'social';
export type PanelId = 'inventory' | 'spells' | 'features' | 'campaign' | 'levels' | 'sheet';
export type Theme = 'paper' | 'dark';
export type StateGroup = 'conditions' | 'states' | 'targetStates';

/** How a d20 roll would be made right now. */
export interface RollOutlook {
  pool: 1 | 2 | 3;
  mode: RollMode;
  adv: string[];
  dis: string[];
  canceled: boolean;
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
  moveMode: 'foot' | 'boots' | 'pegasus';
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

  setMoveMode(mode: 'foot' | 'boots' | 'pegasus'): void;
  setConcentration(id: string | null): void;
  toggleInspiration(): void;
  setCover(cover: 0 | 2 | 5): void;
  setExhaustion(level: number): void;

  selectItem(id: string | null): void;
  moveItem(id: string, where: Where): void;
  useItem(id: string): void;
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
}

export const COST_NAME: Record<Cost, string> = {
  action: 'Action',
  bonus: 'Bonus action',
  reaction: 'Reaction',
  free: 'Free',
};
