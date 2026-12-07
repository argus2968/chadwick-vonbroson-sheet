// Proof, BRIEF-M3 section 3: Grimoire small-text contrast measured from pixels (the vellum is an
// image, so the DOM probe cannot see the ground). For each small text box: the text colour against
// the commonest pixel colour in its box. Writes boxes + frames for b34-grimoire-pixels.py.
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'brief-3-4');
const browser = await chromium.launch({ headless: true });
const all = {};
for (const state of ['rest', 'i', 's', 'f', 'j', 'l']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: /^Grimoire theme/ }).click();
  await page.waitForTimeout(800);
  if (state !== 'rest') { await page.keyboard.press(state); await page.waitForTimeout(900); }
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  const boxes = await page.evaluate((scope) => {
    const o = [];
    for (const el of document.querySelectorAll(scope)) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || el.closest('[aria-hidden="true"], .sr-only, .sun, button:disabled')) continue;
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      if (fs >= 18.66 || (fs >= 14 && Number(cs.fontWeight) >= 700) || Number(cs.opacity) < 0.9 || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.top < 0 || r.bottom > innerHeight) continue;
      const top = document.elementFromPoint(r.left + Math.min(r.width / 2, 6), r.top + r.height / 2);
      if (!top || !(top === el || el.contains(top) || top.contains(el))) continue;
      o.push({ x: r.left, y: r.top, w: r.width, h: r.height, color: cs.color, fs, text: el.textContent.trim().slice(0, 30), cls: String(el.className).split(' ')[0] });
    }
    return o;
  }, state === 'rest' ? '.sheet *' : '.insert *');
  const file = `grimoire-px-${state}.png`;
  await page.screenshot({ path: path.join(out, file) });
  all[file] = boxes;
  await ctx.close();
}
writeFileSync(path.join(out, 'grimoire-px-boxes.json'), JSON.stringify(all));
await browser.close();
