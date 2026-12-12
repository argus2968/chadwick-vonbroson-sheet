/**
 * Plain-text helpers shared by the DM Markdown and the classic sheet. Everything here reads the
 * model generically (ids, effect types, location kinds), so it works for any character.
 */
import { plainText } from '../character/rules/richtext';
import { locationLabel } from '../character/model/inventory';
import type {
  ActionCost,
  Character,
  DiceTerm,
  Effect,
  FeatureSourceKind,
  Item,
  ItemLoc,
  Recharge,
  SlotId,
} from '../character/model/types';
import type { RollVerdict, Total } from '../character/engine/types';

/** +3, -1, +0. */
export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function total(t: Total | null | undefined): number {
  return t ? t.total : 0;
}

export function capitalize(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** "sleight-of-hand" -> "Sleight of hand". */
export function humanize(id: string): string {
  return capitalize(id.replace(/[-_.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
}

/** Rules text from the old sheet (HTML and {{key|label}} links) as one plain line. */
export function plain(markup: string | null | undefined): string {
  return plainText(markup ?? '', ' ').replace(/\s+/g, ' ').trim();
}

/** 1,525 */
export function thousands(n: number): string {
  return n.toLocaleString('en-US');
}

/** Pounds without trailing zeros: 7.5, 0.25, 76. */
export function lb(n: number | null | undefined): string {
  if (n == null) return '?';
  return String(Math.round(n * 100) / 100);
}

export function diceText(terms: readonly DiceTerm[], flat = 0): string {
  const parts = terms.filter((t) => t.count !== 0).map((t) => `${t.count}d${t.sides}`);
  let s = parts.join(' + ');
  if (flat) s = s ? `${s} ${flat > 0 ? '+' : '-'} ${Math.abs(flat)}` : String(flat);
  return s || '0';
}

export const COST_LABEL: Record<ActionCost, string> = {
  action: 'Action',
  bonus: 'Bonus action',
  reaction: 'Reaction',
  free: 'Free',
  object: 'Object interaction',
  none: 'No action',
};

export const RECHARGE_LABEL: Record<Recharge, string> = {
  short: 'Short or long rest',
  long: 'Long rest',
  dawn: 'Dawn',
  dusk: 'Dusk',
  manual: 'By hand',
};

export function rechargeLabel(r: string): string {
  return (RECHARGE_LABEL as Record<string, string>)[r] ?? humanize(r);
}

export const SOURCE_KIND_LABEL: Record<FeatureSourceKind, string> = {
  class: 'Class features',
  subclass: 'Subclass features',
  race: 'Racial traits',
  feat: 'Feats',
  background: 'Background',
  gift: 'Supernatural gifts',
  custom: 'Other features',
};
export const SOURCE_KIND_ORDER: FeatureSourceKind[] = ['class', 'subclass', 'race', 'feat', 'background', 'gift', 'custom'];

export const SLOT_LABEL: Record<SlotId, string> = {
  'main-hand': 'Main hand',
  'off-hand': 'Off hand',
  armor: 'Body',
  cloak: 'Shoulders',
  neck: 'Neck',
  finger: 'Finger',
  feet: 'Feet',
  belt: 'Belt',
  pocket: 'Pocket',
  worn: 'Worn',
  skin: 'Skin',
};

/** Where an item is, as a short label; falls back to the model's own label helper. */
export function whereLabel(c: Character, loc: ItemLoc): string {
  if ('slot' in loc) return SLOT_LABEL[loc.slot] ?? humanize(loc.slot);
  try {
    return locationLabel(c, loc);
  } catch {
    return 'Unknown place';
  }
}

/** "d20 with advantage (Sentinel Shield)" style words for a verdict; '' when it is a plain d20. */
export function verdictWords(v: RollVerdict | null | undefined): string {
  if (!v) return '';
  if (v.canceled) return 'advantage and disadvantage cancel';
  if (v.mode === 'advantage') {
    const pool = v.dice === 3 ? '3d20' : '2d20';
    return `advantage, ${pool}${v.advantageReasons.length ? ` (${v.advantageReasons.join(', ')})` : ''}`;
  }
  if (v.mode === 'disadvantage') return `disadvantage${v.disadvantageReasons.length ? ` (${v.disadvantageReasons.join(', ')})` : ''}`;
  return '';
}

const ROLL_TAG_LABEL: Record<string, string> = {
  attack: 'attack rolls',
  initiative: 'initiative',
  concentration: 'concentration saves',
  'death-save': 'death saves',
  'save-vs-charmed': 'saves against being charmed',
  'save-vs-poison': 'saves against poison',
};
function rollTagLabel(tag: string): string {
  if (ROLL_TAG_LABEL[tag]) return ROLL_TAG_LABEL[tag]!;
  const [kind, what] = tag.split(':');
  if (kind === 'skill') return `${humanize(what ?? '')} checks`;
  if (kind === 'save') return `${what} saves`;
  if (kind === 'tool') return `${what} checks`;
  return humanize(tag);
}

const WHEN_LABEL: Record<string, string> = {
  held: 'while held',
  attuned: 'while attuned',
  armored: 'while wearing armor',
  'load-within-capacity': 'while the load is within carrying capacity',
};

/**
 * One effect as a short plain sentence, or null for effects that only record provenance or that
 * the record's own text already explains (special keys, resource links).
 */
export function effectText(e: Effect, c?: Character): string | null {
  const when = 'when' in e && e.when?.length ? ` ${e.when.map((w) => WHEN_LABEL[w] ?? w).join(', ')}` : '';
  switch (e.type) {
    case 'ac.base':
      return `AC ${e.base} + DEX${e.dexCap == null ? '' : ` (max ${e.dexCap})`}`;
    case 'ac.bonus':
      return `${signed(e.value)} AC${when}`;
    case 'save.bonus':
      return `${signed(e.value)} to ${e.saves?.length ? `${e.saves.join('/')} saves` : 'all saves'}${e.deathSaves ? ' and death saves' : ''}`;
    case 'check.bonus':
      return `${signed(e.value)} to ability checks`;
    case 'initiative.bonus':
      return typeof e.value === 'number' ? `${signed(e.value)} initiative` : `adds ${e.value} modifier to initiative`;
    case 'advantage':
      return `advantage on ${e.on.map(rollTagLabel).join(', ')}${when}`;
    case 'speed':
      return `${e.mode} ${e.value} ft${e.hover ? ' (hover)' : ''}${when}`;
    case 'sense':
      return `${humanize(e.sense)} ${e.range} ft`;
    case 'resistance':
      return e.damage === 'all' ? 'resistance to all damage' : `${e.damage} resistance`;
    case 'attack': {
      const p = e.profile;
      const r = p.range;
      const range = r.kind === 'melee' ? `reach ${r.reach} ft` : r.kind === 'ranged' ? `range ${r.normal}/${r.long} ft` : `thrown ${r.normal}/${r.long} ft`;
      return `${diceText(p.damage)} ${p.damageType}${p.magicBonus ? `, ${signed(p.magicBonus)} magic` : ''}, ${range}${p.properties.length ? `, ${p.properties.join(', ')}` : ''}${p.silvered ? ', silvered' : ''}`;
    }
    case 'cast': {
      const spell = c?.spells.find((s) => s.id === e.spell)?.name ?? humanize(e.spell);
      const comp = e.components === 'none' ? ', 0 V/S/M components' : '';
      const use = e.consumes === 'item' ? ', used up' : e.consumes === 'pool' ? ', spends a use' : '';
      return `casts ${spell}${comp}${use}`;
    }
    case 'consumable': {
      const u = e.use;
      const act = e.action !== 'none' ? ` (${COST_LABEL[e.action].toLowerCase()})` : '';
      if (u.kind === 'heal') return `heals ${diceText(u.dice, u.flat)}${act}`;
      if (u.kind === 'timed-effect') return `${humanize(u.effect)}${act}`;
      if (u.kind === 'self-state') return `${humanize(u.state)}${act}`;
      if (u.kind === 'thrown-splash') return `${diceText(u.dice)} ${u.damageType} on a hit${act}`;
      return `use by hand${act}`;
    }
    default:
      return null;
  }
}

/** The effects of an item or feature that say something, joined. */
export function effectsSummary(effects: readonly Effect[], c?: Character): string {
  return effects
    .map((e) => effectText(e, c))
    .filter((s): s is string => !!s)
    .join('; ');
}

export function itemWeightText(i: Item): string {
  if (i.weight == null) return 'weight unknown';
  const w = i.weight * i.qty;
  return `${lb(w)} lb`;
}

export function qtyName(i: Item): string {
  return i.qty !== 1 ? `${i.qty} × ${i.name}` : i.name;
}

/** Groups of items by where they are, in a fixed order: slots, carried, each container, each stash, unplaced. */
export interface ItemGroup {
  key: string;
  label: string;
  items: Item[];
  /** Container or place id when the group is one. */
  ownerId?: string;
  kind: 'slot' | 'carried' | 'container' | 'stash' | 'unplaced';
}

export function groupItems(c: Character, opts: { includeCoins?: boolean } = {}): ItemGroup[] {
  const keep = (i: Item) => opts.includeCoins || i.kind !== 'coin';
  const groups: ItemGroup[] = [];
  const slotItems = c.items.filter((i) => 'slot' in i.loc && keep(i));
  if (slotItems.length) groups.push({ key: 'slots', label: 'Worn and held', items: slotItems, kind: 'slot' });
  const carried = c.items.filter((i) => 'carried' in i.loc && keep(i));
  if (carried.length) groups.push({ key: 'carried', label: 'Carried', items: carried, kind: 'carried' });
  for (const box of c.items.filter((i) => i.container)) {
    const inside = c.items.filter((i) => 'container' in i.loc && i.loc.container === box.id && keep(i));
    if (inside.length) groups.push({ key: `container:${box.id}`, label: `In ${box.name}`, items: inside, ownerId: box.id, kind: 'container' });
  }
  for (const place of c.places) {
    const there = c.items.filter((i) => 'stash' in i.loc && i.loc.stash === place.id && keep(i));
    if (there.length) groups.push({ key: `stash:${place.id}`, label: `Stashed at ${place.name}`, items: there, ownerId: place.id, kind: 'stash' });
  }
  // items whose container or place no longer exists are listed rather than dropped
  const known = new Set(groups.flatMap((g) => g.items.map((i) => i.id)));
  const lost = c.items.filter((i) => !known.has(i.id) && !('unplaced' in i.loc) && keep(i));
  const unplaced = c.items.filter((i) => 'unplaced' in i.loc && keep(i)).concat(lost);
  if (unplaced.length) groups.push({ key: 'unplaced', label: 'Not placed yet', items: unplaced, kind: 'unplaced' });
  return groups;
}

/** "150 pp, 25 gp" from the coin items, largest denomination first. */
export function coinsText(c: Character): string {
  const order = ['pp', 'gp', 'ep', 'sp', 'cp'];
  const coins = c.items
    .filter((i) => i.coin)
    .sort((a, b) => order.indexOf(a.coin!.denomination) - order.indexOf(b.coin!.denomination));
  return coins.length ? coins.map((i) => `${thousands(i.qty)} ${i.coin!.denomination}`).join(', ') : 'none';
}

/** A file name made from a character name: letters, digits, dashes and underscores only. */
export function fileStem(name: string, fallback = 'character'): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

/** "Rogue 3" from a feature source; the level is added only when the label does not already end in a number. */
export function sourceText(src: { label: string; level?: number }): string {
  const label = src.label.trim();
  return src.level != null && !/\d\)?$/.test(label) ? `${label} ${src.level}` : label;
}
