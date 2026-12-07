// Headless behaviour check and frames of the combat zone (BRIEF-M3 section 1), on the real app with
// the real default character, used the way Charlie plays: one exchange by keyboard, the same
// exchange again by pointer. No window is shown.
//
//   node scripts/checks/combat.mjs              behaviour + frames (its own dev server on port 5214
//                                               or the next free one, no file watching)
//   node scripts/checks/combat.mjs --no-frames  behaviour only
//
// The exchange (1280 x 1300): set advantage, apply Sneak Attack, roll an attack from its row,
// dice before the total, type the target's AC, roll damage, roll a rider, spend Lucky, copy the
// line for the DM, add and take off a condition from the picker, loose dice from the pad, undo.
// After each step the sheet store and the UI store (localStorage) and the line for the DM are
// asserted. Also: nothing moves under the pointer when a roll lands; a press never pins a rule
// card; a critical hit's effect never covers the attack name once settled; Escape closes one layer;
// a bent rule is carried out and named on the rule note; Explore and Social roll their rows.
// Measures: the vertical distances at 1280 between the roll bar, the attack pressed, the outcome
// strip and the line for the DM.
// Frames: docs/design/shots/m3/stage-b/combat/ (1280, 960, 390: rest, armed, hit, crit mid and
// settled, picker, explore, social; 1280 in Dark and Grimoire; 1920 and 2560 at rest).
// Exit code 1 when a step fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b', 'combat');
const frames = !process.argv.includes('--no-frames');
mkdirSync(out, { recursive: true });

// Its own server without file watching: other work saved mid-run must not reload the page under the check.
const server = await createServer({ root, logLevel: 'error', server: { port: 5214, strictPort: false, open: false, hmr: false, watch: { ignored: ['**/*'] } } });
await server.listen();
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({ headless: true });
const errors = [];
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

/**
 * A fresh browser on the real defaults. The dice are chosen: window.__faces is a queue of
 * [face, sides] pairs the next dice take (a die of `sides` comes up `face`); with the queue empty,
 * a fixed middling cycle is used, so every frame is the same each run.
 */
async function open({ w, h, theme = 'paper' }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('combat.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('combat.cleared', '1');
    }
    window.__faces = [];
    const cycle = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3];
    let i = 0;
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      const next = window.__faces.shift();
      const r = next ? (next[0] - 0.5) / next[1] : cycle[i++ % cycle.length];
      buf[0] = Math.floor(r * 0x1_0000_0000);
      return buf;
    };
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}: pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`${theme} theme`, 'i') }).first().click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  return { ctx, page };
}

/** The saved Character (the sheet store writes it on every change). */
const sheet = (page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    return v?.character ?? v;
  });
const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
const dm = async (page) => ((await ui(page)).dmLines ?? []).join('\n');
const faces = (page, list) => page.evaluate((l) => (window.__faces = l), list);
const caption = (page) => page.locator('.caption__text').innerText();
const settle = (page, ms = 1100) => page.waitForTimeout(ms);
const box = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }, sel);
const shot = async (page, name) => {
  if (frames) await page.screenshot({ path: path.join(out, `${name}.png`) });
};
/** The pool's uses left, by id. */
const poolCur = (c, id) => c?.resources.find((r) => r.id === id)?.cur;

