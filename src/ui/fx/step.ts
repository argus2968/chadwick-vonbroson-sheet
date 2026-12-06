/**
 * Stepped timing. Impacts are drawn like film: a pose is held for whole frames and then replaced,
 * never eased ("on ones" is 24 frames a second, "on twos" is 12). Everything here builds Web
 * Animations keyframes, so an effect is a set of animations that all start together: it can be
 * cancelled, it never touches layout, and a capture tool can move every animation to one time.
 */
import { useSyncExternalStore } from 'react';

/** One frame on ones, in milliseconds. Sequences count in these. */
export const TICK = 1000 / 24;
/** Milliseconds for a number of frames. */
export const ticks = (n: number, fps = 24): number => (n * 1000) / fps;

/** One held pose: any animatable properties, how many frames it stays, and an optional easing into the next pose. */
export interface Pose {
  transform?: string;
  opacity?: number;
  clipPath?: string;
  /** Frames this pose is held. Default 1. */
  hold?: number;
  /** Easing from this pose to the next one. Without it the pose is held, then replaced (a step). */
  tween?: string;
}

/** Keyframes that hold each pose for its frames. */
export function held(poses: readonly Pose[], fps = 24): { keyframes: Keyframe[]; duration: number } {
  let total = 0;
  for (const p of poses) total += p.hold ?? 1;
  total = Math.max(total, 1);
  const keyframes: Keyframe[] = [];
  let at = 0;
  for (const p of poses) {
    const { hold = 1, tween, ...css } = p;
    keyframes.push({ ...css, offset: Math.min(1, at / total), easing: tween ?? 'step-end' });
    at += hold;
  }
  const last = poses[poses.length - 1];
  if (last) {
    const { hold: _h, tween: _t, ...css } = last;
    keyframes.push({ ...css, offset: 1 });
  }
  return { keyframes, duration: (total * 1000) / fps };
}

/** Run held poses on an element. Returns the animation (cancel it to interrupt). */
export function animateHeld(el: Element, poses: readonly Pose[], opts: { fps?: number; delay?: number; fill?: FillMode; iterations?: number; composite?: CompositeOperation } = {}): Animation {
  const { keyframes, duration } = held(poses, opts.fps ?? 24);
  return el.animate(keyframes, { duration, delay: opts.delay ?? 0, fill: opts.fill ?? 'forwards', iterations: opts.iterations ?? 1, composite: opts.composite ?? 'replace' });
}

/** Small seeded generator, so every shape and every frame is repeatable. */
export function rng(seed: number): () => number {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- reduced motion
let forced: boolean | null = null;
const subs = new Set<() => void>();
const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
mq?.addEventListener?.('change', () => subs.forEach((f) => f()));
/** True when the system asks for reduced motion (or a test forced it). */
export const reducedMotion = (): boolean => forced ?? mq?.matches ?? false;
/** Force reduced motion on or off (null follows the system). For the lab and tests. */
export function forceReducedMotion(v: boolean | null): void {
  forced = v;
  subs.forEach((f) => f());
}
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    reducedMotion,
    () => false,
  );
}

/**
 * A stepped shove on any element, added on top of whatever transform it already has: the hit-stop
 * jolt for a number that just changed, a panel that took a blow, a control that was pressed.
 */
export type PunchKind = 'slam' | 'shake' | 'recoil' | 'press' | 'pop';
const PUNCH: Record<PunchKind, Pose[]> = {
  slam: [{ transform: 'translate(0, 7px) scale(1.035, 0.94)', hold: 2 }, { transform: 'translate(0, -3px) scale(0.985, 1.03)', hold: 1 }, { transform: 'translate(0, 1px)', hold: 1 }, { transform: 'none', hold: 0 }],
  shake: [{ transform: 'translate(-7px, 3px) rotate(-0.6deg)', hold: 1 }, { transform: 'translate(6px, -3px) rotate(0.5deg)', hold: 1 }, { transform: 'translate(-3px, 2px)', hold: 1 }, { transform: 'translate(2px, -1px)', hold: 1 }, { transform: 'none', hold: 0 }],
  recoil: [{ transform: 'translate(9px, -4px) skewX(-5deg)', hold: 1 }, { transform: 'translate(-5px, 2px) skewX(3deg)', hold: 2 }, { transform: 'translate(2px, -1px)', hold: 1 }, { transform: 'none', hold: 0 }],
  press: [{ transform: 'translate(2px, 3px) scale(0.97)', hold: 2 }, { transform: 'translate(-1px, -1px) scale(1.015)', hold: 1 }, { transform: 'none', hold: 0 }],
  pop: [{ transform: 'scale(1.32) rotate(-3deg)', hold: 1 }, { transform: 'scale(0.93) rotate(1deg)', hold: 1 }, { transform: 'scale(1.05)', hold: 1 }, { transform: 'none', hold: 0 }],
};
export function punch(el: Element | null | undefined, kind: PunchKind = 'slam', opts: { delay?: number; strength?: number } = {}): Animation | null {
  if (!el || reducedMotion()) return null;
  const k = opts.strength ?? 1;
  const poses = k === 1 ? PUNCH[kind] : PUNCH[kind].map((p) => ({ ...p, transform: scaleTransform(p.transform ?? 'none', k) }));
  return animateHeld(el, poses, { delay: opts.delay, fill: 'none', composite: 'add' });
}
function scaleTransform(t: string, k: number): string {
  if (t === 'none') return t;
  return t
    .replace(/(-?\d*\.?\d+)px/g, (_, v: string) => `${(Number(v) * k).toFixed(2)}px`)
    .replace(/(-?\d*\.?\d+)deg/g, (_, v: string) => `${(Number(v) * k).toFixed(2)}deg`)
    .replace(/scale\(([^)]+)\)/g, (_, v: string) => `scale(${v.split(',').map((x) => (1 + (Number(x) - 1) * k).toFixed(3)).join(', ')})`);
}
