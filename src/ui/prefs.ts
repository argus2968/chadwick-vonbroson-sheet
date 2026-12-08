/**
 * Browser & Gameplay Preferences (`sheet.prefs.v2` — not part of the character record):
 * - Audio state & 3-bus mix levels (Master, SFX & Foley, Ambient)
 * - Workspace posture ('arena' vs 'split')
 * - Visual skins ('paper' | 'dark' | 'grimoire' | 'vellum')
 * - Real GPU & Tabletop Preferences:
 *     * diceMode: '3d' (WebGL2 polyhedra) | '2d' (crisp vector SVG)
 *     * vfxLevel: 'full' | 'subtle' | 'off' (wired into GpuFxStage & ArenaMatCanvas)
 *     * rollSpeed: 'cinematic' | 'snappy' | 'instant' (wired into Dice & Stage reveal timing)
 *     * reduceMotion: explicit override wired into `forceReducedMotion()`
 *     * dmCopyFormat: 'compact' | 'detailed' (wired into AI-DM clipboard dispatch)
 */
import { create } from 'zustand';
import { forceReducedMotion } from './fx/step';
import { setBusLevels, setSound } from './seams/sound';
import type { Theme } from './view/controller';

export const THEMES: readonly { id: Theme; name: string; subtitle: string }[] = [
  { id: 'dark', name: 'Dark', subtitle: 'Midnight indigo-obsidian, pewter crescents & acidic cyan dots' },
  { id: 'grimoire', name: 'Grimoire', subtitle: 'Forged iron, alabaster stone plaques & chased flat brass' },
  { id: 'paper', name: 'Paper', subtitle: 'Warm cream press stock, charcoal slabs & vermilion halftones' },
  { id: 'vellum', name: 'Vellum', subtitle: 'Alabaster daylight folio, lapis lazuli & botanical gilt' },
];

export type WorkspaceMode = 'arena' | 'split';
export type DiceMode = '3d' | '2d';
export type VfxLevel = 'full' | 'subtle' | 'off';
export type RollSpeed = 'cinematic' | 'snappy' | 'instant';
export type DmCopyFormat = 'compact' | 'detailed';

const KEY = 'sheet.prefs.v2';

interface StoredPrefs {
  sound?: boolean;
  masterVol?: number;
  sfxVol?: number;
  ambientVol?: number;
  workspace?: WorkspaceMode;
  diceMode?: DiceMode;
  vfxLevel?: VfxLevel;
  rollSpeed?: RollSpeed;
  reduceMotion?: boolean;
  dmCopyFormat?: DmCopyFormat;
}

interface Prefs {
  sound: boolean;
  masterVol: number;
  sfxVol: number;
  ambientVol: number;
  workspace: WorkspaceMode;
  diceMode: DiceMode;
  vfxLevel: VfxLevel;
  rollSpeed: RollSpeed;
  reduceMotion: boolean;
  dmCopyFormat: DmCopyFormat;
  toggleSound(): void;
  setSoundEnabled(on: boolean): void;
  setMasterVol(v: number): void;
  setSfxVol(v: number): void;
  setAmbientVol(v: number): void;
  setWorkspace(mode: WorkspaceMode): void;
  toggleWorkspace(): void;
  setDiceMode(mode: DiceMode): void;
  setVfxLevel(level: VfxLevel): void;
  setRollSpeed(speed: RollSpeed): void;
  setReduceMotion(on: boolean): void;
  setDmCopyFormat(fmt: DmCopyFormat): void;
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
    diceMode: '3d',
    vfxLevel: 'full',
    rollSpeed: 'cinematic',
    reduceMotion: false,
    dmCopyFormat: 'compact',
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
      diceMode: p.diceMode === '3d' || p.diceMode === '2d' ? p.diceMode : fallback.diceMode,
      vfxLevel: p.vfxLevel === 'full' || p.vfxLevel === 'subtle' || p.vfxLevel === 'off' ? p.vfxLevel : fallback.vfxLevel,
      rollSpeed: p.rollSpeed === 'cinematic' || p.rollSpeed === 'snappy' || p.rollSpeed === 'instant' ? p.rollSpeed : fallback.rollSpeed,
      reduceMotion: p.reduceMotion === true,
      dmCopyFormat: p.dmCopyFormat === 'compact' || p.dmCopyFormat === 'detailed' ? p.dmCopyFormat : fallback.dmCopyFormat,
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
      diceMode: s.diceMode,
      vfxLevel: s.vfxLevel,
      rollSpeed: s.rollSpeed,
      reduceMotion: s.reduceMotion,
      dmCopyFormat: s.dmCopyFormat,
    };
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* private mode / quota */
  }
}

const init = load();
if (init.reduceMotion) forceReducedMotion(true);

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
  setDiceMode: (diceMode) => {
    set({ diceMode });
    save(get());
  },
  setVfxLevel: (vfxLevel) => {
    set({ vfxLevel });
    save(get());
  },
  setRollSpeed: (rollSpeed) => {
    set({ rollSpeed });
    save(get());
  },
  setReduceMotion: (reduceMotion) => {
    forceReducedMotion(reduceMotion ? true : null);
    set({ reduceMotion });
    save(get());
  },
  setDmCopyFormat: (dmCopyFormat) => {
    set({ dmCopyFormat });
    save(get());
  },
}));
