/**
 * ArenaMatCanvas: Living WebGL2 Graphic Duel-Mat Shader (One Artstyle, Four Themes).
 * Renders directly beneath the crisp DOM dice/verdict UI inside `.duel-mat__clip` with zero
 * pointer interception and automatic idle/hidden throttling.
 *
 * Unified Artstyle across all 4 themes:
 *  - Bold architectural diagonal flat color-block planes (zero muddy radial spotlight fog)
 *  - Clearly visible rotated 45-degree variable-radius Ben-Day halftone print dots doing real lighting/shadow
 *  - Directional pen/burin crosshatching carving deep corner shadow masses
 *  - Painterly Arcane dry-brush / press-rag surface grain + crisp geometric compass sightlines
 *  - Chunky expanding Ben-Day halftone impact wave on every roll/attack pulse
 *  - Unified 5e mechanical posture grading (Hidden = Spider-Noir chiaroscuro + cyan halftone,
 *    Concentration = sharp hex arcane ring, Bloodied = Mignola contrast + crimson ink slashes)
 *
 * Four Themes living inside that single artstyle:
 *  - 0 (Paper):    Warm rag cream + charcoal ink slabs + burnt vermilion/ochre halftone dots
 *  - 1 (Dark):     Pitch-black ink + midnight indigo-obsidian planes + electric cyan/jade tapering halftone dots
 *  - 2 (Grimoire): Deep forged iron + dark slate architectural facets + burnished brass/crimson halftone dots
 *  - 3 (Vellum):   Sunlit alabaster parchment + warm umber shadows + lapis/gilt halftone dots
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
uniform float uUnseen;    // 0..1 Hidden / Invisible (Spider-Noir chiaroscuro + cyan halftone screen)
uniform float uConc;      // 0..1 Concentration active (Hades hex arcane ring + acidic rim)
uniform float uDanger;    // 0..1 Bloodied (<=25% HP) or 0 HP (crimson ink slashes + Mignola contrast)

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

/**
 * Spider-Verse 'Thresher' variable-radius rotated 45-degree Ben-Day halftone screen.
 * Returns crisp anti-aliased dot mask whose radius scales cleanly with \`coverage\` (0..1).
 */
float benDay(vec2 fragPx, float cellPx, float angleRad, float coverage) {
  if (coverage <= 0.015) return 0.0;
  vec2 rp = rot2(angleRad) * fragPx;
  vec2 cell = fract(rp / cellPx) - 0.5;
  float dist = length(cell);
  float r = clamp(coverage, 0.0, 1.0) * 0.48;
  float aa = 1.25 / cellPx;
  return smoothstep(r + aa, r - aa, dist);
}

/**
 * Spider-Verse 'Hatcher' / Hades directional pen-and-burin ink hatching.
 */
float inkHatch(vec2 fragPx, float spacingPx, float angleRad, float weight) {
  if (weight <= 0.02) return 0.0;
  vec2 rp = rot2(angleRad) * fragPx;
  float wave = abs(fract(rp.y / spacingPx) - 0.5);
  float jitter = (noise(rp * 0.045) - 0.5) * 0.08;
  float halfW = clamp(weight, 0.0, 1.0) * 0.28 + jitter;
  float aa = 1.1 / spacingPx;
  return smoothstep(halfW + aa, halfW - aa, wave);
}

/** Crisp hexagonal lattice for Concentration / Abjuration wards. */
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

/**
 * Restrained Constructivist / Hades geometric compass sightlines.
 * Crisp architectural framing lines & diamond pointers without noisy wireframe spin.
 */
