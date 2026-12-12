// Everyone in the scene, standing in the place as a creature card.
// A creature card is a small living painting made of the same stuff as the place it stands in. Its ground is a piece of
// that place; its subject is the picture for its KIND of creature (a fixed kit, one pair of pictures per kind). So the same
// creature can stand in a tavern, on a hill or in a crypt, and no creature ever needs a picture of its own.
// Nobody is told a creature's hit points. What you see is what has been done to the card: it bleeds, and it takes each
// kind of damage the way paper would. Every mark on a card is drawn from the game's own record of the hit (its number,
// its kind, how hard), so leaving and coming back, or taking a move back, shows exactly the same card.
import * as THREE from 'three';
import type { LivingPainting } from '../painting/LivingPainting';
import type { PlaceRt, StandDef, Uniforms } from '../painting/place';
import type { CardView, FigureView, GameView } from '../contract';
import { Kit, cardMaterial, setGround, noGround, blank, DEATH, WOUND, TW, TH } from './kit';

const SHADOW_FRAG = /* glsl */ `
precision highp float; uniform float uOpacity; varying vec2 vUv;
void main(){ vec2 d = (vUv - 0.5)*2.0; float a = smoothstep(1.0, 0.1, length(d)); gl_FragColor = vec4(0.02, 0.0, 0.02, a*a*0.75*uOpacity); }`;
const PLAIN_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const SIZE: Record<string, number> = { tiny: 0.72, small: 0.86, medium: 1, large: 1.22, huge: 1.45, gargantuan: 1.7 };
const WEAR: Record<string, number> = { unhurt: 0, bruised: 0.34, bloodied: 0.68, critical: 1, down: 1, dead: 1 };
const SIDE: Record<string, string> = { party: '#2f7fd6', hostile: '#c0182a', neutral: '#8a7a4a' };
const NO_STAND: StandDef = { line: [0.3, 0.62, 0.7, 0.62], scale: 1 };
const H = 0.60, W = H*2/3, LS = 0.75;          // a card's size in the scene, and how big its lettering sheet is beside a hand card's
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** the same numbers every time for the same name: a card's tears and wounds do not move between visits */
function dice(key: string): () => number { let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0)/4294967296; }; }

interface Wound { seq: number; x: number; y: number; r: number; k: number; age: number; seed: number; ang: number; pow: number }
interface Card {
  id: string; at: number; subject: string; group: THREE.Group; mesh: THREE.Mesh; shadow: THREE.Mesh; u: Uniforms; su: Uniforms;
  text: HTMLCanvasElement; tt: THREE.CanvasTexture; sig: string; seed: number; wounds: Wound[]; fresh: boolean; lastType: string; ground: PlaceRt | null;
  stand: string; col: number; row: number; far: boolean; cols: [number, number]; size: number;
  x: number; y: number; tx: number; ty: number; sc: number; tsc: number; rot: number;
  seenT: number; wearT: number; dimT: number; glowT: number; knock: number; knockV: number; flash: number; born: number;
  dying: boolean; deathLen: number; fleeing: number; yielded: boolean; leaving: boolean;
}

export class Figures {
  private cards = new Map<string, Card>(); private old: Card[] = []; private qTex: THREE.CanvasTexture | null = null;
  private group = new THREE.Group(); private gen = -1; private view: GameView | null = null; private held: CardView | null = null;
  private geo: THREE.PlaneGeometry; private sgeo: THREE.PlaneGeometry;
  hover: string | null = null; acting: string | null = null; speaking: string | null = null;
  /** everything else goes dim while the dice decide something */
  hush = 0;
  private lp: LivingPainting; private kit: Kit;
  constructor(lp: LivingPainting, kit: Kit) {
    this.lp = lp; this.kit = kit; this.group.renderOrder = 80; lp.scene.add(this.group);
    this.geo = new THREE.PlaneGeometry(W, H, 6, 10); this.geo.translate(0, H/2, 0); this.sgeo = new THREE.PlaneGeometry(W*1.6, 0.085);
  }
  /** call once the lettering face has loaded */
  ready(): void {
    // the back of a card nobody has seen yet: a pencil guess
    const qc = document.createElement('canvas'); qc.width = TW*LS; qc.height = TH*LS; const g = qc.getContext('2d')!; g.scale(LS, LS);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 4; g.setLineDash([12, 14]); g.beginPath(); g.ellipse(TW/2, 300, 140, 160, 0, 0, 7); g.stroke(); g.setLineDash([]);
    g.textAlign = 'center'; g.font = `italic 500 210px Fraunces, Georgia, serif`; g.fillText('?', TW/2, 372); g.font = `italic 500 44px Fraunces, Georgia, serif`; g.fillText('someone unseen', TW/2, 610);
    this.qTex = new THREE.CanvasTexture(qc); this.qTex.colorSpace = THREE.NoColorSpace;
    this.sync(this.view, this.held);
  }

