// in-page helpers injected as a string
export const helpers = `
window.__rgb = (c) => { const k = document.createElement('canvas'); k.width = k.height = 1; const x = k.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,1,1); x.fillStyle = c; x.fillRect(0,0,1,1); return [...x.getImageData(0,0,1,1).data]; };
window.__lum = (c) => { const m = __rgb(c); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
window.__ratio = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
window.__bg = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage && s.backgroundImage !== 'none' && !/url/.test(s.backgroundImage)) return { c: s.backgroundColor, img: s.backgroundImage.slice(0,80), from: e.className }; const c = s.backgroundColor; if (c && !/rgba\(.*,\s*0\)$/.test(c) && c !== 'transparent') return { c, from: e.className }; } return { c: 'rgb(255,255,255)', from: 'none' }; };
window.__cr = (el) => { const s = getComputedStyle(el); const bg = __bg(el); return { color: s.color, bg: bg.c, from: bg.from, img: bg.img, ratio: +__ratio(s.color, bg.c).toFixed(2), opacity: s.opacity, font: s.fontSize }; };
`;
// pixel contrast of an element's box: luminance of 5th and 95th percentile pixels
export async function pixelContrast(page, locatorOrBox) {
  const box = locatorOrBox.x !== undefined ? locatorOrBox : await locatorOrBox.boundingBox();
  const buf = await page.screenshot({ clip: { x: box.x, y: box.y, width: Math.max(1, box.width), height: Math.max(1, box.height) } });
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; const L = [];
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    for (let i = 0; i < d.length; i += 4) L.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]));
    L.sort((a, b) => a - b); const lo = L[Math.floor(L.length * 0.05)], hi = L[Math.floor(L.length * 0.95)];
    return +(((hi + 0.05) / (lo + 0.05))).toFixed(2);
  }, buf.toString('base64'));
}
