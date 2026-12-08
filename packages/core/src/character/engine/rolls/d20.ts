/**
 * rollD20, applyLucky and applyFavored: the dice of a planned d20 roll and its texts. A port of
 * the second half of the old sheet's `rollD20` (legacy/index.html 2565-2621), the death save
 * button (4319-4346), the Pegasus buttons (4458-4462) and the Favored and Lucky buttons
 * (4484-4509). The breakdown texts are the old ones with the markup taken out, because the
 * recorded fixtures compare them character by character.
 *
 * Pure: all dice come from the generator that is passed in, drawn in the old sheet's order
 * (the d20s, then the dice added to them). Nothing here changes the Character; a result lists
 * the changes that committing it makes (`changes`), and `applyRoll` (apply.ts) makes them.
 */
import { UNDERWATER_AUTO_MISS } from '../rollmods';
import type { Character } from '../../model/types';
import { CommandError } from '../../store/commands';
import { buildFacts } from '../derive/facts';
import { rollDice, rollDie, signed } from '../dice';
import { RULINGS, rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import type { Rng, RollChanges, RollEngine, RollPlan, RollResult } from '../types';
import { DEATH_SAVE, FAVORED_DICE } from './registry';
import { noRollChanges, poolLeft, poolMaximum, poolOfSpecial, rollKind } from './shared';

type Extra = RollResult['extra'];

function changesOf(plan: RollPlan): RollChanges {
  return {
    inspiration: plan.consumes.inspiration,
    hidden: plan.consumes.hidden,
    steadyAim: !!plan.consumes.steadyAim,
    guidance: plan.consumes.guidance,
    clockworkPool: plan.consumes.clockworkCharge ? plan.pools.clockwork : null,
    marks: plan.marks,
    spend: [],
    deathSave: null,
  };
}

function blank(plan: RollPlan): RollResult {
  return {
    plan,
    title: plan.title,
    d20s: [],
    kept: 0,
    used: 0,
    extra: [],
    total: 0,
    natural20: false,
    natural1: false,
    critical: false,
    passed: null,
    tag: '',
    canFavored: false,
    canLucky: false,
    detail: '',
    tone: '',
    pairedMode: plan.mode,
    boosts: [],
    changes: changesOf(plan),
  };
}

/** Rolls the dice that are added to the d20 (Bless, Guidance), with their breakdown parts. */
function rollExtras(plan: RollPlan, rng: Rng): { extra: Extra; parts: string[]; total: number } {
  const extra: Extra = [];
  const parts: string[] = [];
  let total = 0;
  for (const e of plan.extraDice) {
    const rolls = rollDice(rng, e.dice.count, e.dice.sides);
    const sum = rolls.reduce((a, b) => a + b, 0);
    extra.push({ label: e.label, rolls, total: sum });
    parts.push(`+${sum} ${e.label}`);
    total += sum;
  }
  return { extra, parts, total };
}

const extraTotal = (extra: Extra): number => extra.reduce((n, e) => n + e.total, 0);

// --- death saves --------------------------------------------------------------------------------

type DeathOutcome = 'nat20' | 'nat1' | 'success' | 'failure';
type Pips = { successes: number; failures: number };

function deathOutcome(die: number, total: number): DeathOutcome {
  if (die === 20) return 'nat20';
  if (die === 1) return 'nat1';
  return total >= DEATH_SAVE.dc ? 'success' : 'failure';
}

/** What an outcome marks, given the pips before the roll (legacy 4330-4343). */
function deathMarks(before: Pips, outcome: DeathOutcome): NonNullable<RollChanges['deathSave']> {
  const room = (n: number) => Math.max(0, DEATH_SAVE.pips - n);
  switch (outcome) {
    case 'nat20':
      return { successes: 0, failures: 0, revive: true };
    case 'nat1':
      return { successes: 0, failures: Math.min(DEATH_SAVE.natural1Failures, room(before.failures)), revive: false };
    case 'success':
      return { successes: Math.min(1, room(before.successes)), failures: 0, revive: false };
    case 'failure':
      return { successes: 0, failures: Math.min(1, room(before.failures)), revive: false };
  }
}

/**
 * Death save pips after Lucky or Favored changed the result. The old sheet leaves the pips as the
 * first roll marked them (Rulings.luckyFavoredLeaveDeathSavePips); with that switched off the
 * difference between what was marked and what the new result marks is returned.
 */
function remarkDeathSave(before: RollResult, die: number, total: number, rulings: Rulings): RollChanges['deathSave'] {
  if (before.plan.context.kind !== 'death-save' || rulings.luckyFavoredLeaveDeathSavePips) return null;
  const pips = before.plan.deathSaves ?? { successes: 0, failures: 0 };
  const was = deathMarks(pips, deathOutcome(before.kept, before.total));
  const now = deathMarks(pips, deathOutcome(die, total));
  if (was.revive) return null;
  if (now.revive) return now;
  const delta = { successes: now.successes - was.successes, failures: now.failures - was.failures, revive: false };
  return delta.successes || delta.failures ? delta : null;
}

function deathSaveResult(plan: RollPlan, rng: Rng): RollResult {
  const dis = plan.mode === 'disadvantage';
  const n = plan.mode === 'normal' ? 1 : 2; // never three dice (legacy 4321)
  const rolls = rollDice(rng, n, 20);
  const r = dis ? Math.min(...rolls) : Math.max(...rolls);
  const bonus = plan.bonus.total;
  const extras = rollExtras(plan, rng);
  const parts = [n > 1 ? `${dis ? '2d20↓' : '2d20↑'} [${rolls.join(', ')}]→[${r}]` : `1d20 [${r}]`, signed(bonus), ...extras.parts];
  if (plan.consumes.inspiration) parts.push('(Insp spent)');
  const total = r + bonus + extras.total;
  const outcome = deathOutcome(r, total);
  const tag = { nat20: 'NAT 20 -> 1 HP!', nat1: 'NAT 1 (2 FAILS)', success: `PASS DC ${DEATH_SAVE.dc}`, failure: `FAIL DC ${DEATH_SAVE.dc}` }[outcome];
  return {
    ...blank(plan),
    d20s: rolls,
    kept: r,
    used: r,
    extra: extras.extra,
    total,
    natural20: r === 20,
    natural1: r === 1,
    passed: total >= DEATH_SAVE.dc,
    tag,
    tone: outcome === 'nat20' || outcome === 'success' ? 'crit' : 'fail',
    canFavored: total < DEATH_SAVE.dc && r !== 1,
    canLucky: true,
    detail: parts.join(' '),
    changes: { ...changesOf(plan), deathSave: deathMarks(plan.deathSaves ?? { successes: 0, failures: 0 }, outcome) },
  };
}

// --- the other kinds ----------------------------------------------------------------------------

/** A STR or DEX save while paralyzed, stunned, petrified or unconscious (legacy 2556-2561). Nothing is rolled or spent. */
function autoFailResult(plan: RollPlan): RollResult {
  const ability = plan.context.kind === 'save' ? plan.context.ability : '';
  return {
    ...blank(plan),
    passed: false,
    tag: 'AUTO-FAIL',
    tone: 'fail',
    detail: `Auto-Fail ${ability} Save (${plan.autoFail.join(', ')})`,
    changes: noRollChanges(),
  };
}

/** Clockwork Amulet: no d20, the die counts as 10 (legacy 2565-2573). Disadvantage is kept for Sneak Attack. */
function clockworkResult(plan: RollPlan, rng: Rng): RollResult {
  const bonus = plan.bonus.total;
  const extras = rollExtras(plan, rng);
  const parts = ['Clockwork [10]', signed(bonus), ...extras.parts];
  if (plan.mode === 'disadvantage') parts.push('(Disadv: SA blocked)');
  if (plan.consumes.inspiration) parts.push('(Insp spent)');
  return {
    ...blank(plan),
    kept: 10,
    used: 10,
    extra: extras.extra,
    total: 10 + bonus + extras.total,
    tag: 'FLAT 10',
    tone: 'info',
    canFavored: true,
    canLucky: false,
    detail: parts.join(' '),
  };
}

/** The mount's attack: the d20 and the damage in one line (legacy 4458-4461). */
function mountAttackResult(plan: RollPlan, rng: Rng): RollResult {
  const attack = plan.mountAttack!;
  const r = rollDie(rng, 20);
  const extras = rollExtras(plan, rng);
  const crit = r === 20;
  const dice: number[] = [];
  for (const term of attack.damage) dice.push(...rollDice(rng, term.count * (crit && attack.critDoubles ? 2 : 1), term.sides));
  const damage = dice.reduce((a, b) => a + b, 0) + attack.flat;
  const bonus = plan.bonus.total;
  const letter = attack.damageType[0]!.toUpperCase();
  const extraText = extras.parts.length ? ` ${extras.parts.join(' ')}` : '';
  return {
    ...blank(plan),
    d20s: [r],
    kept: r,
    used: r,
    extra: extras.extra,
    total: r + bonus + extras.total,
    natural20: crit,
    natural1: r === 1,
    critical: crit,
    tag: crit ? 'CRIT!' : 'MOUNT',
    tone: crit ? 'crit' : 'info',
    detail: `1d20[${r}]${signed(bonus)}${extraText} → Hit deals ${damage} (${dice.join('+')}${signed(attack.flat)} ${letter})`,
    mountDamage: { rolls: dice, flat: attack.flat, total: damage, damageType: attack.damageType },
  };
}

function normalResult(plan: RollPlan, rng: Rng): RollResult {
  const kind = rollKind(plan.context);
  const isolated = kind === 'mount';
  const adv = plan.mode === 'advantage';
  const dis = plan.mode === 'disadvantage';
  const three = adv && plan.dice === 3;
  const n = three ? 3 : adv || dis ? 2 : 1;
  const rolls = rollDice(rng, n, 20);
  const rawKept = dis ? Math.min(...rolls) : Math.max(...rolls);
  const reliable = plan.reliableTalent && rawKept < 10;
  const used = reliable ? 10 : rawKept;

  const parts: string[] = [];
  if (n > 1) {
    // The first die that equals the kept value is the one in brackets (legacy 2586-2588).
    let marked = false;
    const chips = rolls.map((r) => {
      if (r === rawKept && !marked) {
        marked = true;
        return `[${r}]`;
      }
      return String(r);
    });
    parts.push(`${three ? '3d20↑' : dis ? '2d20↓' : '2d20↑'} ${chips.join(' ')}`);
  } else {
    parts.push(`1d20 [${rawKept}]${plan.canceled ? ' (Adv+Dis Cancel)' : ''}`);
  }
  if (reliable) parts.push('→10 RT');
  const bonus = plan.bonus.total;
  if (bonus !== 0) parts.push(signed(bonus));
  const extras = rollExtras(plan, rng);
  parts.push(...extras.parts);
  if (plan.consumes.inspiration) parts.push('(Insp spent)');

  const total = used + bonus + extras.total;
  const autoMiss = kind === 'attack' && plan.disadvantageReasons.includes(UNDERWATER_AUTO_MISS);
  const critical = kind === 'attack' && rawKept === 20 && !autoMiss;
  const passed = plan.dc != null ? total >= plan.dc : null;
  let tag = '';
  let tone: RollResult['tone'] = '';
  if (autoMiss) [tag, tone] = ['AUTO-MISS', 'fail'];
  else if (critical) [tag, tone] = ['NAT 20 CRIT!', 'crit'];
  else if (kind === 'attack' && rawKept === 1) [tag, tone] = ['NAT 1', 'fail'];
  else if (plan.dc != null) [tag, tone] = passed ? [`PASS DC ${plan.dc}`, 'crit'] : [`FAIL DC ${plan.dc}`, 'fail'];
  else if (reliable) [tag, tone] = ['RELIABLE 10', 'crit'];
  else if (dis) [tag, tone] = ['DISADV', 'fail'];
  else if (three) [tag, tone] = ['3d20↑ EA', 'info'];
  else if (adv) [tag, tone] = ['2d20↑ ADV', 'info'];

  return {
    ...blank(plan),
    d20s: rolls,
    kept: rawKept,
    used,
    extra: extras.extra,
    total,
    natural20: rawKept === 20,
    natural1: rawKept === 1,
    critical,
    passed,
    tag,
    tone,
    canFavored: !isolated && (kind === 'attack' || kind === 'save'),
    canLucky: !isolated,
    detail: parts.join(' '),
  };
}

/**
 * Throws the dice of a planned roll. Dice are drawn in the old sheet's order: every d20 first,
 * then Bless or Guidance; the mount's attack draws its damage dice after the d20.
 */
export function rollD20(plan: RollPlan, rng: Rng): RollResult {
  if (plan.autoFail.length) return autoFailResult(plan);
  if (plan.flat10) return clockworkResult(plan, rng);
  if (plan.context.kind === 'mount-attack' && plan.mountAttack) return mountAttackResult(plan, rng);
  if (plan.context.kind === 'death-save') return deathSaveResult(plan, rng);
  return normalResult(plan, rng);
}

// --- Lucky and Favored by the Gods ----------------------------------------------------------------

/** After Lucky or Favored the old dock no longer knew that the attack roll had advantage (legacy 4488, 4505). */
function pairedModeAfterBoost(result: RollResult, rulings: Rulings): RollResult['pairedMode'] {
  return rulings.luckyFavoredForgetAdvantage && result.pairedMode === 'advantage' ? 'normal' : result.pairedMode;
}

/**
 * Lucky (PHB p. 167): one luck point, one more d20, and the best die counts. On a roll that had
 * disadvantage that means the best of all three dice (legacy 4490-4505). Reliable Talent still
 * applies to the die that is kept, and a 20 on an attack roll is a critical hit.
 *
 * Refuses (CommandError) when the roll cannot take Lucky or no luck point is left. The point is
 * spent when the returned result is committed (`changes.spend`).
 */
export function applyLucky(result: RollResult, character: Character, rng: Rng, rulings: Rulings = rulingsOf(character)): RollResult {
  if (!result.canLucky) throw new CommandError('Lucky cannot be used on this roll.');
  const poolId = poolOfSpecial(buildFacts(character, rulings), 'lucky');
  const left = poolLeft(character, poolId);
  if (!poolId || left <= 0) throw new CommandError('No luck points left.');
  const leftAfter = `${left - 1}/${poolMaximum(character, poolId)} LEFT`;

  const plan = result.plan;
  const r = rollDie(rng, 20);
  // A Clockwork Amulet roll has no die of its own: its 10 stands in for one (legacy 2572, rawRolls [10]).
  const pool = [...(plan.flat10 && !result.d20s.length ? [10] : result.d20s), r];
  const hadDisadvantage = plan.mode === 'disadvantage';
  const best = Math.max(...pool);
  const used = plan.reliableTalent && best < 10 ? 10 : best;
  const bonus = plan.bonus.total + extraTotal(result.extra);
  const newTotal = used + bonus;
  const total = Math.max(result.total, newTotal);
  const critical = (rollKind(plan.context) === 'attack' && best === 20) || result.critical;
  const passed = plan.dc != null ? total >= plan.dc : null;
  const detail = hadDisadvantage
    ? `3-Die Lucky Choice [${pool.join(', ')}] → [${best}]${signed(bonus)} = ${newTotal}`
    : `Prev ${result.total} vs Lucky d20[${r}]${used !== best ? '→10 RT' : ''}${signed(bonus)} = ${newTotal}`;

  return {
    ...result,
    title: `${result.title} (Lucky)`,
    d20s: [...result.d20s, r],
    kept: best,
    used,
    total,
    natural20: best === 20,
    natural1: best === 1,
    critical,
    passed,
    tag: critical ? 'LUCKY NAT 20!' : passed ? `PASS DC ${plan.dc}` : leftAfter,
    tone: 'crit',
    canLucky: false,
    detail,
    pairedMode: pairedModeAfterBoost(result, rulings),
    boosts: [...result.boosts, { kind: 'lucky', sides: 20, rolls: [r] }],
    changes: { ...noRollChanges(), spend: [{ pool: poolId, amount: 1 }], deathSave: remarkDeathSave(result, best, total, rulings) },
  };
}

/**
 * Favored by the Gods (XGtE p. 50): +2d4 to the total, one use (legacy 4484-4489). The use is
 * spent when the returned result is committed (`changes.spend`).
 *
 * Refuses (CommandError) when the roll cannot take it or he has no such feature. Whether a use
 * is left is checked when the result is committed, because this function does not see the
 * Character; `rollBoosts` (dock.ts) tells the screen whether to offer it.
 */
export function applyFavored(result: RollResult, rng: Rng, rulings: Rulings = RULINGS): RollResult {
  if (!result.canFavored) throw new CommandError('Favored by the Gods cannot be used on this roll.');
  const poolId = result.plan.pools.favored;
  if (!poolId) throw new CommandError('Favored by the Gods is not one of his features.');

  const plan = result.plan;
  const rolls = rollDice(rng, FAVORED_DICE.count, FAVORED_DICE.sides);
  const added = rolls.reduce((a, b) => a + b, 0);
  const total = result.total + added;
  const passed = plan.dc != null ? total >= plan.dc : null;
  const label = `+${FAVORED_DICE.count}d${FAVORED_DICE.sides}`;

  return {
    ...result,
    title: `${result.title} + Favored`,
    extra: [...result.extra, { label: 'Favored', rolls, total: added }],
    total,
    passed,
    tag: passed ? `PASS DC ${plan.dc}` : `${label} SR`,
    tone: 'crit',
    canFavored: false,
    canLucky: rulings.favoredAlwaysReoffersLucky ? true : result.canLucky,
    detail: `${result.total} + ${FAVORED_DICE.count}d${FAVORED_DICE.sides}[${rolls.join('+')}]`,
    pairedMode: pairedModeAfterBoost(result, rulings),
    boosts: [...result.boosts, { kind: 'favored', sides: FAVORED_DICE.sides, rolls }],
    changes: { ...noRollChanges(), spend: [{ pool: poolId, amount: 1 }], deathSave: remarkDeathSave(result, result.kept, total, rulings) },
  };
}

// Compile-time checks against the contract in types.ts.
rollD20 satisfies RollEngine['rollD20'];
applyLucky satisfies RollEngine['applyLucky'];
applyFavored satisfies RollEngine['applyFavored'];