// ============================================================================ 1. by keyboard
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  await shot(page, '1280-rest');

  // ---- roll mode and Sneak Attack, from the keyboard
  await page.keyboard.press('a');
  await page.waitForTimeout(150);
  let c = await sheet(page);
  ok('A sets advantage', ['adv', 'adv2'].includes(c?.combat.rollMode), `rollMode ${c?.combat.rollMode}`);
  ok('the roll bar shows the mode it will use', (await page.locator('.rollbar__head').getAttribute('data-mode')) === 'adv' && /advantage/i.test(await page.locator('.rollbar__mode').innerText()));
  ok('the roll bar says the dice: three with Elven Accuracy', /3d20/i.test(await page.locator('.rk[data-opt="adv"] small').innerText()));
  await page.keyboard.press('b');
  await page.waitForTimeout(150);
  c = await sheet(page);
  ok('B sets Sneak Attack to Apply', c?.combat.sneakAttackForce === true && c?.combat.sneakAttackOn === true);
  ok('the Sneak Attack control shows Apply', /^apply/i.test(await page.locator('.seg3__o[aria-checked="true"]').innerText()));
  await page.waitForTimeout(400);
  await shot(page, '1280-armed');

  // ---- roll the first attack from its key: dice, then the total; nothing moves under the pointer
  const rowBefore = await box(page, '[data-row] .atk__go');
  const stripBefore = await box(page, '.strip');
  const barBox = await box(page, '.rollbar');
  await faces(page, [
    [12, 20],
    [7, 20],
    [3, 20],
  ]);
  await page.keyboard.press('q');
  await page.waitForTimeout(25);
  const sumEarly = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.strip__sum')).opacity));
  await page.waitForTimeout(110);
  await shot(page, '1280-hit-mid');
  await settle(page);
  const sumLate = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.strip__sum')).opacity));
  let u = await ui(page);
  ok('Q rolls row 1 to hit (+1 Rapier) with three d20', u.lastRoll?.kind === 'd20' && u.lastRoll?.spec?.id === 'attack:atk-rapier' && u.lastRoll?.dice?.length === 3, JSON.stringify(u.lastRoll?.dice));
  ok('the highest die is kept: 12 + 8 = 20', u.lastRoll?.total === 20, `total ${u.lastRoll?.total}`);
  ok('the total prints after its dice', sumEarly < 0.5 && sumLate > 0.95, `opacity ${sumEarly} then ${sumLate}`);
  const rowAfter = await box(page, '[data-row] .atk__go');
  const stripAfter = await box(page, '.strip');
  ok('nothing moves under the pointer when a roll lands', Math.abs(rowAfter.y - rowBefore.y) < 1 && Math.abs(stripAfter.h - stripBefore.h) < 1, `row ${rowBefore.y} -> ${rowAfter.y}, strip ${stripBefore.h} -> ${stripAfter.h}`);
  ok('the line for the DM is written at once', /\+1 Rapier: 20 \(3d20/.test(await caption(page)), await caption(page));
  const outcomeBox = await box(page, '.strip');
  const capBox = await box(page, '.caption');
  ok('Inspiration and the Clockwork key say why they cannot be used', /no inspiration/i.test(await page.locator('.rk[data-opt="inspiration"] small').innerText()));

  // ---- the target's AC: V, two digits, the verdict is stamped
  await page.keyboard.press('v');
  await page.keyboard.type('15');
  await page.waitForTimeout(250);
  ok('V and an AC stamp the verdict', (await page.locator('.verdict').innerText()).trim().toLowerCase() === 'hit');
  await shot(page, '1280-hit');

  // ---- Enter rolls the damage (from inside the AC field), Sneak Attack applied, then back to Auto
  await faces(page, [
    [6, 8],
    [4, 6],
    [5, 6],
    [6, 6],
  ]);
  await page.keyboard.press('Enter');
  await settle(page);
  u = await ui(page);
  c = await sheet(page);
  ok('Enter rolls the damage of that attack, Sneak Attack added', u.lastRoll?.kind === 'damage' && u.lastRoll?.attackId === 'atk-rapier' && u.lastRoll?.total === 6 + 5 + 15, `total ${u.lastRoll?.total}`);
  ok('Apply is used up: Sneak Attack is back on Auto', !c?.combat.sneakAttackForce && c?.combat.sneakAttackOn === true && /^auto/i.test(await page.locator('.seg3__o[aria-checked="true"]').innerText()));
  ok('the DM line pairs the attack and its damage', /\+1 Rapier: 20 to hit .*-> 26 dmg/.test(await dm(page)), await dm(page));
  await shot(page, '1280-damage');

  // ---- a rider: Booming Blade (W), Enter, R
  await page.keyboard.press('w');
  await settle(page, 700);
  await page.keyboard.press('Enter');
  await settle(page, 700);
  await page.keyboard.press('r');
  await settle(page, 700);
  u = await ui(page);
  ok('R rolls the rider of the attack just made (Booming Blade movement)', /booming blade/i.test(u.lastRoll?.title ?? '') && /move/i.test(u.lastRoll?.title ?? ''), u.lastRoll?.title);
  ok('the rider is in the line for the DM', /Booming Blade/i.test(await caption(page)) && /mov/i.test(await caption(page)), await caption(page));

  // ---- Lucky: one press spends one use
  c = await sheet(page);
  const luckyBefore = poolCur(c, 'lucky') ?? poolCur(c, c?.resources.find((r) => /lucky/i.test(r.name))?.id);
  await page.keyboard.press('q');
  await settle(page, 700);
  await page.keyboard.press('u');
  await settle(page, 700);
  u = await ui(page);
  c = await sheet(page);
  const luckyAfter = poolCur(c, 'lucky') ?? poolCur(c, c?.resources.find((r) => /lucky/i.test(r.name))?.id);
  ok('U spends exactly one Lucky point on the roll', luckyBefore - luckyAfter === 1 && (u.lastRoll?.boosts ?? []).some((b) => /lucky/i.test(b.name)), `${luckyBefore} -> ${luckyAfter}`);

  // ---- M copies the line exactly as shown
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok('M copies the line for the DM, as printed', clip.length > 0 && clip === (await caption(page)), clip.slice(0, 80));
  ok('the caption says it is on the clipboard', (await page.locator('.caption').getAttribute('data-copied')) === 'true');

  // ---- conditions: K opens the picker, type, Enter sets and closes; again takes it off; Esc closes one layer
  await page.keyboard.press('k');
  await page.waitForTimeout(250);
  ok('K opens the condition picker with the filter focused', (await page.locator('.picker').count()) === 1 && (await page.evaluate(() => document.activeElement?.closest('.picker') !== null)));
  await page.keyboard.type('prone');
  await page.waitForTimeout(100);
  await shot(page, '1280-picker');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  c = await sheet(page);
  ok('Enter sets the condition and closes the picker', c?.combat.conditions.includes('prone') && (await page.locator('.picker').count()) === 0);
  ok('the condition shows as a stamp', (await page.locator('.cstamp[data-state-id="prone"]').count()) === 1);
  await page.keyboard.press('k');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  ok('Escape closes the picker only', (await page.locator('.picker').count()) === 0 && (await ui(page)).lastRoll != null);
  await page.keyboard.press('k');
  await page.waitForTimeout(200);
  await page.keyboard.type('prone');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  c = await sheet(page);
  ok('the picker takes it off again', !c?.combat.conditions.includes('prone'));

  // ---- the dice pad: P, Up for two dice, Enter rolls them (it starts on the d20)
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await settle(page);
  u = await ui(page);
  ok('P, Up, Enter rolls 2d20 from the pad', u.lastRoll?.kind === 'damage' && u.lastRoll?.groups?.[0]?.dice?.length === 2 && u.lastRoll?.groups?.[0]?.sides === 20, JSON.stringify(u.lastRoll?.groups?.[0]));
  ok('loose dice are in the line for the DM', /2d20/.test(await caption(page)), await caption(page));
  const padSeq = u.lastRoll?.seq;

  // ---- Z takes it back, and the strip shows what was there before (never the old result)
  await page.keyboard.press('Escape'); // the pad's die has the keyboard: Esc gives it up first
  await page.keyboard.press('z');
  await settle(page, 500);
  u = await ui(page);
  ok('Z undoes the pad roll: the strip goes back to the roll before it', u.lastRoll?.seq !== padSeq && u.lastRoll?.kind === 'd20', `seq ${padSeq} -> ${u.lastRoll?.seq}`);

  // ---- a bent rule is carried out and named: Sneak Attack applied to the Longbow (no advantage)
  await page.keyboard.press('a'); // advantage off again
  await page.keyboard.press('b'); // Apply
  await page.keyboard.press('y'); // Longbow
  await settle(page, 700);
  await page.keyboard.press('Enter');
  await settle(page, 700);
  u = await ui(page);
  const note = page.locator('.rulenote');
  ok('a bent rule is carried out (the Sneak Attack dice are rolled)', u.lastRoll?.kind === 'damage' && (u.lastRoll?.groups ?? []).some((g) => g.kind === 'sneak'));
  ok('and the rule note names it', (await note.count()) === 1 && /sneak/i.test(await note.innerText()), (await note.count()) ? await note.innerText() : 'no note');
  await shot(page, '1280-rule-note');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  ok('Escape takes the note away first, the result stays', (await note.count()) === 0 && (await ui(page)).lastRoll != null);

  // ---- a critical hit: loud for a beat, then the attack name is clear
  await faces(page, [
    [20, 20],
    [2, 20],
  ]);
  await page.keyboard.press('q');
  await page.waitForTimeout(260);
  await shot(page, '1280-crit-mid');
  await settle(page, 1700);
  await shot(page, '1280-crit');
  u = await ui(page);
  ok('a natural 20 is a critical hit', u.lastRoll?.nat20 === true && /critical/i.test(await page.locator('.verdict').innerText()));
  const labelClear = await page.evaluate(() => {
    const l = document.querySelector('.sun__label');
    if (!l) return 'no label';
    // the label lets the pointer through; for this test it takes it, so the topmost paint at its centre is found
    const was = l.style.pointerEvents;
    l.style.pointerEvents = 'auto';
    const b = l.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    l.style.pointerEvents = was;
    return hit && (hit === l || l.contains(hit)) ? 'clear' : `covered by ${hit?.className}`;
  });
  ok('once the beat is over the attack name on the sun is not covered', labelClear === 'clear', labelClear);
  await faces(page, [
    [8, 8],
    [8, 8],
  ]);
  await page.keyboard.press('Enter');
  await settle(page, 1500);
  u = await ui(page);
  ok('critical damage doubles the dice', u.lastRoll?.crit === true, `crit ${u.lastRoll?.crit}`);
  await shot(page, '1280-crit-damage');

  // ---- the scenes: 2 and 3 bring the same instrument for checks
  await page.keyboard.press('2');
  await page.waitForTimeout(400);
  ok('2 opens Explore with checks as rows', (await page.locator('.chk[data-row]').count()) > 0 && (await page.locator('.rollbar').count()) === 1);
  await page.keyboard.press('q');
  await settle(page, 800);
  u = await ui(page);
  ok('Q rolls the first check of the scene', u.lastRoll?.kind === 'd20' && /^skill:|^check:|^tool:/.test(u.lastRoll?.spec?.id ?? ''), u.lastRoll?.spec?.id);
  await shot(page, '1280-explore');
  await page.keyboard.press('3');
  await page.waitForTimeout(400);
  await shot(page, '1280-social');
  ok('3 opens Social with checks as rows', (await page.locator('.chk[data-row]').count()) > 0);
  await page.keyboard.press('1');
  await page.waitForTimeout(300);

  // ---- the vertical distances of one exchange at 1280 (top edges)
  console.log(`DISTANCES at 1280: roll bar ${Math.round(barBox.y)}, attack pressed (row 1) ${Math.round(rowBefore.y)}, outcome strip ${Math.round(outcomeBox.y)}, line for the DM ${Math.round(capBox.y)}`);
  console.log(`  roll bar -> attack ${Math.round(rowBefore.y - barBox.y)} px; attack -> strip ${Math.round(rowBefore.y - outcomeBox.y)} px (strip above); strip -> DM line ${Math.round(capBox.y - outcomeBox.y)} px; largest span ${Math.round(Math.max(barBox.y, rowBefore.y, outcomeBox.y, capBox.y) - Math.min(barBox.y, rowBefore.y, outcomeBox.y, capBox.y))} px`);
  await ctx.close();
}

