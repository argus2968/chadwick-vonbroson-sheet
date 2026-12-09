/**
 * Zero-Token Deterministic 5etools JSON Pack Importer.
 *
 * Supports:
 * - `bestiary-*.json` (`monster`)
 * - `spells-*.json` (`spell`)
 * - `items.json` (`item`, `baseitem`)
 * - `class-*.json` (`class`, `subclass`)
 * - `races.json` (`race`)
 * - `feats.json` (`feat`)
 * - `backgrounds.json` (`background`)
 * - Combined multi-kind payloads
 * - Multi-hop `_copy` + `_mod` inheritance (`replaceTxt`, `appendArr`, `prependArr`,
 *   `removeArr`, `replaceArr`, `replaceOrAppendArr`, `insertArr`, `*` wildcard,
 *   `scalarAddProp`, `scalarAddHit`, `scalarAddDc`, `renameArr`) with cycle detection.
 * - Full `{@...}` inline tag parser producing clean readable text AND structured rules metadata.
 * - Strict per-entry Zod v4 validation (invalid records produce warnings and are skipped cleanly).
 */
import type {
  AbilityKey,
  CombatantActionDamage,
  CombatantTrait,
  ConditionId,
  CreatureSize,
  DamageQualifier,
  DamageTrait,
  DamageType,
  MonsterStatblock,
  SkillKey,
  StatblockActionInput,
} from '@chadwick/core';
import { xpForCr } from '../encounter/balancer';
import { formatCompendiumSummary } from '../search/summary';
import {
  compendiumEntrySchema,
  normalizeClassTags,
  normalizeRarity,
  slugifyCompendiumId,
} from '../types';
import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumEntry,
  CompendiumFeat,
  CompendiumItem,
  CompendiumKind,
  CompendiumPackBundle,
  CompendiumRace,
  CompendiumSpell,
  CompendiumSubclass,
} from '../types';

export interface FiveEToolsTagMetadata {
  attackTypes: string[];
  toHitBonuses: number[];
  damages: Array<{ dice: string; damageType?: DamageType }>;
  saveDcs: number[];
  conditions: string[];
  spells: string[];
  dice: string[];
  recharges: Array<{ min: number; max: number }>;
  creatures: string[];
  items: string[];
  skills: string[];
  actions: string[];
  statuses: string[];
  senses: string[];
}

export interface ParsedFiveEToolsText {
  text: string;
  metadata: FiveEToolsTagMetadata;
}

export interface ImportWarning {
  code: 'circular_copy' | 'missing_copy_target' | 'validation_failed' | 'unsupported_mod' | 'parse_warning';
  kind?: CompendiumKind;
  entryName?: string;
  message: string;
}

export interface FiveEToolsImportOptions {
  packId?: string;
  packName?: string;
  campaignId?: string | null;
  version?: string;
  /** Optional external entries to consult when resolving `_copy` bases across multiple files. */
  externalBases?: Partial<Record<'monster' | 'spell' | 'item' | 'class' | 'subclass' | 'race' | 'feat' | 'background', Record<string, unknown>[]>>;
}

export interface FiveEToolsImportResult {
  pack: CompendiumPackBundle;
  importedCount: number;
  skippedCount: number;
  countsByKind: Partial<Record<CompendiumKind, number>>;
  warnings: ImportWarning[];
  durationMs: number;
}

const VALID_DAMAGE_TYPES = new Set<DamageType>([
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
]);

const VALID_CONDITIONS = new Set<ConditionId>([
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'surprised',
  'unconscious',
]);

const DAMAGE_CODE_MAP: Readonly<Record<string, DamageType>> = {
  A: 'acid',
  B: 'bludgeoning',
  C: 'cold',
  F: 'fire',
  O: 'force',
  L: 'lightning',
  N: 'necrotic',
  P: 'piercing',
  I: 'poison',
  Y: 'psychic',
  R: 'radiant',
  S: 'slashing',
  T: 'thunder',
};

const SCHOOL_CODE_MAP: Readonly<Record<string, string>> = {
  A: 'abjuration',
  C: 'conjuration',
  D: 'divination',
  E: 'enchantment',
  V: 'evocation',
  I: 'illusion',
  N: 'necromancy',
  T: 'transmutation',
};

const SIZE_CODE_MAP: Readonly<Record<string, CreatureSize>> = {
  T: 'tiny',
  S: 'small',
  M: 'medium',
  L: 'large',
  H: 'huge',
  G: 'gargantuan',
  tiny: 'tiny',
  small: 'small',
  medium: 'medium',
  large: 'large',
  huge: 'huge',
  gargantuan: 'gargantuan',
};

const SKILL_NAME_MAP: Readonly<Record<string, SkillKey>> = {
  acrobatics: 'acrobatics',
  'animal handling': 'animal-handling',
  'animal-handling': 'animal-handling',
  arcana: 'arcana',
  athletics: 'athletics',
  deception: 'deception',
  history: 'history',
  insight: 'insight',
  intimidation: 'intimidation',
  investigation: 'investigation',
  medicine: 'medicine',
  nature: 'nature',
  perception: 'perception',
  performance: 'performance',
  persuasion: 'persuasion',
  religion: 'religion',
  'sleight of hand': 'sleight-of-hand',
  'sleight-of-hand': 'sleight-of-hand',
  stealth: 'stealth',
  survival: 'survival',
};

const ABILITY_MAP: Readonly<Record<string, AbilityKey>> = {
  str: 'STR',
  strength: 'STR',
  dex: 'DEX',
  dexterity: 'DEX',
  con: 'CON',
  constitution: 'CON',
  int: 'INT',
  intelligence: 'INT',
  wis: 'WIS',
  wisdom: 'WIS',
  cha: 'CHA',
  charisma: 'CHA',
};

function emptyMetadata(): FiveEToolsTagMetadata {
  return {
    attackTypes: [],
    toHitBonuses: [],
    damages: [],
    saveDcs: [],
    conditions: [],
    spells: [],
    dice: [],
    recharges: [],
    creatures: [],
    items: [],
    skills: [],
    actions: [],
    statuses: [],
    senses: [],
  };
}

function pushUnique<T>(arr: T[], val: T): void {
  if (!arr.includes(val)) arr.push(val);
}

function formatAtkTag(code: string): string {
  const parts = code
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const hasM = parts.some((p) => p.startsWith('m'));
  const hasR = parts.some((p) => p.startsWith('r'));
  const hasW = parts.some((p) => p.endsWith('w'));
  const hasS = parts.some((p) => p.endsWith('s'));
  const rangePart = hasM && hasR ? 'Melee or Ranged' : hasR ? 'Ranged' : 'Melee';
  const kindPart = hasW && hasS ? 'Weapon or Spell' : hasS ? 'Spell' : 'Weapon';
  return `${rangePart} ${kindPart} Attack:`;
}

/**
 * Parses a 5etools string containing `{@tag ...}` expressions (including nested tags)
 * into clean display text and structured rules metadata.
 */
