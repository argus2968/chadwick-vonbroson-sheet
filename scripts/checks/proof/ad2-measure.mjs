// Art director r2: numbers behind the visual faults (overlaps, truncation, small type), at 1280 x 1300.
//   node scripts/checks/proof/ad2-measure.mjs [theme]
import { launch, open, faces, card } from './ad2-lib.mjs';

const theme = process.argv[2] ?? 'paper';
const browser = await launch();
const { page } = await open(browser, { w: 1280, h: 1300, theme, touch: false });

/** Elements whose text is cut: ellipsis in effect, or their text overflowing their own box. */
const cut = (scope) =>
  page.evaluate((sel) => {
    const out = [];
    for (const e of document.querySelectorAll(`${sel} *`)) {
      if (e.children.length) continue;
      const t = e.textContent.trim();
      if (!t) continue;
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (r.width < 2) continue;
      const ell = cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1;
      const over = (cs.overflow === 'hidden' || cs.overflowX === 'hidden') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2);
      if (ell || over) out.push(`${e.className || e.tagName}: "${t.slice(0, 40)}" ${Math.round(r.width)}px ${ell ? 'ellipsis' : 'clipped'}`);
    }
    return out;
  }, scope);

/** Pairs among `sels` whose boxes overlap by more than 4 px each way. */
const overlaps = (sels) =>
  page.evaluate((list) => {
    const items = [];
    for (const s of list) for (const e of document.querySelectorAll(s)) {
      const r = e.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) items.push({ s, t: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 28), r });
    }
    const out = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].r;
      const b = items[j].r;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 4 && h > 4) out.push(`${items[i].s} "${items[i].t}" x ${items[j].s} "${items[j].t}": ${Math.round(w)} x ${Math.round(h)} px`);
    }
    return out;
  }, sels);

const small = (scope) =>
  page.evaluate((sel) => {
    const sizes = {};
    for (const e of document.querySelectorAll(`${sel} *`)) {
      if (e.children.length || !e.textContent.trim()) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2) continue;
      const px = Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10;
      (sizes[px] ??= []).push(e.textContent.trim().slice(0, 18));
    }
    return Object.entries(sizes).sort((a, b) => a[0] - b[0]).slice(0, 5).map(([px, l]) => `${px}px x${l.length} e.g. ${l.slice(0, 3).join(' | ')}`);
  }, scope);

const rect = (sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 50) };
  }, sel);

console.log('== REST');
console.log('cut text in the hand:', JSON.stringify(await cut('.hand'), null, 1));
console.log('cut text under the disc:', JSON.stringify(await cut('.tdeck__under'), null, 1));
console.log('smallest type in the hand:', JSON.stringify(await small('.hand'), null, 1));
console.log('smallest type on the stage:', JSON.stringify(await small('.ev'), null, 1));
console.log('card sizes:', JSON.stringify(await page.evaluate(() => [...new Set([...document.querySelectorAll('.tcard')].map((c) => `${Math.round(c.getBoundingClientRect().width)}x${Math.round(c.getBoundingClientRect().height)}`))])));
console.log('cards in the hand:', await page.locator('.tcard').count());
console.log('stage rest ring:', JSON.stringify(await rect('.dock')), 'stage', JSON.stringify(await rect('.ev')));

console.log('== MISS, second window');
await faces(page, [[7, 20]]);
await card(page, '+1 Rapier').click();
await page.waitForTimeout(1900);
await page.locator('[data-judge="miss"]').click();
await page.waitForTimeout(1500);
console.log('cut text on the stage:', JSON.stringify(await cut('.ev'), null, 1));
console.log('offers:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.offer')].map((o) => ({ w: Math.round(o.getBoundingClientRect().width), text: o.textContent.replace(/\s+/g, ' ').trim() })))));

console.log('== THEIR TURN');
await page.locator('.endturn').click();
await page.waitForTimeout(800);
console.log('stage children that collide (rest):', JSON.stringify(await overlaps(['.ev__body [class*="against"]', '.ev__body [class*="dmg"]', '.ev__body [class*="damage"]', '.ev__body label', '.ev__body input']), null, 1));
await page.locator('[data-hotkey="d"]').first().fill('23');
await page.locator('[data-incoming-damage]').first().fill('18');
await page.waitForTimeout(500);
console.log('take:', JSON.stringify(await rect('.go--take')), 'target column:', JSON.stringify(await rect('.tgt')), 'stage:', JSON.stringify(await rect('.ev')), 'body:', JSON.stringify(await rect('.ev__body')));
console.log('answers:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.answer')].map((a) => {
  const r = a.getBoundingClientRect();
  const kids = [...a.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().right));
  return { text: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 30), right: Math.round(r.right), buttonsRight: kids };
}))));
console.log('take x target facts:', JSON.stringify(await overlaps(['.go--take', '.tgt .fact', '.tgt__head']), null, 1));
console.log(page.errs.length ? 'ERRORS ' + page.errs.slice(0, 3).join(' | ') : 'no console errors');
await browser.close();
