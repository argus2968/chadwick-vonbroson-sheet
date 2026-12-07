// Second pass over the play fixes: edits that must not double an undo step, the new pool, the copy of
// an attack, the rest sheet's Enter, Lucky under disadvantage, moments on the disc, the foot of the mast.
import { launch, open, sheet, faces, shot } from './lib.mjs';
const browser = await launch();
let bad = 0;
const say = (ok, text) => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + text);
};
const part = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    bad++;
    console.log('FAIL ' + name + ': ' + String(e.message).split('\n')[0]);
  }
};
const acOf = (page) => page.evaluate(() => Number((document.querySelector('.ac')?.textContent ?? '').match(/\d+/)?.[0] ?? NaN));

await part('ac modifier', async () => {
  const { ctx, page } = await open(browser, { w: 1280, h: 1300 });
  const ac0 = await acOf(page);
  await page.keyboard.press('F2');
  await page.waitForTimeout(400);
  await page.locator('.acedit button', { hasText: 'Add modifier' }).click();
  await page.waitForTimeout(300);
  const ac1 = await acOf(page);
  const field = page.locator('.acedit__row input').nth(1);
  await field.fill('2');
  await field.press('Enter');
  await page.waitForTimeout(200);
  await field.focus();
  await field.press('Enter');
  await page.locator('.acedit__row input').nth(0).focus();
  await page.waitForTimeout(200);
  await page.keyboard.press('F2');
  await page.waitForTimeout(300);
  const ac2 = await acOf(page);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  const u1 = await acOf(page);
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  const u2 = await acOf(page);
  say(ac1 === ac0 + 1 && ac2 === ac0 + 2 && u1 === ac0 + 1 && u2 === ac0, `armor class ${ac0} -> ${ac1} -> ${ac2}; Z -> ${u1}; Z -> ${u2} (one step per change)`);
  await ctx.close();
});

await part('new pool', async () => {
  const { ctx, page } = await open(browser, { w: 1280, h: 1300 });
  await page.keyboard.press('F2');
  await page.waitForTimeout(400);
  await page.locator('button', { hasText: /^s*Add pools*$/ }).first().click();
  await page.waitForTimeout(300);
  const form = page.locator('form, [role=form], .recform, .record').filter({ hasText: 'New pool' }).last();
  const inputs = await form.locator('input').evaluateAll((l) => l.map((i) => `${i.getAttribute('aria-label') ?? i.name}|${i.placeholder}|${i.value}`));
  console.log('     fields: ' + inputs.join(' ; '));
  await form.locator('input').first().fill('Verify pool');
  const max = form.locator('input').nth(1);
  await max.fill('4');
  await max.press('Tab');
  await form.getByRole('button', { name: /Add pool/ }).click();
  await page.waitForTimeout(400);
  const c = await sheet(page);
  const p = c.resources.find((r) => r.name === 'Verify pool');
  say(!!p && p.max === 4 && p.cur === 4, `new pool with "Left now" empty: max ${p?.max}, left ${p?.cur}`);
  await ctx.close();
});

await part('copy attack', async () => {
  const { ctx, page } = await open(browser, { w: 1280, h: 1300 });
  const before = 'n/a';
  await page.keyboard.press('F2');
  await page.waitForTimeout(400);
  const label = await page.locator('.atkedit__copy').first().getAttribute('aria-label');
  await page.locator('.atkedit__copy').first().click();
  await page.waitForTimeout(400);
  const c = await sheet(page);
  const keys = Object.keys(c).filter((k) => /attack/i.test(k));
  const custom = (c.attacks ?? []).find((a) => a.custom);
  console.log('     ' + label + ' -> ' + JSON.stringify(custom).slice(0, 260) + ' (keys ' + keys.join(',') + ', before ' + before + ')');
  await page.keyboard.press('F2');
  await page.waitForTimeout(400);
  // (the table: the attack rows are the hand's cards; the roll lands in the stage's event, .ev)
  const rows = await page.locator('.hand .tcard[data-group="attack"] .tcard__name').evaluateAll((l) => l.map((r) => r.textContent.trim()).filter(Boolean));
  console.log('     cards: ' + rows.join(' | '));
  say(!!custom && rows.some((n) => n === custom.name), 'the copy is a card of its own in the hand');
  const row = page.locator('.hand .tcard[data-group="attack"]').filter({ has: page.locator('.tcard__name', { hasText: custom.name }) }).first();
  await faces(page, [[14, 20], [14, 20], [14, 20]]);
  await row.click();
  await page.waitForTimeout(900);
  const strip = await page.locator('.ev').innerText();
  say(/\d/.test(strip) && page.errs.length === 0, 'the copy rolls: ' + strip.replace(/\s+/g, ' ').slice(0, 110) + (page.errs.length ? ' ERR ' + page.errs[0] : ''));
  await ctx.close();
});

