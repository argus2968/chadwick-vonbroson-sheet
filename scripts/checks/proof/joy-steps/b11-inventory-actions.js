// Inventory: the two X buttons of the item drawer; delete and undo; move by button; drag and drop; Escape layers.
const out = {};
const c = () => lib.sheet(page);
const item = async (name) => { const x = (await c()).items.find((i) => i.name === name); return x ? JSON.stringify(x.loc) : 'GONE'; };
out.drawerButtons = await page.evaluate(() => { const d = [...document.querySelectorAll('.insert *')].find((e) => /^CROWBAR/i.test(e.innerText ?? '') && e.querySelector('button') && e.getBoundingClientRect().height > 100 && e.getBoundingClientRect().height < 300); return d ? [...d.querySelectorAll('button')].map((b) => `${Math.round(b.getBoundingClientRect().left)},${Math.round(b.getBoundingClientRect().top)} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)} "${b.getAttribute('aria-label') ?? b.innerText}"`) : null; });
// delete
const del = page.getByRole('button', { name: 'Delete Crowbar' });
await del.click();
await page.waitForTimeout(500);
out.afterDeleteClick = await item('Crowbar');
out.confirmUi = await page.evaluate(() => [...document.querySelectorAll('.insert button')].map((b) => (b.getAttribute('aria-label') ?? b.innerText).replace(/\s+/g, ' ')).filter((t) => /delete|really|confirm|keep|cancel/i.test(t)).slice(0, 6));
await page.mouse.move(820, 300);
await lib.shot(page, 'b42-inventory-delete-pressed');
if ((await item('Crowbar')) !== 'GONE') {
  const again = page.getByRole('button', { name: /delete/i }).last();
  await again.click();
  await page.waitForTimeout(400);
  out.afterSecondClick = await item('Crowbar');
}
await lib.blurAll(page);
await page.keyboard.press('z');
await page.waitForTimeout(500);
out.afterUndo = await item('Crowbar');
// drag the Crowbar from the bag onto the Carried column head
const row = page.locator('.insert button').filter({ hasText: /Crowbar/ }).first();
await row.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
const rb = await row.boundingBox();
const carried = page.locator('.insert').getByText(/^CARRIED$/i).first();
const cb = await carried.boundingBox();
await page.mouse.move(rb.x + 80, rb.y + rb.height / 2);
await page.mouse.down();
await page.mouse.move(rb.x + 60, rb.y + rb.height / 2 - 10, { steps: 4 });
await page.mouse.move(cb.x + 80, cb.y + 60, { steps: 14 });
await page.waitForTimeout(350);
out.dragging = await page.evaluate(() => document.body.dataset.dragging ?? null);
out.loadWhileDrag = await page.evaluate(() => document.querySelector('.insert')?.innerText.match(/Load carried\s*([\d.]+)/)?.[1]);
await lib.shot(page, 'b43-inventory-dragging');
await page.mouse.up();
await page.waitForTimeout(700);
out.afterDrop = await item('Crowbar');
out.loadAfterDrop = await page.evaluate(() => document.querySelector('.insert')?.innerText.match(/Load carried\s*([\d.]+)/)?.[1]);
out.dmDrop = ((await lib.dmText(page)) ?? []).slice(-1)[0];
await page.mouse.move(820, 300);
await lib.shot(page, 'b44-inventory-dropped');
// drag enough weight to lose flight? move Serpent... instead read the flight plate
out.flight = await page.evaluate(() => document.querySelector('.insert')?.innerText.match(/FLIGHT [A-Z ]+/)?.[0]);
// Escape: drawer, then panel
await lib.blurAll(page);
const n = async () => ({ panel: await page.locator('.insert').count(), sel: (await lib.ui(page)).selectedItemId ?? null });
out.esc0 = await n();
await page.keyboard.press('Escape'); await page.waitForTimeout(300); out.esc1 = await n();
await page.keyboard.press('Escape'); await page.waitForTimeout(300); out.esc2 = await n();
return out;
