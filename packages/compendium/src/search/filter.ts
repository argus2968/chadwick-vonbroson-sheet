/**
 * Pure in-memory / IndexedDB compendium filter and relevance ranker.
 * Delivers 100% query-contract parity with SQLite FTS5 `searchCompendium`.
 */
import type { CompendiumEntry, CompendiumSearchHit, CompendiumSearchQuery } from '../types';
import { classifySourceTier, normalizeRarity, slugifyCompendiumId } from '../types';
import { extractSearchTokens } from './fts';

function matchesToken(haystackLower: string, token: string): boolean {
  if (haystackLower.includes(token)) return true;
  // Lightweight English plural/stem fallback for parity with Porter tokenizer
  if (token.length >= 4 && token.endsWith('s') && haystackLower.includes(token.slice(0, -1))) {
    return true;
  }
  if (token.length >= 5 && token.endsWith('es') && haystackLower.includes(token.slice(0, -2))) {
    return true;
  }
  if (token.length >= 5 && token.endsWith('ing') && haystackLower.includes(token.slice(0, -3))) {
    return true;
  }
  return false;
}

function scoreEntry(entry: CompendiumEntry, tokens: readonly string[]): number {
  if (tokens.length === 0) return 1;
  const nameLower = entry.name.toLowerCase();
  const summaryLower = entry.summary.toLowerCase();
  const sourceLower = entry.source.toLowerCase();
  const textLower = entry.searchText.toLowerCase();
  const fullPhrase = tokens.join(' ');

  let score = 0;
  if (nameLower === fullPhrase) score += 40;
  else if (nameLower.startsWith(fullPhrase)) score += 22;

  for (const tok of tokens) {
    let matched = false;
    if (matchesToken(nameLower, tok)) {
      score += nameLower === tok ? 20 : nameLower.startsWith(tok) ? 14 : 10;
      matched = true;
    }
    if (matchesToken(summaryLower, tok)) {
      score += 4;
      matched = true;
    }
    if (matchesToken(sourceLower, tok)) {
      score += 2;
      matched = true;
    }
    if (matchesToken(textLower, tok)) {
      score += 1;
      matched = true;
    }
    if (!matched) return 0; // All tokens required (AND semantics matching FTS5)
  }
  return score;
}

/**
 * Checks whether a single `CompendiumEntry` matches all non-text structured filters
 * of a `CompendiumSearchQuery`.
 */
export function matchesCompendiumFilters(entry: CompendiumEntry, query: CompendiumSearchQuery): boolean {
  if (query.kind && entry.kind !== query.kind) return false;

  if (query.packIds && query.packIds.length > 0 && !query.packIds.includes(entry.packId)) {
    return false;
  }

  if (query.crMin !== undefined) {
    if (entry.cr === null || entry.cr === undefined || entry.cr < query.crMin) return false;
  }
  if (query.crMax !== undefined) {
    if (entry.cr === null || entry.cr === undefined || entry.cr > query.crMax) return false;
  }

  if (query.creatureType) {
    const wanted = query.creatureType.trim().toLowerCase();
    const actual = (entry.creatureType ?? '').toLowerCase();
    if (!actual || !actual.includes(wanted)) return false;
  }

  if (query.spellLevel !== undefined) {
    if (entry.spellLevel !== query.spellLevel) return false;
  }

  if (query.school) {
    const wanted = query.school.trim().toLowerCase();
    const actual = (entry.school ?? '').toLowerCase();
    if (actual !== wanted) return false;
  }

  if (query.classTag) {
    const wanted = query.classTag.trim().toLowerCase();
    const tags = entry.classTags ?? [];
    if (!tags.some((t) => t.toLowerCase() === wanted)) return false;
  }

  if (query.rarity) {
    const wanted = normalizeRarity(query.rarity);
    const actual = normalizeRarity(entry.rarity);
    if (!wanted || actual !== wanted) return false;
  }

  if (query.source) {
    const wanted = query.source.trim().toLowerCase();
    if (entry.source.toLowerCase() !== wanted) return false;
  }

  if (query.sourceTiers && query.sourceTiers.length > 0) {
    const tier = entry.sourceTier ?? classifySourceTier(entry.source);
    if (!query.sourceTiers.includes(tier)) return false;
  }

  if (query.facetTags && query.facetTags.length > 0) {
    const entryTags = new Set((entry.facetTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean));
    for (const wanted of query.facetTags) {
      const clean = wanted.trim().toLowerCase();
      if (!clean || !entryTags.has(clean)) return false;
    }
  }

  return true;
}

/**
 * Filters and ranks compendium entries in memory, returning compact `CompendiumSearchHit[]`.
 */
export function filterCompendiumEntries(
  entries: readonly CompendiumEntry[],
  query: CompendiumSearchQuery = {},
): CompendiumSearchHit[] {
  const limit = Math.max(1, Math.min(200, Math.floor(query.limit ?? 20)));
  const tokens = query.query ? extractSearchTokens(query.query) : [];
  const collapseReprints = query.collapseReprints ?? true;

  const scored: Array<{ entry: CompendiumEntry; score: number; tier: number }> = [];
  for (const entry of entries) {
    if (!matchesCompendiumFilters(entry, query)) continue;
    const score = scoreEntry(entry, tokens);
    if (score <= 0) continue;
    const tier = entry.sourceTier ?? classifySourceTier(entry.source);
    scored.push({ entry, score, tier });
  }

  let ranked: Array<{ entry: CompendiumEntry; score: number; tier: number; reprintSources?: string[] }>;

  if (collapseReprints) {
    const groups = new Map<string, Array<{ entry: CompendiumEntry; score: number; tier: number }>>();
    for (const item of scored) {
      const slug = item.entry.canonicalSlug || slugifyCompendiumId(item.entry.name, item.entry.kind);
      const groupKey = `${item.entry.kind}:${slug}`;
      let list = groups.get(groupKey);
      if (!list) {
        list = [];
        groups.set(groupKey, list);
      }
      list.push(item);
    }

    ranked = [];
    for (const group of groups.values()) {
      group.sort(
        (a, b) =>
          a.tier - b.tier ||
          b.score - a.score ||
          a.entry.source.localeCompare(b.entry.source),
      );
      const primary = group[0]!;
      const seenSources = new Set<string>([primary.entry.source]);
      const reprintSources: string[] = [];
      for (let i = 1; i < group.length; i++) {
        const altSrc = group[i]!.entry.source;
        if (!seenSources.has(altSrc)) {
          seenSources.add(altSrc);
          reprintSources.push(altSrc);
        }
      }
      ranked.push({
        entry: primary.entry,
        score: primary.score,
        tier: primary.tier,
        ...(reprintSources.length > 0 ? { reprintSources } : {}),
      });
    }
  } else {
    ranked = scored;
  }

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      a.tier - b.tier ||
      a.entry.name.length - b.entry.name.length ||
      a.entry.name.localeCompare(b.entry.name),
  );

  return ranked.slice(0, limit).map(({ entry, reprintSources }) => ({
    kind: entry.kind,
    id: entry.id,
    packId: entry.packId,
    name: entry.name,
    source: entry.source,
    summary: entry.summary,
    ...(entry.sourceTier !== undefined ? { sourceTier: entry.sourceTier } : {}),
    ...(entry.canonicalSlug !== undefined ? { canonicalSlug: entry.canonicalSlug } : {}),
    ...(reprintSources && reprintSources.length > 0 ? { reprintSources } : {}),
  }));
}
