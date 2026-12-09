/**
 * Exact 5e DMG 2014 (pp. 82–83) Encounter CR / XP Difficulty Balancer & Group Suggester.
 * Pure ES2023 TypeScript.
 */
import type { CompendiumEntry } from '../types';
import { formatCrLabel } from '../search/summary';

export type EncounterDifficulty = 'trivial' | 'easy' | 'medium' | 'hard' | 'deadly';
export type TargetEncounterDifficulty = 'easy' | 'medium' | 'hard' | 'deadly';

export interface XpThresholds {
  easy: number;
  medium: number;
  hard: number;
  deadly: number;
}

/** Exact DMG 2014 p. 82 XP Thresholds by Character Level (Levels 1–20). */
export const DMG_XP_THRESHOLDS_BY_LEVEL: Readonly<Record<number, XpThresholds>> = {
  1: { easy: 25, medium: 50, hard: 75, deadly: 100 },
  2: { easy: 50, medium: 100, hard: 150, deadly: 200 },
  3: { easy: 75, medium: 150, hard: 225, deadly: 400 },
  4: { easy: 125, medium: 250, hard: 375, deadly: 500 },
  5: { easy: 250, medium: 500, hard: 750, deadly: 1100 },
  6: { easy: 300, medium: 600, hard: 900, deadly: 1400 },
  7: { easy: 350, medium: 750, hard: 1100, deadly: 1700 },
  8: { easy: 450, medium: 900, hard: 1400, deadly: 2100 },
  9: { easy: 550, medium: 1100, hard: 1600, deadly: 2400 },
  10: { easy: 600, medium: 1200, hard: 1900, deadly: 2800 },
  11: { easy: 800, medium: 1600, hard: 2400, deadly: 3600 },
  12: { easy: 1000, medium: 2000, hard: 3000, deadly: 4500 },
  13: { easy: 1100, medium: 2200, hard: 3400, deadly: 5100 },
  14: { easy: 1250, medium: 2500, hard: 3800, deadly: 5700 },
  15: { easy: 1400, medium: 2800, hard: 4300, deadly: 6400 },
  16: { easy: 1600, medium: 3200, hard: 4800, deadly: 7200 },
  17: { easy: 2000, medium: 3900, hard: 5900, deadly: 8800 },
  18: { easy: 2100, medium: 4200, hard: 6300, deadly: 9500 },
  19: { easy: 2400, medium: 4900, hard: 7300, deadly: 10900 },
  20: { easy: 2800, medium: 5700, hard: 8500, deadly: 12700 },
} as const;

/** Exact DMG 2014 p. 82 / MM p. 9 XP by Challenge Rating. */
export const CR_TO_XP: Readonly<Record<string, number>> = {
  '0': 10,
  '0.125': 25,
  '0.25': 50,
  '0.5': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
} as const;

export const STANDARD_CR_LADDER: readonly number[] = [
  0, 0.125, 0.25, 0.5,
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24, 25, 26, 27, 28, 29, 30,
] as const;

/** DMG 2014 p. 82–83 Encounter Multiplier Ladder (including <3 and >=6 party shifts). */
const MULTIPLIER_LADDER = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5] as const;

export function xpForCr(cr: number): number {
  if (!Number.isFinite(cr) || cr <= 0) return 10;
  const direct = CR_TO_XP[String(cr)];
  if (direct !== undefined) return direct;
  // Snap to nearest standard CR
  let nearest = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const step of STANDARD_CR_LADDER) {
    const dist = Math.abs(step - cr);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = step;
    }
  }
  return CR_TO_XP[String(nearest)] ?? 10;
}

export function partyXpThresholds(partyLevels: readonly number[]): XpThresholds {
  const totals: XpThresholds = { easy: 0, medium: 0, hard: 0, deadly: 0 };
  for (const rawLv of partyLevels) {
    const lv = Math.max(1, Math.min(20, Math.round(rawLv)));
    const row = DMG_XP_THRESHOLDS_BY_LEVEL[lv];
    if (!row) continue;
    totals.easy += row.easy;
    totals.medium += row.medium;
    totals.hard += row.hard;
    totals.deadly += row.deadly;
  }
  return totals;
}

/**
 * Exact DMG 2014 p. 82–83 multiplier with Party Size adjustment:
 * - Party size < 3 shifts one step UP on the multiplier ladder.
 * - Party size >= 6 shifts one step DOWN on the multiplier ladder.
 */
export function encounterMultiplier(monsterCount: number, partySize: number): number {
  if (monsterCount <= 0) return 1;
  let idx: number;
  if (monsterCount === 1) idx = 1; // x1
  else if (monsterCount === 2) idx = 2; // x1.5
  else if (monsterCount <= 6) idx = 3; // x2
  else if (monsterCount <= 10) idx = 4; // x2.5
  else if (monsterCount <= 14) idx = 5; // x3
  else idx = 6; // x4

  if (partySize > 0 && partySize < 3) {
    idx = Math.min(MULTIPLIER_LADDER.length - 1, idx + 1);
  } else if (partySize >= 6) {
    idx = Math.max(0, idx - 1);
  }

  return MULTIPLIER_LADDER[idx] ?? 1;
}

