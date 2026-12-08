/**
 * Using things up: potions, antitoxin, holy water, tattoos, arrows; the shield held or doffed;
 * coins. Ports of the old sheet's handlers at legacy/index.html 3619-3666, 3818-3837, 2722-2726
 * and 4198.
 *
 * An item is used from wherever it is. When it is inside a container the message says what
 * taking it out costs (the Bag of Holding: an action, DMG p. 153).
 */
import { isHeld, sameLoc } from '../../model/inventory';
import type { Item, ItemLoc } from '../../model/types';
import { defineCommand, moveItem } from '../../store/commands';
import type { CommandOutcome, CommandRoll, RuleWarning } from '../../store/commands';
import { TIMED_EFFECT_RULES } from '../derive/registry';
import { rollTerms } from '../dice';
import type { Rulings } from '../rulings';
import type { castingCommands } from './casting';
import { DENOMINATIONS, coinTotal, setCoinTotal } from './coins';
import type { Denomination } from './coins';
import { SELF_STATE_RULES, TIMED_EFFECT_LIFE, durationText } from './rules';
import { diceGroupText, healBy, markEconomy, needItem, refuse, retrievalNote, rollLine, startEffect, viewOf, wholeNumber } from './support';
import type { Sheet } from './support';

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Short names of what an `advantage` effect covers, the way the old shield toast lists them. */
function advantageShort(tags: readonly string[]): string {
  const names = tags.map((t) => {
    if (t === 'initiative') return 'Init';
    const skill = /^skill:(.+)$/.exec(t)?.[1];
    if (skill) return cap(skill).slice(0, 4);
    return cap(t.replace(/^(save|tool):/, ''));
  });
  return names.join(' & ');
}

