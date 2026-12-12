/**
 * Coins are items, one stack per denomination and place. These helpers count them and move
 * amounts in and out for the commands that pay (scribing a scroll) or set a total (the coin boxes).
 */
import type { Draft } from 'immer';
import { makeCoinItem } from '../../model/templates';
import type { Item, ItemLoc } from '../../model/types';
import type { Sheet } from './support';

export type Denomination = 'cp' | 'sp' | 'ep' | 'gp' | 'pp';

/** Most valuable first: the order the coin stacks are listed in (and the legacy migration writes them). */
export const DENOMINATIONS: Denomination[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

export function coinStacks(c: Sheet, d: Denomination): Draft<Item>[] {
  return c.items.filter((i) => i.coin?.denomination === d);
}

export function coinTotal(c: Sheet, d: Denomination): number {
  return coinStacks(c, d).reduce((n, i) => n + i.qty, 0);
}

function dropEmptyStacks(c: Sheet, d: Denomination): void {
  c.items = c.items.filter((i) => !(i.coin?.denomination === d && i.qty <= 0));
}

/** Takes `n` coins from the stacks in list order. The caller has checked that there are enough. */
export function takeCoins(c: Sheet, d: Denomination, n: number): void {
  let left = n;
  for (const stack of coinStacks(c, d)) {
    const take = Math.min(stack.qty, left);
    stack.qty -= take;
    left -= take;
    if (left <= 0) break;
  }
  dropEmptyStacks(c, d);
}

/** Where a new stack goes: with the other coins, else in the first container, else carried. */
function newStackLoc(c: Sheet): ItemLoc {
  const other = c.items.find((i) => i.coin);
  if (other) return JSON.parse(JSON.stringify(other.loc)) as ItemLoc;
  const container = c.items.find((i) => i.container);
  return container ? { container: container.id } : { carried: true };
}

/** Adds `n` coins: to the first stack of that denomination, or as a new stack beside the other coins. */
export function giveCoins(c: Sheet, d: Denomination, n: number): void {
  if (n <= 0) return;
  const stack = coinStacks(c, d)[0];
  if (stack) {
    stack.qty += n;
    return;
  }
  const fresh = makeCoinItem(d, n);
  fresh.loc = newStackLoc(c);
  let id = fresh.id;
  for (let k = 2; c.items.some((i) => i.id === id); k++) id = `${fresh.id}~${k}`;
  fresh.id = id;
  // Keep the stacks in denomination order: after the last stack of a more valuable coin.
  const rank = DENOMINATIONS.indexOf(d);
  let at = -1;
  c.items.forEach((i, idx) => {
    if (i.coin && DENOMINATIONS.indexOf(i.coin.denomination) < rank) at = idx;
  });
  if (at < 0) {
    const first = c.items.findIndex((i) => i.coin);
    at = first >= 0 ? first - 1 : c.items.length - 1;
  }
  c.items.splice(at + 1, 0, fresh as Draft<Item>);
}

/** Sets the total of one denomination. No coins left = no stack. */
export function setCoinTotal(c: Sheet, d: Denomination, total: number): void {
  const have = coinTotal(c, d);
  if (total === have) return;
  if (total > have) giveCoins(c, d, total - have);
  else takeCoins(c, d, have - total);
}
