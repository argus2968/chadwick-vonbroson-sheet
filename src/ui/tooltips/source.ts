/**
 * Where rule cards get their text. The cards ask `lookupTerm(key)` and nothing else, so the source
 * can be swapped: `configureTerms({ base })` sets the rule entries (tooltips/rules.ts reads them
 * from src/rules) and `configureTerms({ dynamic })` adds entries that are computed from the
 * character, e.g. the parts of a roll's bonus.
 *
 * Markup in body and note: <strong>, <em>, <code>, <br>, and {{key|label}} for a nested term.
 */
import type { BonusPart } from '../view/types';

export interface TermEntry {
  title: string;
  /** Source line under the title. */
  tag: string;
  body: string;
  /** The stricter rules note, shown in the inset block. */
  note?: string;
}
export interface TipEntry extends TermEntry {
  /** A number as a sum: each part and what it adds. */
  parts?: BonusPart[];
  /** The total the parts add up to, e.g. "+7". */
  total?: string;
  /** A score (armor class 21): the first part prints plain, not signed. */
  plainFirst?: boolean;
  /** Short facts set under the sum, e.g. the dice the roll uses now and why. */
  lines?: string[];
}
export type TermSource = (key: string) => TipEntry | undefined;

/** The rule entries: a record, or a function that returns the current one (live numbers). */
let base: () => Record<string, TipEntry> = () => ({});
let listed: readonly string[] | null = null;
let dynamic: TermSource = () => undefined;

export function configureTerms(next: { base?: Record<string, TipEntry> | (() => Record<string, TipEntry>); listed?: readonly string[]; dynamic?: TermSource }): void {
  if (next.base) {
    const b = next.base;
    base = typeof b === 'function' ? b : () => b;
  }
  if (next.listed) listed = next.listed;
  if (next.dynamic) dynamic = next.dynamic;
}
export const lookupTerm: TermSource = (key) => dynamic(key) ?? base()[key];
export const baseTerms = (): Record<string, TipEntry> => base();
/** The entries search lists under Rules. */
export const listedTerms = (): [string, TipEntry][] => {
  const b = base();
  return (listed ?? Object.keys(b)).flatMap((k) => (b[k] ? [[k, b[k]] as [string, TipEntry]] : []));
};
