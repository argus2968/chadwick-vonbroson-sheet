/**
 * Multi-Character Hero Vault persistence (`sheet:roster:v1`).
 * Allows switching seamlessly between saved characters (preserving Chadwick VonBroson's
 * full live state), forging multi-book Lv 1–20 multiclass characters, importing characters
 * from JSON / HTML / D&D Beyond / Foundry / Markdown, duplicating builds, updating portraits,
 * and backing up / restoring the entire Hero Vault cleanly.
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
  syncActive(): void;
  switchTo(id: string): void;
  createAndSwitch(opts: BlankCharacterOptions): RosterEntry;
  addCharacterAndSwitch(character: Character, opts?: { replaceActive?: boolean; logNote?: string }): RosterEntry;
  updateCharacterById(id: string, character: Character, logNote?: string): RosterEntry | null;
  duplicateAndSwitch(id: string): RosterEntry | null;
  updatePortrait(id: string, dataUrl: string | null): void;
  exportRosterBundle(): string;
  importRosterBundle(raw: string): { ok: true; added: number; skipped: number } | { ok: false; error: string };
  remove(id: string): void;
}

function summaryOf(c: Character): string {
  return `Lv ${c.level} ${c.identity.classLabel || c.classes?.[0]?.name || 'Adventurer'}`;
}

function cloneChar(c: Character): Character {
  return JSON.parse(JSON.stringify(c)) as Character;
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

function makeUniqueSlotId(entries: readonly RosterEntry[]): string {
  const base = `char-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  if (!entries.some((e) => e.id === base)) return base;
  return `${base}-${entries.length}`;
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
    const entries = saved.entries.map((e) =>
      e.id === saved.activeId ? { ...e, name: current.identity.name, summary: summaryOf(current), character: current } : e,
    );
    set({ entries, activeId: saved.activeId });
  },

  syncActive: () => {
    const st = get();
    if (st.entries.length === 0) {
      st.hydrate();
      return;
    }
    const current = sheetStore().getState().character;
    const entries = st.entries.map((e) =>
      e.id === st.activeId ? { ...e, name: current.identity.name, summary: summaryOf(current), character: current } : e,
    );
    set({ entries });
    writeSaved(entries, st.activeId);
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
    const created = createBlankCharacter(opts);
    return get().addCharacterAndSwitch(created, {
      logNote: `Created ${created.identity.name} (${summaryOf(created)}).`,
    });
  },

  addCharacterAndSwitch: (character, opts) => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    const fresh = get();
    const liveChar = sheetStore().getState().character;
    const synced = fresh.entries.map((e) =>
      e.id === fresh.activeId ? { ...e, name: liveChar.identity.name, summary: summaryOf(liveChar), character: liveChar } : e,
    );

    if (opts?.replaceActive) {
      const updated = synced.map((e) =>
        e.id === fresh.activeId
          ? { ...e, name: character.identity.name, summary: summaryOf(character), character }
          : e,
      );
      const entry = updated.find((e) => e.id === fresh.activeId)!;
      sheetStore().getState().replace(character, opts.logNote ?? `Loaded ${character.identity.name}.`);
      set({ entries: updated, activeId: entry.id });
      writeSaved(updated, entry.id);
      return entry;
    }

    const entry: RosterEntry = {
      id: makeUniqueSlotId(synced),
      name: character.identity.name,
      summary: summaryOf(character),
      character,
    };
    const next = [...synced, entry];
    sheetStore().getState().replace(character, opts?.logNote ?? `Added ${character.identity.name} (${entry.summary}) to Hero Vault.`);
    set({ entries: next, activeId: entry.id });
    writeSaved(next, entry.id);
    return entry;
  },

  updateCharacterById: (id, character, logNote) => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    const fresh = get();
    const target = fresh.entries.find((e) => e.id === id);
    if (!target) return null;
    const updatedEntry: RosterEntry = {
      id,
      name: character.identity.name,
      summary: summaryOf(character),
      character,
    };
    const next = fresh.entries.map((e) => (e.id === id ? updatedEntry : e));
    sheetStore().getState().replace(character, logNote ?? `Updated ${character.identity.name} (${updatedEntry.summary}).`);
    set({ entries: next, activeId: id });
    writeSaved(next, id);
    return updatedEntry;
  },

  duplicateAndSwitch: (id) => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    const fresh = get();
    const src = fresh.entries.find((e) => e.id === id);
    if (!src) return null;
    const baseChar = id === fresh.activeId ? sheetStore().getState().character : src.character;
    const copy = cloneChar(baseChar);
    copy.identity.name = `${copy.identity.name} (Copy)`;
    copy.updatedAt = Date.now();
    return get().addCharacterAndSwitch(copy, { logNote: `Duplicated ${src.name} as ${copy.identity.name}.` });
  },

  updatePortrait: (id, dataUrl) => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    const fresh = get();
    const updated = fresh.entries.map((e) => {
      if (e.id !== id) return e;
      const nextChar: Character = {
        ...e.character,
        identity: { ...e.character.identity, portrait: dataUrl },
      };
      return { ...e, character: nextChar };
    });
    if (id === fresh.activeId) {
      const liveChar = sheetStore().getState().character;
      sheetStore()
        .getState()
        .replace(
          { ...liveChar, identity: { ...liveChar.identity, portrait: dataUrl } },
          dataUrl ? 'Updated character portrait.' : 'Cleared character portrait.',
        );
    }
    set({ entries: updated });
    writeSaved(updated, fresh.activeId);
  },

  exportRosterBundle: () => {
    const st = get();
    if (st.entries.length === 0) st.hydrate();
    st.syncActive();
    const fresh = get();
    return JSON.stringify(
      {
        kind: 'hero-vault-bundle',
        version: 1,
        exportedAt: new Date().toISOString(),
        activeId: fresh.activeId,
        entries: fresh.entries.map((e) => ({ id: e.id, character: e.character })),
      },
      null,
      2,
    );
  },

  importRosterBundle: (raw) => {
    try {
      const parsed = JSON.parse(raw) as { entries?: unknown[] };
      if (!parsed || !Array.isArray(parsed.entries) || parsed.entries.length === 0) {
        return { ok: false, error: 'Not a valid Hero Vault backup file (missing entries array).' };
      }
      const st = get();
      if (st.entries.length === 0) st.hydrate();
      st.syncActive();
      const fresh = get();
      const next = [...fresh.entries];
      let added = 0;
      let skipped = 0;

      for (const item of parsed.entries) {
        const rec = item as { id?: string; character?: unknown };
        const res = parseCharacter(rec?.character);
        if (!res.ok) {
          skipped++;
          continue;
        }
        const alreadyExists = next.some(
          (e) =>
            e.name.toLowerCase() === res.character.identity.name.toLowerCase() &&
            e.character.level === res.character.level &&
            e.character.identity.classLabel === res.character.identity.classLabel,
        );
        if (alreadyExists) {
          skipped++;
          continue;
        }
        next.push({
          id: makeUniqueSlotId(next),
          name: res.character.identity.name,
          summary: summaryOf(res.character),
          character: res.character,
        });
        added++;
      }

      if (added === 0 && skipped === 0) {
        return { ok: false, error: 'No valid characters found inside backup file.' };
      }
      set({ entries: next });
      writeSaved(next, fresh.activeId);
      return { ok: true, added, skipped };
    } catch (e) {
      return { ok: false, error: `Invalid backup JSON: ${(e as Error).message}` };
    }
  },

  remove: (id) => {
    const st = get();
    if (st.entries.length <= 1) return;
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
