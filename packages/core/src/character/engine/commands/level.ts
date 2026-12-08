/**
 * Changes to the character himself: a planned level, an ability score, the fighting style, and
 * the few settings that carry a rule. Ports of legacy/index.html 3669-3749 (applyLevelPreset),
 * 3020-3037 (ability boxes), 4150-4171 (fighting style) and 4613-4619 (settings).
 */
import type { Draft } from 'immer';
import { ABILITY_KEYS, SKILLS, abilityMod, proficiencyBonus } from '../../model/catalog/rules';
import type { AbilityKey, AttackEntry, CharacterClass, Feature, HitDieSize, ProfRank, ResourcePool, RoadmapLevel, SkillKey } from '../../model/types';
import { ROADMAP } from '../../model/catalog/roadmap';
import { classRecord, classesForLabel } from '../../model/catalog/classes';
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

/**
 * A row of the shipped plan (Chadwick's level 7 to 17 roadmap, unchanged in level and class): the
 * plan's features, pools, attacks, DEX and Expertise belong to those rows only. A row the player
 * wrote (setPlanRow) applies its own class label, hit points and hit dice and nothing else.
 */
export function isShippedPlanRow(row: Pick<RoadmapLevel, 'level' | 'classLabel'>): boolean {
  return ROADMAP.some((r) => r.level === row.level && r.classLabel === row.classLabel);
}

const DIE_SIDES: Record<HitDieSize, number> = { d6: 6, d8: 8, d10: 10, d12: 12 };

export interface PlanRowArgs {
  level: number;
  classLabel: string;
  /** Max HP at that level. */
  hp: number;
  /** Hit dice in total at that level. */
  hitDice: Partial<Record<HitDieSize, number>>;
  sneakDice?: number;
  description?: string;
}

/**
 * The class list (when the character has one) follows a change of level: a plan row's class
 * levels by class id, else the class levels its label names; outside the plan the last class in
 * the list takes the difference (the class being levelled), never below 1.
 */
