/**
 * ArenaMatCanvas: Living per-skin WebGL2 duel-mat surface & reactive astrolabe shader.
 * Renders directly beneath the crisp DOM dice/verdict UI inside `.duel-mat` with zero pointer
 * interception and automatic idle/hidden throttling.
 *
 * 4 Authored Material Languages (one unified GLSL ES 3.00 fragment shader):
 *  - 0 (Paper):    Warm rag-paper fiber, Swiss registration dial, Ben-Day halftone impact waves
 *  - 1 (Dark):     Micro-brushed anodized obsidian, precision tactical reticle, electric rim pulse
 *  - 2 (Grimoire): Smoked espresso leather grain, flickering candlelight warmth, chased-brass
 *                  rotating astrolabe & lazy rising ember motes
 *  - 3 (Vellum):   Alabaster laid-vellum fiber, sunlit diagonal sheen, 24k gold-leaf illuminated
 *                  compass rose & drifting gilt dust motes
 */
import { useEffect, useRef } from 'react';
import { reducedMotion } from '../fx';
import { usePrefs } from '../prefs';
import { gpuBus } from './fxBus';
import { FULLSCREEN_VERT, accentRgbOf, compileProgram, skinIndex, supportsWebGL2, syncCanvasSize } from './gl';

const MAT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uTheme;     // 0=paper, 1=dark, 2=grimoire, 3=vellum
uniform vec2 uMouse;      // normalized 0..1
uniform float uEnergy;    // 0..1 hover / combat charge
uniform vec3 uAccent;     // active 5e territory / elemental RGB
uniform vec2 uPulsePos;   // normalized 0..1
uniform float uPulseAge;  // 0..1.4s (>1.35 = inactive)
uniform float uPulseAmp;  // 0..1.4
uniform float uUnseen;    // 0..1 Hidden / Invisible (Spider-Verse halftone night wash / shadow mist)
uniform float uConc;      // 0..1 Concentration active (astrolabe arcane ring hum)
uniform float uDanger;    // 0..1 Bloodied (<=25% HP) or 0 HP heartbeat vignette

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

