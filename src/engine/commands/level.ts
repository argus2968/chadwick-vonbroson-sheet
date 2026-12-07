/**
 * Changes to the character himself: a planned level, an ability score, the fighting style, and
 * the few settings that carry a rule. Ports of legacy/index.html 3669-3749 (applyLevelPreset),
 * 3020-3037 (ability boxes), 4150-4171 (fighting style) and 4613-4619 (settings).
 */
import type { Draft } from 'immer';
import { ABILITY_KEYS, SKILLS, abilityMod, proficiencyBonus } from '../../model/catalog/rules';
import type { AbilityKey, AttackEntry, Feature, HitDieSize, ProfRank, ResourcePool, SkillKey } from '../../model/types';
import { defineCommand } from '../../store/commands';
import { sneakDiceForRogueLevel } from '../derive/registry';
import type { Rulings } from '../rulings';
import { DEFAULT_LEVEL_PLAN, FIGHTING_STYLE_OPTIONS, FIGHTING_STYLE_TEXT } from './rules';
import type { LevelPlan } from './rules';
import { clamp, refuse, viewOf, wholeNumber } from './support';
import type { Sheet } from './support';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Feats, the gift and the background come after the class and race features in the list (the old sheet kept them in a second list). */
const isFeatBlock = (f: Pick<Feature, 'source'>): boolean => f.source.kind === 'feat' || f.source.kind === 'gift' || f.source.kind === 'background';

/**
 * Where a feature that comes with a level goes in the list, so the list reads as the old sheet's
 * two lists did (legacy 3691-3695, 3737-3745): a feat goes in front of the gift, anything else at
 * the end of the class and race features.
 */
function levelFeatureIndex(features: readonly Pick<Feature, 'source'>[], feature: Pick<Feature, 'source'>): number {
  if (feature.source.kind === 'feat') {
    const gift = features.findIndex((f) => f.source.kind === 'gift');
    if (gift >= 0) return gift;
    const lastFeat = features.reduce((at, f, i) => (f.source.kind === 'feat' ? i : at), -1);
    if (lastFeat >= 0) return lastFeat + 1;
    const background = features.findIndex((f) => f.source.kind === 'background');
    return background >= 0 ? background : features.length;
  }
  const first = features.findIndex(isFeatBlock);
  return first >= 0 ? first : features.length;
}