export function parseFiveEToolsString(raw: string, meta?: FiveEToolsTagMetadata): ParsedFiveEToolsText {
  const metadata = meta ?? emptyMetadata();
  if (!raw || !raw.includes('{@')) {
    return { text: raw ?? '', metadata };
  }

  let current = raw;
  // Iteratively expand innermost `{@tag ...}` tokens (handles nested tags cleanly, max 8 passes)
  const innermostTagRe = /\{@([a-zA-Z]+)(?:\s+([^{}]*))?\}/g;
  for (let pass = 0; pass < 8 && current.includes('{@'); pass++) {
    let changed = false;
    current = current.replace(innermostTagRe, (fullMatch, rawTag: string, rawBody: string | undefined, offset: number, fullStr: string) => {
      changed = true;
      const tag = rawTag.toLowerCase();
      const body = (rawBody ?? '').trim();
      const pipeParts = body.split('|');
      const primary = (pipeParts[0] ?? '').trim();
      const display = (pipeParts[2] ?? '').trim();

      switch (tag) {
        case 'atk': {
          if (primary) pushUnique(metadata.attackTypes, primary.toLowerCase());
          return formatAtkTag(primary || 'mw');
        }
        case 'h':
          return 'Hit: ';
        case 'm':
          return 'Miss: ';
        case 'hit': {
          const num = Number.parseInt(primary, 10);
          if (Number.isFinite(num)) {
            metadata.toHitBonuses.push(num);
            return num >= 0 ? `+${num}` : String(num);
          }
          return primary.startsWith('+') || primary.startsWith('-') ? primary : `+${primary}`;
        }
        case 'hityourspellattack':
          return display || primary || 'your spell attack modifier';
        case 'dc': {
          const num = Number.parseInt(primary, 10);
          if (Number.isFinite(num)) {
            metadata.saveDcs.push(num);
            return `DC ${num}`;
          }
          return `DC ${primary}`;
        }
        case 'damage': {
          const formula = primary;
          // Peek at text immediately following the tag to capture damage type (e.g. `{@damage 2d6 + 4} fire damage`)
          const after = fullStr.slice(offset + fullMatch.length, offset + fullMatch.length + 40);
          const typeMatch = /^\s*\)?\s*(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/i.exec(after);
          const dmgType = typeMatch ? (typeMatch[1]!.toLowerCase() as DamageType) : undefined;
          if (formula) {
            metadata.damages.push({ dice: formula, ...(dmgType ? { damageType: dmgType } : {}) });
          }
          return display || formula;
        }
        case 'dice':
        case 'scaledice':
        case 'scaledamage': {
          const dice = display || primary;
          if (primary) metadata.dice.push(primary);
          return dice;
        }
        case 'recharge': {
          const min = primary ? Number.parseInt(primary, 10) : 6;
          const safeMin = Number.isFinite(min) ? Math.max(1, Math.min(6, min)) : 6;
          metadata.recharges.push({ min: safeMin, max: 6 });
          return safeMin >= 6 ? '(Recharge 6)' : `(Recharge ${safeMin}–6)`;
        }
        case 'condition': {
          if (primary) pushUnique(metadata.conditions, primary.toLowerCase());
          return display || primary;
        }
        case 'spell': {
          if (primary) pushUnique(metadata.spells, primary.toLowerCase());
          return display || primary;
        }
        case 'creature': {
          if (primary) pushUnique(metadata.creatures, primary.toLowerCase());
          return display || primary;
        }
        case 'item': {
          if (primary) pushUnique(metadata.items, primary.toLowerCase());
          return display || primary;
        }
        case 'skill': {
          if (primary) pushUnique(metadata.skills, primary.toLowerCase());
          return display || primary;
        }
        case 'action': {
          if (primary) pushUnique(metadata.actions, primary.toLowerCase());
          return display || primary;
        }
        case 'status': {
          if (primary) pushUnique(metadata.statuses, primary.toLowerCase());
          return display || primary;
        }
        case 'sense': {
          if (primary) pushUnique(metadata.senses, primary.toLowerCase());
          return display || primary;
        }
        case 'b':
        case 'bold':
        case 'i':
        case 'italic':
        case 's':
        case 'u':
        case 'code':
          return body;
        case 'chance': {
          const pct = Number.parseInt(primary, 10);
          return display || (Number.isFinite(pct) ? `${pct} percent` : primary);
        }
        case 'filter':
          return primary;
        default:
          return display || primary || body;
      }
    });
    if (!changed) break;
  }

  return {
    text: current.replace(/[ \t]{2,}/g, ' ').trim(),
    metadata,
  };
}

/**
 * Recursively flattens any 5etools `entries` structure (string, array, `{ type: 'entries' | 'list' | 'table' | 'quote' | 'inset' }`)
 * into clean text and accumulated structured tag metadata.
 */
export function parseFiveEToolsEntries(input: unknown, meta?: FiveEToolsTagMetadata): ParsedFiveEToolsText {
  const metadata = meta ?? emptyMetadata();
  const chunks: string[] = [];

  const visit = (node: unknown): void => {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      const parsed = parseFiveEToolsString(node, metadata);
      if (parsed.text) chunks.push(parsed.text);
      return;
    }
    if (typeof node === 'number' || typeof node === 'boolean') {
      chunks.push(String(node));
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (typeof obj.name === 'string' && obj.name.trim()) {
        const nameParsed = parseFiveEToolsString(obj.name, metadata);
        if (nameParsed.text) chunks.push(`${nameParsed.text}.`);
      }
      if (obj.entries !== undefined) {
        visit(obj.entries);
      }
      if (Array.isArray(obj.items)) {
        for (const item of obj.items) {
          if (typeof item === 'object' && item !== null && 'entry' in item) {
            const rec = item as Record<string, unknown>;
            if (typeof rec.name === 'string') chunks.push(`${parseFiveEToolsString(rec.name, metadata).text}:`);
            visit(rec.entry);
            visit(rec.entries);
          } else {
            visit(item);
          }
        }
      }
      if (Array.isArray(obj.rows)) {
        for (const row of obj.rows) {
          if (Array.isArray(row)) {
            const cells = row.map((c) => parseFiveEToolsEntries(c, metadata).text).filter(Boolean);
            if (cells.length > 0) chunks.push(cells.join(' | '));
          }
        }
      }
      if (typeof obj.entry === 'string') {
        visit(obj.entry);
      }
    }
  };

  visit(input);
  return {
    text: chunks.join(' ').replace(/\s+/g, ' ').trim(),
    metadata,
  };
}

// -----------------------------------------------------------------------------
// Multi-Hop `_copy` + `_mod` Resolution with Circular Detection
// -----------------------------------------------------------------------------

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function makeCopyKey(name: string, source?: string): string {
  return `${name.trim().toLowerCase()}|${(source ?? '').trim().toLowerCase()}`;
}

function applyReplaceTxtDeep(value: unknown, replacePattern: string, withText: string, flags?: string): unknown {
  let regex: RegExp;
  try {
    const cleanFlags = flags ? (flags.includes('g') ? flags : `${flags}g`) : 'g';
    regex = new RegExp(replacePattern, cleanFlags);
  } catch {
    const escaped = replacePattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    regex = new RegExp(escaped, 'g');
  }

  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') return node.replace(regex, withText);
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };
  return walk(value);
}

function extractItemName(item: unknown): string {
  if (typeof item === 'string') return item.toLowerCase();
  if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).name === 'string') {
    return ((item as Record<string, unknown>).name as string).toLowerCase();
  }
  return '';
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined) return [];
  return Array.isArray(val) ? val : [val];
}

