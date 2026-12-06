/**
 * Cut shapes for the effects. Everything is a flat outline with hard corners. Polygons are wound
 * one way, so shapes in the same path can overlap and still print as one mass (non-zero fill).
 */
import type { Motif } from '../marks/tags';
import { rng } from './step';

const f = (v: number) => String(Math.round(v * 10) / 10);
export type Pt = readonly [number, number];
const rad = (d: number) => (d * Math.PI) / 180;

/** Closed polygon, wound consistently. */
export function poly(pts: readonly Pt[]): string {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i] as Pt;
    const b = pts[(i + 1) % pts.length] as Pt;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const p = area > 0 ? [...pts].reverse() : pts;
  let s = '';
  p.forEach(([x, y], i) => {
    s += `${i ? 'L' : 'M'}${f(x)} ${f(y)}`;
  });
  return `${s}Z`;
}
/** Circle, wound like poly(). */
export const dot = (cx: number, cy: number, r: number): string => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
/** Circle wound the other way: a hole when it sits inside a shape of the same path. */
export const hole = (cx: number, cy: number, r: number): string => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 1 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 1 ${f(-2 * r)} 0Z`;
/** Long thin kite from a to b, widest (half-width w) at fraction `at` of the way. */
export function kite(ax: number, ay: number, bx: number, by: number, w: number, at = 0.3): string {
  const dx = bx - ax;
  const dy = by - ay;
  const m = Math.hypot(dx, dy) || 1;
  const nx = (-dy / m) * w;
  const ny = (dx / m) * w;
  const mx = ax + dx * at;
  const my = ay + dy * at;
  return poly([[ax, ay], [mx + nx, my + ny], [bx, by], [mx - nx, my - ny]]);
}
/** Bar from a to b with half-width w. */
export function bar(ax: number, ay: number, bx: number, by: number, w: number): string {
  const dx = bx - ax;
  const dy = by - ay;
  const m = Math.hypot(dx, dy) || 1;
  const nx = (-dy / m) * w;
  const ny = (dx / m) * w;
  return poly([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]);
}
/** Thick open line through points: mitred joins, flat ends, one outline. Half-width can vary per point. */
export function line(pts: readonly Pt[], w: number | ((i: number, n: number) => number)): string {
  const n = pts.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  const dir = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const m = Math.hypot(dx, dy) || 1;
    return [dx / m, dy / m];
  };
  for (let i = 0; i < n; i++) {
    const here = pts[i] as Pt;
    const din = i > 0 ? dir(pts[i - 1] as Pt, here) : dir(here, pts[i + 1] as Pt);
    const dout = i < n - 1 ? dir(here, pts[i + 1] as Pt) : din;
    const nin: Pt = [-din[1], din[0]];
    const nout: Pt = [-dout[1], dout[0]];
    let mx = nin[0] + nout[0];
    let my = nin[1] + nout[1];
    const mm = Math.hypot(mx, my) || 1;
    mx /= mm;
    my /= mm;
    const h = typeof w === 'number' ? w : w(i, n);
    const k = h / Math.max(0.3, mx * nin[0] + my * nin[1]);
    left.push([here[0] + mx * k, here[1] + my * k]);
    right.unshift([here[0] - mx * k, here[1] - my * k]);
  }
  return poly([...left, ...right]);
}
/** Thick arc with flat ends, a0 to a1 degrees, optionally squashed (sx, sy). */
export function arc(cx: number, cy: number, r1: number, r2: number, a0: number, a1: number, sx = 1, sy = 1): string {
  const steps = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 9));
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / steps);
    out.push([cx + r2 * Math.cos(a) * sx, cy + r2 * Math.sin(a) * sy]);
  }
  for (let i = steps; i >= 0; i--) {
    const a = rad(a0 + ((a1 - a0) * i) / steps);
    out.push([cx + r1 * Math.cos(a) * sx, cy + r1 * Math.sin(a) * sy]);
  }
  return poly(out);
}

/** A comic burst: `points` spikes with uneven lengths. Radius 100 is the longest spike. */
export function burstStar(seed: number, points = 14, inner = 0.56, rough = 0.3, rot = 0, r = 100): string {
  const R = rng(seed);
  const pts: Pt[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = rad(rot + (i * 180) / points + (R() - 0.5) * (120 / points));
    const q = i % 2 ? r * inner * (0.86 + R() * 0.26) : r * (1 - rough + R() * rough);
    pts.push([Math.cos(a) * q, Math.sin(a) * q]);
  }
  return poly(pts);
}
/** A cut panel: a slanted block with torn short ends. Fits -100..100 by -h..h. */
export function cutPanel(seed: number, h = 56, slant = 16, teeth = 5): string {
  const R = rng(seed);
  const pts: Pt[] = [[-92 + slant, -h], [92 + slant, -h + (R() - 0.5) * 8]];
  for (let i = 1; i < teeth * 2; i++) {
    const t = i / (teeth * 2);
    const x = 92 + slant - 2 * slant * t;
    pts.push([x + (i % 2 ? 12 + R() * 10 : -6 - R() * 8), -h + 2 * h * t]);
  }
  pts.push([92 - slant, h], [-92 - slant, h + (R() - 0.5) * 8]);
  for (let i = 1; i < teeth * 2; i++) {
    const t = i / (teeth * 2);
    const x = -92 - slant + 2 * slant * t;
    pts.push([x - (i % 2 ? 12 + R() * 10 : -6 - R() * 8), h - 2 * h * t]);
  }
  return poly(pts);
}
/** An ink blob: a rough round mass. */
export function blob(seed: number, cx: number, cy: number, r: number, lobes = 11, rough = 0.34): string {
  const R = rng(seed);
  const pts: Pt[] = [];
  for (let i = 0; i < lobes * 2; i++) {
    const a = rad((i * 180) / lobes + (R() - 0.5) * 12);
    const q = i % 2 ? r * (1 - rough * (0.5 + R() * 0.5)) : r * (0.9 + R() * 0.25);
    pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]);
  }
  return poly(pts);
}

// ---------------------------------------------------------------------------------------------
// The thirteen cuts. Each is drawn in a box 200 wide and 100 tall, centred on 0,0, travelling
// left to right. `how` says the way it arrives: a wipe along its length, a pop from its centre,
// or a thrust.
// ---------------------------------------------------------------------------------------------
export interface Cut {
  key: string[];
  /** Second plate. When absent, the key shapes are printed again under the key, out of register. */
  spot?: string[];
  /** Spot-ink shapes printed over the key (an overprint), e.g. the heart of a flame. */
  over?: string[];
  /** Shapes in the stock colour over the key: facets and knockouts. */
  stock?: string[];
  how: 'wipe' | 'pop' | 'thrust';
}

function crescent(x0: number, x1: number, yTip: number, yTop: number, thick: number): string {
  const steps = 14;
  const mid = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = -1 + (2 * i) / steps;
    const bulge = 1 - t * t;
    top.push([mid + t * half, yTip + (yTop - yTip) * bulge]);
    bot.unshift([mid + t * half, yTip + (yTop + thick - yTip) * bulge]);
  }
  return poly([...top, ...bot.slice(1, -1)]);
}

const CUTS: Record<Motif, (seed: number) => Cut> = {
  zigzag: (seed) => {
    const R = rng(seed);
    const mk = (dy: number, amp: number, w: number, from: number, to: number): string => {
      const pts: Pt[] = [];
      for (let i = from; i <= to; i++) {
        const env = Math.sin((Math.PI * (i + 0.6)) / 9.2) ** 0.55;
        pts.push([-100 + i * 25, dy + (i % 2 ? -1 : 1) * (amp * env + R() * 3)]);
      }
      return line(pts, (i, n) => w * (0.25 + 0.75 * Math.sin((Math.PI * (i + 0.5)) / n)));
    };
    return { key: [mk(0, 30, 11, 0, 8)], spot: [mk(-27, 16, 4.5, 1, 4), mk(27, 16, 4.5, 4, 8)], how: 'wipe' };
  },
  flame: (seed) => {
    const mk = (s: number, k: number): string => {
      const R = rng(s);
      const pts: Pt[] = [[-100 * k, 6], [-40 * k, 13 * k], [40 * k, 11 * k], [100 * k, 0]];
      let i = 0;
      for (let x = 84; x > -86; x -= 24) {
        const env = 0.55 + 0.45 * Math.sin((Math.PI * (x + 100)) / 200);
        const tall = i++ % 2 ? 14 + R() * 10 : 30 + R() * 22;
        // each tongue: a steep leading edge, a belly, a tip thrown back
        pts.push([x * k, -3 * k], [(x - 9) * k, -tall * 0.55 * env * k], [(x - 27 - R() * 8) * k, -tall * env * k], [(x - 19) * k, -tall * 0.3 * env * k]);
      }
      return poly(pts);
    };
    const R = rng(seed + 9);
    const embers: string[] = [];
    for (let i = 0; i < 6; i++) {
      const x = -70 + i * 27 + R() * 10;
      const y = -34 - R() * 14;
      const r = 2.4 + R() * 3;
      embers.push(poly([[x + r * 1.2, y + r], [x - r * 0.4, y], [x - r * 2.6, y - r * 1.6], [x - r * 0.2, y + r * 0.4]]));
    }
    return { key: [mk(seed, 1), ...embers], over: [mk(seed + 3, 0.6)], how: 'wipe' };
  },
  shard: (seed) => {
    const R = rng(seed);
    const key: string[] = [];
    const stock: string[] = [];
    for (let i = 0; i < 6; i++) {
      const a = rad(-14 + i * 5.6 + (R() - 0.5) * 3);
      const len = 118 + R() * 78;
      const w = 5 + R() * 5;
      const bx = -96 + Math.cos(a) * len;
      const by = Math.sin(a) * len;
      key.push(kite(-96, 0, bx, by, w, 0.34));
      stock.push(kite(-96 + Math.cos(a) * len * 0.2, Math.sin(a) * len * 0.2, -96 + Math.cos(a) * len * 0.82, Math.sin(a) * len * 0.82, w * 0.2, 0.3));
    }
    for (let i = 0; i < 5; i++) {
      const x = 20 + R() * 78;
      const y = (R() - 0.5) * 76;
      const s = 3 + R() * 5;
      key.push(poly([[x - s * 1.8, y], [x, y - s], [x + s * 1.8, y], [x, y + s]]));
    }
    return { key, stock, how: 'wipe' };
  },
  fork: (seed) => {
    const R = rng(seed);
    const nodes: Pt[] = [];
    for (let i = 0; i <= 7; i++) nodes.push([-100 + (i * 200) / 7, i === 0 || i === 7 ? 0 : (R() - 0.5) * 40]);
    const bolt = (pts: Pt[], w0: number): string => {
      const up: Pt[] = [];
      const dn: Pt[] = [];
      pts.forEach(([x, y], i) => {
        const h = w0 * (1 - (i / (pts.length - 1)) ** 1.6);
        up.push([x - 3, y - h]);
        dn.unshift([x + 3, y + h]);
      });
      return poly([...up, ...dn.slice(1)]);
    };
    const key = [bolt(nodes, 13)];
    for (const [at, sign] of [[2, -1], [4, 1], [5, -1]] as const) {
      const o = nodes[at] as Pt;
      const a1 = rad(sign * (32 + R() * 16));
      const a2 = rad(sign * (8 + R() * 14));
      const m: Pt = [o[0] + Math.cos(a1) * 26, o[1] + Math.sin(a1) * 26];
      key.push(bolt([o, m, [m[0] + Math.cos(a2) * 34, m[1] + Math.sin(a2) * 34]], 7));
    }
    return { key, how: 'wipe' };
  },
  spiral: () => {
    const mk = (turn: number): string => {
      const pts: Pt[] = [];
      for (let t = 0; t <= 19; t++) {
        const r = 5 + t * 2.25;
        const a = rad(turn + t * 45);
        pts.push([Math.cos(a) * r * 1.9, Math.sin(a) * r]);
      }
      return line(pts, (i) => 1.6 + i * 0.16);
    };
    return { key: [mk(0)], spot: [mk(180)], how: 'pop' };
  },
  drip: (seed) => {
    const R = rng(seed);
    const key = [poly([[-100, 0], [-62, -8], [58, -7], [100, -1], [60, 6], [-60, 7]])];
    const spot: string[] = [];
    for (let i = 0; i < 8; i++) {
      const x = -74 + i * 21 + (R() - 0.5) * 8;
      const w = 2.6 + R() * 2.4;
      const len = (9 + R() * 30) * (0.55 + 0.45 * Math.sin((Math.PI * (i + 0.5)) / 8));
      key.push(poly([[x - w, 2], [x + w, 2], [x + w, 5 + len], [x - w, 5 + len]]), dot(x, 5 + len, w * 1.25));
      if (i % 2 === 0) spot.push(dot(x + 1, 5 + len + 9 + R() * 8, 1.6 + R() * 1.6));
    }
    spot.push(poly([[-90, -13], [70, -12], [70, -10], [-90, -11]]));
    return { key, spot, how: 'wipe' };
  },
  rays: (seed) => {
    const R = rng(seed);
    const mk = (off: number, r0: number, long: number, short: number, w: number): string[] => {
      const out: string[] = [];
      for (let i = 0; i < 14; i++) {
        const a = rad(off + (i * 360) / 14 + (R() - 0.5) * 6);
        const r1 = i % 2 ? short : long;
        const c = Math.cos(a) * 1.95;
        const s = Math.sin(a);
        const nx = -Math.sin(a) * 1.95;
        const ny = Math.cos(a);
        out.push(poly([[c * r0 + nx * w * 0.35, s * r0 + ny * w * 0.35], [c * r1 + nx * w, s * r1 + ny * w], [c * r1 - nx * w, s * r1 - ny * w], [c * r0 - nx * w * 0.35, s * r0 - ny * w * 0.35]]));
      }
      return out;
    };
    return { key: [...mk(0, 13, 49, 33, 4.2), poly([[-20, 0], [0, -9], [20, 0], [0, 9]])], spot: mk(12.8, 9, 27, 40, 2), how: 'pop' };
  },
  ring: (seed) => {
    const R = rng(seed);
    const key: string[] = [poly([[-15, 0], [0, -7], [15, 0], [0, 7]])];
    const spot: string[] = [];
    for (const [r, w, n] of [[44, 6.5, 4], [30, 5, 3], [17, 4, 3]] as const) {
      const start = R() * 360;
      for (let i = 0; i < n; i++) {
        const a0 = start + (i * 360) / n + 9;
        const a1 = start + ((i + 1) * 360) / n - 9;
        (r === 30 ? spot : key).push(arc(0, 0, r - w / 2, r + w / 2, a0, a1, 2.05, 1));
      }
    }
    return { key, spot, how: 'pop' };
  },
  run: (seed) => {
    const R = rng(seed);
    let band = poly([[-100, 0], [-52, -11], [38, -13], [100, -2], [52, 8], [-42, 10]]);
    const spot: string[] = [];
    for (let i = 0; i < 5; i++) {
      const x = -58 + i * 27 + (R() - 0.5) * 8;
      const r = 2.6 + R() * 2.6;
      band += hole(x, -2 + (R() - 0.5) * 5, r);
      spot.push(dot(x + 1.5, -2 + 1.5, r * 0.55));
    }
    const key = [band];
    for (let i = 0; i < 6; i++) {
      const x = -66 + i * 25 + (R() - 0.5) * 10;
      const len = 10 + R() * 26;
      const w = 1.3 + R() * 1.2;
      key.push(poly([[x - w, 4], [x + w, 4], [x + w, 6 + len], [x - w, 6 + len]]), dot(x, 6 + len + 2, w * 2.1));
      if (i % 2) key.push(dot(x + 3, 6 + len + 12 + R() * 6, 1.4 + R()));
    }
    return { key, spot, how: 'wipe' };
  },
  bubbles: (seed) => {
    const R = rng(seed);
    const key: string[] = [];
    const spot: string[] = [];
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const x = -86 + t * 172 + (R() - 0.5) * 8;
      const y = (R() - 0.5) * 44;
      const r = 5 + 17 * Math.sin(Math.PI * t) * (0.55 + R() * 0.45);
      if (i % 3 === 1) key.push(dot(x, y, r) + hole(x, y, r * 0.58));
      else key.push(dot(x, y, r));
      if (i % 3 === 0) spot.push(dot(x + r * 0.34, y - r * 0.34, r * 0.3));
      if (i % 2) key.push(dot(x + (R() - 0.5) * 30, y + (R() > 0.5 ? 1 : -1) * (r + 6 + R() * 8), 1.6 + R() * 2));
    }
    return { key, over: spot, how: 'pop' };
  },
  needle: () => ({
    key: [poly([[-100, 0], [-16, -5.5], [100, 0], [-16, 5.5]]), ...[45, 135, 225, 315].map((a) => bar(26 + Math.cos(rad(a)) * 27, Math.sin(rad(a)) * 27, 26 + Math.cos(rad(a)) * 41, Math.sin(rad(a)) * 41, 2.4))],
    spot: [arc(26, 0, 13, 20, 20, 160), arc(26, 0, 13, 20, 200, 340)],
    how: 'thrust',
  }),
  arc: () => ({
    key: [crescent(-100, 100, 16, -26, 15)],
    spot: [crescent(-64, 92, -8, -40, 5), crescent(-88, 56, 32, 8, 4)],
    how: 'wipe',
  }),
  burst: (seed) => {
    const R = rng(seed);
    const key: string[] = [];
    for (let i = 0; i < 10; i++) {
      const a = rad(i * 36 + (R() - 0.5) * 10);
      const r0 = 21;
      const r1 = 36 + R() * 13;
      const c = Math.cos(a) * 1.9;
      const s = Math.sin(a);
      const nx = -Math.sin(a) * 1.9;
      const ny = Math.cos(a);
      key.push(poly([[c * r0 + nx * 2.4, s * r0 + ny * 2.4], [c * r1 + nx * 5.2, s * r1 + ny * 5.2], [c * r1 - nx * 5.2, s * r1 - ny * 5.2], [c * r0 - nx * 2.4, s * r0 - ny * 2.4]]));
    }
    const core: Pt[] = [];
    for (let i = 0; i < 7; i++) {
      const a = rad((i * 360) / 7 + R() * 20);
      const r = 10 + R() * 5;
      core.push([Math.cos(a) * r * 1.9, Math.sin(a) * r]);
    }
    key.push(poly(core));
    const spot = [poly(core.map(([x, y]) => [x * 1.35, y * 1.35] as Pt))];
    return { key, spot, how: 'pop' };
  },
};

const cutCache = new Map<string, Cut>();
export function cutFor(motif: Motif, seed = 1): Cut {
  const id = `${motif}:${seed}`;
  let c = cutCache.get(id);
  if (!c) {
    c = (CUTS[motif] ?? CUTS.arc)(seed);
    cutCache.set(id, c);
  }
  return c;
}

/** Ben-Day dots on a turned grid, as `M x y h.01` strokes (draw with a round cap). Calls back with each dot. */
export function dotGrid(halfW: number, halfH: number, pitch: number, angle: number, each: (x: number, y: number) => void): void {
  const c = Math.cos(rad(angle));
  const s = Math.sin(rad(angle));
  const reach = Math.ceil(Math.hypot(halfW, halfH) / pitch) + 1;
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const gx = i * pitch;
      const gy = j * pitch;
      const x = gx * c - gy * s;
      const y = gx * s + gy * c;
      if (Math.abs(x) <= halfW && Math.abs(y) <= halfH) each(x, y);
    }
  }
}
export const dotAt = (x: number, y: number): string => `M${f(x)} ${f(y)}h.01`;
