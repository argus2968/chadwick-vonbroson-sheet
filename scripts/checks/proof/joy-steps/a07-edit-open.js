// F2: edit mode. What appears, where, and does the page move?
const out = {};
out.rows0 = (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
out.pageH0 = await lib.pageHeight(page);
out.f2Ms = await lib.timed(page, () => page.keyboard.press('F2'), () => !!document.querySelector('[data-editing="true"], .sheet[data-edit], .ek-add, input[aria-label="Dexterity score"]'));
await page.waitForTimeout(600);
out.rows1 = (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
out.pageH1 = await lib.pageHeight(page);
out.inputs = await page.evaluate(() =>
  [...document.querySelectorAll('input, select, textarea')]
    .filter((e) => e.getBoundingClientRect().width > 1)
    .map((e) => `${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top + document.querySelector('.app').scrollTop)} ${e.tagName} "${e.getAttribute('aria-label') ?? ''}" v=${String(e.value).slice(0, 14)}`),
);
out.editButtons = await page.evaluate(() => [...document.querySelectorAll('.ek-add, .pencil, [class*="ek-"] button')].map((e) => `${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${e.getAttribute('aria-label') ?? e.innerText.slice(0, 30)}`).slice(0, 60));
await lib.shot(page, 'a60-edit-mode');
return out;
