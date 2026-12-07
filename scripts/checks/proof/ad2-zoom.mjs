// Art director r2: 2x crops of each surface of the table, at rest and through a turn.
//   node scripts/checks/proof/ad2-zoom.mjs [theme] [group ...]   groups: rest turn their slip bag scenes
import { launch, open, faces, card, shot, park, tryDo, boxes } from './ad2-lib.mjs';

const theme = process.argv[2] ?? 'paper';
const want = process.argv.slice(3);
const on = (g) => !want.length || want.includes(g);
const browser = await launch();
const fresh = async () => (await open(browser, { w: 1280, h: 1300, theme, touch: false, dpr: 2 })).page;
const Z = (page, name, clip) => shot(page, `zoom-${theme}-${name}.png`, { x: clip[0], y: clip[1], width: clip[2], height: clip[3] });
const HAND = [0, 750, 800, 272];
const SIDE = [0, 1010, 800, 172];
const RANK = [0, 1172, 800, 128];
const STAGE = [296, 352, 510, 360];
const UNDER = [0, 396, 304, 316];
const DECK = [0, 352, 806, 392];

if (on('rest')) {
  const page = await fresh();
  await Z(page, 'rest-deck', DECK);
  await Z(page, 'rest-hand', HAND);
  await Z(page, 'rest-side', SIDE);
  await Z(page, 'rest-rank', RANK);
  await Z(page, 'rest-under', UNDER);
  await Z(page, 'rest-mast', [0, 0, 806, 356]);
  await Z(page, 'rest-rail-top', [800, 0, 480, 540]);
  await card(page, '+1 Rapier').hover();
  await page.waitForTimeout(500);
  await Z(page, 'lift-rapier', [0, 640, 520, 400]);
  await card(page, 'Mind Sliver').hover();
  await page.waitForTimeout(500);
  await Z(page, 'lift-sliver', [300, 640, 500, 400]);
  await card(page, 'Second Wind').hover().catch(() => {});
  await page.waitForTimeout(500);
  await Z(page, 'lift-secondwind', [0, 900, 420, 290]);
  await card(page, 'Shield').hover().catch(() => {});
  await page.waitForTimeout(500);
  await Z(page, 'lift-shield', [380, 900, 420, 290]);
  await card(page, 'Bless').hover().catch(() => {});
  await page.waitForTimeout(500);
  await Z(page, 'lift-bless', [0, 1040, 420, 260]);
  console.log('rest', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await page.context().close();
}

if (on('turn')) {
  const page = await fresh();
  await page.locator(".fact[data-state-id='hidden']").first().click();
  await page.waitForTimeout(450);
  await park(page);
  await Z(page, 'hidden-deck', DECK);
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1700);
  await park(page);
  await Z(page, 'roll-stage', STAGE);
  await Z(page, 'roll-under', UNDER);
  await Z(page, 'roll-hand', HAND);
  await Z(page, 'roll-disc', [0, 0, 372, 372]);
  await faces(page, [[16, 20]]);
  await page.locator('.offer[data-boost="lucky"]').click();
  await page.waitForTimeout(1200);
  await park(page);
  await Z(page, 'lucky-stage', STAGE);
  await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
  await page.locator('[data-judge="hit"]').click();
  await page.waitForTimeout(1800);
  await park(page);
  await Z(page, 'damage-stage', STAGE);
  await Z(page, 'damage-disc', [0, 0, 372, 372]);
  await card(page, 'Cunning Action').click();
  await page.waitForTimeout(700);
  await park(page);
  await Z(page, 'cunning-ask-stage', STAGE);
  await Z(page, 'cunning-ask-deck', DECK);
  console.log('turn', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await page.context().close();
}

if (on('their')) {
  const page = await fresh();
  await page.locator('.endturn').click();
  await page.waitForTimeout(800);
  await park(page);
  await Z(page, 'their-deck', DECK);
  await page.locator('[data-hotkey="d"]').first().fill('23');
  await page.locator('[data-incoming-damage]').first().fill('18');
  await page.waitForTimeout(500);
  await park(page);
  await Z(page, 'incoming-stage', STAGE);
  await Z(page, 'incoming-side', SIDE);
  await page.locator('.answer__go').first().click();
  await page.waitForTimeout(1100);
  await park(page);
  await Z(page, 'shield-stage', STAGE);
  await Z(page, 'shield-disc', [0, 0, 372, 372]);
  console.log('their', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await page.context().close();
}

if (on('slip')) {
  const page = await fresh();
  await tryDo('cloak slip', async () => {
    await page.locator('.ac__cloak').first().click();
    await page.waitForTimeout(700);
    const b = await boxes(page, ['.slip']);
    console.log('slip box', JSON.stringify(b));
    await shot(page, `slip-${theme}-cloak-whole.png`);
    const s = b['.slip'];
    if (s) await Z(page, 'slip-cloak', [Math.max(0, s.x - 16), Math.max(0, s.y - 16), Math.min(1280 - Math.max(0, s.x - 16), s.w + 32), Math.min(1300 - Math.max(0, s.y - 16), s.h + 32)]);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });
  await tryDo('lucky slip', async () => {
    await page.locator('.boons button', { hasText: /lucky/i }).first().click();
    await page.waitForTimeout(700);
    const b = await boxes(page, ['.slip']);
    await shot(page, `slip-${theme}-lucky-whole.png`);
    const s = b['.slip'];
    if (s) await Z(page, 'slip-lucky', [Math.max(0, s.x - 16), Math.max(0, s.y - 16), Math.min(1280 - Math.max(0, s.x - 16), s.w + 32), Math.min(1300 - Math.max(0, s.y - 16), s.h + 32)]);
    else console.log('no slip for lucky; stage says', await page.evaluate(() => document.querySelector('.ev')?.textContent.replace(/\s+/g, ' ').slice(0, 200)));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });
  await tryDo('hand slot slip', async () => {
    await page.locator('.hslot').first().click();
    await page.waitForTimeout(700);
    const b = await boxes(page, ['.slip']);
    await shot(page, `slip-${theme}-mainhand-whole.png`);
    const s = b['.slip'];
    if (s) await Z(page, 'slip-mainhand', [Math.max(0, s.x - 16), Math.max(0, s.y - 16), Math.min(1280 - Math.max(0, s.x - 16), s.w + 32), Math.min(1300 - Math.max(0, s.y - 16), s.h + 32)]);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });
  await tryDo('target slip', async () => {
    await page.locator('.tgt__head').first().click();
    await page.waitForTimeout(700);
    await shot(page, `slip-${theme}-target-whole.png`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });
  console.log('slip', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await page.context().close();
}

if (on('bag')) {
  const page = await fresh();
  await tryDo('bag', async () => {
    await page.locator('.pile').first().click();
    await page.waitForTimeout(700);
    await park(page);
    await shot(page, `bag-${theme}-open-whole.png`);
    await Z(page, 'bag-open-hand', [0, 750, 800, 550]);
    await faces(page, [[12, 20]]);
    await card(page, 'Longbow').click();
    await page.waitForTimeout(900);
    await park(page);
    await Z(page, 'bag-longbow-blocked-stage', STAGE);
    await shot(page, `bag-${theme}-longbow-blocked-whole.png`);
  });
  console.log('bag', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await page.context().close();
}

if (on('scenes')) {
  const page = await fresh();
  await tryDo('explore', async () => {
    await page.locator('.tabs .tab', { hasText: /explore/i }).first().click();
    await page.waitForTimeout(800);
    await park(page);
    await shot(page, `scene-${theme}-explore-whole.png`);
  });
  await tryDo('social', async () => {
    await page.locator('.tabs .tab', { hasText: /social/i }).first().click();
    await page.waitForTimeout(800);
    await park(page);
    await shot(page, `scene-${theme}-social-whole.png`);
  });
  console.log('scenes', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await page.context().close();
}
await browser.close();
