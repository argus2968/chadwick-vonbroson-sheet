/**
 * The hand: every thing he can do right now, as cards, made from whatever the view holds. Pure:
 * a controller in, cards out. Nothing here names a character; a card comes from a record of the
 * view (an attack row, a spell with its sources, a bonus action, a reaction, an item with a use, a
 * state the engine counts as an action, a scene's check) and from the engine's own answers (the
 * dice a roll would use, whether Sneak Attack applies, whether a weapon is ready).
 *
 * A card says what it is for (mark, name, the number that matters, its territory), what it costs
 * (a turn token; a slot, a stored spell, a use, the item itself) and whether it can be played now.
 * A card that cannot be played says why in a few words. Nothing is ever blocked for good: the
 * table refuses a dim card once and a second, deliberate press plays it.
 */
import { SELF_STATE_RULES } from '../../engine/commands/rules';
import type { PlayController, RollOutlook, SneakOutlook, StateGroup, TurnPhase } from '../view/controller';
import type { AttackView, DamageSpec, DamageType, ItemView, ReactionView, RollSpec, School, SpellView } from '../view/types';
import { signed } from '../view/format';
import { BEHAVIOUR_EFFECTS, attackTags, bonusTags, itemTags, reactionTags, territoryOf, type Territory } from '../theme/territory';
import { itemArt, type ArtSpec } from './art';
import { attackLabel, groupAttacks } from '../play/combat/parts';
import { ROW_KEYS, outlookWords, plainLine, plainNotes, properAfterColon } from '../play/combat/words';

/** Which turn token pays for a card. 'free': nothing does (a check out of combat). */
export type Lane = 'action' | 'bonus' | 'reaction' | 'free';
/** The row a card sits in. */
export type CardGroup = 'attack' | 'cast' | 'use' | 'move' | 'bonus' | 'reaction' | 'check';

/** One way to pay for a card besides its turn token: a slot, a stored spell, a scroll, a charge. */
export interface CardSource {
  id: string;
  kind: 'slot' | 'ring' | 'scroll' | 'item' | 'at-will';
  label: string;
  left: number;
  /** Why this source cannot be used right now (in a bag, inside Silence). */
  blocked?: string;
}

export interface CardOption {
  id: string;
  label: string;
}

export type PlaySpec =
  | { kind: 'attack'; attackId: string }
  | { kind: 'save-attack'; attackId: string }
  | { kind: 'bonus'; id: string }
  | { kind: 'reaction'; id: string }
  | { kind: 'reaction-attack'; id: string; attackId: string }
  | { kind: 'spell'; spellId: string }
  | { kind: 'item'; itemId: string }
  | { kind: 'state'; group: StateGroup; id: string }
  | { kind: 'check'; spec: RollSpec };

export type CardArt = ArtSpec;

/** What an effect tag (src/ui/theme/territory.ts) is drawn with, when the record has no mark of its own. */
const EFFECT_ART: Record<string, ArtSpec> = {
  healing: { glyph: 'heal' },
  'temp-hp': { glyph: 'heal' },
  restoration: { glyph: 'heal' },
  teleport: { glyph: 'teleport' },
  planar: { glyph: 'teleport' },
  reroll: { glyph: 'luck' },
  movement: { glyph: 'tempo' },
  'extra-action': { glyph: 'tempo' },
  advantage: { mark: { group: 'situation', id: 'aim' } },
  'damage-reduction': { mark: { group: 'situation', id: 'dodge' } },
  inspiration: { mark: { group: 'situation', id: 'inspiration' } },
  ward: { mark: { group: 'school', id: 'abjuration' } },
  ac: { mark: { group: 'school', id: 'abjuration' } },
  illusion: { mark: { group: 'school', id: 'illusion' } },
  summon: { mark: { group: 'school', id: 'conjuration' } },
  'spell-storage': { glyph: 'ring' },
};

/** The drawing of a thing from what it does: its own effect tags, then the engine behaviour it is. */
export function artOfEffects(tags: readonly string[] | undefined, behaviour: string | undefined, fallback: ArtSpec): ArtSpec {
  for (const t of [...(tags ?? []), ...(behaviour ? (BEHAVIOUR_EFFECTS[behaviour] ?? []) : [])]) if (EFFECT_ART[t]) return EFFECT_ART[t]!;
  return fallback;
}

