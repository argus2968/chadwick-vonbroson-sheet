/**
 * Advantage, disadvantage and Sneak Attack eligibility: a port of the old sheet's
 * `evaluateRollMods` and `canSneakAttack` (legacy/index.html 1712-1791). The reasons keep the old
 * wording and the old order, because the recorded fixtures compare them one by one.
 *
 * Pure: reads the Character, returns plain data.
 */
import type { AbilityKey, AttackEntry, Character, ConditionId, RollTag } from '../model/types';
import { buildFacts, effectsOf, elvenAccuracyCovers, exhaustedAttacks, exhaustedChecks, has } from './derive/facts';
import type { Facts } from './derive/facts';
import {
  CONCENTRATION_RULES,
  CONDITION_RULES,
  DEFAULT_ADVANTAGE_REASON,
  SPECIAL_RULES,
  TIMED_EFFECT_RULES,
  attackBehaviour,
} from './derive/registry';
import { rulingsOf } from './rulings';
import type { Rulings } from './rulings';
import type { RollContext, RollEngine, RollVerdict, SneakAttackVerdict } from './types';

/** The four kinds of d20 roll the old evaluator knows. */
type LegacyKind = 'attack' | 'skill' | 'save' | 'death';

const NORMAL: RollVerdict = { mode: 'normal', canceled: false, dice: 1, advantageReasons: [], disadvantageReasons: [] };

function legacyKind(ctx: RollContext): LegacyKind {
  switch (ctx.kind) {
    case 'attack':
    case 'spell-attack':
      return 'attack';
    case 'save':
      return 'save';
    case 'death-save':
      return 'death';
    default:
      return 'skill'; // skills, tools and initiative are ability checks
  }
}

/** The attack row a context points at, or null for the plain spell attack and unknown ids. */
export function attackOf(c: Character, ctx: RollContext): AttackEntry | null {
  return ctx.kind === 'attack' ? (c.attacks.find((a) => a.id === ctx.attackId) ?? null) : null;
}

/** Tags an `advantage` effect can name for this roll. */
function tagsOf(f: Facts, ctx: RollContext): RollTag[] {
  switch (ctx.kind) {
    case 'attack':
    case 'spell-attack':
      return ['attack'];
    case 'initiative':
      return ['initiative'];
    case 'death-save':
      return ['death-save'];
    case 'skill':
      return [`skill:${ctx.skill}`];
    case 'tool': {
      const tool = f.character.proficiencies.tools.find((t) => t.id === ctx.toolId);
      return tool ? [`tool:${tool.id}`, `tool:${tool.name}`] : [`tool:${ctx.toolId}`];
    }
    case 'save': {
      const tags: RollTag[] = [`save:${ctx.ability}`];
      if (ctx.versus === 'concentration') tags.push('concentration');
      if (ctx.versus === 'charmed') tags.push('save-vs-charmed');
      if (ctx.versus === 'poison') tags.push('save-vs-poison');
      return tags;
    }
    default:
      return [];
  }
}

/**
 * Advantage that comes from an item, feature or timed effect for this roll: the old sheet's
 * `forceAdv` argument. One reason per distinct wording.
 */
function grantedAdvantage(f: Facts, ctx: RollContext): string[] {
  const tags = tagsOf(f, ctx);
  if (!tags.length) return [];
  const reasons: string[] = [];
  const push = (r: string) => {
    if (!reasons.includes(r)) reasons.push(r);
  };
  for (const { effect, owner } of effectsOf(f, 'advantage')) {
    if (!effect.on.some((t) => tags.includes(t))) continue;
    const named = owner.specials.map((k) => SPECIAL_RULES[k]?.advantageReason).find(Boolean);
    push(named ?? DEFAULT_ADVANTAGE_REASON);
  }
  for (const key of f.timed) {
    if (TIMED_EFFECT_RULES[key].advantageOn?.some((t) => tags.includes(t))) push(DEFAULT_ADVANTAGE_REASON);
  }
  return reasons;
}

/** Elven Accuracy turns advantage on this roll into three dice (never in 2d20 mode). */
function elvenAccuracyApplies(f: Facts, ctx: RollContext, attack: AttackEntry | null): boolean {
  if (ctx.kind === 'attack') return !!attack && elvenAccuracyCovers(f, attack);
  // The plain spell attack: a CHA (or INT/WIS/DEX) attack roll, if he has the feat.
  return ctx.kind === 'spell-attack' && has(f, 'elven-accuracy');
}

/** The disadvantage reason that marks an automatic miss (review 5b): the roll is made and tagged a miss. */
export const UNDERWATER_AUTO_MISS = 'Underwater beyond normal range: automatic miss (PHB p. 198)';

