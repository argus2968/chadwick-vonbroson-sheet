// Whatever is in the air: one flock of small things in a wind. Two sheets of pictures are bound at once, because a journey
// has two ends: the petals of the place you leave turn into the embers of the place you arrive in. Which slot a place uses
// is simply whether its position on your road is odd or even, so neighbours never share one.
import * as THREE from 'three';
import { AIR_VERT, AIR_FRAG } from './airShader';
import type { PlaceRt } from './place';

export interface Mote { x: number; y: number; z: number; vx: number; vy: number; rot: number; av: number; flip: number; fv: number; size: number; cell: number; life: number; age: number; grow: number; front: boolean; slot: number; fall: number }
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
const MAX = 760;

export class Air {
  motes: Mote[] = []; wind = new THREE.Vector2(0.3, 0); fall = -0.05;
  private back: THREE.Mesh; private front: THREE.Mesh; private u: Record<string, { value: any }>; private light = [0, 0]; private idleAcc = 0; private none: THREE.DataTexture;

  constructor(scene: THREE.Scene) {
    const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat); none.needsUpdate = true; this.none = none;
    this.u = { uSheetA: { value: none }, uSoftA: { value: none }, uSheetB: { value: none }, uSoftB: { value: none }, uGridA: { value: new THREE.Vector2(1, 1) }, uGridB: { value: new THREE.Vector2(1, 1) }, uLightA: { value: 0 }, uLightB: { value: 0 }, uPar: { value: new THREE.Vector2() } };
    const mk = (order: number) => {
      const pl = new THREE.PlaneGeometry(1, 1); const g = new THREE.InstancedBufferGeometry(); g.index = pl.index; g.setAttribute('position', pl.getAttribute('position')); g.setAttribute('uv', pl.getAttribute('uv'));
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(MAX*3), 3)); g.setAttribute('iRot', new THREE.InstancedBufferAttribute(new Float32Array(MAX*4), 4)); g.setAttribute('iFx', new THREE.InstancedBufferAttribute(new Float32Array(MAX*3), 3)); g.instanceCount = 0;
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m;
    };
    this.back = mk(70); this.front = mk(95);
  }
  /** put a place's air in one of the two slots */
  bind(slot: 0 | 1, p: PlaceRt): void {
    const k = slot === 0 ? 'A' : 'B'; this.u['uSheet' + k].value = p.sheet; this.u['uSoft' + k].value = p.soft; this.u['uGrid' + k].value.set(p.def.air.cols, p.def.air.rows); this.u['uLight' + k].value = p.def.air.light ? 1 : 0; this.light[slot] = p.def.air.light ? 1 : 0;
  }
  /** a place is being given back: the air lets go of its pictures, and whatever of it was still flying is gone */
  release(p: PlaceRt): void {
    for (const [slot, k] of [[0, 'A'], [1, 'B']] as const) if (this.u['uSheet' + k].value === p.sheet) { this.u['uSheet' + k].value = this.u['uSoft' + k].value = this.none; this.motes = this.motes.filter((m) => Math.abs(m.slot - slot) > 0.5); }
  }
  /** let one thing go into the air. With `at`, from that point of the scene; otherwise from wherever this place lets things go. */
  spawn(p: PlaceRt, slot: number, hw: number, hh: number, o: { scatter?: boolean; at?: [number, number]; push?: [number, number] } = {}): void {
    if (this.motes.length >= MAX) return;
    const a = p.def.air; const z = o.at ? 0.25 + Math.random()*0.6 : Math.pow(Math.random(), 1.6)*1.15 + 0.12;
    let x: number, y: number, vx = 0, vy = 0;
    if (o.at) { x = o.at[0]; y = o.at[1]; vx = o.push?.[0] ?? 0; vy = o.push?.[1] ?? 0; }
    else if (p.emit.length) { const e = p.emit[Math.floor(Math.random()*p.emit.length)]; x = e[0] + (Math.random() - 0.5)*0.05; y = e[1] + (Math.random() - 0.5)*0.05; vx = Math.random()*0.05; vy = -Math.random()*0.03; }
    else { x = -hw - 0.2; y = (Math.random()*2 - 1)*hh; }
    if (o.scatter) { x = (Math.random()*2 - 1)*hw; y = (Math.random()*2 - 1)*hh; }
    const size = (a.size[0] + (a.size[1] - a.size[0])*Math.pow(Math.max(0, z - 0.12)/1.15, 2.3))*(0.75 + Math.random()*0.5);
    this.motes.push({ x, y, z, vx, vy, rot: Math.random()*6.28, av: (Math.random() - 0.5)*3, flip: Math.random()*6.28, fv: 1.3 + Math.random()*2.8, size, cell: Math.floor(Math.random()*a.cols*a.rows), life: 12 + Math.random()*10, age: 0, grow: o.at ? 0 : 1, front: z > 0.74, slot, fall: this.fall });
  }
  /** move everything: the wind, the swirl in it, a little fall or rise, the flutter of a thing turning over, and your hand */
  step(dt: number, t: number, e: { p: PlaceRt; slot: number; slotT: number; wind: number; gust: number; hw: number; hh: number; ptr: THREE.Vector2; ptrV: THREE.Vector2; par: [number, number] }): void {
    this.idleAcc += e.p.def.air.idle*(0.55 + e.gust*1.6)*dt; while (this.idleAcc >= 1) { this.idleAcc -= 1; this.spawn(e.p, e.slot, e.hw, e.hh); }
    const wx = this.wind.x*e.wind, wy = this.wind.y*e.wind; let nb = 0, nf = 0;
    const at = (m: THREE.Mesh, n: string) => m.geometry.getAttribute(n) as THREE.InstancedBufferAttribute;
    const bp = at(this.back, 'iPos'), br = at(this.back, 'iRot'), bf = at(this.back, 'iFx'), fp = at(this.front, 'iPos'), fr = at(this.front, 'iRot'), ff = at(this.front, 'iFx');
    const pv = Math.min(3, e.ptrV.length()/Math.max(dt, 0.001));
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i]; m.age += dt;
      m.slot = damp(m.slot, e.slotT, 1.6, dt); m.fall = damp(m.fall, this.fall, 1.2, dt);
      const light = this.light[0] + (this.light[1] - this.light[0])*m.slot;           // how much of a light this thing is right now
      const sc = 0.5 + m.z*0.8;
      const tx = Math.sin(m.y*3.1 + t*0.6 + m.z*5)*0.10 + Math.sin(m.x*2.3 - t*0.9)*0.06, ty = Math.cos(m.x*2.7 + t*0.5 + m.z*3)*0.08 + Math.sin(m.y*4.1 + t*1.1)*0.04;
      const k = 1 - Math.exp(-1.9*dt); const sw = e.wind*(0.4 + 0.6*(1 - light));
      m.vx += ((wx + tx*sw)*sc - m.vx)*k; m.vy += ((wy + ty*sw + m.fall + Math.sin(m.flip)*0.07*(1 - light))*sc - m.vy)*k;
      const dx = m.x - e.ptr.x, dy = m.y - e.ptr.y, d2 = dx*dx + dy*dy; if (d2 < 0.09 && pv > 0.05) { const f = (1 - d2/0.09)*dt*5; m.vx += e.ptrV.x/Math.max(dt, 0.001)*f*0.10 + dx*f*0.5; m.vy += e.ptrV.y/Math.max(dt, 0.001)*f*0.10 + dy*f*0.5; }
      m.x += m.vx*dt; m.y += m.vy*dt; m.rot += m.av*dt*(0.5 + e.wind*0.35); m.flip += m.fv*dt*(0.55 + e.wind*0.35); m.grow = Math.min(1, m.grow + dt*4);
      if (m.x > e.hw + 0.45 || m.x < -e.hw - 0.9 || m.y < -e.hh - 0.4 || m.y > e.hh + 0.6 || m.age > m.life) { this.motes.splice(i, 1); continue; }
      const al = Math.min(1, m.age*3)*Math.min(1, (m.life - m.age)*1.2); const blur = Math.max(THREE.MathUtils.smoothstep(m.z, 0.85, 1.25), 0.12*(1 - m.z));
      const P = m.front ? fp : bp, R = m.front ? fr : br, F = m.front ? ff : bf; const q = m.front ? nf++ : nb++;
      P.setXYZ(q, m.x, m.y, m.z); R.setXYZW(q, m.rot, m.flip, m.size*2.2*m.grow, m.cell); F.setXYZ(q, al, blur, m.slot);
    }
    bp.needsUpdate = br.needsUpdate = bf.needsUpdate = fp.needsUpdate = fr.needsUpdate = ff.needsUpdate = true;
    (this.back.geometry as THREE.InstancedBufferGeometry).instanceCount = nb; (this.front.geometry as THREE.InstancedBufferGeometry).instanceCount = nf;
    this.u.uPar.value.set(e.par[0], e.par[1]);
  }
  dispose(): void { for (const m of [this.back, this.front]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.none.dispose(); this.motes.length = 0; }
}
