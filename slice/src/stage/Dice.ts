// The dice: the one live 3D object inside the painting. The meshes come from
// Blender (tools/make_dice.py). The engine has already rolled; this only shows it,
// landing each die on the face the engine reported.
import * as THREE from 'three';

type Kind = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20';
interface DieGeo { body: THREE.BufferGeometry; nums: THREE.BufferGeometry; faces: { value: number; normal: THREE.Vector3; up: THREE.Vector3 }[] }

const VERT = /* glsl */ `
varying vec3 vN; varying vec3 vP;
void main(){ vN = normalize(mat3(modelMatrix) * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uBase, uRim, uPaper; uniform float uNum, uPencil, uAlpha, uGold, uHot;
varying vec3 vN; varying vec3 vP;
float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
void main(){
  vec3 n = normalize(vN);
  vec3 L1 = normalize(vec3(-0.45, 0.65, 0.62));      // warm lantern, upper left
  vec3 L2 = normalize(vec3(0.7, -0.2, 0.5));         // cool fill
  float d1 = max(0.0, dot(n, L1)), d2 = max(0.0, dot(n, L2));
  // painted, not rendered: light falls in three flat steps, with a dry-brush grain
  float band = floor(d1*3.0 + 0.35) / 3.0;
  float grain = hash(floor(vP*46.0)) * 0.08;
  vec3 col = uBase * (0.42 + band*0.62 + grain) + vec3(0.08,0.12,0.24) * d2 * 0.5;
  float fres = pow(1.0 - max(0.0, n.z), 2.4);
  col += uRim * fres * 0.55;
  col += vec3(1.0,0.92,0.8) * pow(max(0.0, dot(n, normalize(L1 + vec3(0.0,0.0,1.0)))), 34.0) * 0.4;
  if(uNum > 0.5){
    vec3 gold = mix(vec3(0.93,0.83,0.62), vec3(1.0,0.86,0.45), uGold);
    col = gold * (0.86 + 0.14*abs(n.z)) + vec3(1.0,0.9,0.6) * uGold * 0.25;
  }
  col += uHot * vec3(1.0, 0.85, 0.6);
  // a die that does not count turns to pencil
  float edge = smoothstep(0.35, 0.9, fres);
  vec3 pencil = mix(uPaper*0.34, uPaper*0.8, edge);
  pencil = mix(pencil, uPaper*0.12, uNum);
  float pa = mix(1.0, 0.5, uPencil);
  col = mix(col, pencil, uPencil);
  float a = uAlpha * pa;
  gl_FragColor = vec4(col*a, a);
}`;

function b64f32(s: string): Float32Array {
  const bin = atob(s); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Float32Array(u8.buffer);
}

export interface DieSpec { kind: Kind; value: number; kept?: boolean; tone?: 'crimson' | 'bone' | 'teal' | 'violet' | 'ember' | 'storm' | 'gold' }
export interface RollOpts {
  dice: DieSpec[]; from: { x: number; y: number }; to: { x: number; y: number }; size: number; ms: number;
  spread?: number; onBounce?: (i: number, strength: number) => void; hold?: boolean;
}
interface Live {
  group: THREE.Group; mats: THREE.ShaderMaterial[]; t: number; d: number; from: THREE.Vector3; to: THREE.Vector3; size: number;
  q0: THREE.Quaternion; q1: THREE.Quaternion; axis: THREE.Vector3; spin: number; done: boolean; resolve: () => void; bounced: number[]; onBounce?: (s: number) => void;
  delay: number; kept: boolean; arc: number; wob: number; id: number;
}

const TONES: Record<string, [string, string]> = {
  crimson: ['#9c1f2c', '#ff6a5a'], bone: ['#cfc3a8', '#fff3d6'], teal: ['#1f6a66', '#7fe0d0'], violet: ['#5a2f8a', '#c99aff'], ember: ['#b4521a', '#ffb060'], storm: ['#2f4f8a', '#9ac8ff'], gold: ['#a8832c', '#ffe08a'],
};

