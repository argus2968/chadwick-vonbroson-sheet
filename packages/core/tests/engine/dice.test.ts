/**
 * Dice primitives. The recorded fixtures do not cover the custom damage formula parser, so it is
 * tested here twice: against written-out expectations, and against the old sheet's own
 * `parseCustomDmgFormula`, lifted from legacy/index.html and run on the same inputs.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  averageOfTerms,
  critTerm,
  diceText,
  dieAverage,
  parseDamageFormula,
  rngFromValues,
  rollDice,
  rollDie,
  rollTerms,
  signed,
  valueForFace,
} from '../../src/character/engine/dice';
import { dieFrom, loadFixtures } from '../oracleLoader';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

describe('rollDie', () => {
  it('is floor(v * sides) + 1', () => {
    expect(rollDie(() => 0, 20)).toBe(1);
    expect(rollDie(() => 0.049999, 20)).toBe(1);
    expect(rollDie(() => 0.05, 20)).toBe(2);
    expect(rollDie(() => 0.5, 20)).toBe(11);
    expect(rollDie(() => 0.95, 20)).toBe(20);
    expect(rollDie(() => 0.9999999, 20)).toBe(20);
    expect(rollDie(() => 0.9999999, 4)).toBe(4);
    expect(rollDie(() => 0.5, 6)).toBe(4);
    expect(rollDie(() => 0, 100)).toBe(1);
  });

  it('turns every value the old sheet drew into the die the old sheet rolled', () => {
    const values = loadFixtures().transitions.flatMap((t) => t.randoms);
    expect(values.length).toBeGreaterThan(100);
    for (const v of values) {
      for (const sides of [4, 6, 8, 10, 20]) expect(rollDie(() => v, sides)).toBe(dieFrom(v, sides));
    }
  });

  it('takes exactly one value from the generator per die', () => {
    const rng = rngFromValues([0.1, 0.2, 0.3]);
    rollDie(rng, 20);
    expect(rng.used()).toBe(1);
    expect(rng.remaining()).toBe(2);
  });
});

describe('rollDice and rollTerms', () => {
  it('rolls in the order the values come', () => {
    const rng = rngFromValues([valueForFace(3, 8), valueForFace(8, 8), valueForFace(1, 8)]);
    expect(rollDice(rng, 3, 8)).toEqual([3, 8, 1]);
  });

  it('rolls a list of terms in order, one entry per term', () => {
    const rng = rngFromValues([valueForFace(5, 8), valueForFace(2, 6), valueForFace(6, 6), valueForFace(4, 4)]);
    const rolled = rollTerms(rng, [
      { count: 1, sides: 8 },
      { count: 2, sides: 6 },
      { count: 1, sides: 4 },
    ]);
    expect(rolled).toEqual([
      { count: 1, sides: 8, rolls: [5], total: 5 },
      { count: 2, sides: 6, rolls: [2, 6], total: 8 },
      { count: 1, sides: 4, rolls: [4], total: 4 },
    ]);
    expect(rng.remaining()).toBe(0);
  });

  it('a term with a count of zero or less takes no dice (the old addDice skipped it)', () => {
    const rng = rngFromValues([valueForFace(7, 8)]);
    const rolled = rollTerms(rng, [
      { count: -1, sides: 4 },
      { count: 0, sides: 6 },
      { count: 1, sides: 8 },
    ]);
    expect(rolled.map((r) => r.rolls)).toEqual([[], [], [7]]);
    expect(rolled.map((r) => r.total)).toEqual([0, 0, 7]);
  });

  it('rngFromValues refuses to hand out more values than it was given', () => {
    const rng = rngFromValues([0.5]);
    rollDie(rng, 20);
    expect(() => rollDie(rng, 20)).toThrow(/asked for value 2 of 1/);
  });

  it('valueForFace gives the face back for every die size', () => {
    for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
      for (let face = 1; face <= sides; face++) expect(rollDie(() => valueForFace(face, sides), sides)).toBe(face);
    }
  });
});

describe('small helpers', () => {
  it('critTerm doubles the dice of a term that doubles, and leaves the others', () => {
    expect(critTerm({ count: 2, sides: 8 }, true)).toEqual({ count: 4, sides: 8 });
    expect(critTerm({ count: 2, sides: 8 }, false)).toEqual({ count: 2, sides: 8 });
    expect(critTerm({ count: 3, sides: 8 }, true, false)).toEqual({ count: 3, sides: 8 });
  });

  it('averages', () => {
    expect(dieAverage(8)).toBe(4.5);
    expect(dieAverage(6)).toBe(3.5);
    expect(averageOfTerms([{ count: 1, sides: 8 }, { count: 3, sides: 6 }])).toBe(15);
    expect(averageOfTerms([{ count: 1, sides: 8 }, { count: -1, sides: 4 }])).toBe(2);
    expect(averageOfTerms([])).toBe(0);
  });

  it('texts', () => {
    expect(diceText({ count: 2, sides: 8 })).toBe('2d8');
    expect(signed(3)).toBe('+3');
    expect(signed(0)).toBe('+0');
    expect(signed(-2)).toBe('-2');
  });
});

describe('parseDamageFormula (port of the old parseCustomDmgFormula)', () => {
  const d = (count: number, sides: number) => ({ count, sides });

  it('reads dice and a signed flat bonus', () => {
    expect(parseDamageFormula('1d8+5')).toEqual({ dice: [d(1, 8)], flat: 5 });
    expect(parseDamageFormula('2d6')).toEqual({ dice: [d(2, 6)], flat: 0 });
    expect(parseDamageFormula('1d8 - 2')).toEqual({ dice: [d(1, 8)], flat: -2 });
    expect(parseDamageFormula('1d8+2+3')).toEqual({ dice: [d(1, 8)], flat: 5 });
  });

  it('reads several dice terms', () => {
    expect(parseDamageFormula('1d8+5 + 2d6')).toEqual({ dice: [d(1, 8), d(2, 6)], flat: 5 });
    expect(parseDamageFormula('2d8+1d4+2 Cold')).toEqual({ dice: [d(2, 8), d(1, 4)], flat: 2 });
    expect(parseDamageFormula('3d6 + 1d8 + 4 Cold - 1')).toEqual({ dice: [d(3, 6), d(1, 8)], flat: 3 });
  });

  it('keeps the sign of subtracted dice', () => {
    expect(parseDamageFormula('1d8 +1d6 - 1d4')).toEqual({ dice: [d(1, 8), d(1, 6), d(-1, 4)], flat: 0 });
    expect(parseDamageFormula('-1d4')).toEqual({ dice: [d(-1, 4)], flat: 0 });
  });

  it('ignores words', () => {
    expect(parseDamageFormula('1d10 + 3 Fire')).toEqual({ dice: [d(1, 10)], flat: 3 });
    expect(parseDamageFormula('2d6 Psychic')).toEqual({ dice: [d(2, 6)], flat: 0 });
    expect(parseDamageFormula('1d8+5 + 1d8 Th')).toEqual({ dice: [d(1, 8), d(1, 8)], flat: 5 });
  });

  it('allows spaces, a capital D and the Unicode minus', () => {
    expect(parseDamageFormula('1 d 6 + 2')).toEqual({ dice: [d(1, 6)], flat: 2 });
    expect(parseDamageFormula('1D12 + 4')).toEqual({ dice: [d(1, 12)], flat: 4 });
    expect(parseDamageFormula('1d6 −1')).toEqual({ dice: [d(1, 6)], flat: -1 });
    expect(parseDamageFormula('1d8 −1d4')).toEqual({ dice: [d(1, 8), d(-1, 4)], flat: 0 });
  });

  it('ignores an unsigned bare number', () => {
    expect(parseDamageFormula('1d8 5')).toEqual({ dice: [d(1, 8)], flat: 0 });
    expect(parseDamageFormula('7')).toEqual({ dice: [d(1, 8)], flat: 0 });
  });

  it('defaults to 1d8 when there are no dice', () => {
    expect(parseDamageFormula('Fire')).toEqual({ dice: [d(1, 8)], flat: 0 });
    expect(parseDamageFormula('+2')).toEqual({ dice: [d(1, 8)], flat: 2 });
    expect(parseDamageFormula('d8')).toEqual({ dice: [d(1, 8)], flat: 0 });
  });

  it('reads an empty formula as 1d8', () => {
    expect(parseDamageFormula('')).toEqual({ dice: [d(1, 8)], flat: 0 });
    expect(parseDamageFormula(null)).toEqual({ dice: [d(1, 8)], flat: 0 });
    expect(parseDamageFormula(undefined)).toEqual({ dice: [d(1, 8)], flat: 0 });
  });

  it('adds the fallback (ability modifier + bonus) only when the formula has neither dice nor a signed number', () => {
    expect(parseDamageFormula('Fire', 5)).toEqual({ dice: [d(1, 8)], flat: 5 });
    expect(parseDamageFormula('7', 5)).toEqual({ dice: [d(1, 8)], flat: 5 });
    expect(parseDamageFormula('Fire', -1)).toEqual({ dice: [d(1, 8)], flat: -1 });
    // dice present: no fallback, even without a flat number
    expect(parseDamageFormula('2d6', 5)).toEqual({ dice: [d(2, 6)], flat: 0 });
    expect(parseDamageFormula('1d8+5', 7)).toEqual({ dice: [d(1, 8)], flat: 5 });
    // a signed number present: no fallback
    expect(parseDamageFormula('+2', 5)).toEqual({ dice: [d(1, 8)], flat: 2 });
    // an empty formula is "1d8", which has dice: no fallback
    expect(parseDamageFormula('', 5)).toEqual({ dice: [d(1, 8)], flat: 0 });
    expect(parseDamageFormula('Fire', 0)).toEqual({ dice: [d(1, 8)], flat: 0 });
  });

  it('gives the same answer as the old sheet for a long list of formulas and fallbacks', () => {
    // The old function, lifted from legacy/index.html (1801-1813).
    const lines = readFileSync(resolve(root, 'legacy/index.html'), 'utf8').split(/\r?\n/);
    const start = lines.findIndex((l) => l.includes('function parseCustomDmgFormula(formula, fallbackStatMod) {'));
    const end = lines.findIndex((l, i) => i > start && l.includes('function formatAtkDmgLabel(a, der) {'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const legacy = new Function(`${lines.slice(start, end).join('\n')}\nreturn parseCustomDmgFormula;`)() as (
      formula: unknown,
      fallback: number,
    ) => { dice: { cnt: number; sides: number }[]; flat: number };

    const formulas: unknown[] = [
      '1d8+5', '2d6', '1d10 + 3 Fire', '1d8+5 + 2d6', '3d6 - 1', '1d4', '', 'Fire', '+2', '7', '2d8+1d4+2 Cold',
      '1d6 −1', '1D12 + 4', '1d8 +1d6 - 1d4', '-1d4', '1 d 6 + 2', '1d8 5', 'd8', '1d8+2+3', '10d10+10', '1d8+-2',
      '1d8 + 5 slashing + 2d6 fire + 1', '2d6+3 (versatile 1d10+3)', '1d8+5 + 1d8 Th', '1d4+4 Piercing', '2d6 Psychic',
      '0d6', '1d0', '1d8++3', '- 2', '+ 4 fire', '3', '1d8-', 'x2d6y', '12d12 + 12 - 1d12 - 3', '1d8 + 1d8 + 1d8', null, undefined,
      '1d8 −1d4', '  2d4  +  2  ', '1d20+0', '5d6-5', '1d6+1d6+1d6+1d6+2', 'Thunder 2d8', '8', '+0', '1d8 + five',
    ];
    // More, built from parts with a fixed seed.
    let a = 20261206;
    const rnd = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parts = ['1d8', '2d6', '3d4', '1D10', '1 d 12', '5', '+5', '-2', '+ 3', '− 1', 'Fire', 'cold', '+', '-', ' ', '(', ')', '10', 'd6', '+1d4', '-1d6', '−2d8'];
    for (let i = 0; i < 400; i++) {
      const n = 1 + Math.floor(rnd() * 5);
      let f = '';
      for (let j = 0; j < n; j++) f += parts[Math.floor(rnd() * parts.length)] + (rnd() < 0.5 ? ' ' : '');
      formulas.push(f);
    }

    let compared = 0;
    for (const formula of formulas) {
      for (const fallback of [0, 5, -1]) {
        const old = legacy(formula, fallback);
        const mine = parseDamageFormula(formula as string | null | undefined, fallback);
        expect(mine, `formula ${JSON.stringify(formula)} fallback ${fallback}`).toEqual({
          dice: old.dice.map((x) => ({ count: x.cnt, sides: x.sides })),
          flat: old.flat,
        });
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(1300);
  });
});
