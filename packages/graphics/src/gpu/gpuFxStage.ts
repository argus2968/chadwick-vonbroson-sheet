/**
 * GpuFxStage (`mountGpuFxStage`): Unified WebGL2 Screen-Space Combat & Spell VFX Layer.
 *
 * - Sleeps at 0% CPU/GPU when idle (`data-fx-active="false"`), wakes on `gpuBus.fireFx(...)`
 * - Standee-to-Standee `[data-standee-id]` trajectories
 * - Arcane-grade 2D-over-3D painted/inked VFX (confident brushwork, pitch-black ink contours,
 *   hard offset cast shadows, Hextech geometric rings, elemental slashes & chalk sparks)
 * - NEVER fires offensive hit lightning or heavy slashes on `miss` / Nat 1
 * - 45ms crit hit-stop + mandatory telemetry attributes on `[data-testid="gpu-fx-canvas"]`
 */
import { reducedMotion } from '../fx/step';
import { DEFAULT_GRAPHICS_PREFS, type GraphicsPrefs, type ThemeId } from '../types';
import { centerOf, gpuBus, standeeCenterOf, type GpuFxCommand, type ScreenPt } from './fxBus';
import { compileProgram, currentSkin, skinIndex, supportsWebGL2, syncCanvasSize } from './gl';

const MAX_PARTICLES = 768;
const MAX_RINGS = 20;
const MAX_RIBBON_VERTS = 4800;

export interface GpuFxStageHandle {
  fire(cmd: GpuFxCommand): void;
  getTelemetry(): {
    seq: number;
    kind: string;
    from: string;
    to: string;
    active: boolean;
    hitstopMs: number;
  };
  dispose(): void;
}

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
  shape: number;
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
  style: number;
}

interface RibbonStroke {
  pts: { x: number; y: number }[];
  age: number;
  life: number;
  width: number;
  r: number;
  g: number;
  b: number;
  headSpeed: number;
}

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

uniform float uProgress;
uniform vec3 uColor;
uniform float uStyle;

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float hexEdge(vec2 p) {
  p *= 5.6;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float hex = max(abs(gv.x), dot(abs(gv), normalize(r)));
  return smoothstep(0.415, 0.465, hex);
}

