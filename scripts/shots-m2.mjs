// Headless screenshots of the play screen at 1280 x 1300 (the Milestone 2 frames). No window is shown.
// The Milestone 3 layout frames are in scripts/shots.mjs; `node scripts/shots.mjs --m2` runs this file.
//   node scripts/shots-m2.mjs                    builds, serves dist/, writes docs/design/shots/m2/*.png at full size
//   node scripts/shots-m2.mjs --scale=0.6        review frames at device scale 0.6 into docs/design/shots/m2/review/
//   node scripts/shots-m2.mjs --only=01,03       only the frames whose names start with these
//   node scripts/shots-m2.mjs --no-build         reuse the last build
// It also asserts the layout law: attack rows, abilities and pools keep their boxes across states.
import { chromium } from 'playwright';
import { preview, build } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (process.argv.find((a) => a.startsWith(k)) ?? '').slice(k.length);
const scale = Number(arg('--scale=') || 1);
const out = path.join(root, 'docs', 'design', 'shots', 'm2', ...(scale < 1 ? ['review'] : []));
mkdirSync(out, { recursive: true });
const only = arg('--only=').split(',').filter(Boolean);
// --crop=x,y,w,h cuts every frame to that box (for looking closely); the file gets a -crop suffix
const crop = arg('--crop=') ? arg('--crop=').split(',').map(Number) : null;
const cropBox = crop ? { x: crop[0], y: crop[1], width: crop[2], height: crop[3] } : null;
const want = (name) => only.length === 0 || only.some((o) => name.startsWith(o));

if (!process.argv.includes('--no-build')) await build({ root, logLevel: 'error' });
const server = await preview({ root, logLevel: 'error', preview: { port: 5199, strictPort: false, open: false } });
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({ headless: true });
const errors = [];
const boxes = {};

async function open({ theme = 'paper', hash = '', dsf = scale } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 }, deviceScaleFactor: dsf, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url + hash, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme === 'dark') await page.getByRole('button', { name: /Dark theme/ }).click();
  await page.waitForTimeout(250);
  return { ctx, page };
}
/** Type that is cut off, and regions whose content runs past their box. Printed with --audit. */
const audit = (page) =>
  page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.sheet *')) {
      const cs = getComputedStyle(el);
      if (cs.overflow === 'visible' && cs.textOverflow !== 'ellipsis') continue;
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) out.push((el.className || el.tagName) + ' [' + el.scrollWidth + 'x' + el.scrollHeight + ' in ' + el.clientWidth + 'x' + el.clientHeight + '] ' + (el.textContent || '').slice(0, 50));
    }
    const reg = ['.ref', '.defend', '.bonus', '.pools', '.foot', '.rail', '.swap', '.strip', '.name', '.hp', '.ac', '.turn', '.tools', '.move', '.neck'].map((sel) => {
      const el = document.querySelector(sel);
      if (!el) return sel + ' missing';
      const r = el.getBoundingClientRect();
      let bottom = r.bottom;
      let right = r.right;
      const over = [];
      for (const c of el.querySelectorAll('*')) {
        const cb = c.getBoundingClientRect();
        if (cb.width && cb.height) {
          bottom = Math.max(bottom, cb.bottom);
          right = Math.max(right, cb.right);
          if (cb.right > r.right + 1.5 && over.length < 4) over.push((c.className || c.tagName) + ':' + (c.textContent || '').slice(0, 24));
        }
      }
      return sel + ' box ' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' content to x' + Math.round(right) + ' y' + Math.round(bottom) + (over.length ? ' OVER ' + over.join(' | ') : '');
    });
    const secs = [...document.querySelectorAll('.ref__sec')].map((el) => Math.round(el.getBoundingClientRect().height));
    return { clipped: out, reg, secs, doc: document.querySelector('.app').scrollHeight };
  });
/** The boxes the layout law is about. */
const measure = (page) =>
  page.evaluate(() => {
    // measured from the sheet's own corner, so a jolt of the whole sheet (taking damage) is not a layout change
    const o = document.querySelector('.sheet').getBoundingClientRect();
    const r = (sel) => [...document.querySelectorAll(sel)].map((el) => {
      const b = el.getBoundingClientRect();
      return [b.x - o.x, b.y - o.y, b.width, b.height].map((v) => Math.round(v * 2) / 2).join(',');
    });
    return { atk: r('.atk'), hit: r('.atk .hit'), abil: r('.abil'), pool: r('.pool'), react: r('.react'), rr: r('.skills .rr') };
  });
async function shot(name, opts, steps, { settle = 600, clip, keep } = {}) {
  if (!want(name)) return;
  const { ctx, page } = await open(opts);
  try {
    const taken = steps ? await steps(page) : false;
    if (!taken) {
      await page.waitForTimeout(settle);
      await page.screenshot({ path: path.join(out, `${name}${cropBox ? '-crop' : ''}.png`), ...(cropBox ? { clip: cropBox } : clip ? { clip } : {}) });
    }
    if (keep) boxes[name] = await measure(page);
    if (process.argv.includes('--audit')) console.log(name, JSON.stringify(await audit(page), null, 1));
    console.log('shot', name);
  } catch (e) {
    errors.push(`${name}: ${e.message.split('\n')[0]}`);
  }
  await ctx.close();
}
const hit = (p, name = 'Booming Blade') => p.getByRole('button', { name: new RegExp(`^Roll to hit with ${name}`) });
const sw = (p, name) => p.locator('.sw', { hasText: name }).first();
const park = (p) => p.mouse.move(1010, 1290);