/** Procedural engraved celestial astrolabe / compass geometry (crisp AA at any resolution). */
float astrolabe(vec2 p, float t, float detail) {
  float r = length(p);
  float ang = atan(p.y, p.x);
  float px = 1.55 / max(min(uRes.x, uRes.y), 320.0);

  // Main concentric engraved astrolabe tracks
  float rings = 0.0;
  rings += smoothstep(px * 1.15, 0.0, abs(r - 0.19)) * 0.55;
  rings += smoothstep(px * 1.4, 0.0, abs(r - 0.31)) * 1.05;
  rings += smoothstep(px * 1.75, 0.0, abs(r - 0.49)) * 1.25;
  rings += smoothstep(px * 1.1, 0.0, abs(r - 0.525)) * 0.72 * detail;
  rings += smoothstep(px * 1.2, 0.0, abs(r - 0.69)) * 0.72;

  // Counter-rotating dashed inner tick ring
  float ang1 = ang + t * 0.055;
  float dash1 = step(0.42, fract(ang1 * 36.0 / 6.28318));
  rings += smoothstep(px * 2.4, 0.0, abs(r - 0.345)) * dash1 * 0.68 * detail;

  // Fine 72-degree outer zodiacal graduation ticks + 12 major hour notches
  float ang2 = ang - t * 0.032;
  float tickFine = abs(fract(ang2 * 72.0 / 6.28318 + 0.5) - 0.5);
  float fineLine = smoothstep(0.085, 0.0, tickFine) * step(0.488, r) * step(r, 0.522);
  float tickMaj = abs(fract(ang2 * 12.0 / 6.28318 + 0.5) - 0.5);
  float majLine = smoothstep(0.05, 0.0, tickMaj) * step(0.46, r) * step(r, 0.538);
  rings += (fineLine * 0.55 + majLine * 1.05) * detail;

  // Cardinal crosshair hairlines
  float ax = smoothstep(px * 1.1, 0.0, abs(p.x)) * smoothstep(0.78, 0.16, r) * smoothstep(0.14, 0.22, r);
  float ay = smoothstep(px * 1.1, 0.0, abs(p.y)) * smoothstep(0.78, 0.16, r) * smoothstep(0.14, 0.22, r);
  rings += (ax + ay) * 0.48;

  // Diagonal sight hairlines
  vec2 dp = rot2(0.785398) * p;
  float d1 = smoothstep(px * 1.0, 0.0, abs(dp.x)) * step(0.48, fract(r * 18.0)) * step(0.22, r) * step(r, 0.69);
  float d2 = smoothstep(px * 1.0, 0.0, abs(dp.y)) * step(0.48, fract(r * 18.0)) * step(0.22, r) * step(r, 0.69);
  rings += (d1 + d2) * 0.34 * detail;

  // 4 cardinal large diamond compass pointers + 4 intercardinal minor diamonds
  vec2 ap = abs(p);
  float dN = abs(ap.x) * 1.25 + abs(ap.y - 0.49);
  float dE = abs(ap.y) * 1.25 + abs(ap.x - 0.49);
  float diamonds = smoothstep(0.026, 0.014, min(dN, dE));
  vec2 adp = abs(dp);
  float dNE = abs(adp.x) + abs(adp.y - 0.49);
  float dSE = abs(adp.y) + abs(adp.x - 0.49);
  float minorDiamonds = smoothstep(0.015, 0.008, min(dNE, dSE));
  rings += diamonds * 1.25 + minorDiamonds * 0.85 * detail;

  // Two slow orbiting celestial planetary nodes tracing the brass tracks
  vec2 orb1 = vec2(cos(t * 0.14 + 0.6), sin(t * 0.14 + 0.6)) * 0.31;
  vec2 orb2 = vec2(cos(-t * 0.09 + 2.4), sin(-t * 0.09 + 2.4)) * 0.49;
  float n1 = smoothstep(0.018, 0.008, length(p - orb1)) + smoothstep(px * 1.4, 0.0, abs(length(p - orb1) - 0.025)) * 0.7;
  float n2 = smoothstep(0.015, 0.007, length(p - orb2)) + smoothstep(px * 1.4, 0.0, abs(length(p - orb2) - 0.022)) * 0.7;
  rings += (n1 + n2) * 1.05 * detail;

  return clamp(rings, 0.0, 1.55);
}

