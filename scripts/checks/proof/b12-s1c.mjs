import { launch, open, ui, faces, shots, sheet } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
const { page } = await open(b, { w: 1280, h: 1300 });
const last = async () => { const u = await ui(page); return { t: u.lastRoll?.title, tot: u.lastRoll?.total, dm: (u.dmLines ?? []).slice(-1)[0] }; };
// roll mode controls appear once
const dup = await page.evaluate(() => ({
  disadv: [...document.querySelectorAll('button')].filter((b) => /^Disadvantage/i.test(b.getAttribute('aria-label') ?? b.textContent.trim())).map((b) => b.closest('section,div[class]')?.className),
  sneakCtl: [...document.querySelectorAll('[aria-label*="Sneak Attack" i]')].map((e) => e.tagName + '.' + e.className + ' :: ' + e.getAttribute('aria-label')),
  clock: [...document.querySelectorAll('button')].filter((b) => /clockwork/i.test(b.getAttribute('aria-label') ?? '')).map((b) => b.className + ' :: ' + b.getAttribute('aria-label')),
  banner: [...document.querySelectorAll('.strip, .deck, .outcome')].map((e) => e.className + ' kbd=' + e.querySelectorAll('kbd').length),
}));
console.log(JSON.stringify(dup, null, 1));
// Sneak: Hold, then roll rapier hit+dmg
await page.locator('.seg3__o', { hasText: 'Hold for later' }).click(); await page.waitForTimeout(300);
await faces(page, [[15, 20]]); await page.keyboard.press('q'); await page.waitForTimeout(700); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
console.log('HOLD', JSON.stringify(await last()));
await page.keyboard.press('n'); await page.waitForTimeout(300); // new turn
// Apply: longbow (normally not eligible)
await page.locator('.seg3__o', { hasText: /Apply/ }).click(); await page.waitForTimeout(300);
await faces(page, [[15, 20]]); await page.keyboard.press('y'); await page.waitForTimeout(700); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
console.log('APPLY longbow', JSON.stringify(await last()), JSON.stringify((await ui(page)).warnings ?? ''));
console.log('warn shown', await page.evaluate(() => [...document.querySelectorAll('.warn, .warning, [role=status], [data-warning]')].map((e) => e.innerText.slice(0, 160))));
await page.keyboard.press('n'); await page.waitForTimeout(300);
await page.locator('.seg3__o', { hasText: 'Auto' }).click(); await page.waitForTimeout(300);
// roll modes: dis, adv, clockwork, inspiration
for (const [key, label] of [['x', 'dis'], ['a', 'adv'], ['=', 'clockwork']]) {
  await page.keyboard.press(key); await page.waitForTimeout(300);
  const mode = await page.$eval('.rollbar__head', (e) => e.getAttribute('data-mode') + ' | ' + e.innerText.replace(/\n/g, ' '));
  await faces(page, [[5, 20], [17, 20], [9, 20]]); await page.keyboard.press('q'); await page.waitForTimeout(800);
  console.log('MODE', label, mode, '=>', (await last()).dm);
  await page.keyboard.press('n'); await page.waitForTimeout(300);
}
await page.locator('.rk', { hasText: 'Normal' }).click(); await page.waitForTimeout(300);
await page.locator('.rk', { hasText: 'Spend Inspiration' }).click(); await page.waitForTimeout(300);
console.log('INSP', await page.$eval('.rollbar__head', (e) => e.getAttribute('data-mode') + ' | ' + e.innerText.replace(/\n/g, ' ')), JSON.stringify((await ui(page)).warnings ?? ''));
await page.keyboard.press('Escape');
await page.locator('.rk', { hasText: 'Normal' }).click(); await page.waitForTimeout(300);
// Follow-ups from the strip after a hit
await page.keyboard.press('n'); await page.waitForTimeout(300);
await faces(page, [[11, 20]]); await page.keyboard.press('w'); await page.waitForTimeout(900);
const stripText = await page.$eval('.strip', (e) => e.innerText.replace(/\n+/g, ' | '));
console.log('STRIP after W', stripText);
const fu = await page.$$eval('.strip button', (bs) => bs.map((b) => (b.getAttribute('aria-label') ?? '') + ' :: ' + b.innerText.replace(/\n/g, ' ')));
console.log('strip buttons', JSON.stringify(fu, null, 1));
// distance roll bar -> DM line during exchange
const dist = await page.evaluate(() => { const rb = document.querySelector('.rollbar').getBoundingClientRect(); const dm = document.querySelector('.caption__text').getBoundingClientRect(); const st = document.querySelector('.strip').getBoundingClientRect(); return { rollbarTop: rb.top, rollbarBottom: rb.bottom, dmTop: dm.top, dmBottom: dm.bottom, stripTop: st.top, gap: Math.round(rb.top - dm.bottom), centreToCentre: Math.round((rb.top + rb.bottom) / 2 - (dm.top + dm.bottom) / 2), dmClipped: document.querySelector('.caption__text').scrollHeight > document.querySelector('.caption__text').clientHeight + 1 }; });
console.log('DIST', JSON.stringify(dist));
await page.screenshot({ path: path.join(shots, '1280-exchange-W.png') });
// U lucky
await faces(page, [[18, 20], [18, 20], [18, 20]]); await page.keyboard.press('u'); await page.waitForTimeout(900);
console.log('U', JSON.stringify(await last()));
await faces(page, [[3, 4]]); await page.keyboard.press('g'); await page.waitForTimeout(900);
console.log('G', JSON.stringify(await last()));
await page.keyboard.press('Enter'); await page.waitForTimeout(900);
console.log('Enter', JSON.stringify(await last()));
await page.keyboard.press('r'); await page.waitForTimeout(900);
console.log('R', JSON.stringify(await last()));
await page.screenshot({ path: path.join(shots, '1280-exchange-R.png') });
// copy
await page.keyboard.press('m'); await page.waitForTimeout(300);
console.log('CLIP', await page.evaluate(() => navigator.clipboard.readText()));
// pool counts
const c = await sheet(page);
console.log('pools', c.resources.map((p) => p.id + ':' + p.cur).join(' '));
// conditions
const cond0 = await page.evaluate(() => [...document.querySelectorAll('.conds button, .conds .stamp')].map((e) => e.innerText.replace(/\n/g, ' ')));
console.log('conds at rest', cond0);
await page.keyboard.press('k'); await page.waitForTimeout(400);
const pop = await page.evaluate(() => { const p = document.querySelector('[role=dialog], .conds__pop, .popover'); return p ? { cls: p.className, n: p.querySelectorAll('button,[role=checkbox],[role=menuitemcheckbox]').length, txt: p.innerText.slice(0, 400), rect: p.getBoundingClientRect().toJSON() } : null; });
console.log('K popover', JSON.stringify(pop));
await page.screenshot({ path: path.join(shots, '1280-K-popover.png') });
const poison = page.getByRole('button', { name: /Poisoned/i }).or(page.getByRole('checkbox', { name: /Poisoned/i })).or(page.getByRole('menuitemcheckbox', { name: /Poisoned/i })).first();
await poison.click(); await page.waitForTimeout(300);
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
const stamp = await page.evaluate(() => [...document.querySelectorAll('.conds > *')].map((e) => e.className + ' :: ' + e.innerText.replace(/\n/g, ' ') + ' @y' + Math.round(e.getBoundingClientRect().y)));
console.log('after Poisoned', stamp, 'active', JSON.stringify((await sheet(page)).combat?.conditions ?? (await sheet(page)).vitals?.conditions));
await page.screenshot({ path: path.join(shots, '1280-poisoned.png'), fullPage: true });
console.log(page.errs);
await b.close();
