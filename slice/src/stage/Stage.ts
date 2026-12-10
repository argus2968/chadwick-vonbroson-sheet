// The stage: one WebGL canvas behind the DOM. It draws the place, the figures and
// every paper effect. It knows nothing about rules. It is told what to show.
import * as THREE from 'three';
import { Sheet, type Medium, type SheetKind } from './Sheet';
import artJson from '../art.json';
import { FIGURE_VERT, FIGURE_FRAG, BACK_VERT, BACK_FRAG, MARK_VERT, MARK_FRAG, MOTE_VERT, MOTE_FRAG } from './shaders';
import { Dice } from './Dice';

type V2 = { x: number; y: number };
type PoseMeta = { w: number; h: number; feetX: number; headX: number; srcH: number; srcFull: number };
const ART = artJson as unknown as { fig: Record<string, Record<string, PoseMeta>>; card: string[]; bg: Record<string, { w: number; h: number }> };

export const PAPER = new THREE.Color('#efe6d2');
export const INK = new THREE.Color('#150d10');
const RIM = new THREE.Color('#c22a38');
const BRASS = new THREE.Color('#e2c184');

// world height of each figure's ready pose, and rough scale fixes for the other poses
const BASE_H: Record<string, number> = { hero: 400, harker: 425, cutthroat: 345, goblin: 205, garrick: 305, melanie: 400, ink: 380 };
const POSE_K: Record<string, Record<string, number>> = {
  hero: { attack: 1.34, cast: 1.15, hurt: 1.1 }, harker: { attack: 0.97, hurt: 1.2 }, cutthroat: { attack: 1.05, hurt: 1.19 },
  goblin: { attack: 1.21, hurt: 1.28 }, garrick: { attack: 0.98, hurt: 1.02 }, melanie: { attack: 1.2, cast: 1.08, hurt: 1.08 },
};
// where in the picture the marked points sit (fractions of the ready pose): chest and weapon hand
const POINTS: Record<string, { chest: V2; hand: V2 }> = {
  hero: { chest: { x: 0.5, y: 0.62 }, hand: { x: 0.92, y: 0.66 } }, harker: { chest: { x: 0.5, y: 0.66 }, hand: { x: 0.08, y: 0.52 } },
  cutthroat: { chest: { x: 0.5, y: 0.66 }, hand: { x: 0.06, y: 0.42 } }, goblin: { chest: { x: 0.5, y: 0.5 }, hand: { x: 0.9, y: 0.82 } },
  garrick: { chest: { x: 0.45, y: 0.6 }, hand: { x: 0.9, y: 0.4 } }, melanie: { chest: { x: 0.52, y: 0.68 }, hand: { x: 0.9, y: 0.6 } }, ink: { chest: { x: 0.5, y: 0.62 }, hand: { x: 0.8, y: 0.6 } },
};
const SLOT: Record<string, { x: number; y: number; s: number }> = {
  melanie: { x: -610, y: 30, s: 0.93 }, hero: { x: -405, y: 0, s: 1 }, garrick: { x: -185, y: 12, s: 1 },
  harker: { x: 165, y: 0, s: 1 }, cutthroat: { x: 425, y: 10, s: 1 }, goblin: { x: 640, y: 26, s: 1 },
};
const BALCONY_SLOT: Record<string, { x: number; y: number; s: number }> = {
  hero: { x: -360, y: 0, s: 1 }, garrick: { x: -150, y: 14, s: 1 }, melanie: { x: -580, y: 28, s: 0.93 },
  goblin: { x: 300, y: 0, s: 1.25 }, harker: { x: 120, y: 0, s: 1 }, cutthroat: { x: 520, y: 10, s: 1 },
};

const PUSH_SLOT: Record<string, { x: number; y: number; s: number }> = {
  melanie: { x: 92, y: 126, s: 0.7 }, hero: { x: -405, y: 0, s: 1 }, garrick: { x: 185, y: 38, s: 0.84 },
  harker: { x: 395, y: 0, s: 1 }, cutthroat: { x: 640, y: 10, s: 0.98 }, goblin: { x: 800, y: 28, s: 1 },
};

const ease = {
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  in: (t: number) => t * t * t,
  back: (t: number) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  lin: (t: number) => t,
};
type Ease = keyof typeof ease;
interface Tween { o: any; k: string; a: number; b: number; t: number; d: number; e: Ease; done: () => void; real?: boolean }

export interface FigState {
  id: string; art: string; side: 'party' | 'hostile'; isHero: boolean; inShot: boolean;
  tier: number;         // 0 pencil, 1 ink, 2 paint
  dead: boolean; down: boolean; active: boolean; stealth: boolean; restrained: boolean; dim: boolean;
}

class Fig {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; shadow: THREE.Mesh; webMesh: THREE.Mesh | null = null;
  decal: THREE.CanvasTexture; dctx: CanvasRenderingContext2D; dcan: HTMLCanvasElement;
  pos: V2 = { x: 0, y: 0 }; home: V2 = { x: 0, y: 0 }; off: V2 = { x: 0, y: 0 };
  scale = 1; homeScale = 1; pose = 'ready'; tex: Record<string, THREE.Texture> = {};
  u: Record<string, { value: any }>;
  w = 100; h = 100; meta: PoseMeta;
  foreground = 0;        // 0 on the floor line, 1 pulled toward the camera
  front = 0;             // 1 while lunging, so the attacker is drawn over whoever stands between
  st: FigState;
  marks: { seq: number; draw: (ctx: CanvasRenderingContext2D, W: number, H: number) => void }[] = [];
  gone = false;
  constructor(st: FigState, seed: number) {
    this.st = st;
    this.meta = (ART.fig[st.art] ?? ART.fig.hero).ready;
    this.dcan = document.createElement('canvas'); this.dcan.width = 256; this.dcan.height = 320;
    this.dctx = this.dcan.getContext('2d')!;
    this.decal = new THREE.CanvasTexture(this.dcan); this.decal.premultiplyAlpha = false;
    this.u = {
      uMap: { value: null }, uMap2: { value: null }, uDecal: { value: this.decal }, uMix: { value: 0 }, uTime: { value: 0 }, uSeed: { value: seed },
      uTier: { value: st.tier }, uFlash: { value: 0 }, uDissolve: { value: 0 }, uHot: { value: 0 }, uDim: { value: 0 }, uAlpha: { value: 0 }, uOutline: { value: 0 },
      uGhost: { value: 0 }, uPale: { value: 0 }, uFlip: { value: 0 }, uDouble: { value: 0 }, uGrey: { value: 0 }, uFrost: { value: 0 }, uSpot: { value: 0 }, uTrail: { value: 0 }, uSil: { value: 0 },
      uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) }, uTexel2: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      uRim: { value: RIM.clone() }, uInk: { value: INK.clone() }, uPaper: { value: PAPER.clone() }, uOutlineCol: { value: BRASS.clone() }, uTint: { value: new THREE.Color(1, 1, 1) },
      uSway: { value: 0.012 }, uBreath: { value: 0.006 }, uSquash: { value: 0 }, uLean: { value: 0 }, uTilt: { value: 0 }, uBend: { value: 0 }, uAspect: { value: 0.6 }, uPivot: { value: 0 },
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: FIGURE_VERT, fragmentShader: FIGURE_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    const geo = new THREE.PlaneGeometry(1, 1, 8, 12); geo.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(geo, this.mat);
    const sg = new THREE.PlaneGeometry(1, 1);
    const sm = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; uniform float uA; varying vec2 vUv; void main(){ vec2 p=vUv*2.0-1.0; float a=smoothstep(1.0,0.1,length(p))*uA; gl_FragColor=vec4(0.02,0.01,0.02,1.0)*a; }',
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.shadow = new THREE.Mesh(sg, sm);
  }
}

