/**
 * Canonical types and Zod v4 validation schemas for `@chadwick/compendium`.
 * 100% pure ES2023 TypeScript — zero Node/DOM/SQLite dependencies and zero static SRD JSON imports.
 */
import { z } from 'zod';
import type { AbilityKey, Character, Effect, MonsterStatblock } from '@chadwick/core';

export const COMPENDIUM_PACKAGE_VERSION = '2.0.0' as const;

export const ALL_COMPENDIUM_KINDS = [
  'monster',
  'spell',
  'item',
  'class',
  'subclass',
  'race',
  'background',
  'feat',
  'condition',
  'rule',
  'invocation',
  'metamagic',
  'infusion',
  'fighting_style',
] as const;

export type CompendiumKind = (typeof ALL_COMPENDIUM_KINDS)[number];

export const COMPENDIUM_SOURCE_FORMATS = ['builtin', 'srd51', '5etools', 'open5e', 'homebrew'] as const;
export type CompendiumSourceFormat = (typeof COMPENDIUM_SOURCE_FORMATS)[number];

export interface CompendiumSpell {
  id: string;
  name: string;
  level: number;
  school: string;
  castingTime: string;
  range: string;
  components: string[];
  material?: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: string[];
  subclasses?: string[];
  description: string;
  higherLevel?: string;
  attackType?: 'melee' | 'ranged';
  save?: { ability: AbilityKey; onSuccess?: string };
  damage?: {
    dice?: string;
    type?: string;
    atSlotLevel?: Record<string, string>;
    atCharacterLevel?: Record<string, string>;
  };
  areaOfEffect?: { type: string; size: number };
  conditions?: string[];
  source?: string;
}

export interface CompendiumItem {
  id: string;
  name: string;
  category: string;
  rarity: string;
  attunement?: boolean | string;
  costGp?: number;
  weight?: number;
  weaponCategory?: string;
  damage?: string;
  damageType?: string;
  versatileDamage?: string;
  properties?: string[];
  range?: { normal: number; long?: number };
  armorCategory?: string;
  acBase?: number;
  dexBonus?: boolean;
  maxDexBonus?: number | null;
  strMinimum?: number;
  stealthDisadvantage?: boolean;
  description: string;
  effects?: Effect[];
  source?: string;
}

export interface CompendiumClass {
  id: string;
  name: string;
  hitDie: number;
  saves: AbilityKey[];
  primaryStats?: AbilityKey[];
  casterKind?: string;
  subclassLevel?: number;
  subclassTitle?: string;
  armorProfs?: string[];
  weaponProfs?: string[];
  toolProfs?: string[];
  skillCount?: number;
  allowedSkills?: string[];
  asiLevels?: number[];
  startingGoldFormula?: string;
  features?: Array<{ level: number; name: string; summary: string }>;
  description?: string;
  source?: string;
}

export interface CompendiumSubclass {
  id: string;
  name: string;
  className: string;
  classId: string;
  brief: string;
  features?: Array<{ level: number; name: string; summary: string }>;
  source?: string;
}

export interface CompendiumRace {
  id: string;
  name: string;
  size?: string;
  walkSpeed: number;
  flySpeed?: number;
  swimSpeed?: number;
  climbSpeed?: number;
  darkvision?: number;
  resistances?: string[];
  languages?: string[];
  traits: string[];
  grantsBonusFeat?: boolean;
  flexibleByDefault?: boolean;
  source?: string;
}

export interface CompendiumBackground {
  id: string;
  name: string;
  skills: string[];
  tools?: string[];
  extraLanguages?: number;
  startingGoldGp?: number;
  grantsOriginFeat?: string[];
  brief: string;
  source?: string;
}

export interface CompendiumFeat {
  id: string;
  name: string;
  brief: string;
  prerequisite?: string;
  asiChoices?: AbilityKey[];
  grantsSpells?: string[];
  effects?: Effect[];
  source?: string;
}

export interface CompendiumCondition {
  id: string;
  name: string;
  description: string;
  bullets?: string[];
  source?: string;
}

export interface CompendiumRule {
  id: string;
  name: string;
  category?: string;
  parentRule?: string;
  description: string;
  subsections?: string[];
  source?: string;
}

export interface CompendiumClassOption {
  id: string;
  name: string;
  optionKind: 'invocation' | 'metamagic' | 'infusion' | 'fighting_style';
  className: string;
  minLevel?: number;
  reqPact?: string;
  brief: string;
  effects?: Effect[];
  source?: string;
}

