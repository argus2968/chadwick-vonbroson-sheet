// Pictures drawn at run time: a card's face with its words painted in, a banner, the character slip.
// The painting under each comes from the fixed kit; every word and number is live.
import * as THREE from 'three';
import type { CardView, FigureView, HeroView } from '../game/types';
import type { El } from '../poc/elements';

const cache = new Map<string, HTMLImageElement>();
export function img(src: string): Promise<HTMLImageElement> {
  const c = cache.get(src); if (c) return Promise.resolve(c);
  return new Promise((res) => { const i = new Image(); i.onload = () => { cache.set(src, i); res(i); }; i.onerror = () => res(i); i.src = src; });
}
export const got = (src: string): HTMLImageElement | null => cache.get(src) ?? null;
const SERIF = 'Fraunces, Georgia, serif';
/** which kit of pictures is on the table, and how words are lettered in it */
export const KIT = { dir: 'kit', print: false };
export const kp = (name: string): string => `./${KIT.dir}/${name}`;
const fnt = (spec: string): string => (KIT.print ? spec.replace(/\b[1-9]00\b/, '900 extra-condensed').replace(/(\d+)px/, (_m, n) => `${Math.round(Number(n) * 1.2)}px`).replace(SERIF, 'Archivo, "Arial Narrow", sans-serif') : spec);
function pen(g: CanvasRenderingContext2D): void { if (KIT.print) { try { (g as any).fontStretch = 'extra-condensed'; } catch { /* older browsers letter it at normal width */ } } }
/** lettering: in print every word gets a black keyline */
function ink(g: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  if (KIT.print) { const sc = g.shadowColor, fs = g.fillStyle; g.shadowColor = 'transparent'; g.lineJoin = 'round'; g.lineWidth = Math.max(6, parseInt(g.font.match(/(\d+)px/)?.[1] ?? '40', 10) * 0.16); g.strokeStyle = '#0a0508'; g.strokeText(text, x, y); g.fillStyle = fs; g.fillText(text, x, y); g.shadowColor = sc; }
  else g.fillText(text, x, y);
}
function tex(c: HTMLCanvasElement): THREE.CanvasTexture { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
function cover(g: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, w: number, h: number) {
  if (!im.width) return; const s = Math.max(w / im.width, h / im.height); const sw = w / s, sh = h / s; g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h);
}
function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(' '); const lines: string[] = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}

/** a card: the painted face for its element, a paper border, and the words painted into it */
export function cardTexture(c: { name: string; big: string; small: string; note: string; cost: string }, el: El, hue: number): THREE.CanvasTexture {
  const W = 600, H = 900; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!; pen(g);
  // the paper it is printed on
  g.fillStyle = KIT.print ? '#f4ecd8' : '#eadfc6'; g.fillRect(0, 0, W, H);
  if (KIT.print) { g.strokeStyle = '#0a0508'; g.lineWidth = 16; g.strokeRect(0, 0, W, H); }
  const B = 22;
  g.save(); g.beginPath(); g.roundRect(B, B, W - B * 2, H - B * 2, 14); g.clip();
  const face = got(kp(`card_${el}.webp`));
  if (face) { if (hue) g.filter = `hue-rotate(${hue}deg) saturate(1.15)`; cover(g, face, B, B, W - B * 2, H - B * 2); g.filter = 'none'; }
  // room for the words: the top is quietened
  const top = g.createLinearGradient(0, B, 0, H * 0.46); top.addColorStop(0, 'rgba(10,6,8,.78)'); top.addColorStop(0.55, 'rgba(10,6,8,.42)'); top.addColorStop(1, 'rgba(10,6,8,0)');
  g.fillStyle = top; g.fillRect(B, B, W - B * 2, H * 0.46);
  const bot = g.createLinearGradient(0, H * 0.68, 0, H - B); bot.addColorStop(0, 'rgba(10,6,8,0)'); bot.addColorStop(1, 'rgba(10,6,8,.8)');
  g.fillStyle = bot; g.fillRect(B, H * 0.68, W - B * 2, H * 0.32);
  g.restore();
  g.strokeStyle = KIT.print ? '#0a0508' : 'rgba(20,12,14,.55)'; g.lineWidth = KIT.print ? 7 : 2; g.beginPath(); g.roundRect(B, B, W - B * 2, H - B * 2, 14); g.stroke();
  g.strokeStyle = 'rgba(239,230,210,.38)'; g.lineWidth = 2; g.beginPath(); g.roundRect(B + 16, B + 16, W - B * 2 - 32, H - B * 2 - 32, 8); g.stroke();
  // the words
  g.fillStyle = '#f6eedb'; g.textBaseline = 'alphabetic'; g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 14; g.shadowOffsetY = 3;
  let y = B + 64;
  if (c.big) {
    g.font = fnt(`italic 600 124px ${SERIF}`); ink(g, c.big, B + 40, B + 138);
    const bw = g.measureText(c.big).width;
    if (c.small) { g.font = fnt(`italic 500 40px ${SERIF}`); g.fillStyle = 'rgba(246,238,219,.92)'; ink(g, c.small.toLowerCase(), B + 40 + bw + 18, B + 134); g.fillStyle = '#f6eedb'; }
    y = B + 214;
  } else y = B + 104;
  g.font = fnt(`600 58px ${SERIF}`);
  for (const ln of wrap(g, c.name, W - B * 2 - 80).slice(0, 2)) { ink(g, ln, B + 40, y); y += 64; }
  if (c.note) {
    g.font = fnt(`italic 500 44px ${SERIF}`); g.fillStyle = 'rgba(246,238,219,.96)';
    const lines = wrap(g, c.note.replace(/\s*·\s*/g, ', ').replace(/^(Action|Bonus|Reaction|Move), /i, ''), W - B * 2 - 170).slice(0, 2);
    let ny = H - B - 46 - (lines.length - 1) * 50; for (const ln of lines) { ink(g, ln, B + 40, ny); ny += 50; }
  }
  g.shadowColor = 'transparent';
  const tok = got(kp(`tok_${c.cost === 'bonus' ? 'tri' : c.cost === 'reaction' ? 'gem' : 'seal'}.webp`));
  if (tok && tok.width && c.cost !== 'free') { const s = 92 / Math.max(tok.width, tok.height); g.drawImage(tok, W - B - 36 - tok.width * s, H - B - 34 - tok.height * s, tok.width * s, tok.height * s); }
  return tex(cv);
}

