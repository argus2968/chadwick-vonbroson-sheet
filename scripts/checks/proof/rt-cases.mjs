// Rules lens: hard rules 4 and 6 driven through the table by pointer, dice seeded. Headless, from disk.
//   node scripts/checks/proof/rt-cases.mjs [case ...]
const { launch, fresh, faces, card, stage, txt, whole, click, clip } = await import('./rt-lib.mjs');
const want = process.argv.slice(2);
const browser = await launch();
const pool = (page, id) => page.evaluate((i) => document.querySelector(`[data-pool="${i}"]`)?.getAttribute('aria-label') ?? '(none)', id);
const undoLbl = (page) => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^Undo:/.test(b.getAttribute('aria-label') ?? ''))?.getAttribute('aria-label'));
const undo = (page) => click(page, page.locator('button[aria-label^="Undo:"]').first(), 600);
const redo = (page) => click(page, page.locator('button[aria-label^="Redo:"]').first(), 600);
const dump = async (page, label) => {
  const s = await stage(page);
  console.log(`  [${label}] beat=${s.beat} dice=${s.dice.join(' ')} total=${s.total} verdict=${s.verdict} offers=${s.offers.join(',')} next=${s.next.join(' / ')}`);
  console.log(`     why: ${await txt(page, '.ev__why')}`);
  console.log(`     straps: ${await txt(page, '.ev__straps')}`);
  console.log(`     say: ${s.say} | ask: ${await txt(page, '.ev__ask')}`);
  return s;
};
const pick = async (page, re) => {
  await click(page, '.fact--more', 500);
  const o = page.getByRole('option', { name: re }).first();
  if (await o.count()) await o.click();
  else {
    const b = page.locator('.picker button, [role=dialog] button', { hasText: re }).first();
    await b.click();
  }
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
};
const cases = {
  async ea() {
    const page = await fresh(browser);
    await faces(page, [[7, 20], [4, 20], [9, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'rapier, nothing set');
    await whole(page, 'ea-1-plain.png');
    await click(page, '.endturn', 500); await click(page, '.endturn', 500);
    await click(page, ".fact[data-state-id='hidden']");
    await faces(page, [[7, 20], [4, 20], [9, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'rapier, hidden');
    await whole(page, 'ea-2-hidden.png');
    console.log('  pools before lucky:', await pool(page, 'lucky'), '|', await undoLbl(page));
    await faces(page, [[16, 20]]);
    await click(page, '.offer[data-boost="lucky"]', 1500);
    await dump(page, 'after Lucky');
    await whole(page, 'ea-3-lucky.png');
    console.log('  pool after lucky:', await pool(page, 'lucky'), '|', await undoLbl(page));
    await undo(page);
    console.log('  after Undo:', await pool(page, 'lucky'), '| stage dice', (await stage(page)).dice.join(' '), '|', await txt(page, '.ev__say'));
    await redo(page);
    console.log('  after Redo:', await pool(page, 'lucky'), '| stage dice', (await stage(page)).dice.join(' '));
    console.log('  errs', page.errs);
    await page.context().close();
  },
  async luckydis() {
    const page = await fresh(browser);
    await pick(page, /poisoned/i);
    console.log('  facts:', await txt(page, '.you .fact'));
    await faces(page, [[15, 20], [4, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'rapier, poisoned');
    await whole(page, 'ld-1-dis.png');
    await faces(page, [[2, 20]]);
    await click(page, '.offer[data-boost="lucky"]', 1600);
    const s = await dump(page, 'Lucky under disadvantage (15,4 then 2)');
    await whole(page, 'ld-2-lucky.png');
    console.log('  choices on stage:', await txt(page, '.ev__choices, .ev__pick, [data-pick]'));
    await page.context().close();
  },
  async luckydis2() {
    // Lucky under disadvantage, Lucky die high: PHB 167 lets him use the Lucky die (17), not min(4,17)
    const page = await fresh(browser);
    await pick(page, /poisoned/i);
    await faces(page, [[12, 20], [4, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await faces(page, [[17, 20]]);
    await click(page, '.offer[data-boost="lucky"]', 1600);
    await dump(page, 'Lucky under disadvantage (12,4 then 17)');
    await whole(page, 'ld-3-lucky-high.png');
    await page.context().close();
  },
  async clockwork() {
    const page = await fresh(browser);
    await pick(page, /poisoned/i);
    await click(page, ".fact[data-state-id='hidden']");
    // arm the amulet: find its piece
    const piece = page.locator('[data-thing]', { hasText: /clockwork/i }).first();
    console.log('  clockwork piece found:', await piece.count());
    if (await piece.count()) {
      await click(page, piece, 500);
      console.log('  slip:', await txt(page, '.slip__now li'), '|', await txt(page, '.slip .sact__label'));
      await click(page, page.locator('.slip .sact__go', { hasText: /arm it/i }).first(), 400);
      await page.keyboard.press('Escape');
    } else {
      await page.keyboard.press('=');
    }
    await page.waitForTimeout(400);
    console.log('  sneak chip:', await txt(page, '.fact--sneak'), '| facts', await txt(page, '.you .fact[data-on]'));
    await faces(page, [[18, 20], [3, 20], [9, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'clockwork armed, poisoned, hidden');
    await whole(page, 'cw-1.png');
    console.log('  hit button plan:', await txt(page, '.go--hit .plan, [data-judge="hit"]'));
    await faces(page, [[5, 8], [3, 6], [3, 6], [3, 6]]);
    await click(page, '[data-judge="hit"]', 1700);
    await dump(page, 'damage after clockwork');
    console.log('  facts after:', await txt(page, '.you .fact[data-on]'), '| insp', await pool(page, 'inspiration'));
    await page.context().close();
  },
  async clockwork2() {
    const page = await fresh(browser);
    await pick(page, /poisoned/i);
    await click(page, page.locator('[data-thing]', { hasText: /clockwork/i }).first(), 500);
    await click(page, page.locator('.slip .sact__go', { hasText: /arm it/i }).first(), 400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await faces(page, [[18, 20], [3, 20], [9, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'clockwork armed, poisoned only');
    await whole(page, 'cw-2-poisoned.png');
    console.log('  hit button plan:', await txt(page, '.go--hit .plan'));
    console.log('  amulet pool:', await page.evaluate(() => [...document.querySelectorAll('[data-pool]')].map((e) => e.getAttribute('aria-label')).join(' ; ')));
    await page.context().close();
  },
  async cloak2() {
    const page = await fresh(browser);
    await pick(page, /grappled/i);
    await whole(page, 'cloak-1-grappled.png');
    console.log('  conditions on:', await page.evaluate(() => [...document.querySelectorAll('.fact[aria-label]')].map((f) => f.getAttribute('aria-label')).filter((s) => /yes|on/i.test(s)).join(' ; ')));
    await pick(page, /grappled/i);
    console.log('  conditions on after 2nd pick:', await page.evaluate(() => [...document.querySelectorAll('.fact')].map((f) => f.textContent.trim()).join(' ; ')));
    console.log('  cloak:', await txt(page, '.ac__cloak'));
    console.log('  hp:', await txt(page, '.hp__nums'));
    await whole(page, 'cloak-1b-after-grapple-ends.png');
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('25');
    await page.locator('[data-incoming-damage]').first().fill('6');
    await page.waitForTimeout(500);
    await dump(page, 'incoming 25 / 6 with the cloak off');
    await whole(page, 'cloak-2-incoming.png');
    await page.context().close();
  },
  async cloak3() {
    // cloak on, incoming attack: does the table roll the attacker's disadvantage or ask? And damage suppresses it.
    const page = await fresh(browser);
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('25');
    await page.locator('[data-incoming-damage]').first().fill('6');
    await page.waitForTimeout(500);
    await dump(page, 'incoming 25 / 6, cloak on');
    console.log('  stage:', await txt(page, '.ev'));
    await whole(page, 'cloak-3-incoming-on.png');
    const take = page.locator('.go--take').first();
    if (await take.count()) await click(page, take, 900);
    console.log('  after:', await txt(page, '.ac__cloak'), '| line:', await txt(page, '.tline__body'));
    await whole(page, 'cloak-4-after-damage.png');
    await page.context().close();
  },
  async luckbow() {
    // longbow from hiding (advantage => Sneak), then Lucky: does Sneak Attack survive?
    const page = await fresh(browser);
    await click(page, '.pile');
    await click(page, card(page, 'Longbow'));
    await click(page, '.go--fix', 500);
    await click(page, '.endturn'); await click(page, '.endturn');
    await click(page, ".fact[data-state-id='hidden']");
    await faces(page, [[3, 20], [2, 20], [4, 20]]);
    await click(page, card(page, 'Longbow'), 1800);
    await dump(page, 'longbow hidden');
    console.log('  plan:', await txt(page, '.go--hit .plan'));
    await faces(page, [[18, 20]]);
    await click(page, '.offer[data-boost="lucky"]', 1600);
    await dump(page, 'longbow hidden + Lucky');
    console.log('  plan:', await txt(page, '.go--hit .plan'));
    await whole(page, 'lb-1-lucky.png');
    await faces(page, [[4, 8], [3, 6], [3, 6], [3, 6]]);
    await click(page, '[data-judge="hit"]', 1700);
    await dump(page, 'damage');
    await whole(page, 'lb-2-damage.png');
    await page.context().close();
  },
  async peg() {
    const page = await fresh(browser);
    await click(page, ".fact[data-state-id='hidden']");
    await pick(page, /poisoned/i);
    await click(page, ".fact[data-state-id='hidden']");
    await pick(page, /poisoned/i);
    // hidden + steady aim: advantage for Chadwick; Pegasus must roll a single d20
    await click(page, ".fact[data-state-id='hidden']");
    await faces(page, [[5, 20], [17, 20], [11, 20]]);
    const hooves = page.locator('button', { hasText: /hooves/i }).first();
    console.log('  hooves button:', await hooves.count(), await hooves.getAttribute('aria-label').catch(() => ''));
    await click(page, hooves, 1900);
    await dump(page, 'Pegasus hooves while Chadwick hidden');
    await whole(page, 'peg-1-hidden.png');
    console.log('  line:', await txt(page, '.tline__body'), '| hidden still:', await page.evaluate(() => document.querySelector(".fact[data-state-id='hidden']")?.getAttribute('aria-label')));
    await page.context().close();
  },
  async shieldring() {
    const page = await fresh(browser);
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('23');
    await page.locator('[data-incoming-damage]').first().fill('9');
    await page.waitForTimeout(500);
    console.log('  stage:', await txt(page, '.ev'));
    const ring = page.locator('.answer__go, .ev button', { hasText: /ring/i }).first();
    console.log('  ring button:', await ring.count(), await ring.textContent().catch(() => ''));
    await whole(page, 'ring-3-incoming.png');
    if (await ring.count()) await click(page, ring, 900);
    console.log('  after ring shield:', await txt(page, '.ev'));
    console.log('  line:', await txt(page, '.tline__body'));
    await whole(page, 'ring-4-after.png');
    // silenced: can the ring still cast?
    await page.context().close();
  },
  async down() {
    const page = await fresh(browser);
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('30');
    await page.locator('[data-incoming-damage]').first().fill('75');
    await page.waitForTimeout(400);
    await click(page, '.go--take', 900);
    await dump(page, 'at 0');
    await faces(page, [[5, 20]]);
    await click(page, page.locator('.ev__next .go--hit').first(), 1800);
    await dump(page, 'death save 5');
    console.log('  board:', await txt(page, '.dboard'), '| offers', (await stage(page)).offers);
    // a heal of 8 while down: PHB 197 says the marks reset
    const amt = page.locator('input[data-hotkey="h"]').first();
    if (await amt.count()) {
      await amt.fill('8');
      await amt.press('Shift+Enter');
      await page.waitForTimeout(800);
    }
    await page.keyboard.press('Escape');
    console.log('  after heal 8:', await txt(page, '.hp__nums'), '| board:', await txt(page, '.dboard'), '| beat', (await stage(page)).beat);
    await whole(page, 'down-1-healed.png');
    // down again, death save nat 20
    await page.context().close();
    const p2 = await fresh(browser);
    await click(p2, '.endturn', 500);
    await p2.locator('[data-hotkey="d"]').first().fill('30');
    await p2.locator('[data-incoming-damage]').first().fill('75');
    await p2.waitForTimeout(400);
    await click(p2, '.go--take', 900);
    await faces(p2, [[20, 20]]);
    await click(p2, p2.locator('.ev__next .go--hit').first(), 1800);
    await dump(p2, 'death save natural 20');
    console.log('  hp:', await txt(p2, '.hp__nums'));
    await faces(p2, [[9, 20]]);
    await p2.context().close();
  },
  async insp() {
    const page = await fresh(browser);
    await click(page, '[data-pool="inspiration"]', 500);
    console.log('  insp slip:', await txt(page, '.slip .sact__label'));
    const give = page.locator('.slip .sact__go', { hasText: /gave/i }).first();
    if (await give.count()) await click(page, give, 500);
    await page.keyboard.press('Escape');
    console.log('  insp now:', await page.evaluate(() => document.querySelector('[data-pool="inspiration"]')?.getAttribute('aria-label')));
    await faces(page, [[3, 20], [17, 20], [11, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'attack with Inspiration held');
    console.log('  insp after:', await page.evaluate(() => document.querySelector('[data-pool="inspiration"]')?.getAttribute('aria-label')));
    await whole(page, 'insp-1.png');
    await page.context().close();
  },
  async undo2() {
    const page = await fresh(browser);
    const gear = (re) => page.evaluate((s) => [...document.querySelectorAll('[data-thing]')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).find((t) => new RegExp(s, 'i').test(t)), re);
    console.log('  start: amulet', await gear('clockwork'), '| ring', await gear('spell storing'), '| tokens', JSON.stringify((await stage(page)).tokens));
    await click(page, page.locator('[data-thing]', { hasText: /clockwork/i }).first(), 500);
    await click(page, page.locator('.slip .sact__go', { hasText: /arm it/i }).first(), 400);
    await page.keyboard.press('Escape');
    await faces(page, [[3, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    console.log('  after clockwork attack: amulet', await gear('clockwork'), '| tokens', JSON.stringify((await stage(page)).tokens), '|', await undoLbl(page));
    await undo(page);
    console.log('  undo 1: amulet', await gear('clockwork'), '| tokens', JSON.stringify((await stage(page)).tokens), '| stage', (await stage(page)).beat, '|', await txt(page, '.ev__say'));
    await undo(page);
    console.log('  undo 2: amulet', await gear('clockwork'), '| tokens', JSON.stringify((await stage(page)).tokens), '|', await undoLbl(page));
    await redo(page); await redo(page);
    console.log('  redo x2: amulet', await gear('clockwork'), '| tokens', JSON.stringify((await stage(page)).tokens));
    // Shield from the ring on their turn
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('23');
    await page.locator('[data-incoming-damage]').first().fill('9');
    await page.waitForTimeout(500);
    await click(page, page.locator('.ev button', { hasText: /ring/i }).first(), 900);
    console.log('  shield from ring: ring', await gear('spell storing'), '| tokens', JSON.stringify((await stage(page)).tokens), '| AC', await txt(page, '.ac__n, .ac .shield__n'), '|', await undoLbl(page));
    await undo(page);
    console.log('  undo: ring', await gear('spell storing'), '| tokens', JSON.stringify((await stage(page)).tokens), '|', await undoLbl(page));
    await page.waitForTimeout(1200);
    const ub = page.locator('button[aria-label^="Undo:"]').first();
    console.log('  undo button disabled?', await ub.isDisabled(), '| box', JSON.stringify(await ub.boundingBox()));
    console.log('  at that point:', await page.evaluate(() => { const e = document.elementFromPoint(1040, 15); return e ? `${e.tagName}.${e.className} ${e.closest('button')?.getAttribute('aria-label') ?? ''}` : null; }));
    console.log('  undo buttons:', await page.evaluate(() => [...document.querySelectorAll('button[aria-label^="Undo"]')].length), '| focus', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
    await ub.click({ timeout: 3000 }).catch((e) => console.log('  click failed', e.message.split('\n')[0]));
    await page.waitForTimeout(700);
    console.log('  undo 2: amulet', await gear('clockwork'), '| tokens', JSON.stringify((await stage(page)).tokens), '|', await undoLbl(page));
    await page.keyboard.press('z');
    await page.waitForTimeout(700);
    console.log('  key z: amulet', await gear('clockwork'), '| tokens', JSON.stringify((await stage(page)).tokens), '|', await undoLbl(page));
    await whole(page, 'undo-ring.png');
    await page.context().close();
  },
  async undo3() {
    const page = await fresh(browser);
    await faces(page, [[3, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await click(page, card(page, 'Cunning Action'), 600);
    await click(page, page.locator('.go--opt', { hasText: /dash/i }).first(), 1200);
    console.log('  ', JSON.stringify((await stage(page)).tokens), await undoLbl(page));
    for (let i = 0; i < 3; i++) {
      await page.locator('button[aria-label^="Undo:"]').first().click();
      await page.waitForTimeout(1200);
      console.log('  undo click', i + 1, JSON.stringify((await stage(page)).tokens), await undoLbl(page));
    }
    await page.context().close();
  },
  async silence() {
    const page = await fresh(browser);
    await click(page, '.fact--more', 500);
    console.log('  picker options:', await page.evaluate(() => [...document.querySelectorAll('[role=option], .picker button, [role=dialog] button')].map((e) => e.textContent.trim().slice(0, 30)).join(' ; ')).then((s) => s.slice(0, 900)));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    try { await pick(page, /silence/i); } catch (e) { console.log('  no silence option'); }
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('23');
    await page.locator('[data-incoming-damage]').first().fill('9');
    await page.waitForTimeout(500);
    console.log('  stage while silenced:', await txt(page, '.ev'));
    await whole(page, 'silence-1.png');
    await page.context().close();
  },
  async init() {
    const page = await fresh(browser);
    await faces(page, [[4, 20], [13, 20], [19, 20]]);
    await click(page, page.locator('.init, [aria-label*="nitiative"]').first(), 1800);
    await dump(page, 'initiative (Sentinel Shield advantage)');
    await whole(page, 'init-1.png');
    await page.context().close();
  },
  async miss() {
    const page = await fresh(browser);
    await faces(page, [[6, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await click(page, '[data-judge="miss"]', 1200);
    await dump(page, 'DM said miss (14)');
    await whole(page, 'miss-1.png');
    const fav = page.locator('.offer[data-boost="favored"]').first();
    if (await fav.count()) {
      await faces(page, [[3, 4], [4, 4]]);
      await click(page, fav, 1500);
      await dump(page, 'after Favored');
      console.log('  favored pool:', await pool(page, 'favored'));
      await whole(page, 'miss-2-favored.png');
    }
    await page.context().close();
  },
  async ac() {
    const page = await fresh(browser);
    await click(page, '.tgt__head', 500);
    console.log('  target slip:', await txt(page, '.slip'));
    const f = page.locator('.slip input').first();
    if (await f.count()) { await f.fill('30'); await f.press('Enter'); await page.waitForTimeout(400); }
    await page.keyboard.press('Escape');
    console.log('  target now:', await txt(page, '.tgt__head'));
    await faces(page, [[20, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'nat 20 vs AC 30');
    await click(page, '.endturn', 500); await click(page, '.endturn', 500);
    await click(page, '.tgt__head', 500);
    const f2 = page.locator('.slip input').first();
    if (await f2.count()) { await f2.fill('5'); await f2.press('Enter'); await page.waitForTimeout(400); }
    await page.keyboard.press('Escape');
    await faces(page, [[1, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await dump(page, 'nat 1 vs AC 5');
    await whole(page, 'ac-nat1.png');
    await page.context().close();
  },
  async bow() {
    const page = await fresh(browser);
    await click(page, '.pile');
    await click(page, card(page, 'Longbow'));
    await click(page, '.go--fix', 500);
    await click(page, '.endturn'); await click(page, '.endturn');
    await faces(page, [[12, 20]]);
    await click(page, card(page, 'Longbow'), 1800);
    const a = await dump(page, 'longbow, nothing');
    console.log('  hit plan:', await txt(page, '.go--hit .plan'));
    await whole(page, 'bow-1.png');
    await click(page, '.endturn'); await click(page, '.endturn');
    await click(page, ".fact[data-state-id='ally-5ft']");
    await faces(page, [[12, 20]]);
    await click(page, card(page, 'Longbow'), 1800);
    await dump(page, 'longbow, ally within 5 ft');
    console.log('  hit plan:', await txt(page, '.go--hit .plan'));
    await whole(page, 'bow-2-ally.png');
    // rakish audacity at range must not grant: only target alone (no ally)… check facts available
    console.log('  facts:', await page.evaluate(() => [...document.querySelectorAll('.fact')].map((f) => `${f.dataset.stateId}:${f.getAttribute('aria-label')}`).join(' ; ')));
    await page.context().close();
  },
  async cloak() {
    const page = await fresh(browser);
    console.log('  start:', await txt(page, '.ac__cloak'));
    await pick(page, /grappled/i);
    console.log('  grappled:', await txt(page, '.ac__cloak'), '| AC', await txt(page, '.ac .ac__n, .ac b'));
    await whole(page, 'cloak-1-grappled.png');
    await pick(page, /grappled/i);
    console.log('  ungrappled:', await txt(page, '.ac__cloak'));
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('15');
    await page.waitForTimeout(400);
    await dump(page, 'incoming 15 (cloak on: disadvantage?)');
    await page.locator('[data-incoming-damage]').first().fill('6');
    await page.waitForTimeout(400);
    await whole(page, 'cloak-2-incoming.png');
    console.log('  stage buttons:', await txt(page, '.ev .go, .ev .answer__go'));
    await click(page, '.go--take', 900);
    console.log('  after damage:', await txt(page, '.ac__cloak'));
    console.log('  DM line:', await txt(page, '.tline__body'));
    await whole(page, 'cloak-3-after.png');
    await page.context().close();
  },
  async ring() {
    const page = await fresh(browser);
    for (const n of ['Wall of Force', 'Death Ward', 'Greater Restoration', 'Disguise Self', 'Bless']) {
      const c = card(page, n);
      const b = await c.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
      await page.waitForTimeout(400);
      console.log(`  ${n}:`, await c.evaluate((e) => e.textContent.replace(/\s+/g, ' ')), '| note:', await txt(page, '.slot[data-note-on] .tcard__note, .tnote'));
    }
    await click(page, card(page, 'Wall of Force'), 800);
    await dump(page, 'Wall of Force played');
    console.log('  stage:', await txt(page, '.ev'));
    await whole(page, 'ring-1.png');
    // the ring's slip
    const ringThing = page.locator('[data-thing]', { hasText: /ring of spell storing|spell storing/i }).first();
    console.log('  ring thing:', await ringThing.count());
    if (await ringThing.count()) {
      await click(page, ringThing, 500);
      console.log('  ring slip:', await txt(page, '.slip'));
      await whole(page, 'ring-2-slip.png');
    }
    await page.context().close();
  },
  async nat() {
    const page = await fresh(browser);
    // a skill check: natural 1 with a high bonus, natural 20: neither decides anything
    await click(page, card(page, 'Cunning Action'), 600);
    await faces(page, [[1, 20], [1, 20]]);
    await click(page, page.locator('.go--opt', { hasText: /hide/i }).first(), 1800);
    await dump(page, 'Hide, natural 1');
    await whole(page, 'nat-1-hide-nat1.png');
    // concentration save: Bless, then 60 damage (DC 30), natural 20
    await click(page, '.endturn', 500); await click(page, '.endturn', 500);
    await click(page, card(page, 'Bless'), 600);
    if (await page.locator('.go--opt').count()) await click(page, page.locator('.go--opt').first(), 700);
    await click(page, '.endturn', 500);
    await page.locator('[data-hotkey="d"]').first().fill('30');
    await page.locator('[data-incoming-damage]').first().fill('60');
    await page.waitForTimeout(400);
    await click(page, '.go--take', 900);
    await dump(page, 'took 60 while concentrating');
    await whole(page, 'nat-2-conc-ask.png');
    console.log('  conc controls:', await txt(page, '[data-concentration-roll], .ev__straps--ask'));
    await faces(page, [[20, 20], [20, 20]]);
    const cr = page.locator('[data-concentration-roll]').first();
    if (await cr.count()) await click(page, cr, 1800);
    await dump(page, 'concentration save, natural 20 vs DC 30');
    await whole(page, 'nat-3-conc-nat20.png');
    await page.context().close();
  },
  async oa() {
    const page = await fresh(browser);
    await click(page, '.endturn', 500);
    await click(page, ".fact[data-state-id='ally-5ft']");
    await faces(page, [[20, 20], [20, 20], [20, 20]]);
    await click(page, card(page, 'Opportunity attack'), 1900);
    await dump(page, 'OA natural 20');
    await whole(page, 'oa-1.png');
    console.log('  hit plan:', await txt(page, '.go--hit .plan, .go--hit'));
    await faces(page, Array.from({ length: 20 }, (_, i) => [((i % 6) + 1), i < 4 ? 8 : 6]));
    const go = page.locator('.ev__next .go--hit, [data-judge="hit"]').first();
    await click(page, go, 2000);
    const s = await dump(page, 'OA crit damage');
    console.log('  groups:', await txt(page, '.ev__grp'));
    await whole(page, 'oa-2-damage.png');
    console.log('  DM line:', await txt(page, '.tline__body'));
    await page.context().close();
  },
  async turn() {
    const page = await fresh(browser);
    await click(page, ".fact[data-state-id='hidden']");
    await faces(page, [[7, 20], [4, 20], [9, 20]]);
    await click(page, card(page, '+1 Rapier'), 1900);
    await faces(page, [[16, 20]]);
    await click(page, '.offer[data-boost="lucky"]', 1500);
    await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
    await click(page, '[data-judge="hit"]', 1800);
    await dump(page, 'damage');
    await click(page, card(page, 'Cunning Action'), 600);
    await faces(page, [[15, 20], [11, 20]]);
    await click(page, page.locator('.go--opt', { hasText: /hide/i }).first(), 1800);
    console.log('  live line:', await txt(page, '.tline__body'));
    await click(page, '.endturn', 800);
    console.log('  CLIPBOARD:\n' + (await clip(page)));
    console.log('  live line after:', await txt(page, '.tline__body'));
    await page.context().close();
  },
};
for (const [k, fn] of Object.entries(cases)) {
  if (want.length && !want.includes(k)) continue;
  console.log(`== ${k}`);
  try {
    await fn();
  } catch (e) {
    console.log('  ERROR', e.message.split('\n')[0]);
  }
}
await browser.close();