export class Dice {
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(0, 100, 100, 0, -2000, 2000);
  private geos = new Map<Kind, DieGeo>();
  private live: Live[] = [];
  private w = 100; private h = 100; private nextId = 1;
  goldPip = false;      // a die that has rolled a natural 20 keeps a gold numeral until its next natural 1
  constructor(private renderer: THREE.WebGLRenderer) {}

  async load(): Promise<void> {
    const kinds: Kind[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
    await Promise.all(kinds.map(async (k) => {
      try {
        const j = await (await fetch(`./dice/${k}.json`)).json();
        const mk = (o: any) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b64f32(o.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64f32(o.nor), 3)); return g; };
        this.geos.set(k, { body: mk(j.body), nums: mk(j.nums), faces: j.faces.map((f: any) => ({ value: f.value, normal: new THREE.Vector3(...f.normal).normalize(), up: new THREE.Vector3(...f.up).normalize() })) });
      } catch { /* a missing die falls back to the d20 mesh below */ }
    }));
  }
  resize(w: number, h: number): void { this.w = w; this.h = h; this.cam.left = 0; this.cam.right = w; this.cam.top = h; this.cam.bottom = 0; this.cam.updateProjectionMatrix(); }

  private faceQuat(geo: DieGeo, value: number): THREE.Quaternion {
    const f = geo.faces.find((x) => x.value === value) ?? geo.faces[0];
    const n = f.normal.clone(), u = f.up.clone(), r = new THREE.Vector3().crossVectors(u, n).normalize();
    const u2 = new THREE.Vector3().crossVectors(n, r).normalize();
    const m = new THREE.Matrix4().makeBasis(r, u2, n);      // object axes as columns
    return new THREE.Quaternion().setFromRotationMatrix(m).invert();
  }

  private make(spec: DieSpec, size: number): { group: THREE.Group; mats: THREE.ShaderMaterial[]; geo: DieGeo } {
    const geo = this.geos.get(spec.kind) ?? this.geos.get('d20')!;
    const tone = TONES[spec.tone ?? 'crimson'];
    const mk = (num: number) => new THREE.ShaderMaterial({
      uniforms: { uBase: { value: new THREE.Color(tone[0]) }, uRim: { value: new THREE.Color(tone[1]) }, uPaper: { value: new THREE.Color('#efe6d2') }, uNum: { value: num }, uPencil: { value: 0 }, uAlpha: { value: 0 }, uGold: { value: this.goldPip && spec.kind === 'd20' ? 1 : 0 }, uHot: { value: 0 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: true, depthWrite: true, side: num ? THREE.DoubleSide : THREE.FrontSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const mats = [mk(0), mk(1)];
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geo.body, mats[0])); group.add(new THREE.Mesh(geo.nums, mats[1]));
    group.scale.setScalar(size);
    return { group, mats, geo };
  }

  /** Throws dice across the screen. Resolves when they have settled. Positions are in CSS pixels. */
  roll(o: RollOpts): Promise<void> {
    const n = o.dice.length;
    const spread = o.spread ?? o.size * 2.3;
    const jobs: Promise<void>[] = [];
    o.dice.forEach((spec, i) => {
      const { group, mats, geo } = this.make(spec, o.size);
      const off = (i - (n - 1) / 2) * spread;
      const from = new THREE.Vector3(o.from.x + (Math.random() - 0.5) * 30, this.h - o.from.y, 0);
      const to = new THREE.Vector3(o.to.x + off, this.h - o.to.y + (Math.random() - 0.5) * 14 - Math.abs(off) * 0.06, 0);
      const q1 = this.faceQuat(geo, spec.value);
      q1.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (Math.random() - 0.5) * 0.5));
      const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, (Math.random() - 0.5) * 0.4).normalize();
      this.scene.add(group);
      jobs.push(new Promise<void>((resolve) => this.live.push({
        group, mats, t: 0, d: o.ms / 1000, from, to, size: o.size, q0: new THREE.Quaternion(), q1, axis, spin: 9 + Math.random() * 7, done: false, resolve, bounced: [],
        onBounce: o.onBounce ? (s) => o.onBounce!(i, s) : undefined, delay: i * 0.06, kept: spec.kept !== false, arc: 70 + Math.random() * 50, wob: Math.random() * 6.28, id: this.nextId++,
      })));
    });
    return Promise.all(jobs).then(() => undefined);
  }

  /** dice that did not count turn to pencil; the kept one flares */
  mark(): void {
    for (const l of this.live) {
      if (!l.done) continue;
      if (!l.kept) for (const m of l.mats) this.fade(m.uniforms.uPencil, 1, 0.25);
      else for (const m of l.mats) { m.uniforms.uHot.value = 0.5; this.fade(m.uniforms.uHot, 0, 0.5); }
    }
  }
  flare(gold = false): void { for (const l of this.live) if (l.kept) for (const m of l.mats) { m.uniforms.uHot.value = 0.8; this.fade(m.uniforms.uHot, 0, 0.7); if (gold) m.uniforms.uGold.value = 1; } }
  /** torn away like a paper corner (Lucky): the kept die is discarded */
  discard(): void { for (const l of this.live) if (l.kept) { l.kept = false; for (const m of l.mats) this.fade(m.uniforms.uPencil, 1, 0.2); } }

  private fades: { u: { value: number }; a: number; b: number; t: number; d: number }[] = [];
  private fade(u: { value: number }, to: number, s: number): void { this.fades = this.fades.filter((f) => f.u !== u); this.fades.push({ u, a: u.value, b: to, t: 0, d: s }); }

  /** clears what is on the table */
  clear(ms = 350): void {
    const gone = this.live.filter((l) => l.done);
    for (const l of gone) for (const m of l.mats) this.fade(m.uniforms.uAlpha, 0, ms / 1000);
    setTimeout(() => { for (const l of gone) { this.scene.remove(l.group); l.mats.forEach((m) => m.dispose()); } this.live = this.live.filter((l) => !gone.includes(l)); }, ms + 40);
  }
  get busy(): boolean { return this.live.some((l) => !l.done); }
  get count(): number { return this.live.length; }

  frame(dt: number, _time: number): void {
    for (let i = this.fades.length - 1; i >= 0; i--) { const f = this.fades[i]; f.t += dt; const k = Math.min(1, f.t / f.d); f.u.value = f.a + (f.b - f.a) * k; if (k >= 1) this.fades.splice(i, 1); }
    for (const l of this.live) {
      if (l.done) { l.group.rotation.z += 0; continue; }
      l.t += dt;
      const t = Math.max(0, Math.min(1, (l.t - l.delay) / l.d));
      for (const m of l.mats) m.uniforms.uAlpha.value = Math.min(1, t * 9);
      // travel with decaying bounces; height reads as size because the camera looks straight down at the page
      const e = 1 - Math.pow(1 - t, 2.2);
      const bounces = 3.2;
      const hgt = Math.abs(Math.sin(e * Math.PI * bounces)) * Math.pow(1 - e, 1.5);
      const p = l.from.clone().lerp(l.to, e);
      p.y += hgt * l.arc;
      l.group.position.copy(p); l.group.position.z = 400;
      l.group.scale.setScalar(l.size * (1 + hgt * 0.55));
      // every time it touches down, tell the sound
      const phase = Math.floor(e * bounces);
      if (phase > 0 && !l.bounced.includes(phase)) { l.bounced.push(phase); l.onBounce?.(Math.pow(1 - e, 0.8)); }
      // tumble that winds down onto the rolled face, with a last rock on its edge
      const remain = Math.pow(1 - e, 1.6);
      const spin = new THREE.Quaternion().setFromAxisAngle(l.axis, l.spin * remain);
      const rock = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(l.wob), Math.sin(l.wob), 0), Math.sin(t * 26) * 0.12 * Math.pow(1 - t, 2) * (t > 0.7 ? 1 : 0));
      l.group.quaternion.copy(l.q1).premultiply(spin).premultiply(rock);
      if (t >= 1) { l.done = true; l.group.quaternion.copy(l.q1); l.group.scale.setScalar(l.size); l.resolve(); }
    }
    if (this.live.length) { this.renderer.clearDepth(); this.renderer.render(this.scene, this.cam); }
  }
}
