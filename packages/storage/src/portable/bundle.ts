/**
 * Portable `.campaign.json` (Schema v4 + optional homebrew pack) & `.hero.json` (Schema v3 + portraitUrl)
 * export/import bundles validated strictly via Zod v4 BEFORE mutating any repository state.
 *
 * STRICT BROWSER-SAFETY: zero `node:*` imports.
 */
import { z } from 'zod';
import { compendiumPackBundleSchema } from '@chadwick/compendium';
import type { CompendiumPackBundle } from '@chadwick/compendium';
import { campaignSchema, characterSchema, parseCharacter } from '@chadwick/core';
import type { Campaign, Character } from '@chadwick/core';
import { unwrapCharacterParseResult } from '../repository';
import type {
  CampaignRepository,
  CompendiumRepository,
  HeroVaultRecord,
  HeroVaultRepository,
} from '../repository';

export const CAMPAIGN_BUNDLE_KIND = 'chadwick.campaign' as const;
export const HERO_BUNDLE_KIND = 'chadwick.hero' as const;
export const BUNDLE_FORMAT_VERSION = 1 as const;

export interface PortableCampaignBundle {
  kind: typeof CAMPAIGN_BUNDLE_KIND;
  schemaVersion: 4;
  bundleVersion: typeof BUNDLE_FORMAT_VERSION;
  exportedAt: number;
  campaign: Campaign;
  homebrewPack?: CompendiumPackBundle;
}

export interface PortableHeroBundle {
  kind: typeof HERO_BUNDLE_KIND;
  schemaVersion: 3;
  bundleVersion: typeof BUNDLE_FORMAT_VERSION;
  exportedAt: number;
  heroId?: string;
  portraitUrl?: string | null;
  hero: Character;
}

export const portableCampaignBundleSchema = z.object({
  kind: z.literal(CAMPAIGN_BUNDLE_KIND),
  schemaVersion: z.literal(4),
  bundleVersion: z.literal(BUNDLE_FORMAT_VERSION).default(BUNDLE_FORMAT_VERSION),
  exportedAt: z.number().finite(),
  campaign: campaignSchema,
  homebrewPack: compendiumPackBundleSchema.optional(),
});

export const portableHeroBundleSchema = z.object({
  kind: z.literal(HERO_BUNDLE_KIND),
  schemaVersion: z.literal(3),
  bundleVersion: z.literal(BUNDLE_FORMAT_VERSION).default(BUNDLE_FORMAT_VERSION),
  exportedAt: z.number().finite(),
  heroId: z.string().min(1).optional(),
  portraitUrl: z.string().nullable().optional(),
  hero: characterSchema,
});

export type BundleParseResult<T> =
  | { ok: true; bundle: T }
  | { ok: false; error: string; issues: string[] };

export type CampaignImportOutcome =
  | { ok: true; campaign: Campaign; homebrewPack?: CompendiumPackBundle }
  | { ok: false; error: string; issues: string[] };

export type HeroImportOutcome =
  | { ok: true; record: HeroVaultRecord }
  | { ok: false; error: string; issues: string[] };

function parseJsonOrObject(input: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof input === 'string') {
    try {
      return { ok: true, value: JSON.parse(input) };
    } catch (err) {
      return { ok: false, error: `Corrupt JSON payload: ${err instanceof Error ? err.message : String(err)}` };
    }
  }
  if (input && typeof input === 'object') {
    return { ok: true, value: input };
  }
  return { ok: false, error: 'Bundle input must be a JSON string or object' };
}

/** Exports a validated Schema v4 `Campaign` (plus optional homebrew pack) as a portable `.campaign.json` bundle. */
export function exportCampaignBundle(
  campaign: Campaign,
  homebrewPack?: CompendiumPackBundle,
  opts?: { exportedAt?: number },
): PortableCampaignBundle {
  const checkedCampaign = campaignSchema.parse(campaign) as Campaign;
  const checkedPack = homebrewPack ? (compendiumPackBundleSchema.parse(homebrewPack) as CompendiumPackBundle) : undefined;
  return {
    kind: CAMPAIGN_BUNDLE_KIND,
    schemaVersion: 4,
    bundleVersion: BUNDLE_FORMAT_VERSION,
    exportedAt: opts?.exportedAt ?? Date.now(),
    campaign: checkedCampaign,
    ...(checkedPack ? { homebrewPack: checkedPack } : {}),
  };
}