export interface TableCard {
  id: string;
  lane: Lane;
  group: CardGroup;
  name: string;
  /** A few words over the name: "Melee · 5 ft", "Cantrip · 60 ft", "Potion". */
  kicker: string;
  territory: Territory | null;
  art: CardArt;
  /** The number that matters: "+8" to hit, "DC 14", "1d10+1". */
  stat: { value: string; label: string } | null;
  /** A second figure on the face: the damage an attack deals. */
  aside: string | null;
  /** What the lifted card says: the dice it would roll and why, what it deals, its notes. */
  lines: { text: string; tone?: 'good' | 'bad' | 'plain' }[];
  sources: CardSource[];
  options: CardOption[];
  /** A pool of uses printed on the card as pips. */
  uses: { poolId: string; name: string; left: number; max: number } | null;
  /** How many he has (an item). */
  qty: number | null;
  playable: boolean;
  /** Why not, in a few words (the ribbon across a dim card). */
  why: string | null;
  /** The same, as a sentence for the lifted card. */
  whyLong: string | null;
  /** What keeps it from being played: its own state (not in hand, no uses left), or only its lane's token. */
  dimBy: 'own' | 'lane' | null;
  hotkey: string | null;
  /** Tooltip key of its rule card. */
  term: string | null;
  play: PlaySpec;
  /** The d20 it rolls and how it would be rolled now. */
  roll: { spec: RollSpec; outlook: RollOutlook } | null;
  sneak: SneakOutlook | null;
  attack: AttackView | null;
  /** Every way of attacking with the weapon (melee, thrown), when there is more than one. */
  modes: AttackView[];
  /** The item that puts this card in the hand (a weapon in a hand, a ring on a finger). */
  itemId: string | null;
  /** A spell's level (0: a cantrip). Null: not a spell. */
  level: number | null;
  /** The container it is in (a weapon or a potion in a bag): such cards lie in that bag's pile, not in the hand. */
  bagId: string | null;
}

/** What the table itself knows that changes which cards are alive. */
export interface HandContext {
  /** An attack against him is on the stage: the reactions that answer an attack are alive. */
  incoming: boolean;
}

const TOKEN_USED: Record<Exclude<Lane, 'free'>, string> = { action: 'Action used', bonus: 'Bonus action used', reaction: 'Reaction used' };
/** 5e conditions under which he cannot take actions or reactions (PHB appendix A). */
const NO_ACTIONS = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'];
/** Keys of the bonus lane and the reaction lane, in order (the digits the scene tabs and the death save leave free). */
export const BONUS_KEYS = ['4', '5', '6', '7'] as const;
export const REACTION_KEYS = ['8', '9'] as const;

const cap1 = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const sentence = (s: string): string => `${cap1(s.replace(/[.\s]+$/, ''))}${/[!?]$/.test(s.trim()) ? '' : '.'}`;
/** "Bag of Holding (Campaign)" -> "Bag of Holding": the note in brackets is the record's, not the card's. */
const bare = (name: string): string => name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

/** "Ranged, 150 / 600 ft" -> "150/600 ft": the way of attacking is said beside it. */
const shortRange = (range: string): string => range.replace(/^[A-Za-z]+,\s*/, '').replace(/\s*\/\s*/g, '/');

/** A damage formula in a few characters: "1d8+5", "1d8+5 + 1d8". */
export function dice(spec: DamageSpec): string {
  const terms = spec.terms.map((t, i) => `${t.count}d${t.sides}${i === 0 && spec.flat ? signed(spec.flat) : ''}`);
  if (terms.length === 0) return spec.flat ? String(spec.flat) : '';
  return terms.join(' + ');
}
/** The same with each die's damage type named: "1d8+5 piercing + 1d8 thunder". */
function diceNamed(spec: DamageSpec): string {
  return spec.terms.map((t, i) => `${t.count}d${t.sides}${i === 0 && spec.flat ? signed(spec.flat) : ''} ${t.label}`).join(' + ');
}

