// Search finds the sheet's own tools: edit mode, each editor, exports, notes; a rest opens the rest sheet.
import { launch, open, shot } from './lib.mjs';
const browser = await launch();
let bad = 0;
const say = (ok, text) => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + text);
};
const { page } = await open(browser, { w: 1280, h: 1300 });
const find = async (q) => {
  await page.keyboard.press('/');
  await page.waitForSelector('.search__row');
  await page.keyboard.type(q, { delay: 15 });
  await page.waitForTimeout(350);
  return page.locator('.search__row').evaluateAll((l) => l.slice(0, 6).map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
};
const shut = async () => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
};
let rows = await find('export');
say(/^Export, import and print/.test(rows[0] ?? ''), 'export -> ' + rows[0]);
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
say(await page.evaluate(() => /save json/i.test(document.body.innerText)), 'Enter opens the panel with the export keys');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

rows = await find('edit');
say(/^Edit the sheet/.test(rows[0] ?? ''), 'edit -> ' + rows.slice(0, 3).join(' | '));
await shot(page, 'search-edit-1280.png');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
say(await page.evaluate(() => !!document.querySelector('.acedit') && !!document.querySelector('.hpmax')), 'Enter starts edit mode');
await page.keyboard.press('F2');
await page.waitForTimeout(300);

rows = await find('max hp');
say(/^Edit max HP/.test(rows[0] ?? ''), 'max hp -> ' + rows[0]);
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
say(await page.evaluate(() => !!document.querySelector('.hpmax') && !document.querySelector('.acedit')), 'Enter opens the maximum hit points editor alone');
await page.keyboard.press('F2');
await page.waitForTimeout(300);
await page.evaluate(() => document.activeElement?.blur());

rows = await find('notes');
say(/^Notes/.test(rows[0] ?? ''), 'notes -> ' + rows[0]);
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
const notes = await page.evaluate(() => {
  const n = document.getElementById('cj-notes');
  const host = n?.closest('.cj');
  return n ? Math.round(n.getBoundingClientRect().y) : null;
});
say(notes !== null && notes < 700, 'Enter opens the campaign panel at Notes (top of the section at y ' + notes + ')');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.evaluate(() => document.activeElement?.blur());

rows = await find('steed');
const doubled = rows.filter((r) => /(Pegasus Steed).*\1/.test(r.split('…')[0] ?? r));
console.log('     steed -> ' + rows.join(' | '));
say(doubled.length === 0, 'the mount is named once in each row');
await shut();

rows = await find('long rest');
say(/^Long rest/.test(rows[0] ?? ''), 'long rest -> ' + rows[0]);
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
const kind = await page.evaluate(() => document.querySelector('.rest__kind[aria-checked=true]')?.getAttribute('data-kind') ?? null);
say(kind === 'long', 'Enter opens the rest sheet on the long rest (nothing has changed yet): ' + kind);
await shot(page, 'search-rest-1280.png');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
say((await page.locator('.rest__sheet').count()) === 0 && /long rest/i.test(await page.locator('.sun').innerText()), 'Enter there takes the rest');
say(page.errs.length === 0, 'no page errors ' + page.errs.join(' | '));
await browser.close();
console.log(bad ? `FAILED ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
