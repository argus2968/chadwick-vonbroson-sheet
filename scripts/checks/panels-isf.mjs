// Headless behaviour check and frames of panels I (Inventory), S (Spells) and F (Features & Playbook)
// on the real app, used the way Charlie uses them: by keyboard and by pointer. No window is shown.
//
//   node scripts/checks/panels-isf.mjs            behaviour + frames (starts its own dev server on
//                                                 port 5213 or the next free one, no file watching)
//   node scripts/checks/panels-isf.mjs --no-frames   behaviour only
//
// Behaviour (1280 x 1300, a fresh browser, the real default character):
//   Inventory: add an item with the form, edit its weight and see the load change, move it into the
//   Bag of Holding by drag and by keyboard, split a stack, delete it and undo, drink a potion (the
//   healing lands on the outcome strip), attune a fourth item (allowed, with a rule warning).
//   Spells: cast Shield from a slot and from the Ring and see each source drop, load the Ring, scribe
//   a scroll. Features: add a feat and delete it, filter the play guide.
// Each panel's layout at 1280, 1920 (pinned) and 390: no sideways scroll, no clipped text, no text
// under 11 px, and at 390 every control at least 44 x 44 px.
// Frames: docs/design/shots/m3/stage-b/panels-isf/ (Paper at three sizes, Dark and Grimoire at 1280).
// Exit code 1 when a step fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b', 'panels-isf');
const frames = !process.argv.includes('--no-frames');
mkdirSync(out, { recursive: true });

// Its own server without file watching: other work saved mid-run must not reload the page under the check.
const PORT = 5213;
const server = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: false, open: false, hmr: false, watch: { ignored: ['**/*'] } } });
await server.listen();
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({ headless: true });
const errors = [];
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function open({ w, h, theme = 'paper', lab = false }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820 });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('isf.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('isf.cleared', '1');
    }
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}: pageerror: ${e.message} @ ${(e.stack ?? '').split(/\r?\n/).slice(1, 3).join(' < ').trim()}`));
  await page.goto(lab ? `${url}panels-lab.html?panel=inventory` : url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`${theme} theme`, 'i') }).first().click();
  await page.waitForTimeout(500);
  return { ctx, page };
}

const sheet = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'));
const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? 'null'));
const char = async (page) => {
  const s = await sheet(page);
  return s?.character ?? s;
};
const item = async (page, id) => (await char(page)).items.find((i) => i.id === id);
const loadNow = (page) => page.locator('.inv__num').first().innerText().then((t) => Number(t.replace(/[^\d.]/g, '')));
const firstLine = (e) => String(e?.message ?? e).split(/\r?\n/)[0];

/** Opens an item's sheet (a press on a card that is already open would put it away). */
const pick = async (page, id) => {
  const card = page.locator(`.insert [data-item="${id}"]`).first();
  if ((await card.getAttribute('data-selected')) !== 'true') await card.click();
  await page.waitForSelector(`.detail[aria-label^="${(await card.getAttribute('aria-label')).split(',')[0].replace(/^\d+ /, '')}"]`, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(350);
};

/** In the panels lab: the panel by its id, on the same saved character. */
const labOpen = async (page, id) => {
  await page.goto(`${url}panels-lab.html?panel=${id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.insert__body > *', { timeout: 8000 });
  await page.waitForTimeout(400);
};
const panelOpen = async (page, key, name) => {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press(key);
  await page.waitForSelector(`.insert[aria-label^="${name}"]`, { timeout: 4000 });
  // the panel that was open slides out first
  await page.waitForFunction(() => document.querySelectorAll('.insert').length === 1, null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(300);
};

/** The layout check inside the insert. */
const layout = (page, touch, name) =>
  page.evaluate(([touch, name]) => {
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
    const body = (name && document.querySelector(`.insert[aria-label^="${name}"] .insert__body`)) || document.querySelector('.insert__body');
    if (!body) return res;
    for (const el of body.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || !visible(el)) continue;
      const cs = getComputedStyle(el);
      const px = parseFloat(cs.fontSize);
      if (px < 10.95 && res.small.length < 20) res.small.push(`${px}px ${label(el)}`);
      const block = cs.display !== 'inline' && cs.display !== 'contents';
      if (block && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'auto' && res.clipped.length < 20) res.clipped.push(`${el.scrollWidth} in ${el.clientWidth} ${label(el)}`);
    }
    if (touch)
      for (const el of body.querySelectorAll('button, [role="button"], input, [role="radio"], [role="switch"], label.btn')) {
        if (!visible(el) || el.closest('.tip, p, li.spl-ring__row .term')) continue;
        if (el.matches('.term') || el.closest('.ek-num')?.contains(el) && el.matches('.ek-num__step')) continue;
        const r = el.getBoundingClientRect();
        if ((r.width < 43.5 || r.height < 43.5) && res.touch.length < 20) res.touch.push(`${Math.round(r.width)}x${Math.round(r.height)} ${label(el)}`);
      }
    return res;
  }, [touch, name]);

