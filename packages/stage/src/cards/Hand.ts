// Your hand of cards, drawn in the picture with the same card as the creatures.
// A card in your hand rests as a pen drawing. Reach for it and it paints in, by the edge of the place you are in.
// Play it and it crosses the place and is destroyed by its own kind of damage where it lands.
// The picture on a card is its FACE, which the rules choose (its kind of damage, or what sort of thing it is):
// fourteen pairs of pictures cover every card there will ever be.
import * as THREE from 'three';
import type { LivingPainting } from '../painting/LivingPainting';
import type { Uniforms } from '../painting/place';
import type { CardView, Face } from '../contract';
import { Kit, cardMaterial, faceGround, DEATH, TW, TH } from './kit';

/** the stroke of colour under a card's name: its own colour, dark enough for light lettering to sit on */
const BAND: Record<Face, string> = { steel: '#34455f', fire: '#b0380c', cold: '#1d5c96', lightning: '#553aa6', thunder: '#2a3c8c', psychic: '#8a1f98', acid: '#566f0c', poison: '#3d6b2a', necrotic: '#3b2c4d', radiant: '#a8761a', force: '#4a3f9a', healing: '#1f7a4c', ward: '#0d6a62', plain: '#7a1a22' };
/** the kind of damage a played card is destroyed by, when the card itself deals none */
const GOES: Record<Face, string> = { steel: 'slashing', fire: 'fire', cold: 'cold', lightning: 'lightning', thunder: 'thunder', psychic: 'psychic', acid: 'acid', poison: 'poison', necrotic: 'necrotic', radiant: 'radiant', force: 'force', healing: 'radiant', ward: 'radiant', plain: 'fire' };
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));

interface HC {
  id: string; mesh: THREE.Mesh; u: Uniforms; text: HTMLCanvasElement; tt: THREE.CanvasTexture; deco: HTMLCanvasElement; dt: THREE.CanvasTexture; sig: string; face: Face; goes: string;
  x: number; y: number; sc: number; rot: number; tx: number; ty: number; tsc: number; trot: number; order: number; enabled: boolean; born: boolean;
  fly: { t: number; x0: number; y0: number; x1: number; y1: number; done: () => void } | null; dying: boolean; leaving: boolean;
}

export class Hand {
  private cards = new Map<string, HC>(); private loose: HC[] = []; private group = new THREE.Group(); private geo = new THREE.PlaneGeometry(1, 1.5, 4, 6);
  private ok = false; private up = false; private picked: string | null = null; private n = 0; private last: CardView[] = [];
  hover: string | null = null; hush = 0;
  /** how much of the left of the window your sheet covers, in pixels: the hand is laid out in what is left */
  left = 0;
  /** card size in the scene */
  private cw = 0.3; private ch = 0.45;
  private lp: LivingPainting; private kit: Kit;
  constructor(lp: LivingPainting, kit: Kit) { this.lp = lp; this.kit = kit; lp.scene.add(this.group); }
  /** call once the lettering face has loaded */
  ready(): void { this.ok = true; this.sync(this.last, this.picked, this.up); }
  /** how far above the bottom of the window the tops of the resting cards are, in pixels (so words can sit just above them) */
  get lift(): number { return 230*Math.max(0.72, Math.min(1.45, this.lp.h/720)) + 8; }

