/**
 * The classes of classic 5e (PHB 2014, plus the Artificer of Eberron / Tasha's): hit die,
 * spellcasting ability and the saving throws the class gives at 1st level. Used to fill a class
 * record when one is added by name, and to read a class label such as "Wizard 3".
 *
 * A class record on the character (`Character.classes`) is the truth; this table only fills one.
 */
import type { AbilityKey, CharacterClass } from '../types';
import { classSplit } from './roadmap';

export interface ClassInfo {
  id: string;
  name: string;
  hitDie: number;
  spellcasting: AbilityKey | null;
  saves: AbilityKey[];
}

export const CLASS_CATALOG: readonly ClassInfo[] = [
  { id: 'artificer', name: 'Artificer', hitDie: 8, spellcasting: 'INT', saves: ['CON', 'INT'] },
  { id: 'barbarian', name: 'Barbarian', hitDie: 12, spellcasting: null, saves: ['STR', 'CON'] },
  { id: 'bard', name: 'Bard', hitDie: 8, spellcasting: 'CHA', saves: ['DEX', 'CHA'] },
  { id: 'cleric', name: 'Cleric', hitDie: 8, spellcasting: 'WIS', saves: ['WIS', 'CHA'] },
  { id: 'druid', name: 'Druid', hitDie: 8, spellcasting: 'WIS', saves: ['INT', 'WIS'] },
  { id: 'fighter', name: 'Fighter', hitDie: 10, spellcasting: null, saves: ['STR', 'CON'] },
  { id: 'monk', name: 'Monk', hitDie: 8, spellcasting: null, saves: ['STR', 'DEX'] },
  { id: 'paladin', name: 'Paladin', hitDie: 10, spellcasting: 'CHA', saves: ['WIS', 'CHA'] },
  { id: 'ranger', name: 'Ranger', hitDie: 10, spellcasting: 'WIS', saves: ['STR', 'DEX'] },
  { id: 'rogue', name: 'Rogue', hitDie: 8, spellcasting: null, saves: ['DEX', 'INT'] },
  { id: 'sorcerer', name: 'Sorcerer', hitDie: 6, spellcasting: 'CHA', saves: ['CON', 'CHA'] },
  { id: 'warlock', name: 'Warlock', hitDie: 8, spellcasting: 'CHA', saves: ['WIS', 'CHA'] },
  { id: 'wizard', name: 'Wizard', hitDie: 6, spellcasting: 'INT', saves: ['INT', 'WIS'] },
];

export function classInfo(nameOrId: string): ClassInfo | undefined {
  const key = nameOrId.trim().toLowerCase();
  return CLASS_CATALOG.find((c) => c.id === key || c.name.toLowerCase() === key);
}

/** A class record for a class name: from the table when it is a known class, else a plain d8 class without spellcasting. */
export function classRecord(name: string, level: number, subclass?: string): CharacterClass {
  const info = classInfo(name);
  const id = info?.id ?? (name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'class');
  return {
    id,
    name: info?.name ?? name.trim(),
    ...(subclass ? { subclass } : {}),
    level,
    hitDie: info?.hitDie ?? 8,
    spellcasting: info?.spellcasting ?? null,
    saves: info ? [...info.saves] : [],
  };
}

/**
 * "Divine Soul 1 / Fighter 1 / Swashbuckler 5" or "Wizard 3 (School of Evocation)" as name, level
 * and subclass; null when a part is not "<name> <level>" with an optional "(subclass)".
 */
export function parseClassLabel(label: string): { name: string; level: number; subclass?: string }[] | null {
  const parts = label
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const out: { name: string; level: number; subclass?: string }[] = [];
  for (const part of parts) {
    const m = part.match(/^(.*?)\s+(\d{1,2})(?:\s*\(([^)]+)\))?$/);
    if (!m || !m[1]) return null;
    out.push({ name: m[1].trim(), level: Number(m[2]), ...(m[3] ? { subclass: m[3].trim() } : {}) });
  }
  return out;
}

/** Chadwick's three classes, in the order the old sheet lists them (seed data). */
export const CHADWICK_CLASSES: CharacterClass[] = [
  { id: 'sorcerer', name: 'Sorcerer', subclass: 'Divine Soul', level: 1, hitDie: 6, spellcasting: 'CHA', saves: ['CON', 'CHA'] },
  { id: 'fighter', name: 'Fighter', level: 1, hitDie: 10, spellcasting: null, saves: ['STR', 'CON'] },
  { id: 'rogue', name: 'Rogue', subclass: 'Swashbuckler', level: 5, hitDie: 8, spellcasting: null, saves: ['DEX', 'INT'] },
];

/**
 * The class list after a new class label ("Divine Soul 1 / Fighter 3 / Swashbuckler 13"): each
 * part sets the level of the class whose name or subclass it names; a part that names no class
 * of the list adds one (from the table when known); a class the label no longer names is removed.
 * Returns null when the label is not a list of "<name> <level>" parts (free text changes nothing).
 */
export function classesForLabel(classes: readonly CharacterClass[], label: string): CharacterClass[] | null {
  const parsed = parseClassLabel(label);
  if (!parsed) return null;
  const left = [...classes];
  const out: CharacterClass[] = [];
  for (const part of parsed) {
    const key = part.name.toLowerCase();
    const at = left.findIndex((k) => k.name.toLowerCase() === key || (k.subclass ?? '').toLowerCase() === key || k.id === key);
    if (at >= 0) {
      const [k] = left.splice(at, 1);
      out.push({ ...k!, saves: [...k!.saves], level: part.level, ...(part.subclass ? { subclass: part.subclass } : {}) });
    } else {
      out.push(classRecord(part.name, part.level, part.subclass));
    }
  }
  return out;
}

/**
 * The class list a character without one is read as: its class label when every part names a
 * known class ("Wizard 3"); else the old sheet's split of the level (legacy 1573-1575: Sorcerer,
 * Fighter, Rogue), or the plan row's split, with the label's names as subclasses where the label
 * lists the same levels in the same order ("Divine Soul 1 / Fighter 1 / Swashbuckler 5").
 */
export function impliedClassList(label: string, level: number, planned?: Record<string, number>): CharacterClass[] {
  const parsed = parseClassLabel(label);
  if (parsed && parsed.every((p) => classInfo(p.name))) return parsed.map((p) => classRecord(p.name, p.level, p.subclass));
  const split: Record<string, number> = planned ?? classSplit(level);
  const list = ['sorcerer', 'fighter', 'rogue'].filter((k) => (split[k] ?? 0) > 0).map((k) => classRecord(k, split[k]!));
  if (parsed && parsed.length === list.length && parsed.every((p, i) => p.level === list[i]!.level)) {
    parsed.forEach((p, i) => {
      if (p.name.toLowerCase() !== list[i]!.name.toLowerCase()) list[i]!.subclass = p.name;
    });
  }
  return list;
}
