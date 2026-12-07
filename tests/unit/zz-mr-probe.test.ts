/**
 * Leftover scratch probe from stage B (it printed the view to the console on every run). Emptied in
 * the fix pass so the test output is clean; the file can be deleted (deleting was not allowed in
 * that run).
 */
import { expect, it } from 'vitest';
import { makeDefaultCharacter } from '../../src/model';
import { derive } from '../../src/engine/derive';
import { buildView } from '../../src/ui/view/adapter/buildView';
import { rulingsOf } from '../../src/engine/rulings';

it('the default character builds a play view (no console output)', () => {
  const c = makeDefaultCharacter();
  const v = buildView(c, derive(c, rulingsOf(c)), rulingsOf(c));
  expect(v.features.length).toBeGreaterThan(0);
});