export function evaluateRollWith(f: Facts, ctx: RollContext): RollVerdict {
  // The mount's own rolls are isolated from his modes, conditions and states (legacy 1713-1715).
  if (ctx.kind === 'mount-save' || ctx.kind === 'mount-attack') return { ...NORMAL, advantageReasons: [], disadvantageReasons: [] };

  const c = f.character;
  const { rulings } = f;
  const kind = legacyKind(ctx);
  const mode = c.combat.rollMode;
  const conds = f.conditions;
  const sts = f.selfStates;
  const tsts = f.targetStates;
  const exh = f.exhaustion;
  const adv: string[] = [];
  const dis: string[] = [];

  if (mode === 'adv' || mode === 'adv2') adv.push(mode === 'adv2' ? '2d20 Mode' : '3d20 Mode');
  if (mode === 'disadv') dis.push('Manual Dis');
  if (c.vitals.inspiration && rulings.inspirationAppliesAutomatically) {
    if (kind === 'attack' || kind === 'skill' || kind === 'save') adv.push('Inspiration');
    else if (!rulings.inspirationSkipsDeathSaves) adv.push('Inspiration');
  }
  adv.push(...grantedAdvantage(f, ctx));

  const attack = attackOf(c, ctx);

  if (kind === 'attack') {
    const isMelee = !attack || attack.kind === 'melee';
    const isRanged = !!attack && attack.kind === 'ranged';
    const blindFighting = has(f, 'blind-fighting');
    if (sts.includes('hidden')) adv.push('Hidden');
    if (sts.includes('steady-aim') && (rulings.steadyAimLastsUntilNewTurn || attack?.cost !== 'reaction')) adv.push('Steady Aim');
    const concRule = c.combat.concentration ? CONCENTRATION_RULES[c.combat.concentration] : undefined;
    if (conds.includes('invisible')) adv.push('Invisible');
    else if (concRule?.attackAdvantageReason) adv.push(concRule.attackAdvantageReason);
    if (tsts.includes('target-adv')) adv.push('Target Adv');
    if (tsts.includes('target-prone-near')) {
      if (isMelee) adv.push("Target Prone ≤5'");
      else if (isRanged) {
        if (rulings.rangedAtProneWithin5ftIsDisadvantage) dis.push('Target Prone');
        else {
          adv.push("Target Prone ≤5'");
          dis.push('Ranged in melee');
        }
      }
    }
    if (tsts.includes('target-prone-far') && isRanged) dis.push("Target Prone >5'");
    if (tsts.includes('long-range') && isRanged) dis.push('Long Range');
    if (sts.includes('heavy-fog')) {
      if (blindFighting && isMelee) adv.push("10' Blindsight");
      else {
        adv.push('Unseen');
        dis.push('Heavy Fog');
      }
    }
    if (sts.includes('heavy-obsc-far')) {
      adv.push('Unseen');
      dis.push("Heavy Obsc >10'");
    }
    if (sts.includes('squeezing')) dis.push('Squeezing');
    if (conds.includes('prone')) dis.push('Prone');
    if (conds.includes('frightened')) dis.push('Frightened');
    if (conds.includes('poisoned')) dis.push('Poisoned');
    if (conds.includes('restrained') && !f.oilNegates) dis.push('Restrained');
    if (conds.includes('blinded') && !(blindFighting && isMelee && rulings.blindFightingIgnoresBlindedOnMelee)) dis.push('Blinded');
    if (sts.includes('underwater') && !f.oilActive) {
      let exempt = attack ? !!attackBehaviour(attack).underwaterSafe : !rulings.underwaterDisadvantageOnSpellAttacks;
      // review 5c: a thrown dagger is a ranged weapon attack; only the stab is in the melee list
      if (exempt && attack && attack.kind === 'ranged' && !rulings.underwaterThrownDaggerExempt) exempt = false;
      if (!exempt) dis.push('Underwater');
      // review 5b: beyond normal range underwater a ranged weapon attack misses automatically
      if (isRanged && tsts.includes('long-range') && !rulings.underwaterLongRangeOnlyDisadvantage) dis.push(UNDERWATER_AUTO_MISS);
    }
    if (exhaustedAttacks(f)) dis.push(`Exh ${exh}`);
  } else if (kind === 'skill') {
    if (ctx.kind === 'skill' && ctx.skill === 'perception') {
      if (sts.includes('lightly-obs')) dis.push('Light Obsc.');
      const ignored = has(f, 'blind-fighting') && rulings.blindFightingIgnoresBlindedOnPerception;
      if (conds.includes('blinded') && !ignored) dis.push('Blinded');
    }
    if (conds.includes('poisoned')) dis.push('Poisoned');
    if (conds.includes('frightened')) dis.push('Frightened');
    if (exhaustedChecks(f)) dis.push(`Exh ${exh}`);
  } else if (kind === 'save') {
    const ability = ctx.kind === 'save' ? ctx.ability : null;
    if (ability === 'DEX' && sts.includes('dodging')) adv.push('Dodging');
    if (ability === 'DEX' && sts.includes('squeezing')) dis.push('Squeezing');
    if (ability === 'DEX' && conds.includes('restrained') && !f.oilNegates) dis.push('Restrained');
    if (exhaustedAttacks(f)) dis.push(`Exh ${exh}`);
  } else {
    if (exhaustedAttacks(f)) dis.push(`Exh ${exh}`);
  }

  const hasAdv = adv.length > 0;
  const hasDis = dis.length > 0;
  const finalAdv = hasAdv && !hasDis;
  const finalDis = hasDis && !hasAdv;
  // Three dice only with final advantage on an attack roll that Elven Accuracy covers, and never in 2d20 mode (legacy 2578).
  const three = finalAdv && kind === 'attack' && mode !== 'adv2' && elvenAccuracyApplies(f, ctx, attack);
  return {
    mode: finalAdv ? 'advantage' : finalDis ? 'disadvantage' : 'normal',
    canceled: hasAdv && hasDis,
    dice: three ? 3 : finalAdv || finalDis ? 2 : 1,
    advantageReasons: adv,
    disadvantageReasons: dis,
  };
}

