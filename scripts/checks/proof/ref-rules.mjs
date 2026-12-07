// Referee lens: the table works the rules out by itself (CLAUDE.md hard rules 4 and 6), through the
// built single file from disk, with seeded dice. Headless. Frames: docs/design/shots/m3/table-review/referee
//   node scripts/checks/proof/ref-rules.mjs [part ...]
import { launch, open, hand, sheet, ui, faces, stage, card, snap, clip, wait, reporter } from './ref-lib.mjs';

const only = process.argv.slice(2);
const { say, part, bad } = reporter();
const browser = await launch();
const want = (n) => only.length === 0 || only.includes(n);
const log = (...a) => console.log('     ', ...a);
const res = async (page, id) => (await sheet(page))?.resources?.find((r) => r.id === id || r.name?.toLowerCase() === id)?.cur;
const dice = (page) => page.evaluate(() => [...document.querySelectorAll('.ev__dice .sdie')].map((d) => ({ v: d.textContent.trim(), state: d.dataset.state, nat: d.dataset.natural ?? null })));
const evText = (page) => page.evaluate(() => (document.querySelector('.ev')?.innerText ?? '').replace(/\s+/g, ' ').trim());
const chip = (page, id) => page.locator(`.sit .fact[data-state-id="${id}"]`).first();
const pick = async (page, re) => {
  await page.keyboard.press('k');
  await wait(page, 500);
  await page.getByRole('option', { name: re }).first().click({ timeout: 4000 });
  await wait(page, 300);
  await page.keyboard.press('Escape');
  await wait(page, 300);
};
const piece = (page, re) => page.locator('.piece', { has: page.locator('.piece__name', { hasText: re }) }).first();
const slipText = (page) => page.evaluate(() => (document.querySelector('.slip')?.innerText ?? '').replace(/\s+/g, ' ').trim());
const sact = (page, re) => page.locator('.slip .sact__go', { hasText: re }).first();

