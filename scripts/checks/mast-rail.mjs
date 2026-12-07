// Headless behaviour check and frames of the mast and the reference rail: the death saves, the
// mount card, the rest sheet, inline editing and the rule warnings, on the real app, used the way
// Charlie uses them: by keyboard and by pointer. No window is shown.
//
//   node scripts/checks/mast-rail.mjs              behaviour + frames (its own dev server on port
//                                                  5202 or the next free one, no file watching)
//   node scripts/checks/mast-rail.mjs --no-frames  behaviour only
//
// Behaviour (1280 x 1300, a fresh browser, the real default character, dice chosen per roll):
//   take damage to 0; roll death saves to stable and to dead, a natural 20 back to 1 hit point,
//   heal out of it; open the mount card, damage the mount, roll its attack; a short rest spending
//   two hit dice; dawn; edit an ability score and a skill rank and see the numbers that depend on
//   them change; add a pool; an ability score of 22 and a fourth attuned item, applied with a rule
//   warning; undo all of it step by step; reload and find the same state.
// Frames: docs/design/shots/m3/stage-b/mast-rail/ (each widget and edit mode at 1280, 960 and 390;
// the main ones in Dark and Grimoire too).
// Exit code 1 when a step fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b', 'mast-rail');
const frames = !process.argv.includes('--no-frames');
mkdirSync(out, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 5202, strictPort: false, open: false, hmr: false, watch: { ignored: ['**/*'] } } });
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
 * A fresh browser on the real app. Math.random is wrapped so a step can choose its dice:
 * `window.__dice.push(v)` hands out v (a generator value, see valueForFace) to the next draw.
 */
async function open({ w, h, theme = 'paper', clear = true }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820, reducedMotion: 'no-preference' });
  await ctx.addInitScript((clear) => {
    if (clear && !sessionStorage.getItem('mr.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('mr.cleared', '1');
    }
    // the chosen dice go to the rules only: the adapter draws from crypto (fairRandom), the store's
    // commands from Math.random; the 3D dice, the effects and the synth keep drawing at random
    const real = Math.random.bind(Math);
    window.__dice = [];
    const fromRules = () => /\/src\/(store|engine)\/|\/view\/adapter\/|\/view\/format/.test(new Error().stack ?? '');
    Math.random = () => (window.__dice.length && fromRules() ? window.__dice.shift() : real());
    const realValues = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (window.__dice.length && buf instanceof Uint32Array && buf.length === 1) {
        buf[0] = Math.floor(window.__dice.shift() * 0x1_0000_0000);
        return buf;
      }
      return realValues(buf);
    };
  }, clear);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}: pageerror: ${e.message} @ ${(e.stack ?? '').split(/\r?\n/).slice(1, 3).join(' < ').trim()}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await setTheme(page, theme);
  await page.waitForTimeout(500);
  return { ctx, page };
}
const setTheme = async (page, theme) => {
  await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
  await page.waitForTimeout(400);
};

const face = (f, sides) => (f - 1 + 0.5) / sides;
/** Chooses the next d20 (and any dice after it, as faces of the given sides). */
const dice = (page, ...faces) => page.evaluate((v) => window.__dice.push(...v), faces.map(([f, s]) => face(f, s)));

/** The character in the app's store (the page's own module instance). */
const char = (page) =>
  page.evaluate(async () => {
    const { sheetStore } = await import('/src/store/store.ts');
    return JSON.parse(JSON.stringify(sheetStore().getState().character));
  });
/** What is saved in this browser (null until the first change). */
const saved = (page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    return s?.character ?? s;
  });
const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? 'null'));
const text = (page, sel) => page.locator(sel).first().innerText().catch(() => '');
/** Calls an action of the app's own adapter (the same module instance the page runs, served by vite). */
const act = (page, name, ...args) =>
  page.evaluate(async ([name, args]) => {
    const m = await import('/src/ui/view/adapter/index.ts');
    return JSON.parse(JSON.stringify(m.playAdapter().getController().act[name](...args) ?? null));
  }, [name, args]);
/** The codes of the rule warnings the character in the store raises now. */
const warnCodes = (page) =>
  page.evaluate(async () => {
    const [{ ruleWarnings }, { sheetStore }] = await Promise.all([import('/src/engine/warnings.ts'), import('/src/store/store.ts')]);
    return ruleWarnings(sheetStore().getState().character).map((w) => w.code);
  });
