/**
 * Static rule tables. The texts come verbatim from the old sheet through
 * `legacy-catalog.json` (written by scripts/oracle/extract-legacy-data.mjs); do not retype them.
 * The HTML in `text` fields is the old sheet's own and is rendered by the tooltip layer.
 */
import raw from './legacy-catalog.json';
import type {
  AbilityKey,
  ConcentrationId,
  ConditionId,
  ProfRank,
  SelfStateId,
  SkillKey,
  TargetStateId,
} from '../types';

export interface AbilityInfo {
  key: AbilityKey;
  name: string;
}

export const ABILITIES: AbilityInfo[] = raw.abilities.map((a) => ({ key: a.key as AbilityKey, name: a.label }));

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
  /** Display name, also the old sheet's key for the skill. */
  name: string;
  ability: AbilityKey;
  /** Rank in the old sheet's default state. */
  defaultRank: ProfRank;
  /** The old sheet's SKILL_GUIDE line. */
  guide: string;
}

const guide = raw.skillGuide as Record<string, string>;

export const SKILLS: SkillInfo[] = raw.skills.map((s) => ({
  key: skillKeyFromName(s.name),
  name: s.name,
  ability: s.stat as AbilityKey,
  defaultRank: s.rank as ProfRank,
  guide: guide[s.name] ?? '',
}));

export const SKILL_BY_KEY: Record<SkillKey, SkillInfo> = Object.fromEntries(SKILLS.map((s) => [s.key, s])) as Record<
  SkillKey,
  SkillInfo
>;

/** The old sheet's guide line for Thieves' Tools. */
export const THIEVES_TOOLS_GUIDE: string = guide["Thieves' Tools"] ?? '';

export interface StateInfo<Id extends string> {
  id: Id;
  /** Chip label of the old sheet (may contain HTML entities). */
  label: string;
  /** Rules text of the old sheet, verbatim HTML. */
  text: string;
}

function states<Id extends string>(rows: { id: string; name: string; effect: string }[]): StateInfo<Id>[] {
  return rows.map((r) => ({ id: r.id as Id, label: r.name, text: r.effect }));
}

export const CONDITIONS: StateInfo<ConditionId>[] = states<ConditionId>(raw.conditions);
export const SELF_STATES: StateInfo<SelfStateId>[] = states<SelfStateId>(raw.selfStates);
export const TARGET_STATES: StateInfo<TargetStateId>[] = states<TargetStateId>(raw.targetStates);

export const CONDITION_IDS: ConditionId[] = CONDITIONS.map((c) => c.id);
export const SELF_STATE_IDS: SelfStateId[] = SELF_STATES.map((c) => c.id);
export const TARGET_STATE_IDS: TargetStateId[] = TARGET_STATES.map((c) => c.id);

/**
 * Concentration choices of the old sheet's select (legacy/index.html 636-643). `label` is the old
 * sheet's text (the log lines keep it); `name` is the plain name the screen shows.
 */
export const CONCENTRATION_OPTIONS: { id: ConcentrationId; label: string; name: string }[] = [
  { id: 'bless', label: 'Bless (+1d4)', name: 'Bless' },
  { id: 'guidance', label: 'Guidance (+1d4)', name: 'Guidance' },
  { id: 'wall-of-force', label: 'Wall of Force', name: 'Wall of Force' },
  { id: 'greater-invis', label: 'Greater Invis', name: 'Greater Invisibility' },
  { id: 'pass-without-trace', label: 'Pass w/o Trace (+10)', name: 'Pass without Trace' },
  { id: 'ring', label: 'Ring Spell', name: 'A spell from the Ring' },
];

/** Trance tool presets of the old sheet (legacy/index.html 508-511). */
export const TRANCE_PRESETS: { id: string; label: string; tools: [string, string] }[] = [
  { id: 'alch', label: 'Alch', tools: ['Herbalism Kit', "Poisoner's Kit"] },
  { id: 'delve', label: 'Delve', tools: ["Navigator's Tools", "Tinker's Tools"] },
  { id: 'intrigue', label: 'Intrigue', tools: ["Calligrapher's Supplies", "Cartographer's Tools"] },
  { id: 'craft', label: 'Craft', tools: ["Carpenter's Tools", "Smith's Tools"] },
];

/**
 * Which ability a tool check uses. Port of the old sheet's `inferToolStat` (legacy 1793-1799);
 * the result must stay identical for parity.
 */
export function toolAbility(name: string): AbilityKey {
  const s = name.toLowerCase();
  if (['disguise', 'flute', 'lute', 'horn', 'instrument', 'gaming', 'dice', 'card'].some((k) => s.includes(k))) return 'CHA';
  if (['herbal', 'poison', 'navig', 'cartog', 'cook', 'brew', 'paint'].some((k) => s.includes(k))) return 'WIS';
  if (['smith', 'mason', 'alchem', 'tinker', 'callig'].some((k) => s.includes(k))) return 'INT';
  return 'DEX';
}
