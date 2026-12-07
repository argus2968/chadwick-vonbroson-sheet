/**
 * Everything on the table is a thing he can press. A card plays; any other thing (an item he
 * wears or holds, a pool of uses, a turn token, a condition, a spell he is concentrating on, the
 * target, how he moves) opens its slip, and the slip answers the same three questions for all of
 * them:
 *
 *   now      what it is doing right now
 *   acts     what he can do with it
 *   then     what would change if he did (worked out by the engine on a copy, before he commits)
 *
 * This module makes that answer from the records of the view and the model. It names no character:
 * an item's switches come from the engine's own behaviour keys on its effects (`special`), its
 * moves from where it is and what kind of thing it is, its use from its `use` record.
 */
import type { Character, Item, ItemLoc, SlotId } from '../../model/types';
import type { PlayController } from '../view/controller';
import type { ItemView, Pool, RollSpec } from '../view/types';
import { signed } from '../view/format';
import { itemTags, territoryOf, territoryOfPool, type Territory } from '../theme/territory';
import { plainLine } from '../play/combat/words';
import { itemArt, type ArtSpec } from './art';
import { changesBetween, type ChangeLine } from './changes';
import { artOfEffects, type TableCard } from './hand';
import type { CloakWhy, SlipTarget } from './store';

export interface ThingLine {
  text: string;
  tone?: 'good' | 'bad' | 'plain';
}

export interface ThingAct {
  id: string;
  label: string;
  /** What it costs, in a word or two: "Action", "Free, once a turn". */
  cost?: string;
  /** The registered command it is, for working out what would change. */
  consider?: { name: string; args?: unknown };
  /** What it does instead of running the considered command (playing a card, opening a panel). */
  run?: 'card' | 'panel' | 'new-target' | 'boost' | 'roll';
  /** The roll it makes (a tool's check). */
  spec?: RollSpec;
  cardId?: string;
  panel?: 'inventory' | 'spells' | 'features';
  boostId?: string;
  /** Said under the label when nothing can be worked out. */
  note?: string;
  tone?: 'go' | 'plain' | 'quiet';
  /** The slip closes when it is done. */
  closes?: boolean;
  /** It cannot be done right now, and why: printed as a line, never as a button. */
  blocked?: string;
  /** Not a move of the rules: the player overruling the table ("the DM says it is back"). */
  override?: boolean;
  /** The table's own note of what he did by hand (the cloak switched off by him). */
  mark?: 'cloak-off' | 'cloak-on';
}

/** A move of gear that costs the action is one command with its price; out of his turn it is the plain move. */
function gearMove(c: PlayController, id: string, to: ItemLoc, costsAction: boolean, qty?: number): { consider: { name: string; args: unknown }; blocked?: string } {
  const inTurn = c.live.tab === 'combat' && c.live.turn.phase === 'mine';
  const move = { id, to, ...(qty ? { qty } : {}) };
  if (!costsAction || !inTurn) return { consider: { name: 'moveItem', args: move } };
  return { consider: { name: 'changeGear', args: { moves: [move], spend: 'action' } }, ...(c.live.economy.action ? { blocked: 'Your action is used this turn.' } : {}) };
}

const twoHanded = (item: Item | undefined): boolean => !!item?.effects.some((e) => e.type === 'attack' && e.profile.properties.includes('two-handed'));

/**
 * The one press that would make a card playable, when there is one: a weapon that is not in hand is
 * switched to (what is in the way goes to carried; a shield comes off for a two-handed weapon), a
 * thing in a bag is taken out. With what it costs this turn. Null: nothing he can do about it now
 * (its token is spent, no uses are left).
 */
export function fixFor(c: PlayController, character: Character, card: TableCard): ThingAct | null {
  const model = card.itemId ? character.items.find((i) => i.id === card.itemId) : undefined;
  if (!model || card.dimBy !== 'own') return null;
  const inTurn = c.live.tab === 'combat' && c.live.turn.phase === 'mine';
  const from = 'container' in model.loc ? character.items.find((i) => 'container' in model.loc && i.id === (model.loc as { container: string }).container) : undefined;
  const bagCost = from?.container?.retrieveCost === 'action';
  if (card.attack && card.attack.ready === false && model.kind === 'weapon') {
    const main = character.items.find((i) => i.id !== model.id && 'slot' in i.loc && i.loc.slot === 'main-hand');
    const off = character.items.find((i) => i.id !== model.id && 'slot' in i.loc && i.loc.slot === 'off-hand');
    const needsBoth = twoHanded(model);
    const inMain = 'slot' in model.loc && model.loc.slot === 'main-hand';
    const moves: { id: string; to: ItemLoc; qty?: number }[] = [];
    if (needsBoth && off) moves.push({ id: off.id, to: { carried: true } });
    if (!inMain) moves.push({ id: model.id, to: { slot: 'main-hand' }, qty: 1 });
    if (!moves.length) return null;
    const shieldOff = needsBoth && off?.kind === 'shield';
    const costs = bagCost || shieldOff;
    const away = [!inMain && main ? `${bare(main.name)} away` : null, needsBoth && off ? `${bare(off.name)} off` : null].filter(Boolean).join(', ');
    // taking it out of a bag and taking the shield off are an action each by the book; the table charges one for the whole switch and says so
    const both = bagCost && shieldOff;
    return {
      id: 'switch',
      label: `Switch to the ${bare(model.name)}${away ? `: ${away}` : ''}`,
      cost: costs ? (both ? 'One action for the whole switch' : inTurn ? 'Your action this turn' : 'An action') : 'Free: one object a turn',
      consider: { name: 'changeGear', args: { moves, ...(costs && inTurn ? { spend: 'action' } : {}) } },
      tone: 'go',
      ...(costs && inTurn && c.live.economy.action ? { blocked: 'Your action is used this turn: it has to wait for your next turn.' } : {}),
    };
  }
  if (from) {
    return {
      id: 'take-out',
      label: `Take it out of the ${bare(from.name)}`,
      cost: bagCost ? (inTurn ? 'Your action this turn' : 'An action') : 'Free',
      ...gearMove(c, model.id, { carried: true }, bagCost, 1),
      tone: 'go',
    };
  }
  return null;
}

