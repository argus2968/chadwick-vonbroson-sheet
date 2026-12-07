// Final frames of the styles fixes, taken from a built single file opened from disk (no server):
//   node scripts/checks/proof/st-final.mjs <path to index.html>
// 1280 x 1300 at rest and the whole page in Paper, Dark and Grimoire; 1920 x 1080 and 960 x 1040 at
// rest in Paper; the zone boxes of the first screen. Frames go to docs/design/shots/m3/proof/styles-fix/final/.
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const file = process.argv[2] ?? path.join(root, 'dist-single', 'index.html');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'styles-fix', 'final');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
const report = {};
for (const [w, h, theme] of [[1280, 1300, 'paper'], [1280, 1300, 'dark'], [1280, 1300, 'grimoire'], [1920, 1080, 'paper'], [960, 1040, 'paper']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w} ${theme}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w} ${theme}: ${e.message}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && errors.push(`outside request: ${r.url()}`));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(900);
  const name = `${w}-${theme}`;
  await page.screenshot({ path: path.join(out, `${name}-rest.png`) });
  report[name] = await page.evaluate(() => {
    const q = (s) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return `y ${Math.round(r.y)} to ${Math.round(r.bottom)}`;
    };
    return { page: document.querySelector('.app').scrollHeight, attacks: q('.atks'), cards: q('.bonus'), reactions: q('.defend'), pools: q('.pools'), rail: q('.rail'), saves: q('.abils'), turn: document.querySelector('.sheet').dataset.turn ?? 'in the stage' };
  });
  const height = report[name].page;
  await page.setViewportSize({ width: w, height: Math.min(height, 6000) });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(out, `${name}-whole.png`) });
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
if (errors.length) console.log('ERRORS\n' + errors.join('\n'));
process.exit(errors.length ? 1 : 0);
