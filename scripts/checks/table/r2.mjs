// Round 2 of the table: the builder's own look. Headless only: no window is shown.
// Runs against the dev server on TABLE_URL (default http://localhost:5270/).
//   node scripts/checks/table/r2.mjs <scenario> [width] [height] [theme]
// Frames go to docs/design/shots/m3/table/r2/.
import path from 'node:path';
import fs from 'node:fs';
process.env.TABLE_URL = process.env.TABLE_URL ?? 'http://localhost:5270/';
const { launch, open, faces, card, stage, root } = await import('./lib.mjs');

const [, , scenario = 'rest', W = '1280', H = '1300', theme = 'paper'] = process.argv;
const w = Number(W);
const h = Number(H);
const dir = path.join(root, 'docs', 'design', 'shots', 'm3', 'table', 'r2');
fs.mkdirSync(dir, { recursive: true });
const tag = `${scenario}-${w}${theme === 'paper' ? '' : `-${theme}`}`;
const snap = (page, name, clip) => page.screenshot({ path: path.join(dir, `${tag}-${name}.png`), ...(clip ? { clip } : {}) });
const wait = (page, ms) => page.waitForTimeout(ms);
const click = async (page, sel, ms = 450) => {
  const l = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await l.scrollIntoViewIfNeeded().catch(() => {});
  await l.click();
  await wait(page, ms);
};
const say = (...a) => console.log(...a);
const boxOf = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }, sel);
/** Elements that run outside the box of `host` (or the window). */
const spill = (page, host, sels) =>
  page.evaluate(
    ([host, sels]) => {
      const hb = (document.querySelector(host) ?? document.documentElement).getBoundingClientRect();
      const out = [];
      for (const s of sels)
        for (const e of document.querySelectorAll(s)) {
          const r = e.getBoundingClientRect();
          if (r.width < 1) continue;
          if (r.right > hb.right + 1 || r.left < hb.left - 1 || r.right > innerWidth + 1) out.push(`${s} ${Math.round(r.left)}-${Math.round(r.right)} outside ${Math.round(hb.left)}-${Math.round(hb.right)}`);
        }
      return out;
    },
    [host, sels],
  );

const browser = await launch();
const { page } = await open(browser, { w, h, theme, touch: false });
const S = {};

S.rest = async () => {
  await snap(page, 'rest');
  say(JSON.stringify({ ev: await boxOf(page, '.ev'), hand: await boxOf(page, '.hand'), deck: await boxOf(page, '.tdeck'), under: await boxOf(page, '.tdeck__under'), tgt: await boxOf(page, '.tgt') }));
  say('spill', await spill(page, '.table', ['.tcard', '.endturn', '.pile', '.ev *']));
};

/** One full turn by pointer: Hidden, rapier, Lucky, hit, damage, Cunning Action > Hide, end turn, incoming, start turn. */
S.turn = async () => {
  await snap(page, '00-rest');
  await click(page, '[data-state-id="hidden"]');
  await snap(page, '01-hidden');
  await card(page, '+1 Rapier').hover();
  await wait(page, 500);
  await snap(page, '02-lift');
  await faces(page, [[6, 20], [4, 20], [3, 20]]);
  await card(page, '+1 Rapier').click();
  await wait(page, 140);
  await snap(page, '03a-flight');
  await wait(page, 260);
  await snap(page, '03b-dice');
  await wait(page, 1400);
  await snap(page, '04-response');
  say('after roll', JSON.stringify(await stage(page)));
  await faces(page, [[15, 20]]);
  await click(page, '[data-boost="lucky"], .boon[data-lit]', 900);
  await snap(page, '05-lucky');
  say('after lucky', JSON.stringify(await stage(page)));
  await faces(page, [[5, 8], [4, 6], [3, 6], [6, 6]]);
  await click(page, '[data-judge="hit"]', 200);
  await snap(page, '06a-hit');
  await wait(page, 1500);
  await snap(page, '06-damage');
  say('after damage', JSON.stringify(await stage(page)));
  await card(page, 'Cunning Action').click();
  await wait(page, 700);
  await snap(page, '07-cunning');
  await faces(page, [[12, 20]]);
  await click(page, page.locator('.go--opt', { hasText: 'Hide' }), 1600);
  await snap(page, '08-hide');
  await click(page, '.endturn', 250);
  await snap(page, '09a-endturn');
  await wait(page, 900);
  await snap(page, '09-theirs');
  say('clip', await page.evaluate(() => navigator.clipboard.readText()).catch(() => '?'));
  await page.locator('[aria-label="The attack roll against you"]').fill('23');
  await page.locator('[data-incoming-damage]').fill('18');
  await wait(page, 500);
  await snap(page, '10-incoming');
  say('spill incoming', await spill(page, '.ev', ['.ev__body *']));
  await click(page, page.locator('.answer__go, .ans__go').first(), 900);
  await snap(page, '11-shield');
  await click(page, '.endturn', 250);
  await snap(page, '12a-start');
  await wait(page, 900);
  await snap(page, '12-newturn');
};

