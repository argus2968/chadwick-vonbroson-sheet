/**
 * Browser preferences (not part of the character record):
 * - Audio state & 3-bus mix levels (Master, SFX & Foley, Ambient)
 * - Workspace posture ('arena' full-immersion vs 'split' with docked Reference Sheet)
 * - Available visual skins (Paper, Dark, Grimoire)
 */
import { create } from 'zustand';
import { setBusLevels, setSound } from './seams/sound';
import type { Theme } from './view/controller';

export const THEMES: readonly { id: Theme; name: string }[] = [
  { id: 'paper', name: 'Paper' },
  { id: 'dark', name: 'Dark' },
  { id: 'grimoire', name: 'Grimoire' },
  { id: 'vellum', name: 'Vellum' },
];

export type WorkspaceMode = 'arena' | 'split';

const KEY = 'sheet.prefs.v2';

interface StoredPrefs {
  sound?: boolean;
  masterVol?: number;
  sfxVol?: number;
  ambientVol?: number;
  workspace?: WorkspaceMode;
}

interface Prefs {
  sound: boolean;
  masterVol: number;
  sfxVol: number;
  ambientVol: number;
  workspace: WorkspaceMode;
  toggleSound(): void;
  setSoundEnabled(on: boolean): void;
  setMasterVol(v: number): void;
  setSfxVol(v: number): void;
  setAmbientVol(v: number): void;
  setWorkspace(mode: WorkspaceMode): void;
  toggleWorkspace(): void;
}

function defaultWorkspace(): WorkspaceMode {
  if (typeof window === 'undefined') return 'arena';
  return window.innerWidth >= 1850 ? 'split' : 'arena';
}

function load(): Required<StoredPrefs> {
  const fallback: Required<StoredPrefs> = {
    sound: false,
    masterVol: 0.75,
    sfxVol: 0.9,
    ambientVol: 0,
    workspace: defaultWorkspace(),
  };
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem('sheet.prefs.v1');
    if (!raw) return fallback;
    const p = JSON.parse(raw) as StoredPrefs;
    return {
      sound: p.sound === true,
      masterVol: typeof p.masterVol === 'number' ? Math.max(0, Math.min(1, p.masterVol)) : fallback.masterVol,
      sfxVol: typeof p.sfxVol === 'number' ? Math.max(0, Math.min(1, p.sfxVol)) : fallback.sfxVol,
      ambientVol: typeof p.ambientVol === 'number' ? Math.max(0, Math.min(1, p.ambientVol)) : fallback.ambientVol,
      workspace: p.workspace === 'arena' || p.workspace === 'split' ? p.workspace : fallback.workspace,
    };
  } catch {
    return fallback;
  }
}

function save(s: Prefs): void {
  try {
    const payload: StoredPrefs = {
      sound: s.sound,
      masterVol: s.masterVol,
      sfxVol: s.sfxVol,
      ambientVol: s.ambientVol,
      workspace: s.workspace,
    };
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* private mode / quota */
  }
}

const init = load();

export const usePrefs = create<Prefs>()((set, get) => ({
  ...init,
  toggleSound: () => {
    const sound = !get().sound;
    setSound(sound);
    set({ sound });
    const s = get();
    setBusLevels(s.masterVol, s.sfxVol, s.ambientVol);
    save(s);
  },
  setSoundEnabled: (sound) => {
    setSound(sound);
    set({ sound });
    const s = get();
    setBusLevels(s.masterVol, s.sfxVol, s.ambientVol);
    save(s);
  },
  setMasterVol: (masterVol) => {
    const v = Math.max(0, Math.min(1, masterVol));
    set({ masterVol: v });
    const s = get();
    setBusLevels(s.masterVol, s.sfxVol, s.ambientVol);
    save(s);
  },
  setSfxVol: (sfxVol) => {
    const v = Math.max(0, Math.min(1, sfxVol));
    set({ sfxVol: v });
    const s = get();
    setBusLevels(s.masterVol, s.sfxVol, s.ambientVol);
    save(s);
  },
  setAmbientVol: (ambientVol) => {
    const v = Math.max(0, Math.min(1, ambientVol));
    set({ ambientVol: v });
    const s = get();
    setBusLevels(s.masterVol, s.sfxVol, s.ambientVol);
    save(s);
  },
  setWorkspace: (workspace) => {
    set({ workspace });
    save(get());
  },
  toggleWorkspace: () => {
    const workspace: WorkspaceMode = get().workspace === 'arena' ? 'split' : 'arena';
    set({ workspace });
    save(get());
  },
}));
