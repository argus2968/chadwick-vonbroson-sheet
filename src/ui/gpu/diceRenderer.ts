/**
 * Shared Singleton WebGL2 3D Polyhedral Dice Renderer (1 WebGL context total for ALL dice).
 *
 * Generates mathematically exact convex 3D solids for all 6 D&D 5e dice:
 *   d20 (icosahedron), d12 (dodecahedron), d10 (pentagonal trapezohedron),
 *   d8 (octahedron), d6 (cube), d4 (tetrahedron)
 *
 * Features:
 *  - Per-face barycentric ridge bevel shader (metallic brass / 24k gold leaf / press-ink / titanium edges)
 *  - Blinn-Phong + Fresnel rim lighting + subtle dynamic specular sweep on hover
 *  - Zero-CORS 2x-DPI offscreen Canvas face-number atlas per (sides, skin)
 *  - Exact deterministic target quaternion so the 5e engine's rolled value ALWAYS lands upright facing camera
 */
import { compileProgram, currentSkin, skinIndex, supportsWebGL2, type CompiledProgram, type SkinId } from './gl';

type Vec3 = [number, number, number];
type Quat = [number, number, number, number]; // x, y, z, w

interface FaceDef {
  verts: Vec3[];
  normal: Vec3;
  tangent: Vec3;
  bitangent: Vec3;
  value: number;
}

