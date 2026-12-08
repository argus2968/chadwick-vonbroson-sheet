/**
 * Conditions, states, concentration, movement and the manual switches of the combat panel.
 * Ports of the old sheet's handlers at legacy/index.html 2941-2989, 4234-4240, 4284-4287,
 * 4391-4402 and 4424-4453.
 */
import { CONCENTRATION_OPTIONS, CONDITIONS, SELF_STATES, TARGET_STATES } from '../../model/catalog/rules';
import type { ConcentrationId, ConditionId, Movement, RollMode, SelfStateId, TargetStateId, TimedEffectKey } from '../../model/types';
import { defineCommand } from '../../store/commands';
import type { CommandOutcome, RuleWarning } from '../../store/commands';
import { CONDITION_RULES, EXHAUSTION, TIMED_EFFECT_RULES } from '../derive/registry';
import type { Rulings } from '../rulings';
import { DISMOUNTED_MODE, RIDING_MODE, SELF_STATE_RULES, TIMED_EFFECT_LIFE, durationText } from './rules';
import { clamp, endConcentration, endEffects, hasEffect, isResistAll, markEconomy, ownersWithSpecial, plain, refuse, startEffect, viewOf, wholeNumber } from './support';
import type { Sheet } from './support';

const conditionLabel = (id: ConditionId): string => plain(CONDITIONS.find((x) => x.id === id)?.label ?? id);
const selfStateLabel = (id: SelfStateId): string => plain(SELF_STATES.find((x) => x.id === id)?.label ?? id);
const targetStateLabel = (id: TargetStateId): string => plain(TARGET_STATES.find((x) => x.id === id)?.label ?? id);
const concentrationLabel = (id: string): string => CONCENTRATION_OPTIONS.find((x) => x.id === id)?.label ?? id;

const BOOTS_MODES: Movement['bootsMode'][] = ['standard', 'sprint50', 'raw-broom'];
const BOOTS_MODE_TEXT: Record<Movement['bootsMode'], string> = {
  standard: "Standard 30' Hover",
  sprint50: "Upgraded 50' Hover",
  'raw-broom': 'Strict DMG Reflavor',
};

