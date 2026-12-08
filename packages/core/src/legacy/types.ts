/**
 * Shape of a saved game of the old single-file sheet (localStorage key
 * `chadwick_vonbroson_solo_v1`, schema versions 1 and 2). See legacy/index.html 1329-1404.
 */
export const LEGACY_STORAGE_KEY = 'chadwick_vonbroson_solo_v1';

export interface LegacyGear {
  id?: string;
  qty?: string | number;
  ck?: string;
  name: string;
  wt?: number | string;
  attuned?: boolean;
  equipped?: boolean;
  acBase?: number | null;
  dexCap?: number | null;
  acBonus?: number | null;
  note?: string;
}

export interface LegacyAttack {
  id?: string;
  name: string;
  stat?: string;
  bonus?: number;
  dmg?: string;
  sneak?: boolean;
  elven?: boolean;
  kind?: string;
  ck?: string;
  note?: string;
}

export interface LegacyFeat {
  id?: string;
  ck?: string;
  name: string;
  src?: string;
  desc?: string;
}

export interface LegacyConsumable {
  id?: string;
  ck?: string;
  used?: boolean;
  name: string;
  note?: string;
}

export interface LegacyFeature {
  id?: string;
  name: string;
  labelCk?: string;
  src?: string;
  ck?: string;
  brief?: string;
  raw?: string;
}

export interface LegacySpell {
  id?: string;
  name: string;
  ck?: string;
  meta?: string;
  brief?: string;
  raw?: string;
}

export interface LegacyTracker {
  label: string;
  ck?: string;
  cur: number;
  max: number;
  rest: string;
}

export interface LegacyState {
  _schemaVersion: number;
  _updatedAt: number;
  theme: string;
  charName: string;
  classLevel: string;
  background: string;
  playerName: string;
  race: string;
  alignment: string;
  xp: string;
  spellClass: string;
  level: number;
  sneakDice: number;
  styleMode: string;
  acMisc: number;
  luckstone: boolean;
  bootsMode: string;
  moveMode: string;
  shieldHeld: boolean;
  speedOverride: string;
  bodyWt: number;
  inspiration: boolean;
  abilities: Record<string, number>;
  saveProf: Record<string, boolean>;
  skills: { name: string; stat: string; rank: number }[];
  thievesRank: number;
  trance1: string;
  trance2: string;
  profLang: string;
  speed: string;
  hp: number;
  maxHp: number;
  temp: number;
  deathWard: boolean;
  hdMax: Record<string, number>;
  hdCur: Record<string, number>;
  hitDiceTotal: string;
  hitDiceCur: string;
  dsSuccess: boolean[];
  dsFailure: boolean[];
  coins: Record<string, number>;
  attacks: LegacyAttack[];
  combatNotes: string;
  gear: LegacyGear[];
  feats: LegacyFeat[];
  consumables: LegacyConsumable[];
  supplies: { healPot: number; antitoxin: number; silverArrows: number; holyWater: number; antitoxinOn: boolean };
  scrolls: { shield: number; absorb: number; bless: number };
  rodSegments: number[];
  acqRole: string;
  acqHq: string;
  bagHolding: string;
  ringSpells: string;
  scrollStock: string;
  personality: string;
  ideals: string;
  bonds: string;
  flaws: string;
  features: LegacyFeature[];
  cantrips: LegacySpell[];
  spellsLv1: LegacySpell[];
  details: { age: string; height: string; weight: string; eyes: string; skin: string; hair: string };
  backstory: string;
  sessionNotes: string;
  pegasus: { hp: number; maxHp: number; open: boolean };
  combat: {
    econ: { action: boolean; ba: boolean; reaction: boolean; sneak: boolean };
    conditions: string[];
    states: string[];
    targetStates: string[];
    cover: number;
    exhaustion: number;
    rollMode: string;
    conc: string;
    cloakOn: boolean;
    resist: boolean;
    shield: boolean;
    absorb: boolean;
    sneak: boolean;
    guidance: boolean;
    critNext: boolean;
    clockwork: boolean;
  };
  trackers: Record<string, LegacyTracker>;
}
