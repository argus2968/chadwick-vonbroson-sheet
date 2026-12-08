import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import './fx.css';
import { INK, inkOf, inkVars, type Inks } from '../marks/inks';
import { animateHeld, reducedMotion, useReducedMotion, type Pose } from './step';

export interface PlateSplitHandle {
  /**
   * Throw the plates wide, slam them into register (single-plate ink, held for a beat), recoil.
   * `then` says where they come to rest: 'split' (still out of register) or 'registered'.
   */
  snap(opts?: { then?: 'split' | 'registered' }): void;
}

export interface PlateSplitProps {
  children: ReactNode;
  /** Plates out of register. Turning it off plays the snap and then prints one clean plate. */
  active?: boolean;
  /** How far each spot plate sits from the key plate, px. */
  offset?: number;
  /** Direction of the split, degrees: one plate goes this way, the other the opposite way. */
  angle?: number;
  /** Live wander of the plates, px (true is 1.4). The Cloak of Displacement posture. */
  drift?: boolean | number;
  /**
   * How the spot plates are made from the children:
   * key (default): everything that is not the stock colour is printed again as one flat ink.
   * line: text, rules and marks only, recoloured in CSS (cheaper; solid blocks are left out).
   */
  mode?: 'key' | 'line';
  /** spot and spot2 are the two plates (default cobalt and vermilion); stock is the colour treated as bare paper. */
  inks?: Inks;
  /** What the spot plates print, when it should not be a copy of the children. */
  ghost?: ReactNode;
  inline?: boolean;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<PlateSplitHandle>;
}

/**
 * Prints its children as separate ink plates slightly out of register. The children are rendered
 * once as the key plate (the real, interactive one) and twice more as inert, hidden-from-assistive-
 * tech spot plates underneath, so wrap what should shimmer (a name, a number, a badge, a stage
 * header), not a whole form. Only the plates' transforms animate.
 */
