// Edit mode: the attack editor (add a custom attack by keyboard) and the pool editor (add a pool).
const out = {};
const c = () => lib.sheet(page);
const scrollTo = (y) => page.evaluate((yy) => document.querySelector('.app')?.scrollTo(0, yy), y);
const tall = async (name) => {
  const vp = page.viewportSize();
  const h = Math.ceil(await lib.pageHeight(page));
  await page.setViewportSize({ width: vp.width, height: Math.min(Math.max(h, vp.height), 6000) });
  await page.waitForTimeout(300);
  await lib.shot(page, name);
  await page.setViewportSize(vp);
  await page.waitForTimeout(200);
};
await page.mouse.move(2, 2);
await tall('a64-edit-mode-whole-page');

// add an attack
const add = page.locator('.atkedit .ek-add').last();
await add.scrollIntoViewIfNeeded();
await add.click();
await page.waitForTimeout(350);
out.form = await page.evaluate(() => [...document.querySelectorAll('.atkedit form label, .atkedit form [aria-label]')].map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 40));
const form = page.locator('.atkedit form');
await form.getByLabel(/^Name/).first().fill('Handaxe');
out.fieldsBefore = await form.evaluate((f) => [...f.querySelectorAll('input, select, textarea')].map((e) => `${e.getAttribute('aria-label') ?? e.name ?? e.id}=${e.value}`));
const dmg = form.getByLabel(/^Damage/).first();
await dmg.fill('1d6+4');
await dmg.press('Tab');
await page.waitForTimeout(200);
const y = await form.evaluate((f) => f.getBoundingClientRect().top + document.querySelector('.app').scrollTop);
await scrollTo(Math.max(0, y - 200));
await page.waitForTimeout(250);
await lib.shot(page, 'a65-attack-form');
await form.getByRole('button', { name: 'Add attack' }).click();
await page.waitForTimeout(500);
out.added = (await c()).attacks.filter((a) => a.name === 'Handaxe').map((a) => JSON.stringify(a).slice(0, 300));
out.rowsNow = (await lib.rowYs(page)).map((r) => r.id).join(' ');
out.handaxeRow = await page.evaluate(() => [...document.querySelectorAll('[data-row]')].filter((e) => /handaxe/i.test(e.textContent)).map((e) => e.textContent.replace(/\s+/g, ' ').slice(0, 200)));

// add a pool
const addPool = page.getByRole('button', { name: /add pool/i });
out.addPoolCount = await addPool.count();
await addPool.first().scrollIntoViewIfNeeded();
await addPool.first().click();
await page.waitForTimeout(350);
out.poolForm = await page.evaluate(() => {
  const f = [...document.querySelectorAll('form')].find((x) => /pool/i.test(x.textContent));
  return f ? [...f.querySelectorAll('input, select, textarea, button')].map((e) => `${e.tagName}:${e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 20)}=${e.value ?? ''}`) : null;
});
return out;