/** Strictly parses & validates a `.campaign.json` bundle without mutating any repository. */
export function parseCampaignBundle(input: unknown): BundleParseResult<PortableCampaignBundle> {
  const decoded = parseJsonOrObject(input);
  if (!decoded.ok) {
    return { ok: false, error: decoded.error, issues: [decoded.error] };
  }
  const parsed = portableCampaignBundleSchema.safeParse(decoded.value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
    return {
      ok: false,
      error: `Invalid .campaign.json bundle (${issues.length} validation error${issues.length === 1 ? '' : 's'})`,
      issues,
    };
  }
  return { ok: true, bundle: parsed.data as PortableCampaignBundle };
}

/**
 * Validates a `.campaign.json` bundle strictly via Zod v4 BEFORE mutating any repository state,
 * then persists the campaign (and optional campaign homebrew pack) cleanly.
 */
export async function importCampaignBundle(
  input: unknown,
  storage: CampaignRepository & Partial<CompendiumRepository>,
): Promise<CampaignImportOutcome> {
  const parsed = parseCampaignBundle(input);
  if (!parsed.ok) return parsed;

  const { campaign, homebrewPack } = parsed.bundle;
  await storage.saveCampaign(campaign);
  if (homebrewPack && storage.saveCompendiumPack) {
    const scopedPack: CompendiumPackBundle = {
      ...homebrewPack,
      pack: {
        ...homebrewPack.pack,
        campaignId: homebrewPack.pack.campaignId ?? campaign.id,
      },
    };
    await storage.saveCompendiumPack(scopedPack);
    return { ok: true, campaign, homebrewPack: scopedPack };
  }
  return { ok: true, campaign };
}

/** Exports a validated Schema v3 `Character` (with optional `portraitUrl`) as a portable `.hero.json` bundle. */
export function exportHeroBundle(
  hero: Character,
  opts?: { heroId?: string; portraitUrl?: string | null; exportedAt?: number },
): PortableHeroBundle {
  const checked = unwrapCharacterParseResult(parseCharacter(hero), 'Invalid hero character');
  const portraitUrl = opts?.portraitUrl !== undefined ? opts.portraitUrl : checked.identity.portrait ?? null;
  return {
    kind: HERO_BUNDLE_KIND,
    schemaVersion: 3,
    bundleVersion: BUNDLE_FORMAT_VERSION,
    exportedAt: opts?.exportedAt ?? Date.now(),
    ...(opts?.heroId ? { heroId: opts.heroId } : {}),
    portraitUrl,
    hero: checked,
  };
}

/** Strictly parses & validates a `.hero.json` bundle without mutating any repository. */
export function parseHeroBundle(input: unknown): BundleParseResult<PortableHeroBundle> {
  const decoded = parseJsonOrObject(input);
  if (!decoded.ok) {
    return { ok: false, error: decoded.error, issues: [decoded.error] };
  }
  const parsed = portableHeroBundleSchema.safeParse(decoded.value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
    return {
      ok: false,
      error: `Invalid .hero.json bundle (${issues.length} validation error${issues.length === 1 ? '' : 's'})`,
      issues,
    };
  }
  // Additional deep character invariant validation via core's `parseCharacter`
  const charRes = parseCharacter(parsed.data.hero);
  if (!charRes.ok) {
    return {
      ok: false,
      error: `Invalid hero character payload: ${charRes.errors.join('; ')}`,
      issues: charRes.errors,
    };
  }
  return {
    ok: true,
    bundle: {
      ...parsed.data,
      hero: charRes.character,
    },
  };
}

/**
 * Validates a `.hero.json` bundle strictly via Zod v4 BEFORE mutating any repository state,
 * then saves the hero into the `HeroVaultRepository`.
 */
export async function importHeroBundle(
  input: unknown,
  vault: HeroVaultRepository,
  opts?: { heroId?: string },
): Promise<HeroImportOutcome> {
  const parsed = parseHeroBundle(input);
  if (!parsed.ok) return parsed;

  const { hero, portraitUrl, heroId } = parsed.bundle;
  const fallbackSlug = hero.identity.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const resolvedId = opts?.heroId ?? heroId ?? (fallbackSlug ? `hero-${fallbackSlug}` : `hero-${Date.now()}`);
  const mergedHero: Character =
    portraitUrl !== undefined && portraitUrl !== null && !hero.identity.portrait
      ? { ...hero, identity: { ...hero.identity, portrait: portraitUrl } }
      : hero;

  const record = await vault.saveHero(resolvedId, mergedHero, {
    portraitUrl: portraitUrl ?? mergedHero.identity.portrait ?? null,
  });
  return { ok: true, record };
}
