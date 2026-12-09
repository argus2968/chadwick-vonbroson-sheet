/**
 * Homebrew Pack Importer/Exporter (Zod v4 validated) AND
 * Genuine DMG 2014 (pp. 274–278) Monster CR Calculator (`estimateMonsterCr`).
 */
import { z } from 'zod';
import type {
  AbilityKey,
  CreatureSize,
  DamageType,
  Effect,
  MonsterStatblock,
  StatblockActionInput,
} from '@chadwick/core';
import { STANDARD_CR_LADDER, xpForCr } from '../encounter/balancer';
import { formatCompendiumSummary, formatCrLabel } from '../search/summary';
import {
  normalizeClassTags,
  normalizeRarity,
  slugifyCompendiumId,
} from '../types';
import type {
  CompendiumEntry,
  CompendiumItem,
  CompendiumPackBundle,
  CompendiumRule,
  CompendiumSpell,
  CompendiumSubclass,
} from '../types';

export const HOMEBREW_PACK_FORMAT = 'chadwick.homebrew' as const;
export const HOMEBREW_PACK_SCHEMA_VERSION = 1 as const;

// -----------------------------------------------------------------------------
// DMG 2014 p. 274 Monster Statistics by Challenge Rating Table
// -----------------------------------------------------------------------------

interface DmgCrRow {
  cr: number;
  profBonus: number;
  ac: number;
  hpMin: number;
  hpMax: number;
  attackBonus: number;
  dprMin: number;
  dprMax: number;
  saveDc: number;
}

export const DMG_MONSTER_CR_TABLE: readonly DmgCrRow[] = [
  { cr: 0, profBonus: 2, ac: 13, hpMin: 1, hpMax: 6, attackBonus: 3, dprMin: 0, dprMax: 1, saveDc: 13 },
  { cr: 0.125, profBonus: 2, ac: 13, hpMin: 7, hpMax: 35, attackBonus: 3, dprMin: 2, dprMax: 3, saveDc: 13 },
  { cr: 0.25, profBonus: 2, ac: 13, hpMin: 36, hpMax: 49, attackBonus: 3, dprMin: 4, dprMax: 5, saveDc: 13 },
  { cr: 0.5, profBonus: 2, ac: 13, hpMin: 50, hpMax: 70, attackBonus: 3, dprMin: 6, dprMax: 8, saveDc: 13 },
  { cr: 1, profBonus: 2, ac: 13, hpMin: 71, hpMax: 85, attackBonus: 3, dprMin: 9, dprMax: 14, saveDc: 13 },
  { cr: 2, profBonus: 2, ac: 13, hpMin: 86, hpMax: 100, attackBonus: 3, dprMin: 15, dprMax: 20, saveDc: 13 },
  { cr: 3, profBonus: 2, ac: 13, hpMin: 101, hpMax: 115, attackBonus: 4, dprMin: 21, dprMax: 26, saveDc: 13 },
  { cr: 4, profBonus: 2, ac: 14, hpMin: 116, hpMax: 130, attackBonus: 5, dprMin: 27, dprMax: 32, saveDc: 14 },
  { cr: 5, profBonus: 3, ac: 15, hpMin: 131, hpMax: 145, attackBonus: 6, dprMin: 33, dprMax: 38, saveDc: 15 },
  { cr: 6, profBonus: 3, ac: 15, hpMin: 146, hpMax: 160, attackBonus: 6, dprMin: 39, dprMax: 44, saveDc: 15 },
  { cr: 7, profBonus: 3, ac: 15, hpMin: 161, hpMax: 175, attackBonus: 6, dprMin: 45, dprMax: 50, saveDc: 15 },
  { cr: 8, profBonus: 3, ac: 16, hpMin: 176, hpMax: 190, attackBonus: 7, dprMin: 51, dprMax: 56, saveDc: 16 },
  { cr: 9, profBonus: 4, ac: 16, hpMin: 191, hpMax: 205, attackBonus: 7, dprMin: 57, dprMax: 62, saveDc: 16 },
  { cr: 10, profBonus: 4, ac: 17, hpMin: 206, hpMax: 220, attackBonus: 7, dprMin: 63, dprMax: 68, saveDc: 16 },
  { cr: 11, profBonus: 4, ac: 17, hpMin: 221, hpMax: 235, attackBonus: 8, dprMin: 69, dprMax: 74, saveDc: 17 },
  { cr: 12, profBonus: 4, ac: 17, hpMin: 236, hpMax: 250, attackBonus: 8, dprMin: 75, dprMax: 80, saveDc: 17 },
  { cr: 13, profBonus: 5, ac: 18, hpMin: 251, hpMax: 265, attackBonus: 8, dprMin: 81, dprMax: 86, saveDc: 18 },
  { cr: 14, profBonus: 5, ac: 18, hpMin: 266, hpMax: 280, attackBonus: 8, dprMin: 87, dprMax: 92, saveDc: 18 },
  { cr: 15, profBonus: 5, ac: 18, hpMin: 281, hpMax: 295, attackBonus: 8, dprMin: 93, dprMax: 98, saveDc: 18 },
  { cr: 16, profBonus: 5, ac: 18, hpMin: 296, hpMax: 310, attackBonus: 9, dprMin: 99, dprMax: 104, saveDc: 18 },
  { cr: 17, profBonus: 6, ac: 19, hpMin: 311, hpMax: 325, attackBonus: 10, dprMin: 105, dprMax: 110, saveDc: 19 },
  { cr: 18, profBonus: 6, ac: 19, hpMin: 326, hpMax: 340, attackBonus: 10, dprMin: 111, dprMax: 116, saveDc: 19 },
  { cr: 19, profBonus: 6, ac: 19, hpMin: 341, hpMax: 355, attackBonus: 10, dprMin: 117, dprMax: 122, saveDc: 19 },
  { cr: 20, profBonus: 6, ac: 19, hpMin: 356, hpMax: 400, attackBonus: 10, dprMin: 123, dprMax: 140, saveDc: 19 },
  { cr: 21, profBonus: 7, ac: 19, hpMin: 401, hpMax: 445, attackBonus: 11, dprMin: 141, dprMax: 158, saveDc: 20 },
  { cr: 22, profBonus: 7, ac: 19, hpMin: 446, hpMax: 490, attackBonus: 11, dprMin: 159, dprMax: 176, saveDc: 20 },
  { cr: 23, profBonus: 7, ac: 19, hpMin: 491, hpMax: 535, attackBonus: 11, dprMin: 177, dprMax: 194, saveDc: 20 },
  { cr: 24, profBonus: 7, ac: 19, hpMin: 536, hpMax: 580, attackBonus: 12, dprMin: 195, dprMax: 212, saveDc: 21 },
  { cr: 25, profBonus: 8, ac: 19, hpMin: 581, hpMax: 625, attackBonus: 12, dprMin: 213, dprMax: 230, saveDc: 21 },
  { cr: 26, profBonus: 8, ac: 19, hpMin: 626, hpMax: 670, attackBonus: 12, dprMin: 231, dprMax: 248, saveDc: 21 },
  { cr: 27, profBonus: 8, ac: 19, hpMin: 671, hpMax: 715, attackBonus: 13, dprMin: 249, dprMax: 266, saveDc: 22 },
  { cr: 28, profBonus: 8, ac: 19, hpMin: 716, hpMax: 760, attackBonus: 13, dprMin: 267, dprMax: 284, saveDc: 22 },
  { cr: 29, profBonus: 9, ac: 19, hpMin: 761, hpMax: 805, attackBonus: 13, dprMin: 285, dprMax: 302, saveDc: 22 },
  { cr: 30, profBonus: 9, ac: 19, hpMin: 806, hpMax: 850, attackBonus: 14, dprMin: 303, dprMax: 320, saveDc: 23 },
] as const;

