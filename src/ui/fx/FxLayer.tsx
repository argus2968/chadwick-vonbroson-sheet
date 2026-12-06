/**
 * One way to fire a named print-VFX sequence at a place on screen:
 *
 *   <FxLayer />                                   once, near the root of the app
 *   fx.play('crit', { at: element, damageTypes: ['piercing', 'thunder'], text: 46 })
 *
 * Every sequence is built from the parts in parts.tsx, cause first and effect after, on held
 * frames. The layer never takes pointer events; a sequence removes itself when it is over, can be
 * cancelled, and has a still form under prefers-reduced-motion.
 */
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import './fx.css';
import { playCue, type Cue } from '../audio/synth';
import { CROSS } from '../marks/glyphs';
import { INK, inkOf, inkVars, plate, type Ink, type Inks } from '../marks/inks';
import { Mark } from '../marks/Mark';
import { markFor } from '../marks/markFor';
import { Anim, Flipbook } from './Anim';
import { Flash, HalftoneShockwave, ImpactFrame, InkSplatter, Slab, Slash, SpeedLines, Squeegee, StampSlam } from './parts';
import { poly, type Pt } from './shapes';
import { TICK, rng, type Pose } from './step';

export type FxName = 'crit' | 'hit' | 'miss' | 'damage-taken' | 'heal' | 'condition-on' | 'condition-off' | 'arm' | 'disarm' | 'cloak-snap' | 'drop-to-zero' | 'rest';
export const FX_NAMES: readonly FxName[] = ['crit', 'hit', 'miss', 'damage-taken', 'heal', 'condition-on', 'condition-off', 'arm', 'disarm', 'cloak-snap', 'drop-to-zero', 'rest'];