/**
 * The same switch with a shield he carries taken up as well, when the weapon leaves the off hand
 * free (the rapier after the longbow). Null: nothing to add.
 */
export function fixWithShield(c: PlayController, character: Character, card: TableCard): ThingAct | null {
  const fix = fixFor(c, character, card);
  const model = card.itemId ? character.items.find((i) => i.id === card.itemId) : undefined;
  if (!fix || fix.id !== 'switch' || !model || twoHanded(model) || !fix.consider) return null;
  if (character.items.some((i) => i.id !== model.id && 'slot' in i.loc && i.loc.slot === 'off-hand')) return null;
  const shield = character.items.find((i) => i.kind === 'shield' && 'carried' in i.loc);
  if (!shield) return null;
  const inTurn = c.live.tab === 'combat' && c.live.turn.phase === 'mine';
  const moves = [...(fix.consider.args as { moves: { id: string; to: ItemLoc; qty?: number }[] }).moves, { id: shield.id, to: { slot: 'off-hand' as const } }];
  return {
    id: 'switch-shield',
    label: `…and the ${bare(shield.name)} back on your arm`,
    cost: inTurn ? 'Your action this turn' : 'An action',
    consider: { name: 'changeGear', args: { moves, ...(inTurn ? { spend: 'action' } : {}) } },
    tone: 'go',
    ...(inTurn && c.live.economy.action ? { blocked: 'Your action is used this turn: it has to wait for your next turn.' } : {}),
  };
}

export interface Thing {
  kicker: string;
  title: string;
  art: ArtSpec;
  territory: Territory | null;
  term: string | null;
  now: ThingLine[];
  /** What it gives while it is where it is, as the difference it makes. */
  gives: { title: string; lines: ChangeLine[] } | null;
  acts: ThingAct[];
  /** The slip also shows the target's own controls. */
  target?: boolean;
  /** The slip also shows the hit point controls (an amount; damage, healing, temporary). */
  hp?: boolean;
  /** A word stamped on the thing's picture: what state it is in ("Displacing", "In the bag", "Attuned"). */
  stamp?: { text: string; state: 'lit' | 'off' | 'idle' };
  /** Pips of a pool this thing holds. */
  pips?: { left: number; max: number; name: string } | null;
}

const bare = (name: string): string => name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
const cap1 = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const sentence = (s: string): string => {
  const t = s.trim();
  return t ? `${cap1(t.replace(/[.\s]+$/, ''))}${/[!?]$/.test(t) ? '' : '.'}` : t;
};

// ---------------------------------------------------------------------------------------------
// items
// ---------------------------------------------------------------------------------------------

const SLOT_WORDS: Record<SlotId, string> = {
  'main-hand': 'In your main hand',
  'off-hand': 'In your off hand',
  armor: 'Worn',
  cloak: 'On your shoulders',
  neck: 'Around your neck',
  finger: 'On your finger',
  feet: 'On your feet',
  belt: 'On your belt',
  pocket: 'In your pocket',
  worn: 'Worn',
  skin: 'On your skin',
};

/** Where a wondrous item is worn, from the kind of thing its name says it is (5e's own names for these). */
const WORN_BY_NAME: [RegExp, SlotId][] = [
  [/\b(cloak|cape|mantle)\b/i, 'cloak'],
  [/\b(boots?|slippers|shoes|sandals)\b/i, 'feet'],
  [/\b(amulet|necklace|periapt|medallion|pendant|brooch|scarab|talisman)\b/i, 'neck'],
  [/\bring\b/i, 'finger'],
  [/\b(belt|girdle)\b/i, 'belt'],
  [/\b(stone|pearl|gem)\b/i, 'pocket'],
];

/** The place an item goes when he puts it on or takes it in hand. Null: it is not worn or held. */
export function homeSlot(item: Item): SlotId | null {
  switch (item.kind) {
    case 'weapon':
      return 'main-hand';
    case 'shield':
      return 'off-hand';
    case 'armor':
      return 'armor';
    case 'ring':
      return 'finger';
    case 'clothing':
      return 'worn';
    case 'wondrous':
      return WORN_BY_NAME.find(([re]) => re.test(item.name))?.[1] ?? 'worn';
    default:
      return null;
  }
}

export const specialsOf = (item: Item | undefined): string[] => (item?.effects ?? []).flatMap((e) => (e.type === 'special' ? [e.key as string] : []));
const inSlot = (loc: ItemLoc): SlotId | null => ('slot' in loc ? loc.slot : null);

export function whereWords(c: PlayController, model: Item): string {
  const loc = model.loc;
  if ('slot' in loc) return SLOT_WORDS[loc.slot];
  if ('carried' in loc) return 'Carried, not in use';
  if ('container' in loc) return `In the ${bare(c.live.items.find((i) => i.id === loc.container)?.name ?? 'container')}`;
  if ('stash' in loc) return 'Left behind';
  return 'Not placed yet';
}

/** The pool an item holds (charges), if it holds one. */
export function poolOfItem(c: PlayController, model: Item | undefined): { pool: Pool; left: number } | null {
  const id = model?.effects.flatMap((e) => (e.type === 'resource' ? [e.pool] : []))[0];
  const pool = id ? c.view.pools.find((p) => p.id === id) : undefined;
  return pool ? { pool, left: c.live.pools[pool.id] ?? 0 } : null;
}

/**
 * What an item is doing right now, in a word or two, for its piece on the table. `lit`: it is
 * actively doing something he may want to stop; `off`: it could be and is not.
 */
