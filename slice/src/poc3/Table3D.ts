// The table: one lit scene. A lantern above, a painted walnut top, and on it your slip of paper, your tokens,
// your hand of cards, the dice, and across from you a standing banner for every creature in the fight.
// Nothing here is a flat web layer. Everything has thickness, catches the same light and throws a shadow.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CARD_COMMON, CARD_MAP, CARD_DEPTH_FRAG, UV_DEPTH_VERT, CLOTH_COMMON, CLOTH_MAP, CLOTH_DEPTH_FRAG } from './glsl';
import { img, got, cardTexture, bannerTexture, sheetTexture, normalFrom, KIT, kp } from './tex';
import type { GameView, CardView, FigureView } from '../game/types';
import { elementOf, type El } from '../poc/elements';
import { HERO } from '../game/setup';

const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : ''); const qn = (k: string, d: number) => (Q.has(k) ? Number(Q.get(k)) : d);
const EL: Record<El, number> = { plain: 0, fire: 1, cold: 2, lightning: 3, thunder: 4, steel: 5, psychic: 6, acid: 7, ward: 8 };
/** what an element does to cloth or paper when it lands: the kind of mark it leaves */
const MARK: Record<El, number> = { fire: 1, steel: 2, cold: 3, acid: 4, lightning: 5, thunder: 8, psychic: 9, ward: 7, plain: 8 };
const SPARK: Record<El, number> = { fire: 0xff7a22, steel: 0xfff0d8, cold: 0xcfe9ff, acid: 0xb6f03a, lightning: 0xaecbff, thunder: 0xdfe8ff, psychic: 0xd08aff, ward: 0x8fe0d2, plain: 0xffe0a8 };
const PAD = 1.34, CW = 1.5, CH = 2.25, KEY = qn('key', 760);
const SIZE: Record<string, number> = { tiny: 0.62, small: 0.78, medium: 1, large: 1.28, huge: 1.55, gargantuan: 1.8 };
const DIE_TONE: Record<string, { c: number; e: number }> = { crimson: { c: 0x7a0e1e, e: 0x24040a }, ember: { c: 0xa8300a, e: 0x3a0e00 }, storm: { c: 0x18387a, e: 0x040e26 }, violet: { c: 0x4a2380, e: 0x12062a }, teal: { c: 0x136a62, e: 0x04221f }, bone: { c: 0xcbbd9c, e: 0x1a160e }, gold: { c: 0xb08a2a, e: 0x3a2a04 } };
/** A look is a folder of pictures plus how it is lit. Nothing else changes between looks. */
export interface Look { dir: string; print: boolean; keyC: number; key: number; hemi: [number, number, number]; fill: [number, number]; rim: [number, number]; table: [number, number, number]; tn: number; back: number; blur: number; glows: boolean; env: number }
export const LOOKS: Record<string, Look> = {
  paint: { dir: 'kit', print: false, keyC: 0xffd0a2, key: 760, hemi: [0xffc9a0, 0x241018, 0.42], fill: [0x5f86d8, 0.9], rim: [0xd23a48, 0.9], table: [0.64, 0.56, 0.56], tn: 1.2, back: 0xb4b0b0, blur: 1.3, glows: true, env: 0.3 },
  print: { dir: 'kit2', print: true, keyC: 0xfff6ea, key: 700, hemi: [0xffffff, 0x6a4a80, 0.42], fill: [0x60d0ff, 0.45], rim: [0xff3a90, 0.5], table: [0.8, 0.78, 0.8], tn: 0.2, back: 0xdcdcdc, blur: 0, glows: false, env: 0.12 },
};
const KITFILES = ['table.jpg', 'place.jpg', 'paper.webp', 'tok_seal.webp', 'tok_tri.webp', 'tok_gem.webp', 'sigils.webp', 'cloth_foe.webp', 'cloth_ally.webp', 'cloth_raw.webp', ...['plain', 'fire', 'cold', 'lightning', 'thunder', 'steel', 'psychic', 'acid', 'ward'].map((e) => `card_${e}.webp`)];
/** In print, light is not smooth: it falls in three flat steps with dots where one step meets the next. */
const MEDIUM_FRAG = /* glsl */ `
  if (uMedium > 0.5) {
    float mla = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.03);
    float mlf = dot(outgoingLight - totalEmissiveRadiance, vec3(0.299, 0.587, 0.114)) / mla;
    vec2 mg = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / uDot;
    float md = length(fract(mg) - 0.5) * 1.42;
    float mb = clamp(mlf / 1.25, 0.0, 0.999) * 3.0;
    float mq = (floor(mb) + step(md, smoothstep(0.18, 0.82, fract(mb)))) / 3.0;
    vec3 msh = mix(vec3(0.40, 0.22, 0.58), vec3(1.0), smoothstep(0.0, 0.67, mq));
    outgoingLight = diffuseColor.rgb * mix(0.40, 1.0, mq) * msh + totalEmissiveRadiance;
  }
`;
const MED = { uMedium: { value: 0 }, uDot: { value: 7 } };
function medium(sh: { uniforms: Record<string, any>; fragmentShader: string }): void {
  sh.uniforms.uMedium = MED.uMedium; sh.uniforms.uDot = MED.uDot;
  sh.fragmentShader = 'uniform float uMedium, uDot;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', MEDIUM_FRAG + '\n#include <opaque_fragment>');
}
export interface DieSpec { kind: 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20'; value: number; kept?: boolean; tone?: string }
export interface Offer { id: string; name: string; big: string; el: El; enabled: boolean }
export interface Hooks { pickCard(id: string): void; target(id: string): void; endTurn(): void; undo(): void; hover(kind: 'card' | 'fig' | 'coin' | 'offer' | null, id: string | null): void; nothing(): void; offer(id: string): void }

interface CardObj { id: string; group: THREE.Group; face: THREE.Mesh; slab: THREE.Mesh; u: Record<string, { value: any }>; key: string; el: El; enabled: boolean; index: number; count: number; dying: boolean; hover: number; part: number; low: number; seed: number }
interface Mark { kind: number; x: number; y: number; r: number; t: number; seed: number; rot: number; power: number; seq: number }
interface BannerObj { id: string; group: THREE.Group; cloth: THREE.Mesh; pole: THREE.Mesh; bar: THREE.Mesh; tip: THREE.Mesh; snap: number; u: Record<string, { value: any }>; marks: Mark[]; key: string; hp: number; hpShown: number; paint: number; gone: number; dead: boolean; foe: boolean; scale: number; home: THREE.Vector3; swing: number; swingV: number; flash: number; lean: number; leanT: number; hot: number; hotT: number; base: Float32Array; seed: number; w: number; h: number }
interface DieObj { group: THREE.Group; body: THREE.Mesh; nums: THREE.Mesh; t: number; d: number; delay: number; from: THREE.Vector3; to: THREE.Vector3; q1: THREE.Quaternion; axis: THREE.Vector3; spin: number; done: boolean; kept: boolean; resolve: () => void; bounced: number[]; rest: number; onBounce?: (s: number) => void; fade: number; fadeT: number }
interface DieGeo { body: THREE.BufferGeometry; nums: THREE.BufferGeometry; faces: { value: number; normal: THREE.Vector3; up: THREE.Vector3 }[]; rest: number }
interface Part { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; col: THREE.Color; size: number; g: number }

const b64f32 = (s: string): Float32Array => { const bin = atob(s); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Float32Array(u8.buffer); };
const damp = (cur: number, to: number, k: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-k * dt));

export class Table3D {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam: THREE.PerspectiveCamera;
  private ray = new THREE.Raycaster(); private ptr = new THREE.Vector2(9, 9);
  w = 100; h = 100; time = 0; private last = performance.now(); private on = true;
  hooks: Hooks | null = null;
  private cards = new Map<string, CardObj>(); private banners = new Map<string, BannerObj>();
  private sheet!: THREE.Mesh; private sheetU!: Record<string, { value: any }>; private sheetMarks: Mark[] = []; private sheetKey = ''; private sheetJolt = 0;
  private tokens: { mesh: THREE.Mesh; spent: boolean; flip: number }[] = [];
  private coin!: THREE.Group; private coinPress = 0; private coinGlow = 0; private coinOn = false;
  