  // ------------------------------------------------------------ the lettering on a card
  private fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number): number { g.font = font(px); while (g.measureText(text).width > max && px > 18) { px -= 2; g.font = font(px); } return px; }
  private letter(c: HC, v: CardView): void {
    const g = c.text.getContext('2d')!; g.clearRect(0, 0, TW, TH); g.fillStyle = '#fff'; g.textAlign = 'left';
    // the one number that matters, big, where your eye lands first
    const big = v.big; const bp = this.fit(g, big, (px) => `italic 700 ${px}px Fraunces, Georgia, serif`, big.length > 3 ? 112 : 168, TW - 170); g.fillText(big, 40, 60 + bp*0.78);
    if (v.small) { const w = g.measureText(big).width; g.font = `italic 500 46px Fraunces, Georgia, serif`; g.fillText(v.small.toLowerCase(), big.length > 3 ? 44 : 56 + w, big.length > 3 ? 60 + bp*0.78 + 52 : 60 + bp*0.78); }
    g.textAlign = 'center';
    this.fit(g, v.name, (px) => `italic 700 ${px}px Fraunces, Georgia, serif`, 84, TW - 80); g.fillText(v.name, TW/2, 640);
    const note = (v.enabled ? v.note.replace(/^(Action|Bonus|Reaction|Move)\s*·\s*/i, '').replace(/\s*·\s*/g, ', ') : v.disabledReason) || '';
    if (note) { this.fit(g, note, (px) => `italic 500 ${px}px Fraunces, Georgia, serif`, 40, TW - 64); g.fillText(note, TW/2, 716); }
    c.tt.needsUpdate = true;
    // what it costs you, as the token itself
    const d = c.deco.getContext('2d')!; d.clearRect(0, 0, TW, TH); const tok = this.kit.token(v.cost);
    if (tok) { const s = 96/Math.max(tok.width, tok.height); d.drawImage(tok, TW - 44 - tok.width*s, 40, tok.width*s, tok.height*s); }
    c.dt.needsUpdate = true;
  }
  private make(v: CardView): HC | null {
    const art = this.kit.face(this.kit.faceName(v.face)); if (!art) return null;       // its picture is on the way
    const text = document.createElement('canvas'), deco = document.createElement('canvas'); text.width = deco.width = TW; text.height = deco.height = TH;
    const tt = new THREE.CanvasTexture(text), dt = new THREE.CanvasTexture(deco); tt.colorSpace = dt.colorSpace = THREE.NoColorSpace; tt.anisotropy = dt.anisotropy = 4;
    const { material, u } = cardMaterial(faceGround(art), null, tt, BAND[v.face] ?? BAND.plain); u.uDeco.value = dt; u.uSeen.value = 1; u.uVis.value = 1; u.uSway.value = 0.35;
    const mesh = new THREE.Mesh(this.geo, material); mesh.frustumCulled = false; this.group.add(mesh);
    return { id: v.id, mesh, u, text, tt, deco, dt, sig: '', face: v.face, goes: v.damageTypes[0] ?? GOES[v.face] ?? 'fire', x: 0, y: 0, sc: 1, rot: 0, tx: 0, ty: 0, tsc: 1, trot: 0, order: 0, enabled: true, born: false, fly: null, dying: false, leaving: false };
  }
  private drop(c: HC): void { this.group.remove(c.mesh); c.tt.dispose(); c.dt.dispose(); (c.mesh.material as THREE.Material).dispose(); c.text.width = c.text.height = c.deco.width = c.deco.height = 0; }

  // ------------------------------------------------------------ what the screen tells it
  /** the cards to show, which one you are holding, and whether your hand is up (it is yours to play) */
  sync(cards: CardView[], picked: string | null, up: boolean): void {
    this.last = cards; this.up = up; this.picked = picked; this.n = cards.length; if (!this.ok) return;
    const seen = new Set<string>();
    cards.forEach((v, i) => {
      seen.add(v.id); let c = this.cards.get(v.id);
      if (c && c.face !== v.face) { this.drop(c); this.cards.delete(v.id); c = undefined; }
      if (!c) { const made = this.make(v); if (!made) return; c = made; this.cards.set(v.id, c); }
      c.order = i; c.enabled = v.enabled; c.leaving = false; c.goes = v.damageTypes[0] ?? GOES[v.face] ?? 'fire';
      const sig = [v.big, v.small, v.name, v.note, v.enabled, v.disabledReason, v.cost].join('|'); if (sig !== c.sig) { c.sig = sig; this.letter(c, v); }
    });
    for (const [id, c] of this.cards) if (!seen.has(id)) c.leaving = true;
  }
  /** where one of your cards is in the window */
  screenOf(id: string): { x: number; y: number } | null { const c = this.cards.get(id); return c ? this.lp.toScreen(c.x, c.y) : null; }
  /** which of your cards is under the pointer */
  at(px: number, py: number): string | null {
    if (!this.up) return null; const [x, y] = this.lp.toScene(px, py); let best: HC | null = null;
    const rank = (c: HC) => (c.id === this.picked ? 1000 : c.id === this.hover ? 500 : c.order);
    for (const c of this.cards.values()) { if (c.leaving) continue; const w = this.cw*c.sc*0.5, h = this.ch*c.sc*0.5; if (x > c.x - w && x < c.x + w && y > c.y - h && y < c.y + h && (!best || rank(c) > rank(best))) best = c; }
    return best?.id ?? null;
  }
  /** the card you played leaves your hand, crosses the place to this point of the scene, and is destroyed there by its own kind of damage */
  play(id: string, to: [number, number] | null): Promise<void> {
    const c = this.cards.get(id); if (!c) return Promise.resolve();
    this.cards.delete(id); this.loose.push(c); c.mesh.renderOrder = 196;
    const [kind, tint] = DEATH[c.goes] ?? [0, '#fff']; c.u.uDeathKind.value = kind; c.u.uDeathTint.value.set(tint);
    const a = -0.3 - Math.random()*0.4; c.u.uCut.value.set(0.3333, 0.5, Math.random() > 0.5 ? a : Math.PI - a);
    return new Promise((done) => { c.fly = { t: 0, x0: c.x, y0: c.y, x1: to ? to[0] : 0, y1: to ? to[1] : this.lp.hh*0.15, done }; });
  }

  frame(dt: number, t: number): void {
    const lp = this.lp; if (!this.ok) return;
    // laid out in the window's own measure, so the hand sits where a hand sits at any size of window
    const px = (2*lp.hw/lp.cam.zoom)/lp.w; const s = Math.max(0.72, Math.min(1.45, lp.h/720));
    this.cw = 160*s*px; this.ch = 240*s*px;
    const left = Math.min(this.left, lp.w*0.42); const avail = lp.w - left; const n = Math.max(1, this.n);
    const stepPx = Math.min(150*s, (avail - 200*s)/Math.max(1, n - 1)); const cxPx = left + avail/2;
    const burn = lp.place?.edge?.kind === 'burn' ? 1 : 0; const cardPx = 240*s;
    for (const [id, c] of this.cards) {
      const k = c.order - (n - 1)/2; const held = this.picked === id, hov = this.hover === id && !held;
      const bx = cxPx + k*stepPx, by = lp.h + 10*s - 120*s + k*k*2.2*s;
      const lift = held ? 96*s : hov ? 46*s : 0; const down = this.up && !c.leaving ? 0 : 330*s;
      const [sx, sy] = lp.toScene(bx, by - lift + down);
      c.tx = sx; c.ty = sy; c.tsc = held ? 1.16 : hov ? 1.08 : 1; c.trot = held ? 0.035 : hov ? 0 : -k*0.045;
      if (!c.born) { c.born = true; c.x = sx; c.y = lp.toScene(bx, by + 330*s)[1]; c.sc = 1; c.rot = c.trot; }
      c.x = damp(c.x, c.tx, 14, dt); c.y = damp(c.y, c.ty, 14, dt); c.sc = damp(c.sc, c.tsc, 14, dt); c.rot = damp(c.rot, c.trot, 14, dt);
      c.mesh.position.set(c.x, c.y, 0); c.mesh.scale.set(this.cw*c.sc, this.cw*c.sc, 1); c.mesh.rotation.z = c.rot;
      c.mesh.renderOrder = held ? 190 : hov ? 180 : 150 + c.order;
      const u = c.u; u.uTime.value = t; u.uEdgeKind.value = burn; u.uHush.value = this.hush; u.uPx.value = cardPx*c.sc;
      // at rest it is a drawing; in your fingers it is a painting. A card you cannot use stays a dull drawing.
      u.uPaintS.value = damp(u.uPaintS.value, (held || hov) && c.enabled ? 1 : 0, held || hov ? 2.6 : 4.5, dt);
      u.uDim.value = damp(u.uDim.value, c.enabled ? 0 : 0.8, 8, dt); u.uLift.value = 0;
      if (c.leaving && Math.abs(c.y - c.ty) < 0.02) { this.drop(c); this.cards.delete(id); }
    }
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const c = this.loose[i]; const u = c.u; u.uTime.value = t; u.uPaintS.value = damp(u.uPaintS.value, 1, 6, dt);
      if (c.fly) {
        const f = c.fly; f.t = Math.min(1, f.t + dt/0.42); const e = f.t*f.t*(3 - 2*f.t); const arc = Math.sin(f.t*Math.PI)*0.12;
        c.x = f.x0 + (f.x1 - f.x0)*e; c.y = f.y0 + (f.y1 - f.y0)*e + arc; c.sc = 1.16 + (0.62 - 1.16)*e; c.rot = 0.035 + e*0.5;
        if (f.t >= 1) { c.fly = null; c.dying = true; u.uFlash.value = 0.9; f.done(); for (let k = 0; k < 16; k++) { const a = Math.random()*6.28, v = 0.3 + Math.random()*0.8; lp.emit(c.x, c.y, Math.cos(a)*v, Math.sin(a)*v); } }
      } else if (c.dying) {
        u.uDeath.value = Math.min(1, u.uDeath.value + dt/0.7); u.uFlash.value = damp(u.uFlash.value, 0, 9, dt);
        if (u.uDeath.value >= 1) { this.drop(c); this.loose.splice(i, 1); continue; }
      }
      c.mesh.position.set(c.x, c.y, 0); c.mesh.scale.set(this.cw*c.sc, this.cw*c.sc, 1); c.mesh.rotation.z = c.rot;
    }
  }
  dispose(): void { for (const c of [...this.cards.values(), ...this.loose]) this.drop(c); this.cards.clear(); this.loose.length = 0; this.lp.scene.remove(this.group); this.geo.dispose(); }
}