export function PlateSplit({ children, active = true, offset = 2.5, angle = -24, drift = false, mode = 'key', inks, ghost, inline = false, className, style, ref }: PlateSplitProps) {
  const id = `fxp${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(active);
  const a = useRef<HTMLDivElement | null>(null);
  const b = useRef<HTMLDivElement | null>(null);
  const k = useRef<HTMLDivElement | null>(null);
  const running = useRef<Animation[]>([]);
  const amp = drift === true ? 1.4 : drift || 0;
  const ox = Math.cos((angle * Math.PI) / 180) * offset;
  const oy = Math.sin((angle * Math.PI) / 180) * offset;
  const at = (m: number, sign: 1 | -1) => `translate(${(sign * ox * m).toFixed(2)}px, ${(sign * oy * m).toFixed(2)}px)`;

  const stop = () => {
    running.current.forEach((x) => x.cancel());
    running.current = [];
  };
  const wander = () => {
    if (!amp || reducedMotion()) return;
    const loop = (el: HTMLElement | null, sign: 1 | -1, ms: number, phase: number) => {
      if (!el) return;
      const p = (dx: number, dy: number) => `translate(${(sign * ox + dx * amp).toFixed(2)}px, ${(sign * oy + dy * amp).toFixed(2)}px)`;
      const anim = el.animate([{ transform: p(0, 0) }, { transform: p(1, -0.6) }, { transform: p(-0.4, 0.9) }, { transform: p(-1, -0.3) }, { transform: p(0.5, 0.7) }, { transform: p(0, 0) }], { duration: ms, iterations: Infinity, easing: 'ease-in-out', iterationStart: phase });
      running.current.push(anim);
    };
    loop(a.current, -1, 3100, 0);
    loop(b.current, 1, 4300, 0.37);
  };
  const play = (then: 'split' | 'registered') => {
    stop();
    if (reducedMotion()) {
      if (then === 'registered') setMounted(false);
      return;
    }
    const rest = then === 'split' ? 1 : 0;
    const seq = (sign: 1 | -1): Pose[] => [
      { transform: at(2.2, sign), hold: 1 },
      { transform: 'translate(0, 0)', hold: 3 },
      { transform: at(-1.1, sign), hold: 1 },
      { transform: at(0.7, sign), hold: 1 },
      { transform: at(rest, sign), hold: 1 },
    ];
    const last: Animation[] = [];
    if (a.current) last.push(animateHeld(a.current, seq(-1), { fill: 'forwards' }));
    if (b.current) last.push(animateHeld(b.current, seq(1), { fill: 'forwards' }));
    if (k.current) {
      running.current.push(
        animateHeld(
          k.current,
          [
            { transform: 'translate(3px, -2px) skewX(-3deg)', hold: 1 },
            { transform: 'translate(0, 2px) scale(1.012)', hold: 3 },
            { transform: 'translate(-2px, 1px)', hold: 1 },
            { transform: 'none', hold: 0 },
          ],
          { fill: 'none' },
        ),
      );
    }
    running.current.push(...last);
    const tail = last[0];
    if (tail) {
      tail.onfinish = () => {
        if (then === 'registered') setMounted(false);
        else {
          stop();
          wander();
        }
      };
    }
  };
  useImperativeHandle(ref, () => ({ snap: (o) => (mounted && active ? play(o?.then ?? 'split') : undefined) }));

  // turning on mounts the spot plates; turning off plays the snap, which unmounts them at its end
  if (active && !mounted) setMounted(true);
  const prev = useRef({ active, mounted });
  useLayoutEffect(() => {
    const was = prev.current;
    prev.current = { active, mounted };
    if (!mounted) return;
    if (!active) {
      play('registered');
      return stop;
    }
    if (was.active && was.mounted) {
      stop();
      wander();
      return stop;
    }
    // just turned on: the plates slide out of register in held steps
    stop();
    if (reducedMotion()) return;
    const out = (el: HTMLElement | null, sign: 1 | -1): Animation | null => (el ? animateHeld(el, [{ transform: 'translate(0, 0)', hold: 1 }, { transform: at(2.4, sign), hold: 1 }, { transform: at(0.6, sign), hold: 1 }, { transform: at(1, sign), hold: 1 }], { fill: 'forwards' }) : null);
    const one = out(a.current, -1);
    const two = out(b.current, 1);
    if (one) running.current.push(one);
    if (two) running.current.push(two);
    if (one) {
      one.onfinish = () => {
        stop();
        wander();
      };
    }
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, mounted, amp, reduced, ox, oy]);

  const plates: Array<{ r: typeof a; sign: 1 | -1; ink: string; f: string }> = [
    { r: a, sign: -1, ink: `var(--fx-spot-2, ${inks?.spot2 ? inkOf(inks.spot2) : INK.cobalt})`, f: `${id}a` },
    { r: b, sign: 1, ink: `var(--fx-spot, ${inks?.spot ? inkOf(inks.spot) : INK.vermilion})`, f: `${id}b` },
  ];
  const { ['--fx-spot']: _s, ['--fx-spot-2']: _s2, ...rootVars } = inkVars(inks);
  const stock = `var(--fx-stock, ${INK.paper})`;
  return (
    <div className={`fx-plates ${className ?? ''}`} data-inline={inline} data-split={mounted && active} style={{ ...(rootVars as CSSProperties), ...style }}>
      {mounted && mode === 'key' && (
        <svg className="fx-plates__defs" aria-hidden="true" focusable="false">
          {plates.map((p) => (
            <filter key={p.f} id={p.f} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
              <feFlood style={{ floodColor: stock }} result="stock" />
              <feBlend in="SourceGraphic" in2="stock" mode="difference" result="diff" />
              <feColorMatrix in="diff" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3 3 3 0 -1.05" result="mask" />
              <feComposite in="mask" in2="SourceAlpha" operator="in" result="cut" />
              <feFlood style={{ floodColor: p.ink }} result="ink" />
              <feComposite in="ink" in2="cut" operator="in" />
            </filter>
          ))}
        </svg>
      )}
      {mounted &&
        plates.map((p) => (
          <div key={p.f} ref={p.r} className="fx-plate fx-plate--ghost" data-mode={mode} aria-hidden="true" inert style={{ transform: at(1, p.sign), ['--fx-plate' as string]: p.ink, ...(mode === 'key' ? { filter: `url(#${p.f})` } : null) }}>
            {ghost ?? children}
          </div>
        ))}
      <div ref={k} className="fx-plate fx-plate--key">
        {children}
      </div>
    </div>
  );
}