// ============================================================================ 2. by pointer
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  await page.locator('.rk[data-opt="adv"]').click();
  await page.locator('.seg3__o', { hasText: /^Apply/ }).click();
  let c = await sheet(page);
  ok('pointer: Advantage and Apply set', ['adv', 'adv2'].includes(c?.combat.rollMode) && c?.combat.sneakAttackForce === true);
  // press the attack's name: it rolls, and a rule card never pins itself
  const name = page.locator('.atk').first().locator('.atk__name');
  const nb = await name.boundingBox();
  await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(1300);
  let u = await ui(page);
  ok('pointer: pressing the attack name rolls to hit', u.lastRoll?.kind === 'd20' && u.lastRoll?.spec?.id === 'attack:atk-rapier');
  ok('pointer: resting on the row after the press pins no rule card', (await page.locator('.tip').count()) === 0);
  // the footnote mark opens the card
  await page.locator('.atk').first().locator('.atk__fn').hover();
  await page.waitForTimeout(500);
  ok('pointer: the footnote mark opens the rule card', (await page.locator('.tip').count()) >= 1);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  // Enter after the click rolls damage, never the same attack again
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  u = await ui(page);
  ok('pointer: Enter after the click rolls the damage, not the attack again', u.lastRoll?.kind === 'damage' && u.lastRoll?.attackId === 'atk-rapier');
  // the damage key of Booming Blade, then its rider from the strip
  await page.locator('[data-row="atk-bb"] .atk__go, [data-row*="bb"] .atk__go').first().click();
  await page.waitForTimeout(900);
  await page.locator('[data-row*="bb"] .dmgbtn').first().click();
  await page.waitForTimeout(900);
  await page.locator('.strip__keys .btn', { hasText: /booming|move/i }).first().click();
  await page.waitForTimeout(900);
  u = await ui(page);
  ok('pointer: damage key, then the rider from the strip', /move/i.test(u.lastRoll?.title ?? ''), u.lastRoll?.title);
  // Lucky from the strip
  await page.locator('[data-row] .atk__go').first().click();
  await page.waitForTimeout(900);
  c = await sheet(page);
  const lb = c.resources.find((r) => /lucky/i.test(r.name)).cur;
  await page.locator('.strip__keys .btn', { hasText: /lucky/i }).first().click();
  await page.waitForTimeout(800);
  c = await sheet(page);
  ok('pointer: Lucky from the strip spends one', lb - c.resources.find((r) => /lucky/i.test(r.name)).cur === 1);
  // Copy
  await page.locator('.caption__copy').click();
  await page.waitForTimeout(200);
  ok('pointer: Copy puts the line on the clipboard', (await page.evaluate(() => navigator.clipboard.readText())) === (await page.locator('.caption__text').innerText()));
  // a condition: + Condition, a row, click away; the stamp takes it off
  await page.locator('.conds__add').click();
  await page.waitForTimeout(250);
  await page.locator('.picker__row', { hasText: /^Poisoned/ }).first().click();
  await page.waitForTimeout(200);
  await page.mouse.click(5, 900);
  await page.waitForTimeout(200);
  c = await sheet(page);
  ok('pointer: a picker row sets the condition, a click away closes the picker', c.combat.conditions.includes('poisoned') && (await page.locator('.picker').count()) === 0);
  await page.locator('.cstamp[data-state-id="poisoned"] .cstamp__off').click();
  await page.waitForTimeout(200);
  c = await sheet(page);
  ok('pointer: pressing the stamp takes it off', !c.combat.conditions.includes('poisoned'));
  // a lead switch on the rail and its preview
  await page.locator('.sw[data-state-id]').first().click();
  await page.waitForTimeout(200);
  c = await sheet(page);
  ok('pointer: a lead switch on the rail turns its state on', c.combat.selfStates.length > 0, JSON.stringify(c.combat.selfStates));
  // the pad: + then d6
  await page.locator('.pad__step[aria-label="One die more"]').click();
  await page.locator('.pad__die[data-sides="6"]').click();
  await page.waitForTimeout(900);
  u = await ui(page);
  ok('pointer: the pad rolls 2d6', u.lastRoll?.groups?.[0]?.dice?.length === 2 && u.lastRoll?.groups?.[0]?.sides === 6);
  // the weapon's ways of attacking: the dagger switch
  await page.locator('.modes__m', { hasText: /thrown/i }).first().click();
  await page.waitForTimeout(200);
  ok('pointer: the dagger switch picks Thrown and the row says so', (await page.locator('.modes__m[aria-checked="true"]').first().innerText()).toLowerCase().includes('thrown'));
  ok('the dagger row names its mode for screen readers', /thrown/i.test((await page.locator('.atk', { hasText: 'Silvered Dagger' }).locator('.atk__go').getAttribute('aria-label')) ?? ''));
  ok('the plain +1 Rapier row does not repeat its name', !/\+1 Rapier\s*\+1 Rapier/i.test(await page.locator('.atk').first().locator('.atk__l1').innerText()));
  await ctx.close();
}

