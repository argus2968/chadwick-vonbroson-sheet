/**
 * The dice pad: loose dice with no effect on the Character (legacy/index.html 4514-4516).
 */
import type { Character } from '../../model/types';
import { parseDamageFormula, rollDie } from '../dice';
import type { Rng } from '../types';
import type { SimpleRoll } from './types';

/** Sizes the old dice pad offers. Any other size works too. */
export const PAD_DICE = [4, 6, 8, 10, 12, 20, 100] as const;

export function rollQuickDie(sides: number, rng: Rng): SimpleRoll {
  const r = rollDie(rng, sides);
  return {
    kind: 'dice',
    title: `Quick d${sides}`,
    total: r,
    detail: `1d${sides}[${r}]`,
    tag: `d${sides}`,
    tone: 'info',
    rolls: [{ label: `d${sides}`, sides, rolls: [r], total: r }],
  };
}

/** A healing formula the pad rolls without drinking anything. */
export interface PadHealing {
  id: string;
  /** The button's text. */
  label: string;
  /** The dock's title. */
  title: string;
  count: number;
  sides: number;
  flat: number;
  tag: string;
}

/**
 * The pad's two healing buttons (legacy 1028-1029, 4515-4516): the potions of the DMG p. 187 table,
 * worded as the old dock worded them.
 */
export const PAD_HEALING: readonly PadHealing[] = [
  { id: 'healing', label: 'Heal 2d4+2', title: 'Potion of Healing', count: 2, sides: 4, flat: 2, tag: 'HEAL' },
  { id: 'superior-healing', label: 'Sup 8d4+8', title: 'Superior Healing Potion', count: 8, sides: 4, flat: 8, tag: 'SUP HEAL' },
];

/** Rolls one of `PAD_HEALING` (or any formula of that shape). Nothing is drunk and no hit points change. */
export function rollPadHealing(healing: PadHealing | string, rng: Rng): SimpleRoll {
  const h = typeof healing === 'string' ? PAD_HEALING.find((x) => x.id === healing) : healing;
  if (!h) throw new Error(`No pad healing "${String(healing)}".`);
  const rs = Array.from({ length: h.count }, () => rollDie(rng, h.sides));
  const sum = rs.reduce((a, b) => a + b, 0);
  return {
    kind: 'dice',
    title: h.title,
    total: sum + h.flat,
    detail: `${h.count}d${h.sides}[${rs.join('+')}] + ${h.flat} HP`,
    tag: h.tag,
    tone: 'crit',
    rolls: [{ label: `d${h.sides}`, sides: h.sides, rolls: rs, total: sum }],
  };
}

/**
 * A rider the player wrote on a custom attack row (`AttackEntry.custom.riders`): its dice formula,
 * rolled once, never doubled. Returns null when the row or the rider does not exist.
 */
export function rollAttackRider(character: Character, attackId: string, riderId: string, rng: Rng): SimpleRoll | null {
  const attack = character.attacks.find((a) => a.id === attackId);
  const rider = attack?.custom?.riders?.find((r) => r.id === riderId);
  if (!attack || !rider) return null;
  const parsed = parseDamageFormula(rider.dice, 0);
  const groups = parsed.dice.map((d) => {
    const rolls = Array.from({ length: Math.abs(d.count) }, () => rollDie(rng, d.sides));
    const sum = rolls.reduce((a, b) => a + b, 0);
    return { label: `${Math.abs(d.count)}d${d.sides}`, sides: d.sides, rolls, total: d.count < 0 ? -sum : sum };
  });
  const total = Math.max(0, groups.reduce((n, g) => n + g.total, 0) + parsed.flat);
  const flat = parsed.flat ? ` ${parsed.flat > 0 ? '+' : '-'} ${Math.abs(parsed.flat)}` : '';
  const type = rider.damageType ? ` ${rider.damageType}` : '';
  return {
    kind: 'follow-up',
    title: `${attack.name}: ${rider.name}`,
    total,
    detail: `${groups.map((g) => `${g.label}[${g.rolls.join('+')}]`).join(' + ')}${flat}${type}`,
    tag: rider.damageType ? rider.damageType.toUpperCase() : 'RIDER',
    tone: 'info',
    rolls: groups,
  };
}
