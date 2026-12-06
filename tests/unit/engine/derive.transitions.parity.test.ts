/**
 * More recorded states: every oracle transition holds the old sheet's state before and after an
 * action (damage, healing, rests, casting, level changes, rolls ...), with computeDerived() for
 * both and the rendered values after it. derive() is compared with all of them, the same way as
 * for the 161 cases. Nothing is executed here: the commands that produce these states are the
 * next stage; this only checks that derive reads each state as the old sheet did.
 *
 * One recorded page is known to be stale and is skipped: after "roll-bb-attack-inspiration-spent"
 * the old sheet does not redraw its skill list (legacy 2610 redraws conditions, vitals and attacks
 * only), so its skill rows still show the advantage Inspiration gave before it was spent. The old
 * sheet's own state and computeDerived() for that moment are compared like all the others.
 */
import { describe, expect, it } from 'vitest';
import { derive, toLegacyDerivedView, toLegacyDomView } from '../../../src/engine';
import { migrateLegacyState } from '../../../src/legacy/migrate';
import type { LegacyState } from '../../../src/legacy/types';
import { loadFixtures } from '../../oracle/load';
import type { OracleDerived, OracleDom } from '../../oracle/load';

const fixtures = loadFixtures();
const show = (v: unknown) => JSON.stringify(v);

/** transition name -> parts of the recorded page that the old sheet had not redrawn. */
const STALE: Record<string, 'skills'[]> = { 'roll-bb-attack-inspiration-spent': ['skills'] };

function compareState(state: LegacyState, oldDerived: OracleDerived, oldDom: OracleDom | null, skip: string[], out: string[], where: string): void {
  const character = migrateLegacyState(state);
  const derived = derive(character);
  const view = toLegacyDerivedView(derived, character) as unknown as Record<string, unknown>;
  const check = (what: string, expected: unknown, actual: unknown) => {
    if (show(expected) !== show(actual)) out.push(`${where} ${what}: expected ${show(expected)} got ${show(actual)}`);
  };
  for (const field of Object.keys(view)) check(field, oldDerived[field], view[field]);
  if (!oldDom) return;

  const dom = toLegacyDomView(derived, character);
  for (const id of Object.keys(dom.ids)) check(`#${id}`, oldDom.ids[id], dom.ids[id]);
  for (const key of Object.keys(oldDom.saves)) check(`save row ${key}`, oldDom.saves[key], dom.saves[key as keyof typeof dom.saves]);
  if (!skip.includes('skills')) oldDom.skills.forEach((row, i) => check(`skill row ${i + 1}`, row, dom.skills[i]));
  check('attack rows', oldDom.attacks.map((a) => a.id), dom.attacks.map((a) => a.id));
  oldDom.attacks.forEach((a, i) => {
    check(`attack ${a.id} hit`, a.hit, dom.attacks[i]?.hit);
    check(`attack ${a.id} damage`, a.dmg, dom.attacks[i]?.dmg);
    check(`attack ${a.id} row (note and average)`, a.row, dom.attacks[i]?.row);
  });
  Object.keys(state.trackers).forEach((key, i) => {
    check(`tracker ${key} pips`, /\[\d+\/\d+\]$/.exec(oldDom.trackers[i] ?? '')?.[0], dom.trackers[key]?.pips);
  });
}

describe('derive: parity on the states before and after every recorded transition', () => {
  it('has all 136 recorded transitions to check', () => {
    expect(fixtures.transitions).toHaveLength(136);
  });

  it.each(fixtures.transitions.map((t) => [t.name, t] as const))('%s', (_name, t) => {
    const mismatches: string[] = [];
    compareState(t.before.state, t.before.derived, null, [], mismatches, 'before:');
    compareState(t.after.state, t.after.derived, t.after.dom, STALE[t.name] ?? [], mismatches, 'after:');
    expect(mismatches, `transition "${t.name}"`).toEqual([]);
  });
});
