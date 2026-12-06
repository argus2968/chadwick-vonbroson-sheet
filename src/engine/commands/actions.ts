/**
 * Named actions and reactions that are not a casting, and the bookkeeping of a finished roll.
 * Ports of legacy/index.html 4348-4353 (Raven Queen), 3275-3289 (reactions) and the state changes
 * of the roll functions at 2565-2610, 2678-2683 and 4330-4343.
 *
 * Nothing here throws dice. An attack made as a reaction is rolled by the roll stage; these
 * commands only mark what the reaction costs, and `commitRoll` applies what a finished roll says
 * it used up (`RollResult.changes`, `DamageResult.changes`).
 */
import { defineCommand } from '../../store/commands';
import type { CommandOutcome } from '../../store/commands';
import type { Rulings } from '../rulings';
import type { DamageChanges, DamageResult, RollChanges, RollResult } from '../types';
import { REACTION_ATTACK_RULES, TIMED_EFFECT_LIFE } from './rules';
import { endConcentration, endEffects, markEconomy, maxOf, ownersWithSpecial, poolOfSpecial, refuse, startEffect } from './support';
import type { Sheet } from './support';

/** Applies what one d20 roll used up or marked. */
export function applyRollChanges(c: Sheet, changes: RollChanges): void {
  if (changes.inspiration) c.vitals.inspiration = false;
  if (changes.hidden) c.combat.selfStates = c.combat.selfStates.filter((s) => s !== 'hidden');
  if (changes.steadyAim) c.combat.selfStates = c.combat.selfStates.filter((s) => s !== 'steady-aim');
  if (changes.guidance && c.combat.concentration === 'guidance') endConcentration(c);
  if (changes.clockworkPool) {
    c.combat.clockworkArmed = false;
    const pool = c.resources.find((r) => r.id === changes.clockworkPool);
    if (pool) pool.cur = Math.max(0, pool.cur - 1);
  }
  if (changes.marks) markEconomy(c, changes.marks);
  for (const { pool: id, amount } of changes.spend) {
    const pool = c.resources.find((r) => r.id === id);
    if (pool) pool.cur = Math.max(0, pool.cur - amount);
  }
  const ds = changes.deathSave;
  if (ds) {
    if (ds.revive) {
      c.vitals.hp = Math.max(1, c.vitals.hp);
      c.vitals.deathSaves = { successes: 0, failures: 0 };
    } else {
      c.vitals.deathSaves.successes = Math.max(0, Math.min(3, c.vitals.deathSaves.successes + ds.successes));
      c.vitals.deathSaves.failures = Math.max(0, Math.min(3, c.vitals.deathSaves.failures + ds.failures));
    }
  }
}

/** Applies what one damage roll used up or marked. */
export function applyDamageChanges(c: Sheet, changes: DamageChanges): void {
  if (changes.sneakAttack) c.combat.economy.sneakAttack = true;
  if (changes.absorb) endEffects(c, (e) => e.key === 'absorb-elements');
  if (changes.critNext) c.combat.critNext = false;
  if (changes.marks) markEconomy(c, changes.marks);
}

export function actionCommands(_rulings: Rulings) {
  /**
   * Blessing of the Raven Queen (MPMM p. 31; legacy 4348-4353): a bonus action, a 30 ft teleport
   * and resistance to all damage until the start of his next turn.
   */
  const ravenQueenStep = defineCommand<void>('ravenQueenStep', 'spend', (c): string => {
    const owner = ownersWithSpecial(c, 'blessing-of-the-raven-queen')[0];
    const pool = poolOfSpecial(c, 'blessing-of-the-raven-queen');
    if (!owner || !pool) refuse('No Blessing of the Raven Queen.');
    if (pool.cur <= 0) refuse('All Raven Queen teleports spent (Long Rest to restore)');
    pool.cur -= 1;
    markEconomy(c, 'bonus');
    startEffect(c, 'raven-queen-resistance', owner.id, TIMED_EFFECT_LIFE['raven-queen-resistance'].duration);
    return "Raven Queen: Teleported 30' (BA) + Resist ALL damage until next turn!";
  });

  /** Uncanny Dodge (PHB p. 96; legacy 3280): the reaction is used; halving the hit is done with the ½ damage button. */
  const uncannyDodge = defineCommand<void>('uncannyDodge', 'turn', (c): string => {
    if (!ownersWithSpecial(c, 'uncanny-dodge').length) refuse('No Uncanny Dodge.');
    markEconomy(c, 'reaction');
    return 'Uncanny Dodge: Halve triggering hit damage!';
  });

  /**
   * An attack row used as a reaction (legacy 3281-3287): the War Caster opportunity attack, and
   * Riposte / Brace, which first spends a superiority die. Marks the reaction; the attack roll
   * itself is the roll stage's.
   */
  const reactionAttack = defineCommand<{ attackId: string }>('reactionAttack', 'turn', (c, { attackId }): string => {
    const attack = c.attacks.find((a) => a.id === attackId);
    if (!attack) refuse(`No attack with id "${attackId}".`);
    let spent = '';
    if (attack.builtin && REACTION_ATTACK_RULES[attack.builtin]?.spendsSuperiorityDie) {
      // The pool that holds dice: Superiority Dice.
      const pool = c.resources.find((r) => r.die != null);
      if (pool) {
        const max = maxOf(c, pool);
        if (pool.cur <= 0) refuse(`All ${max}d${pool.die} ${pool.name} spent (Short Rest to recharge)`);
        pool.cur -= 1;
        spent = ` · ${pool.name}: ${pool.cur}/${max} left`;
      }
    }
    markEconomy(c, 'reaction');
    return `Reaction: ${attack.name}${spent}`;
  });

  /**
   * Records a finished roll: applies what it used up or marked and writes it to the log.
   * A Lucky or Favored result lists only the use it spent, so each result is committed once.
   */
  const commitRoll = defineCommand<{ roll?: RollResult; damage?: DamageResult }>('commitRoll', 'roll', (c, { roll, damage }): CommandOutcome | undefined => {
    if (!roll && !damage) return undefined;
    const parts: string[] = [];
    if (roll) {
      applyRollChanges(c, roll.changes);
      parts.push(`${roll.title}: ${roll.total}${roll.detail || roll.tag ? ` (${[roll.detail, roll.tag].filter(Boolean).join(' · ')})` : ''}`);
    }
    if (damage) {
      applyDamageChanges(c, damage.changes);
      const text = `${damage.total} dmg (${damage.detail})`;
      parts.push(roll ? `-> ${text}` : `${damage.title}: ${text}`);
    }
    return { text: parts.join(' ') };
  });

  return { ravenQueenStep, uncannyDodge, reactionAttack, commitRoll };
}
