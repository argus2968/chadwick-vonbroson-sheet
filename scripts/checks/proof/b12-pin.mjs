import { launch, open, ui, faces, shots } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
for (const [w, h] of [[2560, 1440], [1920, 1080], [1899, 1080], [1280, 1300]]) {
  const { ctx, page } = await open(b, { w, h });
  const info = async () => page.evaluate(() => ({
    inserts: [...document.querySelectorAll('.insert')].map((e) => { const r = e.getBoundingClientRect(); return `${e.getAttribute('aria-label')} pinned=${e.getAttribute('data-pinned')} x${Math.round(r.x)} y${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`; }),
    main: (() => { const r = document.querySelector('.sheet__main').getBoundingClientRect(); return `${Math.round(r.x)}-${Math.round(r.right)}`; })(),
    side: (() => { const r = document.querySelector('.sheet__side').getBoundingClientRect(); return `${Math.round(r.x)}-${Math.round(r.right)}`; })(),
    atkName: (() => { const n = document.querySelector('.atk__name'); const r = n.getBoundingClientRect(); const e = document.elementFromPoint(r.x + 10, r.y + r.height / 2); return e?.closest('.insert') ? 'COVERED by insert' : 'visible'; })(),
    docW: document.documentElement.scrollWidth,
  }));
  await page.keyboard.press('i'); await page.waitForTimeout(700);
  const pinBtn = page.getByRole('button', { name: /^Pin Inventory/ });
  const hasPin = await pinBtn.count();
  if (hasPin) { await pinBtn.click(); await page.waitForTimeout(600); }
  await page.keyboard.press('s'); await page.waitForTimeout(800);
  const i1 = await info();
  console.log(`${w}x${h} pinButton=${hasPin}`, JSON.stringify(i1, null, 0));
  await page.screenshot({ path: path.join(shots, `${w}-two-panels.png`) });
  // roll with panels open: by clicking name
  await faces(page, [[12, 20]]);
  const cov = await page.evaluate(() => [...document.querySelectorAll('.atks > li')].map((l) => { const at = (el) => { const r = el.getBoundingClientRect(); if (r.y + r.height / 2 > innerHeight) return 'below'; const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e?.closest('.insert') ? 'X' : e ? 'ok' : 'off'; }; return at(l.querySelector('.atk__name')) + '/' + at(l.querySelector('.dmgbtn')); }).join(' '));
  const nb = await page.locator('.atk__name').first().boundingBox();
  await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2); await page.waitForTimeout(700);
  console.log('  name/damage reachable per row:', cov, '| click name ->', (await ui(page)).lastRoll?.title);
  // pinned survives reload?
  await page.reload(); await page.waitForTimeout(1500);
  console.log('  after reload', JSON.stringify((await info()).inserts));
  await ctx.close();
}
await b.close();