interface Mark { mesh: THREE.Mesh; u: Record<string, { value: any }>; t: number; d: number; follow?: () => V2; seq: number; hold: boolean }

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-800, 800, 450, -450, -1000, 1000);
  dice: Dice;
  figs = new Map<string, Fig>();
  private loader = new THREE.TextureLoader();
  private texCache = new Map<string, Promise<THREE.Texture>>();
  private tweens: Tween[] = [];
  private marks: Mark[] = [];
  private back!: THREE.Mesh; private backU!: Record<string, { value: any }>;
  private glows: { mesh: THREE.Mesh; u: any; base: number; ph: number }[] = [];
  private motes!: THREE.Points; private moteVel!: Float32Array; private moteU!: Record<string, { value: any }>;
  private props: THREE.Mesh[] = [];
  private traces: { mesh: THREE.Mesh; seq: number }[] = [];
  time = 0; private last = 0; timeScale = 1;
  w = 1440; h = 900; tableTop = 726; dpr = 1;
  /** the stage is drawn once, then put on a sheet: a medium, and a paper body that takes damage */
  sheet = new Sheet();
  view = { x: 0, y: 250, vh: 900 }; viewTarget = { x: 0, y: 250, vh: 900 };
  // on top of the shot: a held lean toward the action, a punch that springs back, and a little parallax under the pointer
  focusZ = 0; punchZ = 0; aimX = 0; aimY = 0; parX = 0; parY = 0;
  private parT = { x: 0, y: 0 };
  shot: 'wide' | 'push' = 'wide';
  zone = 'tavern';
  private shake = 0; private shakeV = { x: 0, y: 0 };
  private gust = 0;
  artMode: 'painted' | 'ink' = 'painted';
  drama = 1;
  onFrame: (() => void) | null = null;
  running = true;
  ready = false;
  private backW = 1960; private backH = 1108; private backY = 214;

  constructor(public canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x0c0709, 1);
    this.renderer.autoClear = false;
    this.dice = new Dice(this.renderer);
  }

  // ------------------------------------------------------------ loading
  tex(url: string): Promise<THREE.Texture> {
    let p = this.texCache.get(url);
    if (!p) {
      p = new Promise<THREE.Texture>((res, rej) => this.loader.load(url, (t) => {
        t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; res(t);
      }, undefined, rej));
      this.texCache.set(url, p);
    }
    return p;
  }

  async load(onProgress?: (f: number) => void): Promise<void> {
    const names = Object.keys(ART.fig);
    const urls: string[] = ['./art/bg/tavern.jpg', './art/bg/balcony.jpg', './art/bg/prop_table.webp', './art/bg/prop_lantern.webp'];
    for (const n of names) for (const p of Object.keys(ART.fig[n])) urls.push(`./art/fig/${n}_${p}.webp`);
    let done = 0;
    await Promise.all(urls.map((u) => this.tex(u).then(() => { done++; onProgress?.(done / (urls.length + 1)); }).catch(() => { done++; })));
    await this.dice.load();
    onProgress?.(1);
    await this.buildScene();
    this.ready = true;
    this.last = performance.now();
    // one clock for everything: the same one timers use, so motion and waits can never drift apart
    const loop = () => { if (!this.running) return; const now = performance.now(); if (now > this.last) this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  private async buildScene(): Promise<void> {
    // the place
    const map = await this.tex('./art/bg/tavern.jpg');
    this.backU = {
      uMap: { value: map }, uTime: { value: 0 }, uReveal: { value: 0 }, uFlash: { value: 0 }, uDark: { value: 0 }, uSeed: { value: 3.1 }, uBlur: { value: 0 }, uSpotOn: { value: 0 },
      uTexel: { value: new THREE.Vector2(1 / 2400, 1 / 1357) }, uSpot: { value: new THREE.Vector2(0.5, 0.5) },
      uImpact: { value: 0 }, uStreak: { value: 0 }, uHit: { value: new THREE.Vector2(0.5, 0.5) }, uRim: { value: RIM.clone() },
      uGrade: { value: new THREE.Vector3(1, 1, 1) }, uPaper: { value: PAPER.clone() }, uInk: { value: new THREE.Color('#2a1a1e') }, uLift: { value: new THREE.Vector3(0, 0, 0) },
    };
    const bm = new THREE.ShaderMaterial({ uniforms: this.backU, vertexShader: BACK_VERT, fragmentShader: BACK_FRAG, depthTest: false, depthWrite: false });
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bm);
    this.back.scale.set(this.backW, this.backH, 1); this.back.position.set(0, this.backY, 0); this.back.renderOrder = 0;
    this.scene.add(this.back);

    // lantern light, flickering
    const glowMat = () => new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0.5 }, uCol: { value: new THREE.Color('#ffb060') } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; uniform float uA; uniform vec3 uCol; varying vec2 vUv; void main(){ vec2 p=vUv*2.0-1.0; float d=length(p); float a=pow(max(0.0,1.0-d),2.2)*uA; gl_FragColor=vec4(uCol*a,1.0); }',
    });
    const lanterns: [number, number, number][] = [[0.599, 0.105, 330], [0.557, 0.255, 200], [0.530, 0.36, 130], [0.371, 0.52, 90], [0.61, 0.60, 70]];
    for (const [u, v, s] of lanterns) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat());
      m.scale.set(s, s, 1); m.position.set((u - 0.5) * this.backW, this.backY + (0.5 - v) * this.backH, 0); m.renderOrder = 1;
      this.scene.add(m); this.glows.push({ mesh: m, u: (m.material as THREE.ShaderMaterial).uniforms, base: 0.34, ph: Math.random() * 10 });
    }

    // drifting dust and embers
    const N = 240;
    const pos = new Float32Array(N * 3), size = new Float32Array(N), phase = new Float32Array(N), col = new Float32Array(N * 3);
    this.moteVel = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 1900; pos[i * 3 + 1] = Math.random() * 700 - 60; pos[i * 3 + 2] = 0;
      const ember = Math.random() < 0.3;
      size[i] = ember ? 3 + Math.random() * 4 : 2 + Math.random() * 3.5; phase[i] = Math.random();
      const c = ember ? new THREE.Color('#ff9a4a') : new THREE.Color('#e8cfc0');
      const k = ember ? 0.9 : 0.28; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
      this.moteVel[i * 2] = (Math.random() - 0.5) * 8; this.moteVel[i * 2 + 1] = ember ? 8 + Math.random() * 16 : (Math.random() - 0.3) * 5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    this.moteU = { uTime: { value: 0 }, uPx: { value: 1 } };
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.moteU, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.motes.renderOrder = 40; this.motes.frustumCulled = false;
    this.scene.add(this.motes);

    // things close to the camera, for depth
    const propMat = (t: THREE.Texture, dark: number) => new THREE.ShaderMaterial({
      uniforms: { uMap: { value: t }, uDark: { value: dark }, uA: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; uniform sampler2D uMap; uniform float uDark,uA; varying vec2 vUv; void main(){ vec4 c=texture2D(uMap,vUv); gl_FragColor=vec4(c.rgb*uDark,c.a)*uA; }',
    });
    const tt = await this.tex('./art/bg/prop_table.webp');
    const tb = ART.bg.prop_table;
    const table = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), propMat(tt, 0.5));
    const tw = 560; table.scale.set(tw, tw * tb.h / tb.w, 1); table.position.set(690, -150, 0); table.renderOrder = 60; table.userData = { par: 0.55, x: 690, y: -150 };
    this.scene.add(table); this.props.push(table);
    const lt = await this.tex('./art/bg/prop_lantern.webp');
    const lb = ART.bg.prop_lantern;
    const lan = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), propMat(lt, 0.85));
    const lw = 190; lan.scale.set(lw, lw * lb.h / lb.w, 1); lan.position.set(-790, 560, 0); lan.renderOrder = 60; lan.userData = { par: 0.5, x: -790, y: 560, swing: true };
    this.scene.add(lan); this.props.push(lan);
  }

  // ------------------------------------------------------------ time
  tween(o: any, k: string, to: number, ms: number, e: Ease = 'out'): Promise<void> {
    this.tweens = this.tweens.filter((t) => !(t.o === o && t.k === k));
    if (ms <= 0) { o[k] = to; return Promise.resolve(); }
    return new Promise((done) => this.tweens.push({ o, k, a: o[k], b: to, t: 0, d: ms / 1000, e, done }));
  }
  setMedium(m: Medium): void { this.sheet.setMedium(m); }
  /** something happens to the paper itself, at a place in the world */
  paper(kind: SheetKind, at: V2, r: number, o: { rot?: number; power?: number; seq?: number } = {}): void { this.sheet.add(kind, at.x, at.y, r, o); }
  /** a tween on the wall clock: a held frame (hitstop) does not stretch it */
  tweenReal(o: any, k: string, to: number, ms: number, e: Ease = 'out'): Promise<void> {
    this.tweens = this.tweens.filter((t) => !(t.o === o && t.k === k));
    if (ms <= 0) { o[k] = to; return Promise.resolve(); }
    return new Promise((done) => this.tweens.push({ o, k, a: o[k], b: to, t: 0, d: ms / 1000, e, done, real: true }));
  }
  wait(ms: number): Promise<void> { const o = { v: 0 }; return this.tween(o, 'v', 1, ms, 'lin'); }
  hitstop(ms: number): void { this.timeScale = 0.05; setTimeout(() => { this.timeScale = 1; }, ms); }

  // ------------------------------------------------------------ size and camera
  resize(w: number, h: number, tableTop: number): void {
    this.w = w; this.h = h; this.tableTop = tableTop;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.sheet.resize(Math.round(w * this.dpr), Math.round(h * this.dpr));
    this.dice.resize(w, h);
    this.aimCamera(false);
  }
  setTableTop(px: number, animate = true): void { this.tableTop = px; this.aimCamera(animate); }
  setShot(shot: 'wide' | 'push', animate = true): void { this.shot = shot; this.aimCamera(animate); }

  private aimCamera(animate: boolean): void {
    const f = Math.max(0.12, this.tableTop / this.h);
    const aspect = this.w / this.h;
    const box = this.shot === 'push' ? { cx: 215, cy: 262, w: 1290, h: 470 } : { cx: 0, cy: 268, w: 1560, h: 610 };
    if (this.zone === 'balcony') { box.cx -= 20; }
    let vh = Math.max(box.h / f, box.w / aspect), cy = box.cy;
    // never show past the edge of the painted place: when the stage is a thin strip, crop to the upper bodies instead
    const vhMax = (this.backW - Math.abs(box.cx) * 1.4 - 60) / aspect;
    if (vh > vhMax) { vh = vhMax; cy = box.cy + Math.max(0, box.h - vh * f) * 0.3; }
    const y = cy - (vh * (1 - f)) / 2;
    const ms = animate ? 900 : 0;
    this.tween(this.viewTarget, 'x', box.cx, 0); this.viewTarget.x = box.cx; this.viewTarget.y = y; this.viewTarget.vh = vh;
    this.tween(this.view, 'x', box.cx, ms, 'inOut'); this.tween(this.view, 'y', y, ms, 'inOut'); this.tween(this.view, 'vh', vh, ms, 'inOut');
    this.layout(animate);
  }

  /** the camera as it is this frame: the shot, leaned toward the action, zoomed about the middle of the visible band */
  eye(): { x: number; y: number; vh: number } {
    const f = Math.max(0.12, this.tableTop / this.h);
    const vh = this.view.vh * (1 - this.focusZ - this.punchZ);
    return { x: this.view.x + this.aimX + this.parX, y: this.view.y + this.aimY + this.parY + ((this.view.vh - vh) * (1 - f)) / 2, vh };
  }
  /** visible band of the stage, in world units */
  band(): { left: number; right: number; top: number; bottom: number; h: number; w: number } {
    const e = this.eye(); const vh = e.vh, vw = vh * (this.w / this.h);
    const top = e.y + vh / 2, bottom = top - vh * (this.tableTop / this.h);
    return { left: e.x - vw / 2, right: e.x + vw / 2, top, bottom, h: top - bottom, w: vw };
  }
  toScreen(p: V2): V2 {
    const e = this.eye(); const vh = e.vh, vw = vh * (this.w / this.h);
    return { x: ((p.x - (e.x - vw / 2)) / vw) * this.w, y: ((e.y + vh / 2 - p.y) / vh) * this.h };
  }
  toWorld(p: V2): V2 {
    const e = this.eye(); const vh = e.vh, vw = vh * (this.w / this.h);
    return { x: e.x - vw / 2 + (p.x / this.w) * vw, y: e.y + vh / 2 - (p.y / this.h) * vh };
  }

  // ------------------------------------------------------------ figures
  private poseSize(art: string, pose: string): { w: number; h: number; meta: PoseMeta } {
    const set = ART.fig[art] ?? ART.fig.hero;
    const m = set[pose] ?? set.ready;
    const ready = set.ready;
    const k = pose === 'ready' ? 1 : (POSE_K[art]?.[pose] ?? 1);
    const hgt = (BASE_H[art] ?? 380) * (pose === 'ready' ? 1 : (m.srcH * k) / ready.srcH);
    return { w: hgt * (m.w / m.h), h: hgt, meta: m };
  }

  async syncFigures(states: FigState[]): Promise<void> {
    const seen = new Set<string>();
    for (const st of states) {
      seen.add(st.id);
      let f = this.figs.get(st.id);
      if (!f) {
        f = new Fig(st, (st.id.length * 7.13 + st.id.charCodeAt(0)) % 10);
        const artKey = ART.fig[st.art] ? st.art : 'hero';
        for (const p of Object.keys(ART.fig[artKey])) f.tex[p] = await this.tex(`./art/fig/${artKey}_${p}.webp`);
        this.figs.set(st.id, f);
        this.scene.add(f.shadow); this.scene.add(f.mesh);
        this.applyPose(f, 'ready');
        const slot = this.slotOf(f);
        f.home = { x: slot.x, y: slot.y }; f.pos = { ...f.home }; f.homeScale = slot.s; f.scale = slot.s;
        f.u.uTier.value = this.tierFor(st);
        if (st.inShot && !st.dead) this.tween(f.u.uAlpha, 'value', 1, 500);
      }
      const prev = f.st;
      f.st = st;
      const tier = this.tierFor(st);
      if (Math.abs(f.u.uTier.value - tier) > 0.01 && !this.tweens.some((t) => t.o === f!.u.uTier)) this.tween(f.u.uTier, 'value', tier, prev.tier !== st.tier ? 1100 : 500, 'inOut');
      const show = st.inShot && !f.gone;
      if (show && f.u.uAlpha.value < 0.01 && !this.tweens.some((t) => t.o === f!.u.uAlpha)) this.tween(f.u.uAlpha, 'value', 1, 450);
      if (!show && !f.gone && f.u.uAlpha.value > 0.01 && !st.inShot) this.tween(f.u.uAlpha, 'value', 0, 300);
      this.tween(f.u.uGrey, 'value', st.down ? 0.85 : 0, 500);
      this.tween(f.u.uDim, 'value', st.dim ? 1 : 0, 350);
      this.tween(f.u.uSpot, 'value', st.active && !st.isHero ? 1 : 0, 350);
      if (st.restrained && !f.webMesh) this.addWeb(f);
      if (!st.restrained && f.webMesh) { const m = f.webMesh; f.webMesh = null; this.tween((m.material as any).uniforms.uA, 'value', 0, 500).then(() => this.scene.remove(m)); }
    }
    for (const [id, f] of this.figs) if (!seen.has(id)) { this.scene.remove(f.mesh); this.scene.remove(f.shadow); this.figs.delete(id); }
    this.layout(true);
  }
  private tierFor(st: FigState): number { return this.artMode === 'ink' ? Math.min(1, st.tier) : st.tier; }
  setArtMode(m: 'painted' | 'ink'): void { this.artMode = m; for (const f of this.figs.values()) this.tween(f.u.uTier, 'value', this.tierFor(f.st), 900, 'inOut'); }

  private slotOf(f: Fig): { x: number; y: number; s: number } {
    const table = this.zone === 'balcony' ? BALCONY_SLOT : this.shot === 'push' ? PUSH_SLOT : SLOT;
    return table[f.st.art] ?? { x: f.st.side === 'party' ? -300 : 300, y: 0, s: 1 };
  }

  private applyPose(f: Fig, pose: string): void {
    const artKey = ART.fig[f.st.art] ? f.st.art : 'hero';
    const p = f.tex[pose] ? pose : 'ready';
    const s = this.poseSize(artKey, p);
    f.pose = p; f.w = s.w; f.h = s.h; f.meta = s.meta;
    f.u.uMap.value = f.tex[p];
    f.u.uTexel.value.set(1 / s.meta.w, 1 / s.meta.h);
  }
  /**
   * One picture per figure is the rule (painting several poses of everything in the game is not possible).
   * So a "pose" is the same cut-out bent, tipped and stretched in code. Painted poses, where a figure happens
   * to have them, are an optional extra behind `onePicture = false`.
   */
  onePicture = true;
  setOnePicture(on: boolean): void {
    this.onePicture = on;
    for (const f of this.figs.values()) { if (f.gone) continue; const was = f.pose; this.applyPose(f, on ? 'ready' : was); f.pose = was; if (on) this.codePose(f, was, 0); else { f.u.uTilt.value = 0; f.u.uBend.value = 0; } }
  }
  private codePose(f: Fig, pose: string, msOverride?: number): void {
    const dir = f.st.side === 'party' ? 1 : -1;
    const k = f.foreground > 0.5 ? 0.42 : 1;          // the close figure fills the screen: smaller angles read the same
    //            tip on the feet, bend at the waist, squash(+) or stretch(-)
    const P: Record<string, [number, number, number]> = { ready: [0, 0, 0], attack: [0.16, 0.85, -0.09], hurt: [-0.14, -0.9, 0.12], cast: [-0.05, -0.4, -0.12] };
    const [tilt, bend, sq] = P[pose] ?? P.ready;
    f.pose = pose;
    const ms = msOverride ?? (pose === 'ready' ? 420 : pose === 'attack' ? 70 : 90);
    const e: Ease = pose === 'ready' ? 'back' : 'out';
    this.tween(f.u.uTilt, 'value', tilt * dir * k, ms, e); this.tween(f.u.uBend, 'value', bend * dir * k, ms, e);
    if (pose === 'ready') this.tween(f.u.uSquash, 'value', 0, 300, 'back');
    else { f.u.uSquash.value = sq * 1.6; this.tween(f.u.uSquash, 'value', sq * 0.5, 220, 'out'); }
  }
  /** Change the pose. With one picture it is bent in code; with painted poses the picture is swapped at once with a small pop. */
  setPose(id: string, pose: string): void {
    const f = this.figs.get(id); if (!f || f.gone) return;
    if (f.pose === pose) return;
    if (this.onePicture) { this.codePose(f, pose); return; }
    this.applyPose(f, pose);
    f.u.uSquash.value = pose === 'ready' ? 0.06 : -0.1;
    this.tween(f.u.uSquash, 'value', 0, 260, 'back');
  }

  layout(animate: boolean): void {
    for (const f of this.figs.values()) {
      const slot = this.slotOf(f);
      f.home = { x: slot.x, y: slot.y }; f.homeScale = slot.s;
      const fg = f.st.isHero && this.shot === 'push' && !f.st.dead ? 1 : 0;
      const ms = animate ? 800 : 0;
      this.tween(f, 'foreground', fg, ms, 'inOut');
      this.tween(f.pos, 'x', slot.x, ms, 'inOut'); this.tween(f.pos, 'y', slot.y, ms, 'inOut'); this.tween(f, 'scale', slot.s, ms, 'inOut');
    }
  }

  point(id: string, which: 'head' | 'chest' | 'feet' | 'hand' | 'top' | 'centre'): V2 {
    const f = this.figs.get(id);
    if (!f) return { x: 0, y: 200 };
    const g = this.geom(f);
    const artKey = POINTS[f.st.art] ? f.st.art : 'ink';
    const flip = 1;
    const at = (fx: number, fy: number): V2 => ({ x: g.x + (fx - f.meta.feetX) * g.w * flip, y: g.y + (1 - fy) * g.h });
    if (which === 'feet') return { x: g.x, y: g.y };
    if (which === 'top') return at(f.meta.headX, 0);
    if (which === 'head') return at(f.meta.headX, 0.09);
    if (which === 'centre') return at(0.5, 0.5);
    const p = f.pose === 'ready' || this.onePicture ? POINTS[artKey][which] : which === 'chest' ? { x: 0.5, y: 0.6 } : POINTS[artKey].hand;
    return at(p.x, 1 - p.y);
  }
  screenPoint(id: string, which: 'head' | 'chest' | 'feet' | 'hand' | 'top' | 'centre'): V2 { return this.toScreen(this.point(id, which)); }
  /** where a figure stands when it is not mid-lunge: nameplates sit here so they do not chase the action */
  screenHome(id: string): V2 { const f = this.figs.get(id); if (!f || f.foreground > 0.5) return this.screenPoint(id, 'feet'); return this.toScreen({ x: f.pos.x, y: f.pos.y }); }
  screenBox(id: string): { x: number; y: number; w: number; h: number } | null {
    const f = this.figs.get(id); if (!f) return null;
    const g = this.geom(f);
    const a = this.toScreen({ x: g.x - f.meta.feetX * g.w, y: g.y + g.h }), b = this.toScreen({ x: g.x + (1 - f.meta.feetX) * g.w, y: g.y });
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }
  visible(id: string): boolean { const f = this.figs.get(id); return !!f && f.st.inShot && !f.gone && f.u.uAlpha.value > 0.3; }

  /** where a figure really is this frame: feet position, size */
  private geom(f: Fig): { x: number; y: number; w: number; h: number; s: number } {
    let x = f.pos.x + f.off.x, y = f.pos.y + f.off.y, s = f.scale;
    if (f.foreground > 0.001) {
      // pulled toward the camera: big, at the left, cut off by the table. Other poses hang from the same head height.
      const b = this.band();
      const base = BASE_H[f.st.art] ?? 400;
      const fs = (b.h * 1.5) / base, fx = b.left + b.w * 0.15, fy = b.bottom - b.h * 0.5;
      const top = fy + base * fs;
      const py = top - (base * fs - f.h * fs) * 0.35 - f.h * fs;
      const k = f.foreground;
      x = x + (fx + f.off.x * 1.3 - x) * k; y = y + (py + f.off.y - y) * k; s = s + (fs - s) * k;
    }
    return { x, y, w: f.w * s, h: f.h * s, s };
  }

  private addWeb(f: Fig): void {
    const can = document.createElement('canvas'); can.width = 256; can.height = 256;
    const c = can.getContext('2d')!;
    c.strokeStyle = 'rgba(239,230,210,0.9)'; c.lineCap = 'round';
    // strands from a few anchor points, crossing the body, with short ties between them
    const anchors: [number, number][] = [[20, 30], [236, 44], [8, 150], [248, 170], [40, 250], [216, 250], [128, 8]];
    const ends: [number, number][] = [];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i], b = anchors[(i + 3) % anchors.length];
      c.lineWidth = 1.1; c.globalAlpha = 0.55;
      const mx = 128 + (Math.random() - 0.5) * 50, my = 140 + (Math.random() - 0.5) * 60;
      c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(mx, my, b[0], b[1]); c.stroke(); ends.push([mx, my]);
    }
    for (let i = 0; i < ends.length; i++) { const a = ends[i], b = ends[(i + 1) % ends.length]; c.lineWidth = 0.7; c.globalAlpha = 0.4; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    const t = new THREE.CanvasTexture(can); t.premultiplyAlpha = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uMap: { value: t }, uA: { value: 0 }, uK: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; uniform sampler2D uMap; uniform float uA, uK; varying vec2 vUv; void main(){ vec4 c=texture2D(uMap,vUv); gl_FragColor=c*uA*uK; }',
    }));
    f.webMesh = m; this.scene.add(m);
    this.tween((m.material as any).uniforms.uA, 'value', 1, 600);
  }

  // ------------------------------------------------------------ motion verbs (used by the director)
  /** anticipation: the figure pulls back and sinks before the blow */
  coil(id: string, ms = 170): Promise<void> {
    const f = this.figs.get(id); if (!f) return Promise.resolve();
    const dir = f.st.side === 'party' ? 1 : -1;
    f.front = 1;
    this.tween(f.u.uLean, 'value', -0.34 * dir, ms, 'out'); this.tween(f.u.uSquash, 'value', 0.07, ms, 'out');
    return this.tween(f.off, 'x', -30 * dir, ms, 'out');
  }
  /** the blow: a few frames of travel with after-images behind it, and the place whipping past */
  async lunge(id: string, towardId: string | null, amount = 1): Promise<void> {
    const f = this.figs.get(id); if (!f) return;
    const dir = f.st.side === 'party' ? 1 : -1;
    let dx = 150 * dir * amount, travel = dir;
    if (towardId && this.figs.get(towardId)?.st.inShot) {
      const t = this.figs.get(towardId)!;
      const gap = (t.pos.x - f.pos.x);
      dx = Math.sign(gap) * Math.max(60, Math.min(Math.abs(gap) - 150, 520)) * amount; travel = Math.sign(gap) || dir;
    }
    if (f.foreground > 0.5) { dx = 120 * amount; travel = 1; }
    f.front = 1;
    f.u.uSquash.value = 0;
    f.u.uTrail.value = travel; this.tween(f.u.uTrail, 'value', 0, 320, 'out');
    this.backU.uStreak.value = -travel * (f.foreground > 0.5 ? 1 : 0.7); this.tween(this.backU.uStreak, 'value', 0, 260, 'out');
    this.tween(f.u.uLean, 'value', 0.6 * travel, 80, 'out');
    await this.tween(f.off, 'x', dx, 85, 'in');
  }
  /** one or two frames where the whole stage is two flat tones and lines burst from the blow */
  impactFrame(at: V2, ms = 70, targetId?: string): void {
    this.backU.uHit.value.set((at.x - this.back.position.x) / this.backW + 0.5, (at.y - this.back.position.y) / this.backH + 0.5);
    this.backU.uImpact.value = 1; this.backU.uSeed.value = Math.random() * 10;
    for (const [id, f] of this.figs) if (id !== targetId) f.u.uSil.value = 1;
    setTimeout(() => { this.backU.uImpact.value = 0; for (const f of this.figs.values()) f.u.uSil.value = 0; }, ms);
  }
  /** the camera leans toward the action and holds there until released */
  aim(at: V2 | null, zoom = 0.05, ms = 320): void {
    const k = 0.16;
    this.tween(this, 'aimX', at ? (at.x - this.view.x) * k : 0, ms, 'inOut'); this.tween(this, 'aimY', at ? (at.y - (this.view.y + 20)) * k * 0.5 : 0, ms, 'inOut');
    this.tween(this, 'focusZ', at ? zoom : 0, ms, 'inOut');
  }
  /** a punch-in on impact that springs back */
  punch(amount = 0.05, ms = 420): void { this.punchZ = Math.max(this.punchZ, amount * this.drama); this.tweenReal(this, 'punchZ', 0, ms, 'out'); }
  /** the pointer nudges the camera, so near things slide over far things */
  pointer(nx: number, ny: number): void { this.parT.x = nx * 14; this.parT.y = -ny * 7; }
  async settle(id: string): Promise<void> {
    const f = this.figs.get(id); if (!f) return;
    this.tween(f.u.uLean, 'value', 0, 320, 'out');
    this.tween(f.off, 'y', 0, 320, 'out');
    await this.tween(f.off, 'x', 0, 380, 'inOut');
    f.front = 0;
  }
  recoil(id: string, power = 1): void {
    const f = this.figs.get(id); if (!f || f.gone) return;
    const dir = f.st.side === 'party' ? -1 : 1;
    f.off.x = 46 * dir * power; f.u.uLean.value = 0.5 * dir * power; f.u.uSquash.value = 0.16 * power;
    this.tween(f.off, 'x', 0, 520, 'out'); this.tween(f.u.uLean, 'value', 0, 520, 'out'); this.tween(f.u.uSquash, 'value', 0, 420, 'back');
  }
  dodge(id: string): void {
    const f = this.figs.get(id); if (!f || f.gone) return;
    const dir = f.st.side === 'party' ? -1 : 1;
    f.off.x = 30 * dir; f.u.uLean.value = 0.4 * dir;
    this.tween(f.off, 'x', 0, 460, 'inOut'); this.tween(f.u.uLean, 'value', 0, 460, 'out');
  }
  hop(id: string, h = 26): void {
    const f = this.figs.get(id); if (!f) return;
    this.tween(f.off, 'y', h, 140, 'out').then(() => this.tween(f.off, 'y', 0, 220, 'in'));
  }
  flash(id: string, ms = 60): void {
    const f = this.figs.get(id); if (!f) return;
    f.u.uFlash.value = 1; f.u.uHot.value = 0.35;
    this.tweenReal(f.u.uHot, 'value', 0, 140);
    setTimeout(() => this.tweenReal(f.u.uFlash, 'value', 0, 80), ms);     // real time: a hold in the action must not stretch the flash
  }
  flashStage(ms = 70): void {
    this.backU.uFlash.value = 0.85;
    setTimeout(() => this.tweenReal(this.backU.uFlash, 'value', 0, 130), ms);     // wall clock: held time must not stretch it
  }
  kick(amount = 1): void { this.shake = Math.max(this.shake, 9 * amount * this.drama); }
  ghost(id: string): void { const f = this.figs.get(id); if (!f) return; f.u.uGhost.value = 1; this.tween(f.u.uGhost, 'value', 0, 900, 'out'); }
  doublePrint(id: string): void { const f = this.figs.get(id); if (!f) return; f.u.uDouble.value = 1; this.tween(f.u.uDouble, 'value', 0, 1000, 'out'); }
  /** necrotic: the colour leaves the figure for a moment */
  drain(id: string): void { const f = this.figs.get(id); if (!f) return; f.u.uGrey.value = 1; this.tween(f.u.uGrey, 'value', f.st.down ? 0.85 : 0, 1700, 'in'); }
  frost(id: string): void { const f = this.figs.get(id); if (!f) return; f.u.uFrost.value = 1; this.tween(f.u.uFrost, 'value', 0, 2400, 'in'); }
  outline(id: string, on: number, col?: string): void { const f = this.figs.get(id); if (!f) return; if (col) f.u.uOutlineCol.value.set(col); this.tween(f.u.uOutline, 'value', on, 160); }
  focus(on: boolean, at?: V2): void {
    if (at) { const s = this.toScreen(at); this.backU.uSpot.value.set(s.x / this.w, 1 - s.y / this.h); }
    this.backU.uSpotOn.value = at ? 1 : 0;
    this.tween(this.backU.uDark, 'value', on ? 0.42 : 0, 260);
  }
  setDark(v: number, ms = 300): void { this.backU.uSpotOn.value = 0; this.tween(this.backU.uDark, 'value', v, ms); }
  windGust(power = 1): void { this.gust = Math.max(this.gust, power); }

  /** torn from the page: the figure dissolves along a ragged edge and leaves a pale shape */
  async tearAway(id: string): Promise<void> {
    const f = this.figs.get(id); if (!f) return;
    f.gone = true;
    this.tween(f.u.uPale, 'value', 1, 200);
    this.tween((f.shadow.material as any).uniforms.uA, 'value', 0, 600);
    if (f.webMesh) { const m = f.webMesh; f.webMesh = null; this.tween((m.material as any).uniforms.uA, 'value', 0, 400).then(() => this.scene.remove(m)); }
    f.u.uFlash.value = 0.6; this.tween(f.u.uFlash, 'value', 0, 500);
    await this.tween(f.u.uDissolve, 'value', 1.05, 900, 'inOut');
  }
  /** undo of a death */
  restore(id: string): void {
    const f = this.figs.get(id); if (!f) return;
    f.gone = false; this.tween(f.u.uDissolve, 'value', 0, 500); this.tween(f.u.uPale, 'value', 0, 300); this.tween(f.u.uAlpha, 'value', f.st.inShot ? 1 : 0, 300);
  }
  async paintIn(id: string): Promise<void> { const f = this.figs.get(id); if (!f) return; f.u.uDissolve.value = 1.05; f.u.uAlpha.value = 1; await this.tween(f.u.uDissolve, 'value', 0, 800, 'inOut'); }

  // ------------------------------------------------------------ marks: short effects drawn on a quad
  mark(kind: number, at: V2 | (() => V2), size: number, ms: number, colA: string, colB: string, opts: { rot?: number; power?: number; add?: boolean; order?: number; sy?: number } = {}): Promise<void> {
    const u = { uT: { value: 0 }, uKind: { value: kind }, uSeed: { value: Math.random() * 10 }, uPower: { value: opts.power ?? 0.5 }, uColA: { value: new THREE.Color(colA) }, uColB: { value: new THREE.Color(colB) } };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: opts.add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    const p = typeof at === 'function' ? at() : at;
    mesh.position.set(p.x, p.y, 0); mesh.scale.set(size, size * (opts.sy ?? 1), 1); mesh.rotation.z = opts.rot ?? 0; mesh.renderOrder = opts.order ?? 50;
    this.scene.add(mesh);
    return new Promise((res) => {
      this.marks.push({ mesh, u, t: 0, d: ms / 1000, follow: typeof at === 'function' ? at : undefined, seq: 0, hold: false });
      this.wait(ms).then(res);
    });
  }
  /** a bolt flying from one point to another */
  async bolt(from: V2, to: V2, ms: number, colA: string, colB: string, size = 150): Promise<void> {
    const o = { t: 0 };
    const ang = Math.atan2(to.y - from.y, to.x - from.x);
    const done = this.mark(10, () => ({ x: from.x + (to.x - from.x) * o.t, y: from.y + (to.y - from.y) * o.t + Math.sin(o.t * Math.PI) * 30 }), size, ms, colA, colB, { rot: ang, add: true, sy: 0.55 });
    this.tween(o, 't', 1, ms, 'in');
    await done;
  }

  // ------------------------------------------------------------ traces: what the fight leaves on the figures and the floor
  trace(id: string, type: string, power: number, seq: number, at?: { x: number; y: number }): void {
    const f = this.figs.get(id); if (!f) return;
    const artKey = POINTS[f.st.art] ? f.st.art : 'ink';
    const c = at ?? POINTS[artKey].chest;
    const cx = (c.x + (Math.random() - 0.5) * 0.16), cy = (1 - c.y) + (Math.random() - 0.5) * 0.14;
    const r = 0.05 + power * 0.07;
    const seed = Math.random() * 1000;
    const rnd = (i: number) => { const x = Math.sin(seed + i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const draw = (ctx: CanvasRenderingContext2D, W: number, H: number) => {
      const x = cx * W, y = cy * H, R = r * W;
      ctx.save(); ctx.lineCap = 'round';
      if (type === 'slashing') {
        const a = -0.6 + rnd(1) * 0.5, L = R * 2.6;
        ctx.translate(x, y); ctx.rotate(a);
        ctx.strokeStyle = 'rgba(18,10,13,0.92)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L, 0); ctx.stroke();
        ctx.strokeStyle = 'rgba(239,230,210,0.9)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-L, -2.4); ctx.quadraticCurveTo(0, -4.2, L, -2.2); ctx.stroke();
      } else if (type === 'piercing') {
        ctx.fillStyle = 'rgba(14,8,10,0.9)'; ctx.beginPath(); ctx.arc(x, y, R * 0.2, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(239,230,210,0.85)'; ctx.lineWidth = 1;
        ctx.lineWidth = 0.7; for (let i = 0; i < 4; i++) { const a = rnd(i) * 6.28; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * R * 0.2, y + Math.sin(a) * R * 0.2); ctx.lineTo(x + Math.cos(a) * R * (0.34 + rnd(i + 9) * 0.22), y + Math.sin(a) * R * (0.34 + rnd(i + 9) * 0.22)); ctx.stroke(); }
      } else if (type === 'fire') {
        const g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.7);
        g.addColorStop(0, 'rgba(10,6,6,0.6)'); g.addColorStop(0.5, 'rgba(40,18,10,0.45)'); g.addColorStop(0.82, 'rgba(190,90,24,0.38)'); g.addColorStop(1, 'rgba(190,90,24,0)');
        ctx.fillStyle = g; ctx.beginPath();
        for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.283, rr = R * (0.75 + rnd(i) * 0.6); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.9; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
        ctx.fill();
      } else if (type === 'lightning') {
        ctx.strokeStyle = 'rgba(24,14,30,0.9)'; ctx.lineWidth = 1.8; let px = x - R * 1.6, py = y - R * 1.4; ctx.beginPath(); ctx.moveTo(px, py);
        for (let i = 0; i < 6; i++) { px += R * (0.5 + rnd(i) * 0.3); py += R * (rnd(i + 5) - 0.2) * 0.9; ctx.lineTo(px, py); if (i % 2) { ctx.moveTo(px, py); ctx.lineTo(px + R * 0.4, py + R * 0.9); ctx.moveTo(px, py); } }
        ctx.stroke();
      } else if (type === 'bludgeoning' || type === 'force' || type === 'thunder') {
        ctx.strokeStyle = 'rgba(16,9,12,0.55)'; ctx.lineWidth = 1.4;
        for (let i = 0; i < 7; i++) { const a = rnd(i) * 6.28; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * R * 1.8, y + Math.sin(a) * R * 1.8); ctx.stroke(); }
      } else if (type === 'psychic') {
        ctx.strokeStyle = 'rgba(160,90,230,0.55)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y * 0.5, R * 1.2, 0, 7); ctx.stroke();
      } else if (type === 'necrotic') {
        const g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.8); g.addColorStop(0, 'rgba(120,120,115,0.85)'); g.addColorStop(1, 'rgba(120,120,115,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 1.8, 0, 7); ctx.fill();
      } else if (type === 'radiant') {
        const g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.6); g.addColorStop(0, 'rgba(255,244,214,0.9)'); g.addColorStop(1, 'rgba(255,244,214,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 1.6, 0, 7); ctx.fill();
      } else if (type === 'acid' || type === 'poison') {
        ctx.fillStyle = type === 'acid' ? 'rgba(20,12,8,0.9)' : 'rgba(70,110,50,0.6)';
        for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x + (rnd(i) - 0.5) * R * 2.4, y + (rnd(i + 7) - 0.5) * R * 2.4, R * (0.15 + rnd(i + 3) * 0.3), 0, 7); ctx.fill(); }
      } else if (type === 'cold') {
        ctx.strokeStyle = 'rgba(210,235,250,0.8)'; ctx.lineWidth = 1;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * R * 1.5, y + Math.sin(a) * R * 1.5); ctx.stroke(); }
      } else if (type === 'stitch') {
        ctx.strokeStyle = 'rgba(226,193,132,0.95)'; ctx.lineWidth = 1.4;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * R * 0.5 - 2, y - 4); ctx.lineTo(x + i * R * 0.5 + 2, y + 4); ctx.stroke(); }
      }
      ctx.restore();
    };
    f.marks.push({ seq, draw });
    this.redrawDecal(f);
  }
  private redrawDecal(f: Fig): void {
    const W = f.dcan.width, H = f.dcan.height;
    f.dctx.clearRect(0, 0, W, H);
    for (const m of f.marks.slice(-14)) m.draw(f.dctx, W, H);
    f.decal.needsUpdate = true;
  }
  /** a mark that stays on the floor until the scene ends */
  floorTrace(at: V2, type: string, size: number, seq: number): void {
    const can = document.createElement('canvas'); can.width = 128; can.height = 64;
    const c = can.getContext('2d')!;
    const g = c.createRadialGradient(64, 32, 2, 64, 32, 60);
    if (type === 'fire') { g.addColorStop(0, 'rgba(8,4,4,0.75)'); g.addColorStop(0.6, 'rgba(40,16,8,0.5)'); g.addColorStop(1, 'rgba(40,16,8,0)'); }
    else { g.addColorStop(0, 'rgba(6,3,5,0.6)'); g.addColorStop(1, 'rgba(6,3,5,0)'); }
    c.fillStyle = g; c.fillRect(0, 0, 128, 64);
    const t = new THREE.CanvasTexture(can); t.premultiplyAlpha = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, opacity: 0 }));
    m.position.set(at.x, at.y, 0); m.scale.set(size, size * 0.32, 1); m.renderOrder = 4;
    this.scene.add(m); this.traces.push({ mesh: m, seq });
    this.tween(m.material as any, 'opacity', 1, 400);
  }
  /** undo: take back every trace made after this point */
  rewindTo(seq: number): void {
    for (const f of this.figs.values()) { const n = f.marks.length; f.marks = f.marks.filter((m) => m.seq <= seq); if (f.marks.length !== n) this.redrawDecal(f); }
    this.traces = this.traces.filter((t) => { if (t.seq > seq) { this.scene.remove(t.mesh); return false; } return true; });
  }
  clearTraces(): void { this.rewindTo(-1); }

  // ------------------------------------------------------------ the place
  async revealPlace(ms = 2200): Promise<void> { this.backU.uReveal.value = 0; await this.tween(this.backU.uReveal, 'value', 1, ms, 'inOut'); }
  async setZone(zone: 'tavern' | 'balcony', animate = true): Promise<void> {
    if (zone === this.zone) return;
    this.zone = zone;
    const map = await this.tex(`./art/bg/${zone}.jpg`);
    if (animate) await this.tween(this.backU.uReveal, 'value', 0, 320, 'in');
    this.backU.uMap.value = map; this.backU.uSeed.value = Math.random() * 10;
    for (const g of this.glows) g.mesh.visible = zone === 'tavern';
    for (const p of this.props) p.visible = zone === 'tavern';
    for (const t of this.traces) t.mesh.visible = zone === 'tavern';
    this.aimCamera(false);
    if (animate) await this.tween(this.backU.uReveal, 'value', 1, 1100, 'inOut'); else this.backU.uReveal.value = 1;
  }
  setGrade(mult: [number, number, number], lift: [number, number, number], ms = 1200): void {
    const g = this.backU.uGrade.value as THREE.Vector3, l = this.backU.uLift.value as THREE.Vector3;
    this.tween(g, 'x', mult[0], ms); this.tween(g, 'y', mult[1], ms); this.tween(g, 'z', mult[2], ms);
    this.tween(l, 'x', lift[0], ms); this.tween(l, 'y', lift[1], ms); this.tween(l, 'z', lift[2], ms);
    for (const f of this.figs.values()) { const t = f.u.uTint.value as THREE.Color; this.tween(t, 'r', 0.55 + 0.45 * mult[0], ms); this.tween(t, 'g', 0.55 + 0.45 * mult[1], ms); this.tween(t, 'b', 0.55 + 0.45 * mult[2], ms); }
  }

  // ------------------------------------------------------------ frame
  private frame(now: number): void {
    const rawDt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const dt = rawDt * this.timeScale;
    this.time += dt;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const t = this.tweens[i]; t.t += t.real ? rawDt : dt;
      const k = Math.min(1, t.t / t.d);
      t.o[t.k] = t.a + (t.b - t.a) * ease[t.e](k);
      if (k >= 1) { this.tweens.splice(i, 1); t.done(); }
    }
    // camera, with a little hand-held drift and any shake
    this.shake *= Math.pow(0.0025, rawDt);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    const drift = { x: Math.sin(this.time * 0.21) * 5, y: Math.sin(this.time * 0.17 + 1.3) * 3 };
    this.parX += (this.parT.x - this.parX) * Math.min(1, rawDt * 3.2); this.parY += (this.parT.y - this.parY) * Math.min(1, rawDt * 3.2);
    const eye = this.eye();
    const vh = eye.vh, vw = vh * (this.w / this.h);
    const cx = eye.x + drift.x + sx, cy = eye.y + drift.y + sy;
    this.cam.left = cx - vw / 2; this.cam.right = cx + vw / 2; this.cam.top = cy + vh / 2; this.cam.bottom = cy - vh / 2;
    this.cam.updateProjectionMatrix();

    // the place sits further away: it moves less than the figures
    this.back.position.x = (eye.x + drift.x) * 0.3; this.back.position.y = this.backY + (eye.y - 250 + drift.y) * 0.3;
    this.backU.uTime.value = this.time;
    for (const g of this.glows) {
      g.u.uA.value = g.base * (0.78 + 0.22 * Math.sin(this.time * 9.1 + g.ph) * Math.sin(this.time * 3.7 + g.ph * 2.0)) * (1 - this.backU.uDark.value * 0.6) * (this.backU.uReveal.value);
      g.mesh.position.x += ((g.mesh.userData.x ?? (g.mesh.userData.x = g.mesh.position.x)) + this.back.position.x - g.mesh.position.x);
    }
    for (const p of this.props) {
      const ud = p.userData;
      p.position.x = ud.x - (eye.x + drift.x) * ud.par + (ud.swing ? Math.sin(this.time * 0.9) * 6 : 0);
      p.position.y = ud.y - (eye.y - 250) * ud.par * 0.6;
      if (ud.swing) p.rotation.z = Math.sin(this.time * 0.9) * 0.035;
      (p.material as any).uniforms.uA.value = this.backU.uReveal.value;
    }
    // dust and embers
    const pa = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pa.array as Float32Array;
    this.gust *= Math.pow(0.25, rawDt);
    for (let i = 0; i < arr.length / 3; i++) {
      arr[i * 3] += (this.moteVel[i * 2] + this.gust * 420 + Math.sin(this.time * 0.6 + i) * 4) * dt;
      arr[i * 3 + 1] += (this.moteVel[i * 2 + 1] + Math.cos(this.time * 0.5 + i * 1.7) * 3 + this.gust * 30 * Math.sin(i)) * dt;
      if (arr[i * 3 + 1] > 720) { arr[i * 3 + 1] = -60; arr[i * 3] = (Math.random() - 0.5) * 1900; }
      if (arr[i * 3 + 1] < -80) arr[i * 3 + 1] = 700;
      if (arr[i * 3] > 980) arr[i * 3] = -980; if (arr[i * 3] < -980) arr[i * 3] = 980;
    }
    pa.needsUpdate = true;
    this.moteU.uTime.value = this.time; this.moteU.uPx.value = (this.h / vh) * this.dpr;

    // figures
    const sorted = [...this.figs.values()].sort((a, b) => (a.foreground - b.foreground) || (a.front - b.front) || (b.pos.y - a.pos.y));
    let order = 10;
    for (const f of sorted) {
      const g = this.geom(f);
      f.mesh.scale.set(g.w, g.h, 1);
      f.mesh.position.set(g.x - (f.meta.feetX - 0.5) * g.w, g.y, 0);
      f.mesh.renderOrder = f.foreground > 0.5 ? 55 : order++;
      f.u.uTime.value = this.time; f.u.uAspect.value = g.w / Math.max(1, g.h); f.u.uPivot.value = f.meta.feetX - 0.5;
      f.shadow.position.set(g.x, g.y + 4, 0); f.shadow.scale.set(g.w * 0.7, g.h * 0.085, 1); f.shadow.renderOrder = 5;
      const su = (f.shadow.material as any).uniforms.uA;
      su.value = f.gone ? su.value : f.u.uAlpha.value * 0.7 * (1 - f.foreground) * Math.min(1, Math.max(0, f.u.uTier.value));
      if (f.webMesh) { f.webMesh.position.set(g.x - (f.meta.feetX - 0.5) * g.w, g.y + g.h * 0.42, 0); f.webMesh.scale.set(g.w * 0.95, g.h * 0.9, 1); f.webMesh.renderOrder = f.mesh.renderOrder + 0.5; (f.webMesh.material as any).uniforms.uK.value = f.u.uAlpha.value * (1 - Math.min(1, f.u.uDissolve.value)); }
    }
    // marks
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]; m.t += dt;
      m.u.uT.value = Math.min(1, m.t / m.d);
      if (m.follow) { const p = m.follow(); m.mesh.position.set(p.x, p.y, 0); }
      if (m.t >= m.d) { this.scene.remove(m.mesh); (m.mesh.material as THREE.Material).dispose(); m.mesh.geometry.dispose(); this.marks.splice(i, 1); }
    }

    // draw the stage into the sheet, then draw the sheet: its medium, its body, what has happened to it
    this.renderer.setRenderTarget(this.sheet.rt);
    this.renderer.clear();
    this.renderer.render(this.scene, this.cam);
    const cw = this.cam.right - this.cam.left, ch = this.cam.top - this.cam.bottom;
    this.sheet.render(this.renderer, rawDt, this.time, (x, y) => ({ u: (x - this.cam.left) / cw, v: (y - this.cam.bottom) / ch }), ch, { u: 0.5, v: 0.96 });
    this.dice.frame(rawDt, this.time);
    this.onFrame?.();
  }

  dispose(): void { this.running = false; this.renderer.dispose(); }
}