export function levelCommands(rulings: Rulings, plan: LevelPlan = DEFAULT_LEVEL_PLAN) {
  /** Pools whose maximum is the proficiency bonus. */
  const pbPools = (c: Sheet): Draft<ResourcePool>[] => c.resources.filter((r) => r.max === 'pb');

  /**
   * Applies a level of the plan (`Character.progression`), up or down (legacy 3669-3749):
   * class label, max HP (the row's HP, adjusted for his CON), hit dice reset to the row's pools,
   * Sneak Attack dice back to the plan's, DEX as the row says, the Expertise upgrade, the features,
   * pools and attack rows that exist from that level, and the proficiency-bonus pools refilled.
   * A level that is not in the plan only sets the level (legacy 4613-4617).
   */
  const applyLevel = defineCommand<{ level: number }>('applyLevel', 'level', (c, { level }) => {
    const lv = clamp(wholeNumber(level, 7), 1, 20);
    const row = c.progression.find((r) => r.level === lv);
    if (!row) {
      if (lv === c.level) return;
      // The old field only set the level: the Sneak Attack dice stay what they were (legacy 4616).
      const dice = viewOf(c, rulings).sneakAttack.dice;
      c.level = lv;
      c.settings.manual.sneakDiceOverride = null;
      if (viewOf(c, rulings).sneakAttack.dice !== dice) c.settings.manual.sneakDiceOverride = dice;
      const pb = proficiencyBonus(lv);
      for (const pool of pbPools(c)) pool.cur = Math.min(pool.cur, pb);
      return `Level ${lv}: not in the plan, so only the level and proficiency bonus (+${pb}) changed.`;
    }

    const prevMax = c.vitals.maxHp;
    const wasFull = c.vitals.hp >= prevMax;
    const targetMax = Math.max(1, row.hp + (abilityMod(c.abilities.CON) - plan.baseConMod) * row.level);

    c.level = row.level;
    c.identity.classLabel = row.classLabel;
    // The header's "Lv 7 · <gift>" line follows, unless he has written something else there.
    const gift = c.features.find((f) => f.source.kind === 'gift');
    const suffix = gift ? ` · ${gift.name}` : '';
    if (new RegExp(`^Lv \\d+${escapeRegExp(suffix)}$`).test(c.identity.experienceLabel)) c.identity.experienceLabel = `Lv ${row.level}${suffix}`;

    c.vitals.maxHp = targetMax;
    for (const die of Object.keys(c.vitals.hitDice) as HitDieSize[]) {
      const n = row.hitDice[die] ?? 0;
      c.vitals.hitDice[die] = { cur: n, max: n };
    }
    c.settings.manual.sneakDiceOverride = null;

    // DEX: the row's score, except that a score of 20 or more that he already has is kept from the level the plan reaches 20.
    const dex = c.abilities.DEX;
    c.abilities.DEX = Math.max(row.dex, dex >= 20 ? dex : row.dex);
    const firstTwenty = c.progression.find((r) => r.dex >= 20)?.level ?? Infinity;
    if (row.level < firstTwenty && c.abilities.DEX === 20) c.abilities.DEX = row.dex;

    if (plan.expertise) {
      const rank: ProfRank = row.expertiseUpgrade ? 2 : 1;
      const tool = c.proficiencies.tools.find((t) => t.id === plan.expertise!.tool);
      if (tool) tool.rank = rank;
      if (plan.expertise.skill in c.proficiencies.skills) c.proficiencies.skills[plan.expertise.skill] = rank;
    }

    // Features of the plan: all taken out, then those of this level put back in their places.
    const planned = new Set(plan.features.map((f) => f.feature.id));
    c.features = c.features.filter((f) => !planned.has(f.id));
    for (const { minLevel, feature } of plan.features) {
      if (row.level < minLevel) continue;
      c.features.splice(levelFeatureIndex(c.features as Feature[], feature), 0, copy(feature) as Draft<Feature>);
    }

    const d = viewOf(c, rulings);
    c.vitals.hp = Math.min(d.hp.effectiveMax, wasFull ? targetMax : Math.min(targetMax, Math.max(1, c.vitals.hp + (targetMax - prevMax))));

    for (const pool of pbPools(c)) pool.cur = d.proficiencyBonus;
    for (const { minLevel, pool } of plan.resources) {
      const has = c.resources.some((r) => r.id === pool.id);
      if (row.level >= minLevel) {
        if (!has) c.resources.push(copy(pool) as Draft<ResourcePool>);
      } else if (has) c.resources = c.resources.filter((r) => r.id !== pool.id);
    }
    for (const { minLevel, attack, index } of plan.attacks) {
      const has = c.attacks.some((a) => a.id === attack.id);
      if (row.level >= minLevel) {
        if (!has) c.attacks.splice(oldListPosition(c.attacks as AttackEntry[], index), 0, copy(attack) as Draft<AttackEntry>);
      } else if (has) c.attacks = c.attacks.filter((a) => a.id !== attack.id);
    }

    return `Applied Level ${row.level}: ${row.classLabel} (${targetMax} HP, ${row.sneakDice}d6 SA, PB +${d.proficiencyBonus})!`;
  });

  /**
   * An ability score box (legacy 3020-3037): 1 to 30. A change of the CON modifier moves max HP
   * and current HP by the difference times his level (PHB p. 177).
   */
  const setAbilityScore = defineCommand<{ ability: AbilityKey; score: number }>('setAbilityScore', 'edit', (c, { ability, score }) => {
    if (!ABILITY_KEYS.includes(ability)) refuse(`No such ability: ${String(ability)}.`);
    const next = clamp(wholeNumber(score, 10), 1, 30);
    const before = c.abilities[ability];
    if (next === before) return;
    c.abilities[ability] = next;
    let hpNote = '';
    if (ability === 'CON') {
      const delta = (abilityMod(next) - abilityMod(before)) * c.level;
      if (delta !== 0) {
        c.vitals.maxHp = Math.max(1, c.vitals.maxHp + delta);
        c.vitals.hp = Math.max(0, Math.min(viewOf(c, rulings).hp.effectiveMax, c.vitals.hp + delta));
        hpNote = ` · Max HP ${c.vitals.maxHp}`;
      }
    }
    return `${ability} ${before} → ${next}${hpNote}`;
  });

  /** The Fighting Style switch (legacy 4150-4171): the style feature takes the chosen option's text and effects. */
  const setFightingStyle = defineCommand<{ style: 'blind-fighting' | 'defense' }>('setFightingStyle', 'edit', (c, { style }) => {
    const option = FIGHTING_STYLE_OPTIONS[style];
    if (!option) refuse(`No such fighting style: ${String(style)}.`);
    const feature = c.features.find((f) => f.choice != null && f.choice in FIGHTING_STYLE_OPTIONS);
    if (!feature) refuse('No Fighting Style feature.');
    if (feature.choice === style) return;
    Object.assign(feature, copy(option));
    return FIGHTING_STYLE_TEXT[style];
  });

  /**
   * The Sneak Attack dice setting (legacy 4618): a number that differs from the plan is kept as a
   * manual override; the plan's own number clears it.
   */
  const setSneakDice = defineCommand<{ dice: number | null }>('setSneakDice', 'edit', (c, { dice }) => {
    const d = viewOf(c, rulings);
    const planned = c.progression.find((r) => r.level === d.level)?.sneakDice ?? sneakDiceForRogueLevel(d.classes.rogue);
    const want = dice == null ? null : Math.max(1, wholeNumber(dice, 3));
    const next = want === planned ? null : want;
    if (next === c.settings.manual.sneakDiceOverride) return;
    c.settings.manual.sneakDiceOverride = next;
    return next == null ? `Sneak Attack dice: ${planned}d6 (the plan's).` : `Sneak Attack dice set to ${next}d6 (the plan says ${planned}d6).`;
  });

  /** A skill's proficiency: 0 none, 1 proficient, 2 Expertise. Without `rank` it cycles (legacy 3084). */
  const setSkillRank = defineCommand<{ skill: SkillKey; rank?: ProfRank }>('setSkillRank', 'edit', (c, { skill, rank }) => {
    const info = SKILLS.find((s) => s.key === skill);
    if (!info) refuse(`No such skill: ${String(skill)}.`);
    const before = c.proficiencies.skills[skill] ?? 0;
    const next = (rank ?? (before + 1) % 3) as ProfRank;
    if (next === before) return;
    c.proficiencies.skills[skill] = next;
    return `${info.name}: ${['not proficient', 'proficient', 'Expertise'][next]}`;
  });

  /** A tool's proficiency. Without `rank` it cycles (legacy 4392). */
  const setToolRank = defineCommand<{ toolId: string; rank?: ProfRank }>('setToolRank', 'edit', (c, { toolId, rank }) => {
    const tool = c.proficiencies.tools.find((t) => t.id === toolId);
    if (!tool) refuse(`No tool with id "${toolId}".`);
    const next = (rank ?? (tool.rank + 1) % 3) as ProfRank;
    if (next === tool.rank) return;
    tool.rank = next;
    return `${tool.name}: ${['not proficient', 'proficient', 'Expertise'][next]}`;
  });

  /** A saving throw proficiency. Without `proficient` it toggles (legacy 3059). */
  const setSaveProficiency = defineCommand<{ ability: AbilityKey; proficient?: boolean }>('setSaveProficiency', 'edit', (c, { ability, proficient }) => {
    if (!ABILITY_KEYS.includes(ability)) refuse(`No such ability: ${String(ability)}.`);
    const has = c.proficiencies.saves.includes(ability);
    const want = proficient ?? !has;
    if (want === has) return;
    // Kept in ability order, as the legacy migration writes the list.
    c.proficiencies.saves = ABILITY_KEYS.filter((k) => (k === ability ? want : c.proficiencies.saves.includes(k)));
    return `${ability} save: ${want ? 'proficient' : 'not proficient'}`;
  });

  /** The two floating proficiencies chosen after a trance (legacy 4404-4408). */
  const setTranceTools = defineCommand<{ tools: [string, string] }>('setTranceTools', 'edit', (c, { tools }) => {
    const next: [string, string] = [String(tools[0] ?? ''), String(tools[1] ?? '')];
    if (next[0] === c.proficiencies.tranceTools[0] && next[1] === c.proficiencies.tranceTools[1]) return;
    c.proficiencies.tranceTools = next;
    return `Swapped Trance Tools → ${next[0]} & ${next[1]}`;
  });

  /** Body weight without gear (legacy 4220): 20 to 999 lb. */
  const setBodyWeight = defineCommand<{ lb: number }>('setBodyWeight', 'edit', (c, { lb }) => {
    const next = clamp(wholeNumber(lb, 190), 20, 999);
    if (next === c.identity.details.bodyWeightLb) return;
    c.identity.details.bodyWeightLb = next;
    c.movement.speedOverride = '';
    return `Body weight: ${next} lb.`;
  });

  /** The mount's hit points (legacy 4230, 4457). Without `hp` they go back to its maximum. */
  const setMountHp = defineCommand<{ hp?: number }>('setMountHp', 'hp', (c, { hp }) => {
    const next = hp == null ? c.mount.maxHp : clamp(wholeNumber(hp), 0, 99);
    if (next === c.mount.hp) return;
    c.mount.hp = next;
    return `${c.mount.name}: ${next}/${c.mount.maxHp} HP.`;
  });

  return { applyLevel, setAbilityScore, setFightingStyle, setSneakDice, setSkillRank, setToolRank, setSaveProficiency, setTranceTools, setBodyWeight, setMountHp };
}

/**
 * Where `index` of the old sheet's attack list falls in this list: the old sheet counted only its
 * own rows (legacy 3708), so rows added in this app (no `legacy` mark, e.g. the plain Rapier row)
 * are not counted. Without such rows this is `index` itself.
 */
function oldListPosition(attacks: AttackEntry[], index: number): number {
  let seen = 0;
  for (let i = 0; i < attacks.length; i++) {
    if (seen === index) return i;
    if (attacks[i]!.legacy) seen++;
  }
  return attacks.length;
}
