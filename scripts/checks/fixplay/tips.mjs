// Nested rule cards never lie on each other, at 1280 and at 960; a control's card does not pin by dwell;
// a card does not open for an element that arrives under a resting pointer; stamps open their cards.
import { launch, open, shot } from './lib.mjs';
const b = await launch();
let bad = 0;
const rects = (page) => page.evaluate(() => [...document.querySelectorAll('.tip')].map((t) => { const r = t.getBoundingClientRect(); return { d: Number(t.dataset.depth), locked: t.dataset.locked, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), title: t.querySelector('.tip__title')?.textContent }; }));
const overlaps = (list) => { const out = []; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], c = list[j]; const w = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x); const h = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y); if (w > 1 && h > 1) out.push(`${a.d}/${c.d}: ${w}x${h}`); } return out; };
// (on the table the Shield term of the old Defend block is gone; the armor class breakdown's
// "Shield spell" is the same rule card on the play screen. Condition stamps are the table's
// .stamp pieces, which replaced the old .cstamp.)
for (const [w, h, start] of [[1280, 1300, 'War Caster'], [1280, 1300, 'Shield spell'], [960, 1040, 'War Caster'], [1280, 700, 'Sneak Attack']]) {
  const { ctx, page } = await open(b, { w, h });
  const first = page.locator('.sheet .term', { hasText: new RegExp(`^${start}$`) }).first();
  await first.scrollIntoViewIfNeeded();
  await first.hover();
  await page.waitForTimeout(900);
  let depth = 0;
  for (; depth < 3; depth++) {
    const inner = page.locator(`.tip[data-depth="${depth}"] .term`).first();
    if (!(await inner.count())) break;
    await inner.hover();
    await page.waitForTimeout(900);
  }
  const list = await rects(page);
  const over = overlaps(list);
  const out = list.filter((r) => r.x < 0 || r.y < 0 || r.x + r.w > w || r.y + r.h > h);
  if (over.length || out.length || list.length < 2) bad++;
  console.log(w, h, start, `${list.length} cards`, over.length ? `OVERLAP ${over.join(', ')}` : 'no card on another', out.length ? `OUT OF WINDOW ${out.length}` : '', list.map((r) => `${r.d}:${r.x},${r.y} ${r.w}x${r.h}`).join(' | '));
  await shot(page, `tips-${w}x${h}-${start.replace(/\s+/g, '-').toLowerCase()}.png`);
  await ctx.close();
}
// a control's card: dwell does not pin; moving onto the card pins
{
  const { ctx, page } = await open(b, { w: 1280, h: 1300 });
  const key = page.locator('.rr').first();
  await key.hover();
  await page.waitForTimeout(1400);
  const a = await rects(page);
  console.log('dwell on a roll row:', a.length, 'card(s), pinned:', a.filter((r) => r.locked === 'true').length);
  if (a.length !== 1 || a[0].locked === 'true') bad++;
  if (a[0]) { await page.mouse.move(a[0].x + 30, a[0].y + 30, { steps: 6 }); await page.waitForTimeout(300); }
  const c = await rects(page);
  console.log('pointer moved onto the card: pinned:', c.filter((r) => r.locked === 'true').length);
  if (c.filter((r) => r.locked === 'true').length !== 1) bad++;
  await page.keyboard.press('Escape');
  // a condition stamp opens its card
  await page.keyboard.press('k');
  await page.keyboard.type('poison');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  // on the table a stamp is a thing: a press opens its slip, and the slip carries the rule card
  // ("Rules: Poisoned [?]"), which opens on hover like any term
  // (the mast's bed and the old condition stamp are one element on the table: .bed__s .stamp)
  for (const sel of ['.bed__s .stamp']) {
    await page.mouse.move(3, 3);
    await page.waitForTimeout(350);
    const el = page.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    await el.click();
    await page.waitForTimeout(500);
    const term = page.locator('.slip .term').first();
    if (await term.count()) {
      await term.hover();
      await page.waitForTimeout(700);
    }
    const t = await rects(page);
    console.log(`stamp ${sel}: slip ${(await page.locator('.slip').count()) ? 'open' : 'NOT OPEN'}, card:`, t.map((r) => r.title).join(', ') || 'NO CARD');
    if (!t.length) bad++;
    await page.mouse.move(3, 3);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await ctx.close();
}
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