export interface MonsterCrEstimate {
  cr: number;
  crLabel: string;
  xp: number;
  proficiencyBonus: number;
  defensiveCr: number;
  offensiveCr: number;
  effectiveHp: number;
  effectiveAc: number;
  averageDpr: number;
  attackBonus: number | null;
  saveDc: number | null;
  breakdown: string[];
}

/** Computes the exact mathematical expected value of a 5e dice formula (e.g. `2d6 + 4`, `18d6`, `3d8-1`, `12`). */
export function averageDiceFormula(formula: string): number {
  const cleaned = formula.replace(/\s+/g, '');
  if (!cleaned) return 0;
  let total = 0;
  const tokenRe = /([+-]?)(?:(\d+)d(\d+)|(\d+))/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleaned)) !== null) {
    const sign = match[1] === '-' ? -1 : 1;
    if (match[2] !== undefined && match[3] !== undefined) {
      const count = Number.parseInt(match[2], 10);
      const sides = Number.parseInt(match[3], 10);
      total += sign * count * ((sides + 1) / 2);
    } else if (match[4] !== undefined) {
      total += sign * Number.parseInt(match[4], 10);
    }
  }
  return Math.max(0, total);
}

function actionDamageAvg(action: StatblockActionInput): number {
  if (!action.damage || action.damage.length === 0) return 0;
  let sum = 0;
  for (const dmg of action.damage) {
    sum += averageDiceFormula(dmg.formula);
  }
  // Per DMG p. 278: area/breath save effects assume 2 targets
  const desc = (action.description ?? '').toLowerCase();
  const isArea = action.kind === 'save' && /(cone|line|sphere|radius|cube|each creature|within \d+ feet)/i.test(desc);
  return isArea ? sum * 2 : sum;
}

function extractActionToHit(action: StatblockActionInput): number | null {
  if (typeof action.toHit === 'number') return action.toHit;
  if (action.toHit && typeof action.toHit === 'object' && typeof action.toHit.total === 'number') {
    return action.toHit.total;
  }
  return null;
}

function lookupHpRowIndex(effectiveHp: number): number {
  for (let i = 0; i < DMG_MONSTER_CR_TABLE.length; i++) {
    const row = DMG_MONSTER_CR_TABLE[i]!;
    if (effectiveHp <= row.hpMax) return i;
  }
  return DMG_MONSTER_CR_TABLE.length - 1;
}

function lookupDprRowIndex(dpr: number): number {
  for (let i = 0; i < DMG_MONSTER_CR_TABLE.length; i++) {
    const row = DMG_MONSTER_CR_TABLE[i]!;
    if (dpr <= row.dprMax) return i;
  }
  return DMG_MONSTER_CR_TABLE.length - 1;
}

