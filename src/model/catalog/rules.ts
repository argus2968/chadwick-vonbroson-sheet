/**
 * Static 5e rule tables sourced strictly from pure TypeScript SRD catalogs (`srd5e.ts` & `srd5eRulesText.ts`).
 * Zero runtime dependency on `legacy-catalog.json`.
 */
import type {
  AbilityKey,
  ConcentrationId,
  ConditionId,
  ProfRank,
  SelfStateId,
  SkillKey,
  TargetStateId,
} from '../types';
import { SRD_ABILITIES, SRD_SKILLS } from './srd5e';
import {
  CONDITION_ROWS,
  DEFAULT_SEED_SKILL_RANKS,
  SELF_STATE_ROWS,
  SKILL_GUIDE,
  TARGET_STATE_ROWS,
} from './srd5eRulesText';

export interface AbilityInfo {
  key: AbilityKey;
  name: string;
}

export const ABILITIES: AbilityInfo[] = SRD_ABILITIES.map((a) => ({ key: a.key, name: a.name }));

export const ABILITY_KEYS: AbilityKey[] = ABILITIES.map((a) => a.key);

/** Ability modifier, 2014 PHB p. 13. */
export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Proficiency bonus by total character level, 2014 PHB p. 15. */
export function proficiencyBonus(level: number): number {
  return Math.floor((Math.max(1, Math.min(20, level)) - 1) / 4) + 2;
}

/** Cantrip tier: 1 at levels 1-4, 2 at 5-10, 3 at 11-16, 4 at 17+. */
export function cantripTier(level: number): 1 | 2 | 3 | 4 {
  return level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
}

export function skillKeyFromName(name: string): SkillKey {
  return name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '') as SkillKey;
}

export interface SkillInfo {
  key: SkillKey;
  /** Display name of the skill. */
  name: string;
  ability: AbilityKey;
  /** Default rank for the bundled seed character. */
  defaultRank: ProfRank;
  /** Concise play guide line. */
  guide: string;
}

export const SKILLS: SkillInfo[] = SRD_SKILLS.map((s) => ({
  key: s.key,
  name: s.name,
  ability: s.ability,
  defaultRank: (DEFAULT_SEED_SKILL_RANKS[s.key] ?? 0) as ProfRank,
  guide: SKILL_GUIDE[s.name] ?? '',
}));

export const SKILL_BY_KEY: Record<SkillKey, SkillInfo> = Object.fromEntries(SKILLS.map((s) => [s.key, s])) as Record<
  SkillKey,
  SkillInfo
>;

/** Play guide line for Thieves' Tools. */
export const THIEVES_TOOLS_GUIDE: string = SKILL_GUIDE["Thieves' Tools"] ?? '';

export interface StateInfo<Id extends string> {
  id: Id;
  label: string;
  text: string;
}

export const CONDITIONS: StateInfo<ConditionId>[] = CONDITION_ROWS;
export const SELF_STATES: StateInfo<SelfStateId>[] = SELF_STATE_ROWS;
export const TARGET_STATES: StateInfo<TargetStateId>[] = TARGET_STATE_ROWS;

export const CONDITION_IDS: ConditionId[] = CONDITIONS.map((c) => c.id);
export const SELF_STATE_IDS: SelfStateId[] = SELF_STATES.map((c) => c.id);
export const TARGET_STATE_IDS: TargetStateId[] = TARGET_STATES.map((c) => c.id);

/** Concentration choices shown on the combat sheet. */
export const CONCENTRATION_OPTIONS: { id: ConcentrationId; label: string; name: string }[] = [
  { id: 'bless', label: 'Bless (+1d4)', name: 'Bless' },
  { id: 'guidance', label: 'Guidance (+1d4)', name: 'Guidance' },
  { id: 'wall-of-force', label: 'Wall of Force', name: 'Wall of Force' },
  { id: 'greater-invis', label: 'Greater Invis', name: 'Greater Invisibility' },
  { id: 'pass-without-trace', label: 'Pass w/o Trace (+10)', name: 'Pass without Trace' },
  { id: 'ring', label: 'Ring Spell', name: 'A spell from the Ring' },
];

/** Trance tool presets. */
export const TRANCE_PRESETS: { id: string; label: string; tools: [string, string] }[] = [
  { id: 'alch', label: 'Alch', tools: ['Herbalism Kit', "Poisoner's Kit"] },
  { id: 'delve', label: 'Delve', tools: ["Navigator's Tools", "Tinker's Tools"] },
  { id: 'intrigue', label: 'Intrigue', tools: ["Calligrapher's Supplies", "Cartographer's Tools"] },
  { id: 'craft', label: 'Craft', tools: ["Carpenter's Tools", "Smith's Tools"] },
];

/** Infers the governing ability for a 5e tool check. */
export function toolAbility(name: string): AbilityKey {
  const s = name.toLowerCase();
  if (['disguise', 'flute', 'lute', 'horn', 'instrument', 'gaming', 'dice', 'card'].some((k) => s.includes(k))) return 'CHA';
  if (['herbal', 'poison', 'navig', 'cartog', 'cook', 'brew', 'paint'].some((k) => s.includes(k))) return 'WIS';
  if (['smith', 'mason', 'alchem', 'tinker', 'callig'].some((k) => s.includes(k))) return 'INT';
  return 'DEX';
}