const txt = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | '), sel);
const piece = (name) => page.locator('.piece', { hasText: name }).first();

/** Things that are not cards: the cloak, a pool, the bag, the longbow switch, an empty hand. */
S.slips = async () => {
  await click(page, piece('Cloak of Displacement'), 500);
  await snap(page, '01-cloak');
  say('cloak slip', JSON.stringify(await boxOf(page, '.slip')), '| lead:', await txt('.sact[data-lead] .sact__label'));
  await page.locator('.slip .sact:not([data-lead]) .sact__go').first().hover();
  await wait(page, 250);
  await snap(page, '02-cloak-hover');
  await click(page, '.sact[data-lead] .sact__go', 500);
  await snap(page, '03-cloak-off');
  say('cloak after', await txt('.slip__now li'));
  await page.keyboard.press('Escape');
  await click(page, '.boon[data-pool]', 500);
  await snap(page, '04-lucky-or-slots');
  await page.keyboard.press('Escape');
  await click(page, '.pile', 500);
  await snap(page, '05-bag-open');
  await card(page, 'Longbow').click();
  await wait(page, 500);
  await snap(page, '06-longbow-blocked');
  say('blocked', await txt('.ev__next--fix .go b'));
  await click(page, '.go--fix', 700);
  await snap(page, '07-longbow-out');
  say('spill hand', await spill(page, '.table', ['.tcard', '.endturn', '.pile']));
  say('endturn', JSON.stringify(await boxOf(page, '.endturn')), 'hands', await txt('.hands > *'));
  await click(page, '.hslot--empty', 500);
  await snap(page, '08-empty-hand');
  say('slot slip', await txt('.slip .sact__label'));
  await click(page, '.sact[data-lead] .sact__go', 600);
  await snap(page, '09-shield-back');
  say('hands after', await txt('.hands > *'));
  await click(page, '.endturn', 1200);
  say('clip', await page.evaluate(() => navigator.clipboard.readText()).catch(() => '?'));
};

/** A critical hit from hiding. */
S.crit = async () => {
  await click(page, '[data-state-id="hidden"]');
  await faces(page, [[20, 20], [5, 20], [3, 20]]);
  await card(page, '+1 Rapier').click();
  await wait(page, 1700);
  await snap(page, '01-nat20');
  await faces(page, [[5, 8], [6, 8], [4, 6], [3, 6], [6, 6], [2, 6], [5, 6], [1, 6]]);
  await click(page, '.go--hit', 300);
  await snap(page, '02-crit-a');
  await wait(page, 700);
  await snap(page, '03-crit-b');
  await wait(page, 1200);
  await snap(page, '04-crit-done');
};

