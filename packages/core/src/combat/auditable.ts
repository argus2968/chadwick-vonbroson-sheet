/**
 * Auditable Value provenance, general 5e dice formula parser/roller, and exact closed-form hit-% odds.
 * 100% pure ES2023 TypeScript.
 */
import { rollDie, signed } from '../character/engine/dice';
import type { Part, Rng, Total } from '../character/engine/types';
import type { AbilityKey, Character } from '../character/model/types';
import type { TipEntry } from '../ui-meta/tooltips/source';

export type AuditableSourceKind = Part['sourceKind'] | 'statblock' | 'effect';

export interface AuditablePart {
  label: string;
  value: number;
  sourceId?: string;
  sourceKind?: AuditableSourceKind;
  /** Tooltip key resolved by `makeCampaignTermSource` / `lookupTerm` (supports hyphen & colon keys). */
  tooltipId?: string;
}

export interface AuditableValue {
  total: number;
  parts: AuditablePart[];
  sourceId?: string;
  tooltipId?: string;
  formula?: string;
}

export interface AuditableMeta {
  sourceId?: string;
  tooltipId?: string;
  formula?: string;
}

/** Builds an AuditableValue whose `total` is always guaranteed equal to the sum of `parts`. */
export function makeAuditableValue(parts: readonly AuditablePart[], meta?: AuditableMeta): AuditableValue {
  const cleanParts: AuditablePart[] = parts.map((p) => ({
    label: p.label,
    value: p.value,
    ...(p.sourceId !== undefined ? { sourceId: p.sourceId } : {}),
    ...(p.sourceKind !== undefined ? { sourceKind: p.sourceKind } : {}),
    ...(p.tooltipId !== undefined ? { tooltipId: p.tooltipId } : {}),
  }));
  const total = cleanParts.reduce((sum, p) => sum + p.value, 0);
  return {
    total,
    parts: cleanParts,
    ...(meta?.sourceId !== undefined ? { sourceId: meta.sourceId } : {}),
    ...(meta?.tooltipId !== undefined ? { tooltipId: meta.tooltipId } : {}),
    ...(meta?.formula !== undefined ? { formula: meta.formula } : {}),
  };
}

const ABILITY_LABEL_REGEX = /\b(STR|DEX|CON|INT|WIS|CHA)\b/i;

function resolvePartTooltipId(part: Part, character?: Character): string | undefined {
  if (part.sourceId && character) {
    if (part.sourceKind === 'item') {
      const item = character.items.find((i) => i.id === part.sourceId);
      if (item?.ck) return item.ck;
      return `item-${part.sourceId}`;
    }
    if (part.sourceKind === 'feature') {
      const feat = character.features.find((f) => f.id === part.sourceId);
      if (feat?.ck) return feat.ck;
      return `feature-${part.sourceId}`;
    }
    if (part.sourceKind === 'spell') {
      const sp = character.spells.find((s) => s.id === part.sourceId);
      if (sp?.ck) return sp.ck;
      return `spell-${part.sourceId}`;
    }
  }
  if (part.sourceId && (part.sourceKind === 'item' || part.sourceKind === 'feature' || part.sourceKind === 'spell')) {
    return `${part.sourceKind}-${part.sourceId}`;
  }

  switch (part.key) {
    case 'ability': {
      const m = ABILITY_LABEL_REGEX.exec(part.label);
      if (m) return `ab-${m[1]!.toUpperCase() as AbilityKey}`;
      return undefined;
    }
    case 'proficiency':
      return 'prof-bonus';
    case 'cover':
      return 'cover-rules';
    case 'advantage':
    case 'disadvantage':
      return 'adv-modes';
    case 'concentration':
      return 'concentration';
    case 'shield-spell':
      return 'shield-spell';
    default:
      return undefined;
  }
}

/** Converts an engine `Total` into an `AuditableValue`, optionally excluding keys (e.g. `['cover']`). */
export function auditableFromTotal(
  total: Total,
  character?: Character,
  opts?: AuditableMeta & { excludeKeys?: readonly string[] },
): AuditableValue {
  const excluded = opts?.excludeKeys ? new Set(opts.excludeKeys) : null;
  const parts: AuditablePart[] = [];
  for (const p of total.parts) {
    if (excluded && p.key && excluded.has(p.key)) continue;
    const tooltipId = resolvePartTooltipId(p, character);
    parts.push({
      label: p.label,
      value: p.value,
      ...(p.sourceId !== undefined ? { sourceId: p.sourceId } : {}),
      ...(p.sourceKind !== undefined ? { sourceKind: p.sourceKind } : {}),
      ...(tooltipId !== undefined ? { tooltipId } : {}),
    });
  }
  return makeAuditableValue(parts, opts);
}

