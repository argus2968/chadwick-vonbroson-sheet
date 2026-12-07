// Pointer: drag the hit point scale (preview, release), the dice pad (3d6), the mount card.
const out = {};
const c = () => lib.sheet(page);
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
// clear poisoned
await page.keyboard.press('k'); await page.waitForTimeout(300); await page.keyboard.type('pois'); await page.waitForTimeout(200); await page.keyboard.press('Enter'); await page.waitForTimeout(400); await page.keyboard.press('Escape');
await lib.blurAll(page);
out.cond = (await c()).combat?.conditions;
// HP drag: from the 70 mark to about 45
const sb = await page.locator('.hp__scale').boundingBox();
out.scaleBox = sb;
await page.mouse.move(sb.x + sb.width - 3, sb.y + sb.height / 2);
await page.mouse.down();
await page.mouse.move(sb.x + sb.width * 0.8, sb.y + sb.height / 2, { steps: 6 });
await page.mouse.move(sb.x + sb.width * (45 / 70), sb.y + sb.height / 2, { steps: 8 });
await page.waitForTimeout(300);
out.dragNote = await page.evaluate(() => document.querySelector('.hp__note')?.innerText.replace(/\s+/g, ' '));
out.dragShown = await page.evaluate(() => document.querySelector('.hp__now')?.innerText ?? document.querySelector('.hp__now [aria-label]')?.getAttribute('aria-label'));
out.rowsDrag = await rows();
await lib.shot(page, 'b20-hp-drag-preview');
await page.mouse.up();
await page.waitForTimeout(1300);
out.hpAfterDrag = (await c()).vitals.hp;
out.dmDrag = ((await lib.dmText(page)) ?? []).slice(-1)[0];
out.rowsAfterDrag = await rows();
// heal back by dragging right
await page.mouse.move(sb.x + sb.width * (out.hpAfterDrag / 70), sb.y + sb.height / 2);
await page.mouse.down();
await page.mouse.move(sb.x + sb.width - 2, sb.y + sb.height / 2, { steps: 10 });
await page.waitForTimeout(250);
await lib.shot(page, 'b21-hp-drag-heal-preview');
await page.mouse.up();
await page.waitForTimeout(1000);
out.hpAfterHealDrag = (await c()).vitals.hp;
// dice pad: + twice then d6
await page.getByRole('button', { name: 'One die more' }).click();
await page.getByRole('button', { name: 'One die more' }).click();
await page.waitForTimeout(150);
await lib.faces(page, [[4, 6], [6, 6], [1, 6]]);
await page.getByRole('button', { name: /^Roll 3d6/ }).click();
await page.waitForTimeout(1200);
out.pad = { strip: await lib.stripText(page), dm: ((await lib.dmText(page)) ?? []).slice(-1)[0] };
await page.mouse.move(820, 620);
await lib.shot(page, 'b22-dice-pad-3d6');
// mount card
const mt = page.locator('.mount__toggle');
await mt.click();
await page.waitForTimeout(600);
out.mountText = await page.evaluate(() => document.querySelector('.mount')?.innerText.replace(/\s+/g, ' ').slice(0, 700));
out.mountBox = await lib.boxes(page, ['.mount']);
await page.mouse.move(820, 300);
await lib.shot(page, 'b23-mount-open');
await lib.faces(page, [[16, 20]]);
await page.locator('.mount__hit').click();
await page.waitForTimeout(1400);
out.hooves = { strip: await lib.stripText(page), dm: ((await lib.dmText(page)) ?? []).slice(-1)[0] };
await page.mouse.move(820, 300);
await lib.shot(page, 'b24-mount-hooves');
return out;