/** JSON with object keys sorted, so two equal characters print the same whatever order their keys were written in. */
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
const settle = (page, ms = 350) => page.waitForTimeout(ms);
/** Puts the keyboard on the page itself (no field), as after a click on empty stock. */
const blur = (page) => page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));

async function shot(page, name, { full = false, clip } = {}) {
  if (!frames) return;
  await page.waitForTimeout(300);
  if (full) {
    // the page scrolls inside the app's root: the frame is taken at the page's whole height
    const vp = page.viewportSize();
    const h = await page.evaluate(() => {
      const app = document.querySelector('.app');
      return Math.max(app ? app.scrollHeight : 0, document.documentElement.scrollHeight);
    });
    if (h > vp.height + 4) {
      await page.setViewportSize({ width: vp.width, height: Math.min(h, 6000) });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
      return;
    }
  }
  await page.screenshot({ path: path.join(out, `${name}.png`), ...(clip ? { clip } : {}) });
}
/** A frame of one element with some stock around it. */
async function shotOf(page, name, sel, pad = 16) {
  if (!frames) return;
  const el = page.locator(sel).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(300);
  const b = await el.boundingBox();
  if (!b) return;
  const vw = page.viewportSize();
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  await page.screenshot({ path: path.join(out, `${name}.png`), clip: { x, y, width: Math.min(vw.width - x, b.width + pad * 2), height: Math.min(vw.height - y, b.height + pad * 2) } });
}

const damage = async (page, n) => {
  const f = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
  await f.fill(String(n));
  await f.press('Enter');
  await settle(page, 500);
};
const heal = async (page, n) => {
  const f = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
  await f.fill(String(n));
  await f.press('Shift+Enter');
  await settle(page, 500);
};

/** The layout check of a region: sideways scroll, clipped text, text under 11 px, touch targets at 390. */
const layout = (page, sel, touch) =>
  page.evaluate(
    ([sel, touch]) => {
      const res = { hscroll: null, clipped: [], small: [], touch: [] };
      const over = document.documentElement.scrollWidth - innerWidth;
      if (over > 1) res.hscroll = `page scrolls sideways by ${over}px`;
      const label = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
      const visible = (el) => {
        if (el.closest('[aria-hidden="true"], .sr-only')) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        const cs = getComputedStyle(el);
        return cs.visibility !== 'hidden' && cs.display !== 'none';
      };
      for (const box of document.querySelectorAll(sel)) {
        for (const el of box.querySelectorAll('*')) {
          const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
          if (!own || !visible(el)) continue;
          const cs = getComputedStyle(el);
          const px = parseFloat(cs.fontSize);
          if (px < 10.95 && res.small.length < 20) res.small.push(`${px}px ${label(el)}`);
          const block = cs.display !== 'inline' && cs.display !== 'contents';
          if (block && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'auto' && cs.textOverflow !== 'ellipsis' && res.clipped.length < 20) res.clipped.push(`${el.scrollWidth} in ${el.clientWidth} ${label(el)}`);
        }
        if (touch)
          for (const el of box.querySelectorAll('button, [role="button"], input, [role="radio"], [role="switch"]')) {
            if (!visible(el) || el.closest('.tip') || el.matches('.term, .ek-num__step')) continue;
            const r = el.getBoundingClientRect();
            if ((r.width < 43.5 || r.height < 43.5) && res.touch.length < 20) res.touch.push(`${Math.round(r.width)}x${Math.round(r.height)} ${label(el)}`);
          }
      }
      return res;
    },
    [sel, touch],
  );
async function checkLayout(page, name, sel, touch = false) {
  const r = await layout(page, sel, touch);
  const bad = [r.hscroll, ...r.clipped, ...r.small, ...r.touch].filter(Boolean);
  ok(`layout ${name}`, !bad.length, bad.slice(0, 6).join(' | '));
}

