/**
 * planRoll: everything about a d20 roll that is decided before dice are thrown. A port of the
 * first half of the old sheet's `rollD20` (legacy/index.html 2554-2609) and of the click handlers
 * that built its arguments: the titles and bonuses (3018, 3063, 3089, 3132, 4252-4260, 4320,
 * 4389-4412, 4462, 4548), the Clockwork Amulet check (2565), Bless and Guidance (2595-2600),
 * Reliable Talent (2582), Inspiration (2601) and the turn economy marks (2605-2608).
 *
 * Pure: reads the Character, returns plain data. Nothing is rolled and nothing is changed here.
 */
import { mountSaveBonus } from '../../model/mount';
import { ABILITIES, SKILL_BY_KEY, toolAbility } from '../../model/catalog/rules';
import type { AbilityKey, AttackEntry, Character } from '../../model/types';
import { CommandError } from '../../store/commands';
import { derive } from '../derive';
import { sum } from '../derive/attacks';
import { buildFacts, elvenAccuracyCovers, has } from '../derive/facts';
import type { Facts } from '../derive/facts';
import { signed } from '../dice';
import { attackOf, evaluateRollWith, saveAutoFailWith, sneakAttackWith } from '../rollmods';
import { rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import type { Derived, Part, RollContext, RollEngine, RollPlan, RollVerdict, Total } from '../types';
import { CONCENTRATION_ROLL_RULES, DEATH_SAVE } from './registry';
import type { ExtraDieOn } from './registry';
import { advantageSourceNames, initials, mountLabel, poolLeft, poolOfSpecial, rollKind } from './shared';
import type { RollKind } from './shared';

export interface PlanRollOptions {
  /**
   * Spend Inspiration on this roll for advantage. Only read while
   * Rulings.inspirationAppliesAutomatically is off; with the old sheet's ruling Inspiration is
   * applied to, and spent by, the next attack, check or save without asking.
   */
  useInspiration?: boolean;
}

interface Described {
  title: string;
  bonus: Total;
  /** A proficient check: Reliable Talent can apply. */
  proficient: boolean;
  dc: number | null;
}

const ABILITY_NAME = Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])) as Record<AbilityKey, string>;

const abilityPart = (d: Derived, ability: AbilityKey): Part => ({
  label: ABILITY_NAME[ability],
  value: d.abilities[ability].mod,
  sourceKind: 'ability',
  key: 'ability',
});

/** What adds to every ability check (the Stone of Good Luck): the same parts derive puts into initiative. */
const checkBonusParts = (d: Derived): Part[] => d.initiative.bonus.parts.filter((p) => p.key === 'check-bonus');

/** " (War Caster 2d20↑)": what gives advantage on this kind of roll, as the old button titles name it. */
function advantageSuffix(f: Facts, tag: Parameters<typeof advantageSourceNames>[1]): string {
  const names = advantageSourceNames(f, tag);
  return names.length ? ` (${names.join(' + ')} 2d20↑)` : '';
}

function describeMountSave(c: Character, ability: AbilityKey | undefined): Described {
  if (!c.mount) throw new CommandError('There is no mount on the sheet.');
  const saves = c.mount.saves;
  const label = mountLabel(c);
  const part = (value: number): Total => sum([{ label: `${label} save`, value, sourceKind: 'rule', key: 'base' }]);
  if (ability) {
    const value = mountSaveBonus(c.mount, ability) ?? 0;
    return { title: `${label} ${ability} Save (${signed(value)})`, bonus: part(value), proficient: false, dc: null };
  }
  // The old sheet has one button for the mount's best saves: "Pegasus DEX/WIS Save (+4)" (legacy 4462).
  const keys = ABILITIES.map((a) => a.key).filter((k) => saves[k] != null);
  const best = keys.length ? Math.max(...keys.map((k) => saves[k]!)) : 0;
  const names = keys.filter((k) => saves[k] === best).join('/');
  return { title: `${label}${names ? ` ${names}` : ''} Save (${signed(best)})`, bonus: part(best), proficient: false, dc: null };
}

