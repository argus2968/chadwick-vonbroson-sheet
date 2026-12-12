// Places as living paintings.
// You travel a road of places. Where you are on it is one number: 0 is the first place as a pen drawing, 1 is it painted,
// 2 is the next place as a drawing, 3 is that painted, and so on. The scroll moves that number and the picture follows it,
// forwards and back, and stops when you stop. Only the place you are in, and the one you are crossing into, are held.
import * as THREE from 'three';
import type { Vibe } from '../contract';
import { Air } from './air';
import { FW, FH } from './field';
import { loadPlace, unloadPlace, type PlaceDef, type PlaceRt, type StandDef } from './place';

export type PaintPhase = 'ink' | 'painting' | 'painted' | 'lifting' | 'turning';
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** the light of a place: a colour to multiply the paint by, and how much of its colour is left */
const GRADE: Record<Vibe, [number, number, number, number]> = {
  plain: [1, 1, 1, 1], dawn: [1.06, 0.96, 0.92, 0.92], day: [1.04, 1.03, 1.0, 1.05], dusk: [1.05, 0.88, 0.86, 1.0], night: [0.50, 0.58, 0.86, 0.70],
  storm: [0.70, 0.76, 0.84, 0.55], fog: [0.92, 0.94, 0.96, 0.40], firelit: [1.12, 0.90, 0.72, 1.05], eerie: [0.72, 0.95, 0.80, 0.60],
};

export class LivingPainting {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  /** the road so far: place ids in the order you came to them */
  path: string[] = [];
  cur = 0; w = 100; h = 100; hw = 1; hh = 1; time = 0; phase: PaintPhase = 'ink'; painted = 0; wind = 1; gust = 0; rest = 0;
  T = 0; Tt = 0; minT = 0; quiet = 0; hush = 0;
  /** how far the drawing of the place you are in has been rubbed out, on the way to the next place (0 to 1) */
  gone = 0;
  par = new THREE.Vector2();
  /** the light of the place right now (see GRADE) */
  grade = new THREE.Vector4(1, 1, 1, 1);
  onPhase: ((p: PaintPhase) => void) | null = null;
  /** called once, when a painted place has been left alone long enough for its name to have gone */
  onRest: (() => void) | null = null;
  /** other things that live in the picture (creature cards, your hand, the dice) are moved here, just before each frame is drawn */
  onFrame: ((dt: number, t: number) => void) | null = null;
  /** the places on the road whose name has been shown and has gone: only then does anyone in them appear, or anything happen there */
  met = new Set<number>();
  /** a place is about to be given back: anything borrowing its pictures must let go of them now */
  onUnload: ((rt: PlaceRt) => void) | null = null;
  /** a place that could not be loaded */
  onError: ((id: string, e: unknown) => void) | null = null;
  private air: Air; private held = new Map<number, PlaceRt>(); private loading = new Set<number>();
  private parT = new THREE.Vector2(); private ptr = new THREE.Vector2(9, 9); private ptrV = new THREE.Vector2();
  private frontAcc = 0; private running = false; private dead = false; private last = 0; private auto = false; private lastScrub = -9; private Tv = 0;
  private gustT = 0; private quietT = 0; private hushT = 0; private gradeT = new THREE.Vector4(1, 1, 1, 1);
  private canvas: HTMLCanvasElement; private base: string;

  /** @param assetBase where pictures are served from, ending in a slash */
  constructor(canvas: HTMLCanvasElement, assetBase: string) {
    this.canvas = canvas; this.base = assetBase;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;       // the pictures are shown exactly as painted
    this.renderer.setClearColor(0xe9dfc6, 1);
    this.cam.position.z = 1; this.air = new Air(this.scene);
  }
  /** the place you are in, once it is here */
  get place(): PlaceDef | null { return this.held.get(this.cur)?.def ?? null; }
  get maxT(): number { return Math.max(0, (this.path.length - 1)*2 + 1); }
  stand(name: string | null): StandDef | null { const s = this.place?.stands ?? {}; return (name && s[name]) || Object.values(s)[0] || null; }
  /** how many places are held right now (never more than two) */
  get heldCount(): number { return this.held.size; }
  /** how many things are in the air */
  get motes(): number { return this.air.motes.length; }

