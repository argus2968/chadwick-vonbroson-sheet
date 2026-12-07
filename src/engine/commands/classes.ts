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
import { computeSpellSlots } from '../../model/catalog/srd5e';
import type { Character, CharacterClass, ResourcePool } from '../../model/types';
import { CommandError, defineCommand } from '../../store/commands';
import { classListOf } from '../derive/facts';

type Sheet = Draft<Character>;

const SLOT_ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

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

/** Synchronizes Lv 1–9 multiclass spell slot pools & Warlock Pact Magic pools per 2014 PHB pp. 164–165. */
export const syncSpellSlots = defineCommand<void>('syncSpellSlots', 'level', (c) => {
  const classes = listOf(c);
  const { slots, pact } = computeSpellSlots(classes);
  const ownerId = classes.find((k) => k.spellcasting)?.id ?? classes[0]?.id ?? 'spellcasting';
  const kept: Draft<ResourcePool>[] = c.resources.filter((p) => p.slotLevel == null);

  for (const [lvStr, count] of Object.entries(slots)) {
    const lv = Number(lvStr);
    const existing = c.resources.find((p) => p.slotLevel === lv && p.id !== 'pact-slots');
    if (existing) {
      const prevMax = typeof existing.max === 'number' ? existing.max : existing.cur;
      const delta = count - prevMax;
      existing.max = count;
      existing.cur = Math.max(0, Math.min(count, existing.cur + Math.max(0, delta)));
      kept.push(existing);
    } else {
      kept.push({
        id: `slots-${lv}`,
        name: `${SLOT_ORDINAL[lv] ?? `${lv}th`}-level Slots`,
        owner: { kind: 'feature', id: ownerId },
        max: count,
        cur: count,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        slotLevel: lv,
      });
    }
  }

  if (pact && pact.slots > 0) {
    const existing = c.resources.find((p) => p.id === 'pact-slots');
    if (existing) {
      const prevMax = typeof existing.max === 'number' ? existing.max : existing.cur;
      const delta = pact.slots - prevMax;
      existing.name = `Pact Slots (${SLOT_ORDINAL[pact.level] ?? `${pact.level}th`})`;
      existing.max = pact.slots;
      existing.cur = Math.max(0, Math.min(pact.slots, existing.cur + Math.max(0, delta)));
      existing.slotLevel = pact.level;
      kept.push(existing);
    } else {
      kept.push({
        id: 'pact-slots',
        name: `Pact Slots (${SLOT_ORDINAL[pact.level] ?? `${pact.level}th`})`,
        owner: { kind: 'feature', id: ownerId },
        max: pact.slots,
        cur: pact.slots,
        recharge: 'short',
        legacyRest: 'short',
        legacyKey: '',
        ck: null,
        slotLevel: pact.level,
      });
    }
  }

  c.resources = kept;
  const parts = Object.entries(slots).map(([lv, n]) => `Lv${lv}: ${n}`);
  if (pact) parts.push(`Pact Lv${pact.level}: ${pact.slots}`);
  return parts.length > 0 ? `Synced PHB spell slots (${parts.join(' · ')}).` : 'Synced spell slots (none).';
});
