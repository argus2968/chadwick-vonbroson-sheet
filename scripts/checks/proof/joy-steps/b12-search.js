// Search: what it finds for the words a player would type; what Enter does.
const out = {};
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
await lib.blurAll(page);
const q = async (text) => {
  await page.keyboard.press('/');
  await page.waitForTimeout(250);
  await page.keyboard.type(text);
  await page.waitForTimeout(350);
  const r = await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 5).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 70)));
  return r;
};
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(250); };
out.empty = await (async () => { await page.keyboard.press('/'); await page.waitForTimeout(350); const r = await page.evaluate(() => ({ groups: [...document.querySelectorAll('[cmdk-group-heading]')].map((e) => e.textContent), n: document.querySelectorAll('[cmdk-item]').length, box: (() => { const d = document.querySelector('[cmdk-root]')?.getBoundingClientRect(); return d ? [Math.round(d.left), Math.round(d.top), Math.round(d.width), Math.round(d.height)] : null; })() })); return r; })();
await lib.shot(page, 'b50-search-empty');
await close();
for (const w of ['rapier', 'short rest', 'long rest', 'grimoire', 'dark', 'sneak once', 'level 8', 'lucky', 'air-step', 'hidden', 'bag', 'max hp', 'death', 'pegasus', 'inspiration', 'export', 'markdown', 'undo']) {
  out[w] = await q(w);
  if (w === 'hidden') await lib.shot(page, 'b51-search-hidden');
  await close();
}
// Enter on "long rest": what happens
await q('long rest');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
out.longRestEnter = { rest: await page.locator('.rest').count(), text: await page.evaluate(() => document.querySelector('.rest')?.innerText.replace(/\s+/g, ' ').slice(0, 80)) };
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
// Enter on a theme
await q('grimoire');
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
out.themeAfter = await page.evaluate(() => document.documentElement.dataset.theme);
await close();
await page.mouse.move(820, 620);
await lib.shot(page, 'b52-grimoire-by-search');
return out;