await shot('01-rest', {}, null, { keep: true });

await shot('02-armed', {}, async (p) => {
  await sw(p, 'Hidden').click();
  await sw(p, 'Grants advantage').click();
  await park(p);
}, { keep: true });

// a critical hit, caught mid-impact: real rolls, repeated until a natural 20 comes up
await shot('03-impact', {}, async (p) => {
  await sw(p, 'Grants advantage').click();
  let hitShot = false;
  for (let i = 0; i < 300; i++) {
    await hit(p).click();
    await p.waitForTimeout(580);
    if (await p.locator('.sun[data-crit="true"]').count()) {
      // mid-sequence: the dice have landed and the crit sequence is about a quarter of a second in
      await p.screenshot({ path: path.join(out, '03-impact.png') });
      await p.waitForTimeout(1400);
      await p.keyboard.press('Enter');
      await p.waitForTimeout(560);
      await p.screenshot({ path: path.join(out, '03b-impact-damage.png') });
      await p.waitForTimeout(1500);
      await p.screenshot({ path: path.join(out, '03c-impact-settled.png') });
      return true;
    }
    if (!hitShot) {
      // an ordinary hit: its damage roll, caught as the cut lands
      await p.keyboard.press('Enter');
      await p.waitForTimeout(330);
      await p.screenshot({ path: path.join(out, '03d-hit.png') });
      hitShot = true;
      await p.waitForTimeout(600);
    }
  }
  throw new Error('no natural 20 in 300 rolls');
});

await shot('04-hurt', {}, async (p) => {
  await p.locator('.conc__btn').click();
  await p.getByRole('menuitemradio', { name: 'Bless' }).click();
  await p.keyboard.press('h');
  await p.keyboard.type('30');
  await p.keyboard.press('Enter');
  // mid-sequence: the damage arriving
  await p.waitForTimeout(90);
  await p.screenshot({ path: path.join(out, '04b-hurt-impact.png') });
  await park(p);
}, { keep: true });

await shot('05-defend', {}, async (p) => {
  await p.keyboard.press('d');
  await p.keyboard.type('23');
  await p.keyboard.press('Tab');
  await p.keyboard.type('14');
  await p.getByRole('button', { name: /^Shield from ring/ }).hover();
}, { keep: true });

// controls close-up at twice the size: switches at rest, hovered and armed, a to-hit plate under the pointer
await shot('06-controls', { dsf: scale < 1 ? 1 : 2 }, async (p) => {
  await sw(p, 'Dodging').click();
  await sw(p, 'Ally within 5 ft').click();
  await p.waitForTimeout(500);
  await sw(p, 'Poisoned').click();
  // mid-sequence: a condition landing
  await p.waitForTimeout(170);
  await p.screenshot({ path: path.join(out, '06b-condition-on.png'), clip: { x: 0, y: 700, width: 810, height: 480 } });
  // the stamp has gone: three switches on, one under the pointer
  await p.waitForTimeout(1100);
  await sw(p, 'Squeezing').hover();
}, { clip: { x: 0, y: 700, width: 810, height: 480 }, settle: 110 });

await shot('07-marks', { hash: '#marks' });

await shot('08-tooltip', {}, async (p) => {
  await p.locator('.pools .term', { hasText: 'Masque Charm' }).click();
  await p.waitForSelector('.tip');
  await p.locator('.tip .term').first().hover();
  await p.waitForTimeout(900);
});

await shot('09-search', {}, async (p) => {
  await p.keyboard.press('/');
  await p.keyboard.type('rest');
});

await shot('10-inventory-drag', {}, async (p) => {
  await p.keyboard.press('i');
  await p.waitForTimeout(600);
  const from = await p.locator('.item', { hasText: 'Silk Rope' }).boundingBox();
  const to = await p.locator('.zone', { hasText: 'Carried' }).first().boundingBox();
  await p.mouse.move(from.x + 60, from.y + 14);
  await p.mouse.down();
  await p.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
  await p.mouse.move(to.x + 110, to.y + 70, { steps: 14 });
});

await shot('11-dark-rest', { theme: 'dark' });

// review-only frames (names start with x): low hit points, a hit point pull held, the other scenes
await shot('x-low', {}, async (p) => {
  await p.keyboard.press('h');
  await p.keyboard.type('55');
  await p.keyboard.press('Enter');
  await park(p);
});
await shot('x-scrub', {}, async (p) => {
  await p.locator('.conc__btn').click();
  await p.getByRole('menuitemradio', { name: 'Bless' }).click();
  const box = await p.locator('.hp__scale').boundingBox();
  await p.mouse.move(box.x + box.width - 6, box.y + 6);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width - 96, box.y + 8, { steps: 8 });
});
await shot('x-explore', {}, async (p) => p.keyboard.press('2'));
await shot('x-social', {}, async (p) => p.keyboard.press('3'));

