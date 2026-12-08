/**
 * What the old roll dock showed for a roll (legacy/index.html `showRoll`, 2515-2552): title,
 * total, tag, breakdown, the "[ROLL]" receipt and which follow-up buttons were offered. The
 * parity tests compare this with the `dock` of every recorded roll transition; `rollBoosts` and
 * the button texts are also what the new screens need to decide what to offer after a roll.
 *
 * Nothing here is a rule.
 */
import type { Character } from '../../model/types';
import { rollReceipt } from '../receipts';
import { rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import { followUpLabel } from './damage';
import { poolLeft } from './shared';
import { isD20Result, isDamageResult } from './types';
import type { RollOutcome } from './types';

export interface LegacyDock {
  title: string;
  total: string;
  tag: string;
  detail: string;
  receipt: string;
  buttons: {
    /** "Roll Damage" or "Roll CRIT 2× Dmg!" after an attack roll, else null. */
    damage: string | null;
    /** "+2d8 Moved!" after Booming Blade damage, else null. */
    bbMove: string | null;
    /** "+1d8+3 Splash" after Green-Flame Blade damage, else null. */
    gfbSplash: string | null;
    favored: boolean;
    lucky: boolean;
  };
}

/**
 * Whether Favored by the Gods and Lucky are offered for this roll right now: the roll allows it
 * and a use is left (legacy 2549-2550). `character` is the Character after the roll's changes.
 */
export function rollBoosts(character: Character, outcome: RollOutcome): { favored: boolean; lucky: boolean } {
  if (!isD20Result(outcome)) return { favored: false, lucky: false };
  return {
    favored: outcome.canFavored && poolLeft(character, outcome.plan.pools.favored) > 0,
    lucky: outcome.canLucky && poolLeft(character, outcome.plan.pools.lucky) > 0,
  };
}

/** The damage button's text after an attack roll of an attack row, else null (legacy 2531-2536). */
export function damageButtonLabel(outcome: RollOutcome): string | null {
  if (!isD20Result(outcome) || outcome.plan.context.kind !== 'attack' || outcome.plan.autoFail.length) return null;
  return outcome.critical ? 'Roll CRIT 2× Dmg!' : 'Roll Damage';
}

/** The old dock for a finished roll. `character` is the Character after the roll's changes were applied. */
export function toLegacyDock(character: Character, outcome: RollOutcome, rulings: Rulings = rulingsOf(character)): LegacyDock {
  const followUps = isDamageResult(outcome) ? outcome.plan.followUps : [];
  const label = (key: (typeof followUps)[number]) => (followUps.includes(key) ? followUpLabel(character, key, rulings) : null);
  return {
    title: outcome.title,
    total: String(outcome.total),
    tag: outcome.tag,
    detail: outcome.detail,
    receipt: rollReceipt(character, outcome, undefined, rulings),
    buttons: {
      damage: damageButtonLabel(outcome),
      bbMove: label('booming-blade-move'),
      gfbSplash: label('green-flame-splash'),
      ...rollBoosts(character, outcome),
    },
  };
}
