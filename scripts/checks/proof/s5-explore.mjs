// Exploration: dump the play screen's structure for the section 5 proof.
import { launch, open, shot } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page, errors, external } = await open(browser);
await shot(page, 'explore-rest', true);
const info = await page.evaluate(() => {
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const terms = [...document.querySelectorAll('.term')].filter(vis).map((e) => e.textContent.trim().slice(0, 40));
  const sections = [...document.querySelectorAll('section, [aria-label], h2, h3')].filter(vis).slice(0, 200).map((e) => `${e.tagName}.${(e.className || '').toString().split(' ')[0]} [${e.getAttribute('aria-label') ?? ''}] ${e.tagName.match(/^H/) ? e.textContent.trim().slice(0, 40) : ''}`);
  const buttons = [...document.querySelectorAll('button')].filter(vis).map((b) => b.getAttribute('aria-label') || b.textContent.trim().slice(0, 40));
  return { nTerms: terms.length, terms, sections, buttons };
});
console.log(JSON.stringify(info, null, 1));
console.log('errors', errors, 'external', external);
await ctx.close();
await browser.close();
