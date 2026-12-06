/**
 * The drawn marks. One 48 x 48 grid and one construction logic for all of them:
 *   - solid masses first, a 6-unit stroke where a line is needed, counters of 4 units or more;
 *   - corners are cut at 45 degrees, never rounded; the only curves are true circles and arcs;
 *   - angles come from one set: 0, 45, 90 (and 60 for the hexagon of a die and of ice);
 *   - every path is filled with the even-odd rule, so a shape drawn inside another is knocked out
 *     of it; separate paths print over each other.
 * Each family has its own silhouette logic:
 *   action kinds are pure shapes; damage types are forces; schools are sigils; conditions are
 *   stamps (a cut block with the sign knocked out of it); movement is an arrow and the thing it
 *   crosses; roll pools are dice and which way they keep.
 * A mark can carry a second plate (`spot`) that prints under the key plate, out of register.
 */
export interface Glyph {
  /** Key plate. */
  key: string[];
  /** Spot plate. When absent the key plate's own shapes are printed again in the spot ink. */
  spot?: string[];
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Closed polygon from x,y pairs. */
export const P = (...p: number[]): string => {
  let s = '';
  for (let i = 0; i + 1 < p.length; i += 2) s += `${i ? 'L' : 'M'}${n(p[i] ?? 0)} ${n(p[i + 1] ?? 0)}`;
  return `${s}Z`;
};
/** Circle. */
export const C = (cx: number, cy: number, r: number): string => `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
/** Rectangle. */
export const R = (x: number, y: number, w: number, h: number): string => P(x, y, x + w, y, x + w, y + h, x, y + h);
/** Rectangle with all four corners cut by `c`. */
export const RC = (x: number, y: number, w: number, h: number, c: number): string =>
  P(x + c, y, x + w - c, y, x + w, y + c, x + w, y + h - c, x + w - c, y + h, x + c, y + h, x, y + h - c, x, y + c);
const turn = (pts: ReadonlyArray<readonly [number, number]>, cx: number, cy: number, deg: number): string => {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  const out: number[] = [];
  for (const [x, y] of pts) out.push(cx + x * c - y * s, cy + x * s + y * c);
  return P(...out);
};
/** Bar of length `len` and width `w`, centred and turned. */
export const B = (cx: number, cy: number, len: number, w: number, deg: number): string =>
  turn([[-len / 2, -w / 2], [len / 2, -w / 2], [len / 2, w / 2], [-len / 2, w / 2]], cx, cy, deg);
/** Bar with both ends cut to a point. */
export const SHARD = (cx: number, cy: number, len: number, w: number, deg: number): string =>
  turn([[-len / 2, 0], [-len / 2 + w, -w / 2], [len / 2 - w, -w / 2], [len / 2, 0], [len / 2 - w, w / 2], [-len / 2 + w, w / 2]], cx, cy, deg);
/** Star with `k` points. */
export const S = (cx: number, cy: number, ro: number, ri: number, k: number, rot = -90): string => {
  const pts: number[] = [];
  for (let i = 0; i < k * 2; i++) {
    const a = rad(rot + (i * 180) / k);
    const q = i % 2 ? ri : ro;
    pts.push(cx + q * Math.cos(a), cy + q * Math.sin(a));
  }
  return P(...pts);
};
/** Regular polygon. */
export const N = (cx: number, cy: number, r: number, k: number, rot = -90): string => {
  const pts: number[] = [];
  for (let i = 0; i < k; i++) {
    const a = rad(rot + (i * 360) / k);
    pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return P(...pts);
};
/** A cross as one outline (no overlap, so it knocks out cleanly). `deg` 45 makes an X. */
export const CROSS = (cx: number, cy: number, len: number, w: number, deg = 0): string => {
  const a = len / 2;
  const b = w / 2;
  return turn([[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]], cx, cy, deg);
};
/** Thick arc with flat ends, from angle a0 to a1 (degrees, clockwise on screen). */
export const ARC = (cx: number, cy: number, r1: number, r2: number, a0: number, a1: number): string => {
  const p = (r: number, a: number) => `${n(cx + r * Math.cos(rad(a)))} ${n(cy + r * Math.sin(rad(a)))}`;
  const big = a1 - a0 > 180 ? 1 : 0;
  return `M${p(r2, a0)}A${n(r2)} ${n(r2)} 0 ${big} 1 ${p(r2, a1)}L${p(r1, a1)}A${n(r1)} ${n(r1)} 0 ${big} 0 ${p(r1, a0)}Z`;
};
/** Thick open line through x,y pairs: flat ends, mitred joins, one outline. */
export const L = (pts: number[], w: number): string => {
  const p: Array<[number, number]> = [];
  for (let i = 0; i + 1 < pts.length; i += 2) p.push([pts[i] ?? 0, pts[i + 1] ?? 0]);
  const h = w / 2;
  const left: number[] = [];
  const right: number[] = [];
  const dir = (a: [number, number], b: [number, number]): [number, number] => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const m = Math.hypot(dx, dy) || 1;
    return [dx / m, dy / m];
  };
  for (let i = 0; i < p.length; i++) {
    const here = p[i] as [number, number];
    const din = i > 0 ? dir(p[i - 1] as [number, number], here) : dir(here, p[i + 1] as [number, number]);
    const dout = i < p.length - 1 ? dir(here, p[i + 1] as [number, number]) : din;
    const nin: [number, number] = [-din[1], din[0]];
    const nout: [number, number] = [-dout[1], dout[0]];
    let mx = nin[0] + nout[0];
    let my = nin[1] + nout[1];
    const mm = Math.hypot(mx, my) || 1;
    mx /= mm;
    my /= mm;
    const k = h / Math.max(0.25, mx * nin[0] + my * nin[1]);
    left.push(here[0] + mx * k, here[1] + my * k);
    right.unshift(here[0] - mx * k, here[1] - my * k);
  }
  return P(...left, ...right);
};
/** A wedge ray from radius r0 (half-width h0) to r1 (half-width h1), at angle a. */
export const RAY = (cx: number, cy: number, a: number, r0: number, r1: number, h0: number, h1: number): string =>
  turn([[r0, -h0], [r1, -h1], [r1, h1], [r0, h0]], cx, cy, a);
/** A k-armed asterisk as one outline; arms of half-width h end in a point. */
export const ASTERISK = (cx: number, cy: number, r: number, h: number, taper: number, k: number, rot = -90): string => {
  const pts: number[] = [];
  const notch = h / Math.sin(Math.PI / k);
  for (let i = 0; i < k; i++) {
    const a = rad(rot + (i * 360) / k);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const b = a - Math.PI / k;
    pts.push(cx + notch * Math.cos(b), cy + notch * Math.sin(b));
    pts.push(cx + (r - taper) * c + h * s, cy + (r - taper) * s - h * c);
    pts.push(cx + r * c, cy + r * s);
    pts.push(cx + (r - taper) * c - h * s, cy + (r - taper) * s + h * c);
  }
  return P(...pts);
};
/** Block arrow: `deg` 0 points right. Tip at +len/2. */
export const ARROW = (cx: number, cy: number, len: number, head: number, headW: number, stemW: number, deg: number): string => {
  const a = len / 2;
  return turn([[-a, -stemW / 2], [a - head, -stemW / 2], [a - head, -headW / 2], [a, 0], [a - head, headW / 2], [a - head, stemW / 2], [-a, stemW / 2]], cx, cy, deg);
};
const hex = (cx: number, cy: number, r: number) => N(cx, cy, r, 6, -90);

/** The stamp block every condition is knocked out of. */
export const BLOCK = RC(2, 2, 44, 44, 6);
const stamp = (...holes: string[]) => BLOCK + holes.join('');
/** The tile a mark is knocked out of (tone "knockout"). */
export const TILE = RC(0.5, 0.5, 47, 47, 7);

const pawn = (x: number, top: number, k = 1) => [C(x, top + 5.6 * k, 5.6 * k), P(x - 8.5 * k, top + 32 * k, x - 4 * k, top + 13 * k, x + 4 * k, top + 13 * k, x + 8.5 * k, top + 32 * k)];
const LENS = P(1.5, 24, 14, 9, 34, 9, 46.5, 24, 34, 39, 14, 39);

type Table = Record<string, Glyph>;

const action: Table = {
  action: { key: [C(24, 24, 21.5)] },
  bonus: { key: [P(24, 2.5, 46.5, 43.5, 1.5, 43.5)] },
  reaction: { key: [P(24, 1, 47, 24, 24, 47, 1, 24)] },
  free: { key: [P(11, 17, 47, 17, 37, 31, 1, 31)] },
};

const pool: Table = {
  d20: { key: [hex(24, 24, 23) + P(24, 10.5, 35.7, 30.75, 12.3, 30.75)], spot: [P(24, 10.5, 35.7, 30.75, 12.3, 30.75)] },
  advantage: { key: [hex(13, 32.5, 12.4), hex(35, 32.5, 12.4), P(24, 1.5, 37, 14.5, 11, 14.5)], spot: [P(24, 1.5, 37, 14.5, 11, 14.5)] },
  'elven-accuracy': {
    key: [hex(8.6, 36.5, 8.5), hex(24, 36.5, 8.5), hex(39.4, 36.5, 8.5), P(24, 1, 36, 11.5, 12, 11.5), P(24, 12.5, 36, 23, 12, 23)],
    spot: [P(24, 1, 36, 11.5, 12, 11.5), P(24, 12.5, 36, 23, 12, 23)],
  },
  disadvantage: { key: [hex(13, 15.5, 12.4), hex(35, 15.5, 12.4), P(24, 46.5, 37, 33.5, 11, 33.5)], spot: [P(24, 46.5, 37, 33.5, 11, 33.5)] },
};

const valence: Table = {
  better: { key: [P(24, 2, 46, 25, 33.5, 25, 33.5, 46, 14.5, 46, 14.5, 25, 2, 25)] },
  worse: { key: [P(24, 46, 46, 23, 33.5, 23, 33.5, 2, 14.5, 2, 14.5, 23, 2, 23)] },
};

const FLAME_IN = P(24, 26, 31.5, 36, 29, 42.5, 19, 42.5, 16.5, 36);
const damage: Table = {
  acid: {
    key: ['M24 2L37.5 23A15 15 0 1 1 10.5 23Z' + C(19, 30, 4.6) + C(29.5, 35.5, 2.9), C(41.5, 8.5, 4)],
    spot: [C(19, 30, 4.6), C(29.5, 35.5, 2.9), C(41.5, 8.5, 4)],
  },
  bludgeoning: { key: [B(17, 17, 31, 16, -45), B(31.5, 31.5, 34, 6.5, 45)], spot: [B(17, 17, 31, 16, -45)] },
  cold: { key: [ASTERISK(24, 24, 23.5, 3.6, 5, 6, -90) + hex(24, 24, 4.4)], spot: [hex(24, 24, 9)] },
  fire: {
    key: [P(26, 1, 35, 13, 32, 13.5, 42, 27, 42, 34, 36, 43, 27, 47, 21, 47, 12, 43, 6, 34, 6, 27, 13, 15, 17, 22, 20, 10) + FLAME_IN],
    spot: [P(24, 23, 34, 36, 30.5, 45, 17.5, 45, 14, 36)],
  },
  force: {
    key: [ARC(24, 24, 13.5, 22, -32, 32), ARC(24, 24, 13.5, 22, 58, 122), ARC(24, 24, 13.5, 22, 148, 212), ARC(24, 24, 13.5, 22, 238, 302), N(24, 24, 8.6, 4, -90)],
    spot: [N(24, 24, 11.5, 4, -90)],
  },
  lightning: { key: [P(30.5, 1, 7, 27, 20, 27, 15, 47, 41, 19, 27.5, 19)] },
  necrotic: {
    key: [C(24, 17, 15.2) + C(28.6, 13.4, 6.8), P(11.5, 23, 17.5, 23, 17.5, 37, 14.5, 41, 11.5, 37), P(21, 28, 27, 28, 27, 43, 24, 47, 21, 43), P(30.5, 23, 36.5, 23, 36.5, 33, 33.5, 37, 30.5, 33)],
    spot: [C(28.6, 13.4, 8.2)],
  },
  piercing: {
    key: [P(47, 1, 31.5, 23.5, 1, 47, 24.5, 16.5), B(10.2, 22.2, 12, 5.5, 45), B(25.8, 37.8, 12, 5.5, 45)],
    spot: [B(10.2, 22.2, 12, 5.5, 45), B(25.8, 37.8, 12, 5.5, 45)],
  },
  poison: {
    key: [P(3, 3, 45, 3, 45, 10, 42.5, 10, 34.5, 37, 26.5, 10, 21.5, 10, 13.5, 37, 5.5, 10, 3, 10), C(24, 42, 4.2)],
    spot: [C(24, 42, 5.6)],
  },
  psychic: { key: [L([18, 27.5, 18, 19, 29.5, 19, 29.5, 37.5, 7, 37.5, 7, 7, 41, 7, 41, 46], 6.2)] },
  radiant: {
    key: [C(24, 24, 7.6), ...Array.from({ length: 8 }, (_, i) => RAY(24, 24, i * 45, 11.6, 23.6, 1.7, 4.9))],
    spot: [C(24, 24, 10.4)],
  },
  slashing: {
    key: [P(2, 46, 5.6, 22, 19, 2, 14.4, 27), P(15, 46, 18.6, 22, 32, 2, 27.4, 27), P(28, 46, 31.6, 22, 45, 2, 40.4, 27)],
  },
  thunder: {
    key: [L([3, 20.5, 13.5, 7.5, 24, 20.5, 34.5, 7.5, 45, 20.5], 6.6), L([3, 41.5, 13.5, 28.5, 24, 41.5, 34.5, 28.5, 45, 41.5], 6.6)],
    spot: [L([3, 41.5, 13.5, 28.5, 24, 41.5, 34.5, 28.5, 45, 41.5], 6.6)],
  },
};

const SHIELD = (cx: number, cy: number, k: number) => P(cx - 19 * k, cy - 18 * k, cx + 19 * k, cy - 18 * k, cx + 19 * k, cy + 4 * k, cx, cy + 25 * k, cx - 19 * k, cy + 4 * k);
const school: Table = {
  abjuration: { key: [SHIELD(24, 21, 1) + SHIELD(24, 21, 0.6) + SHIELD(24, 21, 0.28)], spot: [SHIELD(24, 21, 0.6)] },
  conjuration: { key: [C(19.5, 28.5, 17.5) + C(19.5, 28.5, 10.2), C(39.2, 8.8, 7.3)], spot: [C(39.2, 8.8, 7.3), C(19.5, 28.5, 10.2)] },
  divination: { key: [LENS + C(24, 24, 9.8) + C(24, 24, 4.4)], spot: [C(24, 24, 9.8)] },
  enchantment: { key: [C(16, 24, 14.5) + C(16, 24, 8.2) + C(32, 24, 14.5) + C(32, 24, 8.2)], spot: [C(32, 24, 14.5) + C(32, 24, 8.2)] },
  evocation: { key: [S(24, 24, 23.5, 10.4, 8, -90)], spot: [S(24, 24, 23.5, 10.4, 8, -67.5)] },
  illusion: { key: [R(2, 2, 29, 29) + R(17, 17, 29, 29)], spot: [R(17, 17, 29, 29)] },
  necromancy: {
    key: [
      P(13, 3, 35, 3, 43.5, 11.5, 43.5, 26, 35.5, 33.5, 35.5, 45.5, 12.5, 45.5, 12.5, 33.5, 4.5, 26, 4.5, 11.5) +
        N(16.2, 20.5, 5.6, 4, -90) +
        N(31.8, 20.5, 5.6, 4, -90) +
        P(24, 26.5, 26.6, 31.5, 21.4, 31.5) +
        R(18.2, 37.5, 3.2, 8) +
        R(26.6, 37.5, 3.2, 8),
    ],
    spot: [N(16.2, 20.5, 5.6, 4, -90), N(31.8, 20.5, 5.6, 4, -90)],
  },
  transmutation: { key: [P(2.5, 2.5, 46, 2.5, 2.5, 46), 'M40.9 16.1A17.5 17.5 0 0 1 16.1 40.9Z'], spot: ['M40.9 16.1A17.5 17.5 0 0 1 16.1 40.9Z'] },
};

const condition: Table = {
  blinded: { key: [stamp(P(5.5, 24, 15.5, 11.5, 32.5, 11.5, 42.5, 24, 32.5, 36.5, 15.5, 36.5), C(24, 24, 6.2), B(24, 24, 45, 5.4, -45))] },
  charmed: { key: [stamp(P(24, 39.5, 7.5, 23, 7.5, 15, 13, 9.5, 19, 9.5, 24, 14.5, 29, 9.5, 35, 9.5, 40.5, 15, 40.5, 23))] },
  deafened: { key: [stamp(P(7.5, 18.5, 14.5, 18.5, 24, 9, 24, 39, 14.5, 29.5, 7.5, 29.5), CROSS(34.2, 24, 15, 4.6, 45))] },
  frightened: { key: [stamp(P(19, 7.5, 29, 7.5, 27.2, 29, 20.8, 29), C(24, 36.6, 4.4))] },
  grappled: {
    key: [stamp(P(7.5, 9, 19, 9, 19, 15, 13.5, 15, 13.5, 33, 19, 33, 19, 39, 7.5, 39), P(40.5, 9, 29, 9, 29, 15, 34.5, 15, 34.5, 33, 29, 33, 29, 39, 40.5, 39), C(24, 24, 5.6))],
  },
  incapacitated: { key: [stamp(C(24, 24, 16.5), R(11, 20.4, 26, 7.2))] },
  invisible: { key: [stamp(...Array.from({ length: 6 }, (_, i) => ARC(24, 24, 9.5, 17, i * 60 + 9, i * 60 + 51)))] },
  paralyzed: { key: [stamp(P(29.5, 5.5, 11.5, 27, 22, 27, 18, 42.5, 36.5, 21, 26, 21))] },
  petrified: { key: [stamp(N(24, 24, 17.5, 6, 0), L([26.5, 12, 20.5, 20, 27.5, 25.5, 22, 36], 4.2))] },
  poisoned: { key: [stamp('M24 6.5L34 23.5A11.5 11.5 0 1 1 14 23.5Z', CROSS(24, 29.2, 12.5, 3.8, 45))] },
  prone: { key: [stamp(C(13, 24.5, 5.6), R(21, 20, 19.5, 9), R(7.5, 34.5, 33, 4.6))] },
  restrained: { key: [stamp(RC(5.5, 14, 21.5, 20, 6), RC(11, 19.5, 10.5, 9, 2), RC(21, 14, 21.5, 20, 6), RC(26.5, 19.5, 10.5, 9, 2))] },
  stunned: { key: [stamp(S(15, 16, 9, 3.1, 4, -90), S(34.5, 13.5, 6.2, 2.2, 4, -90), S(27.5, 32.5, 10.5, 3.6, 4, -90))] },
  surprised: { key: [stamp(S(24, 24, 17.5, 10.6, 10, -90), C(24, 24, 4.2))] },
  unconscious: { key: [stamp(P(11.5, 9.5, 36.5, 9.5, 36.5, 15.5, 22, 32.5, 36.5, 32.5, 36.5, 38.5, 11.5, 38.5, 11.5, 32.5, 26, 15.5, 11.5, 15.5))] },
  exhaustion: { key: [stamp(P(11.5, 8, 36.5, 8, 36.5, 13, 27.6, 24, 36.5, 35, 36.5, 40, 11.5, 40, 11.5, 35, 20.4, 24, 11.5, 13), P(24, 28.5, 31.5, 37, 16.5, 37))] },
};

const movement: Table = {
  walk: { key: [ARROW(24, 20, 43, 19, 33, 13.5, 0), R(2.5, 40.5, 43, 5.5)], spot: [R(2.5, 40.5, 43, 5.5)] },
  fly: { key: [P(46, 2, 46, 27, 21, 2), B(21, 27, 35, 9.5, -45), B(7.5, 20.5, 13, 4.6, -45), B(27.5, 40.5, 13, 4.6, -45)], spot: [B(7.5, 20.5, 13, 4.6, -45), B(27.5, 40.5, 13, 4.6, -45)] },
  hover: { key: [ARROW(24, 16.5, 30, 18, 37, 14, -90), R(2.5, 39.5, 11.5, 5.5), R(18.25, 39.5, 11.5, 5.5), R(34, 39.5, 11.5, 5.5)], spot: [R(2.5, 39.5, 11.5, 5.5), R(18.25, 39.5, 11.5, 5.5), R(34, 39.5, 11.5, 5.5)] },
  swim: { key: [ARROW(24, 15.5, 43, 18, 27, 12, 0), L([2.5, 42, 10, 35, 17, 42, 24, 35, 31, 42, 38, 35, 45.5, 42], 5.2)], spot: [L([2.5, 42, 10, 35, 17, 42, 24, 35, 31, 42, 38, 35, 45.5, 42], 5.2)] },
  climb: { key: [R(2.5, 2.5, 7.5, 43), ARROW(29.5, 24, 44, 18, 32, 12.5, -90)], spot: [R(2.5, 2.5, 7.5, 43)] },
  burrow: { key: [R(1.5, 2.5, 12, 6.5), R(34.5, 2.5, 12, 6.5), ARROW(24, 24.5, 44, 20, 39, 14, 90)], spot: [R(1.5, 2.5, 12, 6.5), R(34.5, 2.5, 12, 6.5)] },
};

const delivery: Table = {
  melee: { key: [P(39, 1.5, 46.5, 1.5, 46.5, 9, 22, 33.5, 14.5, 26), B(15.5, 32.5, 25, 6, 45), B(8, 40, 13, 6.5, -45)], spot: [B(15.5, 32.5, 25, 6, 45)] },
  ranged: { key: [ARROW(27, 24, 40, 15, 25, 6, 0), P(1.5, 12.5, 9, 12.5, 15, 21, 7.5, 21), P(1.5, 35.5, 9, 35.5, 15, 27, 7.5, 27)], spot: [P(1.5, 12.5, 9, 12.5, 15, 21, 7.5, 21), P(1.5, 35.5, 9, 35.5, 15, 27, 7.5, 27)] },
  thrown: { key: [ARC(40, 46, 26.5, 33, 180, 262), P(31, 2, 47, 13.5, 29.5, 22)], spot: [P(31, 2, 47, 13.5, 29.5, 22)] },
  spell: { key: [S(24, 24, 14.5, 4.8, 4, -90), ...Array.from({ length: 4 }, (_, i) => ARC(24, 24, 17.5, 23, i * 90 + 23, i * 90 + 67))], spot: [S(24, 24, 14.5, 4.8, 4, -90)] },
};

const CHEV_UP = (y: number) => P(24, y, 46, y + 21, 35, y + 21, 24, y + 10.5, 13, y + 21, 2, y + 21);
const CHEV_DN = (y: number) => P(24, y, 46, y - 21, 35, y - 21, 24, y - 10.5, 13, y - 21, 2, y - 21);
const situation: Table = {
  unseen: { key: [P(1.5, 16, 14, 30, 34, 30, 46.5, 16, 46.5, 23, 35.5, 36, 12.5, 36, 1.5, 23), B(9, 40.5, 9, 4.6, 120), B(24, 41.8, 8.4, 4.6, 90), B(39, 40.5, 9, 4.6, 60)] },
  aim: { key: [C(24, 24, 17) + C(24, 24, 11), R(21.5, 0.5, 5, 12), R(21.5, 35.5, 5, 12), R(0.5, 21.5, 12, 5), R(35.5, 21.5, 12, 5), C(24, 24, 4)], spot: [C(24, 24, 4)] },
  dodge: { key: [P(19, 5, 3, 24, 19, 43, 28, 43, 12, 24, 28, 5), P(36, 5, 20, 24, 36, 43, 45, 43, 29, 24, 45, 5)], spot: [P(36, 5, 20, 24, 36, 43, 45, 43, 29, 24, 45, 5)] },
  obscured: { key: [C(24, 24, 21.5) + R(6.5, 12.2, 35, 4.8) + R(3, 21.6, 42, 4.8) + R(6.5, 31, 35, 4.8)] },
  'darkness-near': { key: [C(24, 24, 21.5) + C(24, 24, 7.5)], spot: [C(24, 24, 7.5)] },
  'darkness-far': { key: [C(24, 24, 21.5) + C(24, 24, 15.5), C(24, 24, 9.5)], spot: [C(24, 24, 9.5)] },
  mounted: { key: ['M5.5 44V22.5a18.5 18.5 0 0 1 37 0V44H31V22.5a7 7 0 0 0-14 0V44Z'] },
  squeeze: { key: [R(1.5, 3, 8, 42), R(38.5, 3, 8, 42), P(24, 8, 34.5, 24, 24, 40, 13.5, 24)], spot: [P(24, 8, 34.5, 24, 24, 40, 13.5, 24)] },
  silence: { key: [RC(3, 3, 42, 42, 6) + CROSS(24, 24, 28, 6, 45)] },
  underwater: { key: [L([2.5, 19.5, 10, 11.5, 17, 19.5, 24, 11.5, 31, 19.5, 38, 11.5, 45.5, 19.5], 6), L([2.5, 37.5, 10, 29.5, 17, 37.5, 24, 29.5, 31, 37.5, 38, 29.5, 45.5, 37.5], 6)], spot: [L([2.5, 37.5, 10, 29.5, 17, 37.5, 24, 29.5, 31, 37.5, 38, 29.5, 45.5, 37.5], 6)] },
  freedom: { key: [ARC(22, 26, 12.5, 19.5, -20, 250), P(39, 1.5, 46.5, 9, 39, 16.5, 31.5, 9)], spot: [P(39, 1.5, 46.5, 9, 39, 16.5, 31.5, 9)] },
  target: { key: [C(24, 24, 15) + C(24, 24, 9.4), C(24, 24, 4.6), P(1.5, 1.5, 14, 1.5, 1.5, 14), P(46.5, 1.5, 34, 1.5, 46.5, 14), P(1.5, 46.5, 14, 46.5, 1.5, 34), P(46.5, 46.5, 34, 46.5, 46.5, 34)], spot: [C(24, 24, 4.6)] },
  'prone-far': { key: [C(9.5, 25, 6), R(18.5, 20, 27, 10), R(2, 37.5, 10.5, 5), R(18.75, 37.5, 10.5, 5), R(35.5, 37.5, 10.5, 5)], spot: [R(2, 37.5, 10.5, 5), R(18.75, 37.5, 10.5, 5), R(35.5, 37.5, 10.5, 5)] },
  ally: { key: [...pawn(12.5, 4, 1.2), ...pawn(35.5, 4, 1.2)], spot: pawn(35.5, 4, 1.2) },
  crowd: { key: [...pawn(9, 15.5, 0.78), ...pawn(24, 4.5, 0.78), ...pawn(39, 15.5, 0.78)], spot: pawn(24, 4.5, 0.78) },
  'long-range': { key: [ARROW(33.5, 24, 25, 14, 27, 9, 0), R(1.5, 19.5, 6.5, 9), R(11, 19.5, 6.5, 9)], spot: [R(1.5, 19.5, 6.5, 9), R(11, 19.5, 6.5, 9)] },
  inspiration: { key: [S(21, 27, 20.5, 6.4, 4, -90), S(39, 9, 8, 2.7, 4, -90)], spot: [S(39, 9, 8, 2.7, 4, -90)] },
  cover: { key: [R(3, 5.5, 42, 10), R(3, 19, 18.5, 10), R(26.5, 19, 18.5, 10), R(3, 32.5, 42, 10)], spot: [R(3, 19, 18.5, 10), R(26.5, 19, 18.5, 10)] },
  concentration: { key: [C(24, 24, 22) + C(24, 24, 15.6), C(24, 24, 9)], spot: [C(24, 24, 9)] },
  advantage: { key: [CHEV_UP(2.5), CHEV_UP(24.5)], spot: [CHEV_UP(24.5)] },
  disadvantage: { key: [CHEV_DN(45.5), CHEV_DN(23.5)], spot: [CHEV_DN(23.5)] },
  once: { key: ['M2.5 28A21.5 21.5 0 0 1 45.5 28Z', R(2.5, 34, 43, 8.5)], spot: [R(2.5, 34, 43, 8.5)] },
};

export const GLYPHS: Record<string, Table> = { action, pool, valence, damage, school, condition, movement, delivery, situation };

/** Printed for a tag nobody drew: a broken ring. */
export const UNKNOWN: Glyph = { key: [ARC(24, 24, 14.5, 21.5, 20, 160), ARC(24, 24, 14.5, 21.5, 200, 340)] };
