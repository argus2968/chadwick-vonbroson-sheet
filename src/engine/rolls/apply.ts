/**
 * The state changes a roll makes. The roll functions are pure and only list their changes
 * (`RollResult.changes`, `DamageResult.changes`); these functions make them, on a draft of the
 * Character. The rules commands (commitRoll, spendHitDie) call them inside `defineCommand`, so
 * every roll gets undo and a log line like any other change.
 *
 * What the old sheet changed while rolling (legacy/index.html):
 * - an attack roll marks the Action, or the Reaction for a reaction attack, and ends Hidden (2605-2608);
 * - Inspiration is spent by the attack, check or save it gave advantage on (2601);
 * - Guidance ends, with its concentration, once its die is used (2596-2600);
 * - a Clockwork Amulet attack disarms the amulet and spends its charge (2566);
 * - a damage roll with Sneak Attack marks it used, uses up the Absorb Elements rider and "crit next" (2678-2683);
 * - Lucky and Favored by the Gods spend a use (4486, 4492);
 * - a death save marks pips; a natural 20 gives 1 HP and clears them (4330-4343);
 * - a hit die is spent and heals (4308-4310).
 *
 * Each function applies one result once. A Lucky or Favored result only carries the use it
 * spent, so committing the roll and then its Lucky version changes nothing twice.
 */
import type { Character, SelfStateId } from '../../model/types';
import { CommandError } from '../../store/commands';
import { rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import type { DamageResult, RollResult } from '../types';
import { CONCENTRATION_ROLL_RULES, DEATH_SAVE, TIMED_DAMAGE_RIDERS } from './registry';
import { isD20Result, isDamageResult } from './types';
import type { HitDieRoll, RollOutcome } from './types';

function endSelfState(draft: Character, id: SelfStateId): void {
  if (draft.combat.selfStates.includes(id)) draft.combat.selfStates = draft.combat.selfStates.filter((s) => s !== id);
}

function spend(draft: Character, poolId: string, amount: number): void {
  const pool = draft.resources.find((r) => r.id === poolId);
  if (!pool) throw new CommandError(`No resource pool with id "${poolId}".`);
  if (pool.cur < amount) throw new CommandError(`${pool.name}: ${pool.cur} left, cannot spend ${amount}.`);
  pool.cur -= amount;
}

const clampPips = (n: number): number => Math.max(0, Math.min(DEATH_SAVE.pips, n));

/** Applies what one d20 result changes. Refuses (CommandError) when a use it spends is not there. */
export function applyRoll(draft: Character, roll: RollResult): void {
  const ch = roll.changes;
  for (const s of ch.spend) spend(draft, s.pool, s.amount);
  if (ch.clockworkPool) {
    draft.combat.clockworkArmed = false;
    const pool = draft.resources.find((r) => r.id === ch.clockworkPool);
    if (pool) pool.cur = Math.max(0, pool.cur - 1);
  }
  if (ch.inspiration) draft.vitals.inspiration = false;
  if (ch.hidden) endSelfState(draft, 'hidden');
  if (ch.steadyAim) endSelfState(draft, 'steady-aim');
  if (ch.guidance) {
    const conc = draft.combat.concentration;
    if (conc && CONCENTRATION_ROLL_RULES[conc]?.extraDie.endsWhenUsed) draft.combat.concentration = null;
  }
  if (ch.marks) draft.combat.economy[ch.marks] = true;
  if (ch.deathSave) {
    if (ch.deathSave.revive) {
      draft.vitals.hp = Math.max(1, draft.vitals.hp);
      draft.vitals.deathSaves = { successes: 0, failures: 0 };
    } else {
      draft.vitals.deathSaves.successes = clampPips(draft.vitals.deathSaves.successes + ch.deathSave.successes);
      draft.vitals.deathSaves.failures = clampPips(draft.vitals.deathSaves.failures + ch.deathSave.failures);
    }
  }
}

/** Applies what one damage result changes. */
export function applyDamageRoll(draft: Character, damage: DamageResult): void {
  const ch = damage.changes;
  if (ch.marks) draft.combat.economy[ch.marks] = true;
  if (ch.sneakAttack) draft.combat.economy.sneakAttack = true;
  if (ch.absorb && draft.combat.effects.some((e) => TIMED_DAMAGE_RIDERS[e.key])) {
    draft.combat.effects = draft.combat.effects.filter((e) => !TIMED_DAMAGE_RIDERS[e.key]);
  }
  if (ch.critNext) draft.combat.critNext = false;
  if (ch.sneakAttackForce) delete draft.combat.sneakAttackForce;
}

/**
 * Spends the hit die that was rolled and adds its hit points, capped at the effective maximum.
 * Death save pips stay as they are while Rulings.healingKeepsDeathSavePips is on (legacy 4310).
 */
export function applyHitDie(draft: Character, roll: HitDieRoll, rulings: Rulings = rulingsOf(draft)): void {
  const pool = draft.vitals.hitDice[roll.die];
  if (!pool || pool.cur <= 0) throw new CommandError(`No ${roll.die} Hit Dice left!`);
  pool.cur -= 1;
  draft.vitals.hp = Math.min(roll.effectiveMaxHp, draft.vitals.hp + roll.heal);
  if (!rulings.healingKeepsDeathSavePips && roll.heal > 0) draft.vitals.deathSaves = { successes: 0, failures: 0 };
}

/** Applies whatever kind of roll this is. Follow-up rolls change nothing. */
export function applyOutcome(draft: Character, outcome: RollOutcome, rulings: Rulings = rulingsOf(draft)): void {
  if (isD20Result(outcome)) applyRoll(draft, outcome);
  else if (isDamageResult(outcome)) applyDamageRoll(draft, outcome);
  else if (outcome.kind === 'hit-die') applyHitDie(draft, outcome as HitDieRoll, rulings);
}
