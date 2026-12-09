/**
 * Framework-agnostic imperative event bus bridging combat actions, hover accents,
 * ArenaMat shockwaves, portrait ward/shatter flashes, and Standee-to-Standee GPU VFX.
 */
import type { CombatVfxSignature } from '@chadwick/core';

export type GpuSpellSignature = CombatVfxSignature;

export interface ScreenPt {
  x: number;
  y: number;
}

export interface GpuFxCommand {
  kind: GpuSpellSignature;
  from?: ScreenPt | null;
  to?: ScreenPt | null;
  fromStandeeId?: string | null;
  toStandeeId?: string | null;
  chainTo?: ScreenPt | null;
  intensity?: number;
  accent?: string | null;
  hitStopMs?: number;
}

export interface MatPulseCommand {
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
    return () => {
      fxSubs.delete(fn);
    };
  },
  pulseMat(cmd: MatPulseCommand): void {
    matSubs.forEach((fn) => fn(cmd));
  },
  onMatPulse(fn: MatListener): () => void {
    matSubs.add(fn);
    return () => {
      matSubs.delete(fn);
    };
  },
  pulsePortrait(cmd: PortraitPulseCommand): void {
    portraitSubs.forEach((fn) => fn(cmd));
  },
  onPortraitPulse(fn: PortraitListener): () => void {
    portraitSubs.add(fn);
    return () => {
      portraitSubs.delete(fn);
    };
  },
  clearAllListenersForTests(): void {
    fxSubs.clear();
    matSubs.clear();
    portraitSubs.clear();
  },
};

export function centerOf(el: Element | string | null | undefined): ScreenPt | null {
  if (typeof document === 'undefined') return null;
  const node = typeof el === 'string' ? document.querySelector(el) : el;
  if (!node) return null;
  const r = node.getBoundingClientRect();
  if (r.width < 1 && r.height < 1) return null;
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
}

export function standeeCenterOf(standeeId: string | null | undefined): ScreenPt | null {
  if (!standeeId || typeof document === 'undefined') return null;
  const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(standeeId)
    : standeeId.replace(/"/g, '\\"');
  return centerOf(`[data-standee-id="${escaped}"]`);
}

export function fireFx(cmd: GpuFxCommand): void {
  gpuBus.fireFx(cmd);
}
