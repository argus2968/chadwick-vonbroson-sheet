/**
 * Rules text: the old sheet's 80-entry glossary and the tooltips it built next to it, as
 * functions of (character, derived). Port of legacy/index.html 1858-2385.
 *
 * - `buildGlossary` returns the 80 entries in the old order (the old `buildDynamicGlossary`).
 * - `resolveTerm` answers every key the old sheet could open (the old `resolveCk`), plus the same
 *   rows by id instead of by list position or display name.
 *
 * An entry is { title, tag, plain, raw }. `plain` and `raw` are in the small markup that
 * src/rules/richtext.ts parses: <strong>, <em>, <code>, <br> and {{key|label}} links. `title`
 * and `tag` may hold HTML entities (the old tooltip inserted them unescaped); decode them with
 * `decodeEntities` before showing them as text.
 *
 * The texts are the old sheet's, verbatim. The live numbers in them come from derive.
 *
 * Where a text does not read as the old sheet's would (none of it in the recorded cases):
 * - the Bag of Holding's weight is the sum of its items (docs/ARCHITECTURE.md, decision 1);
 * - a number that belongs to one item is read from the item: the rapier's, longbow's and dagger's
 *   bonus and die, the Serpent Scale's base AC, the number of scrolls;
 * - "Action Surge", "Battle Master" and "Panache" in the class breakdown, and the War Caster and
 *   Fey Ancestry lines of the save tooltips, follow his feature records, as derive's own flags do;
 * - whatever derive itself decides differently shows here too (a finesse weapon uses the better of
 *   STR and DEX; an item's effects need the item worn; the ring's stored spells are the truth).
 *
 * Kept as the old sheet printed it, behind Rulings.rulesTextAssumesSkillRanks: the skill ranks its
 * texts wrote in (Expertise on Stealth, Persuasion and Perception in the Reliable Talent floors and
 * the passive Perception line; proficiency in Investigation and Arcana in the INT tooltip).
 */
import { rulingsOf } from '../engine';
import type { Derived, Rulings } from '../engine';
import { ABILITY_KEYS, CONDITION_IDS, SELF_STATE_IDS, SKILLS, TARGET_STATE_IDS } from '../model/catalog/rules';
import type { AbilityKey, Character, ConditionId, SelfStateId, SkillKey, TargetStateId } from '../model/types';
import { GLOSSARY_BUILDERS } from './glossary/entries';
import { THIEVES_TOOLS_ID, liveNumbers } from './glossary/live';
import type { GlossaryEntry, Live } from './glossary/live';
import * as sheet from './glossary/sheet';

export type { GlossaryEntry } from './glossary/live';

/** A glossary: entries by key, in the old sheet's order. */
export type Glossary = Record<string, GlossaryEntry>;

/** The 80 glossary keys, in the old sheet's order. Items, features, spells, attacks and pools point at them through `ck`. */
export const GLOSSARY_KEYS: readonly string[] = Object.freeze(Object.keys(GLOSSARY_BUILDERS));

/** What the old tooltip showed under the title when an entry had no tag. */
export const DEFAULT_TAG = '2014 RAW';

export function isGlossaryKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(GLOSSARY_BUILDERS, key);
}

/** All 80 entries for this state (the old `buildDynamicGlossary`). */
export function buildGlossary(character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): Glossary {
  const live = liveNumbers(character, derived, rulings);
  const out: Glossary = {};
  for (const key of GLOSSARY_KEYS) out[key] = GLOSSARY_BUILDERS[key]!(live);
  return out;
}

/** One of the 80 entries, or null when the key is not a glossary key. */
export function glossaryEntry(key: string, character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): GlossaryEntry | null {
  return isGlossaryKey(key) ? GLOSSARY_BUILDERS[key]!(liveNumbers(character, derived, rulings)) : null;
}

// --- the rows of the sheet ----------------------------------------------------------------------

export function abilityEntry(ability: AbilityKey, character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): GlossaryEntry | null {
  return sheet.abilityEntry(ability, liveNumbers(character, derived, rulings));
}