  private dieGeo = new Map<string, DieGeo>(); private dice: DieObj[] = [];
  private key!: THREE.SpotLight; private near!: THREE.PointLight; private hemi!: THREE.HemisphereLight; private rim!: THREE.DirectionalLight; private tableMesh!: THREE.Mesh; private look: Look = LOOKS.paint; lookName = 'paint'; private fill!: THREE.DirectionalLight; private flash = 0; private hold = 0; private holdT = 0;
  private dust!: THREE.Points; private parts: Part[] = []; private partPts!: THREE.Points;
  private normals = new Map<string, THREE.Texture>(); private clothN: THREE.Texture | null = null;
  private view: GameView | null = null; private picked: string | null = null; private hoverCard: string | null = null; private hoverFig: string | null = null; private hoverCoin = false;
  private legal = new Set<string>();
  private offers: CardObj[] = []; private offerKey = ''; private hoverOffer: string | null = null;
  private camBase = new THREE.Vector3(0, 10.0, 13.2); private camLook = new THREE.Vector3(0, 0.5, 0.1); private kick = 0; private par = new THREE.Vector2(); private parT = new THREE.Vector2();
  private handUp = 0; private handUpT = 0; private stop = 0;
  private back!: THREE.Mesh; private backW = 36; private backH = 20; private glows: THREE.Sprite[] = [];
  ready = false;