/** Dropping to 0, a death save turned round by Favored by the Gods, and getting back up. */
S.down = async () => {
  await click(page, '.endturn', 900);
  await page.locator('[aria-label="The attack roll against you"]').fill('30');
  await page.locator('[data-incoming-damage]').fill('75');
  await wait(page, 400);
  await snap(page, '01-incoming-75');
  await click(page, '.answer--take', 1200);
  await snap(page, '02-down');
  await faces(page, [[5, 20]]);
  await click(page, '.ev__next .go--hit', 1500);
  await snap(page, '03-save-fails');
  say('save', JSON.stringify(await stage(page)));
  await faces(page, [[4, 4], [3, 4]]);
  await click(page, '[data-boost="favored"], [data-boost]', 1000);
  await snap(page, '04-favored');
  say('favored', await txt('.ev__next'));
  await click(page, '[data-deathmark="pass"]', 600);
  await snap(page, '05-counted');
  say('counted', await txt('.ev__next'), await txt('.dboard'));
  await page.locator('.hpadj input, input[aria-label*="mount" i], input[placeholder="Amount"]').first().fill('8');
  await click(page, page.getByRole('button', { name: /heal/i }).first(), 900);
  await snap(page, '06-back-up');
  say('back up', await txt('.ev__body'));
};

/** Out of combat. */
S.explore = async () => {
  await faces(page, [[6, 20], [4, 20], [3, 20]]);
  await card(page, '+1 Rapier').click();
  await wait(page, 1500);
  await click(page, page.getByRole('tab', { name: /explore/i }).first(), 600);
  await snap(page, '01-explore');
  say('explore stage', await txt('.ev__body'));
  await faces(page, [[14, 20]]);
  await page.locator('.hand .tcard').first().click();
  await wait(page, 1500);
  await snap(page, '02-check');
  await click(page, page.getByRole('tab', { name: /social/i }).first(), 600);
  await snap(page, '03-social');
};

/** The referee's first blocker: a longbow shot from hiding, then Lucky. Does Sneak Attack survive, and is he told? */
S.luckbow = async () => {
  const say2 = async (label) => say(label, '| why:', await txt('.ev__why, .ev__ruling'), '| plan:', await txt('.go--hit .plan, .go--hit small'), '| dice:', JSON.stringify((await stage(page)).dice));
  await click(page, '.pile');
  await card(page, 'Longbow').click();
  await wait(page, 500);
  await click(page, '.go--fix', 600);
  await click(page, '.endturn', 900);
  await click(page, '.endturn', 1100);
  await click(page, '[data-state-id="hidden"]');
  await faces(page, [[3, 20], [2, 20], [4, 20]]);
  await card(page, 'Longbow').click();
  await wait(page, 1800);
  await say2('rolled');
  await snap(page, '01-rolled');
  const mode = process.env.R2_BOOK ? 'book' : 'table';
  if (mode === 'book') await click(page, '.ev__ruling button', 500);
  await say2(`ruling pressed: ${mode === 'book'}`);
  await faces(page, [[18, 20]]);
  await click(page, '[data-boost="lucky"]', 1500);
  await say2('after Lucky');
  await snap(page, `02-lucky-${mode}`);
  if (process.env.R2_AFTER) {
    await click(page, '.ev__ruling button', 500);
    await say2('counted after the luck was spent');
  }
  await faces(page, [[4, 8], [3, 6], [3, 6], [3, 6]]);
  await click(page, '[data-judge="hit"]', 1700);
  say('damage', JSON.stringify(await stage(page)).slice(0, 400));
  await snap(page, `03-damage-${mode}`);
};

/** Where the parts of the table sit at this size, and what leaves the table. */
S.boxes = async () => {
  for (const s of ['.table', '.tdeck', '.ev', '.hand', '.lane--fan', '.fanrow', '.hand__side', '.lane--cluster', '.lane--rank', '.endturn']) say(s, JSON.stringify(await boxOf(page, s)));
  say('spill', await spill(page, '.table', ['.tcard', '.endturn', '.pile', '.lane', '.tgt', '.hands']));
  say('page', await page.evaluate(() => ({ w: innerWidth, h: innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight })));
  await snap(page, 'boxes');
};