  // ------------------------------------------------------------ holding and letting go of places
  private need(i: number): PlaceRt | null {
    const r = this.held.get(i); if (r) return r;
    if (i < 0 || i >= this.path.length || this.loading.has(i)) return null;
    this.loading.add(i); const id = this.path[i];
    loadPlace(this.base, id).then((rt) => {
      this.loading.delete(i); if (this.dead || this.path[i] !== id) { unloadPlace(rt); return; }
      this.held.set(i, rt); this.scene.add(rt.group); this.air.bind((i % 2) as 0 | 1, rt); this.size(rt);
      if (this.held.size === 1) { this.fit(); for (let k = 0; k < 22; k++) this.air.spawn(rt, i % 2, this.hw, this.hh, { scatter: true }); }
    }).catch((e) => { this.loading.delete(i); this.onError?.(id, e); });
    return null;
  }
  private free(rt: PlaceRt): void { this.onUnload?.(rt); this.air.release(rt); unloadPlace(rt); }
  private keep(a: number, b: number): void { for (const [i, rt] of this.held) if (i !== a && i !== b) { this.free(rt); this.held.delete(i); } }
  /** the place at this point of the road, if it is held right now */
  rtAt(i: number): PlaceRt | null { return this.held.get(i) ?? null; }
  private size(rt: PlaceRt): void { const dpr = this.renderer.getPixelRatio(); for (const l of rt.layers) l.u.uRes.value.set(this.w*dpr, this.h*dpr); rt.titleU.uRes.value.set(this.w*dpr, this.h*dpr); }
  private fit(): void {
    const asp = this.w/this.h; const A = this.place?.aspect ?? 16/9; this.hh = Math.min(1, A/asp)*0.985; this.hw = this.hh*asp;
    this.cam.left = -this.hw; this.cam.right = this.hw; this.cam.top = this.hh; this.cam.bottom = -this.hh; this.cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ what you can ask of it
  /** go to a place. The first one simply appears (as its drawing, to be scrolled into, or already painted); after that, this
   *  one's paint leaves, its drawing is rubbed out, and the new place's paint arrives. Going back to somewhere you have been
   *  is still a step forward on the road. You can scroll back through the last few places, not the whole journey. */
  travel(id: string, o: { as?: 'drawing' | 'painted' } = {}): void {
    if (this.path[this.path.length - 1] !== id) this.path.push(id);
    const n = this.path.length; this.minT = Math.max(0, (n - 7)*2);
    if (n === 1 && o.as) { this.auto = false; this.T = this.Tt = o.as === 'painted' ? 1 : 0; return; }
    this.auto = true; this.Tt = Math.max(this.minT, (n - 1)*2 + 1);
  }
  /** you are in the place the road has reached, its paint has arrived, and it has shown you its name */
  get atHome(): boolean { const n = this.path.length; return n > 0 && this.cur === n - 1 && Math.abs(this.T - ((n - 1)*2 + 1)) < 0.02 && this.held.has(n - 1) && this.met.has(n - 1); }
  /** your hand on the scroll: the paint follows it, forwards and back, and stops when you stop */
  scrub(deltaPx: number): void { this.auto = false; this.lastScrub = this.time; this.Tt = clamp(this.Tt + deltaPx/1150, this.minT, this.maxT); }
  /** let the paint come in, or leave, on its own */
  arrive(): void { this.auto = true; this.Tt = Math.min(this.maxT, Math.floor(this.T/2)*2 + 1); }
  leave(): void { this.auto = true; this.Tt = Math.max(this.minT, Math.floor(this.T/2)*2); }
  /** step along the road by whole places */
  step(by: number): void { const c = clamp(this.cur + by, 0, this.path.length - 1); this.auto = true; this.Tt = Math.max(this.minT, c*2 + 1); }
  /** a push of wind, from your hand */
  blow(s: number): void { this.gustT = Math.min(2.4, this.gustT + s); }
  /** the world goes back to its drawing while you read or are asked something */
  setQuiet(on: boolean): void { this.quietT = on ? 1 : 0; }
  /** everything in the picture steps back a little (the dice are about to decide something) */
  setHush(on: boolean): void { this.hushT = on ? 1 : 0; }
  setVibe(v: Vibe): void { this.gradeT.set(...(GRADE[v] ?? GRADE.plain)); }
  /** let something go into the air from this point of the scene */
  emit(x: number, y: number, vx = 0, vy = 0): void { const p = this.held.get(this.cur); if (p) this.air.spawn(p, this.cur % 2, this.hw, this.hh, { at: [x, y], push: [vx, vy] }); }
  resize(w: number, h: number): void {
    this.w = w; this.h = h; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); this.renderer.setSize(w, h, false); this.fit();
    for (const rt of this.held.values()) this.size(rt);
  }
  pointer(x: number, y: number): void { const nx = (x/this.w)*2 - 1, ny = -((y/this.h)*2 - 1); this.ptrV.set(nx*this.hw - this.ptr.x, ny*this.hh - this.ptr.y); this.ptr.set(nx*this.hw, ny*this.hh); this.parT.set(nx, ny); }
  /** a point of the picture (0 to 1 from its top left) as a point of the scene, for something standing at this depth */
  spot(u: number, v: number, depth = 0.5, aspect = this.place?.aspect ?? 16/9): [number, number] { const s = 1.07 + depth*0.03, d = depth - 0.35; return [(u - 0.5)*2*aspect*s + this.par.x*0.085*d, (0.5 - v)*2*s + this.par.y*0.045*d]; }
  toScreen(x: number, y: number): { x: number; y: number } { const z = this.cam.zoom; return { x: (x*z/this.hw*0.5 + 0.5)*this.w, y: (0.5 - y*z/this.hh*0.5)*this.h }; }
  toScene(px: number, py: number): [number, number] { const z = this.cam.zoom; return [((px/this.w) - 0.5)*2*this.hw/z, (0.5 - py/this.h)*2*this.hh/z]; }
  start(): void { if (this.running) return; this.running = true; this.last = performance.now(); const loop = () => { if (!this.running) return; const now = performance.now(); const dt = Math.min(0.05, (now - this.last)/1000); this.last = now; if (dt > 0) this.frame(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  stop(): void { this.running = false; }

  // ------------------------------------------------------------ every frame
  frame(dt: number): void {
    this.time += dt; const t = this.time; const n = this.path.length;
    if (!n) { this.renderer.render(this.scene, this.cam); return; }
    // ---- where you are. The scroll sets where you want to be; the picture follows smoothly and stops when you stop.
    if (!this.auto && t - this.lastScrub > 0.4) { const k = Math.round(this.Tt); if (Math.abs(this.Tt - k) < 0.17 && k >= this.minT) this.Tt = damp(this.Tt, k, 3.5, dt); }
    const maxV = this.auto ? 0.36 : 2.4; const want = clamp((this.Tt - this.T)*(this.auto ? 3 : 7), -maxV, maxV);
    this.Tv = damp(this.Tv, want, 9, dt); let T = this.T + this.Tv*dt; if (Math.abs(this.Tt - T) < 0.0006 && Math.abs(this.Tv) < 0.002) { T = this.Tt; this.Tv = 0; }
    // you wait at the door until the next room is there: the drawing underneath has to exist before this one is rubbed away
    const c0 = clamp(Math.floor(this.T/2 + 1e-6), 0, n - 1);
    if (T > c0*2 + 1.5 && c0 + 1 < n && !this.need(c0 + 1)) { T = c0*2 + 1.5; this.Tv = 0; }
    if (T < c0*2 && c0 > 0 && !this.need(c0 - 1)) { T = c0*2; this.Tv = 0; }
    this.T = T;
    const c = clamp(Math.floor(T/2 + 1e-6), 0, n - 1); const lt = T - c*2;
    const P = this.need(c); if (!P) { this.renderer.render(this.scene, this.cam); return; }
    const ahead = lt > 0.85 && c + 1 < n, behind = lt < 0.2 && this.Tt < T - 1e-4 && c > 0;
    const N = ahead ? this.need(c + 1) : null; if (behind) this.need(c - 1);
    this.keep(c, ahead ? c + 1 : behind ? c - 1 : c);
    if (c !== this.cur) { this.cur = c; this.fit(); }
    this.quiet = damp(this.quiet, this.quietT, 3.4, dt); this.hush = damp(this.hush, this.hushT, 7, dt);
    // while you read or are being asked something, the paint leaves by the same edge it came by
    const S = clamp(lt, 0, 1)*(1 - this.quiet), R = clamp((lt - 1)/0.5, 0, 1), gone = clamp((lt - 1.5)/0.5, 0, 1); this.gone = gone;
    const under = gone > 0 ? N : null;
    for (const [i, pl] of this.held) {
      pl.group.visible = pl === P || pl === under; const me = pl === P;
      for (const l of pl.layers) { l.u.uS.value = me ? S : 0; l.u.uR.value = me ? R : 0; l.u.uGone.value = me ? gone : 0; l.mesh.renderOrder = Math.round(l.def.depth*100) + 1 - (pl === under ? 200 : 0); }
      pl.titleU.uS.value = me ? S : 0; pl.titleU.uR.value = me ? R : 0; void i;
    }
    this.painted = S*(1 - R);
    const ph: PaintPhase = lt < 0.012 ? 'ink' : lt < 0.988 ? (this.Tv >= 0 ? 'painting' : 'lifting') : lt <= 1.012 ? 'painted' : lt < 1.5 ? (this.Tv >= 0 ? 'lifting' : 'painting') : 'turning';
    if (ph !== this.phase) { this.phase = ph; this.onPhase?.(ph); }
    const was = this.rest; this.rest = ph === 'painted' ? this.rest + dt : 0; if (was < 3.3 && this.rest >= 3.3) { this.met.add(c); this.onRest?.(); }

    // ---- the air: the harder you scroll, the harder it blows
    const a = P.def.air; const to = under && gone > 0.35 ? under : P; const slot = c % 2, slotT = to === P ? slot : 1 - slot;
    this.gustT = damp(this.gustT, 0, 1.1, dt); this.gust = damp(this.gust, Math.max(this.gustT, Math.min(1.7, Math.abs(this.Tv)*1.5)), 3.5, dt);
    this.wind = 0.8 + this.gust + 0.16*Math.sin(t*0.37) + 0.08*Math.sin(t*1.13 + 2);
    const aw = under && gone > 0.5 ? under.def.air : a; this.air.wind.lerp(new THREE.Vector2(aw.wind[0], aw.wind[1]), 1 - Math.exp(-1.5*dt)); this.air.fall = to.def.air.fall ?? -0.05;
    // where the edge of the paint is right now, things take to the air: they are what carries it
    if (Math.abs(this.Tv) > 0.015 && ((lt > 0.01 && lt < 0.99) || (lt > 1.01 && lt < 1.49))) {
      const edge = lt < 1 ? S*1.34 - 0.13 : R*1.34 - 0.13; this.frontAcc += Math.min(260, 90 + Math.abs(this.Tv)*420)*dt;
      while (this.frontAcc >= 1) {
        this.frontAcc -= 1;
        for (let tries = 0; tries < 7; tries++) { const u = Math.random(), v = Math.random(); if (Math.abs(P.field[Math.floor(v*(FH - 1))*FW + Math.floor(u*(FW - 1))] - edge) < 0.04) { const sp = 0.25 + Math.random()*0.5; this.air.spawn(P, slot, this.hw, this.hh, { at: [(u*2 - 1)*this.hw, (v*2 - 1)*this.hh], push: a.burst ? [(Math.random() - 0.5)*0.5, 0.1 + Math.random()*0.3] : [this.air.wind.x*sp*2, this.air.wind.y*sp*2 + (lt > 1 ? 0.12 + Math.random()*0.2 : (Math.random() - 0.5)*0.1)] }); break; } }
      }
    }
    this.par.lerp(this.parT, 1 - Math.exp(-2.6*dt));
    this.air.step(dt, t, { p: P, slot, slotT, wind: this.wind, gust: this.gust, hw: this.hw, hh: this.hh, ptr: this.ptr, ptrV: this.ptrV, par: [this.par.x*0.085, this.par.y*0.045] });
    this.ptrV.multiplyScalar(Math.exp(-8*dt));

    // ---- the picture itself
    this.cam.zoom = 1 + 0.010*Math.sin(t*0.21); this.cam.updateProjectionMatrix(); this.grade.lerp(this.gradeT, 1 - Math.exp(-1.2*dt));
    const ss = (e0: number, e1: number, x: number) => { const k = clamp((x - e0)/(e1 - e0), 0, 1); return k*k*(3 - 2*k); };
    for (const pl of this.held.values()) {
      if (!pl.group.visible) continue;
      for (const l of pl.layers) {
        const d = l.def.depth - 0.35;
        l.mesh.position.set(this.par.x*0.085*d + (l.def.shift?.[0] ?? 0), this.par.y*0.045*d + (l.def.shift?.[1] ?? 0), 0);
        l.u.uTime.value = t; l.u.uHush.value = this.hush; l.u.uWind.value = this.wind; l.u.uGust.value = Math.min(1, this.gust*0.5); l.u.uGrade.value.copy(this.grade);
        l.u.uDrift.value = l.def.drift ? Math.sin(t*0.05)*l.def.drift*8 : 0;
      }
      // the name stands inside the picture. It rises as the paint comes, an outline first, filled where the paint has reached it.
      if (pl !== P) { pl.titleU.uOpacity.value = 0; continue; }
      const ta = pl.def.titleAt ?? [0, 0.1, 3.0]; const up = 1 - Math.pow(1 - ss(0.02, 0.75, lt), 2);
      pl.title.position.set(ta[0] - this.par.x*0.085*0.25, ta[1] - 0.42*(1 - up) + Math.min(0.05, this.rest*0.01), 0);
      pl.titleU.uOpacity.value = ss(0.04, 0.3, lt)*(1 - ss(1.0, 1.3, lt))*(1 - ss(1.6, 3.4, this.rest))*(1 - this.quiet);
    }
    this.onFrame?.(dt, t);
    this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.cam);
  }
  /** give everything back */
  dispose(): void { this.running = false; this.dead = true; for (const rt of this.held.values()) this.free(rt); this.held.clear(); this.air.dispose(); this.renderer.dispose(); void this.canvas; }
}