/** Advantage, disadvantage and their reasons for one roll (the old `evaluateRollMods`). */
export function evaluateRoll(character: Character, context: RollContext, rulings: Rulings = rulingsOf(character)): RollVerdict {
  return evaluateRollWith(buildFacts(character, rulings), context);
}

/**
 * Conditions that make this save fail without a roll (legacy 2556-2561): STR and DEX saves while
 * paralyzed (unless the oil cancels it), stunned, petrified or unconscious. In the order the
 * conditions were added.
 */
export function saveAutoFailWith(f: Facts, ability: AbilityKey): ConditionId[] {
  return f.conditions.filter((id) => {
    const rule = CONDITION_RULES[id];
    if (!rule.autoFailSaves?.includes(ability)) return false;
    return !(f.oilNegates && rule.oilNegates);
  });
}

export function saveAutoFail(character: Character, ability: AbilityKey, rulings: Rulings = rulingsOf(character)): ConditionId[] {
  return saveAutoFailWith(buildFacts(character, rulings), ability);
}

/**
 * Sneak Attack for one attack row, given the verdict of its attack roll (the old
 * `canSneakAttack`), with the reason. `roll` is the verdict of the roll that was actually made
 * when there is one (a Clockwork Amulet attack keeps its disadvantage), else the current one.
 */
export function sneakAttackWith(f: Facts, attack: AttackEntry | null, roll: Pick<RollVerdict, 'mode'>): SneakAttackVerdict {
  const c = f.character;
  const dice = f.sneakDice;
  const no = (reason: string): SneakAttackVerdict => ({ eligible: false, dice, reason });
  const yes = (reason: string): SneakAttackVerdict => ({ eligible: true, dice, reason });

  if (!attack || !attack.sneak) return no('Not a finesse or ranged weapon');
  if (!c.combat.sneakAttackOn) return no('Switched off');
  if (roll.mode === 'disadvantage') return no('Disadvantage');
  if (!f.rulings.sneakAttackNotLimitedPerTurn && attack.cost !== 'reaction' && c.combat.economy.sneakAttack) {
    return no('Already used this turn');
  }
  if (roll.mode === 'advantage') return yes('Advantage');
  if (f.targetStates.includes('ally-5ft')) return yes('Ally within 5 ft');
  // Rakish Audacity: alone within 5 ft of the target, no advantage needed (XGtE p. 47).
  if (attack.kind === 'melee' && has(f, 'rakish-audacity')) {
    if (f.targetStates.includes('crowded-melee')) return no('Crowded: 2+ foes within 5 ft');
    if (!f.rulings.rakishAudacityIgnoresMount && f.selfStates.includes('mounted')) return no('Mounted: the mount is within 5 ft');
    return yes('Rakish Audacity');
  }
  return no(attack.kind === 'melee' ? 'Needs advantage or an ally' : 'Ranged: needs advantage or an ally');
}

/**
 * Sneak Attack verdict for an attack row. Without `roll`, the row's current attack roll verdict
 * is used; save-based rows have no attack roll and count as a normal roll (legacy 3105).
 */
export function sneakAttackVerdict(
  character: Character,
  attackId: string,
  roll?: Pick<RollVerdict, 'mode'>,
  rulings: Rulings = rulingsOf(character),
): SneakAttackVerdict {
  const f = buildFacts(character, rulings);
  const attack = character.attacks.find((a) => a.id === attackId) ?? null;
  const saveBased = !!attack && (attackBehaviour(attack).saveBased || attack.custom?.stat === 'SAVE');
  const verdict = roll ?? (saveBased ? NORMAL : evaluateRollWith(f, { kind: 'attack', attackId }));
  return sneakAttackWith(f, attack, verdict);
}

// Compile-time check against the contract in types.ts.
evaluateRoll satisfies RollEngine['evaluateRoll'];
