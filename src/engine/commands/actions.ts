/**
 * Named actions and reactions that are not a casting, and the bookkeeping of a finished roll.
 * Ports of legacy/index.html 4348-4353 (Raven Queen), 3275-3289 (reactions) and the state changes
 * of the roll functions at 2565-2610, 2678-2683 and 4330-4343.
 *
 * Nothing here throws dice. An attack made as a reaction is rolled by the roll stage; these
 * commands only mark what the reaction costs, and `commitRoll` applies what a finished roll says
 * it used up (`RollResult.changes`, `DamageResult.changes`).
 */
import type { Character } from '../../model/types';
import { defineCommand } from '../../store/commands';
import type { CommandOutcome, CommandRoll, RuleWarning } from '../../store/commands';
import { parseDamageFormula, rollDie } from '../dice';
import type { Rulings } from '../rulings';
import type { DamageChanges, DamageResult, RollChanges, RollResult } from '../types';
import { REACTION_ATTACK_RULES, TIMED_EFFECT_LIFE } from './rules';
import { endConcentration, endEffects, healBy, markEconomy, maxOf, ownersWithSpecial, poolOfSpecial, refuse, rollLine, startEffect, viewOf } from './support';
import type { Sheet } from './support';

/** Applies what one d20 roll used up or marked. */
export function applyRollChanges(c: Sheet, changes: RollChanges): void {
  if (changes.inspiration) {
    c.vitals.inspiration = false;
    delete c.combat.spendInspirationNext;
  }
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
  if (changes.sneakAttackForce) delete c.combat.sneakAttackForce;
  if (changes.marks) markEconomy(c, changes.marks);
}

/** The options of the roll mode bar, in the order the bar shows them. */
export const ROLL_BAR_OPTIONS = ['dis', 'normal', 'adv', 'clockwork', 'inspiration'] as const;
export type RollBarOption = (typeof ROLL_BAR_OPTIONS)[number];

/** The roll bar's value: what the next roll is set to, read from the Character. */
export function rollBarValue(c: Character, rulings: Rulings): RollBarOption {
  if (c.combat.clockworkArmed) return 'clockwork';
  if (c.vitals.inspiration && (rulings.inspirationAppliesAutomatically || c.combat.spendInspirationNext)) return 'inspiration';
  const m = c.combat.rollMode;
  return m === 'disadv' ? 'dis' : m === 'adv' || m === 'adv2' ? 'adv' : 'normal';
}