function applySingleModOp(
  target: Record<string, unknown>,
  prop: string,
  op: Record<string, unknown>,
  warnings: ImportWarning[],
  entryName: string,
  kind: CompendiumKind,
): void {
  const mode = typeof op.mode === 'string' ? op.mode : '';

  // Wildcard `*` applies across all fields in target
  if (prop === '*') {
    if (mode === 'replaceTxt' && typeof op.replace === 'string' && typeof op.with === 'string') {
      for (const [k, v] of Object.entries(target)) {
        if (k === '_copy' || k === 'name' || k === 'source') continue;
        target[k] = applyReplaceTxtDeep(v, op.replace, op.with, typeof op.flags === 'string' ? op.flags : undefined);
      }
      return;
    }
    warnings.push({
      code: 'unsupported_mod',
      kind,
      entryName,
      message: `Unsupported wildcard _mod mode "${mode}" on "${entryName}"`,
    });
    return;
  }

  switch (mode) {
    case 'replaceTxt': {
      if (typeof op.replace === 'string' && typeof op.with === 'string' && target[prop] !== undefined) {
        target[prop] = applyReplaceTxtDeep(
          target[prop],
          op.replace,
          op.with,
          typeof op.flags === 'string' ? op.flags : undefined,
        );
      }
      return;
    }
    case 'appendArr': {
      const cur = Array.isArray(target[prop]) ? [...(target[prop] as unknown[])] : [];
      cur.push(...asArray(op.items).map(deepClone));
      target[prop] = cur;
      return;
    }
    case 'prependArr': {
      const cur = Array.isArray(target[prop]) ? [...(target[prop] as unknown[])] : [];
      target[prop] = [...asArray(op.items).map(deepClone), ...cur];
      return;
    }
    case 'insertArr': {
      const cur = Array.isArray(target[prop]) ? [...(target[prop] as unknown[])] : [];
      const rawIdx = typeof op.index === 'number' ? op.index : cur.length;
      const idx = rawIdx < 0 ? Math.max(0, cur.length + rawIdx + 1) : Math.min(cur.length, rawIdx);
      cur.splice(idx, 0, ...asArray(op.items).map(deepClone));
      target[prop] = cur;
      return;
    }
    case 'removeArr': {
      if (!Array.isArray(target[prop])) return;
      const namesToRemove = new Set(
        asArray(op.names ?? op.items).map((n) => extractItemName(n)).filter(Boolean),
      );
      target[prop] = (target[prop] as unknown[]).filter((item) => !namesToRemove.has(extractItemName(item)));
      return;
    }
    case 'replaceArr':
    case 'replaceOrAppendArr': {
      const cur = Array.isArray(target[prop]) ? [...(target[prop] as unknown[])] : [];
      const matchName =
        typeof op.replace === 'string'
          ? op.replace.toLowerCase()
          : op.replace && typeof op.replace === 'object' && typeof (op.replace as Record<string, unknown>).name === 'string'
            ? ((op.replace as Record<string, unknown>).name as string).toLowerCase()
            : '';
      const replacementItems = asArray(op.items).map(deepClone);
      const idx = matchName ? cur.findIndex((item) => extractItemName(item) === matchName) : -1;
      if (idx >= 0) {
        cur.splice(idx, 1, ...replacementItems);
      } else if (mode === 'replaceOrAppendArr') {
        cur.push(...replacementItems);
      }
      target[prop] = cur;
      return;
    }
    case 'renameArr': {
      if (!Array.isArray(target[prop])) return;
      const fromName = typeof op.rename === 'string' ? op.rename.toLowerCase() : '';
      const toName = typeof op.renames === 'string' ? op.renames : typeof op.with === 'string' ? op.with : '';
      if (!fromName || !toName) return;
      target[prop] = (target[prop] as unknown[]).map((item) => {
        if (item && typeof item === 'object' && extractItemName(item) === fromName) {
          return { ...(item as Record<string, unknown>), name: toName };
        }
        return item;
      });
      return;
    }
    case 'scalarAddProp': {
      const scalar = typeof op.scalar === 'number' ? op.scalar : 0;
      const subProp = typeof op.prop === 'string' ? op.prop : null;
      if (subProp && target[prop] && typeof target[prop] === 'object' && !Array.isArray(target[prop])) {
        const rec = { ...(target[prop] as Record<string, unknown>) };
        const curVal = rec[subProp];
        if (typeof curVal === 'number') rec[subProp] = curVal + scalar;
        else if (typeof curVal === 'string') {
          const parsed = Number.parseInt(curVal, 10);
          if (Number.isFinite(parsed)) {
            const next = parsed + scalar;
            rec[subProp] = next >= 0 ? `+${next}` : String(next);
          }
        }
        target[prop] = rec;
      } else if (typeof target[prop] === 'number') {
        target[prop] = (target[prop] as number) + scalar;
      }
      return;
    }
    case 'scalarAddHit': {
      const scalar = typeof op.scalar === 'number' ? op.scalar : 0;
      if (target[prop] !== undefined && scalar !== 0) {
        const shiftHits = (node: unknown): unknown => {
          if (typeof node === 'string') {
            return node.replace(/\{@hit\s+([+-]?\d+)\}/gi, (_m, n: string) => `{@hit ${Number.parseInt(n, 10) + scalar}}`);
          }
          if (Array.isArray(node)) return node.map(shiftHits);
          if (node && typeof node === 'object') {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = shiftHits(v);
            return out;
          }
          return node;
        };
        target[prop] = shiftHits(target[prop]);
      }
      return;
    }
    case 'scalarAddDc': {
      const scalar = typeof op.scalar === 'number' ? op.scalar : 0;
      if (target[prop] !== undefined && scalar !== 0) {
        const shiftDcs = (node: unknown): unknown => {
          if (typeof node === 'string') {
            return node.replace(/\{@dc\s+(\d+)\}/gi, (_m, n: string) => `{@dc ${Number.parseInt(n, 10) + scalar}}`);
          }
          if (Array.isArray(node)) return node.map(shiftDcs);
          if (node && typeof node === 'object') {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = shiftDcs(v);
            return out;
          }
          return node;
        };
        target[prop] = shiftDcs(target[prop]);
      }
      return;
    }
    default: {
      if (mode) {
        warnings.push({
          code: 'unsupported_mod',
          kind,
          entryName,
          message: `Skipped unsupported _mod mode "${mode}" on "${entryName}.${prop}"`,
        });
      }
    }
  }
}

/**
 * Resolves multi-hop `_copy` + `_mod` chains for a homogeneous array of raw 5etools objects.
 * Detects circular `_copy` chains cleanly without crashing or infinite recursion.
 */
