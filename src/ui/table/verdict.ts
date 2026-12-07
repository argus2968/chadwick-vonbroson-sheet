/**
 * What the stage can say about a roll without being told: the stamp over the disc, and the things
 * that may still be spent on the roll (the response window). Read from the controller; no state.
 */
import type { AmountResult, D20Result, PlayController, RollResult } from '../view/controller';
import type { AttackView, RollBoost } from '../view/types';
import type { TableCard } from './hand';

export interface Stamp {
  text: string;
  good: boolean;
}

export const isDeathSave = (c: PlayController, r: D20Result): boolean => !!c.view.deathSave && r.spec.id === c.view.deathSave.id;
export const isConcentrationSave = (c: PlayController, r: D20Result): boolean => r.spec.id === c.view.vitals.concentrationSave.id;

/**
 * Whether a d20 roll passed, when anything decides it. An attack: the dice, his answer, or the
 * target's armor class (live.verdict). A death save: 10. A concentration save: the DC the damage
 * set (`dc`, remembered by the stage for this roll). Anything else: null, the DM decides.
 * 2014 rules: a natural 20 or 1 decides attack rolls and death saves only.
 */
export function passed(c: PlayController, r: D20Result, dc: number | null): boolean | null {
  if (r.spec.kind === 'attack') return c.live.verdict ? c.live.verdict.result === 'hit' : null;
  if (isDeathSave(c, r)) return r.nat20 ? true : r.nat1 ? false : r.total >= 10;
  if (dc !== null) return r.total >= dc;
  return null;
}

export function stampOf(c: PlayController, r: RollResult | null, dc: number | null): Stamp | null {
  if (!r) return null;
  if (r.kind !== 'd20') return r.crit ? { text: 'Critical', good: true } : null;
  const ok = passed(c, r, dc);
  if (r.spec.kind === 'attack') {
    if (r.nat20) return { text: 'Critical hit', good: true };
    if (r.nat1) return { text: 'Natural 1: miss', good: false };
    return ok === null ? null : { text: ok ? 'Hit' : 'Miss', good: ok };
  }
  if (isDeathSave(c, r)) {
    if (r.nat20) return { text: 'Back up: 1 hit point', good: true };
    if (r.nat1) return { text: 'Natural 1: two failures', good: false };
    return { text: ok ? 'Pass' : 'Failure', good: !!ok };
  }
  return ok === null ? null : { text: ok ? 'Pass' : 'Fail', good: ok };
}

/** The roll boosts that can still be spent on this roll: the response window. `failed`: the roll is known to have failed or missed. */
export function boostsFor(c: PlayController, r: D20Result, failed: boolean): RollBoost[] {
  const { view, live } = c;
  const attack = r.spec.kind === 'attack';
  // a natural 20 on an attack already hits and crits: nothing to buy. A natural 1 misses whatever
  // the total, so dice added to the total buy nothing either (a reroll still can).
  if (attack && r.nat20) return [];
  // a death save takes them like any save. At his table the mark of the first roll stays when the
  // total changes (the old sheet): the stage then asks which mark is to stand, in one press
  const death = isDeathSave(c, r);
  // a natural 20 on a death save is already the best there is; a save that passed needs nothing
  if (death && (r.nat20 || !failed)) return [];
  return view.rollBoosts.filter(
    (b) =>
      !(attack && r.nat1 && b.kind === 'add-dice') &&
      (b.appliesTo.includes(r.spec.kind) || (death && b.appliesTo.includes('save'))) &&
      (live.pools[b.poolId] ?? 0) > 0 &&
      !r.boosts?.some((x) => x.name === b.name) &&
      (!b.onFailOnly || failed) &&
      (b.id === 'lucky' ? r.can?.lucky !== false : b.id === 'favored' ? r.can?.favored !== false : true),
  );
}

/** The attack a result belongs to. */
export function attackOf(c: PlayController, r: RollResult | null): AttackView | undefined {
  if (!r) return undefined;
  const id = r.kind === 'd20' ? r.spec.attack?.id : r.attackId;
  return id ? c.view.attacks.find((a) => a.id === id) : undefined;
}

/** The card of the hand a result came from, if it came from one. */
export function cardOf(c: PlayController, cards: readonly TableCard[], r: RollResult | null, played: { cardId: string; seq: number } | null): TableCard | undefined {
  // the card that was played last answers for a roll only when that roll is the one it made
  const playedId = played && (!r || r.kind === 'd20' || r.seq === played.seq + 1) ? played.cardId : null;
  if (!r) return playedId ? cards.find((k) => k.id === playedId) : undefined;
  const attack = attackOf(c, r);
  if (attack) {
    const played = cards.find((k) => k.id === playedId);
    if (played && (played.attack?.id === attack.id || played.modes.some((m) => m.id === attack.id))) return played;
    return cards.find((k) => k.attack?.id === attack.id || k.modes.some((m) => m.id === attack.id));
  }
  // a check card's own roll; else the card that was just played and made this roll (Cunning Action: Hide rolls Stealth)
  if (r.kind === 'd20') return cards.find((k) => k.roll?.spec.id === r.spec.id && k.group === 'check') ?? (played && r.seq - (r.boosts?.length ?? 0) === played.seq + 1 ? cards.find((k) => k.id === played.cardId && k.group !== 'attack' && k.group !== 'check') : undefined);
  const title = r.title.toLowerCase();
  const named = cards.find((k) => title.startsWith(k.name.toLowerCase()) || (k.itemId && c.live.items.find((i) => i.id === k.itemId)?.name.toLowerCase() === title));
  return named ?? (playedId ? cards.find((k) => k.id === playedId && k.group !== 'attack') : undefined);
}

/** The damage of a result split by damage type: "19 damage: 14 piercing + 5 thunder". */
export function splitByType(r: AmountResult): [string, number][] {
  const by = new Map<string, number>();
  for (const g of r.groups) {
    const type = g.kind === 'sneak' || g.kind === 'weapon' ? r.type : g.label;
    by.set(type, (by.get(type) ?? 0) + g.dice.reduce((a, d) => a + d, 0));
  }
  by.set(r.type, (by.get(r.type) ?? 0) + r.flat);
  return [...by].filter(([, v]) => v > 0);
}