export function gearStatus(c: PlayController, it: ItemView, model: Item | undefined): { text: string; state: 'lit' | 'off' | 'idle' } {
  const { live, view } = c;
  const sp = specialsOf(model);
  const slot = model ? inSlot(model.loc) : null;
  if (model?.attunement?.required && !model.attunement.attuned) return { text: 'Not attuned', state: 'off' };
  if (!slot) return { text: whereWords(c, model ?? ({ loc: { carried: true } } as Item)).replace(/^Carried.*/, 'Carried'), state: 'idle' };
  if (sp.includes('cloak-of-displacement')) return live.atZero ? { text: 'Suppressed: down', state: 'off' } : live.cloakOn ? { text: 'Displacing', state: 'lit' } : { text: c.cloakSuppressedBy ? 'Suppressed' : 'Off', state: 'off' };
  if (sp.includes('shadow-step-boots')) return live.moveMode === 'boots' ? { text: 'Flying', state: 'lit' } : { text: 'Walking', state: 'idle' };
  if (sp.includes('clockwork-amulet') && live.clockworkArmed) return { text: 'Armed', state: 'lit' };
  if (model?.storage) return { text: `${model.storage.stored.length} stored`, state: model.storage.stored.length ? 'lit' : 'idle' };
  const held = poolOfItem(c, model);
  if (held) return { text: `${held.left} of ${held.pool.max}`, state: held.left > 0 ? 'idle' : 'off' };
  if (slot === 'main-hand' || slot === 'off-hand') {
    const n = view.attacks.filter((a) => a.weaponId === it.id && a.ready !== false).length;
    return { text: n ? 'In hand' : slot === 'off-hand' ? 'On your arm' : 'In hand', state: 'idle' };
  }
  return { text: it.attuned ? 'Attuned' : slot === 'skin' ? 'On your skin' : slot === 'belt' ? 'On your belt' : slot === 'pocket' ? 'In a pocket' : 'Worn', state: 'idle' };
}