export function resolveFiveEToolsCopies(
  rawItems: readonly Record<string, unknown>[],
  kind: CompendiumKind,
  warnings: ImportWarning[],
  externalBases: readonly Record<string, unknown>[] = [],
): Record<string, unknown>[] {
  const byExact = new Map<string, Record<string, unknown>>();
  const byName = new Map<string, Record<string, unknown>>();

  for (const base of [...externalBases, ...rawItems]) {
    if (typeof base.name !== 'string') continue;
    const src = typeof base.source === 'string' ? base.source : '';
    byExact.set(makeCopyKey(base.name, src), base);
    const nameKey = base.name.trim().toLowerCase();
    if (!byName.has(nameKey)) byName.set(nameKey, base);
  }

  const resolvedCache = new Map<Record<string, unknown>, Record<string, unknown> | null>();

  const resolveOne = (
    raw: Record<string, unknown>,
    visiting: Set<Record<string, unknown>>,
    chainNames: string[],
  ): Record<string, unknown> | null => {
    if (resolvedCache.has(raw)) {
      return resolvedCache.get(raw) ?? null;
    }
    const entryName = typeof raw.name === 'string' ? raw.name : '<unnamed>';
    if (visiting.has(raw)) {
      warnings.push({
        code: 'circular_copy',
        kind,
        entryName,
        message: `Circular _copy reference detected: ${[...chainNames, entryName].join(' → ')}`,
      });
      resolvedCache.set(raw, null);
      return null;
    }

    const copySpec = raw._copy as Record<string, unknown> | undefined;
    if (!copySpec || typeof copySpec !== 'object') {
      const plain = deepClone(raw);
      resolvedCache.set(raw, plain);
      return plain;
    }

    const targetName = typeof copySpec.name === 'string' ? copySpec.name : '';
    const targetSource = typeof copySpec.source === 'string' ? copySpec.source : '';
    const baseRaw =
      byExact.get(makeCopyKey(targetName, targetSource)) ??
      (targetName ? byName.get(targetName.trim().toLowerCase()) : undefined);

    if (!baseRaw) {
      warnings.push({
        code: 'missing_copy_target',
        kind,
        entryName,
        message: `Entry "${entryName}" references missing _copy target "${targetName}" (${targetSource || 'any source'})`,
      });
      resolvedCache.set(raw, null);
      return null;
    }

    visiting.add(raw);
    const resolvedBase = resolveOne(baseRaw, visiting, [...chainNames, entryName]);
    visiting.delete(raw);

    if (!resolvedBase) {
      // Base failed (e.g. cycle or missing target); propagate skip without double-spamming cycle warning if already warned
      if (!warnings.some((w) => w.entryName === entryName && (w.code === 'circular_copy' || w.code === 'missing_copy_target'))) {
        warnings.push({
          code: 'circular_copy',
          kind,
          entryName,
          message: `Skipped "${entryName}" because its _copy base "${targetName}" could not be resolved`,
        });
      }
      resolvedCache.set(raw, null);
      return null;
    }

    const merged = deepClone(resolvedBase);

    // Apply `_mod` rules before direct overrides (per 5etools spec)
    const modBlock = copySpec._mod as Record<string, unknown> | undefined;
    if (modBlock && typeof modBlock === 'object') {
      // Process `*` wildcard first, then specific properties
      const propEntries = Object.entries(modBlock).sort(([a], [b]) => (a === '*' ? -1 : b === '*' ? 1 : 0));
      for (const [prop, modVal] of propEntries) {
        const ops = Array.isArray(modVal) ? modVal : [modVal];
        for (const op of ops) {
          if (op && typeof op === 'object') {
            applySingleModOp(merged, prop, op as Record<string, unknown>, warnings, entryName, kind);
          }
        }
      }
    }

    // Direct field overrides on `raw` win over copied base (except `_copy`)
    for (const [k, v] of Object.entries(raw)) {
      if (k === '_copy') continue;
      if (v === null) {
        delete merged[k];
      } else {
        merged[k] = deepClone(v);
      }
    }

    resolvedCache.set(raw, merged);
    return merged;
  };

  const results: Record<string, unknown>[] = [];
  for (const raw of rawItems) {
    const resolved = resolveOne(raw, new Set(), []);
    if (resolved) results.push(resolved);
  }
  return results;
}

// -----------------------------------------------------------------------------
// Kind-Specific Normalizers
// -----------------------------------------------------------------------------

export function parseCrValue(rawCr: unknown): number | null {
  if (typeof rawCr === 'number' && Number.isFinite(rawCr) && rawCr >= 0 && rawCr <= 30) {
    return rawCr;
  }
  if (typeof rawCr === 'string') {
    const s = rawCr.trim();
    if (s === '1/8') return 0.125;
    if (s === '1/4') return 0.25;
    if (s === '1/2') return 0.5;
    const n = Number(s);
    if (Number.isFinite(n) && n >= 0 && n <= 30) return n;
    return null;
  }
  if (rawCr && typeof rawCr === 'object' && 'cr' in rawCr) {
    return parseCrValue((rawCr as Record<string, unknown>).cr);
  }
  return null;
}

function parseDamageTraits5etools(rawList: unknown): DamageTrait[] {
  if (!Array.isArray(rawList)) return [];
  const traits: DamageTrait[] = [];
  for (const item of rawList) {
    if (typeof item === 'string') {
      const low = item.trim().toLowerCase() as DamageType;
      if (VALID_DAMAGE_TYPES.has(low)) {
        traits.push({ type: low });
      }
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const types = asArray(rec.resist ?? rec.immune ?? rec.vulnerable ?? rec.special) as string[];
      const note = typeof rec.note === 'string' ? rec.note.toLowerCase() : '';
      let qualifier: DamageQualifier | undefined;
      if (note.includes('silver')) qualifier = 'non-silvered';
      else if (note.includes('adamantine')) qualifier = 'non-adamantine';
      else if (note.includes('nonmagical')) qualifier = 'nonmagical';
      for (const t of types) {
        if (typeof t !== 'string') continue;
        const low = t.trim().toLowerCase() as DamageType;
        if (VALID_DAMAGE_TYPES.has(low)) {
          traits.push({
            type: low,
            ...(qualifier ? { qualifier } : {}),
            ...(typeof rec.note === 'string' ? { label: rec.note } : {}),
          });
        }
      }
    }
  }
  return traits;
}

function parseActionFrom5etools(rawAct: Record<string, unknown>): StatblockActionInput {
  const rawName = typeof rawAct.name === 'string' ? rawAct.name : 'Action';
  const nameParsed = parseFiveEToolsString(rawName);
  const entriesParsed = parseFiveEToolsEntries(rawAct.entries ?? rawAct.desc ?? '');
  const text = entriesParsed.text;
  const meta = entriesParsed.metadata;

  // Merge recharge from name (e.g. `Fire Breath {@recharge 5}`) or entries
  const recharge = nameParsed.metadata.recharges[0] ?? meta.recharges[0];
  const cleanName = nameParsed.text.replace(/\s*\(Recharge[^)]+\)/i, '').trim() || rawName;
  const id = slugifyCompendiumId(cleanName, 'action');

  let kind: StatblockActionInput['kind'] = 'utility';
  if (/^multiattack$/i.test(cleanName)) {
    kind = 'multiattack';
  } else if (meta.attackTypes.some((t) => t.includes('s'))) {
    kind = 'spell';
  } else if (meta.attackTypes.some((t) => t.startsWith('r')) && !meta.attackTypes.some((t) => t.startsWith('m'))) {
    kind = 'ranged';
  } else if (meta.attackTypes.length > 0 || meta.toHitBonuses.length > 0) {
    kind = /ranged/i.test(text) && !/melee/i.test(text) ? 'ranged' : 'melee';
  } else if (meta.saveDcs.length > 0 || /\bDC\s+\d+\b/.test(text)) {
    kind = 'save';
  }

  const toHit = meta.toHitBonuses[0];
  const damage: CombatantActionDamage[] = meta.damages
    .filter((d) => d.dice.length > 0)
    .map((d) => ({
      formula: d.dice.replace(/\s+/g, ''),
      damageType: d.damageType ?? 'bludgeoning',
    }));

  // Save detection
  let save: StatblockActionInput['save'];
  const dcVal = meta.saveDcs[0];
  if (dcVal !== undefined) {
    const abMatch = /\bDC\s+\d+\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)/i.exec(text);
    const abKey = abMatch ? ABILITY_MAP[abMatch[1]!.toLowerCase()] ?? 'DEX' : 'DEX';
    save = {
      ability: abKey,
      dc: dcVal,
      halfOnSuccess: /half as much damage/i.test(text),
    };
  }

  const reachMatch = /reach\s+(\d+)\s*ft/i.exec(text);
  const rangeMatch = /range\s+(\d+)(?:\s*\/\s*(\d+))?\s*ft/i.exec(text);
  const legCostMatch = /costs\s+(\d+)\s+actions/i.exec(cleanName) ?? /costs\s+(\d+)\s+actions/i.exec(text);

  return {
    id,
    name: cleanName,
    kind,
    ...(toHit !== undefined ? { toHit } : {}),
    ...(reachMatch ? { reachFt: Number.parseInt(reachMatch[1]!, 10) } : {}),
    ...(rangeMatch ? { rangeNormalFt: Number.parseInt(rangeMatch[1]!, 10) } : {}),
    ...(rangeMatch?.[2] ? { rangeLongFt: Number.parseInt(rangeMatch[2], 10) } : {}),
    ...(damage.length > 0 ? { damage } : {}),
    ...(save ? { save } : {}),
    ...(recharge ? { recharge: { min: recharge.min, max: recharge.max, ready: true } } : {}),
    ...(legCostMatch ? { legendaryCost: Number.parseInt(legCostMatch[1]!, 10) } : {}),
    ...(kind === 'multiattack' ? { multiattack: { text, sequence: [] } } : {}),
    description: text,
  };
}

