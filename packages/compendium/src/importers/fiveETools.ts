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
  AttackProfile,
  AttackRange,
  CombatantActionDamage,
  CombatantTrait,
  ConditionId,
  CreatureSize,
  DamageQualifier,
  DamageTrait,
  DamageType,
  DiceTerm,
  Effect,
  EffectWhen,
  MonsterStatblock,
  SkillKey,
  StatblockActionInput,
} from '@table/engine';
import { xpForCr } from '../encounter/balancer';
import { formatCompendiumSummary } from '../search/summary';
import {
  classifySourceTier,
  compendiumEntrySchema,
  normalizeClassTags,
  normalizeFacetTags,
  normalizeRarity,
  slugifyCompendiumId,
} from '../types';
import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumClassOption,
  CompendiumCondition,
  CompendiumEntry,
  CompendiumFeat,
  CompendiumItem,
  CompendiumKind,
  CompendiumPackBundle,
  CompendiumRace,
  CompendiumRule,
  CompendiumSourceTier,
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

export interface FiveEToolsSpellSourceRef {
  name: string;
  source?: string;
  definedInSource?: string;
}

export interface FiveEToolsSpellSourceEntry {
  class?: FiveEToolsSpellSourceRef[];
  classVariant?: FiveEToolsSpellSourceRef[];
  subclass?: Array<{
    class?: FiveEToolsSpellSourceRef;
    subclass?: FiveEToolsSpellSourceRef & { shortName?: string };
  }>;
}

export type FiveEToolsSpellSourcesMap = Record<string, Record<string, FiveEToolsSpellSourceEntry>>;

export interface FiveEToolsImportOptions {
  packId?: string;
  packName?: string;
  campaignId?: string | null;
  version?: string;
  /** Edition filter: `'2014'` (default, strictly excludes 2024/5.5e `XPHB`/`XDMG`/`XMM` and >=2024-09-01 books) or `'all'`. */
  edition?: '2014' | 'all';
  /** Additional uppercase/exact source codes to exclude (e.g. post-2024-09-01 books/adventures). */
  excludedSources?: ReadonlyArray<string> | ReadonlySet<string>;
  /** Optional source tier overrides (e.g. derived from `books.json` / `adventures.json`). */
  sourceTiers?: Readonly<Record<string, CompendiumSourceTier>>;
  /** Optional external entries to consult when resolving `_copy` bases across multiple files. */
  externalBases?: Partial<
    Record<
      'monster' | 'spell' | 'item' | 'class' | 'subclass' | 'race' | 'feat' | 'background' | 'condition' | 'rule',
      Record<string, unknown>[]
    >
  >;
  /** Optional external `monsterTemplate[]` entries (from `bestiary/template.json`) for `_copy._templates`. */
  externalTemplates?: readonly Record<string, unknown>[];
  /** Optional `spells/sources.json` map for hydrating spell `classes` and `classTags`. */
  spellSources?: FiveEToolsSpellSourcesMap;
  /** Optional precomputed SHA-256 content hash for `CompendiumPackMeta.contentHash`. */
  contentHash?: string;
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
// Browser-Safe Pure-TS SHA-256 & 2024 Edition Exclusion Helpers
// -----------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Browser-safe synchronous SHA-256 hex digest (zero `node:*` imports). */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export const DEFAULT_2024_EXCLUDED_SOURCES = new Set<string>(['XPHB', 'XDMG', 'XMM']);

function getEffective5etoolsSource(raw: Record<string, unknown>): string {
  if (typeof raw.source === 'string' && raw.source.trim()) return raw.source.trim();
  const copy = raw._copy as Record<string, unknown> | undefined;
  if (copy && typeof copy.source === 'string' && copy.source.trim()) return copy.source.trim();
  const inherits = raw.inherits as Record<string, unknown> | undefined;
  if (inherits && typeof inherits.source === 'string' && inherits.source.trim()) return inherits.source.trim();
  return '';
}

function isSourceExcluded(source: string | undefined, excludedSources: ReadonlySet<string>): boolean {
  if (!source) return false;
  return excludedSources.has(source.trim().toUpperCase());
}

function isEntryExcludedByEdition(
  raw: Record<string, unknown>,
  edition: '2014' | 'all',
  excludedSources: ReadonlySet<string>,
): boolean {
  if (edition === 'all') {
    const src = getEffective5etoolsSource(raw);
    return excludedSources.size > 0 && isSourceExcluded(src, excludedSources);
  }
  if (raw.edition === 'one') return true;
  const src = getEffective5etoolsSource(raw);
  if (isSourceExcluded(src, excludedSources)) return true;
  return false;
}

// -----------------------------------------------------------------------------
// Multi-Hop `_copy` + `_templates` + `_preserve` + `_mod` Resolution
// -----------------------------------------------------------------------------

const COPY_STRIPPED_META_FIELDS = new Set([
  'page',
  'otherSources',
  'srd',
  'basicRules',
  'hasToken',
  'hasFluff',
  'hasFluffImages',
  'soundClip',
  'legendaryGroup',
  'variant',
  'altArt',
  'reprintedAs',
]);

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

function replaceTemplatePlaceholders(node: unknown, fullName: string, shortName: string): unknown {
  if (typeof node === 'string') {
    return node
      .replace(/<\$title_short_name\$>/g, shortName)
      .replace(/<\$short_name\$>/g, shortName)
      .replace(/<\$name\$>/g, fullName);
  }
  if (Array.isArray(node)) {
    return node.map((child) => replaceTemplatePlaceholders(child, fullName, shortName));
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      out[k] = replaceTemplatePlaceholders(v, fullName, shortName);
    }
    return out;
  }
  return node;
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

function setNestedProp(root: Record<string, unknown>, pathStr: string, value: unknown): void {
  const parts = pathStr.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let curr: Record<string, unknown> = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!;
    const next = curr[key];
    if (!next || typeof next !== 'object') {
      curr[key] = {};
    }
    curr = curr[key] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1]!;
  if (value === undefined) {
    delete curr[leaf];
  } else {
    curr[leaf] = deepClone(value);
  }
}

function extractSpellKey(rawSpell: string): string {
  const tagMatch = /\{@spell\s+([^|}]+)/i.exec(rawSpell);
  if (tagMatch) return tagMatch[1]!.trim().toLowerCase();
  return rawSpell.split('|')[0]!.trim().toLowerCase();
}

function ensureSpellcasting0(target: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(target.spellcasting) || target.spellcasting.length === 0 || typeof target.spellcasting[0] !== 'object' || !target.spellcasting[0]) {
    const fresh: Record<string, unknown> = { name: 'Spellcasting', type: 'spellcasting', headerEntries: [] };
    target.spellcasting = [fresh];
    return fresh;
  }
  return (target.spellcasting as unknown[])[0] as Record<string, unknown>;
}

function mergeUniqueSpells(existing: unknown, incoming: unknown): string[] {
  const out = Array.isArray(existing) ? existing.map(String) : [];
  const seen = new Set(out.map((s) => extractSpellKey(s)));
  for (const item of asArray(incoming)) {
    const str = String(item);
    const key = extractSpellKey(str);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(str);
    }
  }
  return out;
}

function applySpellReplacementsToList(
  list: unknown,
  replacements: ReadonlyArray<{ replace: string; with: string }>,
): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((item) => {
    const str = String(item);
    const key = extractSpellKey(str);
    for (const rep of replacements) {
      if (key === extractSpellKey(rep.replace)) {
        return rep.with;
      }
    }
    return item;
  });
}

function removeSpellsFromList(list: unknown, toRemoveKeys: ReadonlySet<string>): unknown {
  if (!Array.isArray(list)) return list;
  return list.filter((item) => !toRemoveKeys.has(extractSpellKey(String(item))));
}