function snapToStandardCr(rawCr: number): number {
  if (rawCr <= 0.0625) return 0;
  if (rawCr <= 0.1875) return 0.125;
  if (rawCr <= 0.375) return 0.25;
  if (rawCr <= 0.75) return 0.5;
  const rounded = Math.round(rawCr);
  return Math.max(1, Math.min(30, rounded));
}

/**
 * Estimates a 5e monster's Challenge Rating following DMG 2014 pp. 274–278:
 * - Effective HP adjusted for resistances, immunities, regeneration, & legendary resistance
 * - Defensive CR from Effective HP shifted by (Effective AC - Expected AC) / 2
 * - Average 3-round DPR (accounting for Multiattack, Recharge AoE, and Legendary Actions)
 * - Offensive CR from 3-round DPR shifted by (Attack Bonus or Save DC delta) / 2
 * - Final CR = average of Defensive & Offensive CR snapped to DMG CR ladder
 */
export function estimateMonsterCr(
  monster: Pick<
    MonsterStatblock,
    | 'hp'
    | 'ac'
    | 'damageResistances'
    | 'damageImmunities'
    | 'damageVulnerabilities'
    | 'traits'
    | 'actions'
    | 'bonusActions'
    | 'legendaryActions'
    | 'spellcasting'
  >,
): MonsterCrEstimate {
  const breakdown: string[] = [];
  const baseHp = Math.max(1, Math.round(monster.hp));
  const baseAc = Math.max(1, Math.round(monster.ac));

  // Initial HP tier estimate to select DMG p. 277 resistance/immunity multipliers
  const initialRow = DMG_MONSTER_CR_TABLE[lookupHpRowIndex(baseHp)]!;
  const initialCr = initialRow.cr;

  let hpMult = 1;
  const immCount = monster.damageImmunities?.length ?? 0;
  const resCount = monster.damageResistances?.length ?? 0;
  const vulnCount = monster.damageVulnerabilities?.length ?? 0;

  if (immCount >= 3 || monster.damageImmunities?.some((d) => d.type === 'all' || d.qualifier !== undefined)) {
    hpMult = initialCr <= 10 ? 2.0 : initialCr <= 16 ? 1.5 : 1.25;
    breakdown.push(`Damage immunities (${immCount}): ×${hpMult} effective HP`);
  } else if (resCount >= 3 || monster.damageResistances?.some((d) => d.type === 'all' || d.qualifier !== undefined)) {
    hpMult = initialCr <= 4 ? 2.0 : initialCr <= 10 ? 1.5 : initialCr <= 16 ? 1.25 : 1.0;
    if (hpMult > 1) breakdown.push(`Damage resistances (${resCount}): ×${hpMult} effective HP`);
  }

  if (vulnCount >= 2) {
    hpMult *= 0.75;
    breakdown.push(`Multiple vulnerabilities (${vulnCount}): ×0.75 effective HP`);
  }

  // Defensive trait bonuses (DMG p. 280–281)
  let traitHpBonus = 0;
  let traitAcBonus = 0;
  for (const trait of monster.traits ?? []) {
    const tName = trait.name.toLowerCase();
    const tText = trait.text.toLowerCase();
    if (tName.includes('legendary resistance')) {
      const usesMatch = /(\d+)\s*\/\s*day/i.exec(trait.name) ?? /(\d+)\s*\/\s*day/i.exec(trait.text);
      const uses = usesMatch ? Number.parseInt(usesMatch[1]!, 10) : 3;
      const perUse = initialCr <= 4 ? 10 : initialCr <= 10 ? 20 : 30;
      traitHpBonus += uses * perUse;
      breakdown.push(`Legendary Resistance (${uses}/day): +${uses * perUse} effective HP`);
    }
    if (tName.includes('regeneration')) {
      const regenMatch = /regains?\s+(\d+)\s+hit points/i.exec(tText);
      if (regenMatch) {
        const regen = Number.parseInt(regenMatch[1]!, 10);
        traitHpBonus += regen * 3;
        breakdown.push(`Regeneration (${regen}/rd): +${regen * 3} effective HP`);
      }
    }
    if (tName.includes('magic resistance')) {
      traitAcBonus += 2;
      breakdown.push('Magic Resistance: +2 effective AC');
    }
  }

  const effectiveHp = Math.max(1, Math.round(baseHp * hpMult + traitHpBonus));
  const effectiveAc = baseAc + traitAcBonus;

  const baseDefIdx = lookupHpRowIndex(effectiveHp);
  const baseDefRow = DMG_MONSTER_CR_TABLE[baseDefIdx]!;
  const acShift = Math.trunc((effectiveAc - baseDefRow.ac) / 2);
  const defIdx = Math.max(0, Math.min(DMG_MONSTER_CR_TABLE.length - 1, baseDefIdx + acShift));
  const defensiveCr = DMG_MONSTER_CR_TABLE[defIdx]!.cr;
  breakdown.push(
    `Defensive: Eff HP ${effectiveHp} (base CR ${formatCrLabel(baseDefRow.cr)}), Eff AC ${effectiveAc} vs ${baseDefRow.ac} (shift ${acShift >= 0 ? `+${acShift}` : acShift}) → Def CR ${formatCrLabel(defensiveCr)}`,
  );

  // Offensive DPR over 3 rounds
  const actions = monster.actions ?? [];
  const actionById = new Map<string, StatblockActionInput>();
  const actionByName = new Map<string, StatblockActionInput>();
  for (const a of actions) {
    actionById.set(a.id.toLowerCase(), a);
    actionByName.set(a.name.toLowerCase(), a);
  }

  let bestAtWillDpr = 0;
  let bestRechargeDpr = 0;
  let maxAttackBonus: number | null = null;
  let maxSaveDc: number | null = monster.spellcasting?.saveDc ?? null;
  if (monster.spellcasting?.attackBonus !== undefined) {
    maxAttackBonus = monster.spellcasting.attackBonus;
  }

  for (const action of actions) {
    const toHit = extractActionToHit(action);
    if (toHit !== null) {
      maxAttackBonus = maxAttackBonus === null ? toHit : Math.max(maxAttackBonus, toHit);
    }
    if (action.save?.dc !== undefined) {
      maxSaveDc = maxSaveDc === null ? action.save.dc : Math.max(maxSaveDc, action.save.dc);
    }

    if (action.kind === 'multiattack' && action.multiattack?.sequence.length) {
      let multiDpr = 0;
      for (const step of action.multiattack.sequence) {
        const sub = actionById.get(step.actionId.toLowerCase()) ?? actionByName.get(step.actionId.toLowerCase());
        if (sub) {
          multiDpr += actionDamageAvg(sub) * step.count;
        }
      }
      if (multiDpr > bestAtWillDpr) bestAtWillDpr = multiDpr;
    } else if (action.recharge) {
      const dmg = actionDamageAvg(action);
      if (dmg > bestRechargeDpr) bestRechargeDpr = dmg;
    } else {
      const dmg = actionDamageAvg(action);
      if (dmg > bestAtWillDpr) bestAtWillDpr = dmg;
    }
  }

  // Bonus action damage (if any)
  let bonusDpr = 0;
  for (const ba of monster.bonusActions ?? []) {
    const dmg = actionDamageAvg(ba);
    if (dmg > bonusDpr) bonusDpr = dmg;
    const toHit = extractActionToHit(ba);
    if (toHit !== null) maxAttackBonus = maxAttackBonus === null ? toHit : Math.max(maxAttackBonus, toHit);
    if (ba.save?.dc !== undefined) maxSaveDc = maxSaveDc === null ? ba.save.dc : Math.max(maxSaveDc, ba.save.dc);
  }

  // Legendary Actions per-round DPR (optimal damage per cost ratio within perRound budget)
  let legendaryDpr = 0;
  if (monster.legendaryActions && monster.legendaryActions.perRound > 0) {
    let bestPerCost = 0;
    for (const la of monster.legendaryActions.actions) {
      const cost = Math.max(1, la.legendaryCost ?? 1);
      let dmg = actionDamageAvg(la);
      // If legendary action references a standard action (e.g. "Tail Attack"), infer its damage
      if (dmg === 0) {
        const ref = actions.find((a) => la.name.toLowerCase().includes(a.name.toLowerCase()) && a.kind !== 'multiattack');
        if (ref) dmg = actionDamageAvg(ref);
      }
      if (la.save?.dc !== undefined) maxSaveDc = maxSaveDc === null ? la.save.dc : Math.max(maxSaveDc, la.save.dc);
      const perCost = dmg / cost;
      if (perCost > bestPerCost && cost <= monster.legendaryActions.perRound) {
        bestPerCost = perCost;
      }
    }
    legendaryDpr = bestPerCost * monster.legendaryActions.perRound;
  }

  // 3-round average: round 1 uses recharge if stronger than at-will, rounds 2 & 3 use at-will
  const round1 = Math.max(bestAtWillDpr, bestRechargeDpr) + bonusDpr + legendaryDpr;
  const round2And3 = bestAtWillDpr + bonusDpr + legendaryDpr;
  const averageDpr = Math.round(((round1 + round2And3 * 2) / 3) * 10) / 10;

  const baseOffIdx = lookupDprRowIndex(averageDpr);
  const baseOffRow = DMG_MONSTER_CR_TABLE[baseOffIdx]!;

  // Offensive shift: prefer attack bonus unless pure save-based (or save DC shift is higher)
  let offShift = 0;
  let shiftNote = 'no attack/DC shift';
  if (maxAttackBonus !== null && (bestRechargeDpr <= bestAtWillDpr || maxSaveDc === null)) {
    offShift = Math.trunc((maxAttackBonus - baseOffRow.attackBonus) / 2);
    shiftNote = `Atk +${maxAttackBonus} vs +${baseOffRow.attackBonus} (shift ${offShift >= 0 ? `+${offShift}` : offShift})`;
  } else if (maxSaveDc !== null) {
    offShift = Math.trunc((maxSaveDc - baseOffRow.saveDc) / 2);
    shiftNote = `DC ${maxSaveDc} vs ${baseOffRow.saveDc} (shift ${offShift >= 0 ? `+${offShift}` : offShift})`;
  }

  const offIdx = Math.max(0, Math.min(DMG_MONSTER_CR_TABLE.length - 1, baseOffIdx + offShift));
  const offensiveCr = DMG_MONSTER_CR_TABLE[offIdx]!.cr;
  breakdown.push(
    `Offensive: 3-rd avg DPR ${averageDpr} (base CR ${formatCrLabel(baseOffRow.cr)}), ${shiftNote} → Off CR ${formatCrLabel(offensiveCr)}`,
  );

  // Average Defensive CR and Offensive CR
  const finalCr = snapToStandardCr((defensiveCr + offensiveCr) / 2);
  const finalIdx = STANDARD_CR_LADDER.indexOf(finalCr);
  const finalRow = DMG_MONSTER_CR_TABLE[finalIdx >= 0 ? finalIdx : 0]!;
  const xp = xpForCr(finalCr);

  breakdown.push(
    `Final CR: avg(${formatCrLabel(defensiveCr)}, ${formatCrLabel(offensiveCr)}) → CR ${formatCrLabel(finalCr)} (${xp.toLocaleString('en-US')} XP, PB +${finalRow.profBonus})`,
  );

  return {
    cr: finalCr,
    crLabel: formatCrLabel(finalCr),
    xp,
    proficiencyBonus: finalRow.profBonus,
    defensiveCr,
    offensiveCr,
    effectiveHp,
    effectiveAc,
    averageDpr,
    attackBonus: maxAttackBonus,
    saveDc: maxSaveDc,
    breakdown,
  };
}