interface PolyMesh {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  vertCount: number;
  faces: FaceDef[];
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function makeFace(rawVerts: Vec3[], value: number, sides: number): FaceDef {
  // Compute centroid & outward normal
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const v of rawVerts) {
    cx += v[0];
    cy += v[1];
    cz += v[2];
  }
  const centroid: Vec3 = [cx / rawVerts.length, cy / rawVerts.length, cz / rawVerts.length];
  let n = norm(cross(sub(rawVerts[1]!, rawVerts[0]!), sub(rawVerts[2]!, rawVerts[0]!)));
  let verts = rawVerts;
  // Ensure counter-clockwise winding pointing outward
  if (dot(n, centroid) < 0) {
    verts = [...rawVerts].reverse();
    n = scale(n, -1);
  }
  // Choose tangent aligned cleanly per polyhedron face geometry
  const refUp: Vec3 = Math.abs(n[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
  let t = norm(cross(refUp, n));
  let b = norm(cross(n, t));

  if (sides === 6) {
    // Cube (d6): align +T along bottom edge v0->v1 and +B along v0->v3 so every square lands flat and level!
    t = norm(sub(verts[1]!, verts[0]!));
    b = norm(cross(n, t));
  } else if (verts.length === 3 || sides === 10 || sides === 100 || verts.length === 5) {
    // Triangle (d20/d8/d4), kite (d10), pentagon (d12): point apex vertex 0 straight UP (+B)
    const toV0 = sub(verts[0]!, centroid);
    b = norm(sub(toV0, scale(n, dot(toV0, n))));
    t = norm(cross(b, n));
  }

  return { verts, normal: n, tangent: t, bitangent: b, value };
}

/** Build exact unit-radius convex polyhedron face definitions for 4, 6, 8, 10, 12, or 20 sides. */
function buildPolyFaces(sides: number): FaceDef[] {
  if (sides === 20) {
    const p = (1 + Math.sqrt(5)) / 2;
    const raw: Vec3[] = [
      [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0],
      [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p],
      [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
    ].map((v) => norm(v as Vec3));
    const idx = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    const vals = [20, 2, 8, 14, 12, 18, 4, 16, 6, 10, 1, 19, 13, 7, 9, 11, 15, 5, 17, 3];
    return idx.map((tri, i) => makeFace([raw[tri[0]!]!, raw[tri[1]!]!, raw[tri[2]!]!], vals[i]!, 20));
  }

  if (sides === 12) {
    const p = (1 + Math.sqrt(5)) / 2;
    const icoVerts: Vec3[] = [
      [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0],
      [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p],
      [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
    ].map((v) => norm(v as Vec3));
    const icoFaces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    const centers: Vec3[] = icoFaces.map((f) =>
      norm(add(add(icoVerts[f[0]!]!, icoVerts[f[1]!]!), icoVerts[f[2]!]!)),
    );
    const faces: FaceDef[] = [];
    for (let vi = 0; vi < 12; vi++) {
      const axis = icoVerts[vi]!;
      const adj: number[] = [];
      for (let fi = 0; fi < icoFaces.length; fi++) {
        if (icoFaces[fi]!.includes(vi)) adj.push(fi);
      }
      const ref = Math.abs(axis[1]) < 0.9 ? ([0, 1, 0] as Vec3) : ([1, 0, 0] as Vec3);
      const u = norm(cross(ref, axis));
      const v = norm(cross(axis, u));
      adj.sort((a, b) => {
        const ca = centers[a]!;
        const cb = centers[b]!;
        return Math.atan2(dot(ca, v), dot(ca, u)) - Math.atan2(dot(cb, v), dot(cb, u));
      });
      faces.push(makeFace(adj.map((fi) => centers[fi]!), vi + 1, 12));
    }
    return faces;
  }

  if (sides === 10 || sides === 100) {
    const top: Vec3 = [0, 1.0, 0];
    const bot: Vec3 = [0, -1.0, 0];
    const eq: Vec3[] = [];
    const r = 0.96;
    const h = 0.14;
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      eq.push(norm([Math.cos(a) * r, i % 2 === 0 ? h : -h, Math.sin(a) * r]));
    }
    const faces: FaceDef[] = [];
    for (let i = 0; i < 5; i++) {
      const i0 = i * 2;
      const i1 = (i0 + 1) % 10;
      const i2 = (i0 + 2) % 10;
      const i3 = (i0 + 3) % 10;
      faces.push(makeFace([top, eq[i0]!, eq[i1]!, eq[i2]!], i * 2 + 1, 10));
      faces.push(makeFace([bot, eq[i3]!, eq[i2]!, eq[i1]!], i * 2 + 2, 10));
    }
    return faces;
  }

  if (sides === 8) {
    const v: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const idx = [
      [2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4],
      [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1],
    ];
    return idx.map((t, i) => makeFace([v[t[0]!]!, v[t[1]!]!, v[t[2]!]!], i + 1, 8));
  }

  if (sides === 4) {
    const s = 1 / Math.sqrt(3);
    const v: Vec3[] = [
      [s, s, s],
      [s, -s, -s],
      [-s, s, -s],
      [-s, -s, s],
    ];
    const idx = [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 1],
      [1, 3, 2],
    ];
    return idx.map((t, i) => makeFace([v[t[0]!]!, v[t[1]!]!, v[t[2]!]!], i + 1, 4));
  }

  // d6 cube (upright tabletop silhouette matching d20 presence)
  const k = 0.65;
  const v: Vec3[] = [
    [-k, -k, k], [k, -k, k], [k, k, k], [-k, k, k],
    [-k, -k, -k], [k, -k, -k], [k, k, -k], [-k, k, -k],
  ];
  const quads = [
    [0, 1, 2, 3], // +Z -> 6
    [5, 4, 7, 6], // -Z -> 1
    [1, 5, 6, 2], // +X -> 3
    [4, 0, 3, 7], // -X -> 4
    [3, 2, 6, 7], // +Y -> 2
    [4, 5, 1, 0], // -Y -> 5
  ];
  const vals = [6, 1, 3, 4, 2, 5];
  return quads.map((q, i) => makeFace([v[q[0]!]!, v[q[1]!]!, v[q[2]!]!, v[q[3]!]!], vals[i]!, 6));
}

/**
 * Compute per-vertex minimum edge distance for clean beveled ridge shading across any convex polygon:
 * Each fan triangle `(center, v_i, v_{i+1})` sets `edgeDist = 1.0` at centroid and `0.0` along outer edge `(v_i, v_{i+1})`,
 * so interpolating linearly gives exact perpendicular distance from the polygon perimeter!
 */
function buildGeometryBuffer(faces: FaceDef[], sides: number): Float32Array {
  const cols = 5;
  const rows = 4;
  const out: number[] = [];

  for (const f of faces) {
    const n = f.verts.length;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const v of f.verts) {
      cx += v[0];
      cy += v[1];
      cz += v[2];
    }
    const center: Vec3 = [cx / n, cy / n, cz / n];

    // Local 2D coordinates in (tangent, bitangent) plane to map numeral dead-center in atlas cell
    let maxExtent = 0.001;
    const local2: [number, number][] = f.verts.map((v) => {
      const d = sub(v, center);
      const lx = dot(d, f.tangent);
      const ly = dot(d, f.bitangent);
      maxExtent = Math.max(maxExtent, Math.abs(lx), Math.abs(ly));
      return [lx, ly];
    });

    // Atlas cell index (0..19)
    const cellIdx = Math.max(0, Math.min(19, f.value - 1));
    const col = cellIdx % cols;
    const row = Math.floor(cellIdx / cols);
    const cellU0 = col / cols;
    const cellV0 = row / rows;
    const cellW = 1 / cols;
    const cellH = 1 / rows;
    // Larger uvScale = smaller crisp numeral comfortably inside beveled face ridges
    const uvScale = sides === 6 ? 0.44 : n === 3 ? 0.56 : 0.48;
    const yShift = n === 3 ? 0.05 : 0; // triangles sit slightly lower visually than their centroid

    const toAtlasUv = (lx: number, ly: number): [number, number] => [
      cellU0 + (0.5 + (lx / maxExtent) * uvScale) * cellW,
      cellV0 + (0.5 + yShift - (ly / maxExtent) * uvScale) * cellH,
    ];

    const cUv = toAtlasUv(0, 0);
    const pushV = (pos: Vec3, uv: [number, number], edgeDist: number) => {
      out.push(pos[0], pos[1], pos[2], f.normal[0], f.normal[1], f.normal[2], uv[0], uv[1], edgeDist);
    };

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const v0 = f.verts[i]!;
      const v1 = f.verts[j]!;
      const uv0 = toAtlasUv(local2[i]![0], local2[i]![1]);
      const uv1 = toAtlasUv(local2[j]![0], local2[j]![1]);
      // Fan triangle: centroid (edgeDist=1) -> v0 (edgeDist=0) -> v1 (edgeDist=0)
      pushV(center, cUv, 1.0);
      pushV(v0, uv0, 0.0);
      pushV(v1, uv1, 0.0);
    }
  }

