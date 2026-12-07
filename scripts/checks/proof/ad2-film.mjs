// Art director r2: frame strips of the table in motion (what was on screen every 40 ms after a press).
// Opened from disk, headless. Usage: node scripts/checks/proof/ad2-film.mjs <scene> [theme]
// Scenes: play lucky hit crit turn lift hidden cunning incoming slip miss
import { launch, open, faces, card, film, sheet, stage, shot, tryDo } from './ad2-lib.mjs';

const scene = process.argv[2] ?? 'play';
const theme = process.argv[3] ?? 'paper';
const tag = theme === 'paper' ? '' : `-${theme}`;
const browser = await launch();
const { page } = await open(browser, { w: 1280, h: 1300, theme, touch: false });
const S = (reel, name, o) => sheet(browser, reel, `film-${name}${tag}.png`, { vw: 1280, vh: 1300, ...o });
const gaps = (reel) => {
  const after = reel.frames.filter((f) => f.at >= 0 && f.at <= 900).map((f) => f.at);
  const d = after.slice(1).map((v, i) => v - after[i]);
  return d.length ? `n=${after.length} median ${d.slice().sort((a, b) => a - b)[Math.floor(d.length / 2)]} max ${Math.max(...d)}` : 'none';
};
const info = (label, reel) => console.log(label, `frames ${reel.frames.length}`, `first ${reel.frames[0]?.at} last ${reel.frames.at(-1)?.at}`, 'gaps', gaps(reel));
const hidden = async () => {
  await page.locator(".fact[data-state-id='hidden']").first().click();
  await page.waitForTimeout(400);
};
const STAGE = { x: 296, y: 352, w: 510, h: 360 };
const LEFT = { x: 0, y: 340, w: 806, h: 700 };
const DISC = { x: 0, y: 0, w: 372, h: 372 };
const TOKEN = { x: 0, y: 752, w: 500, h: 60 };
const POOLS = { x: 0, y: 480, w: 304, h: 90 };
const UPPER = { x: 0, y: 0, w: 806, h: 720 };

if (scene === 'play' || scene === 'lucky' || scene === 'hit' || scene === 'miss') {
  await hidden();
  await card(page, '+1 Rapier').hover();
  await page.waitForTimeout(400);
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  const reel = await film(page, () => card(page, '+1 Rapier').click(), { ms: 1900 });
  if (scene === 'play') {
    info('play', reel);
    await S(reel, 'play-a-flight', { clip: LEFT, every: 40, count: 15, cols: 5, cellW: 400, title: 'card pressed: flight to the stage (left column)' });
    await S(reel, 'play-b-dice', { clip: STAGE, every: 40, count: 40, cols: 8, cellW: 250, start: 120, title: 'card pressed: dice and sum on the stage' });
    await S(reel, 'play-c-disc', { clip: DISC, every: 80, count: 20, cols: 10, cellW: 180, start: 0, title: 'card pressed: the disc' });
    await S(reel, 'play-d-token', { clip: TOKEN, every: 40, count: 16, cols: 2, cellW: 500, start: 0, title: 'card pressed: the action token is spent' });
    await S(reel, 'play-e-hand', { clip: { x: 0, y: 750, w: 806, h: 550 }, every: 80, count: 8, cols: 4, cellW: 500, start: 0, title: 'card pressed: the hand after it leaves' });
  }
  if (scene === 'lucky') {
    await faces(page, [[16, 20]]);
    const r2 = await film(page, () => page.locator('.offer[data-boost="lucky"]').click(), { ms: 1500 });
    info('lucky', r2);
    await S(r2, 'lucky-a-stage', { clip: STAGE, every: 40, count: 32, cols: 8, cellW: 250, start: 0, title: 'Lucky pressed on the stage' });
    await S(r2, 'lucky-b-pools', { clip: POOLS, every: 40, count: 20, cols: 5, cellW: 304, start: 0, title: 'Lucky pressed: the pool token' });
    await S(r2, 'lucky-c-disc', { clip: DISC, every: 80, count: 12, cols: 6, cellW: 260, start: 0, title: 'Lucky pressed: the disc' });
  }
  if (scene === 'hit') {
    await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
    const r3 = await film(page, () => page.locator('[data-judge="hit"]').click(), { ms: 2000 });
    info('hit', r3);
    await S(r3, 'hit-a-upper', { clip: UPPER, every: 80, count: 20, cols: 5, cellW: 400, start: 0, title: 'Hit pressed: damage (disc and stage)' });
    await S(r3, 'hit-b-stage', { clip: STAGE, every: 40, count: 40, cols: 8, cellW: 250, start: 0, title: 'Hit pressed: damage dice on the stage' });
  }
  if (scene === 'miss') {
    const r3 = await film(page, () => page.locator('[data-judge="miss"]').click(), { ms: 1400 });
    info('miss', r3);
    await S(r3, 'miss-a-upper', { clip: UPPER, every: 80, count: 15, cols: 5, cellW: 400, start: 0, title: 'Miss pressed (disc and stage)' });
    await shot(page, `miss-still${tag}.png`);
  }
}

