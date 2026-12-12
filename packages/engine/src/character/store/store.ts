/**
 * Pure-TS character store: one Character, commands that change it, undo/redo and a readable log.
 * Zero React, zero Zustand — runs identically in Node, browser, and Svelte 5 runes wrappers.
 */
import { applyPatches, enablePatches, produceWithPatches } from 'immer';
import type { Draft, Patch } from 'immer';
import type { Character, LogEntry, LogKind } from '../model/types';
import { CommandError } from './commands';
import type { Command, CommandContext, CommandRoll, RuleWarning } from './commands';
import { browserStorage, loadCharacter, saveCharacter } from './persistence';
import type { LoadOrigin, StorageLike } from './persistence';

enablePatches();

/** Log lines kept in the saved game. */
export const LOG_CAP = 400;
/** Undo steps kept in memory (not saved). */
export const UNDO_CAP = 200;

export interface UndoStep {
  command: string;
  text: string;
  patches: Patch[];
  inverse: Patch[];
}

export type DispatchResult =
  | { ok: true; text: string | null; roll?: CommandRoll; warnings?: RuleWarning[] }
  | { ok: false; error: string };

export interface SheetState {
  character: Character;
  origin: LoadOrigin;
  problems: string[];
  persistent: boolean;
  past: UndoStep[];
  future: UndoStep[];
  dispatch(command: Command): DispatchResult;
  undo(): string | null;
  redo(): string | null;
  replace(character: Character, logText: string): void;
}

export type SheetStoreListener = (state: SheetState, prevState: SheetState) => void;

export interface SheetStore {
  getState(): SheetState;
  getInitialState(): SheetState;
  setState(partial: Partial<SheetState> | ((state: SheetState) => Partial<SheetState>)): void;
  subscribe(listener: SheetStoreListener): () => void;
}

export interface SheetStoreOptions {
  storage?: StorageLike;
  persistent?: boolean;
  now?: () => number;
  rng?: () => number;
}

let logCounter = 0;
function logId(now: number): string {
  logCounter = (logCounter + 1) % 1_000_000;
  return `${now.toString(36)}-${logCounter.toString(36)}`;
}

export function createCharacterStore(options: SheetStoreOptions = {}): SheetStore {
  const fallback = options.storage
    ? { storage: options.storage, persistent: options.persistent ?? true }
    : browserStorage();
  const storage = fallback.storage;
  const now = options.now ?? (() => Date.now());
  const rng = options.rng ?? (() => Math.random());
  const loaded = loadCharacter(storage);

  const listeners = new Set<SheetStoreListener>();
  let state!: SheetState;
  let notifying = false;
  const pending: Array<{ next: SheetState; prev: SheetState }> = [];

  const getState = (): SheetState => state;

  const setState: SheetStore['setState'] = (partial) => {
    const nextPatch = typeof partial === 'function' ? partial(state) : partial;
    if (!nextPatch || Object.is(nextPatch, state)) return;
    const prev = state;
    const next = { ...state, ...nextPatch };
    state = next;
    pending.push({ next, prev });
    if (notifying) return;
    notifying = true;
    try {
      while (pending.length > 0) {
        const event = pending.shift()!;
        for (const listener of [...listeners]) {
          if (listeners.has(listener)) listener(event.next, event.prev);
        }
      }
    } finally {
      pending.length = 0;
      notifying = false;
    }
  };

  const commit = (character: Character, extra: Partial<SheetState>) => {
    saveCharacter(storage, character);
    setState({ character, ...extra });
  };

  const initialState: SheetState = {
    character: loaded.character,
    origin: loaded.origin,
    problems: loaded.problems,
    persistent: fallback.persistent,
    past: [],
    future: [],

    dispatch(command) {
      const ctx: CommandContext = { now: now(), rng };
      let text: string | null = null;
      let kind: LogKind = command.kind;
      let roll: CommandRoll | null = null;
      let warnings: RuleWarning[] = [];
      let result: readonly [Character, Patch[], Patch[]];
      try {
        result = produceWithPatches(getState().character, (draft: Draft<Character>) => {
          const out = command.run(draft, ctx);
          if (typeof out === 'string') text = out;
          else if (out) {
            text = out.text;
            if (out.kind) kind = out.kind;
            if (out.roll) roll = out.roll;
            if (out.warnings?.length) warnings = out.warnings;
          }
          if (text != null) {
            const entry: LogEntry = { id: logId(ctx.now), at: ctx.now, kind, command: command.name, text };
            draft.log.push(entry);
            if (draft.log.length > LOG_CAP) draft.log.splice(0, draft.log.length - LOG_CAP);
            draft.updatedAt = ctx.now;
          }
        });
      } catch (e) {
        if (e instanceof CommandError) return { ok: false, error: e.message };
        return {
          ok: false,
          error: `${command.name} failed: ${e instanceof Error ? e.message : String(e)}. Nothing changed.`,
        };
      }
      const [next, patches, inverse] = result;
      if (!patches.length) return { ok: true, text: null, ...(warnings.length ? { warnings } : {}) };
      const step: UndoStep = { command: command.name, text: text ?? command.name, patches, inverse };
      commit(next, { past: [...getState().past, step].slice(-UNDO_CAP), future: [] });
      return { ok: true, text, ...(roll ? { roll } : {}), ...(warnings.length ? { warnings } : {}) };
    },

    undo() {
      const { past, future, character } = getState();
      const step = past[past.length - 1];
      if (!step) return null;
      commit(applyPatches(character, step.inverse), { past: past.slice(0, -1), future: [...future, step] });
      return step.text;
    },

    redo() {
      const { past, future, character } = getState();
      const step = future[future.length - 1];
      if (!step) return null;
      commit(applyPatches(character, step.patches), { past: [...past, step], future: future.slice(0, -1) });
      return step.text;
    },

    replace(character, logText) {
      const at = now();
      const next: Character = {
        ...character,
        updatedAt: at,
        log: [
          ...character.log,
          { id: logId(at), at, kind: 'system' as const, command: 'replace', text: logText },
        ].slice(-LOG_CAP),
      };
      commit(next, { past: [], future: [], origin: 'saved' });
    },
  };

  state = initialState;

  return {
    getState,
    getInitialState: () => initialState,
    setState,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Backward-compatible alias for `createCharacterStore`. */
export const createSheetStore = createCharacterStore;

let singleton: SheetStore | null = null;

/** Lazy singleton store for callers that omit an explicit target. */
export function sheetStore(): SheetStore {
  singleton ??= createCharacterStore();
  return singleton;
}

/** Resets the lazy singleton (useful for isolated tests). */
export function resetSheetStore(): void {
  singleton = null;
}

/** Runs a command on the lazy singleton store. */
export function dispatch(command: Command): DispatchResult {
  return sheetStore().getState().dispatch(command);
}