// --verify: the behaviours Milestone 1 got wrong, checked in a real page
if (process.argv.includes('--verify')) {
  const ok = (name, pass, detail = '') => console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
  const { ctx, page: p } = await open({});
  const title = () => p.locator('.sun__title').textContent().catch(() => null);
  await hit(p).click();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(80);
  ok('Enter after a mouse click on a to-hit plate rolls damage', /: damage$/.test((await title()) ?? ''), String(await title()));
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Short rest' }).click();
  await p.keyboard.press('Enter');
  ok('Enter after clicking a button does not press it again', (await p.locator('.foot__log li', { hasText: 'Short rest' }).count()) === 1);
  const lucky = p.getByRole('group', { name: /^Lucky:/ });
  await lucky.locator('.pip').first().click();
  const afterSpend = await lucky.getAttribute('aria-label');
  await lucky.locator('.pip').last().click();
  ok('A pip press spends or restores exactly one', /2 of 3/.test(afterSpend ?? '') && /3 of 3/.test((await lucky.getAttribute('aria-label')) ?? ''), afterSpend ?? '');
  const found = {};
  for (const q of ['shield', 'potion', 'rest', 'rope', 'hidden', 'undo', 'inventory', 'dark', 'poisoned', 'hide', 'bless', 'ste', 'long rest']) {
    await p.keyboard.press('/');
    await p.keyboard.type(q);
    await p.waitForTimeout(60);
    found[q] = await p.locator('.search__row[data-selected="true"] .search__title').first().textContent().catch(() => '(none)');
    if (process.argv.includes('--search-debug')) console.log(q, JSON.stringify(await p.locator('.search__row .search__title').allTextContents()).slice(0, 400));
    await p.keyboard.press('Escape');
  }
  console.log('search first rows', JSON.stringify(found));
  await p.getByRole('button', { name: /^Stealth,/ }).click();
  await p.getByRole('button', { name: /^Arcana,/ }).click();
  await p.locator('.pools .term', { hasText: 'Masque Charm' }).click();
  await p.waitForSelector('.tip');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(250);
  const afterOne = { tips: await p.locator('.tip').count(), sun: await title() };
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  ok('Escape closes one layer per press', afterOne.tips === 0 && afterOne.sun === 'Arcana' && (await title()) === null, JSON.stringify(afterOne));
  await p.getByRole('button', { name: /^Stealth,/ }).click();
  await p.getByRole('button', { name: /^Arcana,/ }).click();
  await p.keyboard.press('z');
  await p.waitForTimeout(80);
  ok('Undo puts the outcome stage back', (await title()) === 'Stealth', String(await title()));
  await p.getByRole('button', { name: /^Strength save/ }).hover();
  await p.waitForSelector('.tip', { timeout: 3000 }).catch(() => {});
  const card = (await p.locator('.tip').first().textContent().catch(() => '')) ?? '';
  ok('A save opens a card with its parts', /Stone of Good Luck/.test(card) && /Blessing of Protection/.test(card) && /Strength modifier/.test(card), card.slice(0, 90));
  await park(p);
  ok('No native title attributes', (await p.locator('.sheet [title]').count()) === 0);
  await p.keyboard.press('h');
  await p.keyboard.type('12');
  await p.keyboard.press('Enter');
  await sw(p, 'Dodging').click();
  await p.getByRole('button', { name: /Dark theme/ }).click();
  await p.waitForTimeout(150);
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(250);
  const back = { hp: await p.locator('.hp__now [role="img"]').getAttribute('aria-label'), dodging: await sw(p, 'Dodging').getAttribute('aria-pressed'), theme: await p.evaluate(() => document.documentElement.dataset.theme) };
  ok('Live state survives a reload', back.hp === '58' && back.dodging === 'true' && back.theme === 'dark', JSON.stringify(back));
  await p.keyboard.press('i');
  await p.waitForTimeout(700);
  const open1 = await p.locator('.insert').count();
  await p.keyboard.press('Escape');
  await p.waitForTimeout(60);
  const during = await p.locator('.insert').count();
  await p.waitForTimeout(400);
  ok('The insert animates out as well as in', open1 === 1 && during === 1 && (await p.locator('.insert').count()) === 0);
  await ctx.close();
}

// the layout law
const names = Object.keys(boxes);
if (names.length > 1) {
  const base = boxes[names[0]];
  const moved = [];
  for (const n of names.slice(1)) for (const k of Object.keys(base)) if (JSON.stringify(base[k]) !== JSON.stringify(boxes[n][k])) moved.push(`${k} differs in ${n}`);
  console.log(moved.length ? `LAYOUT MOVED\n${moved.join('\n')}` : `layout: ${Object.values(base).reduce((s, a) => s + a.length, 0)} boxes identical across ${names.join(', ')}`);
  if (moved.length) errors.push('layout moved');
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no console errors');
process.exit(errors.length ? 1 : 0);
