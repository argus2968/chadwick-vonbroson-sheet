// A place is a folder: a small settings file, painted layers from far to near, a real pen drawing of each layer,
// and something for the air. Nothing here knows which place it is loading. A place is loaded when you are about
// to see it and freed when you have left it: at most two are ever held at once.
import * as THREE from 'three';
import type { Vibe } from '../contract';
import { makeField, fieldTexture } from './field';
import { LAYER_VERT, LAYER_FRAG } from './layerShader';
import { PLAIN_VERT, TITLE_FRAG } from './titleShader';

export interface LayerDef { id: string; paint: string; drawn?: string; depth: number; drift?: number; lights?: [number, number, number][]; shadows?: boolean; sway?: { amp: number; pivot: [number, number]; hang?: boolean }; shift?: [number, number] }
/** where the things in the air come from: a colour found on a layer, the lights of a layer, or a box of the picture */
export type EmitDef =
  | { from: 'tint'; layer: string; tint: [number, number, number]; tol: number }
  | { from: 'lights'; layer: string }
  | { from: 'box'; box: [number, number, number, number] };
export interface AirDef { sheet: string; cols: number; rows: number; light?: boolean; wind: [number, number]; fall?: number; idle: number; size: [number, number]; burst?: boolean; emit?: EmitDef[] }
/** a line across the picture where people can stand (x and y from the top left, 0 to 1), and how big they are there */
export interface StandDef { line: [number, number, number, number]; scale: number; label?: string }
/** what the creature cards of this place are painted on: a piece of one of its own layers (a box from the top left, 0 to 1,
 *  two wide for three high in pixels), or a ground picture from the kit. Left out, it is the middle of the farthest layer. */
export interface CardGroundDef { layer?: string; kit?: string; box?: [number, number, number, number]; soft?: number; dim?: number; line?: number; rim?: [number, number, number] }
export interface PlaceDef { v: 2; id: string; title: string; line: string; aspect: number; edge?: { kind: 'bloom' | 'burn' }; titleAt?: [number, number, number]; vibes?: Vibe[]; air: AirDef; layers: LayerDef[]; stands: Record<string, StandDef>; cardGround?: CardGroundDef }
/** a ground, ready for a card to be painted on */
export interface Ground { paint: THREE.Texture; drawn: THREE.Texture; paperL: number; box: THREE.Vector4; soft: number; dim: number; line: number; rim: THREE.Color }

export type Uniforms = Record<string, { value: any }>;
export interface LayerRt { def: LayerDef; mesh: THREE.Mesh; u: Uniforms }
export interface PlaceRt { def: PlaceDef; group: THREE.Group; layers: LayerRt[]; emit: [number, number][]; sheet: THREE.Texture; soft: THREE.Texture; title: THREE.Mesh; titleU: Uniforms; field: Float32Array; fieldTex: THREE.Texture; ground: Ground; owned: { dispose(): void }[] }

export function loadImage(src: string): Promise<HTMLImageElement> { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing picture ' + src)); i.src = src; }); }

/** sparks and embers, drawn here: no picture is needed for a thing that is only light */
function emberSheet(cols: number, rows: number): HTMLCanvasElement {
  const C = 128; const cv = document.createElement('canvas'); cv.width = C*cols; cv.height = C*rows; const g = cv.getContext('2d')!;
  for (let i = 0; i < cols*rows; i++) {
    const cx = (i % cols)*C + C/2, cy = Math.floor(i/cols)*C + C/2; const r = 12 + (i*37 % 30), sx = 1 + (i % 3)*0.7;
    g.save(); g.translate(cx, cy); g.rotate(i*1.7); g.scale(sx, 1);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,246,214,1)'); gr.addColorStop(0.22, 'rgba(255,196,96,.95)'); gr.addColorStop(0.55, 'rgba(240,110,30,.45)'); gr.addColorStop(1, 'rgba(200,60,10,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
  }
  return cv;
}
const BUILT_IN: Record<string, (c: number, r: number) => HTMLCanvasElement> = { '@embers': emberSheet };

/** how light the bare paper of a pen drawing is, so its lines can be lifted off it */
export function paperLightness(im: CanvasImageSource): number {
  const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, 64, 36);
  const d = g.getImageData(0, 0, 64, 36).data; const ls: number[] = [];
  for (let k = 0; k < 64*36; k++) ls.push((d[k*4]*0.299 + d[k*4 + 1]*0.587 + d[k*4 + 2]*0.114)/255);
  ls.sort((x, y) => x - y); return ls[Math.floor(ls.length*0.8)];
}