function normalize5etoolsMonster(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
): CompendiumEntry<MonsterStatblock> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'monster', message: 'Monster missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'monster');

  // Size
  const rawSize = Array.isArray(raw.size) ? raw.size[0] : raw.size;
  const size: CreatureSize =
    typeof rawSize === 'string' ? (SIZE_CODE_MAP[rawSize] ?? SIZE_CODE_MAP[rawSize.toLowerCase()] ?? 'medium') : 'medium';

  // Type & subtype
  let creatureType = 'monstrosity';
  let subtype: string | undefined;
  if (typeof raw.type === 'string') {
    creatureType = raw.type.toLowerCase();
  } else if (raw.type && typeof raw.type === 'object') {
    const tObj = raw.type as Record<string, unknown>;
    if (typeof tObj.type === 'string') creatureType = tObj.type.toLowerCase();
    if (Array.isArray(tObj.tags) && tObj.tags.length > 0) {
      subtype = tObj.tags
        .map((t) => (typeof t === 'string' ? t : typeof (t as Record<string, unknown>).tag === 'string' ? String((t as Record<string, unknown>).tag) : ''))
        .filter(Boolean)
        .join(', ');
    }
  }

  // AC
  let ac = 10;
  let acNote: string | undefined;
  const rawAc = Array.isArray(raw.ac) ? raw.ac[0] : raw.ac;
  if (typeof rawAc === 'number' && Number.isFinite(rawAc)) {
    ac = Math.round(rawAc);
  } else if (rawAc && typeof rawAc === 'object') {
    const acObj = rawAc as Record<string, unknown>;
    if (typeof acObj.ac === 'number' && Number.isFinite(acObj.ac)) ac = Math.round(acObj.ac);
    if (Array.isArray(acObj.from)) {
      acNote = acObj.from.map((f) => parseFiveEToolsString(String(f)).text).join(', ');
    }
  } else {
    warnings.push({ code: 'validation_failed', kind: 'monster', entryName: name, message: `Monster "${name}" has invalid AC` });
    return null;
  }

  // HP
  let hp = 0;
  let hitDice: string | undefined;
  if (typeof raw.hp === 'number' && Number.isFinite(raw.hp)) {
    hp = Math.round(raw.hp);
  } else if (raw.hp && typeof raw.hp === 'object') {
    const hpObj = raw.hp as Record<string, unknown>;
    if (typeof hpObj.average === 'number' && Number.isFinite(hpObj.average)) hp = Math.round(hpObj.average);
    else if (typeof hpObj.special === 'string') {
      const m = /\d+/.exec(hpObj.special);
      if (m) hp = Number.parseInt(m[0], 10);
    }
    if (typeof hpObj.formula === 'string') hitDice = hpObj.formula;
  }
  if (hp < 1) {
    warnings.push({ code: 'validation_failed', kind: 'monster', entryName: name, message: `Monster "${name}" has invalid HP (${hp})` });
    return null;
  }

  // CR
  const cr = parseCrValue(raw.cr);
  if (cr === null) {
    warnings.push({ code: 'validation_failed', kind: 'monster', entryName: name, message: `Monster "${name}" has invalid CR` });
    return null;
  }

  // Abilities
  const abilities: Record<AbilityKey, number> = {
    STR: typeof raw.str === 'number' ? raw.str : 10,
    DEX: typeof raw.dex === 'number' ? raw.dex : 10,
    CON: typeof raw.con === 'number' ? raw.con : 10,
    INT: typeof raw.int === 'number' ? raw.int : 10,
    WIS: typeof raw.wis === 'number' ? raw.wis : 10,
    CHA: typeof raw.cha === 'number' ? raw.cha : 10,
  };

  // Speed
  const speed: MonsterStatblock['speed'] = { walk: 30 };
  if (raw.speed && typeof raw.speed === 'object') {
    const sp = raw.speed as Record<string, unknown>;
    const extractNum = (v: unknown): number | undefined => {
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).number === 'number') {
        return (v as Record<string, unknown>).number as number;
      }
      return undefined;
    };
    speed.walk = extractNum(sp.walk) ?? 0;
    const fly = extractNum(sp.fly);
    if (fly !== undefined) speed.fly = fly;
    const swim = extractNum(sp.swim);
    if (swim !== undefined) speed.swim = swim;
    const climb = extractNum(sp.climb);
    if (climb !== undefined) speed.climb = climb;
    const burrow = extractNum(sp.burrow);
    if (burrow !== undefined) speed.burrow = burrow;
    if (sp.canHover === true || (sp.fly && typeof sp.fly === 'object' && String((sp.fly as Record<string, unknown>).condition ?? '').toLowerCase().includes('hover'))) {
      speed.hover = true;
    }
  }

  // Saves & Skills
  const saves: Partial<Record<AbilityKey, number>> = {};
  if (raw.save && typeof raw.save === 'object') {
    for (const [k, v] of Object.entries(raw.save as Record<string, unknown>)) {
      const ab = ABILITY_MAP[k.toLowerCase()];
      const num = Number.parseInt(String(v), 10);
      if (ab && Number.isFinite(num)) saves[ab] = num;
    }
  }

  const skills: Partial<Record<SkillKey, number>> = {};
  if (raw.skill && typeof raw.skill === 'object') {
    for (const [k, v] of Object.entries(raw.skill as Record<string, unknown>)) {
      const sk = SKILL_NAME_MAP[k.toLowerCase()];
      const num = Number.parseInt(String(v), 10);
      if (sk && Number.isFinite(num)) skills[sk] = num;
    }
  }

  // Senses
  const senses: NonNullable<MonsterStatblock['senses']> = {};
  if (typeof raw.passive === 'number') senses.passivePerception = raw.passive;
  if (Array.isArray(raw.senses)) {
    for (const s of raw.senses) {
      if (typeof s !== 'string') continue;
      const m = /(darkvision|blindsight|tremorsense|truesight)\s+(\d+)/i.exec(s);
      if (m) {
        const key = m[1]!.toLowerCase() as 'darkvision' | 'blindsight' | 'tremorsense' | 'truesight';
        senses[key] = Number.parseInt(m[2]!, 10);
      }
    }
  }

  // Condition immunities
  const conditionImmunities: ConditionId[] = [];
  if (Array.isArray(raw.conditionImmune)) {
    for (const c of raw.conditionImmune) {
      const cName = typeof c === 'string' ? c.toLowerCase() : typeof (c as Record<string, unknown>)?.conditionImmune === 'string' ? String((c as Record<string, unknown>).conditionImmune).toLowerCase() : '';
      if (VALID_CONDITIONS.has(cName as ConditionId)) {
        conditionImmunities.push(cName as ConditionId);
      }
    }
  }

  // Traits, Actions, Bonus Actions, Reactions, Legendary Actions
  const traits: CombatantTrait[] = [];
  const allConditions: string[] = [];
  const allSpells: string[] = [];

  if (Array.isArray(raw.trait)) {
    for (const t of raw.trait) {
      if (!t || typeof t !== 'object') continue;
      const rec = t as Record<string, unknown>;
      const tName = parseFiveEToolsString(String(rec.name ?? 'Trait')).text;
      const parsed = parseFiveEToolsEntries(rec.entries ?? '');
      for (const c of parsed.metadata.conditions) pushUnique(allConditions, c);
      for (const sp of parsed.metadata.spells) pushUnique(allSpells, sp);
      traits.push({ id: slugifyCompendiumId(tName, 'trait'), name: tName, text: parsed.text });
    }
  }

  // Parse 5etools spellcasting blocks into both `traits` and structured `spellcasting`
  let spellcasting: MonsterStatblock['spellcasting'];
  if (Array.isArray(raw.spellcasting) && raw.spellcasting.length > 0) {
    const sc = raw.spellcasting[0] as Record<string, unknown>;
    const scName = parseFiveEToolsString(String(sc.name ?? 'Spellcasting')).text;
    const header = parseFiveEToolsEntries(sc.headerEntries ?? '');
    const scAb = typeof sc.ability === 'string' ? (ABILITY_MAP[sc.ability.toLowerCase()] ?? 'INT') : 'INT';
    const dcVal = header.metadata.saveDcs[0] ?? 13;
    const atkVal = header.metadata.toHitBonuses[0] ?? 5;
    const slots: Record<string, number> = {};
    const spellsList: string[] = [];
    const atWill: string[] = [];
    if (Array.isArray(sc.will)) {
      for (const w of sc.will) {
        const p = parseFiveEToolsString(String(w));
        atWill.push(p.text);
        for (const s of p.metadata.spells) pushUnique(allSpells, s);
      }
    }
    if (sc.spells && typeof sc.spells === 'object') {
      for (const [lv, block] of Object.entries(sc.spells as Record<string, unknown>)) {
        if (!block || typeof block !== 'object') continue;
        const b = block as Record<string, unknown>;
        if (typeof b.slots === 'number') slots[lv] = b.slots;
        if (Array.isArray(b.spells)) {
          for (const sp of b.spells) {
            const p = parseFiveEToolsString(String(sp));
            spellsList.push(p.text);
            for (const s of p.metadata.spells) pushUnique(allSpells, s);
          }
        }
      }
    }
    spellcasting = {
      ability: scAb,
      saveDc: dcVal,
      attackBonus: atkVal,
      ...(Object.keys(slots).length > 0 ? { slots } : {}),
      ...(atWill.length > 0 ? { atWill } : {}),
      ...(spellsList.length > 0 ? { spells: spellsList } : {}),
    };
    traits.push({
      id: slugifyCompendiumId(scName, 'spellcasting'),
      name: scName,
      text: [header.text, ...atWill, ...spellsList].filter(Boolean).join(' '),
    });
  }

  const actions: StatblockActionInput[] = Array.isArray(raw.action)
    ? raw.action
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a) => {
          const parsedMeta = parseFiveEToolsEntries(a.entries ?? '');
          for (const c of parsedMeta.metadata.conditions) pushUnique(allConditions, c);
          for (const sp of parsedMeta.metadata.spells) pushUnique(allSpells, sp);
          return parseActionFrom5etools(a);
        })
    : [];

  const bonusActions: StatblockActionInput[] = Array.isArray(raw.bonus)
    ? raw.bonus.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map(parseActionFrom5etools)
    : [];

  const reactions: StatblockActionInput[] = Array.isArray(raw.reaction)
    ? raw.reaction.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map(parseActionFrom5etools)
    : [];

  const legendaryList: StatblockActionInput[] = Array.isArray(raw.legendary)
    ? raw.legendary.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map(parseActionFrom5etools)
    : [];

  const languages = Array.isArray(raw.languages)
    ? raw.languages.map((l) => parseFiveEToolsString(String(l)).text).filter(Boolean)
    : [];

  const statblock: MonsterStatblock & { parsedConditions?: string[]; parsedSpells?: string[] } = {
    id,
    name,
    size,
    creatureType,
    ...(subtype ? { subtype } : {}),
    source,
    cr,
    xp: xpForCr(cr),
    ac,
    ...(acNote ? { acNote } : {}),
    hp,
    ...(hitDice ? { hitDice } : {}),
    speed,
    abilities,
    ...(Object.keys(saves).length > 0 ? { saves } : {}),
    ...(Object.keys(skills).length > 0 ? { skills } : {}),
    damageResistances: parseDamageTraits5etools(raw.resist),
    damageImmunities: parseDamageTraits5etools(raw.immune),
    damageVulnerabilities: parseDamageTraits5etools(raw.vulnerable),
    conditionImmunities,
    ...(Object.keys(senses).length > 0 ? { senses } : {}),
    ...(languages.length > 0 ? { languages } : {}),
    traits,
    actions,
    ...(bonusActions.length > 0 ? { bonusActions } : {}),
    ...(reactions.length > 0 ? { reactions } : {}),
    ...(legendaryList.length > 0 ? { legendaryActions: { perRound: typeof raw.legendaryActions === 'number' ? raw.legendaryActions : 3, actions: legendaryList } } : {}),
    ...(spellcasting ? { spellcasting } : {}),
    ...(allConditions.length > 0 ? { parsedConditions: allConditions } : {}),
    ...(allSpells.length > 0 ? { parsedSpells: allSpells } : {}),
  };

  const summary = formatCompendiumSummary({
    kind: 'monster',
    name,
    source,
    cr,
    creatureType,
    data: statblock as unknown as Record<string, unknown>,
  });

  const entry: CompendiumEntry<MonsterStatblock> = {
    id,
    kind: 'monster',
    packId,
    name,
    source,
    summary,
    cr,
    creatureType,
    searchText: [
      name,
      size,
      creatureType,
      subtype ?? '',
      source,
      ...traits.map((t) => `${t.name} ${t.text}`),
      ...actions.map((a) => `${a.name} ${a.description ?? ''}`),
      ...legendaryList.map((a) => `${a.name} ${a.description ?? ''}`),
    ]
      .filter(Boolean)
      .join(' '),
    data: statblock,
  };

  const valid = compendiumEntrySchema.safeParse(entry);
  if (!valid.success) {
    warnings.push({
      code: 'validation_failed',
      kind: 'monster',
      entryName: name,
      message: `Monster "${name}" failed schema validation: ${valid.error.issues[0]?.message ?? 'invalid'}`,
    });
    return null;
  }
  return entry;
}

