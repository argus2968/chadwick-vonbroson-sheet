// Campaign: tracker presses, a session note, the rulings section, one ruling flipped (Sneak Attack once per turn) and its effect.
const out = {};
const c = () => lib.sheet(page);
const seg = page.locator('.insert button').filter({ hasText: /UNFOUND|LOCATED|SECURED/i });
out.segCount = await seg.count();
await seg.nth(0).click();
await page.waitForTimeout(200);
await seg.nth(0).click();
await page.waitForTimeout(200);
await seg.nth(1).click();
await page.waitForTimeout(300);
out.rod = JSON.stringify((await c()).campaign?.rod ?? (await c()).campaign).slice(0, 200);
const note = page.getByPlaceholder(/What happened this session/);
await note.click();
await page.keyboard.type('Met the Zhentarim fixer at the Yawning Portal. Owes us 200 gp.');
await page.waitForTimeout(600);
out.note = ((await c()).campaign?.sessionNotes ?? '').slice(0, 80);
await page.mouse.move(700, 300);
await lib.shot(page, 'a76-campaign-tracker-note');
// rulings
await page.locator('.insert').getByRole('button', { name: /^Rulings$/i }).first().click().catch(() => {});
await page.waitForTimeout(600);
await lib.shot(page, 'a77-campaign-rulings');
const rule = page.locator('.cj-rule').filter({ hasText: /Sneak Attack not limited to once per turn/i }).first();
out.ruleCount = await rule.count();
await rule.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
out.ruleText = (await rule.innerText()).replace(/\s+/g, ' ').slice(0, 600);
out.ruleBox = await rule.evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
await lib.shot(page, 'a78-ruling-sneak-before');
out.sides = await rule.locator('.cj-two__side').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-side')}:${e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked')}:${e.textContent.replace(/\s+/g, ' ').slice(0, 60)}`));
const before = JSON.stringify((await c()).settings?.rulings ?? {});
await rule.locator('.cj-two__side[data-side="right"]').click();
await page.waitForTimeout(400);
let after = JSON.stringify((await c()).settings?.rulings ?? {});
if (after === before) {
  await rule.locator('.cj-two__side[data-side="left"]').click();
  await page.waitForTimeout(400);
  after = JSON.stringify((await c()).settings?.rulings ?? {});
}
out.rulings = { before, after };
await page.mouse.move(700, 300);
await page.waitForTimeout(300);
await lib.shot(page, 'a79-ruling-sneak-flipped');
return out;
