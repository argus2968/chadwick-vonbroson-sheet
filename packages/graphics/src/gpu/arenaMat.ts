/**
 * ArenaMat: Full-Bleed Living WebGL2 Stage Shader (`mountArenaMat`).
 *
 * One artstyle across all 4 themes (`paper | dark | grimoire | vellum`):
 *  - Architectural diagonal flat color-block planes
 *  - Rotated 45° variable-radius Ben-Day halftone print dots
 *  - Directional pen/burin crosshatching in deep corners
 *  - ALL 4 5e posture uniforms:
 *      * `uUnseen` : Spider-Noir chiaroscuro + cyan halftone
 *      * `uConc`   : Hades hexagonal arcane ward ring
 *      * `uDanger` : Mignola shadow crush + crimson ink slashes
 *      * `uAdv`    : -12deg ochre Advantage slash streaks & warm gilded momentum
 *  - V2 `sceneMood` & `lightingTemp` temperature grading & drifting graphic motes
 */
import type { LightingTemp, SceneMood } from '@chadwick/core';
import { reducedMotion } from '../fx/step';
import { DEFAULT_GRAPHICS_PREFS, type ArenaMatState, type GraphicsPrefs } from '../types';
import { gpuBus, type MatPulseCommand } from './fxBus';
import { FULLSCREEN_VERT, accentRgbOf, compileProgram, skinIndex, supportsWebGL2, syncCanvasSize } from './gl';

export interface ArenaMatHandle {
  render(): void;
  triggerPulse(cmd: MatPulseCommand): void;
  dispose(): void;
}

const MAT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uTheme;       // 0=paper, 1=dark, 2=grimoire, 3=vellum
uniform vec2 uMouse;
uniform float uEnergy;
uniform vec3 uAccent;
uniform vec2 uPulsePos;
uniform float uPulseAge;
uniform float uPulseAmp;
uniform float uUnseen;      // Hidden / Invisible
uniform float uConc;        // Concentration active
uniform float uDanger;      // Bloodied / 0 HP
uniform float uAdv;         // Advantage (-12deg ochre slash streaks)
uniform vec3 uMoodTint;     // V2 sceneMood / lightingTemp color-temperature tint
uniform float uMoodMix;     // 0..0.35 subtle mood shift strength
uniform float uMoodDrift;   // 0..1 atmospheric mote intensity

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float benDay(vec2 fragPx, float cellPx, float angleRad, float coverage) {
  if (coverage <= 0.015) return 0.0;
  vec2 rp = rot2(angleRad) * fragPx;
  vec2 cell = fract(rp / cellPx) - 0.5;
  float dist = length(cell);
  float r = clamp(coverage, 0.0, 1.0) * 0.48;
  float aa = 1.25 / cellPx;
  return smoothstep(r + aa, r - aa, dist);
}

float inkHatch(vec2 fragPx, float spacingPx, float angleRad, float weight) {
  if (weight <= 0.02) return 0.0;
  vec2 rp = rot2(angleRad) * fragPx;
  float wave = abs(fract(rp.y / spacingPx) - 0.5);
  float jitter = (noise(rp * 0.045) - 0.5) * 0.08;
  float halfW = clamp(weight, 0.0, 1.0) * 0.28 + jitter;
  float aa = 1.1 / spacingPx;
  return smoothstep(halfW + aa, halfW - aa, wave);
}

float hexLattice(vec2 p) {
  p *= 8.5;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float hex = max(abs(gv.x), dot(abs(gv), normalize(r)));
  return smoothstep(0.42, 0.47, hex);
}