interface Ctx {
  /** An attack against him is on the stage. */
  incoming: boolean;
  c: PlayController;
  /** Why no card can be played at all right now. */
  blanket: { short: string; long: string } | null;
  phase: TurnPhase;
}

/** Why a lane cannot be paid for now, if it cannot. */
function laneWhy(x: Ctx, lane: Lane): { short: string; long: string } | null {
  if (x.blanket) return x.blanket;
  if (lane === 'free') return null;
  const { live } = x.c;
  if (lane !== 'reaction' && x.phase === 'theirs') return { short: 'Their turn', long: 'It is not your turn. Start your turn first.' };
  if (live.economy[lane]) return { short: TOKEN_USED[lane], long: `${TOKEN_USED[lane]} this turn.` };
  return null;
}

function finish(card: Omit<TableCard, 'playable' | 'why' | 'whyLong' | 'dimBy'>, x: Ctx, own: { short: string; long: string } | null): TableCard {
  const lane = laneWhy(x, card.lane);
  const why = lane ?? own;
  // its own reason is the one printed on the card: the lane's is said once, on the lane's token
  return { ...card, playable: !why, why: (own ?? lane)?.short ?? null, whyLong: why?.long ?? null, dimBy: own ? 'own' : lane ? 'lane' : null };
}

const BASE = { sources: [] as CardSource[], options: [] as CardOption[], uses: null, qty: null, hotkey: null, roll: null, sneak: null, attack: null, modes: [] as AttackView[], itemId: null, aside: null, stat: null, level: null as number | null, bagId: null as string | null };

/** The container an item is in, if it is in one. */
const bagOf = (items: readonly ItemView[], id: string | null | undefined): string | null => {
  const it = id ? items.find((i) => i.id === id) : undefined;
  return it?.where.at === 'container' ? it.where.id : null;
};
const FULL = { short: 'At full hit points', long: 'You are at full hit points: it would heal nothing.' };

function attackArt(a: AttackView): CardArt {
  const types = [...new Set(a.damage.terms.map((t) => t.type).filter((t): t is DamageType => !!t))];
  // a ranged weapon is known by its shape (a bow), not by the kind of wound it leaves
  if (a.delivery === 'ranged' && types.length <= 1) return { mark: { group: 'delivery', id: 'ranged' } };
  return { mark: { group: 'damage', id: types[0] }, ...(types[1] ? { second: types[1] } : {}) };
}

function attackLines(c: PlayController, a: AttackView, outlook: RollOutlook | null, sneak: SneakOutlook | null): TableCard['lines'] {
  const lines: TableCard['lines'] = [];
  if (outlook) lines.push({ text: sentence(outlookWords(outlook)), tone: outlook.flat10 || outlook.mode === 'normal' ? 'plain' : outlook.mode === 'adv' ? 'good' : 'bad' });
  if (a.save) lines.push({ text: `The target makes a ${a.save.ability} save against DC ${a.save.dc}.` });
  lines.push({ text: `${a.save ? 'On a failed save' : 'On a hit'}: ${diceNamed(a.damage)}.` });
  if (sneak) lines.push({ text: sentence(properAfterColon(sneak.reason)), tone: sneak.applies ? 'good' : 'bad' });
  for (const r of a.riders ?? []) lines.push({ text: `${r.label}: ${dice(r.damage)}.` });
  void c;
  return lines;
}

