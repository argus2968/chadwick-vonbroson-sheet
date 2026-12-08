/**
 * Minimal, zero-dependency typed WebGL2 utility layer.
 * - Handles GLSL ES 3.00 compilation, uniform caching, DPR sizing, and graceful fallback
 * - Maps active skin (`paper | dark | grimoire | vellum`) to shader uniform indices
 * - Works 100% offline over `file://` with zero external requests or CORS issues
 */

export type SkinId = 'paper' | 'dark' | 'grimoire' | 'vellum';

export function currentSkin(): SkinId {
  if (typeof document === 'undefined') return 'paper';
  const raw = document.documentElement.dataset.theme;
  if (raw === 'dark' || raw === 'grimoire' || raw === 'vellum') return raw;
  return 'paper';
}

export function skinIndex(skin: SkinId = currentSkin()): number {
  switch (skin) {
    case 'dark':
      return 1;
    case 'grimoire':
      return 2;
    case 'vellum':
      return 3;
    default:
      return 0;
  }
}

let cachedWebGL2: boolean | null = null;

/** One-time runtime capability check (returns false cleanly in jsdom / headless without GL). */
export function supportsWebGL2(): boolean {
  if (cachedWebGL2 !== null) return cachedWebGL2;
  if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') {
    cachedWebGL2 = false;
    return false;
  }
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    cachedWebGL2 = !!gl;
    if (gl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cachedWebGL2 = false;
  }
  return cachedWebGL2;
}

export interface CompiledProgram {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
  u(name: string): WebGLUniformLocation | null;
  dispose(): void;
}

export function compileProgram(
  gl: WebGL2RenderingContext,
  vertSource: string,
  fragSource: string,
): CompiledProgram | null {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  gl.shaderSource(vs, vertSource);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    console.warn('[gpu] vertex shader error:', gl.getShaderInfoLog(vs));
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.shaderSource(fs, fragSource);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    console.warn('[gpu] fragment shader error:', gl.getShaderInfoLog(fs));
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[gpu] program link error:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  const uniforms = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    uniforms,
    u(name: string) {
      if (!uniforms.has(name)) {
        uniforms.set(name, gl.getUniformLocation(program, name));
      }
      return uniforms.get(name) ?? null;
    },
    dispose() {
      gl.deleteProgram(program);
      uniforms.clear();
    },
  };
}

/** Full-screen clip-space triangle VAO (3 vertices, zero index overhead). */
export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Sync canvas backing store to CSS box with capped DPR for sharp 60-120fps rendering. */
export function syncCanvasSize(canvas: HTMLCanvasElement, dprCap = 2): { w: number; h: number; dpr: number; changed: boolean } {
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  const changed = canvas.width !== w || canvas.height !== h;
  if (changed) {
    canvas.width = w;
    canvas.height = h;
  }
  return { w, h, dpr, changed };
}

/** Accent RGB palette (linearized 0..1) keyed on 5e semantic territory & elemental tags. */
export function accentRgbOf(tag?: string | null): readonly [number, number, number] {
  switch (tag) {
    case 'thunder':
    case 'lightning':
      return [0.28, 0.66, 1.0];
    case 'fire':
    case 'green-flame':
      return [0.24, 0.92, 0.56];
    case 'psychic':
    case 'arcane':
    case 'necrotic':
      return [0.72, 0.42, 0.98];
    case 'defence':
    case 'shield':
      return [0.26, 0.64, 0.98];
    case 'heal':
    case 'radiant':
      return [0.26, 0.86, 0.68];
    case 'tempo':
    case 'crit':
    case 'sneak':
      return [0.96, 0.76, 0.28];
    case 'offence':
    case 'melee':
    case 'piercing':
    case 'slashing':
      return [0.94, 0.34, 0.24];
    default:
      return [0.85, 0.66, 0.30];
  }
}
