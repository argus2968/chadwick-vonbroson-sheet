/**
 * Parity of the "[STATE] ..." line with the old sheet's DM State button: stateSnapshot() of the
 * migrated state must equal `dmState`, character by character, on all 161 recorded cases, and on
 * the state after each of the 136 recorded transitions.
 *
 * The "[ROLL] ..." receipts are compared in rolls.parity.test.ts, with the rolls that make them.
 */
import { describe, expect, it } from 'vitest';
import { stateSnapshot } from '../../src/character/engine/receipts';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { loadFixtures } from '../oracleLoader';

const fixtures = loadFixtures();

describe('stateSnapshot: parity with the old [STATE] line', () => {
  it('has the 161 recorded cases and 136 recorded transitions', () => {
    expect(fixtures.cases).toHaveLength(161);
    expect(fixtures.transitions).toHaveLength(136);
  });

  it.each(fixtures.cases.map((c) => [c.name, c] as const))('case %s', (_name, oc) => {
    expect(oc.dmState.startsWith('[STATE] ')).toBe(true);
    expect(stateSnapshot(migrateLegacyState(oc.state))).toBe(oc.dmState);
  });

  it.each(fixtures.transitions.map((t) => [t.name, t] as const))('after transition %s', (_name, t) => {
    expect(stateSnapshot(migrateLegacyState(t.after.state))).toBe(t.after.dmState);
  });

  it('the recorded lines cover every part of the line', () => {
    const lines = [...fixtures.cases.map((c) => c.dmState), ...fixtures.transitions.map((t) => t.after.dmState)];
    for (const piece of [
      '(+7 THP)',
      'Cloak ON (Disadv vs me)',
      'Cloak SUPP',
      'Cloak OFF',
      'Sentinel Shld Doffed',
      'Cover +2',
      'Shield +5 AC',
      'Resist ALL',
      '+1d6 Absorb',
      'Death Ward',
      'Antitoxin (2d20↑ Poison)',
      'Conc: pass-without-trace',
      'Env: ',
      'Target: ',
      'Cond: ',
      'Exh 5',
      'Surge 1/1, BM 4/4',
      'Pegasus Fly 90',
      "0' (Steady Aim)",
      "PassPerc 24, Darkvision 60'",
    ]) {
      expect(lines.some((l) => l.includes(piece)), piece).toBe(true);
    }
  });
});