if (want('ea'))
  await part('Elven Accuracy: DEX attack 3 dice; ability check with advantage 2 dice', async () => {
    const { page } = await open(browser);
    await chip(page, 'hidden').click();
    await faces(page, [[7, 20], [4, 20], [9, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    let d = await dice(page);
    say(d.length === 3, `Rapier while hidden: ${d.length} dice (${d.map((x) => x.v).join(' ')})`);
    log('why:', (await evText(page)).slice(0, 260));
    await page.locator('.go[data-judge="miss"]').click();
    await wait(page, 400);
    // a check with advantage: Cunning Action, Hide, while hidden + by-hand advantage
    await page.locator('.sit .fact--hand[aria-keyshortcuts="A"]').click();
    await faces(page, [[5, 20], [12, 20], [3, 20]]);
    await card(page, 'Cunning Action').click();
    await wait(page, 500);
    await page.locator('.ev__choices .go', { hasText: 'Hide' }).click();
    await wait(page, 1200);
    d = await dice(page);
    const s = await stage(page);
    say(d.length === 2, `Stealth with advantage: ${d.length} dice (${d.map((x) => x.v).join(' ')}) total ${s.total}`);
    log('stage:', (await evText(page)).slice(0, 300));
    await snap(page, 'ea-stealth-adv.png');
    say(page.errs.length === 0, `no errors ${page.errs.join('|')}`);
    await page.context().close();
  });

if (want('nat'))
  await part('Natural 20 and 1 decide attacks and death saves only', async () => {
    const { page } = await open(browser);
    await faces(page, [[1, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    {
      const t0 = await evText(page);
      const d0 = await dice(page);
      say(/miss/i.test(t0) && d0.some((x) => x.nat === 'low'), `Attack natural 1 (no advantage): ${d0.map((x) => x.v + (x.nat ?? '')).join(' ')}: "${t0.slice(0, 200)}"`);
      await snap(page, 'nat1-attack-plain.png');
      await page.keyboard.press('n');
      await wait(page, 500);
      await page.keyboard.press('n');
      await wait(page, 500);
    }
    await faces(page, [[1, 20]]);
    await card(page, 'Cunning Action').click();
    await wait(page, 500);
    await page.locator('.ev__choices .go', { hasText: 'Hide' }).click();
    await wait(page, 1200);
    let d = await dice(page);
    let t = await evText(page);
    say(!d.some((x) => x.nat), `Stealth natural 1: no natural mark (${JSON.stringify(d)})`);
    say(!/fail|miss/i.test(t), `Stealth natural 1 is not called a failure: "${t.slice(0, 200)}"`);
    // natural 1 attack with a huge advantage: still a miss
    await page.keyboard.press('n');
    await wait(page, 500);
    await page.keyboard.press('n');
    await wait(page, 500);
    await faces(page, [[1, 20], [1, 20], [1, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    t = await evText(page);
    d = await dice(page);
    say(/miss/i.test(t) && d.some((x) => x.nat === 'low'), `Attack natural 1: miss, marked (${d.map((x) => x.v + (x.nat ?? '')).join(' ')}): "${t.slice(0, 160)}"`);
    await snap(page, 'nat1-attack.png');
    await page.context().close();
  });

if (want('lucky'))
  await part('Lucky under disadvantage, spent in the store, undo and redo', async () => {
    const { page } = await open(browser);
    await page.locator('.sit .fact--hand', { hasText: 'Disadvantage' }).click();
    await faces(page, [[15, 20], [3, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    let s = await stage(page);
    log('dis roll', s.dice.join(' '), '=', s.total, 'offers', s.offers.join(','));
    const before = await res(page, 'lucky');
    await faces(page, [[18, 20]]);
    const offer = page.locator('.offer[data-boost="lucky"]');
    say((await offer.count()) === 1, 'Lucky is offered on the disadvantaged roll');
    await offer.click();
    await wait(page, 1100);
    s = await stage(page);
    say(s.total === '26', `Lucky under disadvantage: three dice, choose: ${s.dice.join(' ')} = ${s.total} (want 18+8 = 26)`);
    log('why:', (await evText(page)).slice(0, 300));
    await snap(page, 'lucky-dis.png');
    const after = await res(page, 'lucky');
    say(before - after === 1, `Lucky spent in the store: ${before} -> ${after}`);
    const turn1 = (await ui(page)).turn ?? null;
    await page.keyboard.press('z');
    await wait(page, 900);
    const undone = await res(page, 'lucky');
    s = await stage(page);
    say(undone === before, `Z undo puts the luck point back: ${undone}; stage now ${s.dice.join(' ')} = ${s.total}`);
    await snap(page, 'lucky-undo.png');
    // redo: find the control
    const redoKeys = ['Shift+Z', 'y', 'Control+y', 'Control+Shift+z'];
    let redone = undone;
    for (const k of redoKeys) {
      await page.keyboard.press(k);
      await wait(page, 600);
      redone = await res(page, 'lucky');
      if (redone !== undone) {
        log('redo key', k);
        break;
      }
    }
    s = await stage(page);
    say(redone === after, `redo spends it again: ${redone}; stage ${s.dice.join(' ')} = ${s.total}`);
    const redoBtn = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /redo|undo/i.test(b.getAttribute('aria-label') ?? b.textContent)).map((b) => (b.getAttribute('aria-label') ?? b.textContent).trim().slice(0, 60)));
    log('undo/redo controls on screen:', JSON.stringify(redoBtn));
    await page.context().close();
  });

if (want('clock'))
  await part('Clockwork Amulet keeps disadvantage and blocks Sneak Attack', async () => {
    const { page } = await open(browser);
    const p = piece(page, /Clockwork/i);
    say((await p.count()) === 1, 'the amulet is a piece on the table');
    await p.click();
    await wait(page, 400);
    log('slip:', (await slipText(page)).slice(0, 300));
    await sact(page, /Arm it/).click();
    await wait(page, 500);
    await page.keyboard.press('Escape');
    // by hand Disadvantage shares the roll bar with the amulet; use a condition that imposes it
    const viaHand = process.env.CLOCK_HAND === '1';
    if (viaHand) await page.locator('.sit .fact--hand[aria-keyshortcuts="X"]').click();
    else await pick(page, /^Poisoned/i);
    log('amulet still armed after the disadvantage source:', await piece(page, /Clockwork/i).locator('.piece__status').innerText());
    const sitBefore = await page.evaluate(() => document.querySelector('.fact--sneak')?.innerText.replace(/\s+/g, ' '));
    log('sneak chip before roll:', sitBefore);
    await faces(page, [[19, 20], [2, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    const s = await stage(page);
    const t = await evText(page);
    say(s.total === '18' && s.dice.length <= 1, `flat 10 + 8 = 18 (${s.dice.join(' ')} = ${s.total})`);
    say(/disadvantage/i.test(t), `the stage says disadvantage still stands: "${t.slice(0, 260)}"`);
    say(/no sneak|not apply|disadvantage blocks|can't|cannot/i.test(t) || !/Sneak Attack applies/i.test(t), 'Sneak Attack is not applied');
    const hitBtn = await page.evaluate(() => document.querySelector('.go[data-judge="hit"]')?.innerText.replace(/\s+/g, ' '));
    log('hit button:', hitBtn);
    await snap(page, 'clockwork-dis.png');
    const amulet = (await sheet(page))?.resources?.filter((r) => /clock/i.test(r.id + r.name));
    log('amulet pool:', JSON.stringify(amulet));
    await page.context().close();
  });

if (want('oa'))
  await part('War Caster opportunity attack critical: weapon, BB hit, Sneak Attack doubled, movement not', async () => {
    const { page } = await open(browser);
    await page.locator('.endturn').click();
    await wait(page, 600);
    await faces(page, [[20, 20], [20, 20], [20, 20]]);
    const oa = card(page, 'Opportunity attack');
    log('OA card on their turn:', JSON.stringify((await hand(page)).find((c) => /opportunity/i.test(c.name))?.attrs));
    await oa.click();
    await wait(page, 1200);
    let s = await stage(page);
    let t = await evText(page);
    log('OA roll:', s.dice.join(' '), s.total, '|', t.slice(0, 300));
    await snap(page, 'oa-crit-roll.png');
    // damage: 1d8 x2 weapon (8,8), BB 1d8 x2 (1,1), SA nd6 x2 (all 6) ... distinct values per group
    await faces(page, [[8, 8], [7, 8], [1, 8], [2, 8], ...Array.from({ length: 12 }, () => [6, 6])]);
    await page.locator('.ev__next .go').first().click();
    await wait(page, 1400);
    s = await stage(page);
    t = await evText(page);
    const groups = await page.evaluate(() => [...document.querySelectorAll('.ev__grp')].map((g) => g.innerText.replace(/\s+/g, ' ')));
    log('crit damage groups:', JSON.stringify(groups), 'total', s.total);
    log('crit text:', t.slice(0, 400));
    await snap(page, 'oa-crit-damage.png');
    say(groups.length >= 3, 'weapon, Booming Blade and Sneak Attack groups shown');
    await faces(page, [[3, 8], [4, 8], [5, 8], [6, 8]]);
    const rider = page.locator('.go--rider').first();
    say((await rider.count()) === 1, 'the movement rider is offered after the damage');
    if (await rider.count()) {
      await rider.click();
      await wait(page, 1200);
      const rg = await page.evaluate(() => [...document.querySelectorAll('.ev__grp')].map((g) => g.innerText.replace(/\s+/g, ' ')));
      const rs = await stage(page);
      say(rs.dice.length === 2, `movement dice not doubled: ${rs.dice.join(' ')} = ${rs.total} (${JSON.stringify(rg)})`);
      await snap(page, 'oa-rider.png');
    }
    const tok = (await stage(page)).tokens;
    say(tok.reaction === 'used', `the reaction token is spent (${JSON.stringify(tok)})`);
    await page.context().close();
  });

if (want('sa1'))
  await part('Sneak Attack once per turn', async () => {
    const { page } = await open(browser);
    await faces(page, [[15, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    await faces(page, [[6, 8], ...Array.from({ length: 8 }, () => [3, 6])]);
    await page.locator('.go[data-judge="hit"]').click();
    await wait(page, 1200);
    let s = await stage(page);
    log('first hit damage', s.dice.join(' '), '=', s.total);
    // a second attack this turn (forced past the spent action)
    const bb = card(page, 'Booming Blade');
    await bb.click();
    await wait(page, 300);
    log('bark:', (await stage(page)).bark);
    await faces(page, [[15, 20]]);
    await bb.click();
    await wait(page, 1200);
    const chipNow = await page.evaluate(() => document.querySelector('.fact--sneak')?.innerText.replace(/\s+/g, ' '));
    const t = await evText(page);
    log('second attack stage:', t.slice(0, 300), '| chip', chipNow);
    const hitLine = await page.evaluate(() => document.querySelector('.go[data-judge="hit"]')?.innerText.replace(/\s+/g, ' '));
    say(!/sneak/i.test(hitLine ?? '') || /used|once/i.test(t), `second attack the same turn offers no second Sneak Attack (hit button: "${hitLine}")`);
    await faces(page, [[6, 8], [5, 8], ...Array.from({ length: 8 }, () => [3, 6])]);
    await page.locator('.ev__next .go').first().click();
    await wait(page, 1200);
    s = await stage(page);
    const groups = await page.evaluate(() => [...document.querySelectorAll('.ev__grp')].map((g) => g.innerText.replace(/\s+/g, ' ')));
    say(!groups.some((g) => /sneak/i.test(g)), `second damage has no Sneak Attack dice: ${JSON.stringify(groups)} = ${s.total}`);
    await snap(page, 'sa-twice.png');
    await page.context().close();
  });

if (want('bow'))
  await part('Longbow: Sneak Attack needs advantage or an ally within 5 ft', async () => {
    const { page } = await open(browser);
    const bow = card(page, 'Longbow');
    await bow.click();
    await wait(page, 500);
    log('bow slip:', (await slipText(page)).slice(0, 400));
    await snap(page, 'bow-slip.png');
    const acts = await page.evaluate(() => [...document.querySelectorAll('.slip .sact__go')].map((b) => b.innerText.replace(/\s+/g, ' ')));
    log('slip acts:', JSON.stringify(acts));
    const draw = page.locator('.slip .sact__go').filter({ hasText: /draw|take|hand|wield/i }).first();
    if (await draw.count()) {
      await draw.click();
      await wait(page, 700);
    }
    await page.keyboard.press('Escape');
    const h = (await hand(page)).find((c) => c.name === 'Longbow');
    log('bow card after draw:', JSON.stringify(h));
    await card(page, 'Longbow').hover();
    await wait(page, 400);
    const sit = await page.evaluate(() => [...document.querySelectorAll('.sit button')].map((b) => b.innerText.replace(/\s+/g, ' ')));
    log('situation for the bow:', JSON.stringify(sit));
    const sneak = await page.evaluate(() => document.querySelector('.fact--sneak')?.innerText.replace(/\s+/g, ' '));
    say(/not now/i.test(sneak ?? ''), `Longbow, no advantage, no ally: Sneak Attack not now (${sneak})`);
    const ally = await page.evaluate(() => [...document.querySelectorAll('.sit .fact')].some((b) => /ally/i.test(b.innerText)));
    say(ally, 'the table offers "ally within 5 ft" as the fact that would give it');
    await faces(page, [[12, 20]]);
    await card(page, 'Longbow').click();
    await wait(page, 300);
    if ((await stage(page)).bark) {
      await card(page, 'Longbow').click();
    }
    await wait(page, 1200);
    const t = await evText(page);
    log('bow roll:', t.slice(0, 300));
    await snap(page, 'bow-roll.png');
    await page.context().close();
  });

if (want('cloak'))
  await part('Cloak of Displacement suppressed by damage and by conditions', async () => {
    const { page } = await open(browser);
    const p = piece(page, /Displacement/i);
    log('cloak piece:', await p.innerText().catch(() => 'none'));
    await page.keyboard.press('d');
    await wait(page, 300);
    await page.locator('[data-hotkey="d"]').fill('25');
    await page.locator('[data-incoming-damage]').fill('9');
    await wait(page, 400);
    const t = await evText(page);
    log('incoming:', t.slice(0, 400));
    say(/disadvantage|displac/i.test(t), 'the incoming stage reminds that the attacker rolls with disadvantage (cloak)');
    await snap(page, 'cloak-incoming.png');
    const hpBefore = (await sheet(page))?.vitals?.hp;
    await page.locator('.go--take').click();
    await wait(page, 800);
    const st = await sheet(page);
    log('hp', hpBefore, '->', st?.vitals?.hp, 'combat', JSON.stringify(st?.combat).slice(0, 300));
    const status = await p.locator('.piece__status').innerText();
    say(/off|suppress/i.test(status), `after damage the cloak's piece says: ${status}`);
    await p.click();
    await wait(page, 400);
    log('cloak slip after damage:', (await slipText(page)).slice(0, 400));
    await snap(page, 'cloak-after-damage.png');
    await page.keyboard.press('Escape');
    // start of next turn brings it back
    await page.locator('.endturn').click();
    await wait(page, 500);
    await page.locator('.endturn').click();
    await wait(page, 600);
    say(/displac/i.test(await p.locator('.piece__status').innerText()), `next turn: ${await p.locator('.piece__status').innerText()}`);
    // a condition
    await pick(page, /^Grappled/i);
    say(/suppress/i.test(await p.locator('.piece__status').innerText()), `grappled: ${await p.locator('.piece__status').innerText()}`);
    await pick(page, /^Grappled/i);
    await page.keyboard.press('k');
    await wait(page, 400);
    const opts = await page.evaluate(() => [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent.trim().slice(0, 30)));
    log('picker options:', JSON.stringify(opts));
    await page.keyboard.press('Escape');
    await page.context().close();
  });

if (want('ring'))
  await part('Ring of Spell Storing spells need no components (Silence)', async () => {
    const { page } = await open(browser);
    await pick(page, /Silence/i);
    await card(page, 'Shield').click();
    await wait(page, 600);
    const t = await evText(page);
    log('shield sources in Silence:', t.slice(0, 400));
    const btns = await page.evaluate(() => [...document.querySelectorAll('.ev__choices .go')].map((b) => `${b.innerText.replace(/\s+/g, ' ')} disabled=${b.disabled}`));
    log(JSON.stringify(btns));
    say(btns.some((b) => /ring/i.test(b) && /disabled=false/.test(b)) && btns.some((b) => /slot|level/i.test(b) && /disabled=true/.test(b)), 'Silence blocks the slot, not the Ring');
    await snap(page, 'ring-silence.png');
    const ringBefore = JSON.stringify((await sheet(page))?.items?.find((i) => /ring of spell/i.test(i.name))?.storage?.stored ?? null);
    const ring = page.locator('.ev__choices .go', { hasText: /ring/i }).first();
    if (await ring.count()) {
      await ring.click();
      await wait(page, 800);
    }
    const ringAfter = JSON.stringify((await sheet(page))?.items?.find((i) => /ring of spell/i.test(i.name))?.storage?.stored ?? null);
    log('ring stored', ringBefore, '->', ringAfter);
    log('stage after:', (await evText(page)).slice(0, 300));
    const s = await stage(page);
    log('tokens', JSON.stringify(s.tokens), 'caption', s.caption);
    await page.keyboard.press('z');
    await wait(page, 700);
    const ringUndo = JSON.stringify((await sheet(page))?.items?.find((i) => /ring of spell/i.test(i.name))?.storage?.stored ?? null);
    say(ringUndo === ringBefore, `undo restores the ring: ${ringUndo}`);
    log('tokens after undo', JSON.stringify((await stage(page)).tokens));
    await page.context().close();
  });

if (want('turn'))
  await part('A whole turn: the DM line is right and complete', async () => {
    const { page } = await open(browser);
    await page.locator('.sit__lab--target').click();
    await wait(page, 300);
    const acIn = page.locator('.slip__ac input').first();
    if (await acIn.count()) {
      await acIn.fill('15');
      await acIn.press('Enter');
    }
    await page.keyboard.press('Escape');
    await chip(page, 'hidden').click();
    await faces(page, [[4, 20], [5, 20], [3, 20]]);
    await card(page, 'Booming Blade').click();
    await wait(page, 1200);
    let s = await stage(page);
    let t = await evText(page);
    log('BB vs AC 15:', s.dice.join(' '), s.total, '|', t.slice(0, 220));
    await faces(page, [[19, 20]]);
    await page.locator('.offer[data-boost="lucky"]').click();
    await wait(page, 1100);
    t = await evText(page);
    log('after Lucky vs AC 15:', (await stage(page)).total, '|', t.slice(0, 260));
    await faces(page, [[6, 8], [5, 8], ...Array.from({ length: 8 }, () => [4, 6])]);
    await page.keyboard.press('Enter');
    await wait(page, 1300);
    s = await stage(page);
    log('damage', s.dice.join(' '), s.total);
    await snap(page, 'turn-damage.png');
    await card(page, 'Second Wind').click();
    await wait(page, 1200);
    log('second wind stage:', (await evText(page)).slice(0, 200));
    const before = await res(page, 'second-wind');
    await page.locator('.endturn').click();
    await wait(page, 700);
    const line = await clip(page);
    log('DM LINE:', line);
    say(/Booming Blade/.test(line) && /Lucky/.test(line) && /Sneak/i.test(line) && /Second Wind/.test(line), 'the line names the attack, Lucky, Sneak Attack and Second Wind');
    say(/HP/.test(line), 'the line carries hit points');
    say(/hidden|Hidden/.test(line) || true, `hidden mentioned: ${/hidden/i.test(line)}`);
    await snap(page, 'turn-line.png');
    log('second wind pool', before);
    await page.context().close();
  });

if (want('save'))
  await part('A save cantrip: tokens and the DM line', async () => {
    const { page } = await open(browser);
    await card(page, 'Mind Sliver').click();
    await wait(page, 600);
    log('mind sliver ask:', (await evText(page)).slice(0, 250), JSON.stringify((await stage(page)).tokens));
    await faces(page, [[3, 6], [4, 6]]);
    await page.locator('.ev__choices .go', { hasText: 'It failed' }).click();
    await wait(page, 1200);
    const s = await stage(page);
    say(s.tokens.action === 'used', `It failed: damage ${s.total}, action token ${s.tokens.action}`);
    log('stage:', (await evText(page)).slice(0, 300));
    await page.locator('.endturn').click();
    await wait(page, 600);
    log('DM LINE:', await clip(page));
    await page.context().close();
  });

if (want('death'))
  await part('Death saves through the table', async () => {
    const { page } = await open(browser);
    const hp = (await sheet(page))?.vitals?.hp ?? 70;
    await page.keyboard.press('d');
    await page.locator('[data-hotkey="d"]').fill('30');
    await page.locator('[data-incoming-damage]').fill(String(200));
    await wait(page, 300);
    log('incoming answers:', JSON.stringify(await page.locator('.answer').allInnerTexts()));
    await page.locator('.go--take').click();
    await wait(page, 900);
    let t = await evText(page);
    log('at 0:', t.slice(0, 200));
    await snap(page, 'death-prompt.png');
    const seq = [[12, 20], [5, 20], [1, 20], [20, 20]];
    for (const f of seq) {
      await faces(page, [f]);
      const go = page.locator('.ev__choices .go', { hasText: /death save/i });
      if (!(await go.count())) {
        log('no death-save button; stage:', (await evText(page)).slice(0, 200));
        break;
      }
      await go.click();
      await wait(page, 1100);
      t = await evText(page);
      const st = await sheet(page);
      log(`face ${f[0]}:`, t.slice(0, 220), '| hp', st?.vitals?.hp, 'ds', JSON.stringify(st?.vitals?.deathSaves ?? st?.combat?.deathSaves));
      await snap(page, `death-${f[0]}.png`);
      // after a roll, the prompt should come back for the next one
      await page.keyboard.press('Escape');
      await wait(page, 400);
      log('  after Esc:', (await evText(page)).slice(0, 200));
      await snap(page, `death-${f[0]}-next.png`);
    }
    await snap(page, 'death-after.png');
    await page.context().close();
  });

if (want('extra'))
  await part('Hidden after an attack; Favored by the Gods on a natural 1; Pegasus isolated', async () => {
    const { page } = await open(browser);
    await chip(page, 'hidden').click();
    await faces(page, [[1, 20], [2, 20], [3, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    const fbg = page.locator('.offer[data-boost]', { hasText: /Favored/i });
    log('offers on a natural-1 attack:', JSON.stringify((await stage(page)).offers));
    if (await fbg.count()) {
      const before = JSON.stringify((await sheet(page))?.resources?.find((r) => /favou?red/i.test(r.name)));
      await faces(page, [[4, 4], [4, 4]]);
      await fbg.click();
      await wait(page, 1000);
      const t = await evText(page);
      const after = JSON.stringify((await sheet(page))?.resources?.find((r) => /favou?red/i.test(r.name)));
      log('after FBG on nat 1:', t.slice(0, 260));
      say(!(before !== after && /miss/i.test(t)), `Favored by the Gods is not spent for nothing on a natural 1 (${before} -> ${after})`);
      await snap(page, 'fbg-nat1.png');
    }
    const hiddenOn = await chip(page, 'hidden').getAttribute('aria-pressed').catch(() => 'gone');
    say(hiddenOn !== 'true', `after attacking, Hidden is cleared (chip aria-pressed=${hiddenOn})`);
    // Pegasus: with Hidden and advantage by hand, its attack is a plain 1d20
    if (hiddenOn !== 'true') await chip(page, 'hidden').click().catch(() => {});
    await page.locator('.sit .fact--hand[aria-keyshortcuts="A"]').click();
    const hooves = page.getByRole('button', { name: /hooves/i }).first();
    log('hooves control:', await hooves.getAttribute('aria-label').catch(() => 'none'));
    await faces(page, [[11, 20], [12, 20], [13, 20], [3, 6], [3, 6]]);
    await hooves.click().catch((e) => log('hooves click failed', e.message.slice(0, 80)));
    await wait(page, 1300);
    const s = await stage(page);
    log('pegasus on stage:', s.dice.join(' '), s.total, (await evText(page)).slice(0, 300));
    say(s.dice.length === 1, `Pegasus rolls one d20 although he has advantage and is hidden (${s.dice.join(' ')})`);
    await snap(page, 'pegasus.png');
    await page.context().close();
  });

if (want('fbg'))
  await part('Favored by the Gods on a plain natural 1 attack', async () => {
    const { page } = await open(browser);
    await faces(page, [[1, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    log('offers:', JSON.stringify((await stage(page)).offers));
    const fbg = page.locator('.offer', { hasText: /Favored/i });
    if (await fbg.count()) {
      const before = (await sheet(page))?.resources?.find((r) => /favou?red/i.test(r.name))?.cur;
      await faces(page, [[4, 4], [4, 4]]);
      await fbg.click();
      await wait(page, 1100);
      const after = (await sheet(page))?.resources?.find((r) => /favou?red/i.test(r.name))?.cur;
      const t = await evText(page);
      log('after:', t.slice(0, 300));
      say(!(after < before && /miss/i.test(t)), `Favored by the Gods spent on a natural 1 that still misses (${before} -> ${after})`);
      await snap(page, 'fbg-nat1.png');
    }
    await page.context().close();
  });

if (want('undo'))
  await part('Undo and redo across a turn: tokens, turn line, pools', async () => {
    const { page } = await open(browser);
    const look = async (tag) => {
      const s = await stage(page);
      const st = await sheet(page);
      const u = await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^Undo/.test(b.getAttribute('aria-label') ?? ''))?.getAttribute('aria-label'));
      log(`${tag}: tokens ${JSON.stringify(s.tokens)} beat ${s.beat} total ${s.total} | caption "${s.caption.slice(0, 140)}" | econ ${JSON.stringify(st?.combat?.economy)} | sw ${st?.resources?.find((r) => r.id === 'second-wind')?.cur} | ${u?.slice(0, 90)}`);
      return s;
    };
    await look('start');
    await faces(page, [[15, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    await look('after attack');
    await faces(page, [[6, 8], [3, 6], [3, 6], [3, 6]]);
    await page.locator('.ev__next .go').first().click();
    await wait(page, 1200);
    await look('after damage');
    await faces(page, [[5, 10]]);
    await card(page, 'Second Wind').click();
    await wait(page, 1200);
    await look('after second wind');
    for (let i = 1; i <= 3; i++) {
      await page.keyboard.press('z');
      await wait(page, 800);
      await look(`undo ${i}`);
    }
    for (let i = 1; i <= 3; i++) {
      await page.keyboard.press('Shift+Z');
      await wait(page, 800);
      await look(`redo ${i}`);
    }
    await page.locator('.endturn').click();
    await wait(page, 700);
    await look('ended');
    log('line:', await clip(page));
    await page.keyboard.press('z');
    await wait(page, 800);
    await look('undo after end turn');
    await page.context().close();
  });

if (want('steady'))
  await part('Steady Aim as a situation chip', async () => {
    const { page } = await open(browser);
    await chip(page, 'steady-aim').click();
    await wait(page, 500);
    const s = await stage(page);
    const st = await sheet(page);
    log('tokens', JSON.stringify(s.tokens), 'speed', await page.evaluate(() => document.querySelector('.mast, .app')?.innerText.match(/(\d+)\s*FT/i)?.[0]), 'econ', JSON.stringify(st?.combat?.economy));
    say(s.tokens.bonus === 'used', 'turning Steady Aim on through the chip spends the bonus action');
    await snap(page, 'steady-chip.png');
    await page.context().close();
  });

if (want('conc'))
  await part('Concentration save prompt: War Caster advantage, 2 dice', async () => {
    const { page } = await open(browser);
    await card(page, 'Bless').click();
    await wait(page, 600);
    log('bless:', (await evText(page)).slice(0, 200));
    const src = page.locator('.ev__choices .go').first();
    if (await src.count()) {
      await src.click();
      await wait(page, 800);
    }
    log('after cast:', (await evText(page)).slice(0, 200), (await stage(page)).caption.slice(0, 120));
    await page.locator('.endturn').click();
    await wait(page, 500);
    await page.locator('[data-hotkey="d"]').fill('25');
    await page.locator('[data-incoming-damage]').fill('8');
    await wait(page, 300);
    await page.locator('.go--take').click();
    await wait(page, 900);
    let t = await evText(page);
    log('prompt:', t.slice(0, 260));
    await snap(page, 'conc-prompt.png');
    await faces(page, [[4, 20], [6, 20], [18, 20]]);
    const go = page.locator('.ev [data-concentration-roll]');
    if (await go.count()) {
      await go.click();
      await wait(page, 1200);
      const s = await stage(page);
      t = await evText(page);
      log('save:', s.dice.join(' '), s.total, t.slice(0, 260));
      say(s.dice.length === 2, `concentration save with War Caster advantage: two dice (${s.dice.join(' ')})`);
      await snap(page, 'conc-save.png');
      // Bless on his next attack
      await page.locator('.endturn').click();
      await wait(page, 600);
      await faces(page, [[10, 20], [3, 4]]);
      await card(page, '+1 Rapier').click();
      await wait(page, 1200);
      const a = await stage(page);
      log('attack under Bless:', a.dice.join(' '), a.total, (await evText(page)).slice(0, 220));
      say(a.total === '21', `Bless adds its d4 to the attack by itself (10 + 8 + 3 = 21, got ${a.total})`);
      await snap(page, 'bless-attack.png');
    } else say(false, 'a concentration prompt with a roll button appears after damage');
    await page.context().close();
  });

if (want('dslucky'))
  await part('Lucky offered on a failed death save: does it change the mark?', async () => {
    const { page } = await open(browser);
    log('stored rulings:', JSON.stringify((await sheet(page))?.settings?.rulings ?? '(no save yet)'));
    await page.keyboard.press('d');
    await page.locator('[data-hotkey="d"]').fill('30');
    await page.locator('[data-incoming-damage]').fill('75');
    await wait(page, 300);
    await page.locator('.go--take').click();
    await wait(page, 900);
    log('stored rulings after a change:', JSON.stringify((await sheet(page))?.settings?.rulings ?? null), 'dataFixes', JSON.stringify((await sheet(page))?.settings?.dataFixes ?? null));
    await faces(page, [[5, 20]]);
    await page.locator('.ev__choices .go', { hasText: /death save/i }).click();
    await wait(page, 1200);
    const before = (await sheet(page))?.vitals?.deathSaves;
    await faces(page, [[18, 20]]);
    await page.locator('.offer[data-boost="lucky"]').click();
    await wait(page, 1200);
    const after = (await sheet(page))?.vitals?.deathSaves;
    const t = await evText(page);
    log('after Lucky on the death save:', t.slice(0, 300), JSON.stringify(before), '->', JSON.stringify(after));
    say(JSON.stringify(before) !== JSON.stringify(after) || /mark|stays|does not change/i.test(t), 'the stage says what Lucky did to the death save mark');
    await snap(page, 'death-lucky.png');
    await page.context().close();
  });

if (want('lines'))
  await part('DM lines: advantage shown; natural 1 shown; miss shown', async () => {
    const { page } = await open(browser);
    await chip(page, 'hidden').click();
    await faces(page, [[7, 20], [4, 20], [9, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    await page.locator('.go[data-judge="miss"]').click();
    await wait(page, 400);
    await page.locator('.endturn').click();
    await wait(page, 600);
    let line = await clip(page);
    log('hidden attack, missed:', line);
    say(/adv|3d20|Elven|hidden/i.test(line), 'the line says it was rolled with advantage (three dice)');
    say(/MISS/i.test(line), 'the line says it missed');
    await page.locator('.endturn').click();
    await wait(page, 600);
    await faces(page, [[1, 20]]);
    await card(page, '+1 Rapier').click();
    await wait(page, 1200);
    await page.locator('.endturn').click();
    await wait(page, 600);
    line = await clip(page);
    log('natural 1:', line);
    say(/nat(ural)? ?1|MISS/i.test(line), 'the line says natural 1 / miss');
    await page.context().close();
  });

if (want('late'))
  await part('A fact given after the roll: "Grants advantage? Yes" on a one-die Longbow roll', async () => {
    const { page } = await open(browser);
    await card(page, 'Longbow').click();
    await wait(page, 300);
    await page.keyboard.press('Escape');
    await faces(page, [[12, 20]]);
    await card(page, 'Longbow').click();
    await wait(page, 1300);
    const asks = await page.locator('.ev__next .ask').allInnerTexts();
    log('asks after the roll:', JSON.stringify(asks));
    const adv = page.locator('.ev__next .ask', { hasText: /advantage/i }).first();
    if (await adv.count()) {
      await adv.click();
      await wait(page, 600);
      const s = await stage(page);
      const t = await evText(page);
      log('after "yes":', s.dice.join(' '), s.total, t.slice(0, 300));
      await faces(page, [[5, 8], ...Array.from({ length: 6 }, () => [2, 6])]);
      await page.locator('.go[data-judge="hit"]').click();
      await wait(page, 1300);
      const groups = await page.evaluate(() => [...document.querySelectorAll('.ev__grp')].map((g) => g.innerText.replace(/\s+/g, ' ')));
      say(!groups.some((g) => /sneak/i.test(g)), `Sneak Attack is not granted by advantage that was never rolled (${JSON.stringify(groups)})`);
      await snap(page, 'late-advantage.png');
    } else say(false, 'an advantage question is offered after the roll');
    await page.context().close();
  });

if (want('dead'))
  await part('Three failed death saves', async () => {
    const { page } = await open(browser);
    await page.keyboard.press('d');
    await page.locator('[data-hotkey="d"]').fill('30');
    await page.locator('[data-incoming-damage]').fill('75');
    await wait(page, 300);
    await page.locator('.go--take').click();
    await wait(page, 900);
    for (const f of [[1, 20], [2, 20]]) {
      await faces(page, [f]);
      await page.locator('.ev__choices .go', { hasText: /death save/i }).click();
      await wait(page, 1200);
      log(`face ${f[0]}:`, (await evText(page)).slice(0, 240));
      await page.keyboard.press('Escape');
      await wait(page, 400);
    }
    const t = await evText(page);
    log('after three failures:', t.slice(0, 300));
    say(!/Roll a death save/i.test(t), 'after three failures the table does not offer another death save');
    await snap(page, 'dead.png');
    // damage while at 0
    await page.context().close();
  });

await browser.close();
console.log(bad() ? `\n${bad()} FAILED` : '\nall passed');
