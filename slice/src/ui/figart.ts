// Where each figure's head sits in its picture, for banners and scraps.
import artJson from '../art.json';
const ART = artJson as unknown as { fig: Record<string, Record<string, { w: number; h: number; feetX: number; headX: number }>> };
const HEAD: Record<string, { y: number; s: number; x?: number }> = {
  hero: { y: 0.075, s: 0.14, x: 0.575 }, harker: { y: 0.095, s: 0.15, x: 0.4 }, cutthroat: { y: 0.1, s: 0.155 }, garrick: { y: 0.12, s: 0.19 }, melanie: { y: 0.075, s: 0.125 }, goblin: { y: 0.4, s: 0.3, x: 0.47 },
};
export const figUrl = (art: string, pose = 'ready') => `./art/fig/${ART.fig[art] ? art : 'hero'}_${pose}.webp`;
/** CSS background that shows just the head, for a box w by h pixels */
export function headStyle(art: string, w: number, h: number): string {
  const key = ART.fig[art] ? art : 'hero';
  const m = ART.fig[key].ready; const hd = HEAD[key] ?? { y: 0.1, s: 0.15 };
  const scale = (w * 1.0) / (hd.s * m.h);
  const bw = m.w * scale, bh = m.h * scale;
  const bx = w / 2 - (hd.x ?? m.headX) * bw, by = h * 0.44 - hd.y * bh;
  return `background-image:url(${figUrl(key)});background-size:${bw.toFixed(0)}px ${bh.toFixed(0)}px;background-position:${bx.toFixed(0)}px ${by.toFixed(0)}px;background-repeat:no-repeat;`;
}
export const tierFilter = (reveal: number, ink: boolean): string => (reveal <= 0 ? 'brightness(0) invert(.92) opacity(.55)' : reveal === 1 || ink ? 'grayscale(1) contrast(1.3) brightness(.92) sepia(.22)' : 'none');
