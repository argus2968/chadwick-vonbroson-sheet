// Dumps the table at rest: the hand, the situation chips, the store's shape. Headless.
import { launch, open, hand, sheet, stage, snap } from './ref-lib.mjs';

const browser = await launch();
const { page } = await open(browser, { w: 1280, h: 1300 });
const h = await hand(page);
console.log('HAND', h.length);
for (const c of h) console.log(JSON.stringify(c));
console.log('STAGE', JSON.stringify(await stage(page)));
const sit = await page.evaluate(() => [...document.querySelectorAll('.sit button')].map((b) => `${b.className}|${b.dataset.stateId ?? ''}|${b.innerText.replace(/\s+/g, ' ')}|${b.getAttribute('aria-pressed')}`));
console.log('SIT', JSON.stringify(sit, null, 1));
const s = await sheet(page);
console.log('SHEET KEYS', Object.keys(s));
console.log('POOLS', JSON.stringify(s.pools ?? s.resources ?? null).slice(0, 800));
console.log('SETTINGS', JSON.stringify(s.settings ?? null).slice(0, 800));
console.log('STATES', JSON.stringify(s.states ?? s.combat ?? null).slice(0, 800));
console.log('ERRS', page.errs);
await snap(page, '00-rest.png');
await browser.close();
