/**
 * Advantage / disadvantage and Sneak Attack eligibility, ported line for line from the legacy
 * sheet (legacy/index.html, evaluateRollMods and canSneakAttack, lines 1712-1791) so the play
 * screen is truthful before the full engine lands. The engine stage replaces this module.
 */
import type { AttackView, RollSpec } from '../view/types';
import type { LiveState, RollOutlook, SneakOutlook } from '../view/controller';

type ModState = Pick<
  LiveState,
  'rollMode' | 'conditions' | 'states' | 'targetStates' | 'exhaustion' | 'inspiration' | 'concentration' | 'economy'
>;

/** Blind Fighting is Chadwick's fighting style (10 ft blindsight). */
const BLIND_FIGHTING = true;

export function outlookFor(s: ModState, spec: RollSpec): RollOutlook {
  const conds = s.conditions;
  const sts = s.states;
  const tsts = s.targetStates;
  const exh = s.exhaustion;
  const oil = sts.includes('oil-fom');
  const adv: string[] = [];
  const dis: string[] = [];

  if (s.rollMode === 'adv') adv.push('set manually');
  if (s.rollMode === 'dis') dis.push('set manually');
  if (s.inspiration && (spec.kind === 'attack' || spec.kind === 'skill' || spec.kind === 'save')) adv.push('Inspiration');
  if (spec.advantage) adv.push(spec.advantage);

  if (spec.kind === 'attack') {
    const isMelee = !spec.attack || spec.attack.range === 'melee';
    const isRanged = spec.attack?.range === 'ranged';
    if (sts.includes('hidden')) adv.push('Hidden');
    if (sts.includes('steady-aim')) adv.push('Steady Aim');
    if (conds.includes('invisible') || s.concentration === 'greater-invis') adv.push('Invisible');
    if (tsts.includes('target-adv')) adv.push('Target grants advantage');
    if (tsts.includes('target-prone-near')) {
      if (isMelee) adv.push('Target prone within 5 ft');
      else if (isRanged) dis.push('Target prone');
    }
    if (tsts.includes('target-prone-far') && isRanged) dis.push('Target prone beyond 5 ft');
    if (tsts.includes('long-range') && isRanged) dis.push('Long range');
    if (sts.includes('heavy-fog')) {
      if (BLIND_FIGHTING && isMelee) adv.push('Blindsight 10 ft');
      else {
        adv.push('Unseen');
        dis.push('Heavily obscured');
      }
    }
    if (sts.includes('heavy-obsc-far')) {
      adv.push('Unseen');
      dis.push('Heavily obscured beyond 10 ft');
    }
    if (sts.includes('squeezing')) dis.push('Squeezing');
    if (conds.includes('prone')) dis.push('Prone');
    if (conds.includes('frightened')) dis.push('Frightened');
    if (conds.includes('poisoned')) dis.push('Poisoned');
    if (conds.includes('restrained') && !oil) dis.push('Restrained');
    if (conds.includes('blinded') && !(BLIND_FIGHTING && isMelee)) dis.push('Blinded');
    if (sts.includes('underwater') && !oil && spec.attack?.id !== 'atk-dag') dis.push('Underwater');
    if (exh >= 3) dis.push(`Exhaustion ${exh}`);
  } else if (spec.kind === 'save') {
    if (spec.ability === 'DEX' && sts.includes('dodging')) adv.push('Dodging');
    if (spec.ability === 'DEX' && sts.includes('squeezing')) dis.push('Squeezing');
    if (spec.ability === 'DEX' && conds.includes('restrained') && !oil) dis.push('Restrained');
    if (exh >= 3) dis.push(`Exhaustion ${exh}`);
  } else {
    // ability checks: skills, tools, raw checks, initiative
    if (spec.skill === 'Perception') {
      if (sts.includes('lightly-obs')) dis.push('Lightly obscured');
      if (conds.includes('blinded') && !BLIND_FIGHTING) dis.push('Blinded');
    }
    if (conds.includes('poisoned')) dis.push('Poisoned');
    if (conds.includes('frightened')) dis.push('Frightened');
    if (exh >= 1) dis.push(`Exhaustion ${exh}`);
  }

  const hasAdv = adv.length > 0;
  const hasDis = dis.length > 0;
  const mode = hasAdv && !hasDis ? 'adv' : hasDis && !hasAdv ? 'dis' : 'normal';
  const pool = mode === 'adv' ? (spec.kind === 'attack' && spec.elvenAccuracy ? 3 : 2) : mode === 'dis' ? 2 : 1;
  return { pool, mode, adv, dis, canceled: hasAdv && hasDis };
}

export function sneakFor(s: ModState, attack: AttackView, outlook: RollOutlook): SneakOutlook | null {
  if (!attack.sneak) return null;
  const onOwnTurn = attack.cost !== 'reaction';
  if (onOwnTurn && s.economy.sneak) return { applies: false, reason: 'Sneak Attack already used this turn' };
  if (outlook.mode === 'dis') return { applies: false, reason: 'No Sneak Attack: disadvantage' };
  if (outlook.mode === 'adv') return { applies: true, reason: 'Sneak Attack applies: advantage' };
  if (s.targetStates.includes('ally-5ft')) return { applies: true, reason: 'Sneak Attack applies: ally within 5 ft of the target' };
  if (attack.sneak.rule === 'melee' && !s.targetStates.includes('crowded-melee'))
    return { applies: true, reason: 'Sneak Attack applies: Rakish Audacity' };
  if (attack.sneak.rule === 'melee')
    return { applies: false, reason: 'Sneak Attack needs advantage or an ally' };
  return { applies: false, reason: 'Sneak Attack needs advantage or an ally' };
}