function applyWholeEntryModOp(
  target: Record<string, unknown>,
  op: Record<string, unknown>,
  warnings: ImportWarning[],
  entryName: string,
  kind: CompendiumKind,
): void {
  const mode = typeof op.mode === 'string' ? op.mode : '';

  switch (mode) {
    case 'addSkills': {
      if (op.skills && typeof op.skills === 'object' && !Array.isArray(op.skills)) {
        const cur =
          target.skill && typeof target.skill === 'object' && !Array.isArray(target.skill)
            ? { ...(target.skill as Record<string, unknown>) }
            : {};
        for (const [sk, val] of Object.entries(op.skills as Record<string, unknown>)) {
          if (typeof val === 'number') {
            cur[sk] = val >= 0 ? `+${val}` : String(val);
          } else if (typeof val === 'string') {
            cur[sk] = val;
          }
        }
        target.skill = cur;
      }
      return;
    }
    case 'addSpells': {
      const sc = ensureSpellcasting0(target);
      for (const flatKey of ['will', 'constant'] as const) {
        if (op[flatKey] !== undefined) {
          sc[flatKey] = mergeUniqueSpells(sc[flatKey], op[flatKey]);
        }
      }
      if (op.spells && typeof op.spells === 'object' && !Array.isArray(op.spells)) {
        const curSpells =
          sc.spells && typeof sc.spells === 'object' && !Array.isArray(sc.spells)
            ? { ...(sc.spells as Record<string, unknown>) }
            : {};
        for (const [lv, block] of Object.entries(op.spells as Record<string, unknown>)) {
          if (!block || typeof block !== 'object') continue;
          const b = block as Record<string, unknown>;
          const prev =
            curSpells[lv] && typeof curSpells[lv] === 'object'
              ? { ...(curSpells[lv] as Record<string, unknown>) }
              : {};
          if (typeof b.slots === 'number') prev.slots = b.slots;
          if (b.spells !== undefined) prev.spells = mergeUniqueSpells(prev.spells, b.spells);
          curSpells[lv] = prev;
        }
        sc.spells = curSpells;
      }
      for (const freqKey of ['daily', 'rest', 'ritual', 'weekly', 'yearly', 'charges'] as const) {
        if (op[freqKey] && typeof op[freqKey] === 'object' && !Array.isArray(op[freqKey])) {
          const curMap =
            sc[freqKey] && typeof sc[freqKey] === 'object' && !Array.isArray(sc[freqKey])
              ? { ...(sc[freqKey] as Record<string, unknown>) }
              : {};
          for (const [slotKey, spellArr] of Object.entries(op[freqKey] as Record<string, unknown>)) {
            curMap[slotKey] = mergeUniqueSpells(curMap[slotKey], spellArr);
          }
          sc[freqKey] = curMap;
        }
      }
      return;
    }
    case 'replaceSpells': {
      if (!Array.isArray(target.spellcasting) || !target.spellcasting[0] || typeof target.spellcasting[0] !== 'object') {
        return;
      }
      const sc = target.spellcasting[0] as Record<string, unknown>;
      const toRepArr = (val: unknown): Array<{ replace: string; with: string }> =>
        asArray(val as Record<string, unknown> | Record<string, unknown>[])
          .filter((r): r is { replace: string; with: string } => Boolean(r && typeof r.replace === 'string' && typeof r.with === 'string'));

      if (op.will !== undefined) {
        sc.will = applySpellReplacementsToList(sc.will, toRepArr(op.will));
      }
      if (op.constant !== undefined) {
        sc.constant = applySpellReplacementsToList(sc.constant, toRepArr(op.constant));
      }
      if (op.spells && typeof op.spells === 'object' && !Array.isArray(op.spells) && sc.spells && typeof sc.spells === 'object') {
        const curSpells = { ...(sc.spells as Record<string, unknown>) };
        for (const [lv, reps] of Object.entries(op.spells as Record<string, unknown>)) {
          const block = curSpells[lv];
          if (block && typeof block === 'object') {
            curSpells[lv] = {
              ...(block as Record<string, unknown>),
              spells: applySpellReplacementsToList((block as Record<string, unknown>).spells, toRepArr(reps)),
            };
          }
        }
        sc.spells = curSpells;
      }
      for (const freqKey of ['daily', 'rest', 'ritual', 'weekly', 'yearly', 'charges'] as const) {
        if (op[freqKey] && typeof op[freqKey] === 'object' && sc[freqKey] && typeof sc[freqKey] === 'object') {
          const curMap = { ...(sc[freqKey] as Record<string, unknown>) };
          for (const [slotKey, reps] of Object.entries(op[freqKey] as Record<string, unknown>)) {
            if (curMap[slotKey] !== undefined) {
              curMap[slotKey] = applySpellReplacementsToList(curMap[slotKey], toRepArr(reps));
            }
          }
          sc[freqKey] = curMap;
        }
      }
      if (typeof op.replace === 'string' && typeof op.with === 'string') {
        const flatRep = [{ replace: op.replace, with: op.with }];
        if (sc.will) sc.will = applySpellReplacementsToList(sc.will, flatRep);
        if (sc.constant) sc.constant = applySpellReplacementsToList(sc.constant, flatRep);
        if (sc.spells && typeof sc.spells === 'object') {
          for (const [lv, block] of Object.entries(sc.spells as Record<string, unknown>)) {
            if (block && typeof block === 'object') {
              (sc.spells as Record<string, unknown>)[lv] = {
                ...(block as Record<string, unknown>),
                spells: applySpellReplacementsToList((block as Record<string, unknown>).spells, flatRep),
              };
            }
          }
        }
        for (const freqKey of ['daily', 'rest', 'ritual'] as const) {
          if (sc[freqKey] && typeof sc[freqKey] === 'object') {
            for (const [k, arr] of Object.entries(sc[freqKey] as Record<string, unknown>)) {
              (sc[freqKey] as Record<string, unknown>)[k] = applySpellReplacementsToList(arr, flatRep);
            }
          }
        }
      }
      return;
    }
    case 'removeSpells': {
      if (!Array.isArray(target.spellcasting) || !target.spellcasting[0] || typeof target.spellcasting[0] !== 'object') {
        return;
      }
      const sc = target.spellcasting[0] as Record<string, unknown>;
      const toKeySet = (val: unknown): Set<string> =>
        new Set(asArray(val as string | string[]).map((s) => extractSpellKey(String(s))).filter(Boolean));

      if (op.will !== undefined) sc.will = removeSpellsFromList(sc.will, toKeySet(op.will));
      if (op.constant !== undefined) sc.constant = removeSpellsFromList(sc.constant, toKeySet(op.constant));
      if (op.spells && typeof op.spells === 'object' && !Array.isArray(op.spells) && sc.spells && typeof sc.spells === 'object') {
        const curSpells = { ...(sc.spells as Record<string, unknown>) };
        for (const [lv, arr] of Object.entries(op.spells as Record<string, unknown>)) {
          const block = curSpells[lv];
          if (block && typeof block === 'object') {
            curSpells[lv] = {
              ...(block as Record<string, unknown>),
              spells: removeSpellsFromList((block as Record<string, unknown>).spells, toKeySet(arr)),
            };
          }
        }
        sc.spells = curSpells;
      }
      for (const freqKey of ['daily', 'rest', 'ritual', 'weekly', 'yearly', 'charges'] as const) {
        if (op[freqKey] && typeof op[freqKey] === 'object' && !Array.isArray(op[freqKey]) && sc[freqKey] && typeof sc[freqKey] === 'object') {
          const curMap = { ...(sc[freqKey] as Record<string, unknown>) };
          for (const [slotKey, arr] of Object.entries(op[freqKey] as Record<string, unknown>)) {
            if (curMap[slotKey] !== undefined) {
              curMap[slotKey] = removeSpellsFromList(curMap[slotKey], toKeySet(arr));
            }
          }
          sc[freqKey] = curMap;
        }
      }
      const flatToRemove = Array.isArray(op.spells) ? op.spells : op.names ?? op.items;
      if (flatToRemove !== undefined) {
        const keys = toKeySet(flatToRemove);
        if (sc.will) sc.will = removeSpellsFromList(sc.will, keys);
        if (sc.constant) sc.constant = removeSpellsFromList(sc.constant, keys);
        if (sc.spells && typeof sc.spells === 'object') {
          for (const [lv, block] of Object.entries(sc.spells as Record<string, unknown>)) {
            if (block && typeof block === 'object') {
              (sc.spells as Record<string, unknown>)[lv] = {
                ...(block as Record<string, unknown>),
                spells: removeSpellsFromList((block as Record<string, unknown>).spells, keys),
              };
            }
          }
        }
        for (const freqKey of ['daily', 'rest', 'ritual'] as const) {
          if (sc[freqKey] && typeof sc[freqKey] === 'object') {
            for (const [k, arr] of Object.entries(sc[freqKey] as Record<string, unknown>)) {
              (sc[freqKey] as Record<string, unknown>)[k] = removeSpellsFromList(arr, keys);
            }
          }
        }
      }
      return;
    }
    case 'setProp': {
      if (typeof op.prop === 'string' && op.prop) {
        setNestedProp(target, op.prop, op.value);
      }
      return;
    }
    case 'remove': {
      const names = asArray(op.names ?? op.items).map((n) => String(n).toLowerCase()).filter(Boolean);
      const nameSet = new Set(names);
      for (const k of Object.keys(target)) {
        if (nameSet.has(k.toLowerCase())) delete target[k];
      }
      return;
    }
    default: {
      if (mode) {
        warnings.push({
          code: 'unsupported_mod',
          kind,
          entryName,
          message: `Skipped unsupported whole-entry _mod._ mode "${mode}" on "${entryName}"`,
        });
      }
    }
  }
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

  // Whole-entry `_` ops (`addSkills`, `addSpells`, `replaceSpells`, `removeSpells`, `setProp`, `remove`)
  if (prop === '_') {
    applyWholeEntryModOp(target, op, warnings, entryName, kind);
    return;
  }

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
    case 'appendIfNotExistsArr': {
      const cur = Array.isArray(target[prop]) ? [...(target[prop] as unknown[])] : [];
      for (const rawItem of asArray(op.items)) {
        const itemName = extractItemName(rawItem);
        const exists = cur.some((existing) => {
          if (typeof rawItem === 'string' && typeof existing === 'string') {
            return existing.trim().toLowerCase() === rawItem.trim().toLowerCase();
          }
          if (itemName) return extractItemName(existing) === itemName;
          return JSON.stringify(existing) === JSON.stringify(rawItem);
        });
        if (!exists) {
          cur.push(deepClone(rawItem));
        }
      }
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
    case 'remove': {
      const namesToRemove = new Set(
        asArray(op.names ?? op.items)
          .map((n) => {
            const extracted = extractItemName(n);
            return extracted || (typeof n === 'string' ? n.trim().toLowerCase() : '');
          })
          .filter(Boolean),
      );
      if (Array.isArray(target[prop])) {
        target[prop] = (target[prop] as unknown[]).filter((item) => {
          const nm = extractItemName(item);
          if (nm && namesToRemove.has(nm)) return false;
          if (typeof item === 'string' && namesToRemove.has(item.trim().toLowerCase())) return false;
          return true;
        });
      } else if (target[prop] && typeof target[prop] === 'object') {
        const rec = { ...(target[prop] as Record<string, unknown>) };
        for (const k of Object.keys(rec)) {
          if (namesToRemove.has(k.toLowerCase())) delete rec[k];
        }
        target[prop] = rec;
      }
      return;
    }
    case 'setProp': {
      if (typeof op.prop === 'string' && op.prop) {
        if (!target[prop] || typeof target[prop] !== 'object' || Array.isArray(target[prop])) {
          target[prop] = {};
        }
        setNestedProp(target[prop] as Record<string, unknown>, op.prop, op.value);
      } else if (op.value !== undefined) {
        target[prop] = deepClone(op.value);
      }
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

function applyModBlock(
  target: Record<string, unknown>,
  modBlock: Record<string, unknown>,
  warnings: ImportWarning[],
  entryName: string,
  kind: CompendiumKind,
): void {
  // Process `*` wildcard first, then specific fields, then whole-entry `_`
  const propEntries = Object.entries(modBlock).sort(([a], [b]) => {
    if (a === '*') return -1;
    if (b === '*') return 1;
    if (a === '_') return 1;
    if (b === '_') return -1;
    return 0;
  });
  for (const [prop, modVal] of propEntries) {
    const ops = Array.isArray(modVal) ? modVal : [modVal];
    for (const op of ops) {
      if (op && typeof op === 'object') {
        applySingleModOp(target, prop, op as Record<string, unknown>, warnings, entryName, kind);
      }
    }
  }
}

/**
 * Resolves multi-hop `_copy` + `_templates` + `_preserve` + `_mod` chains for a homogeneous array
 * of raw 5etools objects. Detects circular `_copy` chains cleanly without crashing or infinite recursion.
 */
export function resolveFiveEToolsCopies(
  rawItems: readonly Record<string, unknown>[],
  kind: CompendiumKind,
  warnings: ImportWarning[],
  externalBases: readonly Record<string, unknown>[] = [],
  copyOpts?: { externalTemplates?: readonly Record<string, unknown>[] },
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

  const tplByExact = new Map<string, Record<string, unknown>>();
  const tplByName = new Map<string, Record<string, unknown>>();
  for (const tpl of copyOpts?.externalTemplates ?? []) {
    if (typeof tpl.name !== 'string') continue;
    const src = typeof tpl.source === 'string' ? tpl.source : '';
    tplByExact.set(makeCopyKey(tpl.name, src), tpl);
    const nameKey = tpl.name.trim().toLowerCase();
    if (!tplByName.has(nameKey)) tplByName.set(nameKey, tpl);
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

    // Strip meta fields unless explicitly preserved via `_copy._preserve`
    const preserveSpec =
      copySpec._preserve && typeof copySpec._preserve === 'object'
        ? (copySpec._preserve as Record<string, unknown>)
        : {};
    if (!preserveSpec['*']) {
      for (const metaKey of COPY_STRIPPED_META_FIELDS) {
        if (!preserveSpec[metaKey]) {
          delete merged[metaKey];
        }
      }
    }

    // Apply `_copy._templates` (`bestiary/template.json` monsterTemplate[]) before entry's own `_mod`
    const templatesList = Array.isArray(copySpec._templates) ? copySpec._templates : [];
    const shortName =
      typeof raw.shortName === 'string' && raw.shortName.trim() ? raw.shortName.trim() : entryName;
    for (const tplRef of templatesList) {
      if (!tplRef || typeof tplRef !== 'object') continue;
      const tRef = tplRef as Record<string, unknown>;
      const tName = typeof tRef.name === 'string' ? tRef.name : '';
      const tSource = typeof tRef.source === 'string' ? tRef.source : '';
      const tpl =
        tplByExact.get(makeCopyKey(tName, tSource)) ??
        (tName ? tplByName.get(tName.trim().toLowerCase()) : undefined);
      if (!tpl) {
        warnings.push({
          code: 'missing_copy_target',
          kind,
          entryName,
          message: `Entry "${entryName}" references missing _template "${tName}" (${tSource || 'any source'})`,
        });
        continue;
      }
      const applyObj = tpl.apply;
      if (applyObj && typeof applyObj === 'object') {
        const expandedApply = replaceTemplatePlaceholders(
          deepClone(applyObj),
          entryName,
          shortName,
        ) as Record<string, unknown>;
        if (expandedApply._root && typeof expandedApply._root === 'object') {
          for (const [rk, rv] of Object.entries(expandedApply._root as Record<string, unknown>)) {
            if (rv === null) delete merged[rk];
            else merged[rk] = deepClone(rv);
          }
        }
        if (expandedApply._mod && typeof expandedApply._mod === 'object') {
          applyModBlock(merged, expandedApply._mod as Record<string, unknown>, warnings, entryName, kind);
        }
      }
    }

    // Apply `_mod` rules before direct overrides (per 5etools spec)
    const modBlock = copySpec._mod as Record<string, unknown> | undefined;
    if (modBlock && typeof modBlock === 'object') {
      applyModBlock(merged, modBlock, warnings, entryName, kind);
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
    const perDay: Record<string, string[]> = {};
    for (const freqField of ['daily', 'rest', 'ritual'] as const) {
      const freqObj = sc[freqField];
      if (freqObj && typeof freqObj === 'object' && !Array.isArray(freqObj)) {
        for (const [freqKey, arr] of Object.entries(freqObj as Record<string, unknown>)) {
          if (!Array.isArray(arr)) continue;
          const label = freqField === 'daily' ? freqKey : `${freqField}:${freqKey}`;
          const parsedSpells: string[] = [];
          for (const sp of arr) {
            const p = parseFiveEToolsString(String(sp));
            parsedSpells.push(p.text);
            for (const s of p.metadata.spells) pushUnique(allSpells, s);
          }
          if (parsedSpells.length > 0) perDay[label] = parsedSpells;
        }
      }
    }
    spellcasting = {
      ability: scAb,
      saveDc: dcVal,
      attackBonus: atkVal,
      ...(Object.keys(slots).length > 0 ? { slots } : {}),
      ...(atWill.length > 0 ? { atWill } : {}),
      ...(Object.keys(perDay).length > 0 ? { perDay } : {}),
      ...(spellsList.length > 0 ? { spells: spellsList } : {}),
    };
    const perDayText = Object.entries(perDay).map(([k, list]) => `${k}: ${list.join(', ')}`);
    traits.push({
      id: slugifyCompendiumId(scName, 'spellcasting'),
      name: scName,
      text: [header.text, ...atWill, ...spellsList, ...perDayText].filter(Boolean).join(' '),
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

  const monsterFacetTags: string[] = [];
  if (Array.isArray(raw.environment)) {
    for (const env of raw.environment) {
      if (typeof env === 'string' && env.trim()) {
        monsterFacetTags.push(`environment:${env.trim().toLowerCase()}`);
      }
    }
  }
  if (legendaryList.length > 0) monsterFacetTags.push('legendary');
  if (spellcasting) monsterFacetTags.push('spellcaster');

  const entry: CompendiumEntry<MonsterStatblock> = {
    id,
    kind: 'monster',
    packId,
    name,
    source,
    ...(monsterFacetTags.length > 0 ? { facetTags: normalizeFacetTags(monsterFacetTags) } : {}),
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

interface SpellNormalizeContext {
  spellSources?: FiveEToolsSpellSourcesMap;
  excludedSources: ReadonlySet<string>;
}

function lookupSpellSourceEntry(
  spellSources: FiveEToolsSpellSourcesMap | undefined,
  source: string,
  name: string,
): FiveEToolsSpellSourceEntry | undefined {
  if (!spellSources) return undefined;
  const bySrc =
    spellSources[source] ??
    Object.entries(spellSources).find(([k]) => k.toLowerCase() === source.toLowerCase())?.[1];
  if (!bySrc || typeof bySrc !== 'object') return undefined;
  return (
    bySrc[name] ??
    Object.entries(bySrc).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1]
  );
}

function normalize5etoolsSpell(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
  ctx?: SpellNormalizeContext,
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

  // Classes & subclasses (from inline `raw.classes` AND `spells/sources.json`, filtering out excluded 2024 sources)
  const excludedSources = ctx?.excludedSources ?? new Set<string>();
  const classes: string[] = [];
  const subclasses: string[] = [];
  const subclassTags: string[] = [];

  const addClassRef = (ref: unknown): void => {
    if (!ref || typeof ref !== 'object') return;
    const r = ref as Record<string, unknown>;
    const refName = typeof r.name === 'string' ? r.name.trim() : '';
    if (!refName) return;
    const refSrc = typeof r.source === 'string' ? r.source : undefined;
    const defSrc = typeof r.definedInSource === 'string' ? r.definedInSource : undefined;
    if (isSourceExcluded(refSrc, excludedSources) || isSourceExcluded(defSrc, excludedSources)) {
      return;
    }
    pushUnique(classes, refName);
  };

  const addSubclassRef = (ref: unknown): void => {
    if (!ref || typeof ref !== 'object') return;
    const r = ref as Record<string, unknown>;
    const cls = r.class as Record<string, unknown> | undefined;
    const sub = r.subclass as Record<string, unknown> | undefined;
    if (!cls || !sub) return;
    const clsName = typeof cls.name === 'string' ? cls.name.trim() : '';
    const subName = typeof sub.shortName === 'string' && sub.shortName.trim()
      ? sub.shortName.trim()
      : typeof sub.name === 'string'
        ? sub.name.trim()
        : '';
    if (!clsName || !subName) return;
    if (
      isSourceExcluded(typeof cls.source === 'string' ? cls.source : undefined, excludedSources) ||
      isSourceExcluded(typeof sub.source === 'string' ? sub.source : undefined, excludedSources)
    ) {
      return;
    }
    pushUnique(subclasses, `${clsName} (${subName})`);
    pushUnique(subclassTags, `${clsName.toLowerCase()}:${subName.toLowerCase()}`);
  };

  if (raw.classes && typeof raw.classes === 'object') {
    const cObj = raw.classes as Record<string, unknown>;
    if (Array.isArray(cObj.fromClassList)) {
      for (const c of cObj.fromClassList) addClassRef(c);
    }
    if (Array.isArray(cObj.fromClassListVariant)) {
      for (const c of cObj.fromClassListVariant) addClassRef(c);
    }
    if (Array.isArray(cObj.fromSubclass)) {
      for (const s of cObj.fromSubclass) addSubclassRef(s);
    }
  }

  const srcEntry = lookupSpellSourceEntry(ctx?.spellSources, source, name);
  if (srcEntry) {
    if (Array.isArray(srcEntry.class)) {
      for (const c of srcEntry.class) addClassRef(c);
    }
    if (Array.isArray(srcEntry.classVariant)) {
      for (const c of srcEntry.classVariant) addClassRef(c);
    }
    if (Array.isArray(srcEntry.subclass)) {
      for (const s of srcEntry.subclass) addSubclassRef(s);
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
    ...(subclasses.length > 0 ? { subclasses } : {}),
    description: descParsed.text || name,
    ...(higherParsed?.text ? { higherLevel: higherParsed.text } : {}),
    ...(saveThrow ? { save: { ability: saveThrow } } : {}),
    ...(firstDmg || dmgInflict
      ? { damage: { ...(firstDmg?.dice ? { dice: firstDmg.dice } : {}), ...(firstDmg?.damageType ?? dmgInflict ? { type: firstDmg?.damageType ?? dmgInflict } : {}) } }
      : {}),
    ...(descParsed.metadata.conditions.length > 0 ? { conditions: descParsed.metadata.conditions } : {}),
    source,
  };

  const classTags = normalizeClassTags([...classes, ...subclassTags]);
  const facetTags = normalizeFacetTags([
    ...(concentration ? ['concentration'] : []),
    ...(ritual ? ['ritual'] : []),
  ]);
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
    ...(facetTags.length > 0 ? { facetTags } : {}),
    summary,
    spellLevel: level,
    school,
    classTags,
    searchText: [name, school, source, ...classes, ...subclasses, data.description, data.higherLevel ?? ''].join(' '),
    data,
  };
}

const WEAPON_PROP_CODE_MAP: Readonly<Record<string, string>> = {
  A: 'ammunition',
  F: 'finesse',
  H: 'heavy',
  L: 'light',
  LD: 'loading',
  R: 'reach',
  S: 'special',
  T: 'thrown',
  '2H': 'two-handed',
  V: 'versatile',
};

function parseSignedInt(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  if (typeof val === 'string') {
    const parsed = Number.parseInt(val.trim(), 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseDiceTerms(formula: string): DiceTerm[] {
  const out: DiceTerm[] = [];
  const re = /([+-]?)\s*(\d+)d(\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(formula)) !== null) {
    const sign = m[1] === '-' ? -1 : 1;
    out.push({
      count: sign * Number.parseInt(m[2]!, 10),
      sides: Number.parseInt(m[3]!, 10),
    });
  }
  return out;
}

function expandMagicVariantTemplateVars(node: unknown, vars: Record<string, unknown>): unknown {
  if (typeof node === 'string') {
    return node.replace(/\{=([a-zA-Z0-9_]+)\}/g, (_m, key: string) => {
      const val = vars[key];
      if (val === undefined || val === null) return '';
      if (Array.isArray(val)) return val.map(String).join(', ');
      return String(val);
    });
  }
  if (Array.isArray(node)) {
    return node.map((child) => expandMagicVariantTemplateVars(child, vars));
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      out[k] = expandMagicVariantTemplateVars(v, vars);
    }
    return out;
  }
  return node;
}

function expandMagicVariantRaw(raw: Record<string, unknown>): Record<string, unknown> {
  const inherits =
    raw.inherits && typeof raw.inherits === 'object' && !Array.isArray(raw.inherits)
      ? (deepClone(raw.inherits) as Record<string, unknown>)
      : {};
  const merged: Record<string, unknown> = { ...inherits };
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'inherits' || k === 'entries') continue;
    merged[k] = deepClone(v);
  }
  if (!merged.source && typeof inherits.source === 'string') {
    merged.source = inherits.source;
  }
  const combinedEntries: unknown[] = [];
  if (Array.isArray(raw.entries)) combinedEntries.push(...deepClone(raw.entries));
  if (Array.isArray(inherits.entries)) combinedEntries.push(...deepClone(inherits.entries));
  if (combinedEntries.length > 0) {
    merged.entries = expandMagicVariantTemplateVars(combinedEntries, merged);
  }
  merged.__isMagicVariant = true;
  if (raw.requires !== undefined || raw.excludes !== undefined) {
    merged.__requiresFilter = raw.excludes !== undefined
      ? { requires: deepClone(raw.requires), excludes: deepClone(raw.excludes) }
      : deepClone(raw.requires);
  }
  return merged;
}

function inferCategoryFromRequires(requires: unknown): string | null {
  const reqs = Array.isArray(requires) ? requires : requires && typeof requires === 'object' ? [requires] : [];
  for (const r of reqs) {
    if (!r || typeof r !== 'object') continue;
    const rec = r as Record<string, unknown>;
    if (rec.weapon || rec.sword || rec.axe || rec.bow || rec.net || rec.crossbow || rec.dmgType) return 'weapon';
    if (rec.armor) return 'armor';
    if (typeof rec.type === 'string') {
      const t = rec.type.split('|')[0]!.toUpperCase();
      if (t === 'M' || t === 'R') return 'weapon';
      if (t === 'LA' || t === 'MA' || t === 'HA') return 'armor';
      if (t === 'S') return 'shield';
      if (t === 'RG') return 'ring';
      if (t === 'RD') return 'rod';
      if (t === 'WD') return 'wand';
      if (t === 'ST') return 'staff';
      if (t === 'P') return 'potion';
      if (t === 'SC') return 'scroll';
    }
  }
  return null;
}

function extractAttachedSpellNames(attachedSpells: unknown): Array<{ spell: string; consumes: 'pool' | 'nothing' }> {
  const results: Array<{ spell: string; consumes: 'pool' | 'nothing' }> = [];
  const seen = new Set<string>();

  const pushSpell = (rawStr: string, consumes: 'pool' | 'nothing'): void => {
    const clean = parseFiveEToolsString(rawStr).text.split('|')[0]!.trim();
    const key = clean.toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      results.push({ spell: clean, consumes });
    }
  };

  if (Array.isArray(attachedSpells)) {
    for (const s of attachedSpells) {
      if (typeof s === 'string') pushSpell(s, 'pool');
    }
  } else if (attachedSpells && typeof attachedSpells === 'object') {
    const walk = (node: unknown, consumes: 'pool' | 'nothing'): void => {
      if (typeof node === 'string') {
        pushSpell(node, consumes);
      } else if (Array.isArray(node)) {
        for (const item of node) walk(item, consumes);
      } else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          walk(v, k === 'will' ? 'nothing' : consumes);
        }
      }
    };
    walk(attachedSpells, 'pool');
  }
  return results;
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

  const typeCode = typeof raw.type === 'string' ? raw.type.split('|')[0]!.toUpperCase() : '';

  let category = 'gear';
  if (raw.weapon || raw.dmg1) category = 'weapon';
  else if (typeCode === 'S') category = 'shield';
  else if (raw.armor || raw.ac) category = 'armor';
  else if (raw.wondrous) category = 'wondrous';
  else if (typeCode) {
    if (typeCode === 'M' || typeCode === 'R') category = 'weapon';
    else if (typeCode === 'LA' || typeCode === 'MA' || typeCode === 'HA') category = 'armor';
    else if (typeCode === 'P') category = 'potion';
    else if (typeCode === 'RG') category = 'ring';
    else if (typeCode === 'RD') category = 'rod';
    else if (typeCode === 'SC') category = 'scroll';
    else if (typeCode === 'ST') category = 'staff';
    else if (typeCode === 'WD') category = 'wand';
  }
  if (category === 'gear' && raw.__requiresFilter !== undefined) {
    const inferred = inferCategoryFromRequires(
      (raw.__requiresFilter as Record<string, unknown>)?.requires ?? raw.__requiresFilter,
    );
    if (inferred) category = inferred;
  }

  const dmgTypeCode = typeof raw.dmgType === 'string' ? raw.dmgType.toUpperCase() : '';
  const damageType = DAMAGE_CODE_MAP[dmgTypeCode];

  // Weapon properties & range
  const rawProps = Array.isArray(raw.property) ? raw.property : [];
  const properties: string[] = [];
  for (const p of rawProps) {
    if (typeof p !== 'string') continue;
    const code = p.split('|')[0]!.toUpperCase();
    const mapped = WEAPON_PROP_CODE_MAP[code] ?? code.toLowerCase();
    if (mapped) pushUnique(properties, mapped);
  }

  let parsedRange: { normal: number; long?: number } | undefined;
  if (typeof raw.range === 'string') {
    const rm = /(\d+)\s*(?:\/\s*(\d+))?/.exec(raw.range);
    if (rm) {
      const normal = Number.parseInt(rm[1]!, 10);
      const long = rm[2] ? Number.parseInt(rm[2], 10) : undefined;
      parsedRange = long !== undefined ? { normal, long } : { normal };
    }
  }

  // Armor category & DEX cap
  let armorCategory: string | undefined;
  let dexBonus: boolean | undefined;
  let maxDexBonus: number | null | undefined;
  if (typeCode === 'LA') {
    armorCategory = 'light';
    dexBonus = true;
    maxDexBonus = null;
  } else if (typeCode === 'MA') {
    armorCategory = 'medium';
    dexBonus = true;
    maxDexBonus = 2;
  } else if (typeCode === 'HA') {
    armorCategory = 'heavy';
    dexBonus = false;
    maxDexBonus = 0;
  } else if (typeCode === 'S') {
    armorCategory = 'shield';
  }

  // Build `@table/engine` Effect[] union
  const effects: Effect[] = [];
  const attuneWhen: EffectWhen[] = raw.reqAttune ? ['attuned'] : [];

  const bonusAcVal = parseSignedInt(raw.bonusAc) ?? 0;
  if (typeof raw.ac === 'number' && Number.isFinite(raw.ac)) {
    if (typeCode === 'S') {
      effects.push({ type: 'ac.bonus', value: raw.ac + bonusAcVal, when: ['held'] });
    } else {
      effects.push({
        type: 'ac.base',
        base: raw.ac,
        dexCap: maxDexBonus === undefined ? null : maxDexBonus,
        allowsShield: true,
      });
      if (bonusAcVal !== 0) {
        effects.push({
          type: 'ac.bonus',
          value: bonusAcVal,
          ...(attuneWhen.length > 0 ? { when: attuneWhen } : {}),
        });
      }
    }
  } else if (bonusAcVal !== 0) {
    effects.push({
      type: 'ac.bonus',
      value: bonusAcVal,
      ...(attuneWhen.length > 0 ? { when: attuneWhen } : {}),
    });
  }

  const bonusSaveVal = parseSignedInt(raw.bonusSavingThrow);
  if (bonusSaveVal !== undefined && bonusSaveVal !== 0) {
    effects.push({ type: 'save.bonus', value: bonusSaveVal, deathSaves: false });
  }

  const bonusCheckVal = parseSignedInt(raw.bonusAbilityCheck);
  if (bonusCheckVal !== undefined && bonusCheckVal !== 0) {
    effects.push({ type: 'check.bonus', value: bonusCheckVal });
  }

  const bonusWeaponVal =
    parseSignedInt(raw.bonusWeapon) ??
    parseSignedInt(raw.bonusWeaponAttack) ??
    parseSignedInt(raw.bonusWeaponDamage) ??
    0;

  if (raw.dmg1 || (category === 'weapon' && bonusWeaponVal !== 0)) {
    const isRanged = typeCode === 'R' || (!properties.includes('thrown') && parsedRange !== undefined);
    const isThrown = properties.includes('thrown') && parsedRange !== undefined;
    const reachFt = properties.includes('reach') ? 10 : 5;
    const atkRange: AttackRange = isThrown && parsedRange
      ? { kind: 'thrown', reach: reachFt, normal: parsedRange.normal, long: parsedRange.long ?? parsedRange.normal }
      : isRanged && parsedRange
        ? { kind: 'ranged', normal: parsedRange.normal, long: parsedRange.long ?? parsedRange.normal }
        : { kind: 'melee', reach: reachFt };

    const dice = typeof raw.dmg1 === 'string' ? parseDiceTerms(raw.dmg1) : [];
    const profile: AttackProfile = {
      ability: properties.includes('finesse') ? 'finesse' : isRanged ? 'DEX' : 'STR',
      magicBonus: bonusWeaponVal,
      damage: dice,
      damageType: damageType ?? 'slashing',
      range: atkRange,
      properties,
      silvered: Boolean(raw.silver),
      ammunition: properties.includes('ammunition')
        ? (typeof raw.ammoType === 'string' ? slugifyCompendiumId(raw.ammoType, 'ammo') : 'arrows')
        : null,
    };
    effects.push({ type: 'attack', profile });
  }

  // Damage resistance
  if (raw.resist !== undefined) {
    const resistList = asArray(raw.resist as unknown);
    for (const r of resistList) {
      if (typeof r === 'string') {
        const low = r.trim().toLowerCase();
        if (low === 'all' || VALID_DAMAGE_TYPES.has(low as DamageType)) {
          effects.push({ type: 'resistance', damage: low as DamageType | 'all' });
        }
      } else if (r && typeof r === 'object') {
        const rec = r as Record<string, unknown>;
        for (const sub of asArray(rec.resist as unknown)) {
          if (typeof sub === 'string') {
            const low = sub.trim().toLowerCase();
            if (low === 'all' || VALID_DAMAGE_TYPES.has(low as DamageType)) {
              effects.push({ type: 'resistance', damage: low as DamageType | 'all' });
            }
          }
        }
      }
    }
  }

  // Speed (`modifySpeed` / `speed`)
  const pushSpeedEffect = (mode: 'walk' | 'fly' | 'swim' | 'climb', value: number, hover?: boolean): void => {
    if (!Number.isFinite(value) || value <= 0) return;
    effects.push({
      type: 'speed',
      mode,
      value,
      ...(hover ? { hover: true } : {}),
      ...(attuneWhen.length > 0 ? { when: attuneWhen } : {}),
    });
  };
  if (raw.modifySpeed && typeof raw.modifySpeed === 'object') {
    const ms = raw.modifySpeed as Record<string, unknown>;
    const hoverFlag = Boolean(ms.hover || (ms.give && typeof ms.give === 'object' && (ms.give as Record<string, unknown>).hover));
    for (const bucketKey of ['give', 'static'] as const) {
      const bucket = ms[bucketKey];
      if (bucket && typeof bucket === 'object') {
        for (const mode of ['walk', 'fly', 'swim', 'climb'] as const) {
          const val = (bucket as Record<string, unknown>)[mode];
          if (typeof val === 'number') pushSpeedEffect(mode, val, mode === 'fly' ? hoverFlag : undefined);
        }
      }
    }
    if (ms.equal && typeof ms.equal === 'object') {
      const eq = ms.equal as Record<string, unknown>;
      for (const mode of ['fly', 'swim', 'climb'] as const) {
        if (eq[mode] === 'walk') {
          pushSpeedEffect(mode, 30, mode === 'fly' ? hoverFlag : undefined);
        }
      }
    }
  }
  if (typeof raw.speed === 'number') {
    pushSpeedEffect('walk', raw.speed);
  } else if (raw.speed && typeof raw.speed === 'object') {
    const sp = raw.speed as Record<string, unknown>;
    const hover = Boolean(sp.canHover);
    for (const mode of ['walk', 'fly', 'swim', 'climb'] as const) {
      if (typeof sp[mode] === 'number') pushSpeedEffect(mode, sp[mode] as number, mode === 'fly' ? hover : undefined);
    }
  }

  // Senses (`darkvision`, `senses`)
  if (typeof raw.darkvision === 'number' && raw.darkvision > 0) {
    effects.push({ type: 'sense', sense: 'darkvision', range: raw.darkvision });
  }
  if (Array.isArray(raw.senses)) {
    for (const s of raw.senses) {
      if (typeof s !== 'string') continue;
      const sm = /(darkvision|blindsight|tremorsense|truesight)\s+(\d+)/i.exec(s);
      if (sm) {
        effects.push({
          type: 'sense',
          sense: sm[1]!.toLowerCase() as 'darkvision' | 'blindsight' | 'tremorsense' | 'truesight',
          range: Number.parseInt(sm[2]!, 10),
        });
      }
    }
  }

  // Attached spells
  if (raw.attachedSpells !== undefined) {
    for (const sp of extractAttachedSpellNames(raw.attachedSpells)) {
      effects.push({
        type: 'cast',
        spell: sp.spell,
        components: 'normal',
        consumes: sp.consumes,
      });
    }
  }

  // Structured metadata outside `@table/engine` Effect[] union
  const spellAttackBonus = parseSignedInt(raw.bonusSpellAttack);
  const spellSaveDcBonus = parseSignedInt(raw.bonusSpellSaveDc);
  const concentrationSaveBonus = parseSignedInt(raw.bonusSavingThrowConcentration);

  let abilityOverride: Record<string, number> | undefined;
  if (raw.ability && typeof raw.ability === 'object') {
    const abObj = raw.ability as Record<string, unknown>;
    const staticMap =
      abObj.static && typeof abObj.static === 'object'
        ? (abObj.static as Record<string, unknown>)
        : abObj;
    const parsedAb: Record<string, number> = {};
    for (const [k, v] of Object.entries(staticMap)) {
      const abKey = ABILITY_MAP[k.toLowerCase()];
      if (abKey && typeof v === 'number' && Number.isFinite(v)) {
        parsedAb[abKey] = v;
      }
    }
    if (Object.keys(parsedAb).length > 0) abilityOverride = parsedAb;
  }

  let attunementRequirement: string | undefined;
  if (typeof raw.reqAttune === 'string' && raw.reqAttune.trim()) {
    attunementRequirement = raw.reqAttune.trim();
  } else if (Array.isArray(raw.reqAttuneTags) && raw.reqAttuneTags.length > 0) {
    const parts: string[] = [];
    for (const tagObj of raw.reqAttuneTags) {
      if (tagObj && typeof tagObj === 'object') {
        for (const v of Object.values(tagObj as Record<string, unknown>)) {
          if (typeof v === 'string' && v.trim()) parts.push(v.trim());
        }
      }
    }
    if (parts.length > 0) attunementRequirement = `by ${parts.join(' or ')}`;
  }

  const charges =
    typeof raw.charges === 'number' && Number.isFinite(raw.charges) && raw.charges > 0
      ? { max: raw.charges, recharge: typeof raw.recharge === 'string' && raw.recharge ? raw.recharge : 'dawn' }
      : undefined;

  const lootTables = Array.isArray(raw.lootTables)
    ? raw.lootTables.map((t) => String(t)).filter(Boolean)
    : undefined;

  const data: CompendiumItem = {
    id,
    name,
    category,
    rarity,
    ...(raw.reqAttune ? { attunement: raw.reqAttune === true ? true : String(raw.reqAttune) } : {}),
    ...(attunementRequirement ? { attunementRequirement } : {}),
    ...(typeof raw.value === 'number' ? { costGp: Math.round((raw.value / 100) * 100) / 100 } : {}),
    ...(typeof raw.weight === 'number' ? { weight: raw.weight } : {}),
    ...(typeof raw.dmg1 === 'string' ? { damage: raw.dmg1 } : {}),
    ...(damageType ? { damageType } : {}),
    ...(typeof raw.dmg2 === 'string' ? { versatileDamage: raw.dmg2 } : {}),
    ...(properties.length > 0 ? { properties } : {}),
    ...(parsedRange ? { range: parsedRange } : {}),
    ...(armorCategory ? { armorCategory } : {}),
    ...(typeof raw.ac === 'number' ? { acBase: raw.ac } : {}),
    ...(dexBonus !== undefined ? { dexBonus } : {}),
    ...(maxDexBonus !== undefined ? { maxDexBonus } : {}),
    ...(spellAttackBonus !== undefined ? { spellAttackBonus } : {}),
    ...(spellSaveDcBonus !== undefined ? { spellSaveDcBonus } : {}),
    ...(concentrationSaveBonus !== undefined ? { concentrationSaveBonus } : {}),
    ...(abilityOverride ? { abilityOverride } : {}),
    ...(charges ? { charges } : {}),
    ...(raw.__requiresFilter !== undefined ? { requiresFilter: raw.__requiresFilter } : {}),
    ...(lootTables && lootTables.length > 0 ? { lootTables } : {}),
    ...(effects.length > 0 ? { effects } : {}),
    description: parsedDesc.text || `${name} (${rarity} ${category}).`,
    source,
  };

  const facetTags = normalizeFacetTags([
    category,
    ...(raw.reqAttune ? ['attunement'] : []),
    ...(raw.__isMagicVariant ? ['magic-variant'] : []),
  ]);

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
    ...(facetTags.length > 0 ? { facetTags } : {}),
    summary,
    rarity,
    searchText: [name, category, rarity, source, data.damage ?? '', data.damageType ?? '', data.description].join(' '),
    data,
  };
}

const OPTIONAL_FEATURE_FACET_MAP: Readonly<Record<string, string>> = {
  EI: 'invocation',
  MM: 'metamagic',
  AI: 'infusion',
  'FS:F': 'fighting-style',
  'FS:P': 'fighting-style',
  'FS:R': 'fighting-style',
  'FS:B': 'fighting-style',
  FS: 'fighting-style',
  'MV:B': 'maneuver',
  AS: 'arcane-shot',
  ED: 'elemental-discipline',
  PB: 'pact-boon',
  RN: 'rune',
  TT: 'trick-shot',
};

function inferOptionalFeatureClassName(codes: string[]): string {
  for (const code of codes) {
    const up = code.toUpperCase();
    if (up === 'EI' || up === 'PB') return 'Warlock';
    if (up === 'MM') return 'Sorcerer';
    if (up === 'AI') return 'Artificer';
    if (up === 'FS:F' || up === 'MV:B' || up === 'AS' || up === 'RN') return 'Fighter';
    if (up === 'FS:P') return 'Paladin';
    if (up === 'FS:R') return 'Ranger';
    if (up === 'FS:B') return 'Bard';
    if (up === 'ED') return 'Monk';
  }
  return 'Optional Feature';
}

function normalize5etoolsOptionalFeature(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
): CompendiumEntry<CompendiumClassOption | CompendiumFeat> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'feat', message: 'Optional feature missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const featureTypes = asArray(raw.featureType as string | string[]).map((f) => String(f).trim()).filter(Boolean);
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const brief = parsed.text || `${name} (${source}).`;

  // Extract prerequisite level & pact if present
  let minLevel: number | undefined;
  let reqPact: string | undefined;
  let prereqText: string | undefined;
  if (Array.isArray(raw.prerequisite) && raw.prerequisite.length > 0) {
    const p0 = raw.prerequisite[0] as Record<string, unknown>;
    if (p0 && typeof p0 === 'object') {
      if (typeof p0.level === 'number') minLevel = p0.level;
      else if (p0.level && typeof p0.level === 'object' && typeof (p0.level as Record<string, unknown>).level === 'number') {
        minLevel = (p0.level as Record<string, unknown>).level as number;
      }
      if (typeof p0.pact === 'string') reqPact = p0.pact;
      if (typeof p0.otherSummary === 'object' && p0.otherSummary && typeof (p0.otherSummary as Record<string, unknown>).entry === 'string') {
        prereqText = parseFiveEToolsString((p0.otherSummary as Record<string, unknown>).entry as string).text;
      }
    }
  }

  let optionKind: CompendiumClassOption['optionKind'] | null = null;
  for (const ft of featureTypes) {
    const up = ft.toUpperCase();
    if (up === 'EI') {
      optionKind = 'invocation';
      break;
    }
    if (up === 'MM') {
      optionKind = 'metamagic';
      break;
    }
    if (up === 'AI') {
      optionKind = 'infusion';
      break;
    }
    if (up === 'FS' || up.startsWith('FS:')) {
      optionKind = 'fighting_style';
      break;
    }
  }

  const className = inferOptionalFeatureClassName(featureTypes);
  const facetTags = normalizeFacetTags([
    'optional-feature',
    ...featureTypes.map((ft) => OPTIONAL_FEATURE_FACET_MAP[ft.toUpperCase()] ?? slugifyCompendiumId(ft, 'opt')),
  ]);

  if (optionKind) {
    const id = slugifyCompendiumId(name, optionKind);
    const data: CompendiumClassOption = {
      id,
      name,
      optionKind,
      className,
      ...(minLevel !== undefined ? { minLevel } : {}),
      ...(reqPact ? { reqPact } : {}),
      brief,
      source,
    };
    return {
      id,
      kind: optionKind,
      packId,
      name,
      source,
      facetTags,
      classTags: normalizeClassTags([className]),
      summary: formatCompendiumSummary({ kind: optionKind, name, source, data: data as unknown as Record<string, unknown> }),
      searchText: `${name} ${optionKind} ${className} ${source} ${brief}`,
      data,
    };
  }

  // Non-EI/MM/AI/FS optional features (MV:B, AS, ED, PB, RN, TT, etc.) -> `feat` with descriptive facetTags
  const id = slugifyCompendiumId(name, 'feat');
  const prerequisite =
    prereqText ??
    ([minLevel ? `Level ${minLevel}+` : '', reqPact ? `Pact of the ${reqPact}` : ''].filter(Boolean).join(', ') || undefined);
  const data: CompendiumFeat = {
    id,
    name,
    brief,
    ...(prerequisite ? { prerequisite } : {}),
    source,
  };
  return {
    id,
    kind: 'feat',
    packId,
    name,
    source,
    facetTags,
    ...(className !== 'Optional Feature' ? { classTags: normalizeClassTags([className]) } : {}),
    summary: formatCompendiumSummary({ kind: 'feat', name, source, data: data as unknown as Record<string, unknown> }),
    searchText: `${name} ${facetTags.join(' ')} ${className} ${source} ${brief}`,
    data,
  };
}

function normalize5etoolsCondition(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
): CompendiumEntry<CompendiumCondition> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'condition', message: 'Condition missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'condition');
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const description = parsed.text || `${name} condition (${source}).`;
  const data: CompendiumCondition = { id, name, description, source };
  return {
    id,
    kind: 'condition',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'condition', name, source, data: data as unknown as Record<string, unknown> }),
    searchText: `${name} condition ${source} ${description}`,
    data,
  };
}