function attackCards(x: Ctx): TableCard[] {
  const { view, live, outlook, sneak } = x.c;
  const groups = groupAttacks(view.attacks, live.attackModes);
  return groups.map((g, i) => {
    const a = g.attack;
    const o = a.toHit ? outlook(a.toHit) : null;
    const sa = sneak(a);
    const both = [a.delivery === 'spell' ? 'Cantrip' : cap1(a.delivery), shortRange(a.range)].filter(Boolean).join(' · ');
    // a long range says the way of attacking by itself ("150/600 ft")
    const kicker = both.length > 16 ? shortRange(a.range) : both;
    const notReady = a.ready === false;
    const where = a.where ? bare(a.where) : null;
    // the engine's own reason, cut to its head for the band: "Carried", "Two-handed", "In the Bag of Holding"
    const head = a.readiness ? plainNotes(a.readiness)[0]?.split(':')[0] : null;
    const own = notReady
      ? {
          short: bare(head ?? where ?? 'Not in hand').replace(/^In (?!the )/, 'In the '),
          long: plainNotes(a.readiness ?? (where ? `${where}: 1 action to draw` : 'Not in hand')).map(sentence).join(' '),
        }
      : null;
    const card: Omit<TableCard, 'playable' | 'why' | 'whyLong' | 'dimBy'> = {
      ...BASE,
      id: `attack:${g.key}`,
      lane: 'action',
      group: 'attack',
      name: a.name,
      kicker,
      territory: territoryOf(attackTags(a), 'offence'),
      art: attackArt(a),
      stat: a.toHit && o ? { value: o.flat10 ? String(10 + a.toHit.bonus) : signed(a.toHit.bonus), label: o.flat10 ? 'no die' : 'to hit' } : a.save ? { value: `DC ${a.save.dc}`, label: `${a.save.ability} save` } : null,
      aside: dice(a.damage),
      lines: attackLines(x.c, a, o, sa),
      hotkey: ROW_KEYS[i] ?? null,
      term: a.term ?? null,
      play: a.toHit ? { kind: 'attack', attackId: a.id } : { kind: 'save-attack', attackId: a.id },
      roll: a.toHit && o ? { spec: a.toHit, outlook: o } : null,
      sneak: sa,
      attack: a,
      modes: g.modes,
      itemId: a.weaponId ?? null,
      level: a.delivery === 'spell' ? 0 : null,
      bagId: bagOf(live.items, a.weaponId),
    };
    return finish(card, x, own);
  });
}

function sourcesOf(list: { id: string; kind: string; label: string; count: number; caveat?: string; blockedBy?: string }[] | undefined): CardSource[] {
  return (list ?? []).map((s) => ({
    id: s.id,
    kind: (['slot', 'ring', 'scroll', 'item', 'at-will'].includes(s.kind) ? s.kind : 'item') as CardSource['kind'],
    label: s.label,
    left: Number.isFinite(s.count) && s.count < 1000 ? s.count : 1,
    ...(s.blockedBy ? { blocked: plainLine(s.blockedBy) } : s.caveat ? { blocked: bare(plainLine(s.caveat)) } : {}),
  }));
}
/** What costs him least comes first: a spell stored in an item or on a scroll before one of his own slots. */
const SOURCE_RANK: Record<CardSource['kind'], number> = { 'at-will': 0, ring: 1, item: 1, scroll: 2, slot: 3 };
export const bySourceCost = (sources: readonly CardSource[]): CardSource[] => [...sources].sort((a, b) => SOURCE_RANK[a.kind] - SOURCE_RANK[b.kind]);
/** The sources a card can be paid from right now, the cheapest first. */
export const openSources = (card: Pick<TableCard, 'sources'>): CardSource[] => bySourceCost(card.sources.filter((s) => s.left > 0 && !s.blocked));

function noSource(sources: CardSource[]): { short: string; long: string } | null {
  if (sources.length === 0 || sources.some((s) => s.left > 0 && !s.blocked)) return null;
  const blocked = sources.find((s) => s.left > 0 && s.blocked);
  if (blocked?.blocked) return { short: blocked.blocked.split(':')[0]!.replace(/^In /, 'In the '), long: sentence(blocked.blocked) };
  return { short: 'Nothing left to cast it from', long: `No ${sources.map((s) => s.label.toLowerCase()).join(', ')} left.` };
}