// ===================================================================================== behaviour
let finalChar = null;
let finalUi = null;
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  const start = await char(page);
  const maxHp = start.vitals.maxHp;
  await shot(page, '1280-rest');

  // ---------------------------------------------------------------------------- death saves
  await damage(page, maxHp);
  const ds = page.locator('.ds');
  ok('damage to 0 turns the hit points into the death saves', (await ds.count()) === 1 && (await char(page)).vitals.hp === 0);
  ok('the death save roll shows its bonus', /[+−-]\d/.test(await text(page, '.ds__bonus')), await text(page, '.ds__bonus'));
  await page.mouse.move(640, 1290);
  await page.waitForTimeout(1500);
  await shot(page, '1280-death-saves');
  await shotOf(page, '1280-death-saves-plate', '.mast--main');

  // the roll's breakdown card opens on the roll
  {
    const b = await page.locator('.ds__roll').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(250);
    await page.mouse.move(b.x + b.width / 2 + 3, b.y + b.height / 2);
    await page.waitForTimeout(600);
  }
  ok('the death save roll opens its breakdown card', (await page.locator('.tip').count()) > 0);
  await shot(page, '1280-death-save-card');
  await page.mouse.move(5, 5);
  await page.keyboard.press('Escape');
  await settle(page);

  // three passes by keyboard: stable
  await blur(page);
  for (const f of [12, 15, 11]) {
    await dice(page, [f, 20]);
    await page.keyboard.press('0');
    await settle(page, 450);
  }
  let c = await char(page);
  ok('three passes by the key: stable', c.vitals.deathSaves?.successes === 3 || (await page.locator('.ds[data-state="stable"]').count()) === 1, JSON.stringify(c.vitals.deathSaves));
  await shotOf(page, '1280-death-saves-stable', '.mast--main');

  // healing ends it
  await heal(page, 5);
  c = await char(page);
  ok('healing ends the death saves', c.vitals.hp === 5 && (await ds.count()) === 0, `hp ${c.vitals.hp}`);

  // down again: a natural 1 is two failures, one more is dead
  await damage(page, 5);
  await blur(page);
  // the old sheet keeps the marks through healing (a ruling): the plate says so and clears them on a press
  const clear = page.locator('.ds__clear');
  ok('marks left from an earlier fall are named and can be cleared', (await page.locator('.ds__note').count()) >= 1 && (await clear.count()) === 1);
  await clear.click();
  await settle(page);
  ok('cleared: dying again, with the roll', (await page.locator('.ds[data-state="dying"] .ds__roll').count()) === 1);
  await dice(page, [1, 20]);
  await page.locator('.ds__roll').click();
  await settle(page, 500);
  c = await char(page);
  const two = (await page.locator('.ds__row[data-kind="fail"] .ds__pip[data-on="true"]').count());
  ok('a natural 1 marks two failures', two === 2, `${two} failure pips`);
  // Lucky is offered on the failed roll
  const lucky = page.locator('.ds__boost', { hasText: /Lucky/ });
  ok('Lucky is offered on a failed death save', (await lucky.count()) === 1);
  const favored = page.locator('.ds__boost', { hasText: /Favored/ });
  ok('Favored by the Gods is offered on a failed death save', (await favored.count()) === 1);
  await shotOf(page, '1280-death-saves-boosts', '.mast--main');
  await dice(page, [4, 20]);
  await page.locator('.ds__roll').click();
  await settle(page, 500);
  ok('three failures: dead', (await page.locator('.ds[data-state="dead"]').count()) === 1);
  await shotOf(page, '1280-death-saves-dead', '.mast--main');
  // a pip pressed by hand takes one back
  await page.locator('.ds__row[data-kind="fail"] .ds__pip[data-on="true"]').last().click();
  await settle(page);
  ok('a pip pressed by hand takes a failure off', (await page.locator('.ds__row[data-kind="fail"] .ds__pip[data-on="true"]').count()) === 2);
  // a natural 20: back on 1 hit point
  await dice(page, [20, 20]);
  await page.locator('.ds__roll').click();
  await settle(page, 600);
  c = await char(page);
  ok('a natural 20 puts him on 1 hit point', c.vitals.hp === 1 && (await ds.count()) === 0, `hp ${c.vitals.hp}`);
  await heal(page, maxHp);

  // ---------------------------------------------------------------------------- the mount
  const mount = page.locator('.mount');
  ok('the mount bar is on the rail', (await mount.count()) === 1);
  if ((await page.locator('.mount[data-open="true"]').count()) === 0) await page.locator('.mount__toggle').click();
  await settle(page);
  ok('the mount card opens in place', (await page.locator('.mount__card').count()) === 1);
  const mhp0 = (await char(page)).vitals?.mount?.hp ?? null;
  const mf = page.getByRole('textbox', { name: /^Amount of damage or healing for/ });
  await mf.fill('10');
  await mf.press('Enter');
  await settle(page);
  const mountHp = await text(page, '.mount__hp-n');
  ok('damage the mount: its hit points drop', /^49/.test(mountHp.trim()), `${mhp0} -> ${mountHp.replace(/\s+/g, '')}`);
  await dice(page, [14, 20], [5, 6], [4, 6]);
  await page.locator('.mount__plate').click();
  await settle(page, 700);
  const lastMount = (await ui(page))?.lastRoll;
  ok('the mount attack rolls to the outcome strip', !!lastMount && /hoove/i.test(JSON.stringify(lastMount)), lastMount ? String(lastMount.title ?? lastMount.spec?.label) : 'no roll');
  await shotOf(page, '1280-mount-card', '.mount');
  await shot(page, '1280-mount');

  // ---------------------------------------------------------------------------- rests
  await damage(page, 30);
  const hpBefore = (await char(page)).vitals.hp;
  const hdBefore = (await char(page)).vitals.hitDice;
  await page.getByRole('button', { name: /^Rest:/ }).click();
  await settle(page);
  ok('Rest opens the rest sheet on the short rest', (await page.locator('.rest[data-kind="short"]').count()) === 1);
  await dice(page, [6, 8]);
  await page.keyboard.press('1');
  await settle(page);
  await dice(page, [7, 8]);
  await page.keyboard.press('1');
  await settle(page);
  c = await char(page);
  const spentDice = Object.keys(hdBefore).reduce((n, k) => n + (hdBefore[k].cur - c.vitals.hitDice[k].cur), 0);
  ok('two hit dice spent one at a time, each healing', spentDice === 2 && c.vitals.hp > hpBefore, `${spentDice} dice, hp ${hpBefore} -> ${c.vitals.hp}`);
  ok('the running total counts both', /2 dice/.test(await text(page, '.rest__run')), (await text(page, '.rest__run')).replace(/\s+/g, ' '));
  await shot(page, '1280-rest-short');
  await page.keyboard.press('Enter');
  await settle(page, 600);
  ok('Enter finishes the short rest and closes the sheet', (await page.locator('.rest').count()) === 0);

  // dawn: spend the Clockwork Amulet first through the roll mode bar, then let dawn bring it back
  const clock = start.resources.find((r) => r.recharge === 'dawn');
  if (clock) {
    // spent through the app's own adapter (the module the page runs), as a press on its pips would
    await act(page, 'setPool', clock.id, 0);
    await settle(page);
  }
  await page.getByRole('button', { name: /^Rest:/ }).click();
  await settle(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await settle(page);
  ok('the rest sheet moves to Dawn by the arrow keys', (await page.locator('.rest[data-kind="dawn"]').count()) === 1);
  await shot(page, '1280-rest-dawn');
  await page.keyboard.press('ArrowRight');
  await settle(page);
  await shot(page, '1280-rest-dusk');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await settle(page);
  await shot(page, '1280-rest-long');
  await page.keyboard.press('ArrowRight');
  await settle(page);
  ok('and back round to Dawn', (await page.locator('.rest[data-kind="dawn"]').count()) === 1);
  const clockBefore = clock ? (await char(page)).resources.find((r) => r.id === clock.id)?.cur : null;
  await page.keyboard.press('Enter');
  await settle(page, 600);
  c = await char(page);
  ok('dawn refills what recharges at dawn', !clock || c.resources.find((r) => r.id === clock.id)?.cur === clock.max, clock ? `${clock.name}: ${clockBefore} -> ${c.resources.find((r) => r.id === clock.id)?.cur}` : 'no dawn pool');

  // ---------------------------------------------------------------------------- inline editing
  const dexBefore = start.abilities.DEX;
  const acBefore = await text(page, '.ac__num');
  const initBefore = await text(page, '.ticket__init .ticket__n');
  const stealthRow = page.locator('.skills .rr', { hasText: /^Stealth/ }).first();
  const stealthBefore = await stealthRow.locator('.rr__val').innerText().catch(() => '');
  await blur(page);
  await page.keyboard.press('F2');
  await settle(page);
  ok('F2 turns the whole sheet to edit mode', (await page.locator('html[data-editing="true"]').count()) === 1 && (await page.locator('.abils--edit').count()) === 1);
  await shot(page, '1280-edit-mode');
  await shot(page, '1280-edit-mode-full', { full: true });
  const dex = page.getByRole('textbox', { name: 'Dexterity score', exact: true }).or(page.getByRole('spinbutton', { name: 'Dexterity score', exact: true }));
  await dex.fill(String(dexBefore + 2));
  await dex.press('Enter');
  await settle(page, 450);
  c = await char(page);
  const acAfter = await text(page, '.ac__num');
  const initAfter = await text(page, '.ticket__init .ticket__n');
  ok('edit an ability score: it is applied', c.abilities.DEX === dexBefore + 2, `${dexBefore} -> ${c.abilities.DEX}`);
  ok('the numbers that depend on it change at once (armor class, initiative)', acAfter !== acBefore && initAfter !== initBefore, `AC ${acBefore} -> ${acAfter}, initiative ${initBefore} -> ${initAfter}`);
  // a skill rank
  const athletics = page.getByRole('button', { name: /^Athletics: / });
  const athBefore = await page.locator('.skills--edit .rr', { hasText: 'Athletics' }).locator('.rr__val').innerText();
  await athletics.click();
  await settle(page, 450);
  const athAfter = await page.locator('.skills--edit .rr', { hasText: 'Athletics' }).locator('.rr__val').innerText();
  c = await char(page);
  ok('edit a skill rank: its bonus changes at once', athAfter !== athBefore, `Athletics ${athBefore} -> ${athAfter}`);
  // an ability of 22: applied, with a rule warning, never blocked
  const str = page.getByRole('textbox', { name: 'Strength score', exact: true }).or(page.getByRole('spinbutton', { name: 'Strength score', exact: true }));
  await str.fill('22');
  await str.press('Enter');
  await settle(page, 450);
  c = await char(page);
  ok('an ability score of 22 is applied', c.abilities.STR === 22, String(c.abilities.STR));
  ok('and the mast counts the rule it bends', (await page.locator('.tool--warn').count()) === 1, await text(page, '.tool--warn'));
  ok('a warning mark sits by the value', (await page.locator('.abil--edit .warnmark, .abils .warnmark').count()) >= 1);
  // add a pool
  await page.locator('.pooled > .ek-add').click();
  await settle(page);
  await page.locator('.pooled .ek-form').getByLabel(/^Name/).first().fill('Channel Luck');
  await page.locator('.pooled .ek-form').getByRole('button', { name: 'Add pool' }).click();
  await settle(page, 450);
  c = await char(page);
  ok('add a pool', c.resources.some((r) => r.name === 'Channel Luck'), String(c.resources.length));
  await shot(page, '1280-edit-pools');
  // a fourth attuned item, from the inventory's own command path
  // (the inventory panel's attune switch runs this same command)
  const unattuned = c.items.find((i) => i.attunement?.required && !i.attunement.attuned) ?? c.items.find((i) => !i.attunement?.attuned && /ring|cloak|boots|amulet|charm/i.test(i.name)) ?? c.items.find((i) => !i.attunement?.attuned);
  if (unattuned) {
    await act(page, 'command', 'setAttuned', { id: unattuned.id, attuned: true });
    await settle(page);
  }
  c = await char(page);
  const attuned = c.items.filter((i) => i.attunement?.attuned).length;
  ok('a fourth attuned item is applied with a warning', attuned >= 4 && (await warnCodes(page)).includes('attunement-limit'), `${attuned} attuned`);
  await page.locator('.tool--warn').click();
  await settle(page);
  ok('the count opens the list: what, where in the book, which record', (await page.locator('.warn--list .warn__row').count()) >= 2 && /PHB|DMG/.test(await text(page, '.warn--list')));
  await shot(page, '1280-warnings');
  await page.keyboard.press('Escape');
  await settle(page);
  await page.keyboard.press('F2');
  await settle(page);
  ok('F2 again leaves edit mode', (await page.locator('html[data-editing="true"]').count()) === 0);

  // ---------------------------------------------------------------------------- undo all, redo, reload
  await page.mouse.move(5, 5);
  await blur(page);
  let steps = 0;
  for (; steps < 80; steps++) {
    if (await page.getByRole('button', { name: /^Undo/ }).isDisabled()) break;
    await page.keyboard.press('z');
    await page.waitForTimeout(140);
  }
  c = await char(page);
  const same = (k) => canon(c[k]) === canon(start[k]);
  const diff = ['abilities', 'resources', 'items', 'vitals', 'proficiencies', 'skills', 'settings'].filter((k) => !same(k));
  ok('undo takes every step back, one at a time, to the character he started with', steps > 10 && diff.length === 0, `${steps} steps${diff.length ? `, differs: ${diff.join(', ')}` : ''}`);
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Z');
    await page.waitForTimeout(140);
  }
  ok('redo brings steps back', (await page.getByRole('button', { name: /^Redo/ }).isDisabled()) === false && (await char(page)).vitals.hp !== start.vitals.hp);
  await settle(page);
  const beforeReload = await char(page);
  const acShown = await text(page, '.ac__num');
  ok('every change is saved in this browser', canon(await saved(page)) === canon(beforeReload));
  await page.reload({ waitUntil: 'networkidle' });
  await settle(page, 700);
  const afterReload = await char(page);
  const changed = Object.keys(beforeReload).filter((k) => canon(beforeReload[k]) !== canon(afterReload[k]));
  ok('a reload brings back the same character', changed.length === 0, changed.join(', '));
  const hpShown = await page.locator('.hp__nums').getAttribute('aria-label');
  ok('the sheet reads the same after a reload', (await text(page, '.ac__num')) === acShown && new RegExp(`^${beforeReload.vitals.hp} of`).test(hpShown ?? ''), `AC ${acShown} / ${await text(page, '.ac__num')}, ${hpShown}`);
  finalChar = await char(page);
  finalUi = await ui(page);
  await ctx.close();
}

