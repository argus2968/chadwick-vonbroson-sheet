// The throw, simulated ahead of time with fixed-step physics (cannon-es is deterministic for the
// same steps). The recording is what the tray plays back; `landed` says which face each die ended
// on, so the numerals can be assigned before the first frame is shown. No three.js, no DOM.

import { Body, Box, ContactMaterial, ConvexPolyhedron, GSSolver, Material, Plane, Vec3, World } from 'cannon-es';
import { KIND_RADIUS, dieShape, landedIndex, rotate, type DieKind, type V3 } from './shapes.ts';

export interface SimResult {
  /** Seconds per recorded frame. */
  dt: number;
  frames: number;
  /** frames x dice x 3 */
  pos: Float32Array;
  /** frames x dice x 4 (x, y, z, w) */
  quat: Float32Array;
  /** Face index that ended up (d4: the vertex index that points up). */
  landed: number[];
  /** Every die flat on the table, inside the tray, not stacked. */
  clean: boolean;
  settleTime: number;
  attempts: number;
  /** Why the result is not clean (empty when it is). */
  faults: string[];
}

export const TUNING = {
  dt: 1 / 120,
  gravity: 118,
  maxTime: 2.3,
  floorFriction: 0.42,
  floorRestitution: 0.3,
  wallFriction: 0.08,
  wallRestitution: 0.42,
  dieFriction: 0.18,
  dieRestitution: 0.3,
  linearDamping: 0.12,
  angularDamping: 0.16,
  /** Below this speed (linear and angular combined) a die counts as quiet. */
  quietSpeed: 0.3,
  /** Quiet frames in a row, with every die flat, that end the throw. */
  quietFrames: 10,
  /** Quiet frames in a row after which a die that is still not flat is leaning for good. */
  leanFrames: 36,
  /** Aim this share of the tray depth short of the spot: the die rolls on after it lands. */
  rollBack: 0.06,
  /** Horizontal speed of the lob, in units per second, and the limits on its time in the air. */
  throwSpeed: 21,
  minFlight: 0.2,
  maxFlight: 0.46,
  /** From this time on, damping rises to `calmDamping` over `calmOver` seconds. */
  calmFrom: 0.8,
  calmOver: 0.45,
  calmDamping: 0.55,
  /** A die left propped on a neighbour slips off: speed of that slip, and how many are allowed. */
  nudge: 7.5,
  maxNudges: 4,
  spin: 13,
  spinExtra: 11,
  maxAttempts: 12,
  minSettle: 0.85,
  maxSettle: 1.45,
};

const SOLID = 1;
const DIE = 2;
const NEAR_WALL = 4;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeShape(kind: DieKind) {
  if (kind === 6) {
    const h = KIND_RADIUS[6] / Math.sqrt(3);
    return new Box(new Vec3(h, h, h));
  }
  const s = dieShape(kind);
  return new ConvexPolyhedron({
    vertices: s.vertices.map((v) => new Vec3(v[0], v[1], v[2])),
    faces: s.faces.map((f) => f.indices.slice()),
  });
}

function quatFromTo(a: V3, b: V3): [number, number, number, number] {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.999999) return [1, 0, 0, 0];
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  const w = 1 + d;
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}

