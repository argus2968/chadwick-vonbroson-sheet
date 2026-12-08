import type { RecordTerritory } from '../character/model/types';

export interface UiBonusPart {
  label: string;
  value: number;
  term?: string;
}

export type UiRollKind = 'check' | 'save' | 'skill' | 'tool' | 'attack' | 'initiative';
export type UiRollMode = 'normal' | 'adv' | 'dis';

export interface UiRollSpec {
  id: string;
  label: string;
  kind: UiRollKind;
  bonus: number;
  attack?: { range: 'melee' | 'ranged'; id: string };
  parts?: UiBonusPart[];
  term?: string;
}

export interface UiRollOutlook {
  pool: 1 | 2 | 3;
  mode: UiRollMode;
  adv: string[];
  dis: string[];
  canceled: boolean;
  flat10?: boolean;
}

export interface UiDiceTerm {
  count: number;
  sides: number;
  kind?: string;
  type?: string;
  label?: string;
  critDoubles?: boolean;
}

export interface UiDamageSpec {
  terms: readonly UiDiceTerm[];
  flat: number;
  type?: string;
}

export interface UiAttackView {
  id: string;
  name: string;
  weapon: string;
  range: string;
  delivery: string;
  school?: string;
  toHit?: UiRollSpec;
  damage: UiDamageSpec;
  notes: readonly string[];
  territory?: RecordTerritory | null;
  tags?: readonly string[];
}

export interface UiBonusActionView {
  id: string;
  name?: string;
  effect?: string;
  poolId?: string;
  heal?: UiDamageSpec;
  territory?: RecordTerritory | null;
  tags?: readonly string[];
}

export interface UiSpellSourceView {
  id?: string;
  kind?: string;
  label?: string;
  count?: number;
  poolId?: string;
}

export interface UiReactionView {
  id: string;
  name?: string;
  effect?: string;
  school?: string;
  sources?: readonly UiSpellSourceView[];
  attackId?: string;
  territory?: RecordTerritory | null;
  tags?: readonly string[];
}

export type UiWhere =
  | { at: 'worn'; slot: string }
  | { at: 'skin' }
  | { at: 'carried'; slot?: string }
  | { at: 'container'; id: string }
  | { at: 'stash'; place: string }
  | { at: 'unplaced' };

export interface UiItemView {
  id: string;
  name: string;
  kind: string;
  qty: number;
  rarity?: string;
  attuned?: boolean;
  where: UiWhere;
  summary?: string;
  term?: string;
  use?: { label?: string; cost?: string; heal?: UiDamageSpec; effect?: string };
  territory?: RecordTerritory | null;
  tags?: readonly string[];
}

export interface UiPoolView {
  id: string;
  name: string;
  max: number;
  kind?: 'pool' | 'slots' | 'storage' | string;
  term?: string;
  note?: string;
  territory?: RecordTerritory | null;
  tags?: readonly string[];
}

export interface UiPoolLinks {
  bonusActions: readonly UiBonusActionView[];
  rollBoosts: readonly { poolId: string }[];
  reactions: readonly UiReactionView[];
}

export interface UiD20Result {
  kind: 'd20';
  spec: Pick<UiRollSpec, 'kind' | 'attack'>;
}

export interface UiAmountResult {
  kind: 'damage' | 'healing';
  attackId?: string;
  groups: readonly { type?: string }[];
}

export type UiRollResult = UiD20Result | UiAmountResult;

export interface UiStateDef {
  id: string;
  name: string;
  effect: string;
}

export interface UiPlayView {
  abilities: readonly { roll: UiRollSpec }[];
  saves: readonly { roll: UiRollSpec }[];
  skills: readonly { roll: UiRollSpec; use: string }[];
  tools: readonly { roll: UiRollSpec; note: string }[];
  attacks: readonly UiAttackView[];
  vitals: {
    initiative: UiRollSpec;
    concentrationSave: UiRollSpec;
    proficiencyBonus: number;
  };
  explore: { checks: readonly { roll: UiRollSpec; use: string }[] };
  mount?: {
    name: string;
    sharedSpells: readonly string[];
    attack: { toHit: UiRollSpec };
    saves: readonly UiRollSpec[];
  } | null;
  states: {
    conditions: readonly UiStateDef[];
    self: readonly UiStateDef[];
    target: readonly UiStateDef[];
  };
  pools: readonly UiPoolView[];
}

export interface UiPlayController {
  view: UiPlayView;
  live: {
    pools: Readonly<Record<string, number>>;
    items: readonly UiItemView[];
  };
  outlook(spec: UiRollSpec): UiRollOutlook;
}
