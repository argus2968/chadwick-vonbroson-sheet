/**
 * The mount's save bonuses. A save the stat block states (the proficient ones) wins; otherwise the
 * ability modifier of a stated score; null when neither is known.
 */
import type { AbilityKey, Mount } from './types';

export function mountSaveBonus(m: Pick<Mount, 'saves' | 'abilities'>, ability: AbilityKey): number | null {
  const stated = m.saves[ability];
  if (stated != null) return stated;
  const score = m.abilities[ability];
  return score != null ? Math.floor((score - 10) / 2) : null;
}