function quatMul(a: ArrayLike<number>, b: ArrayLike<number>, bo = 0): [number, number, number, number] {
  const ax = a[0]!, ay = a[1]!, az = a[2]!, aw = a[3]!;
  const bx = b[bo]!, by = b[bo + 1]!, bz = b[bo + 2]!, bw = b[bo + 3]!;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Fraction w of the rotation q (slerp from identity). */
function quatPartial(q: [number, number, number, number], w: number): [number, number, number, number] {
  const half = Math.acos(Math.min(1, Math.max(-1, q[3])));
  const s = Math.sin(half);
  if (s < 1e-6) return [0, 0, 0, 1];
  const k = Math.sin(half * w) / s;
  return [q[0] * k, q[1] * k, q[2] * k, Math.cos(half * w)];
}

function simulateOnce(kinds: DieKind[], width: number, depth: number, seed: number): Omit<SimResult, 'attempts'> {
  const T = TUNING;
  const rand = mulberry32(seed);
  const n = kinds.length;
  const world = new World({ gravity: new Vec3(0, -T.gravity, 0), allowSleep: false });
  (world.solver as GSSolver).iterations = 16;
  (world.solver as GSSolver).tolerance = 1e-4;

  const dieMat = new Material('die');
  const floorMat = new Material('floor');
  const wallMat = new Material('wall');
  world.addContactMaterial(new ContactMaterial(dieMat, floorMat, { friction: T.floorFriction, restitution: T.floorRestitution }));
  world.addContactMaterial(new ContactMaterial(dieMat, wallMat, { friction: T.wallFriction, restitution: T.wallRestitution }));
  world.addContactMaterial(new ContactMaterial(dieMat, dieMat, { friction: T.dieFriction, restitution: T.dieRestitution }));

  const plane = (px: number, py: number, pz: number, ex: number, ey: number, mat: Material) => {
    const b = new Body({ mass: 0, material: mat, collisionFilterGroup: SOLID });
    b.addShape(new Plane());
    b.position.set(px, py, pz);
    b.quaternion.setFromEuler(ex, ey, 0);
    return b;
  };
  world.addBody(plane(0, 0, 0, -Math.PI / 2, 0, floorMat)); // floor, normal +y
  world.addBody(plane(-width / 2, 0, 0, 0, Math.PI / 2, wallMat)); // left, normal +x
  world.addBody(plane(width / 2, 0, 0, 0, -Math.PI / 2, wallMat)); // right, normal -x
  world.addBody(plane(0, 0, -depth / 2, 0, 0, wallMat)); // far, normal +z
  // The near wall only stops dice that are already inside, so the throw can come in over that edge
  // and nothing can roll back out.
  const nearWall = plane(0, 0, depth / 2, 0, Math.PI, wallMat); // normal -z
  nearWall.collisionFilterGroup = NEAR_WALL;
  world.addBody(nearWall);

  // The dice start below the near edge, outside the tray, in loose rows. Each is lobbed at its own
  // spot (one per cell of a jittered grid over the tray; front row to the far cells, so paths do
  // not cross) and a handful spreads out instead of piling up against the far wall.
  const perRow = Math.max(1, Math.min(n, Math.floor((width - 0.4) / 2.75)));
  const cols = Math.max(1, Math.round(Math.sqrt((n * width) / depth)));
  const rows = Math.ceil(n / cols);
  const order = kinds.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = order[i]!;
    order[i] = order[j]!;
    order[j] = t;
  }
  const bodies: Body[] = new Array(n);
  const entered: boolean[] = new Array(n).fill(false);
  order.forEach((die, slot) => {
    const kind = kinds[die]!;
    const r = KIND_RADIUS[kind];
    const row = Math.floor(slot / perRow);
    const col = slot % perRow;
    const inRow = Math.min(perRow, n - row * perRow);
    const span = Math.max(0, width - 2.9);
    const x = ((col + 0.5) / inRow - 0.5) * span + (rand() - 0.5) * 0.4;
    const z = depth / 2 + 1.45 + row * 2.75 + rand() * 0.35;
    const y = 1.4 + rand() * 1.2 + row * 0.4;
    // aim point: slot k takes cell k (cells run far row first, left to right)
    const cx = slot % cols, cz = Math.floor(slot / cols);
    const inCellRow = Math.min(cols, n - cz * cols);
    const usableW = Math.max(0.2, width - 2 * r - 0.6), usableD = Math.max(0.2, depth - 2 * r - 0.6);
    const tx = ((cx + 0.3 + rand() * 0.4) / inCellRow - 0.5) * usableW;
    const tz = ((cz + 0.3 + rand() * 0.4) / rows - 0.5) * usableD - T.rollBack * depth;
    const dist = Math.hypot(tx - x, tz - z);
    const flight = Math.min(T.maxFlight, Math.max(T.minFlight, dist / (T.throwSpeed * (0.85 + rand() * 0.3))));
    const vy = (r - y + 0.5 * T.gravity * flight * flight) / flight;
    const body = new Body({
      mass: r * r * r,
      material: dieMat,
      linearDamping: T.linearDamping,
      angularDamping: T.angularDamping,
      collisionFilterGroup: DIE,
      collisionFilterMask: DIE | SOLID,
    });
    body.addShape(makeShape(kind));
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(rand() * 6.283, rand() * 6.283, rand() * 6.283);
    body.velocity.set((tx - x) / flight, vy, (tz - z) / flight);
    const ax = rand() - 0.5, ay = rand() - 0.5, az = rand() - 0.5;
    const al = Math.hypot(ax, ay, az) || 1;
    const spin = T.spin + rand() * T.spinExtra;
    body.angularVelocity.set((ax / al) * spin, (ay / al) * spin, (az / al) * spin);
    world.addBody(body);
    bodies[die] = body;
  });

  const maxFrames = Math.ceil(T.maxTime / T.dt);
  const pos = new Float32Array(maxFrames * n * 3);
  const quat = new Float32Array(maxFrames * n * 4);
  let frames = 0;
  let quiet = 0;
  let settled = false;
  let leaning = false;
  let nudges = 0;
  const flatAt = (i: number, f: number) => landedIndex(dieShape(kinds[i]!), quat, (f * n + i) * 4).flat >= 0.9985;
  for (let f = 0; f < maxFrames; f++) {
    // dice lose energy faster late in the throw, so it ends instead of trembling on
    const late = Math.min(1, Math.max(0, (f * T.dt - T.calmFrom) / T.calmOver));
    const lin = T.linearDamping + (T.calmDamping - T.linearDamping) * late;
    const ang = T.angularDamping + (T.calmDamping - T.angularDamping) * late;
    for (let i = 0; i < n; i++) {
      bodies[i]!.linearDamping = lin;
      bodies[i]!.angularDamping = ang;
    }
    world.step(T.dt);
    let allQuiet = true;
    for (let i = 0; i < n; i++) {
      const b = bodies[i]!;
      if (!entered[i] && b.position.z < depth / 2 - KIND_RADIUS[kinds[i]!] - 0.04) {
        entered[i] = true;
        b.collisionFilterMask = DIE | SOLID | NEAR_WALL;
      }
      pos[(f * n + i) * 3] = b.position.x;
      pos[(f * n + i) * 3 + 1] = b.position.y;
      pos[(f * n + i) * 3 + 2] = b.position.z;
      quat[(f * n + i) * 4] = b.quaternion.x;
      quat[(f * n + i) * 4 + 1] = b.quaternion.y;
      quat[(f * n + i) * 4 + 2] = b.quaternion.z;
      quat[(f * n + i) * 4 + 3] = b.quaternion.w;
      if (!entered[i] || b.velocity.lengthSquared() + b.angularVelocity.lengthSquared() > T.quietSpeed * T.quietSpeed) allQuiet = false;
    }
    frames = f + 1;
    quiet = allQuiet ? quiet + 1 : 0;
    if (quiet >= T.quietFrames) {
      const leaners: number[] = [];
      for (let i = 0; i < n; i++) if (!flatAt(i, f)) leaners.push(i);
      if (leaners.length === 0) {
        settled = true;
        break;
      }
      if (nudges >= T.maxNudges) {
        leaning = true;
        break;
      }
      // a die came to rest propped on a neighbour: it slips off, away from whatever holds it up
      nudges++;
      quiet = 0;
      for (const i of leaners) {
        const b = bodies[i]!;
        let dx = 0, dz = 0, nearest = Infinity;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const o = bodies[j]!;
          const d = Math.hypot(b.position.x - o.position.x, b.position.z - o.position.z);
          if (d < nearest) {
            nearest = d;
            dx = b.position.x - o.position.x;
            dz = b.position.z - o.position.z;
          }
        }
        if (nearest === Infinity || nearest > 3.2) {
          // propped on a wall: slide towards the middle
          dx = -b.position.x;
          dz = -b.position.z;
        }
        const dl = Math.hypot(dx, dz) || 1;
        b.velocity.set((dx / dl) * T.nudge, T.nudge * 0.65, (dz / dl) * T.nudge);
        b.angularVelocity.set((rand() - 0.5) * 5, (rand() - 0.5) * 5, (rand() - 0.5) * 5);
      }
    }
  }
  const enteredInTime = entered.every(Boolean);

  // trim the still tail: find the last frame that differs visibly from the final pose
  const last = frames - 1;
  let lastMoving = 0;
  for (let f = last; f >= 0; f--) {
    let moving = false;
    for (let i = 0; i < n && !moving; i++) {
      const p = (f * n + i) * 3, pl = (last * n + i) * 3;
      const q = (f * n + i) * 4, ql = (last * n + i) * 4;
      const dp = Math.hypot(pos[p]! - pos[pl]!, pos[p + 1]! - pos[pl + 1]!, pos[p + 2]! - pos[pl + 2]!);
      const dq = Math.abs(quat[q]! * quat[ql]! + quat[q + 1]! * quat[ql + 1]! + quat[q + 2]! * quat[ql + 2]! + quat[q + 3]! * quat[ql + 3]!);
      if (dp > 0.012 || dq < 0.99995) moving = true;
    }
    if (moving) {
      lastMoving = f;
      break;
    }
  }
  frames = Math.min(frames, lastMoving + 8);

  // which face is up, and is every die a clean result
  const landed: number[] = [];
  const faults: string[] = [];
  if (!settled && !leaning) faults.push('still moving');
  if (!enteredInTime) faults.push('late entry');
  const end = frames - 1;
  for (let i = 0; i < n; i++) {
    const kind = kinds[i]!;
    const shape = dieShape(kind);
    const { index, flat } = landedIndex(shape, quat, (end * n + i) * 4);
    landed.push(index);
    const p = (end * n + i) * 3;
    const r = KIND_RADIUS[kind];
    if (flat < 0.9985) faults.push(`tilted d${kind} flat=${flat.toFixed(3)} y=${pos[p + 1]!.toFixed(2)} x=${pos[p]!.toFixed(1)} z=${pos[p + 2]!.toFixed(1)}`);
    else if (Math.abs(pos[p + 1]! - shape.restHeight) > 0.09) faults.push(`stacked d${kind}`);
    if (Math.abs(pos[p]!) > width / 2 - r * 0.55 || Math.abs(pos[p + 2]!) > depth / 2 - r * 0.55) faults.push('outside');
  }
  const clean = faults.length === 0;

  // ease the last frames onto the exact resting pose (removes the solver's fraction of a degree of tilt)
  const K = Math.min(12, frames);
  for (let i = 0; i < n; i++) {
    const kind = kinds[i]!;
    const shape = dieShape(kind);
    const qEnd = (end * n + i) * 4;
    const face = shape.faces[landed[i]!]!;
    const worldNormal = rotate(quat, face.normal, qEnd);
    const fix = kind === 4 ? quatFromTo(worldNormal, [0, -1, 0]) : quatFromTo(worldNormal, [0, 1, 0]);
    for (let k = 0; k < K; k++) {
      const f = frames - K + k;
      const t = (k + 1) / K;
      const w = t * t * (3 - 2 * t);
      const qo = (f * n + i) * 4;
      const q = quatMul(quatPartial(fix, w), quat, qo);
      quat[qo] = q[0];
      quat[qo + 1] = q[1];
      quat[qo + 2] = q[2];
      quat[qo + 3] = q[3];
      const py = (f * n + i) * 3 + 1;
      pos[py] = pos[py]! + (shape.restHeight - pos[py]!) * w;
    }
  }

  return { dt: T.dt, frames, pos, quat, landed, clean, settleTime: frames * T.dt, faults };
}

/** Simulate a throw of the given dice into a tray `width` x `depth` world units. */
export function simulateThrow(kinds: DieKind[], width: number, depth: number, seed: number): SimResult {
  const T = TUNING;
  // a d4 lands and stays, so a throw of only d4s cannot last as long as the others
  const minSettle = kinds.every((k) => k === 4) ? 0.55 : T.minSettle;
  let best: Omit<SimResult, 'attempts'> | null = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < T.maxAttempts; attempt++) {
    const r = simulateOnce(kinds, width, depth, (seed + attempt * 7919) >>> 0);
    // the first tries insist on the timing window; later ones take any clean throw close to it
    const slack = attempt < 4 ? 0 : 0.2;
    const timeMiss = r.settleTime < minSettle - slack ? minSettle - slack - r.settleTime : r.settleTime > T.maxSettle + slack ? r.settleTime - T.maxSettle - slack : 0;
    const score = (r.clean ? 0 : 10) + timeMiss;
    if (score < bestScore) {
      best = r;
      bestScore = score;
    }
    if (score === 0) return { ...r, attempts: attempt + 1 };
  }
  return { ...best!, attempts: T.maxAttempts };
}
