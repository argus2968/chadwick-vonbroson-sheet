/**
 * planDamage, rollDamage and the follow-up rolls: a port of the old sheet's `rollAttackDamage`
 * (legacy/index.html 2624-2687) and of the two dock buttons that follow a damage roll
 * (4476-4483).
 *
 * What doubles on a critical hit is decided per term (`doublesOnCrit`): the weapon's dice, the
 * cantrip dice that ride on the hit, Sneak Attack, the superiority die and the Absorb Elements
 * rider double; flat modifiers, the Booming Blade movement dice, Mind Sliver and the
 * Green-Flame splash never do.
 *
 * Pure: the plan reads the Character, the roll takes its dice from the generator, and the
 * result lists the changes that committing it makes (`changes`; see apply.ts).
 */
import type { AttackEntry, Character } from '../../model/types';
import { CommandError } from '../../store/commands';
import type { RuleWarning } from '../../store/commands';
import { derive } from '../derive';
import { buildFacts } from '../derive/facts';
import { attackBehaviour } from '../derive/registry';
import { rollDice } from '../dice';
import { evaluateRollWith, sneakAttackWith } from '../rollmods';
import { rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import type { DamagePlan, DamageResult, DamageTerm, FollowUpKey, Rng, RollEngine, RollResult } from '../types';
import { FOLLOW_UPS, SNEAK_ATTACK, TIMED_DAMAGE_RIDERS, rollBehaviour } from './registry';
import type { FollowUpMath } from './registry';
import type { FollowUpRoll } from './types';

export interface PlanDamageOptions {
  /** Roll it as a critical hit (the dock's "Roll CRIT 2× Dmg!" button). */
  crit?: boolean;
  /** The roll shown in the dock right now. It is paired with this damage when it is the attack roll of the same row. */
  afterRoll?: RollResult;
}

/** The damage roll belongs to this d20 roll: an attack roll of the same row (legacy 2627). */
function pairs(roll: RollResult | undefined, attackId: string): roll is RollResult {
  return !!roll && roll.plan.context.kind === 'attack' && roll.plan.context.attackId === attackId && !roll.plan.autoFail.length;
}

/**
 * How many leading terms are the weapon's own dice. The flat modifier is written right after
 * them: "1d8[3] P + 5 + 1d8[8] BB Th" (legacy 2646-2670). A custom row has no weapon: all the
 * dice of its formula come first (legacy 2672-2674).
 */
function weaponDiceCount(attack: AttackEntry, terms: DamageTerm[]): number {
  if (attack.custom) return terms.length;
  // The weapon's terms carry the weapon item's id; a row without a weapon item rolls one fallback die.
  if (!attack.weapon || terms[0]?.sourceId !== attack.weapon) return Math.min(1, terms.length);
  const firstOther = terms.findIndex((t) => t.sourceId !== attack.weapon);
  return firstOther === -1 ? terms.length : firstOther;
}

export function planDamage(character: Character, attackId: string, options: PlanDamageOptions = {}, rulings: Rulings = rulingsOf(character)): DamagePlan {
  const c = character;
  const attack = c.attacks.find((a) => a.id === attackId);
  if (!attack) throw new CommandError(`No attack with id "${attackId}".`);
  const f = buildFacts(c, rulings);
  const d = derive(c, rulings);
  const row = d.attacks.find((a) => a.id === attackId)!;
  const behaviour = attackBehaviour(attack);
  const rolls = rollBehaviour(attack);

  // --- a spell that is a save, not an attack (Mind Sliver, legacy 2660-2666) -----------------------
  if (!attack.custom && behaviour.saveBased) {
    const spell = attack.spell ? c.spells.find((s) => s.id === attack.spell) : undefined;
    const name = spell?.name ?? attack.name;
    const dc = row.saveDc ?? d.spellcasting.saveDc.total;
    const ability = rolls.saveAbility ?? d.spellcasting.ability;
    const comp = spell?.components;
    const silenced = f.selfStates.includes('silence') && !!comp?.v;
    return {
      attackId,
      title: `${name} (${ability} Save DC ${dc})`,
      crit: false,
      terms: row.damage.terms,
      flat: row.damage.flat,
      sneakAttack: { eligible: false, dice: f.sneakDice, reason: 'No attack roll' },
      absorbRider: false,
      followUps: [],
      paired: null,
      save: { ability, dc },
      blockedBy: silenced ? `${name} ${comp!.s || comp!.m ? 'has a Verbal component' : 'is Verbal-only'} — blocked inside Silence!` : null,
      flatAfter: row.damage.terms.length,
      changes: { sneakAttack: false, absorb: false, critNext: false, marks: 'action' },
    };
  }

  // --- an attack's damage ---------------------------------------------------------------------------
  const paired = pairs(options.afterRoll, attackId) ? options.afterRoll : null;
  // Sneak Attack goes by the attack roll that was made; without one, by how the roll would be made now (legacy 2627-2635).
  const mode = paired ? paired.pairedMode : evaluateRollWith(f, { kind: 'attack', attackId }).mode;
  const ruled = sneakAttackWith(f, attack, { mode });
  // "Apply" on the Sneak Attack control: the dice go on whatever the rules say, with a warning (guardrails warn, they never block).
  const forced = !!c.combat.sneakAttackForce && f.sneakDice > 0;
  const sneakAttack = forced && !ruled.eligible ? { eligible: true, dice: f.sneakDice, reason: `Applied by hand (${ruled.reason})` } : ruled;
  const warnings: RuleWarning[] =
    forced && !ruled.eligible
      ? [{ code: 'sneak-attack-not-eligible', text: `Sneak Attack added by hand; the rules would not add it here: ${ruled.reason}.`, source: 'PHB p. 96', recordId: attack.id }]
      : [];
  const crit = !!(options.crit || c.combat.critNext || paired?.critical);

  const terms: DamageTerm[] = [...row.damage.terms];
  if (sneakAttack.eligible) {
    terms.push({
      dice: { count: sneakAttack.dice, sides: SNEAK_ATTACK.sides },
      label: SNEAK_ATTACK.label,
      damageType: row.damage.terms[0]?.damageType ?? null,
      doublesOnCrit: true,
      sourceId: 'sneak-attack',
    });
  }
  let absorbRider = false;
  for (const effect of c.combat.effects) {
    const rider = TIMED_DAMAGE_RIDERS[effect.key];
    if (!rider || !rider.on.includes(attack.kind) || absorbRider) continue;
    absorbRider = true;
    terms.push({ dice: { ...rider.dice }, label: rider.label, damageType: null, doublesOnCrit: rider.doublesOnCrit, sourceId: effect.sourceId ?? effect.key });
  }

  const flatAfter = weaponDiceCount(attack, row.damage.terms);

  const followUps: FollowUpKey[] = [
    ...(rolls.followUps ?? []),
    ...(!rulings.opportunityAttackAlwaysAddsMoveDice ? (rolls.followUpsWhenMoveDiceSeparate ?? []) : []),
  ];

  return {
    attackId,
    title: `${attack.name} Damage`,
    crit,
    terms,
    flat: row.damage.flat,
    sneakAttack,
    absorbRider,
    followUps,
    paired,
    save: null,
    blockedBy: null,
    flatAfter,
    changes: { sneakAttack: sneakAttack.eligible, absorb: absorbRider, critNext: c.combat.critNext, marks: null, ...(forced && sneakAttack.eligible ? { sneakAttackForce: true } : {}) },
    ...(warnings.length ? { warnings } : {}),
  };
}

/**
 * Throws the dice of a planned damage roll, in the order of the plan's terms. A term whose count
 * is zero or less rolls nothing and is left out of the text (legacy 2638-2643).
 */
export function rollDamage(plan: DamagePlan, rng: Rng): DamageResult {
  if (plan.blockedBy) throw new CommandError(plan.blockedBy);
  const parts: string[] = [];
  const rolls: DamageResult['rolls'] = [];
  let total = 0;
  const addFlat = () => {
    const flat = plan.flat.total;
    if (!flat) return;
    total += flat;
    parts.push(String(flat));
  };
  plan.terms.forEach((term, i) => {
    if (i === plan.flatAfter) addFlat();
    const n = term.dice.count * (plan.crit && term.doublesOnCrit ? 2 : 1);
    if (n <= 0) {
      rolls.push({ label: term.label, sides: term.dice.sides, rolls: [], total: 0 });
      return;
    }
    const rs = rollDice(rng, n, term.dice.sides);
    const sum = rs.reduce((a, b) => a + b, 0);
    total += sum;
    rolls.push({ label: term.label, sides: term.dice.sides, rolls: rs, total: sum });
    parts.push(`${n}d${term.dice.sides}[${rs.join('+')}]${term.label ? ` ${term.label}` : ''}`);
  });
  if (plan.flatAfter >= plan.terms.length) addFlat();

  return {
    plan,
    title: plan.title,
    rolls,
    total,
    // A negative flat modifier reads "… - 1" instead of "… + -1" (legacy 2685).
    detail: parts.join(' + ').replace(/\+ -/g, '- '),
    tag: plan.save ? `DC ${plan.save.dc} ${plan.save.ability}` : plan.crit ? 'CRIT 2× DICE' : 'DMG',
    tone: plan.save ? 'info' : plan.crit ? 'crit' : 'info',
    changes: plan.changes,
  };
}

// --- follow-ups -----------------------------------------------------------------------------------

function followUpMath(character: Character, rulings: Rulings): FollowUpMath {
  const d = derive(character, rulings);
  return { tier: d.cantripTier, spellMod: d.abilities[d.spellcasting.ability].mod };
}

/** The old dock button's text for a follow-up: "+2d8 Moved!", "+1d8+3 Splash". */
export function followUpLabel(character: Character, key: FollowUpKey, rulings: Rulings = rulingsOf(character)): string {
  return FOLLOW_UPS[key].buttonLabel(followUpMath(character, rulings));
}

/**
 * A roll offered after a damage roll: the Booming Blade movement dice, the Green-Flame Blade
 * splash. Neither is part of the hit, so neither is ever doubled.
 */
export function rollFollowUp(character: Character, key: FollowUpKey, rng: Rng, rulings: Rulings = rulingsOf(character)): FollowUpRoll {
  const rule = FOLLOW_UPS[key];
  const m = followUpMath(character, rulings);
  const dice = rule.dice(m);
  const flat = rule.flat(m);
  const rs = dice.count > 0 ? rollDice(rng, dice.count, dice.sides) : [];
  const sum = rs.reduce((a, b) => a + b, 0);
  return {
    kind: 'follow-up',
    followUp: key,
    title: rule.title,
    total: sum + flat,
    detail: rule.detail(m, rs.length ? `${dice.count}d${dice.sides}[${rs.join('+')}]` : ''),
    tag: rule.tag,
    tone: 'crit',
    rolls: [{ label: rule.damageType, sides: dice.sides, rolls: rs, total: sum }],
    flat,
  };
}

// Compile-time checks against the contract in types.ts.
planDamage satisfies RollEngine['planDamage'];
rollDamage satisfies RollEngine['rollDamage'];