const SIGIL: Record<string, number> = { humanoid: 0, beast: 1, dragon: 2, undead: 3, fiend: 4, fey: 5, giant: 6, monstrosity: 7, construct: 8, elemental: 9, celestial: 10, aberration: 11, ooze: 12, plant: 13, goblinoid: 14, party: 15 };
/** a banner: cloth in its side's colour, the sigil of its kind, its name painted across the top */
export function bannerTexture(f: FigureView, known: boolean): THREE.CanvasTexture {
  const W = 512, H = 800; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!; pen(g);
  const foe = f.side === 'hostile';
  const cloth = got(kp(`cloth_${!known ? 'raw' : foe ? 'foe' : 'ally'}.webp`));
  if (cloth && cloth.width) cover(g, cloth, 0, 0, W, H);
  else {
    const base = foe ? ['#7c1420', '#4a0b14', '#a8202c'] : ['#1d5a58', '#0f3534', '#2f8a84'];
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, base[2]); gr.addColorStop(0.45, base[0]); gr.addColorStop(1, base[1]);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  if (known) {
    // its name, painted across the top
    const band = g.createLinearGradient(0, 0, 0, 200); band.addColorStop(0, 'rgba(10,6,8,.62)'); band.addColorStop(0.78, 'rgba(10,6,8,.5)'); band.addColorStop(1, 'rgba(10,6,8,0)');
    g.fillStyle = band; g.fillRect(0, 0, W, 200);
    g.fillStyle = '#f6ead0'; g.textAlign = 'center'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
    const name = f.isHero ? 'You' : f.short;
    let fs = 96; g.font = fnt(`italic 700 ${fs}px ${SERIF}`); while (g.measureText(name).width > W - 84 && fs > 44) { fs -= 4; g.font = fnt(`italic 700 ${fs}px ${SERIF}`); }
    ink(g, name, W / 2, 128);
  }
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; g.shadowOffsetY = 5;
  // the sigil of its kind
  const sheet = got(kp('sigils.webp'));
  if (sheet && sheet.width && known) {
    const idx = SIGIL[foe ? f.kind : 'party'] ?? SIGIL.humanoid; const cw = sheet.width / 4, ch = sheet.height / 4;
    const S = 350; const sx = (idx % 4) * cw, sy = Math.floor(idx / 4) * ch;
    if (KIT.print) {
      // print: the sigil gets a heavy black keyline, stamped round it
      const tc = document.createElement('canvas'); tc.width = tc.height = S; const tg = tc.getContext('2d')!; tg.drawImage(sheet, sx, sy, cw, ch, 0, 0, S, S); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#0a0508'; tg.fillRect(0, 0, S, S);
      g.shadowColor = 'transparent'; for (let k = 0; k < 12; k++) { const a2 = (k / 12) * Math.PI * 2; g.drawImage(tc, (W - S) / 2 + Math.cos(a2) * 9, 222 + Math.sin(a2) * 9); }
      g.filter = 'saturate(0.2) brightness(1.5) contrast(1.3)'; g.drawImage(sheet, sx, sy, cw, ch, (W - S) / 2, 222, S, S); g.filter = 'none';
    } else g.drawImage(sheet, sx, sy, cw, ch, (W - S) / 2, 222, S, S);
  }
  g.shadowColor = 'transparent'; g.shadowOffsetY = 0;
  g.textAlign = 'left';
  return tex(cv);
}

