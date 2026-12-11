// Everyone in the fight, standing in the room as a creature card.
// A creature card is a small living painting, made of the same stuff as the place it stands in: a real pen drawing on paper
// that turns into a real painting with the place's own edge (burnt in the tavern, washed on the hills).
// The picture on it is the picture for its KIND of creature (humanoid, goblinoid, an ally…): a fixed kit, one pair of pictures
// per kind, so no creature ever needs a picture of its own. Its name is lettered on it; its side is one stroke of colour.
// Nobody is told a creature's hit points. What you see is what has been done to the card: it bleeds, and it takes the
// damage the way paper would take that kind of damage. A blade slits it, a point punches through it, fire burns holes in it,
// cold frosts it, acid eats it, lightning brands it, rot blackens it, a blow crumples it, and the mind pulls the picture
// out of true. The worse it is hurt the more of it is torn away. When it dies it is destroyed by whatever killed it.
import * as THREE from 'three';
import type { LivingPainting } from '../poc4/LivingPainting';
import type { CardView, FigureView, GameView } from '../game/types';
import { cardMaterial, loadCardArt, DEATH, TW, TH, type CardArt } from './cardGL';

const SHADOW_FRAG = /* glsl */ `
precision highp float; uniform float uOpacity; varying vec2 vUv;
void main(){ vec2 d = (vUv - 0.5)*2.0; float a = smoothstep(1.0, 0.1, length(d)); gl_FragColor = vec4(0.02, 0.0, 0.02, a*a*0.75*uOpacity); }`;
const PLAIN_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** the pictures that exist so far, one pair per kind of creature. A kind with no picture yet borrows the nearest one. */
const KINDS = ['humanoid', 'goblinoid', 'party'];
const SIZE: Record<string, number> = { tiny: 0.72, small: 0.86, medium: 1, large: 1.22, huge: 1.45, gargantuan: 1.7 };
/** what each kind of damage does to paper. Halves are a second look for the same family. */
const WOUND: Record<string, number> = { slashing: 0, piercing: 1, bludgeoning: 2, force: 2, thunder: 2.5, fire: 3, radiant: 3.5, cold: 4, acid: 5, poison: 5.5, lightning: 6, necrotic: 7, psychic: 8 };
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
function loadImage(src: string): Promise<HTMLImageElement> { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing picture ' + src)); i.src = src; }); }

interface Wound { x: number; y: number; r: number; k: number; age: number; seed: number; ang: number; pow: number }
interface Card {
  id: string; group: THREE.Group; mesh: THREE.Mesh; shadow: THREE.Mesh; u: Record<string, { value: any }>; su: Record<string, { value: any }>;
  text: HTMLCanvasElement; tt: THREE.CanvasTexture; sig: string; seed: number; wounds: Wound[]; lastType: string;
  x: number; y: number; tx: number; ty: number; sc: number; tsc: number; rot: number; w: number; h: number;
  seenT: number; wearT: number; dimT: number; glowT: number; knock: number; knockV: number; flash: number; dying: boolean; deathLen: number; gone: boolean; born: number;
}

export class Figures {
  private cards = new Map<string, Card>(); private art = new Map<string, CardArt>(); private qTex!: THREE.CanvasTexture;
  private group = new THREE.Group(); private ready = false;
  hover: string | null = null; acting: string | null = null;
  /** everything else goes dim while the dice decide something */
  hush = 0;
  constructor(private lp: LivingPainting) { this.group.renderOrder = 80; lp.scene.add(this.group); }

  async load(): Promise<void> {
    try { await Promise.all([(document as any).fonts.load('italic 700 80px Fraunces'), (document as any).fonts.load('italic 500 30px Fraunces')]); } catch { /* falls back */ }
    await Promise.all(KINDS.map(async (k) => { this.art.set(k, await loadCardArt(`./kit/kinds/${k}`)); }));
    // the back of a card nobody has seen yet: a pencil guess
    const qc = document.createElement('canvas'); qc.width = TW; qc.height = TH; const g = qc.getContext('2d')!;
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 4; g.setLineDash([12, 14]); g.beginPath(); g.ellipse(TW/2, 300, 140, 160, 0, 0, 7); g.stroke(); g.setLineDash([]);
    g.textAlign = 'center'; g.font = `italic 500 210px Fraunces, Georgia, serif`; g.fillText('?', TW/2, 372); g.font = `italic 500 44px Fraunces, Georgia, serif`; g.fillText('someone unseen', TW/2, 610);
    this.qTex = new THREE.CanvasTexture(qc); this.qTex.colorSpace = THREE.NoColorSpace;
    this.ready = true;
  }

  // ------------------------------------------------------------ the lettering on a card
  private fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number): number { g.font = font(px); while (g.measureText(text).width > max && px > 20) { px -= 2; g.font = font(px); } return px; }
  private letter(c: Card, f: FigureView): void {
    const g = c.text.getContext('2d')!; g.clearRect(0, 0, TW, TH); g.fillStyle = '#fff'; g.textAlign = 'center';
    const name = f.short || f.name; this.fit(g, name, (px) => `italic 700 ${px}px Fraunces, Georgia, serif`, 92, TW - 90); g.fillText(name, TW/2, 640);
    // what the table may know: allies show their numbers, everyone else only how they look
    const state = f.dead ? 'out of the fight' : f.down ? 'down' : f.hp ? `${f.hp.cur} of ${f.hp.max}` : f.tier === 'hurt' ? 'hurt' : f.tier === 'bloodied' ? 'bloodied' : f.tier === 'critical' ? 'barely standing' : '';
    const tags = [state, ...f.conditions, ...f.effects, f.concentration ? `holding ${f.concentration}` : '', f.dodging ? 'dodging' : '', f.stealth ? 'hidden' : ''].filter(Boolean).slice(0, 3).join(', ');
    if (tags) { this.fit(g, tags, (px) => `italic 500 ${px}px Fraunces, Georgia, serif`, 40, TW - 70); g.fillText(tags, TW/2, 716); }
    if (f.ac != null || f.acRange) { g.textAlign = 'right'; g.font = `italic 700 54px Fraunces, Georgia, serif`; g.fillText(f.ac != null ? String(f.ac) : `${f.acRange![0]}–${f.acRange![1]}`, TW - 40, 84); g.font = `500 26px Fraunces, Georgia, serif`; g.fillText('armour', TW - 40, 114); }
    for (let i = 0; i < f.notches; i++) g.fillRect(42 + i*16, 44, 7, 44);
    c.tt.needsUpdate = true;
  }
  private make(f: FigureView): Card {
    const text = document.createElement('canvas'); text.width = TW; text.height = TH; const tt = new THREE.CanvasTexture(text); tt.colorSpace = THREE.NoColorSpace; tt.anisotropy = 4;
    const seed = Math.random(); const foe = f.side === 'hostile';
    const a = this.art.get(foe ? f.kind : 'party') ?? this.art.get('humanoid')!;
    const { material, u } = cardMaterial(a, tt, foe ? '#c0182a' : '#2f7fd6'); u.uQ.value = this.qTex; u.uSeed.value = seed;
    const h = 0.60, w = h*2/3; const geo = new THREE.PlaneGeometry(w, h, 6, 10); geo.translate(0, h/2, 0);
    const mesh = new THREE.Mesh(geo, material); mesh.renderOrder = 82; mesh.frustumCulled = false;
    const su = { uOpacity: { value: 0 } };
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w*1.6, 0.085), new THREE.ShaderMaterial({ uniforms: su, vertexShader: PLAIN_VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthTest: false, depthWrite: false })); shadow.renderOrder = 81; shadow.position.set(0.02, 0.004, 0);
    const group = new THREE.Group(); group.add(shadow, mesh); this.group.add(group);
    return { id: f.id, group, mesh, shadow, u, su, text, tt, sig: '', seed, wounds: [], lastType: 'fire', x: 0, y: 0, tx: 0, ty: 0, sc: 0.6, tsc: 1, rot: 0, w, h, seenT: 0, wearT: 0, dimT: 0, glowT: 0, knock: 0, knockV: 0, flash: 0, dying: false, deathLen: 1.5, gone: false, born: -1 };
  }

  // ------------------------------------------------------------ what the fight tells it
  /** everyone who is in the fight, where they stand, and what you may aim at with the card you are holding */
  sync(view: GameView | null, held: CardView | null): void {
    if (!this.ready) return;
    if (!view) { for (const c of this.cards.values()) this.kill(c); return; }
    const zones = this.lp.place.zones ?? {};
    const byZone = new Map<string, FigureView[]>();
    for (const f of Object.values(view.figures)) { if (f.isHero) continue; const a = byZone.get(f.zoneId) ?? []; a.push(f); byZone.set(f.zoneId, a); }
    for (const [zid, figs] of byZone) {
      const z = zones[zid] ?? Object.values(zones)[0] ?? { line: [0.3, 0.62, 0.7, 0.62], scale: 1 };
      // your side stands at the near end of the line, the other side at the far end; nobody stands quite level with anybody
      const mine = figs.filter((f) => f.side === 'party'), theirs = figs.filter((f) => f.side !== 'party'); const n = figs.length;
      [...mine, ...theirs.reverse()].forEach((f, i) => {
        const gap = mine.length && theirs.length && i >= mine.length ? 0.55 : 0; const span = Math.max(1, n - 1 + (mine.length && theirs.length ? 0.55 : 0));
        const k = n === 1 ? 0.5 : (i + gap)/span;
        let c = this.cards.get(f.id); if (!c) { c = this.make(f); this.cards.set(f.id, c); }
        const back = i % 2 === 1 ? 1 : 0;
        c.tsc = (SIZE[f.size] ?? 1)*z.scale*(back ? 0.93 : 1.03); c.rot = ((c.seed - 0.5)*0.07);
        const [x, y] = this.lp.spot(z.line[0] + (z.line[2] - z.line[0])*k, z.line[1] + (z.line[3] - z.line[1])*k - (back ? 0.028 : -0.012)*z.scale, 0.5); c.tx = x; c.ty = y;
        if (c.born < 0) { c.born = this.lp.time; c.x = x; c.y = y; c.sc = c.tsc*0.9; }
        const sig = [f.reveal, f.short, f.tier, f.hp?.cur, f.dead, f.down, f.ac, f.acRange?.join('-'), f.conditions.join(), f.effects.join(), f.concentration, f.dodging, f.stealth, f.notches].join('|');
        if (sig !== c.sig) { c.sig = sig; this.letter(c, f); }
        c.seenT = f.reveal >= 1 ? 1 : 0;
        c.wearT = f.dead ? 1 : f.hp ? Math.max(0, Math.min(1, (1 - f.hpFrac)*1.25)) : f.tier === 'hurt' ? 0.34 : f.tier === 'bloodied' ? 0.68 : f.tier === 'critical' ? 1 : 0;
        if (f.dead) this.kill(c);
        const t = held?.needsTarget ? held.targets[f.id] : null;
        c.dimT = held?.needsTarget && !t?.legal && !f.dead ? 1 : 0; c.glowT = t?.legal ? 1 : 0;
      });
    }
    for (const [id, c] of this.cards) if (!view.figures[id]) this.kill(c);
  }
  private kill(c: Card): void {
    if (c.dying) return; c.dying = true; const [kind, tint] = DEATH[c.lastType] ?? [0, '#fff'];
    c.u.uDeathKind.value = kind; c.u.uDeathTint.value.set(tint); c.deathLen = kind === 1 ? 1.15 : 1.5;
    const a = -0.28 - Math.random()*0.42; c.u.uCut.value.set(0.3333 + (Math.random() - 0.5)*0.08, 0.50 + Math.random()*0.16, Math.random() > 0.5 ? a : Math.PI - a);
    if (kind === 1) { c.flash = 1; this.lp.blow(0.6); }
  }
  /** it has been hit by this kind of damage: it rocks back, and the damage is left on the card for good */
  strike(id: string, type: string, power = 1): void {
    const c = this.cards.get(id); if (!c) return; c.lastType = type;
    c.knockV += (2.6 + power*2.2)*(Math.random() > 0.5 ? 1 : -1); c.flash = 1;
    const w: Wound = { x: 0.22 + Math.random()*0.56, y: 0.40 + Math.random()*0.44, r: 0.058 + 0.060*Math.min(1.7, power), k: WOUND[type] ?? 2, age: 0, seed: Math.random(), ang: (Math.random() - 0.5)*2.2 + (Math.random() > 0.5 ? 0 : Math.PI), pow: Math.min(1.5, 0.5 + power*0.5) };
    if (c.wounds.length >= 8) c.wounds.splice(c.wounds.reduce((m, x, i, a) => (x.r < a[m].r ? i : m), 0), 1);      // the smallest old mark gives way
    c.wounds.push(w);
    for (let i = 0; i < 6 + power*8; i++) this.lp.emit(c.x + (w.x - 0.5)*c.w*c.sc, c.y + w.y*c.h*c.sc, (Math.random() - 0.5)*0.9, Math.random()*0.6);
  }
  /** take the marks off a card again (something was taken back) */
  clear(id: string): void { const c = this.cards.get(id); if (c) c.wounds.length = 0; }
  /** for looking at one thing at a time: set how worn a card is, or finish it with a kind of damage */
  lab(id: string, o: { wear?: number; slay?: string }): void { const c = this.cards.get(id); if (!c) return; if (o.wear != null) c.wearT = o.wear; if (o.slay) { c.lastType = o.slay; this.kill(c); } }
  ids(): string[] { return [...this.cards.keys()]; }
  /** it was missed: it leans out of the way */
  dodge(id: string): void { const c = this.cards.get(id); if (!c) return; c.knockV += 2.4*(Math.random() > 0.5 ? 1 : -1); }
  /** where a creature card is in the scene: its middle */
  sceneOf(id: string): [number, number] | null { const c = this.cards.get(id); return c ? [c.x, c.y + c.h*c.sc*0.5] : null; }
  /** which creature card is under the pointer */
  at(px: number, py: number): string | null {
    const [x, y] = this.lp.toScene(px, py); let best: string | null = null, bd = 9;
    for (const c of this.cards.values()) { if (c.gone || c.dying || c.u.uVis.value < 0.5) continue; const w = c.w*c.sc*0.5, h = c.h*c.sc; if (x > c.x - w && x < c.x + w && y > c.y && y < c.y + h) { const d = Math.abs(x - c.x); if (d < bd) { bd = d; best = c.id; } } }
    return best;
  }
  /** where a creature card is in the window: its middle, its top, and how big */
  screenOf(id: string): { x: number; y: number; top: number; w: number; h: number } | null {
    const c = this.cards.get(id); if (!c) return null; const a = this.lp.toScreen(c.x, c.y + c.h*c.sc*0.5), b = this.lp.toScreen(c.x, c.y + c.h*c.sc), e = this.lp.toScreen(c.x + c.w*c.sc*0.5, c.y);
    return { x: a.x, y: a.y, top: b.y, w: (e.x - a.x)*2, h: (e.y - b.y) };
  }

  frame(dt: number, t: number): void {
    const lp = this.lp; const last = lp.places.length - 1;
    // the cards belong to the room: they are drawings while it is a drawing, they paint in as it paints in, and they are not there at all before you arrive
    const here = lp.cur === last ? 1 : 0; const roomPaint = here ? lp.painted : 0; const burn = lp.place.edge?.kind === 'burn' ? 1 : 0;
    for (const [id, c] of this.cards) {
      const active = this.acting === id, hov = this.hover === id; const u = c.u;
      c.x = damp(c.x, c.tx, 5, dt); c.y = damp(c.y, c.ty, 5, dt); c.sc = damp(c.sc, c.tsc*(active ? 1.10 : 1), 6, dt);
      const age = t - c.born; const e = 1 - Math.pow(1 - Math.min(1, age/0.5), 3);
      c.group.position.set(c.x, c.y - (1 - e)*0.06, 0); c.group.scale.setScalar(c.sc*(0.86 + 0.14*e)); c.mesh.rotation.z = c.rot;
      u.uTime.value = t; u.uWind.value = lp.wind; u.uEdgeKind.value = burn; u.uHush.value = this.hush;
      u.uVis.value = damp(u.uVis.value, here, 6, dt);
      u.uSeen.value = damp(u.uSeen.value, c.seenT*Math.min(1, Math.max(0, age - 0.4)/0.9), 4, dt);
      // the paint reaches each card a little after it reaches the room, and leaves with it
      u.uPaintS.value = damp(u.uPaintS.value, u.uSeen.value > 0.9 ? roomPaint : 0, roomPaint > u.uPaintS.value ? 1.5 : 5, dt);
      u.uWear.value = damp(u.uWear.value, c.wearT, 1.6, dt);
      u.uDim.value = damp(u.uDim.value, c.dimT, 8, dt); u.uGlow.value = damp(u.uGlow.value, c.glowT*(hov ? 2.2 : 1), 8, dt);
      u.uLift.value = damp(u.uLift.value, (hov && c.dimT < 0.5 ? 1 : 0) + (c.glowT > 0.5 ? 0.35 : 0) + (active ? 0.5 : 0), 10, dt);
      c.knockV += (-c.knock*90 - c.knockV*7)*dt; c.knock += c.knockV*dt; u.uKnock.value = c.knock;
      c.flash = damp(c.flash, 0, 9, dt); u.uFlash.value = c.flash;
      for (let i = 0; i < 8; i++) { const w = c.wounds[i]; if (w) { w.age += dt; u.uW.value[i].set(w.x, w.y, w.r, w.k); u.uX.value[i].set(w.age, w.seed, w.ang, w.pow); } else u.uW.value[i].set(0, 0, 0, 0); }
      if (c.dying) {
        u.uDeath.value = Math.min(1, u.uDeath.value + dt/c.deathLen);
        if (u.uDeathKind.value < 0.5 && u.uDeath.value < 0.95 && Math.random() < dt*40) lp.emit(c.x + (Math.random() - 0.5)*c.w*c.sc, c.y + Math.random()*c.h*c.sc, (Math.random() - 0.5)*0.4, 0.2 + Math.random()*0.4);
        if (u.uDeath.value >= 1 && !c.gone) { c.gone = true; this.group.remove(c.group); c.tt.dispose(); (c.mesh.material as THREE.Material).dispose(); this.cards.delete(id); continue; }
      }
      c.su.uOpacity.value = e*(1 - u.uDeath.value)*u.uVis.value*(1 - 0.5*this.hush);
    }
  }
  dispose(): void { this.lp.scene.remove(this.group); }
}