export interface EncounterMonsterInput {
  id?: string;
  name?: string;
  cr: number;
  xp?: number;
  count?: number;
}

export interface EncounterEvaluation {
  partySize: number;
  partyLevels: number[];
  thresholds: XpThresholds;
  monsterCount: number;
  rawXp: number;
  multiplier: number;
  adjustedXp: number;
  difficulty: EncounterDifficulty;
  xpPerHero: number;
}

/**
 * Evaluates an encounter's DMG 2014 difficulty against a live party.
 */
export function evaluateEncounterDifficulty(
  partyLevels: readonly number[],
  monsters: readonly EncounterMonsterInput[],
): EncounterEvaluation {
  const cleanLevels = partyLevels
    .filter((lv) => Number.isFinite(lv) && lv >= 1)
    .map((lv) => Math.max(1, Math.min(20, Math.round(lv))));
  const partySize = cleanLevels.length;
  const thresholds = partyXpThresholds(cleanLevels);

  let monsterCount = 0;
  let rawXp = 0;
  for (const m of monsters) {
    const count = Math.max(0, Math.floor(m.count ?? 1));
    if (count === 0) continue;
    monsterCount += count;
    const eachXp = m.xp !== undefined && Number.isFinite(m.xp) && m.xp >= 0 ? m.xp : xpForCr(m.cr);
    rawXp += eachXp * count;
  }

  const multiplier = encounterMultiplier(monsterCount, partySize);
  const adjustedXp = Math.round(rawXp * multiplier);

  let difficulty: EncounterDifficulty = 'trivial';
  if (partySize > 0 && monsterCount > 0) {
    if (adjustedXp >= thresholds.deadly) difficulty = 'deadly';
    else if (adjustedXp >= thresholds.hard) difficulty = 'hard';
    else if (adjustedXp >= thresholds.medium) difficulty = 'medium';
    else if (adjustedXp >= thresholds.easy) difficulty = 'easy';
    else difficulty = 'trivial';
  }

  return {
    partySize,
    partyLevels: cleanLevels,
    thresholds,
    monsterCount,
    rawXp,
    multiplier,
    adjustedXp,
    difficulty,
    xpPerHero: partySize > 0 ? Math.floor(rawXp / partySize) : 0,
  };
}

export interface SuggestEncounterOptions {
  partyLevels: readonly number[];
  targetDifficulty?: TargetEncounterDifficulty;
  candidates: readonly CompendiumEntry[];
  creatureType?: string;
  theme?: string;
  crMin?: number;
  crMax?: number;
  maxSuggestions?: number;
}

export interface EncounterSuggestion {
  label: string;
  archetype: 'solo-boss' | 'boss-and-minions' | 'skirmish-pack';
  monsters: Array<{ id: string; packId: string; name: string; cr: number; crLabel: string; count: number; xp: number }>;
  evaluation: EncounterEvaluation;
}

function targetXpRange(thresholds: XpThresholds, target: TargetEncounterDifficulty): { ideal: number; min: number; max: number } {
  switch (target) {
    case 'easy':
      return {
        ideal: Math.round((thresholds.easy + thresholds.medium) / 2),
        min: thresholds.easy,
        max: thresholds.medium,
      };
    case 'medium':
      return {
        ideal: Math.round((thresholds.medium + thresholds.hard) / 2),
        min: thresholds.medium,
        max: thresholds.hard,
      };
    case 'hard':
      return {
        ideal: Math.round((thresholds.hard + thresholds.deadly) / 2),
        min: thresholds.hard,
        max: thresholds.deadly,
      };
    case 'deadly':
      return {
        ideal: Math.round(thresholds.deadly * 1.15),
        min: thresholds.deadly,
        max: Math.round(thresholds.deadly * 1.65),
      };
  }
}

/**
 * Generates balanced 5e encounter groups from compendium monster candidates
 * (Solo Boss, Boss + Minions, and Skirmish Pack archetypes).
 */