  constructor(public canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = true;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = qn('exp', 1.0);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x07040a, 1);
    this.cam = new THREE.PerspectiveCamera(33, 1.6, 0.5, 120);
    this.scene.fog = new THREE.FogExp2(0x12080c, 0.016);
  }

  // ------------------------------------------------------------ building
  async load(): Promise<void> {
    await Promise.all(KITFILES.map((k) => img(kp(k))));
    try { await Promise.all([(document as any).fonts.load('italic 600 80px Fraunces'), (document as any).fonts.load('600 60px Fraunces'), (document as any).fonts.load('italic 500 30px Fraunces')]); } catch { /* fonts fall back */ }
    await Promise.all((['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const).map(async (k) => {
      try {
        const j = await (await fetch(`./dice/${k}.json`)).json();
        const mk = (o: any) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b64f32(o.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64f32(o.nor), 3)); return g; };
        const body = mk(j.body); const faces = j.faces.map((f: any) => ({ value: f.value, normal: new THREE.Vector3(...f.normal).normalize(), up: new THREE.Vector3(...f.up).normalize() }));
        // how far the centre sits above the table when a face is down
        const pos = body.getAttribute('position') as THREE.BufferAttribute; let rest = 0; const n0 = faces[0].normal; const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); rest = Math.max(rest, v.dot(n0)); }
        this.dieGeo.set(k, { body, nums: mk(j.nums), faces, rest });
      } catch { /* a missing die falls back to the d20 */ }
    }));
    this.build();
    this.ready = true;
    const loop = () => { if (!this.on) return; const now = performance.now(); const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; if (dt > 0) this.frame(dt); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  private std(o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = (sh) => medium(sh); return m; }
  private srgb(src: string): THREE.Texture { const t = new THREE.Texture(got(src)!); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; }

  private build(): void {
    const s = this.scene;
    // light the way a room does: a little from everywhere, so the dark sides are never dead black
    const pm = new THREE.PMREMGenerator(this.renderer); s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; (s as any).environmentIntensity = qn('env', 0.3); pm.dispose();
    this.hemi = new THREE.HemisphereLight(0xffc9a0, 0x241018, qn('hemi', 0.42)); s.add(this.hemi);
    // the lantern: warm, above and behind on the left, the one thing that throws shadows
    this.key = new THREE.SpotLight(0xffd0a2, KEY, 60, 0.72, 1.0, 1.7);
    this.key.position.set(-5.0, 10.0, -2.5); this.key.target.position.set(0.2, 0, 1.4); s.add(this.key.target);
    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -0.0005; this.key.shadow.normalBias = 0.03; this.key.shadow.radius = 5; this.key.shadow.camera.near = 3; this.key.shadow.camera.far = 40;
    s.add(this.key);
    // cold light from the window side, no shadow
    this.fill = new THREE.DirectionalLight(0x5f86d8, qn('fill', 0.9)); this.fill.position.set(8, 6, 6); s.add(this.fill);
    const rim = new THREE.DirectionalLight(0xd23a48, 0.9); rim.position.set(-3, 2.2, -9); s.add(rim); this.rim = rim;
    // your own candle: a little light from where you sit, so whatever you pick up is never in the dark
    this.near = new THREE.PointLight(0xffe6c8, 70, 0, 2); s.add(this.near);

    // the table top: painted walnut, with the brushwork catching the lantern
    const tImg = got(kp('table.jpg'))!;
    const tMap = this.srgb(kp('table.jpg')); tMap.wrapS = tMap.wrapT = THREE.ClampToEdgeWrapping;
    const table = new THREE.Mesh(new THREE.PlaneGeometry(27, 13.4), this.std({ map: tMap, color: new THREE.Color(qn('tr', 0.64), qn('tg', 0.56), qn('tb', 0.56)), normalMap: normalFrom(tImg, 1024, 2.6), normalScale: new THREE.Vector2(qn('tn', 1.2), qn('tn', 1.2)), roughness: qn('trough', 0.5), metalness: 0.0 }));
    table.rotation.x = -Math.PI / 2; table.position.set(0, 0, 2.3); table.receiveShadow = true; s.add(table); this.tableMesh = table;
    // the far edge: a worn rounded rail that catches the lantern
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 27, 12, 1, false), this.std({ color: 0x5a2a1c, roughness: 0.5 })); lip.rotation.z = Math.PI / 2; lip.position.set(0, -0.13, -4.4); lip.receiveShadow = true; s.add(lip);

    // the place, far behind the table: a painting, out of focus
    const bImg = got(kp('place.jpg'))!;
    const bMap = this.placeTex(bImg, this.look.blur);
    this.backW = 36; this.backH = 36 * (bImg.height / Math.max(1, bImg.width));
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(this.backW, this.backH), new THREE.MeshBasicMaterial({ map: bMap, color: 0xb4b0b0, fog: false, toneMapped: true }));
    s.add(this.back);
    for (const [x, y, sc] of [[0.0825, -0.224, 3.4], [0.053, -0.126, 2.0], [0.147, -0.134, 2.0], [0.257, -0.082, 1.8], [-0.398, -0.06, 5.2], [0.127, -0.364, 4.6]] as const) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex(), color: 0xffa860, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, fog: false }));
      sp.scale.setScalar(sc); sp.userData = { x, y, ph: Math.random() * 9 }; this.glows.push(sp); s.add(sp);
    }

    // your slip of paper
    const paper = got(kp('paper.webp'))!; const pw = 2.75, ph = pw * (paper.height / Math.max(1, paper.width));
    this.sheetU = this.clothUniforms(pw / ph, false);
    const sm = this.clothMaterial(new THREE.Texture(), this.sheetU, 0.86);
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph, 1, 1), sm);
    this.sheet.customDepthMaterial = this.clothDepth(this.sheetU, sm);
    this.sheet.rotation.set(-Math.PI / 2, 0, 0.06); this.sheet.position.set(-4.85, 0.03, 2.8); this.sheet.castShadow = true; this.sheet.receiveShadow = true; this.sheet.userData = { pick: 'fig', id: HERO };
    s.add(this.sheet);

    // three tokens you spend, lying on your slip of paper
    this.sheet.updateMatrixWorld(true);
    (['seal', 'tri', 'gem'] as const).forEach((k, i) => {
      const im = got(kp(`tok_${k}.webp`))!; const tw = 0.74, th = tw * (im.height / Math.max(1, im.width));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), this.std({ map: this.srgb(kp(`tok_${k}.webp`)), alphaTest: 0.5, roughness: 0.42, metalness: 0.1, side: THREE.DoubleSide }));
      const at = this.sheet.localToWorld(new THREE.Vector3((i - 1) * 0.82, -0.16, 0.02));
      m.rotation.set(-Math.PI / 2, 0, 0.06 + (i - 1) * 0.05); m.position.copy(at); m.castShadow = true; m.userData = { y: at.y }; s.add(m);
      this.tokens.push({ mesh: m, spent: false, flip: 0 });
    });
    // a brass coin: press it to end your turn
    this.coin = new THREE.Group();
    const brass = this.std({ color: 0xc79a45, metalness: 1, roughness: 0.34 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.17, 56), brass); disc.castShadow = true; disc.receiveShadow = true; disc.userData = { pick: 'coin', id: 'end' };
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!;
    g.strokeStyle = 'rgba(40,24,6,.75)'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke(); g.fillStyle = 'rgba(40,24,6,.85)'; g.textAlign = 'center'; g.font = 'italic 600 50px Fraunces, serif'; g.fillText('end', 128, 118); g.fillText('turn', 128, 166);
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace;
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48), new THREE.MeshStandardMaterial({ map: ct, transparent: true, metalness: 0.6, roughness: 0.5, depthWrite: false })); top.rotation.x = -Math.PI / 2; top.position.y = 0.088;
    this.coin.add(disc, top); this.coin.position.set(5.85, 0.085, 2.7); s.add(this.coin);

    // dust turning in the lantern light
    const N = 230; const dp = new Float32Array(N * 3); for (let i = 0; i < N; i++) { dp[i * 3] = (Math.random() - 0.5) * 16; dp[i * 3 + 1] = 0.4 + Math.random() * 6.5; dp[i * 3 + 2] = -5 + Math.random() * 11; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: this.glowTex(), color: 0xffc890, size: 0.11, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true })); s.add(this.dust);
    // sparks, embers, shards
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3)); pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    this.partPts = new THREE.Points(pg, new THREE.PointsMaterial({ map: this.glowTex(), size: 0.16, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true })); this.partPts.frustumCulled = false; s.add(this.partPts);
  }
  private placeTex(im: HTMLImageElement, blur: number): THREE.CanvasTexture {
    const bc = document.createElement('canvas'); bc.width = 1600; bc.height = Math.round(1600 * (im.height / Math.max(1, im.width))); const g = bc.getContext('2d')!;
    if (blur > 0) g.filter = `blur(${blur}px)`; g.drawImage(im, -8, -8, bc.width + 16, bc.height + 16);
    const t = new THREE.CanvasTexture(bc); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  /** change the look: another folder of pictures and another way of lighting them. The game underneath is untouched. */
  async setLook(name: string): Promise<void> {
    const L = LOOKS[name]; if (!L || !this.ready) return;
    KIT.dir = L.dir; KIT.print = L.print;
    await Promise.all(KITFILES.map((k) => img(kp(k))));
    if (L.print) { try { await Promise.all([(document as any).fonts.load('900 extra-condensed 60px Archivo'), (document as any).fonts.load('italic 900 extra-condensed 60px Archivo')]); } catch { /* falls back */ } }
    this.look = L; this.lookName = name; MED.uMedium.value = L.print ? 1 : 0;
    const tm = this.tableMesh.material as THREE.MeshStandardMaterial; tm.map?.dispose(); tm.normalMap?.dispose();
    const tImg = got(kp('table.jpg'))!; tm.map = this.srgb(kp('table.jpg')); tm.map.wrapS = tm.map.wrapT = THREE.ClampToEdgeWrapping; tm.normalMap = normalFrom(tImg, 1024, 2.6); tm.normalScale.set(L.tn, L.tn); tm.color.setRGB(L.table[0], L.table[1], L.table[2]); tm.needsUpdate = true;
    const bm = this.back.material as THREE.MeshBasicMaterial; bm.map?.dispose(); bm.map = this.placeTex(got(kp('place.jpg'))!, L.blur); bm.color.set(L.back); bm.needsUpdate = true;
    for (const g of this.glows) g.visible = L.glows;
    this.key.color.set(L.keyC); this.hemi.color.set(L.hemi[0]); this.hemi.groundColor.set(L.hemi[1]); this.hemi.intensity = L.hemi[2]; this.fill.color.set(L.fill[0]); this.rim.color.set(L.rim[0]); this.rim.intensity = L.rim[1]; (this.scene as any).environmentIntensity = L.env;
    this.key.shadow.radius = L.print ? 1.5 : 5;
    this.tokens.forEach((tk, i) => { const m = tk.mesh.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.map = this.srgb(kp(`tok_${['seal', 'tri', 'gem'][i]}.webp`)); m.needsUpdate = true; });
    for (const t of this.normals.values()) t.dispose(); this.normals.clear(); this.clothN?.dispose(); this.clothN = null;
    for (const c of this.cards.values()) { c.key = ''; const m = c.face.material as THREE.MeshStandardMaterial; m.normalMap = this.normalFor(c.el); m.needsUpdate = true; }
    const cn = got(kp('cloth_foe.webp')); if (cn?.width) this.clothN = normalFrom(cn, 512, 2.4);
    for (const b of this.banners.values()) { b.key = ''; const m = b.cloth.material as THREE.MeshStandardMaterial; m.normalMap = this.clothN; m.normalScale.setScalar(L.print ? 0.25 : 0.7); m.needsUpdate = true; }
    // metal: real brass under the lantern, flat yellow ink in print
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m || !('metalness' in m) || (m as any).isMeshPhysicalMaterial) return; if (m.userData.metal === undefined) m.userData.metal = m.metalness >= 0.9 && !m.map ? m.color.getHex() : false; if (m.userData.metal !== false) { m.metalness = L.print ? 0 : 1; m.color.set(L.print ? 0xffcc2e : (m.userData.metal as number)); } });
    this.sheetKey = '';
    if (this.view) this.setView(this.view, this.picked);
  }
  private gt: THREE.Texture | null = null;
  private glowTex(): THREE.Texture {
    if (this.gt) return this.gt;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    this.gt = new THREE.CanvasTexture(cv); return this.gt;
  }
  private normalFor(el: El): THREE.Texture {
    let t = this.normals.get(el); if (t) return t;
    t = normalFrom(got(kp(`card_${el}.webp`))!, 256, 1.8); t.repeat.set(PAD, PAD); t.offset.set((1 - PAD) / 2, (1 - PAD) / 2); this.normals.set(el, t); return t;
  }

  // ------------------------------------------------------------ materials that take what happens to them
  private cardMaterial(map: THREE.Texture, u: Record<string, { value: any }>, el: El): THREE.MeshStandardMaterial {
    const m = this.std({ map, normalMap: this.normalFor(el), normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.78, metalness: 0, emissive: 0xffffff, emissiveIntensity: 1, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u); medium(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CARD_COMMON).replace('#include <map_fragment>', CARD_MAP)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance = cardGlow;');
    };
    return m;
  }
  private cardDepth(u: Record<string, { value: any }>): THREE.ShaderMaterial { return new THREE.ShaderMaterial({ uniforms: u, vertexShader: UV_DEPTH_VERT, fragmentShader: CARD_DEPTH_FRAG, side: THREE.DoubleSide }); }
  private clothUniforms(asp: number, tails: boolean): Record<string, { value: any }> {
    return { uHp: { value: 1 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 40 }, uDim: { value: 0 }, uGone: { value: 0 }, uPaint: { value: 1 }, uTails: { value: tails ? 1 : 0 }, uAsp: { value: asp }, uHot: { value: 0 }, uFlash: { value: 0 },
      uMk: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uMkB: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } };
  }
  private clothMaterial(map: THREE.Texture, u: Record<string, { value: any }>, rough: number): THREE.MeshStandardMaterial {
    const m = this.std({ map, roughness: rough, metalness: 0, emissive: 0xffffff, emissiveIntensity: 1, side: THREE.DoubleSide });
    (m as any).userData.u = u;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u); medium(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHot, uFlash;\n' + CLOTH_COMMON).replace('#include <map_fragment>', CLOTH_MAP)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance = clGlow + vec3(1.0, 0.74, 0.36) * uHot * (clRim * 1.6 + 0.03) + diffuseColor.rgb * uFlash * 0.7 + vec3(1.0, 0.7, 0.4) * uFlash * 0.06;');
    };
    return m;
  }
  private clothDepth(u: Record<string, { value: any }>, m: THREE.MeshStandardMaterial): THREE.ShaderMaterial {
    const d = new THREE.ShaderMaterial({ uniforms: { ...u, map: { value: m.map } }, vertexShader: UV_DEPTH_VERT, fragmentShader: CLOTH_DEPTH_FRAG, side: THREE.DoubleSide });
    (m as any).userData.depth = d; return d;
  }
  private setMap(m: THREE.Mesh, t: THREE.Texture): void {
    const mat = m.material as THREE.MeshStandardMaterial; mat.map?.dispose(); mat.map = t; mat.needsUpdate = true;
    const d = m.customDepthMaterial as THREE.ShaderMaterial | undefined; if (d && d.uniforms.map) d.uniforms.map.value = t;
  }
  private writeMarks(u: Record<string, { value: any }>, marks: Mark[]): void {
    const A = u.uMk.value as THREE.Vector4[], B = u.uMkB.value as THREE.Vector4[];
    for (let i = 0; i < 8; i++) { const m = marks[i]; if (!m) { A[i].set(0, 0, 0, 0); continue; } A[i].set(m.x, m.y, m.r, m.t); B[i].set(m.kind, m.seed, m.rot, m.power); }
  }

  // ------------------------------------------------------------ what the game says is on the table
  setView(v: GameView, picked: string | null): void {
    if (!this.ready) return;
    this.view = v; this.picked = picked;
    const mine = v.isPlayerTurn && v.phase !== 'victory' && v.phase !== 'defeat';
    this.handUpT = mine ? 1 : 0;
    // the hand
    const hand = v.cards.filter((c) => c.tabs.includes('ready'));
    const seen = new Set<string>();
    hand.forEach((c, i) => {
      seen.add(c.id);
      const e = elementOf(c); const key = `${c.name}|${c.big}|${c.small}|${c.note}|${c.cost}|${e.el}|${e.hue}`;
      let o = this.cards.get(c.id);
      if (!o) { o = this.makeCard(c.id, e.el, i); this.cards.set(c.id, o); }
      if (o.key !== key) { o.key = key; this.setMap(o.face, cardTexture(c, e.el, e.hue)); }
      o.index = i; o.count = hand.length; o.enabled = c.enabled;
    });
    for (const [id, o] of this.cards) if (!seen.has(id) && !o.dying) { this.scene.remove(o.group); this.cards.delete(id); }
    // who may be chosen with the card in hand
    this.legal.clear();
    const pc = picked ? v.cards.find((c) => c.id === picked) : null;
    if (pc && pc.enabled && pc.needsTarget) for (const [id, t] of Object.entries(pc.targets)) if (t.legal) this.legal.add(id);
    // everyone else is a banner across the table
    const figs = Object.values(v.figures).filter((f) => !f.isHero);
    const foes = figs.filter((f) => f.side === 'hostile'), allies = figs.filter((f) => f.side === 'party');
    const gap = Math.min(2.75, 9.6 / Math.max(1, foes.length - 1));
    foes.forEach((f, i) => this.syncBanner(f, new THREE.Vector3((i - (foes.length - 1) / 2) * gap + 1.0, 0, -2.5 + Math.abs(i - (foes.length - 1) / 2) * 0.3), 1.15));
    allies.forEach((f, i) => this.syncBanner(f, new THREE.Vector3(-6.95 + i * 1.75, 0, -2.7 + i * 0.6), 0.8));
    // your slip of paper
    const h = v.hero; const sk = `${h.name}|${h.hp}|${h.maxHp}|${h.ac}|${h.states.map((s) => s.label).join(',')}|${h.concentration}|${h.pools.map((p) => p.cur).join(',')}|${h.move.walk}`;
    if (sk !== this.sheetKey) { this.sheetKey = sk; this.setMap(this.sheet, sheetTexture(h)); }
    // tokens and movement
    [h.economy.action, h.economy.bonus, h.economy.reaction].forEach((sp, i) => { this.tokens[i].spent = sp; });
    this.coinOn = v.phase === 'player';
  }
  private makeCard(id: string, el: El, index: number): CardObj {
    const u = { uEl: { value: EL[el] }, uRest: { value: 1 }, uDie: { value: 0 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 30 }, uDim: { value: 0 } };
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CW * PAD, CH * PAD), this.cardMaterial(new THREE.Texture(), u, el));
    face.customDepthMaterial = this.cardDepth(u); face.castShadow = true; face.receiveShadow = true; face.userData = { pick: 'card', id };
    // the body of the card: a slab of board behind the painted face, a hair smaller so it never shows past a burnt edge
    const slab = new THREE.Mesh(new THREE.BoxGeometry(CW * 0.9, CH * 0.9, 0.012), this.std({ color: 0x241a17, roughness: 0.9 })); slab.position.z = -0.012; slab.castShadow = false;
    const g = new THREE.Group(); g.add(slab, face);
    g.position.set(1.0 + (index - 2.5) * 1.2, -0.9, 6.6); g.rotation.x = -Math.PI / 2 + 0.62;
    this.scene.add(g);
    return { id, group: g, face, slab, u, key: '', el, enabled: true, index, count: 6, dying: false, hover: 0, part: 0, low: 0, seed: Math.random() * 10 };
  }
  private syncBanner(f: FigureView, home: THREE.Vector3, k: number): void {
    let b = this.banners.get(f.id);
    const known = f.reveal > 0; const key = `${f.short}|${known}|${f.kind}|${f.side}`;
    if (!b) {
      const sc = (SIZE[f.size] ?? 1) * k; const w = 1.66, h = 2.6; const poleH = 3.25;
      const g = new THREE.Group();
      const wood = this.std({ color: 0x2a1712, roughness: 0.7 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, poleH, 10), wood); pole.position.y = poleH / 2; pole.castShadow = true;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, w + 0.3, 8), wood); bar.rotation.z = Math.PI / 2; bar.position.set(0, poleH - 0.12, 0.05); bar.castShadow = true;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 10), this.std({ color: 0xc79a45, metalness: 1, roughness: 0.3 })); tip.position.y = poleH + 0.13;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 20), wood); base.position.y = 0.06; base.castShadow = true;
      const u = this.clothUniforms(w / h, true);
      const mat = this.clothMaterial(new THREE.Texture(), u, 0.86);
      if (!this.clothN && got(kp('cloth_foe.webp'))?.width) this.clothN = normalFrom(got(kp('cloth_foe.webp'))!, 512, 2.4);
      if (this.clothN) { mat.normalMap = this.clothN; mat.normalScale = new THREE.Vector2(0.7, 0.7); }
      const geo = new THREE.PlaneGeometry(w, h, 10, 14);
      const cloth = new THREE.Mesh(geo, mat); cloth.customDepthMaterial = this.clothDepth(u, mat); cloth.position.set(0, poleH - 0.12 - h / 2, 0.09); cloth.castShadow = true; cloth.receiveShadow = true; cloth.userData = { pick: 'fig', id: f.id };
      g.add(pole, bar, tip, base, cloth); g.scale.setScalar(sc); g.position.copy(home); g.rotation.y = (home.x > 0 ? -1 : 1) * Math.min(0.22, Math.abs(home.x) * 0.045);
      this.scene.add(g);
      b = { id: f.id, group: g, cloth, pole, bar, tip, snap: 0, u, marks: [], key: '', hp: 1, hpShown: 1, paint: known ? 1 : 0, gone: 0, dead: false, foe: f.side === 'hostile', scale: sc, home: home.clone(), swing: 0, swingV: 0, flash: 0, lean: 0, leanT: 0, hot: 0, hotT: 0, base: (geo.getAttribute('position').array as Float32Array).slice(), seed: Math.random() * 20, w, h };
      this.banners.set(f.id, b);
    }
    if (b.key !== key) { b.key = key; this.setMap(b.cloth, bannerTexture(f, known)); }
    b.hp = Math.max(0, Math.min(1, f.hpFrac)); if (known && b.paint < 1) b.paint = Math.max(b.paint, 0.001);
    if (known) (b as any).paintT = 1; else (b as any).paintT = 0;
    if (f.dead && !b.dead) { b.dead = true; }
    if (!f.dead && b.dead) { b.dead = false; b.gone = 0; }      // undo of a death
    b.leanT = f.active && !f.dead ? 1 : 0;
    b.hotT = this.legal.has(f.id) ? (this.hoverFig === f.id ? 1 : 0.55) : 0;
    b.home.copy(home);
  }

  // ------------------------------------------------------------ things the director asks for
  /** the game asks you something: the answers are cards held up in front of you */
  setOffer(items: Offer[] | null): void {
    const key = items ? items.map((i) => i.id + (i.enabled ? '' : '-')).join('|') : '';
    if (key === this.offerKey || !this.ready) return; this.offerKey = key;
    for (const o of this.offers) if (!o.dying) { o.dying = true; (o as any).fall = this.time; }
    if (!items) return;
    items.forEach((it, i) => {
      const o = this.makeCard(it.id, it.el, i); o.face.userData = { pick: 'offer', id: it.id }; o.count = items.length; o.enabled = it.enabled;
      this.setMap(o.face, cardTexture({ name: it.name, big: it.big, small: '', note: '', cost: 'free' }, it.el, 0));
      const ray = new THREE.Vector3((i - (items.length - 1) / 2) * 0.42, -1.7, 0.5).unproject(this.cam).sub(this.cam.position).normalize();
      o.group.position.copy(this.cam.position).addScaledVector(ray, 9); o.group.quaternion.copy(this.cam.quaternion); (o as any).born = this.time + i * 0.07;
      this.offers.push(o);
    });
  }
  /** you chose one: it is spent the way any card is, and the rest drop away */
  takeOffer(id: string): void { const o = this.offers.find((x) => x.id === id && !x.dying); if (!o) return; o.dying = true; (o as any).spent = this.time; this.burst(o.group.position.clone(), SPARK[o.el], 30, 2.2, 0.8); }
  /** a blow lands on a banner, or on your own slip of paper */
  strike(id: string, el: El, power: number, seq: number): void {
    const kind = MARK[el];
    const m: Mark = { kind, x: 0.28 + Math.random() * 0.44, y: id === HERO ? 0.3 + Math.random() * 0.45 : 0.36 + Math.random() * 0.32, r: (kind === 2 ? 0.24 : kind === 5 ? 0.3 : kind === 1 ? 0.15 : 0.13) * (0.75 + power * 0.5), t: 0, seed: Math.random() * 40, rot: kind === 2 ? -0.6 + Math.random() * 1.2 : Math.random() * 6.28, power: 1, seq };
    if (id === HERO) { this.sheetMarks.push(m); if (this.sheetMarks.length > 8) this.sheetMarks.shift(); this.sheetJolt = 1; this.kick = Math.max(this.kick, 0.5 + power * 0.5); this.burst(this.sheet.position.clone().add(new THREE.Vector3(0, 0.2, 0)), SPARK[el], 26, 2.6, 0.7); }
    else {
      const b = this.banners.get(id); if (!b) return;
      b.marks.push(m); if (b.marks.length > 8) b.marks.shift();
      b.swingV -= 6.5 * (0.6 + power); b.flash = 1; this.stop = Math.max(this.stop, 0.05 + power * 0.05); this.kick = Math.max(this.kick, 0.3 + power * 0.5);
      this.burst(this.clothPoint(b, m.x, m.y), SPARK[el], 34 + Math.round(power * 26), 3.4, 0.8);
    }
    this.flash = Math.max(this.flash, 0.5 + power * 0.5);
  }
  dodge(id: string): void { const b = this.banners.get(id); if (b) b.swingV += 4.2; }
  rewind(seq: number): void { for (const b of this.banners.values()) b.marks = b.marks.filter((m) => m.seq <= seq); this.sheetMarks = this.sheetMarks.filter((m) => m.seq <= seq); }
  setHold(on: boolean): void { this.holdT = on ? 1 : 0; }
  private clothPoint(b: BannerObj, u: number, v: number): THREE.Vector3 { return b.cloth.localToWorld(new THREE.Vector3((u - 0.5) * b.w, (v - 0.5) * b.h, 0.05)); }
  /** where something is on the screen, for the few words laid over the scene */
  screenOf(kind: 'fig' | 'cloth' | 'dice' | 'card' | 'offer', id: string): { x: number; y: number } | null {
    let p: THREE.Vector3 | null = null;
    if (kind === 'fig' || kind === 'cloth') { if (id === HERO) p = this.sheet.position.clone().add(new THREE.Vector3(0.2, 0.5, -0.4)); else { const b = this.banners.get(id); if (b) p = b.group.localToWorld(kind === 'cloth' ? new THREE.Vector3(0, 2.0, 0.3) : new THREE.Vector3(0, -0.1, 0.45)); } }
    else if (kind === 'dice') p = new THREE.Vector3(-0.2, 0.2, 1.0);
    else if (kind === 'offer') { const o = this.offers.find((x) => x.id === id && !(x as any).fall); if (o) p = o.group.localToWorld(new THREE.Vector3(0, -CH / 2 - 0.1, 0)); }
    else { const c = this.cards.get(id); if (c) p = c.group.position.clone(); }
    if (!p) return null; p.project(this.cam);
    return { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h };
  }
  /** the card leaves your hand, crosses the table and is destroyed by its own element. Resolves when it is spent. */
  playCard(id: string, targetId: string | null): Promise<void> {
    const c = this.cards.get(id); if (!c) return Promise.resolve();
    c.dying = true; c.slab.visible = false;
    const from = c.group.position.clone(); const fq = c.group.quaternion.clone();
    const tb = targetId && targetId !== HERO ? this.banners.get(targetId) : null;
    let nx = 0.0; if (tb) { const sp = tb.group.position.clone().project(this.cam); nx = sp.x * 0.4; }
    const ray = new THREE.Vector3(nx, 0.06, 0.5).unproject(this.cam).sub(this.cam.position).normalize();
    const to = this.cam.position.clone().addScaledVector(ray, 8.2);
    const tq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(this.cam.position, to, new THREE.Vector3(0, 1, 0))).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0.1)));
    return new Promise((res) => {
      const t0 = this.time; const D = 1.0; const s0 = c.group.scale.x; let done = false;
      (c as any).fly = () => {
        const k = Math.min(1, (this.time - t0) / D); const e = 1 - Math.pow(1 - Math.min(1, k / 0.34), 3);
        c.group.position.lerpVectors(from, to, e); c.group.position.y += Math.sin(e * Math.PI) * 0.35; c.group.quaternion.slerpQuaternions(fq, tq, e); c.group.scale.setScalar(s0 + (1.05 - s0) * e);
        const d = Math.max(0, (k - 0.24) / 0.76); c.u.uDie.value = d;
        if (d > 0.05 && d < 0.9 && Math.random() < 0.7) this.burst(c.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.3, (Math.random() - 0.5) * 1.8, 0.1)), SPARK[c.el], 2, 1.4, 0.7);
        if (k > 0.7 && !done) { done = true; res(); }
        if (k >= 1) { this.scene.remove(c.group); this.cards.delete(id); (c.face.material as THREE.Material).dispose(); }
      };
    });
  }
  /** throw dice onto the table. They land on the numbers the rules engine already rolled. */
  rollDice(specs: DieSpec[], o: { big?: boolean; quick?: boolean; onBounce?: (s: number) => void } = {}): Promise<void> {
    const n = specs.length; const sc = o.quick ? 0.46 : o.big === false ? 0.36 : n > 2 ? 0.66 : 0.8; const jobs: Promise<void>[] = [];
    specs.forEach((sp, i) => {
      const geo = this.dieGeo.get(sp.kind) ?? this.dieGeo.get('d20'); if (!geo) return;
      const tone = DIE_TONE[sp.tone ?? 'crimson'] ?? DIE_TONE.crimson;
      const body = new THREE.Mesh(geo.body, new THREE.MeshPhysicalMaterial({ color: tone.c, emissive: tone.e, emissiveIntensity: 1, roughness: 0.16, metalness: sp.tone === 'gold' ? 0.9 : 0.05, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 4.5, flatShading: true, transparent: true })); body.material.onBeforeCompile = (sh) => medium(sh);
      const nums = new THREE.Mesh(geo.nums, new THREE.MeshStandardMaterial({ color: this.look.print ? 0xffffff : 0xf6dc96, emissive: this.look.print ? 0x555555 : 0x6a4a10, emissiveIntensity: 0.9, metalness: this.look.print ? 0 : 1, roughness: 0.25, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
      body.castShadow = true; const g = new THREE.Group(); g.add(body, nums); g.scale.setScalar(sc); this.scene.add(g);
      const rest = geo.rest * sc + 0.005;
      const spread = (i - (n - 1) / 2) * (sc * 2.6);
      const to = o.quick ? new THREE.Vector3(0.3 + spread * 0.9 + (Math.random() - 0.5) * 0.5, rest, 0.7 + (Math.random() - 0.5) * 0.5) : new THREE.Vector3((o.big === false ? 4.3 : 3.25) + spread * 0.9 + (Math.random() - 0.5) * 0.2, rest, (o.big === false ? 0.2 : 1.2) + (Math.random() - 0.5) * 0.4 - Math.abs(spread) * 0.1);
      const from = o.quick ? new THREE.Vector3(to.x + (Math.random() - 0.5) * 3, 1.6 + Math.random() * 0.6, -5.2) : new THREE.Vector3(9.4 + Math.random(), 1.8 + Math.random() * 0.8, 5.6 + Math.random() * 1.5);
      const f = geo.faces.find((x) => x.value === sp.value) ?? geo.faces[0];
      const nrm = f.normal.clone(), up = f.up.clone(); const r = new THREE.Vector3().crossVectors(up, nrm).normalize(); const bb = new THREE.Vector3().crossVectors(r, nrm).normalize();
      const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, nrm, bb)).invert();
      q1.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.7));
      jobs.push(new Promise<void>((resolve) => this.dice.push({ group: g, body, nums, t: 0, d: o.quick ? 0.5 : o.big === false ? 0.62 : 0.95, delay: i * 0.07, from, to, q1, axis: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize(), spin: 13 + Math.random() * 8, done: false, kept: sp.kept !== false, resolve, bounced: [], rest, onBounce: o.onBounce, fade: 1, fadeT: 1 })));
    });
    return Promise.all(jobs).then(() => undefined);
  }
  /** the dice that did not count go dull and small */
  markDice(): void { for (const d of this.dice) if (d.done && !d.kept) { (d.body.material as THREE.MeshPhysicalMaterial).color.set(0x4a4038); (d.body.material as THREE.MeshPhysicalMaterial).emissive.set(0x000000); d.group.scale.multiplyScalar(0.8); (d.nums.material as THREE.MeshStandardMaterial).emissiveIntensity = 0; } }
  flareDice(gold: boolean): void { for (const d of this.dice) if (d.kept) { const m = d.body.material as THREE.MeshPhysicalMaterial; m.emissiveIntensity = gold ? 9 : 4; if (gold) m.emissive.set(0x8a5a08); (d as any).cool = 1; this.burst(d.group.position.clone(), gold ? 0xffd27a : 0xfff0d8, gold ? 40 : 14, 2.4, 0.8); } }
  clearDice(): void { for (const d of this.dice) if (d.done) d.fadeT = 0; }
  burst(at: THREE.Vector3, col: number, n: number, speed: number, life: number): void {
    for (let i = 0; i < n && this.parts.length < 590; i++) {
      const a = Math.random() * 6.283, up = Math.random();
      this.parts.push({ p: at.clone(), v: new THREE.Vector3(Math.cos(a) * speed * (0.3 + Math.random()), speed * (0.4 + up * 1.2), Math.sin(a) * speed * (0.3 + Math.random()) * 0.7), life: 0, max: life * (0.5 + Math.random() * 0.8), col: new THREE.Color(col), size: 1, g: 4.5 });
    }
  }

  // ------------------------------------------------------------ the pointer
  resize(w: number, h: number): void { this.w = w; this.h = h; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w / h < 1.5 ? 37 : 33; this.cam.updateProjectionMatrix(); }
  pointerMove(x: number, y: number): void { this.ptr.set((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1); this.parT.set(this.ptr.x, this.ptr.y); }
  private hit(): { pick: string; id: string } | null {
    this.ray.setFromCamera(this.ptr, this.cam);
    const list: THREE.Object3D[] = [];
    const asking = this.offers.filter((o) => !o.dying);
    if (asking.length) { for (const o of asking) list.push(o.face); for (const h of this.ray.intersectObjects(list, false)) { const ud = h.object.userData as { pick?: string; id?: string }; if (h.uv) { const cu = (h.uv.x - 0.5) * PAD + 0.5, cvv = (h.uv.y - 0.5) * PAD + 0.5; if (cu < 0 || cu > 1 || cvv < 0 || cvv > 1) continue; } if (ud.id) return { pick: 'offer', id: ud.id }; } return { pick: 'none', id: '' }; }
    for (const c of this.cards.values()) if (!c.dying) list.push(c.face);
    for (const b of this.banners.values()) if (b.gone < 0.5) list.push(b.cloth);
    list.push(this.sheet, this.coin.children[0]);
    for (const h of this.ray.intersectObjects(list, false)) {
      const ud = h.object.userData as { pick?: string; id?: string };
      if (ud.pick === 'card' && h.uv) { const cu = (h.uv.x - 0.5) * PAD + 0.5, cvv = (h.uv.y - 0.5) * PAD + 0.5; if (cu < 0 || cu > 1 || cvv < 0 || cvv > 1) continue; }
      if (ud.pick && ud.id) return { pick: ud.pick, id: ud.id };
    }
    return null;
  }
  private refreshHover(): void {
    const h = this.hit();
    const hc = h?.pick === 'card' ? h.id : null, hf = h?.pick === 'fig' ? h.id : null, co = h?.pick === 'coin', ho = h?.pick === 'offer' ? h.id : null;
    if (hc !== this.hoverCard || hf !== this.hoverFig || co !== this.hoverCoin || ho !== this.hoverOffer) {
      this.hoverCard = hc; this.hoverFig = hf; this.hoverCoin = co; this.hoverOffer = ho;
      this.hooks?.hover(ho ? 'offer' : hc ? 'card' : hf ? 'fig' : co ? 'coin' : null, ho ?? hc ?? hf ?? (co ? 'end' : null));
      this.canvas.style.cursor = ho || hc || co || (hf && this.legal.has(hf)) ? 'pointer' : 'default';
    }
  }
  click(): void {
    const h = this.hit();
    if (!h) { this.hooks?.nothing(); return; }
    if (h.pick === 'none') return;
    if (h.pick === 'offer') { const o = this.offers.find((x) => x.id === h.id && !x.dying); if (o?.enabled) this.hooks?.offer(h.id); return; }
    if (h.pick === 'card') this.hooks?.pickCard(h.id);
    else if (h.pick === 'fig') this.hooks?.target(h.id);
    else if (h.pick === 'coin') { if (this.coinOn) { this.coinPress = 1; this.hooks?.endTurn(); } }
  }

  // ------------------------------------------------------------ every frame
  private frame(dt: number): void {
    // a blow that lands holds the picture still for a moment
    if (this.stop > 0) { this.stop -= dt; dt *= 0.04; }
    this.time += dt; const t = this.time;
    this.hold = damp(this.hold, this.holdT, 7, dt);
    const slow = 1 - this.hold * 0.8;
    // the lantern never burns evenly, so every shadow on the table is alive
    const fl = 0.9 + 0.1 * Math.sin(t * 9.3) * Math.sin(t * 3.7 + 1.3) + 0.05 * Math.sin(t * 23.0) * Math.sin(t * 1.9);
    this.flash = damp(this.flash, 0, 9, dt);
    this.key.intensity = this.look.key * (KEY / 760) * fl * (1 - this.hold * 0.55) * (1 + this.flash * 0.45);
    this.key.position.set(-5.0 + Math.sin(t * 0.9) * 0.34 + Math.sin(t * 2.3) * 0.08, 10.0 + Math.sin(t * 1.7) * 0.08, -2.5 + Math.cos(t * 0.7) * 0.3);
    this.fill.intensity = this.look.fill[1] + this.hold * 0.5;
    // the camera: a slow breath, a lean toward the pointer, a kick when something lands
    this.par.lerp(this.parT, 1 - Math.exp(-3 * dt));
    this.kick = damp(this.kick, 0, 8, dt);
    const kx = (Math.random() - 0.5) * this.kick * 0.16, ky = (Math.random() - 0.5) * this.kick * 0.16;
    this.cam.position.set(this.camBase.x + this.par.x * 0.26 + Math.sin(t * 0.23) * 0.07 + kx, this.camBase.y + this.par.y * 0.16 + Math.sin(t * 0.31) * 0.04 + ky, this.camBase.z - this.kick * 0.22);
    this.cam.lookAt(this.camLook.x + this.par.x * 0.12, this.camLook.y, this.camLook.z);
    // the painted room sits far back, square to the eye, and moves a little against the table
    const dir = new THREE.Vector3(); this.cam.getWorldDirection(dir);
    const up = new THREE.Vector3().copy(this.cam.up).applyQuaternion(this.cam.quaternion);
    const right = new THREE.Vector3().crossVectors(dir, up);
    this.back.position.copy(this.cam.position).addScaledVector(dir, 34).addScaledVector(up, 3.94).addScaledVector(right, -this.par.x * 0.7);
    this.back.quaternion.copy(this.cam.quaternion);
    for (const g of this.glows) { const ud = g.userData as { x: number; y: number; ph: number }; g.position.copy(this.back.position).addScaledVector(right, ud.x * this.backW).addScaledVector(up, -ud.y * this.backH).addScaledVector(dir, -0.5); (g.material as THREE.SpriteMaterial).opacity = (0.34 + 0.14 * Math.sin(t * 7.1 + ud.ph) * Math.sin(t * 2.9 + ud.ph * 2)) * (1 - this.hold * 0.5); }

    this.near.position.copy(this.cam.position).addScaledVector(up, -1.2); this.near.intensity = this.look.print ? 150 : 70;
    this.refreshHover();
    this.handUp = damp(this.handUp, this.offers.some((o) => !o.dying) ? 0 : this.handUpT, 6, dt);
    // the hand: propped at the near edge. A card under the pointer stands up; the one you hold comes to you.
    const pickedOn = !!this.picked;
    for (const c of this.cards.values()) {
      c.u.uTime.value = t;
      if (c.dying) { (c as any).fly?.(); continue; }
      const isHover = this.hoverCard === c.id && !pickedOn, isPicked = this.picked === c.id;
      c.hover = damp(c.hover, isHover ? 1 : 0, 14, dt);
      const n = c.count, step = Math.min(1.2, 7.2 / Math.max(1, n - 1)), mid = (n - 1) / 2, k = c.index - mid;
      // neighbours to the right slide aside so the card under the pointer shows whole
      const hi = this.hoverCard && !pickedOn ? this.cards.get(this.hoverCard) : null;
      c.part = damp(c.part, hi && !hi.dying && c.index > hi.index ? 1 : 0, 12, dt);
      const tilt = 0.62 + c.hover * 0.26;
      const pos = new THREE.Vector3(1.0 + k * step + c.part * 0.36, 0.72 + c.hover * 0.5 - k * k * 0.014 + Math.sin(t * 0.9 + c.seed) * 0.012, 4.15 + k * k * 0.02 - c.hover * 0.2);
      const lift = c.index * 0.018 + c.hover * 0.3; pos.y += Math.cos(tilt) * lift; pos.z += Math.sin(tilt) * lift;
      const eul = new THREE.Euler(-Math.PI / 2 + tilt, 0, -k * 0.045 * (1 - c.hover) + Math.sin(t * 0.7 + c.seed * 2) * 0.004, 'YXZ');
      let sc = 1 + c.hover * 0.1;
      const q = new THREE.Quaternion().setFromEuler(eul);
      if (isPicked) {
        const far = new THREE.Vector3(-0.6, -0.03, 0.5).unproject(this.cam).sub(this.cam.position).normalize();
        pos.copy(this.cam.position).addScaledVector(far, 6.6); sc = 0.88;
        q.setFromRotationMatrix(new THREE.Matrix4().lookAt(this.cam.position, pos, new THREE.Vector3(0, 1, 0))).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.035 + Math.sin(t * 1.1) * 0.01)));
      }
      // while you hold one card the rest drop back; when it is not your turn the whole hand sinks below the edge
      c.low = damp(c.low, pickedOn && !isPicked ? 1 : 0, 9, dt);
      pos.y -= (1 - this.handUp) * 2.3 + c.low * 0.42; pos.z += (1 - this.handUp) * 1.6 + c.low * 0.85;
      const kk = isPicked ? 9 : 13;
      c.group.position.lerp(pos, 1 - Math.exp(-kk * dt)); c.group.quaternion.slerp(q, 1 - Math.exp(-kk * dt)); c.group.scale.setScalar(damp(c.group.scale.x, sc, kk, dt));
      c.u.uDim.value = damp(c.u.uDim.value, c.enabled ? (pickedOn && !isPicked ? 0.35 : 0) : 0.85, 8, dt);
      c.u.uRest.value = 1;
    }
    // cards held up to you as answers
    for (let i = this.offers.length - 1; i >= 0; i--) {
      const o = this.offers[i]; o.u.uTime.value = t;
      const sp = (o as any).spent as number | undefined, fall = (o as any).fall as number | undefined;
      if (sp != null) { const k = (t - sp) / 0.75; o.u.uDie.value = Math.min(1, k); o.group.scale.setScalar(1.08 + k * 0.1); if (k >= 1) { this.scene.remove(o.group); this.offers.splice(i, 1); } continue; }
      if (fall != null) { const k = t - fall; o.group.position.y -= dt * (2 + k * 26); o.group.rotateZ(dt * (o.index % 2 ? 1.6 : -1.6)); o.u.uDim.value = Math.min(0.9, k * 3); if (k > 0.7) { this.scene.remove(o.group); this.offers.splice(i, 1); } continue; }
      const up = Math.max(0, Math.min(1, (t - ((o as any).born as number)) / 0.01)) > 0 ? 1 : 0;
      o.hover = damp(o.hover, this.hoverOffer === o.id && o.enabled ? 1 : 0, 14, dt);
      const ray = new THREE.Vector3((o.index - (o.count - 1) / 2) * Math.min(0.44, 1.5 / o.count), up ? 0.06 + o.hover * 0.03 : -1.7, 0.5).unproject(this.cam).sub(this.cam.position).normalize();
      const pos = this.cam.position.clone().addScaledVector(ray, 9.6 - o.hover * 0.7);
      const q = this.cam.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (o.index - (o.count - 1) / 2) * -0.07, (o.index - (o.count - 1) / 2) * -0.025 + Math.sin(t * 1.1 + o.seed) * 0.012)));
      o.group.position.lerp(pos, 1 - Math.exp(-10 * dt)); o.group.quaternion.slerp(q, 1 - Math.exp(-10 * dt)); o.group.scale.setScalar(damp(o.group.scale.x, 1, 10, dt));
      o.u.uDim.value = damp(o.u.uDim.value, o.enabled ? 0 : 0.8, 8, dt);
    }
    // banners: cloth that hangs, sways, takes blows and is torn down as its owner is worn down
    for (const b of this.banners.values()) {
      b.u.uTime.value = t;
      for (const m of b.marks) m.t += dt;
      this.writeMarks(b.u, b.marks);
      b.hpShown = damp(b.hpShown, b.dead ? 0 : b.hp, 3.5, dt); b.u.uHp.value = b.hpShown;
      b.paint = damp(b.paint, (b as any).paintT ?? 1, 2.2, dt); b.u.uPaint.value = b.paint;
      if (b.dead) b.gone = Math.min(1, b.gone + dt / 1.1); b.u.uGone.value = b.gone;
      b.flash = damp(b.flash, 0, 14, dt); b.u.uFlash.value = b.flash;
      b.hot = damp(b.hot, b.hotT, 9, dt); b.u.uHot.value = b.hot * (0.75 + 0.25 * Math.sin(t * 5));
      b.u.uDim.value = damp(b.u.uDim.value, this.legal.size && !this.legal.has(b.id) ? 0.5 : this.hold * 0.4, 8, dt);
      // a spring: blows knock it back, and it swings home
      b.swingV += (-b.swing * 38 - b.swingV * 3.4) * dt; b.swing += b.swingV * dt;
      b.lean = damp(b.lean, b.leanT, 6, dt);
      const pos = b.cloth.geometry.getAttribute('position') as THREE.BufferAttribute; const arr = pos.array as Float32Array;
      for (let i = 0; i < pos.count; i++) {
        const bx = b.base[i * 3], by = b.base[i * 3 + 1]; const hang = (b.h / 2 - by) / b.h;       // 0 at the bar, 1 at the hem
        const wv = Math.sin(t * 1.5 * slow + by * 2.3 + b.seed) * 0.085 + Math.sin(t * 2.7 * slow + bx * 3.1 + b.seed * 2) * 0.036 + Math.sin(t * 0.45 + b.seed * 3) * 0.05;
        arr[i * 3 + 2] = (wv + b.swing * 0.34) * hang * hang * 1.5 + hang * 0.05;
        arr[i * 3] = bx + Math.sin(t * 1.1 * slow + by * 1.7 + b.seed) * 0.014 * hang;
      }
      pos.needsUpdate = true; b.cloth.geometry.computeVertexNormals();
      const sc = b.scale * (1 + b.lean * 0.06 + b.hot * 0.03 * (this.hoverFig === b.id ? 1.6 : 0.4));
      b.group.scale.setScalar(damp(b.group.scale.x, sc, 8, dt));
      b.group.position.set(b.home.x, b.home.y, b.home.z + b.lean * 0.55);
      b.group.rotation.x = damp(b.group.rotation.x, b.lean * 0.10 + (b.dead ? b.gone * 0.0 : 0), 6, dt);
      b.snap = damp(b.snap, b.dead && b.gone >= 0.75 ? 1 : 0, 7, dt);
      const ps = 1 - b.snap * 0.9; b.pole.scale.y = ps; b.pole.position.y = 3.25 / 2 * ps; b.bar.visible = b.tip.visible = b.snap < 0.5; b.bar.position.y = (3.25 - 0.12) * ps; b.tip.position.y = (3.25 + 0.13) * ps;
    }
    // your slip of paper
    this.sheetU.uTime.value = t; for (const m of this.sheetMarks) m.t += dt; this.writeMarks(this.sheetU, this.sheetMarks);
    this.sheetJolt = damp(this.sheetJolt, 0, 7, dt);
    this.sheet.position.y = 0.03 + this.sheetJolt * 0.16 * Math.abs(Math.sin(t * 30)); this.sheet.rotation.z = 0.07 + this.sheetJolt * 0.05 * Math.sin(t * 40);
    this.sheetU.uHot.value = damp(this.sheetU.uHot.value, this.legal.has(HERO) ? 0.8 : 0, 8, dt);
    // tokens turn over when spent
    for (const tk of this.tokens) { tk.flip = damp(tk.flip, tk.spent ? 1 : 0, 7, dt); tk.mesh.rotation.x = -Math.PI / 2 + tk.flip * Math.PI; tk.mesh.position.y = (tk.mesh.userData.y as number) + Math.sin(tk.flip * Math.PI) * 0.4 + this.sheetJolt * 0.16 * Math.abs(Math.sin(t * 30)); (tk.mesh.material as THREE.MeshStandardMaterial).color.setScalar(1 - tk.flip * 0.72); }
    // the coin
    this.coinPress = damp(this.coinPress, 0, 6, dt); this.coinGlow = damp(this.coinGlow, this.coinOn ? (this.hoverCoin ? 1 : this.view?.hero.economy.action ? 0.6 : 0.12) : 0, 6, dt);
    this.coin.position.y = 0.085 - this.coinPress * 0.07 + (this.hoverCoin && this.coinOn ? 0.03 : 0);
    const cm = (this.coin.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial; cm.emissive.setRGB(0.5, 0.32, 0.08); cm.emissiveIntensity = this.coinGlow * (0.7 + 0.3 * Math.sin(t * 3.4)) * (this.coinOn ? 1 : 0);
    cm.color.set(this.coinOn ? 0xc79a45 : 0x6a5a40);

    // dice
    for (let i = this.dice.length - 1; i >= 0; i--) {
      const d = this.dice[i];
      if (!d.done) {
        d.t += dt; const k = Math.max(0, Math.min(1, (d.t - d.delay) / d.d)); const e = 1 - Math.pow(1 - k, 2.3);
        const hgt = Math.abs(Math.sin(e * Math.PI * 3.2)) * Math.pow(1 - e, 1.5);
        d.group.position.lerpVectors(d.from, d.to, e); d.group.position.y = d.to.y + hgt * 1.5 + (1 - e) * (d.from.y - d.to.y) * 0.35;
        const phase = Math.floor(e * 3.2); if (phase > 0 && !d.bounced.includes(phase)) { d.bounced.push(phase); d.onBounce?.(Math.pow(1 - e, 0.8)); }
        const remain = Math.pow(1 - e, 1.5);
        d.group.quaternion.copy(d.q1).premultiply(new THREE.Quaternion().setFromAxisAngle(d.axis, d.spin * remain));
        d.group.visible = k > 0;
        if (k >= 1) { d.done = true; d.group.quaternion.copy(d.q1); d.group.position.copy(d.to); d.resolve(); }
      } else {
        const m = d.body.material as THREE.MeshPhysicalMaterial;
        if ((d as any).cool) m.emissiveIntensity = damp(m.emissiveIntensity, 1.6, 2.5, dt);
        d.fade = damp(d.fade, d.fadeT, 9, dt);
        if (d.fadeT === 0) { m.opacity = d.fade; (d.nums.material as THREE.MeshStandardMaterial).opacity = d.fade; d.group.position.y += dt * 0.7; if (d.fade < 0.03) { this.scene.remove(d.group); m.dispose(); (d.nums.material as THREE.Material).dispose(); this.dice.splice(i, 1); } }
      }
    }
    // dust and sparks
    const dp = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute; const da = dp.array as Float32Array;
    for (let i = 0; i < dp.count; i++) { da[i * 3] += Math.sin(t * 0.3 + i) * 0.0016 * slow; da[i * 3 + 1] += (0.0022 + (i % 5) * 0.0005) * slow; if (da[i * 3 + 1] > 7) da[i * 3 + 1] = 0.3; }
    dp.needsUpdate = true;
    const pp = this.partPts.geometry.getAttribute('position') as THREE.BufferAttribute, pc = this.partPts.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]; p.life += dt; if (p.life > p.max) { this.parts.splice(i, 1); continue; } p.v.y -= p.g * dt; p.v.multiplyScalar(1 - 1.2 * dt); p.p.addScaledVector(p.v, dt); if (p.p.y < 0.02) { p.p.y = 0.02; p.v.y *= -0.3; p.v.x *= 0.6; p.v.z *= 0.6; } }
    for (let i = 0; i < 600; i++) { const p = this.parts[i]; if (p) { const a = 1 - p.life / p.max; pp.setXYZ(i, p.p.x, p.p.y, p.p.z); pc.setXYZ(i, p.col.r * a, p.col.g * a, p.col.b * a); } else { pp.setXYZ(i, 0, -50, 0); pc.setXYZ(i, 0, 0, 0); } }
    pp.needsUpdate = true; pc.needsUpdate = true;

    this.renderer.render(this.scene, this.cam);
  }
  dispose(): void { this.on = false; this.renderer.dispose(); }
}