function normalize5etoolsSpell(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
): CompendiumEntry<CompendiumSpell> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const level = typeof raw.level === 'number' ? raw.level : -1;
  if (!name || !Number.isInteger(level) || level < 0 || level > 9) {
    warnings.push({
      code: 'validation_failed',
      kind: 'spell',
      entryName: name || '<unnamed>',
      message: `Spell "${name || '<unnamed>'}" has invalid name or level (${String(raw.level)})`,
    });
    return null;
  }

  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'spell');
  const rawSchool = typeof raw.school === 'string' ? raw.school.trim() : 'V';
  const school = SCHOOL_CODE_MAP[rawSchool.toUpperCase()] ?? rawSchool.toLowerCase();

  // Casting time
  let castingTime = '1 action';
  if (Array.isArray(raw.time) && raw.time[0] && typeof raw.time[0] === 'object') {
    const t0 = raw.time[0] as Record<string, unknown>;
    castingTime = `${t0.number ?? 1} ${t0.unit ?? 'action'}`;
  } else if (typeof raw.castingTime === 'string') {
    castingTime = raw.castingTime;
  }

  // Range
  let range = 'Self';
  if (raw.range && typeof raw.range === 'object') {
    const r = raw.range as Record<string, unknown>;
    const dist = r.distance as Record<string, unknown> | undefined;
    if (dist && typeof dist === 'object') {
      if (typeof dist.amount === 'number' && typeof dist.type === 'string') {
        range = `${dist.amount} ${dist.type}`;
      } else if (typeof dist.type === 'string') {
        range = dist.type.charAt(0).toUpperCase() + dist.type.slice(1);
      }
    } else if (typeof r.type === 'string') {
      range = r.type;
    }
  } else if (typeof raw.range === 'string') {
    range = raw.range;
  }

  // Components
  const components: string[] = [];
  let material: string | undefined;
  if (raw.components && typeof raw.components === 'object' && !Array.isArray(raw.components)) {
    const comp = raw.components as Record<string, unknown>;
    if (comp.v) components.push('V');
    if (comp.s) components.push('S');
    if (comp.m) {
      components.push('M');
      if (typeof comp.m === 'string') material = comp.m;
      else if (typeof comp.m === 'object' && typeof (comp.m as Record<string, unknown>).text === 'string') {
        material = (comp.m as Record<string, unknown>).text as string;
      }
    }
  }

  // Duration & concentration
  let duration = 'Instantaneous';
  let concentration = false;
  if (Array.isArray(raw.duration) && raw.duration[0] && typeof raw.duration[0] === 'object') {
    const d0 = raw.duration[0] as Record<string, unknown>;
    if (d0.concentration === true) concentration = true;
    if (d0.type === 'instant') duration = 'Instantaneous';
    else if (d0.type === 'timed' && d0.duration && typeof d0.duration === 'object') {
      const inner = d0.duration as Record<string, unknown>;
      duration = `${concentration ? 'Concentration, up to ' : ''}${inner.amount ?? 1} ${inner.type ?? 'minute'}${(inner.amount as number) > 1 ? 's' : ''}`;
    } else if (typeof d0.type === 'string') {
      duration = d0.type;
    }
  }

  const ritual = Boolean(raw.meta && typeof raw.meta === 'object' && (raw.meta as Record<string, unknown>).ritual === true);

  // Classes
  const classes: string[] = [];
  if (raw.classes && typeof raw.classes === 'object') {
    const cObj = raw.classes as Record<string, unknown>;
    if (Array.isArray(cObj.fromClassList)) {
      for (const c of cObj.fromClassList) {
        if (c && typeof c === 'object' && typeof (c as Record<string, unknown>).name === 'string') {
          pushUnique(classes, (c as Record<string, unknown>).name as string);
        }
      }
    }
  }

  const descParsed = parseFiveEToolsEntries(raw.entries ?? '');
  const higherParsed = raw.entriesHigherLevel ? parseFiveEToolsEntries(raw.entriesHigherLevel) : null;

  const firstDmg = descParsed.metadata.damages[0];
  const dmgInflict = Array.isArray(raw.damageInflict) && typeof raw.damageInflict[0] === 'string' ? raw.damageInflict[0] : undefined;
  const saveThrow = Array.isArray(raw.savingThrow) && typeof raw.savingThrow[0] === 'string' ? ABILITY_MAP[raw.savingThrow[0].toLowerCase()] : undefined;

  const data: CompendiumSpell = {
    id,
    name,
    level,
    school,
    castingTime,
    range,
    components,
    ...(material ? { material } : {}),
    duration,
    concentration,
    ritual,
    classes,
    description: descParsed.text || name,
    ...(higherParsed?.text ? { higherLevel: higherParsed.text } : {}),
    ...(saveThrow ? { save: { ability: saveThrow } } : {}),
    ...(firstDmg || dmgInflict
      ? { damage: { ...(firstDmg?.dice ? { dice: firstDmg.dice } : {}), ...(firstDmg?.damageType ?? dmgInflict ? { type: firstDmg?.damageType ?? dmgInflict } : {}) } }
      : {}),
    ...(descParsed.metadata.conditions.length > 0 ? { conditions: descParsed.metadata.conditions } : {}),
    source,
  };

  const classTags = normalizeClassTags(classes);
  const summary = formatCompendiumSummary({
    kind: 'spell',
    name,
    source,
    spellLevel: level,
    school,
    data: data as unknown as Record<string, unknown>,
  });

  return {
    id,
    kind: 'spell',
    packId,
    name,
    source,
    summary,
    spellLevel: level,
    school,
    classTags,
    searchText: [name, school, source, ...classes, data.description, data.higherLevel ?? ''].join(' '),
    data,
  };
}

