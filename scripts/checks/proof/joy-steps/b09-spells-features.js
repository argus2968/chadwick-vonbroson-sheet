// S: Spells (cast from a slot, from the Ring, store a spell, scribe a scroll). F: Features and the play guide.
const out = {};
const c = () => lib.sheet(page);
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
await page.locator('.mount__toggle').click().catch(() => {});
await lib.blurAll(page);
await page.keyboard.press('s');
await page.waitForTimeout(800);
out.spellsScroll = await page.evaluate(() => { const b = document.querySelector('.insert__body'); return [b?.scrollHeight, b?.clientHeight]; });
out.spellsHeads = await page.evaluate(() => [...document.querySelectorAll('.insert h2, .insert h3, .insert h4')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 40)));
await page.mouse.move(820, 300);
await lib.shot(page, 'b30-spells');
// cast Bless from a slot
const slots0 = (await c()).resources.find((r) => r.id === 'sorcerer-slots-1')?.cur;
const blessSlot = page.locator('[data-spell="bless"] [data-source^="slot:"]').first();
out.blessSlotCount = await blessSlot.count();
if (out.blessSlotCount) { await blessSlot.scrollIntoViewIfNeeded(); await blessSlot.click(); await page.waitForTimeout(700); }
out.afterBless = { slots: [slots0, (await c()).resources.find((r) => r.id === 'sorcerer-slots-1')?.cur], conc: (await c()).combat?.concentration, dm: ((await lib.dmText(page)) ?? []).slice(-1)[0] };
await page.mouse.move(820, 300);
await lib.shot(page, 'b31-spells-bless-cast');
// the Ring section
const ring = page.locator('.insert').getByText(/Ring of Spell Storing/i).first();
await ring.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
out.ringText = await page.evaluate(() => { const el = [...document.querySelectorAll('.insert section, .insert .sp-ring, .insert [class*="ring"]')].find((e) => /Ring of Spell Storing/i.test(e.textContent) && e.getBoundingClientRect().height > 60 && e.getBoundingClientRect().height < 700); return el ? `${String(el.className).slice(0, 30)}: ${el.innerText.replace(/\s+/g, ' ').slice(0, 600)}` : null; });
await lib.shot(page, 'b32-spells-ring');
await page.locator('.insert__body').evaluate((b) => b.scrollTo(0, b.scrollHeight));
await page.waitForTimeout(300);
await lib.shot(page, 'b33-spells-bottom');
await lib.blurAll(page);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
// F
await page.keyboard.press('f');
await page.waitForTimeout(800);
out.featScroll = await page.evaluate(() => { const b = document.querySelector('.insert__body'); return [b?.scrollHeight, b?.clientHeight]; });
out.featHeads = await page.evaluate(() => [...document.querySelectorAll('.insert h2, .insert h3, .insert h4, .insert [role="tab"]')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 40)).slice(0, 50));
await lib.shot(page, 'b34-features');
const guide = page.locator('.insert').getByRole('tab', { name: /play guide|playbook/i }).or(page.locator('.insert button').filter({ hasText: /play guide|playbook/i })).first();
out.guideCount = await guide.count();
if (out.guideCount) { await guide.click(); await page.waitForTimeout(600); }
out.guideText = await page.evaluate(() => document.querySelector('.insert')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
await page.mouse.move(820, 300);
await lib.shot(page, 'b35-play-guide');
return out;