// ======================================================================================= frames
if (frames) {
  for (const [w, h] of [
    [1280, 1300],
    [960, 1040],
    [390, 844],
  ]) {
    const { ctx, page } = await open({ w, h });
    const tag = `${w}`;
    await shot(page, `${tag}-rest-full`, { full: true });
    await checkLayout(page, `mast and rail at ${w}`, '.mast, .ref, .mount, .ptabs', w <= 820);
    // edit mode
    await blur(page);
    await page.keyboard.press('F2');
    await settle(page);
    await shot(page, `${tag}-edit-full`, { full: true });
    await checkLayout(page, `edit mode at ${w}`, '.mast, .ref', false);
    await page.keyboard.press('F2');
    // the mount card
    if ((await page.locator('.mount[data-open="true"]').count()) === 0) await page.locator('.mount__toggle').click();
    await settle(page);
    await shotOf(page, `${tag}-mount`, '.mount');
    await checkLayout(page, `mount card at ${w}`, '.mount', w <= 820);
    // death saves
    await damage(page, 200);
    await page.waitForTimeout(900);
    await shotOf(page, `${tag}-death-saves`, '.mast--main');
    await checkLayout(page, `death saves at ${w}`, '.ds', w <= 820);
    await heal(page, 200);
    // rest sheet
    await page.getByRole('button', { name: /^Rest:/ }).click();
    await settle(page);
    await shot(page, `${tag}-rest-sheet`);
    await checkLayout(page, `rest sheet at ${w}`, '.rest__sheet', w <= 820);
    await page.keyboard.press('ArrowLeft');
    await settle(page);
    await shot(page, `${tag}-rest-long-sheet`);
    await page.keyboard.press('Escape');
    await ctx.close();
  }
  for (const theme of ['dark', 'grimoire']) {
    const { ctx, page } = await open({ w: 1280, h: 1300, theme });
    await shot(page, `1280-${theme}-rest`);
    await blur(page);
    await page.keyboard.press('F2');
    await settle(page);
    await shot(page, `1280-${theme}-edit`);
    await page.keyboard.press('F2');
    if ((await page.locator('.mount[data-open="true"]').count()) === 0) await page.locator('.mount__toggle').click();
    await damage(page, 200);
    await page.waitForTimeout(900);
    await shot(page, `1280-${theme}-death-saves`);
    await heal(page, 200);
    await page.getByRole('button', { name: /^Rest:/ }).click();
    await settle(page);
    await shot(page, `1280-${theme}-rest-sheet`);
    await page.keyboard.press('Escape');
    await ctx.close();
  }
}

await browser.close();
await server.close();
const failed = results.filter((r) => !r.pass);
if (errors.length) console.log(`\nPage errors:\n  ${[...new Set(errors)].slice(0, 12).join('\n  ')}`);
console.log(`\n${results.length - failed.length} of ${results.length} passed${errors.length ? `, ${errors.length} page errors` : ''}`);
void finalChar;
void finalUi;
process.exit(failed.length || errors.length ? 1 : 0);
