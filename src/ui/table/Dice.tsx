/**
 * 3D Beveled Polyhedral Tabletop Dice (`StageDie`) + Magnetic Modifier Chips (`Joins`).
 *
 * Uses the shared single-context WebGL2 polyhedral engine (`diceRenderer.ts`) to render
 * true convex 3D dice (`d20`, `d12`, `d10`, `d8`, `d6`, `d4`) tumbling with elastic 3-bounce
 * physics, dynamic cast floor shadows, bounce-synced audio clacks, per-skin collector materials
 * (smoked obsidian + brass, ivory bone + gold leaf, matte press enamel, brushed gunmetal),
 * and interactive pointer inspection tilt once settled.
 *
 * Degrades cleanly to crisp faceted SVG geometry under non-WebGL / jsdom test environments.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { reducedMotion } from '../fx';
import { getDiceEngine, type DieMaterial } from '../gpu/diceRenderer';
import { centerOf, gpuBus } from '../gpu/fxBus';
import { peekRollOrigin } from '../gpu/rollOrigin';
import { usePrefs } from '../prefs';
import { sfx } from '../seams/sound';

interface DieProps {
  value: number;
  sides: number;
  /** Milliseconds until it lands. */
  delay: number;
  /** Printed as it stands, with no landing (a result put back by undo or a reload). */
  still: boolean;
  /** 'kept': the die the roll uses. 'dropped': rolled and not used. Undefined: every die counts (damage). */
  state?: 'kept' | 'dropped';
  /** A die that was added to the roll after it was made (Lucky). */
  boost?: string | undefined;
  /** A natural 20 or a natural 1 on a roll where that decides something. */
  natural?: 'high' | 'low' | undefined;
  /** Elemental / 5e damage role gemstone material override. */
  material?: DieMaterial;
  size?: 'lg' | 'md' | 'sm';
}

/** Fallback pure-SVG faceted polyhedron geometry when WebGL2 is unavailable (e.g. jsdom). */
function PolyFacetFallback({ sides }: { sides: number }) {
  if (sides === 20) {
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,3 93,27 93,73 50,97 7,73 7,27" />
        <polygon className="sdie__hi" points="50,3 93,27 50,24 7,27" />
        <polygon className="sdie__mid" points="7,27 50,24 22,68 7,73" />
        <polygon className="sdie__lo" points="93,27 93,73 78,68 50,24" />
        <polygon className="sdie__deep" points="7,73 22,68 78,68 93,73 50,97" />
        <polygon className="sdie__center" points="50,24 78,68 22,68" />
        <path
          className="sdie__ridges"
          d="M50,3 L50,24 M93,27 L78,68 M7,27 L22,68 M7,73 L22,68 M93,73 L78,68 M50,97 L22,68 M50,97 L78,68 M50,24 L78,68 L22,68 Z"
          fill="none"
        />
        <polygon className="sdie__rim" points="50,3 93,27 93,73 50,97 7,73 7,27" fill="none" />
      </svg>
    );
  }
  if (sides === 12) {
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,4 82,16 96,46 86,80 50,96 14,80 4,46 18,16" />
        <polygon className="sdie__center" points="50,24 74,39 68,72 32,72 26,39" />
        <polygon className="sdie__rim" points="50,4 82,16 96,46 86,80 50,96 14,80 4,46 18,16" fill="none" />
      </svg>
    );
  }
  if (sides === 10 || sides === 100 || sides === 8) {
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,4 94,48 50,96 6,48" />
        <polygon className="sdie__center" points="50,16 74,60 26,60" />
        <polygon className="sdie__rim" points="50,4 94,48 50,96 6,48" fill="none" />
      </svg>
    );
  }
  if (sides === 4) {
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,6 94,88 6,88" />
        <polygon className="sdie__rim" points="50,6 94,88 6,88" fill="none" />
      </svg>
    );
  }
  return (
    <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
      <rect className="sdie__body" x="7" y="7" width="86" height="86" rx="14" />
      <rect className="sdie__center" x="17" y="17" width="66" height="66" rx="9" />
      <rect className="sdie__rim" x="7" y="7" width="86" height="86" rx="14" fill="none" />
    </svg>
  );
}

const CANVAS_PX: Record<'lg' | 'md' | 'sm', number> = {
  lg: 192,
  md: 156,
  sm: 120,
};

