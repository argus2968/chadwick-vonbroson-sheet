// Pure parts of the editing kit (src/ui/edit): dot paths, number parsing, dice checks, field lists.
import { describe, expect, test } from 'vitest';
import { getPath, setPath, diceError, fieldError } from '../../../src/ui/edit/RecordForm';
import { parseNumber } from '../../../src/ui/edit/controls';
import { FIELDS, itemFields } from '../../../src/ui/edit/fields';
import { makeDefaultCharacter } from '../../../src/model/seed';

describe('dot paths', () => {
  test('read and write nested values without touching the original', () => {
    const rec = { name: 'Ring', attunement: { required: true, attuned: false } };
    expect(getPath(rec, 'attunement.required')).toBe(true);
    const next = setPath(rec, 'attunement.attuned', true);
    expect(next.attunement.attuned).toBe(true);
    expect(rec.attunement.attuned).toBe(false);
    expect(setPath({} as Record<string, unknown>, 'charges.max', 3)).toEqual({ charges: { max: 3 } });
    expect(getPath(rec, 'missing.deep')).toBeUndefined();
  });
});

describe('numbers', () => {
  test('parses what a player types', () => {
    expect(parseNumber('12')).toEqual({ ok: true, value: 12 });
    expect(parseNumber('+3')).toEqual({ ok: true, value: 3 });
    expect(parseNumber('-1')).toEqual({ ok: true, value: -1 });
    expect(parseNumber('7.5')).toEqual({ ok: true, value: 7.5 });
    expect(parseNumber('0,25')).toEqual({ ok: true, value: 0.25 });
    expect(parseNumber('', true)).toEqual({ ok: true, value: null });
    expect(parseNumber('').ok).toBe(false);
    expect(parseNumber('abc').ok).toBe(false);
  });
});

describe('dice and required fields', () => {
  test('dice formulas', () => {
    for (const ok of ['1d8+3', '2d6', '1d8 + 1d6 - 1', '4', 'd20', '1d8+5 + 2d8']) expect(diceError(ok), ok).toBeNull();
    for (const bad of ['1d8+x', 'two', '1d', '+']) expect(diceError(bad), bad).not.toBeNull();
  });
  test('required blocks, a rules question never does', () => {
    const name = FIELDS.item.find((f) => f.key === 'name')!;
    expect(fieldError(name, '')).not.toBeNull();
    expect(fieldError(name, 'Rope')).toBeNull();
  });
});

describe('field lists fit the model', () => {
  test('every field of the item list reads a value from a real item (or a form-only extra)', () => {
    const c = makeDefaultCharacter();
    const ring = c.items.find((i) => i.attunement)!;
    // `territory` is optional on a record (absent: decided by what the record does)
    const formOnly = new Set(['loc', 'charges.max', 'charges.recharge', 'territory']);
    for (const f of itemFields([{ value: 'carried', label: 'Carried' }]))
      if (!formOnly.has(f.key)) expect(getPath(ring, f.key), f.key).not.toBeUndefined();
  });
  test('spell, feature, attack and pool lists read real records', () => {
    const c = makeDefaultCharacter();
    const check = (rec: unknown, keys: string[], skip: string[] = []) => keys.filter((k) => !skip.includes(k)).forEach((k) => expect(getPath(rec, k), k).not.toBeUndefined());
    check(c.spells.find((s) => s.components)!, FIELDS.spell.map((f) => f.key));
    check(c.features[0], FIELDS.feature.map((f) => f.key), ['source.level', 'territory']);
    check(c.resources[0], FIELDS.pool.map((f) => f.key), ['die', 'territory']);
    check({ ...c.attacks[0], custom: { stat: 'DEX', bonus: 0, damage: '1d8' } }, FIELDS.attack.map((f) => f.key));
  });
});
