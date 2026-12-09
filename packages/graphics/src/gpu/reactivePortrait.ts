/**
 * ReactivePortrait (`mountReactivePortrait`): Live 12fps WebGL2 State-Reactive Portrait Shader.
 *
 * - 12fps 2-plate `ChromaShifter` Cloak of Displacement snapping on hit (`uSnap`)
 * - Unseen Spider-Noir chiaroscuro + cyan halftone veil (`uUnseen`)
 * - Concentration hexagonal rune border + acidic directional rim (`uConc`)
 * - Bloodied crimson diagonal ink slashes (`uLow`) & 0 HP woodcut halftone (`uDown`)
 * - Sweeping Abjuration Ward hex flash (`uWard`) & incoming hit flash (`uHit`)
 * - Automatic `<img>` fallback when WebGL2 is unavailable or image load fails
 */
import { reducedMotion } from '../fx/step';
import { DEFAULT_GRAPHICS_PREFS, type GraphicsPrefs, type ReactivePortraitState } from '../types';
import { gpuBus } from './fxBus';
import { FULLSCREEN_VERT, compileProgram, skinIndex, supportsWebGL2, syncCanvasSize } from './gl';

export interface ReactivePortraitHandle {
  render(): void;
  isFallback(): boolean;
  dispose(): void;
}

