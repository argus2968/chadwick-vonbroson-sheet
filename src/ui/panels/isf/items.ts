/**
 * Item records and the item form: where an item can be, the form draft, and the commands a saved
 * form turns into. Pure functions of the Character; nothing names a character.
 */
import type { Character, Item, ItemLoc, SlotId } from '../../../model/types';
import type { SelectOption } from '../../edit/types';
import { chargesPoolOf } from '../../../engine/commands';

export const SLOT_WORDS: Record<SlotId, string> = {
  'main-hand': 'Main hand',
  'off-hand': 'Off hand',
  armor: 'Body (armor)',
  cloak: 'Shoulders (cloak)',
  neck: 'Neck',
  finger: 'Finger',
  feet: 'Feet',
  belt: 'Belt',
  pocket: 'Pocket',
  worn: 'Worn',
  skin: 'On skin',
};

/** A location as one string for a select: 'slot:feet', 'carried', 'container:<id>', 'stash:<id>', 'unplaced'. */
export function locKey(loc: ItemLoc): string {
  if ('slot' in loc) return `slot:${loc.slot}`;
  if ('container' in loc) return `container:${loc.container}`;
  if ('stash' in loc) return `stash:${loc.stash}`;
  if ('carried' in loc) return 'carried';
  return 'unplaced';
}

export function locOfKey(key: string): ItemLoc {
  if (key.startsWith('slot:')) return { slot: key.slice(5) as SlotId };
  if (key.startsWith('container:')) return { container: key.slice(10) };
  if (key.startsWith('stash:')) return { stash: key.slice(6) };
  if (key === 'carried') return { carried: true };
  return { unplaced: true };
}

/** Every place an item can be put, for the form's select. `self` is left out of the containers. */
export function locationOptions(c: Character, self?: string): SelectOption<string>[] {
  return [
    { value: 'carried', label: 'Carried', hint: 'On him, not in a slot' },
    ...c.items.filter((i) => i.container && i.id !== self).map((i) => ({ value: `container:${i.id}`, label: `In ${i.name}` })),
    ...(Object.keys(SLOT_WORDS) as SlotId[]).map((s) => ({ value: `slot:${s}`, label: SLOT_WORDS[s] })),
    ...c.places.map((p) => ({ value: `stash:${p.id}`, label: `Stashed: ${p.name}` })),
    { value: 'unplaced', label: 'Not placed yet' },
  ];
}

export interface ItemDraft extends Record<string, unknown> {
  name: string;
  kind: string;
  qty: number;
  weight: number | null;
  rarity: string;
  loc: string;
  attunement: { required: boolean; attuned: boolean };
  charges: { max: number | null; recharge: string };
  source: string;
  note: string;
  /** '' = decided by what the item does. */
  territory: string;
}

export function draftOfItem(c: Character, item: Item): ItemDraft {
  const pool = chargesPoolOf(c, item.id);
  return {
    name: item.name,
    kind: item.kind,
    qty: item.qty,
    weight: item.weight,
    rarity: item.rarity ?? '',
    loc: locKey(item.loc),
    attunement: { required: !!item.attunement?.required, attuned: !!item.attunement?.attuned },
    charges: { max: pool && typeof pool.max === 'number' ? pool.max : null, recharge: pool?.recharge ?? 'long' },
    source: item.source ?? '',
    note: item.note ?? '',
    territory: item.territory ?? '',
  };
}

export const blankItemDraft = (loc = 'carried'): ItemDraft => ({
  name: '',
  kind: 'gear',
  qty: 1,
  weight: null,
  rarity: '',
  loc,
  attunement: { required: false, attuned: false },
  charges: { max: null, recharge: 'long' },
  source: '',
  note: '',
  territory: '',
});

const text = (s: string) => (s.trim() ? s.trim() : null);

/** The record a new-item draft adds. */
export function itemOfDraft(d: ItemDraft, id: string): Item {
  return {
    id,
    name: d.name.trim(),
    kind: d.kind as Item['kind'],
    qty: Math.max(0, Math.floor(d.qty ?? 1)),
    weight: d.weight,
    weightSource: d.weight == null ? 'none' : 'user',
    rarity: (d.rarity || null) as Item['rarity'],
    attunement: d.attunement.required ? { required: true, attuned: d.attunement.attuned } : null,
    ck: null,
    note: text(d.note),
    source: text(d.source),
    loc: locOfKey(d.loc),
    effects: [],
    ...(d.territory ? { territory: d.territory as NonNullable<Item['territory']> } : {}),
    origin: 'homebrew',
  };
}

export type Call = { name: string; args: unknown };

/** The commands that turn a saved edit form into the record: fields, then place, then charges. */
export function callsOfEdit(c: Character, item: Item, d: ItemDraft): Call[] {
  const before = draftOfItem(c, item);
  const calls: Call[] = [];
  const patch: Record<string, unknown> = {};
  if (d.name.trim() !== item.name) patch.name = d.name.trim();
  if (d.kind !== item.kind) patch.kind = d.kind;
  if (d.qty !== item.qty) patch.qty = Math.max(0, Math.floor(d.qty ?? 0));
  if (d.weight !== item.weight) {
    patch.weight = d.weight;
    patch.weightSource = d.weight == null ? 'none' : 'user';
  }
  if (d.rarity !== before.rarity) patch.rarity = d.rarity || null;
  if (d.attunement.required !== before.attunement.required || d.attunement.attuned !== before.attunement.attuned)
    patch.attunement = d.attunement.required ? { required: true, attuned: d.attunement.attuned } : null;
  if (d.source !== before.source) patch.source = text(d.source);
  if (d.note !== before.note) patch.note = text(d.note);
  if ((d.territory ?? '') !== before.territory) patch.territory = d.territory || null;
  if (Object.keys(patch).length) calls.push({ name: 'updateItem', args: { id: item.id, patch } });
  if (d.loc !== before.loc) calls.push({ name: 'moveItem', args: { id: item.id, to: locOfKey(d.loc) } });
  if (d.charges.max !== before.charges.max || (d.charges.max != null && d.charges.recharge !== before.charges.recharge))
    calls.push({ name: 'setItemCharges', args: { itemId: item.id, max: d.charges.max, recharge: d.charges.recharge } });
  return calls;
}

/** Coins of each denomination, summed over every stack. */
export const DENOMINATIONS = ['pp', 'gp', 'ep', 'sp', 'cp'] as const;
export type Denomination = (typeof DENOMINATIONS)[number];
export const COIN_WORDS: Record<Denomination, string> = { pp: 'Platinum', gp: 'Gold', ep: 'Electrum', sp: 'Silver', cp: 'Copper' };
const GP: Record<Denomination, number> = { pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01 };

export function coinTotals(c: Character): Record<Denomination, number> {
  const out = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  for (const i of c.items) if (i.coin) out[i.coin.denomination] += i.qty;
  return out;
}
export const gpValue = (t: Record<Denomination, number>) => Math.round(DENOMINATIONS.reduce((s, d) => s + t[d] * GP[d], 0) * 100) / 100;