function spellCards(x: Ctx, taken: Set<string>, free = false): TableCard[] {
  const { view, live } = x.c;
  const out: TableCard[] = [];
  for (const s of view.spells ?? []) {
    if (s.castingTime !== 'action' && s.castingTime !== 'bonus') continue;
    if (taken.has(s.name.toLowerCase())) continue;
    const atWill = s.sources.some((q) => q.kind === 'at-will');
    // a cantrip that is not an attack row and not something to concentrate on has nothing to press
    if (atWill && !s.concentration) continue;
    const sources = sourcesOf(s.sources.filter((q) => q.kind !== 'at-will'));
    const on = live.concentration === s.id;
    const lines: TableCard['lines'] = [];
    if (s.brief) lines.push({ text: sentence(plainLine(s.brief)) });
    lines.push({ text: `${s.level === 0 ? 'Cantrip' : `Level ${s.level}`}${s.concentration ? ' · concentration' : ''} · ${s.components}.` });
    if (on) lines.push({ text: 'You are concentrating on it now.', tone: 'good' });
    else if (s.concentration && live.concentration) lines.push({ text: 'Casting it ends what you are concentrating on.', tone: 'bad' });
    out.push(
      finish(
        {
          ...BASE,
          id: `spell:${s.id}`,
          lane: free ? 'free' : s.castingTime,
          group: 'cast',
          name: s.name,
          kicker: s.level === 0 ? 'Cantrip' : `Level ${s.level}${s.concentration ? ' · conc.' : ''}`,
          territory: territoryOf({ ...(s.school ? { school: s.school } : {}), concentration: s.concentration }, 'arcane'),
          art: { mark: { group: 'school', id: s.school } },
          lines,
          sources,
          term: s.term,
          play: { kind: 'spell', spellId: s.id },
          itemId: s.sources.find((q) => q.itemId)?.itemId ?? null,
          level: s.level,
        },
        x,
        on ? { short: 'Concentrating', long: 'You are concentrating on it now.' } : noSource(sources),
      ),
    );
  }
  return out;
}

function itemWhere(it: ItemView, items: ItemView[]): { short: string; long: string } | null {
  if (it.qty <= 0) return { short: 'None left', long: 'None left.' };
  if (it.where.at === 'container') {
    const id = it.where.id;
    const box = bare(items.find((i) => i.id === id)?.name ?? 'a container');
    return { short: `In the ${box}`, long: `In the ${box}: 1 action to take out.` };
  }
  if (it.where.at === 'stash') return { short: `At ${it.where.place}`, long: `Left at ${it.where.place}.` };
  return null;
}

function itemCards(x: Ctx, taken: Set<string>): TableCard[] {
  const { view, live } = x.c;
  const out: TableCard[] = [];
  for (const id of view.quickItemIds) {
    const it = live.items.find((i) => i.id === id);
    if (!it?.use || taken.has(it.id)) continue;
    const heal = it.use.heal;
    out.push(
      finish(
        {
          ...BASE,
          id: `item:${it.id}`,
          lane: it.use.cost === 'free' ? 'free' : it.use.cost,
          group: 'use',
          name: it.name.replace(/^Potion of /, ''),
          kicker: it.name.startsWith('Potion of ') ? 'Potion' : cap1(it.kind),
          territory: territoryOf(itemTags(it)),
          art: itemArt(it.kind),
          stat: heal ? { value: dice(heal), label: 'heal' } : null,
          lines: [...(it.summary ? [{ text: sentence(plainLine(it.summary)) }] : []), { text: `${it.use.label}: one ${it.use.cost === 'free' ? 'free use' : it.use.cost}. ${it.qty} left.` }],
          qty: it.qty,
          term: it.term ?? `item:${it.id}`,
          play: { kind: 'item', itemId: it.id },
          itemId: it.id,
          bagId: bagOf(live.items, it.id),
        },
        x,
        itemWhere(it, live.items) ?? (heal && live.hp >= view.vitals.hpMax ? FULL : null),
      ),
    );
  }
  return out;
}

/** States the engine counts as taking an action (the Dodge action), as cards. */
function moveCards(x: Ctx, taken: Set<string>): TableCard[] {
  const { view, live } = x.c;
  const out: TableCard[] = [];
  for (const d of view.states.self) {
    const rule = SELF_STATE_RULES[d.id as keyof typeof SELF_STATE_RULES];
    if (rule?.marks !== 'action' || taken.has(d.name.toLowerCase())) continue;
    const on = live.states.includes(d.id);
    // "Dodging" is the state; the card is the action that starts it
    const name = d.name.replace(/ing$/, (m) => (d.name === 'Dodging' ? 'e' : m));
    out.push(
      finish(
        {
          ...BASE,
          id: `state:${d.id}`,
          lane: 'action',
          group: 'move',
          name,
          kicker: 'Action',
          territory: territoryOf({ effects: d.valence === 'favour' ? ['ward'] : [] }, 'defence'),
          art: { mark: { group: 'situation', id: d.tag } },
          lines: [{ text: sentence(d.effect) }],
          term: d.term ?? `state:${d.id}`,
          play: { kind: 'state', group: 'states', id: d.id },
        },
        x,
        on ? { short: 'In effect', long: `${d.name} until your next turn.` } : null,
      ),
    );
  }
  return out;
}

