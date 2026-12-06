import { createElement, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { held, useReducedMotion, type Pose } from './step';

export interface AnimProps {
  /** Element to render. SVG names work inside an <svg>. */
  as?: 'div' | 'span' | 'g' | 'path' | 'svg';
  /** Held poses. The element is invisible before the first and keeps the last. */
  poses: readonly Pose[];
  /** Frames a second for the holds. 24 is "on ones", 12 "on twos". */
  fps?: number;
  /** Milliseconds before the first pose. */
  delay?: number;
  /** Repeat the poses this many times (Infinity to loop). */
  iterations?: number;
  /**
   * Under reduced motion: false leaves the element out; a pose shows that pose, still, for the
   * same length of time; by default the longest-held visible pose is used.
   */
  still?: Pose | false;
  onDone?: () => void;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  [attr: string]: unknown;
}

/**
 * One element driven by held poses through the Web Animations API. Only transform, opacity and
 * clip-path are animated. The animation is created on mount and cancelled on unmount.
 */
export function Anim({ as = 'div', poses, fps = 24, delay = 0, iterations = 1, still, onDone, className, style, children, ...rest }: AnimProps) {
  const ref = useRef<Element | null>(null);
  const reduced = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;
  const sig = JSON.stringify(poses) + fps + delay + iterations + reduced;
  const skip = reduced && still === false;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || skip) return;
    let list: readonly Pose[] = poses;
    if (reduced) {
      const frames = poses.reduce((n, p) => n + (p.hold ?? 1), 0);
      const settle = still || [...poses].filter((p) => (p.opacity ?? 1) > 0).sort((a, b) => (b.hold ?? 1) - (a.hold ?? 1))[0];
      const last = poses[poses.length - 1];
      list = settle ? [{ ...settle, opacity: 1, tween: undefined, hold: Math.max(1, frames - 1) }, { ...last, tween: undefined, hold: 1 }] : poses;
    }
    const { keyframes, duration } = held(
      list.map((p) => (p.opacity === undefined ? { ...p, opacity: 1 } : p)),
      fps,
    );
    const a = el.animate(keyframes, { duration, delay, fill: 'forwards', iterations: reduced ? 1 : iterations });
    a.onfinish = () => done.current?.();
    return () => a.cancel();
    // the signature covers poses and timing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, skip]);

  if (skip) return null;
  return createElement(as, { ref, className, style: { opacity: 0, ...style }, ...rest }, children);
}

/**
 * A flipbook: the children are frames, shown one at a time, each held for its frames.
 * With `loop` the book repeats (a "boil").
 */
export function Flipbook({ frames, holds, fps = 24, delay = 0, loop = 1, as = 'g', still = 0 }: { frames: readonly ReactNode[]; holds?: readonly number[]; fps?: number; delay?: number; loop?: number; as?: 'g' | 'div'; still?: number | false }) {
  const h = frames.map((_, i) => holds?.[i] ?? 1);
  const total = h.reduce((a, b) => a + b, 0);
  let at = 0;
  return (
    <>
      {frames.map((f, i) => {
        const before = at;
        const mine = h[i] ?? 1;
        at += mine;
        const after = total - before - mine;
        const poses: Pose[] = [];
        if (before > 0) poses.push({ opacity: 0, hold: before });
        poses.push({ opacity: 1, hold: mine });
        poses.push({ opacity: 0, hold: after });
        return (
          <Anim key={i} as={as} poses={poses} fps={fps} delay={delay} iterations={loop} still={still === false ? false : i === still ? { opacity: 1 } : false}>
            {f}
          </Anim>
        );
      })}
    </>
  );
}
