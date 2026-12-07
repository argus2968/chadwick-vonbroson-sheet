/**
 * Breakdown cards: for every number the screens show, the number and what it is made of, in
 * order, each part naming the item, feature or rule it comes from and the rules text that
 * explains it (Charlie, 2026-12-06: a Strength save reads "Base -1 · Stone of Good Luck +1 ·
 * Blessing of Protection +1").
 *
 * Pure: reads (character, derived). The parts are derive's own `Total.parts`, so a card always
 * adds up to the number on the sheet; speed and load, which derive keeps as plain numbers, are
 * built here from the same data.
 */
import type { Derived, DerivedAttack, Part, Total } from '../engine';
import { rulingsOf } from '../engine';
import type { Rulings } from '../engine';
import { itemIsActive } from '../engine/derive/facts';
import { DEFAULT_WALK_SPEED } from '../engine/derive/registry';
import { signed } from '../engine/dice';
import { ABILITIES, ABILITY_KEYS, SKILLS } from '../model/catalog/rules';
import { itemsOnPerson, loadContribution } from '../model/inventory';
import type { AbilityKey, Character, SkillKey } from '../model/types';
import { resolveTerm, termKey } from './glossary';

/** One line of a card. */
export interface CardPart {
  label: string;
  value: number;
  /** Id of the item, feature or spell it comes from, when there is one. */
  sourceId: string | null;
  sourceKind: NonNullable<Part['sourceKind']> | null;
  /** Key for `resolveTerm` that opens the rules text of what contributed it (so the card can nest), or null. */
  termKey: string | null;
}

/** A damage die of an attack card. */
export interface CardDice {
  label: string;
  /** "1d8". */
  dice: string;
  doublesOnCrit: boolean;
  sourceId: string | null;
  termKey: string | null;
}

export type CardStyle = 'modifier' | 'score';

export interface BreakdownCard {
  /** The card's id: what `breakdownCard` takes. */
  id: string;
  title: string;
  total: number;
  /** 'modifier' totals print signed (+1), 'score' totals plain (21). */
  style: CardStyle;
  parts: CardPart[];
  /** The rules text of the number itself, when there is one. */
  termKey: string | null;
  /** Damage cards: the dice rolled besides the flat part. */
  dice?: CardDice[];
  /** Load card: the capacity the total is measured against. */
  limit?: number;
}

const ABILITY_BY_NAME = new Map(ABILITIES.map((a) => [a.name, a.key]));
const ABILITY_NAME = Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])) as Record<AbilityKey, string>;

// --- term keys ------------------------------------------------------------------------------------

interface Ctx {
  c: Character;
  d: Derived;
  rulings: Rulings;
  /** Memo of which keys resolve. */
  ok: Map<string, boolean>;
}

function resolves(ctx: Ctx, key: string | null | undefined): string | null {
  if (!key) return null;
  let hit = ctx.ok.get(key);
  if (hit === undefined) {
    hit = resolveTerm(key, ctx.c, ctx.d, ctx.rulings) != null;
    ctx.ok.set(key, hit);
  }
  return hit ? key : null;
}

/** The rules text of the record a part came from: its `ck`. */
function recordTerm(ctx: Ctx, sourceId: string | undefined): string | null {
  if (!sourceId) return null;
  const c = ctx.c;
  const record = c.items.find((i) => i.id === sourceId) ?? c.features.find((f) => f.id === sourceId) ?? c.spells.find((s) => s.id === sourceId);
  return resolves(ctx, record?.ck ?? null);
}

function partTerm(ctx: Ctx, p: Part): string | null {
  if (p.sourceId) {
    const t = recordTerm(ctx, p.sourceId);
    if (t) return t;
  }
  switch (p.key) {
    case 'ability': {
      const ability = ABILITY_BY_NAME.get(p.label);
      return ability ? resolves(ctx, termKey.ability(ability)) : null;
    }
    case 'proficiency':
      return resolves(ctx, 'prof-bonus');
    case 'cover':
      return resolves(ctx, 'cover-rules');
    case 'advantage':
    case 'disadvantage':
      return resolves(ctx, 'adv-modes');
    case 'concentration':
      return resolves(ctx, 'concentration');
    default:
      return null;
  }
}