function followLevel(c: Sheet, lv: number, row?: RoadmapLevel): void {
  if (!c.classes?.length) return;
  const list = c.classes as CharacterClass[];
  if (row && isShippedPlanRow(row)) {
    for (const [id, n] of Object.entries(row.classes)) {
      const k = c.classes.find((x) => x.id === id);
      if (k) k.level = n;
      else if (n > 0) c.classes.push(classRecord(id, n) as Draft<CharacterClass>);
    }
    return;
  }
  if (row) {
    const next = classesForLabel(list, row.classLabel);
    if (next) {
      c.classes = next as Draft<CharacterClass>[];
      return;
    }
  }
  const total = list.reduce((n, k) => n + k.level, 0);
  const last = c.classes[c.classes.length - 1]!;
  last.level = Math.max(1, last.level + (lv - total));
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
  const applyLevel = defineCommand<{ level: number; hitDie?: HitDieSize }>('applyLevel', 'level', (c, { level, hitDie }) => {
    const lv = clamp(wholeNumber(level, 7), 1, 20);
    const row = c.progression.find((r) => r.level === lv);
    if (!row) {
      if (lv === c.level) return;
      // A level outside the plan: with one kind of hit die in use (or the die named), the hit dice
      // and max HP move with it as the class tables give (PHB p. 15: the die's maximum under the
      // max-HP house rule, else its fixed average, plus the CON modifier per level).
      const inUse = (Object.keys(c.vitals.hitDice) as HitDieSize[]).filter((k) => (c.vitals.hitDice[k]?.max ?? 0) > 0);
      const die = hitDie ?? (inUse.length === 1 ? inUse[0] : undefined);
      if (die) {
        const steps = lv - c.level;
        const sides = DIE_SIDES[die];
        const perLevel = Math.max(1, (c.settings.houseRules.maxHpPerLevel ? sides : sides / 2 + 1) + abilityMod(c.abilities.CON));
        const pool = c.vitals.hitDice[die] ?? { cur: 0, max: 0 };
        const max = Math.max(0, pool.max + steps);
        c.vitals.hitDice[die] = { cur: Math.min(max, Math.max(0, pool.cur + steps)), max };
        const prevMax = c.vitals.maxHp;
        c.vitals.maxHp = Math.max(1, prevMax + perLevel * steps);
        c.vitals.hp = Math.min(c.vitals.maxHp, Math.max(1, c.vitals.hp + (c.vitals.maxHp - prevMax)));
        followLevel(c, lv);
        c.level = lv;
        const pb = proficiencyBonus(lv);
        for (const pool2 of pbPools(c)) pool2.cur = steps > 0 ? pb : Math.min(pool2.cur, pb);
        return `Level ${lv}: ${steps > 0 ? `+${steps}` : steps} ${die} hit ${Math.abs(steps) === 1 ? 'die' : 'dice'}, max HP ${c.vitals.maxHp}, proficiency bonus +${pb}.`;
      }
      // The old field only set the level: the Sneak Attack dice stay what they were (legacy 4616).
      const dice = viewOf(c, rulings).sneakAttack.dice;
      followLevel(c, lv);
      c.level = lv;
      c.settings.manual.sneakDiceOverride = null;
      if (viewOf(c, rulings).sneakAttack.dice !== dice) c.settings.manual.sneakDiceOverride = dice;
      const pb = proficiencyBonus(lv);
      for (const pool of pbPools(c)) pool.cur = Math.min(pool.cur, pb);
      return `Level ${lv}: not in the plan, so only the level and proficiency bonus (+${pb}) changed.`;
    }

    const prevMax = c.vitals.maxHp;
    const wasFull = c.vitals.hp >= prevMax;
    const shipped = isShippedPlanRow(row);
    if (!shipped) {
      // a row he wrote: its class label, hit points and hit dice, nothing of the shipped plan
      followLevel(c, row.level, row);
      c.level = row.level;
      c.identity.classLabel = row.classLabel;
      const target = Math.max(1, row.hp);
      c.vitals.maxHp = target;
      for (const die of Object.keys(row.hitDice) as HitDieSize[]) {
        const n = row.hitDice[die] ?? 0;
        c.vitals.hitDice[die] = { cur: n, max: n };
      }
      c.vitals.hp = Math.min(target, wasFull ? target : Math.max(1, c.vitals.hp + (target - prevMax)));
      const pb = proficiencyBonus(row.level);
      for (const pool of pbPools(c)) pool.cur = pb;
      return `Applied level ${row.level}: ${row.classLabel} (${target} HP, proficiency bonus +${pb}).`;
    }
    const targetMax = Math.max(1, row.hp + (abilityMod(c.abilities.CON) - plan.baseConMod) * row.level);

    followLevel(c, row.level, row);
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
    // A record the player made (origin 'homebrew') is his even when it shares an id with the plan's.
    const planned = new Set(plan.features.map((f) => f.feature.id));
    c.features = c.features.filter((f) => !planned.has(f.id) || f.origin === 'homebrew');
    for (const { minLevel, feature } of plan.features) {
      if (row.level < minLevel) continue;
      if (c.features.some((f) => f.id === feature.id)) continue;
      c.features.splice(levelFeatureIndex(c.features as Feature[], feature), 0, copy(feature) as Draft<Feature>);
    }

    const d = viewOf(c, rulings);
    c.vitals.hp = Math.min(d.hp.effectiveMax, wasFull ? targetMax : Math.min(targetMax, Math.max(1, c.vitals.hp + (targetMax - prevMax))));

    for (const pool of pbPools(c)) pool.cur = d.proficiencyBonus;
    // Only the plan's own records leave: a pool or attack the player made, or one owned by
    // something other than the plan's feature, stays whatever its id.
    const plansPool = (r: ResourcePool, pool: ResourcePool) =>
      r.id === pool.id && r.origin !== 'homebrew' && (r.owner?.kind ?? null) === (pool.owner?.kind ?? null) && (r.owner?.id ?? null) === (pool.owner?.id ?? null);
    for (const { minLevel, pool } of plan.resources) {
      const has = c.resources.some((r) => r.id === pool.id);
      if (row.level >= minLevel) {
        if (!has) c.resources.push(copy(pool) as Draft<ResourcePool>);
      } else c.resources = c.resources.filter((r) => !plansPool(r as ResourcePool, pool));
    }
    for (const { minLevel, attack, index } of plan.attacks) {
      const has = c.attacks.some((a) => a.id === attack.id);
      if (row.level >= minLevel) {
        if (!has) c.attacks.splice(oldListPosition(c.attacks as AttackEntry[], index), 0, copy(attack) as Draft<AttackEntry>);
      } else c.attacks = c.attacks.filter((a) => a.id !== attack.id || a.origin === 'homebrew' || !!a.custom);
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
    const planned = c.progression.find((r) => r.level === d.level)?.sneakDice ?? sneakDiceForRogueLevel(d.classes.rogue ?? 0);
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
    if (!c.mount) refuse('There is no mount on the sheet.');
    const next = hp == null ? c.mount.maxHp : clamp(wholeNumber(hp), 0, 99);
    if (next === c.mount.hp) return;
    c.mount.hp = next;
    return `${c.mount.name}: ${next}/${c.mount.maxHp} HP.`;
  });

  // --- the level plan as data (Character.progression) ------------------------------------------

  /** Adds a level to the plan or replaces the row of that level. Hit dice are the totals at that level. */
  const setPlanRow = defineCommand<PlanRowArgs>('setPlanRow', 'edit', (c, a) => {
    const lv = clamp(wholeNumber(a.level, 1), 1, 20);
    const old = c.progression.find((r) => r.level === lv);
    const row: RoadmapLevel = {
      level: lv,
      classLabel: a.classLabel.trim() || old?.classLabel || `Level ${lv}`,
      classes: old ? { ...old.classes } : { sorcerer: 0, fighter: 0, rogue: 0 },
      hp: Math.max(1, wholeNumber(a.hp, old?.hp ?? 1)),
      hitDice: { d6: Math.max(0, a.hitDice.d6 ?? 0), d8: Math.max(0, a.hitDice.d8 ?? 0), d10: Math.max(0, a.hitDice.d10 ?? 0) },
      sneakDice: Math.max(0, wholeNumber(a.sneakDice ?? old?.sneakDice ?? 0, 0)),
      dex: old?.dex ?? c.abilities.DEX,
      expertiseUpgrade: old?.expertiseUpgrade ?? false,
      description: a.description ?? old?.description ?? '',
    };
    const at = c.progression.findIndex((r) => r.level === lv);
    if (at >= 0) c.progression[at] = row as Draft<RoadmapLevel>;
    else {
      c.progression.push(row as Draft<RoadmapLevel>);
      c.progression.sort((x, y) => x.level - y.level);
    }
    return `${at >= 0 ? 'Changed' : 'Planned'} level ${lv}: ${row.classLabel}.`;
  });

  /** Takes one level out of the plan. */
  const removePlanRow = defineCommand<{ level: number }>('removePlanRow', 'edit', (c, { level }) => {
    const at = c.progression.findIndex((r) => r.level === level);
    if (at < 0) refuse(`Level ${level} is not in the plan.`);
    c.progression.splice(at, 1);
    return `Level ${level} taken out of the plan.`;
  });

  /** Empties the level plan (the character keeps his level and everything he has). */
  const clearPlan = defineCommand<void>('clearPlan', 'edit', (c) => {
    if (!c.progression.length) return;
    const n = c.progression.length;
    c.progression = [];
    return `Level plan cleared (${n} level${n === 1 ? '' : 's'}).`;
  });

  return { setPlanRow, removePlanRow, clearPlan, applyLevel, setAbilityScore, setFightingStyle, setSneakDice, setSkillRank, setToolRank, setSaveProficiency, setTranceTools, setBodyWeight, setMountHp };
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