/** "Armor class 15 → 17" said as a standing fact: "Armor class 17 (15 without it)". */
function asStanding(line: ChangeLine, without: string): ChangeLine {
  const at = line.text.indexOf(' → ');
  if (at < 0) return line;
  const [left, right] = [line.text.slice(0, at), line.text.slice(at + 3)];
  const m = /^(\D+?)\s+([+\-−]?\d.*)$/.exec(left);
  if (!m) return line;
  return { ...line, text: `${m[1]} ${right} (${m[2]} ${without})` };
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();

function gearThing(c: PlayController, character: Character, id: string, cards: TableCard[], cloakWhy: CloakWhy): Thing | null {
  const it = c.live.items.find((i) => i.id === id);
  const model = character.items.find((i) => i.id === id);
  if (!it || !model) return null;
  const { live, view } = c;
  const sp = specialsOf(model);
  const slot = inSlot(model.loc);
  const hand = slot === 'main-hand' || slot === 'off-hand';
  const now: ThingLine[] = [];
  const acts: ThingAct[] = [];
  const needs = !!model.attunement?.required;
  const attuned = !!model.attunement?.attuned;

  now.push({ text: `${whereWords(c, model)}${needs ? (attuned ? ' · attuned' : '') : ''}.` });
  if (needs && !attuned) now.push({ text: 'Not attuned: its magic does nothing until you attune to it.', tone: 'bad' });

  // ---- the switches the engine knows this item has
  if (sp.includes('cloak-of-displacement') && slot) {
    if (live.atZero) now.push({ text: 'Suppressed: you are down. It does nothing while you are unconscious.', tone: 'bad' });
    else if (live.cloakOn) now.push({ text: 'Displacing you: attack rolls against you have disadvantage until you take damage.', tone: 'good' });
    else if (c.cloakSuppressedBy) now.push({ text: `Suppressed while you are ${c.cloakSuppressedBy.toLowerCase()}.`, tone: 'bad' });
    else if (cloakWhy?.by === 'hand') now.push({ text: 'Off: you switched it off. Attackers roll against you as usual until your next turn starts.', tone: 'bad' });
    // a condition switched it off and has ended: the old sheet keeps it off until his next turn (the book brings it back at once)
    else if (cloakWhy?.by === 'condition') now.push({ text: `Off: it was switched off while you were ${cloakWhy.name.toLowerCase()}. That has ended; at your table it stays off until your next turn starts.`, tone: 'bad' });
    else now.push({ text: 'Off: you took damage. Attackers roll against you as usual. It comes back at the start of your next turn.', tone: 'bad' });
    // the engine keeps one switch for it: off by hand is the same "off" damage causes, and a new turn ends it
    if (live.cloakOn) acts.push({ id: 'cloak', label: 'Switch the displacement off', consider: { name: 'setCloakOn', args: { on: false } }, tone: 'plain', mark: 'cloak-off', note: 'It stays on your shoulders and attuned. Back on when your next turn starts; to keep it off, take the cloak off.' });
    else if (cloakWhy?.by === 'hand' && !c.cloakSuppressedBy) acts.push({ id: 'cloak', label: 'Switch the displacement back on', consider: { name: 'setCloakOn', args: { on: true } }, tone: 'go', mark: 'cloak-on' });
    else if (cloakWhy?.by === 'condition' && cloakWhy.ended && !c.cloakSuppressedBy) acts.push({ id: 'cloak', label: 'Switch it back on now', consider: { name: 'setCloakOn', args: { on: true } }, tone: 'go', mark: 'cloak-on', note: 'By the book it works again the moment the condition ends (DMG p. 158).' });
    // off by the rules (damage, a condition): switching it on is the player overruling the table
    else acts.push({ id: 'cloak', label: 'The DM says it is back: switch it on', consider: { name: 'setCloakOn', args: { on: true } }, tone: 'quiet', override: true, mark: 'cloak-on' });
  }
  // a tool or a kit: its check is what it is for
  const tool = view.tools.find((t) => norm(t.name) === norm(it.name) || norm(it.name).includes(norm(t.name)) || norm(t.name).includes(norm(it.name)));
  if (tool?.roll) acts.push({ id: 'tool', label: `Roll a ${bare(tool.name)} check ${signed(tool.roll.bonus)}`, run: 'roll', spec: tool.roll, tone: 'go', closes: true });
  if (sp.includes('shadow-step-boots') && slot) {
    const mode = view.vitals.moveModes.find((m) => m.id === 'boots');
    const flying = live.moveMode === 'boots';
    now.push(flying ? { text: `You are flying on them: ${c.speed.value} ${c.speed.unit}.`, tone: 'good' } : { text: `You are not flying. They give ${mode?.speed.toLowerCase() ?? 'a flying speed'} while your load allows it.` });
    if (!c.load.canFly) now.push({ text: sentence(c.load.reason), tone: 'bad' });
    acts.push({ id: 'boots', label: flying ? 'Land and walk' : 'Fly with them', consider: { name: 'setMovementMode', args: { mode: flying ? 'foot' : 'boots' } }, tone: flying ? 'plain' : 'go' });
  }
  if (sp.includes('clockwork-amulet') && slot) {
    now.push(live.clockworkArmed ? { text: 'Armed: your next attack roll counts as 10 on the die.', tone: 'good' } : { text: 'Not armed. Armed, your next attack roll takes 10 on the die instead of rolling.' });
    acts.push({ id: 'clockwork', label: live.clockworkArmed ? 'Disarm it' : 'Arm it for your next attack roll', consider: { name: 'setRollBar', args: { option: live.clockworkArmed ? 'normal' : 'clockwork' } }, tone: live.clockworkArmed ? 'plain' : 'go' });
  }
  if (model.storage) {
    const used = model.storage.stored.reduce((n, s) => n + s.level, 0);
    now.push({ text: model.storage.stored.length ? `Holds ${model.storage.stored.map((s) => s.name).join(', ')} (${used} of ${model.storage.capacityLevels} levels).` : `Empty (${model.storage.capacityLevels} levels of spells fit).` });
    acts.push({ id: 'store', label: 'Store a spell in it', run: 'panel', panel: 'spells', tone: 'quiet', closes: true, note: 'Opens your spells.' });
  }
  if (model.container) {
    const inside = live.items.filter((i) => i.where.at === 'container' && i.where.id === id);
    now.push({ text: inside.length ? `Holds ${inside.length} ${inside.length === 1 ? 'thing' : 'things'}, ${c.containerLoad(id)} of ${model.container.capacityLb} lb.` : `Empty (${model.container.capacityLb} lb fits).` });
    if (it.container?.retrieve) now.push({ text: sentence(`Taking something out: ${it.container.retrieve}`) });
    // what is inside, each with taking it out as one press
    const costs = model.container.retrieveCost === 'action';
    // the three he is most likely to want now (what puts a card in his hand first), then the inventory for the rest
    const makesCard = new Set(cards.map((k) => k.itemId));
    const likely = [...inside].sort((a, b) => Number(makesCard.has(b.id)) - Number(makesCard.has(a.id))).slice(0, 3);
    // ammunition and other stacks come out whole (a quiver, a bundle), not one piece at a time
    for (const inner of likely) acts.push({ id: `out:${inner.id}`, label: `Take out the ${bare(inner.name)}${inner.qty > 1 ? ` (all ${inner.qty})` : ''}`, ...(costs ? { cost: 'Action' } : {}), ...gearMove(c, inner.id, { carried: true }, costs, makesCard.has(inner.id) ? 1 : undefined), tone: 'plain' });
    if (inside.length > likely.length) acts.push({ id: 'out-more', label: `All ${inside.length} in the inventory`, run: 'panel', panel: 'inventory', tone: 'quiet', closes: true });
  }
  const held = poolOfItem(c, model);
  if (it.summary && now.length < 2) now.push({ text: sentence(plainLine(it.summary)) });

  // ---- what it gives while it is on him, as the difference taking it off would make
  let gives: Thing['gives'] = null;
  if (slot && slot !== 'skin') {
    const without = c.after('moveItem', { id, to: { carried: true } });
    if (without) {
      const lines = changesBetween(without.controller, c)
        .filter((l) => !/^Carried \d/.test(l.text))
        .map((l) => asStanding(l, 'without it'));
      if (lines.length) gives = { title: hand ? 'Because you hold it' : 'Because you wear it', lines };
    }
  }

  // ---- its use, and the cards it puts in the hand
  for (const k of cards) {
    if (k.itemId !== id) continue;
    if (k.play.kind === 'item') acts.unshift({ id: `card:${k.id}`, label: it.use?.label ?? 'Use it', cost: k.lane === 'free' ? 'Free' : cap1(k.lane === 'bonus' ? 'bonus action' : k.lane), consider: { name: 'useItem', args: { itemId: id } }, run: 'card', cardId: k.id, tone: 'go', closes: true, ...(k.playable ? {} : { note: k.whyLong ?? k.why ?? undefined }) });
    else if (k.play.kind === 'spell') acts.unshift({ id: `card:${k.id}`, label: `Cast ${k.name}`, cost: cap1(k.lane === 'bonus' ? 'bonus action' : k.lane), run: 'card', cardId: k.id, tone: 'go', closes: true, ...(k.playable ? {} : { note: k.whyLong ?? k.why ?? undefined }) });
  }
  // a use no card of the hand carries (a spell that takes minutes, a charm): still its first press
  if (it.use && it.qty > 0 && !acts.some((a) => a.id.startsWith('card:'))) {
    const cast = model.effects.find((e) => e.type === 'cast');
    const spell = cast?.type === 'cast' ? (view.spells ?? []).find((s) => s.id === cast.spell) : undefined;
    acts.unshift({ id: 'use', label: spell ? `Cast ${spell.name}` : it.use.label, cost: spell && spell.castingTime !== 'action' && spell.castingTime !== 'bonus' && spell.castingTime !== 'reaction' ? String(spell.castingTime) : cap1(it.use.cost === 'bonus' ? 'bonus action' : it.use.cost), consider: { name: 'useItem', args: { itemId: id } }, tone: 'go' });
  }

  // ---- attunement
  if (needs) acts.push(attuned ? { id: 'unattune', label: 'End the attunement', consider: { name: 'setAttuned', args: { id, attuned: false } }, tone: 'quiet' } : { id: 'attune', label: 'Attune to it', cost: 'A short rest', consider: { name: 'setAttuned', args: { id, attuned: true } }, tone: 'go' });

  // ---- where it is
  const bags = character.items.filter((i) => i.container && i.id !== id && !('stash' in i.loc) && !('unplaced' in i.loc)).slice(0, 2);
  if (slot && slot !== 'skin') {
    const off = model.kind === 'weapon' ? { label: 'Sheathe it', cost: 'Free, once a turn' } : model.kind === 'shield' ? { label: 'Take it off your arm', cost: 'Action' } : model.kind === 'armor' ? { label: 'Take it off', cost: 'Takes minutes' } : { label: 'Take it off', note: needs && attuned ? 'You carry it and stay attuned; it does nothing until it is back on.' : 'You carry it; it does nothing until it is back on.' };
    acts.push({ id: 'off', ...off, ...gearMove(c, id, { carried: true }, model.kind === 'shield') });
    for (const b of bags) acts.push({ id: `stow:${b.id}`, label: `Put it away in the ${bare(b.name)}`, consider: { name: 'moveItem', args: { id, to: { container: b.id } } }, tone: 'quiet' });
  } else if (!slot) {
    const home = homeSlot(model);
    const from = 'container' in model.loc ? character.items.find((i) => 'container' in model.loc && i.id === (model.loc as { container: string }).container) : undefined;
    const out = from ? ` from the ${bare(from.name)}` : '';
    const outCost = from?.container?.retrieveCost === 'action' ? 'Action' : undefined;
    if (home === 'main-hand') {
      // a weapon: the whole switch is one press (what is in the way goes to carried, a shield comes off for two hands)
      const card = cards.find((k) => k.itemId === id && k.attack);
      const sw = card ? fixFor(c, character, card) : null;
      if (sw) acts.push(sw);
      else acts.push({ id: 'on', label: `Draw it${out}`, cost: outCost ?? 'Free, once a turn', ...gearMove(c, id, { slot: 'main-hand' }, !!outCost, 1), tone: 'go' });
      acts.push({ id: 'on-off', label: `Draw it in your off hand${out}`, ...(outCost ? { cost: outCost } : {}), ...gearMove(c, id, { slot: 'off-hand' }, !!outCost, 1), tone: 'quiet' });
    } else if (home) {
      const cost = outCost ?? (model.kind === 'shield' ? 'Action' : model.kind === 'armor' ? 'Takes minutes' : undefined);
      acts.push({ id: 'on', label: model.kind === 'shield' ? `Take it up${out}` : `Put it on${out}`, ...(cost ? { cost } : {}), ...gearMove(c, id, { slot: home }, cost === 'Action', 1), tone: 'go' });
    }
    if (from || 'stash' in model.loc || 'unplaced' in model.loc) acts.push({ id: 'carry', label: from ? `Take it out${out}` : 'Take it with you', ...(outCost ? { cost: outCost } : {}), ...gearMove(c, id, { carried: true }, !!outCost), tone: 'quiet' });
    else for (const b of bags) acts.push({ id: `stow:${b.id}`, label: `Put it away in the ${bare(b.name)}`, consider: { name: 'moveItem', args: { id, to: { container: b.id } } }, tone: 'quiet' });
  }
  acts.push({ id: 'inventory', label: 'Show it in the inventory', run: 'panel', panel: 'inventory', tone: 'quiet', closes: true });

  const kindWords = it.kind === 'wondrous item' ? 'Wondrous item' : cap1(it.kind);
  return {
    kicker: [kindWords, it.rarity ? cap1(it.rarity) : null].filter(Boolean).join(' · '),
    title: bare(it.name),
    art: gearArt(it, model),
    territory: territoryOf(itemTags(it)),
    term: it.term ?? `item:${id}`,
    now,
    gives,
    acts,
    pips: held ? { left: held.left, max: held.pool.max, name: held.pool.name } : null,
    stamp: gearStatus(c, it, model),
  };
}

/** The drawing of an item: what it is as an object, by its kind and where it is worn. */
export function gearArt(it: ItemView, model: Item | undefined): ArtSpec {
  const home = model ? (inSlot(model.loc) ?? homeSlot(model)) : null;
  const slotWord = home === 'cloak' ? 'shoulders' : home === 'neck' ? 'neck' : home === 'feet' ? 'feet' : home === 'finger' ? 'finger' : home === 'pocket' ? 'pocket' : (it.where.at === 'worn' ? it.where.slot : '');
  const base = itemArt(it.kind, slotWord);
  // an item drawn only as "a thing" takes the drawing of what it does, when it says
  return base.glyph === 'item' || (base.glyph === 'gem' && home !== 'pocket') ? artOfEffects(it.tags, undefined, base) : base;
}

// ---------------------------------------------------------------------------------------------
// pools, tokens, states
// ---------------------------------------------------------------------------------------------

const RECHARGE: Record<string, string> = { 'short rest': 'Back after a short or long rest', 'long rest': 'Back after a long rest', dawn: 'Back at dawn', sunset: 'Back at sunset', manual: 'You set it by hand' };

function poolThing(c: PlayController, id: string, cards: TableCard[]): Thing | null {
  const { view, live } = c;
  const p = view.pools.find((x) => x.id === id);
  if (!p) return null;
  const left = live.pools[id] ?? 0;
  const boosts = view.rollBoosts.filter((b) => b.poolId === id);
  const pays = cards.filter((k) => k.uses?.poolId === id).map((k) => k.name);
  const now: ThingLine[] = [{ text: `${left} of ${p.max} left. ${RECHARGE[p.recharge] ?? ''}.`.replace(' .', '.'), tone: left === 0 ? 'bad' : 'plain' }];
  for (const b of boosts) now.push({ text: sentence(plainLine(b.effect)) });
  if (pays.length) now.push({ text: `Pays for ${pays.join(', ')}.` });
  if (p.note && now.length < 3) now.push({ text: sentence(plainLine(p.note)) });
  const acts: ThingAct[] = [];
  const r = live.lastRoll;
  for (const b of boosts) {
    const fits = r?.kind === 'd20' && b.appliesTo.includes(r.spec.kind) && left > 0 && (b.id === 'lucky' ? r.can?.lucky !== false : r.can?.favored !== false);
    if (fits) acts.push({ id: `boost:${b.id}`, label: b.kind === 'extra-d20' ? 'Spend one: roll another d20 for this roll' : `Spend one: add ${b.dice?.count ?? 1}d${b.dice?.sides ?? 4} to this roll`, run: 'boost', boostId: b.id, tone: 'go', closes: true });
  }
  if (boosts.length && !acts.length) acts.push({ id: 'wait', label: 'Nothing to spend it on', note: 'It lights up beside the dice when a roll can take it.', tone: 'quiet' });
  if (p.kind === 'storage') acts.push({ id: 'store', label: 'Store or cast a spell', run: 'panel', panel: 'spells', tone: 'quiet', closes: true, note: 'Opens your spells.' });
  else {
    if (left > 0) acts.push({ id: 'less', label: 'Mark one used', consider: { name: 'setResource', args: { id, cur: left - 1 } }, tone: 'quiet' });
    if (left < p.max) acts.push({ id: 'more', label: 'Give one back', consider: { name: 'setResource', args: { id, cur: left + 1 } }, tone: 'quiet' });
  }
  const territory = territoryOfPool(p, { boosts: view.rollBoosts, bonusActions: view.bonusActions, reactions: view.reactions } as never);
  return {
    kicker: p.kind === 'slots' ? 'Spell slots' : p.kind === 'storage' ? 'Stored spells' : 'Uses',
    title: p.name,
    art: boosts.some((b) => b.kind === 'extra-d20') ? { glyph: 'luck' } : p.kind === 'slots' ? { mark: { group: 'action', id: 'action' } } : artOfEffects(p.tags, id, { glyph: 'star' }),
    territory,
    term: p.term ?? null,
    now,
    gives: null,
    acts,
    pips: { left, max: p.max, name: p.name },
  };
}

const TOKEN_NAME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction' } as const;

function tokenThing(c: PlayController, id: string, cards: TableCard[]): Thing | null {
  if (id !== 'action' && id !== 'bonus' && id !== 'reaction') return null;
  const { live } = c;
  const used = live.economy[id];
  const theirs = live.turn.phase === 'theirs';
  const pays = cards.filter((k) => k.lane === id).map((k) => k.name);
  const now: ThingLine[] = [];
  if (used) now.push({ text: `Used. It comes back when your ${id === 'reaction' ? 'next turn' : 'turn'} starts.`, tone: 'bad' });
  else if (theirs && id !== 'reaction') now.push({ text: 'It is not your turn. It is yours again when your turn starts.' });
  else now.push({ text: id === 'reaction' ? 'Ready. One reaction until your next turn starts, on anyone’s turn.' : 'Ready. One each turn.', tone: 'good' });
  if (pays.length) now.push({ text: `Pays for ${pays.slice(0, 8).join(', ')}${pays.length > 8 ? ` and ${pays.length - 8} more` : ''}.` });
  return {
    kicker: 'This turn',
    title: TOKEN_NAME[id],
    art: { mark: { group: 'action', id } },
    territory: 'tempo',
    term: 'turn-economy',
    now,
    gives: null,
    acts: [{ id: 'flip', label: used ? 'Give it back' : 'Mark it used', consider: { name: 'toggleEconomy', args: { slot: id } }, tone: used ? 'go' : 'plain' }],
  };
}

const STATE_COMMAND = { conditions: 'toggleCondition', states: 'toggleSelfState', targetStates: 'toggleTargetState' } as const;

function stateThing(c: PlayController, key: string): Thing | null {
  const at = key.indexOf(':');
  const group = key.slice(0, at) as keyof typeof STATE_COMMAND;
  const id = key.slice(at + 1);
  const { view, live } = c;
  const def = (group === 'conditions' ? view.states.conditions : group === 'states' ? view.states.self : view.states.target).find((d) => d.id === id);
  if (!def || !STATE_COMMAND[group]) return null;
  const on = live[group].includes(id);
  return {
    kicker: group === 'conditions' ? 'Condition on you' : group === 'states' ? 'Your situation' : 'The target',
    title: def.name,
    art: { mark: { group: group === 'conditions' ? 'condition' : 'situation', id: def.tag } },
    territory: def.valence === 'favour' ? 'tempo' : def.valence === 'harm' ? 'offence' : null,
    term: def.term ?? `state:${id}`,
    now: [on ? { text: sentence(def.effect), tone: def.valence === 'favour' ? 'good' : def.valence === 'harm' ? 'bad' : 'plain' } : { text: `Not in effect. ${sentence(def.effect)}` }],
    gives: null,
    acts: [{ id: 'toggle', label: on ? `End it: no longer ${def.name.toLowerCase()}` : `Set it: ${def.name.toLowerCase()}`, consider: { name: STATE_COMMAND[group], args: { id } }, tone: on ? 'plain' : 'go' }],
  };
}

function effectThing(c: PlayController, id: string): Thing | null {
  const { view, live } = c;
  if (id === 'inspiration') {
    const held = live.inspiration;
    const auto = live.rules.inspirationAuto;
    const armed = live.rollBar.value === 'inspiration';
    const acts: ThingAct[] = [];
    if (!held) acts.push({ id: 'toggle', label: 'The DM gave you Inspiration', consider: { name: 'setInspiration', args: {} }, tone: 'go' });
    else {
      // at his table it is spent by the next roll by itself (the old sheet); the book lets him choose
      if (auto) acts.push({ id: 'choose', label: 'Let me choose which roll gets it', consider: { name: 'setRuling', args: { id: 'inspirationAppliesAutomatically', value: false } }, tone: 'go', note: 'By the book (PHB p. 125). This changes your table’s ruling; Rulings on the Campaign panel changes it back.' });
      else acts.push({ id: 'arm', label: armed ? 'Not on the next roll after all' : 'Use it on the next roll', consider: { name: 'setRollBar', args: { option: armed ? 'normal' : 'inspiration' } }, tone: armed ? 'plain' : 'go', closes: true });
      acts.push({ id: 'toggle', label: 'Give it up without rolling', consider: { name: 'setInspiration', args: {} }, tone: 'quiet' });
    }
    return {
      kicker: 'Held in reserve',
      title: 'Inspiration',
      art: { mark: { group: 'situation', id: 'inspiration' } },
      territory: 'tempo',
      term: 'inspiration-rule',
      now: [
        !held
          ? { text: 'You do not hold it. The DM gives it.' }
          : auto
            ? { text: 'You hold it. At your table your next attack roll, check or save takes it by itself: advantage, and it is spent.', tone: 'good' }
            : armed
              ? { text: 'Armed: your next attack roll, check or save is made with advantage and spends it.', tone: 'good' }
              : { text: 'You hold it. Press it before a roll to make that roll with advantage.', tone: 'good' },
      ],
      gives: null,
      acts,
    };
  }
  if (id === 'exhaustion') {
    return {
      kicker: 'Condition on you',
      title: `Exhaustion ${live.exhaustion}`,
      art: { mark: { group: 'condition', id: 'exhaustion' } },
      territory: 'offence',
      term: 'exhaustion-rules',
      now: [{ text: live.exhaustion ? `Level ${live.exhaustion} of 6. A long rest takes one level off.` : 'None.', tone: live.exhaustion ? 'bad' : 'plain' }],
      gives: null,
      acts: [
        ...(live.exhaustion > 0 ? [{ id: 'less', label: 'One level less', consider: { name: 'setExhaustion', args: { level: live.exhaustion - 1 } }, tone: 'go' as const }] : []),
        ...(live.exhaustion < 6 ? [{ id: 'more', label: 'One level more', consider: { name: 'setExhaustion', args: { level: live.exhaustion + 1 } }, tone: 'quiet' as const }] : []),
      ],
    };
  }
  const a = live.active.find((x) => x.group === 'effect' && x.id === id);
  const shield = id === 'shield-spell';
  if (!a && !shield) return null;
  const name = shield ? 'Shield' : a!.name;
  return {
    kicker: 'In effect',
    title: name,
    art: { mark: { group: 'school', id: 'abjuration' } },
    territory: 'defence',
    term: shield ? 'shield-spell' : null,
    now: [shield ? (live.shieldUp ? { text: `+${view.vitals.shieldSpellBonus} armor class until your next turn starts.`, tone: 'good' } : { text: 'Not up.' }) : { text: 'In effect now.', tone: 'good' }],
    gives: null,
    acts: [{ id: 'toggle', label: shield && !live.shieldUp ? 'Mark it as up' : 'End it now', consider: { name: 'toggleEffect', args: { key: id } }, tone: 'plain' }],
  };
}

function concentrationThing(c: PlayController): Thing | null {
  const { view, live } = c;
  const id = live.concentration;
  const save = view.vitals.concentrationSave;
  const o = c.outlook(save);
  const name = id ? (live.active.find((x) => x.group === 'concentration')?.name ?? view.vitals.concentrationOptions.find((x) => x.id === id)?.name ?? id) : null;
  const spell = id ? (view.spells ?? []).find((s) => s.id === id) : undefined;
  return {
    kicker: 'Concentration',
    title: name ?? 'Nothing',
    art: { mark: { group: 'school', id: spell?.school } },
    territory: 'arcane',
    term: spell?.term ?? 'card:concentration-save',
    now: name
      ? [
          { text: `You are concentrating on ${name}.`, tone: 'good' },
          { text: `Taking damage forces a Constitution save (DC 10, or half the damage if that is more). You roll ${signed(save.bonus)}${o.mode === 'adv' ? ' with advantage' : o.mode === 'dis' ? ' with disadvantage' : ''}.` },
          { text: 'Casting another concentration spell, or being incapacitated, ends it.' },
        ]
      : [{ text: 'You are not concentrating on anything.' }],
    gives: null,
    acts: name ? [{ id: 'drop', label: 'Stop concentrating', cost: 'Free', consider: { name: 'setConcentration', args: { on: null } }, tone: 'plain' }] : [],
  };
}

function targetThing(c: PlayController): Thing {
  const t = c.live.target;
  const known = t.ac !== null;
  const now: ThingLine[] = [];
  if (known) now.push({ text: `Armor class ${t.ac}. The table says hit or miss for you.`, tone: 'good' });
  else if (t.hitAt !== null || t.missAt !== null) now.push({ text: `Armor class not known yet: ${[t.hitAt !== null ? `${t.hitAt} or more hits` : null, t.missAt !== null ? `${t.missAt} or less misses` : null].filter(Boolean).join(', ')}. Totals outside that range are judged for you.` });
  else now.push({ text: 'Armor class not known. After each attack roll you say whether it hit; the table remembers what that tells it.' });
  return {
    kicker: 'Who you are attacking',
    title: 'The target',
    art: { mark: { group: 'situation', id: 'target' } },
    territory: 'offence',
    term: null,
    now,
    gives: null,
    acts: [{ id: 'new', label: 'A new target', note: 'Forgets its armor class and everything set on it.', run: 'new-target', tone: 'plain', closes: true }],
    target: true,
  };
}

function moveThing(c: PlayController): Thing {
  const { view, live } = c;
  const cur = view.vitals.moveModes.find((m) => m.id === live.moveMode) ?? view.vitals.moveModes[0]!;
  const now: ThingLine[] = [{ text: `${cur.name}: ${c.speed.value} ${c.speed.unit}${c.speed.reason ? ` (${c.speed.reason})` : ''}.`, tone: c.speed.zero ? 'bad' : 'plain' }, { text: `Carrying ${c.load.carried} of ${c.load.capacity} lb. ${sentence(c.load.reason)}`, tone: c.load.canFly ? 'plain' : 'bad' }];
  return {
    kicker: 'How you move',
    title: 'Movement',
    art: { mark: { group: 'move', id: cur.type } },
    territory: 'tempo',
    term: view.terms?.speed ?? null,
    now,
    gives: null,
    acts: view.vitals.moveModes.filter((m) => m.id !== live.moveMode).map((m) => ({ id: `mode:${m.id}`, label: `${m.name}: ${m.speed.toLowerCase()}`, consider: { name: 'setMovementMode', args: { mode: m.id } }, tone: 'go' as const })),
  };
}

function hpThing(c: PlayController): Thing {
  const { live, view } = c;
  const max = view.vitals.hpMax;
  const now: ThingLine[] = [{ text: `${live.hp} of ${max} hit points${live.tempHp ? `, and ${live.tempHp} temporary on top` : ''}.`, tone: live.hp === 0 ? 'bad' : 'plain' }];
  if (live.fate?.kind === 'dead') now.push({ text: 'Dead.', tone: 'bad' });
  else if (live.atZero) now.push({ text: `Down: ${live.deathSaves.successes} death saves passed, ${live.deathSaves.failures} failed.`, tone: 'bad' });
  if (live.ward) now.push({ text: `${view.vitals.ward.name}: the next time you would drop to 0 you drop to 1 instead.`, tone: 'good' });
  if (live.resistAll) now.push({ text: 'Resistance to all damage: an attack typed on the stage is halved for you.', tone: 'good' });
  if (live.concentration) now.push({ text: 'Damage while concentrating asks for a Constitution save: DC 10, or half the damage if that is more.' });
  return { kicker: 'You', title: 'Hit points', art: { glyph: 'heal' }, territory: 'heal', term: view.terms?.maxHp ?? null, now, gives: null, acts: [], hp: true };
}

function acThing(c: PlayController): Thing {
  const { live, view } = c;
  const now: ThingLine[] = [{ text: `Armor class ${c.ac}: ${view.vitals.acParts.map((p) => `${p.label} ${p.value}`).join(', ')}${live.cover ? `, cover +${live.cover}` : ''}${live.shieldUp ? `, Shield +${view.vitals.shieldSpellBonus}` : ''}.` }];
  now.push(live.shieldUp ? { text: `The Shield spell is up: +${view.vitals.shieldSpellBonus} until your next turn starts.`, tone: 'good' } : { text: 'The Shield spell goes up through its card, or as an answer when an attack on you is typed on the stage. It costs your reaction and a slot or a stored spell.' });
  if (view.vitals.cloak?.name) now.push(live.cloakOn ? { text: `${view.vitals.cloak.name}: attackers roll with disadvantage.`, tone: 'good' } : { text: `${view.vitals.cloak.name}: off.`, tone: 'bad' });
  return {
    kicker: 'You',
    title: 'Armor class',
    art: { mark: { group: 'school', id: 'abjuration' } },
    territory: 'defence',
    term: view.terms?.ac ?? 'card:ac',
    now,
    gives: null,
    acts: [
      ...([0, 2, 5] as const).filter((v) => v !== live.cover).map((v) => ({ id: `cover:${v}`, label: v === 0 ? 'No cover' : v === 2 ? 'Half cover: +2' : 'Three-quarters cover: +5', consider: { name: 'setCover', args: { cover: v } }, tone: 'plain' as const })),
      { id: 'shield', label: live.shieldUp ? 'End the Shield spell now' : 'Mark the Shield spell as up, nothing spent', consider: { name: 'toggleEffect', args: { key: 'shield-spell' } }, tone: 'quiet', override: !live.shieldUp },
    ],
  };
}

/** An empty hand: what can go in it, each as one press with what it costs and what would change. */
function slotThing(c: PlayController, character: Character, id: string): Thing | null {
  if (id !== 'main-hand' && id !== 'off-hand') return null;
  const main = id === 'main-hand';
  const other = character.items.find((i) => 'slot' in i.loc && i.loc.slot === (main ? 'off-hand' : 'main-hand'));
  const now: ThingLine[] = [{ text: 'Empty.' }];
  if (!main && twoHanded(other)) now.push({ text: `The ${bare(other!.name)} needs both hands: with something in this hand it cannot be used.`, tone: 'bad' });
  const fits = (i: Item): boolean => !('slot' in i.loc) && !('stash' in i.loc) && !('unplaced' in i.loc) && (i.kind === 'weapon' || (!main && i.kind === 'shield'));
  // what he carries first (a shield before a weapon in the off hand), then what is in a bag
  const rank = (i: Item): number => ('carried' in i.loc ? 0 : 2) + (i.kind === 'shield' ? 0 : 1);
  const acts: ThingAct[] = character.items
    .filter(fits)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 5)
    .map((i, n) => {
      const from = 'container' in i.loc ? character.items.find((b) => 'container' in i.loc && b.id === (i.loc as { container: string }).container) : undefined;
      const costs = i.kind === 'shield' || from?.container?.retrieveCost === 'action';
      return {
        id: `take:${i.id}`,
        label: `${i.kind === 'shield' ? 'Take up' : 'Draw'} the ${bare(i.name)}${from ? ` from the ${bare(from.name)}` : ''}`,
        cost: costs ? 'Action' : 'Free, once a turn',
        ...gearMove(c, i.id, { slot: main ? 'main-hand' : 'off-hand' }, costs, 1),
        tone: n === 0 ? ('go' as const) : ('plain' as const),
        closes: true,
      };
    });
  if (!acts.length) now.push({ text: 'Nothing you carry goes in a hand.' });
  acts.push({ id: 'inventory', label: 'Everything you carry', run: 'panel', panel: 'inventory', tone: 'quiet', closes: true });
  return {
    kicker: 'Empty hand',
    title: main ? 'Main hand' : 'Off hand',
    art: { glyph: 'empty' },
    territory: null,
    term: null,
    now,
    gives: null,
    acts,
    stamp: { text: 'Empty', state: 'idle' },
  };
}