/** A miss, and then a plain hit: how each verdict lands. */
S.miss = async () => {
  await faces(page, [[4, 20]]);
  await card(page, '+1 Rapier').click();
  await wait(page, 1500);
  await click(page, '[data-judge="miss"]', 120);
  await snap(page, '01-miss-a');
  await wait(page, 300);
  await snap(page, '02-miss-b');
  await wait(page, 1200);
  await snap(page, '03-miss-done');
  say('miss', JSON.stringify(await stage(page)));
  await click(page, '.endturn', 1000);
  await click(page, '.endturn', 1200);
  await faces(page, [[13, 20]]);
  await card(page, '+1 Rapier').click();
  await wait(page, 1500);
  await faces(page, [[5, 8]]);
  await click(page, '[data-judge="hit"]', 120);
  await snap(page, '04-hit-a');
  await wait(page, 300);
  await snap(page, '05-hit-b');
  await wait(page, 1300);
  await snap(page, '06-hit-done');
};

/** Do the three bands of the stage fit in its one height? Prints the gap between the working and the presses. */
S.fit = async () => {
  const bands = (label) =>
    page
      .evaluate(() => {
        const b = (s) => document.querySelector(s)?.getBoundingClientRect();
        const ev = b('.ev');
        const mid = b('.arena__mid');
        const foot = b('.arena__foot');
        const last = [...(document.querySelector('.arena__mid')?.children ?? [])].pop()?.getBoundingClientRect();
        return { stage: ev ? Math.round(ev.height) : null, midEnds: last ? Math.round(last.bottom - ev.top) : mid ? Math.round(mid.bottom - ev.top) : null, footStarts: foot ? Math.round(foot.top - ev.top) : null, footEnds: foot ? Math.round(foot.bottom - ev.top) : null };
      })
      .then((r) => say(label, JSON.stringify(r), r.midEnds !== null && r.footStarts !== null && r.midEnds > r.footStarts ? 'OVERLAP' : 'ok'));
  await click(page, '[data-state-id="hidden"]');
  await click(page, '[data-state-id="crowded"]', 200).catch(() => {});
  await faces(page, [[6, 20], [4, 20], [3, 20]]);
  await card(page, '+1 Rapier').click();
  await wait(page, 1700);
  await bands('response');
  await snap(page, '01-response');
  await faces(page, [[15, 20]]);
  await click(page, '[data-boost="lucky"]', 1000);
  await bands('lucky');
  await snap(page, '02-lucky');
  await faces(page, [[5, 8], [4, 6], [3, 6], [6, 6]]);
  await click(page, '[data-judge="hit"]', 1700);
  await bands('damage');
  await snap(page, '03-damage');
  await card(page, 'Shield').click().catch(() => {});
  await wait(page, 600);
  await bands('shield ask');
  await snap(page, '04-ask');
};

/** The stage as film: frames every 40 ms after a press. */
S.film = async () => {
  // animations at a fifth of their speed, so a frame can be taken of each held pose
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.2 });
  await card(page, '+1 Rapier').hover();
  await wait(page, 600);
  await faces(page, [[16, 20], [4, 20], [3, 20]]);
  await page.mouse.down();
  await page.mouse.up();
  for (let i = 0; i < 12; i++) {
    await snap(page, `f${String(i).padStart(2, '0')}`, { x: 0, y: 340, width: 810, height: 760 });
  }
  // the turn changing hands
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.25 });
  await wait(page, 2500);
  await page.locator('.endturn').click();
  for (let i = 0; i < 8; i++) {
    await snap(page, `t${String(i).padStart(2, '0')}`, { x: 0, y: 340, width: 810, height: 960 });
  }
};

await (S[scenario] ?? S.rest)();
if (page.errs.length) say('ERRORS', page.errs.slice(0, 6));
await browser.close();
