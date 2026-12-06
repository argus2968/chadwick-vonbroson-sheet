// Smoke test of the portable single-file build, opened from disk the way Charlie will open it.
// Headless: no window is shown. Usage: node scripts/smoke-single.mjs [out.png]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { statSync } from 'node:fs';

const file = resolve('dist-single/index.html');
const out = process.argv[2] ?? null;
const problems = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 1300 } });
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
const external = [];
page.on('request', (r) => /^https?:/.test(r.url()) && external.push(r.url()));

await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
await page.waitForTimeout(600);
// The sheet sets names in capitals with CSS, so compare without case.
const text = (await page.evaluate(() => document.body.innerText)).toLowerCase();
const checks = {
  name: text.includes('chadwick vonbroson'),
  hp: await page.evaluate(() => [...document.querySelectorAll('[role="img"][aria-label]')].some((e) => e.getAttribute('aria-label') === '70')) && text.includes('/70'),
  ac: text.includes('21'),
  attacks: ['booming blade', 'green-flame blade', 'mind sliver', 'longbow', 'silvered dagger'].every((a) => text.includes(a)),
  skills: ['stealth', 'perception', 'persuasion', 'sleight of hand'].every((s) => text.includes(s)),
  theme: await page.evaluate(() => document.documentElement.dataset.theme),
  fontsLoaded: await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).filter((v, i, a) => a.indexOf(v) === i))),
};

// search: "/" then "ste" then Enter should roll Stealth
await page.keyboard.press('/');
await page.waitForTimeout(250);
await page.keyboard.type('ste');
await page.waitForTimeout(250);
const searchTop = await page.evaluate(() => document.querySelector('[cmdk-item][data-selected="true"], [cmdk-item][aria-selected="true"]')?.textContent?.trim().slice(0, 60) ?? null);
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
await page.waitForTimeout(1200);
const afterRoll = await page.evaluate(() => document.body.innerText.split('\n').filter((l) => /\[roll\]|stealth:/i.test(l)).slice(-3).join(' | '));

// inventory panel on its key, then close
await page.keyboard.press('Escape');
await page.keyboard.press('i');
await page.waitForTimeout(600);
const invOpen = await page.evaluate(() => document.body.innerText.includes('Bag of Holding') && document.body.innerText.includes('Not placed yet'));
if (out) await page.screenshot({ path: out });
await page.keyboard.press('Escape');

// storage works from disk?
const storage = await page.evaluate(() => {
  try { localStorage.setItem('__probe', '1'); localStorage.removeItem('__probe'); return 'ok'; } catch (e) { return String(e); }
});

await browser.close();
console.log(JSON.stringify({ sizeKB: Math.round(statSync(file).size / 1024), checks, searchTop, afterRoll, invOpen, storage, externalRequests: external.length, problems }, null, 1));
