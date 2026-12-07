// Pointer play at 1280 x 1300, fresh character. The attack row: where the pointer can roll, what hovering shows and when,
// whether anything moves under the pointer, whether a card pins itself after a roll.
const out = {};
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
const cards = () => page.evaluate(() => [...document.querySelectorAll('[role="tooltip"], .tipcard, .tip-card, .rulecard, [class*="tip__"], [data-tip-depth]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${String(e.className).slice(0, 30)} pinned=${e.getAttribute('data-pinned') ?? /pinned/i.test(e.textContent.slice(0, 400))} "${e.textContent.replace(/\s+/g, ' ').slice(0, 90)}"`));
out.rows0 = await rows();

// hover the name of Booming Blade: does a card open, and after how long?
const name = page.locator('[data-row="atk-bb"] .atk__name');
const nb = await name.boundingBox();
await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2);
await page.waitForTimeout(200);
out.cardAt200 = (await cards()).length;
await page.waitForTimeout(250);
out.cardAt450 = await cards();
await lib.shot(page, 'b01-hover-attack-name');
out.cursor = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [nb.x + nb.width / 2, nb.y + nb.height / 2]);
out.elAtName = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return `${e.tagName}.${String(e.className).slice(0, 30)} ${e.getAttribute('aria-label') ?? ''}`; }, [nb.x + nb.width / 2, nb.y + nb.height / 2]);

// click the name: rolls to hit
await lib.faces(page, [[13, 20]]);
await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2);
await page.waitForTimeout(150);
out.rows150 = await rows();
await page.waitForTimeout(1200);
out.rowsAfterClick = await rows();
out.strip = await lib.stripText(page);
// keep the pointer where it is for 1.5 s: does a rule card pin itself?
await page.waitForTimeout(1500);
out.cardsAfterRollHover = await cards();
await lib.shot(page, 'b02-clicked-name-pointer-still');

// the [?] footnote: hover 300 ms
const fn = page.locator('[data-row="atk-bb"] .atk__fn');
const fb = await fn.boundingBox();
await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
const t0 = Date.now();
await page.waitForFunction(() => [...document.querySelectorAll('[role="tooltip"], [data-tip-depth], .tipcard')].some((e) => e.getBoundingClientRect().width > 0), null, { timeout: 2500, polling: 16 }).catch(() => {});
out.fnOpenMs = Date.now() - t0;
await page.waitForTimeout(350);
out.fnCard = await cards();
await lib.shot(page, 'b03-footnote-card');
return out;