export function StageDie({ value, sides, delay, still, state, boost, natural, material, size = 'lg' }: DieProps) {
  const diceMode = usePrefs((s) => s.diceMode);
  const rollSpeed = usePrefs((s) => s.rollSpeed);
  const quiet = still || reducedMotion() || rollSpeed === 'instant';
  const engine = diceMode === '3d' ? getDiceEngine() : null;
  const useGpu = diceMode === '3d' && engine !== null;

  const shellRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const seedRef = useRef((value * 1.618 + sides * 0.73 + delay * 0.013) % 10);
  const launchedRef = useRef(false);
  const [shown, setShown] = useState<number | null>(quiet ? value : null);
  const [set, setSet] = useState(quiet);
  const landed = useRef(quiet);
  const tiltRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const twirlRaf = useRef(0);

  // 0. Origin-Aware Physical Tabletop Launch (dice literally roll OUT of whichever card/save/init/fate button triggered them!)
  useLayoutEffect(() => {
    if (quiet || launchedRef.current) return;
    const el = shellRef.current;
    if (!el || typeof el.animate !== 'function') return;
    launchedRef.current = true;

    const origin = peekRollOrigin();
    const rect = el.getBoundingClientRect();
    const endX = rect.left + rect.width * 0.5;
    const endY = rect.top + rect.height * 0.5;

    // Subtle deterministic scatter per die so multi-die pools fan out cleanly like a real handful
    const scatterAngle = seedRef.current * 2.39996;
    const scatterR = 14 + (seedRef.current % 3) * 8;
    let dx = origin ? origin.x - endX + Math.cos(scatterAngle) * scatterR : Math.cos(scatterAngle) * 140;
    let dy = origin ? origin.y - endY + Math.sin(scatterAngle) * scatterR : 180;
    // Clamp extreme distances so dice stay snappy even on ultrawide screens
    const dist = Math.hypot(dx, dy);
    const maxDist = 760;
    if (dist > maxDist) {
      dx = (dx / dist) * maxDist;
      dy = (dy / dist) * maxDist;
    }

    const speedMul = rollSpeed === 'snappy' ? 0.5 : 1;
    const totalDur = Math.max(220, Math.round(Math.max(400, Math.min(660, delay + 210)) * speedMul));
    const startDelay = Math.round(Math.max(0, delay - 240) * speedMul);
    const arcLift = Math.min(92, 34 + dist * 0.14);
    const spinDir = dx >= 0 ? -1 : 1;

    const anim = el.animate(
      [
        {
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.42) rotate(${spinDir * 44}deg)`,
          opacity: 0.15,
          offset: 0,
        },
        {
          transform: `translate3d(${(dx * 0.62).toFixed(1)}px, ${(dy * 0.62 - arcLift).toFixed(1)}px, 0) scale(1.18) rotate(${spinDir * 22}deg)`,
          opacity: 1,
          offset: 0.34,
        },
        {
          // First mat impact + crisp squash
          transform: `translate3d(${(dx * 0.28).toFixed(1)}px, ${(dy * 0.28 + 6).toFixed(1)}px, 0) scale(1.06, 0.92) rotate(${spinDir * -10}deg)`,
          opacity: 1,
          offset: 0.56,
        },
        {
          // Second lighter bounce hop
          transform: `translate3d(${(dx * 0.11).toFixed(1)}px, ${(dy * 0.11 - arcLift * 0.28).toFixed(1)}px, 0) scale(1.05) rotate(${spinDir * 7}deg)`,
          opacity: 1,
          offset: 0.74,
        },
        {
          // Final settling skid + micro squash
          transform: `translate3d(${(dx * 0.025).toFixed(1)}px, 2px, 0) scale(1.03, 0.96) rotate(${spinDir * -3}deg)`,
          opacity: 1,
          offset: 0.89,
        },
        {
          transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
          opacity: 1,
          offset: 1,
        },
      ],
      {
        duration: totalDur,
        delay: startDelay,
        easing: 'cubic-bezier(0.22, 0.9, 0.28, 1)',
        fill: 'backwards',
      },
    );

    return () => anim.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 1. Physics Tumble & Deterministic Landing Loop (WebGL2 3D mode)
  useEffect(() => {
    if (!useGpu || !engine) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = (progress: number) => {
      engine.renderTo(canvas, {
        sides,
        value,
        progress,
        seed: seedRef.current,
        state,
        natural: progress >= 0.98 ? natural : undefined,
        material,
        tiltX: tiltRef.current.x,
        tiltY: tiltRef.current.y,
      });
    };

    if (quiet || landed.current) {
      landed.current = true;
      setShown(value);
      setSet(true);
      draw(1);
      const obs = new MutationObserver(() => draw(1));
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      return () => obs.disconnect();
    }

    setSet(false);
    setShown(value);
    let raf = 0;
    let alive = true;
    const speedMul = rollSpeed === 'snappy' ? 0.5 : 1;
    const dur = Math.max(200, Math.round(Math.max(380, Math.min(640, delay + 200)) * speedMul));
    const startAt = performance.now() + Math.round(Math.max(0, delay - 240) * speedMul);
    let bounceStage = 0;

    const tick = (ts: number) => {
      if (!alive) return;
      const elapsed = ts - startAt;
      if (elapsed < 0) {
        draw(0.02);
        raf = window.requestAnimationFrame(tick);
        return;
      }
      const p = Math.min(1, elapsed / dur);
      draw(p);

      // Bounce-synced physical die clacks on virtual mat contacts!
      if (bounceStage === 0 && p >= 0.54) {
        bounceStage = 1;
        sfx('die-bounce', 0, 0.78);
      } else if (bounceStage === 1 && p >= 0.78) {
        bounceStage = 2;
        sfx('die-bounce', 0, 0.48);
      } else if (bounceStage === 2 && p >= 0.92) {
        bounceStage = 3;
        sfx('die-bounce', 0, 0.3);
      }

      if (p < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        landed.current = true;
        setSet(true);
        draw(1);
        const pt = centerOf(shellRef.current);
        if (pt && state !== 'dropped') {
          gpuBus.fireFx({ kind: 'mod-spark', from: pt, to: pt, intensity: natural === 'high' ? 1.15 : 0.55 });
        }
      }
    };

    raf = window.requestAnimationFrame(tick);
    const obs = new MutationObserver(() => {
      if (landed.current) draw(1);
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
      window.cancelAnimationFrame(twirlRaf.current);
      obs.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, sides, state, natural, material, quiet, useGpu]);

  // 2. Fallback Timer Path when WebGL2 is unavailable (e.g., jsdom tests)
  useEffect(() => {
    if (useGpu) return;
    if (quiet || landed.current) {
      landed.current = true;
      setShown(value);
      setSet(true);
      return;
    }
    const other = () => {
      let v = value;
      while (v === value && sides > 1) v = 1 + Math.floor(Math.random() * sides);
      return v;
    };
    setSet(false);
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 170)));
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 110)));
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 55)));
    timers.push(
      window.setTimeout(() => {
        landed.current = true;
        setShown(value);
        setSet(true);
        sfx('die-bounce', 0, 0.55);
      }, delay),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, quiet, useGpu]);

  // Subtle inspection tilt when hovering a settled 3D die
  const handleMove = (e: RPointerEvent<HTMLSpanElement>) => {
    if (!useGpu || !engine || !landed.current || !canvasRef.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    tiltRef.current = { x: nx, y: ny };
    engine.renderTo(canvasRef.current, {
      sides,
      value,
      progress: 1,
      seed: seedRef.current,
      state,
      natural,
      material,
      tiltX: nx,
      tiltY: ny,
    });
  };

  const handleLeave = () => {
    if (!useGpu || !engine || !landed.current || !canvasRef.current) return;
    tiltRef.current = { x: 0, y: 0 };
    engine.renderTo(canvasRef.current, {
      sides,
      value,
      progress: 1,
      seed: seedRef.current,
      state,
      natural,
      material,
      tiltX: 0,
      tiltY: 0,
    });
  };

  // Tactile click-to-twirl celebratory spin on any settled 3D die
  const handleClick = () => {
    if (!useGpu || !engine || !landed.current || !canvasRef.current || reducedMotion()) return;
    window.cancelAnimationFrame(twirlRaf.current);
    sfx('die-bounce', 0, 0.5);
    const start = performance.now();
    const canvas = canvasRef.current;
    const step = (ts: number) => {
      const p = Math.min(1, (ts - start) / 420);
      engine.renderTo(canvas, {
        sides,
        value,
        progress: 0.42 + p * 0.58,
        seed: seedRef.current + 1.37,
        state,
        natural,
        material,
        tiltX: tiltRef.current.x,
        tiltY: tiltRef.current.y,
      });
      if (p < 1) twirlRaf.current = window.requestAnimationFrame(step);
    };
    twirlRaf.current = window.requestAnimationFrame(step);
  };

  const px = CANVAS_PX[size];

  return (
    <span
      className="sdie"
      data-sides={sides}
      data-size={size}
      data-set={set}
      data-gpu={useGpu || undefined}
      data-state={state}
      data-material={material}
      data-boost={boost ? 'true' : undefined}
      data-natural={set ? natural : undefined}
      data-still={quiet || undefined}
      style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={handleClick}
    >
      <i className="sdie__halo" aria-hidden="true" />
      <span ref={shellRef} className="sdie__shell">
        {useGpu ? (
          <canvas ref={canvasRef} className="sdie__canvas" width={px} height={px} aria-hidden="true" />
        ) : (
          <PolyFacetFallback sides={sides} />
        )}
        <b className="sdie__face">{shown ?? ''}</b>
      </span>
      <small className="sdie__kind" aria-hidden="true">
        {boost ? `${boost} · d${sides}` : `d${sides}`}
      </small>
    </span>
  );
}

/** Magnetic modifier chip that flies into the die total with ascending pentatonic chime. */
export function Joins({ children, delay, still, tone, step }: { children: React.ReactNode; delay: number; still: boolean; tone?: 'flat' | 'add' | 'sum'; step?: number }) {
  const quiet = still || reducedMotion();
  useEffect(() => {
    if (quiet) return;
    if (tone === 'sum') sfx('thud', delay, 0.55);
    else sfx('mod-tick', delay, 0.55, step ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, quiet, tone, step]);
  return (
    <span className="join" data-tone={tone ?? 'flat'} data-still={quiet || undefined} style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}>
      {children}
    </span>
  );
}
