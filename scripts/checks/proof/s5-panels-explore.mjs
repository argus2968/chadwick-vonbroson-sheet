// Exploration: each panel's frame, text and controls.
import { launch, open, shot, blur } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page, errors } = await open(browser);
for (const [k, name] of Object.entries({ i: 'Inventory', s: 'Spells', f: 'Features', j: 'Campaign', l: 'Levels', c: 'Classic sheet' })) {
  await blur(page);
  await page.keyboard.press(k);
  await page.waitForTimeout(700);
  const ins = page.locator('.insert').last();
  const label = await ins.getAttribute('aria-label').catch(() => null);
  await shot(page, `panel-${k}`);
  const info = await ins.evaluate((e) => ({
    h: e.scrollHeight,
    stub: /not built yet|coming soon|todo|placeholder|lorem/i.test(e.innerText),
    text: e.innerText.replace(/\s+/g, ' ').slice(0, 1500),
    buttons: [...e.querySelectorAll('button, input, select, textarea, [draggable="true"]')].map((b) => `${b.tagName.toLowerCase()}${b.draggable ? '[drag]' : ''}:${(b.getAttribute('aria-label') || b.textContent || b.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 50)}`),
  }));
  console.log(`\n===== ${k} ${label} scrollH ${info.h} stub=${info.stub}\n${info.text}\n-- controls (${info.buttons.length}): ${info.buttons.slice(0, 140).join(' || ')}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}
console.log('errors', errors);
await ctx.close();
await browser.close();
