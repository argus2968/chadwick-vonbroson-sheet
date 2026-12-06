// Pure polyhedron definitions for the dice. No three.js, no DOM: this file also runs under node
// so the physics can be tuned and tested without a browser.

export type V3 = [number, number, number];
export type DieKind = 4 | 6 | 8 | 10 | 12 | 20;

export interface FaceDef {
  /** Vertex indices, counter-clockwise seen from outside. */
  indices: number[];
  /** Outward unit normal. */
  normal: V3;
  /** Centre of the largest circle that fits the face: where the numeral sits. */
  centre: V3;
  inradius: number;
  /** Canonical numeral axes in the face plane (used for every face except the one that lands up). */
  right: V3;
  up: V3;
}

export interface DieShape {
  kind: DieKind;
  vertices: V3[];
  faces: FaceDef[];
  /** Index of the parallel opposite face. Empty for the d4, which has none. */
  opposite: number[];
  /** Distance from the centre to a vertex. */
  radius: number;
  /** Height of the centre above the table when the die rests on a face. */
  restHeight: number;
}

// ---- small vector helpers -------------------------------------------------------------------

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Rotate v by the unit quaternion q = [x, y, z, w]. */
export function rotate(q: ArrayLike<number>, v: V3, qOffset = 0): V3 {
  const x = q[qOffset]!, y = q[qOffset + 1]!, z = q[qOffset + 2]!, w = q[qOffset + 3]!;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** Rotate v by the inverse of q. */
export function rotateInverse(q: ArrayLike<number>, v: V3, qOffset = 0): V3 {
  return rotate([-q[qOffset]!, -q[qOffset + 1]!, -q[qOffset + 2]!, q[qOffset + 3]!], v);
}

// ---- construction ---------------------------------------------------------------------------

const PHI = (1 + Math.sqrt(5)) / 2;

/** How large each die is drawn, as a multiple of the tray's base unit (centre to vertex). */
export const KIND_RADIUS: Record<DieKind, number> = { 4: 1.2, 6: 1.02, 8: 1.06, 10: 1.08, 12: 1.1, 20: 1.2 };

function orderFace(vertices: V3[], idx: number[], normal: V3): number[] {
  let c: V3 = [0, 0, 0];
  for (const i of idx) c = add(c, vertices[i]!);
  c = scale(c, 1 / idx.length);
  const e1 = normalize(sub(vertices[idx[0]!]!, c));
  const e2 = cross(normal, e1);
  return idx
    .map((i) => {
      const d = sub(vertices[i]!, c);
      return { i, a: Math.atan2(dot(d, e2), dot(d, e1)) };
    })
    .sort((p, q) => p.a - q.a)
    .map((p) => p.i);
}

function facesFromNormals(vertices: V3[], normals: V3[]): { indices: number[]; normal: V3 }[] {
  return normals.map((raw) => {
    const n = normalize(raw);
    let max = -Infinity;
    for (const v of vertices) max = Math.max(max, dot(v, n));
    const idx: number[] = [];
    vertices.forEach((v, i) => {
      if (dot(v, n) > max - 1e-6) idx.push(i);
    });
    return { indices: orderFace(vertices, idx, n), normal: n };
  });
}

/** Outward normals of every face of the convex hull of the vertices. */
function hullNormals(vertices: V3[]): V3[] {
  const out: V3[] = [];
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const raw = cross(sub(vertices[j]!, vertices[i]!), sub(vertices[k]!, vertices[i]!));
        if (len(raw) < 1e-9) continue;
        let normal = normalize(raw);
        const d = dot(normal, vertices[i]!);
        let above = false;
        let below = false;
        for (const v of vertices) {
          const s = dot(normal, v) - d;
          if (s > 1e-7) above = true;
          else if (s < -1e-7) below = true;
        }
        if (above && below) continue;
        if (above) normal = scale(normal, -1);
        if (!out.some((o) => dot(o, normal) > 0.99999)) out.push(normal);
      }
    }
  }
  return out;
}

function distToEdge(p: V3, a: V3, b: V3, normal: V3): number {
  // signed distance from p to the line a-b inside the face plane, positive towards the inside
  const inward = normalize(cross(normal, sub(b, a)));
  return dot(sub(p, a), inward);
}

/** Centre and radius of the largest inscribed circle of a convex planar polygon. */
function incircle(pts: V3[], normal: V3): { centre: V3; inradius: number } {
  const minDist = (p: V3) => {
    let m = Infinity;
    for (let i = 0; i < pts.length; i++) m = Math.min(m, distToEdge(p, pts[i]!, pts[(i + 1) % pts.length]!, normal));
    return m;
  };
  let centre: V3 = [0, 0, 0];
  for (const p of pts) centre = add(centre, p);
  centre = scale(centre, 1 / pts.length);
  // hill-climb inside the face plane; the function is concave so this converges
  const e1 = normalize(sub(pts[0]!, centre));
  const e2 = cross(normal, e1);
  let step = len(sub(pts[0]!, centre)) * 0.25;
  let best = minDist(centre);
  for (let iter = 0; iter < 60; iter++) {
    let moved = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const cand = add(centre, add(scale(e1, dx * step), scale(e2, dy * step)));
      const d = minDist(cand);
      if (d > best + 1e-9) {
        best = d;
        centre = cand;
        moved = true;
      }
    }
    if (!moved) step *= 0.5;
  }
  return { centre, inradius: best };
}

