/**
 * Loading and saving the Character.
 *
 * Keys:
 * - `chadwick_vonbroson_v3`          the saved game of this app
 * - `chadwick_vonbroson_solo_v1`     the old sheet's saved game. Read only: never written, never deleted.
 * - `chadwick_vonbroson_v3_rejected` a v3 save that failed validation, kept so nothing is lost
 */
import { isLegacyState, migrateLegacyState, validateLegacyImportShape } from '../../legacy/migrate';
import { LEGACY_STORAGE_KEY } from '../../legacy/types';
import { characterSchema, parseCharacter } from '../model/schema';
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
  removeItem?(key: string): void;
}

export function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

/** localStorage when it works, otherwise memory (private windows, sandboxed previews). */
export function browserStorage(): { storage: StorageLike; persistent: boolean } {
  try {
    const ls = (globalThis as { localStorage?: StorageLike & { removeItem(k: string): void } }).localStorage;
    if (!ls) return { storage: memoryStorage(), persistent: false };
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
    // Keep the game: only the fields that fail are put back to the defaults, and each is named.
    const repaired = repairCharacter(saved.value);
    if (repaired) {
      problems.push(
        `The saved game had ${repaired.fixed.length === 1 ? 'a field' : `${repaired.fixed.length} fields`} it could not read; ${repaired.fixed.length === 1 ? 'it was' : 'they were'} reset and everything else was kept: ${repaired.fixed.join('; ')}. The original is kept under "${REJECTED_KEY}".`,
      );
      return { character: upgraded(repaired.character), origin: 'saved', problems };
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
    const shapeErrors = validateLegacyImportShape(data);
    if (shapeErrors.length > 0) return { ok: false, errors: shapeErrors };
    const check = parseCharacter(migrateLegacyState(data));
    return check.ok ? { ok: true, character: upgraded(check.character), from: 'legacy' } : { ok: false, errors: check.errors };
  }
  const parsed = parseCharacter(data);
  return parsed.ok ? { ok: true, character: upgraded(parsed.character), from: 'v3' } : { ok: false, errors: parsed.errors };
}

/**
 * A save that fails validation, mended field by field: each failing path is set to the default
 * character's value at that path (or removed when the defaults have none there), up to 40 times.
 * Returns null when the data is not an object or cannot be mended.
 */
export function repairCharacter(data: unknown): { character: Character; fixed: string[] } | null {
  if (data == null || typeof data !== 'object' || Array.isArray(data)) return null;
  // Only a save whose shape is whole is mended: one missing a whole section is not this game.
  for (const [key, schema] of Object.entries(characterSchema.shape)) {
    if (!(key in data) && !(schema as { safeParse(v: unknown): { success: boolean } }).safeParse(undefined).success) return null;
  }
  const draft = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  const defaults = makeDefaultCharacter() as unknown as Record<string, unknown>;
  const fixed: string[] = [];
  for (let pass = 0; pass < 40; pass++) {
    const res = characterSchema.safeParse(draft);
    if (res.success) return fixed.length ? { character: res.data as Character, fixed } : null;
    const issue = res.error.issues[0]!;
    const path = issue.path.filter((k): k is string | number => typeof k !== 'symbol');
    if (!path.length) return null;
    // Inside a list, the record that holds the fault is dropped whole (another record at the same
    // index of the defaults would be a different thing); elsewhere the field takes the default.
    const firstIndex = path.findIndex((k) => typeof k === 'number');
    const target = firstIndex >= 0 ? path.slice(0, firstIndex + 1) : path;
    const parent = get(draft, target.slice(0, -1));
    if (parent == null || typeof parent !== 'object') return null;
    const key = target[target.length - 1]!;
    const was = (parent as Record<string | number, unknown>)[key];
    const fallback = firstIndex >= 0 ? undefined : get(defaults, target);
    if (fallback === undefined) {
      if (Array.isArray(parent) && typeof key === 'number') parent.splice(key, 1);
      else delete (parent as Record<string | number, unknown>)[key];
      fixed.push(`${target.join('.')} (${short(was)}) removed`);
    } else {
      (parent as Record<string | number, unknown>)[key] = JSON.parse(JSON.stringify(fallback));
      fixed.push(`${target.join('.')} was ${short(was)}, now ${short(fallback)}`);
    }
  }
  return null;
}

function get(root: unknown, path: (string | number)[]): unknown {
  let node = root;
  for (const k of path) {
    if (node == null || typeof node !== 'object') return undefined;
    node = (node as Record<string | number, unknown>)[k];
  }
  return node;
}

function short(v: unknown): string {
  const t = v === undefined ? 'missing' : JSON.stringify(v);
  return t.length > 40 ? `${t.slice(0, 37)}...` : t;
}
