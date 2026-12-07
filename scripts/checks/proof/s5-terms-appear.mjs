// Proof: rule-card triggers missing on a fresh load appear after the first change to the character.
import { launch, open, shot } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
const count = () => page.evaluate(() => ({
  refTerms: [...document.querySelectorAll('.ref dt')].filter((d) => d.querySelector('.term')).map((d) => d.textContent.trim()),
  daggerQ: !!document.querySelector('.atks li:last-child .term, [data-attack="atk-dag-melee"] .term'),
  dmgQ: document.querySelectorAll('.dmgbtn .term, .atk .term[aria-label], .atk__dmg .term').length,
  allTerms: document.querySelectorAll('.term').length,
  attackQ: [...document.querySelectorAll('.term')].map((t) => t.textContent.trim()).filter((t) => /^Rules:/.test(t) || t === '?'),
}));
const a = await count();
await shot(page, 'terms-fresh');
// one change: mark the Hidden switch on and off (two undo steps)
await page.getByRole('button', { name: /^Hidden:/ }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /^Hidden:/ }).click();
await page.waitForTimeout(500);
await page.mouse.move(2, 2);
const b = await count();
await shot(page, 'terms-after-one-change');
console.log('fresh  ', JSON.stringify(a));
console.log('after  ', JSON.stringify(b));
await ctx.close(); await browser.close();
