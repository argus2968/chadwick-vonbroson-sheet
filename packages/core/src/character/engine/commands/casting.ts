/**
 * Casting a spell from a chosen source, and the Ring of Spell Storing and scroll bookkeeping.
 *
 * The old sheet (legacy/index.html 3263-3273, 3489-3499, 3546-3556) spent "the Ring first, then a
 * Sorcerer slot" from two counters. Here the Ring's stored spells are the truth, so a casting
 * names its source: a slot, a stored spell, a scroll, or another item with a `cast` effect.
 * `{ kind: 'auto' }` keeps the old one-click order for the buttons that had it.
 */
import { rulingsOf } from '../rulings';
import type { Draft } from 'immer';
import { storedSpellLevels } from '../../model/inventory';
import type { Character, Item, Spell, StoredSpell, TimedEffectKey } from '../../model/types';
import { defineCommand } from '../../store/commands';
import type { CommandOutcome, RuleWarning } from '../../store/commands';
import { slotLevelOfPool } from '../derive';
import { TIMED_EFFECT_RULES } from '../derive/registry';
import type { Rulings } from '../rulings';
import type { SpellSource } from '../types';
import { coinTotal, giveCoins, takeCoins } from './coins';
import { TIMED_EFFECT_LIFE, concentrationIdOf } from './rules';
import { dismissConcentrationCheck, markEconomy, maxOf, needItem, poolOfOwner, refuse, retrievalNote, slotPools, startEffect, storageItem, storedLevels, wholeNumber } from './support';
import type { Sheet } from './support';

export type ChosenSpellSource = Exclude<SpellSource, { kind: 'auto' }>;

export interface RingEntry {
  spell: string;
  level: number;
}

/**
 * The source the old sheet's one-click buttons would use (legacy 3263-3273): the Ring when it
 * holds the spell, else a spell slot when one is left, else nothing. Silence is not looked at
 * here; the cast itself refuses, as the old sheet did after picking the slot.
 */
export function pickSpellSource(character: Character, spellId: string): ChosenSpellSource | null {
  const ring = character.items.find((i) => i.storage?.stored.some((s) => s.spell === spellId));
  if (ring) return { kind: 'ring', itemId: ring.id };
  const spell = character.spells.find((s) => s.id === spellId);
  if (!spell || !spell.known || spell.level < 1) return null;
  const slotLeft = character.resources.some((r) => {
    const level = slotLevelOfPool(r);
    return level != null && level >= spell.level && r.cur > 0;
  });
  return slotLeft ? { kind: 'slot' } : null;
}

/** The first spell of his own that a slot of this level can cast, in spell-list order. */
function firstSpellForSlot(character: Character, slotLevel: number, reactionSpells = true): Spell | undefined {
  return character.spells.find((s) => s.known && s.level >= 1 && s.level <= slotLevel && (reactionSpells || s.castingTime !== 'reaction'));
}

/**
 * What a Long Rest puts into the Ring when nothing else is said: one spell per unused slot while
 * there is room (the old sheet added one level per leftover slot, legacy 4529-4530). The old
 * sheet never said which spell; this names the first spell of his list that the slot can cast.
 */
export function planRingTopUp(character: Character, reactionSpells = rulingsOf(character).longRestStoresReactionSpells): RingEntry[] {
  const ring = character.items.find((i) => i.storage);
  if (!ring?.storage) return [];
  let free = ring.storage.capacityLevels - storedSpellLevels(ring);
  const out: RingEntry[] = [];
  const pools = character.resources
    .map((pool) => ({ pool, level: slotLevelOfPool(pool) }))
    .filter((p): p is { pool: (typeof character.resources)[number]; level: number } => p.level != null)
    .sort((a, b) => a.level - b.level);
  for (const { pool, level } of pools) {
    // review N3: off, a spell is stored by casting it, so a reaction spell (no trigger) is skipped
    const spell = firstSpellForSlot(character, level, reactionSpells);
    if (!spell) continue;
    for (let n = 0; n < pool.cur && level <= free; n++) {
      out.push({ spell: spell.id, level });
      free -= level;
    }
  }
  return out;
}