// -----------------------------------------------------------------------------
// Versioned Homebrew Pack Schema + Importer / Exporter
// -----------------------------------------------------------------------------

const abilityScoresSchema = z.object({
  STR: z.number().int().min(1).max(30),
  DEX: z.number().int().min(1).max(30),
  CON: z.number().int().min(1).max(30),
  INT: z.number().int().min(1).max(30),
  WIS: z.number().int().min(1).max(30),
  CHA: z.number().int().min(1).max(30),
});

const homebrewMonsterSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    size: z.enum(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']).default('medium'),
    creatureType: z.string().min(1),
    subtype: z.string().optional(),
    alignment: z.string().optional(),
    source: z.string().optional(),
    cr: z.number().min(0).max(30).optional(),
    xp: z.number().min(0).optional(),
    ac: z.number().int().min(1).max(40),
    acNote: z.string().optional(),
    hp: z.number().int().min(1),
    hitDice: z.string().optional(),
    speed: z
      .object({
        walk: z.number().min(0),
        fly: z.number().min(0).optional(),
        swim: z.number().min(0).optional(),
        climb: z.number().min(0).optional(),
        burrow: z.number().min(0).optional(),
        hover: z.boolean().optional(),
      })
      .default({ walk: 30 }),
    abilities: abilityScoresSchema,
  })
  .passthrough();

const homebrewSpellSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    level: z.number().int().min(0).max(9),
    school: z.string().min(1),
    castingTime: z.string().min(1),
    range: z.string().min(1),
    components: z.array(z.string()).default(['V', 'S']),
    material: z.string().optional(),
    duration: z.string().min(1),
    concentration: z.boolean().default(false),
    ritual: z.boolean().default(false),
    classes: z.array(z.string()).default([]),
    description: z.string().min(1),
    higherLevel: z.string().optional(),
    source: z.string().optional(),
  })
  .passthrough();

const homebrewItemSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    category: z.string().min(1).default('wondrous'),
    rarity: z.string().min(1).default('uncommon'),
    attunement: z.union([z.boolean(), z.string()]).optional(),
    costGp: z.number().min(0).optional(),
    weight: z.number().min(0).optional(),
    description: z.string().min(1),
    source: z.string().optional(),
  })
  .passthrough();

const homebrewSubclassSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    className: z.string().min(1),
    classId: z.string().min(1).optional(),
    brief: z.string().min(1),
    features: z.array(z.object({ level: z.number().int().min(1).max(20), name: z.string(), summary: z.string() })).optional(),
    source: z.string().optional(),
  })
  .passthrough();

const homebrewRuleSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    category: z.string().optional(),
    description: z.string().min(1),
    source: z.string().optional(),
  })
  .passthrough();

export const homebrewPackFileSchema = z.object({
  format: z.literal(HOMEBREW_PACK_FORMAT),
  schemaVersion: z.literal(HOMEBREW_PACK_SCHEMA_VERSION),
  packId: z.string().min(1),
  name: z.string().min(1),
  version: z.string().optional(),
  author: z.string().optional(),
  description: z.string().optional(),
  exportedAt: z.number().finite().optional(),
  entries: z.object({
    monsters: z.array(homebrewMonsterSchema).optional(),
    spells: z.array(homebrewSpellSchema).optional(),
    items: z.array(homebrewItemSchema).optional(),
    subclasses: z.array(homebrewSubclassSchema).optional(),
    rules: z.array(homebrewRuleSchema).optional(),
  }),
});

export interface HomebrewPackFile {
  format: typeof HOMEBREW_PACK_FORMAT;
  schemaVersion: typeof HOMEBREW_PACK_SCHEMA_VERSION;
  packId: string;
  name: string;
  version?: string;
  author?: string;
  description?: string;
  exportedAt: number;
  entries: {
    monsters?: MonsterStatblock[];
    spells?: CompendiumSpell[];
    items?: CompendiumItem[];
    subclasses?: CompendiumSubclass[];
    rules?: CompendiumRule[];
  };
}

