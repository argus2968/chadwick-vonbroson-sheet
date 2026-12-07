/**
 * Screen state of the Levels panel that others may set: which level is being previewed. Search
 * sets it ("level 9") before it opens the panel. Not part of the character.
 */
import { create } from 'zustand';

interface LevelsUi {
  /** The level whose preview is shown; null = the next level up (or the current one at the top). */
  focus: number | null;
  /** Bumped on every focusLevel call, so the panel scrolls to the row again. */
  seq: number;
  setFocus(level: number | null): void;
}
export const useLevelsUi = create<LevelsUi>()((set) => ({
  focus: null,
  seq: 0,
  setFocus: (focus) => set((s) => ({ focus, seq: s.seq + 1 })),
}));
export const focusLevel = (level: number | null): void => useLevelsUi.getState().setFocus(level);
