// The kit: the fixed set of pictures every card in the game is made from. One pair of pictures (a painting and its pen
// drawing) per KIND of creature and per FACE of card. No creature, spell or item ever has a picture of its own, so a
// thousand creatures cost what their kinds cost. The kit says what it holds in assets/kit/index.json; a picture is
// fetched the first time something needs it, and given back when nothing in the scene uses it any more.
import * as THREE from 'three';
import type { CreatureType, Face, Side } from '../contract';
import { loadImage, paperLightness, type Ground, type Uniforms } from '../painting/place';
import { CARD_VERT, CARD_FRAG } from './cardShader';

export const TW = 512, TH = 768;
export interface Pic { paint: THREE.Texture; drawn: THREE.Texture; paperL: number }
/** a cut-out picture of a kind of creature, and where it sits on a card: the middle of it (x, y from the bottom left) and its size */
export interface Subject extends Pic { fit: [number, number, number] }
interface KitIndex { v: 1; subjects: Record<string, { fit?: [number, number, number] }>; faces: string[]; tokens: Record<string, string> }

/** a face the kit does not hold yet borrows the nearest one that it does */
const FACE_NEAR: Partial<Record<Face, Face>> = { poison: 'acid', necrotic: 'plain', radiant: 'fire', force: 'thunder', healing: 'ward' };

let blankTex: THREE.DataTexture | null = null, paperTex: THREE.DataTexture | null = null;
const px = (r: number, g: number, b: number, a: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; };
export const blank = (): THREE.DataTexture => (blankTex ??= px(0, 0, 0, 0));
/** bare paper: what a card is painted on before its place is there */
export function noGround(): Ground { paperTex ??= px(238, 227, 200, 255); return { paint: paperTex, drawn: paperTex, paperL: 0.88, box: new THREE.Vector4(0, 0, 1, 1), soft: 0, dim: 1, line: 0, rim: new THREE.Color(0, 0, 0) }; }
/** a card in your hand is all one picture: its face is its ground */
export function faceGround(p: Pic): Ground { return { paint: p.paint, drawn: p.drawn, paperL: p.paperL, box: new THREE.Vector4(0, 0, 1, 1), soft: 0, dim: 1, line: 1, rim: new THREE.Color(0, 0, 0) }; }

export class Kit {
  index: KitIndex = { v: 1, subjects: {}, faces: [], tokens: {} };
  /** called when a picture something asked for has arrived */
  onReady: (() => void) | null = null;
  private subjects = new Map<string, Subject | null>(); private faces = new Map<string, Pic | null>(); private toks = new Map<string, HTMLImageElement>(); private told = new Set<string>();
  private base: string;
  /** @param base where pictures are served from, ending in a slash */
  constructor(base: string) { this.base = base; }

  async load(): Promise<void> {
    this.index = await (await fetch(`${this.base}kit/index.json`)).json();
    await Promise.all(Object.entries(this.index.tokens).map(async ([cost, file]) => { try { this.toks.set(cost, await loadImage(`${this.base}kit/tokens/${file}.webp`)); } catch { /* a card without its token still plays */ } }));
  }
  private tex(im: HTMLImageElement, cutOut = false): THREE.Texture {
    const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.premultiplyAlpha = cutOut;       // a cut-out is stored with its colour already multiplied by how solid it is, so its soft edges and small copies stay clean
    t.needsUpdate = true; return t;
  }
  private async pair(path: string, cutOut: boolean): Promise<Pic> {
    const [paint, drawn] = await Promise.all([loadImage(`${path}.webp`), loadImage(`${path}_ink.webp`)]);
    return { paint: this.tex(paint, cutOut), drawn: this.tex(drawn), paperL: paperLightness(drawn) };
  }
  private say(what: string): void { if (!this.told.has(what)) { this.told.add(what); console.info(`kit: ${what}`); } }