async function checkLayout(page, name, touch = false, panel) {
  const r = await layout(page, touch, panel);
  const bad = [r.hscroll, ...r.clipped, ...r.small, ...r.touch].filter(Boolean);
  ok(`layout ${name}`, !bad.length, bad.slice(0, 6).join(' | '));
}

async function shot(page, name, full = false) {
  if (!frames) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: full });
}

/** Drags the card of `id` onto the zone `zone` with the pointer, in steps. */
async function drag(page, id, zone) {
  const from = page.locator(`.insert [data-item="${id}"]`).first();
  const to = page.locator(`.insert [data-zone="${zone}"]`).first();
  await from.scrollIntoViewIfNeeded();
  const a = await from.boundingBox();
  await to.scrollIntoViewIfNeeded();
  const b = await to.boundingBox();
  const a2 = await from.boundingBox();
  await page.mouse.move(a2.x + 30, a2.y + a2.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(a2.x + 30 + ((b.x + b.width / 2 - a2.x - 30) * i) / 12, a2.y + a2.height / 2 + ((b.y + 40 - a2.y - a2.height / 2) * i) / 12);
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(350);
  return a;
}

// ------------------------------------------------------------------------------------ behaviour
// In the panels lab (panels-lab.html): the same panel components on the same store and adapter,
// without the rest of the play screen, so work in progress elsewhere on the screen cannot stop the
// check. The outcome strip is read from the adapter's saved state (sheet.ui.v3), which is what the
// strip renders.

{
  const { ctx, page } = await open({ w: 1280, h: 1300, lab: true });
  await labOpen(page, 'inventory');

  // add an item through the form
  const load0 = await loadNow(page);
  await page.locator('.inv-bar__add').click();
  await page.getByLabel('Name', { exact: true }).fill('Brass Lantern');
  const weight = page.getByRole('textbox', { name: 'Weight of one' });
  await weight.fill('2');
  await weight.press('Tab');
  await page.locator('.inv-add').getByRole('button', { name: 'Add item' }).click();
  await page.waitForTimeout(400);
  const added = (await char(page)).items.find((i) => i.name === 'Brass Lantern');
  ok('add an item with the form', added && added.weight === 2 && 'carried' in added.loc && added.origin === 'homebrew', added ? JSON.stringify(added.loc) : 'not found');
  const id = added?.id ?? 'brass-lantern';
  const load1 = await loadNow(page);
  ok('a new carried item adds its weight to the load', Math.abs(load1 - load0 - 2) < 0.01, `${load0} -> ${load1}`);

  // edit its weight
  await pick(page, id);
  await page.getByRole('button', { name: 'Edit Brass Lantern' }).click();
  const w2 = page.locator('.detail').getByRole('textbox', { name: 'Weight of one' });
  await w2.fill('5');
  await w2.press('Tab');
  await page.locator('.detail').getByRole('button', { name: 'Save item' }).click();
  await page.waitForTimeout(400);
  const load2 = await loadNow(page);
  ok('edit the weight: the load follows', (await item(page, id))?.weight === 5 && Math.abs(load2 - load1 - 3) < 0.01, `${load1} -> ${load2}`);

  // move it into the Bag of Holding by drag
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await drag(page, id, 'container:bag-of-holding');
  const dragged = await item(page, id);
  ok('drag an item into the Bag of Holding', dragged?.loc?.container === 'bag-of-holding', JSON.stringify(dragged?.loc));
  const load3 = await loadNow(page);
  ok('in the Bag it no longer counts toward the load', Math.abs(load2 - load3 - 5) < 0.01, `${load2} -> ${load3}`);

  // out to carried and back in by keyboard: focus the card, Enter opens it, Tab to the Move key, Enter
  const kcard = page.locator(`.insert [data-item="${id}"]`).first();
  await kcard.focus();
  if ((await kcard.getAttribute('data-selected')) !== 'true') await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.locator('.detail [data-move="carried"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  ok('move to Carried by keyboard', 'carried' in ((await item(page, id))?.loc ?? {}));
  await page.locator('.detail [data-move="container:bag-of-holding"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  ok('move into the Bag of Holding by keyboard', (await item(page, id))?.loc?.container === 'bag-of-holding');

  // split a stack: 10 of the 40 arrows out of the Bag to Carried
  await pick(page, 'arrows');
  const count = page.locator('.detail').getByRole('textbox', { name: 'How many to move' });
  await count.fill('10');
  await count.press('Tab');
  await page.locator('.detail [data-move="carried"]').click();
  await page.waitForTimeout(400);
  const arrows = (await char(page)).items.filter((i) => i.name === 'Arrows');
  ok(
    'split a stack: 10 of 40 arrows to Carried',
    arrows.length === 2 && arrows.some((a) => a.qty === 30 && a.loc.container === 'bag-of-holding') && arrows.some((a) => a.qty === 10 && 'carried' in a.loc),
    arrows.map((a) => `${a.qty}@${JSON.stringify(a.loc)}`).join(' '),
  );

  // delete the lantern and undo from the strip
  await pick(page, id);
  await page.getByRole('button', { name: 'Delete Brass Lantern' }).click();
  await page.waitForTimeout(300);
  ok('delete an item', !(await item(page, id)));
  await shot(page, '1280-inventory-deleted-undo');
  await page.locator('.ek-undo').getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(300);
  const back = await item(page, id);
  ok('undo the deletion: it comes back where it was', back?.loc?.container === 'bag-of-holding' && back?.weight === 5, JSON.stringify(back?.loc));

  // drink a potion: the healing roll lands on the outcome strip
  await pick(page, 'potion-of-healing');
  const q0 = (await item(page, 'potion-of-healing')).qty;
  await page.locator('.detail').getByRole('button', { name: /^Drink Potion of Healing/ }).click();
  await page.waitForTimeout(500);
  const q1 = (await item(page, 'potion-of-healing')).qty;
  const u = await ui(page);
  const strip = JSON.stringify(u?.lastRoll ?? u?.state?.lastRoll ?? '').toLowerCase();
  ok('drink a potion: one fewer, the roll is on the outcome strip', q1 === q0 - 1 && strip.includes('heal'), `qty ${q0} -> ${q1}; strip ${strip.slice(0, 80)}`);
  await shot(page, '1280-inventory-potion');

  // a fourth attuned item is allowed and the panel says what it bends
  await page.keyboard.press('Escape');
  await page.locator('.inv-bar__add').click();
  await page.getByLabel('Name', { exact: true }).fill('Amulet of Health');
  await page.locator('.inv-add').getByRole('switch', { name: /Needs attunement/ }).click();
  await page.locator('.inv-add').getByRole('switch', { name: /^Attuned/ }).click();
  const formWarn = await page.locator('.inv-add .ek-warn').count();
  await page.locator('.inv-add').getByRole('button', { name: 'Add item' }).click();
  await page.waitForTimeout(400);
  const amulet = (await char(page)).items.find((i) => i.name === 'Amulet of Health');
  const strip2 = await page.locator('.insert .isf-rules').innerText().catch(() => '');
  ok('a fourth attuned item: allowed, warned in the form and after saving', amulet?.attunement?.attuned && formWarn > 0 && /attun/i.test(strip2), strip2.replace(/\s+/g, ' ').slice(0, 90));
  await shot(page, '1280-inventory-attune-warning');

  // ---------------------------------------------------------------------------- spells
  await labOpen(page, 'spells');
  const slots = async () => (await char(page)).resources.find((r) => r.id === 'sorcerer-slots-1').cur;
  const ringN = async () => (await item(page, 'ring-of-spell-storing')).storage.stored.length;
  const s0 = await slots();
  await page.locator('[data-spell="shield"] [data-source="slot:sorcerer-slots-1"]').click();
  await page.waitForTimeout(300);
  ok('cast Shield from a slot: one slot fewer', (await slots()) === s0 - 1, `${s0} -> ${await slots()}`);
  await page.evaluate(() => 0); // the cast marks the reaction; casting again bends nothing the check reads
  const r0 = await ringN();
  await page.locator('[data-spell="shield"] [data-source="ring:ring-of-spell-storing"]').click();
  await page.waitForTimeout(300);
  ok('cast Shield from the Ring: one stored spell fewer', (await ringN()) === r0 - 1, `${r0} -> ${await ringN()}`);
  await shot(page, '1280-spells-cast');
  await page.locator('.spl-ring__load').getByRole('radio', { name: 'Shield' }).click();
  await page.locator('.spl-ring__load').getByRole('button', { name: /^Load Shield/ }).click();
  await page.waitForTimeout(300);
  ok('load the Ring', (await ringN()) === r0, `${await ringN()} stored`);
  const scroll0 = (await item(page, 'spell-scroll-shield')).qty;
  const gp0 = (await char(page)).items.filter((i) => i.coin?.denomination === 'gp').reduce((s, i) => s + i.qty, 0);
  await page.locator('.spl-scribe').getByRole('radio', { name: 'Shield' }).click();
  await page.locator('.spl-scribe').getByRole('button', { name: /^Scribe Shield/ }).click();
  await page.waitForTimeout(300);
  const gp1 = (await char(page)).items.filter((i) => i.coin?.denomination === 'gp').reduce((s, i) => s + i.qty, 0);
  ok('scribe a scroll: one more scroll, 25 gp spent', (await item(page, 'spell-scroll-shield')).qty === scroll0 + 1 && gp1 === gp0 - 25, `scrolls ${scroll0} -> ${(await item(page, 'spell-scroll-shield')).qty}, gp ${gp0} -> ${gp1}`);

  // ---------------------------------------------------------------------------- features
  await labOpen(page, 'features');
  await page.getByRole('button', { name: 'Add feat or feature' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Mobile');
  await page.getByLabel('In one line').fill('Speed +10 ft; no opportunity attacks from creatures he attacked.');
  await page.locator('.ft__form').getByRole('button', { name: /^Add$/ }).click();
  await page.waitForTimeout(300);
  const feat = (await char(page)).features.find((f) => f.name === 'Mobile');
  ok('add a feat', feat?.source?.kind === 'feat' && (await page.locator(`[data-feature="${feat?.id}"]`).count()) === 1);
  await shot(page, '1280-features-added');
  // pencil and bin show only while editing (the panel's own Edit switch, or F2 for the whole sheet)
  if (!(await page.getByRole('button', { name: 'Delete Mobile' }).count())) await page.locator('.ft').first().locator('.ft__edit').first().click();
  await page.getByRole('button', { name: 'Delete Mobile' }).click();
  await page.waitForTimeout(300);
  ok('delete the feat', !(await char(page)).features.some((f) => f.name === 'Mobile'));
  await page.getByRole('tab', { name: /Play guide/ }).click();
  await page.getByRole('radio', { name: /^Defense/ }).click();
  await page.waitForTimeout(250);
  const shown = await page.locator('.pb-card').count();
  ok('filter the play guide: Defense shows its 4 cards', shown === 4, `${shown} cards`);
  await shot(page, '1280-playbook-defense');
  await ctx.close();
}

// ------------------------------------------------------------------------------------ frames

const SIZES = [
  { w: 1280, h: 1300, tag: '1280' },
  { w: 1920, h: 1080, tag: '1920-pinned', pin: true },
  { w: 390, h: 844, tag: '390' },
];
const PANELS = [
  { key: 'i', name: 'Inventory', id: 'inventory', use: async (page) => page.locator('.insert [data-item="potion-of-healing"]').first().click() },
  { key: 's', name: 'Spells', id: 'spells' },
  { key: 'f', name: 'Features', id: 'features' },
];
// The frames come from the real play screen (the panels as PanelHost mounts them, pinned at 1920).
// When the play screen cannot open a panel (work in progress elsewhere on it), the panel is shot in
// the lab instead at the width it would have (560 px for the pinned column), named "-lab".
const fallback = [];
for (const size of SIZES) {
  const { ctx, page } = await open(size);
  for (const p of PANELS) {
    try {
      await panelOpen(page, p.key, p.name);
    } catch (e) {
      ok(`open ${p.name} on the play screen at ${size.tag}`, false, firstLine(e));
      fallback.push({ size, p });
      continue;
    }
    if (size.pin) {
      const pin = page.getByRole('button', { name: /^Pin / }).first();
      if (await pin.count()) await pin.click();
      await page.waitForTimeout(400);
    }
    await checkLayout(page, `${p.id} at ${size.tag}`, size.w <= 820, p.name);
    if (p.use) await p.use(page);
    await shot(page, `${size.tag}-${p.id}`);
    if (p.id === 'features') {
      await page.getByRole('tab', { name: /Play guide/ }).click();
      await page.waitForTimeout(250);
      await checkLayout(page, `play guide at ${size.tag}`, size.w <= 820, p.name);
      await shot(page, `${size.tag}-playbook`);
    }
    if (size.pin) {
      const unpin = page.getByRole('button', { name: /^Unpin / }).first();
      if (await unpin.count()) await unpin.click();
    }
  }
  await ctx.close();
}
for (const { size, p } of fallback) {
  const w = size.pin ? 560 : size.w;
  const { ctx, page } = await open({ w, h: size.h, lab: true });
  await labOpen(page, p.id);
  await checkLayout(page, `${p.id} in the lab at ${size.tag}`, w <= 820, p.name);
  if (p.use) await p.use(page);
  await shot(page, `${size.tag}-${p.id}-lab`);
  if (p.id === 'features') {
    await page.getByRole('tab', { name: /Play guide/ }).click();
    await page.waitForTimeout(250);
    await shot(page, `${size.tag}-playbook-lab`);
  }
  await ctx.close();
}
for (const theme of ['dark', 'grimoire']) {
  const { ctx, page } = await open({ w: 1280, h: 1300, theme });
  for (const p of PANELS) {
    try {
      await panelOpen(page, p.key, p.name);
    } catch (e) {
      ok(`open ${p.name} on the play screen in ${theme}`, false, firstLine(e));
      const lab = await open({ w: 1280, h: 1300, lab: true });
      await lab.page.goto(`${url}panels-lab.html?panel=${p.id}&theme=${theme}`, { waitUntil: 'networkidle' });
      await lab.page.waitForTimeout(500);
      if (p.use) await p.use(lab.page);
      await checkLayout(lab.page, `${p.id} in the lab in ${theme}`, false, p.name);
      await shot(lab.page, `1280-${theme}-${p.id}-lab`);
      await lab.ctx.close();
      continue;
    }
    if (p.use) await p.use(page);
    await checkLayout(page, `${p.id} in ${theme}`, false, p.name);
    await shot(page, `1280-${theme}-${p.id}`);
  }
  await ctx.close();
}

await browser.close();
await server.close();
for (const e of errors) console.log(`ERROR ${e}`);
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed${errors.length ? `, ${errors.length} page errors` : ''}${frames ? `; frames in ${path.relative(root, out)}` : ''}`);
process.exit(failed.length || errors.length ? 1 : 0);