/** The thing a slip is about, with what it is doing and what he can do with it. Null: it is gone. */
export function thingOf(c: PlayController, character: Character, target: Pick<SlipTarget, 'kind' | 'id'>, cards: TableCard[], cloakWhy: CloakWhy = null): Thing | null {
  switch (target.kind) {
    case 'hp':
      return hpThing(c);
    case 'ac':
      return acThing(c);
    case 'slot':
      return slotThing(c, character, target.id);
    case 'gear':
      return gearThing(c, character, target.id, cards, cloakWhy);
    case 'pool':
      return poolThing(c, target.id, cards);
    case 'token':
      return tokenThing(c, target.id, cards);
    case 'state':
      return stateThing(c, target.id);
    case 'effect':
      return effectThing(c, target.id);
    case 'concentration':
      return concentrationThing(c);
    case 'target':
      return targetThing(c);
    case 'move':
      return moveThing(c);
  }
}

/** What an act would change, by the engine, before he commits. Null: nothing can be worked out. */
export function thenOf(c: PlayController, act: ThingAct): { lines: ChangeLine[]; refused: boolean; said: string | null } | null {
  if (!act.consider) return null;
  const after = c.after(act.consider.name, act.consider.args);
  if (!after) return { lines: [], refused: true, said: null };
  const lines = changesBetween(c, after.controller);
  for (const w of after.warnings) lines.push({ text: sentence(plainLine(w.text)), tone: 'bad' });
  return { lines, refused: false, said: after.text ? future(sentence(plainLine(after.text))) : null };
}

/** A command's own log line is in the past tense; before the press it is said as what will happen. */
function future(s: string): string {
  return s
    .replace(/^Moved (.+?): (.+?) → (.+?)\./, (_m, _what: string, from: string, to: string) => `Goes from ${from.toLowerCase()} to ${to.toLowerCase()}.`)
    .replace(/ ([^.]+?) moved to Carried\./g, ' $1 goes to carried.')
    .replace(/ \((Action|Bonus action) used\)\.?/, '');
}