/** Formats an `AuditableValue` as a `TipEntry` ready for M4's 4-deep lockable CK3 `TooltipHost`. */
export function auditableToTipEntry(
  av: AuditableValue,
  meta: {
    title: string;
    tag: string;
    style: 'score' | 'modifier';
    body?: string;
    note?: string;
    lines?: string[];
  },
): TipEntry {
  const parts = av.parts.map((p) => ({
    label: p.label,
    value: p.value,
    ...(p.tooltipId ? { term: p.tooltipId } : {}),
  }));
  const lines = [...(meta.lines ?? [])];
  if (av.formula && !lines.some((l) => l.includes(av.formula!))) {
    lines.unshift(`Formula: ${av.formula}`);
  }
  return {
    title: meta.title,
    tag: meta.tag,
    body: meta.body ?? '',
    ...(meta.note ? { note: meta.note } : {}),
    parts,
    total: meta.style === 'modifier' ? signed(av.total) : String(av.total),
    plainFirst: meta.style === 'score',
    ...(lines.length > 0 ? { lines } : {}),
  };
}

// -----------------------------------------------------------------------------
// General 5e Dice Formula Parser & Roller (handles flat ints, bare d20, multi-term)
// -----------------------------------------------------------------------------

export interface ParsedDiceTerm {
  sign: 1 | -1;
  count: number;
  sides: number;
}

export interface ParsedDiceFormula {
  dice: ParsedDiceTerm[];
  flat: number;
  normalized: string;
}

export interface DiceRollOutcome {
  formula: string;
  total: number;
  rolls: number[];
  flat: number;
  breakdown: Array<{ count: number; sides: number; sign: 1 | -1; rolls: number[]; subtotal: number }>;
}

/**
 * Parses arbitrary 5e dice expressions: `"5"`, `"1"`, `"d20"`, `"2d6 + 1d4 + 3"`, `"1d8-1"`, `"2d8 − 2"`.
 * Unlike the legacy `parseDamageFormula`, flat numbers like `"1"` or `"5"` stay flat constants instead of falling back to `1d8`.
 */
export function parseDiceFormula(rawFormula: string): ParsedDiceFormula {
  const cleaned = rawFormula.replace(/[−–—]/g, '-').replace(/\s+/g, '');
  if (!cleaned) return { dice: [], flat: 0, normalized: '0' };

  const dice: ParsedDiceTerm[] = [];
  let flat = 0;
  const tokenRe = /([+-]?)(\d*d\d+|\d+)/gi;
  let matchedAny = false;

  for (const m of cleaned.matchAll(tokenRe)) {
    matchedAny = true;
    const sign: 1 | -1 = m[1] === '-' ? -1 : 1;
    const body = m[2]!.toLowerCase();
    const dIdx = body.indexOf('d');
    if (dIdx >= 0) {
      const countStr = body.slice(0, dIdx);
      const sidesStr = body.slice(dIdx + 1);
      const count = Math.max(0, Math.min(100, countStr === '' ? 1 : Number(countStr) || 0));
      const sides = Math.max(1, Math.min(1000, Number(sidesStr) || 1));
      if (count > 0) dice.push({ sign, count, sides });
    } else {
      const val = Number(body);
      if (Number.isFinite(val)) flat += sign * val;
    }
  }

  if (!matchedAny) return { dice: [], flat: 0, normalized: '0' };

  const parts: string[] = [];
  for (const t of dice) {
    const prefix = parts.length === 0 ? (t.sign < 0 ? '-' : '') : t.sign < 0 ? ' - ' : ' + ';
    parts.push(`${prefix}${t.count}d${t.sides}`);
  }
  if (flat !== 0 || parts.length === 0) {
    const prefix = parts.length === 0 ? (flat < 0 ? '-' : '') : flat < 0 ? ' - ' : ' + ';
    parts.push(`${prefix}${Math.abs(flat)}`);
  }

  return { dice, flat, normalized: parts.join('') };
}

