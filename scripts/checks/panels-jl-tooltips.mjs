// Headless behaviour check of the panel host, panels J (Campaign & Rulings) and L (Levels), the
// rule cards and search. No window is shown (Playwright, headless Chromium).
//
//   node scripts/checks/panels-jl-tooltips.mjs            every step, frames into
//                                                          docs/design/shots/m3/stage-b/panels-jl/ and .../tooltips/
//   node scripts/checks/panels-jl-tooltips.mjs --no-frames  the steps only
//   PORT=5204 (default) reuses a dev server on that port, otherwise starts its own.
//
// What it does, the way Charlie would, by keyboard and by pointer:
//   1. opens and closes each of the six panels by its key (I S F J L C); Escape closes one layer
//   2. at 1920 pins one panel and opens a second beside it (two inserts beside the sheet)
//   3. cycles a tracker segment (press, Shift+press)
//   4. types a session note, reloads, finds it; Z undoes it
//   5. flips a ruling where it shows (Incapacitated on: walking speed) and the max-HP house rule,
//      sees the number change on the sheet, undoes
//   6. previews level 8, applies it, sees max HP change, undoes
//   7. hovers a term for 280 ms and gets a card, goes four deep, pins, Escape one layer at a time;
//      presses a roll button and rests on it: no card pins itself
//   8. runs the search table (the same queries as tests/unit/search.ui.test.ts) through the UI
//   9. the layout and contrast checks inside the panels, cards and search (text under 11 px,
//      text wider than its box, text under 4.5:1), at 1280, 1920 and 390, in all three themes
// Exit code 1 when a step fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const frames = !process.argv.includes('--no-frames');
const outJL = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b', 'panels-jl');
const outTip = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b', 'tooltips');
mkdirSync(outJL, { recursive: true });
mkdirSync(outTip, { recursive: true });

const PORT = Number(process.env.PORT || 5204);
let server = null;
let url = `http://localhost:${PORT}/`;
if (!(await fetch(url).then((r) => r.ok).catch(() => false))) {
  server = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: true, open: false } });
  await server.listen();
  url = server.resolvedUrls.local[0];
}

const browser = await chromium.launch({ headless: true });
const errors = [];
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'pass' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
};

async function open({ w, h, theme = 'paper' }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820 });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('chk.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('chk.cleared', '1');
    }
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}: pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await setTheme(page, theme);
  await page.waitForTimeout(500);
  return { ctx, page };
}
async function setTheme(page, theme) {
  await page.keyboard.press('/');
  await page.keyboard.type(`${theme} theme`);
  await page.waitForTimeout(80);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
}
const shot = async (page, dir, name, full = false) => {
  if (!frames) return;
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: full });
};
const blurAll = (page) => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
const panelNames = (page) => page.$$eval('.insert', (els) => els.map((e) => e.getAttribute('aria-label')));
const sheetText = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);

/** Small text, clipped text and contrast inside the given roots (the panel, the cards, search). */
const audit = (page, roots) =>
  page.evaluate((roots) => {
    const res = { small: [], clipped: [], contrast: [] };
    const label = (el) => `${typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : el.tagName} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 36)}"`;
    const visible = (el) => {
      if (el.closest('[aria-hidden="true"]')) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
    };
    const rgb = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r, g, b, a };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const probe = document.createElement('style');
    probe.textContent = '*{pointer-events:auto!important}';
    document.head.append(probe);
    const seen = new Set();
    for (const el of document.querySelectorAll(roots.map((r) => `${r} *`).join(','))) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || !visible(el) || el.clientWidth <= 1 || el.closest('[cmdk-label], .sr-only')) continue;
      const cs = getComputedStyle(el);
      let scale = 1;
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const t = getComputedStyle(a).transform;
        if (!t || t === 'none') continue;
        const m = new DOMMatrixReadOnly(t);
        scale *= Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
      }
      const px = parseFloat(cs.fontSize) * scale;
      if (px < 10.95 && res.small.length < 20) res.small.push(`${px.toFixed(1)}px ${label(el)}`);
      const block = cs.display !== 'inline' && cs.display !== 'contents';
      if (block && el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'auto' && res.clipped.length < 20) res.clipped.push(`${el.scrollWidth} in ${el.clientWidth} ${label(el)}`);
      if (el.closest('button:disabled')) continue;
      const fg = rgb(cs.color);
      if (!fg || fg.a < 0.5 || Number(cs.opacity) < 0.9) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + Math.min(r.width / 2, 6);
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const stack = document.elementsFromPoint(x, y);
      if (!stack.length || !(stack[0] === el || el.contains(stack[0]) || stack[0].contains(el))) continue;
      let bg = null;
      for (const under of stack) {
        if (under !== el && el.contains(under)) continue;
        if (under instanceof SVGElement) break;
        const ub = getComputedStyle(under);
        const c = rgb(ub.backgroundColor);
        if (c && c.a > 0.9 && ub.backgroundImage === 'none') {
          bg = c;
          break;
        }
        if (ub.backgroundImage !== 'none') break;
      }
      if (!bg) continue;
      const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const key = label(el) + cs.color;
      if (ratio < 4.5 && !seen.has(key) && res.contrast.length < 20) {
        seen.add(key);
        res.contrast.push(`${ratio.toFixed(2)}:1 ${label(el)} ${cs.color} on rgb(${bg.r}, ${bg.g}, ${bg.b})`);
      }
    }
    probe.remove();
    return res;
  }, roots);