function normalize5etoolsItem(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
): CompendiumEntry<CompendiumItem> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'item', message: 'Item missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'item');
  const rarity = normalizeRarity(typeof raw.rarity === 'string' ? raw.rarity : 'mundane') ?? 'mundane';
  const parsedDesc = parseFiveEToolsEntries(raw.entries ?? '');

  let category = 'gear';
  if (raw.weapon || raw.dmg1) category = 'weapon';
  else if (raw.armor || raw.ac) category = 'armor';
  else if (raw.wondrous) category = 'wondrous';
  else if (typeof raw.type === 'string') {
    const t = raw.type.split('|')[0]!.toUpperCase();
    if (t === 'M' || t === 'R') category = 'weapon';
    else if (t === 'LA' || t === 'MA' || t === 'HA' || t === 'S') category = 'armor';
    else if (t === 'P') category = 'potion';
    else if (t === 'RG') category = 'ring';
    else if (t === 'RD') category = 'rod';
    else if (t === 'SC') category = 'scroll';
    else if (t === 'ST') category = 'staff';
    else if (t === 'WD') category = 'wand';
  }

  const dmgTypeCode = typeof raw.dmgType === 'string' ? raw.dmgType.toUpperCase() : '';
  const data: CompendiumItem = {
    id,
    name,
    category,
    rarity,
    ...(raw.reqAttune ? { attunement: raw.reqAttune === true ? true : String(raw.reqAttune) } : {}),
    ...(typeof raw.value === 'number' ? { costGp: Math.round((raw.value / 100) * 100) / 100 } : {}),
    ...(typeof raw.weight === 'number' ? { weight: raw.weight } : {}),
    ...(typeof raw.dmg1 === 'string' ? { damage: raw.dmg1 } : {}),
    ...(DAMAGE_CODE_MAP[dmgTypeCode] ? { damageType: DAMAGE_CODE_MAP[dmgTypeCode] } : {}),
    ...(typeof raw.dmg2 === 'string' ? { versatileDamage: raw.dmg2 } : {}),
    ...(typeof raw.ac === 'number' ? { acBase: raw.ac } : {}),
    description: parsedDesc.text || `${name} (${rarity} ${category}).`,
    source,
  };

  const summary = formatCompendiumSummary({
    kind: 'item',
    name,
    source,
    rarity,
    data: data as unknown as Record<string, unknown>,
  });

  return {
    id,
    kind: 'item',
    packId,
    name,
    source,
    summary,
    rarity,
    searchText: [name, category, rarity, source, data.damage ?? '', data.damageType ?? '', data.description].join(' '),
    data,
  };
}

function normalize5etoolsClass(raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]): CompendiumEntry<CompendiumClass> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'class', message: 'Class missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'class');
  const hd = raw.hd && typeof raw.hd === 'object' && typeof (raw.hd as Record<string, unknown>).faces === 'number' ? ((raw.hd as Record<string, unknown>).faces as number) : 8;
  const saves: AbilityKey[] = Array.isArray(raw.proficiency)
    ? raw.proficiency.map((p) => ABILITY_MAP[String(p).toLowerCase()]).filter((a): a is AbilityKey => Boolean(a))
    : [];
  const data: CompendiumClass = {
    id,
    name,
    hitDie: hd,
    saves,
    ...(typeof raw.subclassTitle === 'string' ? { subclassTitle: raw.subclassTitle } : {}),
    source,
  };
  return {
    id,
    kind: 'class',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'class', name, source, data: data as unknown as Record<string, unknown> }),
    classTags: [id],
    searchText: `${name} d${hd} ${saves.join(' ')} ${source}`,
    data,
  };
}