function normalize5etoolsRule(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
): CompendiumEntry<CompendiumRule> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    warnings.push({ code: 'validation_failed', kind: 'rule', message: 'Rule missing valid name' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const id = slugifyCompendiumId(name, 'rule');
  const category = typeof raw.ruleType === 'string' ? raw.ruleType : 'Variant Rule';
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const description = parsed.text || `${name} rule (${source}).`;
  const data: CompendiumRule = { id, name, category, description, source };
  return {
    id,
    kind: 'rule',
    packId,
    name,
    source,
    summary: formatCompendiumSummary({ kind: 'rule', name, source, data: data as unknown as Record<string, unknown> }),
    searchText: `${name} ${category} ${source} ${description}`,
    data,
  };
}

interface IndexedClassFeature {
  name: string;
  className: string;
  classSource: string;
  source: string;
  level: number;
  summary: string;
  subclassShortName?: string;
  subclassSource?: string;
}

function normalizeFeatureKeyPart(v: unknown, fallback = ''): string {
  return typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : fallback;
}

function indexClassFeatureRecord(raw: Record<string, unknown>, isSubclass: boolean): IndexedClassFeature | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const className = typeof raw.className === 'string' ? raw.className.trim() : '';
  if (!name || !className) return null;
  const level = typeof raw.level === 'number' && Number.isFinite(raw.level) ? Math.max(1, Math.min(20, Math.round(raw.level))) : 1;
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const classSource = typeof raw.classSource === 'string' && raw.classSource.trim() ? raw.classSource.trim() : 'PHB';
  const parsed = parseFiveEToolsEntries(raw.entries ?? '');
  const summary = parsed.text.trim() || `${name} (level ${level}).`;
  const base: IndexedClassFeature = {
    name,
    className,
    classSource,
    source,
    level,
    summary,
  };
  if (isSubclass) {
    const scShort = typeof raw.subclassShortName === 'string' ? raw.subclassShortName.trim() : '';
    const scSrc = typeof raw.subclassSource === 'string' && raw.subclassSource.trim() ? raw.subclassSource.trim() : source;
    if (scShort) {
      base.subclassShortName = scShort;
      base.subclassSource = scSrc;
    }
  }
  return base;
}