const PORTRAIT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uTexAspect;
uniform vec2 uBoxAspect;
uniform float uTime;
uniform float uTheme;
uniform float uCloak;
uniform float uSnap;
uniform float uUnseen;
uniform float uConc;
uniform float uLow;
uniform float uDown;
uniform float uWard;
uniform float uHit;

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

  vec2 sampleUv = uv;
  if (uSnap > 0.01) {
    float band = floor(vUv.y * 14.0);
    float shift = (hash21(vec2(band, floor(uTime * 12.0))) - 0.5) * 0.08 * uSnap;
    sampleUv.x = clamp(sampleUv.x + shift, 0.002, 0.998);
  }

  vec3 col = texture(uTex, sampleUv).rgb;
  float tooth = (hash21(floor(px * 0.9)) - 0.5) * 0.025;
  col = clamp((col - 0.5) * 1.06 + 0.5 + tooth, 0.0, 1.0);

  // 12fps 2-plate ChromaShifter Cloak of Displacement
  if (uCloak > 0.01 || uSnap > 0.01) {
    float stepT = floor(uTime * 12.0) / 12.0;
    float faceSafe = 0.20 + 0.80 * smoothstep(0.18, 0.44, length(vUv - vec2(0.5, 0.62)));
    float offX = (0.014 * uCloak + 0.044 * uSnap) * (0.75 + 0.25 * sin(stepT * 5.2)) * faceSafe;
    vec3 plateC = texture(uTex, clamp(sampleUv + vec2(-offX, 0.003), 0.002, 0.998)).rgb;
    vec3 plateM = texture(uTex, clamp(sampleUv + vec2(offX, -0.003), 0.002, 0.998)).rgb;
    vec3 shifted = vec3(plateM.r, col.g, plateC.b);
    float echoMix = clamp(uCloak * (0.28 + rimMask * 0.46) + uSnap * 0.82, 0.0, 0.88);
    col = mix(col, shifted, echoMix);
    col = mix(col, vec3(0.22, 0.92, 0.98), tightRim * uCloak * 0.48);
  }

  // Unseen Noir Chiaroscuro
  if (uUnseen > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float chiaroscuro = smoothstep(0.14, 0.72, lum);
    vec3 noir = mix(vec3(0.025, 0.042, 0.095), mix(vec3(0.76, 0.88, 1.0), col, 0.42), chiaroscuro);
    float hDot = benDay(px, 8.0, clamp(rimMask * 0.95 + (1.0 - chiaroscuro) * 0.42, 0.0, 0.95));
    noir = mix(noir, vec3(0.18, 0.82, 0.98), hDot * (0.24 + rimMask * 0.44));
    noir += vec3(0.22, 0.92, 0.96) * tightRim * 0.65;
    col = mix(col, noir, uUnseen);
  }

  // Concentration Hex Halo
  if (uConc > 0.01) {
    float hex = hexLattice(vUv);
    float beat = 0.68 + 0.32 * sin(uTime * 3.4);
    vec3 concCol = uTheme > 1.5 ? vec3(0.98, 0.76, 0.28) : vec3(0.72, 0.42, 1.0);
    col = mix(col, concCol, clamp((hex * rimMask * 0.75 + tightRim * 0.85) * beat * uConc, 0.0, 0.82));
  }

  // Bloodied Slashes
  if (uLow > 0.01) {
    vec2 rp = rot2(-0.785398) * px;
    float slash = smoothstep(0.28, 0.12, abs(fract(rp.y / 9.5) - 0.5));
    float beat = step(0.55, 0.5 + 0.5 * sin(uTime * 4.8)) * 0.35 + 0.65;
    col = mix(col, vec3(0.88, 0.10, 0.12), slash * rimMask * 0.78 * beat * uLow);
    col = mix(col, vec3(0.94, 0.16, 0.14), tightRim * 0.55 * uLow);
  }

  // 0 HP Woodcut
  if (uDown > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float woodcut = benDay(px, 6.5, 1.0 - lum);
    vec3 downed = mix(vec3(0.88, 0.84, 0.78), vec3(0.05, 0.05, 0.07), woodcut);
    col = mix(col, downed, uDown * 0.86);
  }

  // Ward Hex Flash
  if (uWard > 0.01) {
    float hex = hexLattice(vUv);
    float sweep = smoothstep(0.14, 0.0, abs(vUv.y - (1.0 - uWard)));
    vec3 wardCol = vec3(0.26, 0.88, 1.0);
    col = mix(col, wardCol, clamp((hex * 0.75 + sweep * 0.85 + tightRim * 0.75) * uWard, 0.0, 0.9));
  }

  // Hit Recoil
  if (uHit > 0.01) {
    col = mix(col, vec3(0.96, 0.18, 0.14), (0.32 + rimMask * 0.52) * uHit);
  }

  col = mix(col, vec3(0.03, 0.03, 0.05), smoothstep(0.025, 0.0, edgeDist) * 0.72);
  outColor = vec4(col, 1.0);
}`;

function swapCanvasToImg(canvas: HTMLCanvasElement, st: ReactivePortraitState): HTMLImageElement | null {
  if (typeof document === 'undefined') return null;
  const img = document.createElement('img');
  img.className = canvas.className ? `${canvas.className} hstand__img--fallback` : 'hstand__img';
  img.src = st.src;
  img.alt = st.alt;
  canvas.dataset.fallback = 'true';
  if (canvas.parentElement) {
    canvas.style.display = 'none';
    const existing = canvas.parentElement.querySelector<HTMLImageElement>('img.hstand__img--fallback');
    if (existing) {
      existing.src = st.src;
      existing.alt = st.alt;
      return existing;
    }
    canvas.parentElement.insertBefore(img, canvas.nextSibling);
  }
  return img;
}

export function mountReactivePortrait(
  canvas: HTMLCanvasElement,
  getState: () => ReactivePortraitState,
  getPrefs: () => GraphicsPrefs = () => DEFAULT_GRAPHICS_PREFS,
): ReactivePortraitHandle {
  let fallback = !supportsWebGL2();
  let fallbackImg: HTMLImageElement | null = null;
  let disposed = false;

  const enterFallback = () => {
    fallback = true;
    fallbackImg = swapCanvasToImg(canvas, getState());
  };

  if (fallback) {
    enterFallback();
    return {
      render() {
        const st = getState();
        if (fallbackImg) {
          if (fallbackImg.src !== st.src) fallbackImg.src = st.src;
          fallbackImg.alt = st.alt;
        }
      },
      isFallback: () => true,
      dispose() {
        disposed = true;
      },
    };
  }

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    enterFallback();
    return {
      render() {
        const st = getState();
        if (fallbackImg) {
          if (fallbackImg.src !== st.src) fallbackImg.src = st.src;
          fallbackImg.alt = st.alt;
        }
      },
      isFallback: () => true,
      dispose() {
        disposed = true;
      },
    };
  }

  const prog = compileProgram(gl, FULLSCREEN_VERT, PORTRAIT_FRAG);
  if (!prog) {
    enterFallback();
    return {
      render() {},
      isFallback: () => true,
      dispose() {
        disposed = true;
      },
    };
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
  let currentSrc = '';

  const initSt = getState();
  let prevCloak = initSt.cloakOn;
  let sCloak = initSt.cloakOn ? 1 : 0;
  let sUnseen = initSt.unseen ? 1 : 0;
  let sConc = initSt.concentrating ? 1 : 0;
  let sLow = initSt.lowHp ? 1 : 0;
  let sDown = initSt.down ? 1 : 0;
  let snap = 0;
  let ward = 0;
  let hit = 0;

  const loadTexture = (src: string) => {
    if (!src || src === currentSrc) return;
    currentSrc = src;
    texReady = false;
    const img = new Image();
    img.onload = () => {
      if (disposed || !tex) return;
      texW = img.naturalWidth || 1;
      texH = img.naturalHeight || 1;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      texReady = true;
      renderFrame(0.016);
    };
    img.onerror = () => {
      if (!disposed) enterFallback();
    };
    img.src = src;
  };

  loadTexture(initSt.src);

  const unsubPulse = gpuBus.onPortraitPulse((cmd) => {
    if (cmd.kind === 'cloak-snap') snap = 1.0;
    else if (cmd.kind === 'ward') ward = 1.0;
    else if (cmd.kind === 'hit') hit = 1.0;
  });

  const t0 = performance.now();
  let lastTs = t0;
  let lastDrawTs = 0;
  let raf = 0;

  const isQuiet = () => {
    const p = getPrefs();
    return reducedMotion() || p.reduceMotion || p.vfxLevel === 'off';
  };

  const renderFrame = (dt: number) => {
    if (disposed || fallback) return;
    const st = getState();
    canvas.setAttribute('aria-label', st.alt);
    if (st.src !== currentSrc) loadTexture(st.src);

    if (prevCloak && !st.cloakOn) {
      snap = 1.0;
    }
    prevCloak = st.cloakOn;

    if (!texReady) return;
    const { w, h } = syncCanvasSize(canvas, 2);
    gl.viewport(0, 0, w, h);

    const k = Math.min(1, dt * 8);
    sCloak += ((st.cloakOn ? 1 : 0) - sCloak) * k;
    sUnseen += ((st.unseen ? 1 : 0) - sUnseen) * k;
    sConc += ((st.concentrating ? 1 : 0) - sConc) * k;
    sLow += ((st.lowHp ? 1 : 0) - sLow) * k;
    sDown += ((st.down ? 1 : 0) - sDown) * k;

    snap = Math.max(0, snap - dt * 2.1);
    ward = Math.max(0, ward - dt * 1.9);
    hit = Math.max(0, hit - dt * 2.8);

    const quiet = isQuiet();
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
    gl.uniform1f(prog.u('uSnap'), snap);
    gl.uniform1f(prog.u('uUnseen'), sUnseen);
    gl.uniform1f(prog.u('uConc'), sConc);
    gl.uniform1f(prog.u('uLow'), sLow);
    gl.uniform1f(prog.u('uDown'), sDown);
    gl.uniform1f(prog.u('uWard'), ward);
    gl.uniform1f(prog.u('uHit'), hit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // 12fps steady cadence ("on twos" ~83ms), ramping up to 60fps during hit/snap transitions
  const tick = (ts: number) => {
    if (disposed || fallback) return;
    const st = getState();
    const hot =
      snap > 0.01 ||
      ward > 0.01 ||
      hit > 0.01 ||
      Math.abs((st.cloakOn ? 1 : 0) - sCloak) > 0.02 ||
      Math.abs((st.unseen ? 1 : 0) - sUnseen) > 0.02 ||
      Math.abs((st.down ? 1 : 0) - sDown) > 0.02;
    const minGap = hot ? 16 : 83;
    if ((typeof document === 'undefined' || !document.hidden) && ts - lastDrawTs >= minGap) {
      const dt = Math.min(0.1, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      lastDrawTs = ts;
      renderFrame(dt);
    }
    if (!isQuiet()) raf = window.requestAnimationFrame(tick);
  };

  if (!isQuiet() && typeof window !== 'undefined') raf = window.requestAnimationFrame(tick);

  return {
    render: () => {
      if (fallback && fallbackImg) {
        const st = getState();
        fallbackImg.src = st.src;
        fallbackImg.alt = st.alt;
      } else {
        renderFrame(0.016);
      }
    },
    isFallback: () => fallback,
    dispose() {
      disposed = true;
      unsubPulse();
      if (typeof window !== 'undefined' && raf) window.cancelAnimationFrame(raf);
      gl.deleteTexture(tex);
      gl.deleteVertexArray(vao);
      prog.dispose();
    },
  };
}
