// The rest sheet: short rest with hit dice, long rest, dawn.
const out = {};
const dmLast = async () => ((await lib.dmText(page)) ?? []).slice(-1)[0];
const vit = async () => {
  const c = await lib.sheet(page);
  return { hp: c.vitals.hp, hd: Object.entries(c.vitals.hitDice).map(([k, v]) => `${k}:${v.cur}/${v.max}`).join(' ') };
};
const pools = async () => {
  const c = await lib.sheet(page);
  return (c.resources ?? []).map((r) => `${r.id}:${r.cur}`).join(' ');
};
// is there a key that opens the rest sheet? try the likely ones without the pointer
out.restKeyTried = [];
for (const k of ['F4', 'Shift+R']) {
  await page.keyboard.press(k);
  await page.waitForTimeout(200);
  out.restKeyTried.push(`${k}:${await page.locator('.rest').count()}`);
}
await page.keyboard.press('Escape');
await page.getByRole('button', { name: /^Rest:/ }).click();
await page.waitForTimeout(600);
out.restOpen = await page.locator('.rest').count();
out.restText = await page.evaluate(() => document.querySelector('.rest')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
out.restBox = await lib.boxes(page, ['.rest']);
await lib.shot(page, 'a50-rest-short-open');
await lib.faces(page, [[6, 8]]);
await page.keyboard.press('1');
await page.waitForTimeout(700);
await lib.faces(page, [[9, 10]]);
await page.keyboard.press('2');
await page.waitForTimeout(700);
out.afterDice = await vit();
out.restText2 = await page.evaluate(() => document.querySelector('.rest')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
await lib.shot(page, 'a51-rest-short-dice');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await lib.shot(page, 'a52-rest-short-taken-400ms');
await page.waitForTimeout(1000);
out.afterShort = { v: await vit(), pools: await pools(), dm: await dmLast(), open: await page.locator('.rest').count() };

// long rest
await page.getByRole('button', { name: /^Rest:/ }).click();
await page.waitForTimeout(400);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(400);
out.longText = await page.evaluate(() => document.querySelector('.rest')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
await lib.shot(page, 'a53-rest-long-open');
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(350);
out.dawnText = await page.evaluate(() => document.querySelector('.rest')?.innerText.replace(/\s+/g, ' ').slice(0, 500));
await lib.shot(page, 'a54-rest-dawn-open');
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('Enter');
await page.waitForTimeout(450);
await lib.shot(page, 'a55-rest-long-taken-450ms');
await page.waitForTimeout(1200);
out.afterLong = { v: await vit(), pools: await pools(), dm: await dmLast(), open: await page.locator('.rest').count() };
await lib.shot(page, 'a56-after-long-rest');
return out;
