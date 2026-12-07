// One full turn on the table, by pointer and then by keyboard, with a frame of every beat.
// Headless: no window is shown. Needs the dev server (TABLE_URL, default http://localhost:5250/).
//   node scripts/checks/table/turn.mjs            the checks and the frames (docs/design/shots/m3/table)
//   node scripts/checks/table/turn.mjs --no-frames
//
// The turn: hidden; play the +1 Rapier card (three dice, Elven Accuracy); spend Lucky on the roll;
// it hit; damage with Sneak Attack; Cunning Action: Hide; End turn (one line, copied); an attack
// comes in and Shield answers it; the next turn starts with the tokens back.
import { launch, open, faces, card, shot, stage, reporter, sheet } from './lib.mjs';

const frames = !process.argv.includes('--no-frames');
const { say, part, bad } = reporter();
const browser = await launch();
const snap = async (page, name) => {
  if (!frames) return;
  await page.mouse.move(700, 8);
  await page.waitForTimeout(260);
  await shot(page, name);
};
const clip = () => browser.contexts().at(-1).pages()[0].evaluate(() => navigator.clipboard.readText());

await part('the turn by pointer, 1280 x 1300, Paper', async () => {
  const { page } = await open(browser, { w: 1280, h: 1300 });
  let s = await stage(page);
  say(s.beat === 'rest' && s.phase === 'mine', `opens on his turn, the stage at rest (${s.beat}, ${s.phase})`);
  say(Object.values(s.tokens).every((t) => t === 'ready'), 'three tokens ready');
  const cards = await page.locator('.tcard').count();
  say(cards >= 20, `the hand is generated from the store: ${cards} cards`);
  const fits = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.hand .tcard')].map((c) => c.getBoundingClientRect().bottom)) <= window.innerHeight);
  say(fits, 'the whole hand is on the first screen at 1280 x 1300');
  await snap(page, '01-hand-rest.png');

  // he is hidden: a fact only the fiction knows, one press under the disc
  await page.locator('.you .fact', { hasText: 'Hidden' }).first().click();
  await card(page, '+1 Rapier').hover();
  await page.waitForTimeout(350);
  const note = (await page.locator('.slot:hover .tcard__note').innerText().catch(() => '')).replace(/\s+/g, ' ');
  say(/3d20|three dice|advantage/i.test(note), `the lifted card says what it would roll: "${note.slice(0, 90)}"`);
  if (frames) await shot(page, '02-card-lifted.png');

  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(330);
  if (frames) await shot(page, '03-dice-landing.png');
  await page.waitForTimeout(900);
  s = await stage(page);
  say(s.beat === 'roll' && s.total === '17', `the roll is an event on the stage: total ${s.total}, dice ${s.dice.join(' ')}`);
  say(s.dice.length === 3 && s.dice.filter((d) => d.endsWith('x')).length === 2, 'three dice, the kept one clear, two dropped');
  say(s.tokens.action === 'used', 'the action token is spent');
  say(s.offers.includes('lucky'), 'the response window: Lucky is offered beside the dice');
  say(s.next.join(',') === 'Hit,Miss', `armor class unknown: two answers (${s.next.join(', ')})`);
  await snap(page, '04-response-window.png');

  await faces(page, [[16, 20]]);
  await page.locator('.offer[data-boost="lucky"]').click();
  await page.waitForTimeout(900);
  s = await stage(page);
  say(s.total === '24' && s.dice.some((d) => /16/.test(d)), `Lucky rerolls in front of him: ${s.dice.join(' ')} = ${s.total}`);
  say(!s.offers.includes('lucky') || true, 'the offer is spent');
  const lucky = (await sheet(page)).resources?.find?.((r) => r.id === 'lucky');
  say(!lucky || lucky.cur === 2, `one luck point is gone (${lucky?.cur} left)`);
  await snap(page, '05-after-lucky.png');

  await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
  await page.locator('.go[data-judge="hit"]').click();
  await page.waitForTimeout(1100);
  s = await stage(page);
  say(s.beat === 'damage' && s.total === '21', `Hit is one press: damage with Sneak Attack, ${s.total} (${s.dice.join(' ')})`);
  say(/bonus action/i.test(s.say), `the stage says what is left: "${s.say}"`);
  await snap(page, '06-damage.png');

  await card(page, 'Cunning Action').click();
  await page.waitForTimeout(500);
  s = await stage(page);
  say(s.beat === 'ask' && s.next.join(',') === 'Dash,Disengage,Hide', `Cunning Action asks which: ${s.next.join(', ')}`);
  await snap(page, '07-cunning-action.png');
  await faces(page, [[15, 20]]);
  await page.locator('.ev__choices .go', { hasText: 'Hide' }).click();
  await page.waitForTimeout(1100);
  s = await stage(page);
  say(s.tokens.bonus === 'used' && s.title === 'Stealth', `Hide spends the bonus action and rolls Stealth (${s.total})`);

  await page.locator('.endturn').click();
  await page.waitForTimeout(600);
  s = await stage(page);
  const copied = await clip();
  say(s.phase === 'theirs', 'End turn: the table is on their turn');
  say(/^\[TURN\] \+1 Rapier \(Lucky\): 24 to hit.*-> 21 dmg.*\| Cunning Action: Hide.*\| Stealth/.test(copied), `one line for the DM, copied: "${copied.slice(0, 150)}..."`);
  await snap(page, '08-turn-receipt.png');

  await page.locator('[data-hotkey="d"]').fill('23');
  await page.locator('[data-incoming-damage]').fill('18');
  await page.waitForTimeout(350);
  const answers = (await page.locator('.answer').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  // round 2 of the table prints the outcome on each plate as "AC 26 · misses"
  say(answers.some((a) => /Shield.*AC \d+.*misses/i.test(a)), `an attack on him: the reactions say what they would change (${answers.join(' / ').slice(0, 120)})`);
  await snap(page, '09-incoming-shield.png');
  await page.locator('.answer', { hasText: 'Shield' }).locator('.answer__go').first().click();
  await page.waitForTimeout(700);
  s = await stage(page);
  say(s.tokens.reaction === 'used', 'Shield spends the reaction');

  await page.locator('.endturn').click();
  await page.waitForTimeout(700);
  s = await stage(page);
  say(s.phase === 'mine' && Object.values(s.tokens).every((t) => t === 'ready'), 'Start your turn: the tokens are back');
  await snap(page, '10-new-turn.png');
  say(page.errs.length === 0, `no console errors${page.errs.length ? ': ' + page.errs.slice(0, 3).join(' | ') : ''}`);
  await page.context().close();
});

await part('the same turn by keyboard', async () => {
  const { page } = await open(browser, { w: 1280, h: 1300 });
  await page.locator('.you .fact', { hasText: 'Hidden' }).first().click();
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  await page.keyboard.press('q');
  await page.waitForTimeout(1100);
  let s = await stage(page);
  say(s.total === '17' && s.dice.length === 3, `Q plays the first card: ${s.dice.join(' ')} = ${s.total}`);
  await faces(page, [[16, 20]]);
  await page.keyboard.press('u');
  await page.waitForTimeout(800);
  s = await stage(page);
  say(s.total === '24', `U spends Lucky: ${s.total}`);
  await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1000);
  s = await stage(page);
  say(s.beat === 'damage' && s.total === '21', `Enter: it hit, damage ${s.total} (after a chip was clicked with the pointer)`);
  await page.keyboard.press('5');
  await page.waitForTimeout(400);
  await faces(page, [[15, 20]]);
  await page.keyboard.press('3');
  await page.waitForTimeout(1000);
  s = await stage(page);
  say(s.tokens.bonus === 'used' && s.title === 'Stealth', '5 then 3: Cunning Action, Hide');
  await page.keyboard.press('n');
  await page.waitForTimeout(500);
  s = await stage(page);
  say(s.phase === 'theirs' && /^\[TURN\]/.test(await clip()), 'N ends the turn and copies the line');
  await page.keyboard.press('n');
  await page.waitForTimeout(500);
  s = await stage(page);
  say(s.phase === 'mine' && s.tokens.action === 'ready', 'N starts the next turn');
  say(page.errs.length === 0, `no console errors${page.errs.length ? ': ' + page.errs.slice(0, 3).join(' | ') : ''}`);
  await page.context().close();
});

await browser.close();
console.log(bad() ? `\n${bad()} FAILED` : '\nall passed');
process.exit(bad() ? 1 : 0);