function toPart(ctx: Ctx, p: Part, label = p.label): CardPart {
  return { label, value: p.value, sourceId: p.sourceId ?? null, sourceKind: p.sourceKind ?? null, termKey: partTerm(ctx, p) };
}

/** A card from a derived Total. `baseAbility`: that ability's modifier is labelled "Base" (his wording for a check or save). */
function fromTotal(ctx: Ctx, id: string, title: string, total: Total, style: CardStyle, term: string | null, baseAbility?: AbilityKey): BreakdownCard {
  let based = false;
  // Within a run of bonuses of one kind, items before features (his example: "Stone of Good Luck +1 · Blessing of Protection +1").
  const rank = (p: Part) => (p.sourceKind === 'item' ? 0 : p.sourceKind === 'feature' ? 1 : 0);
  const ordered = [...total.parts];
  for (const key of new Set(total.parts.map((p) => p.key).filter((k) => k?.endsWith('-bonus')))) {
    const at = ordered.flatMap((p, i) => (p.key === key ? [i] : []));
    const sorted = at.map((i) => ordered[i]!).sort((a, b) => rank(a) - rank(b));
    at.forEach((i, k) => (ordered[i] = sorted[k]!));
  }
  const parts = ordered.map((p) => {
    if (baseAbility && !based && p.key === 'ability' && p.label === ABILITY_NAME[baseAbility]) {
      based = true;
      return toPart(ctx, p, 'Base');
    }
    return toPart(ctx, p);
  });
  return { id, title, total: total.total, style, parts, termKey: resolves(ctx, term) };
}

// --- the cards ------------------------------------------------------------------------------------

/** Ids of every card for this state, in sheet order. */
export function breakdownIds(derived: Derived): string[] {
  return [
    ...ABILITY_KEYS.map((a) => `check-${a}`),
    ...ABILITY_KEYS.map((a) => `save-${a}`),
    'death-save',
    'concentration-save',
    ...SKILLS.map((s) => `skill-${s.key}`),
    ...derived.tools.map((t) => `tool-${t.id}`),
    'initiative',
    'ac',
    'ac-base',
    'passive-perception',
    'passive-insight',
    'passive-investigation',
    'spell-dc',
    'spell-attack',
    ...derived.attacks.flatMap((a) => [...(a.toHit ? [`attack-hit-${a.id}`] : []), `attack-damage-${a.id}`]),
    'max-hp-rule',
    'max-hp-phb',
    'speed',
    'fly',
    'load',
  ];
}

function attackCard(ctx: Ctx, a: DerivedAttack, which: 'hit' | 'damage'): BreakdownCard | null {
  if (which === 'hit') {
    if (!a.toHit) return null;
    return fromTotal(ctx, `attack-hit-${a.id}`, `${a.name}: to hit`, a.toHit, 'modifier', termKey.attackHit(a.id));
  }
  const card = fromTotal(ctx, `attack-damage-${a.id}`, `${a.name}: damage`, a.damage.flat, 'modifier', termKey.attackDamage(a.id));
  card.dice = a.damage.terms.map((t) => ({
    label: t.label,
    dice: `${t.dice.count}d${t.dice.sides}`,
    doublesOnCrit: t.doublesOnCrit,
    sourceId: t.sourceId ?? null,
    termKey: recordTerm(ctx, t.sourceId),
  }));
  if (a.sneakAttack.eligible && a.sneakAttack.dice > 0) {
    const owner = ctx.c.features.find((f) => f.effects.some((e) => e.type === 'special' && e.key === 'sneak-attack'));
    card.dice.push({ label: 'SA', dice: `${a.sneakAttack.dice}d6`, doublesOnCrit: true, sourceId: owner?.id ?? null, termKey: recordTerm(ctx, owner?.id) });
  }
  return card;
}

function abilityCheckCard(ctx: Ctx, ability: AbilityKey): BreakdownCard {
  const d = ctx.d;
  const total: Total = {
    total: 0,
    parts: [
      { label: ABILITY_NAME[ability], value: d.abilities[ability].mod, sourceKind: 'ability', key: 'ability' },
      // The bonus to every ability check (the old sheet's "stone"), as derive gives it to initiative.
      ...d.initiative.bonus.parts.filter((p) => p.key === 'check-bonus'),
    ],
  };
  total.total = total.parts.reduce((n, p) => n + p.value, 0);
  return fromTotal(ctx, `check-${ability}`, `${ABILITY_NAME[ability]} check`, total, 'modifier', termKey.ability(ability), ability);
}