function normalize5etoolsSubclass(raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]): CompendiumEntry<CompendiumSubclass> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const className = typeof raw.className === 'string' ? raw.className.trim() : '';
  if (!name || !className) {
    warnings.push({ code: 'validation_failed', kind: 'subclass', entryName: name || '<unnamed>', message: 'Subclass missing name or className' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const classId = slugifyCompendiumId(className, 'class');
  const id = `${classId}-${slugifyCompendiumId(name, 'subclass')}`;
  const brief = parseFiveEToolsEntries(raw.entries ?? raw.shortName ?? '').text || `${className} subclass (${source}).`;
  const data: CompendiumSubclass = { id, name, className, classId, brief, source };
  return {
    id,
    kind: 'subclass',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'subclass', name, source, data: data as unknown as Record<string, unknown> }),
    classTags: normalizeClassTags([className, classId]),
    searchText: `${name} ${className} ${source} ${brief}`,
    data,
  };
}

function normalize5etoolsRace(raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]): CompendiumEntry<CompendiumRace> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'race', message: 'Race missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'race');
  const walkSpeed =
    typeof raw.speed === 'number'
      ? raw.speed
      : raw.speed && typeof raw.speed === 'object' && typeof (raw.speed as Record<string, unknown>).walk === 'number'
        ? ((raw.speed as Record<string, unknown>).walk as number)
        : 30;
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const traits = parsed.text ? [parsed.text] : [];
  const data: CompendiumRace = {
    id,
    name,
    walkSpeed,
    ...(typeof raw.darkvision === 'number' ? { darkvision: raw.darkvision } : {}),
    traits,
    source,
  };
  return {
    id,
    kind: 'race',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'race', name, source, data: data as unknown as Record<string, unknown> }),
    searchText: `${name} ${source} ${walkSpeed} ft ${traits.join(' ')}`,
    data,
  };
}

function normalize5etoolsFeat(raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]): CompendiumEntry<CompendiumFeat> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'feat', message: 'Feat missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'feat');
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const brief = parsed.text || `${name} feat (${source}).`;
  const data: CompendiumFeat = { id, name, brief, source };
  return {
    id,
    kind: 'feat',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'feat', name, source, data: data as unknown as Record<string, unknown> }),
    searchText: `${name} ${source} ${brief}`,
    data,
  };
}

function normalize5etoolsBackground(raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]): CompendiumEntry<CompendiumBackground> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'background', message: 'Background missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'background');
  const skills: string[] = [];
  if (Array.isArray(raw.skillProficiencies)) {
    for (const block of raw.skillProficiencies) {
      if (block && typeof block === 'object') {
        for (const [k, v] of Object.entries(block as Record<string, unknown>)) {
          if (v === true) pushUnique(skills, k);
        }
      }
    }
  }
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const brief = parsed.text || `${name} background (${source}).`;
  const data: CompendiumBackground = { id, name, skills, brief, source };
  return {
    id,
    kind: 'background',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'background', name, source, data: data as unknown as Record<string, unknown> }),
    searchText: `${name} ${source} ${skills.join(' ')} ${brief}`,
    data,
  };
}

// -----------------------------------------------------------------------------
// Top-Level Deterministic 5etools Importer
// -----------------------------------------------------------------------------

/**
 * Deterministically imports one or more 5etools JSON payloads (object, array of objects, or JSON string)
 * into a validated `CompendiumPackBundle` in `< 2s` with **0 AI tokens**.
 */
export function importFiveEToolsJson(
  payload: unknown,
  opts: FiveEToolsImportOptions = {},
): FiveEToolsImportResult {
  const start = performance.now();
  const warnings: ImportWarning[] = [];
  const packId = opts.packId ?? '5etools-import';
  const packName = opts.packName ?? '5etools Imported Pack';

  let parsedPayload: unknown = payload;
  if (typeof payload === 'string') {
    try {
      parsedPayload = JSON.parse(payload);
    } catch (err) {
      warnings.push({
        code: 'parse_warning',
        message: `Invalid JSON string: ${err instanceof Error ? err.message : String(err)}`,
      });
      return {
        pack: {
          pack: {
            id: packId,
            name: packName,
            sourceFormat: '5etools',
            campaignId: opts.campaignId ?? null,
            version: opts.version ?? '1.0.0',
            entryCount: 0,
            importedAt: Date.now(),
          },
          entries: [],
        },
        importedCount: 0,
        skippedCount: 0,
        countsByKind: {},
        warnings,
        durationMs: performance.now() - start,
      };
    }
  }

  const docs = (Array.isArray(parsedPayload) ? parsedPayload : [parsedPayload]).filter(
    (d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && !Array.isArray(d)),
  );

  const buckets = {
    monster: [] as Record<string, unknown>[],
    spell: [] as Record<string, unknown>[],
    item: [] as Record<string, unknown>[],
    class: [] as Record<string, unknown>[],
    subclass: [] as Record<string, unknown>[],
    race: [] as Record<string, unknown>[],
    feat: [] as Record<string, unknown>[],
    background: [] as Record<string, unknown>[],
  };

  const collect = (arr: unknown, target: Record<string, unknown>[]): void => {
    if (!Array.isArray(arr)) return;
    for (const rec of arr) {
      if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
        target.push(rec as Record<string, unknown>);
      } else {
        warnings.push({ code: 'validation_failed', message: 'Skipped non-object entry in 5etools array' });
      }
    }
  };

  for (const doc of docs) {
    collect(doc.monster, buckets.monster);
    collect(doc.spell, buckets.spell);
    collect(doc.item, buckets.item);
    collect(doc.baseitem, buckets.item);
    collect(doc.class, buckets.class);
    collect(doc.subclass, buckets.subclass);
    collect(doc.race, buckets.race);
    collect(doc.feat, buckets.feat);
    collect(doc.background, buckets.background);
  }

  const totalRaw =
    buckets.monster.length +
    buckets.spell.length +
    buckets.item.length +
    buckets.class.length +
    buckets.subclass.length +
    buckets.race.length +
    buckets.feat.length +
    buckets.background.length;

  const dedupedEntries = new Map<string, CompendiumEntry>();
  const countsByKind: Partial<Record<CompendiumKind, number>> = {};

  const pushEntry = (entry: CompendiumEntry | null): void => {
    if (!entry) return;
    const key = `${entry.kind}:${entry.id}`;
    if (!dedupedEntries.has(key)) {
      countsByKind[entry.kind] = (countsByKind[entry.kind] ?? 0) + 1;
    }
    dedupedEntries.set(key, entry);
  };

  const processBucket = <K extends keyof typeof buckets, T>(
    kind: K,
    normalizer: (raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]) => CompendiumEntry<T> | null,
  ): void => {
    const rawList = buckets[kind];
    if (rawList.length === 0) return;
    const resolved = resolveFiveEToolsCopies(rawList, kind, warnings, opts.externalBases?.[kind] ?? []);
    for (const rec of resolved) {
      pushEntry(normalizer(rec, packId, warnings) as CompendiumEntry | null);
    }
  };

  processBucket('monster', normalize5etoolsMonster);
  processBucket('spell', normalize5etoolsSpell);
  processBucket('item', normalize5etoolsItem);
  processBucket('class', normalize5etoolsClass);
  processBucket('subclass', normalize5etoolsSubclass);
  processBucket('race', normalize5etoolsRace);
  processBucket('feat', normalize5etoolsFeat);
  processBucket('background', normalize5etoolsBackground);

  const entries = [...dedupedEntries.values()];
  const skippedCount = Math.max(0, totalRaw - entries.length);

  return {
    pack: {
      pack: {
        id: packId,
        name: packName,
        sourceFormat: '5etools',
        campaignId: opts.campaignId ?? null,
        version: opts.version ?? '1.0.0',
        entryCount: entries.length,
        importedAt: Date.now(),
      },
      entries,
    },
    importedCount: entries.length,
    skippedCount,
    countsByKind,
    warnings,
    durationMs: Math.round((performance.now() - start) * 100) / 100,
  };
}
