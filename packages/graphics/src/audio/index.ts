/**
 * Minimal Typed Deferred Audio Facade (`@chadwick/graphics/audio`).
 *
 * Per R3: Web Audio synthesis and mood stems are DEFERRED.
 * - ZERO `AudioContext` instantiation
 * - ZERO WebAudio synth/stem playback or autoplay errors
 * - Preserves 3-bus preferences (`master`, `sfx`, `ambient` defaulting to `0`)
 *   and subscriber notifications so `AudioPopover` and combat choreography
 *   execute cleanly.
 */
import type { SceneMood } from '@chadwick/core';

export type Cue =
  | 'click'
  | 'clack'
  | 'thud'
  | 'flap'
  | 'tear'
  | 'slash'
  | 'card-lift'
  | 'card-play'
  | 'mod-tick'
  | 'deflect'
  | 'crit-boom'
  | 'turn-bell'
  | 'die-bounce'
  | 'blade-steel'
  | 'thunder-crack'
  | 'flame-whoosh'
  | 'psychic-warp'
  | 'heal-chime'
  | 'page-turn'
  | 'coin'
  | 'scroll';

export const CUES: readonly Cue[] = [
  'click',
  'clack',
  'thud',
  'flap',
  'tear',
  'slash',
  'card-lift',
  'card-play',
  'mod-tick',
  'deflect',
  'crit-boom',
  'turn-bell',
  'die-bounce',
  'blade-steel',
  'thunder-crack',
  'flame-whoosh',
  'psychic-warp',
  'heal-chime',
  'page-turn',
  'coin',
  'scroll',
] as const;

export const SAMPLE_SLOTS: readonly { cue: Cue; label: string; hint: string }[] = [
  { cue: 'card-lift', label: 'Card Lift', hint: 'Soft cardstock flick' },
  { cue: 'card-play', label: 'Card Play', hint: 'Weighted card snap onto mat' },
  { cue: 'click', label: 'Switch Click', hint: 'Tactile toggle snap' },
  { cue: 'flap', label: 'Dice / Flap', hint: 'Split-flap / die rattle' },
  { cue: 'mod-tick', label: 'Modifier Chime', hint: 'Ascending +bonus tick' },
  { cue: 'thud', label: 'Stamp Hit', hint: 'Heavy rubber ink stamp' },
  { cue: 'crit-boom', label: 'Critical Impact', hint: 'Finishing splash hit' },
  { cue: 'slash', label: 'Damage Slash', hint: 'Blade / elemental cut' },
  { cue: 'deflect', label: 'Shield Deflect', hint: 'Ward / block ring' },
  { cue: 'turn-bell', label: 'Turn Chime', hint: 'Turn handoff tone' },
] as const;

export interface AudioPrefs {
  master: number;
  sfx: number;
  ambient: number;
  muted: boolean;
}

export interface SfxOptions {
  delayMs?: number;
  level?: number;
  pitchStep?: number;
}

export type SceneMoodStem = SceneMood | (string & {});

export interface AudioStateSnapshot {
  initialized: boolean;
  prefs: AudioPrefs;
  activeMoodStem: SceneMoodStem;
  lastCue: Cue | null;
}

export const DEFAULT_AUDIO_PREFS: Readonly<AudioPrefs> = {
  master: 70,
  sfx: 80,
  ambient: 0,
  muted: false,
};

const STORAGE_KEY = 'chadwick.audio.prefs.v2';

function clampBus(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function loadPrefs(): AudioPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_AUDIO_PREFS };
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    return {
      master: clampBus(parsed.master, DEFAULT_AUDIO_PREFS.master),
      sfx: clampBus(parsed.sfx, DEFAULT_AUDIO_PREFS.sfx),
      ambient: clampBus(parsed.ambient, DEFAULT_AUDIO_PREFS.ambient),
      muted: parsed.muted === true,
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

function savePrefs(prefs: AudioPrefs): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    /* ignore storage failures */
  }
}

let initialized = false;
let currentPrefs: AudioPrefs = loadPrefs();
let activeMoodStem: SceneMoodStem = 'calm';
let lastCue: Cue | null = null;
const subscribers = new Set<(state: AudioStateSnapshot) => void>();

function notify(): void {
  const snap = getAudioState();
  subscribers.forEach((fn) => fn(snap));
}

export function getAudioPrefs(): AudioPrefs {
  return { ...currentPrefs };
}

export function setAudioPrefs(patch: Partial<AudioPrefs>): AudioPrefs {
  currentPrefs = {
    master: patch.master !== undefined ? clampBus(patch.master, currentPrefs.master) : currentPrefs.master,
    sfx: patch.sfx !== undefined ? clampBus(patch.sfx, currentPrefs.sfx) : currentPrefs.sfx,
    ambient: patch.ambient !== undefined ? clampBus(patch.ambient, currentPrefs.ambient) : currentPrefs.ambient,
    muted: patch.muted !== undefined ? Boolean(patch.muted) : currentPrefs.muted,
  };
  savePrefs(currentPrefs);
  notify();
  return getAudioPrefs();
}

export function getAudioState(): AudioStateSnapshot {
  return {
    initialized,
    prefs: { ...currentPrefs },
    activeMoodStem,
    lastCue,
  };
}

export function initAudio(): AudioStateSnapshot {
  initialized = true;
  notify();
  return getAudioState();
}

export function sfx(cue: Cue, _opts?: SfxOptions): void {
  lastCue = cue;
}

export function setSceneMoodStem(mood: SceneMoodStem): void {
  if (activeMoodStem === mood) return;
  activeMoodStem = mood;
  notify();
}

export function subscribeSound(fn: (state: AudioStateSnapshot) => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function isSoundOn(): boolean {
  return !currentPrefs.muted && currentPrefs.master > 0;
}

export function setSoundOn(on: boolean): void {
  setAudioPrefs({ muted: !on });
}

export function resetAudioFacadeForTests(): void {
  initialized = false;
  currentPrefs = { ...DEFAULT_AUDIO_PREFS };
  activeMoodStem = 'calm';
  lastCue = null;
  subscribers.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
