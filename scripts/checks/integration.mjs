// Integration check (Milestone 3, stage B): one whole fight and one round of editing, the way
// Charlie plays, keyboard first, on his real default character. Headless only.
//
//   node scripts/checks/integration.mjs            (steps + frames)
//   node scripts/checks/integration.mjs --no-frames
//
// Steps: roll mode, attack, critical hit, damage, rider, copy the DM line, take damage to 0,
// death saves, heal, short rest with hit dice, each panel by key, add an item, cast from the Ring,
// flip a ruling, preview a level, edit an ability score, undo ten steps; then a reload.
// Each step prints PASS/FAIL and the time from key to the screen answering. Frames go to
// docs/design/shots/m3/stage-b/ (1280 x 1300 rest/armed/crit/zero/edit/panels, 960 x 1040,
// 2560 x 1440 with two panels pinned, 390 x 844).
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b');
const frames = !process.argv.includes('--no-frames');
mkdirSync(out, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 5220, strictPort: false, open: false, hmr: false, watch: { ignored: ['**/*'] } } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ headless: true });
const errors = [];
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function open({ w, h, theme = 'paper' }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('int.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('int.cleared', '1');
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
    const mr = Math.random;
    Math.random = () => {
      const next = window.__faces.shift();
      return next ? (next[0] - 0.5) / next[1] : mr();
    };
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}: pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(url) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('ws:')) errors.push(`outside request: ${u}`);
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  return { ctx, page };
}

const sheet = (page) => page.evaluate(() => {
  const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
  return v?.character ?? v;
});
const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
const faces = (page, list) => page.evaluate((l) => (window.__faces = l), list);
const settle = (page, ms = 1100) => page.waitForTimeout(ms);
const blurAll = (page) => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
const panelNames = (page) => page.$$eval('.insert', (els) => els.map((e) => e.getAttribute('aria-label')));
const shot = async (page, name, full = false) => {
  if (frames) await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: full });
};
/** Time from a key to a condition being true on the page, in ms (null if it never is within 3 s). */
async function timed(page, press, cond, arg) {
  const t0 = Date.now();
  await press();
  try {
    await page.waitForFunction(cond, arg, { timeout: 3000, polling: 16 });
    return Date.now() - t0;
  } catch {
    return null;
  }
}
const damageBox = (page) => page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });

// ================================================================== one whole fight, 1280 x 1300
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  await shot(page, '1280-rest');
  const pageH = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.querySelector('.sheet')?.scrollHeight ?? 0, document.querySelector('.sheet__frame')?.getBoundingClientRect().height ?? 0));
  ok('page height at 1280 (target: about one screen)', pageH <= 1700, `${pageH} px`);

  // roll mode
  // (the table: the By hand chip under the disc answers, src/ui/table/Situation.tsx)
  let ms = await timed(page, () => page.keyboard.press('a'), () => document.querySelector('.sit .fact--hand[aria-keyshortcuts="A"]')?.getAttribute('aria-pressed') === 'true');
  ok('A arms advantage and the chip answers', ms !== null, `${ms} ms`);
  await page.waitForTimeout(300);
  await shot(page, '1280-armed');

  // a critical hit: three d20, a natural 20 kept
  await faces(page, [[20, 20], [4, 20], [9, 20]]);
  ms = await timed(page, () => page.keyboard.press('q'), () => document.querySelector('.ev') && /20/.test(document.querySelector('.ev')?.textContent ?? ''));
  await settle(page, 1400);
  let u = await ui(page);
  ok('Q rolls the first attack; natural 20 is a critical hit', u.lastRoll?.kind === 'd20' && (u.lastRoll?.natural === 20 || (u.lastRoll?.dice ?? []).some((d) => d.value === 20 || d === 20)) , `${ms} ms, ${JSON.stringify(u.lastRoll?.dice)}`);
  const critCover = await page.evaluate(() => {
    const burst = document.querySelector('.crit, .burst, [data-crit="true"] .sun__burst');
    const name = document.querySelector('.sun__name, .sun__title, .disc__name');
    if (!burst || !name) return 'n/a';
    const a = burst.getBoundingClientRect();
    const b = name.getBoundingClientRect();
    const overlap = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
    return overlap ? `overlap (burst ${Math.round(a.top)}-${Math.round(a.bottom)}, name ${Math.round(b.top)}-${Math.round(b.bottom)})` : 'clear';
  });
  console.log(`      crit burst vs attack name: ${critCover}`);
  await shot(page, '1280-crit');

  // damage: Enter rolls the attack's damage (doubled dice)
  await page.keyboard.press('Enter');
  await settle(page);
  u = await ui(page);
  ok('Enter rolls the damage of the critical hit', u.lastRoll?.kind === 'damage', `${u.lastRoll?.title} = ${u.lastRoll?.total}`);
  await shot(page, '1280-crit-damage');

  // a rider: Booming Blade, Enter, R. On the table the rapier spent this turn's action, so the
  // turn ends and the next starts first (N, N), as at the table.
  await page.keyboard.press('n');
  await settle(page, 500);
  await page.keyboard.press('n');
  await settle(page, 500);
  await page.keyboard.press('w');
  await settle(page, 700);
  await page.keyboard.press('Enter');
  await settle(page, 700);
  await page.keyboard.press('r');
  await settle(page, 700);
  u = await ui(page);
  ok('W, Enter, R: Booming Blade damage and its rider', /booming blade/i.test(u.lastRoll?.title ?? ''), u.lastRoll?.title);

  // copy the DM line
  await page.keyboard.press('m');
  await page.waitForTimeout(250);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  ok('M copies the DM line', /Booming Blade/i.test(clip), clip.slice(0, 120));

  // take damage until 0
  const box = damageBox(page);
  for (const n of [20, 25, 40]) {
    await box.fill(String(n));
    await box.press('Enter');
    await settle(page, 400);
  }
  let c = await sheet(page);
  ok('damage in three hits takes him to 0', c.vitals.hp === 0, `hp ${c.vitals.hp}`);
  await settle(page, 600);
  await shot(page, '1280-zero');
  ok('at 0 the death save plate shows', (await page.locator('.ds').count()) === 1);

  // death saves by the key 0
  await blurAll(page);
  for (let i = 0; i < 2; i++) {
    await faces(page, [[14, 20]]);
    await page.keyboard.press('0');
    await settle(page, 500);
  }
  c = await sheet(page);
  ok('0 rolls death saves (two passes)', c.vitals.deathSaves?.successes === 2, JSON.stringify(c.vitals.deathSaves));
  await shot(page, '1280-zero-saves');

  // heal
  await box.fill('12');
  await box.press('Shift+Enter');
  await settle(page, 500);
  c = await sheet(page);
  ok('Shift+Enter heals him off 0', c.vitals.hp === 12, `hp ${c.vitals.hp}`);

  // short rest with hit dice
  await page.getByRole('button', { name: /^Rest:/ }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press('1');
  await page.waitForTimeout(150);
  await page.keyboard.press('2');
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter');
  await settle(page, 500);
  c = await sheet(page);
  ok('a short rest spends two hit dice and heals', c.vitals.hp > 12 && (await page.locator('.rest').count()) === 0, `hp ${c.vitals.hp}`);

  // each panel by its key
  const keys = { i: 'Inventory', s: 'Spells', f: 'Features', j: 'Campaign', l: 'Levels', c: 'Classic sheet' };
  for (const [k, name] of Object.entries(keys)) {
    await blurAll(page);
    ms = await timed(page, () => page.keyboard.press(k), (n) => [...document.querySelectorAll('.insert')].some((e) => e.getAttribute('aria-label') === n), name);
    await page.waitForTimeout(500);
    ok(`panel ${name} opens on ${k.toUpperCase()}`, ms !== null, `${ms} ms`);
    await shot(page, `1280-panel-${name.toLowerCase().replace(/\s+/g, '-')}`);
    await blurAll(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
  }

  // add an item
  await blurAll(page);
  await page.keyboard.press('i');
  await page.waitForTimeout(500);
  await page.locator('.inv-bar__add').click();
  await page.getByLabel('Name', { exact: true }).fill('Brass Lantern');
  const weight = page.getByRole('textbox', { name: 'Weight of one' });
  await weight.fill('2');
  await weight.press('Tab');
  await page.locator('.inv-add').getByRole('button', { name: 'Add item' }).click();
  await page.waitForTimeout(400);
  c = await sheet(page);
  ok('an item is added from the Inventory panel', c.items.some((i) => i.name === 'Brass Lantern'));
  await blurAll(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // cast from the Ring
  await blurAll(page);
  await page.keyboard.press('s');
  await page.waitForTimeout(500);
  const ringN = async () => (await sheet(page)).items.find((i) => i.id === 'ring-of-spell-storing')?.storage?.stored?.length;
  const r0 = await ringN();
  await page.locator('[data-spell="shield"] [data-source="ring:ring-of-spell-storing"]').click();
  await page.waitForTimeout(400);
  ok('Shield cast from the Ring takes one stored spell', (await ringN()) === r0 - 1, `${r0} -> ${await ringN()}`);
  await blurAll(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // flip a ruling (the max-HP house rule) and see the sheet change
  const maxHp = () => sheet(page).then((x) => x.vitals.maxHp);
  await blurAll(page);
  await page.keyboard.press('j');
  await page.waitForTimeout(500);
  const rulingsBefore = JSON.stringify(await sheet(page));
  const rule = page.locator('.cj-rule:not(.cj-rule--house)').first();
  await rule.scrollIntoViewIfNeeded();
  await rule.locator('.cj-two').hover();
  await page.waitForTimeout(250);
  await rule.locator('.cj-two__side[data-side="left"]').click();
  await page.waitForTimeout(300);
  if (JSON.stringify(await sheet(page)) === rulingsBefore) {
    await rule.locator('.cj-two__side[data-side="right"]').click();
    await page.waitForTimeout(300);
  }
  const rulingsAfter = JSON.stringify(await sheet(page));
  ok('a ruling flips from the Campaign panel', rulingsBefore !== rulingsAfter);
  await shot(page, '1280-ruling-flipped');
  await blurAll(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // preview a level
  await blurAll(page);
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  const prevTo = await page.locator('.lv-prev__to').textContent().catch(() => null);
  ok('Levels previews the next level', prevTo?.trim() === '8', `to ${prevTo}`);
  await blurAll(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // edit an ability score
  await blurAll(page);
  await page.keyboard.press('F2');
  await page.waitForTimeout(400);
  await shot(page, '1280-edit');
  const dex0 = (await sheet(page)).abilities.DEX;
  const dex = page.getByRole('textbox', { name: 'Dexterity score', exact: true }).or(page.getByRole('spinbutton', { name: 'Dexterity score', exact: true }));
  await dex.fill(String(dex0 + 1));
  await dex.press('Enter');
  await page.waitForTimeout(400);
  ok('F2, then the Dexterity score is edited', (await sheet(page)).abilities.DEX === dex0 + 1);
  // a custom attack, added in edit mode under the attack rows
  await page.locator('.atkedit .ek-add').last().click();
  await page.waitForTimeout(200);
  await page.locator('.atkedit form').getByLabel(/^Name/).first().fill('Handaxe');
  const dmgField = page.locator('.atkedit form').getByLabel(/^Damage/).first();
  await dmgField.fill('1d6+4');
  await dmgField.press('Tab');
  await page.locator('.atkedit form').getByRole('button', { name: 'Add attack' }).click();
  await page.waitForTimeout(400);
  ok('a custom attack is added in edit mode', (await sheet(page)).attacks.some((a) => a.name === 'Handaxe' && a.custom?.damage === '1d6+4'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await blurAll(page);
  await page.keyboard.press('F2');
  await page.waitForTimeout(300);

  // undo ten steps
  const before = await sheet(page);
  let undone = 0;
  for (let i = 0; i < 10; i++) {
    await blurAll(page);
    const b = page.getByRole('button', { name: /^Undo/ });
    if (await b.isDisabled()) break;
    await page.keyboard.press('z');
    await page.waitForTimeout(120);
    undone++;
  }
  const after = await sheet(page);
  ok('Z undoes ten steps', undone === 10 && JSON.stringify(before) !== JSON.stringify(after), `${undone} undone; DEX ${before.abilities.DEX} -> ${after.abilities.DEX}, ring ${before.items.find((i) => i.id === 'ring-of-spell-storing')?.storage?.stored?.length} -> ${after.items.find((i) => i.id === 'ring-of-spell-storing')?.storage?.stored?.length}`);
  // the stage's event (the table's outcome): the title and total it shows
  const stageNow = () => page.evaluate(() => `${document.querySelector('.ev__title')?.textContent ?? ''}|${document.querySelector('.sun__total')?.textContent ?? ''}`);
  await page.waitForTimeout(600);
  const strip = await stageNow();

  // reload brings the same state back
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const reloaded = await sheet(page);
  ok('a reload brings the same character back', JSON.stringify(reloaded.vitals) === JSON.stringify(after.vitals) && reloaded.abilities.DEX === after.abilities.DEX);
  await page.waitForTimeout(600);
  const strip2 = await stageNow();
  ok('a reload brings the same roll back on the stage', strip === strip2 && strip !== '|', `${strip} / ${strip2}`);
  await ctx.close();
}

// ================================================================== other sizes and themes
for (const theme of ['dark', 'grimoire']) {
  const { ctx, page } = await open({ w: 1280, h: 1300, theme });
  await shot(page, `1280-rest-${theme}`);
  await page.keyboard.press('q');
  await settle(page);
  await shot(page, `1280-hit-${theme}`);
  await ctx.close();
}
{
  const { ctx, page } = await open({ w: 960, h: 1040 });
  await shot(page, '960-rest');
  await page.keyboard.press('q');
  await settle(page);
  await shot(page, '960-hit');
  await ctx.close();
}
{
  const { ctx, page } = await open({ w: 2560, h: 1440 });
  await page.keyboard.press('j');
  await page.waitForTimeout(500);
  await page.locator('.insert button', { hasText: /^Pin$/ }).click().catch(() => {});
  await page.waitForTimeout(300);
  await blurAll(page);
  await page.keyboard.press('l');
  await page.waitForTimeout(600);
  const names = await panelNames(page);
  ok('2560: two panels beside the sheet', names.length === 2, JSON.stringify(names));
  await shot(page, '2560-two-pinned');
  await ctx.close();
}
{
  const { ctx, page } = await open({ w: 390, h: 844 });
  await shot(page, '390-rest');
  await shot(page, '390-rest-full', true);
  await ctx.close();
}

await browser.close();
await server.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
if (errors.length) console.log(`errors:\n  ${[...new Set(errors)].join('\n  ')}`);
process.exit(failed.length || errors.length ? 1 : 0);