export function saveEntry(ability: AbilityKey, character: Character, derived: Derived): GlossaryEntry | null {
  return sheet.saveEntry(ability, liveNumbers(character, derived));
}

export function skillEntry(skill: SkillKey, character: Character, derived: Derived): GlossaryEntry | null {
  return sheet.skillEntry(skill, liveNumbers(character, derived));
}

/** A tool row by tool id ('thieves-tools', 'trance-1' ...). */
export function toolEntry(toolId: string, character: Character, derived: Derived): GlossaryEntry | null {
  return sheet.toolEntry(toolId, liveNumbers(character, derived));
}

/** The hit button of an attack row, by attack id. */
export function attackHitEntry(attackId: string, character: Character, derived: Derived): GlossaryEntry | null {
  return sheet.attackHitEntry(attackId, liveNumbers(character, derived));
}

/** The damage button of an attack row, by attack id. */
export function attackDamageEntry(attackId: string, character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): GlossaryEntry | null {
  return sheet.attackDamageEntry(attackId, liveNumbers(character, derived, rulings), rulings);
}

export const conditionEntry: (id: ConditionId | string) => GlossaryEntry | null = sheet.conditionEntry;
export const selfStateEntry: (id: SelfStateId | string) => GlossaryEntry | null = sheet.selfStateEntry;
export const targetStateEntry: (id: TargetStateId | string) => GlossaryEntry | null = sheet.targetStateEntry;

// --- keys ---------------------------------------------------------------------------------------

/**
 * Keys `resolveTerm` understands for the rows of the sheet. The first six are the old sheet's own
 * (legacy `getCkKey`, 2284-2292), with the attack id in place of the row's position.
 */
export const termKey = {
  ability: (ability: AbilityKey): string => `ab-${ability}`,
  condition: (id: ConditionId): string => `cond-${id}`,
  selfState: (id: SelfStateId): string => `st-${id}`,
  targetState: (id: TargetStateId): string => `tst-${id}`,
  attackHit: (attackId: string): string => `atkh-${attackId}`,
  attackDamage: (attackId: string): string => `atkd-${attackId}`,
  save: (ability: AbilityKey): string => `save-${ability}`,
  skill: (skill: SkillKey): string => `skill-${skill}`,
  tool: (toolId: string): string => `tool-${toolId}`,
} as const;

const asAbility = (text: string): AbilityKey | null => {
  const upper = text.toUpperCase();
  return (ABILITY_KEYS as string[]).includes(upper) ? (upper as AbilityKey) : null;
};

/** An attack id from the tail of an `atkh-` / `atkd-` key: the id itself, or the old sheet's row position. */
function attackIdOf(tail: string, derived: Derived): string | null {
  if (derived.attacks.some((a) => a.id === tail)) return tail;
  return /^\d+$/.test(tail) ? (derived.attacks[Number(tail)]?.id ?? null) : null;
}

function resolveWith(key: string, live: Live, rulings: Rulings): GlossaryEntry | null {
  const { c, d } = live;
  if (isGlossaryKey(key)) return GLOSSARY_BUILDERS[key]!(live);

  if (key.startsWith('ab-')) {
    const ability = asAbility(key.slice(3));
    return ability ? sheet.abilityEntry(ability, live) : null;
  }
  if (key.startsWith('cond-')) return sheet.conditionEntry(key.slice(5));
  if (key.startsWith('tst-')) return sheet.targetStateEntry(key.slice(4));
  if (key.startsWith('st-')) return sheet.selfStateEntry(key.slice(3));
  if (key.startsWith('atkh-') || key.startsWith('atkd-')) {
    const id = attackIdOf(key.slice(5), d);
    if (!id) return null;
    return key.startsWith('atkh-') ? sheet.attackHitEntry(id, live) : sheet.attackDamageEntry(id, live, rulings);
  }
  if (key.startsWith('save-')) {
    const ability = asAbility(key.slice(5));
    return ability ? sheet.saveEntry(ability, live) : null;
  }
  if (key.startsWith('skill-')) {
    const skill = SKILLS.find((s) => s.key === key.slice(6));
    return skill ? sheet.skillEntry(skill.key, live) : null;
  }
  if (key.startsWith('tool-')) return sheet.toolEntry(key.slice(5), live);

  // The old sheet keyed a save row by its ability ("DEX") and a skill or tool row by its display
  // name ("Perception", "Thieves' Tools") (legacy 2285).
  if ((ABILITY_KEYS as string[]).includes(key)) return sheet.saveEntry(key as AbilityKey, live);
  const skill = SKILLS.find((s) => s.name === key);
  if (skill) return sheet.skillEntry(skill.key, live);
  const tool = c.proficiencies.tools.find((t) => t.name === key) ?? (key === "Thieves' Tools" ? { id: THIEVES_TOOLS_ID } : null);
  if (tool) return sheet.toolEntry(tool.id, live);
  return null;
}