float stageSightlines(vec2 p, float t) {
  float r = length(p);
  float ang = atan(p.y, p.x);
  float px = 1.65 / max(min(uRes.x, uRes.y), 320.0);

  float lines = 0.0;
  // Crisp outer architectural arc + inner sighting circle
  lines += smoothstep(px * 1.45, 0.0, abs(r - 0.47)) * 0.85;
  lines += smoothstep(px * 1.05, 0.0, abs(r - 0.505)) * 0.45;
  lines += smoothstep(px * 1.1, 0.0, abs(r - 0.29)) * 0.55;

  // 12 crisp registration ticks along the main circle
  float angSlow = ang - t * 0.015;
  float tickMaj = abs(fract(angSlow * 12.0 / 6.28318 + 0.5) - 0.5);
  lines += smoothstep(0.045, 0.0, tickMaj) * step(0.45, r) * step(r, 0.525) * 0.9;

  // Cardinal hairline axes (broken cleanly across center so verdict/dice stay airy)
  float ax = smoothstep(px * 1.15, 0.0, abs(p.x)) * step(0.32, abs(p.y)) * step(abs(p.y), 0.72);
  float ay = smoothstep(px * 1.15, 0.0, abs(p.y)) * step(0.32, abs(p.x)) * step(abs(p.x), 0.84);
  lines += (ax + ay) * 0.52;

  // 4 sharp cardinal diamond markers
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

  // ---- 1. Architectural Diagonal Color-Block Planes (Spider-Noir / Gwen / Persona geometry) ----
  // Two bold tilted architectural shadow planes anchoring opposite corners of the stage
  float diagA = (uv.x * 0.78 + uv.y * 0.62);        // bottom-left -> top-right ramp
  float diagB = ((1.0 - uv.x) * 0.72 + uv.y * 0.68); // bottom-right -> top-left ramp
  float planeShadowTL = smoothstep(0.36, 0.34, diagA);   // hard stepped bottom-left ink plane
  float planeShadowTR = smoothstep(0.34, 0.32, diagB);   // hard stepped bottom-right ink plane
  float planeAccentBand = smoothstep(0.76, 0.78, diagA) * smoothstep(0.95, 0.93, diagA);

  // Arcane dry-brush painterly grain (visible stroke texture, never sterile smooth gradient)
  float brushStroke = fbm(vec2(uv.x * aspect * 9.0 + uv.y * 2.5, uv.y * 18.0));
  float ragTooth = (hash21(floor(fragPx * 0.85)) - 0.5) * 0.032;

  // ---- 2. Variable-Radius Rotated 45-deg Ben-Day Halftone Field (Spider-Noir & Spider-Gwen taper!) ----
  // Keep center reading zone crisp & calm; concentrate bold tapering Ben-Day dots in architectural corners & shadow wedges.
  float edgeRamp = smoothstep(0.32, 0.92, max(abs(uv.x - 0.5) * 1.52, abs(uv.y - 0.5) * 1.56));
  float diagHalftoneZone = smoothstep(0.42, 0.10, diagA) * 0.84 + smoothstep(0.40, 0.08, diagB) * 0.72;
  float ptrHalftoneCone = smoothstep(0.38, 0.05, mouseDist) * (0.22 + uEnergy * 0.36);
  float dotCoverage = clamp(edgeRamp * 0.76 + diagHalftoneZone * 0.52 + ptrHalftoneCone * 0.38, 0.0, 0.96);

  // Crisp ~11.5px cell pitch rotated 45 deg — genuinely readable print dots!
  float dotsMain = benDay(fragPx, 11.5, 0.785398, dotCoverage);
  // Secondary tighter accent dots under hover / combat energy cone
  float dotsEnergy = benDay(fragPx, 9.0, 0.5236, ptrHalftoneCone * 0.92);

  // ---- 3. Directional Ink/Burin Crosshatching in Deepest Corner Shadows ----
  float deepCorner = smoothstep(0.56, 0.96, length((uv - 0.5) * vec2(1.45, 1.55)));
  float hatch1 = inkHatch(fragPx, 8.5, -0.62, deepCorner * 0.72);
  float hatch2 = inkHatch(fragPx, 10.5, 0.58, smoothstep(0.74, 0.99, length((uv - 0.5) * vec2(1.5, 1.6))) * 0.50);
  float hatchMask = clamp(hatch1 + hatch2 * 0.6, 0.0, 1.0);

  // ---- 4. Chunky Expanding Ben-Day Halftone Shockwave on Roll / Attack Pulse ----
  vec2 pp = (uPulsePos - 0.5) * vec2(aspect, 1.0);
  float pDist = length(p - pp);
  float waveR = uPulseAge * 1.22;
  float waveFade = smoothstep(1.25, 0.0, uPulseAge) * uPulseAmp;
  float waveBand = smoothstep(0.11, 0.0, abs(pDist - waveR)) * waveFade;
  float waveInkRing = smoothstep(0.016, 0.0, abs(pDist - waveR)) * waveFade;
  float waveDots = benDay(fragPx, 9.5, 0.785398, clamp(waveBand * 1.15, 0.0, 0.95));

  // Sightlines
  float sight = stageSightlines(p, uTime);

  // ---- 5. Theme Palettes Living Inside This Single Artstyle ----
  vec3 col;
  vec3 dotCol;
  vec3 hatchCol;
  vec3 lineCol;
  vec3 rimAccent;

  if (uTheme > 1.5 && uTheme < 2.5) {
    // GRIMOIRE: Forged Dark Iron + Architectural Slate Facets + Chased Brass & Crimson Halftone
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
    // VELLUM: Sunlit Alabaster Parchment + Warm Architectural Folio Planes + Lapis & Gilt Halftone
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
    // DARK: Spider-Noir / Hades II Midnight Indigo-Obsidian + Electric Cyan-Blue Tapering Halftones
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
    // PAPER: Daylight Press Rag Cream + Constructivist Ink Wedges + Bold Charcoal & Vermilion Ben-Day Dots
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

  // Apply crisp sightlines & graphic halftone impact wave
  col = mix(col, lineCol, clamp(sight * (0.34 + uEnergy * 0.22), 0.0, 0.72));
  if (waveFade > 0.01) {
    vec3 pulseCol = mix(uAccent, rimAccent, 0.32);
    col = mix(col, pulseCol, clamp(waveDots * 0.62 + waveInkRing * 0.85, 0.0, 0.92));
  }

  // ---- 6. Unified 5e Mechanical Posture Grading (Same Artstyle Across All Themes) ----
  // 1) Concentration active: sharp Hades hexagonal arcane ward band + luminous rim
  if (uConc > 0.01) {
    float r = length(p);
    float ringBand = smoothstep(0.08, 0.0, abs(r - 0.35));
    float hex = hexLattice(p * 0.92);
    float beat = 0.68 + 0.32 * sin(uTime * 3.4);
    vec3 concCol = (uTheme > 1.5 && uTheme < 2.5) ? vec3(0.84, 0.52, 0.98) : vec3(0.60, 0.32, 0.96);
    col = mix(col, concCol, clamp((hex * ringBand * 0.75 + smoothstep(0.012, 0.0, abs(r - 0.35)) * 0.85) * beat * uConc, 0.0, 0.72));
  }

  // 2) Hidden / Unseen: Stark Spider-Noir pitch-black chiaroscuro + chunky cyan/indigo tapering halftone screen
  if (uUnseen > 0.01) {
    float noirEdge = smoothstep(0.18, 0.85, centerDist);
    float noirDots = benDay(fragPx, 10.5, 0.785398, clamp(0.28 + noirEdge * 0.68, 0.0, 0.95));
    vec3 noirGround = vec3(0.025, 0.042, 0.095);
    vec3 noirDotCol = vec3(0.16, 0.78, 0.96);
    vec3 noirPlate = mix(noirGround, noirDotCol, noirDots * 0.44);
    float blendAmt = (uTheme < 0.5 || uTheme >= 2.5) ? 0.86 : 0.74;
    col = mix(col, noirPlate, uUnseen * blendAmt);
  }

  // 3) Bloodied (<=25% HP) or 0 HP: Mignola shadow crush + bold diagonal crimson ink slashes on edges
  if (uDanger > 0.01) {
    float edge = smoothstep(0.36, 0.92, centerDist);
    float slashes = inkHatch(fragPx, 11.0, -0.785398, edge * 0.85);
    float beat = step(0.55, 0.5 + 0.5 * sin(uTime * 4.6)) * 0.35 + 0.65;
    vec3 crimson = vec3(0.84, 0.10, 0.12);
    col = mix(col, crimson, clamp(slashes * edge * 0.75 * beat * uDanger, 0.0, 0.78));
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