/**
 * What "reload" puts into the Ring when nothing else is said: the free levels filled with the
 * first leveled spell of his list that still fits (the old button only set the counter to full,
 * legacy 4547).
 */
export function planRingReload(character: Character, itemId?: string): RingEntry[] {
  const ring = character.items.find((i) => i.storage && (!itemId || i.id === itemId));
  if (!ring?.storage) return [];
  let free = ring.storage.capacityLevels - storedSpellLevels(ring);
  const out: RingEntry[] = [];
  for (;;) {
    const spell = character.spells.find((s) => s.known && s.level >= 1 && s.level <= free);
    if (!spell) break;
    out.push({ spell: spell.id, level: spell.level });
    free -= spell.level;
  }
  return out;
}

/** A spell with a verbal component, or one whose components nobody wrote down (the old sheet blocked everything but Absorb Elements). */
function isVerbal(spell: Spell | undefined): boolean {
  return spell?.components ? spell.components.v : true;
}

/** The timed effects that are this spell (Shield, Absorb Elements, Death Ward), from the derive registry. */
function effectsOfSpell(spellId: string): TimedEffectKey[] {
  return (Object.keys(TIMED_EFFECT_RULES) as TimedEffectKey[]).filter((k) => TIMED_EFFECT_RULES[k].spell === spellId);
}

