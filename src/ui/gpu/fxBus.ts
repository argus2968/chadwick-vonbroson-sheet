/**
 * Lightweight imperative event bus bridging combat actions, hover accents, mat shockwaves,
 * portrait ward/shatter flashes, and screen-space GPU VFX sequences without re-rendering React.
 */

export type GpuSpellSignature =
  | 'melee'
  | 'thunder'
  | 'fire'
  | 'psychic'
  | 'shield'
  | 'heal'
  | 'crit'
  | 'miss'
  | 'damage-taken'
  | 'cloak-snap'
  | 'arcane'
  | 'stealth'
  | 'rest'
  | 'mod-spark';

export interface ScreenPt {
  x: number;
  y: number;
}

export interface GpuFxCommand {
  kind: GpuSpellSignature;
  from?: ScreenPt | null;
  to?: ScreenPt | null;
  /** Optional secondary bounce target (e.g. Green-Flame Blade leaping to an adjacent foe). */
  chainTo?: ScreenPt | null;
  intensity?: number;
  accent?: string | null;
}

export interface MatPulseCommand {
  /** Normalized 0..1 coordinates inside `.duel-mat` (defaults to center 0.5, 0.5). */
  nx?: number;
  ny?: number;
  accent?: string | null;
  strength?: number;
}

export interface PortraitPulseCommand {
  kind: 'cloak-snap' | 'ward' | 'hit' | 'heal' | 'conc';
}

type FxListener = (cmd: GpuFxCommand) => void;
type MatListener = (cmd: MatPulseCommand) => void;
type PortraitListener = (cmd: PortraitPulseCommand) => void;

const fxSubs = new Set<FxListener>();
const matSubs = new Set<MatListener>();
const portraitSubs = new Set<PortraitListener>();

export const gpuBus = {
  fireFx(cmd: GpuFxCommand): void {
    fxSubs.forEach((fn) => fn(cmd));
  },
  onFx(fn: FxListener): () => void {
    fxSubs.add(fn);
    return () => fxSubs.delete(fn);
  },
  pulseMat(cmd: MatPulseCommand): void {
    matSubs.forEach((fn) => fn(cmd));
  },
  onMatPulse(fn: MatListener): () => void {
    matSubs.add(fn);
    return () => matSubs.delete(fn);
  },
  pulsePortrait(cmd: PortraitPulseCommand): void {
    portraitSubs.forEach((fn) => fn(cmd));
  },
  onPortraitPulse(fn: PortraitListener): () => void {
    portraitSubs.add(fn);
    return () => portraitSubs.delete(fn);
  },
};

/** Compute viewport center of any DOM Element or selector cleanly. */
export function centerOf(el: Element | string | null | undefined): ScreenPt | null {
  if (typeof document === 'undefined') return null;
  const node = typeof el === 'string' ? document.querySelector(el) : el;
  if (!node) return null;
  const r = node.getBoundingClientRect();
  if (r.width < 1 && r.height < 1) return null;
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
}
