// BRIEF-M3 section 5, play widgets: death saves at 0 HP, the Pegasus card, the short-rest hit-die
// roller, Dawn and Sunset. Single file from disk, headless, fresh context per part.
import { launch, open, shot, reporter, blur, sheet, ui, faces, hoverOpen } from './s5-lib.mjs';

const { ok, note, done } = reporter();
const browser = await launch();
const dm = (page) => page.locator('.caption__text').innerText().catch(() => '');
const amount = (page) => page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
async function drop(page) {
  await amount(page).fill('70');
  await amount(page).press('Enter');
  await page.waitForTimeout(900);
  await blur(page);
}

// ================================================================ death saves
{
  const { ctx, page, errors } = await open(browser);
  ok('no death save widget at full HP', (await page.locator('.ds').count()) === 0);
  const yBefore = await page.locator('.atks').boundingBox();
  await drop(page);
  const c0 = await sheet(page);
  ok('70 damage takes him to 0', c0.vitals.hp === 0, `hp ${c0.vitals.hp}`);
  const ds = page.locator('.ds');
  ok('the death save widget appears on its own at 0', (await ds.count()) === 1);
  const dsBox = await ds.boundingBox();
  note(`death save widget at y ${Math.round(dsBox?.y)}..${Math.round(dsBox?.y + dsBox?.height)}, ${Math.round(dsBox?.width)} wide`);
  ok('the widget is on the first screen at 1280 x 1300', dsBox && dsBox.y >= 0 && dsBox.y + dsBox.height <= 1300, JSON.stringify(dsBox));
  const yAfter = await page.locator('.atks').boundingBox();
  ok('dropping to 0 does not move the attack list', Math.abs(yAfter.y - yBefore.y) < 2, `attacks y ${Math.round(yBefore.y)} -> ${Math.round(yAfter.y)}`);
  await shot(page, 'ds-zero');
  const rollLabel = await page.locator('.ds__roll').getAttribute('aria-label');
  ok('death save carries +2 (Stone of Good Luck +1, Blessing of Protection +1)', /Roll a death save, \+2/.test(rollLabel), rollLabel);
  // the card for the death save
  const tipR = await hoverOpen(page, page.locator('.ds__roll'));
  const tipText = await page.locator('.tip').first().innerText().catch(() => '');
  ok('the death save button opens a card naming its bonuses', tipR.ms !== null && /Stone/i.test(tipText) && /Protection|Blessing/i.test(tipText), `${tipR.title}: ${tipText.replace(/\s+/g, ' ').slice(0, 200)}`);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);

  // 8 + 2 = 10: a pass
  await faces(page, [[8, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(900);
  let c = await sheet(page);
  ok('a roll of 8 (+2 = 10) is a pass', c.vitals.deathSaves?.successes === 1 && c.vitals.deathSaves?.failures === 0, JSON.stringify(c.vitals.deathSaves));
  note(`DM line: ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 200)}`);
  // 7 + 2 = 9: a failure, then Lucky
  await faces(page, [[7, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(900);
  c = await sheet(page);
  ok('a roll of 7 (+2 = 9) is a failure', c.vitals.deathSaves?.failures === 1, JSON.stringify(c.vitals.deathSaves));
  const boosts = await page.locator('.ds__boost').allInnerTexts();
  ok('Lucky and Favored by the Gods are offered on the failed death save', boosts.some((b) => /Lucky/i.test(b)) && boosts.some((b) => /Favored/i.test(b)), boosts.join(' | '));
  await shot(page, 'ds-fail-boosts');
  const lucky0 = c.resources?.lucky?.cur ?? JSON.stringify(c.resources ?? {}).match(/"lucky"[^}]*"cur":(\d)/)?.[1];
  await faces(page, [[15, 20]]);
  await page.keyboard.press('u');
  await page.waitForTimeout(900);
  c = await sheet(page);
  const last1 = (await ui(page)).lastRoll;
  note(`after U: deathSaves ${JSON.stringify(c.vitals.deathSaves)}, last total ${last1?.total}, boosts ${JSON.stringify(last1?.boosts)?.slice(0, 160)}`);
  note(`ds__last: ${(await page.locator('.ds__last').innerText().catch(() => '')).replace(/\s+/g, ' ')} | note: ${(await page.locator('.ds__note').allInnerTexts()).join(' / ')}`);
  ok('U (Lucky) turns the failed death save: total now 15 or more', last1?.total >= 15, `total ${last1?.total}`);
  ok('after Lucky the pips reflect the pass or say why not', (c.vitals.deathSaves?.failures === 0 && c.vitals.deathSaves?.successes === 2) || (await page.locator('.ds__note').count()) > 0, JSON.stringify(c.vitals.deathSaves));
  note(`DM line after Lucky: ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 220)}`);
  // Favored by the Gods: a fail of 6 (+2 = 8), +2d4 (3, 2) = 13
  await faces(page, [[6, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(900);
  const fBefore = (await sheet(page)).vitals.deathSaves;
  await faces(page, [[3, 4], [2, 4]]);
  await page.keyboard.press('g');
  await page.waitForTimeout(900);
  const last2 = (await ui(page)).lastRoll;
  c = await sheet(page);
  ok('G (Favored by the Gods) adds 2d4 to the failed death save', last2?.total === 13, `before ${JSON.stringify(fBefore)}, total ${last2?.total}, after ${JSON.stringify(c.vitals.deathSaves)}`);
  await shot(page, 'ds-favored');
  // manual pips
  await page.getByRole('button', { name: 'Clear the pips' }).click().catch(() => {});
  await page.waitForTimeout(300);
  await page.locator('.ds__row[data-kind="pass"] .ds__pip').nth(1).click();
  await page.waitForTimeout(300);
  await page.locator('.ds__row[data-kind="fail"] .ds__pip').nth(0).click();
  await page.waitForTimeout(300);
  c = await sheet(page);
  ok('manual pips: pressing the 2nd pass pip and 1st fail pip sets 2 / 1', c.vitals.deathSaves?.successes === 2 && c.vitals.deathSaves?.failures === 1, JSON.stringify(c.vitals.deathSaves));
  // natural 1 = two failures
  await page.locator('.ds__row[data-kind="pass"] .ds__pip').nth(1).click(); // take back to 1? reads the state
  await page.waitForTimeout(300);
  const pre = (await sheet(page)).vitals.deathSaves;
  await faces(page, [[1, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(900);
  c = await sheet(page);
  ok('natural 1 counts as two failures', c.vitals.deathSaves?.failures === Math.min(3, pre.failures + 2), `${JSON.stringify(pre)} -> ${JSON.stringify(c.vitals.deathSaves)}`);
  await shot(page, 'ds-nat1');
  // set back and roll a natural 20
  await page.locator('.ds__row[data-kind="fail"] .ds__pip').nth(0).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Clear the pips' }).click().catch(() => {});
  await page.waitForTimeout(300);
  c = await sheet(page);
  note(`before nat 20: ${JSON.stringify(c.vitals.deathSaves)}, roll button ${await page.locator('.ds__roll').count()}`);
  await faces(page, [[20, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(1400);
  c = await sheet(page);
  ok('natural 20 regains 1 hit point and the widget goes', c.vitals.hp === 1 && (await page.locator('.ds').count()) === 0, `hp ${c.vitals.hp}, ds ${await page.locator('.ds').count()}, saves ${JSON.stringify(c.vitals.deathSaves)}`);
  note(`DM line after nat 20: ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 220)}`);
  await shot(page, 'ds-nat20');
  ok('death saves: no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// advantage on death saves (2d20, never 3d20)
{
  const { ctx, page } = await open(browser);
  await drop(page);
  await page.keyboard.press('a');
  await page.waitForTimeout(400);
  const l = await page.locator('.ds__roll').getAttribute('aria-label');
  ok('with advantage set, the death save is 2d20 (not 3d20 Elven Accuracy)', /2d20/.test(l) && !/3d20/.test(l), l);
  // Dark and Grimoire frames of the widget
  for (const theme of ['dark', 'grimoire']) {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.waitForTimeout(500);
    await page.mouse.move(2, 2);
    await shot(page, `ds-zero-${theme}`);
  }
  await ctx.close();
}

// ================================================================ the Pegasus card
{
  const { ctx, page, errors } = await open(browser);
  const t = page.locator('.mount__toggle');
  const lab0 = await t.getAttribute('aria-label');
  ok('the Pegasus bar reads 59 of 59, AC 12', /59 of 59 hit points, armor class 12/.test(lab0), lab0);
  await t.click();
  await page.waitForTimeout(500);
  const card = page.locator('.mount__card');
  ok('pressing the bar opens the Pegasus card', (await card.count()) === 1);
  const text = (await card.innerText()).replace(/\s+/g, ' ');
  note(`card text: ${text.slice(0, 600)}`);
  ok('the card shows AC 12 and 17 with Shield', /12/.test(text) && /17 with Shield/i.test(text), '');
  await shot(page, 'mount-open');
  const kind = page.locator('.mount__kind .term');
  const kr = (await kind.count()) ? await hoverOpen(page, kind) : { ms: null };
  ok('the Pegasus has a rule card (its stat block)', kr.ms !== null, kr.title ?? 'none');
  if (kr.ms !== null) {
    await page.waitForTimeout(700);
    await shot(page, 'mount-card-tip');
  }
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  // Hooves: to hit and damage in one roll
  await faces(page, [[12, 20], [4, 6], [3, 6]]);
  await page.locator('.mount__plate').click();
  await page.waitForTimeout(1200);
  let u = await ui(page);
  const line = (await dm(page)).replace(/\s+/g, ' ');
  ok('Hooves rolls +6 to hit with its damage (12 + 6 = 18)', u.lastRoll?.total === 18 || /18/.test(line), `${u.lastRoll?.title} ${u.lastRoll?.total}; DM: ${line.slice(0, 200)}`);
  // its saves; Bless shared: cast Bless and see the mount's save
  const saves = await page.locator('.mount__save').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  note(`saves: ${saves.join(' | ')}`);
  ok('the card lists the Pegasus saves (stat block: DEX +4, WIS +4, CHA +3)', saves.length >= 3, saves.length);
  ok('every Pegasus save can be rolled (STR, CON and INT too)', saves.length >= 6, `${saves.length} of 6`);
  // isolated from his states: arm disadvantage and Poisoned; mount roll stays 1d20
  await page.keyboard.press('d');
  await page.waitForTimeout(300);
  await faces(page, [[10, 20], [18, 20]]);
  await page.locator('.mount__save').first().click();
  await page.waitForTimeout(1000);
  u = await ui(page);
  ok('the mount save ignores his roll mode (disadvantage armed: one d20)', (u.lastRoll?.dice ?? []).length === 1 || /1d20/.test(JSON.stringify(u.lastRoll?.spec ?? '')), JSON.stringify(u.lastRoll?.dice));
  await page.keyboard.press('n').catch(() => {});
  // Bless: cast it, the save note and bonus
  await page.mouse.move(2, 2);
  const blessTry = await page.evaluate(() => [...document.querySelectorAll('.mount__note')].map((e) => e.textContent.trim()));
  note(`mount notes: ${blessTry.join(' / ')}`);
  // cast Bless from the Ring via the Spells panel, then read the save
  await blur(page);
  await page.keyboard.press('s');
  await page.waitForTimeout(600);
  const blessBtn = page.locator('[data-spell="bless"] [data-source^="ring:"]').first();
  if (await blessBtn.count()) {
    await blessBtn.click();
    await page.waitForTimeout(600);
  } else note('no Bless ring source button in the Spells panel');
  await blur(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const c = await sheet(page);
  note(`concentration after Bless: ${JSON.stringify(c.states?.concentration ?? c.concentration ?? null)}`);
  const saves2 = await page.locator('.mount__save').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const notes2 = await page.evaluate(() => [...document.querySelectorAll('.mount__note, .mount__saves')].map((e) => e.textContent.trim().replace(/\s+/g, ' ')));
  note(`after Bless: saves ${saves2.join(' | ')}; notes ${notes2.join(' / ')}`);
  await faces(page, [[10, 20], [3, 4]]);
  await page.locator('.mount__save').first().click();
  await page.waitForTimeout(1000);
  u = await ui(page);
  const l2 = (await dm(page)).replace(/\s+/g, ' ');
  ok('with Bless up, the Pegasus save adds the shared 1d4', /bless|1d4|d4/i.test(l2) || /d4/.test(JSON.stringify(u.lastRoll ?? {})), `DM: ${l2.slice(0, 220)}`);
  await shot(page, 'mount-bless');
  // AC 17 when the Shield spell is up and shared, while mounted: summon, get on, Shield
  await page.getByRole('button', { name: /^Summon Pegasus/ }).click().catch((e) => note('no summon button'));
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /^Get on Pegasus/ }).click().catch(() => note('no get-on button'));
  await page.waitForTimeout(500);
  note(`mounted? ${await page.locator('.mount').getAttribute('data-riding')}; DM ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 160)}`);
  await page.locator('.ac__emblem').click();
  await page.waitForTimeout(500);
  const lab2 = await page.locator('.mount__toggle').getAttribute('aria-label');
  ok('with the Shield spell up the mount shows AC 17', /armor class 17/.test(lab2), lab2);
  // mount HP editing
  await page.getByRole('textbox', { name: /Amount of damage or healing for/ }).fill('10').catch(() => {});
  await page.getByRole('button', { name: /^Damage Pegasus/ }).click().catch(() => {});
  await page.waitForTimeout(400);
  const lab3 = await page.locator('.mount__toggle').getAttribute('aria-label');
  ok('the mount takes damage from its own box (59 -> 49)', /49 of 59/.test(lab3), lab3);
  ok('Pegasus: no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ================================================================ short rest hit dice, Dawn and Sunset
{
  const { ctx, page, errors } = await open(browser);
  await amount(page).fill('40');
  await amount(page).press('Enter');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Rest:/ }).click();
  await page.waitForTimeout(500);
  await shot(page, 'rest-open');
  const dice = await page.locator('.rest [aria-label^="Roll a "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  note(`hit die buttons: ${dice.join(' | ')}`);
  ok('the rest sheet offers d8, d10 and d6 hit dice with +CON', ['d8', 'd10', 'd6'].every((d) => dice.some((x) => x.includes(`a ${d} hit die, +2 Constitution`))), '');
  const hp0 = (await sheet(page)).vitals.hp;
  for (const [die, face, sides] of [['d8', 5, 8], ['d10', 7, 10], ['d6', 4, 6]]) {
    const before = (await sheet(page)).vitals;
    await faces(page, [[face, sides]]);
    await page.locator(`.rest [aria-label^="Roll a ${die} hit die"]`).first().click();
    await page.waitForTimeout(600);
    const after = (await sheet(page)).vitals;
    ok(`${die} hit die: ${face} + 2 CON heals ${face + 2}`, after.hp - before.hp === face + 2 && after.hitDice[die].cur === before.hitDice[die].cur - 1, `hp ${before.hp} -> ${after.hp}; ${die} ${before.hitDice[die].cur} -> ${after.hitDice[die].cur}`);
  }
  await shot(page, 'rest-after-dice');
  // finish the short rest
  const txt = (await page.locator('.rest').innerText()).replace(/\s+/g, ' ');
  note(`rest sheet: ${txt.slice(0, 500)}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  ok('Enter takes the short rest and closes the sheet', (await page.locator('.rest').count()) === 0);
  note(`DM after short rest: ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 220)}`);
  // spend Clockwork and Masque, then Dawn and Sunset
  await page.getByRole('button', { name: 'Spend one Clockwork Amulet' }).click();
  await page.getByRole('button', { name: 'Spend one Masque Charm' }).click();
  await page.waitForTimeout(300);
  let c = await sheet(page);
  const pool = (c, id) => JSON.stringify(c).match(new RegExp(`"${id}"[^}]{0,80}?"cur":(\\d+)`))?.[1];
  note(`after spending: ${JSON.stringify(Object.fromEntries(Object.entries(c.resources ?? {}).filter(([k]) => /clock|masque/i.test(k))))}`);
  await page.getByRole('button', { name: /^Rest:/ }).click();
  await page.waitForTimeout(400);
  const kinds = await page.locator('.rest__kinds [role="radio"], .rest__kinds button').allInnerTexts();
  note(`rest kinds: ${kinds.join(' | ')}`);
  const dawn = page.locator('.rest__kinds').getByText(/dawn/i).first();
  await dawn.click();
  await page.waitForTimeout(300);
  await shot(page, 'rest-dawn');
  const fin = await page.locator('.rest button').allInnerTexts();
  note(`rest buttons on Dawn: ${fin.map((x) => x.replace(/\s+/g, ' ')).join(' | ')}`);
  await page.locator('.rest button', { hasText: /dawn breaks/i }).click();
  await page.waitForTimeout(600);
  c = await sheet(page);
  const clockOn = await page.getByRole('button', { name: 'Spend one Clockwork Amulet' }).count();
  const masqueOn = await page.getByRole('button', { name: 'Spend one Masque Charm' }).count();
  ok('Dawn refills the Clockwork Amulet and leaves the Masque Charm spent', clockOn === 1 && masqueOn === 0, `clockwork pip ${clockOn}, masque pip ${masqueOn}`);
  note(`DM after dawn: ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 200)}`);
  await page.getByRole('button', { name: /^Rest:/ }).click();
  await page.waitForTimeout(400);
  await page.locator('.rest__kinds').getByText(/sunset|dusk/i).first().click();
  await page.waitForTimeout(300);
  await shot(page, 'rest-sunset');
  const fin2 = await page.locator('.rest button').allInnerTexts();
  note(`rest buttons on Sunset: ${fin2.map((x) => x.replace(/\s+/g, ' ')).join(' | ')}`);
  await page.locator('.rest button').filter({ hasText: /Enter/ }).last().click();
  await page.waitForTimeout(600);
  ok('Sunset refills the Masque Charm', (await page.getByRole('button', { name: 'Spend one Masque Charm' }).count()) === 1);
  note(`DM after sunset: ${(await dm(page)).replace(/\s+/g, ' ').slice(0, 200)}`);
  ok('rest: no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

await browser.close();
process.exit(done() ? 1 : 0);
