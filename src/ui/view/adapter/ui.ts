/**
 * Screen state that is not character data: theme, tab, open panel, the roll on the outcome strip
 * and its DM lines, the selected item, the preview. Kept in its own small store, saved in this
 * browser under UI_KEY so a reload shows the same screen. Character data lives only in the sheet
 * store (src/store); nothing here is a second copy of it.
 */
import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { DamageResult, RollResult } from '../../../engine/types';
import type { CentreTab, PanelId, Preview, RollResult as ViewRoll, RuleWarningView, D20Result, Theme } from '../controller';
import type { RollSpec } from '../types';

export const UI_KEY = 'sheet.ui.v3';

export interface UiState {
  theme: Theme;
  tab: CentreTab;
  panel: PanelId | null;
  pinned: boolean;
  pickerOpen: boolean;
  searchOpen: boolean;
  preview: Preview | null;
  selectedItemId: string | null;

  /** The roll on the outcome strip, as the view shows it. */
  lastRoll: ViewRoll | null;
  /** The last attack roll (for its damage and the follow-ups). */
  lastAttack: D20Result | null;
  /** The engine's result of the last d20 roll (Lucky, Favored and damage pairing need it). */
  engineRoll: RollResult | null;
  /** The engine's result of the last damage roll. */
  engineDamage: DamageResult | null;
  /** The view roll spec of `engineRoll` (kept with it so a reload can still boost it). */
  engineSpec: RollSpec | null;
  dmLines: string[];
  autoCopy: boolean;
  copiedSeq: number | null;
  seq: number;
  warnings: RuleWarningView[];
  refusal: string | null;
  /** For a weapon with a row per way of attacking (melee, thrown): the row the stage shows, by weapon id. */
  attackModes: Record<string, string>;
  /** The exact text that was last put on the clipboard from the caption (a copy, or auto copy). */
  copiedText: string | null;

  // ---- the table (docs/ADAPTER.md, "The table") ----
  /** This turn so far: one receipt per thing that happened, in order. End turn joins them into one line. */
  turnLog: TurnEntry[];
  /** The entry the roll on the stage writes to: an attack roll, then its reroll, then its damage are one entry. */
  turnChain: number | null;
  /** Whose turn it is on the table: his, or the other side's (after End turn, until his next turn starts). */
  phase: TurnPhase;
  /** What the table knows of the target's armor class. */
  target: TargetMemory;
  /** The answer he gave for an attack roll (by its seq) when the table could not tell: whether it hit. */
  verdicts: Record<number, 'hit' | 'miss'>;
  /** Damage that killed him outright (PHB p. 197): what was left over at 0 hit points, and his maximum. Screen memory of why; the marks are in the character. */
  killed: { left: number; max: number } | null;
  /** The turn as it stood when End turn was pressed, so the first Undo after it takes End turn back. `depth`: the undo depth then. */
  ended: { depth: number; turnLog: TurnEntry[]; turnChain: number | null; dmLines: string[]; lastRoll: ViewRoll | null } | null;
}

export type TurnPhase = 'mine' | 'theirs';
export interface TurnEntry {
  id: number;
  line: string;
}
/** The target's armor class as far as the table knows it: the number itself, or what hits and misses have shown. */
export interface TargetMemory {
  /** The armor class, when he typed it or the bounds met. */
  ac: number | null;
  /** The lowest attack total known to hit. */
  hitAt: number | null;
  /** The highest attack total known to miss. */
  missAt: number | null;
}
export const NO_TARGET: TargetMemory = { ac: null, hitAt: null, missAt: null };

const PERSISTED: (keyof UiState)[] = ['theme', 'tab', 'pinned', 'lastRoll', 'lastAttack', 'engineRoll', 'engineSpec', 'engineDamage', 'dmLines', 'autoCopy', 'copiedSeq', 'copiedText', 'seq', 'attackModes', 'turnLog', 'turnChain', 'phase', 'target', 'verdicts'];

export function initialUi(): UiState {
  return {
    theme: 'paper',
    tab: 'combat',
    panel: null,
    pinned: false,
    pickerOpen: false,
    searchOpen: false,
    preview: null,
    selectedItemId: null,
    lastRoll: null,
    lastAttack: null,
    engineRoll: null,
    engineSpec: null,
    engineDamage: null,
    dmLines: [],
    autoCopy: true,
    copiedSeq: null,
    seq: 0,
    warnings: [],
    refusal: null,
    attackModes: {},
    copiedText: null,
    turnLog: [],
    turnChain: null,
    phase: 'mine',
    target: { ...NO_TARGET },
    verdicts: {},
    killed: null,
    ended: null,
  };
}

export interface UiStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function load(storage: UiStorage | null): Partial<UiState> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(UI_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as Partial<UiState>;
    if (!v || typeof v !== 'object') return {};
    const out: Partial<UiState> = {};
    for (const k of PERSISTED) if (v[k] !== undefined) (out as Record<string, unknown>)[k] = v[k];
    if (out.theme && !['paper', 'dark', 'grimoire', 'vellum'].includes(out.theme)) delete out.theme;
    if (out.attackModes !== undefined && (typeof out.attackModes !== 'object' || out.attackModes === null || Array.isArray(out.attackModes))) delete out.attackModes;
    if (out.turnLog !== undefined && !Array.isArray(out.turnLog)) delete out.turnLog;
    if (out.phase !== undefined && out.phase !== 'mine' && out.phase !== 'theirs') delete out.phase;
    if (out.target !== undefined && (typeof out.target !== 'object' || out.target === null)) delete out.target;
    if (out.verdicts !== undefined && (typeof out.verdicts !== 'object' || out.verdicts === null || Array.isArray(out.verdicts))) delete out.verdicts;
    return out;
  } catch {
    return {};
  }
}

export function createUiStore(storage: UiStorage | null): StoreApi<UiState> {
  const store = createStore<UiState>()(() => ({ ...initialUi(), ...load(storage) }));
  if (storage) {
    let queued = false;
    store.subscribe((s, prev) => {
      if (PERSISTED.every((k) => s[k] === prev[k]) || queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        try {
          const now = store.getState();
          storage.setItem(UI_KEY, JSON.stringify(Object.fromEntries(PERSISTED.map((k) => [k, now[k]]))));
        } catch {
          /* storage full or refused: the screen state lasts for this visit */
        }
      });
    });
  }
  return store;
}

/** The parts of the outcome strip that undo and redo put back with the change they belong to. */
export type OutcomeSnapshot = Pick<UiState, 'lastRoll' | 'lastAttack' | 'engineRoll' | 'engineSpec' | 'engineDamage' | 'dmLines' | 'turnLog' | 'turnChain'>;

export function outcomeOf(s: UiState): OutcomeSnapshot {
  return { lastRoll: s.lastRoll, lastAttack: s.lastAttack, engineRoll: s.engineRoll, engineSpec: s.engineSpec, engineDamage: s.engineDamage, dmLines: s.dmLines, turnLog: s.turnLog, turnChain: s.turnChain };
}