export function itemCommands(rulings: Rulings, casting: ReturnType<typeof castingCommands>) {
  /**
   * Uses one of an item.
   * - A consumable does what its `consumable` effect says: heals, starts a timed effect or a
   *   state, or rolls its splash damage.
   * - A scroll is cast (the same as `castSpell` from that scroll).
   * - Any other item that is used up to cast a spell (a spellwrought tattoo) is marked used and the
   *   spell's tracked effect starts: Death Ward, the summoned mount. Like the old sheet's tick
   *   box, this marks no action and starts no concentration; `castSpell` with the item as its
   *   source does both.
   * - Anything else just loses one (arrows).
   */
  const useItem = defineCommand<{ itemId: string }>('useItem', 'item', (c, { itemId }, ctx): string | CommandOutcome => {
    const item = needItem(c, itemId);
    const consumable = item.effects.find((e) => e.type === 'consumable');
    const cast = item.effects.find((e) => e.type === 'cast' && e.consumes === 'item');
    if (!consumable && cast?.type === 'cast' && item.kind === 'scroll') {
      return { ...casting.cast(c, cast.spell, { kind: 'scroll', itemId }), kind: 'spend' };
    }
    if (item.qty <= 0) refuse(`No ${item.name} left!`);
    const where = retrievalNote(c, item);
    item.qty -= 1;

    if (consumable?.type === 'consumable') {
      const use = consumable.use;
      switch (use.kind) {
        case 'heal': {
          const d = viewOf(c, rulings);
          const groups = rollTerms(ctx.rng, use.dice);
          const amount = groups.reduce((n, g) => n + g.total, 0) + use.flat;
          healBy(c, amount, d.hp.effectiveMax, rulings);
          const roll: CommandRoll = {
            kind: 'healing',
            title: item.name,
            total: amount,
            detail: `${groups.map(diceGroupText).join(' + ')}${use.flat ? ` + ${use.flat}` : ''} → HP ${c.vitals.hp}/${d.hp.effectiveMax}`,
            tag: `${item.qty} LEFT`,
            tone: 'crit',
            rolls: groups.map((g) => ({ label: '', sides: g.sides, rolls: g.rolls, total: g.total })),
          };
          return { text: `${rollLine(roll)}${where}`, kind: 'hp', roll };
        }
        case 'timed-effect': {
          startEffect(c, use.effect, item.id, use.duration);
          const rule = TIMED_EFFECT_RULES[use.effect];
          let what: string;
          if (rule.resistance === 'all') what = `${item.name} ACTIVE: Resist ALL damage for ${durationText(use.duration)}!`;
          else if (rule.advantageOn?.includes('save-vs-poison')) what = `${item.name} ACTIVE: ${durationText(use.duration, 'short')} 2d20↑ Advantage on CON Poison saves! (${item.qty} left)`;
          else what = `${item.name} ACTIVE: ${rule.label} (${durationText(use.duration)})`;
          return { text: `${what}${where}`, kind: 'effect' };
        }
        case 'self-state': {
          if (!c.combat.selfStates.includes(use.state)) c.combat.selfStates.push(use.state);
          const does = SELF_STATE_RULES[use.state]?.startText;
          return { text: `${item.name} ACTIVE (${durationText(use.duration)})${does ? `: ${does}` : ''}${where}`, kind: 'effect' };
        }
        case 'thrown-splash': {
          const groups = rollTerms(ctx.rng, use.dice);
          const total = groups.reduce((n, g) => n + g.total, 0);
          // The effect's note reads "Ranged 20' vs. Fiend/Undead": the range goes in the title, the target in the breakdown.
          const [range, target] = use.note.split(/\s+vs\.\s+/);
          const roll: CommandRoll = {
            kind: 'dice',
            title: `${item.name} Splash${range ? ` (${range})` : ''}`,
            total,
            detail: `${groups.map(diceGroupText).join(' + ')} ${cap(use.damageType)}${target ? ` vs. ${target}` : ''} (${item.qty} left)`,
            tag: use.damageType.toUpperCase(),
            tone: 'crit',
            rolls: groups.map((g) => ({ label: cap(use.damageType), sides: g.sides, rolls: g.rolls, total: g.total })),
          };
          return { text: `${rollLine(roll)}${where}`, roll };
        }
        case 'manual':
          return `Used ${item.name} (${item.qty} left)${where}`;
      }
    }

    if (cast?.type === 'cast') {
      const spell = c.spells.find((s) => s.id === cast.spell);
      const done = casting.applySpellEffects(c, cast.spell, item.id, item);
      const texts: string[] = [];
      for (const key of done.effects) {
        const life = TIMED_EFFECT_LIFE[key];
        if (life.preventsDroppingToZero) {
          texts.push(`${spell?.name ?? TIMED_EFFECT_RULES[key].label}${item.kind === 'tattoo' ? ' Tattoo' : ''} ACTIVE (${durationText(life.duration)}, drop to 1 HP instead of 0)!`);
        } else texts.push(`${TIMED_EFFECT_RULES[key].label} ACTIVE (${durationText(life.duration)})`);
      }
      if (done.summoned && c.mount) texts.push(`${c.mount.name} summoned!`);
      // review N6: off, a tattoo still has its verbal component; inside Silence it is used and warned
      const warnings: RuleWarning[] = [];
      if (item.kind === 'tattoo' && !rulings.tattoosNeedNoComponents && c.combat.selfStates.includes('silence') && (spell?.components ? spell.components.v : true)) {
        warnings.push({ code: 'verbal-in-silence', text: `${spell?.name ?? item.name} from ${item.name} has a verbal component; a Spellwrought Tattoo skips only the material component, and inside Silence a spell with a verbal component cannot be cast.`, source: 'TCoE p. 135, PHB p. 275', recordId: spell?.id ?? item.id });
      }
      return { text: `${texts.length ? texts.join(' ') : `Used ${item.name} (${item.qty} left)`}${where}`, kind: texts.length ? 'effect' : 'item', ...(warnings.length ? { warnings } : {}) };
    }

    return `Used 1 ${item.name} (${item.qty} left)${where}`;
  });

  /**
   * Puts one back: the old sheet's unticked box, and its "+" next to the arrows (legacy 3819,
   * 3825, 3666). A consumable that started a state takes that state off again; timed effects stay.
   */
  const unuseItem = defineCommand<{ itemId: string }>('unuseItem', 'item', (c, { itemId }) => {
    const item = needItem(c, itemId);
    item.qty += 1;
    const consumable = item.effects.find((e) => e.type === 'consumable');
    let ended = '';
    if (consumable?.type === 'consumable' && consumable.use.kind === 'self-state') {
      const state = consumable.use.state;
      if (c.combat.selfStates.includes(state)) {
        c.combat.selfStates = c.combat.selfStates.filter((s) => s !== state);
        ended = ' Its effect is off.';
      }
    }
    return `${item.name}: back to ${item.qty}.${ended}`;
  });

  /**
   * Shield held or doffed, as an item move (legacy 2722-2726): held is the off hand, doffed is
   * carried. With no `held` it toggles.
   */
  const setShieldHeld = defineCommand<{ held?: boolean; itemId?: string }>('setShieldHeld', 'item', (c, { held, itemId }) => {
    const shield = itemId ? needItem(c, itemId) : c.items.find((i) => i.kind === 'shield');
    if (!shield) refuse('No shield.');
    const isHeldNow = isHeld(shield as Item);
    const want = held ?? !isHeldNow;
    if (want === isHeldNow) return;
    const ac = shield.effects.reduce((n, e) => n + (e.type === 'ac.bonus' ? e.value : 0), 0);
    if (want) {
      const to: ItemLoc = { slot: 'off-hand' };
      for (const other of c.items) if (other.id !== shield.id && sameLoc(other.loc, to)) other.loc = { carried: true };
      shield.loc = to;
      const adv = shield.effects.flatMap((e) => (e.type === 'advantage' ? e.on : []));
      return `${shield.name} Equipped (+${ac} AC${adv.length ? `, 2d20↑ ${advantageShort(adv)}!` : ''})`;
    }
    shield.loc = { carried: true };
    const twoHanded = c.items.find((i) => i.qty > 0 && i.effects.some((e) => e.type === 'attack' && e.profile.properties.includes('two-handed')));
    return `${shield.name} Doffed (-${ac} AC${twoHanded ? ` · 2H ${twoHanded.name} ready` : ''})`;
  });

  /** A coin box (legacy 4198): the total of one denomination, never below 0. */
  const setCoins = defineCommand<{ denomination: Denomination; qty: number }>('setCoins', 'item', (c, { denomination, qty }) => {
    if (!DENOMINATIONS.includes(denomination)) refuse(`No such coin: ${String(denomination)}.`);
    const next = Math.max(0, wholeNumber(qty));
    const before = coinTotal(c, denomination);
    if (next === before) return;
    setCoinTotal(c, denomination, next);
    return `${denomination.toUpperCase()}: ${before} → ${next}.`;
  });

  /** Gains or spends coins of one denomination. Refuses to spend more than he has. */
  const addCoins = defineCommand<{ denomination: Denomination; qty: number }>('addCoins', 'item', (c, { denomination, qty }) => {
    if (!DENOMINATIONS.includes(denomination)) refuse(`No such coin: ${String(denomination)}.`);
    const delta = wholeNumber(qty);
    if (!delta) return;
    const before = coinTotal(c, denomination);
    if (before + delta < 0) refuse(`Only ${before} ${denomination} left.`);
    setCoinTotal(c, denomination, before + delta);
    return `${denomination.toUpperCase()}: ${before} → ${before + delta}.`;
  });

  /**
   * Several moves of gear as one step, with what it costs in the turn: a weapon drawn out of a bag,
   * a shield taken off, a switch to a two-handed weapon (blade away, shield off, bow in hand).
   * `spend` marks the turn token it costs (PHB p. 190: one free object interaction, more takes the
   * action; donning or doffing a shield is an action, PHB p. 146). One undo step.
   */
  const changeGear = defineCommand<{ moves: { id: string; to: ItemLoc; qty?: number }[]; spend?: 'action' | 'bonus' }>('changeGear', 'item', (c, { moves, spend }, ctx) => {
    const texts: string[] = [];
    for (const m of moves) {
      const out = moveItem({ id: m.id, to: m.to, ...(m.qty != null ? { qty: m.qty } : {}) }).run(c as never, ctx);
      const text = typeof out === 'string' ? out : out ? out.text : null;
      if (text) texts.push(text);
    }
    if (!texts.length) return;
    if (spend) markEconomy(c, spend);
    return `${texts.join(' ')}${spend ? ` (${spend === 'action' ? 'Action' : 'Bonus action'} used)` : ''}`;
  });

  return { useItem, unuseItem, setShieldHeld, setCoins, addCoins, changeGear };
}