export type CompendiumEntryData =
  | MonsterStatblock
  | CompendiumSpell
  | CompendiumItem
  | CompendiumClass
  | CompendiumSubclass
  | CompendiumRace
  | CompendiumBackground
  | CompendiumFeat
  | CompendiumCondition
  | CompendiumRule
  | CompendiumClassOption
  | Record<string, unknown>;

export interface CompendiumPackMeta {
  id: string;
  name: string;
  sourceFormat: CompendiumSourceFormat;
  campaignId?: string | null;
  version?: string;
  entryCount: number;
  importedAt: number;
}

export interface CompendiumEntry<T = Record<string, unknown>> {
  id: string;
  kind: CompendiumKind;
  packId: string;
  name: string;
  source: string;
  summary: string;
  cr?: number | null;
  creatureType?: string | null;
  spellLevel?: number | null;
  school?: string | null;
  classTags?: string[];
  rarity?: string | null;
  searchText: string;
  data: T;
}

export interface CompendiumPackBundle {
  pack: CompendiumPackMeta;
  entries: CompendiumEntry[];
}

export interface CompendiumSearchQuery {
  query?: string;
  kind?: CompendiumKind;
  crMin?: number;
  crMax?: number;
  creatureType?: string;
  spellLevel?: number;
  school?: string;
  classTag?: string;
  rarity?: string;
  source?: string;
  packIds?: string[];
  limit?: number;
}

export interface CompendiumSearchHit {
  kind: CompendiumKind;
  id: string;
  packId: string;
  name: string;
  source: string;
  summary: string;
}

export type CompendiumCharacterRef = Pick<Character, 'schemaVersion' | 'identity'>;

// -----------------------------------------------------------------------------
// Zod v4 Schemas
// -----------------------------------------------------------------------------

export const compendiumKindSchema = z.enum(ALL_COMPENDIUM_KINDS);

export const compendiumSourceFormatSchema = z.enum(COMPENDIUM_SOURCE_FORMATS);

export const compendiumPackMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sourceFormat: compendiumSourceFormatSchema,
  campaignId: z.string().nullable().optional(),
  version: z.string().optional(),
  entryCount: z.number().int().min(0),
  importedAt: z.number().finite(),
});

export const compendiumEntrySchema = z.object({
  id: z.string().min(1),
  kind: compendiumKindSchema,
  packId: z.string().min(1),
  name: z.string().min(1),
  source: z.string().min(1),
  summary: z.string().min(1),
  cr: z.number().min(0).max(30).nullable().optional(),
  creatureType: z.string().nullable().optional(),
  spellLevel: z.number().int().min(0).max(9).nullable().optional(),
  school: z.string().nullable().optional(),
  classTags: z.array(z.string()).optional(),
  rarity: z.string().nullable().optional(),
  searchText: z.string(),
  data: z.record(z.string(), z.unknown()),
});

export const compendiumPackBundleSchema = z.object({
  pack: compendiumPackMetaSchema,
  entries: z.array(compendiumEntrySchema),
});

export const compendiumSearchQuerySchema = z.object({
  query: z.string().optional(),
  kind: compendiumKindSchema.optional(),
  crMin: z.number().min(0).max(30).optional(),
  crMax: z.number().min(0).max(30).optional(),
  creatureType: z.string().optional(),
  spellLevel: z.number().int().min(0).max(9).optional(),
  school: z.string().optional(),
  classTag: z.string().optional(),
  rarity: z.string().optional(),
  source: z.string().optional(),
  packIds: z.array(z.string().min(1)).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

/** Deterministic slug generator for compendium entry IDs. */
export function slugifyCompendiumId(name: string, fallback = 'entry'): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned : fallback;
}

/** Normalizes item rarity strings into canonical lowercase hyphenated form (e.g. 'very rare' -> 'very-rare'). */
export function normalizeRarity(raw?: string | null): string | null {
  if (!raw) return null;
  const low = raw.trim().toLowerCase().replace(/\s+/g, '-');
  if (!low || low === 'none' || low === 'nonmagical') return 'mundane';
  if (low === 'veryrare') return 'very-rare';
  return low;
}

/** Normalizes class tag strings to lowercase trimmed names. */
export function normalizeClassTags(tags?: readonly string[] | null): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const clean = tag.trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}
