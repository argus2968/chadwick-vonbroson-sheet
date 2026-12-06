/**
 * The print VFX parts. Each one is a small component that draws itself, plays once from the moment
 * it mounts (after `delay` ms) and ends invisible, so a parent can unmount it at any time. They
 * animate transform, opacity and clip-path only, never take pointer events, and have a still form
 * under prefers-reduced-motion. Inks: the `inks` prop, else --fx-key / --fx-spot / --fx-spot-2 /
 * --fx-stock from any ancestor, else the default written beside each part.
 */
import { useEffect, useId, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import './fx.css';
import { inkOf, inkVars, plate, type Ink, type Inks } from '../marks/inks';
import type { Motif } from '../marks/tags';
import { Anim, Flipbook } from './Anim';
import { blob, burstStar, cutFor, cutPanel, dot, dotAt, dotGrid, kite, poly, type Pt } from './shapes';
import { rng, useReducedMotion, type Pose } from './step';

export interface PartProps {
  /** Centre of the effect in its offset parent, in px. Without it the part sits in the flow where it is written. */
  x?: number;
  y?: number;
  /** Milliseconds to wait before it starts. */
  delay?: number;
  inks?: Inks;
  seed?: number;
  className?: string;
  style?: CSSProperties;
}

const rad = (d: number) => (d * Math.PI) / 180;
const safeId = (id: string) => `fx${id.replace(/[^a-zA-Z0-9]/g, '')}`;

function At({ x, y, inks, className, style, children }: Pick<PartProps, 'x' | 'y' | 'inks' | 'className' | 'style'> & { children: ReactNode }) {
  const placed = x !== undefined && y !== undefined;
  return (
    <div className={`fx ${placed ? 'fx-at' : ''} ${className ?? ''}`} aria-hidden="true" style={{ ...(placed ? { left: x, top: y } : { position: 'relative', width: 0, height: 0, display: 'inline-block' }), ...(inkVars(inks) as CSSProperties), ...style }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// ImpactFrame: the comic burst behind a number or a word.
// ---------------------------------------------------------------------------------------------
export interface ImpactFrameProps extends PartProps {
  /** Width of the burst in px. */
  size?: number;
  /** star: a spiked burst. panel: a slanted block with torn ends. shout: many short spikes. */
  shape?: 'star' | 'panel' | 'shout';
  /** Leave the middle open so what is underneath (the sheet's own number) shows through. */
  hollow?: boolean;
  /** Frames (on ones) the burst stays after it lands. */
  hold?: number;
  /** false keeps it on the page after the beats. */
  exit?: boolean;
  /** The number or word. It is set in the structural ink on the stock-coloured centre. */
  children?: ReactNode;
  /** Turn of the whole burst, degrees. */
  tilt?: number;
  /** One-frame beats instead of two: for a hit that must be over in a fifth of a second. */
  quick?: boolean;
}

/**
 * Stepped beats: nothing, overshoot with the plates thrown apart, undershoot, settle, hold with the
 * outline boiling, then a diagonal cut takes it away. Defaults: key vermilion, spot ochre,
 * spot 2 cobalt, shadow ink, centre in the stock colour.
 */
export function ImpactFrame({ size = 240, shape = 'star', hollow = false, hold = 8, exit = true, tilt = -6, quick = false, children, seed = 7, delay = 0, ...at }: ImpactFrameProps) {
  const id = safeId(useId());
  const art = useMemo(() => {
    const mk = (s: number): string => (shape === 'panel' ? cutPanel(s) : shape === 'shout' ? burstStar(s, 22, 0.76, 0.14) : burstStar(s, 13, 0.55, 0.3));
    const variants = [mk(seed), mk(seed + 11), mk(seed + 23)];
    const inner = (s: number): string => (shape === 'panel' ? cutPanel(s + 5, 40, 12, 4) : shape === 'shout' ? burstStar(s + 5, 22, 0.8, 0.1, 8, 70) : burstStar(s + 5, 13, 0.66, 0.2, 14, hollow ? 72 : 60));
    const inners = [inner(seed), inner(seed + 11), inner(seed + 23)];
    // Ben-Day shade on the lower right half, heavier toward the corner
    let dots = '';
    let dotsFat = '';
    dotGrid(104, 104, 9, 45, (x, y) => {
      if (x + y > 70) dotsFat += dotAt(x, y);
      else if (x + y > 4) dots += dotAt(x, y);
    });
    // hollow: every plate is a ring, so what is underneath shows through the middle
    const plates = variants.map((d, i) => (hollow ? d + (inners[i] ?? '') : d));
    return { variants, inners, plates, dots, dotsFat };
  }, [shape, seed, hollow]);
  const h = shape === 'panel' ? size * 0.6 : size;
  const key = plate.key('vermilion');
  const beats: Pose[] = [
    { transform: `scale(0.22) rotate(${tilt - 16}deg)`, opacity: 0, hold: 0 },
    { transform: `scale(1.34) rotate(${tilt + 7}deg)`, hold: quick ? 1 : 2 },
    { transform: `scale(0.9) rotate(${tilt - 3}deg)`, hold: quick ? 1 : 2 },
    { transform: `scale(1.05) rotate(${tilt + 1}deg)`, hold: quick ? 0 : 1 },
    { transform: `scale(1) rotate(${tilt}deg)`, hold: hold + 2 },
  ];
  const lead = quick ? 2 : 5;
  // the whole burst is cut away along a slant: two held frames, then nothing
  const leave: Pose[] = exit
    ? [
        { clipPath: 'inset(-100%)', hold: lead + hold },
        { transform: 'translate(-1.5%, -2%)', clipPath: 'polygon(-100% -100%, 200% -100%, 200% 30%, -100% 66%)', hold: 1 },
        { transform: 'translate(-3%, -4%)', clipPath: 'polygon(-100% -100%, 200% -100%, 200% -2%, -100% 30%)', hold: 1 },
        { opacity: 0, hold: 0 },
      ]
    : [{ clipPath: 'inset(-100%)', hold: 1 }];
  const fly = (dx: number, dy: number): Pose[] => [
    { transform: `translate(${dx * 5}px, ${dy * 5}px)`, hold: quick ? 1 : 2 },
    { transform: `translate(${dx * -1.2}px, ${dy * -1.2}px)`, hold: quick ? 1 : 2 },
    { transform: `translate(${dx * 1.6}px, ${dy * 1.6}px)`, hold: quick ? 0 : 1 },
    { transform: `translate(${dx}px, ${dy}px)`, hold: hold + 4 },
  ];
  const stillPose: Pose = { transform: `scale(1) rotate(${tilt}deg)` };
  return (
    <At {...at} className={`fx-impact-root ${at.className ?? ''}`}>
      <div className="fx-c">
        <Anim className="fx-impact" poses={leave} delay={delay} still={{ clipPath: 'inset(-100%)' }} style={{ width: size, height: h }}>
          <Anim className="fx-impact__art" poses={beats} delay={delay} still={stillPose} style={{ width: size, height: h, marginLeft: -size / 2, marginTop: -h / 2 }}>
            <svg width={size} height={h} viewBox={shape === 'panel' ? '-120 -72 240 144' : '-110 -110 220 220'}>
              <defs>
                <clipPath id={id}>
                  <path d={(art.variants[0] ?? '') + (hollow ? (art.inners[0] ?? '') : '')} clipRule="evenodd" />
                </clipPath>
              </defs>
              <path d={art.plates[0]} fillRule="evenodd" transform="translate(7 8)" style={{ fill: plate.shadow() }} />
              <Anim as="g" poses={fly(-3.2, -2.2)} delay={delay} still={{ transform: 'translate(-3px, -2px)' }}>
                <path d={art.plates[1]} fillRule="evenodd" transform="rotate(5)" style={{ fill: plate.spot2('cobalt') }} />
              </Anim>
              <Anim as="g" poses={fly(3, -2.6)} delay={delay} still={{ transform: 'translate(3px, -3px)' }}>
                <path d={art.plates[2]} fillRule="evenodd" transform="rotate(-4)" style={{ fill: plate.spot('ochre') }} />
              </Anim>
              <Flipbook delay={delay} loop={Infinity} holds={[3, 3, 3]} frames={art.plates.map((d, i) => <path key={i} d={d} fillRule="evenodd" style={{ fill: key }} />)} />
              <g clipPath={`url(#${id})`} fill="none" strokeLinecap="round" style={{ stroke: plate.shadow() }}>
                <path d={art.dots} strokeWidth={2.4} />
                <path d={art.dotsFat} strokeWidth={4.6} />
              </g>
              {!hollow && <Flipbook delay={delay} loop={Infinity} holds={[3, 3, 3]} frames={art.inners.map((d, i) => <path key={i} d={d} style={{ fill: plate.stock() }} />)} />}
            </svg>
          </Anim>
          {children !== undefined && children !== null && children !== '' && (
            <Anim
              className="fx-impact__text"
              delay={delay + 1000 / 24}
              poses={[
                { transform: `scale(2.1) rotate(${tilt - 4}deg)`, opacity: 0, hold: 0 },
                { transform: `scale(1.5) rotate(${tilt + 3}deg)`, hold: 1 },
                { transform: `scale(0.88) rotate(${tilt - 2}deg)`, hold: quick ? 1 : 2 },
                { transform: `scale(1.06) rotate(${tilt}deg)`, hold: 1 },
                { transform: `scale(1) rotate(${tilt}deg)`, hold: hold + 2 },
              ]}
              still={{ transform: `rotate(${tilt}deg)` }}
              style={{ fontSize: size * (shape === 'panel' ? 0.3 : 0.37), color: plate.shadow(), WebkitTextStroke: `0.11em ${plate.stock()}`, paintOrder: 'stroke fill', textShadow: `0.05em 0.055em 0 ${plate.spot('ochre')}` }}
            >
              {children}
            </Anim>
          )}
        </Anim>
      </div>
    </At>
  );
}

// ---------------------------------------------------------------------------------------------
// HalftoneShockwave: Ben-Day dots on a fixed screen; the wave is which dots are fat.
// ---------------------------------------------------------------------------------------------
export interface HalftoneShockwaveProps extends PartProps {
  /** Reach of the wave in px (diameter for a ring, the long side for a field). */
  size?: number;
  /** Shorter side of a field. */
  height?: number;
  /** Distance between dots. */
  pitch?: number;
  /** Screen angle. */
  angle?: number;
  /** Steps the wave takes to cross. */
  bands?: number;
  fps?: number;
  /** ring: from the centre out. field: across a box in direction `dir` (degrees). */
  mode?: 'ring' | 'field';
  dir?: number;
  /** Run inward (ring) or backward (field): dots gathering. */
  reverse?: boolean;
  /** Skip this fraction of the middle of a ring. */
  from?: number;
  /** How many bands behind the front still show, shrinking. */
  tail?: number;
}

/** Default ink: key (vermilion). The dots never move; each band is fat, then thin, then gone. */
export function HalftoneShockwave({ size = 320, height, pitch = 12, angle = 45, bands = 7, fps = 18, mode = 'ring', dir = 0, reverse = false, from = 0.06, tail = 3, seed: _seed, delay = 0, ...at }: HalftoneShockwaveProps) {
  const w = size;
  const h = mode === 'field' ? (height ?? size * 0.5) : size;
  const groups = useMemo(() => {
    const out: string[] = Array.from({ length: bands }, () => '');
    const c = Math.cos(rad(dir));
    const s = Math.sin(rad(dir));
    const reach = mode === 'field' ? Math.abs(c) * w + Math.abs(s) * h : w / 2;
    dotGrid(w / 2, h / 2, pitch, angle, (x, y) => {
      let t: number;
      if (mode === 'ring') {
        const r = Math.hypot(x, y) / reach;
        if (r > 1 || r < from) return;
        t = (r - from) / (1 - from);
      } else {
        t = (x * c + y * s) / reach + 0.5;
      }
      const b = Math.min(bands - 1, Math.max(0, Math.floor(t * bands)));
      out[b] = (out[b] ?? '') + dotAt(x, y);
    });
    return out;
  }, [w, h, pitch, angle, bands, mode, dir, from]);
  const sizes = Array.from({ length: tail }, (_, k) => 0.96 - (0.72 * k) / Math.max(1, tail - 1));
  const total = bands + tail;
  return (
    <At {...at}>
      <svg className="fx-c" width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} fill="none" strokeLinecap="round" style={{ stroke: plate.key('vermilion') }}>
        {groups.map((d, b) => {
          const order = reverse ? bands - 1 - b : b;
          // the wave loses force as it travels
          const force = 1 - 0.45 * (reverse ? 1 - b / bands : b / bands);
          return sizes.map((k, i) => {
            const start = order + i;
            const poses: Pose[] = [];
            if (start > 0) poses.push({ opacity: 0, hold: start });
            poses.push({ opacity: 1, hold: 1 }, { opacity: 0, hold: total - start - 1 });
            return <Anim key={`${b}-${i}`} as="path" d={d} strokeWidth={pitch * k * force} poses={poses} fps={fps} delay={delay} still={false} />;
          });
        })}
      </svg>
    </At>
  );
}

// ---------------------------------------------------------------------------------------------
// Slash: the flat-ink cut of a damage type.
// ---------------------------------------------------------------------------------------------
export interface SlashProps extends PartProps {
  /** Which cut: markFor('damage', type).motif. */
  motif: Motif;
  /** Length of the cut in px. */
  length?: number;
  /** Direction of travel, degrees (0 is left to right). */
  angle?: number;
  /** Frames (on ones) it stays whole. */
  hold?: number;
  /** false keeps it on the page. */
  exit?: boolean;
}

/** Defaults: key vermilion, spot ochre (pass the tag's inks: markFor(kind, tag).ink). Hard shadow in the structural ink. */
export function Slash({ motif, length = 280, angle = -14, hold = 4, exit = true, seed = 3, delay = 0, ...at }: SlashProps) {
  const cut = cutFor(motif, seed);
  const hgt = length / 2;
  const open = 'inset(-60% -10% -60% -10%)';
  let poses: Pose[];
  if (cut.how === 'wipe') {
    poses = [
      { clipPath: 'inset(-60% 100% -60% -10%)', opacity: 0, hold: 0 },
      { clipPath: 'inset(-60% 48% -60% -10%)', transform: 'scale(1.06, 1.25)', hold: 1 },
      { clipPath: open, transform: 'scale(1.03, 1.12)', hold: 1 },
      { clipPath: open, transform: 'none', hold },
      ...(exit ? [{ clipPath: 'inset(-60% -10% -60% 46%)', transform: 'scale(1, 0.82)', hold: 1 }, { clipPath: 'inset(-60% -10% -60% 82%)', transform: 'scale(1, 0.5)', hold: 1 }, { opacity: 0, hold: 0 }] : []),
    ];
  } else if (cut.how === 'thrust') {
    poses = [
      { transform: 'translateX(-70%) scaleX(1.5)', opacity: 0, hold: 0 },
      { transform: 'translateX(-22%) scaleX(1.5)', hold: 1 },
      { transform: 'translateX(4%) scaleX(1.04)', hold: 1 },
      { transform: 'none', hold },
      ...(exit ? [{ transform: 'translateX(10%) scale(1.05, 0.5)', hold: 1 }, { opacity: 0, hold: 0 }] : []),
    ];
  } else {
    poses = [
      { transform: 'scale(0.3) rotate(-18deg)', opacity: 0, hold: 0 },
      { transform: 'scale(1.22) rotate(8deg)', hold: 1 },
      { transform: 'scale(0.93) rotate(-3deg)', hold: 1 },
      { transform: 'none', hold },
      ...(exit ? [{ transform: 'scale(1.1, 0.74) rotate(4deg)', hold: 1 }, { transform: 'scale(1.2, 0.36) rotate(7deg)', hold: 1 }, { opacity: 0, hold: 0 }] : []),
    ];
  }
  const paths = (list: string[], fill: string) => list.map((d, i) => <path key={i} d={d} style={{ fill }} />);
  return (
    <At {...at}>
      <div className="fx-c" style={{ width: length, height: hgt, marginLeft: 0, transform: `translate(-50%, -50%) rotate(${angle}deg)` }}>
        <Anim poses={poses} delay={delay} still={{ transform: 'none', clipPath: open }} style={{ width: length, height: hgt }}>
          <svg width={length} height={hgt} viewBox="-100 -50 200 100">
            <g strokeWidth={5.5} strokeLinejoin="miter" style={{ stroke: plate.stock() }}>
              {paths(cut.key, plate.stock())}
            </g>
            <g transform="translate(3.2 4)">{paths(cut.key, plate.shadow())}</g>
            <Anim
              as="g"
              delay={delay}
              poses={[{ transform: 'translate(-9px, -6px)', hold: 2 }, { transform: 'translate(2px, 2px)', hold: 1 }, { transform: 'translate(-2.6px, -2.2px)', hold: hold + 3 }]}
              still={{ transform: 'translate(-2.6px, -2.2px)' }}
            >
              {paths(cut.spot ?? cut.key, plate.spot('ochre'))}
            </Anim>
            {paths(cut.key, plate.key('vermilion'))}
            {cut.over && paths(cut.over, plate.spot('ochre'))}
            {cut.stock && paths(cut.stock, plate.stock())}
          </svg>
        </Anim>
      </div>
    </At>
  );
}

// ---------------------------------------------------------------------------------------------
// InkSplatter: drops thrown from a point, drawn as a five-frame flipbook.
// ---------------------------------------------------------------------------------------------
export interface InkSplatterProps extends PartProps {
  /** How far the drops travel, px. */
  radius?: number;
  count?: number;
  /** Centre direction and half-spread in degrees. Leave spread at 180 for all round. */
  dir?: number;
  spread?: number;
  /** Print the rough central blot. */
  core?: boolean;
  fps?: number;
}

/** Default ink: key (vermilion), with every fourth drop in the spot ink. */
export function InkSplatter({ radius = 140, count = 16, dir = 0, spread = 180, core = true, fps = 24, seed = 5, delay = 0, ...at }: InkSplatterProps) {
  const frames = useMemo(() => {
    const R = rng(seed);
    const drops = Array.from({ length: count }, (_, i) => {
      const a = rad(dir + (R() * 2 - 1) * spread);
      return { c: Math.cos(a), s: Math.sin(a), d: radius * (0.34 + 0.66 * R() ** 0.7), r: radius * (0.022 + 0.085 * R() ** 2.2), spot: i % 4 === 3 };
    });
    const draw = (pick: (d: (typeof drops)[number]) => string) => ({ key: drops.filter((d) => !d.spot).map(pick).join(''), spot: drops.filter((d) => d.spot).map(pick).join('') });
    const blot = core ? blob(seed + 9, 0, 0, radius * 0.2) : '';
    const f0 = draw((d) => kite(d.c * radius * 0.06, d.s * radius * 0.06, d.c * d.d * 0.52, d.s * d.d * 0.52, d.r * 0.75, 0.7));
    const f1 = draw((d) => kite(d.c * d.d * 0.42, d.s * d.d * 0.42, d.c * d.d * 0.96, d.s * d.d * 0.96, d.r * 0.9, 0.82) + dot(d.c * d.d * 0.95, d.s * d.d * 0.95, d.r));
    const f2 = draw((d) => dot(d.c * d.d, d.s * d.d, d.r * 1.12) + kite(d.c * d.d, d.s * d.d, d.c * (d.d - d.r * 3.4), d.s * (d.d - d.r * 3.4), d.r * 0.8, 0.12));
    const f3 = draw((d) => (d.r > radius * 0.035 ? dot(d.c * d.d, d.s * d.d, d.r) : ''));
    const f4 = draw((d) => (d.r > radius * 0.06 ? dot(d.c * d.d, d.s * d.d, d.r * 0.62) : ''));
    return [
      { ...f0, blot: core ? blob(seed + 9, 0, 0, radius * 0.11) : '' },
      { ...f1, blot },
      { ...f2, blot },
      { ...f3, blot: core ? blob(seed + 9, 0, 0, radius * 0.17, 11, 0.5) : '' },
      { ...f4, blot: '' },
    ];
  }, [radius, count, dir, spread, core, seed]);
  const box = radius * 2.3;
  return (
    <At {...at}>
      <svg className="fx-c" width={box} height={box} viewBox={`${-box / 2} ${-box / 2} ${box} ${box}`}>
        <Flipbook
          fps={fps}
          delay={delay}
          holds={[1, 1, 3, 3, 2]}
          still={false}
          frames={frames.map((fr, i) => (
            <g key={i}>
              <path d={fr.spot} style={{ fill: plate.spot('ochre') }} />
              <path d={fr.key + fr.blot} style={{ fill: plate.key('vermilion') }} />
            </g>
          ))}
        />
      </svg>
    </At>
  );
}

// ---------------------------------------------------------------------------------------------
// SpeedLines: focus lines closing on a point, or streaks along a direction.
// ---------------------------------------------------------------------------------------------
export interface SpeedLinesProps extends PartProps {
  width?: number;
  height?: number;
  mode?: 'radial' | 'linear';
  /** Radial: the clear oval in the middle, px (x radius; y follows the box). Linear: direction in degrees. */
  inner?: number;
  angle?: number;
  count?: number;
  /** How many redrawn frames, and how long each is held (frames on ones). */
  frames?: number;
  hold?: number;
}

/** Default ink: key, which here defaults to the structural ink. Redrawn every frame, so the lines boil. */
export function SpeedLines({ width = 640, height = 400, mode = 'radial', inner = 110, angle = 0, count = 64, frames = 3, hold = 2, seed = 2, delay = 0, ...at }: SpeedLinesProps) {
  const books = useMemo(() => {
    const out: string[] = [];
    for (let k = 0; k < frames; k++) {
      const R = rng(seed + k * 17);
      let d = '';
      if (mode === 'radial') {
        const far = Math.hypot(width, height) * 0.62;
        const ry = inner * Math.min(1, (height / width) * 1.25);
        for (let i = 0; i < count; i++) {
          const a = rad((i * 360) / count + (R() - 0.5) * (300 / count));
          const reach = 0.92 + R() * 1.15;
          const wid = rad(0.35 + R() ** 2 * 2.3);
          const c = Math.cos(a);
          const s = Math.sin(a);
          d += poly([[c * inner * reach, s * ry * reach], [Math.cos(a - wid) * far, Math.sin(a - wid) * far], [Math.cos(a + wid) * far, Math.sin(a + wid) * far]]);
        }
      } else {
        const c = Math.cos(rad(angle));
        const s = Math.sin(rad(angle));
        const span = Math.hypot(width, height);
        for (let i = 0; i < count; i++) {
          const off = (R() - 0.5) * height;
          const len = span * (0.18 + R() * 0.5);
          const st = (R() - 0.5) * span * 0.8;
          const p: Pt = [c * st - s * off, s * st + c * off];
          d += kite(p[0], p[1], p[0] + c * len, p[1] + s * len, 0.8 + R() ** 2 * 5, 0.75);
        }
      }
      out.push(d);
    }
    return out;
  }, [width, height, mode, inner, angle, count, frames, seed]);
  return (
    <At {...at}>
      <svg className="fx-c" width={width} height={height} viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`} style={{ overflow: 'hidden' }}>
        <Flipbook delay={delay} holds={books.map(() => hold)} still={false} frames={books.map((d, i) => <path key={i} d={d} style={{ fill: plate.key('ink') }} />)} />
      </svg>
    </At>
  );
}

// ---------------------------------------------------------------------------------------------
// StampSlam: a rubber stamp landing with weight.
// ---------------------------------------------------------------------------------------------
export interface StampSlamProps extends PartProps {
  children: ReactNode;
  /** Font size of the lettering in px; the stamp scales with it. */
  size?: number;
  /** Off-square angle it comes to rest at, degrees. */
  tilt?: number;
  /** outline: a double rule and lettering in the key ink. solid: a block of key ink with the lettering knocked out. bare: no frame (the child is the stamp, e.g. a condition Mark). */
  tone?: 'outline' | 'solid' | 'bare';
  /** Starved patches in the ink. */
  worn?: boolean;
  /** Keep it on the page after it lands (a persistent stamp). */
  stay?: boolean;
  /** Frames (on ones) it stays before it is cut away. */
  hold?: number;
  /** Ink squeezed out round the edge on contact. */
  squash?: boolean;
}

/** Default ink: key vermilion. Beats: above the page, contact and squash, bounce, rest a little off-square. */
export function StampSlam({ children, size = 40, tilt = -7, tone = 'outline', worn = true, stay = false, hold = 12, squash = true, seed = 4, delay = 0, ...at }: StampSlamProps) {
  const key = plate.key('vermilion');
  const face: CSSProperties = tone === 'solid' ? { background: key, color: plate.stock() } : { color: key };
  const poses: Pose[] = [
    { transform: `scale(2.7) rotate(${tilt - 12}deg)`, opacity: 0, hold: 0 },
    { transform: `scale(1.75) rotate(${tilt - 9}deg)`, opacity: 0.4, hold: 1 },
    { transform: `scale(0.93, 0.86) rotate(${tilt + 2.5}deg)`, hold: 2 },
    { transform: `scale(1.07, 1.1) rotate(${tilt - 1.5}deg)`, hold: 1 },
    { transform: `scale(1) rotate(${tilt}deg)`, clipPath: 'inset(-30%)', hold: stay ? 1 : hold },
    ...(stay
      ? []
      : [
          { transform: `scale(1) rotate(${tilt}deg) translate(-3%, -4%)`, clipPath: 'polygon(-30% -30%, 130% -30%, 130% 30%, -30% 64%)', hold: 1 },
          { opacity: 0, hold: 0 },
        ]),
  ];
  return (
    <At {...at}>
      <div className="fx-c fx-stamp" style={{ fontSize: size }}>
        {squash && <InkSplatter x={0} y={0} radius={size * 2.3} count={11} core={false} seed={seed} delay={delay + 1000 / 24} style={{ left: '50%', top: '50%' }} />}
        <Anim poses={poses} delay={delay} still={{ transform: `rotate(${tilt}deg)` }}>
          <div className="fx-stamp__face" data-tone={tone} data-worn={worn && tone !== 'bare'} style={face}>
            {children}
          </div>
        </Anim>
      </div>
    </At>
  );
}

// ---------------------------------------------------------------------------------------------
// Squeegee: one pass of ink across a region.
// ---------------------------------------------------------------------------------------------
export interface SqueegeeProps {
  /** The region, in px, in the offset parent. Without it the pass covers the offset parent. */
  rect?: { x: number; y: number; w: number; h: number };
  /** Total time of the pass, ms. */
  ms?: number;
  delay?: number;
  /** Lean of the blade, degrees. */
  lean?: number;
  /** Width of the ink band as a fraction of the region. */
  band?: number;
  /** Run right to left. */
  reverse?: boolean;
  inks?: Inks;
  /** Called when the band covers the middle of the region: swap what is underneath here. */
  onCover?: () => void;
  className?: string;
  style?: CSSProperties;
}

/** Default inks: key ochre (the pass), spot the structural ink (a thin second pull, out of register). Smooth, at the display's refresh. */
export function Squeegee({ rect, ms = 560, delay = 0, lean = -14, band = 0.5, reverse = false, inks, onCover, className, style }: SqueegeeProps) {
  const reduced = useReducedMotion();
  const dots = useMemo(() => {
    const cols: Array<{ x: number; r: number }> = [];
    for (let i = 0; i < 7; i++) cols.push({ x: 7 + i * 13, r: 5.6 - i * 0.74 });
    return cols;
  }, []);
  const id = safeId(useId());
  if (reduced) return null;
  const bandPct = band * 100;
  const ease = 'cubic-bezier(0.5, 0, 0.18, 1)';
  // each band rides a carrier the size of the region, so its travel is in region widths
  const pass = (wide: number): Pose[] => [
    { transform: `translateX(${-(wide + 34)}%)`, hold: 24, tween: ease },
    { transform: 'translateX(134%)', hold: 0 },
    { opacity: 0, hold: 0 },
  ];
  const fps = (24 * 1000) / ms; // the whole pass is 24 "frames" long
  const carrier: CSSProperties = { position: 'absolute', inset: 0, willChange: 'transform' };
  return (
    <div className={`fx fx-squeegee ${className ?? ''}`} aria-hidden="true" style={{ ...(rect ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h } : { inset: 0 }), ...(inkVars(inks) as CSSProperties), ...style }}>
      <div style={{ position: 'absolute', inset: 0, transform: reverse ? 'scaleX(-1)' : undefined }}>
        <Anim poses={pass(bandPct)} fps={fps} delay={delay} style={carrier}>
          <div className="fx-squeegee__band" style={{ width: `${bandPct}%`, transform: `skewX(${lean}deg)` }}>
            <div style={{ position: 'absolute', inset: 0, background: plate.key('ochre') }} />
            <svg width="100" height="100%" style={{ position: 'absolute', top: 0, height: '100%', right: '100%' }}>
              <defs>
                {dots.map((c, i) => (
                  <pattern key={i} id={`${id}-${i}`} x={100 - c.x - 6.5} y={i % 2 ? 6.5 : 0} width="13" height="13" patternUnits="userSpaceOnUse">
                    <circle cx="6.5" cy="6.5" r={c.r} style={{ fill: plate.key('ochre') }} />
                  </pattern>
                ))}
              </defs>
              {dots.map((c, i) => (
                <rect key={i} x={100 - c.x - 6.5} y="0" width="13" height="100%" fill={`url(#${id}-${i})`} />
              ))}
            </svg>
          </div>
        </Anim>
        <Anim poses={pass(6)} fps={fps} delay={delay + ms * 0.14} style={carrier}>
          <div className="fx-squeegee__band" style={{ width: '2.4%', minWidth: 10, transform: `skewX(${lean}deg)`, background: plate.spot('ink') }} />
          <div className="fx-squeegee__band" style={{ width: '0.7%', minWidth: 4, left: '4.4%', transform: `skewX(${lean}deg)`, background: plate.spot('ink') }} />
        </Anim>
      </div>
      {onCover && <CoverCall at={delay + ms * 0.5} call={onCover} />}
    </div>
  );
}
function CoverCall({ at, call }: { at: number; call: () => void }) {
  const fn = useRef(call);
  fn.current = call;
  useEffect(() => {
    const t = window.setTimeout(() => fn.current(), at);
    return () => window.clearTimeout(t);
  }, [at]);
  return null;
}

// ---------------------------------------------------------------------------------------------
// Slab: a band of solid ink wiped in along the system angle (the staging for a big moment).
// ---------------------------------------------------------------------------------------------
export interface SlabProps extends PartProps {
  /** Thickness of the band in px. */
  height?: number;
  /** Length in px (make it longer than the screen's diagonal to cross it). */
  length?: number;
  angle?: number;
  /** Frames (on ones) it stays. */
  hold?: number;
  /** Streaks of stock colour racing inside the band. */
  streaks?: boolean;
  reverse?: boolean;
}

/** Default ink: key, which here defaults to the structural ink; streaks in the stock colour; a thin spot-ink rule out of register above it. */
export function Slab({ height = 180, length = 2400, angle = -12, hold = 12, streaks = true, reverse = false, seed = 6, delay = 0, ...at }: SlabProps) {
  const lines = useMemo(() => {
    const out: string[] = [];
    for (let k = 0; k < 3; k++) {
      const R = rng(seed + k * 7);
      let d = '';
      for (let i = 0; i < 26; i++) {
        const y = (R() - 0.5) * height * 0.92;
        const x = (R() - 0.5) * length;
        d += kite(x, y, x + length * (0.05 + R() * 0.16), y, 0.8 + R() * 2.6, 0.8);
      }
      out.push(d);
    }
    return out;
  }, [height, length, seed]);
  const a = reverse ? ['inset(0 0 0 100%)', 'inset(0 0 0 46%)', 'inset(0 54% 0 0)', 'inset(0 100% 0 0)'] : ['inset(0 100% 0 0)', 'inset(0 46% 0 0)', 'inset(0 0 0 54%)', 'inset(0 0 0 100%)'];
  const poses: Pose[] = [
    { clipPath: a[0], opacity: 0, hold: 0 },
    { clipPath: a[1], transform: 'scaleY(1.5)', hold: 1 },
    { clipPath: 'inset(0)', transform: 'scaleY(1.16)', hold: 1 },
    { clipPath: 'inset(0)', transform: 'none', hold },
    { clipPath: a[2], transform: 'scaleY(0.8)', hold: 1 },
    { clipPath: a[3], hold: 1 },
    { opacity: 0, hold: 0 },
  ];
  return (
    <At {...at}>
      <div className="fx-c" style={{ width: length, height, transform: `translate(-50%, -50%) rotate(${angle}deg)` }}>
        <Anim poses={poses} delay={delay} still={false} style={{ width: length, height, position: 'relative' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: -7, height: 4, background: plate.spot('vermilion') }} />
          <div style={{ position: 'absolute', inset: 0, background: plate.key('ink') }} />
          {streaks && (
            <svg width={length} height={height} viewBox={`${-length / 2} ${-height / 2} ${length} ${height}`} style={{ position: 'absolute', inset: 0 }}>
              <Flipbook delay={delay} loop={Infinity} holds={[2, 2, 2]} still={false} frames={lines.map((d, i) => <path key={i} d={d} style={{ fill: plate.stock() }} />)} />
            </svg>
          )}
        </Anim>
      </div>
    </At>
  );
}

/** A flat field of one ink for a frame or two: the flash of an impact frame. */
export function Flash({ ink = 'paper', frames = 1, delay = 0, style }: { ink?: Ink; frames?: number; delay?: number; style?: CSSProperties }) {
  return <Anim className="fx" poses={[{ opacity: 1, hold: frames }, { opacity: 0, hold: 0 }]} delay={delay} still={false} style={{ position: 'absolute', inset: 0, background: inkOf(ink), ...style }} />;
}