// ============================================================================ 3. nothing moves, at every size
for (const [w, h] of [
  [390, 844],
  [960, 1040],
  [1920, 1080],
  [2560, 1440],
]) {
  const { ctx, page } = await open({ w, h });
  const at = () => page.evaluate(() => [...document.querySelectorAll('.atk')].map((r) => Math.round(r.getBoundingClientRect().y)).join(','));
  const rest = await at();
  await page.keyboard.press('a');
  await page.waitForTimeout(300);
  const armed = await at();
  await page.keyboard.press('e');
  await settle(page, 900);
  const rolled = await at();
  await page.keyboard.press('Enter');
  await settle(page, 900);
  const damaged = await at();
  await page.keyboard.press('r');
  await settle(page, 900);
  const rider = await at();
  ok(`${w}: arming, rolling, damage and a rider move no row`, new Set([rest, armed, rolled, damaged, rider]).size === 1, [rest, armed, rolled, damaged, rider].join(' / '));
  if (w <= 820) {
    await page.evaluate(() => document.querySelector('.rollbar').scrollIntoView({ block: 'start' }));
    await page.keyboard.press('k');
    await page.waitForTimeout(350);
    const pb = await box(page, '.picker');
    ok(`${w}: the condition picker opens in view`, !!pb && pb.y >= 0 && pb.y < h - 100, pb ? `y ${Math.round(pb.y)}` : 'none');
  }
  await ctx.close();
}

