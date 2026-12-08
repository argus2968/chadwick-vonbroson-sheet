/**
 * GpuFxStage: Unified WebGL2 Screen-Space Combat & Spell VFX Layer.
 * Mounted once at app root (`position: fixed; inset: 0; pointer-events: none`).
 * Sleeps at 0% CPU/GPU when idle and wakes instantly on `gpuBus.fireFx(...)`.
 *
 * Three GPU Passes:
 *  1. Procedural Shockwaves & Hexagonal Abjuration Shield Ward Domes (SDF fragment shader)
 *  2. Energy Projectiles, Rapier Arcs, Lightning Bolts & Green-Flame Ribbons (smooth ribbon strip)
 *  3. High-craft Physics Particles (sparks, rising embers, gold-leaf diamonds, ink splatters, rune motes)
 *
 * Every sequence adapts automatically to the active skin (`Paper`, `Dark`, `Grimoire`, `Vellum`)
 * and never smears opaque clutter across the central roll VerdictCrest.
 */
import { useEffect, useRef } from 'react';
import { reducedMotion } from '../fx';
import { usePrefs } from '../prefs';
import { gpuBus, type GpuFxCommand } from './fxBus';
import { compileProgram, currentSkin, skinIndex, supportsWebGL2, syncCanvasSize, type SkinId } from './gl';

const MAX_PARTICLES = 768;
const MAX_RINGS = 20;
const MAX_RIBBON_VERTS = 2800;

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  size: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
  shape: number; // 0=soft spark, 1=diamond/gold-leaf, 2=sharp ink/splatter, 3=ring mote
  rot: number;
  spin: number;
}

interface RingWave {
  x: number;
  y: number;
  age: number;
  life: number;
  maxR: number;
  r: number;
  g: number;
  b: number;
  style: number; // 0=energy shockwave, 1=hex shield dome, 2=halftone print ring, 3=runic brass ring
}

interface RibbonStroke {
  pts: { x: number; y: number }[];
  age: number;
  life: number;
  width: number;
  r: number;
  g: number;
  b: number;
  headSpeed: number; // draws progressively from 0..1 then fades
}

// ---- Pass 1: Procedural Shockwave / Hex Ward Dome Shader ----
const RING_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uRadius;
out vec2 vLocal;
void main() {
  vLocal = aCorner;
  vec2 px = uCenter + aCorner * uRadius;
  vec2 clip = (px / uRes) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
}`;

const RING_FRAG = `#version 300 es
precision highp float;
in vec2 vLocal;
out vec4 outColor;

uniform float uProgress; // 0..1
uniform vec3 uColor;
uniform float uStyle;    // 0=shockwave, 1=hex-shield, 2=halftone, 3=runic

/** Signed distance to a hexagonal lattice cell edge for Abjuration Shield domes. */
float hexEdge(vec2 p) {
  p *= 5.5;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float hex = max(abs(gv.x), dot(abs(gv), normalize(r)));
  return smoothstep(0.41, 0.48, hex);
}

void main() {
  float d = length(vLocal);
  if (d > 1.0) discard;
  float fade = (1.0 - uProgress) * (1.0 - uProgress);
  float alpha = 0.0;
  vec3 col = uColor;

  if (uStyle > 0.5 && uStyle < 1.5) {
    // Hexagonal Abjuration Shield Ward Dome!
    float dome = smoothstep(1.0, 0.62, d);
    float rim = exp(-pow((d - (0.35 + uProgress * 0.62)) * 12.0, 2.0));
    float hex = hexEdge(vLocal * (1.15 - uProgress * 0.25));
    float innerRim = exp(-pow((d - 0.88) * 18.0, 2.0)) * dome;
    alpha = (hex * dome * 0.62 + rim * 0.95 + innerRim * 0.55) * smoothstep(1.0, 0.15, uProgress);
    col = mix(uColor, vec3(0.82, 0.95, 1.0), rim * 0.72 + hex * 0.25);
  } else if (uStyle >= 1.5 && uStyle < 2.5) {
    // Paper Ben-Day Halftone Shockwave Ring
    float ringR = 0.18 + uProgress * 0.78;
    float band = exp(-pow((d - ringR) * 11.0, 2.0));
    vec2 cell = fract(vLocal * 13.0) - 0.5;
    float dots = smoothstep(0.42 * band, 0.1, length(cell));
    float outerInk = exp(-pow((d - ringR) * 32.0, 2.0));
    alpha = (dots * 0.78 + outerInk * 0.65) * fade;
  } else if (uStyle >= 2.5) {
    // Grimoire / Vellum Runic Engraved Ring
    float ringR = 0.16 + uProgress * 0.80;
    float main = exp(-pow((d - ringR) * 26.0, 2.0));
    float sub = exp(-pow((d - ringR * 0.84) * 34.0, 2.0));
    float ang = atan(vLocal.y, vLocal.x) + uProgress * 1.4;
    float ticks = step(0.58, fract(ang * 24.0 / 6.28318));
    alpha = (main * 0.95 + sub * ticks * 0.65) * fade;
    col = mix(uColor, vec3(1.0, 0.93, 0.72), main * 0.55);
  } else {
    // Clean Refractive Energy Shockwave
    float ringR = 0.15 + uProgress * 0.82;
    float band = exp(-pow((d - ringR) * 20.0, 2.0));
    float trail = exp(-pow((d - ringR * 0.88) * 14.0, 2.0)) * 0.45;
    alpha = (band + trail) * fade;
    col = mix(uColor, vec3(1.0), band * 0.5);
  }

  alpha = clamp(alpha, 0.0, 0.95);
  if (alpha < 0.008) discard;
  outColor = vec4(col * alpha, alpha);
}`;

// ---- Pass 2: Tapered Glowing Ribbon / Slash / Lightning Shader ----
const RIBBON_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;      // x = along stroke 0..1, y = across -1..1
layout(location = 2) in vec4 aColor;   // rgb + alpha
uniform vec2 uRes;
out vec2 vUv;
out vec4 vColor;
void main() {
  vUv = aUv;
  vColor = aColor;
  vec2 clip = (aPos / uRes) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
}`;

