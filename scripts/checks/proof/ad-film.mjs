// Art director: frame strips of the table in motion (what was on screen every 40 ms after a press).
// Opened from disk, headless. Usage: node scripts/checks/proof/ad-film.mjs <scene> [theme]
// Scenes: play, lucky, hit, crit, turn, lift, refuse, incoming, slip
import { launch, open, faces, card, film, sheet, stage, box } from './ad-lib.mjs';

const scene = process.argv[2] ?? 'play';
const theme = process.argv[3] ?? 'paper';
const tag = theme === 'paper' ? '' : `-${theme}`;
const browser = await launch();
const { page } = await open(browser, { w: 1280, h: 1300, theme });
const S = (reel, name, o) => sheet(browser, reel, `film-${name}${tag}.png`, { vw: 1280, vh: 1300, ...o });
const info = (label, reel) => console.log(label, `frames ${reel.frames.length}`, `first ${reel.frames[0]?.at} last ${reel.frames.at(-1)?.at}`, 'gaps', gaps(reel));
const gaps = (reel) => {
  const after = reel.frames.filter((f) => f.at >= 0 && f.at <= 700).map((f) => f.at);
  const d = after.slice(1).map((v, i) => v - after[i]);
  return d.length ? `n=${after.length} median ${d.slice().sort((a, b) => a - b)[Math.floor(d.length / 2)]} max ${Math.max(...d)}` : 'none';
};
const hidden = async () => {
  await page.locator('.sit .fact', { hasText: 'Hidden' }).first().click();
  await page.waitForTimeout(300);
};
const STAGE = { x: 306, y: 352, w: 492, h: 306 };
const LEFT = { x: 0, y: 340, w: 805, h: 640 };
const DISC = { x: 0, y: 0, w: 370, h: 370 };

if (scene === 'play' || scene === 'lucky' || scene === 'hit') {
  await hidden();
  await card(page, '+1 Rapier').hover();
  await page.waitForTimeout(400);
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  const reel = await film(page, () => card(page, '+1 Rapier').click(), { ms: 1500 });
  if (scene === 'play') {
    info('play', reel);
    await S(reel, 'play-a-flight', { clip: LEFT, every: 40, count: 12, cols: 3, cellW: 520, title: 'card played: flight to the stage (left column)' });
    await S(reel, 'play-b-dice', { clip: STAGE, every: 40, count: 30, cols: 5, cellW: 316, start: 160, title: 'card played: dice and sum on the stage' });
    await S(reel, 'play-c-disc', { clip: DISC, every: 80, count: 16, cols: 8, cellW: 196, start: 0, title: 'card played: the disc' });
    await S(reel, 'play-d-token', { clip: { x: 0, y: 756, w: 470, h: 64 }, every: 40, count: 14, cols: 2, cellW: 470, start: 0, title: 'card played: the action token is spent' });
    await S(reel, 'play-e-hand', { clip: { x: 0, y: 800, w: 805, h: 500 }, every: 80, count: 8, cols: 2, cellW: 790, start: 0, title: 'card played: the hand dims' });
  }
  if (scene === 'lucky' || scene === 'hit') {
    if (scene === 'lucky') {
      await faces(page, [[16, 20]]);
      const r2 = await film(page, () => page.locator('.offer[data-boost="lucky"]').click(), { ms: 1300 });
      info('lucky', r2);
      await S(r2, 'lucky-a-stage', { clip: STAGE, every: 40, count: 25, cols: 5, cellW: 316, start: 0, title: 'Lucky spent: the stage' });
      await S(r2, 'lucky-b-pools', { clip: { x: 0, y: 712, w: 500, h: 50 }, every: 40, count: 16, cols: 2, cellW: 500, start: 0, title: 'Lucky spent: the pool token' });
      await S(r2, 'lucky-c-disc', { clip: DISC, every: 80, count: 12, cols: 6, cellW: 260, start: 0, title: 'Lucky spent: the disc' });
    } else {
      await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
      const r3 = await film(page, () => page.locator('.go[data-judge="hit"]').click(), { ms: 1700 });
      info('hit', r3);
      await S(r3, 'hit-a-left', { clip: { x: 0, y: 0, w: 805, h: 700 }, every: 80, count: 16, cols: 4, cellW: 392, start: 0, title: 'Hit pressed: damage (whole upper left)' });
      await S(r3, 'hit-b-stage', { clip: STAGE, every: 40, count: 30, cols: 5, cellW: 316, start: 0, title: 'Hit pressed: damage dice on the stage' });
    }
  }
}

if (scene === 'key') {
  // the same card by its key, the pointer parked: nothing covers the token or the pools
  await hidden();
  await page.mouse.move(700, 6);
  await page.waitForTimeout(300);
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  const reel = await film(page, () => page.keyboard.press('q'), { ms: 1500 });
  info('key', reel);
  await S(reel, 'key-a-token', { clip: { x: 0, y: 706, w: 520, h: 110 }, every: 40, count: 16, cols: 2, cellW: 520, start: 0, title: 'Q pressed: pools row and the action token' });
  await S(reel, 'key-b-left', { clip: LEFT, every: 40, count: 12, cols: 3, cellW: 520, start: 0, title: 'Q pressed: flight (left column)' });
  // event timing: how long the press takes to reach the screen
}

if (scene === 'drag') {
  const b = await card(page, '+1 Rapier').boundingBox();
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const to = { x: 520, y: 500 };
  await page.mouse.move(from.x, from.y);
  await page.waitForTimeout(350);
  await faces(page, [[12, 20]]);
  const reel = await film(
    page,
    async () => {
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) {
        await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(120);
      await page.mouse.up();
    },
    { ms: 1300 },
  );
  info('drag', reel);
  await S(reel, 'drag', { clip: LEFT, every: 60, count: 15, cols: 3, cellW: 520, start: 0, title: 'card dragged from the hand to the stage' });
  const up = await page.evaluate(() => window.__upAt ?? null);
  await S(reel, 'drag-drop', { clip: { x: 0, y: 340, w: 805, h: 420 }, every: 40, count: 12, cols: 3, cellW: 520, start: 900, title: 'card let go over the stage (from +900 ms)' });
  console.log('up at', up);
}

