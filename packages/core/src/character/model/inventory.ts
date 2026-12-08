/**
 * Pure helpers over items and where they are. No rules beyond weight and location;
 * the engine builds on these.
 */
import { CARRY_CAPACITY_PER_STR, COINS_PER_LB } from './catalog/weights';
import type { Character, Item, ItemLoc, SlotId } from './types';

export function isSlot(loc: ItemLoc): loc is { slot: SlotId } {
  return 'slot' in loc;
}
export function isCarried(loc: ItemLoc): loc is { carried: true } {
  return 'carried' in loc;
}
export function isInContainer(loc: ItemLoc): loc is { container: string } {
  return 'container' in loc;
}
export function isStashed(loc: ItemLoc): loc is { stash: string } {
  return 'stash' in loc;
}
export function isUnplaced(loc: ItemLoc): loc is { unplaced: true } {
  return 'unplaced' in loc;
}

/** In a slot or carried loose: physically on Chadwick, not inside a container. */
export function isOnPerson(item: Item): boolean {
  return isSlot(item.loc) || isCarried(item.loc);
}

export function isHeld(item: Item): boolean {
  return isSlot(item.loc) && (item.loc.slot === 'main-hand' || item.loc.slot === 'off-hand');
}

export function sameLoc(a: ItemLoc, b: ItemLoc): boolean {
  if (isSlot(a) && isSlot(b)) return a.slot === b.slot;
  if (isCarried(a) && isCarried(b)) return true;
  if (isInContainer(a) && isInContainer(b)) return a.container === b.container;
  if (isStashed(a) && isStashed(b)) return a.stash === b.stash;
  if (isUnplaced(a) && isUnplaced(b)) return true;
  return false;
}

/** Weight of the whole stack. A null unit weight counts as 0. */
export function stackWeight(item: Item): number {
  return (item.weight ?? 0) * item.qty;
}

export function itemById(c: Character, id: string): Item | undefined {
  return c.items.find((i) => i.id === id);
}

export function itemsInContainer(c: Character, containerId: string): Item[] {
  return c.items.filter((i) => isInContainer(i.loc) && i.loc.container === containerId);
}

export function itemsInStash(c: Character, placeId: string): Item[] {
  return c.items.filter((i) => isStashed(i.loc) && i.loc.stash === placeId);
}

export function itemsOnPerson(c: Character): Item[] {
  return c.items.filter(isOnPerson);
}

export function unplacedItems(c: Character): Item[] {
  return c.items.filter((i) => isUnplaced(i.loc));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Total weight of what is inside a container (not the container itself), to 0.1 lb. */
export function containerContentsLb(c: Character, containerId: string, seen: Set<string> = new Set()): number {
  if (seen.has(containerId)) return 0;
  seen.add(containerId);
  let sum = 0;
  for (const item of itemsInContainer(c, containerId)) {
    sum += stackWeight(item);
    if (item.container) sum += containerContentsLb(c, item.id, seen);
  }
  return round1(sum);
}

/**
 * Weight an item adds to carried load: its own stack weight, plus its contents when it is a
 * container whose contents count (a normal backpack; not the Bag of Holding).
 */
export function loadContribution(c: Character, item: Item): number {
  let w = stackWeight(item);
  if (item.container?.contentsCountTowardLoad) w += containerContentsLb(c, item.id);
  return w;
}

/** Carried load in lb: everything on his person. The old sheet's "worn weight" (76 by default). */
export function carriedLoadLb(c: Character): number {
  return round1(itemsOnPerson(c).reduce((sum, item) => sum + loadContribution(c, item), 0));
}

/** Carrying capacity: STR x 15 lb (2014 PHB p. 176). */
export function carryCapacityLb(c: Character): number {
  return c.abilities.STR * CARRY_CAPACITY_PER_STR;
}

export function coinItems(c: Character): Item[] {
  return c.items.filter((i) => i.kind === 'coin' && i.coin);
}

export function coinCount(c: Character): number {
  return coinItems(c).reduce((n, i) => n + i.qty, 0);
}

/** Value of all coins in gp, to two decimals, as the old sheet computes it. */
export function coinsTotalGp(c: Character): number {
  return Math.round(coinItems(c).reduce((v, i) => v + i.qty * (i.coin?.gpValue ?? 0), 0) * 100) / 100;
}

/** Weight of all coins at 50 per lb, to 0.1 lb, as the old sheet computes it. */
export function coinWeightLb(c: Character): number {
  return round1(coinCount(c) / COINS_PER_LB);
}

export function attunedItems(c: Character): Item[] {
  return c.items.filter((i) => i.attunement?.attuned);
}

/** "190 lb (266 lb w/ gear)": body weight and body weight plus carried load. */
export function weightWithGearText(c: Character): string {
  const body = c.identity.details.bodyWeightLb;
  return `${body} lb (${Math.round(body + carriedLoadLb(c))} lb w/ gear)`;
}

/** Sum of spell levels stored in a Ring of Spell Storing. */
export function storedSpellLevels(item: Item): number {
  return (item.storage?.stored ?? []).reduce((n, s) => n + s.level, 0);
}

const SLOT_LABEL: Record<SlotId, string> = {
  'main-hand': 'Main hand',
  'off-hand': 'Off hand',
  armor: 'Armor',
  cloak: 'Cloak',
  neck: 'Neck',
  finger: 'Finger',
  feet: 'Feet',
  belt: 'Belt',
  pocket: 'Pocket',
  worn: 'Worn',
  skin: 'Skin',
};

/** Plain label for where an item is, e.g. "Off hand", "Bag of Holding (Campaign)", "Waterdeep stable". */
export function locationLabel(c: Character, loc: ItemLoc): string {
  if (isSlot(loc)) return SLOT_LABEL[loc.slot];
  if (isCarried(loc)) return 'Carried';
  if (isInContainer(loc)) return itemById(c, loc.container)?.name ?? 'Container';
  if (isStashed(loc)) return c.places.find((p) => p.id === loc.stash)?.name ?? 'Stashed';
  return 'Not placed';
}