  /** which subject picture a creature gets: its own kind's if the kit has one, else its creature type's, else the plainest there is */
  subjectName(kind: string, type: CreatureType, side: Side): string {
    const has = (k: string) => k in this.index.subjects;
    if (side === 'party' && has('party')) return 'party';
    if (has(kind)) return kind; if (has(type)) return type;
    this.say(`no picture yet for creature kind "${kind}" (${type}); it borrows "humanoid"`); return 'humanoid';
  }
  faceName(face: Face): string {
    if (this.index.faces.includes(face)) return face; const near = FACE_NEAR[face] ?? 'plain';
    this.say(`no card face yet for "${face}"; it borrows "${near}"`); return this.index.faces.includes(near) ? near : 'plain';
  }
  /** a subject's pictures, or null while they are on their way (onReady is called when they land) */
  subject(name: string): Subject | null {
    const got = this.subjects.get(name); if (got !== undefined) return got;
    this.subjects.set(name, null);
    this.pair(`${this.base}kit/subjects/${name}`, true).then((p) => { this.subjects.set(name, { ...p, fit: this.index.subjects[name]?.fit ?? [0.5, 0.5, 1] }); this.onReady?.(); }).catch((e) => console.warn(`kit: ${String(e?.message ?? e)}`));
    return null;
  }
  face(name: string): Pic | null {
    const got = this.faces.get(name); if (got !== undefined) return got;
    this.faces.set(name, null);
    this.pair(`${this.base}kit/faces/${name}`, false).then((p) => { this.faces.set(name, p); this.onReady?.(); }).catch((e) => console.warn(`kit: ${String(e?.message ?? e)}`));
    return null;
  }
  token(cost: string): HTMLImageElement | null { return this.toks.get(cost) ?? null; }
  /** give back the subject pictures nothing uses any more */
  trim(inUse: Set<string>): void { for (const [k, s] of this.subjects) if (s && !inUse.has(k)) { s.paint.dispose(); s.drawn.dispose(); this.subjects.delete(k); } }
  dispose(): void { for (const m of [this.subjects, this.faces]) { for (const p of m.values()) if (p) { p.paint.dispose(); p.drawn.dispose(); } m.clear(); } }
}

/** put a ground under a card (or change the one it has) */
export function setGround(u: Uniforms, g: Ground): void {
  u.uGround.value = g.paint; u.uGroundDrawn.value = g.drawn; u.uGPaperL.value = g.paperL; u.uGBox.value.copy(g.box); u.uGSoft.value = g.soft; u.uGDim.value = g.dim; u.uGLine.value = g.line; u.uRim.value.copy(g.rim);
}
/** the uniforms and material for one card: a ground, and (for a creature) a subject laid over it */
export function cardMaterial(ground: Ground, subject: Subject | null, text: THREE.Texture, side: string): { material: THREE.ShaderMaterial; u: Uniforms } {
  const u: Uniforms = {
    uGround: { value: null }, uGroundDrawn: { value: null }, uGPaperL: { value: 0.88 }, uGBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uGSoft: { value: 0 }, uGDim: { value: 1 }, uGLine: { value: 1 }, uRim: { value: new THREE.Color(0, 0, 0) },
    uPaint: { value: subject?.paint ?? blank() }, uDrawn: { value: subject?.drawn ?? blank() }, uPaperL: { value: subject?.paperL ?? 0.88 }, uSFit: { value: new THREE.Vector3(...(subject?.fit ?? [0.5, 0.5, 1])) }, uShadow: { value: new THREE.Vector2(0.034, -0.046) },
    uGrade: { value: new THREE.Vector4(1, 1, 1, 1) }, uPx: { value: 300 },
    uText: { value: text }, uQ: { value: blank() }, uDeco: { value: blank() }, uTime: { value: 0 }, uSeed: { value: Math.random() }, uSeen: { value: 0 }, uPaintS: { value: 0 }, uEdgeKind: { value: 1 },
    uWear: { value: 0 }, uDeath: { value: 0 }, uDeathKind: { value: 0 }, uDeathTint: { value: new THREE.Color('#fff') }, uCut: { value: new THREE.Vector3(0.33, 0.5, -0.5) }, uDim: { value: 0 }, uGlow: { value: 0 }, uFlash: { value: 0 }, uHush: { value: 0 }, uVis: { value: 0 },
    uSide: { value: new THREE.Color(side) }, uW: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uX: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uKnock: { value: 0 }, uWind: { value: 1 }, uLift: { value: 0 }, uSway: { value: 1 },
  };
  setGround(u, ground);
  return { material: new THREE.ShaderMaterial({ uniforms: u, vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false }), u };
}
/** how a card goes when a kind of damage finishes it: 0 burnt away, 1 sliced in two, 2 eaten away (and the colour of what ate it) */
export const DEATH: Record<string, [number, string]> = { slashing: [1, '#fff'], piercing: [1, '#fff'], bludgeoning: [1, '#fff'], force: [1, '#fff'], thunder: [1, '#fff'], fire: [0, '#fff'], radiant: [0, '#fff'], lightning: [0, '#fff'], acid: [2, '#b4c41a'], poison: [2, '#5c7a2a'], necrotic: [2, '#14130f'], cold: [2, '#dcecff'], psychic: [2, '#8a3ad0'] };
/** what each kind of damage does to paper. Halves are a second look for the same family. */
export const WOUND: Record<string, number> = { slashing: 0, piercing: 1, bludgeoning: 2, force: 2, thunder: 2.5, fire: 3, radiant: 3.5, cold: 4, acid: 5, poison: 5.5, lightning: 6, necrotic: 7, psychic: 8 };