/** The owner of the flying speed the movement uses: an active item or a feature with a `speed` effect in 'fly' mode. */
function flyOwner(c: Character): { id: string; name: string } | null {
  const isFly = (effects: Character['items'][number]['effects']) => effects.some((e) => e.type === 'speed' && e.mode === 'fly');
  return c.items.find((i) => itemIsActive(i) && isFly(i.effects)) ?? c.features.find((f) => isFly(f.effects)) ?? null;
}

/** The walking speed before conditions: the best `speed` effect in 'walk' mode of a feature or active item, else the default. */
function walkBase(c: Character): { owner: { id: string; name: string } | null; value: number } {
  let best: { owner: { id: string; name: string } | null; value: number } = { owner: null, value: DEFAULT_WALK_SPEED };
  for (const o of [...c.features, ...c.items.filter(itemIsActive)]) {
    for (const e of o.effects) if (e.type === 'speed' && e.mode === 'walk' && (!best.owner || e.value > best.value)) best = { owner: o, value: e.value };
  }
  return best;
}

function speedCard(ctx: Ctx, which: 'speed' | 'fly'): BreakdownCard {
  const { c, d } = ctx;
  const m = d.movement;
  const total = which === 'fly' ? m.fly : m.walk;
  const { owner, value: base } = which === 'fly' ? { owner: flyOwner(c), value: m.flyBase } : walkBase(c);
  const parts: CardPart[] = [
    {
      label: owner?.name ?? (which === 'fly' ? 'No flying speed' : 'Walking speed'),
      value: base,
      sourceId: owner?.id ?? null,
      sourceKind: owner ? (c.items.some((i) => i.id === owner.id) ? 'item' : 'feature') : 'rule',
      termKey: recordTerm(ctx, owner?.id),
    },
  ];
  if (total !== base) {
    parts.push({
      label: m.immobilized ? 'Immobilized (speed 0)' : m.halved ? 'Exhaustion (speed halved)' : 'Other',
      value: total - base,
      sourceId: null,
      sourceKind: 'state',
      termKey: m.immobilized || !m.halved ? null : resolves(ctx, 'exhaustion-rules'),
    });
  }
  return { id: which, title: which === 'fly' ? 'Flying speed' : 'Speed', total, style: 'score', parts, termKey: null };
}

function loadCard(ctx: Ctx): BreakdownCard {
  const { c, d } = ctx;
  const parts: CardPart[] = itemsOnPerson(c)
    .map((item) => ({ item, lb: loadContribution(c, item) }))
    .filter((x) => x.lb > 0)
    .map(({ item, lb }) => ({
      label: item.qty > 1 ? `${item.name} ×${item.qty}` : item.name,
      value: Math.round(lb * 100) / 100,
      sourceId: item.id,
      sourceKind: 'item' as const,
      termKey: recordTerm(ctx, item.id),
    }));
  return { id: 'load', title: 'Load', total: d.load.carried, style: 'score', parts, termKey: null, limit: d.load.capacity };
}

