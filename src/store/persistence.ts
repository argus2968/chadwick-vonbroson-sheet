/**
 * Loading and saving the Character.
 *
 * Keys:
 * - `chadwick_vonbroson_v3`          the saved game of this app
 * - `chadwick_vonbroson_solo_v1`     the old sheet's saved game. Read only: never written, never deleted.
 * - `chadwick_vonbroson_v3_rejected` a v3 save that failed validation, kept so nothing is lost
 */
import { isLegacyState, migrateLegacyState } from '../legacy/migrate';
import { LEGACY_STORAGE_KEY } from '../legacy/types';
import { parseCharacter } from '../model/schema';
import { makeDefaultCharacter } from '../model/seed';
import type { Character } from '../model/types';
import { upgradeCharacter } from '../model/upgrade';

/** A loaded or imported Character with the one-time upgrades it has not had (src/model/upgrade.ts), each named in its log. */
function upgraded(character: Character): Character {
  const { character: c, applied } = upgradeCharacter(character);
  if (!applied.length) return character;
  const at = c.updatedAt || 0;
  return { ...c, log: [...c.log, ...applied.map((u, i) => ({ id: `upgrade-${u.id}-${i}`, at, kind: 'system' as const, command: 'upgrade', text: u.text }))] };
}

export const STORAGE_KEY = 'chadwick_vonbroson_v3';
export const REJECTED_KEY = 'chadwick_vonbroson_v3_rejected';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

/** localStorage when it works, otherwise memory (private windows, sandboxed previews). */
export function browserStorage(): { storage: StorageLike; persistent: boolean } {
  try {
    const ls = globalThis.localStorage;
    const probe = '__chadwick_v3_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { storage: ls, persistent: true };
  } catch {
    return { storage: memoryStorage(), persistent: false };
  }
}

export type LoadOrigin = 'saved' | 'legacy' | 'default';

export interface LoadResult {
  character: Character;
  origin: LoadOrigin;
  /** Things the player should be told, in plain sentences. Empty when all is well. */
  problems: string[];
}

function readJson(storage: StorageLike, key: string): { found: boolean; value?: unknown; text?: string } {
  let text: string | null = null;
  try {
    text = storage.getItem(key);
  } catch {
    return { found: false };
  }
  if (text == null || text.trim() === '') return { found: false };
  try {
    return { found: true, value: JSON.parse(text), text };
  } catch {
    return { found: true, value: undefined, text };
  }
}

/** Load order: this app's save, else the old sheet's save (migrated), else Chadwick's defaults. */
export function loadCharacter(storage: StorageLike): LoadResult {
  const problems: string[] = [];

  const saved = readJson(storage, STORAGE_KEY);
  if (saved.found) {
    const parsed = parseCharacter(saved.value);
    if (parsed.ok) return { character: upgraded(parsed.character), origin: 'saved', problems };
    try {
      if (saved.text) storage.setItem(REJECTED_KEY, saved.text);
    } catch {
      /* nothing more can be done */
    }
    problems.push(
      `The saved game could not be read (${parsed.errors[0] ?? 'not valid JSON'}). A copy was kept under "${REJECTED_KEY}".`,
    );
  }

  const legacy = readJson(storage, LEGACY_STORAGE_KEY);
  if (legacy.found && isLegacyState(legacy.value)) {
    const migrated = migrateLegacyState(legacy.value);
    const check = parseCharacter(migrated);
    if (check.ok) return { character: upgraded(check.character), origin: 'legacy', problems };
    problems.push(`The old sheet's saved game could not be converted (${check.errors[0]}). It was left untouched.`);
  } else if (legacy.found) {
    problems.push("The old sheet's saved game is not readable JSON. It was left untouched.");
  }

  return { character: makeDefaultCharacter(), origin: 'default', problems };
}

export function saveCharacter(storage: StorageLike, character: Character): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(character));
    return true;
  } catch {
    return false;
  }
}

/** The Character as pretty JSON, for the export dialog and backups. */
export function exportJson(character: Character): string {
  return JSON.stringify(character, null, 2);
}

export type ImportResult =
  | { ok: true; character: Character; from: 'v3' | 'legacy' }
  | { ok: false; errors: string[] };

/**
 * Reads pasted or uploaded JSON: a version-3 export of this app, or an export of the old sheet.
 * Markdown code fences around the JSON are ignored, as the old sheet did.
 */
export function importJson(text: string): ImportResult {
  const cleaned = String(text ?? '')
    .trim()
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/\s*```$/, '');
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  if (isLegacyState(data)) {
    const check = parseCharacter(migrateLegacyState(data));
    return check.ok ? { ok: true, character: upgraded(check.character), from: 'legacy' } : { ok: false, errors: check.errors };
  }
  const parsed = parseCharacter(data);
  return parsed.ok ? { ok: true, character: upgraded(parsed.character), from: 'v3' } : { ok: false, errors: parsed.errors };
}
