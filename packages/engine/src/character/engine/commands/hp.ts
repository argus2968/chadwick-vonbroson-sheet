/**
 * Hit points: damage, healing, temp HP, Second Wind, hit dice and death saves.
 * Ports of the old sheet's handlers at legacy/index.html 4263-4346 and 4227-4229.
 */
import type { Character, ConcentrationCheck, HitDieSize } from '../../model/types';
import { defineCommand } from '../../store/commands';
import type { CommandOutcome, CommandRoll, RuleWarning } from '../../store/commands';
import { rollDie, signed } from '../dice';
import type { Rulings } from '../rulings';
import { TIMED_EFFECT_LIFE } from './rules';
import { clamp, endConcentration, endEffects, healBy, markEconomy, ownersWithSpecial, poolOfSpecial, refuse, rollLine, viewOf, wholeNumber } from './support';
import type { Sheet } from './support';

/** DC of the concentration save for a hit: the higher of 10 and half the damage (PHB p. 203). */
export function concentrationDc(damage: number): number {
  return Math.max(10, Math.floor(damage / 2));
}

/** The old sheet's alert under the HP box (legacy 4274), or null when no save is pending. */
export function concentrationAlertText(character: Character): string | null {
  const check: ConcentrationCheck | null | undefined = character.combat.concentrationCheck;
  const spell = character.combat.concentration;
  if (!check || check.dismissed || !spell) return null;
  return `Maintaining ${spell.toUpperCase()} — CON Save DC ${check.dc} (took ${check.damage} dmg).`;
}

/**
 * Marks a death save from the die that counts and the total (legacy 4330-4343): a natural 20 puts
 * him at 1 HP and clears the pips, a natural 1 is two failures, 10 or more a success, less a failure.
 */
export function markDeathSave(c: Sheet, d20: number, total: number): 'revived' | 'two-failures' | 'success' | 'failure' {
  const ds = c.vitals.deathSaves;
  if (d20 === 20) {
    c.vitals.hp = Math.max(1, c.vitals.hp);
    c.vitals.deathSaves = { successes: 0, failures: 0 };
    return 'revived';
  }
  if (d20 === 1) {
    ds.failures = Math.min(3, ds.failures + 2);
    return 'two-failures';
  }
  if (total >= 10) {
    ds.successes = Math.min(3, ds.successes + 1);
    return 'success';
  }
  ds.failures = Math.min(3, ds.failures + 1);
  return 'failure';
}

const sidesOf = (die: HitDieSize): number => Number(die.slice(1));

