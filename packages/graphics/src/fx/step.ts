/**
 * Stepped timing locked to film cadence: 24fps ("on ones") & 12fps ("on twos"),
 * aligned with `--sys-angle: -12deg` / `--sys-angle-ortho: 78deg`.
 */

export const SYS_ANGLE_DEG = -12 as const;
export const SYS_ANGLE_ORTHO_DEG = 78 as const;

export const TICK = 1000 / 24;
export const FRAME_24_MS = TICK;
export const FRAME_12_MS = 1000 / 12;

export const ticks = (n: number, fps: 12 | 24 = 24): number => (n * 1000) / fps;

export interface Pose {
  transform?: string;
  opacity?: number;
  clipPath?: string;
  hold?: number;
  tween?: string;
}

export function held(poses: readonly Pose[], fps: 12 | 24 = 24): { keyframes: Keyframe[]; duration: number } {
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

export function animateHeld(
  el: Element,
  poses: readonly Pose[],
  opts: { fps?: 12 | 24; delay?: number; fill?: FillMode; iterations?: number; composite?: CompositeOperation } = {},
): Animation | null {
  if (typeof (el as { animate?: unknown }).animate !== 'function') return null;
  const { keyframes, duration } = held(poses, opts.fps ?? 24);
  return el.animate(keyframes, {
    duration,
    delay: opts.delay ?? 0,
    fill: opts.fill ?? 'forwards',
    iterations: opts.iterations ?? 1,
    composite: opts.composite ?? 'replace',
  });
}

export function rng(seed: number): () => number {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let forced: boolean | null = null;
const subs = new Set<(reduced: boolean) => void>();
const mq =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
mq?.addEventListener?.('change', () => {
  const r = reducedMotion();
  subs.forEach((f) => f(r));
});

export const reducedMotion = (): boolean => forced ?? mq?.matches ?? false;

export function forceReducedMotion(v: boolean | null): void {
  forced = v;
  const r = reducedMotion();
  subs.forEach((f) => f(r));
}

export function subscribeReducedMotion(fn: (reduced: boolean) => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export type PunchKind = 'slam' | 'shake' | 'recoil' | 'press' | 'pop';

const PUNCH: Record<PunchKind, Pose[]> = {
  slam: [
    { transform: 'translate(0, 7px) scale(1.035, 0.94)', hold: 2 },
    { transform: 'translate(0, -3px) scale(0.985, 1.03)', hold: 1 },
    { transform: 'translate(0, 1px)', hold: 1 },
    { transform: 'none', hold: 0 },
  ],
  shake: [
    { transform: 'translate(-7px, 3px) rotate(-0.6deg)', hold: 1 },
    { transform: 'translate(6px, -3px) rotate(0.5deg)', hold: 1 },
    { transform: 'translate(-3px, 2px)', hold: 1 },
    { transform: 'translate(2px, -1px)', hold: 1 },
    { transform: 'none', hold: 0 },
  ],
  recoil: [
    { transform: 'translate(9px, -4px) skewX(-5deg)', hold: 1 },
    { transform: 'translate(-5px, 2px) skewX(3deg)', hold: 2 },
    { transform: 'translate(2px, -1px)', hold: 1 },
    { transform: 'none', hold: 0 },
  ],
  press: [
    { transform: 'translate(2px, 3px) scale(0.97)', hold: 2 },
    { transform: 'translate(-1px, -1px) scale(1.015)', hold: 1 },
    { transform: 'none', hold: 0 },
  ],
  pop: [
    { transform: 'scale(1.32) rotate(-3deg)', hold: 1 },
    { transform: 'scale(0.93) rotate(1deg)', hold: 1 },
    { transform: 'scale(1.05)', hold: 1 },
    { transform: 'none', hold: 0 },
  ],
};

function scaleTransform(t: string, k: number): string {
  if (t === 'none') return t;
  return t
    .replace(/(-?\d*\.?\d+)px/g, (_, v: string) => `${(Number(v) * k).toFixed(2)}px`)
    .replace(/(-?\d*\.?\d+)deg/g, (_, v: string) => `${(Number(v) * k).toFixed(2)}deg`)
    .replace(
      /scale\(([^)]+)\)/g,
      (_, v: string) =>
        `scale(${v
          .split(',')
          .map((x) => (1 + (Number(x) - 1) * k).toFixed(3))
          .join(', ')})`,
    );
}

export function punch(
  el: Element | null | undefined,
  kind: PunchKind = 'slam',
  opts: { delay?: number; strength?: number } = {},
): Animation | null {
  if (!el || reducedMotion()) return null;
  const k = opts.strength ?? 1;
  const poses = k === 1 ? PUNCH[kind] : PUNCH[kind].map((p) => ({ ...p, transform: scaleTransform(p.transform ?? 'none', k) }));
  return animateHeld(el, poses, { delay: opts.delay, fill: 'none', composite: 'add' });
}
