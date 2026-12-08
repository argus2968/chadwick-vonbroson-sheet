/**
 * New Turn, Short Rest and Long Rest: ports of the old sheet's buttons at legacy/index.html
 * 4425-4432, 4519-4527 and 4528-4546.
 */
import type { Character, HitDieSize, ResourcePool } from '../../model/types';
import { defineCommand } from '../../store/commands';
import type { Rulings } from '../rulings';
import type { RingEntry, castingCommands } from './casting';
import { planRingTopUp } from './casting';
import { SELF_STATE_RULES, TIMED_EFFECT_LIFE } from './rules';
import type { EndsOn } from './rules';
import { endConcentration, endEffects, maxOf, ownersWithSpecial, refuse, storageItem, viewOf } from './support';
import type { Sheet } from './support';

export function restCommands(rulings: Rulings, casting: ReturnType<typeof castingCommands>) {
  /**
   * Which rest refills a pool. The old sheet's buttons went by `legacyRest`, which refills the
   * dawn and dusk items on a Long Rest (§7.14); with that ruling off the pool's own `recharge`
   * decides and those two wait for dawn and dusk.
   */
  function restOf(pool: Pick<ResourcePool, 'legacyRest' | 'recharge'>): 'short' | 'long' | 'other' {
    const key = rulings.dawnDuskItemsRefillOnLongRest ? pool.legacyRest : pool.recharge;
    return key === 'short' || key === 'long' ? key : 'other';
  }

  function endTimed(c: Sheet, when: EndsOn): void {
    // review N5: off, the Absorb Elements rider lasts through his next turn only: the first New
    // Turn after it starts marks it as this turn's, the next one ends it
    if (when === 'new-turn' && !rulings.absorbElementsLastsUntilUsed) {
      endEffects(c, (e) => e.key === 'absorb-elements' && e.duration.kind === 'until-next-turn');
      for (const e of c.combat.effects) if (e.key === 'absorb-elements' && e.duration.kind === 'until-triggered') e.duration = { kind: 'until-next-turn' };
    }
    // §7.11: the old New Turn ends every "resist all", the one-minute potion included.
    const strictTurn = when === 'new-turn' && !rulings.newTurnEndsAllResistance;
    endEffects(c, (e) => TIMED_EFFECT_LIFE[e.key].endsOn.includes(when) && !(strictTurn && e.duration.kind !== 'until-next-turn'));
    if (strictTurn) {
      for (const e of c.combat.effects) if (e.duration.kind === 'rounds') e.duration.left -= 1;
      endEffects(c, (e) => e.duration.kind === 'rounds' && e.duration.left <= 0);
    }
  }

  /** What New Turn and Short Rest share: tokens back, one-turn effects and states gone, the Cloak back on unless suppressed. */
  function freshTurn(c: Sheet, when: 'new-turn' | 'short-rest' | 'long-rest'): void {
    c.combat.economy = { action: false, bonus: false, reaction: false, sneakAttack: false };
    endTimed(c, when);
    c.movement.speedOverride = '';
    if (!viewOf(c, rulings).cloak.suppressed) c.combat.cloakOn = true;
  }

  /** Start of his turn (legacy 4425-4432). */
  const newTurn = defineCommand<void>('newTurn', 'turn', (c): string => {
    c.combat.selfStates = c.combat.selfStates.filter((s) => !SELF_STATE_RULES[s]?.endsOnNewTurn);
    freshTurn(c, 'new-turn');
    const cloak = ownersWithSpecial(c, 'cloak-of-displacement').length > 0;
    return `New Turn: ${cloak ? 'Cloak ON, ' : ''}tokens reset, 1-turn Aim/Dodge/Shield/Resist cleared`;
  });

  /** Short Rest (legacy 4519-4527): short-rest pools refill, then the same reset as a new turn. */
  const shortRest = defineCommand<void>('shortRest', 'rest', (c): string => {
    const refilled: string[] = [];
    for (const pool of c.resources) {
      if (restOf(pool) !== 'short') continue;
      pool.cur = maxOf(c, pool);
      refilled.push(pool.name);
    }
    c.combat.selfStates = c.combat.selfStates.filter((s) => !SELF_STATE_RULES[s]?.endsOnNewTurn);
    freshTurn(c, 'short-rest');
    return `Short Rest: ${refilled.length ? `${refilled.join(', ')} restored!` : 'no short-rest features to restore.'}`;
  });

  /**
   * Long Rest, his 4-hour trance (legacy 4528-4546), in the old order:
   * unused slots go into the Ring, hit dice come back (half his level, largest die first),
   * exhaustion drops by 1, states end (the oil stays), HP is full, death saves clear, long- and
   * short-rest pools refill, concentration and the short effects end.
   * Temp HP, Death Ward, antitoxin and conditions stay (§7.16).
   *
   * `storeUnusedSlots` names the spells the unused slots are cast into the Ring as. Without it the
   * old sheet's automatic top-up happens, with the spells `planRingTopUp` names; `[]` stores nothing.
   */
  const longRest = defineCommand<{ storeUnusedSlots?: RingEntry[] } | void>('longRest', 'rest', (c, args): string => {
    const ring = storageItem(c);
    const entries = (args ? args.storeUnusedSlots : undefined) ?? (ring ? planRingTopUp(c as Character) : []);
    if (entries.length && !ring) refuse('No spell-storing item to put the unused slots into.');
    for (const entry of entries) casting.store(c, ring!, entry, true);

    let budget = Math.max(1, Math.floor(c.level / 2));
    const sizes = (Object.keys(c.vitals.hitDice) as HitDieSize[]).sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)));
    for (const die of sizes) {
      const pool = c.vitals.hitDice[die];
      if (!pool) continue;
      while (budget > 0 && pool.cur < pool.max) {
        pool.cur += 1;
        budget -= 1;
      }
    }

    if (c.vitals.exhaustion > 0) c.vitals.exhaustion -= 1;
    c.combat.selfStates = c.combat.selfStates.filter((s) => SELF_STATE_RULES[s]?.survivesLongRest);
    c.combat.targetStates = [];
    c.vitals.hp = viewOf(c, rulings).hp.effectiveMax;
    c.vitals.deathSaves = { successes: 0, failures: 0 };
    for (const pool of c.resources) if (restOf(pool) !== 'other') pool.cur = maxOf(c, pool);
    endConcentration(c);

    const trance = ownersWithSpecial(c, 'trance').length > 0;
    if (!rulings.longRestKeepsTempHpAndEffects) {
      // PHB p. 198: temp HP end. Effects shorter than the rest end with it.
      const hours = trance ? 4 : 8;
      c.vitals.temp = 0;
      endEffects(c, (e) => e.duration.kind === 'rounds' || e.duration.kind === 'minutes' || (e.duration.kind === 'hours' && e.duration.total <= hours));
    }
    freshTurn(c, 'long-rest');
    return `${trance ? '4-hr Trance' : 'Long Rest'} Complete: Full HP, slots/HD restored, -1 Exhaustion${ring ? ' & Ring topped up' : ''}!`;
  });

  /**
   * Dawn or dusk: the pools that recharge then refill (Clockwork Amulet at dawn, Masque Charm at
   * dusk). Independent of the rests: with Rulings.dawnDuskItemsRefillOnLongRest the Long Rest
   * refills them too, as the old sheet did.
   */
  const rechargeAt = defineCommand<{ when: 'dawn' | 'dusk' }>('rechargeAt', 'restore', (c, { when }): string | undefined => {
    const refilled: string[] = [];
    for (const pool of c.resources) {
      if (pool.recharge !== when) continue;
      const max = maxOf(c, pool);
      if (pool.cur === max) continue;
      pool.cur = max;
      refilled.push(pool.name);
    }
    if (!refilled.length) return undefined;
    return `${when === 'dawn' ? 'Dawn' : 'Sunset'}: ${refilled.join(', ')} restored.`;
  });

  return { newTurn, shortRest, longRest, rechargeAt };
}