/** Lazy upward drifting ambient motes (embers on Grimoire, gold-leaf dust on Vellum). */
float ambientMotes(vec2 uv, float aspect, float t, float countScale) {
  float acc = 0.0;
  for (int i = 0; i < 18; i++) {
    float fi = float(i);
    float seed = hash21(vec2(fi * 17.3, fi * 3.7));
    float speed = 0.018 + 0.028 * fract(seed * 7.13);
    float y = fract(seed + t * speed);
    float x = fract(seed * 3.17 + sin(t * (0.4 + seed) + fi * 2.1) * 0.035);
    vec2 d = (uv - vec2(x, y)) * vec2(aspect, 1.0);
    float dist = length(d);
    float twinkle = 0.45 + 0.55 * sin(t * (1.8 + seed * 3.0) + fi * 4.2);
    float edgeFade = smoothstep(0.0, 0.14, y) * smoothstep(1.0, 0.78, y);
    float rad = 0.0028 + 0.0024 * fract(seed * 11.7);
    acc += smoothstep(rad * 2.6, 0.0, dist) * twinkle * edgeFade;
  }
  return acc * countScale;
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 mp = (uMouse - 0.5) * vec2(aspect, 1.0);
  float mouseDist = length(p - mp);
  float centerDist = length(p);

  // Radial impact pulse wave
  vec2 pp = (uPulsePos - 0.5) * vec2(aspect, 1.0);
  float pDist = length(p - pp);
  float waveR = uPulseAge * 1.18;
  float waveBand = exp(-pow((pDist - waveR) * 14.0, 2.0)) * smoothstep(1.25, 0.0, uPulseAge) * uPulseAmp;

  vec3 col = vec3(0.0);

  if (uTheme > 1.5 && uTheme < 2.5) {
    // ---- GRIMOIRE: Smoked Espresso Calfskin + Candlelight + Chased Brass Astrolabe + Embers ----
    float grain = fbm(uv * vec2(aspect * 14.0, 14.0));
    float micro = hash21(floor(gl_FragCoord.xy)) * 0.025;
    vec3 leatherDark = vec3(0.082, 0.058, 0.044);
    vec3 leatherWarm = vec3(0.145, 0.102, 0.072);
    col = mix(leatherDark, leatherWarm, grain * 0.7 + 0.15) + micro;

    // Gentle flickering candlelight warmth following pointer + central hearth
    float flicker = 0.94 + 0.06 * sin(uTime * 4.7) * sin(uTime * 7.3);
    float hearth = exp(-centerDist * centerDist * 1.9) * 0.52 * flicker;
    float ptrGlow = exp(-mouseDist * mouseDist * 3.8) * (0.24 + uEnergy * 0.22) * flicker;
    col += vec3(0.32, 0.19, 0.07) * hearth;
    col += mix(vec3(0.42, 0.27, 0.09), uAccent * 0.55, uEnergy * 0.65) * ptrGlow;

    // Chased-brass astrolabe catching candlelight & energy
    float astro = astrolabe(p, uTime, 1.0);
    float spec = 0.32 + 0.68 * exp(-mouseDist * mouseDist * 4.5) + uEnergy * 0.45 + waveBand * 1.1;
    vec3 brass = mix(vec3(0.58, 0.43, 0.19), vec3(0.96, 0.80, 0.42), clamp(spec * 0.75, 0.0, 1.0));
    brass = mix(brass, uAccent * 1.15, clamp(uEnergy * 0.45 + waveBand * 0.55, 0.0, 0.75));
    col = mix(col, brass, clamp(astro * (0.26 + spec * 0.24), 0.0, 0.82));

    // Radial molten rune wave on action/impact
    col += mix(vec3(0.95, 0.72, 0.28), uAccent, 0.55) * waveBand * 0.45;

    // Warm lazy rising candle embers
    float motes = ambientMotes(uv, aspect, uTime, 1.0);
    col += mix(vec3(1.0, 0.68, 0.24), uAccent, uEnergy * 0.35) * motes * (0.55 + uEnergy * 0.35);

    // Rich cathedral leather edge vignette
    float vig = smoothstep(1.22, 0.36, centerDist);
    col *= 0.62 + 0.38 * vig;
  } else if (uTheme >= 2.5) {
    // ---- VELLUM: Alabaster Illuminated Parchment + Sunlit Shaft + 24k Gold-Leaf Filigree ----
    float laid = sin(uv.y * uRes.y * 0.65) * 0.008;
    float fiber = fbm(uv * vec2(aspect * 10.0, 10.0));
    float speck = hash21(floor(gl_FragCoord.xy)) * 0.015;
    vec3 vellumHi = vec3(0.968, 0.946, 0.902);
    vec3 vellumLo = vec3(0.916, 0.884, 0.824);
    col = mix(vellumLo, vellumHi, fiber * 0.65 + 0.25) + laid - speck;

    // Soft cathedral sunlight beam from top-left + subtle warm edge aging
    float sunBeam = smoothstep(0.9, -0.35, (p.x * 0.62 + p.y * 0.78));
    col += vec3(0.032, 0.025, 0.012) * sunBeam;

    // Illuminated 24k gold-leaf astrolabe
    float astro = astrolabe(p, uTime * 0.65, 1.0);
    float goldSheen = 0.45 + 0.55 * exp(-mouseDist * mouseDist * 3.6) + waveBand * 0.9;
    vec3 goldInk = mix(vec3(0.68, 0.50, 0.20), vec3(0.86, 0.66, 0.22), clamp(goldSheen, 0.0, 1.0));
    goldInk = mix(goldInk, uAccent * 0.72, clamp(uEnergy * 0.35 + waveBand * 0.5, 0.0, 0.65));
    col = mix(col, goldInk, clamp(astro * (0.24 + goldSheen * 0.22), 0.0, 0.68));

    // Soft lapis / cinnabar watercolor wash pulse on combat actions
    col = mix(col, mix(col, uAccent * 0.95, 0.22), clamp(waveBand * 0.85, 0.0, 0.42));

    // Floating gilt dust motes catching light
    float motes = ambientMotes(uv, aspect, uTime * 0.72, 0.85);
    col += vec3(0.28, 0.20, 0.05) * motes;

    // Subtle deckled-edge parchment warmth
    float vig = smoothstep(1.28, 0.45, centerDist);
    col = mix(vec3(0.86, 0.815, 0.74), col, 0.68 + 0.32 * vig);
  } else if (uTheme >= 0.5) {
    // ---- DARK: Brushed Anodized Obsidian + Precision Tactical Reticle + Chromatic Rim ----
    float brush = noise(vec2(uv.x * 4.0, uv.y * 140.0)) * 0.035;
    float grain = fbm(uv * vec2(aspect * 12.0, 12.0)) * 0.03;
    col = vec3(0.072, 0.078, 0.095) + brush + grain;

    // Subtle pointer-following tactical light cone
    float ptrGlow = exp(-mouseDist * mouseDist * 3.6) * (0.14 + uEnergy * 0.22);
    col += mix(vec3(0.22, 0.34, 0.52), uAccent * 0.65, 0.55) * ptrGlow;

    // Precision geometric astrolabe
    float astro = astrolabe(p, uTime * 0.8, 0.85);
    vec3 steelLine = mix(vec3(0.24, 0.28, 0.35), uAccent, clamp(0.2 + uEnergy * 0.55 + waveBand * 0.7, 0.0, 0.95));
    col = mix(col, steelLine, clamp(astro * (0.22 + uEnergy * 0.22 + waveBand * 0.4), 0.0, 0.78));

    // Chromatic shockwave ring
    float waveR2 = max(0.0, waveR - 0.018);
    float waveC = exp(-pow((pDist - waveR2) * 16.0, 2.0)) * smoothstep(1.25, 0.0, uPulseAge) * uPulseAmp;
    col += uAccent * waveBand * 0.42 + vec3(0.22, 0.62, 1.0) * waveC * 0.24;

    float vig = smoothstep(1.22, 0.35, centerDist);
    col *= 0.66 + 0.34 * vig;
  } else {
    // ---- PAPER: Uncoated Swiss Rag Cotton + Press Registration Dial + Ben-Day Halftone Ripple ----
    float rag = fbm(uv * vec2(aspect * 18.0, 18.0));
    float tooth = hash21(floor(gl_FragCoord.xy)) * 0.018;
    col = mix(vec3(0.944, 0.922, 0.875), vec3(0.976, 0.960, 0.926), rag * 0.7 + 0.15) - tooth;

    // Crisp Swiss architectural dial lines
    float astro = astrolabe(p, uTime * 0.35, 0.65);
    vec3 inkLine = mix(vec3(0.68, 0.64, 0.58), uAccent * 0.78, clamp(uEnergy * 0.45 + waveBand * 0.65, 0.0, 0.8));
    col = mix(col, inkLine, clamp(astro * (0.24 + uEnergy * 0.16), 0.0, 0.58));

    // Authentic Ben-Day halftone dot screen pulsing along the shockwave ring!
    if (waveBand > 0.01) {
      vec2 grid = fract(gl_FragCoord.xy / 8.0) - 0.5;
      float dotMask = smoothstep(0.42 * clamp(waveBand * 1.4, 0.0, 1.0), 0.12, length(grid));
      col = mix(col, mix(uAccent, vec3(0.12, 0.12, 0.12), 0.2), dotMask * waveBand * 0.45);
    }

    float vig = smoothstep(1.3, 0.45, centerDist);
    col = mix(vec3(0.895, 0.868, 0.818), col, 0.74 + 0.26 * vig);
  }

  // ---- Unified 5e Mechanical Atmosphere Grading (Art <-> Mechanic Cohesion) ----
  // 1. Concentration active: luminous arcane inner ring hum
  if (uConc > 0.01) {
    float r = length(p);
    float concRing = exp(-pow((r - 0.31) * 28.0, 2.0)) * (0.6 + 0.4 * sin(uTime * 3.1));
    vec3 concTint = (uTheme > 1.5 && uTheme < 2.5) ? vec3(0.86, 0.56, 0.98) : vec3(0.56, 0.30, 0.88);
    col = mix(col, mix(col, concTint, 0.55), clamp(concRing * uConc * 0.72, 0.0, 0.65));
  }

  // 2. Hidden / Unseen: Spider-Verse indigo halftone night-wash (Paper) / shadowed moonlight veil (Dark/Grimoire/Vellum)
  if (uUnseen > 0.01) {
    vec2 hGrid = fract(gl_FragCoord.xy / 7.0) - 0.5;
    float hDot = smoothstep(0.36, 0.14, length(hGrid));
    if (uTheme < 0.5) {
      // Paper: crisp Spider-Verse Ben-Day indigo night screen with luminous cream text contrast
      vec3 nightCol = mix(vec3(0.085, 0.105, 0.21), vec3(0.16, 0.21, 0.38), hDot * 0.72);
      col = mix(col, nightCol, uUnseen * 0.88);
    } else if (uTheme >= 2.5) {
      // Vellum: cool lapis moonlit manuscript wash
      col = mix(col, col * vec3(0.68, 0.74, 0.90) - vec3(0.06, 0.04, 0.0), uUnseen * 0.65);
    } else {
      // Grimoire & Dark: snuffed candlelight stealth mist with subtle indigo rim
      float edge = smoothstep(0.32, 0.92, centerDist);
      col = mix(col, col * vec3(0.58, 0.66, 0.86) + vec3(0.03, 0.06, 0.14) * edge, uUnseen * 0.72);
    }
  }

  // 3. Bloodied (<=25% HP) or 0 HP: subtle low-frequency crimson heartbeat edge vignette
  if (uDanger > 0.01) {
    float edge = smoothstep(0.42, 1.05, centerDist);
    float beat = pow(0.5 + 0.5 * sin(uTime * 4.4), 3.0);
    col = mix(col, mix(col, vec3(0.68, 0.08, 0.08), 0.75), edge * (0.28 + beat * 0.36) * uDanger);
  }

  outColor = vec4(col, 1.0);
}
`;

export function ArenaMatCanvas({
  accent,
  active,
  unseen,
  concentrating,
  danger,
}: {
  accent?: string | null;
  active?: boolean;
  unseen?: boolean;
  concentrating?: boolean;
  danger?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const accentRef = useRef<readonly [number, number, number]>(accentRgbOf(accent));
  const energyTargetRef = useRef(active ? 0.82 : 0.12);
  const stateRef = useRef({ unseen: !!unseen, concentrating: !!concentrating, danger: !!danger });

  accentRef.current = accentRgbOf(accent);
  energyTargetRef.current = active ? 0.85 : 0.12;
  stateRef.current = { unseen: !!unseen, concentrating: !!concentrating, danger: !!danger };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !supportsWebGL2()) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const prog = compileProgram(gl, FULLSCREEN_VERT, MAT_FRAG);
    if (!prog) return;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    let mouseX = 0.5;
    let mouseY = 0.5;
    let smoothX = 0.5;
    let smoothY = 0.5;
    let smoothEnergy = energyTargetRef.current;
    let smoothR = accentRef.current[0];
    let smoothG = accentRef.current[1];
    let smoothB = accentRef.current[2];
    let smoothUnseen = stateRef.current.unseen ? 1 : 0;
    let smoothConc = stateRef.current.concentrating ? 1 : 0;
    let smoothDanger = stateRef.current.danger ? 1 : 0;

    let pulseX = 0.5;
    let pulseY = 0.5;
    let pulseStart = -10;
    let pulseAmp = 0;
    let lastMoveAt = -10;
    let lastDrawTs = 0;

    let raf = 0;
    let disposed = false;
    const t0 = performance.now();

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

    const isStatic = () => reducedMotion() || usePrefs.getState().vfxLevel === 'off';

    const unsubPulse = gpuBus.onMatPulse((cmd) => {
      if (usePrefs.getState().vfxLevel === 'off') return;
      pulseX = cmd.nx ?? 0.5;
      pulseY = cmd.ny !== undefined ? 1 - cmd.ny : 0.5;
      pulseStart = (performance.now() - t0) / 1000;
      pulseAmp = (cmd.strength ?? 1.0) * (usePrefs.getState().vfxLevel === 'subtle' ? 0.45 : 1);
      if (cmd.accent) {
        const rgb = accentRgbOf(cmd.accent);
        smoothR = rgb[0];
        smoothG = rgb[1];
        smoothB = rgb[2];
      }
      renderFrame();
    });

    const renderFrame = () => {
      if (disposed) return;
      const staticNow = isStatic();
      const { w, h } = syncCanvasSize(canvas, 1.25);
      gl.viewport(0, 0, w, h);

      const now = (performance.now() - t0) / 1000;
      smoothX += (mouseX - smoothX) * 0.11;
      smoothY += (mouseY - smoothY) * 0.11;
      smoothEnergy += (energyTargetRef.current - smoothEnergy) * 0.12;
      smoothR += (accentRef.current[0] - smoothR) * 0.12;
      smoothG += (accentRef.current[1] - smoothG) * 0.12;
      smoothB += (accentRef.current[2] - smoothB) * 0.12;
      smoothUnseen += ((stateRef.current.unseen ? 1 : 0) - smoothUnseen) * 0.48;
      smoothConc += ((stateRef.current.concentrating ? 1 : 0) - smoothConc) * 0.42;
      smoothDanger += ((stateRef.current.danger ? 1 : 0) - smoothDanger) * 0.42;
      if (Math.abs((stateRef.current.unseen ? 1 : 0) - smoothUnseen) < 0.01) smoothUnseen = stateRef.current.unseen ? 1 : 0;
      if (Math.abs((stateRef.current.concentrating ? 1 : 0) - smoothConc) < 0.01) smoothConc = stateRef.current.concentrating ? 1 : 0;
      if (Math.abs((stateRef.current.danger ? 1 : 0) - smoothDanger) < 0.01) smoothDanger = stateRef.current.danger ? 1 : 0;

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
      gl.uniform1f(prog.u('uUnseen'), staticNow ? (stateRef.current.unseen ? 1 : 0) : smoothUnseen);
      gl.uniform1f(prog.u('uConc'), staticNow ? (stateRef.current.concentrating ? 1 : 0) : smoothConc);
      gl.uniform1f(prog.u('uDanger'), staticNow ? (stateRef.current.danger ? 1 : 0) : smoothDanger);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (ts: number) => {
      if (disposed) return;
      if (isStatic()) {
        raf = 0;
        renderFrame();
        return;
      }
      if (!document.hidden) {
        const now = (ts - t0) / 1000;
        const hot =
          energyTargetRef.current > 0.25 ||
          now - pulseStart < 1.5 ||
          now - lastMoveAt < 0.35 ||
          Math.abs((stateRef.current.unseen ? 1 : 0) - smoothUnseen) > 0.005 ||
          Math.abs((stateRef.current.concentrating ? 1 : 0) - smoothConc) > 0.005 ||
          Math.abs((stateRef.current.danger ? 1 : 0) - smoothDanger) > 0.005;
        const minGap = hot ? 14 : 42;
        if (ts - lastDrawTs >= minGap) {
          lastDrawTs = ts;
          renderFrame();
        }
      }
      raf = window.requestAnimationFrame(tick);
    };

    const unsubPrefs = usePrefs.subscribe((s, prev) => {
      if (s.vfxLevel !== prev.vfxLevel || s.reduceMotion !== prev.reduceMotion) {
        renderFrame();
        if (!isStatic() && !raf) raf = window.requestAnimationFrame(tick);
      }
    });

    const themeObs = new MutationObserver(() => {
      renderFrame();
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => renderFrame()) : null;
    resizeObs?.observe(canvas);

    renderFrame();
    if (!isStatic()) raf = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(raf);
      unsubPulse();
      unsubPrefs();
      themeObs.disconnect();
      resizeObs?.disconnect();
      parent?.removeEventListener('pointermove', onMove);
      parent?.removeEventListener('pointerleave', onLeave);
      gl.deleteVertexArray(vao);
      prog.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="duel-mat__gpu" aria-hidden="true" />;
}
