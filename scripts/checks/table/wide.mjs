// The table beyond one turn: things as objects (slips), equipment that decides the hand, a known
// armor class, incoming attacks, 0 hit points, the other scenes, every card, the other sizes and
// themes. Headless: no window is shown. Needs the dev server (TABLE_URL, default :5250).
//   node scripts/checks/table/wide.mjs [--no-frames]
import { launch, open, faces, card, shot, stage, reporter, sheet } from './lib.mjs';

const frames = !process.argv.includes('--no-frames');
const { say, part, bad } = reporter();
const browser = await launch();
const snap = async (page, name, away = true) => {
  if (!frames) return;
  if (away) await page.mouse.move(700, 8);
  await page.waitForTimeout(260);
  await shot(page, name);
};
const slipText = async (page) => ((await page.locator('.slip').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const act = (page, label) => page.locator('.slip .sact', { has: page.locator('.sact__label', { hasText: label }) }).first();
const piece = (page, name) => page.locator('.piece', { hasText: name }).first();
const errs = (page) => say(page.errs.length === 0, `no console errors${page.errs.length ? ': ' + [...new Set(page.errs)].slice(0, 3).join(' | ') : ''}`);

await part('a worn item is a thing: what it does, what he can do, what would change', async () => {
  const { page } = await open(browser, {});
  await piece(page, 'Cloak of Displacement').click();
  await page.waitForTimeout(400);
  let t = await slipText(page);
  say(/RIGHT NOW/i.test(t) && /Displacing you/i.test(t), 'the cloak says what it is doing right now');
  say(/Switch the displacement off/i.test(t) && /Take it off/i.test(t) && /Put it away in the/i.test(t) && /End the attunement/i.test(t), 'it offers: switch its effect off, take it off, put it away, end the attunement');
  const then = ((await act(page, 'Switch the displacement off').locator('.sact__then').innerText()) ?? '').replace(/\s+/g, ' ');
  say(/no longer have disadvantage/i.test(then), `what would change is said before he commits: "${then}"`);
  await snap(page, '19-slip-cloak.png', false);
  await act(page, 'Switch the displacement off').locator('.sact__go').click();
  await page.waitForTimeout(400);
  const after = (await sheet(page))?.combat?.cloakOn;
  say(after === false, `one press switches it off (store: cloakOn ${after})`);
  say(/Off until your turn/i.test(await piece(page, 'Cloak of Displacement').innerText()), 'the piece on the table says so: off until his turn');
  await act(page, 'Switch the displacement back on').locator('.sact__go').click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  say((await page.locator('.slip').count()) === 0, 'Esc closes the slip');

  // the shield: taking it off says the armor class it costs, then does it
  const ac0 = Number((await page.locator('.ac__num').first().innerText()).trim());
  await piece(page, 'Sentinel Shield').click();
  await page.waitForTimeout(400);
  const off = ((await act(page, 'Take it off your arm').locator('.sact__then').innerText()) ?? '').replace(/\s+/g, ' ');
  say(new RegExp(`Armor class ${ac0} → ${ac0 - 2}`, 'i').test(off), `taking the shield off: "${off.slice(0, 80)}"`);
  await act(page, 'Take it off your arm').locator('.sact__go').click();
  await page.waitForTimeout(500);
  const ac1 = Number((await page.locator('.ac__num').first().innerText()).trim());
  say(ac1 === ac0 - 2, `armor class ${ac0} to ${ac1}`);
  t = await slipText(page);
  say(/Take it up/i.test(t), 'the same slip now offers to take it up again');
  // taking it off spent the action (round 1: donning or doffing a shield is an action), so the
  // shield goes back up on the next turn
  await page.keyboard.press('Escape');
  await page.locator('.endturn').click();
  await page.waitForTimeout(300);
  await page.locator('.endturn').click();
  await page.waitForTimeout(400);
  const there = (await page.locator('.piece', { hasText: 'Sentinel Shield' }).count()) > 0;
  say(there, 'next turn, the shield taken off is still on the table to press (Gear.tsx shows loose carried items only when they are containers)');
  if (there) {
    await piece(page, 'Sentinel Shield').click();
    await page.waitForTimeout(400);
    await act(page, 'Take it up').locator('.sact__go').click();
    await page.waitForTimeout(500);
    const ac2 = Number((await page.locator('.ac__num').first().innerText()).trim());
    say(ac2 === ac0, `next turn, taken up again: armor class ${ac2}`);
  }
  errs(page);
  await page.context().close();
});

await part('equipment decides the hand: a weapon that is not in hand', async () => {
  // round 1: a weapon in the bag lives in the pile beside the hand; its blocked card answers on the
  // stage with one press that does the whole switch (draw it, shield off) and spends the action
  const { page } = await open(browser, {});
  await page.locator('.pile').first().click();
  await page.waitForTimeout(350);
  const bow = card(page, 'Longbow');
  say((await bow.getAttribute('data-playable')) === 'false', 'the bag opens: the Longbow card is there, dim: it is in the bag');
  await bow.click();
  await page.waitForTimeout(500);
  say((await stage(page)).beat === 'blocked', 'pressing it answers on the stage: blocked, and why');
  const fix = ((await page.locator('.go--fix').first().innerText()) ?? '').replace(/\s+/g, ' ');
  say(/switch to the longbow/i.test(fix) && /shield off/i.test(fix), `one press offered: "${fix.slice(0, 120)}"`);
  await snap(page, '20-slip-longbow.png', false);
  await page.locator('.go--fix').first().click();
  await page.waitForTimeout(600);
  say((await stage(page)).tokens.action === 'used', 'the switch spent the action');
  await page.locator('.endturn').click();
  await page.waitForTimeout(300);
  await page.locator('.endturn').click();
  await page.waitForTimeout(400);
  say((await card(page, 'Longbow').getAttribute('data-playable')) === 'true', 'next turn: the Longbow card can be played');
  say((await card(page, '+1 Rapier').getAttribute('data-playable')) === 'false', 'and the rapier, put away, cannot');
  errs(page);
  await page.context().close();
});

await part('pools, tokens and the target are things too', async () => {
  const { page } = await open(browser, {});
  await page.locator('.boon[data-pool="lucky"]').click();
  await page.waitForTimeout(350);
  let t = await slipText(page);
  say(/3 of 3 left/i.test(t) && /Mark one used/i.test(t), `Lucky: "${t.slice(0, 110)}"`);
  await page.keyboard.press('Escape');
  await page.locator('.ttoken[data-token="bonus"]').click();
  await page.waitForTimeout(350);
  t = await slipText(page);
  say(/Ready/i.test(t) && /Pays for .*Cunning Action/i.test(t) && /Mark it used/i.test(t), 'the bonus action token says what it pays for');
  await act(page, 'Mark it used').locator('.sact__go').click();
  await page.waitForTimeout(350);
  say((await stage(page)).tokens.bonus === 'used', 'marking it used turns the token over');
  await act(page, 'Give it back').locator('.sact__go').click();
  await page.keyboard.press('Escape');

  // the armor class the DM gave: the table says hit or miss by itself from then on
  await page.locator('.tgt__head').click();
  await page.waitForTimeout(300);
  await page.locator('.slip__ac input').fill('15');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await faces(page, [[10, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1300);
  let s = await stage(page);
  say(s.total === '18' && /HIT/i.test(s.verdict) && s.next[0] === 'Roll damage', `armor class 15 known: ${s.total} is stamped ${s.verdict}, the next beat is "${s.next[0]}"`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await page.waitForTimeout(400);
  await faces(page, [[3, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1300);
  s = await stage(page);
  say(s.total === '11' && /MISS/i.test(s.verdict), `and ${s.total} is stamped ${s.verdict}`);
  errs(page);
  await page.context().close();
});

await part('advantage by hand is never silent; a drag plays a card', async () => {
  const { page } = await open(browser, {});
  await page.keyboard.press('a');
  await page.waitForTimeout(300);
  const pressed = await page.locator('.fact--hand[aria-pressed="true"]').count();
  const mode = await card(page, '+1 Rapier').getAttribute('data-mode');
  say(pressed === 1 && mode === 'adv', `A: the chip is lit and the cards show the dice they would roll (${mode})`);
  await page.keyboard.press('a');
  const box = await card(page, 'Mind Sliver').boundingBox();
  const ev = await page.locator('.ev').boundingBox();
  await page.mouse.move(box.x + 40, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y - 40, { steps: 4 });
  await page.mouse.move(ev.x + ev.width / 2, ev.y + ev.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const s = await stage(page);
  say(s.beat === 'ask' && s.title === 'Mind Sliver' && s.next.join(',') === 'It failed,It saved', `dragged onto the stage: ${s.title} asks about the save (${s.next.join(', ')})`);
  errs(page);
  await page.context().close();
});

await part('an attack that misses; 0 hit points', async () => {
  const { page } = await open(browser, {});
  await page.keyboard.press('n');
  await page.waitForTimeout(400);
  await page.locator('[data-hotkey="d"]').fill('12');
  await page.waitForTimeout(300);
  say(/misses\s*AC/i.test(await page.locator('.ev__vs').innerText()), 'an attack roll of 12 misses: the stage says so and asks for nothing');
  await page.keyboard.press('Escape');
  await page.locator('[data-hotkey="d"]').fill('24');
  await page.locator('[data-incoming-damage]').fill('70');
  await page.waitForTimeout(300);
  await page.locator('.go--take').click();
  await page.waitForTimeout(900);
  let s = await stage(page);
  say(s.beat === 'down' && /down/i.test(s.title), `70 damage: "${s.title}", the death save is the one press (${s.next.join(', ')})`);
  await snap(page, '18-zero-hp.png');
  await faces(page, [[15, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(1200);
  s = await stage(page);
  say(/against 10: passed/i.test(s.say), `the death save: "${s.say.slice(0, 70)}"`);
  errs(page);
  await page.context().close();
});

await part('explore and social: the same table, checks as the hand', async () => {
  const { page } = await open(browser, {});
  await page.keyboard.press('2');
  await page.waitForTimeout(500);
  const n = await page.locator('.hand .tcard').count();
  say(n >= 4 && (await page.locator('.hand').getAttribute('data-scene')) === 'explore', `Explore: ${n} cards, no tokens`);
  await faces(page, [[12, 20]]);
  await page.locator('.hand .tcard').first().click();
  await page.waitForTimeout(1100);
  const s = await stage(page);
  say(s.beat === 'roll' && /Tell the DM/i.test(s.say), `a check rolls on the stage: ${s.title} ${s.total}, "${s.say}"`);
  await snap(page, '21-explore.png');
  await page.keyboard.press('3');
  await page.waitForTimeout(400);
  say((await page.locator('.hand').getAttribute('data-scene')) === 'social' && (await page.locator('.hand .tcard').count()) >= 3, 'Social: its checks are the hand');
  errs(page);
  await page.context().close();
});

await part('every card of the hand can be played', async () => {
  const { page } = await open(browser, {});
  const ids = await page.locator('.hand .tcard').evaluateAll((els) => els.map((e) => e.dataset.card));
  let played = 0;
  const broken = [];
  for (const id of ids) {
    const el = page.locator(`.tcard[data-card="${id}"]`);
    if ((await el.count()) === 0) continue;
    const lane = await el.getAttribute('data-lane');
    if ((await el.getAttribute('data-playable')) !== 'true') {
      // their turn for a reaction card; a card with a reason of its own is left alone
      if (lane !== 'reaction') continue;
    }
    const before = JSON.stringify(await stage(page));
    await el.click();
    await page.waitForTimeout(450);
    // answer whatever the stage asks with its first answer
    const choice = page.locator('.ev__choices .go:not(:disabled)').first();
    if (await choice.count()) await choice.click();
    await page.waitForTimeout(500);
    const now = await stage(page);
    if (JSON.stringify(now) === before) broken.push(id);
    else played++;
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('n');
    await page.waitForTimeout(150);
    await page.keyboard.press('n');
    await page.waitForTimeout(250);
  }
  say(broken.length === 0, `${played} cards played, each put something on the stage${broken.length ? '; nothing happened for: ' + broken.join(', ') : ''}`);
  errs(page);
  await page.context().close();
});

await part('the other sizes and themes', async () => {
  for (const [w, h] of [[960, 1040], [1920, 1080], [2560, 1440]]) {
    const { page } = await open(browser, { w, h });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    say(!over && (await page.locator('.hand .tcard').count()) >= 20, `${w} x ${h}: the table holds, no sideways scroll`);
    if (w === 960) {
      await snap(page, '11-960-rest.png');
      await page.locator('.you .fact', { hasText: 'Hidden' }).first().click();
      await faces(page, [[17, 20], [4, 20], [9, 20]]);
      await card(page, '+1 Rapier').click();
      await page.waitForTimeout(1300);
      await snap(page, '12-960-roll.png');
      await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
      await page.locator('.go[data-judge="hit"]').click();
      await page.waitForTimeout(1100);
      await snap(page, '13-960-damage.png');
    } else await snap(page, `22-${w}-rest.png`);
    errs(page);
    await page.context().close();
  }
  {
    const { page } = await open(browser, { w: 390, h: 844 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    say(!over, '390 x 844: one column, no sideways scroll');
    await faces(page, [[17, 20]]);
    await card(page, '+1 Rapier').click();
    await page.waitForTimeout(1300);
    const s = await stage(page);
    say(s.beat === 'roll' && s.total === '25', `390: a tap plays the card (${s.total})`);
    await page.evaluate(() => document.querySelector('.tdeck')?.scrollIntoView({ block: 'start' }));
    await snap(page, '14-390-roll.png', false);
    await page.evaluate(() => document.querySelector('.trail')?.scrollIntoView({ block: 'start' }));
    await snap(page, '15-390-hand.png', false);
    errs(page);
    await page.context().close();
  }
  for (const theme of ['dark', 'grimoire']) {
    const { page } = await open(browser, { theme });
    say((await page.evaluate(() => document.documentElement.dataset.theme)) === theme && (await page.locator('.hand .tcard').count()) >= 20, `${theme}: the table at rest`);
    await snap(page, `${theme === 'dark' ? 16 : 17}-${theme}-rest.png`);
    errs(page);
    await page.context().close();
  }
});

await browser.close();
console.log(bad() ? `\n${bad()} FAILED` : '\nall passed');
process.exit(bad() ? 1 : 0);