export function actionCommands(rulings: Rulings) {
  /**
   * The roll mode bar, one value: disadvantage, normal, advantage, Clockwork Amulet (the d20 counts
   * as 10 on the next attack roll), or spend Inspiration. Choosing an option the character cannot
   * use right now (no charge, no Inspiration) still sets it and reports a rule warning.
   */
  const setRollBar = defineCommand<{ option: RollBarOption }>('setRollBar', 'condition', (c, { option }): CommandOutcome | undefined => {
    if (rollBarValue(c as Character, rulings) === option) return undefined;
    const warnings: RuleWarning[] = [];
    c.combat.rollMode = option === 'dis' ? 'disadv' : option === 'adv' ? 'adv' : 'normal';
    c.combat.clockworkArmed = option === 'clockwork';
    if (option === 'inspiration') {
      if (!c.vitals.inspiration) {
        c.vitals.inspiration = true;
        warnings.push({ code: 'inspiration-granted-by-hand', text: 'Inspiration was set by hand; the DM grants it.', source: 'PHB p. 125' });
      }
      if (!rulings.inspirationAppliesAutomatically) c.combat.spendInspirationNext = true;
    } else delete c.combat.spendInspirationNext;
    if (option === 'clockwork') {
      const pool = poolOfSpecial(c, 'clockwork-amulet');
      if (!ownersWithSpecial(c, 'clockwork-amulet').length) warnings.push({ code: 'clockwork-not-owned', text: "No Clockwork Amulet among the character's things: the roll is made normally." });
      else if (pool && pool.cur <= 0) warnings.push({ code: 'clockwork-no-charge', text: 'The Clockwork Amulet has no charge left (it recharges at dawn): the roll is made normally.', recordId: pool.id });
    }
    const label = { dis: 'disadvantage', normal: 'normal', adv: 'advantage', clockwork: 'Clockwork Amulet (the d20 counts as 10)', inspiration: 'spend Inspiration' }[option];
    return { text: `Next roll: ${label}`, ...(warnings.length ? { warnings } : {}) };
  });

  /**
   * Uses a feature that is not a spell and throws no dice, by its behaviour key: Steady Aim (the
   * state starts), Cunning Action (`option` 'Dash', 'Disengage' or 'Hide'; Hide starts Hidden).
   * Each marks the bonus action. Features with dice or a pool have their own commands
   * (secondWind, ravenQueenStep).
   */
  const useFeature = defineCommand<{ featureId: string; option?: string }>('useFeature', 'turn', (c, { featureId, option }, ctx): string | CommandOutcome => {
    const feature = c.features.find((f) => f.id === featureId);
    if (!feature) refuse(`No feature with id "${featureId}".`);
    const keys = feature.effects.flatMap((e) => (e.type === 'special' ? [e.key] : []));
    if (keys.includes('steady-aim')) {
      if (!c.combat.selfStates.includes('steady-aim')) c.combat.selfStates.push('steady-aim');
      markEconomy(c, 'bonus');
      return `${feature.name}: advantage on the next attack, speed 0 this turn.`;
    }
    if (keys.includes('cunning-action')) {
      const pick = option ?? 'Dash';
      if (/hide/i.test(pick) && !c.combat.selfStates.includes('hidden')) c.combat.selfStates.push('hidden');
      markEconomy(c, 'bonus');
      return `${feature.name}: ${pick}.`;
    }
    // Any other feature, from its own record: the cost it states (a bonus action when it states
    // none, as the old sheet's buttons were), the pool it spends, the dice it rolls. An empty pool
    // does not stop it: the use is made and the result says what it bends.
    const act = feature.activation;
    const warnings: RuleWarning[] = [];
    const poolIds = act?.pool ? [act.pool] : feature.effects.flatMap((e) => (e.type === 'resource' ? [e.pool] : []));
    const pool = c.resources.find((r) => poolIds.includes(r.id));
    let poolNote = '';
    if (pool) {
      const max = maxOf(c, pool);
      if (pool.cur <= 0) warnings.push({ code: 'pool-empty', text: `${pool.name} has no uses left (${pool.cur}/${max}); it was used anyway.`, recordId: pool.id });
      else pool.cur -= 1;
      poolNote = ` (${pool.name} ${pool.cur}/${max})`;
    }
    markEconomy(c, act ? act.cost : 'bonus');
    const formula = act?.heal ?? act?.roll;
    const pick = option ? `: ${option}` : '';
    if (!formula) return { text: `${feature.name} used${pick}.${poolNote}`, ...(warnings.length ? { warnings } : {}) };
    const parsed = parseDamageFormula(formula, 0);
    const groups = parsed.dice.map((t) => {
      const rolls = Array.from({ length: t.count }, () => rollDie(ctx.rng, t.sides));
      return { label: '', sides: t.sides, rolls, total: rolls.reduce((n, x) => n + x, 0) };
    });
    const total = Math.max(0, groups.reduce((n, g) => n + g.total, 0) + parsed.flat);
    const dice = groups.map((g) => `${g.rolls.length}d${g.sides}[${g.rolls.join(',')}]`).join(' + ');
    const flat = parsed.flat ? ` ${parsed.flat > 0 ? '+' : '-'} ${Math.abs(parsed.flat)}` : '';
    let after = '';
    if (act?.heal) {
      const d = viewOf(c, rulings);
      healBy(c, total, d.hp.effectiveMax, rulings);
      after = ` → HP ${c.vitals.hp}/${d.hp.effectiveMax}`;
    }
    const roll: CommandRoll = {
      kind: act?.heal ? 'healing' : 'dice',
      title: feature.name,
      total,
      detail: `${dice}${flat}${after}${poolNote}`,
      tag: act?.heal ? 'HEAL' : '',
      tone: act?.heal ? 'crit' : '',
      rolls: groups,
    };
    return { text: rollLine(roll), roll, ...(warnings.length ? { warnings } : {}) };
  });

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
    const warnings = damage?.plan?.warnings ?? [];
    return { text: parts.join(' '), ...(warnings.length ? { warnings } : {}) };
  });

  /**
   * Records a roll that changes nothing on the character in the log: loose dice from the dice pad,
   * a follow-up (Booming Blade movement, Green-Flame splash), the mount's damage. The same four
   * texts every roll has.
   */
  const recordRoll = defineCommand<{ roll: { title: string; total: number; detail: string; tag: string } }>('recordRoll', 'roll', (_c, { roll }): CommandOutcome => {
    const extra = [roll.detail, roll.tag].filter(Boolean).join(' · ');
    return { text: `${roll.title}: ${roll.total}${extra ? ` (${extra})` : ''}` };
  });

  return { ravenQueenStep, uncannyDodge, reactionAttack, commitRoll, recordRoll, setRollBar, useFeature };
}
