import * as THREE from 'three';

/** what the field needs to know about a place */
export interface FieldInput { id: string; aspect: number; burst: boolean; lights: [number, number, number][] }

/** For every point of a place: the moment, from 0 to 1, at which the paint reaches it.
 *  Outdoors the wind brings it: it comes from upwind in long streaks, with islands of colour ahead of the front where things land first.
 *  Indoors it spreads from the lights. Made once when the place loads, so the scroll can run it forwards and backwards. */
export const FW = 384, FH = 216;
export function makeField(def: FieldInput): Float32Array {
  let seed = 0; for (const ch of def.id) seed = (seed*31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0)/4294967296; };
  const G = 64; const grid = new Float32Array(G*G); for (let i = 0; i < G*G; i++) grid[i] = rnd();
  const vn = (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx*fx*fx*(fx*(fx*6 - 15) + 10); fy = fy*fy*fy*(fy*(fy*6 - 15) + 10); const g = (a: number, b: number) => grid[(((b % G) + G) % G)*G + (((a % G) + G) % G)]; return (g(xi, yi)*(1 - fx) + g(xi + 1, yi)*fx)*(1 - fy) + (g(xi, yi + 1)*(1 - fx) + g(xi + 1, yi + 1)*fx)*fy; };
  const fbm = (x: number, y: number) => vn(x, y)*0.5 + vn(x*2.03 + 17, y*2.03 + 17)*0.25 + vn(x*4.1 + 31, y*4.1 + 31)*0.125 + vn(x*8.3 + 47, y*8.3 + 47)*0.0625;
  const soft = (x: number, y: number) => vn(x, y)*0.62 + vn(x*2.03 + 17, y*2.03 + 17)*0.30 + vn(x*4.1 + 31, y*4.1 + 31)*0.08;
  const f = new Float32Array(FW*FH); const A = def.aspect; const lights = def.burst ? def.lights : [];
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const u = x/(FW - 1), v = y/(FH - 1); let a: number;
    if (lights.length) { a = 9; for (const L of lights) a = Math.min(a, Math.hypot((u - L[0])*A, v - L[1])/(0.55 + L[2]*1.6)); a += (soft(u*6, v*4.2) - 0.47)*0.60; }
    else a = u*0.80 + (1 - v)*0.06 + (soft(u*2.4, v*12) - 0.47)*0.66 + (soft(u*7, v*7) - 0.47)*0.10;
    f[y*FW + x] = a;
  }
  if (!lights.length) for (let k = 0; k < 15; k++) {        // drops of colour that land ahead of the front and spread
    const cx = 0.14 + rnd()*0.82, cy = 0.12 + rnd()*0.76, lead = 0.07 + rnd()*0.16, r = 0.03 + rnd()*0.065; const base = f[Math.floor(cy*(FH - 1))*FW + Math.floor(cx*(FW - 1))] - lead;
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const d = Math.hypot((x/(FW - 1) - cx)*A*0.8, y/(FH - 1) - cy); const i = y*FW + x; const val = base + Math.pow(d/r, 1.5)*lead*1.1; if (val < f[i]) f[i] = val; }
  }
  let mn = 1e9, mx = -1e9; for (const v of f) { if (v < mn) mn = v; if (v > mx) mx = v; } for (let i = 0; i < f.length; i++) f[i] = (f[i] - mn)/(mx - mn);
  return f;
}
/** the field as a picture the shaders can read: the moment in red, and how steeply it changes across and down in green and blue */
export function fieldTexture(f: Float32Array): THREE.DataTexture {
  const d = new Uint16Array(FW*FH*4); const h = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y*FW + x; const xl = Math.max(0, x - 1), xr = Math.min(FW - 1, x + 1), yd = Math.max(0, y - 1), yu = Math.min(FH - 1, y + 1);
    d[i*4] = h(f[i]); d[i*4 + 1] = h((f[y*FW + xr] - f[y*FW + xl])/(xr - xl)*(FW - 1)); d[i*4 + 2] = h((f[yu*FW + x] - f[yd*FW + x])/(yu - yd)*(FH - 1)); d[i*4 + 3] = h(1);
  }
  const t = new THREE.DataTexture(d, FW, FH, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t;
}