  // ------------------------------------------------------------ the lettering on a card
  private fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number): number { g.font = font(px); while (g.measureText(text).width > max && px > 20) { px -= 2; g.font = font(px); } return px; }
  private letter(c: Card, f: FigureView): void {
    const g = c.text.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.text.width, c.text.height); g.scale(LS, LS); g.fillStyle = '#fff'; g.textAlign = 'center';
    const name = f.short || f.name; this.fit(g, name, (px) => `italic 700 ${px}px Fraunces, Georgia, serif`, 92, TW - 90); g.fillText(name, TW/2, 640);
    // what the table may know: allies show their numbers, everyone else only how they look
    const state = f.out === 'dead' ? 'out of the fight' : f.out === 'fled' ? 'gone' : f.out === 'yielded' ? 'has given up' : f.down ? 'down' : f.hp ? `${f.hp.cur} of ${f.hp.max}` : f.tier === 'bruised' ? 'hurt' : f.tier === 'bloodied' ? 'bloodied' : f.tier === 'critical' ? 'barely standing' : '';
    const tags = [state, ...f.conditions, ...f.effects, f.concentration ? `holding ${f.concentration}` : '', f.dodging ? 'dodging' : '', f.hidden ? 'hidden' : ''].filter(Boolean).slice(0, 3).join(', ');
    if (tags) { this.fit(g, tags, (px) => `italic 500 ${px}px Fraunces, Georgia, serif`, 40, TW - 70); g.fillText(tags, TW/2, 716); }
    if (f.ac != null || f.acRange) { g.textAlign = 'right'; g.font = `italic 700 54px Fraunces, Georgia, serif`; g.fillText(f.ac != null ? String(f.ac) : `${f.acRange![0]}–${f.acRange![1]}`, TW - 40, 84); g.font = `500 26px Fraunces, Georgia, serif`; g.fillText('armour', TW - 40, 114); }
    c.tt.needsUpdate = true;
  }
  private make(f: FigureView, subject: string): Card | null {
    const art = this.kit.subject(subject); if (!art) return null;         // its picture is on the way; it is made when that lands
    const text = document.createElement('canvas'); text.width = TW*LS; text.height = TH*LS; const tt = new THREE.CanvasTexture(text); tt.colorSpace = THREE.NoColorSpace; tt.anisotropy = 4;
    const seed = dice(f.id)();
    const { material, u } = cardMaterial(noGround(), art, tt, SIDE[f.side] ?? SIDE.neutral); u.uQ.value = this.qTex ?? blank(); u.uSeed.value = seed;
    const mesh = new THREE.Mesh(this.geo, material); mesh.renderOrder = 82; mesh.frustumCulled = false;
    const su = { uOpacity: { value: 0 } };
    const shadow = new THREE.Mesh(this.sgeo, new THREE.ShaderMaterial({ uniforms: su, vertexShader: PLAIN_VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthTest: false, depthWrite: false })); shadow.renderOrder = 81; shadow.position.set(0.02, 0.004, 0);
    const group = new THREE.Group(); group.add(shadow, mesh); group.visible = false; this.group.add(group);
    return { id: f.id, at: this.gen, subject, group, mesh, shadow, u, su, text, tt, sig: '', seed, wounds: [], fresh: true, lastType: 'slashing', ground: null, stand: '', col: 0, row: 0, far: false, cols: [1, 0], size: 1,
      x: 0, y: 0, tx: 0, ty: 0, sc: 0.6, tsc: 1, rot: (seed - 0.5)*0.07, seenT: 0, wearT: 0, dimT: 0, glowT: 0, knock: 0, knockV: 0, flash: 0, born: -1, dying: false, deathLen: 1.5, fleeing: 0, yielded: false, leaving: false };
  }
  private drop(c: Card): void { this.group.remove(c.group); c.tt.dispose(); (c.mesh.material as THREE.Material).dispose(); (c.shadow.material as THREE.Material).dispose(); c.text.width = c.text.height = 0; }

  // ------------------------------------------------------------ what the game tells it
  /** everyone who is in the scene, where they stand, and what you may aim at with the card you are holding */
  sync(view: GameView | null, held: CardView | null): void {
    this.view = view; this.held = held; if (!this.qTex) return;
    const gen = this.lp.path.length - 1;
    // a new place: whoever was standing in the last one stays behind in it, and leaves with it
    if (gen !== this.gen || !view) { for (const c of this.cards.values()) { c.leaving = true; this.old.push(c); } this.cards.clear(); this.gen = gen; }
    if (!view) return;
    const standOf = new Map(view.zones.map((z) => [z.id, z.stand ?? '']));
    const groups = new Map<string, FigureView[]>();
    for (const f of Object.values(view.figures)) { const s = standOf.get(f.zoneId) ?? ''; const a = groups.get(s) ?? []; a.push(f); groups.set(s, a); }
    const inUse = new Set<string>();
    for (const [stand, figs] of groups) {
      // your side stands at the near end of the line, the other side at the far end. How many rows they stand in is settled
      // each frame from how long the line is (see place()): here each card only learns its number in its own side.
      const mine = figs.filter((f) => f.side === 'party').sort((a, b) => Number(b.isHero) - Number(a.isHero)), theirs = figs.filter((f) => f.side !== 'party');
      const each = (f: FigureView, j: number, far: boolean) => {
        const subject = this.kit.subjectName(f.kind, f.creatureType, f.side); inUse.add(subject);
        let c = this.cards.get(f.id);
        if (!c) { if (f.out === 'dead' || f.out === 'fled') return; const made = this.make(f, subject); if (!made) return; c = made; this.cards.set(f.id, c); }
        c.stand = stand; c.col = j; c.far = far; c.cols = [mine.length, theirs.length]; c.size = SIZE[f.size] ?? 1;
        const sig = [f.reveal, f.short, f.tier, f.hp?.cur, f.hp?.max, f.out, f.down, f.ac, f.acRange?.join('-'), f.conditions.join(), f.effects.join(), f.concentration, f.dodging, f.hidden].join('|');
        if (sig !== c.sig) { c.sig = sig; this.letter(c, f); }
        c.seenT = f.reveal >= 1 ? 1 : 0;
        c.wearT = f.out === 'dead' ? 1 : f.hp ? clamp01((1 - f.hp.cur/Math.max(1, f.hp.max))*1.25) : WEAR[f.tier] ?? c.wearT;
        // the marks on it: one for every hit the game remembers, each in the same place every time
        const have = new Map(c.wounds.map((w) => [w.seq, w])); const fresh = c.fresh;
        c.wounds = f.marks.slice(-8).map((m) => have.get(m.seq) ?? this.wound(f.id, m, fresh));
        if (f.marks.length) c.lastType = f.marks[f.marks.length - 1].type;
        c.fresh = false; c.yielded = f.out === 'yielded';
        if (f.out === 'dead') this.kill(c); else if (f.out === 'fled') { if (!c.fleeing) c.fleeing = 0.001; } else if (c.dying) { c.dying = false; c.u.uDeath.value = 0; }      // a death taken back
        const t = held?.needsTarget ? held.targets[f.id] : null;
        c.dimT = (held?.needsTarget && !t?.legal && !f.out) || c.yielded ? 1 : 0; c.glowT = t?.legal ? 1 : 0;
      };
      mine.forEach((f, j) => each(f, j, false)); theirs.forEach((f, j) => each(f, j, true));
    }
    // someone who is no longer listed has left the scene. Nobody dies of not being listed.
    for (const [id, c] of this.cards) if (!view.figures[id]) { c.leaving = true; this.old.push(c); this.cards.delete(id); }
    for (const c of this.old) inUse.add(c.subject);
    this.kit.trim(inUse);
  }
  /** where a card stands on its line. Both sides stand in one row for as long as they fit, a little smaller if they must.
   *  When they cannot, each side stands in tiers, like a crowd on steps: the ones behind stand a whole card higher and a
   *  little smaller, so that nobody's name is ever hidden behind somebody else. */
  private place(c: Card, st: StandDef, aspect: number): { u: number; v: number; scale: number; row: number } {
    const L = st.line; const len = Math.hypot((L[2] - L[0])*2*aspect*1.085, (L[3] - L[1])*2*1.085); const [a, b] = c.cols; const gap = a && b ? 0.55 : 0;
    const slot = W*st.scale*0.84;      // a card may cover the edge of its neighbour, no more
    const fits = (rows: number) => len/Math.max(0.001, (Math.max(1, Math.ceil(a/rows) + Math.ceil(b/rows)) - 1 + gap + 0.2)*slot);
    let rows = 1; while (rows < 3 && fits(rows) < (rows === 1 ? 0.62 : 0.72)) rows++;
    const fit = Math.max(0.42, Math.min(rows === 1 ? 1 : 0.72, fits(rows))); const row = c.col % rows, col = Math.floor(c.col/rows);
    const along = ((col + row*0.5)*slot*fit)/Math.max(0.001, len);          // how far along the line, from this side's own end
    // one side on its own spreads along the whole line; two sides each hold their own end of it
    const n = Math.ceil((a + b)/rows); const alone = (col + row*0.5)/Math.max(1, n - 1 + (rows > 1 ? 0.5 : 0));
    const k = a + b === 1 ? 0.5 : !a || !b ? alone : c.far ? 1 - along : along;
    const tier = row*(H*st.scale*fit*0.9)/(2*1.085);                        // a whole card higher for each tier back, as a share of the picture's height
    return { u: L[0] + (L[2] - L[0])*k, v: L[1] + (L[3] - L[1])*k - tier - (col % 2 ? 0.014 : -0.008)*st.scale, scale: fit*(1 - 0.07*row)*(col % 2 ? 0.97 : 1.03), row };
  }
  private wound(id: string, m: { seq: number; type: string; frac: number; crit: boolean }, old: boolean): Wound {
    const r = dice(`${id}:${m.seq}`); const power = Math.min(1.5, 0.35 + m.frac*3)*(m.crit ? 1.4 : 1);
    return { seq: m.seq, x: 0.22 + r()*0.56, y: 0.40 + r()*0.44, r: 0.058 + 0.060*Math.min(1.7, power), k: WOUND[m.type] ?? 2, age: old ? 60 : 0, seed: r(), ang: (r() - 0.5)*2.2 + (r() > 0.5 ? 0 : Math.PI), pow: Math.min(1.5, 0.5 + power*0.5) };
  }
  private kill(c: Card): void {
    if (c.dying) return; c.dying = true; const [kind, tint] = DEATH[c.lastType] ?? [0, '#fff']; const r = dice(c.id + ':end');
    c.u.uDeathKind.value = kind; c.u.uDeathTint.value.set(tint); c.deathLen = kind === 1 ? 1.15 : 1.5;
    const a = -0.28 - r()*0.42; c.u.uCut.value.set(0.3333 + (r() - 0.5)*0.08, 0.50 + r()*0.16, r() > 0.5 ? a : Math.PI - a);
    if (kind === 1) { c.flash = 1; this.lp.blow(0.6); }
  }
  /** it has just been hit: it rocks back, and bits of it go into the air from the newest mark on it */
  strike(id: string, power = 1): void {
    const c = this.cards.get(id); if (!c) return; const w = c.wounds[c.wounds.length - 1];
    c.knockV += (2.6 + power*2.2)*(Math.random() > 0.5 ? 1 : -1); c.flash = 1;
    const wx = w?.x ?? 0.5, wy = w?.y ?? 0.6;
    for (let i = 0; i < 6 + power*8; i++) this.lp.emit(c.x + (wx - 0.5)*W*c.sc, c.y + wy*H*c.sc, (Math.random() - 0.5)*0.9, Math.random()*0.6);
  }
  /** it was missed: it leans out of the way */
  dodge(id: string): void { const c = this.cards.get(id); if (!c) return; c.knockV += 2.4*(Math.random() > 0.5 ? 1 : -1); }
  /** a place is being given back: every card painted on it lets go of it */
  release(rt: PlaceRt): void { for (const c of [...this.cards.values(), ...this.old]) if (c.ground === rt) { c.ground = null; setGround(c.u, noGround()); c.u.uVis.value = 0; c.group.visible = false; } }
  ids(): string[] { return [...this.cards.keys()]; }
  /** where a creature card is in the scene: its middle */
  sceneOf(id: string): [number, number] | null { const c = this.cards.get(id); return c && c.born >= 0 ? [c.x, c.y + H*c.sc*0.5] : null; }
  /** which creature card is under the pointer */
  at(px: number, py: number): string | null {
    const [x, y] = this.lp.toScene(px, py); let best: string | null = null, bd = 9;
    for (const c of this.cards.values()) { if (c.dying || c.fleeing || c.u.uVis.value < 0.5) continue; const w = W*c.sc*0.5, h = H*c.sc; if (x > c.x - w && x < c.x + w && y > c.y && y < c.y + h) { const d = Math.abs(x - c.x); if (d < bd) { bd = d; best = c.id; } } }
    return best;
  }
  /** where a creature card is in the window: its middle, its top, and how big */
  screenOf(id: string): { x: number; y: number; top: number; w: number; h: number } | null {
    const c = this.cards.get(id); if (!c || c.born < 0) return null; const a = this.lp.toScreen(c.x, c.y + H*c.sc*0.5), b = this.lp.toScreen(c.x, c.y + H*c.sc), e = this.lp.toScreen(c.x + W*c.sc*0.5, c.y);
    return { x: a.x, y: a.y, top: b.y, w: (e.x - a.x)*2, h: (e.y - b.y) };
  }

  frame(dt: number, t: number): void {
    const lp = this.lp; const pxPer = lp.h/(2*lp.hh/lp.cam.zoom);
    const one = (c: Card, listed: boolean): boolean => {
      // a card belongs to its place: it is a drawing while the place is a drawing, it paints in as the place does, and it is not there before you arrive
      const mine = lp.cur === c.at; const rt = mine ? lp.rtAt(c.at) : null; const u = c.u;
      if (rt && c.ground !== rt) { c.ground = rt; setGround(u, rt.ground); }
      if (rt) {
        const st = rt.def.stands[c.stand] ?? Object.values(rt.def.stands)[0] ?? NO_STAND; const pl = this.place(c, st, rt.def.aspect);
        const [x, y] = lp.spot(pl.u, pl.v, 0.5, rt.def.aspect); c.tx = x; c.ty = y; c.tsc = c.size*st.scale*pl.scale; c.row = pl.row;
        if (c.born < 0 && lp.met.has(c.at)) { c.born = t; c.x = x; c.y = y; c.sc = c.tsc*0.9; }
      }
      if (c.born < 0 || !c.ground) { c.group.visible = false; return !listed && !mine; }
      const active = this.acting === c.id || this.speaking === c.id, hov = this.hover === c.id;
      c.mesh.renderOrder = hov ? 90 : 84 - c.row*2; c.shadow.renderOrder = c.mesh.renderOrder - 1;
      c.x = damp(c.x, c.tx, 5, dt); c.y = damp(c.y, c.ty, 5, dt); c.sc = damp(c.sc, c.tsc*(active ? 1.10 : 1), 6, dt);
      const age = t - c.born; const e = 1 - Math.pow(1 - Math.min(1, age/0.5), 3);
      if (c.fleeing) { c.fleeing += dt; c.x += dt*(1.2 + c.fleeing*4)*(c.seed > 0.5 ? 1 : -1); c.mesh.rotation.z = c.rot + c.fleeing*0.9*(c.seed > 0.5 ? -1 : 1); } else c.mesh.rotation.z = c.rot;
      c.group.position.set(c.x, c.y - (1 - e)*0.06, 0); c.group.scale.setScalar(c.sc*(0.86 + 0.14*e));
      const there = mine && rt && !c.leaving && lp.met.has(c.at) ? 1 - clamp01(lp.gone/0.6) : 0;
      u.uTime.value = t; u.uWind.value = lp.wind; u.uEdgeKind.value = c.ground.def.edge?.kind === 'burn' ? 1 : 0; u.uHush.value = this.hush; u.uGrade.value.copy(lp.grade); u.uPx.value = H*c.sc*pxPer;
      u.uVis.value = damp(u.uVis.value, there*(c.fleeing ? clamp01(1 - c.fleeing/0.7) : 1), 6, dt); c.group.visible = u.uVis.value > 0.004;
      u.uSeen.value = damp(u.uSeen.value, c.seenT*Math.min(1, Math.max(0, age - 0.4)/0.9), 4, dt);
      // the paint reaches each card a little after it reaches the place, and leaves with it. One who has given up puts the picture down.
      const roomPaint = mine && !c.yielded ? lp.painted : 0;
      u.uPaintS.value = damp(u.uPaintS.value, u.uSeen.value > 0.9 ? roomPaint : 0, roomPaint > u.uPaintS.value ? 1.5 : 5, dt);
      u.uWear.value = damp(u.uWear.value, c.wearT, 1.6, dt);
      u.uDim.value = damp(u.uDim.value, c.dimT, 8, dt); u.uGlow.value = damp(u.uGlow.value, c.glowT*(hov ? 2.2 : 1), 8, dt);
      u.uLift.value = damp(u.uLift.value, (hov && c.dimT < 0.5 ? 1 : 0) + (c.glowT > 0.5 ? 0.35 : 0) + (active ? 0.5 : 0), 10, dt);
      c.knockV += (-c.knock*90 - c.knockV*7)*dt; c.knock += c.knockV*dt; u.uKnock.value = c.knock;
      c.flash = damp(c.flash, 0, 9, dt); u.uFlash.value = c.flash;
      for (let i = 0; i < 8; i++) { const w = c.wounds[i]; if (w) { w.age += dt; u.uW.value[i].set(w.x, w.y, w.r, w.k); u.uX.value[i].set(w.age, w.seed, w.ang, w.pow); } else u.uW.value[i].set(0, 0, 0, 0); }
      if (c.dying) {
        u.uDeath.value = Math.min(1, u.uDeath.value + dt/c.deathLen);
        if (u.uDeathKind.value < 0.5 && u.uDeath.value < 0.95 && Math.random() < dt*40) lp.emit(c.x + (Math.random() - 0.5)*W*c.sc, c.y + Math.random()*H*c.sc, (Math.random() - 0.5)*0.4, 0.2 + Math.random()*0.4);
        if (u.uDeath.value >= 1) return true;
      }
      if (c.fleeing > 0.75) return true;
      c.su.uOpacity.value = e*(1 - u.uDeath.value)*u.uVis.value*(1 - 0.5*this.hush);
      return !listed && u.uVis.value < 0.01;
    };
    for (const [id, c] of this.cards) if (one(c, true)) { this.drop(c); this.cards.delete(id); }
    for (let i = this.old.length - 1; i >= 0; i--) if (one(this.old[i], false)) { this.drop(this.old[i]); this.old.splice(i, 1); }
  }
  dispose(): void { for (const c of [...this.cards.values(), ...this.old]) this.drop(c); this.cards.clear(); this.old.length = 0; this.lp.scene.remove(this.group); this.geo.dispose(); this.sgeo.dispose(); this.qTex?.dispose(); }
}