float stageSightlines(vec2 p, float t) {
  float r = length(p);
  float ang = atan(p.y, p.x);
  float px = 1.65 / max(min(uRes.x, uRes.y), 320.0);

  float lines = 0.0;
  lines += smoothstep(px * 1.45, 0.0, abs(r - 0.47)) * 0.85;
  lines += smoothstep(px * 1.05, 0.0, abs(r - 0.505)) * 0.45;
  lines += smoothstep(px * 1.1, 0.0, abs(r - 0.29)) * 0.55;

  float angSlow = ang - t * 0.015;
  float tickMaj = abs(fract(angSlow * 12.0 / 6.28318 + 0.5) - 0.5);
  lines += smoothstep(0.045, 0.0, tickMaj) * step(0.45, r) * step(r, 0.525) * 0.9;

  float ax = smoothstep(px * 1.15, 0.0, abs(p.x)) * step(0.32, abs(p.y)) * step(abs(p.y), 0.72);
  float ay = smoothstep(px * 1.15, 0.0, abs(p.y)) * step(0.32, abs(p.x)) * step(abs(p.x), 0.84);
  lines += (ax + ay) * 0.52;

  vec2 ap = abs(p);
  float dN = abs(ap.x) * 1.35 + abs(ap.y - 0.47);
  float dE = abs(ap.y) * 1.35 + abs(ap.x - 0.47);
  lines += smoothstep(0.024, 0.014, min(dN, dE)) * 1.1;

  return clamp(lines, 0.0, 1.25);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 mp = (uMouse - 0.5) * vec2(aspect, 1.0);
  float mouseDist = length(p - mp);
  float centerDist = length(p);
  vec2 fragPx = gl_FragCoord.xy;

  float diagA = (uv.x * 0.78 + uv.y * 0.62);
  float diagB = ((1.0 - uv.x) * 0.72 + uv.y * 0.68);
  float planeShadowTL = smoothstep(0.36, 0.34, diagA);
  float planeShadowTR = smoothstep(0.34, 0.32, diagB);
  float planeAccentBand = smoothstep(0.76, 0.78, diagA) * smoothstep(0.95, 0.93, diagA);

  float brushStroke = fbm(vec2(uv.x * aspect * 9.0 + uv.y * 2.5, uv.y * 18.0));
  float ragTooth = (hash21(floor(fragPx * 0.85)) - 0.5) * 0.032;

  float edgeRamp = smoothstep(0.32, 0.92, max(abs(uv.x - 0.5) * 1.52, abs(uv.y - 0.5) * 1.56));
  float diagHalftoneZone = smoothstep(0.42, 0.10, diagA) * 0.84 + smoothstep(0.40, 0.08, diagB) * 0.72;
  float ptrHalftoneCone = smoothstep(0.38, 0.05, mouseDist) * (0.22 + uEnergy * 0.36);
  float dotCoverage = clamp(edgeRamp * 0.76 + diagHalftoneZone * 0.52 + ptrHalftoneCone * 0.38, 0.0, 0.96);

  float dotsMain = benDay(fragPx, 11.5, 0.785398, dotCoverage);
  float dotsEnergy = benDay(fragPx, 9.0, 0.5236, ptrHalftoneCone * 0.92);

  float deepCorner = smoothstep(0.56, 0.96, length((uv - 0.5) * vec2(1.45, 1.55)));
  float hatch1 = inkHatch(fragPx, 8.5, -0.62, deepCorner * 0.72);
  float hatch2 = inkHatch(fragPx, 10.5, 0.58, smoothstep(0.74, 0.99, length((uv - 0.5) * vec2(1.5, 1.6))) * 0.50);
  float hatchMask = clamp(hatch1 + hatch2 * 0.6, 0.0, 1.0);

  vec2 pp = (uPulsePos - 0.5) * vec2(aspect, 1.0);
  float pDist = length(p - pp);
  float waveR = uPulseAge * 1.22;
  float waveFade = smoothstep(1.25, 0.0, uPulseAge) * uPulseAmp;
  float waveBand = smoothstep(0.11, 0.0, abs(pDist - waveR)) * waveFade;
  float waveInkRing = smoothstep(0.016, 0.0, abs(pDist - waveR)) * waveFade;
  float waveDots = benDay(fragPx, 9.5, 0.785398, clamp(waveBand * 1.15, 0.0, 0.95));

  float sight = stageSightlines(p, uTime);

  vec3 col;
  vec3 dotCol;
  vec3 hatchCol;
  vec3 lineCol;
  vec3 rimAccent;

  if (uTheme > 1.5 && uTheme < 2.5) {
    vec3 baseIron = vec3(0.068, 0.064, 0.086);
    vec3 midSlate = vec3(0.112, 0.104, 0.136);
    vec3 deepInk  = vec3(0.032, 0.028, 0.042);
    col = mix(baseIron, midSlate, smoothstep(0.28, 0.72, brushStroke)) + ragTooth;
    col = mix(col, deepInk, max(planeShadowTL, planeShadowTR) * 0.72);
    col = mix(col, vec3(0.165, 0.135, 0.105), planeAccentBand * 0.45);

    dotCol = mix(vec3(0.84, 0.62, 0.22), uAccent, clamp(uEnergy * 0.55 + ptrHalftoneCone * 0.5, 0.0, 0.85));
    hatchCol = vec3(0.016, 0.012, 0.020);
    lineCol = mix(vec3(0.76, 0.58, 0.24), uAccent * 1.15, clamp(uEnergy * 0.5, 0.0, 0.85));
    rimAccent = vec3(0.94, 0.72, 0.28);

    col = mix(col, dotCol, dotsMain * 0.26);
    col = mix(col, mix(rimAccent, uAccent, 0.6), dotsEnergy * 0.34);
    col = mix(col, hatchCol, hatchMask * 0.68);
  } else if (uTheme >= 2.5) {
    vec3 basePar = vec3(0.955, 0.930, 0.876);
    vec3 warmTone = vec3(0.902, 0.865, 0.790);
    vec3 shadowPlane = vec3(0.848, 0.802, 0.715);
    col = mix(warmTone, basePar, smoothstep(0.25, 0.75, brushStroke)) + ragTooth;
    col = mix(col, shadowPlane, max(planeShadowTL, planeShadowTR) * 0.55);
    col = mix(col, vec3(0.985, 0.968, 0.925), planeAccentBand * 0.5);

    dotCol = mix(vec3(0.15, 0.30, 0.56), vec3(0.70, 0.51, 0.16), smoothstep(0.3, 0.8, uv.x));
    dotCol = mix(dotCol, uAccent * 0.88, clamp(uEnergy * 0.55, 0.0, 0.75));
    hatchCol = vec3(0.26, 0.20, 0.14);
    lineCol = mix(vec3(0.68, 0.50, 0.18), uAccent * 0.82, clamp(uEnergy * 0.5, 0.0, 0.8));
    rimAccent = vec3(0.76, 0.56, 0.18);

    col = mix(col, dotCol, dotsMain * 0.22);
    col = mix(col, mix(uAccent * 0.88, rimAccent, 0.45), dotsEnergy * 0.26);
    col = mix(col, hatchCol, hatchMask * 0.22);
  } else if (uTheme >= 0.5) {
    vec3 baseNight = vec3(0.044, 0.062, 0.112);
    vec3 midIndigo = vec3(0.082, 0.114, 0.205);
    vec3 deepBlack = vec3(0.016, 0.022, 0.044);
    col = mix(baseNight, midIndigo, smoothstep(0.25, 0.76, brushStroke)) + ragTooth;
    col = mix(col, deepBlack, max(planeShadowTL, planeShadowTR) * 0.78);
    col = mix(col, vec3(0.11, 0.16, 0.28), planeAccentBand * 0.55);

    dotCol = mix(vec3(0.16, 0.78, 0.96), uAccent, clamp(uEnergy * 0.55 + ptrHalftoneCone * 0.45, 0.0, 0.82));
    hatchCol = vec3(0.008, 0.012, 0.024);
    lineCol = mix(vec3(0.32, 0.46, 0.68), vec3(0.22, 0.91, 0.84), clamp(0.28 + uEnergy * 0.6, 0.0, 0.95));
    rimAccent = vec3(0.22, 0.91, 0.84);

    col = mix(col, dotCol, dotsMain * 0.34);
    col = mix(col, mix(rimAccent, uAccent, 0.55), dotsEnergy * 0.42);
    col = mix(col, hatchCol, hatchMask * 0.75);
  } else {
    vec3 baseRag = vec3(0.952, 0.920, 0.854);
    vec3 warmRag = vec3(0.905, 0.864, 0.782);
    vec3 blockShade = vec3(0.842, 0.798, 0.714);
    col = mix(warmRag, baseRag, smoothstep(0.25, 0.75, brushStroke)) + ragTooth;
    col = mix(col, blockShade, max(planeShadowTL, planeShadowTR) * 0.62);
    col = mix(col, vec3(0.978, 0.955, 0.902), planeAccentBand * 0.55);

    dotCol = mix(vec3(0.10, 0.10, 0.10), uAccent, clamp(0.22 + uEnergy * 0.55, 0.0, 0.88));
    hatchCol = vec3(0.08, 0.08, 0.08);
    lineCol = mix(vec3(0.20, 0.18, 0.16), uAccent, clamp(uEnergy * 0.65, 0.0, 0.9));
    rimAccent = vec3(0.84, 0.22, 0.12);

    col = mix(col, dotCol, dotsMain * 0.24);
    col = mix(col, uAccent, dotsEnergy * 0.30);
    col = mix(col, hatchCol, hatchMask * 0.26);
  }

  // V2 SceneMood & LightingTemp subtle temperature grading + crisp drifting embers/motes
  col = mix(col, uMoodTint, uMoodMix);
  if (uMoodDrift > 0.05) {
    vec2 cellUv = vec2(uv.x * aspect * 14.0, uv.y * 14.0 - uTime * 0.28);
    vec2 id = floor(cellUv);
    vec2 f = fract(cellUv) - 0.5;
    float rnd = hash21(id);
    if (rnd > 0.90) {
      float d = length(f - vec2(sin(uTime * 1.4 + rnd * 12.0) * 0.18, 0.0));
      float mote = smoothstep(0.14, 0.05, d) * uMoodDrift;
      col = mix(col, uMoodTint * 1.7 + vec3(0.22), mote * 0.55);
    }
  }

  col = mix(col, lineCol, clamp(sight * (0.34 + uEnergy * 0.22), 0.0, 0.72));
  if (waveFade > 0.01) {
    vec3 pulseCol = mix(uAccent, rimAccent, 0.32);
    col = mix(col, pulseCol, clamp(waveDots * 0.62 + waveInkRing * 0.85, 0.0, 0.92));
  }

  // Posture 1: Concentration active
  if (uConc > 0.01) {
    float r = length(p);
    float ringBand = smoothstep(0.08, 0.0, abs(r - 0.35));
    float hex = hexLattice(p * 0.92);
    float beat = 0.68 + 0.32 * sin(uTime * 3.4);
    vec3 concCol = (uTheme > 1.5 && uTheme < 2.5) ? vec3(0.84, 0.52, 0.98) : vec3(0.60, 0.32, 0.96);
    col = mix(col, concCol, clamp((hex * ringBand * 0.75 + smoothstep(0.012, 0.0, abs(r - 0.35)) * 0.85) * beat * uConc, 0.0, 0.72));
  }

  // Posture 2: Advantage active (-12deg ochre slash streaks & warm gilded edge cadence!)
  if (uAdv > 0.01) {
    vec2 advPx = rot2(-0.2094395) * fragPx; // -12deg system angle
    float bandA = smoothstep(0.26, 0.08, abs(fract(advPx.y / 54.0 - uTime * 0.18) - 0.5));
    float bandB = smoothstep(0.14, 0.04, abs(fract(advPx.y / 27.0 - uTime * 0.18 + 0.32) - 0.5));
    float edgeFocus = smoothstep(0.18, 0.85, centerDist);
    vec3 ochre = vec3(0.95, 0.72, 0.20);
    float advMask = clamp((bandA * 0.52 + bandB * 0.32) * (0.35 + edgeFocus * 0.65) * uAdv, 0.0, 0.68);
    col = mix(col, ochre, advMask);
  }

  // Posture 3: Hidden / Unseen
  if (uUnseen > 0.01) {
    float noirEdge = smoothstep(0.18, 0.85, centerDist);
    float noirDots = benDay(fragPx, 10.5, 0.785398, clamp(0.28 + noirEdge * 0.68, 0.0, 0.95));
    vec3 noirGround = vec3(0.025, 0.042, 0.095);
    vec3 noirDotCol = vec3(0.16, 0.78, 0.96);
    vec3 noirPlate = mix(noirGround, noirDotCol, noirDots * 0.44);
    float blendAmt = (uTheme < 0.5 || uTheme >= 2.5) ? 0.86 : 0.74;
    col = mix(col, noirPlate, uUnseen * blendAmt);
  }

  // Posture 4: Bloodied / 0 HP
  if (uDanger > 0.01) {
    float edge = smoothstep(0.36, 0.92, centerDist);
    float slashes = inkHatch(fragPx, 11.0, -0.785398, edge * 0.85);
    float beat = step(0.55, 0.5 + 0.5 * sin(uTime * 4.6)) * 0.35 + 0.65;
    vec3 crimson = vec3(0.84, 0.10, 0.12);
    col = mix(col, crimson, clamp(slashes * edge * 0.75 * beat * uDanger, 0.0, 0.78));
  }

  outColor = vec4(col, 1.0);
}`;

function moodProfile(
  mood: SceneMood | undefined,
  temp: LightingTemp | undefined,
): { rgb: readonly [number, number, number]; mix: number; drift: number } {
  const byTemp: Record<LightingTemp, readonly [number, number, number]> = {
    warm: [0.88, 0.56, 0.24],
    neutral: [0.50, 0.52, 0.56],
    cool: [0.24, 0.54, 0.86],
    crimson: [0.86, 0.18, 0.20],
    arcane: [0.62, 0.34, 0.94],
  };

  let rgb: readonly [number, number, number] = temp ? byTemp[temp] : [0.5, 0.5, 0.5];
  let mix = temp && temp !== 'neutral' ? 0.12 : 0.04;
  let drift = 0.25;

  switch (mood) {
    case 'tavern':
      rgb = temp ? rgb : [0.92, 0.60, 0.24];
      mix = 0.14;
      drift = 0.45;
      break;
    case 'combat':
      rgb = temp ? rgb : [0.90, 0.32, 0.20];
      mix = 0.15;
      drift = 0.62;
      break;
    case 'tense':
      rgb = temp ? rgb : [0.76, 0.52, 0.22];
      mix = 0.12;
      drift = 0.38;
      break;
    case 'dread':
      rgb = temp ? rgb : [0.46, 0.12, 0.22];
      mix = 0.22;
      drift = 0.52;
      break;
    case 'stealth':
      rgb = temp ? rgb : [0.16, 0.36, 0.64];
      mix = 0.18;
      drift = 0.30;
      break;
    case 'arcane':
      rgb = temp ? rgb : [0.64, 0.34, 0.96];
      mix = 0.18;
      drift = 0.72;
      break;
    case 'triumph':
      rgb = temp ? rgb : [0.96, 0.78, 0.28];
      mix = 0.16;
      drift = 0.68;
      break;
    default:
      break;
  }

  return { rgb, mix, drift };
}

function detectSoftwareRenderer(gl: WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const renderer = String(gl.getParameter(gl.RENDERER) ?? '');
    return /SwiftShader|llvmpipe|Software|Subzero|Basic Render/i.test(`${unmasked} ${renderer}`);
  } catch {
    return false;
  }
}

export function mountArenaMat(
  canvas: HTMLCanvasElement,
  getState: () => ArenaMatState,
  getPrefs: () => GraphicsPrefs = () => DEFAULT_GRAPHICS_PREFS,
): ArenaMatHandle {
  const syncAttrs = (st: ArenaMatState) => {
    canvas.dataset.sceneMood = st.sceneMood ?? 'calm';
    if (st.lightingTemp) canvas.dataset.lightingTemp = st.lightingTemp;
  };

  syncAttrs(getState());

  if (!supportsWebGL2()) {
    return {
      render() {
        syncAttrs(getState());
      },
      triggerPulse() {
        syncAttrs(getState());
      },
      dispose() {},
    };
  }

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    return {
      render() {
        syncAttrs(getState());
      },
      triggerPulse() {
        syncAttrs(getState());
      },
      dispose() {},
    };
  }

  const isSoftwareRenderer = detectSoftwareRenderer(gl);
  const dprCap = isSoftwareRenderer ? 0.62 : 1.5;

  const prog = compileProgram(gl, FULLSCREEN_VERT, MAT_FRAG);
  if (!prog) {
    return {
      render() {
        syncAttrs(getState());
      },
      triggerPulse() {
        syncAttrs(getState());
      },
      dispose() {},
    };
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const initSt = getState();
  const initAcc = accentRgbOf(initSt.accent);
  let mouseX = 0.5;
  let mouseY = 0.5;
  let smoothX = 0.5;
  let smoothY = 0.5;
  let smoothEnergy = initSt.active ? 0.82 : 0.12;
  let smoothR = initAcc[0];
  let smoothG = initAcc[1];
  let smoothB = initAcc[2];
  let smoothUnseen = initSt.unseen ? 1 : 0;
  let smoothConc = initSt.concentrating ? 1 : 0;
  let smoothDanger = initSt.danger ? 1 : 0;
  let smoothAdv = initSt.advantage ? 1 : 0;

  let pulseX = 0.5;
  let pulseY = 0.5;
  let pulseStart = -10;
  let pulseAmp = 0;
  let lastMoveAt = -10;
  let lastDrawTs = 0;

  let raf = 0;
  let disposed = false;
  const t0 = performance.now();

  const isStatic = () => {
    const p = getPrefs();
    return reducedMotion() || p.reduceMotion || p.vfxLevel === 'off';
  };

  const renderFrame = () => {
    if (disposed) return;
    const st = getState();
    syncAttrs(st);
    if (typeof document !== 'undefined' && document.hidden) return;

    const staticNow = isStatic();
    const { w, h } = syncCanvasSize(canvas, dprCap);
    gl.viewport(0, 0, w, h);

    const acc = accentRgbOf(st.accent);
    const energyTarget = st.active ? 0.85 : 0.12;
    const now = (performance.now() - t0) / 1000;

    smoothX += (mouseX - smoothX) * 0.11;
    smoothY += (mouseY - smoothY) * 0.11;
    smoothEnergy += (energyTarget - smoothEnergy) * 0.12;
    smoothR += (acc[0] - smoothR) * 0.12;
    smoothG += (acc[1] - smoothG) * 0.12;
    smoothB += (acc[2] - smoothB) * 0.12;

    const targetUnseen = st.unseen ? 1 : 0;
    const targetConc = st.concentrating ? 1 : 0;
    const targetDanger = st.danger ? 1 : 0;
    const targetAdv = st.advantage ? 1 : 0;

    smoothUnseen += (targetUnseen - smoothUnseen) * 0.48;
    smoothConc += (targetConc - smoothConc) * 0.42;
    smoothDanger += (targetDanger - smoothDanger) * 0.42;
    smoothAdv += (targetAdv - smoothAdv) * 0.42;

    if (Math.abs(targetUnseen - smoothUnseen) < 0.01) smoothUnseen = targetUnseen;
    if (Math.abs(targetConc - smoothConc) < 0.01) smoothConc = targetConc;
    if (Math.abs(targetDanger - smoothDanger) < 0.01) smoothDanger = targetDanger;
    if (Math.abs(targetAdv - smoothAdv) < 0.01) smoothAdv = targetAdv;

    const mood = moodProfile(st.sceneMood, st.lightingTemp);

    gl.useProgram(prog.program);
    gl.uniform2f(prog.u('uRes'), w, h);
    gl.uniform1f(prog.u('uTime'), staticNow ? 4.2 : now);
    gl.uniform1f(prog.u('uTheme'), skinIndex());
    gl.uniform2f(prog.u('uMouse'), staticNow ? 0.5 : smoothX, staticNow ? 0.5 : smoothY);
    gl.uniform1f(prog.u('uEnergy'), staticNow ? 0 : smoothEnergy);
    gl.uniform3f(prog.u('uAccent'), smoothR, smoothG, smoothB);
    gl.uniform2f(prog.u('uPulsePos'), pulseX, pulseY);
    gl.uniform1f(prog.u('uPulseAge'), staticNow ? 2.0 : Math.min(2.0, now - pulseStart));
    gl.uniform1f(prog.u('uPulseAmp'), staticNow ? 0 : pulseAmp);
    gl.uniform1f(prog.u('uUnseen'), staticNow ? targetUnseen : smoothUnseen);
    gl.uniform1f(prog.u('uConc'), staticNow ? targetConc : smoothConc);
    gl.uniform1f(prog.u('uDanger'), staticNow ? targetDanger : smoothDanger);
    gl.uniform1f(prog.u('uAdv'), staticNow ? targetAdv : smoothAdv);
    gl.uniform3f(prog.u('uMoodTint'), mood.rgb[0], mood.rgb[1], mood.rgb[2]);
    gl.uniform1f(prog.u('uMoodMix'), mood.mix);
    gl.uniform1f(prog.u('uMoodDrift'), staticNow ? 0 : mood.drift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const triggerPulse = (cmd: MatPulseCommand) => {
    const prefs = getPrefs();
    if (prefs.vfxLevel === 'off') return;
    pulseX = cmd.nx ?? 0.5;
    pulseY = cmd.ny !== undefined ? 1 - cmd.ny : 0.5;
    pulseStart = (performance.now() - t0) / 1000;
    pulseAmp = (cmd.strength ?? 1.0) * (prefs.vfxLevel === 'subtle' ? 0.45 : 1);
    if (cmd.accent) {
      const rgb = accentRgbOf(cmd.accent);
      smoothR = rgb[0];
      smoothG = rgb[1];
      smoothB = rgb[2];
    }
    renderFrame();
  };

  const parent = canvas.parentElement;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    mouseX = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    mouseY = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    lastMoveAt = (performance.now() - t0) / 1000;
  };
  const onLeave = () => {
    mouseX = 0.5;
    mouseY = 0.5;
    lastMoveAt = (performance.now() - t0) / 1000;
  };
  parent?.addEventListener('pointermove', onMove, { passive: true });
  parent?.addEventListener('pointerleave', onLeave, { passive: true });

  const unsubPulse = gpuBus.onMatPulse(triggerPulse);

  const tick = (ts: number) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      raf = 0;
      return;
    }
    if (isStatic()) {
      raf = 0;
      renderFrame();
      return;
    }
    const st = getState();
    const now = (ts - t0) / 1000;
    const hot =
      Boolean(st.active) ||
      now - pulseStart < 1.5 ||
      (!isSoftwareRenderer && now - lastMoveAt < 0.35) ||
      Math.abs((st.unseen ? 1 : 0) - smoothUnseen) > 0.005 ||
      Math.abs((st.concentrating ? 1 : 0) - smoothConc) > 0.005 ||
      Math.abs((st.danger ? 1 : 0) - smoothDanger) > 0.005 ||
      Math.abs((st.advantage ? 1 : 0) - smoothAdv) > 0.005;
    const minGap = isSoftwareRenderer ? (hot ? 120 : 250) : (hot ? 14 : 42);
    if (ts - lastDrawTs >= minGap) {
      lastDrawTs = ts;
      renderFrame();
    }
    raf = window.requestAnimationFrame(tick);
  };

  const onVisibilityChange = () => {
    if (disposed || typeof document === 'undefined' || document.hidden) {
      if (typeof window !== 'undefined' && raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      return;
    }
    renderFrame();
    if (!isStatic() && !raf && typeof window !== 'undefined') {
      raf = window.requestAnimationFrame(tick);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  const themeObs =
    typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
      ? new MutationObserver(() => renderFrame())
      : null;
  themeObs?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => renderFrame()) : null;
  resizeObs?.observe(canvas);

  renderFrame();
  if (!isStatic() && typeof window !== 'undefined' && (typeof document === 'undefined' || !document.hidden)) {
    raf = window.requestAnimationFrame(tick);
  }

  return {
    render: renderFrame,
    triggerPulse,
    dispose() {
      disposed = true;
      if (typeof window !== 'undefined' && raf) window.cancelAnimationFrame(raf);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      unsubPulse();
      themeObs?.disconnect();
      resizeObs?.disconnect();
      parent?.removeEventListener('pointermove', onMove);
      parent?.removeEventListener('pointerleave', onLeave);
      gl.deleteVertexArray(vao);
      prog.dispose();
    },
  };
}