const SIZE_ALIAS_MAP: Readonly<Record<string, CreatureSize>> = {
  t: 'tiny',
  tiny: 'tiny',
  s: 'small',
  small: 'small',
  m: 'medium',
  med: 'medium',
  medium: 'medium',
  l: 'large',
  lg: 'large',
  large: 'large',
  h: 'huge',
  huge: 'huge',
  g: 'gargantuan',
  garg: 'gargantuan',
  gargantuan: 'gargantuan',
};

function normalizeMonsterSize(rawSize: unknown): unknown {
  if (rawSize === undefined) return undefined;
  if (typeof rawSize !== 'string') return rawSize;
  const mapped = SIZE_ALIAS_MAP[rawSize.trim().toLowerCase()];
  return mapped ?? rawSize;
}

function parseRechargeSpec(rawRecharge: unknown): { min: number; max: number; ready: boolean } | undefined {
  if (!rawRecharge) return undefined;
  if (typeof rawRecharge === 'object' && 'min' in rawRecharge && 'max' in rawRecharge) {
    const rec = rawRecharge as { min: number; max: number; ready?: boolean };
    return { min: rec.min, max: rec.max, ready: rec.ready ?? true };
  }
  if (typeof rawRecharge === 'string') {
    const m = /(\d+)(?:\s*[-–]\s*(\d+))?/.exec(rawRecharge.trim());
    if (m) {
      const min = Number.parseInt(m[1]!, 10);
      const max = m[2] ? Number.parseInt(m[2], 10) : 6;
      return { min, max, ready: true };
    }
  }
  if (typeof rawRecharge === 'number' && Number.isFinite(rawRecharge)) {
    return { min: Math.trunc(rawRecharge), max: 6, ready: true };
  }
  return undefined;
}

function normalizeHomebrewMonsterAction(rawAct: unknown): unknown {
  if (!rawAct || typeof rawAct !== 'object' || Array.isArray(rawAct)) return rawAct;
  const act = rawAct as Record<string, unknown>;
  const name = typeof act.name === 'string' && act.name.trim() ? act.name.trim() : 'Action';
  const id = typeof act.id === 'string' && act.id.trim() ? act.id.trim() : slugifyCompendiumId(name, 'action');

  const damage = Array.isArray(act.damage)
    ? act.damage
    : typeof act.damage === 'string' && act.damage.trim()
      ? [
          {
            formula: act.damage.trim(),
            damageType: (typeof act.damageType === 'string' && act.damageType.trim()
              ? act.damageType.trim().toLowerCase()
              : 'bludgeoning') as DamageType,
          },
        ]
      : undefined;

  const save =
    act.save && typeof act.save === 'object'
      ? act.save
      : typeof act.saveDc === 'number'
        ? {
            ability: (typeof act.saveAbility === 'string' ? act.saveAbility.trim().toUpperCase() : 'DEX') as AbilityKey,
            dc: act.saveDc,
            halfOnSuccess: typeof act.halfOnSuccess === 'boolean' ? act.halfOnSuccess : true,
          }
        : undefined;

  const recharge = parseRechargeSpec(act.recharge);

  const kind: StatblockActionInput['kind'] =
    typeof act.kind === 'string'
      ? (act.kind as StatblockActionInput['kind'])
      : /^multiattack$/i.test(name)
        ? 'multiattack'
        : save
          ? 'save'
          : act.toHit !== undefined
            ? 'melee'
            : 'utility';

  const out: Record<string, unknown> = {
    ...act,
    id,
    name,
    kind,
  };
  if (damage !== undefined) out.damage = damage;
  if (save !== undefined) out.save = save;
  if (recharge !== undefined) out.recharge = recharge;
  return out;
}

function normalizeHomebrewMonsterInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const rec = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...rec };

  if (rec.size !== undefined) {
    out.size = normalizeMonsterSize(rec.size);
  }
  if (out.creatureType === undefined && typeof rec.type === 'string' && rec.type.trim()) {
    out.creatureType = rec.type.trim();
  }
  if (out.hitDice === undefined && typeof rec.hpFormula === 'string' && rec.hpFormula.trim()) {
    out.hitDice = rec.hpFormula.trim();
  }
  if (Array.isArray(rec.actions)) {
    out.actions = rec.actions.map(normalizeHomebrewMonsterAction);
  }
  if (out.legendaryActions === undefined && typeof rec.legendaryActionsPerRound === 'number') {
    out.legendaryActions = { perRound: rec.legendaryActionsPerRound, actions: [] };
  }
  return out;
}

function normalizeHomebrewItemInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const rec = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...rec };
  if (out.category === undefined && typeof rec.kind === 'string' && rec.kind.trim()) {
    out.category = rec.kind.trim();
  }
  if (Array.isArray(rec.effects)) {
    out.effects = rec.effects.map((eff) => {
      if (!eff || typeof eff !== 'object' || Array.isArray(eff)) return eff;
      const e = eff as Record<string, unknown>;
      if (e.type === undefined && typeof e.kind === 'string') {
        const { kind, ...rest } = e;
        return { type: kind, ...rest } as unknown as Effect;
      }
      return eff;
    });
  }
  return out;
}

