// The layout and contrast check of the play screen, as scripts/shots.mjs runs it, in a form other
// frame scripts can import (scripts/shots-colour.mjs runs it on every theme and every state).
//
//   const res = await check(page);   // { hscroll, clipped, small, contrast }
//   const fails = failuresOf(res);   // lines to print; empty when the frame passes
//
// What it measures, in the page:
//   - no sideways scroll of the page
//   - no text container whose content is wider than its box (scrollWidth > clientWidth)
//   - no text rendered under 11 px (computed size times any transform on the way up)
//   - small text at 4.5:1 or better against the solid fill under it. Screens, gradients and the
//     sun's performance are not measured; disabled controls are exempt.
export const check = (page) =>
  page.evaluate(() => {
    const res = { hscroll: null, clipped: [], small: [], contrast: [] };
    const app = document.querySelector('.app');
    const over = Math.max(app ? app.scrollWidth - app.clientWidth : 0, document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) res.hscroll = `page scrolls sideways by ${over}px`;
    const label = (el) => {
      const c = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : el.tagName.toLowerCase();
      return `${c} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    };
    const visible = (el) => {
      if (el.closest('[aria-hidden="true"], .sr-only')) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
    };
    const texts = [...document.querySelectorAll('.sheet *, .insert *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visible(el));
    for (const el of texts) {
      const cs = getComputedStyle(el);
      // the scale of every transform on the way up (rotations count as 1)
      let scale = 1;
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const t = getComputedStyle(a).transform;
        if (!t || t === 'none') continue;
        const m = new DOMMatrixReadOnly(t);
        scale *= Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
      }
      const px = parseFloat(cs.fontSize) * scale;
      if (px < 10.95 && res.small.length < 12) res.small.push(`${px.toFixed(1)}px ${label(el)}`);
      const block = cs.display !== 'inline' && cs.display !== 'contents';
      if (block && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && res.clipped.length < 12) res.clipped.push(`${el.scrollWidth} in ${el.clientWidth} ${label(el)}`);
    }
    // contrast of text against what is printed under it: the topmost solid fill under the text's
    // start (pointer events are switched on everywhere for the probe, so slabs and plates count)
    const probe = document.createElement('style');
    probe.textContent = '*{pointer-events:auto!important}';
    document.head.append(probe);
    // rgb(...) and, for a colour made with color-mix, color(srgb r g b / a) with channels 0 to 1
    const rgb = (c) => {
      const s = c.match(/color\(srgb ([^)]+)\)/);
      if (s) {
        const [r, g, b, a = 1] = s[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255), a };
      }
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r, g, b, a };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const seen = new Set();
    for (const el of texts) {
      if (el.closest('.sun, .verdict, .imp, button:disabled, [aria-disabled="true"]')) continue;
      const cs = getComputedStyle(el);
      const fg = rgb(cs.color);
      if (!fg || fg.a < 0.5 || Number(cs.opacity) < 0.9) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + Math.min(r.width / 2, 6);
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      let bg = null;
      const stack = document.elementsFromPoint(x, y);
      // covered by something else (a panel over the sheet): not what is seen
      if (!stack.length || !(stack[0] === el || el.contains(stack[0]) || stack[0].contains(el))) continue;
      for (const under of stack) {
        if (under !== el && el.contains(under)) continue; // a mark or dot inside the text
        if (under instanceof SVGElement) break; // printed on a drawn shape: not measured
        const ub = getComputedStyle(under);
        const c = rgb(ub.backgroundColor);
        if (c && c.a > 0.9 && ub.backgroundImage === 'none') {
          bg = c;
          break;
        }
        if (ub.backgroundImage !== 'none' && !ub.backgroundImage.startsWith('url')) break; // a screen or gradient: not measured
      }
      if (!bg) continue;
      const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const key = label(el) + cs.color;
      if (ratio < 4.5 && !seen.has(key) && res.contrast.length < 20) {
        seen.add(key);
        res.contrast.push(`${ratio.toFixed(2)}:1 ${label(el)} ${cs.color} on rgb(${bg.r}, ${bg.g}, ${bg.b})`);
      }
    }
    probe.remove();
    return res;
  });

/** The failures of one checked frame, as lines to print. */
export function failuresOf(res) {
  const fails = [];
  if (res.hscroll) fails.push(res.hscroll);
  if (res.clipped.length) fails.push(`text wider than its box:\n      ${res.clipped.join('\n      ')}`);
  if (res.small.length) fails.push(`text under 11px:\n      ${res.small.join('\n      ')}`);
  if (res.contrast.length) fails.push(`text under 4.5:1 contrast:\n      ${res.contrast.join('\n      ')}`);
  return fails;
}