function bonusCards(x: Ctx): TableCard[] {
  const { view, live } = x.c;
  return view.bonusActions.map((b, i) => {
    const pool = b.poolId ? view.pools.find((p) => p.id === b.poolId) : undefined;
    const left = pool ? (live.pools[pool.id] ?? 0) : null;
    const territory = territoryOf(bonusTags(b));
    return finish(
      {
        ...BASE,
        id: `bonus:${b.id}`,
        lane: 'bonus',
        group: 'bonus',
        name: b.name,
        kicker: view.features.find((f) => f.id === (b.featureId ?? b.id))?.source ?? 'Bonus action',
        territory,
        art: b.heal ? { glyph: 'heal' } : artOfEffects(undefined, b.id, { mark: { group: 'action', id: 'bonus' } }),
        stat: b.heal ? { value: dice(b.heal), label: 'heal' } : null,
        lines: [{ text: sentence(plainLine(b.effect).replace(/^bonus action(?:\s*\([^)]*\))?:\s*/i, '')) }],
        options: (b.options ?? []).map((o) => ({ id: o, label: o })),
        uses: pool && left !== null ? { poolId: pool.id, name: pool.name, left, max: pool.max } : null,
        hotkey: BONUS_KEYS[i] ?? null,
        term: b.term ?? null,
        play: { kind: 'bonus', id: b.id },
      },
      x,
      left === 0 ? { short: 'No uses left', long: `${pool?.name ?? b.name}: no uses left until a ${pool?.recharge ?? 'rest'}.` } : b.heal && live.hp >= view.vitals.hpMax ? FULL : null,
    );
  });
}

function reactionArt(r: ReactionView, attack: AttackView | undefined): CardArt {
  if (attack) return attackArt(attack);
  if (r.school) return { mark: { group: 'school', id: r.school as School } };
  return artOfEffects(undefined, r.id, { mark: { group: 'action', id: 'reaction' } });
}

function reactionCards(x: Ctx): TableCard[] {
  const { view, live, outlook, sneak } = x.c;
  return view.reactions.map((r, i) => {
    const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
    const sources = sourcesOf(r.sources);
    const o = attack?.toHit ? outlook(attack.toHit) : null;
    const sa = attack ? sneak(attack) : null;
    const raisesAc = !!r.sources && r.school === 'abjuration' && view.vitals.shieldSpellBonus > 0 && /\bAC\b/.test(r.effect);
    const pool = r.poolId ? view.pools.find((p) => p.id === r.poolId) : undefined;
    const left = pool ? (live.pools[pool.id] ?? 0) : null;
    return finish(
      {
        ...BASE,
        id: `react:${r.id}`,
        lane: 'reaction',
        group: 'reaction',
        name: r.name,
        kicker: attack ? `${cap1(attack.delivery)} · ${shortRange(attack.range)}` : r.school ? cap1(r.school) : (view.features.find((f) => f.id === (r.featureId ?? r.id))?.source ?? 'Reaction'),
        territory: attack ? territoryOf(reactionTags(r, attack), 'offence') : territoryOf(reactionTags(r), 'defence'),
        art: reactionArt(r, attack),
        stat: attack?.toHit && o ? { value: signed(attack.toHit.bonus), label: 'to hit' } : raisesAc ? { value: `+${view.vitals.shieldSpellBonus}`, label: 'AC' } : null,
        aside: attack ? dice(attack.damage) : null,
        lines: attack ? attackLines(x.c, attack, o, sa) : [{ text: sentence(plainLine(r.effect)) }],
        sources,
        uses: pool && left !== null ? { poolId: pool.id, name: pool.name, left, max: pool.max } : null,
        hotkey: REACTION_KEYS[i] ?? null,
        term: r.term ?? null,
        play: attack ? { kind: 'reaction-attack', id: r.id, attackId: attack.id } : { kind: 'reaction', id: r.id },
        roll: attack?.toHit && o ? { spec: attack.toHit, outlook: o } : null,
        sneak: sa,
        attack: attack ?? null,
      },
      x,
      left === 0
        ? { short: 'No uses left', long: `${pool?.name ?? r.name}: no uses left.` }
        : (noSource(sources) ??
            // a ward against an attack answers an attack: it is alive while one is on the stage
            (raisesAc && !x.incoming && !live.shieldUp ? { short: 'When an attack hits you', long: `${r.name} answers an attack on you. Type the attack roll the DM gave on the stage (D): it is offered there with what it would change.` } : null)),
    );
  });
}

