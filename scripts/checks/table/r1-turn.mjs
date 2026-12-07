// Round 1 of the review: one full turn by pointer, a frame of every beat, and the stage's state
// printed at each. Headless. TABLE_URL (default http://localhost:5270/), --w, --h, --theme, --out.
//   node scripts/checks/table/r1-turn.mjs [--w 1280] [--h 1300] [--theme dark] [--out sub]
import path from 'node:path';
import fs from 'node:fs';
process.env.TABLE_URL = process.env.TABLE_URL ?? 'http://localhost:5270/';
const { launch, open, faces, card, stage, root } = await import('./lib.mjs');

const args = process.argv.slice(2);
const opt = { w: 1280, h: 1300, theme: undefined, out: '' };
while (args.length) {
  const a = args.shift();
  if (a === '--w') opt.w = Number(args.shift());
  else if (a === '--h') opt.h = Number(args.shift());
  else if (a === '--theme') opt.theme = args.shift();
  else if (a === '--out') opt.out = args.shift();
}
const dir = path.join(root, 'docs', 'design', 'shots', 'm3', 'table-r1', opt.out);
fs.mkdirSync(dir, { recursive: true });
const browser = await launch();
const { page } = await open(browser, { w: opt.w, h: opt.h, theme: opt.theme, touch: false });
const outside = [];
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('http://localhost') && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u);
});
let clicks = 0;
let travel = 0;
let at = { x: 560, y: 520 };
await page.mouse.move(at.x, at.y);
const shot = (name) => page.screenshot({ path: path.join(dir, name) });
/** The stage's height and the hand's top at every beat: a hand that moves when a roll lands is a fault. */
const heights = [];
const say = async (label) => {
  // the hand's place is measured from the stage's top edge, so a scrolled page reads the same
  const box = await page.evaluate(() => {
    const ev = document.querySelector('.ev')?.getBoundingClientRect();
    const hand = document.querySelector('.hand')?.getBoundingClientRect();
    return { ev: Math.round(ev?.height ?? 0), hand: Math.round((hand?.top ?? 0) - (ev?.top ?? 0)) };
  });
  heights.push({ label, ...box });
  console.log(label, JSON.stringify(await stage(page)), `stage ${box.ev} px, hand at ${box.hand}`);
};
/** A pointer press on the middle of an element, counted with the distance travelled to it. */
async function press(loc, label) {
  const el = typeof loc === 'string' ? page.locator(loc).first() : loc;
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  if (!b) throw new Error(`not on the page: ${label}`);
  const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  travel += Math.hypot(to.x - at.x, to.y - at.y);
  at = to;
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.waitForTimeout(120);
  await page.mouse.down();
  await page.mouse.up();
  clicks++;
  console.log(`  click ${clicks}: ${label} (${Math.round(travel)} px so far)`);
}

await shot('01-rest.png');
await say('rest');
await press(".fact[data-state-id='hidden']", 'Hidden');
await page.waitForTimeout(500);
await shot('02-hidden.png');

const rapier = card(page, '+1 Rapier');
const rb = await rapier.boundingBox();
await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2, { steps: 5 });
await page.waitForTimeout(350);
await shot('03-lifted.png');

await faces(page, [[7, 20], [4, 20], [9, 20]]);
await press(rapier, '+1 Rapier');
await page.waitForTimeout(60);
await shot('04a-roll-150ms.png');
console.log('  at +150ms the stage says:', JSON.stringify(await page.evaluate(() => ({ after: !!document.querySelector('.ev__after'), next: document.querySelectorAll('.ev__next .go').length, rolling: document.querySelector('.ev')?.dataset.rolling ?? null, tline: document.querySelector('.tline__body')?.textContent?.trim().slice(0, 60) }))));
await page.waitForTimeout(450);
await shot('04b-roll-650ms.png');
await page.waitForTimeout(1100);
await shot('04c-response-window.png');
await say('roll');

await faces(page, [[16, 20]]);
await press('.offer[data-boost="lucky"]', 'Lucky');
await page.waitForTimeout(220);
await shot('05a-lucky-350ms.png');
await page.waitForTimeout(900);
await shot('05b-after-lucky.png');
await say('lucky');

await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
await press('[data-judge="hit"]', 'Hit');
await page.waitForTimeout(1700);
await shot('06-damage.png');
await say('damage');

const cunning = card(page, 'Cunning Action');
const cb = await cunning.boundingBox();
travel += Math.hypot(cb.x + cb.width / 2 - at.x, cb.y + cb.height / 2 - at.y);
at = { x: cb.x + cb.width / 2, y: cb.y + cb.height / 2 };
await page.mouse.move(at.x, at.y, { steps: 5 });
await page.waitForTimeout(350);
await shot('07-cunning-lifted.png');
await faces(page, [[15, 20], [11, 20]]);
const hide = page.locator('.slot[data-note-on] .tcard__tab', { hasText: /hide/i }).first();
if (await hide.count()) await press(hide, 'Hide (on the lifted card)');
else {
  await press(cunning, 'Cunning Action');
  await page.waitForTimeout(400);
  await press(page.locator('.go--opt', { hasText: /hide/i }).first(), 'Hide (on the stage)');
}
await page.waitForTimeout(1700);
await shot('08-hide.png');
await say('hide');

await press('.endturn', 'End turn');
await page.waitForTimeout(700);
await shot('09-their-turn.png');
await say('end turn');
console.log('  clipboard:', await page.evaluate(() => navigator.clipboard.readText()).catch(() => '(not readable)'));
console.log(`FULL TURN: ${clicks} clicks, 0 keys, ${Math.round(travel)} px`);

await page.locator('[data-hotkey="d"]').first().fill('23');
await page.locator('[data-incoming-damage]').first().fill('18');
await page.waitForTimeout(400);
await shot('10-incoming.png');
await say('incoming');
await press(page.locator('.answer__go').first(), 'Shield from the first source');
await page.waitForTimeout(700);
await shot('11-shield.png');
await say('shield');
await press('.endturn', 'Start your turn');
await page.waitForTimeout(900);
await shot('12-new-turn.png');
await say('new turn');
console.log('  clipboard:', await page.evaluate(() => navigator.clipboard.readText()).catch(() => '(not readable)'));

const tops = [...new Set(heights.map((h) => h.hand))];
console.log(tops.length === 1 ? `the hand stayed ${tops[0]} px under the stage's top through the turn` : `THE HAND MOVED: ${heights.map((h) => `${h.label} ${h.hand}`).join(', ')}`);
console.log(page.errs.length ? 'ERRORS\n' + [...new Set(page.errs)].slice(0, 12).join('\n') : 'no console errors');
console.log(outside.length ? 'OUTSIDE REQUESTS\n' + outside.join('\n') : 'no requests to outside hosts');
await browser.close();