/** your own slip of paper: name, hit points, armour class, what you are holding */
export function sheetTexture(h: HeroView): THREE.CanvasTexture {
  const paper = got(kp('paper.webp')); const W = 720, H = paper && paper.width ? Math.round(720 * paper.height / paper.width) : 960;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!; pen(g);
  if (paper && paper.width) g.drawImage(paper, 0, 0, W, H); else { g.fillStyle = '#eadfc6'; g.fillRect(0, 0, W, H); }
  const ink = '#1b1114'; g.fillStyle = ink; g.textBaseline = 'alphabetic';
  const L = 100, R = W - 96;
  let fs = 60; g.font = fnt(`600 ${fs}px ${SERIF}`); while (g.measureText(h.name).width > R - L && fs > 34) { fs -= 2; g.font = fnt(`600 ${fs}px ${SERIF}`); }
  g.fillText(h.name, L, 150);
  let y = 318;
  const hurt = h.hp <= h.maxHp / 2;
  g.fillStyle = hurt ? '#a8202c' : ink; g.font = fnt(`italic 700 200px ${SERIF}`); g.fillText(String(h.hp), L - 8, y);
  const hw = g.measureText(String(h.hp)).width;
  g.fillStyle = '#3a2a2c'; g.font = fnt(`italic 600 136px ${SERIF}`); g.fillText(String(h.ac), L + hw + 64, y);
  g.fillStyle = '#5a4a42'; g.font = fnt(`italic 500 44px ${SERIF}`); g.fillText(`of ${h.maxHp}`, L, y + 56); g.fillText('armour', L + hw + 70, y + 56);
  // the ink bar
  y += 88; g.fillStyle = 'rgba(27,17,20,.16)'; g.beginPath(); g.roundRect(L, y, R - L, 20, 10); g.fill();
  g.fillStyle = hurt ? '#a8202c' : ink; g.beginPath(); g.roundRect(L, y, Math.max(12, (R - L) * (h.hp / h.maxHp)), 20, 10); g.fill();
  // (the three tokens lie on the paper here)
  y = 680; g.fillStyle = '#3a2a2c'; g.font = fnt(`italic 500 46px ${SERIF}`);
  const states = [`${h.move.walk} ft to move`, ...h.states.slice(0, 2).map((s) => s.label), h.concentration ? `Holding ${h.concentration}` : ''].filter(Boolean);
  for (const s of states.slice(0, 3)) { g.fillText(s, L, y); y += 54; }
  // pools as dots
  y += 6; g.font = fnt(`italic 500 40px ${SERIF}`);
  let x = L;
  for (const p of h.pools.slice(0, 4)) {
    const w = g.measureText(p.name).width + 18 + p.max * 28 + 30;
    if (x + w > R + 20) { x = L; y += 52; }
    if (y > H - 60) break;
    g.fillStyle = '#5a4a42'; g.fillText(p.name, x, y); let dx = x + g.measureText(p.name).width + 18;
    for (let i = 0; i < p.max; i++) { g.beginPath(); g.arc(dx + 9, y - 12, 9, 0, 7); if (i < p.cur) { g.fillStyle = ink; g.fill(); } else { g.strokeStyle = 'rgba(27,17,20,.6)'; g.lineWidth = 2.5; g.stroke(); } dx += 28; }
    x += w;
  }
  return tex(cv);
}

/** a word written on the table in chalk, for the tokens */
export function chalk(text: string, size = 64): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const g = cv.getContext('2d')!; pen(g);
  g.font = fnt(`italic 500 ${size}px ${SERIF}`); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(243,231,204,.92)'; g.fillText(text, 256, 68);
  const t = tex(cv); return t;
}
/** a normal map made from a painting: the light catches the ridges of the brushwork */
export function normalFrom(im: HTMLImageElement, size = 1024, strength = 2.2): THREE.CanvasTexture {
  const w = size, h = Math.round(size * (im.height / Math.max(1, im.width)) ) || size;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d')!; pen(g);
  g.filter = 'blur(1.2px)'; g.drawImage(im, 0, 0, w, h); g.filter = 'none';
  const d = g.getImageData(0, 0, w, h); const src = d.data; const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
  const out = g.createImageData(w, h); const o = out.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xl = L[y * w + Math.max(0, x - 1)], xr = L[y * w + Math.min(w - 1, x + 1)], yu = L[Math.max(0, y - 1) * w + x], yd = L[Math.min(h - 1, y + 1) * w + x];
    let nx = (xl - xr) * strength, ny = (yd - yu) * strength, nz = 1; const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const k = (y * w + x) * 4; o[k] = (nx * 0.5 + 0.5) * 255; o[k + 1] = (ny * 0.5 + 0.5) * 255; o[k + 2] = (nz * 0.5 + 0.5) * 255; o[k + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