export function suggestBalancedEncounters(opts: SuggestEncounterOptions): EncounterSuggestion[] {
  const cleanLevels = opts.partyLevels.filter((lv) => Number.isFinite(lv) && lv >= 1);
  if (cleanLevels.length === 0) return [];

  const target = opts.targetDifficulty ?? 'medium';
  const maxSuggestions = Math.max(1, Math.min(10, opts.maxSuggestions ?? 3));
  const thresholds = partyXpThresholds(cleanLevels);
  const { ideal, min, max } = targetXpRange(thresholds, target);

  const typeFilter = opts.creatureType?.trim().toLowerCase();
  const themeTokens = (opts.theme ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  // Filter valid monster candidates
  const pool = opts.candidates
    .filter((e) => {
      if (e.kind !== 'monster') return false;
      const cr = e.cr ?? 0;
      if (opts.crMin !== undefined && cr < opts.crMin) return false;
      if (opts.crMax !== undefined && cr > opts.crMax) return false;
      if (typeFilter && !(e.creatureType ?? '').toLowerCase().includes(typeFilter)) return false;
      if (themeTokens.length > 0) {
        const hay = `${e.name} ${e.creatureType ?? ''} ${e.summary} ${e.searchText}`.toLowerCase();
        if (!themeTokens.some((tok) => hay.includes(tok))) return false;
      }
      return true;
    })
    .map((e) => {
      const cr = e.cr ?? 0;
      const dataXp = typeof e.data.xp === 'number' && Number.isFinite(e.data.xp) ? e.data.xp : xpForCr(cr);
      return { entry: e, cr, xp: dataXp };
    })
    .sort((a, b) => a.xp - b.xp || a.entry.name.localeCompare(b.entry.name));

  if (pool.length === 0) return [];

  interface ScoredSuggestion {
    suggestion: EncounterSuggestion;
    distance: number;
    exactBand: boolean;
  }

  const proposals: ScoredSuggestion[] = [];
  const seenKeys = new Set<string>();

  const register = (
    archetype: EncounterSuggestion['archetype'],
    label: string,
    picks: Array<{ item: (typeof pool)[number]; count: number }>,
  ): void => {
    const key = picks
      .map((p) => `${p.item.entry.id}x${p.count}`)
      .sort()
      .join('+');
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const evaluation = evaluateEncounterDifficulty(
      cleanLevels,
      picks.map((p) => ({ cr: p.item.cr, xp: p.item.xp, count: p.count })),
    );
    const exactBand = evaluation.difficulty === target;
    const distance = Math.abs(evaluation.adjustedXp - ideal) / Math.max(1, ideal);

    proposals.push({
      distance,
      exactBand,
      suggestion: {
        label,
        archetype,
        monsters: picks.map((p) => ({
          id: p.item.entry.id,
          packId: p.item.entry.packId,
          name: p.item.entry.name,
          cr: p.item.cr,
          crLabel: formatCrLabel(p.item.cr),
          count: p.count,
          xp: p.item.xp,
        })),
        evaluation,
      },
    });
  };

  // 1. Solo Boss (1 monster closest to ideal adjusted XP)
  let bestSolo: (typeof pool)[number] | undefined;
  let bestSoloDiff = Number.POSITIVE_INFINITY;
  const soloMult = encounterMultiplier(1, cleanLevels.length);
  for (const item of pool) {
    const adj = item.xp * soloMult;
    const diff = Math.abs(adj - ideal);
    if (diff < bestSoloDiff) {
      bestSoloDiff = diff;
      bestSolo = item;
    }
  }
  if (bestSolo) {
    register('solo-boss', `Solo Boss: ${bestSolo.entry.name}`, [{ item: bestSolo, count: 1 }]);
  }

  // 2. Skirmish Pack (2–6 of the same monster)
  let bestPack: { item: (typeof pool)[number]; count: number; diff: number } | undefined;
  for (const item of pool) {
    for (const count of [2, 3, 4, 5, 6]) {
      const adj = item.xp * count * encounterMultiplier(count, cleanLevels.length);
      if (adj < min * 0.5 || adj > max * 1.5) continue;
      const diff = Math.abs(adj - ideal);
      if (!bestPack || diff < bestPack.diff) {
        bestPack = { item, count, diff };
      }
    }
  }
  if (bestPack) {
    register('skirmish-pack', `Skirmish Pack: ${bestPack.count}× ${bestPack.item.entry.name}`, [
      { item: bestPack.item, count: bestPack.count },
    ]);
  }

  // 3. Boss + Minions (1 stronger monster + 2–4 weaker monsters)
  const bosses = pool.filter((m) => m.xp >= ideal * 0.15 && m.xp <= ideal * 0.85).slice(-12);
  const minions = pool.filter((m) => m.xp <= ideal * 0.35).slice(0, 20);
  let bestCombo: { boss: (typeof pool)[number]; minion: (typeof pool)[number]; minionCount: number; diff: number } | undefined;
  for (const boss of bosses) {
    for (const minion of minions) {
      if (minion.entry.id === boss.entry.id || minion.xp >= boss.xp) continue;
      for (const minionCount of [2, 3, 4]) {
        const totalMonsters = 1 + minionCount;
        const adj = (boss.xp + minion.xp * minionCount) * encounterMultiplier(totalMonsters, cleanLevels.length);
        const diff = Math.abs(adj - ideal);
        if (!bestCombo || diff < bestCombo.diff) {
          bestCombo = { boss, minion, minionCount, diff };
        }
      }
    }
  }
  if (bestCombo) {
    register(
      'boss-and-minions',
      `${bestCombo.boss.entry.name} + ${bestCombo.minionCount}× ${bestCombo.minion.entry.name}`,
      [
        { item: bestCombo.boss, count: 1 },
        { item: bestCombo.minion, count: bestCombo.minionCount },
      ],
    );
  }

  proposals.sort((a, b) => Number(b.exactBand) - Number(a.exactBand) || a.distance - b.distance);
  return proposals.slice(0, maxSuggestions).map((p) => p.suggestion);
}