/** Rolls a parsed or raw dice formula deterministically via `rng`. Supports critical dice doubling & crunchy crits (max base dice + rolled extra dice). */
export function rollDiceFormula(
  formula: string,
  rng: Rng,
  opts?: { doubleDice?: boolean; crunchyCrit?: boolean; floorAtZero?: boolean },
): DiceRollOutcome {
  const parsed = parseDiceFormula(formula);
  const allRolls: number[] = [];
  const breakdown: DiceRollOutcome['breakdown'] = [];
  let sum = parsed.flat;

  for (const term of parsed.dice) {
    const effectiveCount = opts?.doubleDice && !opts?.crunchyCrit ? term.count * 2 : term.count;
    const rolled: number[] = [];
    for (let i = 0; i < effectiveCount; i++) {
      const r = rollDie(rng, term.sides);
      rolled.push(r);
      allRolls.push(r);
    }
    let subtotal = rolled.reduce((a, b) => a + b, 0);
    if (opts?.doubleDice && opts?.crunchyCrit) {
      // Crunchy Crits house rule: full max of normal dice + rolled dice
      subtotal += term.count * term.sides;
    }
    const signedSubtotal = term.sign * subtotal;
    sum += signedSubtotal;
    breakdown.push({
      count: opts?.doubleDice ? term.count * 2 : term.count,
      sides: term.sides,
      sign: term.sign,
      rolls: rolled,
      subtotal: signedSubtotal,
    });
  }

  const total = opts?.floorAtZero ? Math.max(0, sum) : sum;
  return {
    formula: parsed.normalized,
    total,
    rolls: allRolls,
    flat: parsed.flat,
    breakdown,
  };
}

/** Returns exact mathematical average of a dice formula. */
export function averageDiceFormula(formula: string): number {
  const parsed = parseDiceFormula(formula);
  let avg = parsed.flat;
  for (const t of parsed.dice) {
    avg += t.sign * t.count * ((t.sides + 1) / 2);
  }
  return avg;
}

// -----------------------------------------------------------------------------
// Generic Combatant d20 Roller
// -----------------------------------------------------------------------------

export type D20Mode = 'normal' | 'advantage' | 'disadvantage' | 'elven-accuracy';

export interface CombatantD20Roll {
  mode: D20Mode;
  rolls: number[];
  kept: number;
  bonus: number;
  total: number;
  isNat20: boolean;
  isNat1: boolean;
  isCrit: boolean;
}

export function rollCombatantD20(
  bonus: number,
  mode: D20Mode,
  rng: Rng,
  opts?: { critOn?: number },
): CombatantD20Roll {
  const diceCount = mode === 'elven-accuracy' ? 3 : mode === 'normal' ? 1 : 2;
  const rolls: number[] = [];
  for (let i = 0; i < diceCount; i++) {
    rolls.push(rollDie(rng, 20));
  }
  const kept =
    mode === 'disadvantage'
      ? Math.min(...rolls)
      : Math.max(...rolls);
  const critFace = Math.max(2, Math.min(20, Math.floor(opts?.critOn ?? 20)));
  return {
    mode,
    rolls,
    kept,
    bonus,
    total: kept + bonus,
    isNat20: kept === 20,
    isNat1: kept === 1,
    isCrit: kept >= critFace,
  };
}

// -----------------------------------------------------------------------------
// Exact Closed-Form 5e Hit-% & Crit-% Estimator (`estimateHitOdds`)
// -----------------------------------------------------------------------------

export type HitOddsCover = 'none' | 'half' | 'three-quarters' | 'total';

export interface ExtraDieSpec {
  count: number;
  sides: number;
  sign?: 1 | -1;
}

export interface HitOddsParams {
  toHitBonus: number;
  targetAc: number;
  cover?: HitOddsCover;
  mode?: D20Mode;
  /** Minimum natural d20 face that crits (and auto-hits per 2014 Sage Advice). Default 20. */
  critOn?: number;
  /** True for melee hits within 5 ft against Paralyzed or Unconscious targets (PHB p. 291-292). */
  autoCritOnHit?: boolean;
  /** Optional additive/subtractive dice (e.g. Bless `[{ count: 1, sides: 4, sign: 1 }]`, Bane `[{ count: 1, sides: 4, sign: -1 }]`). */
  extraDice?: readonly ExtraDieSpec[];
}

