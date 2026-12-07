// Art director: how long a press takes to reach the screen (Event Timing API), from the built file.
// Headless, software rendering: the script time is the machine's; the paint time is a ceiling.
//   node scripts/checks/proof/ad-latency.mjs
import { launch, open, faces, card } from './ad-lib.mjs';

const browser = await launch();
const { page } = await open(browser, { w: 1280, h: 1300 });
await page.evaluate(() => {
  window.__ev = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__ev.push({ name: e.name, start: Math.round(e.startTime), delay: Math.round(e.processingStart - e.startTime), handlers: Math.round(e.processingEnd - e.processingStart), toPaint: Math.round(e.duration) });
  }).observe({ type: 'event', durationThreshold: 16, buffered: false });
  window.__long = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__long.push({ start: Math.round(e.startTime), ms: Math.round(e.duration) });
  }).observe({ type: 'longtask', buffered: false });
});
const take = async (label) => {
  await page.waitForTimeout(1600);
  const got = await page.evaluate(() => {
    const out = { ev: window.__ev, long: window.__long };
    window.__ev = [];
    window.__long = [];
    return out;
  });
  const worst = (n) => got.ev.filter((e) => e.name === n).sort((a, b) => b.toPaint - a.toPaint)[0];
  console.log(label, JSON.stringify({ click: worst('click'), pointerup: worst('pointerup'), keydown: worst('keydown'), longtasks: got.long.map((l) => l.ms) }));
};
for (let i = 0; i < 3; i++) {
  await faces(page, [[7, 20]]);
  await card(page, '+1 Rapier').click();
  await take(`run ${i + 1}: +1 Rapier card pressed`);
  await page.locator('.go[data-judge="hit"]').click();
  await take(`run ${i + 1}: Hit pressed`);
  await page.locator('.endturn').click();
  await take(`run ${i + 1}: End turn pressed`);
  await page.locator('.endturn').click();
  await take(`run ${i + 1}: Start your turn pressed`);
}
await page.mouse.move(700, 6);
await page.keyboard.press('q');
await take('Q key (first card)');
await page.locator('.sit .fact', { hasText: 'Hidden' }).first().click();
await take('Hidden tag pressed');
const tile = page.locator('.gear button, .gtile', { hasText: /Cloak of Displacement/i }).first();
await tile.click();
await take('Cloak tile pressed (slip)');
await browser.close();