function titleOf(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

export function slugOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The rule warning of a casting with a verbal component made inside Silence. */
function verbalInSilence(name: string, from: string, recordId: string): RuleWarning {
  return {
    code: 'verbal-in-silence',
    text: `${name} from ${from} has a verbal component; inside Silence a spell with a verbal component cannot be cast.`,
    source: 'PHB p. 275',
    recordId,
  };
}

/** Scribing a spell scroll, by spell level 0 to 9 (XGtE p. 133; rarity DMG p. 200). */
export const SCROLL_SCRIBING: { gp: number; time: string; rarity: 'common' | 'uncommon' | 'rare' | 'very-rare' | 'legendary' }[] = [
  { gp: 15, time: '1 day', rarity: 'common' },
  { gp: 25, time: '1 day', rarity: 'common' },
  { gp: 250, time: '3 days', rarity: 'uncommon' },
  { gp: 500, time: '1 workweek', rarity: 'uncommon' },
  { gp: 2500, time: '2 workweeks', rarity: 'rare' },
  { gp: 5000, time: '4 workweeks', rarity: 'rare' },
  { gp: 15000, time: '8 workweeks', rarity: 'very-rare' },
  { gp: 25000, time: '16 workweeks', rarity: 'very-rare' },
  { gp: 50000, time: '32 workweeks', rarity: 'very-rare' },
  { gp: 250000, time: '48 workweeks', rarity: 'legendary' },
];

const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

export function castingCommands(rulings: Rulings) {
  /**
   * What a spell does once it is out, whatever it came from: its timed effect, and the mount when
   * the item used is the one that summons it. Returns what happened, for the caller's message.
   */
  function applySpellEffects(c: Sheet, spellId: string, sourceId: string, viaItem: Draft<Item> | null): { effects: TimedEffectKey[]; summoned: boolean } {
    const effects = effectsOfSpell(spellId);
    for (const key of effects) startEffect(c, key, sourceId, TIMED_EFFECT_LIFE[key].duration);
    let summoned = false;
    if (viaItem && c.mount && c.mount.sourceItem === viaItem.id) {
      c.mount.summoned = true;
      summoned = true;
    }
    return { effects, summoned };
  }

  function outOfEverything(c: Sheet, name: string): string {
    const slots = slotPools(c).map((p) => p.pool.name);
    const parts = [...(storageItem(c) ? ['Ring'] : []), ...slots];
    return parts.length ? `Out of ${parts.join(' & ')} — check Scribed Scrolls!` : `Nothing to cast ${name} with.`;
  }

  /** Spends the source, then applies the spell. Returns the message and any rule it bent. */
  function cast(c: Sheet, spellId: string, source: SpellSource): CommandOutcome {
    const warnings: RuleWarning[] = [];
    const record = c.spells.find((s) => s.id === spellId) as Spell | undefined;
    const silence = c.combat.selfStates.includes('silence');
    let name = record?.name ?? titleOf(spellId);

    let chosen: ChosenSpellSource;
    if (source.kind === 'auto') {
      const picked = pickSpellSource(c as Character, spellId);
      if (!picked) refuse(outOfEverything(c, name));
      chosen = picked;
    } else chosen = source;

    let text: string;
    let viaItem: Draft<Item> | null = null;
    let usedUp = false;

    if (chosen.kind === 'slot') {
      if (!record || record.level < 1) refuse(`${name} is not a spell cast with a slot (a cantrip, or not on the sheet).`);
      // A spell he does not know is cast anyway, with a warning (guardrails warn, they never block).
      if (!record.known) {
        warnings.push({
          code: 'spell-not-known',
          text: `${name} is not one of the character's known spells; a spell slot casts only spells known or prepared.`,
          source: 'PHB p. 201',
          recordId: record.id,
        });
      }
      const fits = slotPools(c).filter((p) => p.level >= record.level);
      const slot = fits.find((p) => p.pool.cur > 0);
      if (!slot) refuse(fits[0] ? `No ${fits[0].pool.name} left.` : `No spell slots for ${name}.`);
      // Inside Silence a spell with a verbal component cannot be cast (PHB p. 275). The old sheet
      // refused (legacy 3266); guardrails warn and never block, so the casting is made and the
      // warning says what it bends (tests/oracle/README.md, explained differences).
      if (silence && isVerbal(record)) warnings.push(verbalInSilence(name, slot.pool.name, record.id));
      slot.pool.cur -= 1;
      text = `Cast ${name} (${slot.pool.name}: ${slot.pool.cur}/${maxOf(c, slot.pool)} left)`;
    } else if (chosen.kind === 'ring') {
      const item = storageItem(c, chosen.itemId);
      if (!item?.storage) refuse(`No spell-storing item with id "${chosen.itemId}".`);
      const stored = item.storage.stored;
      const at = stored.findIndex((s) => s.spell === spellId);
      if (at < 0) refuse(`${item.name} holds no ${name}.`);
      const entry = stored[at]!;
      name = record?.name ?? entry.name;
      // §7.14: the old sheet took 1 level per cast whatever the spell's level.
      if (rulings.ringCastCostsOneLevel && entry.level > 1) entry.level -= 1;
      else stored.splice(at, 1);
      text = `Cast ${name} from Ring (0 components! ${storedLevels(item)}/${item.storage.capacityLevels} left)`;
    } else {
      const item = needItem(c, chosen.itemId);
      const effect = item.effects.find((e) => e.type === 'cast' && e.spell === spellId);
      if (!effect || effect.type !== 'cast') refuse(`${item.name} does not cast ${name}.`);
      const isScroll = item.kind === 'scroll';
      const where = retrievalNote(c, item);
      if (effect.components === 'normal' && silence && isVerbal(record) && !(isScroll && rulings.scrollsIgnoreSilence)) warnings.push(verbalInSilence(name, item.name, record?.id ?? spellId));
      // review N6: off, a Spellwrought Tattoo skips only the material component (TCoE p. 135)
      if (item.kind === 'tattoo' && effect.components === 'none' && silence && !rulings.tattoosNeedNoComponents && (!record || isVerbal(record))) warnings.push(verbalInSilence(name, item.name, record?.id ?? spellId));
      if (effect.consumes === 'item') {
        if (item.qty <= 0) refuse(isScroll ? `No ${name} scrolls left — scribe more (25 gp)!` : `No ${item.name} left!`);
        item.qty -= 1;
        usedUp = true;
        text = isScroll ? `Cast ${name} from Spell Scroll! (${item.qty} left)` : `Cast ${name} from ${item.name} (${item.qty} left)`;
      } else if (effect.consumes === 'pool') {
        const pool = poolOfOwner(c, item);
        if (!pool || pool.cur <= 0) refuse(`${item.name}: no uses left.`);
        pool.cur -= 1;
        text = `Cast ${name} from ${item.name} (${pool.cur}/${maxOf(c, pool)} left)`;
      } else text = `Cast ${name} from ${item.name}`;
      text += where;
      viaItem = item;
    }

    // Casting it: the action it takes, concentration, and what the spell leaves running
    // (legacy 3550-3553 and 3493-3495: Shield and Absorb Elements a reaction, anything else an action).
    markEconomy(c, record ? (record.castingTime ?? 'action') : 'action');
    if (record?.concentration) {
      c.combat.concentration = concentrationIdOf(spellId);
      dismissConcentrationCheck(c);
    }
    applySpellEffects(c, spellId, usedUp && viaItem ? viaItem.id : spellId, viaItem);
    return warnings.length ? { text, warnings } : { text };
  }

  const castSpell = defineCommand<{ spell: string; source: SpellSource }>('castSpell', 'spend', (c, { spell, source }) => cast(c, spell, source));

  /** Adds one stored spell. Refuses when it does not fit or, with `fromSlot`, when no slot is left. */
  function store(c: Sheet, item: Draft<Item>, entry: RingEntry, fromSlot: boolean): { stored: StoredSpell; slot: string | null } {
    const storage = item.storage!;
    const record = c.spells.find((s) => s.id === entry.spell);
    const level = Math.max(1, wholeNumber(entry.level, 1));
    const name = record?.name ?? titleOf(entry.spell);
    // A cantrip, a spell below its own level or more levels than the item holds are stored
    // anyway; the registry reports the rule warning (src/engine/warnings.ts, storage-*).
    let slot: string | null = null;
    if (fromSlot) {
      const pool = slotPools(c).find((p) => p.level >= level && p.pool.cur > 0)?.pool;
      if (!pool) refuse(`No spell slot of level ${level} or higher left.`);
      pool.cur -= 1;
      slot = `${pool.name}: ${pool.cur}/${maxOf(c, pool)} left`;
    }
    const stored: StoredSpell = { spell: entry.spell, name, level };
    storage.stored.push(stored);
    return { stored, slot };
  }

  const storeSpellInRing = defineCommand<{ itemId: string; spell: string; level: number; fromSlot: boolean }>(
    'storeSpellInRing',
    'spend',
    (c, { itemId, spell, level, fromSlot }) => {
      const item = storageItem(c, itemId);
      if (!item?.storage) refuse(`No spell-storing item with id "${itemId}".`);
      const res = store(c, item, { spell, level }, fromSlot);
      return `Stored ${res.stored.name} (level ${res.stored.level}) in ${item.name}: ${storedLevels(item)}/${item.storage.capacityLevels} levels${res.slot ? ` · ${res.slot}` : ''}.`;
    },
  );

  /**
   * The old "reload" button (legacy 4547): the Ring is full again. `spells` says what goes in;
   * without it the free levels are filled as `planRingReload` says.
   */
  const reloadRing = defineCommand<{ itemId?: string; spells?: RingEntry[] }>('reloadRing', 'restore', (c, { itemId, spells }) => {
    const item = storageItem(c, itemId);
    if (!item?.storage) refuse('No spell-storing item.');
    const add = spells ?? planRingReload(c as Character, item.id);
    if (!add.length) return;
    for (const entry of add) store(c, item, entry, false);
    return `${item.name} reloaded (${storedLevels(item)}/${item.storage.capacityLevels})!`;
  });

  /**
   * Scribes a spell scroll at the cost and time of the XGtE p. 133 table for the spell's level (a
   * 1st-level scroll: 25 gp, 1 day; legacy 4549-4561): pays in gold, or in platinum with the change
   * in gold when the gold is short, and adds one scroll. Short of coin, the scroll is still made
   * and nothing is paid; the result carries a rule warning.
   */
  const scribeScroll = defineCommand<{ spell: string }>('scribeScroll', 'item', (c, { spell }): string | CommandOutcome => {
    const typed = String(spell ?? '').trim();
    if (!typed) refuse('Name the spell to scribe.');
    const low = typed.toLowerCase();
    const leveled = c.spells.filter((s) => s.level >= 1);
    const record =
      c.spells.find((s) => s.id === typed || s.name.toLowerCase() === low) ??
      leveled.find((s) => low.includes(s.name.toLowerCase())) ??
      (low.length >= 3 ? leveled.find((s) => s.name.toLowerCase().includes(low)) : undefined);
    const name = record?.name ?? typed;
    const spellId = record?.id ?? slugOf(typed);
    // A spell not on the sheet is taken as 1st level, as the old sheet did.
    const level = Math.max(0, Math.min(9, record?.level ?? 1));
    const row = SCROLL_SCRIBING[level]!;
    const warnings: RuleWarning[] = [];

    let paid = `-${row.gp.toLocaleString('en-US')} gp`;
    const gp = coinTotal(c, 'gp');
    const pp = coinTotal(c, 'pp');
    const ppNeeded = Math.ceil(row.gp / 10);
    if (gp >= row.gp) takeCoins(c, 'gp', row.gp);
    else if (pp >= ppNeeded) {
      takeCoins(c, 'pp', ppNeeded);
      const change = ppNeeded * 10 - row.gp;
      if (change > 0) giveCoins(c, 'gp', change);
      paid = `-${ppNeeded} pp${change > 0 ? `, +${change} gp change` : ''}`;
    } else {
      paid = 'not paid';
      warnings.push({
        code: 'scroll-cost-not-paid',
        text: `A level ${level} spell scroll costs ${row.gp.toLocaleString('en-US')} gp; there are ${gp} gp and ${pp} pp on hand. The scroll was added and no coins were taken.`,
        source: 'XGtE p. 133',
      });
    }

    const scrolls = c.items.filter((i) => i.kind === 'scroll');
    const existing = scrolls.find((i) => i.effects.some((e) => e.type === 'cast' && e.spell === spellId)) ?? scrolls.find((i) => i.id === `spell-scroll-${spellId}`);
    if (existing) existing.qty += 1;
    else {
      // A new kind of scroll: like the scrolls he has, and kept where they are kept.
      const like = scrolls[0];
      const container = c.items.find((i) => i.container);
      let id = `spell-scroll-${spellId}`;
      for (let k = 2; c.items.some((i) => i.id === id); k++) id = `spell-scroll-${spellId}-${k}`;
      const fresh: Item = {
        id,
        name: `Spell Scroll: ${name}`,
        kind: 'scroll',
        qty: 1,
        weight: like ? like.weight : null,
        weightSource: like ? like.weightSource : 'none',
        rarity: row.rarity,
        attunement: null,
        ck: like ? like.ck : null,
        note: level === 0 ? 'Cantrip' : `${ordinal(level)} level`,
        source: 'XGtE p. 133',
        loc: like ? (JSON.parse(JSON.stringify(like.loc)) as Item['loc']) : container ? { container: container.id } : { carried: true },
        effects: record ? [{ type: 'cast', spell: record.id, components: 'normal', consumes: 'item' }] : [],
      };
      const lastScroll = c.items.reduce((at, i, idx) => (i.kind === 'scroll' ? idx : at), -1);
      c.items.splice(lastScroll >= 0 ? lastScroll + 1 : c.items.length, 0, fresh as Draft<Item>);
    }
    const text = level === 1 && paid === '-25 gp' ? `Scribed ${name} scroll (-25 gp)` : `Scribed ${name} scroll (${level === 0 ? 'cantrip' : `level ${level}`}, ${row.time}, ${paid})`;
    return warnings.length ? { text, warnings } : text;
  });

  return { castSpell, storeSpellInRing, reloadRing, scribeScroll, cast, store, applySpellEffects };
}
