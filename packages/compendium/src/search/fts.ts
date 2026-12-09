/**
 * SQLite FTS5 query sanitizer & expression builder.
 *
 * Guarantees that arbitrary user / AI queries (`+1 Longsword`, `Tasha's`, `5-ft`,
 * quotes, parens, `-`, `*`, `:`, `^`, `{}`, boolean keywords `AND`/`OR`/`NOT`/`NEAR`)
 * NEVER trigger FTS5 syntax errors or column-filter injection.
 */

const TOKEN_RE = /[\p{L}\p{N}]+/gu;
const MAX_QUERY_TOKENS = 16;

/**
 * Extracts clean searchable alphanumeric tokens from arbitrary user input.
 * Strips English possessive `'s` / `’s` suffixes so `"Tasha's"` matches both
 * `"Tasha's Hideous Laughter"` and `"Tasha"`.
 */
export function extractSearchTokens(raw: string): string[] {
  if (!raw) return [];
  const normalized = raw
    .normalize('NFKC')
    // Strip FTS5 proximity syntax like `NEAR/3`
    .replace(/\bNEAR\/\d+\b/gi, ' ')
    // Strip standalone uppercase FTS5 operator keywords (`AND`, `OR`, `NOT`, `NEAR`)
    .replace(/(?<![\p{L}\p{N}])(?:AND|OR|NOT|NEAR)(?![\p{L}\p{N}])/gu, ' ')
    // Strip possessive `'s` / `’s` when attached to a 2+ letter word
    .replace(/([\p{L}]{2,})['’]s\b/giu, '$1');

  const matches = normalized.match(TOKEN_RE);
  if (!matches) return [];

  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const match of matches) {
    const token = match.toLowerCase();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    tokens.push(token);
    if (tokens.length >= MAX_QUERY_TOKENS) break;
  }
  return tokens;
}

/**
 * Converts arbitrary raw search text into a 100% safe SQLite FTS5 `MATCH` expression.
 *
 * - Every token is quoted as a literal string so FTS5 operators (`+`, `-`, `*`, `:`,
 *   `^`, `(`, `)`, `{`, `}`, `"`) and reserved keywords (`AND`, `OR`, `NOT`, `NEAR`)
 *   can never cause syntax errors or column-injection.
 * - Alphabetic tokens of length >= 3 use `("tok" OR "tok"*)` so both Porter stemming
 *   (`dragons` -> `dragon`) and prefix search (`gob` -> `goblin`) work seamlessly.
 * - Returns `''` when no searchable tokens exist.
 */
export function sanitizeFts5Query(raw: string): string {
  const tokens = extractSearchTokens(raw);
  if (tokens.length === 0) return '';

  const terms = tokens.map((token) => {
    // Double-quote literal; defensively double any quote character even though TOKEN_RE strips them.
    const safe = token.replace(/"/g, '""');
    const isAlphabeticPrefixEligible = token.length >= 3 && /^[\p{L}]+$/u.test(token);
    return isAlphabeticPrefixEligible ? `("${safe}" OR "${safe}"*)` : `"${safe}"`;
  });

  return terms.join(' AND ');
}

/**
 * Restricts a sanitized FTS5 query strictly to an explicit allowlist of columns,
 * e.g. `{name summary tags body_text} : (<sanitized>)`.
 *
 * Used by `searchCampaignMemory` when `includeGmSecrets === false` so SQLite FTS5
 * physically cannot match or leak tokens inside `gm_secrets`.
 */
export function restrictFts5QueryToColumns(sanitizedQuery: string, allowedColumns: readonly string[]): string {
  const trimmed = sanitizedQuery.trim();
  if (!trimmed) return '';
  const validCols = allowedColumns
    .map((c) => c.trim())
    .filter((c) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c));
  if (validCols.length === 0) return '';
  return `{${validCols.join(' ')}} : (${trimmed})`;
}