await part('rest enter', async () => {
  const { ctx, page } = await open(browser, { w: 1280, h: 1300 });
  await page.evaluate(() => 0);
  // take some damage first so a rest has something to show
  // (the hand now holds a Greater Restoration card, so the Rest tool is found by its own label)
  const btn = page.getByRole('button', { name: /^Rest:/ }).first();
  console.log('     opener: ' + (await btn.getAttribute('aria-label')) + ' / ' + (await btn.innerText()).replace(/\s+/g, ' '));
  await btn.click();
  await page.waitForTimeout(500);
  const open1 = await page.locator('.rest__sheet').count();
  await page.locator('.rest__kind[data-kind=long]').click();
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const open2 = await page.locator('.rest__sheet').count();
  const disc = await page.locator('.sun').innerText();
  say(open1 === 1 && open2 === 0, `Enter on the chosen tab takes the rest (sheet ${open1} -> ${open2})`);
  say(/long rest/i.test(disc), 'the disc prints the rest: ' + disc.replace(/\s+/g, ' ').slice(0, 80));
  await shot(page, 'moment-rest-1280.png', { x: 0, y: 100, width: 640, height: 420 });
  await ctx.close();
});

await part('lucky under disadvantage', async () => {
  const { ctx, page } = await open(browser, { w: 1280, h: 1300 });
  // (the table: disadvantage by hand is the situation's chip; Lucky is offered on the stage)
  await page.locator('.sit .fact--hand[aria-keyshortcuts="X"]').click();
  await page.waitForTimeout(200);
  await faces(page, [[5, 20], [12, 20], [17, 20]]);
  await page.keyboard.press('q');
  await page.waitForTimeout(1000);
  const lucky = page.locator('.offer[data-boost="lucky"]').first();
  say((await lucky.count()) === 1, 'a Lucky key is offered on the roll');
  await lucky.click();
  await page.waitForTimeout(1000);
  const dice = await page.locator('.ev__dice .sdie').evaluateAll((l) => l.map((d) => d.textContent.trim()));
  const text = (await page.locator('.ev').innerText()).replace(/\s+/g, ' ');
  // (the table's die carries its source as a label: "17Lucky" is the Lucky die showing 17)
  say(dice.length >= 3 && dice.some((d) => /^17(\D|$)/.test(d)), 'three d20 are printed: ' + dice.join(', '));
  say(/any of the three|three dice, and you choose/.test(text), 'the text says he chooses any of the three: ' + (text.match(/Lucky under[^.]*\./)?.[0] ?? text.slice(0, 160)));
  await shot(page, 'lucky-dis-1280.png', { x: 300, y: 380, width: 700, height: 260 });
  await ctx.close();
});

await part('foot of the mast', async () => {
  for (const w of [1280, 1500, 2560]) {
    const { ctx, page } = await open(browser, { w, h: 1300 });
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)?.getBoundingClientRect();
      const tools = q('.tools') ?? q('.mast__tools'), foot = q('.mast__foot'), side = q('.mast--side');
      const kids = [...document.querySelectorAll('.tools__row')].flatMap((row, i) => [...row.children].map((k) => i * 1000 + Math.round(k.getBoundingClientRect().y)));
      return { tools: tools && [Math.round(tools.y), Math.round(tools.height)], foot: foot && [Math.round(foot.x), Math.round(foot.y), Math.round(foot.width), Math.round(foot.height)], side: side && [Math.round(side.x), Math.round(side.y), Math.round(side.width), Math.round(side.height)], rows: [...new Set(kids)].length, over: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    say(!m.over && m.rows <= 2, `${w}: tools in ${m.rows} row(s), foot ${JSON.stringify(m.foot)}, side ${JSON.stringify(m.side)}, sideways scroll ${m.over}`);
    if (w === 2560) await shot(page, 'wide-2560.png');
    await ctx.close();
  }
});

await browser.close();
console.log(bad ? `FAILED ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