/** @param assetBase where pictures are served from, ending in a slash */
export async function loadPlace(assetBase: string, id: string): Promise<PlaceRt> {
  const base = `${assetBase}places/${id}`;
  const res = await fetch(`${base}/place.json`); if (!res.ok) throw new Error(`no such place: ${id}`);
  const def: PlaceDef = await res.json();
  const owned: { dispose(): void }[] = [];
  const tex = (im: HTMLImageElement | HTMLCanvasElement, mips = true): THREE.Texture => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; owned.push(t); return t; };
  const cg = def.cardGround ?? {};
  const [imgs, drawn, sheetIm, kitGround] = await Promise.all([
    Promise.all(def.layers.map((l) => loadImage(`${base}/${l.paint}`))),
    Promise.all(def.layers.map((l) => (l.drawn ? loadImage(`${base}/${l.drawn}`) : Promise.resolve(null)))),
    BUILT_IN[def.air.sheet] ? Promise.resolve(BUILT_IN[def.air.sheet](def.air.cols, def.air.rows)) : loadImage(`${base}/${def.air.sheet}`),
    cg.kit ? Promise.all([loadImage(`${assetBase}kit/grounds/${cg.kit}.webp`), loadImage(`${assetBase}kit/grounds/${cg.kit}_ink.webp`)]) : Promise.resolve(null),
  ]);
  const softC = document.createElement('canvas'); softC.width = sheetIm.width; softC.height = sheetIm.height; const sg = softC.getContext('2d')!; sg.filter = 'blur(9px)'; sg.drawImage(sheetIm, 0, 0);
  const group = new THREE.Group(); group.visible = false;
  const field = makeField({ id: def.id, aspect: def.aspect, burst: !!def.air.burst, lights: def.layers.flatMap((l) => l.lights ?? []) });
  const fieldTex = fieldTexture(field); owned.push(fieldTex);
  const blank = document.createElement('canvas'); blank.width = blank.height = 2; const bg = blank.getContext('2d')!; bg.fillStyle = '#ede1c5'; bg.fillRect(0, 0, 2, 2);
  const rt: PlaceRt = { def, group, layers: [], emit: [], sheet: tex(sheetIm), soft: tex(softC), title: null as unknown as THREE.Mesh, titleU: {}, field, fieldTex, ground: null as unknown as Ground, owned };
  const A = def.aspect; const burn = def.edge?.kind === 'burn' ? 1 : 0;
  def.layers.forEach((ld, i) => {
    const im = imgs[i], dr = drawn[i]; if (!dr) console.warn(`place ${def.id}: layer ${ld.id} has no pen drawing, so it will show as bare paper until the paint arrives`);
    const lights = Array.from({ length: 8 }, (_, k) => new THREE.Vector3(...(ld.lights?.[k] ?? [0, 0, 0])));
    const u: Uniforms = { uPaint: { value: tex(im) }, uDrawn: { value: tex(dr ?? blank, !!dr) }, uPaperL: { value: dr ? paperLightness(dr) : 0.86 }, uField: { value: fieldTex }, uS: { value: 0 }, uR: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uLights: { value: lights },
      uTime: { value: 0 }, uHush: { value: 0 }, uShadows: { value: ld.shadows ? 1 : 0 }, uDrift: { value: 0 }, uAsp: { value: A }, uGust: { value: 0 }, uGone: { value: 0 }, uGrade: { value: new THREE.Vector4(1, 1, 1, 1) },
      uWind: { value: 1 }, uEdgeKind: { value: burn }, uSwayAmp: { value: ld.sway?.amp ?? 0 }, uHang: { value: ld.sway?.hang ? 1 : 0 }, uPivot: { value: new THREE.Vector2(...(ld.sway?.pivot ?? [0.5, 0.5])) } };
    const s = 1.07 + ld.depth*0.03;
    const geo = new THREE.PlaneGeometry(2*A*s, 2*s, ld.sway ? 48 : 1, ld.sway ? 27 : 1); const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: LAYER_VERT, fragmentShader: LAYER_FRAG, transparent: true, depthTest: false, depthWrite: false }); owned.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = Math.round(ld.depth*100) + 1; group.add(mesh); rt.layers.push({ def: ld, mesh, u });
  });
  // what this place's creature cards are painted on: a piece of the place itself, unless it names a ground from the kit
  const rim = new THREE.Color(...(cg.rim ?? (burn ? [1.0, 0.52, 0.22] : [1.0, 0.93, 0.74])));
  if (kitGround) rt.ground = { paint: tex(kitGround[0]), drawn: tex(kitGround[1]), paperL: paperLightness(kitGround[1]), box: new THREE.Vector4(0, 0, 1, 1), soft: cg.soft ?? 0, dim: cg.dim ?? 0.8, line: cg.line ?? 0.7, rim };
  else {
    const li = Math.max(0, def.layers.findIndex((l) => l.id === cg.layer)); const L = rt.layers[li], im = imgs[li];
    const h = 0.5, w = h*im.height/im.width*(2/3); const b = cg.box ?? [0.5 - w/2, 0.25, w, h];
    rt.ground = { paint: L.u.uPaint.value, drawn: L.u.uDrawn.value, paperL: L.u.uPaperL.value, box: new THREE.Vector4(b[0], 1 - b[1] - b[3], b[2], b[3]), soft: cg.soft ?? 1.6, dim: cg.dim ?? 0.62, line: cg.line ?? 0.55, rim };
    // a ground must be solid: a box that reaches into a see-through part of its layer is a mistake in the place's settings
    const c = document.createElement('canvas'); c.width = 8; c.height = 12; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, b[0]*im.width, b[1]*im.height, b[2]*im.width, b[3]*im.height, 0, 0, 8, 12);
    const d = g.getImageData(0, 0, 8, 12).data; let low = 255; for (let k = 3; k < d.length; k += 4) low = Math.min(low, d[k]);
    if (low < 250) console.warn(`place ${def.id}: cardGround box reaches a see-through part of layer ${def.layers[li].id}`);
    if (Math.abs((b[2]*im.width)/(b[3]*im.height) - 2/3) > 0.03) console.warn(`place ${def.id}: cardGround box is not two wide for three high`);
  }
  // where the air picks things up, read from the place's own settings
  const toScene = (ld: LayerDef, x: number, y: number): [number, number] => { const s = 1.07 + ld.depth*0.03; return [(x - 0.5)*2*A*s + (ld.shift?.[0] ?? 0), (0.5 - y)*2*s + (ld.shift?.[1] ?? 0)]; };
  for (const e of def.air.emit ?? []) {
    if (e.from === 'box') { for (let k = 0; k < 200; k++) rt.emit.push([(e.box[0] + Math.random()*e.box[2] - 0.5)*2*A*1.08, (0.5 - e.box[1] - Math.random()*e.box[3])*2*1.08]); continue; }
    const li = def.layers.findIndex((l) => l.id === e.layer); if (li < 0) continue; const ld = def.layers[li];
    if (e.from === 'lights') { for (const L of ld.lights ?? []) for (let k = 0; k < 40; k++) rt.emit.push(toScene(ld, L[0] + (Math.random() - 0.5)*L[2]*0.25/A, 1 - L[1] - (Math.random() - 0.5)*L[2]*0.2)); continue; }
    const im = imgs[li]; const cw = 256, ch = Math.round(256*im.height/im.width); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, cw, ch); const d = g.getImageData(0, 0, cw, ch).data;
    for (let k = 0, got = 0; k < 9000 && got < 500; k++) { const x = Math.floor(Math.random()*cw), y = Math.floor(Math.random()*ch), o = (y*cw + x)*4; if (d[o + 3] > 140 && Math.hypot(d[o] - e.tint[0], d[o + 1] - e.tint[1], d[o + 2] - e.tint[2]) < e.tol) { rt.emit.push(toScene(ld, x/cw, y/ch)); got++; } }
  }
  // the name of the place, standing inside the picture: behind whatever is near, in front of whatever is far
  const tc = document.createElement('canvas'); tc.width = 2048; tc.height = 520; const tg = tc.getContext('2d')!; tg.textBaseline = 'alphabetic'; tg.textAlign = 'center';
  try { (tg as unknown as { letterSpacing: string }).letterSpacing = '-10px'; } catch { /* older browsers */ }
  let fs = 400; const font = () => `900 ${fs}px Archivo, 'Arial Black', sans-serif`; tg.font = font(); while (tg.measureText(def.title).width > 1960 && fs > 80) { fs -= 10; tg.font = font(); }
  tg.fillStyle = '#ff0000'; tg.fillText(def.title, 1024, 400); tg.globalCompositeOperation = 'lighter'; tg.strokeStyle = '#00ff00'; tg.lineWidth = 7; tg.lineJoin = 'round'; tg.strokeText(def.title, 1024, 400);
  const ta = def.titleAt ?? [0, 0.1, 3.0];
  rt.titleU = { uTex: { value: tex(tc) }, uField: { value: fieldTex }, uEdgeKind: { value: burn }, uS: { value: 0 }, uR: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uOpacity: { value: 0 } };
  const tgeo = new THREE.PlaneGeometry(ta[2], ta[2]*520/2048), tmat = new THREE.ShaderMaterial({ uniforms: rt.titleU, vertexShader: PLAIN_VERT, fragmentShader: TITLE_FRAG, transparent: true, depthTest: false, depthWrite: false }); owned.push(tgeo, tmat);
  rt.title = new THREE.Mesh(tgeo, tmat); rt.title.renderOrder = def.layers.length > 1 ? Math.round(def.layers[0].depth*100) + 3 : 60; group.add(rt.title);
  return rt;
}

/** give back everything a place took: every picture, every mesh, the name canvas, the field */
export function unloadPlace(rt: PlaceRt): void {
  rt.group.removeFromParent();
  for (const o of rt.owned) o.dispose();
  for (const t of rt.owned) { const im = (t as THREE.Texture).image as HTMLCanvasElement | undefined; if (im && 'width' in im && im instanceof HTMLCanvasElement) { im.width = im.height = 0; } }
  rt.owned.length = 0; rt.layers.length = 0; rt.emit.length = 0;
}
