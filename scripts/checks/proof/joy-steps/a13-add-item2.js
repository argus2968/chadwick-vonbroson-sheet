// Where it is -> Bag of Holding, by keyboard; add; check the load and the bag meter.
const out = {};
const c = () => lib.sheet(page);
const where = page.locator('.inv-add').getByRole('button', { name: /Where it is/ }).or(page.locator('.inv-add').getByRole('combobox', { name: /Where it is/ }));
out.whereCount = await where.count();
await where.first().focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
out.options = await page.evaluate(() => [...document.querySelectorAll('[role="option"], [role="menuitem"], [role="menuitemradio"]')].map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)));
await lib.shot(page, 'a72-where-menu');
const bag = page.getByRole('option', { name: /Bag of Holding/ }).or(page.getByRole('menuitemradio', { name: /Bag of Holding/ })).or(page.getByRole('menuitem', { name: /Bag of Holding/ }));
out.bagCount = await bag.count();
if (out.bagCount) await bag.first().click();
await page.waitForTimeout(250);
out.whereNow = (await where.first().innerText()).replace(/\s+/g, ' ');
const before = await c();
out.loadBefore = await page.evaluate(() => document.querySelector('.insert')?.innerText.match(/Load carried\s*(\d+)/)?.[1]);
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
out.enterSaved = (await c()).items.some((i) => i.name === 'Brass Lantern');
if (!out.enterSaved) {
  await page.locator('.inv-add').getByRole('button', { name: 'Add item' }).click();
  await page.waitForTimeout(400);
}
const item = (await c()).items.find((i) => i.name === 'Brass Lantern');
out.item = JSON.stringify(item).slice(0, 400);
out.loadAfter = await page.evaluate(() => document.querySelector('.insert')?.innerText.match(/Load carried\s*(\d+)/)?.[1]);
out.bagHead = await page.evaluate(() => [...document.querySelectorAll('.insert h3, .insert h4, .insert header')].map((e) => e.innerText.replace(/\s+/g, ' ')).filter((t) => /bag of holding/i.test(t)).slice(0, 2));
await page.waitForTimeout(400);
await lib.shot(page, 'a73-item-added');
// select the new item: what does a selected item offer?
const row = page.locator('.insert button').filter({ hasText: 'Brass Lantern' }).first();
await row.scrollIntoViewIfNeeded();
await row.click();
await page.waitForTimeout(500);
out.selected = (await lib.ui(page)).selectedItemId ?? null;
out.detail = await page.evaluate(() => [...document.querySelectorAll('.insert [class*="detail"], .insert [class*="sel"], .insert aside')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${String(e.className).slice(0, 30)}: ${e.innerText.replace(/\s+/g, ' ').slice(0, 300)}`).slice(0, 3));
await lib.shot(page, 'a74-item-selected');
return out;
