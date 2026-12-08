/**
 * Spending a hit die: a port of the old sheet's `spendHitDie` (legacy/index.html 4298-4313).
 * Pure: the roll is returned, and `applyHitDie` (apply.ts) takes the die and adds the hit points.
 */
import type { Character, HitDieSize } from '../../model/types';
import { CommandError } from '../../store/commands';
import { derive } from '../derive';
import { rollDie, signed } from '../dice';
import { rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import type { Rng } from '../types';
import type { HitDieRoll } from './types';

export interface HitDieOptions {
  /** When no die of the asked size is left, spend the first size that has one (the dice pad's "HD" button). */
  fallback?: boolean;
}

/**
 * Rolls one hit die of the given size: heals the roll plus the CON modifier, at least 1 while
 * Rulings.hitDieHealsAtLeastOne is on, never above the effective maximum. Refuses (CommandError)
 * when no such die is left.
 */
export function rollHitDie(
  character: Character,
  die: HitDieSize,
  rng: Rng,
  options: HitDieOptions = {},
  rulings: Rulings = rulingsOf(character),
): HitDieRoll {
  const c = character;
  const d = derive(c, rulings);
  let use = die;
  if ((c.vitals.hitDice[use]?.cur ?? 0) <= 0) {
    if (!options.fallback) throw new CommandError(`No ${die} Hit Dice left!`);
    // Largest pool first, the order of derive's hit dice text (the old sheet tried d8, d10, d6).
    const other = d.hitDice.pools.find((p) => p.cur > 0);
    if (!other) {
      // legacy 4304; the rest that restores half the dice is the Trance when he has the feature, else a Long Rest.
      const trance = [...c.features, ...c.items].some((o) => o.effects.some((e) => e.type === 'special' && e.key === 'trance'));
      throw new CommandError(`All Hit Dice spent (${trance ? '4-hr Trance' : 'Long Rest'} restores half total HD)!`);
    }
    use = other.die;
  }
  const sides = Number(use.slice(1));
  const con = d.abilities.CON.mod;
  const r = rollDie(rng, sides);
  const heal = Math.max(rulings.hitDieHealsAtLeastOne ? 1 : 0, r + con);
  const max = d.hp.effectiveMax;
  const hpAfter = Math.min(max, c.vitals.hp + heal);
  const left = (c.vitals.hitDice[use]?.cur ?? 1) - 1;
  return {
    kind: 'hit-die',
    die: use,
    title: `Short Rest Hit Die (${use})`,
    total: heal,
    detail: `1${use}[${r}] ${signed(con)} CON → HP ${hpAfter}/${max} (${left}${use} left)`,
    tag: 'HD HEAL',
    tone: 'crit',
    rolls: [{ label: use, sides, rolls: [r], total: r }],
    heal,
    effectiveMaxHp: max,
    hpAfter,
    left,
  };
}
