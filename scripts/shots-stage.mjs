// Stage frames of the real app, from the single-file build opened from disk (run
// `npm run build:single` first). Headless: no window is shown. Paper theme, a fresh browser per
// size, so every frame opens on the default character.
//   node scripts/shots-stage.mjs [outDir]     default docs/design/shots/m3/stage-a
// The critical-hit frame forces the dice high for that one roll (crypto.getRandomValues is
// wrapped in the page while window.__forceHigh is true); every other roll is fair.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdirSync } from 'node:fs';

const file = pathToFileURL(resolve('dist-single/index.html')).href;
const outDir = resolve(process.argv[2] ?? 'docs/design/shots/m3/stage-a');
mkdirSync(outDir, { recursive: true });
const problems = [];
const browser = await chromium.launch({ headless: true });

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (arr) => {
      if (!window.__forceHigh) return real(arr);
      for (let i = 0; i < arr.length; i++) arr[i] = 0xfffffff0;
      return arr;
    };
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`${width}x${height} console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${width}x${height} pageerror: ${e.message}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && problems.push(`${width}x${height} external request: ${r.url()}`));
  await page.goto(file, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  return { ctx, page };
}
// The sheet scrolls inside .app, not the document, so a whole-page frame grows the viewport to the
// scroll height of .app for the shot and puts it back afterwards.
const shot = async (page, name, whole = false) => {
  if (!whole) {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    return name;
  }
  const vp = page.viewportSize();
  const h = await page.evaluate(() => Math.max(document.querySelector('.app')?.scrollHeight ?? 0, document.documentElement.scrollHeight));
  await page.setViewportSize({ width: vp.width, height: Math.min(h, 16000) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  await page.setViewportSize(vp);
  await page.waitForTimeout(200);
  return name;
};
const frames = [];

{
  const { ctx, page } = await open(1280, 1300);
  frames.push(await shot(page, '1280x1300-rest'));
  frames.push(await shot(page, '1280x1300-rest-full', true));
  // critical hit with the +1 Rapier, then its damage
  await page.evaluate(() => (window.__forceHigh = true));
  await page.getByRole('button', { name: /^Roll to hit with \+1 Rapier/ }).first().click();
  await page.waitForTimeout(250);
  await page.evaluate(() => (window.__forceHigh = false));
  await page.waitForTimeout(700);
  frames.push(await shot(page, '1280x1300-critical-hit'));
  await page.getByRole('button', { name: /^Roll damage for \+1 Rapier/ }).first().click();
  await page.waitForTimeout(1400);
  frames.push(await shot(page, '1280x1300-critical-damage'));
  // taking damage
  await page.locator('[data-hotkey="h"]').fill('12');
  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  await page.waitForTimeout(260);
  frames.push(await shot(page, '1280x1300-damage-taken'));
  await page.waitForTimeout(900);
  frames.push(await shot(page, '1280x1300-damage-taken-settled'));
  // panel C
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  await page.keyboard.press('c');
  await page.waitForTimeout(900);
  frames.push(await shot(page, '1280x1300-panel-c'));
  await ctx.close();
}
for (const [w, h] of [
  [960, 1040],
  [2560, 1440],
  [390, 844],
]) {
  const { ctx, page } = await open(w, h);
  frames.push(await shot(page, `${w}x${h}-rest`));
  frames.push(await shot(page, `${w}x${h}-rest-full`, true));
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ outDir, frames, problems }, null, 1));
process.exit(problems.length ? 1 : 0);
