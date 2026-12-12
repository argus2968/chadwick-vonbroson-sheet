// The dice: the one thing on the screen that is not paper or paint. They are solid, they catch the light, and they roll
// across the painting as if it were lying on the table in front of you. They always land on what the rules already rolled.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { LivingPainting } from '../painting/LivingPainting';

export interface DieSpec { kind: 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20'; value: number; kept?: boolean; tone?: string }
const TONE: Record<string, { c: number; e: number }> = { crimson: { c: 0x8a1020, e: 0x2a050c }, ember: { c: 0xb8380c, e: 0x401000 }, storm: { c: 0x1c4290, e: 0x05102c }, violet: { c: 0x562a94, e: 0x160830 }, teal: { c: 0x167a70, e: 0x052824 }, bone: { c: 0xd8caa8, e: 0x1e1a10 }, gold: { c: 0xc09a30, e: 0x402e04 } };
const b64f32 = (s: string): Float32Array => { const bin = atob(s); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Float32Array(u8.buffer); };
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
interface Geo { body: THREE.BufferGeometry; nums: THREE.BufferGeometry; faces: { value: number; normal: THREE.Vector3; up: THREE.Vector3 }[]; r: number }
interface Die { group: THREE.Group; body: THREE.Mesh; nums: THREE.Mesh; shadow: THREE.Mesh; t: number; d: number; delay: number; from: THREE.Vector2; to: THREE.Vector2; q1: THREE.Quaternion; axis: THREE.Vector3; spin: number; done: boolean; kept: boolean; resolve: () => void; bounced: number[]; sc: number; rad: number; onBounce?: (s: number) => void; fade: number; fadeT: number; glow: number }
const SHADOW_FRAG = /* glsl */ `precision highp float; uniform float uOpacity; varying vec2 vUv; void main(){ float a = smoothstep(1.0, 0.25, length((vUv - 0.5)*2.0)); gl_FragColor = vec4(0.02, 0.0, 0.02, a*a*0.7*uOpacity); }`;
const PLAIN_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class Dice {
  private geo = new Map<string, Geo>(); private dice: Die[] = []; private group = new THREE.Group(); private lights: THREE.Light[] = []; private env: THREE.Texture;
  private lp: LivingPainting; private base: string; private sgeo = new THREE.PlaneGeometry(1, 1);
  /** how much of the left of the window your sheet covers, in pixels: the dice land in what is left */
  left = 0;
  /** @param base where the dice are served from, ending in a slash */
  constructor(lp: LivingPainting, base: string) {
    this.lp = lp; this.base = base; const s = lp.scene; s.add(this.group);
    // light for the dice alone: nothing else in the picture is lit, it is painted
    const pm = new THREE.PMREMGenerator(lp.renderer); this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; s.environment = this.env; s.environmentIntensity = 0.55; pm.dispose();
    const key = new THREE.DirectionalLight(0xffd9b0, 3.4); key.position.set(-1.2, 1.6, 2.2);
    const rim = new THREE.DirectionalLight(0xff4a5a, 1.6); rim.position.set(1.6, -0.6, 0.8);
    const fill = new THREE.DirectionalLight(0x6f9ae8, 0.9); fill.position.set(1.0, 1.2, 1.4);
    this.lights = [key, rim, fill, new THREE.HemisphereLight(0xffe6cc, 0x2a1420, 0.5)]; s.add(...this.lights);
  }
  async load(): Promise<void> {
    await Promise.all((['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const).map(async (k) => {
      try {
        const j = await (await fetch(`${this.base}dice/${k}.json`)).json();
        const mk = (o: any) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b64f32(o.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64f32(o.nor), 3)); return g; };
        const body = mk(j.body); const pos = body.getAttribute('position') as THREE.BufferAttribute; let r = 0; const v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); r = Math.max(r, v.length()); }
        this.geo.set(k, { body, nums: mk(j.nums), faces: j.faces.map((f: any) => ({ value: f.value, normal: new THREE.Vector3(...f.normal).normalize(), up: new THREE.Vector3(...f.up).normalize() })), r });
      } catch { /* a missing die falls back to the d20 */ }
    }));
  }
  /** the big roll lands in the middle of what your sheet leaves free */
  private midX(): number { const lp = this.lp; const left = Math.min(this.left, lp.w*0.42); return lp.toScene(left + (lp.w - left)/2, 0)[0]; }
  /** where the dice come to rest, in the window */
  restAt(): { x: number; y: number } { return this.lp.toScreen(this.midX(), -this.lp.hh*0.10); }
  /** throw dice across the painting. size: 1 is the big roll that decides something, smaller for the dice that follow it. */
  roll(specs: DieSpec[], o: { size?: number; quick?: boolean; onBounce?: (s: number) => void } = {}): Promise<void> {
    const n = specs.length; const size = (o.size ?? 1)*(n > 2 ? 0.8 : 1); const jobs: Promise<void>[] = []; const lp = this.lp;
    const small = o.size != null && o.size < 0.6;       // the dice that follow the big roll land low, out of its way
    const cx = small ? this.midX() + lp.hw*0.04 : this.midX(), cy = -lp.hh*(small ? 0.58 : 0.10);
    specs.forEach((sp, i) => {
      const geo = this.geo.get(sp.kind) ?? this.geo.get('d20'); if (!geo) return;
      const tone = TONE[sp.tone ?? 'crimson'] ?? TONE.crimson; const sc = (n === 1 ? 0.25 : 0.20)*size/geo.r;
      const body = new THREE.Mesh(geo.body, new THREE.MeshPhysicalMaterial({ color: tone.c, emissive: tone.e, emissiveIntensity: 1, roughness: 0.2, metalness: sp.tone === 'gold' ? 0.9 : 0.08, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 2.2, flatShading: true, transparent: true })); body.renderOrder = 201;
      const nums = new THREE.Mesh(geo.nums, new THREE.MeshStandardMaterial({ color: 0xfbe6a8, emissive: 0x7a5a18, emissiveIntensity: 1.1, metalness: 0.9, roughness: 0.3, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide })); nums.renderOrder = 202;
      const g = new THREE.Group(); g.add(body, nums); g.scale.setScalar(sc); g.position.z = 3; this.group.add(g);
      const shadow = new THREE.Mesh(this.sgeo, new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 0 } }, vertexShader: PLAIN_VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthTest: false, depthWrite: false })); shadow.renderOrder = 200; this.group.add(shadow);
      const spread = (i - (n - 1)/2)*0.50*size;
      const to = new THREE.Vector2(cx + spread + (Math.random() - 0.5)*0.05, cy + (Math.random() - 0.5)*0.06 - Math.abs(spread)*0.08);
      const from = new THREE.Vector2(lp.hw + 0.3 + Math.random()*0.2, to.y + 0.25 + Math.random()*0.5 - (o.quick ? 0.2 : 0));
      // it comes to rest with the rolled number facing you, upright
      const f = geo.faces.find((x) => x.value === sp.value) ?? geo.faces[0];
      const nrm = f.normal.clone(); const up = f.up.clone().addScaledVector(nrm, -f.up.dot(nrm)).normalize(); const rt = new THREE.Vector3().crossVectors(up, nrm).normalize();
      const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt, up, nrm)).invert();
      q1.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (Math.random() - 0.5)*0.5));
      const dir = new THREE.Vector2().subVectors(to, from).normalize();
      jobs.push(new Promise<void>((resolve) => this.dice.push({ group: g, body, nums, shadow, t: 0, d: o.quick ? 0.7 : 1.7, delay: i*0.09, from, to, q1, axis: new THREE.Vector3(-dir.y, dir.x, (Math.random() - 0.5)*0.5).normalize(), spin: -(11 + Math.random()*6), done: false, kept: sp.kept !== false, resolve, bounced: [], sc, rad: (n === 1 ? 0.25 : 0.20)*size, onBounce: o.onBounce, fade: 1, fadeT: 1, glow: 1.3 })));
    });
    return Promise.all(jobs).then(() => undefined);
  }
  /** the dice that did not count go dull and small */
  mark(): void { for (const d of this.dice) if (d.done && !d.kept) { const m = d.body.material as THREE.MeshPhysicalMaterial; m.color.set(0x4a4038); m.emissive.set(0x000000); d.sc *= 0.78; d.rad *= 0.78; (d.nums.material as THREE.MeshStandardMaterial).emissiveIntensity = 0; } }
  flare(gold: boolean): void { for (const d of this.dice) if (d.kept) { const m = d.body.material as THREE.MeshPhysicalMaterial; d.glow = gold ? 9 : 4; if (gold) m.emissive.set(0x9a6a0c); for (let k = 0; k < (gold ? 46 : 14); k++) { const a = Math.random()*6.28, v = 0.3 + Math.random()*(gold ? 1.1 : 0.6); this.lp.emit(d.to.x + Math.cos(a)*0.08, d.to.y + Math.sin(a)*0.08, Math.cos(a)*v, Math.sin(a)*v); } } }
  clear(): void { for (const d of this.dice) if (d.done) d.fadeT = 0; }
  /** take every die off the table at once (the game jumped somewhere else) */
  sweep(): void { for (const d of this.dice) { if (!d.done) { d.done = true; d.resolve(); } d.fadeT = 0; } }
  get busy(): boolean { return this.dice.length > 0; }

  frame(dt: number): void {
    for (let i = this.dice.length - 1; i >= 0; i--) {
      const d = this.dice[i]; const m = d.body.material as THREE.MeshPhysicalMaterial; let hgt = 0;
      if (!d.done) {
        d.t += dt; const k = Math.max(0, Math.min(1, (d.t - d.delay)/d.d));
        // it comes in fast and has done most of its travelling in the first half; the second half is the die making up its mind
        const e = 1 - Math.pow(1 - Math.min(1, k/0.62), 2.6);
        hgt = Math.abs(Math.sin(e*Math.PI*3.2))*Math.pow(1 - e, 1.4);
        const ph = Math.floor(e*3.2); if (ph > 0 && !d.bounced.includes(ph)) { d.bounced.push(ph); d.onBounce?.(Math.pow(1 - e, 0.8)); }
        d.group.position.set(d.from.x + (d.to.x - d.from.x)*e, d.from.y + (d.to.y - d.from.y)*e + hgt*0.10, 3);
        // rolling, then rocking on an edge: each rock smaller than the last, until it drops flat
        const tau = Math.max(0, (k - 0.55)/0.45); const rock = k > 0.55 ? 0.62*Math.exp(-4.2*tau)*Math.cos(tau*17.0)*(1 - tau*tau) : 0;
        const roll = d.spin*Math.pow(1 - e, 1.5);
        d.group.quaternion.copy(d.q1).premultiply(new THREE.Quaternion().setFromAxisAngle(d.axis, roll + (k > 0.55 ? rock : 0)));
        if (k > 0.55) { const beat = Math.floor(tau*17.0/Math.PI); if (beat > 0 && beat < 5 && !d.bounced.includes(100 + beat)) { d.bounced.push(100 + beat); d.onBounce?.(0.35*Math.exp(-2.5*tau)); } hgt = Math.abs(rock)*0.25; }
        d.group.visible = k > 0;
        if (k >= 1) { d.done = true; d.group.quaternion.copy(d.q1); d.group.position.set(d.to.x, d.to.y, 3); d.resolve(); }
      } else {
        d.glow = damp(d.glow, 1.3, 2.6, dt); m.emissiveIntensity = d.glow;
        d.fade = damp(d.fade, d.fadeT, 9, dt);
        if (d.fadeT === 0) { m.opacity = d.fade; (d.nums.material as THREE.MeshStandardMaterial).opacity = d.fade; if (d.fade < 0.03) { this.group.remove(d.group, d.shadow); m.dispose(); (d.nums.material as THREE.Material).dispose(); (d.shadow.material as THREE.Material).dispose(); this.dice.splice(i, 1); continue; } }
      }
      // height reads as size and as how far the shadow has slipped away from it
      const r = d.rad;
      d.group.scale.setScalar(d.sc*(1 + hgt*0.55));
      d.shadow.visible = d.group.visible; d.shadow.position.set(d.group.position.x + 0.03 + hgt*0.10, d.group.position.y - 0.035 - hgt*0.16, 0); d.shadow.scale.set(r*(2.5 + hgt*1.6), r*(2.3 + hgt*1.5), 1);
      ((d.shadow.material as THREE.ShaderMaterial).uniforms.uOpacity as { value: number }).value = d.fade*(1 - hgt*0.5);
    }
  }
  dispose(): void {
    for (const d of this.dice) { this.group.remove(d.group, d.shadow); (d.body.material as THREE.Material).dispose(); (d.nums.material as THREE.Material).dispose(); (d.shadow.material as THREE.Material).dispose(); if (!d.done) d.resolve(); }
    this.dice.length = 0; for (const g of this.geo.values()) { g.body.dispose(); g.nums.dispose(); } this.geo.clear(); this.sgeo.dispose();
    const s = this.lp.scene; s.remove(this.group, ...this.lights); if (s.environment === this.env) s.environment = null; this.env.dispose();
  }
}