export function stateCommands(rulings: Rulings) {
  /** Gets on or off the mount's back: the 'mounted' state and the movement mode go together. */
  function setRiding(c: Sheet, riding: boolean): void {
    const ridingState = (Object.keys(SELF_STATE_RULES) as SelfStateId[]).find((id) => SELF_STATE_RULES[id]?.riding);
    if (!ridingState) return;
    const has = c.combat.selfStates.includes(ridingState);
    if (riding && !has) c.combat.selfStates.push(ridingState);
    if (!riding && has) c.combat.selfStates = c.combat.selfStates.filter((s) => s !== ridingState);
    // He cannot ride what is not there.
    if (riding && c.mount) c.mount.summoned = true;
  }

  /**
   * A condition chip (legacy 2973-2989). Taking one on while he is immune (Alert against
   * Surprised, the oil against Paralyzed and Restrained) is applied with a rule warning: the old
   * sheet refused it, guardrails warn and never block (tests/oracle/README.md, explained
   * differences). It switches the Cloak off when the condition suppresses it, and ends
   * concentration when it incapacitates.
   */
  const toggleCondition = defineCommand<{ id: ConditionId }>('toggleCondition', 'condition', (c, { id }): string | CommandOutcome => {
    const rule = CONDITION_RULES[id];
    if (!rule) refuse(`No such condition: ${String(id)}.`);
    const list = c.combat.conditions;
    const at = list.indexOf(id);
    if (at >= 0) {
      list.splice(at, 1);
      c.movement.speedOverride = '';
      return `${conditionLabel(id)}: off`;
    }
    const warnings: RuleWarning[] = [];
    if (id === 'surprised') {
      const alert = ownersWithSpecial(c, 'alert')[0];
      if (alert) {
        const feature = c.features.find((f) => f.id === alert.id);
        warnings.push({ code: 'condition-immune', text: `${feature?.name ?? 'Alert'}: a conscious character with it cannot be surprised.`, source: 'PHB p. 165', recordId: alert.id });
      }
    }
    if (rule.oilNegates && rulings.oilNegatesParalyzedAndRestrained && c.combat.selfStates.includes('oil-fom')) {
      warnings.push({ code: 'condition-immune', text: `Oil of Slipperiness (freedom of movement, 8 hours): the character cannot be ${conditionLabel(id).toLowerCase()}.`, source: 'DMG p. 184', recordId: 'oil-fom' });
    }
    list.push(id);
    if (rule.suppressesCloak && !(id === 'grappled' && !rulings.grappledSuppressesCloak)) c.combat.cloakOn = false;
    c.movement.speedOverride = '';
    const out = (text: string): string | CommandOutcome => (warnings.length ? { text, warnings } : text);
    if (rule.incapacitates && c.combat.concentration) {
      endConcentration(c);
      return out(`${id.toUpperCase()}: Concentration automatically dropped (PHB p. 203)!`);
    }
    return out(`${conditionLabel(id)}: on`);
  });

  /** An "Env/Self" chip (legacy 2941-2953). Steady Aim marks the bonus action, Dodging the action; Mounted follows the mount. */
  const toggleSelfState = defineCommand<{ id: SelfStateId }>('toggleSelfState', 'condition', (c, { id }): string => {
    if (!SELF_STATES.some((s) => s.id === id)) refuse(`No such state: ${String(id)}.`);
    const rule = SELF_STATE_RULES[id];
    const wasOn = c.combat.selfStates.includes(id);
    if (wasOn) {
      c.combat.selfStates = c.combat.selfStates.filter((s) => s !== id);
      if (rule?.riding && c.movement.mode === RIDING_MODE) c.movement.mode = DISMOUNTED_MODE;
    } else {
      c.combat.selfStates.push(id);
      if (rule?.marks) markEconomy(c, rule.marks);
      if (rule?.riding) {
        c.movement.mode = RIDING_MODE;
        if (c.mount) c.mount.summoned = true;
      }
    }
    c.movement.speedOverride = '';
    return `${selfStateLabel(id)}: ${wasOn ? 'off' : 'on'}`;
  });

  const toggleTargetState = defineCommand<{ id: TargetStateId }>('toggleTargetState', 'condition', (c, { id }): string => {
    if (!TARGET_STATES.some((s) => s.id === id)) refuse(`No such target state: ${String(id)}.`);
    const wasOn = c.combat.targetStates.includes(id);
    if (wasOn) c.combat.targetStates = c.combat.targetStates.filter((s) => s !== id);
    else c.combat.targetStates.push(id);
    return `${targetStateLabel(id)}: ${wasOn ? 'off' : 'on'}`;
  });

  const setCover = defineCommand<{ cover: 0 | 2 | 5 }>('setCover', 'condition', (c, { cover }) => {
    const next = cover === 2 || cover === 5 ? cover : 0;
    if (next === c.combat.cover) return;
    c.combat.cover = next;
    return next ? `Cover: +${next} AC and DEX saves` : 'Cover: none';
  });

  /** The exhaustion select (legacy 4442-4447): HP is capped to the new effective maximum. */
  const setExhaustion = defineCommand<{ level: number }>('setExhaustion', 'condition', (c, { level }) => {
    const next = clamp(wholeNumber(level), 0, EXHAUSTION.death);
    if (next === c.vitals.exhaustion) return;
    c.vitals.exhaustion = next;
    c.movement.speedOverride = '';
    c.vitals.hp = Math.min(c.vitals.hp, viewOf(c, rulings).hp.effectiveMax);
    return `Exhaustion: ${next}`;
  });

  /** The concentration select (legacy 4435-4440). Picking "none" also drops a pending save. */
  const setConcentration = defineCommand<{ on: ConcentrationId | null }>('setConcentration', 'effect', (c, { on }) => {
    const next = on && on !== 'none' ? on : null;
    if (next === c.combat.concentration) return;
    if (next) c.combat.concentration = next;
    else endConcentration(c);
    return next ? `Concentrating on ${concentrationLabel(next)}` : 'Concentration: none';
  });

  /** The Guidance chip (legacy 4397-4402): concentration on Guidance on and off. */
  const toggleGuidance = defineCommand<void>('toggleGuidance', 'effect', (c): string => {
    if (c.combat.concentration === 'guidance') {
      endConcentration(c);
      return 'Guidance: off';
    }
    c.combat.concentration = 'guidance';
    return 'Guidance: on (+1d4 on the next ability check)';
  });

  /** "Kept" on the concentration alert (legacy 4284): the save was made. */
  const keepConcentration = defineCommand<void>('keepConcentration', 'effect', (c) => {
    // The alert closes; the DC stays for the next concentration save (legacy pendingConcDc).
    const check = c.combat.concentrationCheck;
    if (!check || check.dismissed) return;
    check.dismissed = true;
    return 'Concentration maintained!';
  });

  /** "Drop" on the concentration alert (legacy 4285). */
  const dropConcentration = defineCommand<void>('dropConcentration', 'effect', (c) => {
    if (!c.combat.concentration && (!c.combat.concentrationCheck || c.combat.concentrationCheck.dismissed)) return;
    endConcentration(c);
    return 'Concentration dropped';
  });

  const setRollMode = defineCommand<{ mode: RollMode }>('setRollMode', 'condition', (c, { mode }) => {
    if (!['normal', 'adv2', 'adv', 'disadv'].includes(mode)) refuse(`No such roll mode: ${String(mode)}.`);
    if (mode === c.combat.rollMode) return;
    c.combat.rollMode = mode;
    return `Roll mode: ${mode}`;
  });

  /** The movement buttons (legacy 4234-4240): choosing the mount puts him on it, anything else takes him off. */
  const setMovementMode = defineCommand<{ mode: Movement['mode'] }>('setMovementMode', 'condition', (c, { mode }) => {
    if (!['foot', 'boots', 'mount'].includes(mode)) refuse(`No such movement mode: ${String(mode)}.`);
    if (mode === RIDING_MODE && !c.mount) refuse('There is no mount on the sheet to ride (addMount adds one).');
    const state = () => JSON.stringify([c.movement, c.combat.selfStates, c.mount?.summoned ?? null]);
    const before = state();
    c.movement.mode = mode;
    c.movement.speedOverride = '';
    setRiding(c, mode === RIDING_MODE);
    if (state() === before) return;
    return `Movement: ${viewOf(c, rulings).movement.text}`;
  });

  /** Cycles the three rulings for the boots' flight (legacy 4621-4627). */
  const setBootsMode = defineCommand<{ mode?: Movement['bootsMode'] }>('setBootsMode', 'edit', (c, { mode }) => {
    const next = mode ?? BOOTS_MODES[(BOOTS_MODES.indexOf(c.movement.bootsMode) + 1) % BOOTS_MODES.length]!;
    if (!BOOTS_MODES.includes(next)) refuse(`No such boots ruling: ${String(next)}.`);
    if (next === c.movement.bootsMode) return;
    c.movement.bootsMode = next;
    c.movement.speedOverride = '';
    const boots = ownersWithSpecial(c, 'shadow-step-boots')[0];
    return `${boots?.name ?? 'Boots'} → ${BOOTS_MODE_TEXT[next]} (${viewOf(c, rulings).movement.flyBase}')`;
  });

  const toggleEconomy = defineCommand<{ slot: 'action' | 'bonus' | 'reaction' | 'sneakAttack' }>('toggleEconomy', 'turn', (c, { slot }): string => {
    if (!(slot in c.combat.economy)) refuse(`No such turn token: ${String(slot)}.`);
    c.combat.economy[slot] = !c.combat.economy[slot];
    return `${slot === 'sneakAttack' ? 'Sneak Attack' : slot === 'bonus' ? 'Bonus action' : slot === 'action' ? 'Action' : 'Reaction'}: ${c.combat.economy[slot] ? 'used' : 'free'}`;
  });

  /**
   * A timed effect switched on or off by hand: the old Shield, Resist, Absorb and Death Ward chips
   * and the antitoxin timer (legacy 4287, 4355, 4449-4450, 3652). "Resist ALL" is one switch for
   * all three resistance effects; switched on by hand its source is not known.
   */
  const toggleEffect = defineCommand<{ key: TimedEffectKey }>('toggleEffect', 'effect', (c, { key }): string | CommandOutcome => {
    const rule = TIMED_EFFECT_RULES[key];
    if (!rule) refuse(`No such effect: ${String(key)}.`);
    const family = isResistAll(key);
    const on = family ? c.combat.effects.some((e) => isResistAll(e.key)) : hasEffect(c, key);
    if (on) endEffects(c, (e) => (family ? isResistAll(e.key) : e.key === key));
    else startEffect(c, family ? 'resistance-all-unknown' : key, null, TIMED_EFFECT_LIFE[family ? 'resistance-all-unknown' : key].duration);
    if (rule.acBonus) return on ? 'Shield OFF' : `Shield ON (+${rule.acBonus} AC → ${viewOf(c, rulings).ac.total.total})`;
    if (on && rule.advantageOn?.includes('save-vs-poison')) return `Antitoxin ${durationText(TIMED_EFFECT_LIFE[key].duration, 'short')} timer cleared`;
    return `${rule.label}: ${on ? 'off' : 'on'}`;
  });

  const setInspiration = defineCommand<{ on?: boolean }>('setInspiration', 'condition', (c, { on }) => {
    const next = on ?? !c.vitals.inspiration;
    if (next === c.vitals.inspiration) return;
    c.vitals.inspiration = next;
    return `Inspiration: ${next ? 'on' : 'off'}`;
  });

  /** The Cloak switch (legacy 2727, 4448). */
  const setCloakOn = defineCommand<{ on?: boolean }>('setCloakOn', 'condition', (c, { on }) => {
    const next = on ?? !c.combat.cloakOn;
    if (next === c.combat.cloakOn) return;
    c.combat.cloakOn = next;
    return `Cloak: ${next ? 'ON' : 'OFF'}`;
  });

  const setSneakAttackOn = defineCommand<{ on?: boolean }>('setSneakAttackOn', 'condition', (c, { on }) => {
    const next = on ?? !c.combat.sneakAttackOn;
    if (next === c.combat.sneakAttackOn) return;
    c.combat.sneakAttackOn = next;
    return `Sneak Attack dice: ${next ? 'on' : 'off'}`;
  });

  /**
   * The three-way Sneak Attack control: 'auto' adds the dice when the rules allow, 'apply' adds them
   * to the next damage roll whatever the rules say (that roll reports a rule warning and uses the
   * setting up), 'hold' keeps them for later (no dice until the setting changes).
   */
  const setSneakAttackMode = defineCommand<{ mode: 'auto' | 'apply' | 'hold' }>('setSneakAttackMode', 'condition', (c, { mode }) => {
    const before = !c.combat.sneakAttackOn ? 'hold' : c.combat.sneakAttackForce ? 'apply' : 'auto';
    if (before === mode) return;
    c.combat.sneakAttackOn = mode !== 'hold';
    if (mode === 'apply') c.combat.sneakAttackForce = true;
    else delete c.combat.sneakAttackForce;
    return `Sneak Attack: ${mode === 'auto' ? 'when the rules allow' : mode === 'apply' ? 'apply on the next damage roll' : 'held for later'}`;
  });

  const setCritNext = defineCommand<{ on?: boolean }>('setCritNext', 'condition', (c, { on }) => {
    const next = on ?? !c.combat.critNext;
    if (next === c.combat.critNext) return;
    c.combat.critNext = next;
    return `Crit next damage roll: ${next ? 'on' : 'off'}`;
  });

  const setClockworkArmed = defineCommand<{ on?: boolean }>('setClockworkArmed', 'condition', (c, { on }) => {
    const next = on ?? !c.combat.clockworkArmed;
    if (next === c.combat.clockworkArmed) return;
    c.combat.clockworkArmed = next;
    return `Clockwork Amulet: ${next ? 'armed' : 'not armed'}`;
  });

  return {
    toggleCondition,
    toggleSelfState,
    toggleTargetState,
    setCover,
    setExhaustion,
    setConcentration,
    toggleGuidance,
    keepConcentration,
    dropConcentration,
    setRollMode,
    setMovementMode,
    setBootsMode,
    toggleEconomy,
    toggleEffect,
    setInspiration,
    setCloakOn,
    setSneakAttackOn,
    setSneakAttackMode,
    setCritNext,
    setClockworkArmed,
  };
}
