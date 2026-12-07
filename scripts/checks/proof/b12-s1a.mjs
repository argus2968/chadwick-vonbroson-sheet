import { launch, open, ui, faces, shots } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
const { page } = await open(b, { w: 1280, h: 1300 });
const rows = await page.$$eval('.atks > li.atk', (ls) => ls.map((l) => ({ name: l.querySelector('.atk__name')?.textContent, weapon: l.querySelector('.atk__weapon')?.textContent ?? '', go: l.querySelector('.atk__go')?.getAttribute('aria-label'), dmg: l.querySelector('.dmgbtn')?.getAttribute('aria-label'), dmgText: l.querySelector('.dmg')?.textContent })));
console.log(JSON.stringify(rows, null, 1));
// hit-testing
const hit = await page.evaluate(() => [...document.querySelectorAll('.atks > li.atk')].map((l) => {
  const pt = (el) => { const r = el.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e ? (e.closest('.atk__go') ? 'atk__go' : e.closest('.term') ? 'term' : e.className?.baseVal ?? e.className) : null; };
  return { name: pt(l.querySelector('.atk__name')), num: pt(l.querySelector('.tohit__n')), tile: pt(l.querySelector('.atk__tile')), fn: l.querySelector('.atk__fn') ? pt(l.querySelector('.atk__fn')) : 'none', l2: l.querySelector('.atk__l2') ? pt(l.querySelector('.atk__l2')) : '', l3: l.querySelector('.atk__l3') ? pt(l.querySelector('.atk__l3')) : '' , modes: l.querySelector('.modes') ? pt(l.querySelector('.modes__m')) : '' };
}));
console.log('hit', JSON.stringify(hit));
const atkY = () => page.evaluate(() => document.querySelector('.atks').getBoundingClientRect().y);
const y0 = await atkY();
// click each name, then damage
const res = [];
const n = rows.length;
for (let i = 0; i < n; i++) {
  const li = page.locator('.atks > li.atk').nth(i);
  await faces(page, [[12, 20]]);
  const box = await li.locator('.atk__name').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(900);
  const u1 = await ui(page);
  const yAfter = await atkY();
  // hover the name for a while (card pin?)
  await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2);
  await page.waitForTimeout(1200);
  const cards = await page.$$eval('[role=dialog], .tip, .rulecard, .card--rule', (e) => e.filter(x=>x.getBoundingClientRect().height>0).map((x) => x.className + ' ' + (x.getAttribute('data-pinned') ?? '')));
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  await li.locator('.dmgbtn').click();
  await page.waitForTimeout(900);
  const u2 = await ui(page);
  res.push({ row: rows[i].name, hitTitle: u1.lastRoll?.title, hitTotal: u1.lastRoll?.total, hitDetail: (u1.lastRoll?.detail ?? '').slice(0, 160), dy: Math.round(yAfter - y0), cardsAfterHover: cards, dmgTitle: u2.lastRoll?.title, dmgTotal: u2.lastRoll?.total, dmgDetail: (u2.lastRoll?.detail ?? '').slice(0, 200), dm: (u2.dmLines ?? u2.dm ?? []).slice?.(-1) });
}
console.log(JSON.stringify(res, null, 1));
console.log('ui keys', Object.keys(await ui(page)));
// thrown dagger
await page.locator('.modes__m', { hasText: 'Thrown' }).click();
await page.waitForTimeout(500);
const dag = await page.$eval('.atks > li.atk:last-child', (l) => ({ name: l.querySelector('.atk__name')?.textContent, go: l.querySelector('.atk__go')?.getAttribute('aria-label'), dmg: l.querySelector('.dmgbtn')?.getAttribute('aria-label'), range: l.querySelector('.atk__range')?.textContent, dmgText: l.querySelector('.dmg')?.textContent }));
await page.locator('.atks > li.atk:last-child .atk__go').click({ force: true });
await page.waitForTimeout(800);
const ut = await ui(page);
await page.locator('.atks > li.atk:last-child .dmgbtn').click();
await page.waitForTimeout(800);
const ut2 = await ui(page);
console.log('thrown', JSON.stringify(dag), ut.lastRoll?.title, ut.lastRoll?.detail?.slice(0,150), '|', ut2.lastRoll?.title, ut2.lastRoll?.detail?.slice(0,150));
console.log('strip html', (await page.$eval('.strip', (e) => e.innerText)).slice(0, 800));
console.log('caption', await page.$eval('.caption__text', (e) => e.innerText));
await page.screenshot({ path: path.join(shots, '1280-after-thrown.png') });
console.log(page.errs);
await b.close();