function normalizeHomebrewPackEnvelope(
  raw: unknown,
  opts?: { campaignId?: string | null; packId?: string; packName?: string },
): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const rec = raw as Record<string, unknown>;

  const hasEntriesObj = Boolean(rec.entries && typeof rec.entries === 'object' && !Array.isArray(rec.entries));
  const hasTopLevelBuckets =
    Array.isArray(rec.monsters) ||
    Array.isArray(rec.spells) ||
    Array.isArray(rec.items) ||
    Array.isArray(rec.subclasses) ||
    Array.isArray(rec.rules);

  if (!hasEntriesObj && !hasTopLevelBuckets) {
    return raw;
  }

  const rawEntries = hasEntriesObj
    ? (rec.entries as Record<string, unknown>)
    : {
        ...(Array.isArray(rec.monsters) ? { monsters: rec.monsters } : {}),
        ...(Array.isArray(rec.spells) ? { spells: rec.spells } : {}),
        ...(Array.isArray(rec.items) ? { items: rec.items } : {}),
        ...(Array.isArray(rec.subclasses) ? { subclasses: rec.subclasses } : {}),
        ...(Array.isArray(rec.rules) ? { rules: rec.rules } : {}),
      };

  const resolvedName =
    (typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : undefined) ??
    (typeof rec.packName === 'string' && rec.packName.trim() ? rec.packName.trim() : undefined) ??
    (opts?.packName && opts.packName.trim() ? opts.packName.trim() : undefined) ??
    (opts?.packId && opts.packId.trim() ? opts.packId.trim() : undefined) ??
    'Homebrew Pack';

  const resolvedPackId =
    (typeof rec.packId === 'string' && rec.packId.trim() ? rec.packId.trim() : undefined) ??
    (opts?.packId && opts.packId.trim() ? opts.packId.trim() : undefined) ??
    slugifyCompendiumId(resolvedName, 'homebrew');

  return {
    ...rec,
    format: rec.format === undefined ? HOMEBREW_PACK_FORMAT : rec.format,
    schemaVersion: rec.schemaVersion === undefined ? HOMEBREW_PACK_SCHEMA_VERSION : rec.schemaVersion,
    packId: resolvedPackId,
    name: resolvedName,
    entries: {
      ...rawEntries,
      ...(Array.isArray(rawEntries.monsters)
        ? { monsters: rawEntries.monsters.map(normalizeHomebrewMonsterInput) }
        : {}),
      ...(Array.isArray(rawEntries.items)
        ? { items: rawEntries.items.map(normalizeHomebrewItemInput) }
        : {}),
    },
  };
}

export type HomebrewImportResult =
  | { ok: true; bundle: CompendiumPackBundle; importedCount: number; skippedCount: number; warnings: string[] }
  | { ok: false; error: string; issues: string[] };

/**
 * Validates and imports a versioned Homebrew JSON pack (object or JSON string) into a `CompendiumPackBundle`.
 * Automatically estimates CR via `estimateMonsterCr` if a custom monster omits `cr`.
 */
