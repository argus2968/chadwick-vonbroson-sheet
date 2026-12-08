/**
 * Pinned panels: a preference of this browser, not part of the character. On a window wide enough
 * to set panels beside the sheet (see PIN_MIN_WIDTH), a pinned panel stays open beside the sheet
 * while other panels are opened and closed next to it. One panel can be pinned; with the open
 * panel that makes two side by side.
 */
import { create } from 'zustand';
import type { PanelId } from '../view/controller';

/** The narrowest window that supports docking a pinned Codex panel beside the Arena. */
export const PIN_MIN_WIDTH = 1200;

const KEY = 'sheet.pins.v1';
interface Pins {
  pinned: PanelId | null;
  togglePin(id: PanelId): void;
  unpin(): void;
}
function load(): PanelId | null {
  try {
    const v = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as { pinned?: PanelId | null }).pinned;
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}
function save(pinned: PanelId | null) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ pinned }));
  } catch {
    /* not saved */
  }
}
export const usePins = create<Pins>()((set, get) => ({
  pinned: load(),
  togglePin: (id) => {
    const pinned = get().pinned === id ? null : id;
    save(pinned);
    set({ pinned });
  },
  unpin: () => {
    save(null);
    set({ pinned: null });
  },
}));