async function auditStep(page, name, roots) {
  const a = await audit(page, roots);
  const bad = [...a.small.map((s) => `small ${s}`), ...a.clipped.map((s) => `clipped ${s}`), ...a.contrast.map((s) => `contrast ${s}`)];
  ok(`${name}: type size, fit and contrast`, bad.length === 0, bad.length ? `\n      ${bad.join('\n      ')}` : '');
}

// ------------------------------------------------------------------------------------------------
// 1. the six panels by key, at 1280
// ------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  const keys = { i: 'Inventory', s: 'Spells', f: 'Features', j: 'Campaign', l: 'Levels', c: 'Classic sheet' };
  for (const [k, name] of Object.entries(keys)) {
    await blurAll(page);
    await page.keyboard.press(k);
    await page.waitForTimeout(450);
    const shown = await panelNames(page);
    const body = await page.$eval('.insert .insert__body', (e) => ({ pending: !!e.querySelector('.insert__pending'), text: e.textContent.trim().length })).catch(() => null);
    ok(`panel ${name} opens on ${k.toUpperCase()}`, shown.length === 1 && shown[0] === name && body && !body.pending && body.text > 40, `shown ${JSON.stringify(shown)} body ${JSON.stringify(body)}`);
    await blurAll(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    ok(`panel ${name} closes on Escape`, (await panelNames(page)).length === 0);
  }
  // Escape takes one layer at a time: a card over the panel goes first, then the panel
  await page.keyboard.press('l');
  await page.waitForTimeout(450);
  const term = page.locator('.insert .term, .sheet .term').first();
  if (await term.count()) {
    await term.click();
    await page.waitForTimeout(200);
    const tips1 = await page.locator('.tip').count();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok('Escape closes the card first, the panel stays', tips1 === 1 && (await page.locator('.tip').count()) === 0 && (await panelNames(page)).length === 1);
  } else ok('Escape closes the card first, the panel stays', false, 'no term in the Levels panel to open');
  await blurAll(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------
// 2-6. panel J and L behaviour at 1280, frames in three themes
// ------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  await page.keyboard.press('j');
  await page.waitForTimeout(500);
  await shot(page, outJL, '1280-campaign-paper');
  await auditStep(page, 'Campaign at 1280', ['.insert']);

  // 3. the tracker
  const seg = page.locator('.cj-seg').nth(2);
  const st = async () => seg.getAttribute('data-state');
  const s0 = await st();
  await seg.click();
  await page.waitForTimeout(120);
  const s1 = await st();
  await seg.click();
  await page.waitForTimeout(120);
  const s2 = await st();
  await seg.click({ modifiers: ['Shift'] });
  await page.waitForTimeout(120);
  const s3 = await st();
  ok('tracker segment cycles unfound → located → secured, Shift goes back', s0 === '0' && s1 === '1' && s2 === '2' && s3 === '1', `${s0} ${s1} ${s2} ${s3}`);
  await seg.click();
  await page.waitForTimeout(100);
  await shot(page, outJL, '1280-campaign-tracker');

  // 4. a session note: typed, saved as typed, undoable, survives a reload
  const noteSel = '.cj-note[data-big="true"] textarea';
  await page.locator(noteSel).click();
  await page.keyboard.type('Met the quartermaster at the docks. Owes us 40 gp.');
  await page.waitForTimeout(900);
  const state = await page.locator('.cj-note[data-big="true"] .cj-note__state').textContent();
  await blurAll(page);
  await page.keyboard.press('z');
  await page.waitForTimeout(250);
  const undone = await page.locator(noteSel).inputValue();
  ok('Z undoes the note', !undone.includes('Owes us 40 gp'), JSON.stringify(undone));
  await page.keyboard.press('Shift+Z');
  await page.waitForTimeout(250);
  ok('Shift+Z brings it back', (await page.locator(noteSel).inputValue()).includes('Owes us 40 gp'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  if (!(await page.locator('.cj').count())) {
    await blurAll(page);
    await page.keyboard.press('j');
    await page.waitForTimeout(450);
  }
  const kept = await page.locator(noteSel).inputValue().catch(() => '(panel not open)');
  ok('a typed note is saved as he types and survives a reload', kept.includes('Owes us 40 gp') && /Saved/.test(state ?? ''), `${JSON.stringify(kept)} state ${state}`);

  // 5. rulings: the house rule changes max HP on the sheet; a ruling in its situation changes speed
  const maxHp = () => page.evaluate(() => document.querySelector('.hp')?.textContent?.match(/\/\s*(\d+)/)?.[1] ?? null);
  const hp0 = await maxHp();
  const house = page.locator('.cj-rule--house').first();
  await house.scrollIntoViewIfNeeded();
  await house.locator('.cj-two').hover();
  await page.waitForTimeout(250);
  const previewText = await house.locator('.cj-rule__out').textContent().catch(() => '');
  await shot(page, outJL, '1280-rulings-house-preview');
  await house.locator('.cj-two__side[data-side="left"]').click();
  await page.waitForTimeout(300);
  const hp1 = await maxHp();
  ok('house rule preview names the change before the press', /Hit point maximum/.test(previewText ?? ''), JSON.stringify(previewText));
  ok('flipping the max-HP house rule changes max HP on the sheet', hp0 !== null && hp1 !== null && hp0 !== hp1, `${hp0} -> ${hp1}`);
  await blurAll(page);
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  ok('Z takes the flip back', (await maxHp()) === hp0, `${await maxHp()}`);

  // a situational ruling: with Incapacitated on, "Incapacitated sets speed to 0"
  await page.keyboard.press('/');
  await page.keyboard.type('incapacitated');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('/');
  await page.keyboard.type('incapacitated sets speed');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  const card = page.locator('.cj-rule[data-focus="true"]');
  const found = await card.count();
  let speedChange = '';
  if (found) {
    await card.locator('.cj-two').hover();
    await page.waitForTimeout(250);
    speedChange = (await card.locator('.cj-rule__out').textContent().catch(() => '')) ?? '';
    await shot(page, outJL, '1280-rulings-situational-preview');
    await card.locator('.cj-two__side[data-side="left"]').click();
    await page.waitForTimeout(300);
    await shot(page, outJL, '1280-rulings-flipped');
  }
  ok('search opens the Campaign panel on that ruling', found === 1);
  ok('a situational ruling shows the speed it changes', /speed/i.test(speedChange), JSON.stringify(speedChange));
  await blurAll(page);
  await page.keyboard.press('z');
  await page.waitForTimeout(200);
  await page.keyboard.press('z');
  await page.waitForTimeout(200);

  for (const theme of ['dark', 'grimoire']) {
    await setTheme(page, theme);
    await page.locator('.cj-nav__btn').first().click();
    await page.waitForTimeout(400);
    await shot(page, outJL, `1280-campaign-${theme}`);
    await auditStep(page, `Campaign at 1280 (${theme})`, ['.insert']);
    await page.locator('.cj-nav__btn', { hasText: 'Rulings' }).click();
    await page.waitForTimeout(600);
    await shot(page, outJL, `1280-rulings-${theme}`);
  }
  await setTheme(page, 'paper');
  await page.locator('.cj-nav__btn', { hasText: 'Rulings' }).click();
  await page.waitForTimeout(600);
  await shot(page, outJL, '1280-rulings-paper');
  await auditStep(page, 'Rulings at 1280', ['.insert']);

  // 6. levels
  await blurAll(page);
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  const hpA = await maxHp();
  await shot(page, outJL, '1280-levels-paper');
  await auditStep(page, 'Levels at 1280', ['.insert']);
  const prevTo = await page.locator('.lv-prev__to').textContent();
  const prevHp = await page.locator('.lv-delta').first().textContent();
  ok('Levels previews the next level (8) with max HP before applying', prevTo?.trim() === '8' && /→/.test(prevHp ?? ''), `${prevTo} ${prevHp}`);
  await page.locator('.lv-apply__btn').click();
  await page.waitForTimeout(500);
  const hpB = await maxHp();
  const lvNow = await page.locator('.lv-ladder__now b').textContent();
  ok('Apply sets level 8 and the sheet shows the new max HP', lvNow?.trim() === '8' && hpA !== hpB, `level ${lvNow}, max HP ${hpA} -> ${hpB}`);
  await shot(page, outJL, '1280-levels-applied');
  // by keyboard: pick level 7 with ↑ and press Enter to go back down
  // (the ladder runs 1 to 20, and focusing a rung selects it: focus level 8, then ↑ to 7)
  await page.locator('.lv-rung[data-current="true"] .lv-rung__btn').focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const lvDown = await page.locator('.lv-ladder__now b').textContent();
  ok('going back down by keyboard (level 7, Enter) works', lvDown?.trim() === '7', `level ${lvDown}`);
  await blurAll(page);
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  ok('Z undoes going down (back to 8)', (await page.locator('.lv-ladder__now b').textContent())?.trim() === '8');
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  ok('Z again undoes the level up (back to 7)', (await page.locator('.lv-ladder__now b').textContent())?.trim() === '7' && (await maxHp()) === hpA);
  for (const theme of ['dark', 'grimoire']) {
    await setTheme(page, theme);
    await page.waitForTimeout(300);
    await shot(page, outJL, `1280-levels-${theme}`);
    await auditStep(page, `Levels at 1280 (${theme})`, ['.insert']);
  }
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------
// 2. pinning at 1920: one pinned, a second opened beside it
// ------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await open({ w: 1920, h: 1080 });
  await page.keyboard.press('j');
  await page.waitForTimeout(450);
  await page.locator('.insert button', { hasText: /^Pin$/ }).click();
  await page.waitForTimeout(200);
  await blurAll(page);
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  const names = await panelNames(page);
  const beside = await page.$eval('.desk', (e) => e.getAttribute('data-beside'));
  const sheetW = await page.$eval('.sheet', (e) => Math.round(e.getBoundingClientRect().width));
  // Below TWO_MIN_WIDTH (2300, src/ui/panels/PanelHost.tsx) the pinned panel keeps the column beside
  // the sheet and a second panel comes over the sheet's side column, so the table keeps its width.
  const overLv = await page.$eval('.insert[aria-label="Levels"]', (e) => e.getAttribute('data-beside')).catch(() => null);
  ok('at 1920 one panel pinned beside the sheet and a second over its side column', names.length === 2 && names.includes('Campaign') && names.includes('Levels') && beside === '1' && overLv === 'false', `${JSON.stringify(names)} beside=${beside} levels beside=${overLv} sheet ${sheetW}px`);
  ok('the sheet keeps at least 960 px beside two panels', sheetW >= 960, `${sheetW}px`);
  await shot(page, outJL, '1920-two-pinned');
  await auditStep(page, 'two panels at 1920', ['.insert']);
  await blurAll(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  const after = await panelNames(page);
  ok('Escape closes the open panel and the pinned one stays', after.length === 1 && after[0] === 'Campaign', JSON.stringify(after));
  await shot(page, outJL, '1920-one-pinned');
  await page.locator('.insert button', { hasText: /^Pinned$/ }).click();
  await page.waitForTimeout(200);
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------
// 390: one column
// ------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await open({ w: 390, h: 844 });
  for (const [k, name] of [
    ['j', 'campaign'],
    ['l', 'levels'],
  ]) {
    await blurAll(page);
    await page.keyboard.press(k);
    await page.waitForTimeout(500);
    await shot(page, outJL, `390-${name}`);
    await auditStep(page, `${name} at 390`, ['.insert']);
    const over = await page.$eval('.insert', (e) => e.scrollWidth - e.clientWidth);
    ok(`${name} at 390 has no sideways scroll`, over <= 1, `${over}px`);
    if (name === 'campaign') {
      await page.locator('.cj-nav__btn', { hasText: 'Rulings' }).click();
      await page.waitForTimeout(600);
      await shot(page, outJL, '390-rulings');
      await auditStep(page, 'rulings at 390', ['.insert']);
    }
    await blurAll(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------
// 7. rule cards: 280 ms, four deep, pinned, Escape one at a time; pressing a roll never pins
// ------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  // a roll button (a control that acts when pressed): its card opens after 280 ms of pointing
  const roll = page.locator('[data-roll^="skill:"]').first();
  await roll.scrollIntoViewIfNeeded();
  const box = await roll.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  const early = await page.locator('.tip').count();
  await page.waitForTimeout(200);
  const late = await page.locator('.tip').count();
  ok('a control opens its card after 280 ms (not at 200 ms, by 400 ms)', early === 0 && late === 1, `at 200ms ${early}, at 400ms ${late}`);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  // press it and keep pointing: the card never comes up and never pins
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(60);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(1300);
  const pinned = await page.locator('.tip[data-locked="true"]').count();
  const anyTip = await page.locator('.tip').count();
  ok('pressing a roll button and resting on it pins no card', pinned === 0 && anyTip === 0, `cards ${anyTip}, pinned ${pinned}`);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  await blurAll(page);
  await page.keyboard.press('Escape');

  // four deep through text terms: depth-first through the terms inside each card until a chain
  // four deep is open (the first card a plain hover, then each pinned by a click)
  const deeper = async (d) => {
    if (d === 4) return true;
    const inner = page.locator(`.tip[data-depth="${d - 1}"] .term`);
    const m = Math.min(await inner.count(), 8);
    for (let j = 0; j < m; j++) {
      // the parent card may have closed (a term that is itself a control): try the next start
      if (!(await inner.nth(j).count())) return false;
      await inner.nth(j).click();
      await page.waitForTimeout(170);
      if ((await page.locator('.tip').count()) === d + 1 && (await deeper(d + 1))) return true;
      while ((await page.locator('.tip').count()) > d) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(80);
      }
    }
    return false;
  };
  let start = null;
  let d1 = 0;
  const candidates = page.locator('.sheet .term');
  const n = Math.min(await candidates.count(), 40);
  for (let i = 0; i < n && !start; i++) {
    const t = candidates.nth(i);
    if (!(await t.isVisible())) continue;
    // a card's [?] on the table shows only while its card is pointed at: start from terms on show
    if (await t.evaluate((e) => getComputedStyle(e).pointerEvents === 'none' || getComputedStyle(e).opacity === '0')) continue;
    await t.scrollIntoViewIfNeeded();
    await t.hover();
    await page.waitForTimeout(260);
    d1 = Math.max(d1, await page.locator('.tip').count());
    await t.click();
    await page.waitForTimeout(150);
    if (await deeper(1)) start = t;
    else
      while ((await page.locator('.tip').count()) > 0) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(80);
      }
  }
  const depth = await page.locator('.tip').count();
  const locked = await page.locator('.tip[data-locked="true"]').count();
  const trail = await page.locator('.tip[data-depth="3"] .tip__trail li').count().catch(() => 0);
  ok('a term opens its card on hover', d1 >= 1);
  ok('cards nest four deep, each pinned, with the lineage on the deepest', depth === 4 && locked === 4 && trail === 4, `depth ${depth}, pinned ${locked}, lineage ${trail}`);
  await shot(page, outTip, '1280-four-deep');
  await auditStep(page, 'rule cards', ['.tip-layer']);
  const counts = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(160);
    counts.push(await page.locator('.tip').count());
  }
  ok('Escape closes one card per press, deepest first', counts.join(',') === '3,2,1,0', counts.join(','));

  // the brief's named terms each open a card: an attack name's [?], a feature, a pool, a derived number
  const named = [];
  for (const sel of ['.ac .term, .ac__emblem', '[data-roll="initiative"]', '.term:has-text("War Caster")', '.term:has-text("Fey Ancestry")']) {
    const el = page.locator(sel).first();
    if (!(await el.count())) {
      named.push(`${sel}: not on screen`);
      continue;
    }
    await el.scrollIntoViewIfNeeded();
    await el.hover();
    await page.waitForTimeout(450);
    const title = await page.locator('.tip .tip__title').first().textContent().catch(() => null);
    named.push(`${sel}: ${title ?? 'NO CARD'}`);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
  }
  ok('derived numbers and features open cards', !named.some((n) => n.includes('NO CARD')), named.join(' | '));
  for (const theme of ['dark', 'grimoire']) {
    await setTheme(page, theme);
    if (!start) break;
    await start.scrollIntoViewIfNeeded();
    await start.click();
    await page.waitForTimeout(150);
    const inner = page.locator('.tip[data-depth="0"] .term').first();
    if (await inner.count()) await inner.click();
    await page.waitForTimeout(100);
    await page.waitForTimeout(250);
    await shot(page, outTip, `1280-cards-${theme}`);
    await auditStep(page, `rule cards (${theme})`, ['.tip-layer']);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------
// 8. search through the UI: the table, then a dice formula
// ------------------------------------------------------------------------------------------------
{
  const TABLE = [
    ['rapier', '+1 Rapier'],
    ['booming', 'Booming Blade'],
    ['green', 'Green-Flame Blade'],
    ['mind sliver', 'Mind Sliver'],
    ['bow', 'Longbow'],
    ['thrown dagger', 'Silvered Dagger (thrown)'],
    ['stealth', 'Stealth'],
    ['perc', 'Perception'],
    ['init', 'Initiative'],
    ['dex save', 'Dexterity save'],
    ['short rest', 'Short rest'],
    ['rest', 'Short rest'],
    ['second wind', 'Second Wind'],
    ['hide', 'Cunning Action: Hide'],
    ['shield', 'Shield from'],
    ['potion', 'Potion of Healing'],
    ['prone', 'Prone'],
    ['advantage', 'Roll mode: Advantage'],
    ['war caster', 'War Caster'],
    ['levels', 'Levels'],
    ['rulings', 'Rulings'],
    ['grimoire', 'Grimoire theme'],
    ['d20', 'Roll 1d20'],
    ['2d6', 'Roll 2d6'],
    ['level 8', 'Level 8'],
  ];
  const { ctx, page } = await open({ w: 1280, h: 1300 });
  const wrong = [];
  for (const [q, want] of TABLE) {
    await page.keyboard.press('/');
    await page.waitForTimeout(60);
    await page.keyboard.type(q);
    await page.waitForTimeout(90);
    const sel = await page.locator('.search__row[data-selected="true"] .search__title').first().textContent().catch(() => null);
    if (!sel || !sel.startsWith(want)) wrong.push(`"${q}" -> ${sel}, want ${want}`);
    if (q === 'shield') {
      await shot(page, outTip, '1280-search-shield');
      await auditStep(page, 'search', ['.search']);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
  }
  ok(`search: the selected row is the one he means (${TABLE.length - wrong.length}/${TABLE.length})`, wrong.length === 0, wrong.join(' | '));
  // Enter acts: a dice formula rolls; a condition toggles
  await page.keyboard.press('/');
  await page.keyboard.type('prone');
  await page.waitForTimeout(80);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('/');
  await page.keyboard.type('prone');
  await page.waitForTimeout(100);
  const proneNow = await page.locator('.search__row[data-selected="true"] .search__value').first().textContent();
  await page.keyboard.press('Escape');
  ok('Enter on a search row acts (Prone set)', proneNow === 'On', JSON.stringify(proneNow));
  await page.keyboard.press('z');
  for (const theme of ['dark', 'grimoire']) {
    await setTheme(page, theme);
    await page.keyboard.press('/');
    await page.keyboard.type('sh');
    await page.waitForTimeout(150);
    await shot(page, outTip, `1280-search-${theme}`);
    await auditStep(page, `search (${theme})`, ['.search']);
    await page.keyboard.press('Escape');
  }
  await ctx.close();
  const { ctx: c2, page: p2 } = await open({ w: 390, h: 844 });
  await p2.keyboard.press('/');
  await p2.keyboard.type('rapier');
  await p2.waitForTimeout(150);
  await shot(p2, outTip, '390-search');
  await c2.close();
}

await browser.close();
if (server) await server.close();
const failed = results.filter((r) => !r.pass);
if (errors.length) console.log(`\npage errors:\n  ${errors.slice(0, 20).join('\n  ')}`);
console.log(`\n${results.length - failed.length}/${results.length} steps pass${errors.length ? `, ${errors.length} page errors` : ''}`);
process.exit(failed.length || errors.length ? 1 : 0);