  return new Float32Array(out);
}

// ---- Quaternion & 4x4 Matrix Math ----
function mat3ToQuat(t: Vec3, b: Vec3, n: Vec3): Quat {
  // Rows are T, B, N so M * T = +X, M * B = +Y, M * N = +Z
  const m00 = t[0], m01 = t[1], m02 = t[2];
  const m10 = b[0], m11 = b[1], m12 = b[2];
  const m20 = n[0], m21 = n[1], m22 = n[2];
  const tr = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    w = 0.25 * s;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  const len = Math.hypot(x, y, z, w) || 1;
  return [x / len, y / len, z / len, w / len];
}

function axisAngleQuat(axis: Vec3, rad: number): Quat {
  const a = norm(axis);
  const s = Math.sin(rad * 0.5);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(rad * 0.5)];
}

function mulQuat(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

function quatToMat4(q: Quat, tx: number, ty: number, tz: number, sc: number): Float32Array {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  // Column-major 4x4
  return new Float32Array([
    (1 - (yy + zz)) * sc, (xy + wz) * sc, (xz - wy) * sc, 0,
    (xy - wz) * sc, (1 - (xx + zz)) * sc, (yz + wx) * sc, 0,
    (xz + wy) * sc, (yz - wx) * sc, (1 - (xx + yy)) * sc, 0,
    tx, ty, tz, 1,
  ]);
}

function perspectiveMat4(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

// ---- GLSL ES 3.00 Beveled Collector's Die Shader ----
const DIE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aEdge;

uniform mat4 uProj;
uniform mat4 uModel;

out vec3 vNormal;
out vec3 vWorldPos;
out vec2 vUv;
out float vEdge;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vUv = aUv;
  vEdge = aEdge;
  gl_Position = uProj * wp;
}`;

const DIE_FRAG = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in vec2 vUv;
in float vEdge;

out vec4 outColor;

uniform sampler2D uAtlas;
uniform float uTheme;     // 0=paper, 1=dark, 2=grimoire, 3=vellum
uniform float uState;     // 0=kept, 1=dropped, 2=nat20, 3=nat1
uniform float uMaterial;  // 0=std, 1=sneak(gold), 2=thunder(sapphire), 3=fire(emerald-copper), 4=psychic(amethyst), 5=heal(jade), 6=defence(cobalt), 7=radiant(solar)
uniform vec2 uLightTilt;  // dynamic pointer specular offset
uniform float uMotion;    // 0..1 mid-flight tumble intensity (2-plate chromatic edge split)

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

/** Variable-radius 45-degree screen-space Ben-Day dots on shaded 3D die facets. */
float dieHalftone(vec2 px, float cell, float cov) {
  if (cov <= 0.03) return 0.0;
  vec2 rp = rot2(0.785398) * px;
  vec2 c = fract(rp / cell) - 0.5;
  float r = clamp(cov, 0.0, 1.0) * 0.46;
  return smoothstep(r + 0.14, r - 0.14, length(c));
}

/** Crisp directional ink hatching on the darkest die shadow facets. */
float dieHatch(vec2 px, float spacing, float cov) {
  if (cov <= 0.03) return 0.0;
  vec2 rp = rot2(-0.62) * px;
  float w = abs(fract(rp.y / spacing) - 0.5);
  float hw = clamp(cov, 0.0, 1.0) * 0.26;
  return smoothstep(hw + 0.1, hw - 0.1, w);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vec3(0.0, 0.0, 4.4) - vWorldPos);
  vec3 L1 = normalize(vec3(-0.64 + uLightTilt.x * 0.45, 0.82 + uLightTilt.y * 0.45, 1.05));
  vec3 L2 = normalize(vec3(0.85, -0.50, 0.42));

  float ndl = max(dot(N, L1), 0.0);
  float ndl2 = max(dot(N, L2), 0.0);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 2.3);

  // ---- 3-Step Quantized Chiaroscuro Cel Bands (NO smooth plastic Blinn-Phong!) ----
  float bandLit = smoothstep(0.62, 0.68, ndl);
  float bandMid = smoothstep(0.24, 0.30, ndl);
  float celTone = 0.28 + bandMid * 0.38 + bandLit * 0.34;

  // Hard painterly specular slash (Arcane hard-edge brush glint instead of blurry Phong orb)
  vec3 H1 = normalize(L1 + V);
  float hardGlint = smoothstep(0.90, 0.94, max(dot(N, H1), 0.0));
  // Sharp quantized acidic rim highlight along grazing facets
  float rimBand = smoothstep(0.50, 0.64, fresnel) * (0.45 + 0.55 * smoothstep(0.05, 0.45, ndl + ndl2));

  // Painterly Arcane brush micro-tooth
  float tooth = (hash3(floor(vWorldPos * 26.0)) - 0.5) * 0.055;

  // Thick hand-inked facet border + crisp interior bevel ridge (Hades / Spider-Verse ink linework)
  float inkLine = smoothstep(0.072, 0.022, vEdge);
  float bevelHi = smoothstep(0.155, 0.088, vEdge) * smoothstep(0.048, 0.088, vEdge);
  float outerSilhouette = smoothstep(0.32, 0.16, ndv);

  vec3 bodyCol;
  vec3 shadowCol;
  vec3 bevelCol;
  vec3 rimCol;
  vec3 inkEdge = vec3(0.03, 0.025, 0.035);

  if (uTheme > 1.5 && uTheme < 2.5) {
    // Grimoire: Forged Charcoal-Iron body + Chased Brass bevels + Acidic Ember Rim
    bodyCol = vec3(0.16, 0.145, 0.18);
    shadowCol = vec3(0.04, 0.035, 0.055);
    bevelCol = vec3(0.92, 0.72, 0.30);
    rimCol = vec3(0.98, 0.44, 0.24);
  } else if (uTheme >= 2.5) {
    // Vellum: Carved Alabaster Ivory + Burnished Gold bevels + Lapis shadow tint
    bodyCol = vec3(0.96, 0.92, 0.84);
    shadowCol = vec3(0.68, 0.62, 0.54);
    bevelCol = vec3(0.84, 0.62, 0.18);
    rimCol = vec3(0.16, 0.38, 0.78);
  } else if (uTheme >= 0.5) {
    // Dark: Midnight Indigo-Obsidian body + Pewter-Cyan bevels + Acidic Jade-Cyan Rim
    bodyCol = vec3(0.14, 0.19, 0.31);
    shadowCol = vec3(0.035, 0.05, 0.10);
    bevelCol = vec3(0.76, 0.86, 0.96);
    rimCol = vec3(0.22, 0.92, 0.84);
  } else {
    // Paper: Warm Studio Press Ivory + Heavy Carbon Ink bevels + Vermilion Rim
    bodyCol = vec3(0.97, 0.94, 0.87);
    shadowCol = vec3(0.76, 0.71, 0.62);
    bevelCol = vec3(0.10, 0.095, 0.09);
    rimCol = vec3(0.88, 0.24, 0.12);
  }

  // Elemental & 5e Damage-Role Flat-Blocked Color Signatures
  bool isLightSkin = (uTheme < 0.5 || uTheme >= 2.5);
  if (uMaterial > 0.5 && uMaterial < 1.5) {
    // Sneak Attack: Acid Gold & Ochre Print Block
    bodyCol = isLightSkin ? vec3(0.96, 0.78, 0.22) : vec3(0.72, 0.50, 0.10);
    shadowCol = isLightSkin ? vec3(0.62, 0.42, 0.08) : vec3(0.22, 0.14, 0.03);
    bevelCol = vec3(1.0, 0.90, 0.46);
    rimCol = vec3(1.0, 0.96, 0.62);
  } else if (uMaterial >= 1.5 && uMaterial < 2.5) {
    // Thunder / Lightning: Electric Sapphire & Cyan
    bodyCol = isLightSkin ? vec3(0.18, 0.44, 0.82) : vec3(0.10, 0.30, 0.62);
    shadowCol = vec3(0.04, 0.10, 0.26);
    bevelCol = vec3(0.56, 0.90, 1.0);
    rimCol = vec3(0.32, 0.94, 1.0);
  } else if (uMaterial >= 2.5 && uMaterial < 3.5) {
    // Fire / Green-Flame: Acid Jade Emerald & Molten Gold
    bodyCol = isLightSkin ? vec3(0.12, 0.58, 0.40) : vec3(0.08, 0.42, 0.28);
    shadowCol = vec3(0.03, 0.16, 0.10);
    bevelCol = vec3(0.46, 0.98, 0.68);
    rimCol = vec3(1.0, 0.78, 0.24);
  } else if (uMaterial >= 3.5 && uMaterial < 4.5) {
    // Psychic / Arcane: Vivid Amethyst & Electric Magenta
    bodyCol = isLightSkin ? vec3(0.48, 0.22, 0.72) : vec3(0.34, 0.14, 0.56);
    shadowCol = vec3(0.12, 0.04, 0.24);
    bevelCol = vec3(0.88, 0.68, 1.0);
    rimCol = vec3(0.84, 0.44, 1.0);
  } else if (uMaterial >= 4.5 && uMaterial < 5.5) {
    // Healing: Luminous Viridian & Warm Gold
    bodyCol = isLightSkin ? vec3(0.12, 0.62, 0.44) : vec3(0.08, 0.46, 0.32);
    shadowCol = vec3(0.03, 0.18, 0.12);
    bevelCol = vec3(0.72, 0.98, 0.82);
    rimCol = vec3(1.0, 0.88, 0.40);
  } else if (uMaterial >= 5.5 && uMaterial < 6.5) {
    // Defence / Abjuration: Cobalt Shield Plate
    bodyCol = isLightSkin ? vec3(0.16, 0.36, 0.78) : vec3(0.10, 0.22, 0.54);
    shadowCol = vec3(0.04, 0.08, 0.24);
    bevelCol = vec3(0.72, 0.90, 1.0);
    rimCol = vec3(0.36, 0.88, 1.0);
  } else if (uMaterial >= 6.5) {
    // Radiant: Solar Ochre & Ivory
    bodyCol = isLightSkin ? vec3(0.98, 0.90, 0.62) : vec3(0.74, 0.54, 0.16);
    shadowCol = vec3(0.36, 0.24, 0.06);
    bevelCol = vec3(1.0, 0.92, 0.52);
    rimCol = vec3(1.0, 0.96, 0.74);
  }

  // Nat 20 solar gold / Nat 1 vermilion-crimson fracture
  if (uState > 1.5 && uState < 2.5) {
    bevelCol = vec3(1.0, 0.88, 0.28);
    rimCol = vec3(1.0, 0.96, 0.54);
    bodyCol = mix(bodyCol, vec3(0.76, 0.54, 0.10), isLightSkin ? 0.32 : 0.56);
  } else if (uState >= 2.5) {
    bevelCol = vec3(0.96, 0.20, 0.16);
    rimCol = vec3(1.0, 0.34, 0.22);
    bodyCol = mix(bodyCol, vec3(0.42, 0.06, 0.06), 0.45);
  }

  // Combine quantized cel surface + screen-space Ben-Day halftone & ink hatching on shaded facets
  vec3 lit = mix(shadowCol, bodyCol + tooth, celTone);

  // Mid-shadow facets receive crisp rotated 45-degree Ben-Day halftone dots!
  float midShade = (1.0 - bandLit) * 0.88;
  float hDots = dieHalftone(gl_FragCoord.xy, 7.5, midShade * (0.48 + (1.0 - ndl) * 0.42));
  vec3 dotTint = isLightSkin && uMaterial < 0.5 ? inkEdge : mix(shadowCol * 0.45, rimCol, 0.35);
  lit = mix(lit, dotTint, hDots * (isLightSkin && uMaterial < 0.5 ? 0.32 : 0.42));

  // Deepest shadow facets receive directional ink hatching!
  float deepShade = 1.0 - bandMid;
  float hLines = dieHatch(gl_FragCoord.xy, 6.0, deepShade * 0.82);
  lit = mix(lit, inkEdge, hLines * 0.55);

  // Hard painterly brush specular + bevel highlight + acidic Fresnel rim
  lit = mix(lit, mix(vec3(1.0, 0.98, 0.92), bevelCol, 0.4), hardGlint * 0.55);
  lit = mix(lit, bevelCol, bevelHi * 0.82);
  lit += rimCol * rimBand * 0.62;

  // Heavy hand-inked facet edges & outer comic silhouette outline
  float heavyInk = clamp(inkLine * 0.88 + outerSilhouette * 0.72, 0.0, 0.95);
  lit = mix(lit, inkEdge, heavyInk);

  // Sample bold inked face numeral from offscreen 2D canvas atlas
  vec4 tex = texture(uAtlas, vUv);
  vec3 numCol = tex.rgb * (0.94 + bandLit * 0.12);
  vec3 col = mix(lit, numCol, tex.a * (1.0 - inkLine * 0.82));

  // Spider-Verse 2-plate chromatic edge split while tumbling at speed!
  if (uMotion > 0.04) {
    float splitBand = (rimBand + bevelHi) * uMotion;
    col.r += splitBand * 0.26 * step(0.0, N.x);
    col.b += splitBand * 0.32 * step(N.x, 0.0);
  }

  float alpha = 1.0;
  if (uState > 0.5 && uState < 1.5) {
    // Dropped advantage/disadvantage die: inked halftone ghost
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(lum), col, 0.32) * 0.78;
    alpha = 0.54;
  }

  outColor = vec4(col, alpha);
}`;

export type DieMaterial =
  | 'default'
  | 'sneak'
  | 'thunder'
  | 'fire'
  | 'psychic'
  | 'heal'
  | 'defence'
  | 'radiant';

function materialCode(mat?: DieMaterial): number {
  switch (mat) {
    case 'sneak': return 1;
    case 'thunder': return 2;
    case 'fire': return 3;
    case 'psychic': return 4;
    case 'heal': return 5;
    case 'defence': return 6;
    case 'radiant': return 7;
    default: return 0;
  }
}

/** Paint a 2x-DPI 5×4 high-contrast inked numeral atlas onto an offscreen 2D canvas (100% offline). */
function paintAtlasCanvas(sides: number, skin: SkinId, natural?: 'high' | 'low', material?: DieMaterial): HTMLCanvasElement {
  const cols = 5;
  const rows = 4;
  const cw = 128;
  const ch = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cw;
  canvas.height = rows * ch;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const coloredGem =
    material === 'thunder' || material === 'fire' || material === 'psychic' || material === 'heal' || material === 'defence';
  const darkSneak = material === 'sneak' && (skin === 'paper' || skin === 'vellum');

  const inkColor = coloredGem
    ? '#fffdf5'
    : darkSneak
      ? '#140c04'
      : material === 'sneak'
        ? '#fff4c4'
        : skin === 'grimoire'
          ? '#fce494'
          : skin === 'vellum'
            ? '#881818'
            : skin === 'dark'
              ? '#f4f7fc'
              : '#101010';

  const outlineColor =
    coloredGem || skin === 'grimoire' || skin === 'dark' || (material === 'sneak' && !darkSneak)
      ? '#06070c'
      : '#fffaf0';

  const fontFam =
    skin === 'grimoire' || skin === 'vellum'
      ? '"EB Garamond", Georgia, serif'
      : '"Archivo", system-ui, sans-serif';

  const count = Math.min(20, sides === 100 ? 10 : sides);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  for (let i = 0; i < count; i++) {
    const val = i + 1;
    const label = sides === 100 ? String((val - 1) * 10) : sides === 10 && val === 10 ? '0' : String(val);
    const x = (i % cols) * cw + cw * 0.5;
    const y = Math.floor(i / cols) * ch + ch * 0.52;

    const isCrit20 = sides === 20 && val === 20 && natural === 'high';
    const isNat1 = sides === 20 && val === 1 && natural === 'low';
    const fontSize = label.length >= 2 ? 54 : 66;
    ctx.font = `900 ${fontSize}px ${fontFam}`;

    // Hard offset print shadow + crisp inked contour stroke so numerals read instantly
    ctx.fillStyle = outlineColor;
    ctx.fillText(label, x + 3, y + 3.5);
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 7;
    ctx.strokeText(label, x, y);

    ctx.fillStyle = isCrit20 ? '#ffe052' : isNat1 ? '#ff4436' : inkColor;
    ctx.fillText(label, x, y);

    // Traditional tabletop dot underneath 6 and 9 so they are unambiguous
    if (sides >= 10 && (val === 6 || val === 9)) {
      ctx.beginPath();
      ctx.arc(x, y + 36, 4.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
    }
  }
  return canvas;
}

export interface DieRenderParams {
  sides: number;
  value: number;
  /** 0..1 physics progress (1 = settled face-up toward camera). */
  progress: number;
  /** Deterministic spin seed per roll so each die tumbles naturally along a unique axis. */
  seed: number;
  state?: 'kept' | 'dropped';
  natural?: 'high' | 'low';
  /** Elemental / 5e damage role gemstone material override. */
  material?: DieMaterial;
  /** Optional subtle interactive pointer tilt [-1..1] when hovering a settled die. */
  tiltX?: number;
  tiltY?: number;
}

class SharedDiceEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: CompiledProgram;
  private meshes = new Map<number, PolyMesh>();
  private atlases = new Map<string, WebGLTexture>();
  private proj: Float32Array;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 240;
    this.canvas.height = 240;
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    const prog = compileProgram(gl, DIE_VERT, DIE_FRAG);
    if (!prog) throw new Error('Die shader failed');
    this.prog = prog;
    this.proj = perspectiveMat4((38 * Math.PI) / 180, 1, 0.1, 20);
  }

  private getMesh(rawSides: number): PolyMesh {
    const sides = rawSides === 4 || rawSides === 6 || rawSides === 8 || rawSides === 10 || rawSides === 12 || rawSides === 20 ? rawSides : rawSides === 100 ? 10 : 6;
    const existing = this.meshes.get(sides);
    if (existing) return existing;

    const faces = buildPolyFaces(sides);
    const data = buildGeometryBuffer(faces, sides);
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
    gl.bindVertexArray(null);

    const mesh: PolyMesh = { vao, vbo, vertCount: data.length / 9, faces };
    this.meshes.set(sides, mesh);
    return mesh;
  }

  private getAtlas(sides: number, skin: SkinId, natural?: 'high' | 'low', material?: DieMaterial): WebGLTexture {
    const key = `${sides}:${skin}:${natural ?? 'std'}:${material ?? 'default'}`;
    const cached = this.atlases.get(key);
    if (cached) return cached;

    const src = paintAtlasCanvas(sides, skin, natural, material);
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.atlases.set(key, tex);
    return tex;
  }

  renderTo(target: HTMLCanvasElement, p: DieRenderParams): void {
    const gl = this.gl;
    const skin = currentSkin();
    const mesh = this.getMesh(p.sides);
    const atlas = this.getAtlas(p.sides, skin, p.natural, p.material);

    // Locate the exact face for the 5e rolled value
    const clampedVal =
      p.sides === 100
        ? Math.max(1, Math.min(10, Math.floor((p.value % 100) / 10) + 1))
        : Math.max(1, Math.min(mesh.faces.length, p.value));
    const face = mesh.faces.find((f) => f.value === clampedVal) ?? mesh.faces[0]!;

    // Target orientation: face normal -> +Z, bitangent -> +Y
    const qTarget = mat3ToQuat(face.tangent, face.bitangent, face.normal);

    // Heroic 3/4 sculptural tabletop viewing angle per polyhedron so side bevels & faces ALWAYS read true 3D!
    const basePitch = p.sides === 6 ? -0.35 : p.sides === 8 || p.sides === 4 ? -0.25 : -0.17;
    const baseYaw = p.sides === 6 ? 0.30 : p.sides === 8 || p.sides === 4 ? 0.22 : 0.16;
    const seedSign = Math.sin(p.seed * 7.3) >= 0 ? 1 : -1;
    const restTiltX = (p.tiltY ?? 0) * 0.32 + basePitch;
    const restTiltY = (p.tiltX ?? 0) * 0.34 + baseYaw * (p.sides === 6 ? seedSign : 1);
    const qRest = mulQuat(
      axisAngleQuat([1, 0, 0], restTiltX),
      axisAngleQuat([0, 1, 0], restTiltY),
    );
    const qFinal = mulQuat(qRest, qTarget);

    // Deterministic physical tumble with subtle Spider-Verse "on-twos" stepped cadence mid-flight
    const u = Math.max(0, Math.min(1, p.progress));
    const steppedU = u < 0.64 ? Math.floor(u * 26) / 26 : u;
    const spinRem = Math.pow(1 - steppedU, 2.55);
    const ax: Vec3 = [
      Math.cos(p.seed * 1.7 + 0.4),
      Math.sin(p.seed * 2.3 + 1.1) * 0.85,
      Math.cos(p.seed * 3.1 + 2.0) * 0.45,
    ];
    const totalSpin = (2.25 + (p.seed % 1) * 0.9) * Math.PI * 2;
    const qSpin = axisAngleQuat(ax, spinRem * totalSpin);
    const qNow = mulQuat(qSpin, qFinal);

    // Elastic 3-bounce vertical trajectory off the mat plane
    let bounceH = 0;
    if (u < 0.88) {
      const bt = u / 0.88;
      bounceH = Math.abs(Math.sin(bt * Math.PI * 2.5)) * Math.pow(1 - bt, 1.65) * 0.58;
    }
    const sc = (p.sides === 6 ? 1.04 : 0.98) + bounceH * 0.22;
    const ty = bounceH * 0.44 + 0.04;
    const tx = (1 - u) * Math.sin(p.seed * 5.2) * 0.14;
    const model = quatToMat4(qNow, tx, ty, -3.28, sc);

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.prog.program);
    gl.bindVertexArray(mesh.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlas);

    gl.uniformMatrix4fv(this.prog.u('uProj'), false, this.proj);
    gl.uniformMatrix4fv(this.prog.u('uModel'), false, model);
    gl.uniform1i(this.prog.u('uAtlas'), 0);
    gl.uniform1f(this.prog.u('uTheme'), skinIndex(skin));
    const stateCode = p.state === 'dropped' ? 1 : p.natural === 'high' ? 2 : p.natural === 'low' ? 3 : 0;
    gl.uniform1f(this.prog.u('uState'), stateCode);
    gl.uniform1f(this.prog.u('uMaterial'), materialCode(p.material));
    gl.uniform2f(this.prog.u('uLightTilt'), p.tiltX ?? 0, p.tiltY ?? 0);
    gl.uniform1f(this.prog.u('uMotion'), u < 0.92 ? Math.min(1, (1 - u) * 1.45) : 0);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertCount);
    gl.bindVertexArray(null);

    // Blit crisp inked 3D die + hard graphic offset cast shadow onto the local 2D canvas
    const ctx2d = target.getContext('2d');
    if (!ctx2d) return;
    const tw = target.width;
    const th = target.height;
    ctx2d.clearRect(0, 0, tw, th);

    const shScale = 1 - bounceH * 0.42;
    const shAlpha = (p.state === 'dropped' ? 0.24 : 0.62) * (1 - bounceH * 0.48);
    ctx2d.save();
    ctx2d.fillStyle = `rgba(6, 7, 12, ${shAlpha.toFixed(3)})`;
    ctx2d.beginPath();
    ctx2d.ellipse(tw * 0.54, th * 0.85, tw * 0.30 * shScale, th * 0.085 * shScale, -0.06, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.restore();

    ctx2d.drawImage(this.canvas, 0, 0, tw, th);
  }
}

let singleton: SharedDiceEngine | null = null;
let failed = false;

export function getDiceEngine(): SharedDiceEngine | null {
  if (failed || !supportsWebGL2()) return null;
  if (!singleton) {
    try {
      singleton = new SharedDiceEngine();
    } catch {
      failed = true;
      return null;
    }
  }
  return singleton;
}
