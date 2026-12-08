/**
 * Parity of evaluateRoll() with the old sheet's evaluateRollMods(): for every recorded case, the
 * verdict of every attack row, the plain spell attack, the six saves, the 18 skills, initiative,
 * thieves' tools, the concentration save and the death save is compared: advantage,
 * disadvantage, cancelled, and both lists of reasons in order. A failure lists
 * "<roll>.<field>: expected <old> got <new>" under the name of the case.
 */
import { describe, expect, it } from 'vitest';
import { toLegacyRollMods } from '../../src/character/engine';
import type { LegacyRollMod } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { loadFixtures } from '../oracleLoader';
import type { OracleRollMod } from '../oracleLoader';

const fixtures = loadFixtures();
const show = (v: unknown) => JSON.stringify(v);
const VERDICT_FIELDS = ['adv', 'dis', 'canceled', 'advReasons', 'disReasons'] as const;

function compare(where: string, expected: Partial<OracleRollMod> | undefined, actual: Partial<LegacyRollMod> | undefined, out: string[]): number {
  if (!expected || !actual) {
    if (expected || actual) out.push(`${where}: expected ${show(expected)} got ${show(actual)}`);
    return 0;
  }
  for (const field of VERDICT_FIELDS) {
    if (show(expected[field]) !== show(actual[field])) out.push(`${where}.${field}: expected ${show(expected[field])} got ${show(actual[field])}`);
  }
  return 1;
}

describe('evaluateRoll: parity with the old evaluateRollMods', () => {
  let verdictsCompared = 0;

  it.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_name, oc) => {
    const character = migrateLegacyState(oc.state);
    const mine = toLegacyRollMods(character);
    const old = oc.rollMods;
    const mismatches: string[] = [];

    if (show(old.attacks.map((a) => a.id)) !== show(mine.attacks.map((a) => a.id))) {
      mismatches.push(`attacks: expected rows ${show(old.attacks.map((a) => a.id))} got ${show(mine.attacks.map((a) => a.id))}`);
    }
    old.attacks.forEach((a, i) => {
      const m = mine.attacks[i];
      if (a.save || m?.save) {
        if (!a.save !== !m?.save) mismatches.push(`attack ${a.id}.save: expected ${show(!!a.save)} got ${show(!!m?.save)}`);
        return;
      }
      verdictsCompared += compare(`attack ${a.id}`, a, m, mismatches);
    });
    verdictsCompared += compare('spellAttack', old.spellAttack, mine.spellAttack, mismatches);
    for (const key of Object.keys(old.saves)) verdictsCompared += compare(`save ${key}`, old.saves[key], mine.saves[key], mismatches);
    if (show(Object.keys(old.skills)) !== show(Object.keys(mine.skills))) {
      mismatches.push(`skills: expected ${show(Object.keys(old.skills))} got ${show(Object.keys(mine.skills))}`);
    }
    for (const key of Object.keys(old.skills)) verdictsCompared += compare(`skill ${key}`, old.skills[key], mine.skills[key], mismatches);
    verdictsCompared += compare('initiative', old.initiative, mine.initiative, mismatches);
    verdictsCompared += compare('thievesTools', old.thievesTools, mine.thievesTools, mismatches);
    verdictsCompared += compare('concentrationSave', old.concentrationSave, mine.concentrationSave, mismatches);
    verdictsCompared += compare('death', old.death, mine.death, mismatches);

    expect(mismatches, `case "${oc.name}"`).toEqual([]);
  });

  it('compared every recorded verdict', () => {
    // 6 saves + 18 skills + spell attack, initiative, tools, concentration, death = 29, plus 5 or 6 attack rows, per case.
    const expected = fixtures.cases.reduce((n, c) => n + 29 + c.rollMods.attacks.filter((a) => !a.save).length, 0);
    expect(verdictsCompared).toBe(expected);
    expect(expected).toBeGreaterThan(161 * 34 - 1);
  });
});