void main() {
  float d = length(vLocal);
  if (d > 1.0) discard;
  float fade = smoothstep(1.0, 0.14, uProgress);
  float alpha = 0.0;
  vec3 col = uColor;
  vec3 ink = vec3(0.03, 0.03, 0.05);

  if (uStyle > 0.5 && uStyle < 1.5) {
    float dome = smoothstep(0.98, 0.76, d) * smoothstep(0.28, 0.56, d);
    float ringR = 0.32 + uProgress * 0.64;
    float hex = hexEdge(vLocal * (1.14 - uProgress * 0.22));
    float hardRim = smoothstep(0.042, 0.012, abs(d - ringR));
    float inkRim = smoothstep(0.068, 0.042, abs(d - ringR)) * (1.0 - hardRim);
    alpha = clamp((hex * dome * 0.52 + hardRim * 0.82 + inkRim * 0.68) * fade, 0.0, 0.82);
    col = mix(uColor, vec3(0.86, 0.98, 1.0), hardRim * 0.65 + hex * 0.25);
    col = mix(col, ink, inkRim * 0.85);
  } else if (uStyle >= 2.5) {
    float ringR = 0.36 + uProgress * 0.58;
    float band = smoothstep(0.09, 0.0, abs(d - ringR));
    float dots = 0.0;
    if (band > 0.03) {
      vec2 rp = rot2(0.785398) * vLocal;
      vec2 cell = fract(rp * 13.0) - 0.5;
      float rDot = band * 0.42;
      dots = smoothstep(rDot + 0.06, max(0.0, rDot - 0.06), length(cell)) * smoothstep(0.03, 0.16, band);
    }
    float main = smoothstep(0.022, 0.008, abs(d - ringR));
    float inkBorder = smoothstep(0.042, 0.022, abs(d - ringR)) * (1.0 - main);
    float ang = atan(vLocal.y, vLocal.x) + uProgress * 1.1;
    float ticks = step(0.66, fract(ang * 16.0 / 6.28318)) * smoothstep(0.030, 0.010, abs(d - ringR * 0.86));
    alpha = clamp((dots * 0.62 + main * 0.84 + inkBorder * 0.78 + ticks * 0.56) * fade, 0.0, 0.84);
    col = mix(uColor, vec3(1.0, 0.94, 0.74), main * 0.55);
    col = mix(col, ink, inkBorder * 0.88);
  } else {
    float ringR = 0.36 + uProgress * 0.58;
    float band = smoothstep(0.10, 0.0, abs(d - ringR));
    float dots = 0.0;
    if (band > 0.03) {
      vec2 rp = rot2(0.785398) * vLocal;
      vec2 cell = fract(rp * 13.5) - 0.5;
      float rDot = band * 0.44;
      dots = smoothstep(rDot + 0.06, max(0.0, rDot - 0.06), length(cell)) * smoothstep(0.03, 0.16, band);
    }
    float crispRim = smoothstep(0.022, 0.008, abs(d - ringR));
    float inkRim = smoothstep(0.044, 0.022, abs(d - ringR)) * (1.0 - crispRim);
    alpha = clamp((dots * 0.68 + crispRim * 0.86 + inkRim * 0.80) * fade, 0.0, 0.86);
    col = mix(uColor, vec3(1.0, 0.98, 0.92), crispRim * 0.58);
    col = mix(col, ink, inkRim * 0.90);
  }

  if (alpha < 0.01) discard;
  outColor = vec4(col * alpha, alpha);
}`;

const RIBBON_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec4 aColor;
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

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  return fract(p * (p + p));
}

void main() {
  float taper = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
  float brushEdge = (hash11(floor(vUv.x * 42.0)) - 0.5) * 0.08 * (1.0 - vUv.x);
  float across = abs(vUv.y) / max(taper, 0.08) + brushEdge;

  if (across > 0.98) discard;

  if (vColor.r < -0.1) {
    float sa = smoothstep(0.98, 0.78, across) * vColor.a * 0.90;
    if (sa < 0.01) discard;
    vec3 shCol = vec3(0.0196, 0.0275, 0.0549); // #05070e pitch-black cast shadow
    outColor = vec4(shCol * sa, sa);
    return;
  }

  float outerMask = smoothstep(0.98, 0.84, across);
  float fillMask = smoothstep(0.66, 0.52, across);
  float coreMask = smoothstep(0.32, 0.16, across);

  vec3 inkCol = vec3(0.0196, 0.0275, 0.0549); // #05070e pitch-black ink contour
  vec3 hiCol = mix(vec3(1.0, 0.98, 0.88), vec3(1.0, 0.96, 0.80), uLightSkin);

  vec3 col = mix(inkCol, vColor.rgb, fillMask);
  col = mix(col, hiCol, coreMask * 0.92);

  float a = outerMask * vColor.a;
  if (a < 0.01) discard;
  outColor = vec4(col * a, a);
}`;