/**
 * The rules text behind a key, or null when nothing answers to it. Covers every key the old sheet
 * could open:
 * - the 80 glossary keys (what `ck` fields and {{key|label}} links hold);
 * - `ab-STR`, `cond-prone`, `st-hidden`, `tst-ally-5ft`;
 * - `atkh-<n>` and `atkd-<n>` by row position, as the old sheet numbered them, and by attack id
 *   (`atkh-atk-bb`);
 * - a save by `save-DEX` or the old bare `DEX`; a skill by `skill-perception` or the old display
 *   name `Perception`; a tool by `tool-thieves-tools` or its display name.
 */
export function resolveTerm(key: string, character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): GlossaryEntry | null {
  if (typeof key !== 'string' || !key) return null;
  return resolveWith(key, liveNumbers(character, derived, rulings), rulings);
}

/** One row of `sheetTerms`: what the entry is about, and the key that opens it. */
export interface SheetTerm {
  kind: 'ability' | 'save' | 'skill' | 'tool' | 'attack-hit' | 'attack-damage' | 'condition' | 'self-state' | 'target-state';
  /** Ability key, skill key, tool id, attack id or state id. */
  id: string;
  key: string;
}

/** Every key outside the glossary that resolves for this state, in the order the old sheet drew the rows. */
export function sheetTerms(derived: Derived): SheetTerm[] {
  const out: SheetTerm[] = [];
  for (const a of ABILITY_KEYS) out.push({ kind: 'ability', id: a, key: termKey.ability(a) });
  for (const a of ABILITY_KEYS) out.push({ kind: 'save', id: a, key: termKey.save(a) });
  for (const s of SKILLS) out.push({ kind: 'skill', id: s.key, key: termKey.skill(s.key) });
  for (const t of derived.tools) out.push({ kind: 'tool', id: t.id, key: termKey.tool(t.id) });
  for (const a of derived.attacks) {
    out.push({ kind: 'attack-hit', id: a.id, key: termKey.attackHit(a.id) });
    out.push({ kind: 'attack-damage', id: a.id, key: termKey.attackDamage(a.id) });
  }
  for (const id of CONDITION_IDS) out.push({ kind: 'condition', id, key: termKey.condition(id) });
  for (const id of SELF_STATE_IDS) out.push({ kind: 'self-state', id, key: termKey.selfState(id) });
  for (const id of TARGET_STATE_IDS) out.push({ kind: 'target-state', id, key: termKey.targetState(id) });
  return out;
}

/**
 * Every rules text for this state in one pass: the 80 glossary entries, then the rows of the
 * sheet. For callers that need all of them at once (search, the Markdown export).
 */
export function buildAllTerms(character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): Record<string, GlossaryEntry> {
  const live = liveNumbers(character, derived, rulings);
  const out: Record<string, GlossaryEntry> = {};
  for (const key of GLOSSARY_KEYS) out[key] = GLOSSARY_BUILDERS[key]!(live);
  for (const term of sheetTerms(derived)) {
    const entry = resolveWith(term.key, live, rulings);
    if (entry) out[term.key] = entry;
  }
  return out;
}
