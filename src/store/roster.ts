/**
 * Multi-Character Roster persistence (`sheet:roster:v1`).
 * Allows switching seamlessly between saved characters (preserving Chadwick VonBroson's
 * full live state) and forging new Lv 1–20 universal 5e characters via `createBlankCharacter()`.
 */
import { create } from 'zustand';
import { createBlankCharacter, type BlankCharacterOptions } from '../model/catalog/srd5e';
import { parseCharacter } from '../model/schema';
import type { Character } from '../model/types';
import { sheetStore } from './store';

const STORAGE_KEY = 'sheet:roster:v1';

export interface RosterEntry {
  id: string;
  name: string;
  summary: string;
  character: Character;
}

interface RosterState {
  entries: RosterEntry[];
  activeId: string;
  hydrate(): void;
  switchTo(id: string): void;
  createAndSwitch(opts: BlankCharacterOptions): RosterEntry;
  remove(id: string): void;
}

function summaryOf(c: Character): string {
  return `Lv ${c.level} ${c.identity.classLabel || c.classes?.[0]?.name || 'Adventurer'}`;
}

function readSaved(): { entries: RosterEntry[]; activeId: string } | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { entries?: unknown[]; activeId?: string };
    if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) return null;
    const entries: RosterEntry[] = [];
    for (const item of parsed.entries) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { id?: string; character?: unknown };
      if (!rec.id) continue;
      const res = parseCharacter(rec.character);
      if (res.ok) {
        entries.push({ id: rec.id, name: res.character.identity.name, summary: summaryOf(res.character), character: res.character });
      }
    }
    if (entries.length === 0) return null;
    return { entries, activeId: parsed.activeId && entries.some((e) => e.id === parsed.activeId) ? parsed.activeId : entries[0]!.id };
  } catch {
    return null;
  }
}

function writeSaved(entries: RosterEntry[], activeId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ entries, activeId }));
  } catch {
    /* quota or disabled storage */
  }
}

export const useRoster = create<RosterState>()((set, get) => ({
  entries: [],
  activeId: 'primary',

  hydrate: () => {
    const current = sheetStore().getState().character;
    const saved = readSaved();
    if (!saved) {
      const first: RosterEntry = {
        id: 'primary',
        name: current.identity.name,
        summary: summaryOf(current),
        character: current,
      };
      set({ entries: [first], activeId: first.id });
      writeSaved([first], first.id);
      return;
    }
    // Keep the currently loaded character synced onto active slot
    const entries = saved.entries.map((e) =>
      e.id === saved.activeId ? { ...e, name: current.identity.name, summary: summaryOf(current), character: current } : e,
    );
    set({ entries, activeId: saved.activeId });
  },

  switchTo: (id) => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    const fresh = get();
    if (id === fresh.activeId) return;
    const target = fresh.entries.find((e) => e.id === id);
    if (!target) return;
    const liveChar = sheetStore().getState().character;
    const updated = fresh.entries.map((e) =>
      e.id === fresh.activeId ? { ...e, name: liveChar.identity.name, summary: summaryOf(liveChar), character: liveChar } : e,
    );
    sheetStore().getState().replace(target.character, `Switched character to ${target.character.identity.name}.`);
    set({ entries: updated, activeId: id });
    writeSaved(updated, id);
  },

  createAndSwitch: (opts) => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    const fresh = get();
    const liveChar = sheetStore().getState().character;
    const synced = fresh.entries.map((e) =>
      e.id === fresh.activeId ? { ...e, name: liveChar.identity.name, summary: summaryOf(liveChar), character: liveChar } : e,
    );
    const created = createBlankCharacter(opts);
    const entry: RosterEntry = {
      id: `char-${Date.now().toString(36)}`,
      name: created.identity.name,
      summary: summaryOf(created),
      character: created,
    };
    const next = [...synced, entry];
    sheetStore().getState().replace(created, `Created ${created.identity.name} (${entry.summary}).`);
    set({ entries: next, activeId: entry.id });
    writeSaved(next, entry.id);
    return entry;
  },

  remove: (id) => {
    const st = get();
    if (st.entries.length <= 1 || id === 'primary') return;
    const next = st.entries.filter((e) => e.id !== id);
    if (st.activeId === id) {
      const fallback = next[0]!;
      sheetStore().getState().replace(fallback.character, `Switched character to ${fallback.character.identity.name}.`);
      set({ entries: next, activeId: fallback.id });
      writeSaved(next, fallback.id);
    } else {
      set({ entries: next });
      writeSaved(next, st.activeId);
    }
  },
}));