export function hpCommands(rulings: Rulings) {
  /**
   * The HP box's damage buttons (legacy 4263-4277). Half and quarter round down at each step;
   * temp HP go first; Death Ward turns 0 into 1 and ends; otherwise any damage switches the Cloak
   * off; damage while concentrating asks for a save.
   */
  const applyDamage = defineCommand<{ amount: number; mode?: 'full' | 'half' | 'quarter' }>('applyDamage', 'hp', (c, { amount, mode = 'full' }) => {
    const raw = Math.max(0, wholeNumber(amount));
    const dmg = mode === 'quarter' ? Math.floor(Math.floor(raw / 2) / 2) : mode === 'half' ? Math.floor(raw / 2) : raw;
    const v = c.vitals;
    let rest = dmg;
    if (v.temp > 0) {
      const soaked = Math.min(v.temp, rest);
      v.temp -= soaked;
      rest -= soaked;
    }
    v.hp = Math.max(0, v.hp - rest);

    let text: string | undefined;
    const ward = v.hp === 0 ? c.combat.effects.find((e) => TIMED_EFFECT_LIFE[e.key].preventsDroppingToZero) : undefined;
    if (ward) {
      const wardId = ward.id;
      v.hp = 1;
      endEffects(c, (e) => e.id === wardId);
      if (dmg > 0 && !rulings.deathWardTriggerLeavesCloakOn) c.combat.cloakOn = false;
      text = 'DEATH WARD TRIGGERED! Dropped to 1 HP instead of 0!';
    } else if (dmg > 0) {
      const cloak = ownersWithSpecial(c, 'cloak-of-displacement').length > 0;
      c.combat.cloakOn = false;
      text = `Took ${dmg} dmg${cloak ? ' (Cloak suppressed until ↻ New Turn)' : ''}`;
    }
    if (dmg > 0 && c.combat.concentration) c.combat.concentrationCheck = { dc: concentrationDc(dmg), damage: dmg };
    // By the book, 0 hit points means unconscious, and that ends concentration (PHB p. 203).
    if (v.hp === 0 && c.combat.concentration && !rulings.zeroHpKeepsConcentration) {
      const was = c.combat.concentration;
      endConcentration(c);
      text = `${text ?? `Took ${dmg} dmg`} · Down: concentration on ${was} ends.`;
    }
    return text;
  });

  /** The Heal button (legacy 4278). */
  const heal = defineCommand<{ amount: number }>('heal', 'hp', (c, { amount }) => {
    const a = Math.max(0, wholeNumber(amount));
    const before = c.vitals.hp;
    healBy(c, a, viewOf(c, rulings).hp.effectiveMax, rulings);
    if (a === 0 && c.vitals.hp === before) return;
    return `Healed +${a} HP`;
  });

  const setTempHp = defineCommand<{ amount: number }>('setTempHp', 'hp', (c, { amount }) => {
    const next = Math.max(0, wholeNumber(amount));
    if (next === c.vitals.temp) return;
    c.vitals.temp = next;
    return `Temp HP: ${next}.`;
  });

  /** The current HP box (legacy 4228): between 0 and the effective maximum. */
  const setHp = defineCommand<{ hp: number }>('setHp', 'hp', (c, { hp }): string | CommandOutcome | undefined => {
    const max = viewOf(c, rulings).hp.effectiveMax;
    const asked = wholeNumber(hp);
    const next = clamp(asked, 0, max);
    // Above the maximum it is capped, and the result says so (temporary hit points go on top: setTempHp).
    const capped: RuleWarning[] =
      asked > max ? [{ code: 'hp-capped-at-max', text: `Current HP ${asked} is above the maximum (${max}); it was set to ${max}. Hit points above the maximum are temporary hit points (setTempHp).`, source: 'PHB p. 198' }] : [];
    if (next === c.vitals.hp) return capped.length ? { text: null, warnings: capped } : undefined;
    c.vitals.hp = next;
    return capped.length ? { text: `HP set to ${next}.`, warnings: capped } : `HP set to ${next}.`;
  });

  /** The max HP box (legacy 4227): at least 1; current HP is capped to the new effective maximum. */
  const setMaxHp = defineCommand<{ maxHp: number }>('setMaxHp', 'hp', (c, { maxHp }) => {
    const next = Math.max(1, wholeNumber(maxHp, 70));
    if (next === c.vitals.maxHp) return;
    c.vitals.maxHp = next;
    c.vitals.hp = Math.min(c.vitals.hp, viewOf(c, rulings).hp.effectiveMax);
    return `Max HP set to ${next}.`;
  });

  /** Second Wind (PHB p. 72; legacy 4288-4296): a bonus action, 1d10 + Fighter level, once per rest. */
  const secondWind = defineCommand<void>('secondWind', 'hp', (c, _args, ctx): CommandOutcome => {
    const pool = poolOfSpecial(c, 'second-wind');
    if (!pool) refuse('No Second Wind feature.');
    if (pool.cur <= 0) refuse('Second Wind spent (Short Rest to recharge)');
    const d = viewOf(c, rulings);
    pool.cur -= 1;
    markEconomy(c, 'bonus');
    const r = rollDie(ctx.rng, 10);
    const amount = r + (d.classes.fighter ?? 0);
    healBy(c, amount, d.hp.effectiveMax, rulings);
    const roll: CommandRoll = {
      kind: 'healing',
      title: 'Second Wind (BA)',
      total: amount,
      detail: `1d10[${r}] + ${d.classes.fighter ?? 0} → HP ${c.vitals.hp}/${d.hp.effectiveMax}`,
      tag: 'HEAL',
      tone: 'crit',
      rolls: [{ label: '', sides: 10, rolls: [r], total: r }],
    };
    return { text: rollLine(roll), roll };
  });

  /**
   * Spends one hit die (PHB p. 186; legacy 4298-4313): roll it, add the CON modifier, heal that
   * much. The old sheet heals at least 1 (Rulings.hitDieHealsAtLeastOne).
   */
  const spendHitDie = defineCommand<{ die: HitDieSize; fallback?: boolean; rolled?: number }>('spendHitDie', 'hp', (c, { die, fallback, rolled }, ctx): CommandOutcome => {
    const d = viewOf(c, rulings);
    let use: HitDieSize = die;
    const initialPool = c.vitals.hitDice[use];
    if (!initialPool || initialPool.cur <= 0) {
      if (!fallback) refuse(`No ${die} Hit Dice left!`);
      // The old dice pad tried d8, d10, d6: the same order as the pools are listed (largest pool first).
      const other = d.hitDice.pools.find((p) => p.cur > 0);
      if (!other) refuse(`All Hit Dice spent (${ownersWithSpecial(c, 'trance').length ? '4-hr Trance' : 'Long Rest'} restores half total HD)!`);
      use = other.die;
    }
    const pool = c.vitals.hitDice[use]!;
    const sides = Number(use.slice(1));
    pool.cur -= 1;
    const r = rolled != null ? clamp(wholeNumber(rolled, 1), 1, sides) : rollDie(ctx.rng, sides);
    const con = d.abilities.CON.mod;
    const amount = Math.max(rulings.hitDieHealsAtLeastOne ? 1 : 0, r + con);
    healBy(c, amount, d.hp.effectiveMax, rulings);
    const roll: CommandRoll = {
      kind: 'hit-die',
      title: `Short Rest Hit Die (${use})`,
      total: amount,
      detail: `1${use}[${r}] ${signed(con)} CON → HP ${c.vitals.hp}/${d.hp.effectiveMax} (${pool.cur}${use} left)`,
      tag: 'HD HEAL',
      tone: 'crit',
      rolls: [{ label: '', sides, rolls: [r], total: r }],
    };
    return { text: rollLine(roll), roll };
  });

  /**
   * Marks a death save that was rolled elsewhere. `d20` is the die that counts, `total` the die
   * plus bonuses (legacy 4330-4343).
   */
  const recordDeathSave = defineCommand<{ d20: number; total: number }>('recordDeathSave', 'hp', (c, { d20, total }) => {
    const outcome = markDeathSave(c, wholeNumber(d20), wholeNumber(total));
    const ds = c.vitals.deathSaves;
    switch (outcome) {
      case 'revived':
        return 'NATURAL 20! You regain 1 HP immediately!';
      case 'two-failures':
        return `Death save: natural 1, two failures (${ds.failures}/3).`;
      case 'success':
        return `Death save: ${total}, success (${ds.successes}/3).`;
      case 'failure':
        return `Death save: ${total}, failure (${ds.failures}/3).`;
    }
  });

  /** The death save bubbles, set by hand (legacy 3097). */
  const setDeathSaves = defineCommand<{ successes: number; failures: number }>('setDeathSaves', 'hp', (c, { successes, failures }) => {
    const next = { successes: clamp(wholeNumber(successes), 0, 3), failures: clamp(wholeNumber(failures), 0, 3) };
    const ds = c.vitals.deathSaves;
    if (ds.successes === next.successes && ds.failures === next.failures) return;
    c.vitals.deathSaves = next;
    return `Death saves: ${next.successes} successes, ${next.failures} failures.`;
  });

  return { applyDamage, heal, setTempHp, setHp, setMaxHp, secondWind, spendHitDie, recordDeathSave, setDeathSaves };
}
