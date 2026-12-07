/**
 * Small display helpers of the view model, with no rules in them.
 */
import type { ItemView } from './types';

/** "+3", "−1" (with a real minus sign). */
export const signed = (n: number): string => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Plain words for where an item is: "Main hand", "On skin", "Bag of Holding", "Waterdeep stable". */
export function describeWhere(item: ItemView, items: ItemView[]): string {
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

/** A cryptographically fair number in [0, 1), the dice source of the adapter's rolls. */
export function fairRandom(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return (buf[0] ?? 0) / 0x1_0000_0000;
  }
  return Math.random();
}
