/**
 * The sheet store: one Character, commands that change it, undo/redo and a readable log.
 *
 * Every change goes through `dispatch(command)`. The store runs the command on an immer draft,
 * records the patches for undo, appends one log line and saves. Nothing else writes the Character.
 */
import { applyPatches, enablePatches, produceWithPatches } from 'immer';
import type { Draft, Patch } from 'immer';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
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

/**
 * `roll`: the dice the command threw, when it threw any (see CommandOutcome.roll).
 * `warnings`: rules the command bent; the change was made anyway (see CommandOutcome.warnings).
 */
export type DispatchResult = { ok: true; text: string | null; roll?: CommandRoll; warnings?: RuleWarning[] } | { ok: false; error: string };

export interface SheetState {
  character: Character;
  /** Where the Character came from at load: this app's save, the old sheet's save, or the defaults. */
  origin: LoadOrigin;
  /** Messages from loading that the player should see. */
  problems: string[];
  /** false when the browser refuses storage and changes live only in memory. */
  persistent: boolean;
  past: UndoStep[];
  future: UndoStep[];
  dispatch(command: Command): DispatchResult;
  undo(): string | null;
  redo(): string | null;
  /** Replaces the whole Character (import, reset). Clears undo history. */
  replace(character: Character, logText: string): void;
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

export function createSheetStore(options: SheetStoreOptions = {}): StoreApi<SheetState> {
  const fallback = options.storage ? { storage: options.storage, persistent: options.persistent ?? true } : browserStorage();
  const storage = fallback.storage;
  const now = options.now ?? (() => Date.now());
  const rng = options.rng ?? (() => Math.random());
  const loaded = loadCharacter(storage);

  return createStore<SheetState>()((set, get) => {
    const commit = (character: Character, extra: Partial<SheetState>) => {
      set({ character, ...extra });
      saveCharacter(storage, character);
    };

    return {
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
          result = produceWithPatches(get().character, (draft: Draft<Character>) => {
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
          // Any other failure inside a command is a refusal too: the draft is thrown away and the
          // saved Character is untouched, so one bad call can never break the store.
          return { ok: false, error: `${command.name} failed: ${e instanceof Error ? e.message : String(e)}. Nothing changed.` };
        }
        const [next, patches, inverse] = result;
        // Nothing changed: no undo step and no log line, but what the command reported still goes back.
        if (!patches.length) return { ok: true, text: null, ...(warnings.length ? { warnings } : {}) };
        const step: UndoStep = { command: command.name, text: text ?? command.name, patches, inverse };
        commit(next, { past: [...get().past, step].slice(-UNDO_CAP), future: [] });
        return { ok: true, text, ...(roll ? { roll } : {}), ...(warnings.length ? { warnings } : {}) };
      },

      undo() {
        const { past, future, character } = get();
        const step = past[past.length - 1];
        if (!step) return null;
        commit(applyPatches(character, step.inverse), { past: past.slice(0, -1), future: [...future, step] });
        return step.text;
      },

      redo() {
        const { past, future, character } = get();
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
          log: [...character.log, { id: logId(at), at, kind: 'system' as const, command: 'replace', text: logText }].slice(-LOG_CAP),
        };
        commit(next, { past: [], future: [], origin: 'saved' });
      },
    };
  });
}

let singleton: StoreApi<SheetState> | null = null;

/** The app's one store, created on first use (so tests and tools can import this file freely). */
export function sheetStore(): StoreApi<SheetState> {
  singleton ??= createSheetStore();
  return singleton;
}

/** React hook: `const hp = useSheet((s) => s.character.vitals.hp)`. */
export function useSheet<T>(selector: (state: SheetState) => T): T {
  return useStore(sheetStore(), selector);
}

/** Runs a command on the app's store. */
export function dispatch(command: Command): DispatchResult {
  return sheetStore().getState().dispatch(command);
}
