/**
 * The class list as records (Character.classes): add, change, remove a class and set its level.
 * A character without a list (an older save) first gets the list the engine reads for it now
 * (its label, or the old sheet's split), so the first edit never changes what the sheet shows.
 *
 * The character level follows the sum of the class levels when a level changes here (1 to 20);
 * hit points, hit dice and features stay as they are (applyLevel and the editors do those).
 */
import type { Draft } from 'immer';
import { classRecord } from '../../model/catalog/classes';
import type { Character, CharacterClass } from '../../model/types';
import { CommandError, defineCommand } from '../../store/commands';
import { classListOf } from '../derive/facts';

type Sheet = Draft<Character>;

function listOf(c: Sheet): Draft<CharacterClass>[] {
  if (c.classes === undefined) {
    const row = c.progression.find((r) => r.level === c.level);
    c.classes = JSON.parse(JSON.stringify(classListOf(c as Character, c.level, row?.classes))) as Draft<CharacterClass>[];
  }
  return c.classes!;
}

function levelFollows(c: Sheet): string {
  const total = (c.classes ?? []).reduce((n, k) => n + k.level, 0);
  if (total < 1 || total > 20 || total === c.level) return '';
  c.level = total;
  return ` Character level ${total}.`;
}

function need(c: Sheet, id: string): Draft<CharacterClass> {
  const k = listOf(c).find((x) => x.id === id);
  if (!k) throw new CommandError(`No class with id "${id}".`);
  return k;
}

/**
 * Adds a class. Either a whole record, or a name (and level): a known class (PHB, Artificer)
 * fills its hit die, spellcasting ability and saves from the class table.
 */
export const addClass = defineCommand<{ value?: CharacterClass; name?: string; level?: number; subclass?: string }>('addClass', 'level', (c, args) => {
  const list = listOf(c);
  const record = args.value ? (JSON.parse(JSON.stringify(args.value)) as CharacterClass) : args.name ? classRecord(args.name, args.level ?? 1, args.subclass) : null;
  if (!record) throw new CommandError('Give a class record (value) or a class name.');
  if (list.some((k) => k.id === record.id)) throw new CommandError(`He already has a class with id "${record.id}" (setClassLevel changes its level).`);
  list.push(record as Draft<CharacterClass>);
  return `Class added: ${record.subclass ? `${record.subclass} ` : ''}${record.name} ${record.level}.${levelFollows(c)}`;
});

/** Changes fields of one class (name, subclass, level, hit die, spellcasting ability, saves). */
export const updateClass = defineCommand<{ id: string; patch: Partial<Omit<CharacterClass, 'id'>> }>('updateClass', 'level', (c, { id, patch }) => {
  const k = need(c, id);
  const before = JSON.stringify(k);
  Object.assign(k, JSON.parse(JSON.stringify(patch)));
  if (JSON.stringify(k) === before) return;
  return `${k.name}: edited.${levelFollows(c)}`;
});

/** Sets the level of one class (0 to 20). */
export const setClassLevel = defineCommand<{ id: string; level: number }>('setClassLevel', 'level', (c, { id, level }) => {
  const k = need(c, id);
  const next = Math.max(0, Math.min(20, Math.floor(level)));
  if (next === k.level) return;
  k.level = next;
  return `${k.name} ${next}.${levelFollows(c)}`;
});

/** Removes a class from the list. */
export const removeClass = defineCommand<{ id: string }>('removeClass', 'level', (c, { id }) => {
  const k = need(c, id);
  c.classes = listOf(c).filter((x) => x.id !== id);
  return `Class removed: ${k.name}.${levelFollows(c)}`;
});
