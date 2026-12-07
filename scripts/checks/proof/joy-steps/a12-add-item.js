// Inventory: add "Brass Lantern" (2 lb) straight into the Bag of Holding; then select it, edit, charges; coins.
const out = {};
const c = () => lib.sheet(page);
await page.locator('.inv-bar__add').click();
await page.waitForTimeout(400);
out.formFields = await page.evaluate(() => {
  const f = document.querySelector('.inv-add');
  return f ? [...f.querySelectorAll('label, input, select, textarea, button')].map((e) => `${e.tagName[0]}:${(e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)}${e.value !== undefined && e.tagName !== 'BUTTON' ? '=' + e.value : ''}`).slice(0, 60) : null;
});
await page.getByLabel('Name', { exact: true }).fill('Brass Lantern');
const weight = page.getByRole('textbox', { name: 'Weight of one' });
await weight.fill('2');
await weight.press('Tab');
await page.waitForTimeout(200);
await lib.shot(page, 'a71-add-item-form');
return out;
