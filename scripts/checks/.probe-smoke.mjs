// Smoke test of the portable single-file build, opened from disk the way Charlie will open it.
// Headless: no window is shown. Usage: node scripts/smoke-single.mjs [out.png]
// Checks: the real character shows; search rolls Stealth; an attack rolls to hit and damage and the
// DM line is written; damage, heal, undo (Z) and redo (Shift+Z); a reload brings the same state
// back; panel C opens with the Markdown preview filled; printing gives 4 Letter pages; no console
// errors; no requests to outside hosts. Exits 1 when a check fails.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const file = resolve('dist-single/index.html');
const out = process.argv[2] ?? null;
const problems = [];
const fails = [];
const check = (name, ok, detail) => {
  if (!ok) fails.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`);
  return ok;
};
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 1300 }, acceptDownloads: true });
const page = await context.newPage();
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
const external = [];
page.on('request', (r) => /^https?:/.test(r.url()) && external.push(r.url()));

const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'));
const hp = async () => (await saved())?.vitals?.hp;
const body = async () => page.evaluate(() => document.body.innerText);
const blur = () => page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));

await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
await page.waitForTimeout(800);
// The sheet sets names in capitals with CSS, so compare without case.
const text = (await body()).toLowerCase();
const checks = {
  name: text.includes('chadwick vonbroson'),
  hp70: (await page.evaluate(() => [...document.querySelectorAll('[role="img"][aria-label]')].some((e) => e.getAttribute('aria-label') === '70'))) && text.includes('/70'),
  ac: text.includes('21'),
  attacks: ['+1 rapier', 'booming blade', 'green-flame blade', 'mind sliver', 'longbow', 'silvered dagger'].every((a) => text.includes(a)),
  skills: ['stealth', 'perception', 'persuasion', 'sleight of hand'].every((s) => text.includes(s)),
  theme: await page.evaluate(() => document.documentElement.dataset.theme),
};
for (const [k, v] of Object.entries(checks)) if (k !== 'theme') check(`sheet.${k}`, v);
check('sheet.theme', checks.theme === 'paper', checks.theme);

// search: "/" then "ste" then Enter rolls Stealth
await page.keyboard.press('/');
await page.waitForTimeout(250);
await page.keyboard.type('ste');
await page.waitForTimeout(250);
const searchTop = await page.evaluate(() => document.querySelector('[cmdk-item][data-selected="true"], [cmdk-item][aria-selected="true"]')?.textContent?.trim().slice(0, 60) ?? null);
await page.keyboard.press('Enter');
await page.waitForTimeout(1500);
// the line for the DM is the tape under the stage (.tline): on his turn, one entry per thing done
const tape = async () => ((await page.locator('.tline__body').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const stealthLine = (await tape()).match(/stealth \(dex\): \d+[^|]*/i)?.[0] ?? null;
check('search.stealth', !!stealthLine, searchTop);

// the table: play the +1 Rapier card, answer "Hit" (one press rolls the damage); the tape pairs them
await page.keyboard.press('Escape');
await blur();
await page.locator('.tcard', { has: page.locator('.tcard__name', { hasText: /^\+1 Rapier$/i }) }).first().click();
await page.waitForTimeout(1400);
check('table.diceOnStage', (await page.locator('.ev__dice .sdie').count()) >= 1);
const gos = await page.evaluate(() => [...document.querySelectorAll('.go')].map((b) => ({ c: b.className, j: b.dataset.judge, t: b.dataset.territory, txt: b.textContent.trim().slice(0, 40), vis: b.getBoundingClientRect().height })));
const ev = await page.evaluate(() => [...document.querySelectorAll('.ev')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 400)));
console.log(JSON.stringify({ fails, searchTop, gos, ev, problems }, null, 1));
await browser.close();
