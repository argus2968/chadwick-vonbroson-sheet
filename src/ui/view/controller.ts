/**
 * The contract between the screens and whatever holds the character. Components use only
 * `usePlay()` (see PlayContext.tsx), which returns a PlayController. Today `session/session.ts`
 * implements it on top of defaultView; the real store and engine replace that implementation.
 */
import type { AttackView, Cost, DamageKind, ItemView, PlayView, RollSpec, Where } from './types';

export type RollMode = 'normal' | 'adv' | 'dis';
export type CentreTab = 'combat' | 'explore' | 'social';
export type PanelId = 'inventory' | 'spells' | 'features' | 'campaign' | 'levels' | 'sheet';
export type Theme = 'dark' | 'paper';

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
}

export interface DiceGroup {
  label: string;
  kind: DamageKind;
  sides: number;
  dice: number[];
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

export interface LiveState {
  theme: Theme;
  tab: CentreTab;
  panel: PanelId | null;
  pinned: boolean;
  pickerOpen: boolean;
  rollMode: RollMode;

  hp: number;
  tempHp: number;
  pools: Record<string, number>;
  ringStored: boolean[];
  hitDice: Record<string, number>;
  economy: Record<'action' | 'bonus' | 'reaction' | 'sneak', boolean>;

  conditions: string[];
  states: string[];
  targetStates: string[];
  shieldUp: boolean;
  cloakOn: boolean;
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
}

export interface PlayActions {
  setTheme(theme: Theme): void;
  setTab(tab: CentreTab): void;
  togglePanel(panel: PanelId): void;
  closePanel(): void;
  setPinned(pinned: boolean): void;
  setPickerOpen(open: boolean): void;
  setRollMode(mode: RollMode): void;

  roll(spec: RollSpec): void;
  rollDamage(attackId: string): void;
  rollRider(attackId: string, riderId: string): void;
  copyLastRoll(): Promise<boolean>;

  toggleState(group: 'conditions' | 'states' | 'targetStates', id: string): void;
  setPool(id: string, value: number): void;
  setRingStored(index: number, stored: boolean): void;
  setHitDie(die: string, value: number): void;
  toggleEconomy(key: 'action' | 'bonus' | 'reaction' | 'sneak'): void;
  newTurn(): void;

  damage(amount: number, note?: string): void;
  heal(amount: number, note?: string): void;
  setTempHp(amount: number): void;
  toggleShieldSpell(): void;
  useBonusAction(id: string, option?: string): void;
  castReaction(reactionId: string, sourceId?: string): void;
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

export interface PlayController {
  view: PlayView;
  live: LiveState;
  act: PlayActions;
  /** Armor class right now (cover and the Shield spell included). */
  ac: number;
  outlook(spec: RollSpec): RollOutlook;
  sneak(attack: AttackView): SneakOutlook | null;
  load: LoadSummary;
  containerLoad(containerId: string): number;
  attunedCount: number;
}

export const COST_NAME: Record<Cost, string> = {
  action: 'Action',
  bonus: 'Bonus action',
  reaction: 'Reaction',
  free: 'Free',
};
