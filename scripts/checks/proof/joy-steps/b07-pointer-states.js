// Pointer: Hidden (the stage at night), the condition picker, HP drag, the dice pad, the mount card.
const out = {};
const c = () => lib.sheet(page);
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
const reset = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } await lib.blurAll(page); };
await reset();
await page.keyboard.press('z'); // take back the Second Wind spent by the [?] click
await page.waitForTimeout(300);
out.swBack = (await c()).resources.find((r) => r.id === 'second-wind')?.cur;
await page.keyboard.press('n');
await page.keyboard.press('Escape');
// Hidden
const hidden = page.getByRole('button', { name: /^Hidden:/ });
await hidden.scrollIntoViewIfNeeded();
await page.waitForTimeout(250);
out.scrollForHidden = await page.evaluate(() => document.querySelector('.app').scrollTop);
await hidden.hover();
await page.waitForTimeout(500);
await lib.shot(page, 'b12-hidden-preview-hover');
await hidden.click();
await page.waitForTimeout(700);
await page.mouse.move(820, 300);
await lib.shot(page, 'b13-hidden-on-scrolled');
await page.evaluate(() => document.querySelector('.app')?.scrollTo(0, 0));
await page.waitForTimeout(400);
out.unseen = await page.evaluate(() => document.querySelector('.sheet')?.getAttribute('data-unseen'));
out.rowsHidden = await rows();
out.inEffect = await page.evaluate(() => document.querySelector('.effect, .mast__effect, [class*="ineffect"]')?.innerText ?? [...document.querySelectorAll('*')].find((e) => /^IN EFFECT/i.test(e.textContent ?? '') && e.children.length < 6)?.innerText.replace(/\s+/g, ' ').slice(0, 120));
await lib.shot(page, 'b14-hidden-on-top');
// roll from hidden: advantage, then it ends
await lib.faces(page, [[18, 20], [5, 20], [11, 20]]);
await page.keyboard.press('q');
await page.waitForTimeout(1400);
out.hiddenRoll = await lib.stripText(page);
out.unseenAfter = await page.evaluate(() => document.querySelector('.sheet')?.getAttribute('data-unseen'));
// K: the condition picker
await reset();
await page.keyboard.press('k');
await page.waitForTimeout(500);
out.picker = await page.evaluate(() => { const p = document.querySelector('[role="dialog"], .picker, .cpick, [class*="picker"]'); return p ? { cls: String(p.className).slice(0, 40), box: [Math.round(p.getBoundingClientRect().left), Math.round(p.getBoundingClientRect().top), Math.round(p.getBoundingClientRect().width), Math.round(p.getBoundingClientRect().height)], text: p.innerText.replace(/\s+/g, ' ').slice(0, 500) } : null; });
out.pickerScroll = await page.evaluate(() => document.querySelector('.app').scrollTop);
await lib.shot(page, 'b15-condition-picker');
await page.keyboard.type('pois');
await page.waitForTimeout(300);
await lib.shot(page, 'b16-condition-picker-typed');
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
out.conditions = (await c()).combat?.conditions ?? null;
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
out.activeStamps = await page.evaluate(() => [...document.querySelectorAll('.cstamp')].map((e) => e.innerText.replace(/\s+/g, ' ')));
await page.evaluate(() => document.querySelector('.app')?.scrollTo(0, 0));
await page.waitForTimeout(300);
out.rowsPoisoned = await rows();
await lib.shot(page, 'b17-poisoned-top');
return out;