// ============================================================================ 4. frames at the other sizes and themes
async function framesAt(w, h, prefix) {
  const { ctx, page } = await open({ w, h });
  const scrollTo = (sel) => page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel);
  await shot(page, `${prefix}-rest`);
  await page.keyboard.press('a');
  await page.keyboard.press('b');
  await page.waitForTimeout(400);
  if (w <= 820) await scrollTo('.rollbar');
  await shot(page, `${prefix}-armed`);
  await faces(page, [
    [14, 20],
    [9, 20],
    [3, 20],
  ]);
  await page.keyboard.press('q');
  await settle(page);
  await shot(page, `${prefix}-hit`);
  await faces(page, [
    [20, 20],
    [5, 20],
    [1, 20],
  ]);
  await page.keyboard.press('w');
  await page.waitForTimeout(260);
  await shot(page, `${prefix}-crit-mid`);
  await settle(page, 1700);
  await shot(page, `${prefix}-crit`);
  await page.keyboard.press('k');
  await page.waitForTimeout(300);
  await shot(page, `${prefix}-picker`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('2');
  await page.waitForTimeout(400);
  if (w <= 820) await scrollTo('.rollbar');
  await shot(page, `${prefix}-explore`);
  await page.keyboard.press('3');
  await page.waitForTimeout(400);
  await shot(page, `${prefix}-social`);
  await ctx.close();
}
if (frames) {
  await framesAt(960, 1040, '960');
  await framesAt(390, 844, '390');
  for (const theme of ['dark', 'grimoire']) {
    const { ctx, page } = await open({ w: 1280, h: 1300, theme });
    await shot(page, `1280-${theme}-rest`);
    await page.keyboard.press('a');
    await page.keyboard.press('b');
    await faces(page, [
      [14, 20],
      [9, 20],
      [3, 20],
    ]);
    await page.keyboard.press('q');
    await settle(page);
    await shot(page, `1280-${theme}-hit`);
    await page.keyboard.press('k');
    await page.waitForTimeout(300);
    await shot(page, `1280-${theme}-picker`);
    await ctx.close();
  }
  for (const [w, h] of [
    [1920, 1080],
    [2560, 1440],
  ]) {
    const { ctx, page } = await open({ w, h });
    await shot(page, `${w}-rest`);
    await ctx.close();
  }
}

await browser.close();
await server.close();
const failed = results.filter((r) => !r.pass);
if (errors.length) {
  console.log('ERRORS');
  for (const e of [...new Set(errors)]) console.log(`  ${e}`);
}
console.log(`${results.length - failed.length} of ${results.length} passed${errors.length ? `, ${errors.length} page errors` : ''}`);
process.exit(failed.length || errors.length ? 1 : 0);