function finish(kind: DieKind, unitVertices: V3[], rawFaces: { indices: number[]; normal: V3 }[], upTowardsEdge: boolean): DieShape {
  const r = KIND_RADIUS[kind];
  let maxLen = 0;
  for (const v of unitVertices) maxLen = Math.max(maxLen, len(v));
  const vertices = unitVertices.map((v) => scale(v, r / maxLen));
  const faces: FaceDef[] = rawFaces.map(({ indices, normal }) => {
    const pts = indices.map((i) => vertices[i]!);
    const { centre, inradius } = incircle(pts, normal);
    const target = upTowardsEdge ? scale(add(pts[0]!, pts[1]!), 0.5) : pts[0]!;
    const up = normalize(sub(target, centre));
    const right = cross(up, normal);
    return { indices, normal, centre, inradius, right, up };
  });
  const opposite = faces.map((f, i) => {
    const j = faces.findIndex((g) => dot(f.normal, g.normal) < -0.999);
    return j === -1 ? i : j;
  });
  return {
    kind,
    vertices,
    faces,
    opposite: kind === 4 ? [] : opposite,
    radius: r,
    restHeight: dot(faces[0]!.centre, faces[0]!.normal),
  };
}

function buildD4(): DieShape {
  const v: V3[] = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];
  // face i is the one opposite vertex i
  return finish(4, v, facesFromNormals(v, v.map((p) => scale(p, -1))), false);
}

function buildD6(): DieShape {
  const v: V3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
  return finish(6, v, facesFromNormals(v, hullNormals(v)), true);
}

function buildD8(): DieShape {
  const v: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  return finish(8, v, facesFromNormals(v, hullNormals(v)), false);
}

function icosaVertices(): V3[] {
  const v: V3[] = [];
  for (const a of [-1, 1]) for (const b of [-PHI, PHI]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
  return v;
}

function dodecaVertices(): V3[] {
  const v: V3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
  const i = 1 / PHI;
  for (const a of [-i, i]) for (const b of [-PHI, PHI]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
  return v;
}

function buildD12(): DieShape {
  const v = dodecaVertices();
  return finish(12, v, facesFromNormals(v, hullNormals(v)), false);
}

function buildD20(): DieShape {
  const v = icosaVertices();
  return finish(20, v, facesFromNormals(v, hullNormals(v)), false);
}

/** Pentagonal trapezohedron. Ten kite faces; opposite faces are parallel. */
function buildD10(): DieShape {
  const apex = 1;
  const cos36 = Math.cos(Math.PI / 5);
  // the kites are planar only for this ratio of ring offset to apex height
  const c = (apex * (1 - cos36)) / (1 + cos36);
  const v: V3[] = [[0, apex, 0], [0, -apex, 0]];
  for (let k = 0; k < 10; k++) {
    const a = (k * Math.PI) / 5;
    v.push([Math.cos(a), k % 2 === 0 ? c : -c, Math.sin(a)]);
  }
  const ring = (k: number) => 2 + (((k % 10) + 10) % 10);
  const faces: { indices: number[]; normal: V3 }[] = [];
  for (let k = 0; k < 10; k++) {
    const top = k % 2 === 0;
    const idx = [top ? 0 : 1, ring(k), ring(k + 1), ring(k + 2)];
    const p = idx.map((i) => v[i]!);
    let n = normalize(cross(sub(p[1]!, p[0]!), sub(p[2]!, p[0]!)));
    let centroid: V3 = [0, 0, 0];
    for (const q of p) centroid = add(centroid, q);
    if (dot(n, centroid) < 0) n = scale(n, -1);
    const ordered = orderFace(v, idx, n);
    // keep the pole first so the canonical numeral points at it
    while (ordered[0] !== idx[0]) ordered.push(ordered.shift()!);
    faces.push({ indices: ordered, normal: n });
  }
  return finish(10, v, faces, false);
}

const cache = new Map<DieKind, DieShape>();

export function dieShape(kind: DieKind): DieShape {
  let s = cache.get(kind);
  if (!s) {
    s = kind === 4 ? buildD4() : kind === 6 ? buildD6() : kind === 8 ? buildD8() : kind === 10 ? buildD10() : kind === 12 ? buildD12() : buildD20();
    cache.set(kind, s);
  }
  return s;
}

/**
 * Which face points up for a die with orientation q (the d4 has no top face: it reports the
 * vertex that points up). `flat` is how close that face/vertex is to exactly up, 1 = exact.
 */
export function landedIndex(shape: DieShape, q: ArrayLike<number>, qOffset = 0): { index: number; flat: number } {
  if (shape.kind === 4) {
    // resting face = most downward normal; the up vertex is the one that face is opposite to
    let best = 0;
    let min = Infinity;
    shape.faces.forEach((f, i) => {
      const y = rotate(q, f.normal, qOffset)[1];
      if (y < min) {
        min = y;
        best = i;
      }
    });
    return { index: best, flat: -min };
  }
  let best = 0;
  let max = -Infinity;
  shape.faces.forEach((f, i) => {
    const y = rotate(q, f.normal, qOffset)[1];
    if (y > max) {
      max = y;
      best = i;
    }
  });
  return { index: best, flat: max };
}
