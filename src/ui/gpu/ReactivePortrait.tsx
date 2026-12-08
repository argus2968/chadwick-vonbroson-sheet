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
uniform float uCloak;      // 0..1 smooth displacement intensity
uniform float uSnap;       // 0..1 shatter pulse when cloak drops
uniform float uUnseen;     // 0..1 hidden/invisible shadow veil
uniform float uConc;       // 0..1 concentration aura
uniform float uLow;        // 0..1 bloodied (<50% / <25% HP)
uniform float uDown;       // 0..1 at 0 HP
uniform float uWard;       // 0..1 Shield Abjuration hex flash
uniform float uHit;        // 0..1 incoming damage crimson flash

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float hexLattice(vec2 p) {
  p *= 9.0;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float hex = max(abs(gv.x), dot(abs(gv), normalize(r)));
  return smoothstep(0.41, 0.49, hex);
}

/** Object-fit: cover with top-weighted framing (object-position 50% 18%) so faces never crop! */
vec2 coverUv(vec2 uv) {
  float boxR = uBoxAspect.x / max(uBoxAspect.y, 1.0);
  float texR = uTexAspect.x / max(uTexAspect.y, 1.0);
  vec2 s = vec2(1.0);
  if (boxR > texR) {
    s.y = texR / boxR;
  } else {
    s.x = boxR / texR;
  }
  vec2 c = (uv - vec2(0.5, 0.82)) * s + vec2(0.5, 0.82);
  return clamp(c, 0.002, 0.998);
}

void main() {
  // Flip Y so texture is right-side up in WebGL UV space
  vec2 baseUv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 uv = coverUv(vec2(vUv.x, vUv.y));
  // WebGL texture origin (UNPACK_FLIP_Y = true) matches vUv directly
  vec2 sampleUv = uv;

  float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float rimMask = smoothstep(0.28, 0.0, edgeDist);

  // ---- 1. Cloak of Displacement: subtle living mirage refraction + twin-echo edges ----
  vec2 warp = vec2(0.0);
  if (uCloak > 0.01) {
    float wave = sin(vUv.y * 18.0 + uTime * 2.4) * 0.0042 + sin(vUv.y * 34.0 - uTime * 3.8) * 0.0018;
    // Keep face center crisp while edges shimmer unmistakably
    float faceSafe = 0.25 + 0.75 * smoothstep(0.16, 0.48, length(vUv - vec2(0.5, 0.58)));
    warp.x += wave * uCloak * faceSafe;
  }
  if (uSnap > 0.01) {
    float jitter = (hash21(vec2(floor(vUv.y * 28.0), floor(uTime * 30.0))) - 0.5) * 0.055 * uSnap;
    warp.x += jitter;
  }

  vec3 col = texture(uTex, clamp(sampleUv + warp, 0.002, 0.998)).rgb;

  // Prismatic twin-echo ghost for Cloak of Displacement
  if (uCloak > 0.01 || uSnap > 0.01) {
    float off = (0.014 * uCloak + 0.042 * uSnap) * (0.75 + 0.25 * sin(uTime * 3.1));
    vec3 echoL = texture(uTex, clamp(sampleUv + vec2(-off, 0.003), 0.002, 0.998)).rgb;
    vec3 echoR = texture(uTex, clamp(sampleUv + vec2(off, -0.003), 0.002, 0.998)).rgb;
    vec3 mirage = vec3(echoR.r, col.g, echoL.b);
    float echoMix = clamp(uCloak * (0.18 + rimMask * 0.34) + uSnap * 0.65, 0.0, 0.78);
    col = mix(col, mirage, echoMix);
    // Subtle shimmering displacement veil sheen
    float shimmer = pow(0.5 + 0.5 * sin(vUv.x * 10.0 - vUv.y * 12.0 + uTime * 2.6), 4.0);
    col += vec3(0.28, 0.56, 0.95) * shimmer * rimMask * uCloak * 0.24;
  }

  // ---- 2. Hidden / Unseen: creeping shadow smoke & cool moonlight grade ----
  if (uUnseen > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 nightGrade = mix(vec3(lum) * vec3(0.76, 0.85, 1.05), col, 0.55);
    float smoke = 0.5 + 0.5 * sin(vUv.x * 8.0 + uTime * 1.1) * cos(vUv.y * 9.0 - uTime * 0.9);
    float shadowVeil = smoothstep(0.45, 0.0, edgeDist + smoke * 0.08);
    col = mix(col, nightGrade * (1.0 - shadowVeil * 0.55), uUnseen);
  }

  // ---- 3. Concentration: warm gilded / arcane rune halo & subtle rising sparks ----
  if (uConc > 0.01) {
    float pulse = 0.65 + 0.35 * sin(uTime * 3.2);
    vec3 concCol = uTheme > 1.5 ? vec3(0.95, 0.74, 0.32) : vec3(0.66, 0.42, 0.98);
    col += concCol * rimMask * pulse * uConc * 0.52;
    // Tiny rising arcane motes near frame sides
    float mote = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float sx = fract(hash21(vec2(fi, 2.3)) * 0.85 + 0.08);
      float sy = fract(hash21(vec2(fi, 7.1)) + uTime * (0.14 + 0.04 * fi));
      float d = length(vUv - vec2(sx, sy));
      mote += smoothstep(0.025, 0.0, d) * smoothstep(0.0, 0.2, sy) * smoothstep(1.0, 0.75, sy);
    }
    col += concCol * mote * uConc * 0.75;
  }

  // ---- 4. Bloodied / 0 HP: heartbeat crimson vignette or pale downed desaturation ----
  if (uLow > 0.01) {
    float beat = pow(0.5 + 0.5 * sin(uTime * 4.8), 3.0);
    col = mix(col, col * vec3(1.12, 0.62, 0.60) + vec3(0.42, 0.04, 0.04), rimMask * (0.35 + beat * 0.42) * uLow);
  }
  if (uDown > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(lum * 0.78) * (1.0 - rimMask * 0.45), uDown * 0.85);
  }

  // ---- 5. Sweeping Hexagonal Abjuration Ward Flash (Shield +5 AC) ----
  if (uWard > 0.01) {
    float hex = hexLattice(vUv);
    float sweep = exp(-pow((vUv.y - (1.0 - uWard)) * 6.0, 2.0));
    vec3 wardCol = vec3(0.32, 0.74, 1.0);
    col += wardCol * (hex * 0.65 + sweep * 0.55 + rimMask * 0.45) * uWard;
  }

  // ---- 6. Incoming Hit Crimson Recoil Flash ----
  if (uHit > 0.01) {
    col = mix(col, vec3(0.95, 0.24, 0.18), (0.28 + rimMask * 0.45) * uHit);
  }

  // Subtle dark rim grounding matching frame depth
  col *= 1.0 - rimMask * 0.18;

  // Unused helper reference guard
  col += (baseUv.x - baseUv.x);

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