if (scene === 'crit') {
  await hidden();
  await faces(page, [[20, 20], [4, 20], [9, 20]]);
  const r = await film(page, () => card(page, '+1 Rapier').click(), { ms: 1900 });
  info('crit roll', r);
  console.log('after crit roll', JSON.stringify(await stage(page)));
  await S(r, 'crit-a-roll', { clip: { x: 0, y: 0, w: 805, h: 700 }, every: 80, count: 20, cols: 4, cellW: 392, start: 160, title: 'natural 20 lands (whole upper left)' });
  await page.screenshot({ path: (await import('./ad-lib.mjs')).P(`crit-roll-still${tag}.png`) });
  await faces(page, [[6, 8], [7, 8], [3, 6], [5, 6], [2, 6], [6, 6], [4, 6], [1, 6]]);
  const go = page.locator('.go[data-judge="hit"], .ev__next .go').first();
  const r2 = await film(page, () => go.click(), { ms: 2200 });
  info('crit damage', r2);
  console.log('after crit damage', JSON.stringify(await stage(page)));
  await S(r2, 'crit-b-damage', { clip: { x: 0, y: 0, w: 805, h: 700 }, every: 80, count: 24, cols: 4, cellW: 392, start: 0, title: 'critical damage lands (whole upper left)' });
  await S(r2, 'crit-c-full', { clip: { x: 0, y: 0, w: 1280, h: 1300 }, every: 120, count: 12, cols: 4, cellW: 392, start: 240, title: 'critical damage (whole screen)' });
  await page.screenshot({ path: (await import('./ad-lib.mjs')).P(`crit-damage-still${tag}.png`) });
}

if (scene === 'turn') {
  await faces(page, [[12, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1300);
  const r = await film(page, () => page.locator('.endturn').click(), { ms: 1200 });
  info('end turn', r);
  await S(r, 'turn-a-end', { clip: { x: 0, y: 340, w: 805, h: 480 }, every: 80, count: 10, cols: 2, cellW: 790, start: 0, title: 'End turn pressed' });
  const r2 = await film(page, () => page.locator('.endturn').click(), { ms: 1400 });
  info('start turn', r2);
  await S(r2, 'turn-b-start', { clip: { x: 0, y: 700, w: 805, h: 600 }, every: 80, count: 12, cols: 2, cellW: 790, start: 0, title: 'Start your turn pressed: tokens and hand' });
}

if (scene === 'lift') {
  const b = await card(page, '+1 Rapier').boundingBox();
  await page.mouse.move(b.x + 260, b.y - 60);
  await page.waitForTimeout(300);
  const r = await film(page, () => page.mouse.move(b.x + b.width / 2, b.y + b.height / 2), { ms: 700 });
  info('lift', r);
  await S(r, 'lift', { clip: { x: 0, y: 640, w: 420, h: 330 }, every: 40, count: 12, cols: 4, cellW: 392, start: -40, title: 'pointer enters the +1 Rapier card' });
}

if (scene === 'refuse') {
  const r = await film(page, () => card(page, 'Longbow').click(), { ms: 1000 });
  info('refuse', r);
  await S(r, 'refuse', { clip: { x: 0, y: 340, w: 805, h: 640 }, every: 60, count: 12, cols: 3, cellW: 520, start: 0, title: 'Longbow (in the Bag of Holding) pressed' });
  await page.screenshot({ path: (await import('./ad-lib.mjs')).P(`refuse-still${tag}.png`) });
}

if (scene === 'incoming') {
  await page.locator('.endturn').click();
  await page.waitForTimeout(700);
  await page.locator('[data-hotkey="d"]').click();
  const r = await film(page, () => page.keyboard.type('23', { delay: 120 }), { ms: 1100 });
  info('incoming', r);
  await S(r, 'incoming-a-type', { clip: { x: 0, y: 340, w: 805, h: 330 }, every: 80, count: 12, cols: 2, cellW: 790, start: 0, title: 'their attack roll typed: 23' });
  await page.locator('[data-incoming-damage]').fill('18');
  await page.waitForTimeout(400);
  const r2 = await film(page, () => page.locator('.answer', { hasText: 'Shield' }).locator('.answer__go').first().click(), { ms: 1300 });
  info('shield', r2);
  await S(r2, 'incoming-b-shield', { clip: { x: 0, y: 0, w: 805, h: 700 }, every: 80, count: 12, cols: 3, cellW: 520, start: 0, title: 'Shield answers the attack' });
}

if (scene === 'slip') {
  const tile = page.locator('.gear button, .gear [role="button"], .gtile', { hasText: /Cloak of Displacement/i }).first();
  console.log('gear tile box', JSON.stringify(await tile.boundingBox().catch(() => null)));
  const r = await film(page, () => tile.click(), { ms: 900 });
  info('slip', r);
  await S(r, 'slip', { clip: { x: 640, y: 180, w: 640, h: 560 }, every: 40, count: 12, cols: 3, cellW: 520, start: 0, title: 'Cloak of Displacement pressed: the slip' });
  await page.screenshot({ path: (await import('./ad-lib.mjs')).P(`slip-cloak-still${tag}.png`) });
}

console.log(page.errs.length ? 'ERRORS ' + [...new Set(page.errs)].slice(0, 6).join(' | ') : 'no console errors');
await browser.close();
