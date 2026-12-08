/**
 * ReactivePortrait: Live WebGL2 State-Reactive Character Portrait Shader.
 * Renders Chadwick's (or any custom character's) portrait inside `.hstand__inner` with
 * real-time GLSL effects wired strictly to 5e combat state:
 *   - Cloak of Displacement ON : Subtle living twin-echo mirage refraction wave
 *   - Cloak Snap OFF           : 480ms prismatic refraction shatter pulse
 *   - Hidden / Unseen          : Creeping shadow-ink veil & cool moonlight edge grade
 *   - Concentration active     : Warm gilded / amethyst orbiting rim radiance & rising motes
 *   - Bloodied / 0 HP          : Subtle crimson heartbeat vignette (desaturated at 0 HP)
 *   - Shield / Hit flash       : Sweeping hexagonal Abjuration ward lattice or directional strike flash
 *
 * Automatically falls back to crisp `<img>` if WebGL2 is unavailable or under reduced motion.
 */
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../fx';
import { gpuBus } from './fxBus';
import { FULLSCREEN_VERT, compileProgram, skinIndex, supportsWebGL2, syncCanvasSize } from './gl';

const PORTRAIT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uTexAspect;  // image (w, h)
uniform vec2 uBoxAspect;  // canvas (w, h)
uniform float uTime;
uniform float uTheme;
uniform float uCloak;      // 0..1 smooth displacement intensity (2-plate ChromaShifter offset)
uniform float uSnap;       // 0..1 shatter pulse when cloak drops
uniform float uUnseen;     // 0..1 hidden/invisible (Spider-Noir chiaroscuro + halftone border screen)
uniform float uConc;       // 0..1 concentration aura (Hades hex border + acidic rim)
uniform float uLow;        // 0..1 bloodied (<50% / <25% HP) crimson diagonal ink slashes
uniform float uDown;       // 0..1 at 0 HP woodcut halftone desaturation
uniform float uWard;       // 0..1 Shield Abjuration hex flash
uniform float uHit;        // 0..1 incoming damage crimson flash

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float benDay(vec2 px, float cell, float cov) {
  if (cov <= 0.02) return 0.0;
  vec2 rp = rot2(0.785398) * px;
  vec2 g = fract(rp / cell) - 0.5;
  float r = clamp(cov, 0.0, 1.0) * 0.47;
  return smoothstep(r + 0.14, r - 0.14, length(g));
}

float hexLattice(vec2 p) {
  p *= 9.0;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float hex = max(abs(gv.x), dot(abs(gv), normalize(r)));
  return smoothstep(0.41, 0.48, hex);
}

/** Object-fit: cover with top-weighted framing (object-position 50% 16%) so faces never crop! */
vec2 coverUv(vec2 uv) {
  float boxR = uBoxAspect.x / max(uBoxAspect.y, 1.0);
  float texR = uTexAspect.x / max(uTexAspect.y, 1.0);
  vec2 s = vec2(1.0);
  if (boxR > texR) {
    s.y = texR / boxR;
  } else {
    s.x = boxR / texR;
  }
  vec2 c = (uv - vec2(0.5, 0.84)) * s + vec2(0.5, 0.84);
  return clamp(c, 0.002, 0.998);
}

