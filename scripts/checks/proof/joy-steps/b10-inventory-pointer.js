// Inventory by pointer: select an item, what it offers; drag an item from the bag onto "Carried"; edit; delete with undo; coins.
const out = {};
const c = () => lib.sheet(page);
const item = async (id) => { const x = (await c()).items.find((i) => i.id === id || i.name === id); return x ? JSON.stringify({ loc: x.loc, qty: x.qty, w: x.weight }) : null; };
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
await lib.blurAll(page);
await page.keyboard.press('i');
await page.waitForTimeout(800);
const row = page.locator('.insert button').filter({ hasText: /^\s*Crowbar/ }).first();
out.rowCount = await page.locator('.insert button').filter({ hasText: /Crowbar/ }).count();
const target = out.rowCount ? page.locator('.insert button').filter({ hasText: /Crowbar/ }).first() : row;
await target.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
const rb = await target.boundingBox();
out.rb = rb;
await page.mouse.move(rb.x + 60, rb.y + rb.height / 2, { steps: 6 });
await page.waitForTimeout(500);
await lib.shot(page, 'b40-inventory-hover-item');
await page.mouse.click(rb.x + 60, rb.y + rb.height / 2);
await page.waitForTimeout(600);
out.selected = (await lib.ui(page)).selectedItemId ?? null;
out.selUi = await page.evaluate(() => [...document.querySelectorAll('.insert [class*="inv-sel"], .insert [class*="inv-card"], .insert [class*="inv-detail"], .insert [aria-label*="selected" i]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${String(e.className).slice(0, 40)} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)}: ${e.innerText.replace(/\s+/g, ' ').slice(0, 300)}`).slice(0, 4));
out.newButtons = await page.evaluate(() => [...document.querySelectorAll('.insert button')].map((e) => (e.getAttribute('aria-label') ?? e.innerText).replace(/\s+/g, ' ').slice(0, 50)).filter((t) => /edit|delete|remove|move|put|carry|stash|use|drop|take/i.test(t)).slice(0, 30));
await page.mouse.move(820, 300);
await lib.shot(page, 'b41-inventory-item-selected');
return out;