function parseClassFeatureUid(ref: unknown, defaultClass: string, defaultClassSource: string): {
  name: string;
  className: string;
  classSource: string;
  level: number;
} | null {
  const rawStr = typeof ref === 'string' ? ref : ref && typeof ref === 'object' && typeof (ref as Record<string, unknown>).classFeature === 'string' ? String((ref as Record<string, unknown>).classFeature) : '';
  if (!rawStr) return null;
  const parts = rawStr.split('|');
  const name = (parts[0] ?? '').trim();
  if (!name) return null;
  const className = (parts[1] ?? '').trim() || defaultClass;
  const classSource = (parts[2] ?? '').trim() || defaultClassSource;
  const level = Number.parseInt((parts[3] ?? '').trim(), 10);
  return {
    name,
    className,
    classSource,
    level: Number.isFinite(level) ? level : 1,
  };
}

function normalize5etoolsClass(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
  indexedClassFeatures: readonly IndexedClassFeature[] = [],
): CompendiumEntry<CompendiumClass> | null {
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

  // Match classFeature[] records either by explicit classFeatures[] UIDs or by className + classSource
  const classKey = normalizeFeatureKeyPart(name);
  const srcKey = normalizeFeatureKeyPart(source, 'phb');
  const byUid = new Map<string, IndexedClassFeature>();
  for (const cf of indexedClassFeatures) {
    if (normalizeFeatureKeyPart(cf.className) !== classKey) continue;
    const cfKey = `${normalizeFeatureKeyPart(cf.name)}|${cf.level}|${normalizeFeatureKeyPart(cf.classSource, 'phb')}`;
    if (!byUid.has(cfKey) || normalizeFeatureKeyPart(cf.source) === srcKey) {
      byUid.set(cfKey, cf);
    }
  }

  const attached: Array<{ level: number; name: string; summary: string }> = [];
  const seen = new Set<string>();
  const pushFeat = (level: number, featName: string, summary: string): void => {
    const k = `${level}|${featName.toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    attached.push({ level, name: featName, summary });
  };

  if (Array.isArray(raw.classFeatures)) {
    for (const ref of raw.classFeatures) {
      const parsed = parseClassFeatureUid(ref, name, source);
      if (!parsed) continue;
      const exact =
        byUid.get(`${normalizeFeatureKeyPart(parsed.name)}|${parsed.level}|${normalizeFeatureKeyPart(parsed.classSource, 'phb')}`) ??
        indexedClassFeatures.find(
          (cf) =>
            normalizeFeatureKeyPart(cf.className) === normalizeFeatureKeyPart(parsed.className) &&
            normalizeFeatureKeyPart(cf.name) === normalizeFeatureKeyPart(parsed.name) &&
            cf.level === parsed.level,
        );
      pushFeat(parsed.level, exact?.name ?? parsed.name, exact?.summary ?? `${parsed.name} (level ${parsed.level}).`);
    }
  }
  // Also attach any remaining classFeature[] rows targeting this class/source directly
  for (const cf of indexedClassFeatures) {
    if (normalizeFeatureKeyPart(cf.className) !== classKey) continue;
    if (normalizeFeatureKeyPart(cf.classSource, 'phb') !== srcKey && attached.length > 0) continue;
    pushFeat(cf.level, cf.name, cf.summary);
  }
  attached.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  const featureSearch = attached.map((f) => `${f.name} ${f.summary.slice(0, 180)}`).join(' ');
  const data: CompendiumClass = {
    id,
    name,
    hitDie: hd,
    saves,
    ...(typeof raw.subclassTitle === 'string' ? { subclassTitle: raw.subclassTitle } : {}),
    ...(attached.length > 0 ? { features: attached } : {}),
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
    searchText: `${name} d${hd} ${saves.join(' ')} ${source} ${featureSearch}`.trim(),
    data,
  };
}

function normalize5etoolsSubclass(
  raw: Record<string, unknown>,
  packId: string,
  warnings: ImportWarning[],
  indexedSubclassFeatures: readonly IndexedClassFeature[] = [],
): CompendiumEntry<CompendiumSubclass> | null {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const className = typeof raw.className === 'string' ? raw.className.trim() : '';
  if (!name || !className) {
    warnings.push({ code: 'validation_failed', kind: 'subclass', entryName: name || '<unnamed>', message: 'Subclass missing name or className' });
    return null;
  }
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : '5etools';
  const shortName = typeof raw.shortName === 'string' && raw.shortName.trim() ? raw.shortName.trim() : name;
  const classId = slugifyCompendiumId(className, 'class');
  const id = `${classId}-${slugifyCompendiumId(name, 'subclass')}`;

  const classKey = normalizeFeatureKeyPart(className);
  const shortKey = normalizeFeatureKeyPart(shortName);
  const nameKey = normalizeFeatureKeyPart(name);
  const srcKey = normalizeFeatureKeyPart(source);

  const attached: Array<{ level: number; name: string; summary: string }> = [];
  const seen = new Set<string>();
  const pushFeat = (level: number, featName: string, summary: string): void => {
    const k = `${level}|${featName.toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    attached.push({ level, name: featName, summary });
  };

  // Match subclassFeature[] entries by className + subclassShortName (+ source preference)
  const matching = indexedSubclassFeatures.filter((sf) => {
    if (normalizeFeatureKeyPart(sf.className) !== classKey) return false;
    const sfShort = normalizeFeatureKeyPart(sf.subclassShortName);
    if (sfShort !== shortKey && sfShort !== nameKey) return false;
    const sfSrc = normalizeFeatureKeyPart(sf.subclassSource ?? sf.source);
    return sfSrc === srcKey || !sfSrc;
  });

  if (Array.isArray(raw.subclassFeatures)) {
    for (const ref of raw.subclassFeatures) {
      const refStr = typeof ref === 'string' ? ref : ref && typeof ref === 'object' && typeof (ref as Record<string, unknown>).subclassFeature === 'string' ? String((ref as Record<string, unknown>).subclassFeature) : '';
      if (!refStr) continue;
      const parts = refStr.split('|');
      const featName = (parts[0] ?? '').trim();
      if (!featName) continue;
      const lvl = Number.parseInt((parts[5] ?? parts[4] ?? '').trim(), 10);
      const level = Number.isFinite(lvl) ? lvl : 3;
      const match = matching.find((sf) => normalizeFeatureKeyPart(sf.name) === normalizeFeatureKeyPart(featName) && sf.level === level)
        ?? matching.find((sf) => normalizeFeatureKeyPart(sf.name) === normalizeFeatureKeyPart(featName));
      pushFeat(match?.level ?? level, match?.name ?? featName, match?.summary ?? `${featName} (level ${level}).`);
    }
  }
  for (const sf of matching) {
    pushFeat(sf.level, sf.name, sf.summary);
  }
  attached.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  const parsedBrief = parseFiveEToolsEntries(raw.entries ?? '').text.trim();
  const brief = parsedBrief || (attached[0]?.summary.slice(0, 220) ?? `${className} subclass (${source}).`);
  const featureSearch = attached.map((f) => `${f.name} ${f.summary.slice(0, 180)}`).join(' ');
  const data: CompendiumSubclass = {
    id,
    name,
    className,
    classId,
    brief,
    ...(attached.length > 0 ? { features: attached } : {}),
    source,
  };
  return {
    id,
    kind: 'subclass',
    packId,
    name,
    source,
    canonicalSlug: id,
    summary: formatCompendiumSummary({ kind: 'subclass', name, source, data: data as unknown as Record<string, unknown> }),
    classTags: normalizeClassTags([className, classId]),
    searchText: `${name} ${shortName} ${className} ${source} ${brief} ${featureSearch}`.trim(),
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
// Deterministic Reprint `id` Disambiguation & Canonical Slugs
// -----------------------------------------------------------------------------

const CORE_BOOK_PRIORITY: Readonly<Record<string, number>> = {
  MM: 0,
  PHB: 1,
  DMG: 2,
  SRD: 3,
  'SRD 5.1': 3,
  BASICRULES: 4,
  'BASIC RULES': 4,
};

function disambiguateReprintEntries(
  rawEntries: CompendiumEntry[],
  sourceTierOverrides?: Readonly<Record<string, CompendiumSourceTier>>,
): CompendiumEntry[] {
  // Stamp sourceTier and canonicalSlug on every entry
  const tagged = rawEntries.map((entry) => {
    const sourceTier = entry.sourceTier ?? classifySourceTier(entry.source, sourceTierOverrides);
    const canonicalSlug = entry.canonicalSlug ?? slugifyCompendiumId(entry.name, entry.kind);
    return {
      ...entry,
      sourceTier,
      canonicalSlug,
    };
  });

  // Group by `(kind, canonicalSlug)`
  const groups = new Map<string, CompendiumEntry[]>();
  for (const entry of tagged) {
    const key = `${entry.kind}:${entry.canonicalSlug}`;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push(entry);
  }

  const finalEntries: CompendiumEntry[] = [];
  const usedKeys = new Set<string>();

  for (const group of groups.values()) {
    group.sort((a, b) => {
      const tDiff = (a.sourceTier ?? 3) - (b.sourceTier ?? 3);
      if (tDiff !== 0) return tDiff;
      const pA = CORE_BOOK_PRIORITY[a.source.toUpperCase()] ?? 5;
      const pB = CORE_BOOK_PRIORITY[b.source.toUpperCase()] ?? 5;
      if (pA !== pB) return pA - pB;
      return a.source.toLowerCase().localeCompare(b.source.toLowerCase());
    });

    for (let i = 0; i < group.length; i++) {
      const entry = group[i]!;
      const canonical = entry.canonicalSlug!;
      let assignedId = i === 0 ? canonical : `${canonical}--${slugifyCompendiumId(entry.source, 'src')}`;

      if (usedKeys.has(`${entry.kind}:${assignedId}`)) {
        let suffix = 2;
        while (usedKeys.has(`${entry.kind}:${assignedId}--${suffix}`)) {
          suffix++;
        }
        assignedId = `${assignedId}--${suffix}`;
      }
      usedKeys.add(`${entry.kind}:${assignedId}`);

      const updatedData =
        entry.data && typeof entry.data === 'object' && 'id' in entry.data
          ? { ...(entry.data as Record<string, unknown>), id: assignedId }
          : entry.data;

      finalEntries.push({
        ...entry,
        id: assignedId,
        data: updatedData,
      });
    }
  }

  return finalEntries;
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
  const edition: '2014' | 'all' = opts.edition ?? '2014';

  const excludedSources = new Set<string>();
  if (edition === '2014') {
    for (const s of DEFAULT_2024_EXCLUDED_SOURCES) excludedSources.add(s);
  }
  if (opts.excludedSources) {
    for (const s of opts.excludedSources) {
      if (s.trim()) excludedSources.add(s.trim().toUpperCase());
    }
  }

  const sourceTierOverrides: Record<string, CompendiumSourceTier> = {
    ...(opts.sourceTiers ?? {}),
  };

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
            contentHash: opts.contentHash ?? sha256Hex(`${packId}:empty`),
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

  // Extract optional book/adventure metadata if passed inline
  for (const doc of docs) {
    if (Array.isArray(doc.book)) {
      for (const b of doc.book) {
        if (!b || typeof b !== 'object') continue;
        const rec = b as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim().toUpperCase() : '';
        if (!id) continue;
        const published = typeof rec.published === 'string' ? rec.published : '';
        if (edition === '2014' && published >= '2024-09-01') {
          excludedSources.add(id);
        } else if (sourceTierOverrides[id] === undefined) {
          sourceTierOverrides[id] = classifySourceTier(id) === 1 ? 1 : 2;
        }
      }
    }
    if (Array.isArray(doc.adventure)) {
      for (const a of doc.adventure) {
        if (!a || typeof a !== 'object') continue;
        const rec = a as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim().toUpperCase() : '';
        if (!id) continue;
        const published = typeof rec.published === 'string' ? rec.published : '';
        if (edition === '2014' && published >= '2024-09-01') {
          excludedSources.add(id);
        } else if (sourceTierOverrides[id] === undefined) {
          sourceTierOverrides[id] = 3;
        }
      }
    }
  }

  const pooledTemplates: Record<string, unknown>[] = [...(opts.externalTemplates ?? [])];
  const buckets = {
    monster: [] as Record<string, unknown>[],
    spell: [] as Record<string, unknown>[],
    item: [] as Record<string, unknown>[],
    class: [] as Record<string, unknown>[],
    subclass: [] as Record<string, unknown>[],
    classFeature: [] as Record<string, unknown>[],
    subclassFeature: [] as Record<string, unknown>[],
    race: [] as Record<string, unknown>[],
    feat: [] as Record<string, unknown>[],
    background: [] as Record<string, unknown>[],
    optionalfeature: [] as Record<string, unknown>[],
    condition: [] as Record<string, unknown>[],
    rule: [] as Record<string, unknown>[],
  };

  let totalRaw = 0;

  const collect = (
    arr: unknown,
    target: Record<string, unknown>[],
    transform?: (rec: Record<string, unknown>) => Record<string, unknown>,
  ): void => {
    if (!Array.isArray(arr)) return;
    for (const rec of arr) {
      totalRaw++;
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
        warnings.push({ code: 'validation_failed', message: 'Skipped non-object entry in 5etools array' });
        continue;
      }
      const obj = rec as Record<string, unknown>;
      if (isEntryExcludedByEdition(obj, edition, excludedSources)) {
        continue;
      }
      target.push(transform ? transform(obj) : obj);
    }
  };

  for (const doc of docs) {
    if (Array.isArray(doc.monsterTemplate)) {
      for (const tpl of doc.monsterTemplate) {
        if (tpl && typeof tpl === 'object' && !Array.isArray(tpl)) {
          pooledTemplates.push(tpl as Record<string, unknown>);
        }
      }
    }
    collect(doc.monster, buckets.monster);
    collect(doc.spell, buckets.spell);
    collect(doc.item, buckets.item);
    collect(doc.baseitem, buckets.item);
    collect(doc.magicvariant, buckets.item, expandMagicVariantRaw);
    collect(doc.class, buckets.class);
    collect(doc.subclass, buckets.subclass);
    collect(doc.classFeature, buckets.classFeature);
    collect(doc.subclassFeature, buckets.subclassFeature);
    collect(doc.race, buckets.race);
    collect(doc.feat, buckets.feat);
    collect(doc.background, buckets.background);
    collect(doc.optionalfeature, buckets.optionalfeature);
    collect(doc.condition, buckets.condition);
    collect(doc.disease, buckets.condition);
    collect(doc.status, buckets.condition);
    collect(doc.variantrule, buckets.rule);
  }

  const rawEntries: CompendiumEntry[] = [];

  const filterResolvedEdition = (resolved: Record<string, unknown>[]): Record<string, unknown>[] =>
    resolved.filter((rec) => !isEntryExcludedByEdition(rec, edition, excludedSources));

  // Resolve and index classFeature[] and subclassFeature[] before normalizing classes/subclasses
  const resolvedClassFeatureRecs =
    buckets.classFeature.length > 0
      ? filterResolvedEdition(
          resolveFiveEToolsCopies(buckets.classFeature, 'class', warnings, [], { externalTemplates: pooledTemplates }),
        )
      : [];
  const indexedClassFeatures: IndexedClassFeature[] = resolvedClassFeatureRecs
    .map((rec) => indexClassFeatureRecord(rec, false))
    .filter((x): x is IndexedClassFeature => x !== null);

  const resolvedSubclassFeatureRecs =
    buckets.subclassFeature.length > 0
      ? filterResolvedEdition(
          resolveFiveEToolsCopies(buckets.subclassFeature, 'subclass', warnings, [], { externalTemplates: pooledTemplates }),
        )
      : [];
  const indexedSubclassFeatures: IndexedClassFeature[] = resolvedSubclassFeatureRecs
    .map((rec) => indexClassFeatureRecord(rec, true))
    .filter((x): x is IndexedClassFeature => x !== null);

  const processBucket = <T>(
    bucketKey: keyof typeof buckets,
    copyKind: CompendiumKind,
    normalizer: (raw: Record<string, unknown>, packId: string, warnings: ImportWarning[]) => CompendiumEntry<T> | null,
    externalBaseList: readonly Record<string, unknown>[] = [],
  ): void => {
    const rawList = buckets[bucketKey];
    if (rawList.length === 0) return;
    const resolved = filterResolvedEdition(
      resolveFiveEToolsCopies(rawList, copyKind, warnings, externalBaseList, {
        externalTemplates: pooledTemplates,
      }),
    );
    for (const rec of resolved) {
      const entry = normalizer(rec, packId, warnings);
      if (entry) rawEntries.push(entry as CompendiumEntry);
    }
  };

  processBucket('monster', 'monster', normalize5etoolsMonster, opts.externalBases?.monster);
  processBucket(
    'spell',
    'spell',
    (rec, pid, w) => normalize5etoolsSpell(rec, pid, w, { spellSources: opts.spellSources, excludedSources }),
    opts.externalBases?.spell,
  );
  processBucket('item', 'item', normalize5etoolsItem, opts.externalBases?.item);
  processBucket(
    'class',
    'class',
    (rec, pid, w) => normalize5etoolsClass(rec, pid, w, indexedClassFeatures),
    opts.externalBases?.class,
  );
  processBucket(
    'subclass',
    'subclass',
    (rec, pid, w) => normalize5etoolsSubclass(rec, pid, w, indexedSubclassFeatures),
    opts.externalBases?.subclass,
  );
  processBucket('race', 'race', normalize5etoolsRace, opts.externalBases?.race);
  processBucket('feat', 'feat', normalize5etoolsFeat, opts.externalBases?.feat);
  processBucket('background', 'background', normalize5etoolsBackground, opts.externalBases?.background);
  processBucket('optionalfeature', 'feat', normalize5etoolsOptionalFeature);
  processBucket('condition', 'condition', normalize5etoolsCondition, opts.externalBases?.condition);
  processBucket('rule', 'rule', normalize5etoolsRule, opts.externalBases?.rule);

  const entries = disambiguateReprintEntries(rawEntries, sourceTierOverrides);

  const countsByKind: Partial<Record<CompendiumKind, number>> = {};
  for (const entry of entries) {
    countsByKind[entry.kind] = (countsByKind[entry.kind] ?? 0) + 1;
  }

  const skippedCount = Math.max(0, totalRaw - entries.length);
  const version = opts.version ?? '1.0.0';
  const contentHash =
    opts.contentHash ??
    sha256Hex(
      JSON.stringify({
        packId,
        version,
        entries: entries.map((e) => [e.kind, e.id, e.source, e.sourceTier, e.name]),
      }),
    );

  return {
    pack: {
      pack: {
        id: packId,
        name: packName,
        sourceFormat: '5etools',
        campaignId: opts.campaignId ?? null,
        version,
        contentHash,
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