function describe(c: Character, f: Facts, d: Derived, ctx: RollContext): Described {
  switch (ctx.kind) {
    case 'attack': {
      const row = d.attacks.find((a) => a.id === ctx.attackId);
      if (!row) throw new CommandError(`No attack with id "${ctx.attackId}".`);
      if (!row.toHit) throw new CommandError(`${row.name} has no attack roll: the target makes a save. Roll its damage instead.`);
      return { title: row.name, bonus: row.toHit, proficient: false, dc: null };
    }
    case 'spell-attack':
      return { title: `${d.spellcasting.ability} Spell Attack`, bonus: d.spellcasting.attackBonus, proficient: false, dc: null };
    case 'save': {
      const bonus = d.saves[ctx.ability].bonus;
      if (ctx.versus === 'concentration') {
        // The DC the last damage called for, max(10, half the damage), else 10 (legacy 4252: `pendingConcDc || 10`).
        const dc = ctx.dc ?? c.combat.concentrationCheck?.dc ?? 10;
        return { title: `${ctx.ability} Concentration Save${advantageSuffix(f, 'concentration')}`, bonus, proficient: false, dc };
      }
      if (ctx.versus === 'charmed') {
        return { title: `${ctx.ability} Save vs. Charmed${advantageSuffix(f, 'save-vs-charmed')}`, bonus, proficient: false, dc: ctx.dc ?? null };
      }
      if (ctx.versus === 'poison') {
        return { title: `${ctx.ability} Save vs. Poison${advantageSuffix(f, 'save-vs-poison')}`, bonus, proficient: false, dc: ctx.dc ?? null };
      }
      return { title: `${ctx.ability} Save`, bonus, proficient: false, dc: ctx.dc ?? null };
    }
    case 'skill': {
      const info = SKILL_BY_KEY[ctx.skill];
      const skill = d.skills[ctx.skill];
      // "Stealth (DEX +10 PwT)": a bonus from the spell he concentrates on is named in the title (legacy 3089).
      const extra = skill.bonus.parts
        .filter((p) => p.key === 'concentration' && p.value)
        .map((p) => ` ${signed(p.value)} ${initials(p.label)}`)
        .join('');
      return { title: `${info.name} (${info.ability}${extra})`, bonus: skill.bonus, proficient: skill.rank > 0, dc: null };
    }
    case 'tool': {
      const tool = d.tools.find((t) => t.id === ctx.toolId);
      if (tool) {
        const title = tool.origin === 'trance' ? `${tool.name} (${tool.ability} · Trance)` : `${tool.name} (${tool.ability})`;
        return { title, bonus: tool.bonus, proficient: tool.rank > 0, dc: null };
      }
      // A trance slot with no tool named yet still rolls, as a proficient check (legacy 4410-4412).
      const slot = /^trance-(\d+)$/.exec(ctx.toolId);
      const n = slot ? Number(slot[1]) : 0;
      if (!slot || n < 1 || n > c.proficiencies.tranceTools.length) throw new CommandError(`No tool with id "${ctx.toolId}".`);
      const name = `Trance Tool ${n}`;
      const ability = toolAbility(name);
      const bonus = sum([
        abilityPart(d, ability),
        { label: 'Proficiency', value: d.proficiencyBonus, sourceKind: 'proficiency', key: 'proficiency' },
        ...checkBonusParts(d),
      ]);
      return { title: `${name} (${ability} · Trance)`, bonus, proficient: true, dc: null };
    }
    case 'ability':
      // Ability modifier plus whatever adds to every ability check (legacy 3018: mod + stone).
      return { title: `${ctx.ability} Check`, bonus: sum([abilityPart(d, ctx.ability), ...checkBonusParts(d)]), proficient: false, dc: null };
    case 'initiative':
      return { title: `Initiative${advantageSuffix(f, 'initiative')}`, bonus: d.initiative.bonus, proficient: false, dc: null };
    case 'death-save':
      return {
        title: `Death Saving Throw (${signed(d.deathSave.bonus.total)})`,
        bonus: d.deathSave.bonus,
        proficient: false,
        dc: DEATH_SAVE.dc,
      };
    case 'mount-save':
      return describeMountSave(c, ctx.ability);
    case 'mount-attack': {
      if (!c.mount) throw new CommandError('There is no mount on the sheet.');
      const label = mountLabel(c);
      const attack = c.mount.attack;
      return {
        title: `${label} ${attack.name} (${signed(attack.toHit)})`,
        bonus: sum([{ label: `${label} ${attack.name}`, value: attack.toHit, sourceKind: 'rule', key: 'base' }]),
        proficient: false,
        dc: null,
      };
    }
  }
}

/** Elven Accuracy covers this attack roll (legacy 2578, 3132, 4548). */
function elvenAccuracyApplies(f: Facts, ctx: RollContext, attack: AttackEntry | null): boolean {
  if (ctx.kind === 'attack') return !!attack && elvenAccuracyCovers(f, attack);
  return ctx.kind === 'spell-attack' && has(f, 'elven-accuracy');
}

/** The verdict with one more reason for advantage (Inspiration used by choice). */
function withAdvantage(f: Facts, ctx: RollContext, attack: AttackEntry | null, v: RollVerdict, reason: string): RollVerdict {
  const modeReasons = v.advantageReasons.filter((r) => r === '2d20 Mode' || r === '3d20 Mode').length;
  const adv = [...v.advantageReasons.slice(0, modeReasons), reason, ...v.advantageReasons.slice(modeReasons)];
  const hasDis = v.disadvantageReasons.length > 0;
  const three =
    !hasDis && rollKind(ctx) === 'attack' && f.character.combat.rollMode !== 'adv2' && elvenAccuracyApplies(f, ctx, attack);
  return {
    mode: hasDis ? 'normal' : 'advantage',
    canceled: hasDis,
    dice: hasDis ? 1 : three ? 3 : 2,
    advantageReasons: adv,
    disadvantageReasons: v.disadvantageReasons,
  };
}

