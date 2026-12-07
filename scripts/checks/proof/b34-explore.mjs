// Proof (BRIEF-M3 sections 3 and 4): dump the controls the built single file offers, per state.
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.goto(url);
await page.waitForTimeout(1200);
const dump = async (label, scope = 'body') => {
  const list = await page.evaluate((scope) => {
    const out = [];
    for (const el of document.querySelectorAll(`${scope} button, ${scope} input, ${scope} select, ${scope} textarea, ${scope} [role=button], ${scope} [contenteditable=true]`)) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const name = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent.trim().replace(/\s+/g, ' ').slice(0, 50) || el.getAttribute('placeholder') || '';
      out.push(`${el.tagName.toLowerCase()}${el.type ? ':' + el.type : ''}.${(el.className || '').toString().split(' ')[0]} "${name}"`);
    }
    return out;
  }, scope);
  console.log(`\n=== ${label} (${list.length})\n` + list.join('\n'));
};
const which = process.argv[2] ?? 'rest';
if (which === 'rest') await dump('rest');
if (which === 'edit') { await page.keyboard.press('F2'); await page.waitForTimeout(800); await dump('edit'); }
if (which.startsWith('panel:')) { await page.keyboard.press(which.slice(6)); await page.waitForTimeout(900); await dump('panel ' + which, '.insert'); }
if (which.startsWith('paneledit:')) { await page.keyboard.press(which.slice(10)); await page.waitForTimeout(900); await page.keyboard.press('F2'); await page.waitForTimeout(800); await dump('panel edit ' + which, '.insert'); }
console.log('localStorage keys', await page.evaluate(() => Object.keys(localStorage)));
console.log('errors', errs);
await browser.close();