function checkCards(x: Ctx): TableCard[] {
  const { view, live, outlook } = x.c;
  const checks = live.tab === 'explore' ? view.explore.checks : view.social.checks;
  const RANK = ['Not proficient', 'Proficient', 'Expertise'];
  return checks.map((k, i) => {
    const o = outlook(k.roll);
    return finish(
      {
        ...BASE,
        id: `check:${k.roll.id}`,
        lane: 'free',
        group: 'check',
        name: k.name,
        kicker: RANK[k.rank] ?? '',
        territory: null,
        art: { text: k.ability },
        stat: { value: signed(k.roll.bonus), label: 'check' },
        lines: [{ text: sentence(outlookWords(o)), tone: o.mode === 'adv' ? 'good' : o.mode === 'dis' ? 'bad' : 'plain' }, ...(k.use && k.use.trim().toLowerCase() !== RANK[k.rank]?.toLowerCase() ? [{ text: sentence(k.use) }] : [])],
        hotkey: ROW_KEYS[i] ?? null,
        term: k.roll.term ?? null,
        play: { kind: 'check', spec: k.roll },
        roll: { spec: k.roll, outlook: o },
      },
      x,
      null,
    );
  });
}

/** The hand for the scene on the table. */
export function buildHand(c: PlayController, ctx: HandContext = { incoming: false }): TableCard[] {
  const { view, live } = c;
  const stopped = view.states.conditions.find((d) => live.conditions.includes(d.id) && NO_ACTIONS.includes(d.tag));
  const blanket = live.atZero
    ? live.fate?.kind === 'dead'
      ? { short: 'Dead', long: 'He is dead: nothing can be played.' }
      : { short: 'You are down', long: 'At 0 hit points you are unconscious: you can only make death saves.' }
    : stopped
      ? { short: stopped.name, long: `${stopped.name}: you cannot take actions or reactions.` }
      : null;
  const x: Ctx = { c, blanket, phase: live.turn.phase, incoming: ctx.incoming };
  if (live.tab !== 'combat') {
    // out of combat the hand is the scene's checks; a cantrip to concentrate on stays at hand, and no token pays for it
    return [...checkCards(x), ...spellCards(x, new Set(), true).filter((k) => k.sources.length === 0)];
  }
  const attacks = attackCards(x);
  const bonus = bonusCards(x);
  const reactions = reactionCards(x);
  const named = new Set([...attacks, ...bonus, ...reactions].map((k) => k.name.toLowerCase()));
  const spells = spellCards(x, named);
  const viaSpell = new Set(spells.map((k) => k.itemId).filter((id): id is string => !!id));
  const moves = moveCards(x, named);
  const items = itemCards(x, viaSpell);
  return [...attacks, ...moves, ...spells, ...items, ...bonus, ...reactions];
}

/** A card's label for assistive tech and the stage: "Silvered Dagger, thrown". */
export const cardLabel = (card: TableCard): string => (card.attack ? attackLabel(card.attack) : card.name);

/** A spell's own card for a spell id, wherever its source is (the stage names what was cast). */
export const spellOf = (c: PlayController, id: string): SpellView | undefined => (c.view.spells ?? []).find((s) => s.id === id);