export function importHomebrewPack(
  rawInput: unknown,
  opts?: { campaignId?: string | null; packId?: string; packName?: string },
): HomebrewImportResult {
  let parsedJson: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsedJson = JSON.parse(rawInput);
    } catch (err) {
      return {
        ok: false,
        error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
        issues: ['Input is not valid JSON'],
      };
    }
  }

  const normalizedInput = normalizeHomebrewPackEnvelope(parsedJson, opts);
  const parsed = homebrewPackFileSchema.safeParse(normalizedInput);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
    return {
      ok: false,
      error: `Invalid Homebrew pack schema (${issues.length} issue${issues.length === 1 ? '' : 's'})`,
      issues,
    };
  }

  const file = parsed.data;
  const packId = opts?.packId ?? file.packId;
  const defaultSource = file.name || 'Homebrew';
  const warnings: string[] = [];
  const entries: CompendiumEntry[] = [];

  for (const mRaw of file.entries.monsters ?? []) {
    const id = mRaw.id ?? slugifyCompendiumId(mRaw.name, 'monster');
    const source = mRaw.source ?? defaultSource;
    const candidate = mRaw as unknown as MonsterStatblock;
    let cr = mRaw.cr;
    if (cr === undefined) {
      const est = estimateMonsterCr(candidate);
      cr = est.cr;
      warnings.push(`Monster "${mRaw.name}" omitted CR; estimated CR ${est.crLabel} via DMG 2014 calculator.`);
    }
    const xp = mRaw.xp ?? xpForCr(cr);
    const data: MonsterStatblock = {
      ...candidate,
      id,
      source,
      cr,
      xp,
    };
    const searchParts = [
      data.name,
      data.size,
      data.creatureType,
      data.subtype ?? '',
      ...(data.traits ?? []).map((t) => `${t.name} ${t.text}`),
      ...(data.actions ?? []).map((a) => `${a.name} ${a.description ?? ''}`),
    ];
    const summary = formatCompendiumSummary({
      kind: 'monster',
      name: data.name,
      source,
      cr,
      creatureType: data.creatureType,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id,
      kind: 'monster',
      packId,
      name: data.name,
      source,
      sourceTier: 0,
      canonicalSlug: slugifyCompendiumId(data.name, 'monster'),
      summary,
      cr,
      creatureType: data.creatureType.toLowerCase(),
      searchText: searchParts.filter(Boolean).join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const sRaw of file.entries.spells ?? []) {
    const id = sRaw.id ?? slugifyCompendiumId(sRaw.name, 'spell');
    const source = sRaw.source ?? defaultSource;
    const school = sRaw.school.toLowerCase();
    const classTags = normalizeClassTags(sRaw.classes);
    const data: CompendiumSpell = {
      ...(sRaw as unknown as CompendiumSpell),
      id,
      school,
      source,
      classes: sRaw.classes,
    };
    const summary = formatCompendiumSummary({
      kind: 'spell',
      name: data.name,
      source,
      spellLevel: data.level,
      school,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id,
      kind: 'spell',
      packId,
      name: data.name,
      source,
      sourceTier: 0,
      canonicalSlug: slugifyCompendiumId(data.name, 'spell'),
      summary,
      spellLevel: data.level,
      school,
      classTags,
      searchText: [data.name, school, ...data.classes, data.description, data.higherLevel ?? ''].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const iRaw of file.entries.items ?? []) {
    const id = iRaw.id ?? slugifyCompendiumId(iRaw.name, 'item');
    const source = iRaw.source ?? defaultSource;
    const rarity = normalizeRarity(iRaw.rarity) ?? 'mundane';
    const data: CompendiumItem = {
      ...(iRaw as unknown as CompendiumItem),
      id,
      rarity,
      source,
    };
    const summary = formatCompendiumSummary({
      kind: 'item',
      name: data.name,
      source,
      rarity,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id,
      kind: 'item',
      packId,
      name: data.name,
      source,
      sourceTier: 0,
      canonicalSlug: slugifyCompendiumId(data.name, 'item'),
      summary,
      rarity,
      searchText: [data.name, data.category, rarity, data.description].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const subRaw of file.entries.subclasses ?? []) {
    const id = subRaw.id ?? slugifyCompendiumId(`${subRaw.className}-${subRaw.name}`, 'subclass');
    const source = subRaw.source ?? defaultSource;
    const classId = subRaw.classId ?? slugifyCompendiumId(subRaw.className, 'class');
    const data: CompendiumSubclass = {
      ...(subRaw as unknown as CompendiumSubclass),
      id,
      classId,
      source,
    };
    const summary = formatCompendiumSummary({
      kind: 'subclass',
      name: data.name,
      source,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id,
      kind: 'subclass',
      packId,
      name: data.name,
      source,
      sourceTier: 0,
      canonicalSlug: slugifyCompendiumId(`${data.className}-${data.name}`, 'subclass'),
      summary,
      classTags: normalizeClassTags([data.className, classId]),
      searchText: [data.name, data.className, data.brief, ...(data.features ?? []).map((f) => `${f.name} ${f.summary}`)].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const rRaw of file.entries.rules ?? []) {
    const id = rRaw.id ?? slugifyCompendiumId(rRaw.name, 'rule');
    const source = rRaw.source ?? defaultSource;
    const data: CompendiumRule = {
      ...(rRaw as unknown as CompendiumRule),
      id,
      source,
    };
    const summary = formatCompendiumSummary({
      kind: 'rule',
      name: data.name,
      source,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id,
      kind: 'rule',
      packId,
      name: data.name,
      source,
      sourceTier: 0,
      canonicalSlug: slugifyCompendiumId(data.name, 'rule'),
      summary,
      searchText: [data.name, data.category ?? '', data.description].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  return {
    ok: true,
    importedCount: entries.length,
    skippedCount: 0,
    warnings,
    bundle: {
      pack: {
        id: packId,
        name: file.name,
        sourceFormat: 'homebrew',
        campaignId: opts?.campaignId ?? null,
        version: file.version ?? '1.0.0',
        entryCount: entries.length,
        importedAt: Date.now(),
      },
      entries,
    },
  };
}

/**
 * Exports a `CompendiumPackBundle` to the portable versioned `HomebrewPackFile` format.
 */
export function exportHomebrewPack(
  bundle: CompendiumPackBundle,
  meta?: { author?: string; description?: string; exportedAt?: number },
): HomebrewPackFile {
  const monsters: MonsterStatblock[] = [];
  const spells: CompendiumSpell[] = [];
  const items: CompendiumItem[] = [];
  const subclasses: CompendiumSubclass[] = [];
  const rules: CompendiumRule[] = [];

  for (const entry of bundle.entries) {
    switch (entry.kind) {
      case 'monster':
        monsters.push(entry.data as unknown as MonsterStatblock);
        break;
      case 'spell':
        spells.push(entry.data as unknown as CompendiumSpell);
        break;
      case 'item':
        items.push(entry.data as unknown as CompendiumItem);
        break;
      case 'subclass':
        subclasses.push(entry.data as unknown as CompendiumSubclass);
        break;
      case 'rule':
        rules.push(entry.data as unknown as CompendiumRule);
        break;
      default:
        break;
    }
  }

  return {
    format: HOMEBREW_PACK_FORMAT,
    schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
    packId: bundle.pack.id,
    name: bundle.pack.name,
    ...(bundle.pack.version ? { version: bundle.pack.version } : {}),
    ...(meta?.author ? { author: meta.author } : {}),
    ...(meta?.description ? { description: meta.description } : {}),
    exportedAt: meta?.exportedAt ?? Date.now(),
    entries: {
      ...(monsters.length > 0 ? { monsters } : {}),
      ...(spells.length > 0 ? { spells } : {}),
      ...(items.length > 0 ? { items } : {}),
      ...(subclasses.length > 0 ? { subclasses } : {}),
      ...(rules.length > 0 ? { rules } : {}),
    },
  };
}
