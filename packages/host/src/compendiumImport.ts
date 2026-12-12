/**
 * Local 5etools Directory, JSON Payload, Homebrew, and SRD 5.1 Core Importer (`compendiumImport.ts`).
 * Runs deterministically with ZERO AI tokens and writes straight into SQLite FTS5.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { importFiveEToolsJson, importHomebrewPack } from '@table/compendium';
import { loadSrd51CorePack, SRD51_PACK_ID } from '@table/compendium/srd-data';
import type { SoloTableDb } from './db';

export interface CompendiumImportSummary {
  ok: boolean;
  packId: string;
  importedCount: number;
  filesRead?: number;
  warnings: string[];
  error?: string;
}

const SKIP_FILENAME_RE = /^(fluff-|foundry-|index\.json|meta\.json|books\.json|adventures\.json)/i;
const SKIP_DIRS = new Set(['book', 'adventure', 'generated', 'node_modules', '.git']);

function collectJsonFiles(rootDir: string, out: string[] = []): string[] {
  const entries = readdirSync(rootDir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = join(rootDir, ent.name);
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name.toLowerCase())) {
        collectJsonFiles(full, out);
      }
    } else if (ent.isFile() && ent.name.endsWith('.json') && !SKIP_FILENAME_RE.test(ent.name)) {
      out.push(full);
    }
  }
  return out;
}

/** Lazily ensures the offline 2014 SRD 5.1 Core Pack (~1,200+ entries) is indexed in SQLite FTS5. */
export async function ensureSrd51Seeded(db: SoloTableDb): Promise<{ seeded: boolean; count: number }> {
  const packs = db.listCompendiumPacks();
  const existing = packs.find((p) => p.id === SRD51_PACK_ID);
  if (existing) return { seeded: false, count: existing.entryCount };
  const bundle = await loadSrd51CorePack();
  const saved = db.saveCompendiumPack(bundle);
  return { seeded: true, count: saved.importedCount };
}

/** Imports an entire local 5etools `data/` folder (or single `.json` file) into SQLite FTS5. */
export function importFiveEToolsFromDisk(
  db: SoloTableDb,
  targetPath: string,
  opts: { packId?: string; packName?: string; edition?: '2014' | 'all' } = {},
): CompendiumImportSummary {
  const abs = resolve(targetPath);
  if (!existsSync(abs)) {
    return { ok: false, packId: '', importedCount: 0, warnings: [], error: `Path does not exist: ${abs}` };
  }
  const st = statSync(abs);
  const files = st.isDirectory() ? collectJsonFiles(abs) : [abs];
  if (files.length === 0) {
    return { ok: false, packId: '', importedCount: 0, warnings: [], error: `No 5etools JSON files found in ${abs}` };
  }

  const payloads: unknown[] = [];
  const readWarnings: string[] = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(readFileSync(f, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        payloads.push(parsed);
      }
    } catch (err) {
      readWarnings.push(`Skipped ${basename(f)}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const res = importFiveEToolsJson(payloads, {
    packId: opts.packId ?? `5etools-${basename(abs).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    packName: opts.packName ?? `5etools (${basename(abs)})`,
    edition: opts.edition ?? '2014',
  });
  const saved = db.saveCompendiumPack(res.pack);
  return {
    ok: true,
    packId: saved.packId,
    importedCount: saved.importedCount,
    filesRead: files.length,
    warnings: [...readWarnings, ...res.warnings.slice(0, 20).map((w) => w.message)],
  };
}

/** Imports a raw JSON payload (either 5etools format or Homebrew pack format) into SQLite FTS5. */
export function importCompendiumPayload(
  db: SoloTableDb,
  payload: unknown,
  opts: { format?: '5etools' | 'homebrew' | 'auto'; packId?: string; packName?: string; edition?: '2014' | 'all' } = {},
): CompendiumImportSummary {
  const fmt = opts.format ?? 'auto';
  const obj = typeof payload === 'object' && payload !== null && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  const looksHomebrew =
    fmt === 'homebrew' ||
    (fmt === 'auto' &&
      obj !== null &&
      ('homebrew' in obj || 'packId' in obj || 'entries' in obj) &&
      !('monster' in obj || 'spell' in obj || 'class' in obj || 'classFeature' in obj || 'item' in obj));

  if (looksHomebrew) {
    const hb = importHomebrewPack(payload, { packId: opts.packId, packName: opts.packName });
    if (!hb.ok) {
      return { ok: false, packId: '', importedCount: 0, warnings: hb.issues, error: hb.error };
    }
    const saved = db.saveCompendiumPack(hb.bundle);
    return { ok: true, packId: saved.packId, importedCount: saved.importedCount, warnings: [] };
  }

  const res = importFiveEToolsJson(payload, {
    packId: opts.packId ?? '5etools-upload',
    packName: opts.packName ?? '5etools Imported Pack',
    edition: opts.edition ?? '2014',
  });
  const saved = db.saveCompendiumPack(res.pack);
  return {
    ok: true,
    packId: saved.packId,
    importedCount: saved.importedCount,
    warnings: res.warnings.slice(0, 20).map((w) => w.message),
  };
}
