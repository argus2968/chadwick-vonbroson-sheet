// Everyone in the fight, standing in the painting as a slip of paper.
// The world is paint and the game is paper: a creature is a torn slip with one ink mark for what kind of thing it is.
// Not yet seen, it is a pencil guess. Seen, it is inked. How much colour is in it is how alive it is: the colour drains as it is hurt.
// When it dies the slip burns, with the same burnt edge the place itself uses.
// Nothing here knows any creature by name: the mark comes from its kind, the size from its size, the colour from its side.
import * as THREE from 'three';
import type { LivingPainting } from '../poc4/LivingPainting';
import type { CardView, FigureView, GameView } from '../game/types';

const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }
`;
const SLIP_VERT = /* glsl */ `
uniform float uTime, uSeed, uKnock, uWind, uLift;
varying vec2 vUv;
void main(){
  vUv = uv; vec3 p = position;
  // it stands on its foot: everything above the foot leans with the air, and rocks back when it is struck
  float h = uv.y;
  float lean = (sin(uTime*1.3 + uSeed*7.0)*0.012 + sin(uTime*2.9 + uSeed*3.0)*0.006)*(0.5 + uWind*0.6) + uKnock*0.22;
  p.x += lean*h*h*1.4 + uKnock*0.03*h; p.y -= abs(lean)*h*0.10;
  p.xy *= 1.0 + uLift*0.07; p.y += uLift*0.025;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const SLIP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPencil, uInk;
uniform float uTime, uSeed, uInked, uPainted, uLife, uBurn, uDim, uGlow, uFlash, uSplashT;
uniform vec3 uTint, uSplash; uniform vec2 uSplashAt;
varying vec2 vUv;
${NOISE}
void main(){
  vec4 pen = texture2D(uPencil, vUv), ink = texture2D(uInk, vUv);
  float tooth = vnoise(gl_FragCoord.xy/2.2);
  // inked: the pen goes over the pencil guess, not all at once
  float n = fbm(vUv*vec2(4.0, 5.6) + uSeed);
  float m1 = smoothstep(0.0, 0.10, uInked*1.3 - n*0.9 - 0.06);
  vec4 base = mix(pen, ink, m1);
  if(base.a < 0.02) discard;
  vec3 col = base.rgb;
  // painted: colour stands in it up to how alive it is, with a wet edge that never quite keeps still
  float level = uLife*0.80 + 0.075 + (fbm(vec2(vUv.x*4.0 + uSeed*3.0, uTime*0.16)) - 0.5)*0.055 + (vnoise(vec2(vUv.x*19.0, uSeed)) - 0.5)*0.012;
  float dl = (level - vUv.y)*uPainted - (1.0 - uPainted)*0.05;
  float wash = smoothstep(0.0, 0.006, dl + (tooth - 0.5)*0.004);
  float pig = 0.50 + 0.26*fbm(vUv*vec2(3.0, 4.2) + uSeed*4.0) + 0.10*tooth;                     // pigment lies unevenly, the way a wash does
  col *= mix(vec3(1.0), uTint, wash*pig);
  col *= mix(vec3(1.0), uTint*uTint, 0.55*exp(-pow((dl - 0.010)/0.007, 2.0))*uPainted);                      // pigment pools along the edge
  col *= 1.0 - 0.10*exp(-pow((dl - 0.060 - 0.02*vnoise(vUv*6.0 + uSeed))/0.010, 2.0))*uPainted*wash;
  // struck: a blot of the colour of what hit it lands, spreads, and stays as a stain
  float sd = distance(vUv*vec2(1.0, 1.4), uSplashAt*vec2(1.0, 1.4)) + (fbm(vUv*9.0 + uSeed*5.0) - 0.5)*0.16;
  float sr = 0.36*(1.0 - exp(-uSplashT*7.0));
  float blot = smoothstep(sr, sr - 0.012, sd)*step(0.001, uSplashT);
  float stay = mix(1.0, 0.42, smoothstep(0.3, 2.2, uSplashT));
  col = mix(col, col*mix(vec3(1.0), uSplash, 0.9), blot*stay);
  col *= 1.0 - 0.28*exp(-pow((sr - sd - 0.012)/0.008, 2.0))*blot*stay;
  col += uSplash*blot*exp(-uSplashT*5.0)*0.9 + vec3(1.0, 0.97, 0.9)*uFlash*0.8;
  // someone you cannot aim at goes dull; someone you can is lit
  col = mix(col, col*vec3(0.50, 0.47, 0.50), uDim);
  col += vec3(1.0, 0.93, 0.78)*uGlow*0.10;
  // burning: the same burnt edge as the place
  float alpha = base.a;
  if(uBurn > 0.001){
    float A = fbm(vUv*vec2(2.2, 3.0) + uSeed*2.0)*0.62 + distance(vUv, vec2(0.5 + 0.3*sin(uSeed*9.0), 0.25))*0.55;
    float x = (A - (uBurn*1.25 - 0.08))*0.55 + (vnoise(vUv*38.0) - 0.5)*0.012;
    if(x < 0.0) discard;
    float crack = vnoise(vUv*150.0);
    col *= mix(vec3(1.0), vec3(0.76, 0.55, 0.32), exp(-x/0.11));
    col = mix(col, vec3(0.21, 0.10, 0.045), exp(-x/0.040)*0.9);
    col = mix(col, vec3(0.03, 0.02, 0.017) + 0.035*crack, smoothstep(0.024, 0.007, x));
    float pulse = 0.72 + 0.28*sin(uTime*9.0 + crack*20.0);
    float rim = exp(-x/0.0045);
    col += (vec3(1.0, 0.62, 0.20)*rim*1.6 + vec3(1.0, 0.95, 0.78)*rim*rim*1.1)*pulse + vec3(1.0, 0.38, 0.08)*exp(-x/0.035)*0.25;
  }
  gl_FragColor = vec4(col, alpha);
}`;
const SHADOW_FRAG = /* glsl */ `
precision highp float; uniform float uOpacity; varying vec2 vUv;
void main(){ vec2 d = (vUv - 0.5)*2.0; float a = smoothstep(1.0, 0.1, length(d)); gl_FragColor = vec4(0.03, 0.01, 0.03, a*a*0.62*uOpacity); }`;
const PLAIN_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const SIGIL: Record<string, number> = { humanoid: 0, beast: 1, dragon: 2, undead: 3, fiend: 4, fey: 5, giant: 6, monstrosity: 7, construct: 8, elemental: 9, celestial: 10, aberration: 11, ooze: 12, plant: 13, goblinoid: 14, party: 15 };
const SIZE: Record<string, number> = { tiny: 0.72, small: 0.86, medium: 1, large: 1.22, huge: 1.45, gargantuan: 1.7 };
const INK = '#1b1114';
const W = 384, H = 540;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
function loadImage(src: string): Promise<HTMLImageElement> { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing picture ' + src)); i.src = src; }); }

interface Slip {
  id: string; group: THREE.Group; mesh: THREE.Mesh; shadow: THREE.Mesh; u: Record<string, { value: any }>; su: Record<string, { value: any }>;
  pencil: HTMLCanvasElement; ink: HTMLCanvasElement; tp: THREE.CanvasTexture; ti: THREE.CanvasTexture; sig: string; seed: number;
  x: number; y: number; tx: number; ty: number; sc: number; tsc: number; w: number; h: number;
  inkedT: number; paintedT: number; lifeT: number; dimT: number; glowT: number; liftT: number; knock: number; knockV: number; flash: number; splashT: number; burnT: number; gone: boolean; born: number;
}

export class Figures {
  private slips = new Map<string, Slip>(); private marks: HTMLCanvasElement[] = []; private group = new THREE.Group(); private ready = false;
  private view: GameView | null = null; hover: string | null = null; acting: string | null = null;
  constructor(private lp: LivingPainting) { this.group.renderOrder = 80; lp.scene.add(this.group); }

  async load(): Promise<void> {
    const sheet = await loadImage('./kit/sigils.webp');
    try { await Promise.all([(document as any).fonts.load('italic 700 60px Fraunces'), (document as any).fonts.load('italic 500 30px Fraunces')]); } catch { /* falls back */ }
    // the sheet of marks is turned into ink once: what was dark on it is where the brush pressed
    const cw = sheet.width/4, ch = sheet.height/4;
    for (let i = 0; i < 16; i++) {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(sheet, (i % 4)*cw, Math.floor(i/4)*ch, cw, ch, 0, 0, 256, 256);
      const id = g.getImageData(0, 0, 256, 256); const d = id.data;
      for (let k = 0; k < 256*256; k++) { const l = (d[k*4]*0.299 + d[k*4 + 1]*0.587 + d[k*4 + 2]*0.114)/255; const sat = (Math.max(d[k*4], d[k*4 + 1], d[k*4 + 2]) - Math.min(d[k*4], d[k*4 + 1], d[k*4 + 2]))/255; const a = (d[k*4 + 3]/255)*Math.max(0, Math.min(1, (0.93 - l)/0.10 + sat*2.2 - 0.25)); const deep = Math.max(0, Math.min(1, (0.80 - l)/0.34)); d[k*4] = 27; d[k*4 + 1] = 17; d[k*4 + 2] = 20; d[k*4 + 3] = a*(0.66 + 0.34*deep)*255; }
      g.putImageData(id, 0, 0); this.marks.push(c);
    }
    this.ready = true;
  }

  // ------------------------------------------------------------ the paper itself
  private paper(g: CanvasRenderingContext2D, seed: number): void {
    let s = Math.floor(seed*1e6) || 1; const r = () => { s = (s*1664525 + 1013904223) >>> 0; return s/4294967296; };
    g.clearRect(0, 0, W, H);
    // torn along the top, cut down the sides
    g.beginPath(); g.moveTo(14, 26);
    for (let x = 14; x <= W - 14; x += 12) g.lineTo(x, 16 + r()*16 + (r() > 0.86 ? 10 : 0));
    for (let y = 30; y <= H - 10; y += 40) g.lineTo(W - 12 + (r() - 0.5)*4, y);
    g.lineTo(W - 16, H - 8); g.lineTo(16, H - 6);
    for (let y = H - 30; y >= 30; y -= 40) g.lineTo(12 + (r() - 0.5)*4, y);
    g.closePath();
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#f8f0dd'); gr.addColorStop(0.6, '#ece0c7'); gr.addColorStop(1, '#decfb0');
    g.save(); g.clip(); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '60,40,30' : '255,250,235'},${0.03 + r()*0.05})`; g.fillRect(r()*W, r()*H, 1 + r()*2.4, 1 + r()*1.4); }
    // the torn top shows the white of the paper, and the foot is folded forward to stand on
    g.strokeStyle = 'rgba(255,252,244,.9)'; g.lineWidth = 5; g.beginPath(); g.moveTo(14, 30); for (let x = 14; x <= W - 14; x += 9) g.lineTo(x, 24 + r()*14); g.stroke();
    const fg = g.createLinearGradient(0, H - 62, 0, H); fg.addColorStop(0, 'rgba(60,36,24,0)'); fg.addColorStop(0.18, 'rgba(60,36,24,.26)'); fg.addColorStop(0.26, 'rgba(255,250,235,.22)'); fg.addColorStop(1, 'rgba(60,36,24,.12)');
    g.fillStyle = fg; g.fillRect(0, H - 62, W, 62);
    g.restore();
  }
  private fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number): number { g.font = font(px); while (g.measureText(text).width > max && px > 20) { px -= 2; g.font = font(px); } return px; }
  private draw(sl: Slip, f: FigureView): void {
    // the pencil guess
    let g = sl.pencil.getContext('2d')!; this.paper(g, sl.seed);
    g.strokeStyle = 'rgba(70,62,66,.55)'; g.lineWidth = 3; g.setLineDash([9, 11]); g.beginPath(); g.ellipse(W/2, 232, 104, 118, 0, 0, 7); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(70,62,66,.62)'; g.textAlign = 'center'; g.font = `italic 500 150px Fraunces, Georgia, serif`; g.fillText('?', W/2, 284);
    g.font = `italic 500 34px Fraunces, Georgia, serif`; g.fillText('someone unseen', W/2, 432);
    // inked: its mark, its name, and what can be said about it
    g = sl.ink.getContext('2d')!; this.paper(g, sl.seed);
    const mark = this.marks[SIGIL[f.side === 'party' ? 'party' : f.kind] ?? 0] ?? this.marks[0];
    if (mark) g.drawImage(mark, W/2 - 132, 62, 264, 264);
    g.fillStyle = INK; g.textAlign = 'center';
    const name = f.short || f.name; this.fit(g, name, (px) => `italic 700 ${px}px Fraunces, Georgia, serif`, 64, W - 52); g.fillText(name, W/2, 392);
    const state = f.dead ? 'out of the fight' : f.down ? 'down' : f.hp ? `${f.hp.cur} of ${f.hp.max}` : f.tier === 'healthy' ? 'unhurt' : f.tier === 'hurt' ? 'hurt' : f.tier === 'bloodied' ? 'bloodied' : f.tier === 'critical' ? 'barely standing' : '';
    g.fillStyle = '#3a2a2a'; g.font = `italic 500 34px Fraunces, Georgia, serif`; g.fillText(state, W/2, 436);
    const tags = [...f.conditions, ...f.effects, f.concentration ? `holding ${f.concentration}` : '', f.dodging ? 'dodging' : '', f.stealth ? 'hidden' : ''].filter(Boolean).slice(0, 2).join(', ');
    if (tags) { this.fit(g, tags, (px) => `500 ${px}px Fraunces, Georgia, serif`, 28, W - 48); g.fillText(tags, W/2, 474); }
    if (f.ac != null || f.acRange) { g.textAlign = 'right'; g.font = `italic 700 40px Fraunces, Georgia, serif`; g.fillStyle = INK; g.fillText(f.ac != null ? String(f.ac) : `${f.acRange![0]}–${f.acRange![1]}`, W - 30, 84); g.font = `500 22px Fraunces, Georgia, serif`; g.fillText('armour', W - 30, 108); }
    for (let i = 0; i < f.notches; i++) { g.fillStyle = INK; g.fillRect(34 + i*14, 56, 6, 34); }
    sl.tp.needsUpdate = true; sl.ti.needsUpdate = true;
  }
  private make(f: FigureView): Slip {
    const pencil = document.createElement('canvas'), ink = document.createElement('canvas'); pencil.width = ink.width = W; pencil.height = ink.height = H;
    const mk = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
    const tp = mk(pencil), ti = mk(ink); const seed = Math.random();
    const foe = f.side === 'hostile';
    const u = { uPencil: { value: tp }, uInk: { value: ti }, uTime: { value: 0 }, uSeed: { value: seed }, uInked: { value: 0 }, uPainted: { value: 0 }, uLife: { value: 1 }, uBurn: { value: 0 }, uDim: { value: 0 }, uGlow: { value: 0 }, uFlash: { value: 0 }, uSplashT: { value: 0 },
      uTint: { value: new THREE.Color(foe ? '#e2343f' : '#5aa2e6') }, uSplash: { value: new THREE.Color('#ffffff') }, uSplashAt: { value: new THREE.Vector2(0.5, 0.55) }, uKnock: { value: 0 }, uWind: { value: 1 }, uLift: { value: 0 } };
    const h = 0.54, w = h*W/H; const geo = new THREE.PlaneGeometry(w, h, 6, 10); geo.translate(0, h/2, 0);       // it stands on its foot
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: SLIP_VERT, fragmentShader: SLIP_FRAG, transparent: true, depthTest: false, depthWrite: false })); mesh.renderOrder = 82; mesh.frustumCulled = false;
    const su = { uOpacity: { value: 0 } };
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w*1.5, 0.075), new THREE.ShaderMaterial({ uniforms: su, vertexShader: PLAIN_VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthTest: false, depthWrite: false })); shadow.renderOrder = 81; shadow.position.set(0.02, 0.004, 0);
    const group = new THREE.Group(); group.add(shadow, mesh); this.group.add(group);
    return { id: f.id, group, mesh, shadow, u, su, pencil, ink, tp, ti, sig: '', seed, x: 0, y: 0, tx: 0, ty: 0, sc: 0.6, tsc: 1, w, h, inkedT: 0, paintedT: 0, lifeT: 1, dimT: 0, glowT: 0, liftT: 0, knock: 0, knockV: 0, flash: 0, splashT: 0, burnT: 0, gone: false, born: -1 };
  }

  // ------------------------------------------------------------ what the fight tells it
  /** everyone who is in the fight, where they stand, and what you may aim at with the card you are holding */
  sync(view: GameView | null, held: CardView | null): void {
    this.view = view; if (!this.ready) return;
    if (!view) { for (const s of this.slips.values()) s.burnT = 1; return; }
    const zones = this.lp.place.zones ?? {};
    const byZone = new Map<string, FigureView[]>();
    for (const f of Object.values(view.figures)) { if (f.isHero) continue; const a = byZone.get(f.zoneId) ?? []; a.push(f); byZone.set(f.zoneId, a); }
    for (const [zid, figs] of byZone) {
      const z = zones[zid] ?? Object.values(zones)[0] ?? { line: [0.3, 0.62, 0.7, 0.62], scale: 1 };
      // your side stands at the near end of the line, the other side at the far end
      const mine = figs.filter((f) => f.side === 'party'), theirs = figs.filter((f) => f.side !== 'party'); const n = figs.length;
      const order = [...mine, ...theirs.reverse()];
      order.forEach((f, i) => {
        const gap = mine.length && theirs.length && i >= mine.length ? 0.6 : 0; const span = Math.max(1, n - 1 + (mine.length && theirs.length ? 0.6 : 0));
        const k = n === 1 ? 0.5 : (i + gap)/span;
        let sl = this.slips.get(f.id); if (!sl) { sl = this.make(f); this.slips.set(f.id, sl); }
        const size = (SIZE[f.size] ?? 1)*z.scale; sl.tsc = size;
        const [x, y] = this.lp.spot(z.line[0] + (z.line[2] - z.line[0])*k, z.line[1] + (z.line[3] - z.line[1])*k, 0.5); sl.tx = x; sl.ty = y;
        if (sl.born < 0) { sl.born = this.lp.time; sl.x = x; sl.y = y; sl.sc = size*0.9; }
        const sig = [f.reveal, f.short, f.tier, f.hp?.cur, f.dead, f.down, f.ac, f.acRange?.join('-'), f.conditions.join(), f.effects.join(), f.concentration, f.dodging, f.stealth, f.notches].join('|');
        if (sig !== sl.sig) { sl.sig = sig; this.draw(sl, f); }
        sl.inkedT = f.reveal >= 1 ? 1 : 0; sl.paintedT = f.reveal >= 1 ? 1 : 0; sl.lifeT = f.dead ? 0 : Math.max(0.04, f.hpFrac);
        if (f.dead) sl.burnT = 1;
        const t = held?.needsTarget ? held.targets[f.id] : null;
        sl.dimT = held?.needsTarget && !t?.legal && !f.dead ? 1 : 0; sl.glowT = t?.legal ? 1 : 0;
      });
    }
    for (const [id, sl] of this.slips) if (!view.figures[id]) sl.burnT = 1;
  }
  /** it has been hit: it rocks back and a blot of that colour lands on it */
  strike(id: string, colour: string, power = 1): void { const s = this.slips.get(id); if (!s) return; s.knockV += (2.6 + power*2.2)*(Math.random() > 0.5 ? 1 : -1); s.flash = 1; s.splashT = 0.0001; s.u.uSplash.value.set(colour); s.u.uSplashAt.value.set(0.3 + Math.random()*0.4, 0.45 + Math.random()*0.3); }
  /** it was missed: it leans out of the way */
  dodge(id: string): void { const s = this.slips.get(id); if (!s) return; s.knockV += 2.4*(Math.random() > 0.5 ? 1 : -1); }
  /** which slip is under the pointer */
  at(px: number, py: number): string | null {
    const [x, y] = this.lp.toScene(px, py); let best: string | null = null, bd = 9;
    for (const s of this.slips.values()) { if (s.gone || s.u.uBurn.value > 0.2) continue; const w = s.w*s.sc*0.5, h = s.h*s.sc; if (x > s.x - w && x < s.x + w && y > s.y && y < s.y + h) { const d = Math.abs(x - s.x); if (d < bd) { bd = d; best = s.id; } } }
    return best;
  }
  /** where a slip is in the window: its middle, its top, and how big */
  screenOf(id: string): { x: number; y: number; top: number; w: number; h: number } | null {
    const s = this.slips.get(id); if (!s) return null; const a = this.lp.toScreen(s.x, s.y + s.h*s.sc*0.5), b = this.lp.toScreen(s.x, s.y + s.h*s.sc), c = this.lp.toScreen(s.x + s.w*s.sc*0.5, s.y);
    return { x: a.x, y: a.y, top: b.y, w: (c.x - a.x)*2, h: (c.y - b.y) };
  }

  frame(dt: number, t: number): void {
    for (const [id, s] of this.slips) {
      const active = this.acting === id, hov = this.hover === id;
      s.x = damp(s.x, s.tx, 5, dt); s.y = damp(s.y, s.ty, 5, dt); s.sc = damp(s.sc, s.tsc*(active ? 1.10 : 1), 6, dt);
      const age = t - s.born; const inn = Math.min(1, age/0.5); const e = 1 - Math.pow(1 - inn, 3);
      s.group.position.set(s.x, s.y - (1 - e)*0.06, 0); s.group.scale.setScalar(s.sc*(0.86 + 0.14*e));
      (s.mesh.material as THREE.ShaderMaterial).opacity = 1;
      const u = s.u; u.uTime.value = t; u.uWind.value = this.lp.wind;
      u.uInked.value = damp(u.uInked.value, s.inkedT*Math.min(1, Math.max(0, age - 0.5)/0.9), 4, dt);
      u.uPainted.value = damp(u.uPainted.value, u.uInked.value > 0.9 ? s.paintedT : 0, 2.2, dt);
      u.uLife.value = damp(u.uLife.value, s.lifeT, 2.4, dt);
      u.uDim.value = damp(u.uDim.value, s.dimT, 8, dt); u.uGlow.value = damp(u.uGlow.value, s.glowT*(hov ? 2.2 : 1), 8, dt);
      u.uLift.value = damp(u.uLift.value, (hov && s.dimT < 0.5 ? 1 : 0) + (s.glowT > 0.5 ? 0.35 : 0) + (active ? 0.5 : 0), 10, dt);
      s.knockV += (-s.knock*90 - s.knockV*7)*dt; s.knock += s.knockV*dt; u.uKnock.value = s.knock;
      s.flash = damp(s.flash, 0, 9, dt); u.uFlash.value = s.flash;
      if (s.splashT > 0) { s.splashT += dt; u.uSplashT.value = s.splashT; }
      if (s.burnT > 0 && u.uInked.value >= 0 ) { u.uBurn.value = Math.min(1, u.uBurn.value + dt/1.5); if (u.uBurn.value >= 1 && !s.gone) { s.gone = true; this.group.remove(s.group); s.tp.dispose(); s.ti.dispose(); (s.mesh.material as THREE.Material).dispose(); this.slips.delete(id); continue; } }
      s.su.uOpacity.value = e*(1 - u.uBurn.value);
      // embers lift off a burning slip
      if (u.uBurn.value > 0.02 && u.uBurn.value < 0.95 && Math.random() < dt*40) this.lp.emit(s.x + (Math.random() - 0.5)*s.w*s.sc, s.y + Math.random()*s.h*s.sc, (Math.random() - 0.5)*0.4, 0.2 + Math.random()*0.4);
    }
  }
  dispose(): void { this.lp.scene.remove(this.group); }
}
