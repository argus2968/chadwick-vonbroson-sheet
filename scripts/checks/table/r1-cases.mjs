// Round 1 of the review: the blockers, each on a fresh sheet, by pointer. Prints what the table
// says and writes a frame of the stage for each. Headless. TABLE_URL (default http://localhost:5270/).
//   node scripts/checks/table/r1-cases.mjs [case ...]     cases: longbow late down dead massive blade cloak
import path from 'node:path';
import fs from 'node:fs';
process.env.TABLE_URL = process.env.TABLE_URL ?? 'http://localhost:5270/';
const { launch, open, faces, card, stage, root, reporter } = await import('./lib.mjs');
const dir = path.join(root, 'docs', 'design', 'shots', 'm3', 'table-r1', 'cases');
fs.mkdirSync(dir, { recursive: true });
const want = process.argv.slice(2);
const browser = await launch();
const { say, part, bad } = reporter();
const txt = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join(' | '), sel);
const shot = (page, name) => page.screenshot({ path: path.join(dir, name), clip: { x: 0, y: 340, width: 810, height: 460 } });
const whole = (page, name) => page.screenshot({ path: path.join(dir, name) });
const click = async (page, sel, ms = 350) => {
  await (typeof sel === 'string' ? page.locator(sel).first() : sel).click();
  await page.waitForTimeout(ms);
};
const fresh = async () => (await open(browser, { w: 1280, h: 1300, touch: false })).page;
const cases = {
  /** Blockers 2 and 3: the longbow from hiding. One press switches to it and costs the action; the Sneak Attack the stage prints is the one the damage rolls. */
  async longbow() {
    const page = await fresh();
    await click(page, '.pile');
    await whole(page, 'longbow-1-bag-open.png');
    await click(page, card(page, 'Longbow'));
    await shot(page, 'longbow-2-blocked.png');
    say((await stage(page)).beat === 'blocked', `the blocked card answers on the stage: ${await txt(page, '.ev__ask b')}`);
    const fix = await txt(page, '.go--fix');
    say(/switch to the longbow/i.test(fix) && /shield off/i.test(fix), `one press offered: "${fix}"`);
    console.log('   it would change:', await txt(page, '.ev__chg .chg'));
    await click(page, '.go--fix', 500);
    const s1 = await stage(page);
    say(s1.tokens.action === 'used', `the switch spent the action: ${JSON.stringify(s1.tokens)}`);
    await whole(page, 'longbow-3-switched.png');
    // next turn, hidden
    await click(page, '.endturn');
    await click(page, '.endturn');
    await click(page, ".fact[data-state-id='hidden']");
    await faces(page, [[12, 20], [5, 20], [9, 20]]);
    await click(page, card(page, 'Longbow'), 1900);
    const why = await txt(page, '.ev__why span');
    const plan = await txt(page, '.go--hit .plan');
    console.log('   straps:', await txt(page, '.ev__straps span'));
    console.log('   why:', why, '| button:', plan, '| asks:', await txt(page, '.ask'));
    say(/sneak attack applies/i.test(why) && /sneak/i.test(plan), 'Sneak Attack is promised for the roll as made (advantage from hiding)');
    await shot(page, 'longbow-4-roll.png');
    await faces(page, [[4, 8], [3, 6], [3, 6], [3, 6]]);
    await click(page, '[data-judge="hit"]', 1700);
    const s2 = await stage(page);
    say(s2.dice.length === 4, `the damage holds the Sneak Attack dice: ${s2.dice.join(' ')} = ${s2.total}`);
    await shot(page, 'longbow-5-damage.png');
    say(page.errs.length === 0, `no console errors ${page.errs.slice(0, 3).join(' ; ')}`);
    await page.context().close();
  },
  /** Blocker 8: after a single-die roll no fact that would have changed the dice is offered. */
  async late() {
    const page = await fresh();
    await click(page, '.pile');
    await click(page, card(page, 'Longbow'));
    await click(page, '.go--fix', 500);
    await click(page, '.endturn');
    await click(page, '.endturn');
    await faces(page, [[12, 20]]);
    await click(page, card(page, 'Longbow'), 1700);
    const asks = await txt(page, '.ask');
    const why = await txt(page, '.ev__why span');
    console.log('   why:', why, '| asks:', asks, '| button:', await txt(page, '.go--hit .plan'));
    say(!/advantage/i.test(asks), `no advantage fact is asked after the roll (asked: ${asks || 'nothing'})`);
    // the target plate's advantage stamp, thrown now, must not change this roll's promise
    await click(page, ".tgt .fact[data-state-id='vulnerable'], .tgt .fact:first-child");
    const plan = await txt(page, '.go--hit .plan');
    say(!/sneak/i.test(plan), `throwing a fact after the roll leaves the promise as it was: "${plan}"`);
    await faces(page, [[5, 8]]);
    await click(page, '[data-judge="hit"]', 1500);
    const s = await stage(page);
    say(s.dice.length === 1, `and the damage is what was printed: ${s.dice.join(' ')} = ${s.total}`);
    await page.context().close();
  },
  /** Blocker 1: at 0 hit points he is unconscious on the table. */
  async down() {
    const page = await fresh();
    await click(page, card(page, 'Bless'), 500);
    if (await page.locator('.go--opt').count()) await click(page, page.locator('.go--opt').first(), 700);
    console.log('   landed:', (await stage(page)).beat, '|', await txt(page, '.ev__title b, .ev__stamp, .ev__main--landed .ev__ask span'));
    await shot(page, 'down-0-bless.png');
    await click(page, '.endturn');
    await page.locator('[data-hotkey="d"]').first().fill('30');
    await page.locator('[data-incoming-damage]').first().fill('75');
    await page.waitForTimeout(300);
    await click(page, '.go--take', 900);
    const s = await stage(page);
    say(s.beat === 'down', `the stage is the death save and nothing else: ${s.beat}, "${s.title}"`);
    // round 2 of the table: what his table rules differently is one sentence (.ev__ruling) with one press
    console.log('   concentration:', await txt(page, '.ev__ruling'));
    say(!(await page.locator('[data-concentration-roll]').count()), 'no concentration save is asked of a downed character');
    say((await page.locator('.ttoken[data-locked]').count()) >= 3, 'the three tokens are locked');
    console.log('   cloak row:', await txt(page, '.ac__cloak'));
    say(/suppressed/i.test(await txt(page, '.ac__cloak')), 'the cloak reads suppressed');
    console.log('   disc:', await txt(page, '.sun__body'));
    await whole(page, 'down-1.png');
    await click(page, page.locator('.ev__ruling .ev__inline').first());
    say(!(await page.locator('.ev__ruling').count()), 'one press ends the spell; nothing more is asked');
    await click(page, '.endturn');
    console.log('   after Start your turn:', (await stage(page)).beat, '| cloak:', await txt(page, '.ac__cloak-l2'), '| tokens locked:', await page.locator('.ttoken[data-locked]').count());
    await page.context().close();
  },
  /** Blocker: three failures is dead. No roll, no "healing brings you back", no natural 20. */
  async dead() {
    const page = await fresh();
    await click(page, '.endturn');
    await page.locator('[data-hotkey="d"]').first().fill('30');
    await page.locator('[data-incoming-damage]').first().fill('75');
    await page.waitForTimeout(300);
    await click(page, '.go--take', 900);
    await faces(page, [[1, 20]]);
    await click(page, page.locator('.ev__next .go--hit').first(), 1700);
    console.log('   after a natural 1:', await txt(page, '.ev__say'), '|', await txt(page, '.dboard'));
    await faces(page, [[2, 20]]);
    await click(page, page.locator('.ev__next .go--hit').first(), 1700);
    const say2 = await txt(page, '.ev__say');
    console.log('   after a 2:', say2);
    say(/dead/i.test(say2), 'the third failure says dead');
    say(!(await page.locator('.ev__next .go--hit').count()), 'no further death save is offered');
    await shot(page, 'dead-1.png');
    await faces(page, [[20, 20]]);
    await page.keyboard.press('0');
    await page.waitForTimeout(900);
    const hp = await page.evaluate(() => JSON.parse(localStorage.getItem('chadwick_vonbroson_v3')).character?.vitals?.hp ?? JSON.parse(localStorage.getItem('chadwick_vonbroson_v3')).vitals?.hp);
    say(hp === 0, `the 0 key rolls nothing for a dead character (hit points ${hp})`);
    console.log('   disc:', await txt(page, '.sun__body'), '| end turn disabled:', await page.locator('.endturn').isDisabled());
    await click(page, page.locator('.ev__inline', { hasText: /brought me back/i }).first(), 600);
    console.log('   after "The DM brought me back":', (await stage(page)).beat, await txt(page, '.hp__nums'));
    await page.context().close();
  },
  /** Blocker: massive damage kills outright. */
  async massive() {
    const page = await fresh();
    await click(page, '.endturn');
    await page.locator('[data-hotkey="d"]').first().fill('30');
    await page.locator('[data-incoming-damage]').first().fill('200');
    await page.waitForTimeout(300);
    await click(page, '.go--take', 900);
    const ask = await txt(page, '.ev__ask b');
    say(/killed outright/i.test(ask), `the stage says: ${ask}`);
    say(!(await page.locator('.ev__next .go--hit').count()), 'no death save is offered');
    console.log('   for the DM:', await txt(page, '.tline__body'));
    await shot(page, 'massive-1.png');
    await page.keyboard.press('z');
    await page.waitForTimeout(400);
    console.log('   one undo:', (await stage(page)).beat, await txt(page, '.ev__title b'), await txt(page, '.dboard'));
    await page.context().close();
  },
  /** Blocker 4: Booming Blade stays on the target through the other side's turn. */
  async blade() {
    const page = await fresh();
    await faces(page, [[15, 20]]);
    await click(page, card(page, 'Booming Blade'), 1700);
    await faces(page, [[5, 8], [4, 8], [3, 6], [3, 6], [3, 6]]);
    await click(page, '[data-judge="hit"]', 1700);
    say((await page.locator('.tgt__rider').count()) === 1, `after the hit the target carries it: ${await txt(page, '.tgt__rider')}`);
    await click(page, '.endturn', 600);
    const on = await txt(page, '.ev__rider, .tgt__rider');
    say(/roll|moved/i.test(on), `on their turn it is still there: ${on}`);
    await shot(page, 'blade-1-their-turn.png');
    await faces(page, [[6, 8], [7, 8]]);
    await click(page, page.locator('.ev__rider .go--rider, .tgt__rider').first(), 1500);
    const s = await stage(page);
    say(s.total === '13', `one press rolls it: ${s.dice.join(' ')} = ${s.total}`);
    console.log('   for the DM:', await txt(page, '.tline__body'));
    await click(page, '.endturn', 500);
    say((await page.locator('.tgt__rider').count()) === 0, 'a new turn takes it off the target');
    console.log('   their turn, one line:', await page.evaluate(() => navigator.clipboard.readText()).catch(() => '?'));
    await page.context().close();
  },
  /** Blocker 5: the cloak row tells the truth and is never a dead press. */
  async cloak() {
    const page = await fresh();
    await click(page, '.ac__cloak');
    await whole(page, 'cloak-1-slip.png');
    console.log('   slip:', await txt(page, '.slip__title, .slip__stamp'), '| presses:', await txt(page, '.slip .sact__label, .slip .sact__no b'));
    await click(page, page.locator('.slip .sact__go', { hasText: /switch the displacement off/i }).first());
    const l2 = await txt(page, '.ac__cloak-l2');
    say(/switched off by you/i.test(l2), `off by hand reads: ${l2}`);
    console.log('   slip now:', await txt(page, '.slip__now li'), '| presses:', await txt(page, '.slip .sact__label'));
    await click(page, page.locator('.slip .sact__go', { hasText: /take it off/i }).first());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const l3 = await txt(page, '.ac__cloak');
    say(/not worn/i.test(l3), `taken off reads: ${l3}`);
    await click(page, '.ac__cloak');
    const lead = await txt(page, '.slip .sact[data-lead] .sact__label');
    say(/put it on/i.test(lead), `the row still opens its slip, leading with: ${lead}`);
    await whole(page, 'cloak-2-carried.png');
    // a slip action that prints a price spends it
    await page.keyboard.press('Escape');
    await click(page, '.hslot:nth-child(2)');
    console.log('   shield slip:', await txt(page, '.slip .sact__label'), '|', await txt(page, '.slip .sact__cost'));
    await click(page, page.locator('.slip .sact__go', { hasText: /take it off your arm/i }).first());
    say((await stage(page)).tokens.action === 'used', 'taking the shield off spent the action');
    say(page.errs.length === 0, `no console errors ${page.errs.slice(0, 3).join(' ; ')}`);
    await page.context().close();
  },
};
for (const [name, fn] of Object.entries(cases)) {
  if (want.length && !want.includes(name)) continue;
  await part(name, fn);
}
await browser.close();
console.log(bad() ? `${bad()} FAILED` : 'all passed');
if (bad()) process.exitCode = 1;