export interface FxOptions {
  /** Where it happens: an element or rectangle (its centre, and its box for arm / cloak-snap / rest), or a point in the window. Default: the middle of the layer. */
  at?: Element | { x: number; y: number } | { left: number; top: number; width: number; height: number } | null;
  /** 5e damage types: each brings its own cut and inks (first three are drawn). */
  damageTypes?: readonly string[];
  /** Tilts a few sequences toward relief or harm. */
  valence?: 'better' | 'worse' | 'favour' | 'harm';
  /** The number or word printed in the burst (a crit's total, the damage taken, the hit points healed). */
  text?: string | number | null;
  /** Stamp lettering. Each sequence has its own default; null prints none. */
  label?: string | null;
  /** The condition tag for condition-on / condition-off. */
  condition?: string;
  /** Plates for this play only. Otherwise --fx-key / --fx-spot / --fx-spot-2 / --fx-stock on the layer, or --fx-<sequence>-key and so on. */
  inks?: Inks;
  /** The system angle in degrees. Default: --fx-angle on the layer, else -12. */
  angle?: number;
  /** Size multiplier. */
  scale?: number;
  /** Do not play the sequence's sound cues. */
  silent?: boolean;
  seed?: number;
}
export interface FxHandle {
  /** Remove the sequence now. */
  cancel(): void;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Item {
  id: number;
  name: FxName;
  x: number;
  y: number;
  box: Box | null;
  vw: number;
  vh: number;
  angle: number;
  s: number;
  seed: number;
  opts: FxOptions;
}

// ---- the store: one list of sequences in flight, one mounted layer
let layerEl: HTMLElement | null = null;
let items: readonly Item[] = [];
let nextId = 1;
let maxItems = 8;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const remove = (id: number) => {
  if (items.some((i) => i.id === id)) {
    items = items.filter((i) => i.id !== id);
    emit();
  }
};
const NOOP: FxHandle = { cancel() {} };
/** Sequences that own the whole screen: a new one replaces the one in flight. */
const SOLO: ReadonlySet<FxName> = new Set(['crit', 'drop-to-zero', 'rest']);

const SOUND: Record<FxName, ReadonlyArray<readonly [Cue, number, number?]>> = {
  crit: [['tear', 0, 0.7], ['slash', 84], ['thud', 125], ['thud', 208, 0.8]],
  hit: [['slash', 0, 0.8], ['clack', 42]],
  miss: [['slash', 0, 0.4]],
  'damage-taken': [['thud', 0], ['tear', 30, 0.55]],
  heal: [['flap', 60], ['flap', 190, 0.7]],
  'condition-on': [['thud', 42]],
  'condition-off': [['tear', 0, 0.5]],
  arm: [['click', 0]],
  disarm: [['clack', 0, 0.55]],
  'cloak-snap': [['slash', 0], ['clack', 84]],
  'drop-to-zero': [['tear', 0], ['thud', 125], ['thud', 290]],
  rest: [['tear', 60, 0.35], ['flap', 540, 0.8]],
};

export const fx = {
  /** Fire a sequence. Returns a handle to cancel it. Does nothing when no <FxLayer> is mounted. */
  play(name: FxName, opts: FxOptions = {}): FxHandle {
    const el = layerEl;
    if (!el || !SEQUENCES[name]) return NOOP;
    const lr = el.getBoundingClientRect();
    const vw = lr.width;
    const vh = lr.height;
    let x = vw / 2;
    let y = vh / 2;
    let box: Box | null = null;
    const at = opts.at;
    if (at) {
      const r = 'getBoundingClientRect' in at ? at.getBoundingClientRect() : 'width' in at ? at : null;
      if (r) {
        box = { x: r.left - lr.left, y: r.top - lr.top, w: r.width, h: r.height };
        x = box.x + box.w / 2;
        y = box.y + box.h / 2;
      } else if ('x' in at) {
        x = at.x - lr.left;
        y = at.y - lr.top;
      }
    }
    const fromCss = Number.parseFloat(getComputedStyle(el).getPropertyValue('--fx-angle'));
    const id = nextId++;
    const item: Item = { id, name, x, y, box, vw, vh, angle: opts.angle ?? (Number.isFinite(fromCss) ? fromCss : -12), s: opts.scale ?? 1, seed: opts.seed ?? (id * 7919) % 997, opts };
    let next = SOLO.has(name) ? items.filter((i) => i.name !== name) : [...items];
    next.push(item);
    if (next.length > maxItems) next = next.slice(next.length - maxItems);
    items = next;
    emit();
    if (!opts.silent) for (const [cue, delay, level] of SOUND[name]) playCue(cue, delay, level ?? 1);
    return { cancel: () => remove(id) };
  },
  /** Remove every sequence in flight. */
  clear(): void {
    if (items.length) {
      items = [];
      emit();
    }
  },
  /** True when a layer is mounted. */
  get ready(): boolean {
    return layerEl !== null;
  },
};
/** The same `fx` object, as a hook for components. */
export const useFx = (): typeof fx => fx;

export interface FxLayerProps {
  /** false makes the layer fill its positioned parent instead of the window. */
  fixed?: boolean;
  zIndex?: number;
  /** Most sequences in flight at once; the oldest is dropped. */
  max?: number;
  className?: string;
  /** Set --fx-key / --fx-spot / --fx-spot-2 / --fx-stock / --fx-angle here to re-ink every sequence. */
  style?: CSSProperties;
}

/** Mount once. Sequences fired with fx.play are drawn here, above the sheet, without ever taking input. */
export function FxLayer({ fixed = true, zIndex = 9000, max = 8, className, style }: FxLayerProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const list = useSyncExternalStore(subscribe, () => items, () => items);
  useLayoutEffect(() => {
    const el = ref.current;
    layerEl = el;
    maxItems = max;
    return () => {
      if (layerEl === el) layerEl = null;
    };
  }, [max]);
  return (
    <div ref={ref} className={`fx fx-layer ${className ?? ''}`} aria-hidden="true" style={{ position: fixed ? 'fixed' : 'absolute', zIndex, ...style }}>
      {list.map((it) => (
        <Seq key={it.id} item={it} />
      ))}
    </div>
  );
}

function Seq({ item }: { item: Item }) {
  const built = useMemo(() => SEQUENCES[item.name](item), [item]);
  useLayoutEffect(() => {
    // a capture tool sets __FX_HOLD__ to keep sequences mounted while it steps through time
    if ((window as unknown as { __FX_HOLD__?: boolean }).__FX_HOLD__) return;
    const t = window.setTimeout(() => remove(item.id), built.ms + 60);
    return () => window.clearTimeout(t);
  }, [item.id, built.ms]);
  const vars: Record<string, string> = {};
  const d = built.inks;
  if (d) {
    const v = (p: string, dflt: Ink | undefined) => (dflt ? `var(--fx-${item.name}-${p}, ${inkOf(dflt)})` : undefined);
    const k = v('key', d.key);
    const s1 = v('spot', d.spot);
    const s2 = v('spot-2', d.spot2);
    if (k) vars['--fx-key'] = k;
    if (s1) vars['--fx-spot'] = s1;
    if (s2) vars['--fx-spot-2'] = s2;
  }
  return (
    <div className="fx-seq" data-fx={item.name} style={{ ...(vars as CSSProperties), ...(inkVars(item.opts.inks) as CSSProperties) }}>
      {built.node}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Sequences
// ---------------------------------------------------------------------------------------------
interface Built {
  /** Length in ms; the sequence is unmounted after it. */
  ms: number;
  node: ReactNode;
  /** The sequence's own default plates (overridable with --fx-<name>-key etc. or opts.inks). */
  inks?: Inks;
}
const t = (n: number) => n * TICK;
/** Structural parts (focus lines, slabs) print in the structural ink whatever the key plate is. */
const STRUCT: Inks = { key: plate.shadow() };
const rad = (d: number) => (d * Math.PI) / 180;
const cuts = (it: Item, max = 3) =>
  (it.opts.damageTypes ?? [])
    .map((d) => markFor('damage', d))
    .filter((m) => m.known)
    .slice(0, max);
const has = (v: string | number | null | undefined): v is string | number => v !== undefined && v !== null && v !== '';
/** A box big enough to cover the layer when centred on x,y. */
const cover = (it: Item) => ({ width: 2 * Math.max(it.x, it.vw - it.x) + 40, height: 2 * Math.max(it.y, it.vh - it.y) + 40 });
const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Torn teeth of key ink biting in from the edges of the screen, for three held frames. */
function EdgeTeeth({ vw, vh, seed, delay = 0 }: { vw: number; vh: number; seed: number; delay?: number }) {
  const frames = useMemo(() => {
    const mk = (k: number, s: number): string => {
      const R = rng(s);
      let d = '';
      const edge = (len: number, place: (u: number, depth: number) => Pt) => {
        const pts: Pt[] = [place(-20, -20)];
        const step = 44;
        for (let u = -20; u <= len + 20; u += step) {
          pts.push(place(u, (12 + R() * 54) * k), place(u + step * (0.35 + R() * 0.3), (2 + R() * 10) * k));
        }
        pts.push(place(len + 20, -20));
        d += poly(pts);
      };
      edge(vw, (u, dep) => [u, dep]);
      edge(vw, (u, dep) => [u, vh - dep]);
      edge(vh, (u, dep) => [dep, u]);
      edge(vh, (u, dep) => [vw - dep, u]);
      return d;
    };
    return [mk(1, seed), mk(0.62, seed + 1), mk(0.3, seed + 2)];
  }, [vw, vh, seed]);
  return (
    <svg className="fx" width={vw} height={vh} viewBox={`0 0 ${vw} ${vh}`} style={{ position: 'absolute', inset: 0 }}>
      <Flipbook delay={delay} holds={[2, 1, 1]} still={false} frames={frames.map((d, i) => <path key={i} d={d} style={{ fill: plate.key('vermilion') }} />)} />
    </svg>
  );
}

/** Four corner brackets round a box, thrown through held offsets (px outward; negative is inward). */
function Brackets({ box, offsets, holds, thick = 5, len = 16, delay = 0 }: { box: Box; offsets: readonly number[]; holds: readonly number[]; thick?: number; len?: number; delay?: number }) {
  const corners: Array<[number, number, number, number]> = [[box.x, box.y, -1, -1], [box.x + box.w, box.y, 1, -1], [box.x + box.w, box.y + box.h, 1, 1], [box.x, box.y + box.h, -1, 1]];
  const ink = plate.key('ochre');
  return (
    <>
      {corners.map(([cx, cy, sx, sy], i) => {
        const poses: Pose[] = offsets.map((o, k) => ({ transform: `translate(${sx * o}px, ${sy * o}px)`, hold: holds[k] ?? 1 }));
        poses.push({ opacity: 0, hold: 0 });
        return (
          <Anim key={i} poses={poses} delay={delay} still={{ transform: 'none' }} style={{ position: 'absolute', left: cx, top: cy, width: 0, height: 0 }}>
            <div style={{ position: 'absolute', background: ink, width: len, height: thick, left: sx < 0 ? -thick : -len + thick, top: sy < 0 ? -thick : 0 }} />
            <div style={{ position: 'absolute', background: ink, width: thick, height: len, left: sx < 0 ? -thick : 0, top: sy < 0 ? -thick : -len + thick }} />
          </Anim>
        );
      })}
    </>
  );
}

/** A rectangle outline thrown through held offsets: one plate of the cloak-snap. */
function PlateFrame({ box, ink, thick = 5, path, delay = 0 }: { box: Box; ink: string; thick?: number; path: ReadonlyArray<readonly [number, number, number, number?]>; delay?: number }) {
  const poses: Pose[] = path.map(([dx, dy, hold, op]) => ({ transform: `translate(${dx}px, ${dy}px)`, hold, opacity: op ?? 1 }));
  poses.push({ opacity: 0, hold: 0 });
  return <Anim poses={poses} delay={delay} still={false} style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, boxShadow: `inset 0 0 0 ${thick}px ${ink}`, clipPath: 'polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)' }} />;
}

const PLUS = CROSS(0, 0, 40, 13);

const SEQUENCES: Record<FxName, (it: Item) => Built> = {
  // The big one. Focus lines and a slab on the system angle (cause), then the burst with the
  // total, each damage type's cut, dots and ink thrown outward, the stamp last (effect).
  crit: (it) => {
    const { x, y, s, angle: A, seed } = it;
    const list = cuts(it);
    const text = it.opts.text;
    const label = it.opts.label === undefined ? 'Critical' : it.opts.label;
    const lean = [-5, 33, -37];
    return {
      ms: t(24),
      node: (
        <>
          <Flash ink={plate.spot('ochre')} frames={1} delay={t(2)} />
          <SpeedLines x={x} y={y} {...cover(it)} inner={190 * s} count={76} frames={3} hold={1} seed={seed} inks={STRUCT} />
          <Slab x={x} y={y} angle={A} height={176 * s} length={Math.hypot(it.vw, it.vh) * 2.3} hold={15} seed={seed} inks={{ ...STRUCT, spot: plate.key('vermilion') }} />
          <HalftoneShockwave x={x} y={y} size={Math.min(980, Math.max(it.vw, it.vh)) * s} pitch={15} bands={8} fps={16} from={0.16} delay={t(2)} />
          {(list.length ? list : [markFor('damage', 'slashing')]).map((m, i) => (
            <Slash key={i} x={x} y={y} motif={m.motif} inks={list.length ? { key: m.ink.key, spot: m.ink.spot } : undefined} length={(580 - i * 80) * s} angle={A + (lean[i] ?? 0)} hold={11 - i * 2} seed={seed + i} delay={t(2 + i * 2)} />
          ))}
          <InkSplatter x={x} y={y} radius={260 * s} count={24} seed={seed} delay={t(3)} />
          <ImpactFrame x={x} y={y} size={(has(text) ? 320 : 360) * s} hollow={!has(text)} hold={12} tilt={A / 2} seed={seed} delay={t(2)}>
            {has(text) ? text : null}
          </ImpactFrame>
          {label && (
            <StampSlam x={clampTo(x + 176 * s, 90, it.vw - 90)} y={clampTo(y + 104 * s, 40, it.vh - 40)} size={44 * s} tilt={A - 3} tone="solid" hold={11} seed={seed} delay={t(5)} inks={{ key: 'ochre', stock: 'ink' }}>
              {label}
            </StampSlam>
          )}
        </>
      ),
    };
  },

  // About 200 ms: the cut, a small burst, a ring of dots.
  hit: (it) => {
    const { x, y, s, angle: A, seed } = it;
    const m = cuts(it, 1)[0];
    return {
      ms: t(5),
      node: (
        <>
          <HalftoneShockwave x={x} y={y} size={210 * s} pitch={9} bands={2} tail={2} fps={24} from={0.24} delay={t(1)} />
          <Slash x={x} y={y} motif={m?.motif ?? 'arc'} inks={m ? { key: m.ink.key, spot: m.ink.spot } : undefined} length={250 * s} angle={A + ((seed % 5) - 2) * 6} hold={1} seed={seed} />
          <ImpactFrame x={x} y={y} size={104 * s} hollow quick hold={0} tilt={A} seed={seed} delay={t(1)} />
        </>
      ),
    };
  },

  // The blow that did not land: a thin arc past the mark and a few streaks.
  miss: (it) => {
    const { x, y, s, angle: A, seed } = it;
    return {
      ms: t(7),
      inks: { key: 'ink', spot: 'paper' },
      node: (
        <>
          <SpeedLines x={x} y={y} mode="linear" width={320 * s} height={110 * s} angle={A - 8} count={12} frames={2} hold={1} seed={seed} />
          <Slash x={x} y={y - 22 * s} motif="arc" length={250 * s} angle={A - 8} hold={2} seed={seed} />
          <HalftoneShockwave x={x + 60 * s} y={y - 10 * s} size={110 * s} pitch={10} bands={2} tail={2} fps={24} from={0.3} delay={t(2)} />
        </>
      ),
    };
  },

  // Harm arriving: the edges of the screen bite, then the cut, the panel with the number, the ink.
  'damage-taken': (it) => {
    const { x, y, s, angle: A, seed } = it;
    const list = cuts(it, 2);
    const text = it.opts.text;
    const lean = [18, -32];
    return {
      ms: t(14),
      node: (
        <>
          <EdgeTeeth vw={it.vw} vh={it.vh} seed={seed} />
          <HalftoneShockwave x={x} y={y} size={440 * s} pitch={12} bands={6} fps={18} from={0.12} delay={t(1)} />
          {(list.length ? list : [markFor('damage', 'bludgeoning')]).map((m, i) => (
            <Slash key={i} x={x} y={y} motif={m.motif} inks={list.length ? { key: m.ink.key, spot: m.ink.spot } : undefined} length={(330 - i * 50) * s} angle={A + (lean[i] ?? 0)} hold={5} seed={seed + i} delay={t(i)} />
          ))}
          <InkSplatter x={x} y={y} radius={180 * s} count={18} seed={seed} delay={t(1)} />
          {has(text) ? (
            <ImpactFrame x={x} y={y} shape="panel" size={240 * s} hold={7} tilt={A / 2} seed={seed} quick>
              {text}
            </ImpactFrame>
          ) : (
            <ImpactFrame x={x} y={y} size={150 * s} hollow hold={5} tilt={A} seed={seed} quick />
          )}
        </>
      ),
    };
  },

  // Dots gather (cause), the number arrives, crosses rise and are cut away.
  heal: (it) => {
    const { x, y, s, angle: A, seed } = it;
    const text = it.opts.text;
    const rise = (dx: number, size: number, start: number, ink: string) => (
      <Anim
        key={dx}
        delay={t(start)}
        still={false}
        poses={[
          { transform: 'translateY(8px) scale(0.3)', opacity: 0, hold: 0 },
          { transform: 'translateY(0) scale(1.35) rotate(-8deg)', hold: 1 },
          { transform: 'translateY(-18px) scale(1)', hold: 2 },
          { transform: 'translateY(-46px) scale(1)', hold: 2 },
          { transform: 'translateY(-78px) scale(0.85)', hold: 2 },
          { transform: 'translateY(-104px) scale(0.5)', hold: 1 },
          { opacity: 0, hold: 0 },
        ]}
        style={{ position: 'absolute', left: x + dx * s, top: y - 18 * s, width: 0, height: 0 }}
      >
        <svg width={size * s} height={size * s} viewBox="-24 -24 48 48" style={{ position: 'absolute', left: (-size * s) / 2, top: (-size * s) / 2 }}>
          <path d={PLUS} transform="translate(2.5 3)" style={{ fill: plate.shadow() }} />
          <path d={PLUS} style={{ fill: ink }} />
        </svg>
      </Anim>
    );
    return {
      ms: t(16),
      inks: { key: 'cobalt', spot: 'ochre', spot2: 'vermilion' },
      node: (
        <>
          <HalftoneShockwave x={x} y={y} size={360 * s} pitch={11} bands={6} fps={20} reverse from={0.1} />
          <HalftoneShockwave x={x} y={y - 40 * s} mode="field" size={300 * s} height={380 * s} dir={-90} pitch={13} bands={7} fps={20} delay={t(3)} inks={{ key: plate.spot('ochre') }} />
          {has(text) && (
            <ImpactFrame x={x} y={y} shape="shout" size={270 * s} hold={6} tilt={A / 3} seed={seed} delay={t(3)} quick>
              {text}
            </ImpactFrame>
          )}
          {rise(-128, 76, 4, plate.key('cobalt'))}
          {rise(118, 56, 5, plate.spot('ochre'))}
          {rise(-40, 40, 6, plate.spot('ochre'))}
          {rise(52, 34, 7, plate.key('cobalt'))}
        </>
      ),
    };
  },

  // The condition's own stamp lands with weight.
  'condition-on': (it) => {
    const { x, y, s, angle: A, seed } = it;
    const m = markFor('condition', it.opts.condition ?? '');
    const label = it.opts.label === undefined ? m.name : it.opts.label;
    return {
      ms: t(14),
      node: (
        <>
          <HalftoneShockwave x={x} y={y} size={340 * s} pitch={11} bands={5} fps={24} from={0.2} delay={t(2)} inks={{ key: m.ink.key }} />
          <StampSlam x={x} y={y} tone="solid" size={46 * s} tilt={A / 2 - 3} hold={8} seed={seed} inks={{ key: m.ink.key, spot: m.ink.spot }}>
            <Mark kind="condition" tag={m.tag} size={68 * s} />
            {label}
          </StampSlam>
        </>
      ),
    };
  },

  // The stamp is cut in two along the system angle; the halves part and drop.
  'condition-off': (it) => {
    const { x, y, s, angle: A, seed } = it;
    const m = markFor('condition', it.opts.condition ?? '');
    const size = 86 * s;
    const half = (clip: string, path: string[]) => (
      <Anim
        still={false}
        poses={[{ transform: 'none', hold: 2 }, ...path.map((p) => ({ transform: p, hold: 1 })), { opacity: 0, hold: 0 }]}
        style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, clipPath: clip, color: m.ink.key }}
      >
        <Mark kind="condition" tag={m.tag} size={size} />
      </Anim>
    );
    return {
      ms: t(7),
      node: (
        <>
          {half('polygon(0 0, 100% 0, 100% 36%, 0 64%)', ['translate(-5px, -4px) rotate(-3deg)', 'translate(-13px, -9px) rotate(-8deg)', 'translate(-20px, -10px) rotate(-12deg)'])}
          {half('polygon(0 64%, 100% 36%, 100% 100%, 0 100%)', ['translate(5px, 5px) rotate(3deg)', 'translate(11px, 17px) rotate(8deg)', 'translate(15px, 34px) rotate(13deg)'])}
          <Slash x={x} y={y} motif="needle" length={190 * s} angle={-Math.atan2(0.28 * size, size) * (180 / Math.PI) + A * 0} hold={1} seed={seed} delay={t(1)} inks={{ key: 'ink', spot: 'paper' }} />
        </>
      ),
    };
  },

  // About 200 ms: brackets snap onto the control, a ring of dots answers.
  arm: (it) => {
    const box = it.box ?? { x: it.x - 24, y: it.y - 24, w: 48, h: 48 };
    const b = { x: box.x - 5, y: box.y - 5, w: box.w + 10, h: box.h + 10 };
    return {
      ms: t(5),
      inks: { key: 'ochre' },
      node: (
        <>
          <HalftoneShockwave x={it.x} y={it.y} size={clampTo(Math.hypot(b.w, b.h) * 1.5, 100, 300)} pitch={8} bands={2} tail={2} fps={24} from={0.3} delay={t(1)} />
          <Brackets box={b} offsets={[26, -4, 2, 0]} holds={[1, 1, 1, 2]} thick={6} len={20} />
        </>
      ),
    };
  },

  // The brackets let go.
  disarm: (it) => {
    const box = it.box ?? { x: it.x - 24, y: it.y - 24, w: 48, h: 48 };
    const b = { x: box.x - 5, y: box.y - 5, w: box.w + 10, h: box.h + 10 };
    return { ms: t(4), inks: { key: 'ink' }, node: <Brackets box={b} offsets={[0, 10, 26]} holds={[1, 1, 1]} thick={5} len={18} /> };
  },

  // Three plates far out of register slam into one frame of single ink, hold, recoil.
  'cloak-snap': (it) => {
    const { s, seed } = it;
    const raw = it.box ?? { x: it.x - 90 * s, y: it.y - 55 * s, w: 180 * s, h: 110 * s };
    const b = { x: raw.x - 8, y: raw.y - 8, w: raw.w + 16, h: raw.h + 16 };
    const diag = Math.hypot(b.w, b.h);
    return {
      ms: t(10),
      node: (
        <>
          <SpeedLines x={it.x} y={it.y} width={diag * 2.4} height={diag * 2.4} inner={diag * 0.62} count={54} frames={2} hold={1} seed={seed} delay={t(2)} inks={STRUCT} />
          <HalftoneShockwave x={it.x} y={it.y} size={diag * 2} pitch={11} bands={5} tail={2} fps={24} from={0.42} delay={t(2)} inks={{ key: 'cobalt' }} />
          <PlateFrame box={b} ink={plate.spot2('cobalt')} thick={7} path={[[-38, -20, 1], [-14, -8, 1], [0, 0, 3, 0], [10, 5, 1], [-4, -2, 1], [0, 0, 1, 0]]} />
          <PlateFrame box={b} ink={plate.key('vermilion')} thick={7} path={[[34, 18, 1], [13, 7, 1], [0, 0, 3, 0], [-9, -5, 1], [4, 2, 1], [0, 0, 1, 0]]} />
          <PlateFrame box={b} ink={plate.spot('ochre')} thick={7} path={[[12, -36, 1], [5, -13, 1], [0, 0, 3, 0], [-3, 9, 1], [1, -3, 1], [0, 0, 1, 0]]} />
          <PlateFrame box={b} ink={plate.shadow()} thick={9} path={[[0, 0, 2, 0], [0, 0, 3], [0, 0, 2, 0], [0, 0, 1]]} />
        </>
      ),
    };
  },

  // The other big one. Paper flash, negative frame, then the black is torn in two along the
  // system angle and slides away from what it was hiding.
  'drop-to-zero': (it) => {
    const { x, y, s, angle: A, seed, vw, vh } = it;
    const list = cuts(it, 2);
    const label = it.opts.label === undefined ? 'Down' : it.opts.label;
    const text = has(it.opts.text) ? it.opts.text : 0;
    const c = Math.cos(rad(A));
    const sn = Math.sin(rad(A));
    const R = rng(seed);
    const tear: Pt[] = [];
    const span = Math.hypot(vw, vh) + 300;
    for (let u = -span; u <= span; u += 70) {
      const j = (R() - 0.5) * 60;
      tear.push([x + c * u - sn * j, y + sn * u + c * j]);
    }
    const px = (pts: Pt[]) => `polygon(${pts.map(([a, b]) => `${a.toFixed(0)}px ${b.toFixed(0)}px`).join(', ')})`;
    const first = tear[0] as Pt;
    const lastP = tear[tear.length - 1] as Pt;
    const upper = px([[first[0], first[1] - span * 2], [lastP[0], lastP[1] - span * 2], ...[...tear].reverse()]);
    const lower = px([[first[0], first[1] + span * 2], ...tear, [lastP[0], lastP[1] + span * 2]]);
    const far = Math.max(vw, vh) * 0.9;
    const slide = (sign: 1 | -1): Pose[] => [
      { transform: 'none', hold: 2 },
      { transform: `translate(${-sn * 10 * sign}px, ${c * 10 * sign}px)`, hold: 1 },
      { transform: `translate(${-sn * 26 * sign}px, ${c * 26 * sign}px)`, hold: 9, tween: 'cubic-bezier(0.55, 0, 0.9, 0.5)' },
      { transform: `translate(${-sn * far * sign}px, ${c * far * sign}px)`, hold: 0 },
      { opacity: 0, hold: 0 },
    ];
    const halfStyle = (clip: string): CSSProperties => ({ position: 'absolute', inset: 0, background: INK.ink, clipPath: clip });
    return {
      ms: t(34),
      node: (
        <>
          <Slab x={x} y={y} angle={A} height={236 * s} length={Math.hypot(vw, vh) * 2.3} hold={24} seed={seed} delay={t(3)} inks={{ key: 'vermilion', spot: 'ochre' }} />
          <HalftoneShockwave x={x} y={y} size={Math.min(1100, Math.max(vw, vh) * 1.1) * s} pitch={17} bands={9} fps={14} from={0.14} delay={t(3)} inks={{ key: 'ink' }} />
          {list.map((m, i) => (
            <Slash key={i} x={x} y={y} motif={m.motif} inks={{ key: m.ink.key, spot: m.ink.spot }} length={(640 - i * 90) * s} angle={A + (i ? -34 : 26)} hold={14} seed={seed + i} delay={t(4 + i * 2)} />
          ))}
          <InkSplatter x={x} y={y} radius={330 * s} count={30} seed={seed} delay={t(4)} inks={{ key: 'ink', spot: 'ochre' }} />
          <InkSplatter x={x} y={y} radius={210 * s} count={14} seed={seed + 3} delay={t(6)} inks={{ key: 'ink', spot: 'paper' }} />
          <ImpactFrame x={x} y={y} size={400 * s} hold={22} tilt={A / 2} seed={seed} delay={t(3)} inks={{ key: 'ink', spot: 'ochre', spot2: 'cobalt' }}>
            {text}
          </ImpactFrame>
          {label && (
            <StampSlam x={clampTo(x + 210 * s, 110, vw - 110)} y={clampTo(y + 128 * s, 50, vh - 50)} size={56 * s} tilt={A - 4} tone="solid" hold={19} seed={seed} delay={t(8)} inks={{ key: 'ink', stock: 'paper' }}>
              {label}
            </StampSlam>
          )}
          <Anim poses={slide(-1)} delay={t(1)} still={false} style={halfStyle(upper)} />
          <Anim poses={slide(1)} delay={t(1)} still={false} style={halfStyle(lower)} />
          <SpeedLines x={x} y={y} {...cover(it)} inner={150 * s} count={84} frames={2} hold={1} seed={seed + 5} delay={t(1)} inks={{ key: 'paper' }} />
          <Flash ink="paper" frames={1} />
          <SpeedLines x={x} y={y} {...cover(it)} inner={210 * s} count={70} frames={1} hold={1} seed={seed} inks={{ key: 'ink' }} />
        </>
      ),
    };
  },

  // One pull of ink across the region.
  rest: (it) => ({
    ms: 700,
    node: <Squeegee rect={it.box ?? undefined} ms={640} reverse={it.opts.valence === 'worse' || it.opts.valence === 'harm'} />,
  }),
};