const PART_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec2 aMeta;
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
  float inkMask = 0.0;
  vec3 col = vColor.rgb;
  vec3 ink = vec3(0.03, 0.028, 0.042);

  if (shape > 0.5 && shape < 1.5) {
    float d = abs(rp.x) * 1.18 + abs(rp.y) * 0.84;
    alpha = smoothstep(0.95, 0.82, d);
    inkMask = smoothstep(0.66, 0.78, d);
    col = mix(col, vec3(1.0, 0.97, 0.86), step(0.0, rp.x - rp.y) * 0.42);
  } else if (shape >= 1.5 && shape < 2.5) {
    float d = length(rp * vec2(1.0, 1.28));
    alpha = smoothstep(0.90, 0.76, d);
    inkMask = smoothstep(0.64, 0.76, d);
  } else if (shape >= 2.5) {
    float d = max(abs(rp.x), abs(rp.x) * 0.5 + abs(rp.y) * 0.866);
    float outer = smoothstep(0.92, 0.78, d);
    float hole = smoothstep(0.44, 0.56, d);
    alpha = outer * hole;
    inkMask = smoothstep(0.70, 0.80, d);
  } else {
    vec2 ap = abs(rp);
    float star = min(ap.x * 2.4 + ap.y * 0.72, ap.y * 2.4 + ap.x * 0.72);
    alpha = smoothstep(0.96, 0.82, star);
    inkMask = smoothstep(0.62, 0.76, star);
    col = mix(col, vec3(1.0, 0.98, 0.90), smoothstep(0.45, 0.18, star) * 0.75);
  }

  col = mix(col, ink, inkMask * 0.88);
  float a = alpha * vColor.a;
  if (a < 0.01) discard;
  outColor = vec4(col * a, a);
}`;

function themePalette(
  skin: ThemeId,
  kind: GpuFxCommand['kind'],
): {
  primary: [number, number, number];
  secondary: [number, number, number];
  shape: number;
  ringStyle: number;
} {
  const ringStyle = kind === 'shield' ? 1 : skin === 'grimoire' || skin === 'vellum' ? 3 : 2;
  const shape = skin === 'vellum' ? 1 : skin === 'paper' ? 2 : 0;

  switch (kind) {
    case 'thunder':
      return { primary: [0.22, 0.82, 1.0], secondary: [1.0, 0.94, 0.34], shape: 0, ringStyle: 2 };
    case 'fire':
      return { primary: [0.18, 0.96, 0.58], secondary: [1.0, 0.84, 0.24], shape: 0, ringStyle };
    case 'psychic':
      return { primary: [0.78, 0.38, 1.0], secondary: [1.0, 0.72, 0.98], shape: 3, ringStyle: 2 };
    case 'shield':
      return { primary: [0.24, 0.86, 1.0], secondary: [1.0, 0.84, 0.36], shape: 1, ringStyle: 1 };
    case 'heal':
      return { primary: [0.20, 0.92, 0.68], secondary: [1.0, 0.88, 0.38], shape: 3, ringStyle };
    case 'crit':
      return skin === 'paper'
        ? { primary: [0.92, 0.20, 0.14], secondary: [0.98, 0.78, 0.14], shape: 0, ringStyle: 2 }
        : { primary: [1.0, 0.82, 0.22], secondary: [0.98, 0.28, 0.20], shape: 0, ringStyle: 3 };
    case 'cloak-snap':
      return { primary: [0.24, 0.86, 1.0], secondary: [0.96, 0.34, 0.32], shape: 1, ringStyle: 2 };
    case 'damage-taken':
      return { primary: [0.94, 0.18, 0.16], secondary: [1.0, 0.62, 0.20], shape, ringStyle };
    case 'miss':
      return skin === 'paper' || skin === 'vellum'
        ? { primary: [0.42, 0.39, 0.36], secondary: [0.64, 0.60, 0.54], shape: 2, ringStyle }
        : { primary: [0.58, 0.66, 0.78], secondary: [0.84, 0.88, 0.96], shape: 2, ringStyle };
    case 'stealth':
      return { primary: [0.20, 0.78, 0.96], secondary: [0.10, 0.18, 0.42], shape: 2, ringStyle: 2 };
    case 'arcane':
      return { primary: [0.74, 0.42, 1.0], secondary: [0.98, 0.80, 0.28], shape: 3, ringStyle };
    case 'mod-spark':
      return skin === 'paper'
        ? { primary: [0.94, 0.66, 0.12], secondary: [0.90, 0.22, 0.14], shape: 0, ringStyle: 2 }
        : { primary: [1.0, 0.84, 0.32], secondary: [0.24, 0.90, 0.84], shape: 0, ringStyle: 3 };
    default:
      return skin === 'vellum'
        ? { primary: [0.88, 0.20, 0.16], secondary: [0.94, 0.76, 0.24], shape: 1, ringStyle: 3 }
        : skin === 'grimoire'
          ? { primary: [0.98, 0.76, 0.26], secondary: [0.96, 0.28, 0.20], shape: 0, ringStyle: 3 }
          : skin === 'paper'
            ? { primary: [0.90, 0.22, 0.14], secondary: [0.96, 0.78, 0.18], shape: 2, ringStyle: 2 }
            : { primary: [0.98, 0.34, 0.24], secondary: [0.24, 0.92, 0.84], shape: 0, ringStyle: 2 };
  }
}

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

function crescentSlashPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startAng: number,
  sweepAng: number,
  segs = 14,
) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startAng + sweepAng * t;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

/** Confident stepped comic lightning bolt (crisp geometric elbows, zero messy thin jitter). */
function steppedBoltPoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  amp: number,
  steps = 7,
  phase = 1,
): { x: number; y: number }[] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const pts: { x: number; y: number }[] = [{ x: x0, y: y0 }];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const env = Math.sin(t * Math.PI);
    const dir = (i % 2 === 0 ? 1 : -1) * phase;
    const offset = amp * env * dir * (0.72 + ((i * 37) % 5) * 0.08);
    pts.push({
      x: x0 + dx * t + nx * offset,
      y: y0 + dy * t + ny * offset,
    });
  }
  pts.push({ x: x1, y: y1 });
  return pts;
}

function resolvePoints(cmd: GpuFxCommand): { from: ScreenPt; to: ScreenPt } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

  const fromPt =
    cmd.from ??
    standeeCenterOf(cmd.fromStandeeId) ??
    centerOf('[data-standee-role="hero"]') ??
    { x: vw * 0.5, y: vh * 0.72 };

  const toPt =
    cmd.to ??
    standeeCenterOf(cmd.toStandeeId) ??
    centerOf('[data-standee-role="enemy"][data-targeted="true"]') ??
    centerOf('[data-standee-role="enemy"]') ??
    { x: vw * 0.5, y: vh * 0.36 };

  return { from: fromPt, to: toPt };
}

export function mountGpuFxStage(
  canvas: HTMLCanvasElement,
  getPrefs: () => GraphicsPrefs = () => DEFAULT_GRAPHICS_PREFS,
): GpuFxStageHandle {
  if (!canvas.getAttribute('data-testid')) canvas.setAttribute('data-testid', 'gpu-fx-canvas');
  canvas.style.pointerEvents = 'none';

  let seq = Number(canvas.dataset.lastFxSeq ?? 0) || 0;
  let lastKind = canvas.dataset.lastFxKind ?? '';
  let lastFrom = canvas.dataset.lastFxFrom ?? '';
  let lastTo = canvas.dataset.lastFxTo ?? '';
  let lastHitstopMs = Number(canvas.dataset.lastHitstopMs ?? 0) || 0;
  let fxActive = false;

  const syncTelemetry = (active: boolean) => {
    fxActive = active;
    canvas.dataset.lastFxSeq = String(seq);
    canvas.dataset.lastFxKind = lastKind;
    canvas.dataset.lastFxFrom = lastFrom;
    canvas.dataset.lastFxTo = lastTo;
    canvas.dataset.lastHitstopMs = String(lastHitstopMs);
    canvas.dataset.fxActive = active ? 'true' : 'false';
  };

  syncTelemetry(false);

  const recordCmdTelemetry = (cmd: GpuFxCommand, from: ScreenPt, to: ScreenPt) => {
    if (cmd.kind === 'mod-spark') return;
    seq += 1;
    lastKind = cmd.kind;
    lastFrom = `${Math.round(from.x)},${Math.round(from.y)}`;
    lastTo = `${Math.round(to.x)},${Math.round(to.y)}`;
    lastHitstopMs = cmd.hitStopMs ?? (cmd.kind === 'crit' ? 45 : 0);
    syncTelemetry(false);
  };

  if (!supportsWebGL2()) {
    const handleFallback = (cmd: GpuFxCommand) => {
      const { from, to } = resolvePoints(cmd);
      recordCmdTelemetry(cmd, from, to);
    };
    const unsub = gpuBus.onFx(handleFallback);
    return {
      fire: handleFallback,
      getTelemetry: () => ({ seq, kind: lastKind, from: lastFrom, to: lastTo, active: fxActive, hitstopMs: lastHitstopMs }),
      dispose: () => {
        unsub();
        syncTelemetry(false);
      },
    };
  }

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });

  if (!gl) {
    const handleFallback = (cmd: GpuFxCommand) => {
      const { from, to } = resolvePoints(cmd);
      recordCmdTelemetry(cmd, from, to);
    };
    const unsub = gpuBus.onFx(handleFallback);
    return {
      fire: handleFallback,
      getTelemetry: () => ({ seq, kind: lastKind, from: lastFrom, to: lastTo, active: fxActive, hitstopMs: lastHitstopMs }),
      dispose: () => {
        unsub();
        syncTelemetry(false);
      },
    };
  }

  const ringProg = compileProgram(gl, RING_VERT, RING_FRAG);
  const ribProg = compileProgram(gl, RIBBON_VERT, RIBBON_FRAG);
  const partProg = compileProgram(gl, PART_VERT, PART_FRAG);
  if (!ringProg || !ribProg || !partProg) {
    ringProg?.dispose();
    ribProg?.dispose();
    partProg?.dispose();
    const handleFallback = (cmd: GpuFxCommand) => {
      const { from, to } = resolvePoints(cmd);
      recordCmdTelemetry(cmd, from, to);
    };
    const unsub = gpuBus.onFx(handleFallback);
    return {
      fire: handleFallback,
      getTelemetry: () => ({ seq, kind: lastKind, from: lastFrom, to: lastTo, active: fxActive, hitstopMs: lastHitstopMs }),
      dispose: () => {
        unsub();
        syncTelemetry(false);
      },
    };
  }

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
  let hitStopRemainingSec = 0;

  const wake = () => {
    if (raf || disposed) return;
    lastTs = performance.now();
    syncTelemetry(true);
    raf = window.requestAnimationFrame(loop);
  };

  const pushRing = (r: RingWave) => {
    if (rings.length < MAX_RINGS) rings.push(r);
  };

  const handleCmd = (cmd: GpuFxCommand) => {
    const { from, to } = resolvePoints(cmd);
    recordCmdTelemetry(cmd, from, to);

    const prefs = getPrefs();
    if (reducedMotion() || prefs.reduceMotion || prefs.vfxLevel === 'off') {
      return;
    }

    const skin = currentSkin();
    const pal = themePalette(skin, cmd.kind);
    const scale = (cmd.intensity ?? 1) * (prefs.vfxLevel === 'subtle' ? 0.5 : 1);

    if (lastHitstopMs > 0) {
      hitStopRemainingSec = Math.max(hitStopRemainingSec, lastHitstopMs / 1000);
    }

    if (cmd.kind === 'mod-spark') {
      spawnBurst(to.x, to.y, 12, pal.primary, pal.secondary, {
        speed: 195,
        size: 9,
        life: 0.34,
        gravity: -40,
        shape: 0,
        spread: 58,
      });
      wake();
      return;
    }

    // Strict Miss / Nat 1 Safety: ONLY muted chalk whiff + small broken ring, ZERO offensive bolts or slashes!
    if (cmd.kind === 'miss') {
      pushRing({
        x: to.x,
        y: to.y,
        age: 0,
        life: 0.30,
        maxR: 68 * scale,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        style: pal.ringStyle,
      });
      spawnBurst(to.x, to.y, 12, pal.primary, pal.secondary, {
        speed: 140,
        size: 7,
        life: 0.30,
        gravity: 90,
        shape: 2,
      });
      wake();
      return;
    }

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
        life: 0.58,
        maxR: 140 * scale,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        style: pal.ringStyle,
      });
    }

    if (cmd.kind === 'melee' || cmd.kind === 'crit') {
      const isCrit = cmd.kind === 'crit';
      // 1) Bold Standee-to-Standee cleave thrust
      ribbons.push({
        pts: arcPoints(from.x, from.y, to.x, to.y, 52, 18, 0),
        age: 0,
        life: isCrit ? 0.42 : 0.36,
        width: isCrit ? 22 : 16,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 5.2,
      });
      // 2) Sweeping Hades crimson-and-gold crescent cleave through target standee
      ribbons.push({
        pts: crescentSlashPoints(to.x, to.y, isCrit ? 104 : 74, isCrit ? 64 : 46, -2.4, 2.65, 18),
        age: -0.035,
        life: 0.38,
        width: isCrit ? 26 : 18,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 6.8,
      });
      // 3) Crisp counter-diagonal finishing cut
      ribbons.push({
        pts: arcPoints(to.x - 72, to.y + 44, to.x + 76, to.y - 46, 18, 14, 0),
        age: -0.07,
        life: 0.34,
        width: isCrit ? 20 : 14,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 7.4,
      });
      if (isCrit) {
        // Crit showstopper: blazing golden X-cleave!
        ribbons.push({
          pts: arcPoints(to.x - 78, to.y - 46, to.x + 82, to.y + 50, -16, 14, 0),
          age: -0.105,
          life: 0.42,
          width: 24,
          r: 1.0,
          g: 0.90,
          b: 0.38,
          headSpeed: 7.8,
        });
      }
    } else if (cmd.kind === 'thunder') {
      // Bold stepped comic zigzag bolts with thick #05070e ink halos & cyan/gold cores
      const mainBolt = steppedBoltPoints(from.x, from.y, to.x, to.y, 26, 7, 1);
      ribbons.push({
        pts: mainBolt,
        age: 0,
        life: 0.46,
        width: 19,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 7.8,
      });
      ribbons.push({
        pts: steppedBoltPoints(from.x, from.y, to.x, to.y, 18, 6, -1),
        age: -0.025,
        life: 0.40,
        width: 11,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 8.4,
      });
      const midA = mainBolt[Math.floor(mainBolt.length * 0.42)]!;
      const midB = mainBolt[Math.floor(mainBolt.length * 0.72)]!;
      ribbons.push({
        pts: steppedBoltPoints(midA.x, midA.y, midA.x + 86, midA.y - 58, 14, 4, 1),
        age: -0.04,
        life: 0.32,
        width: 8.5,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 9.2,
      });
      ribbons.push({
        pts: steppedBoltPoints(midB.x, midB.y, midB.x - 74, midB.y + 52, 12, 4, -1),
        age: -0.06,
        life: 0.30,
        width: 7.5,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 9.4,
      });
    } else if (cmd.kind === 'fire') {
      // Roaring billowing ember ribbons & multi-layered flame crests
      ribbons.push({
        pts: spiralArcPoints(from.x, from.y, to.x, to.y, 88, 28, 0, 2.3, 24),
        age: 0,
        life: 0.54,
        width: 18,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 4.2,
      });
      ribbons.push({
        pts: spiralArcPoints(from.x, from.y, to.x, to.y, 82, 24, Math.PI, 2.3, 24),
        age: -0.03,
        life: 0.50,
        width: 12,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 4.4,
      });
      ribbons.push({
        pts: crescentSlashPoints(to.x, to.y - 10, 68, 52, -2.9, 2.7, 14),
        age: -0.08,
        life: 0.42,
        width: 16,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 5.5,
      });
      if (cmd.chainTo) {
        ribbons.push({
          pts: spiralArcPoints(to.x, to.y, cmd.chainTo.x, cmd.chainTo.y, 58, 18, 0.4, 1.8, 18),
          age: -0.13,
          life: 0.46,
          width: 14,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          headSpeed: 4.8,
        });
        pushRing({
          x: cmd.chainTo.x,
          y: cmd.chainTo.y,
          age: -0.18,
          life: 0.54,
          maxR: 128 * scale,
          r: pal.primary[0],
          g: pal.primary[1],
          b: pal.primary[2],
          style: pal.ringStyle,
        });
        spawnBurst(cmd.chainTo.x, cmd.chainTo.y, 42, pal.primary, pal.secondary, {
          speed: 245,
          size: 13,
          life: 0.70,
          gravity: -155,
          shape: 0,
          spread: 22,
        });
      }
    } else if (cmd.kind === 'shield') {
      // Hextech cobalt-and-gold hexagonal ward barrier shards framing the defended standee
      for (let k = 0; k < 6; k++) {
        const a0 = (k * Math.PI) / 3 - Math.PI / 6;
        const a1 = a0 + Math.PI / 3;
        const rad = 74 * scale;
        ribbons.push({
          pts: [
            { x: to.x + Math.cos(a0) * rad, y: to.y + Math.sin(a0) * rad },
            { x: to.x + Math.cos(a1) * rad, y: to.y + Math.sin(a1) * rad },
          ],
          age: -k * 0.022,
          life: 0.54,
          width: 11,
          r: k % 2 === 0 ? pal.primary[0] : pal.secondary[0],
          g: k % 2 === 0 ? pal.primary[1] : pal.secondary[1],
          b: k % 2 === 0 ? pal.primary[2] : pal.secondary[2],
          headSpeed: 6.0,
        });
      }
    } else if (cmd.kind === 'heal') {
      // Shimmering emerald & amber restoration ribbons rising gracefully
      for (let k = -1; k <= 1; k++) {
        ribbons.push({
          pts: spiralArcPoints(to.x + k * 28, to.y + 72, to.x + k * 14, to.y - 84, 18, 16, k * 1.4, 1.5, 18),
          age: -Math.abs(k) * 0.04,
          life: 0.62,
          width: k === 0 ? 14 : 10,
          r: k === 0 ? pal.secondary[0] : pal.primary[0],
          g: k === 0 ? pal.secondary[1] : pal.primary[1],
          b: k === 0 ? pal.secondary[2] : pal.primary[2],
          headSpeed: 3.6,
        });
      }
    } else if (cmd.kind === 'psychic') {
      // Fracturing violet-magenta starburst shards + twin helical mind-sliver ribbons
      ribbons.push({
        pts: spiralArcPoints(from.x, from.y, to.x, to.y, 68, 20, 0, 1.9, 22),
        age: 0,
        life: 0.48,
        width: 15,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 4.8,
      });
      ribbons.push({
        pts: spiralArcPoints(from.x, from.y, to.x, to.y, 68, 16, Math.PI, 1.9, 20),
        age: -0.04,
        life: 0.44,
        width: 9.5,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 5.2,
      });
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + 0.35;
        ribbons.push({
          pts: arcPoints(to.x + Math.cos(a) * 18, to.y + Math.sin(a) * 18, to.x + Math.cos(a) * 86, to.y + Math.sin(a) * 86, 8, 8, 0),
          age: -0.05 - k * 0.015,
          life: 0.36,
          width: 10,
          r: k % 2 === 0 ? pal.primary[0] : pal.secondary[0],
          g: k % 2 === 0 ? pal.primary[1] : pal.secondary[1],
          b: k % 2 === 0 ? pal.primary[2] : pal.secondary[2],
          headSpeed: 7.5,
        });
      }
    } else if (cmd.kind === 'arcane') {
      // Bold stepped arcane glyph bolt + Hextech spiral conduit
      ribbons.push({
        pts: steppedBoltPoints(from.x, from.y, to.x, to.y, 20, 6, 1),
        age: 0,
        life: 0.46,
        width: 15,
        r: pal.primary[0],
        g: pal.primary[1],
        b: pal.primary[2],
        headSpeed: 6.2,
      });
      ribbons.push({
        pts: spiralArcPoints(from.x, from.y, to.x, to.y, 68, 16, Math.PI, 1.8, 20),
        age: -0.035,
        life: 0.44,
        width: 9,
        r: pal.secondary[0],
        g: pal.secondary[1],
        b: pal.secondary[2],
        headSpeed: 5.0,
      });
    }

    if (cmd.kind === 'crit') {
      spawnBurst(to.x, to.y, Math.round(96 * scale), pal.primary, pal.secondary, {
        speed: 480,
        size: 16,
        life: 0.78,
        gravity: 210,
        shape: pal.shape,
        spread: 32,
      });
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
        gravity: -165,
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
    } else if (cmd.kind === 'psychic') {
      spawnBurst(to.x, to.y, 34, pal.primary, pal.secondary, {
        speed: 290,
        size: 13,
        life: 0.62,
        gravity: 65,
        shape: 1,
        spread: 28,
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
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    let dt = rawDt;
    if (hitStopRemainingSec > 0) {
      hitStopRemainingSec = Math.max(0, hitStopRemainingSec - rawDt);
      dt = 0; // freeze impact frame cleanly for 45ms hit-stop!
    }

    const { w, h, dpr } = syncCanvasSize(canvas, 2);
    const cssW = w / dpr;
    const cssH = h / dpr;

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const skin = skinIndex();
    const isLightSkin = skin === 0 || skin === 3;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let activeCount = 0;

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

      const emitStrip = (
        pts: { x: number; y: number }[],
        segCount: number,
        width: number,
        ox: number,
        oy: number,
        r: number,
        g: number,
        b: number,
        alpha: number,
      ) => {
        for (let s = 0; s < segCount; s++) {
          const p0 = pts[s]!;
          const p1 = pts[s + 1]!;
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const len = Math.max(0.001, Math.hypot(dx, dy));
          const nx = (-dy / len) * width;
          const ny = (dx / len) * width;
          const u0 = s / Math.max(1, pts.length - 1);
          const u1 = (s + 1) / Math.max(1, pts.length - 1);

          pushVert(p0.x + ox - nx, p0.y + oy - ny, u0, -1, r, g, b, alpha);
          pushVert(p0.x + ox + nx, p0.y + oy + ny, u0, 1, r, g, b, alpha);
          pushVert(p1.x + ox - nx, p1.y + oy - ny, u1, -1, r, g, b, alpha);
          pushVert(p1.x + ox - nx, p1.y + oy - ny, u1, -1, r, g, b, alpha);
          pushVert(p0.x + ox + nx, p0.y + oy + ny, u0, 1, r, g, b, alpha);
          pushVert(p1.x + ox + nx, p1.y + oy + ny, u1, 1, r, g, b, alpha);
        }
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
        const alpha = Math.pow(1 - prog, 1.28);
        const pts = rb.pts;
        const segCount = Math.max(1, Math.floor((pts.length - 1) * head));
        const wNow = rb.width * (1 - prog * 0.28);

        emitStrip(pts, segCount, wNow * 1.18, 6, 7, -1, 0, 0, alpha);
        emitStrip(pts, segCount, wNow, 0, 0, rb.r, rb.g, rb.b, alpha);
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
      syncTelemetry(false);
    }
  };

  return {
    fire: handleCmd,
    getTelemetry: () => ({ seq, kind: lastKind, from: lastFrom, to: lastTo, active: fxActive, hitstopMs: lastHitstopMs }),
    dispose() {
      disposed = true;
      unsub();
      if (typeof window !== 'undefined' && raf) window.cancelAnimationFrame(raf);
      gl.deleteVertexArray(ringVao);
      gl.deleteBuffer(ringVbo);
      gl.deleteVertexArray(ribVao);
      gl.deleteBuffer(ribVbo);
      gl.deleteVertexArray(partVao);
      gl.deleteBuffer(partVbo);
      ringProg.dispose();
      ribProg.dispose();
      partProg.dispose();
      syncTelemetry(false);
    },
  };
}
