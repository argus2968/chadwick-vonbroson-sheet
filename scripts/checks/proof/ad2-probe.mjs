// Art director r2: where things are on the table now (class names, boxes), and the rest stills.
//   node scripts/checks/proof/ad2-probe.mjs
import { launch, open, shot, boxes } from './ad2-lib.mjs';

const browser = await launch();
for (const theme of ['paper', 'dark', 'grimoire']) {
  const { page, ctx } = await open(browser, { w: 1280, h: 1300, theme });
  await shot(page, `rest-1280-${theme}.png`);
  if (theme === 'paper') {
    const b = await boxes(page, ['.sheet', '.mast', '.table', '.tstage', '.ev', '.sun', '.sit', '.hand', '.lane', '.tcard', '.ttokens', '.ttoken', '.endturn', '.tline', '.rail', '.gear', '.loadout', '.pools', '.target']);
    console.log(JSON.stringify(b, null, 1));
    const tree = await page.evaluate(() => {
      const seen = [];
      const walk = (e, d) => {
        if (d > 5) return;
        const r = e.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return;
        seen.push(`${'  '.repeat(d)}${e.tagName.toLowerCase()}.${[...e.classList].join('.')} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        for (const c of e.children) walk(c, d + 1);
      };
      const t = document.querySelector('.table') ?? document.querySelector('.sheet');
      walk(t, 0);
      return seen.slice(0, 160).join('\n');
    });
    console.log(tree);
    const scroll = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, win: innerHeight, app: document.querySelector('.app')?.scrollHeight ?? null }));
    console.log('scroll', JSON.stringify(scroll));
  }
  console.log(theme, page.errs.length ? 'ERRORS ' + [...new Set(page.errs)].slice(0, 4).join(' | ') : 'no console errors', page.ext.length ? `EXTERNAL ${page.ext.length}` : 'no outside requests');
  await ctx.close();
}
await browser.close();