void main() {
  vec2 uv = coverUv(vUv);
  vec2 px = gl_FragCoord.xy;
  float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float rimMask = smoothstep(0.24, 0.0, edgeDist);
  float tightRim = smoothstep(0.09, 0.0, edgeDist);

  // Crisp stepped horizontal shear only during instant Cloak Snap shatter
  vec2 sampleUv = uv;
  if (uSnap > 0.01) {
    float band = floor(vUv.y * 14.0);
    float shift = (hash21(vec2(band, floor(uTime * 18.0))) - 0.5) * 0.08 * uSnap;
    sampleUv.x = clamp(sampleUv.x + shift, 0.002, 0.998);
  }

  vec3 col = texture(uTex, sampleUv).rgb;

  // Subtle cohesive print micro-tooth & Mignola shadow crispness across all states
  float tooth = (hash21(floor(px * 0.9)) - 0.5) * 0.025;
  col = clamp((col - 0.5) * 1.06 + 0.5 + tooth, 0.0, 1.0);

  // ---- 1. Cloak of Displacement: Crisp Spider-Verse 2-Plate ChromaShifter Misregistration ----
  if (uCloak > 0.01 || uSnap > 0.01) {
    // Stepped 12fps plate micro-jitter on shoulders/edges while keeping face crystal-clear
    float stepT = floor(uTime * 12.0) / 12.0;
    float faceSafe = 0.20 + 0.80 * smoothstep(0.18, 0.44, length(vUv - vec2(0.5, 0.62)));
    float offX = (0.014 * uCloak + 0.044 * uSnap) * (0.75 + 0.25 * sin(stepT * 5.2)) * faceSafe;
    vec3 plateC = texture(uTex, clamp(sampleUv + vec2(-offX, 0.003), 0.002, 0.998)).rgb;
    vec3 plateM = texture(uTex, clamp(sampleUv + vec2(offX, -0.003), 0.002, 0.998)).rgb;
    vec3 shifted = vec3(plateM.r, col.g, plateC.b);
    float echoMix = clamp(uCloak * (0.28 + rimMask * 0.46) + uSnap * 0.82, 0.0, 0.88);
    col = mix(col, shifted, echoMix);
    // Sharp cyan acidic registration edge kiss
    col = mix(col, vec3(0.22, 0.92, 0.98), tightRim * uCloak * 0.48);
  }

  // ---- 2. Hidden / Unseen: Spider-Noir Pitch-Black Chiaroscuro + Visible Tapering Ben-Day Halftone Veil ----
  if (uUnseen > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    // Hard Mignola chiaroscuro curve crushing dark shadows to crisp midnight ink while preserving eyes
    float chiaroscuro = smoothstep(0.14, 0.72, lum);
    vec3 noir = mix(vec3(0.025, 0.042, 0.095), mix(vec3(0.76, 0.88, 1.0), col, 0.42), chiaroscuro);
    float hDot = benDay(px, 8.0, clamp(rimMask * 0.95 + (1.0 - chiaroscuro) * 0.42, 0.0, 0.95));
    noir = mix(noir, vec3(0.18, 0.82, 0.98), hDot * (0.24 + rimMask * 0.44));
    noir += vec3(0.22, 0.92, 0.96) * tightRim * 0.65;
    col = mix(col, noir, uUnseen);
  }

  // ---- 3. Concentration: Sharp Hades Hexagonal Rune Border + Acidic Directional Rim ----
  if (uConc > 0.01) {
    float hex = hexLattice(vUv);
    float beat = 0.68 + 0.32 * sin(uTime * 3.4);
    vec3 concCol = uTheme > 1.5 ? vec3(0.98, 0.76, 0.28) : vec3(0.72, 0.42, 1.0);
    col = mix(col, concCol, clamp((hex * rimMask * 0.75 + tightRim * 0.85) * beat * uConc, 0.0, 0.82));
  }

  // ---- 4. Bloodied / 0 HP: Mignola Contrast + Bold Crimson Diagonal Ink Slashes ----
  if (uLow > 0.01) {
    vec2 rp = rot2(-0.785398) * px;
    float slash = smoothstep(0.28, 0.12, abs(fract(rp.y / 9.5) - 0.5));
    float beat = step(0.55, 0.5 + 0.5 * sin(uTime * 4.8)) * 0.35 + 0.65;
    col = mix(col, vec3(0.88, 0.10, 0.12), slash * rimMask * 0.78 * beat * uLow);
    col = mix(col, vec3(0.94, 0.16, 0.14), tightRim * 0.55 * uLow);
  }
  if (uDown > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float woodcut = benDay(px, 6.5, 1.0 - lum);
    vec3 downed = mix(vec3(0.88, 0.84, 0.78), vec3(0.05, 0.05, 0.07), woodcut);
    col = mix(col, downed, uDown * 0.86);
  }

  // ---- 5. Sweeping Hexagonal Abjuration Ward Flash (Shield +5 AC) ----
  if (uWard > 0.01) {
    float hex = hexLattice(vUv);
    float sweep = smoothstep(0.14, 0.0, abs(vUv.y - (1.0 - uWard)));
    vec3 wardCol = vec3(0.26, 0.88, 1.0);
    col = mix(col, wardCol, clamp((hex * 0.75 + sweep * 0.85 + tightRim * 0.75) * uWard, 0.0, 0.9));
  }

  // ---- 6. Incoming Hit Crimson Recoil Flash ----
  if (uHit > 0.01) {
    col = mix(col, vec3(0.96, 0.18, 0.14), (0.32 + rimMask * 0.52) * uHit);
  }

  // Crisp inner ink frame anchor
  col = mix(col, vec3(0.03, 0.03, 0.05), smoothstep(0.025, 0.0, edgeDist) * 0.72);

  outColor = vec4(col, 1.0);
}`;

export interface ReactivePortraitProps {
  src: string;
  alt: string;
  cloakOn: boolean;
  unseen: boolean;
  concentrating: boolean;
  lowHp: boolean;
  down: boolean;
}

export function ReactivePortrait({
  src,
  alt,
  cloakOn,
  unseen,
  concentrating,
  lowHp,
  down,
}: ReactivePortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(() => !supportsWebGL2());

  const stateRef = useRef({ cloakOn, unseen, concentrating, lowHp, down });
  stateRef.current = { cloakOn, unseen, concentrating, lowHp, down };

  const prevCloakRef = useRef(cloakOn);
  const snapRef = useRef(0);
  const wardRef = useRef(0);
  const hitRef = useRef(0);

  // Trigger instant shatter impulse whenever Cloak of Displacement drops
  useEffect(() => {
    if (prevCloakRef.current && !cloakOn) {
      snapRef.current = 1.0;
    }
    prevCloakRef.current = cloakOn;
  }, [cloakOn]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || fallback || !supportsWebGL2()) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      setFallback(true);
      return;
    }

    const prog = compileProgram(gl, FULLSCREEN_VERT, PORTRAIT_FRAG);
    if (!prog) {
      setFallback(true);
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    let texW = 1;
    let texH = 1;
    let texReady = false;
    let disposed = false;

    const img = new Image();
    img.onload = () => {
      if (disposed || !tex) return;
      texW = img.naturalWidth || 1;
      texH = img.naturalHeight || 1;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      texReady = true;
      if (reducedMotion()) renderFrame(0.016);
    };
    img.onerror = () => {
      if (!disposed) setFallback(true);
    };
    img.src = src;

    let sCloak = stateRef.current.cloakOn ? 1 : 0;
    let sUnseen = stateRef.current.unseen ? 1 : 0;
    let sConc = stateRef.current.concentrating ? 1 : 0;
    let sLow = stateRef.current.lowHp ? 1 : 0;
    let sDown = stateRef.current.down ? 1 : 0;

    const unsubPulse = gpuBus.onPortraitPulse((cmd) => {
      if (cmd.kind === 'cloak-snap') snapRef.current = 1.0;
      else if (cmd.kind === 'ward') wardRef.current = 1.0;
      else if (cmd.kind === 'hit') hitRef.current = 1.0;
    });

    const t0 = performance.now();
    let lastTs = t0;
    let raf = 0;
    const quiet = reducedMotion();

    const renderFrame = (dt: number) => {
      if (disposed || !texReady) return;
      const { w, h } = syncCanvasSize(canvas, 2);
      gl.viewport(0, 0, w, h);

      const st = stateRef.current;
      const k = Math.min(1, dt * 8);
      sCloak += ((st.cloakOn ? 1 : 0) - sCloak) * k;
      sUnseen += ((st.unseen ? 1 : 0) - sUnseen) * k;
      sConc += ((st.concentrating ? 1 : 0) - sConc) * k;
      sLow += ((st.lowHp ? 1 : 0) - sLow) * k;
      sDown += ((st.down ? 1 : 0) - sDown) * k;

      snapRef.current = Math.max(0, snapRef.current - dt * 2.1);
      wardRef.current = Math.max(0, wardRef.current - dt * 1.9);
      hitRef.current = Math.max(0, hitRef.current - dt * 2.8);

      gl.useProgram(prog.program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);

      gl.uniform1i(prog.u('uTex'), 0);
      gl.uniform2f(prog.u('uTexAspect'), texW, texH);
      gl.uniform2f(prog.u('uBoxAspect'), w, h);
      gl.uniform1f(prog.u('uTime'), quiet ? 1.5 : (performance.now() - t0) / 1000);
      gl.uniform1f(prog.u('uTheme'), skinIndex());
      gl.uniform1f(prog.u('uCloak'), sCloak);
      gl.uniform1f(prog.u('uSnap'), snapRef.current);
      gl.uniform1f(prog.u('uUnseen'), sUnseen);
      gl.uniform1f(prog.u('uConc'), sConc);
      gl.uniform1f(prog.u('uLow'), sLow);
      gl.uniform1f(prog.u('uDown'), sDown);
      gl.uniform1f(prog.u('uWard'), wardRef.current);
      gl.uniform1f(prog.u('uHit'), hitRef.current);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    let lastDrawTs = 0;
    const tick = (ts: number) => {
      if (disposed) return;
      const st = stateRef.current;
      const hot =
        snapRef.current > 0.01 ||
        wardRef.current > 0.01 ||
        hitRef.current > 0.01 ||
        Math.abs((st.cloakOn ? 1 : 0) - sCloak) > 0.02 ||
        Math.abs((st.unseen ? 1 : 0) - sUnseen) > 0.02 ||
        Math.abs((st.down ? 1 : 0) - sDown) > 0.02;
      const minGap = hot ? 14 : 42;
      if (!document.hidden && ts - lastDrawTs >= minGap) {
        const dt = Math.min(0.08, Math.max(0.001, (ts - lastTs) / 1000));
        lastTs = ts;
        lastDrawTs = ts;
        renderFrame(dt);
      }
      if (!quiet) raf = window.requestAnimationFrame(tick);
    };

    if (!quiet) raf = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      unsubPulse();
      window.cancelAnimationFrame(raf);
      gl.deleteTexture(tex);
      gl.deleteVertexArray(vao);
      prog.dispose();
    };
  }, [src, fallback]);

  if (fallback) {
    return <img className="hstand__img" src={src} alt={alt} />;
  }

  return (
    <canvas
      ref={canvasRef}
      className="hstand__img hstand__gpu"
      role="img"
      aria-label={alt}
    />
  );
}