function cardFor(ctx: Ctx, id: string): BreakdownCard | null {
  const d = ctx.d;
  const ability = (s: string): AbilityKey | null => ((ABILITY_KEYS as string[]).includes(s) ? (s as AbilityKey) : null);
  if (id.startsWith('check-')) {
    const a = ability(id.slice(6));
    return a ? abilityCheckCard(ctx, a) : null;
  }
  if (id.startsWith('save-')) {
    const a = ability(id.slice(5));
    return a ? fromTotal(ctx, id, `${ABILITY_NAME[a]} save`, d.saves[a].bonus, 'modifier', termKey.save(a), a) : null;
  }
  if (id.startsWith('skill-')) {
    const s = d.skills[id.slice(6) as SkillKey];
    return s ? fromTotal(ctx, id, s.name, s.bonus, 'modifier', termKey.skill(s.skill), s.ability) : null;
  }
  if (id.startsWith('tool-')) {
    const t = d.tools.find((x) => x.id === id.slice(5));
    return t ? fromTotal(ctx, id, t.name, t.bonus, 'modifier', termKey.tool(t.id), t.ability) : null;
  }
  if (id.startsWith('attack-hit-') || id.startsWith('attack-damage-')) {
    const hit = id.startsWith('attack-hit-');
    const a = d.attacks.find((x) => x.id === id.slice(hit ? 11 : 14));
    return a ? attackCard(ctx, a, hit ? 'hit' : 'damage') : null;
  }
  switch (id) {
    case 'death-save':
      return fromTotal(ctx, id, 'Death save', d.deathSave.bonus, 'modifier', 'death-saves');
    case 'concentration-save':
      return fromTotal(ctx, id, 'Concentration save', d.concentrationSave.bonus, 'modifier', 'concentration', 'CON');
    case 'initiative':
      return fromTotal(ctx, id, 'Initiative', d.initiative.bonus, 'modifier', 'initiative-breakdown', 'DEX');
    case 'ac':
      return fromTotal(ctx, id, 'Armor Class', d.ac.total, 'score', 'ac-shield');
    case 'ac-base':
      return fromTotal(ctx, id, 'Armor Class without the Shield spell', d.ac.base, 'score', 'ac-shield');
    case 'passive-perception':
      return fromTotal(ctx, id, 'Passive Perception', d.passives.perception, 'score', 'passive-senses');
    case 'passive-insight':
      return fromTotal(ctx, id, 'Passive Insight', d.passives.insight, 'score', 'passive-senses');
    case 'passive-investigation':
      return fromTotal(ctx, id, 'Passive Investigation', d.passives.investigation, 'score', 'passive-senses');
    case 'spell-dc':
      return fromTotal(ctx, id, 'Spell save DC', d.spellcasting.saveDc, 'score', 'spellcasting-stats');
    case 'spell-attack':
      return fromTotal(ctx, id, 'Spell attack', d.spellcasting.attackBonus, 'modifier', 'spellcasting-stats');
    case 'max-hp-rule':
      return fromTotal(ctx, id, 'Maximum hit points (max hit die every level)', d.hp.maxHpRule, 'score', 'hp-breakdown');
    case 'max-hp-phb':
      return fromTotal(ctx, id, 'Maximum hit points (PHB fixed average)', d.hp.phbAverage, 'score', 'hp-breakdown');
    case 'speed':
    case 'fly':
      return speedCard(ctx, id);
    case 'load':
      return loadCard(ctx);
    default:
      return null;
  }
}

const context = (character: Character, derived: Derived, rulings: Rulings): Ctx => ({ c: character, d: derived, rulings, ok: new Map() });

/**
 * The card for one number, or null for an id that is not there. Ids: `check-STR`, `save-STR`,
 * `death-save`, `concentration-save`, `skill-<key>`, `tool-<id>`, `initiative`, `ac`, `ac-base`,
 * `passive-perception|insight|investigation`, `spell-dc`, `spell-attack`, `attack-hit-<attackId>`,
 * `attack-damage-<attackId>`, `max-hp-rule`, `max-hp-phb`, `speed`, `fly`, `load`.
 */
export function breakdownCard(id: string, character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): BreakdownCard | null {
  return cardFor(context(character, derived, rulings), id);
}

/** Every card for this state, keyed by id, in sheet order. */
export function breakdownCards(character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): Record<string, BreakdownCard> {
  const ctx = context(character, derived, rulings);
  const out: Record<string, BreakdownCard> = {};
  for (const id of breakdownIds(derived)) {
    const card = cardFor(ctx, id);
    if (card) out[id] = card;
  }
  return out;
}

/** The total as the sheet prints it: "+1" for a modifier, "21" for a score. */
export function cardTotalText(card: BreakdownCard): string {
  return card.style === 'modifier' ? signed(card.total) : String(card.total);
}

/**
 * The card as one line. A modifier: "Base -1 · Stone of Good Luck +1 · Blessing of Protection +1 = +1".
 * A score: "Serpent Scale Armor 14 · Dexterity +4 · Sentinel Shield +2 · Blessing of Protection +1 = 21".
 */
export function cardLine(card: BreakdownCard): string {
  const parts = card.parts.map((p, i) => `${p.label} ${card.style === 'score' && i === 0 ? String(p.value) : signed(p.value)}`);
  return `${parts.join(' · ')} = ${cardTotalText(card)}`;
}
