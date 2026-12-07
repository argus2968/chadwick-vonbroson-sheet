// Art director: the table at rest. 3 sizes x 3 themes, opened from disk, headless.
//   node scripts/checks/proof/ad-rest.mjs [size...]     sizes: 1280 960 390 (default all)
import { launch, open, shot, full, park, board } from './ad-lib.mjs';

const SIZES = { 1280: [1280, 1300], 960: [960, 1040], 390: [390, 844] };
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SIZES);
const browser = await launch();
for (const key of want) {
  const [w, h] = SIZES[key];
  for (const theme of ['paper', 'dark', 'grimoire']) {
    const { ctx, page } = await open(browser, { w, h, theme });
    await park(page);
    await shot(page, `rest-${key}-${theme}.png`);
    if (key !== '1280') await full(page, `rest-${key}-${theme}-full.png`);
    const info = await page.evaluate(() => ({
      docH: document.documentElement.scrollHeight,
      cards: document.querySelectorAll('.tcard').length,
      handBottom: Math.round(Math.max(0, ...[...document.querySelectorAll('.hand .tcard')].map((c) => c.getBoundingClientRect().bottom + scrollY))),
      theme: document.documentElement.dataset.theme,
    }));
    console.log(key, theme, JSON.stringify(info), page.errs.length ? 'ERRS ' + page.errs.slice(0, 2).join(' | ') : 'clean', page.ext.length ? 'EXT ' + page.ext.length : '');
    await ctx.close();
  }
}
if (want.includes('960')) await board(browser, ['rest-960-dark.png', 'rest-960-grimoire.png'], 'board-rest-960-themes.png', { cellW: 760 });
if (want.includes('390')) await board(browser, ['rest-390-paper-full.png', 'rest-390-dark-full.png', 'rest-390-grimoire-full.png'], 'board-rest-390-themes.png', { cellW: 390 });
await browser.close();