if (scene === 'hitbtn') {
  await faces(page, [[12, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1900);
  const b = await page.locator('[data-judge="hit"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(400);
  await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
  const r = await film(page, () => page.mouse.down().then(() => page.mouse.up()), { ms: 700 });
  info('hit button', r);
  await S(r, 'hitbtn', { clip: { x: Math.round(b.x) - 20, y: Math.round(b.y) - 60, w: 400, h: 130 }, every: 20, count: 16, cols: 4, cellW: 400, start: -20, title: 'the Hit button under the press (every 20 ms)' });
  await S(r, 'hitbtn-target', { clip: { x: 670, y: 352, w: 136, h: 250 }, every: 40, count: 16, cols: 8, cellW: 200, start: 0, title: 'Hit pressed: the target plate' });
}

if (scene === 'crit') {
  await hidden();
  await faces(page, [[20, 20], [4, 20], [9, 20]]);
  const r = await film(page, () => card(page, '+1 Rapier').click(), { ms: 2300 });
  info('crit roll', r);
  console.log('after crit roll', JSON.stringify(await stage(page)));
  await S(r, 'crit-a-roll', { clip: UPPER, every: 80, count: 25, cols: 5, cellW: 400, start: 120, title: 'natural 20 lands (disc and stage)' });
  await S(r, 'crit-a2-full', { clip: { x: 0, y: 0, w: 1280, h: 1300 }, every: 120, count: 12, cols: 4, cellW: 400, start: 360, title: 'natural 20 lands (whole screen)' });
  await shot(page, `crit-roll-still${tag}.png`);
  await faces(page, [[6, 8], [7, 8], [3, 6], [5, 6], [2, 6], [6, 6], [4, 6], [1, 6]]);
  const go = page.locator('[data-judge="hit"], .ev__next .go').first();
  const r2 = await film(page, () => go.click(), { ms: 2600 });
  info('crit damage', r2);
  console.log('after crit damage', JSON.stringify(await stage(page)));
  await S(r2, 'crit-b-damage', { clip: UPPER, every: 80, count: 30, cols: 5, cellW: 400, start: 0, title: 'critical damage lands (disc and stage)' });
  await S(r2, 'crit-c-full', { clip: { x: 0, y: 0, w: 1280, h: 1300 }, every: 120, count: 12, cols: 4, cellW: 400, start: 240, title: 'critical damage (whole screen)' });
  await shot(page, `crit-damage-still${tag}.png`);
}

if (scene === 'turn') {
  await faces(page, [[12, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1500);
  const r = await film(page, () => page.locator('.endturn').click(), { ms: 1400 });
  info('end turn', r);
  await S(r, 'turn-a-end', { clip: { x: 0, y: 0, w: 806, h: 1300 }, every: 80, count: 12, cols: 6, cellW: 330, start: 0, title: 'End turn pressed (left column)' });
  const r2 = await film(page, () => page.locator('.endturn').click(), { ms: 1600 });
  info('start turn', r2);
  await S(r2, 'turn-b-start', { clip: { x: 0, y: 740, w: 806, h: 560 }, every: 80, count: 16, cols: 4, cellW: 500, start: 0, title: 'Start your turn pressed: tokens and hand come back' });
  await S(r2, 'turn-c-start-upper', { clip: UPPER, every: 80, count: 10, cols: 5, cellW: 400, start: 0, title: 'Start your turn pressed: disc and stage' });
}

if (scene === 'lift') {
  const b = await card(page, '+1 Rapier').boundingBox();
  await page.mouse.move(b.x + 260, b.y - 80);
  await page.waitForTimeout(300);
  const r = await film(page, () => page.mouse.move(b.x + b.width / 2, b.y + b.height / 2), { ms: 800 });
  info('lift', r);
  await S(r, 'lift', { clip: { x: 0, y: 660, w: 520, h: 380 }, every: 40, count: 15, cols: 5, cellW: 400, start: -40, title: 'pointer enters the +1 Rapier card' });
  const r2 = await film(page, () => page.mouse.move(b.x + b.width / 2 + 150, b.y + b.height / 2), { ms: 700 });
  await S(r2, 'lift-b-next', { clip: { x: 0, y: 660, w: 520, h: 380 }, every: 40, count: 15, cols: 5, cellW: 400, start: -40, title: 'pointer moves from +1 Rapier to Booming Blade' });
}

if (scene === 'hidden') {
  const r = await film(page, () => page.locator(".fact[data-state-id='hidden']").first().click(), { ms: 1200 });
  info('hidden', r);
  await S(r, 'hidden-on', { clip: { x: 0, y: 0, w: 806, h: 1040 }, every: 80, count: 12, cols: 6, cellW: 330, start: 0, title: 'Hidden pressed (left column)' });
}

if (scene === 'cunning') {
  await faces(page, [[15, 20]]);
  await card(page, 'Cunning Action').hover();
  await page.waitForTimeout(450);
  const hide = page.locator('.slot[data-note-on] .tcard__tab', { hasText: /hide/i }).first();
  const r = await film(page, () => hide.click(), { ms: 2000 });
  info('cunning hide', r);
  await S(r, 'cunning-a-left', { clip: { x: 0, y: 340, w: 806, h: 860 }, every: 80, count: 15, cols: 5, cellW: 400, start: 0, title: 'Hide pressed on the lifted Cunning Action card' });
  await S(r, 'cunning-b-token', { clip: { x: 0, y: 1010, w: 400, h: 60 }, every: 40, count: 16, cols: 2, cellW: 400, start: 0, title: 'Hide pressed: the bonus action token' });
}

if (scene === 'incoming') {
  await page.locator('.endturn').click();
  await page.waitForTimeout(800);
  await page.locator('[data-hotkey="d"]').first().click();
  const r = await film(page, () => page.keyboard.type('23', { delay: 140 }), { ms: 1200 });
  info('incoming', r);
  await S(r, 'incoming-a-type', { clip: { x: 0, y: 340, w: 806, h: 860 }, every: 80, count: 15, cols: 5, cellW: 400, start: 0, title: 'their attack roll typed: 23' });
  await page.locator('[data-incoming-damage]').first().fill('18');
  await page.waitForTimeout(400);
  const r2 = await film(page, () => page.locator('.answer__go').first().click(), { ms: 1600 });
  info('shield', r2);
  await S(r2, 'incoming-b-shield', { clip: UPPER, every: 80, count: 20, cols: 5, cellW: 400, start: 0, title: 'Shield answers the attack (disc and stage)' });
  await S(r2, 'incoming-c-token', { clip: { x: 380, y: 1010, w: 420, h: 170 }, every: 80, count: 10, cols: 5, cellW: 400, start: 0, title: 'Shield answers: the reaction token and cards' });
}

if (scene === 'take') {
  await page.locator('.endturn').click();
  await page.waitForTimeout(800);
  await page.locator('[data-hotkey="d"]').first().fill('23');
  await page.locator('[data-incoming-damage]').first().fill('18');
  await page.waitForTimeout(400);
  const r2 = await film(page, () => page.locator('.go--take').first().click(), { ms: 1800 });
  info('take', r2);
  await S(r2, 'take-a-upper', { clip: UPPER, every: 80, count: 20, cols: 5, cellW: 400, start: 0, title: 'Take 18 pressed (mast, disc and stage)' });
  await shot(page, `take-still${tag}.png`);
}

if (scene === 'slip') {
  await tryDo('slip', async () => {
    const r = await film(page, () => page.locator('.ac__cloak').first().click(), { ms: 1000 });
    info('slip', r);
    await S(r, 'slip', { clip: { x: 800, y: 180, w: 480, h: 960 }, every: 40, count: 12, cols: 6, cellW: 300, start: 0, title: 'Cloak of Displacement pressed: the slip opens' });
  });
}

console.log(page.errs.length ? 'ERRORS ' + [...new Set(page.errs)].slice(0, 6).join(' | ') : 'no console errors');
await browser.close();
