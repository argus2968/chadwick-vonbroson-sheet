/**
 * Dice primitives shared by the roll and command stages. Nothing here calls Math.random: every
 * die comes from the generator that is passed in (the command context's `ctx.rng`), and a die of
 * n sides is floor(v * n) + 1, exactly as the old sheet's `d(sides)` (legacy/index.html 1555).
 */
import type { DiceTerm } from '../model/types';
import type { Rng } from './types';

/** One die of `sides` sides. */
export function rollDie(rng: Rng, sides: number): number {
  return Math.floor(rng() * sides) + 1;
}

/** `count` dice of `sides` sides, in the order they are drawn from the generator. */
export function rollDice(rng: Rng, count: number, sides: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(rollDie(rng, sides));
  return out;
}

export interface RolledTerm {
  count: number;
  sides: number;
  rolls: number[];
  total: number;
}

/**
 * Rolls a list of dice terms in order. A term with a count of zero or less rolls nothing and
 * totals 0: the old sheet's `addDice` skipped such terms (legacy 2638-2643), so "-1d4" in a custom
 * formula never took dice from the generator. The result has one entry per term, in order.
 */
export function rollTerms(rng: Rng, terms: readonly DiceTerm[]): RolledTerm[] {
  return terms.map((t) => {
    const rolls = t.count > 0 ? rollDice(rng, t.count, t.sides) : [];
    return { count: t.count, sides: t.sides, rolls, total: rolls.reduce((a, b) => a + b, 0) };
  });
}

/** A term with its dice doubled for a critical hit (or unchanged when it does not double). */
export function critTerm(term: DiceTerm, crit: boolean, doublesOnCrit = true): DiceTerm {
  return crit && doublesOnCrit ? { count: term.count * 2, sides: term.sides } : { count: term.count, sides: term.sides };
}

/** Average of one die. */
export function dieAverage(sides: number): number {
  return (sides + 1) / 2;
}

/** Average of a list of dice terms. Negative counts subtract, as in the old sheet's averages (legacy 1851). */
export function averageOfTerms(terms: readonly DiceTerm[]): number {
  return terms.reduce((sum, t) => sum + t.count * dieAverage(t.sides), 0);
}

/** "2d8". */
export function diceText(term: DiceTerm): string {
  return `${term.count}d${term.sides}`;
}

/** The old sheet's `fmt`: "+3", "+0", "-1". */
export function signed(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

export interface ParsedDamageFormula {
  /** Never empty: a formula without dice is read as 1d8. */
  dice: DiceTerm[];
  flat: number;
}

/**
 * The custom damage formula parser, a port of the old sheet's `parseCustomDmgFormula`
 * (legacy/index.html 1801-1813). Its rules, all kept:
 * - every `[+-]N d M` is a dice term (spaces allowed, "D" allowed, the Unicode minus counts as "-");
 * - of what is left, every SIGNED integer is added to the flat bonus; an unsigned number is ignored;
 * - words such as "Fire" are ignored;
 * - no dice at all: 1d8;
 * - `fallbackFlat` (ability modifier + bonus) is used only when the formula has neither dice nor a
 *   signed number;
 * - an empty formula is "1d8".
 */
export function parseDamageFormula(formula: string | null | undefined, fallbackFlat = 0): ParsedDamageFormula {
  const str = String(formula || '1d8').replace(/−/g, '-');
  const dice: DiceTerm[] = [];
  let flat = 0;
  const cleaned = str.replace(/([+-]?\s*\d+)\s*d\s*(\d+)/gi, (_match, cnt: string, sides: string) => {
    dice.push({ count: parseInt(cnt.replace(/\s+/g, ''), 10), sides: parseInt(sides, 10) });
    return ' ';
  });
  const flats = cleaned.match(/[+-]\s*\d+/g);
  if (flats) {
    for (const tok of flats) flat += parseInt(tok.replace(/\s+/g, ''), 10);
  } else if (!dice.length && fallbackFlat) {
    flat = fallbackFlat;
  }
  return { dice: dice.length ? dice : [{ count: 1, sides: 8 }], flat };
}

/**
 * A generator that hands out the given values in order, for tests and replays (the oracle
 * transitions record every value the old sheet drew). Throws when it runs out, so a roll that
 * takes more dice than the old sheet did cannot pass unnoticed.
 */
export function rngFromValues(values: readonly number[]): Rng & { used(): number; remaining(): number } {
  let i = 0;
  const rng = () => {
    if (i >= values.length) throw new Error(`rngFromValues: asked for value ${i + 1} of ${values.length}`);
    return values[i++]!;
  };
  return Object.assign(rng, { used: () => i, remaining: () => values.length - i });
}

/** The generator value that makes a die of `sides` sides come up `face`; for tests with chosen dice. */
export function valueForFace(face: number, sides: number): number {
  return (face - 1 + 0.5) / sides;
}
