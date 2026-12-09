#!/usr/bin/env tsx
/**
 * Zero-Token Deterministic 5etools JSON Pack CLI Importer.
 *
 * Imports one or more local 5etools JSON files or a full 5etools `data/` directory
 * directly into Chadwick V2 SQLite FTS5 (`./data/table.sqlite` or `--db <path>`)
 * with 0 AI tokens, strict 2024/5.5e exclusion (`--edition 2014` default),
 * `books.json` / `adventures.json` tiering, `bestiary/template.json` pooling,
 * `spells/sources.json` class-tag hydration, and SHA-256 skip-if-unchanged.
 *
 * Usage:
 *   pnpm exec tsx scripts/compendium/import-5etools.ts --dir <path> [--edition 2014|all] [--db ./data/table.sqlite] [--pack-id id] [--pack-name name] [--force]
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifySourceTier,
  importFiveEToolsJson,
  slugifyCompendiumId,
} from '../../packages/compendium/src/index';
import type {
  CompendiumPackBundle,
  CompendiumSourceTier,
  FiveEToolsImportResult,
  FiveEToolsSpellSourcesMap,
} from '../../packages/compendium/src/index';
import { DEFAULT_SQLITE_PATH, SqliteCampaignRepository } from '../../packages/storage/src/sqlite';

const IGNORED_DIRS = new Set(['generated', 'book', 'adventure', 'foundry', '.git', 'node_modules']);
const IGNORED_FILES = new Set(['index.json', 'sources.json', 'changelog.json', 'renderdemo.json']);

function isIgnoredFilename(filename: string): boolean {
  const low = filename.toLowerCase();
  if (!low.endsWith('.json')) return true;
  if (low.startsWith('fluff-')) return true;
  if (low.startsWith('foundry')) return true;
  if (IGNORED_FILES.has(low)) return true;
  return false;
}

export interface FiveEToolsFileDiscovery {
  contentFiles: string[];
  booksFile?: string;
  adventuresFile?: string;
  templateFile?: string;
  spellSourcesFile?: string;
  rootDir: string;
}

export function discoverFiveEToolsFiles(inputs: readonly string[]): FiveEToolsFileDiscovery {
  const contentFiles: string[] = [];
  let booksFile: string | undefined;
  let adventuresFile: string | undefined;
  let templateFile: string | undefined;
  let spellSourcesFile: string | undefined;
  const firstResolved = inputs.length > 0 ? resolve(inputs[0]!) : process.cwd();
  const rootDir = existsSync(firstResolved) && statSync(firstResolved).isDirectory()
    ? firstResolved
    : resolve(firstResolved, '..');

  const walk = (target: string): void => {
    const abs = resolve(target);
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      for (const entry of readdirSync(abs, { withFileTypes: true })) {
        const nameLow = entry.name.toLowerCase();
        if (entry.isDirectory()) {
          if (IGNORED_DIRS.has(nameLow)) continue;
          walk(join(abs, entry.name));
        } else if (entry.isFile()) {
          const full = join(abs, entry.name);
          const relNorm = relative(rootDir, full).replace(/\\/g, '/').toLowerCase();
          if (nameLow === 'books.json') {
            booksFile = full;
            continue;
          }
          if (nameLow === 'adventures.json') {
            adventuresFile = full;
            continue;
          }
          if (relNorm.endsWith('bestiary/template.json') || (basename(abs).toLowerCase() === 'bestiary' && nameLow === 'template.json')) {
            templateFile = full;
            continue;
          }
          if (relNorm.endsWith('spells/sources.json') || (basename(abs).toLowerCase() === 'spells' && nameLow === 'sources.json')) {
            spellSourcesFile = full;
            continue;
          }
          if (isIgnoredFilename(entry.name)) continue;
          contentFiles.push(full);
        }
      }
    } else if (stat.isFile()) {
      const nameLow = basename(abs).toLowerCase();
      if (nameLow === 'books.json') booksFile = abs;
      else if (nameLow === 'adventures.json') adventuresFile = abs;
      else if (nameLow === 'template.json' && basename(resolve(abs, '..')).toLowerCase() === 'bestiary') templateFile = abs;
      else if (nameLow === 'sources.json' && basename(resolve(abs, '..')).toLowerCase() === 'spells') spellSourcesFile = abs;
      else if (!isIgnoredFilename(basename(abs))) contentFiles.push(abs);
    }
  };

  for (const input of inputs) walk(input);
  contentFiles.sort();

  return {
    contentFiles,
    ...(booksFile ? { booksFile } : {}),
    ...(adventuresFile ? { adventuresFile } : {}),
    ...(templateFile ? { templateFile } : {}),
    ...(spellSourcesFile ? { spellSourcesFile } : {}),
    rootDir,
  };
}

export function computeFiveEToolsDirectoryHash(
  discovery: FiveEToolsFileDiscovery,
  edition: '2014' | 'all',
): string {
  const hash = createHash('sha256');
  hash.update(`edition:${edition}\n`);
  const allFiles = [
    discovery.booksFile,
    discovery.adventuresFile,
    discovery.templateFile,
    discovery.spellSourcesFile,
    ...discovery.contentFiles,
  ].filter((f): f is string => Boolean(f));

  for (const file of allFiles) {
    const rel = relative(discovery.rootDir, file).replace(/\\/g, '/');
    hash.update(`file:${rel}\0`);
    hash.update(readFileSync(file));
    hash.update('\n');
  }
  return hash.digest('hex');
}

function loadBookAndAdventureMetadata(
  discovery: FiveEToolsFileDiscovery,
  edition: '2014' | 'all',
): { excludedSources: string[]; sourceTiers: Record<string, CompendiumSourceTier> } {
  const excludedSources: string[] = [];
  const sourceTiers: Record<string, CompendiumSourceTier> = {};

  if (discovery.booksFile) {
    try {
      const parsed = JSON.parse(readFileSync(discovery.booksFile, 'utf8')) as { book?: unknown[] };
      for (const item of parsed.book ?? []) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim().toUpperCase() : '';
        if (!id) continue;
        const published = typeof rec.published === 'string' ? rec.published : '';
        if (edition === '2014' && published >= '2024-09-01') {
          excludedSources.push(id);
        } else {
          sourceTiers[id] = classifySourceTier(id) === 1 ? 1 : 2;
        }
      }
    } catch {
      // Ignore malformed books.json
    }
  }

  if (discovery.adventuresFile) {
    try {
      const parsed = JSON.parse(readFileSync(discovery.adventuresFile, 'utf8')) as { adventure?: unknown[] };
      for (const item of parsed.adventure ?? []) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim().toUpperCase() : '';
        if (!id) continue;
        const published = typeof rec.published === 'string' ? rec.published : '';
        if (edition === '2014' && published >= '2024-09-01') {
          excludedSources.push(id);
        } else {
          sourceTiers[id] = 3;
        }
      }
    } catch {
      // Ignore malformed adventures.json
    }
  }

  return { excludedSources, sourceTiers };
}

export async function runFiveEToolsCliImport(opts: {
  inputs: string[];
  dbPath?: string;
  edition?: '2014' | 'all';
  packId?: string;
  packName?: string;
  force?: boolean;
}): Promise<{ skipped: boolean; contentHash: string; result?: FiveEToolsImportResult; filesCount: number }> {
  const dbPath = opts.dbPath ?? DEFAULT_SQLITE_PATH;
  const edition: '2014' | 'all' = opts.edition ?? '2014';
  const force = opts.force ?? false;

  const discovery = discoverFiveEToolsFiles(opts.inputs);
  if (discovery.contentFiles.length === 0) {
    throw new Error('No content .json files found in provided paths.');
  }

  const inferredName =
    opts.packName ??
    (discovery.contentFiles.length === 1 ? basename(discovery.contentFiles[0]!, '.json') : `5etools ${edition} Pack`);
  const inferredId =
    opts.packId ??
    (discovery.contentFiles.length === 1
      ? `5etools-${slugifyCompendiumId(inferredName, 'pack')}`
      : `5etools-${edition}`);

  const contentHash = computeFiveEToolsDirectoryHash(discovery, edition);

  const repo = new SqliteCampaignRepository(dbPath);
  try {
    const repoWithHash = repo as unknown as {
      hasPackContentHash?: (packId: string, hash: string) => Promise<boolean>;
      saveCompendiumPack: (bundle: CompendiumPackBundle, saveOpts?: { force?: boolean }) => Promise<unknown>;
    };

    if (!force && typeof repoWithHash.hasPackContentHash === 'function') {
      const alreadyImported = await repoWithHash.hasPackContentHash(inferredId, contentHash);
      if (alreadyImported) {
        return {
          skipped: true,
          contentHash,
          filesCount: discovery.contentFiles.length,
        };
      }
    }

    const { excludedSources, sourceTiers } = loadBookAndAdventureMetadata(discovery, edition);

    let externalTemplates: Record<string, unknown>[] | undefined;
    if (discovery.templateFile) {
      try {
        const tplDoc = JSON.parse(readFileSync(discovery.templateFile, 'utf8')) as { monsterTemplate?: unknown[] };
        if (Array.isArray(tplDoc.monsterTemplate)) {
          externalTemplates = tplDoc.monsterTemplate.filter(
            (t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && !Array.isArray(t)),
          );
        }
      } catch {
        // Ignore malformed template.json
      }
    }

    let spellSources: FiveEToolsSpellSourcesMap | undefined;
    if (discovery.spellSourcesFile) {
      try {
        spellSources = JSON.parse(readFileSync(discovery.spellSourcesFile, 'utf8')) as FiveEToolsSpellSourcesMap;
      } catch {
        // Ignore malformed spells/sources.json
      }
    }

    const payloads: unknown[] = [];
    for (const file of discovery.contentFiles) {
      const raw = readFileSync(file, 'utf8');
      payloads.push(JSON.parse(raw));
    }

    const result = importFiveEToolsJson(payloads, {
      packId: inferredId,
      packName: inferredName,
      edition,
      excludedSources,
      sourceTiers,
      externalTemplates,
      spellSources,
      contentHash,
    });

    await repoWithHash.saveCompendiumPack(result.pack, force ? { force: true } : undefined);

    return {
      skipped: false,
      contentHash,
      result,
      filesCount: discovery.contentFiles.length,
    };
  } finally {
    repo.close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let dbPath = DEFAULT_SQLITE_PATH;
  let edition: '2014' | 'all' = '2014';
  let packId: string | undefined;
  let packName: string | undefined;
  let force = false;
  const inputPaths: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--dir' && args[i + 1]) {
      inputPaths.push(args[++i]!);
    } else if (arg === '--edition' && args[i + 1]) {
      const val = args[++i]!;
      edition = val === 'all' ? 'all' : '2014';
    } else if (arg === '--db' && args[i + 1]) {
      dbPath = args[++i]!;
    } else if (arg === '--pack-id' && args[i + 1]) {
      packId = args[++i]!;
    } else if (arg === '--pack-name' && args[i + 1]) {
      packName = args[++i]!;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: tsx scripts/compendium/import-5etools.ts [--dir <path> | <file-or-dir...>] [--edition 2014|all] [--db ./data/table.sqlite] [--pack-id id] [--pack-name name] [--force]',
      );
      return;
    } else if (!arg.startsWith('-')) {
      inputPaths.push(arg);
    }
  }

  if (inputPaths.length === 0 && process.env.CHADWICK_5ETOOLS_DIR) {
    inputPaths.push(process.env.CHADWICK_5ETOOLS_DIR);
  }

  if (inputPaths.length === 0) {
    console.error('Error: provide --dir <path>, positional file/dir path, or set CHADWICK_5ETOOLS_DIR.');
    process.exitCode = 1;
    return;
  }

  try {
    const outcome = await runFiveEToolsCliImport({
      inputs: inputPaths,
      dbPath,
      edition,
      packId,
      packName,
      force,
    });

    if (outcome.skipped) {
      console.log(
        `Skipped 5etools import into ${dbPath} (unchanged contentHash ${outcome.contentHash.slice(0, 12)}, ${outcome.filesCount} files).`,
      );
      return;
    }

    const result = outcome.result!;
    console.log(
      `Imported 5etools pack "${result.pack.pack.name}" (${result.pack.pack.id}) into ${dbPath}:\n` +
        `  - Edition:        ${edition}\n` +
        `  - Content Hash:   ${result.pack.pack.contentHash?.slice(0, 16) ?? 'none'}\n` +
        `  - Files read:     ${outcome.filesCount}\n` +
        `  - Entries loaded: ${result.importedCount}\n` +
        `  - Entries skipped:${result.skippedCount}\n` +
        `  - Warnings:       ${result.warnings.length}\n` +
        `  - Duration:       ${result.durationMs.toFixed(1)} ms`,
    );
    if (result.warnings.length > 0) {
      for (const w of result.warnings.slice(0, 10)) {
        console.warn(`  [warn:${w.code}] ${w.message}`);
      }
      if (result.warnings.length > 10) {
        console.warn(`  ... and ${result.warnings.length - 10} more warnings`);
      }
    }
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

const isDirectCli =
  Boolean(process.argv[1]) && resolve(process.argv[1]!) === resolve(fileURLToPath(import.meta.url));
if (isDirectCli) {
  void main();
}
