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
// a natural 1 misses whatever the total (2014): the stage then offers "Roll damage anyway" instead of Hit
await page.locator('.go[data-judge="hit"], .go[data-territory="offence"], .ev__next button:has-text("Roll damage anyway")').first().click();
await page.waitForTimeout(1500);
const attackLine = (await tape()).match(/\+1 rapier[^|]*/i)?.[0] ?? null;
check('attack.dmLine', !!attackLine && /to hit/i.test(attackLine) && /dmg/i.test(attackLine), attackLine);
// End turn writes the turn as one line; Start your turn gives the tokens back
await page.locator('.endturn').click();
await page.waitForTimeout(500);
const turnLine = await tape();
check('table.turnLine', /^\[TURN\].*\+1 Rapier.*\[HP /i.test(turnLine), turnLine.slice(0, 160));
await page.locator('.endturn').click();
await page.waitForTimeout(500);
check('table.newTurn', (await page.locator('.ttoken[data-token][data-used="true"]').count()) === 0);

// damage, heal, undo, redo
const amount = page.locator('[data-hotkey="h"]');
const hp0 = await hp();
await amount.fill('12');
await page.getByRole('button', { name: 'Damage', exact: true }).click();
await page.waitForTimeout(500);
const hpAfterDamage = await hp();
await amount.fill('5');
await page.getByRole('button', { name: /Heal$/ }).first().click();
await page.waitForTimeout(500);
const hpAfterHeal = await hp();
await blur();
await page.keyboard.press('z');
await page.waitForTimeout(400);
const hpAfterUndo = await hp();
await page.keyboard.press('Shift+Z');
await page.waitForTimeout(400);
const hpAfterRedo = await hp();
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
await page.keyboard.press('Control+y');
await page.waitForTimeout(400);
const hpAfterCtrl = await hp();
const hpFlow = { hp0, hpAfterDamage, hpAfterHeal, hpAfterUndo, hpAfterRedo, hpAfterCtrl };
check('hp.flow', hp0 === 70 && hpAfterDamage === 58 && hpAfterHeal === 63 && hpAfterUndo === 58 && hpAfterRedo === 63 && hpAfterCtrl === 63, hpFlow);
if (out) await page.screenshot({ path: out });

// reload: the same character and the same outcome strip
const stripBefore = await page.evaluate(() => document.querySelector('.outcome')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 200) ?? null);
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(900);
const hpReload = await hp();
const stripAfter = await page.evaluate(() => document.querySelector('.outcome')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 200) ?? null);
const shownHp = await page.evaluate(() => [...document.querySelectorAll('[role="img"][aria-label]')].map((e) => e.getAttribute('aria-label')).includes('63'));
check('reload.hp', hpReload === 63 && shownHp, { hpReload, shownHp });
check('reload.strip', !!stripBefore && stripBefore === stripAfter, { stripBefore, stripAfter });

// panel C: the classic sheet, the Markdown preview, print
await blur();
await page.keyboard.press('c');
await page.waitForTimeout(800);
const panelOpen = await page.locator('.insert .cp').count();
check('panelC.open', panelOpen === 1, panelOpen);
const pending = await page.locator('.insert__pending').count();
check('panelC.notPending', pending === 0, pending);
await page.getByRole('tab', { name: /DM Markdown/ }).click();
await page.waitForTimeout(400);
const md = await page.evaluate(() => document.querySelector('.cp-md')?.textContent ?? '');
check('panelC.markdown', md.length > 2000 && /Chadwick VonBroson/.test(md) && /HP 63\b|63\s*\/\s*70|63 \/ 70/.test(md), { length: md.length, head: md.slice(0, 120) });
if (out) await page.screenshot({ path: out.replace(/\.png$/, '-panel-c.png') });
const pdf = await page.pdf({ format: 'Letter', printBackground: true });
const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
check('print.pages', pdfPages === 4, pdfPages);

// the portable .html from panel C opens in a fresh browser on the same character
let portable = null;
{
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.getByRole('button', { name: /Portable \.html/ }).click()]);
  const saved = join(mkdtempSync(join(tmpdir(), 'smoke-portable-')), dl.suggestedFilename());
  await dl.saveAs(saved);
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
  const p2 = await fresh.newPage();
  const ext2 = [];
  p2.on('request', (r) => /^https?:/.test(r.url()) && ext2.push(r.url()));
  p2.on('pageerror', (e) => problems.push(`portable pageerror: ${e.message}`));
  await p2.goto(pathToFileURL(saved).href, { waitUntil: 'load' });
  await p2.waitForTimeout(900);
  const hp2 = await p2.evaluate(() => JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null')?.vitals?.hp);
  portable = { file: dl.suggestedFilename(), hp: hp2, requests: ext2.length };
  await fresh.close();
  check('portable.opens', hp2 === 63 && ext2.length === 0, portable);
}

// storage works from disk?
const storage = await page.evaluate(() => {
  try { localStorage.setItem('__probe', '1'); localStorage.removeItem('__probe'); return 'ok'; } catch (e) { return String(e); }
});
check('storage', storage === 'ok', storage);
check('noExternalRequests', external.length === 0, external.slice(0, 5));
check('noConsoleErrors', problems.length === 0, problems.slice(0, 5));

await browser.close();
console.log(JSON.stringify({ sizeKB: Math.round(statSync(file).size / 1024), checks, searchTop, stealthLine, attackLine, hpFlow, mdLength: md.length, pdfPages, portable, storage, externalRequests: external.length, problems, fails }, null, 1));
process.exit(fails.length ? 1 : 0);