const EXTRA_DIE_ON: Record<Exclude<RollKind, 'mount'>, ExtraDieOn> = {
  attack: 'attack',
  check: 'check',
  save: 'save',
  'death-save': 'death-save',
};

export function planRoll(character: Character, context: RollContext, options: PlanRollOptions = {}, rulings: Rulings = rulingsOf(character)): RollPlan {
  const c = character;
  const f = buildFacts(c, rulings);
  const d = derive(c, rulings);
  const kind = rollKind(context);
  const isolated = kind === 'mount';
  const attack = attackOf(c, context);
  const described = describe(c, f, d, context);

  // --- advantage, disadvantage, Inspiration -------------------------------------------------------
  let verdict = evaluateRollWith(f, context);
  const inspirationFits =
    !isolated && c.vitals.inspiration && (kind !== 'death-save' || !rulings.inspirationSkipsDeathSaves);
  let spendsInspiration = false;
  if (inspirationFits) {
    if (rulings.inspirationAppliesAutomatically) spendsInspiration = true;
    else if (options.useInspiration ?? c.combat.spendInspirationNext) {
      spendsInspiration = true;
      verdict = withAdvantage(f, context, attack, verdict, 'Inspiration');
    }
  }

  // --- saves that fail without a roll (legacy 2556-2561) -------------------------------------------
  const autoFail = context.kind === 'save' ? saveAutoFailWith(f, context.ability) : [];
  const fails = autoFail.length > 0;

  // --- Clockwork Amulet: armed and charged, the next attack roll is a flat 10 (legacy 2565) ----------
  const clockworkPool = poolOfSpecial(f, 'clockwork-amulet');
  const flat10 = kind === 'attack' && c.combat.clockworkArmed && poolLeft(c, clockworkPool) > 0;
  /** The old sheet returns early on a Clockwork attack: Hidden, Inspiration and some marks are skipped. */
  const clockworkShortcut = flat10 && rulings.clockworkAttackKeepsHiddenAndInspiration;

  // --- dice added to the d20: Bless, Guidance (legacy 2595-2600) ------------------------------------
  const concentration = c.combat.concentration;
  const concRule = concentration ? CONCENTRATION_ROLL_RULES[concentration] : undefined;
  let extraOn: ExtraDieOn | null;
  if (kind !== 'mount') extraOn = EXTRA_DIE_ON[kind];
  else if (rulings.mountRollsIgnoreBless) extraOn = null;
  else extraOn = context.kind === 'mount-save' ? 'save' : 'attack';
  const extraApplies = !fails && !!concRule && !!extraOn && concRule.extraDie.on.includes(extraOn);
  const extraDice = extraApplies
    ? [{ label: concRule!.extraDie.label, dice: { ...concRule!.extraDie.dice }, sourceId: concentration! }]
    : [];

  // --- what the roll uses up and marks (legacy 2598-2608) -------------------------------------------
  const usesSteadyAim = kind === 'attack' && verdict.advantageReasons.includes('Steady Aim');
  const consumes: RollPlan['consumes'] = {
    inspiration: !fails && spendsInspiration && !clockworkShortcut,
    hidden: !fails && kind === 'attack' && f.selfStates.includes('hidden') && !clockworkShortcut,
    guidance: extraApplies && !isolated && !!concRule!.extraDie.endsWhenUsed,
    clockworkCharge: flat10,
    steadyAim: !rulings.steadyAimLastsUntilNewTurn && usesSteadyAim && !clockworkShortcut,
  };
  let marks: RollPlan['marks'] = null;
  if (kind === 'attack') {
    const reaction = attack?.cost === 'reaction';
    if (clockworkShortcut) marks = attack && !reaction ? 'action' : null; // legacy 2570
    else marks = reaction ? 'reaction' : 'action';
  }

  const plan: RollPlan = {
    ...verdict,
    context,
    title: described.title,
    bonus: described.bonus,
    extraDice,
    flat10,
    reliableTalent: kind === 'check' && described.proficient && has(f, 'reliable-talent'),
    autoFail,
    dc: described.dc,
    sneakAttack: context.kind === 'attack' ? sneakAttackWith(f, attack, verdict) : null,
    consumes,
    marks,
    pools: { clockwork: clockworkPool, lucky: poolOfSpecial(f, 'lucky'), favored: poolOfSpecial(f, 'favored-by-the-gods') },
  };
  if (context.kind === 'death-save') plan.deathSaves = { ...c.vitals.deathSaves };
  if (context.kind === 'mount-attack' && c.mount) {
    const a = c.mount.attack;
    plan.mountAttack = {
      name: a.name,
      damage: a.damage.map((t) => ({ ...t })),
      flat: a.flat,
      damageType: a.damageType,
      critDoubles: !rulings.mountCritKeepsNormalDice,
    };
  }
  return plan;
}

// Compile-time check against the contract in types.ts.
planRoll satisfies RollEngine['planRoll'];
