import { plainWords } from './tooltips/plain';
import type { UiRollOutlook, UiWhere } from './types';

/** "+3", "−1" (with real Unicode minus U+2212, matching legacy tooltip presentation). */
export const signedUnicode = (n: number): string => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Plain words for where an item is: "Main hand", "On skin", "Bag of Holding", "Waterdeep stable". */
export function describeWhere(
  item: { where: UiWhere },
  items: readonly { id: string; name: string }[],
): string {
  const w = item.where;
  switch (w.at) {
    case 'worn':
      return w.slot;
    case 'skin':
      return 'On skin';
    case 'carried':
      return w.slot ?? 'Carried';
    case 'container':
      return items.find((i) => i.id === w.id)?.name ?? 'Container';
    case 'stash':
      return w.place;
    case 'unplaced':
      return 'Not placed yet';
  }
}

const OUTLOOK_REASONS: [RegExp, string][] = [
  [/^3d20 Mode$/, 'Advantage set by hand'],
  [/^2d20 Mode$/, 'Advantage set by hand (two dice)'],
  [/^Manual Dis$/, 'Disadvantage set by hand'],
  [/^Target Adv$/, 'Target grants advantage'],
  [/^Target Prone ≤5'$/, 'Target prone within 5 ft'],
  [/^Target Prone >5'$/, 'Target prone beyond 5 ft'],
  [/^Target Prone$/, 'Target prone'],
  [/^Long Range$/, 'Long range'],
  [/^Ranged in melee$/, 'Ranged attack with a foe within 5 ft'],
  [/^Heavy Fog$/, 'Darkness or fog within 10 ft'],
  [/^Heavy Obsc >10'$/, 'Darkness or fog beyond 10 ft'],
  [/^10' Blindsight$/, 'Blindsight within 10 ft'],
  [/^Light Obsc\.$/, 'Lightly obscured'],
  [/^Sentinel Shld$/, 'Sentinel Shield'],
  [/^Exh (\d)$/, 'Exhaustion $1'],
];

export function plainReason(reason: string): string {
  for (const [re, to] of OUTLOOK_REASONS) if (re.test(reason)) return reason.replace(re, to);
  return plainWords(reason);
}

/** What the dice will be and why, in a few words, before the roll is made. */
export function poolWords(o: UiRollOutlook): string {
  const adv = o.adv.map(plainReason);
  const dis = o.dis.map(plainReason);
  if (o.canceled) return `1d20: ${adv.join(', ')} and ${dis.join(', ')} cancel`;
  if (o.mode === 'adv') return `${o.pool}d20, keep highest: ${adv.join(', ')}`;
  if (o.mode === 'dis') return `2d20, keep lowest: ${dis.join(', ')}`;
  return '1d20';
}