export interface HitOddsResult {
  hitChance: number;
  critChance: number;
  missChance: number;
  hitPercent: number;
  critPercent: number;
  neededRoll: number | null;
  effectiveAc: number | null;
  coverBonus: 0 | 2 | 5 | null;
  mode: D20Mode;
  blockedByTotalCover: boolean;
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function applyRollModeProb(p: number, mode: D20Mode): number {
  switch (mode) {
    case 'normal':
      return p;
    case 'advantage':
      return 1 - (1 - p) * (1 - p);
    case 'disadvantage':
      return p * p;
    case 'elven-accuracy':
      return 1 - (1 - p) * (1 - p) * (1 - p);
  }
}

/** Exact discrete probability distribution over sums of `extraDice` (Bless/Bane/Bardic Inspiration). */
function convolveExtraDice(extraDice: readonly ExtraDieSpec[]): Map<number, number> {
  let dist = new Map<number, number>([[0, 1]]);
  for (const spec of extraDice) {
    const count = Math.max(0, Math.min(20, Math.floor(spec.count)));
    const sides = Math.max(1, Math.min(100, Math.floor(spec.sides)));
    const sign: 1 | -1 = spec.sign === -1 ? -1 : 1;
    const faceProb = 1 / sides;
    for (let d = 0; d < count; d++) {
      const next = new Map<number, number>();
      for (const [sum, prob] of dist) {
        for (let face = 1; face <= sides; face++) {
          const val = sum + sign * face;
          next.set(val, (next.get(val) ?? 0) + prob * faceProb);
        }
      }
      dist = next;
    }
  }
  return dist;
}

/**
 * Computes exact closed-form 5e hit and crit probabilities (0..1 and 0..100%).
 * Enforces: Total Cover -> 0%/0%, Nat 20 (and expanded crit faces >= critOn) always hit, Nat 1 always misses,
 * Advantage/Disadvantage/Elven Accuracy, autoCritOnHit, and exact discrete convolution for extraDice (Bless/Bane).
 */
export function estimateHitOdds(params: HitOddsParams): HitOddsResult {
  const mode: D20Mode = params.mode ?? 'normal';
  const cover: HitOddsCover = params.cover ?? 'none';

  if (cover === 'total') {
    return {
      hitChance: 0,
      critChance: 0,
      missChance: 1,
      hitPercent: 0,
      critPercent: 0,
      neededRoll: null,
      effectiveAc: null,
      coverBonus: null,
      mode,
      blockedByTotalCover: true,
    };
  }

  const coverBonus: 0 | 2 | 5 = cover === 'half' ? 2 : cover === 'three-quarters' ? 5 : 0;
  const effectiveAc = params.targetAc + coverBonus;
  const critFace = Math.max(2, Math.min(20, Math.floor(params.critOn ?? 20)));
  const baseNeeded = Math.max(2, Math.min(critFace, effectiveAc - params.toHitBonus));

  const singleCrit = (21 - critFace) / 20;
  let rawCrit = applyRollModeProb(singleCrit, mode);
  let rawHit: number;

  if (params.extraDice && params.extraDice.length > 0) {
    const dist = convolveExtraDice(params.extraDice);
    let weightedHit = 0;
    for (const [delta, prob] of dist) {
      const needed = Math.max(2, Math.min(critFace, effectiveAc - params.toHitBonus - delta));
      const singleP = (21 - needed) / 20;
      weightedHit += prob * applyRollModeProb(singleP, mode);
    }
    rawHit = weightedHit;
  } else {
    const singleP = (21 - baseNeeded) / 20;
    rawHit = applyRollModeProb(singleP, mode);
  }

  if (params.autoCritOnHit) {
    rawCrit = rawHit;
  }

  const hitChance = round6(Math.max(0, Math.min(1, rawHit)));
  const critChance = round6(Math.max(0, Math.min(hitChance, rawCrit)));
  const missChance = round6(Math.max(0, Math.min(1, 1 - hitChance)));

  return {
    hitChance,
    critChance,
    missChance,
    hitPercent: round1(hitChance * 100),
    critPercent: round1(critChance * 100),
    neededRoll: baseNeeded,
    effectiveAc,
    coverBonus,
    mode,
    blockedByTotalCover: false,
  };
}
