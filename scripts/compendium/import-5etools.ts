#!/usr/bin/env tsx
/**
 * Zero-Token Deterministic 5etools JSON Pack CLI Importer.
 *
 * Imports one or more local 5etools JSON files or directories directly into
 * Chadwick V2 SQLite FTS5 (`./data/table.sqlite` or `--db <path>`) with 0 AI tokens.
 *
 * Usage:
 *   pnpm exec tsx scripts/compendium/import-5etools.ts <file-or-dir...> [--db ./data/table.sqlite] [--pack-id id] [--pack-name name]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { importFiveEToolsJson, slugifyCompendiumId } from '../../packages/compendium/src/index';
import { DEFAULT_SQLITE_PATH, SqliteCampaignRepository } from '../../packages/storage/src/sqlite';

function collectJsonFiles(inputs: string[]): string[] {
  const files: string[] = [];
  const walk = (target: string): void => {
    const abs = resolve(target);
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      for (const entry of readdirSync(abs)) {
        walk(join(abs, entry));
      }
    } else if (stat.isFile() && abs.toLowerCase().endsWith('.json')) {
      files.push(abs);
    }
  };
  for (const input of inputs) walk(input);
  return files.sort();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let dbPath = DEFAULT_SQLITE_PATH;
  let packId: string | undefined;
  let packName: string | undefined;
  const inputPaths: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--db' && args[i + 1]) {
      dbPath = args[++i]!;
    } else if (arg === '--pack-id' && args[i + 1]) {
      packId = args[++i]!;
    } else if (arg === '--pack-name' && args[i + 1]) {
      packName = args[++i]!;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: tsx scripts/compendium/import-5etools.ts <file-or-dir...> [--db ./data/table.sqlite] [--pack-id id] [--pack-name name]',
      );
      return;
    } else if (!arg.startsWith('-')) {
      inputPaths.push(arg);
    }
  }

  if (inputPaths.length === 0) {
    console.error('Error: provide at least one 5etools JSON file or directory path.');
    process.exitCode = 1;
    return;
  }

  const files = collectJsonFiles(inputPaths);
  if (files.length === 0) {
    console.error('Error: no .json files found in provided paths.');
    process.exitCode = 1;
    return;
  }

  const payloads: unknown[] = [];
  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    payloads.push(JSON.parse(raw));
  }

  const inferredName = packName ?? (files.length === 1 ? basename(files[0]!, '.json') : '5etools Local Pack');
  const inferredId = packId ?? `5etools-${slugifyCompendiumId(inferredName, 'pack')}`;

  const result = importFiveEToolsJson(payloads, {
    packId: inferredId,
    packName: inferredName,
  });

  const repo = new SqliteCampaignRepository(dbPath);
  try {
    await repo.saveCompendiumPack(result.pack);
  } finally {
    repo.close();
  }

  console.log(
    `Imported 5etools pack "${result.pack.pack.name}" (${result.pack.pack.id}) into ${dbPath}:\n` +
      `  - Files read:     ${files.length}\n` +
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
}

void main();