const RIBBON_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
uniform float uLightSkin;
out vec4 outColor;
void main() {
  float across = abs(vUv.y);
  float core = smoothstep(0.58, 0.0, across);
  float glow = exp(-across * across * 4.2);
  float taper = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float a = (glow * 0.72 + core * 0.45) * taper * vColor.a;
  if (a < 0.008) discard;
  // Light skins (Paper/Vellum): rich saturated pigment calligraphy; Dark skins: hot luminous plasma core
  vec3 hiCol = mix(vec3(1.0, 0.98, 0.92), vColor.rgb * 0.72, uLightSkin);
  vec3 col = mix(vColor.rgb, hiCol, core * (0.72 - uLightSkin * 0.25));
  outColor = vec4(col * a, a);
}`;

// ---- Pass 3: GPU Point-Sprite Physics Particles ----
const PART_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec2 aMeta; // x = shape, y = rot
uniform vec2 uRes;
uniform float uDpr;
out vec4 vColor;
out vec2 vMeta;
void main() {
  vec2 clip = (aPos / uRes) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = aSize * uDpr;
  vColor = aColor;
  vMeta = aMeta;
}`;

const PART_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vMeta;
out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vMeta.y), s = sin(vMeta.y);
  vec2 rp = mat2(c, -s, s, c) * p;
  float shape = vMeta.x;
  float alpha = 0.0;
  vec3 col = vColor.rgb;

  if (shape > 0.5 && shape < 1.5) {
    // Diamond / Gold-Leaf Flake
    float d = abs(rp.x) * 1.15 + abs(rp.y) * 0.82;
    alpha = smoothstep(0.95, 0.35, d);
    col = mix(col, vec3(1.0, 0.96, 0.82), smoothstep(0.55, 0.0, d) * 0.65);
  } else if (shape >= 1.5 && shape < 2.5) {
    // Crisp Ink Splatter / Print Dot
    float d = length(rp * vec2(1.0, 1.35));
    alpha = smoothstep(0.88, 0.55, d);
  } else if (shape >= 2.5) {
    // Hollow Arcane Rune Mote
    float d = length(p);
    alpha = exp(-pow((d - 0.58) * 5.0, 2.0)) + smoothstep(0.28, 0.0, d) * 0.65;
  } else {
    // Soft Luminous Spark / Ember
    float d = length(p);
    alpha = exp(-d * d * 4.2);
    col = mix(col, vec3(1.0, 0.97, 0.9), exp(-d * d * 10.0) * 0.72);
  }

  float a = alpha * vColor.a;
  if (a < 0.01) discard;
  outColor = vec4(col * a, a);
}`;

function themePalette(skin: SkinId, kind: GpuFxCommand['kind']): {
  primary: [number, number, number];
  secondary: [number, number, number];
  shape: number;
  ringStyle: number;
} {
  const ringStyle =
    kind === 'shield' ? 1 : skin === 'paper' ? 2 : skin === 'grimoire' || skin === 'vellum' ? 3 : 0;
  const shape = skin === 'vellum' ? 1 : skin === 'paper' ? 2 : 0;

  switch (kind) {
    case 'thunder':
      return { primary: [0.30, 0.72, 1.0], secondary: [0.82, 0.95, 1.0], shape: 0, ringStyle: 0 };
    case 'fire':
      return { primary: [0.22, 0.94, 0.54], secondary: [0.98, 0.82, 0.28], shape: 0, ringStyle };
    case 'psychic':
      return { primary: [0.76, 0.40, 1.0], secondary: [0.95, 0.72, 1.0], shape: 3, ringStyle: 0 };
    case 'shield':
      return { primary: [0.28, 0.68, 1.0], secondary: [0.96, 0.82, 0.42], shape: 1, ringStyle: 1 };
    case 'heal':
      return { primary: [0.24, 0.88, 0.66], secondary: [0.98, 0.86, 0.44], shape: 3, ringStyle };
    case 'crit':
      return skin === 'paper'
        ? { primary: [0.92, 0.24, 0.16], secondary: [0.96, 0.74, 0.16], shape: 2, ringStyle: 2 }
        : { primary: [1.0, 0.78, 0.26], secondary: [0.96, 0.30, 0.22], shape: skin === 'vellum' ? 1 : 0, ringStyle };
    case 'cloak-snap':
      return { primary: [0.44, 0.72, 0.98], secondary: [0.88, 0.86, 0.96], shape: 1, ringStyle: 0 };
    case 'damage-taken':
      return { primary: [0.92, 0.22, 0.18], secondary: [0.98, 0.56, 0.24], shape, ringStyle };
    case 'miss':
      return skin === 'paper' || skin === 'vellum'
        ? { primary: [0.42, 0.38, 0.34], secondary: [0.65, 0.58, 0.50], shape: 2, ringStyle }
        : { primary: [0.58, 0.62, 0.70], secondary: [0.78, 0.82, 0.90], shape: 0, ringStyle };
    case 'stealth':
      return { primary: [0.36, 0.46, 0.64], secondary: [0.72, 0.82, 0.96], shape: 3, ringStyle };
    case 'arcane':
      return { primary: [0.70, 0.44, 0.96], secondary: [0.95, 0.76, 0.34], shape: 3, ringStyle };
    case 'mod-spark':
      return skin === 'paper'
        ? { primary: [0.92, 0.62, 0.14], secondary: [0.90, 0.24, 0.16], shape: 2, ringStyle: 2 }
        : { primary: [1.0, 0.84, 0.36], secondary: [0.98, 0.94, 0.76], shape: 1, ringStyle: 3 };
    default: // melee
      return skin === 'vellum'
        ? { primary: [0.88, 0.22, 0.18], secondary: [0.92, 0.74, 0.28], shape: 1, ringStyle: 3 }
        : skin === 'grimoire'
          ? { primary: [0.96, 0.74, 0.30], secondary: [0.94, 0.32, 0.22], shape: 0, ringStyle: 3 }
          : skin === 'paper'
            ? { primary: [0.90, 0.24, 0.16], secondary: [0.16, 0.16, 0.16], shape: 2, ringStyle: 2 }
            : { primary: [0.96, 0.36, 0.26], secondary: [0.96, 0.84, 0.52], shape: 0, ringStyle: 0 };
  }
}

/** Build a smooth quadratic arc between two screen points. */
function arcPoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  lift: number,
  segs = 18,
  jitter = 0,
): { x: number; y: number }[] {
  const mx = (x0 + x1) * 0.5;
  const my = (y0 + y1) * 0.5 - lift;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const inv = 1 - t;
    let x = inv * inv * x0 + 2 * inv * t * mx + t * t * x1;
    let y = inv * inv * y0 + 2 * inv * t * my + t * t * y1;
    if (jitter > 0 && i > 0 && i < segs) {
      const j = (Math.random() - 0.5) * 2 * jitter * Math.sin(t * Math.PI);
      x += nx * j;
      y += ny * j;
    }
    pts.push({ x, y });
  }
  return pts;
}

/** Build an intertwined helical flame/arcane spiral ribbon between two points. */
function spiralArcPoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  lift: number,
  amp: number,
  phase: number,
  turns = 2.2,
  segs = 22,
): { x: number; y: number }[] {
  const mx = (x0 + x1) * 0.5;
  const my = (y0 + y1) * 0.5 - lift;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const inv = 1 - t;
    const wave = Math.sin(t * Math.PI * 2 * turns + phase) * amp * Math.sin(t * Math.PI);
    const x = inv * inv * x0 + 2 * inv * t * mx + t * t * x1 + nx * wave;
    const y = inv * inv * y0 + 2 * inv * t * my + t * t * y1 + ny * wave;
    pts.push({ x, y });
  }
  return pts;
}

/** Build a Persona/Hades sweeping crescent slash around a center impact point. */
function crescentSlashPoints(cx: number, cy: number, rx: number, ry: number, startAng: number, sweepAng: number, segs = 14) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startAng + sweepAng * t;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

export function GpuFxStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !supportsWebGL2()) return;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const ringProg = compileProgram(gl, RING_VERT, RING_FRAG);
    const ribProg = compileProgram(gl, RIBBON_VERT, RIBBON_FRAG);
    const partProg = compileProgram(gl, PART_VERT, PART_FRAG);
    if (!ringProg || !ribProg || !partProg) return;

    // Ring quad VAO
    const ringVao = gl.createVertexArray();
    const ringVbo = gl.createBuffer();
    gl.bindVertexArray(ringVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ringVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Dynamic Ribbon VAO (8 floats per vertex: x, y, u, v, r, g, b, a)
    const ribVao = gl.createVertexArray();
    const ribVbo = gl.createBuffer();
    const ribData = new Float32Array(MAX_RIBBON_VERTS * 8);
    gl.bindVertexArray(ribVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ribVbo);
    gl.bufferData(gl.ARRAY_BUFFER, ribData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);

    // Dynamic Particle VAO (9 floats per particle: x, y, size, r, g, b, a, shape, rot)
    const partVao = gl.createVertexArray();
    const partVbo = gl.createBuffer();
    const partData = new Float32Array(MAX_PARTICLES * 9);
    gl.bindVertexArray(partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
    gl.bufferData(gl.ARRAY_BUFFER, partData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 36, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 36, 28);
    gl.bindVertexArray(null);

    // Pre-allocated particle pool (zero GC churn)
    const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
      alive: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      drag: 0.94,
      gravity: 0,
      size: 8,
      age: 0,
      life: 0.5,
      r: 1,
      g: 1,
      b: 1,
      shape: 0,
      rot: 0,
      spin: 0,
    }));
    let cursor = 0;
    const rings: RingWave[] = [];
    const ribbons: RibbonStroke[] = [];

    const spawnParticle = (p: Omit<Particle, 'alive' | 'age'>) => {
      const slot = particles[cursor]!;
      cursor = (cursor + 1) % MAX_PARTICLES;
      Object.assign(slot, p, { alive: true, age: 0 });
    };

    const spawnBurst = (
      x: number,
      y: number,
      count: number,
      c1: [number, number, number],
      c2: [number, number, number],
      opts: { speed?: number; size?: number; life?: number; gravity?: number; shape?: number; spread?: number } = {},
    ) => {
      const spd = opts.speed ?? 320;
      const sz = opts.size ?? 11;
      const lf = opts.life ?? 0.52;
      const grav = opts.gravity ?? 180;
      const sh = opts.shape ?? 0;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const mag = spd * (0.28 + Math.random() * 0.85);
        const mixT = Math.random();
        spawnParticle({
          x: x + (Math.random() - 0.5) * (opts.spread ?? 16),
          y: y + (Math.random() - 0.5) * (opts.spread ?? 16),
          vx: Math.cos(ang) * mag,
          vy: Math.sin(ang) * mag - (grav < 0 ? 40 : 25),
          drag: 0.92 + Math.random() * 0.04,
          gravity: grav,
          size: sz * (0.55 + Math.random() * 0.85),
          life: lf * (0.65 + Math.random() * 0.65),
          r: c1[0] * (1 - mixT) + c2[0] * mixT,
          g: c1[1] * (1 - mixT) + c2[1] * mixT,
          b: c1[2] * (1 - mixT) + c2[2] * mixT,
          shape: sh,
          rot: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 9,
        });
      }
    };

    let raf = 0;
    let lastTs = 0;
    let disposed = false;

    const wake = () => {
      if (raf || disposed) return;
      lastTs = performance.now();
      raf = window.requestAnimationFrame(loop);
    };

    const pushRing = (r: RingWave) => {
      if (rings.length < MAX_RINGS) rings.push(r);
    };

    const handleCmd = (cmd: GpuFxCommand) => {
      const vfx = usePrefs.getState().vfxLevel;
      if (reducedMotion() || vfx === 'off') return;
      const skin = currentSkin();
      const pal = themePalette(skin, cmd.kind);
      const scale = (cmd.intensity ?? 1) * (vfx === 'subtle' ? 0.5 : 1);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const to = cmd.to ?? { x: vw * 0.5, y: vh * 0.36 };
      const from = cmd.from ?? { x: vw * 0.5, y: vh * 0.78 };

      // Fast subtle golden convergence pop for BG3 modifier additions on VerdictCrest
      if (cmd.kind === 'mod-spark') {
        pushRing({
          x: to.x,
          y: to.y,
          age: 0,
          life: 0.34,
          maxR: 62 * scale,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          style: pal.ringStyle,
        });
        spawnBurst(to.x, to.y, 14, pal.primary, pal.secondary, {
          speed: 145,
          size: 8.5,
          life: 0.36,
          gravity: -55,
          shape: pal.shape,
          spread: 26,
        });
        wake();
        return;
      }

      // 1. Expanding Rings & Ward Domes
      if (cmd.kind === 'shield') {
        pushRing({
          x: to.x,
          y: to.y,
          age: 0,
          life: 0.82,
          maxR: 130 * scale,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          style: 1,
        });
        pushRing({
          x: to.x,
          y: to.y,
          age: -0.05,
          life: 0.64,
          maxR: 92 * scale,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          style: 3,
        });
      } else if (cmd.kind === 'crit') {
        pushRing({
          x: to.x,
          y: to.y,
          age: 0,
          life: 0.78,
          maxR: 255 * scale,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          style: pal.ringStyle,
        });
        pushRing({
          x: to.x,
          y: to.y,
          age: -0.055,
          life: 0.64,
          maxR: 175 * scale,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          style: 0,
        });
      } else if (cmd.kind === 'psychic') {
        // Triple concentric psychic ripple distortion
        for (let k = 0; k < 3; k++) {
          pushRing({
            x: to.x,
            y: to.y,
            age: -k * 0.07,
            life: 0.56,
            maxR: (95 + k * 42) * scale,
            r: k % 2 === 0 ? pal.primary[0] : pal.secondary[0],
            g: k % 2 === 0 ? pal.primary[1] : pal.secondary[1],
            b: k % 2 === 0 ? pal.primary[2] : pal.secondary[2],
            style: 0,
          });
        }
      } else if (cmd.kind === 'thunder') {
        // Primary sonic shockwave + secondary booming ring
        pushRing({
          x: to.x,
          y: to.y,
          age: 0,
          life: 0.58,
          maxR: 158 * scale,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          style: 0,
        });
        pushRing({
          x: to.x,
          y: to.y,
          age: -0.08,
          life: 0.52,
          maxR: 112 * scale,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          style: pal.ringStyle,
        });
      } else {
        pushRing({
          x: to.x,
          y: to.y,
          age: 0,
          life: cmd.kind === 'miss' ? 0.32 : 0.58,
          maxR: (cmd.kind === 'miss' ? 78 : 140) * scale,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          style: pal.ringStyle,
        });
      }

      // 2. Multi-Layered Spell Ribbons, Crescent Slashes & Forked Lightning
      if (cmd.kind === 'melee' || cmd.kind === 'crit') {
        // Tapered steel thrust from card/stage to target
        ribbons.push({
          pts: arcPoints(from.x, from.y, to.x, to.y, 48, 16, 0),
          age: 0,
          life: 0.36,
          width: cmd.kind === 'crit' ? 15 : 10,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 4.8,
        });
        // Persona/Hades sweeping crescent slash through the target
        ribbons.push({
          pts: crescentSlashPoints(to.x, to.y, cmd.kind === 'crit' ? 92 : 68, cmd.kind === 'crit' ? 56 : 42, -2.35, 2.5, 16),
          age: -0.04,
          life: 0.34,
          width: cmd.kind === 'crit' ? 20 : 12,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          headSpeed: 6.5,
        });
        // Crisp counter-diagonal finishing cut
        ribbons.push({
          pts: arcPoints(to.x - 64, to.y + 38, to.x + 68, to.y - 42, 16, 12, 0),
          age: -0.075,
          life: 0.32,
          width: cmd.kind === 'crit' ? 16 : 9,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 7.2,
        });
        // Crit showstopper: third golden cross-slash completing an unmistakable X-strike!
        if (cmd.kind === 'crit') {
          ribbons.push({
            pts: arcPoints(to.x - 68, to.y - 42, to.x + 72, to.y + 44, -14, 12, 0),
            age: -0.11,
            life: 0.38,
            width: 18,
            r: 1.0,
            g: 0.90,
            b: 0.44,
            headSpeed: 7.5,
          });
        }
      } else if (cmd.kind === 'thunder') {
        // Primary jagged storm bolt + secondary twin arc + 2 forked side-branches!
        const mainBolt = arcPoints(from.x, from.y, to.x, to.y, 34, 18, 28);
        ribbons.push({
          pts: mainBolt,
          age: 0,
          life: 0.44,
          width: 12,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 7.5,
        });
        ribbons.push({
          pts: arcPoints(from.x, from.y, to.x, to.y, -18, 16, 36),
          age: -0.025,
          life: 0.38,
          width: 6.5,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          headSpeed: 8.2,
        });
        // Forked secondary lightning sub-branches shooting off mid-bolt!
        const midA = mainBolt[Math.floor(mainBolt.length * 0.45)]!;
        const midB = mainBolt[Math.floor(mainBolt.length * 0.72)]!;
        ribbons.push({
          pts: arcPoints(midA.x, midA.y, midA.x + 78, midA.y - 54, 12, 8, 18),
          age: -0.04,
          life: 0.3,
          width: 4.5,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          headSpeed: 9.0,
        });
        ribbons.push({
          pts: arcPoints(midB.x, midB.y, midB.x - 68, midB.y + 46, -10, 8, 16),
          age: -0.06,
          life: 0.28,
          width: 4.0,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 9.2,
        });
      } else if (cmd.kind === 'fire') {
        // Twin intertwined emerald-jade & molten-gold spiraling Green-Flame ribbons!
        ribbons.push({
          pts: spiralArcPoints(from.x, from.y, to.x, to.y, 84, 24, 0, 2.3, 24),
          age: 0,
          life: 0.52,
          width: 14,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 4.0,
        });
        ribbons.push({
          pts: spiralArcPoints(from.x, from.y, to.x, to.y, 78, 22, Math.PI, 2.3, 24),
          age: -0.03,
          life: 0.48,
          width: 9,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          headSpeed: 4.2,
        });
        // Dramatic leaping flame arc to secondary foe (Foe 1 -> Foe 2)!
        if (cmd.chainTo) {
          ribbons.push({
            pts: spiralArcPoints(to.x, to.y, cmd.chainTo.x, cmd.chainTo.y, 58, 16, 0.4, 1.8, 18),
            age: -0.13,
            life: 0.46,
            width: 12,
            r: pal.primary[0],
            g: pal.primary[1],
            b: pal.primary[2],
            headSpeed: 4.8,
          });
          ribbons.push({
            pts: arcPoints(to.x, to.y, cmd.chainTo.x, cmd.chainTo.y, 44, 14, 7),
            age: -0.15,
            life: 0.42,
            width: 7,
            r: pal.secondary[0],
            g: pal.secondary[1],
            b: pal.secondary[2],
            headSpeed: 5.4,
          });
          pushRing({
            x: cmd.chainTo.x,
            y: cmd.chainTo.y,
            age: -0.18,
            life: 0.54,
            maxR: 118 * scale,
            r: pal.primary[0],
            g: pal.primary[1],
            b: pal.primary[2],
            style: pal.ringStyle,
          });
          spawnBurst(cmd.chainTo.x, cmd.chainTo.y, 38, pal.primary, pal.secondary, {
            speed: 230,
            size: 12,
            life: 0.68,
            gravity: -145,
            shape: 0,
            spread: 20,
          });
        }
      } else if (cmd.kind === 'psychic' || cmd.kind === 'arcane') {
        ribbons.push({
          pts: spiralArcPoints(from.x, from.y, to.x, to.y, 68, 18, 0, 1.8, 22),
          age: 0,
          life: 0.46,
          width: 11,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 4.6,
        });
        ribbons.push({
          pts: spiralArcPoints(from.x, from.y, to.x, to.y, 68, 14, Math.PI, 1.8, 20),
          age: -0.04,
          life: 0.42,
          width: 6.5,
          r: pal.secondary[0],
          g: pal.secondary[1],
          b: pal.secondary[2],
          headSpeed: 5.0,
        });
      }

      // 3. Tailored Physics Particle Bursts
      if (cmd.kind === 'crit') {
        spawnBurst(to.x, to.y, Math.round(96 * scale), pal.primary, pal.secondary, {
          speed: 480,
          size: 16,
          life: 0.78,
          gravity: 210,
          shape: pal.shape,
          spread: 32,
        });
        // Secondary shimmering diamond gold-leaf shower
        spawnBurst(to.x, to.y, 32, [1.0, 0.92, 0.55], [1.0, 0.76, 0.25], {
          speed: 260,
          size: 11,
          life: 0.86,
          gravity: 90,
          shape: 1,
          spread: 44,
        });
      } else if (cmd.kind === 'fire') {
        spawnBurst(to.x, to.y, 62, pal.primary, pal.secondary, {
          speed: 255,
          size: 13.5,
          life: 0.8,
          gravity: -165, // buoyant rising emerald-gold embers!
          shape: 0,
          spread: 26,
        });
      } else if (cmd.kind === 'thunder') {
        spawnBurst(to.x, to.y, 52, pal.primary, pal.secondary, {
          speed: 380,
          size: 12,
          life: 0.5,
          gravity: 110,
          shape: 0,
          spread: 28,
        });
        spawnBurst(to.x, to.y, 20, pal.secondary, [1, 1, 1], {
          speed: 240,
          size: 10,
          life: 0.42,
          gravity: 40,
          shape: 1,
          spread: 34,
        });
      } else if (cmd.kind === 'psychic') {
        // Shattering amethyst prism crystal shards + floating rune motes
        spawnBurst(to.x, to.y, 34, pal.primary, pal.secondary, {
          speed: 290,
          size: 13,
          life: 0.62,
          gravity: 65,
          shape: 1,
          spread: 28,
        });
        spawnBurst(to.x, to.y, 20, pal.secondary, pal.primary, {
          speed: 145,
          size: 11,
          life: 0.76,
          gravity: -55,
          shape: 3,
          spread: 36,
        });
      } else if (cmd.kind === 'heal') {
        spawnBurst(to.x, to.y, 44, pal.primary, pal.secondary, {
          speed: 155,
          size: 12.5,
          life: 0.88,
          gravity: -135,
          shape: 3,
          spread: 46,
        });
      } else if (cmd.kind === 'shield') {
        spawnBurst(to.x, to.y, 44, pal.primary, pal.secondary, {
          speed: 245,
          size: 12,
          life: 0.6,
          gravity: 25,
          shape: 1,
          spread: 38,
        });
      } else if (cmd.kind === 'cloak-snap') {
        spawnBurst(to.x, to.y, 48, pal.primary, pal.secondary, {
          speed: 285,
          size: 12.5,
          life: 0.65,
          gravity: 40,
          shape: 1,
          spread: 50,
        });
      } else if (cmd.kind === 'miss') {
        spawnBurst(to.x, to.y, 12, pal.primary, pal.secondary, {
          speed: 150,
          size: 7,
          life: 0.3,
          gravity: 90,
          shape: pal.shape,
        });
      } else {
        spawnBurst(to.x, to.y, Math.round(44 * scale), pal.primary, pal.secondary, {
          speed: 330,
          size: 11.5,
          life: 0.56,
          gravity: 165,
          shape: pal.shape,
          spread: 22,
        });
      }

      wake();
    };

    const unsub = gpuBus.onFx(handleCmd);

    const loop = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const { w, h, dpr } = syncCanvasSize(canvas, 2);
      const cssW = w / dpr;
      const cssH = h / dpr;

      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const skin = skinIndex();
      // Light skins (`paper`, `vellum`) use standard premultiplied alpha so dark/vermilion/gold ink pops cleanly;
      // dark skins (`dark`, `grimoire`) use additive glow!
      const isLightSkin = skin === 0 || skin === 3;
      gl.enable(gl.BLEND);
      if (isLightSkin) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendFunc(gl.ONE, gl.ONE);
      }

      let activeCount = 0;

      // ---- Render Pass 1: Rings & Hex Ward Domes ----
      if (rings.length > 0) {
        gl.useProgram(ringProg.program);
        gl.bindVertexArray(ringVao);
        gl.uniform2f(ringProg.u('uRes'), cssW, cssH);
        for (let i = rings.length - 1; i >= 0; i--) {
          const rg = rings[i]!;
          rg.age += dt;
          if (rg.age >= rg.life) {
            rings.splice(i, 1);
            continue;
          }
          activeCount++;
          if (rg.age < 0) continue;
          const p = rg.age / rg.life;
          gl.uniform2f(ringProg.u('uCenter'), rg.x, rg.y);
          gl.uniform1f(ringProg.u('uRadius'), rg.maxR);
          gl.uniform1f(ringProg.u('uProgress'), p);
          gl.uniform3f(ringProg.u('uColor'), rg.r, rg.g, rg.b);
          gl.uniform1f(ringProg.u('uStyle'), rg.style);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      // ---- Render Pass 2: Energy Ribbons & Lightning Bolts ----
      if (ribbons.length > 0) {
        let vIdx = 0;
        const pushVert = (x: number, y: number, u: number, v: number, r: number, g: number, b: number, a: number) => {
          if (vIdx >= MAX_RIBBON_VERTS) return;
          const o = vIdx * 8;
          ribData[o] = x;
          ribData[o + 1] = y;
          ribData[o + 2] = u;
          ribData[o + 3] = v;
          ribData[o + 4] = r;
          ribData[o + 5] = g;
          ribData[o + 6] = b;
          ribData[o + 7] = a;
          vIdx++;
        };

        for (let i = ribbons.length - 1; i >= 0; i--) {
          const rb = ribbons[i]!;
          rb.age += dt;
          if (rb.age >= rb.life) {
            ribbons.splice(i, 1);
            continue;
          }
          activeCount++;
          if (rb.age < 0) continue;
          const prog = rb.age / rb.life;
          const head = Math.min(1, prog * rb.headSpeed);
          const alpha = Math.pow(1 - prog, 1.35);
          const pts = rb.pts;
          const segCount = Math.max(1, Math.floor((pts.length - 1) * head));

          for (let s = 0; s < segCount; s++) {
            const p0 = pts[s]!;
            const p1 = pts[s + 1]!;
            const dx = p1.x - p0.x;
            const dy = p1.y - p0.y;
            const len = Math.max(0.001, Math.hypot(dx, dy));
            const nx = (-dy / len) * rb.width * (1 - prog * 0.35);
            const ny = (dx / len) * rb.width * (1 - prog * 0.35);
            const u0 = s / Math.max(1, pts.length - 1);
            const u1 = (s + 1) / Math.max(1, pts.length - 1);

            pushVert(p0.x - nx, p0.y - ny, u0, -1, rb.r, rb.g, rb.b, alpha);
            pushVert(p0.x + nx, p0.y + ny, u0, 1, rb.r, rb.g, rb.b, alpha);
            pushVert(p1.x - nx, p1.y - ny, u1, -1, rb.r, rb.g, rb.b, alpha);
            pushVert(p1.x - nx, p1.y - ny, u1, -1, rb.r, rb.g, rb.b, alpha);
            pushVert(p0.x + nx, p0.y + ny, u0, 1, rb.r, rb.g, rb.b, alpha);
            pushVert(p1.x + nx, p1.y + ny, u1, 1, rb.r, rb.g, rb.b, alpha);
          }
        }

        if (vIdx > 0) {
          gl.useProgram(ribProg.program);
          gl.bindVertexArray(ribVao);
          gl.uniform2f(ribProg.u('uRes'), cssW, cssH);
          gl.uniform1f(ribProg.u('uLightSkin'), isLightSkin ? 1.0 : 0.0);
          gl.bindBuffer(gl.ARRAY_BUFFER, ribVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribData.subarray(0, vIdx * 8));
          gl.drawArrays(gl.TRIANGLES, 0, vIdx);
        }
      }

      // ---- Render Pass 3: Physics Particles ----
      let pCount = 0;
      const dragPow = dt * 60;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i]!;
        if (!p.alive) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.alive = false;
          continue;
        }
        activeCount++;
        const damp = Math.pow(p.drag, dragPow);
        p.vx *= damp;
        p.vy = p.vy * damp + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;

        const t = p.age / p.life;
        const alpha = t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 1.5);
        const o = pCount * 9;
        partData[o] = p.x;
        partData[o + 1] = p.y;
        partData[o + 2] = p.size * (1 - t * 0.45);
        partData[o + 3] = p.r;
        partData[o + 4] = p.g;
        partData[o + 5] = p.b;
        partData[o + 6] = alpha;
        partData[o + 7] = p.shape;
        partData[o + 8] = p.rot;
        pCount++;
      }

      if (pCount > 0) {
        gl.useProgram(partProg.program);
        gl.bindVertexArray(partVao);
        gl.uniform2f(partProg.u('uRes'), cssW, cssH);
        gl.uniform1f(partProg.u('uDpr'), dpr);
        gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, partData.subarray(0, pCount * 9));
        gl.drawArrays(gl.POINTS, 0, pCount);
      }

      gl.bindVertexArray(null);

      if (activeCount > 0) {
        raf = window.requestAnimationFrame(loop);
      } else {
        raf = 0;
      }
    };

    return () => {
      disposed = true;
      unsub();
      window.cancelAnimationFrame(raf);
      gl.deleteVertexArray(ringVao);
      gl.deleteBuffer(ringVbo);
      gl.deleteVertexArray(ribVao);
      gl.deleteBuffer(ribVbo);
      gl.deleteVertexArray(partVao);
      gl.deleteBuffer(partVbo);
      ringProg.dispose();
      ribProg.dispose();
      partProg.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="gpu-fx-stage" aria-hidden="true" />;
}
