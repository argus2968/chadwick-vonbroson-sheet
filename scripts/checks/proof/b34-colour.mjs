// Proof, BRIEF-M3 section 3: frames of each theme on the built single file (from disk), the
// territory tokens of each theme (for the pixel share), named assignments by territory attribute,
// every surface per theme (panels, tooltip, search, classic), and small-text contrast on the whole
// page and each surface. Headless, fresh context per theme. Output: docs/design/shots/m3/proof/brief-3-4/
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'brief-3-4');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const report = {};
const contrast = (page, scope) => page.evaluate((scope) => {
  const res = [];
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const probe = document.createElement('style'); probe.textContent = '*{pointer-events:auto!important}'; document.head.append(probe);
  const seen = new Set();
  for (const el of document.querySelectorAll(scope)) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own || el.closest('[aria-hidden="true"], .sr-only, .sun, .verdict, .imp, button:disabled, [aria-disabled="true"]')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.9) continue;
    if (parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)) continue; // large text
    const fg = rgb(cs.color); if (!fg || fg.a < 0.5) continue;
    const x = r.left + Math.min(r.width / 2, 6), y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const stack = document.elementsFromPoint(x, y).filter((e) => !e.matches('.tip-layer, .fx-layer, .fx-layer *') || e.closest('.tip'));
    if (!stack.length || !(stack[0] === el || el.contains(stack[0]) || stack[0].contains(el))) continue;
    let bg = null;
    for (const under of stack) {
      if (under !== el && el.contains(under)) continue;
      if (under instanceof SVGElement) break;
      const ub = getComputedStyle(under); const c = rgb(ub.backgroundColor);
      if (c && c.a > 0.9 && ub.backgroundImage === 'none') { bg = c; break; }
      if (ub.backgroundImage !== 'none' && !ub.backgroundImage.startsWith('url')) break;
    }
    if (!bg) { res.unmeasured = (res.unmeasured ?? 0) + 1; continue; }
    res.measured = (res.measured ?? 0) + 1;
    const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const key = el.className + cs.color;
    if (ratio < 4.5 && !seen.has(key)) { seen.add(key); res.push(`${ratio.toFixed(2)}:1 .${String(el.className).split(' ')[0]} "${el.textContent.trim().slice(0, 30)}" ${parseFloat(cs.fontSize)}px ${cs.color} on rgb(${bg.r},${bg.g},${bg.b})`); }
  }
  probe.remove();
  return { measured: res.measured ?? 0, unmeasured: res.unmeasured ?? 0, fails: [...res] };
}, scope);
for (const theme of ['paper', 'dark', 'grimoire']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) errs.push('outside request ' + u); });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1200);
  const r = (report[theme] = { errs });
  r.htmlTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  r.themeButtons = await page.locator('button.tool', { hasText: '' }).evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')).filter((x) => /theme/i.test(x ?? '')));
  r.tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement); const o = {};
    for (const t of ['offence', 'defence', 'signal', 'heal', 'arcane']) for (const k of ['ink', 'hot', 'lit']) o[`${t}-${k}`] = cs.getPropertyValue(`--${t}-${k}`).trim();
    o.bodyBg = getComputedStyle(document.body).backgroundColor;
    return o;
  });
  // where each named assignment sits: the territory of the nearest marked ancestor
  r.assign = await page.evaluate(() => {
    const find = (sel, txt) => [...document.querySelectorAll(sel)].find((e) => !txt || new RegExp(txt, 'i').test((e.getAttribute('aria-label') ?? '') + ' ' + e.textContent));
    const terr = (e) => e?.closest('[data-territory]')?.dataset.territory ?? (e ? 'none' : 'missing');
    const q = {
      'Second Wind card': find('.tile__press', 'Second Wind'),
      'Raven Queen card': find('.tile__press', 'Raven Queen'),
      'Heal button': find('button', '^Heal$'),
      'Temp HP field': document.querySelector('input[aria-label="Temporary hit points"]'),
      'Potion Drink (Superior Healing)': find('.qi__main', 'Superior Healing'),
      'Concentration': document.querySelector('.conc__btn'),
      'Ring pool pip': find('.pip', 'stored'),
      'Sorcerer slot pip': find('.pip', 'Sorcerer Slots'),
      'Mind Sliver to-hit': find('.atk__go', 'Mind Sliver'),
      'Rapier to-hit': find('.atk__go', '\\+1 Rapier'),
      'AC emblem': document.querySelector('.ac__emblem'),
      'Shield reaction slot': find('.src', 'Shield from slot'),
      'Absorb Elements source': find('.src', 'Absorb Elements from ring'),
      'Damage button': find('button', '^Damage$'),
      'Clockwork pool pip': find('.pip', 'Clockwork'),
      'Masque Charm pip': find('.pip', 'Masque'),
      'Lucky pip': find('.pip', 'Lucky'),
      'Hit dice stub': document.querySelector('.stub'),
      'Uncanny Dodge Use': find('.btn', '^Use$'),
    };
    const o = {};
    for (const [k, e] of Object.entries(q)) {
      if (!e) { o[k] = 'missing'; continue; }
      const cs = getComputedStyle(e);
      o[k] = `${terr(e)} bg ${cs.backgroundColor} fg ${cs.color}`;
    }
    return o;
  });
  await page.screenshot({ path: path.join(out, `${theme}-1280-rest.png`) });
  r.restContrast = await contrast(page, 'body *');
  // full page contrast: stretch the window to the page
  const h = await page.evaluate(() => (document.querySelector('.app') ?? document.documentElement).scrollHeight);
  r.pageHeight = h;
  await page.setViewportSize({ width: 1280, height: h });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, `${theme}-1280-fullpage.png`) });
  r.fullContrast = await contrast(page, 'body *');
  await page.setViewportSize({ width: 1280, height: 1300 });
  await page.waitForTimeout(300);
  // each panel
  r.panels = {};
  for (const [k, name] of [['i', 'inventory'], ['s', 'spells'], ['f', 'features'], ['j', 'campaign'], ['l', 'levels'], ['c', 'classic']]) {
    await page.keyboard.press(k);
    await page.waitForTimeout(900);
    await page.mouse.move(2, 2);
    await page.screenshot({ path: path.join(out, `${theme}-panel-${name}.png`) });
    const ins = page.locator('.insert').first();
    const info = await ins.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, font: getComputedStyle(el.querySelector('h2,h3,[class*=title]') ?? el).fontFamily.slice(0, 40), text: el.innerText.slice(0, 80).replace(/\s+/g, ' ') })).catch((e) => ({ err: String(e).slice(0, 80) }));
    info.contrast = await contrast(page, '.insert *');
    r.panels[name] = info;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  // a tooltip: hover a rule term, nested
  const term = page.locator('span.term', { hasText: 'War Caster' }).first();
  await term.scrollIntoViewIfNeeded();
  await term.hover();
  await page.waitForTimeout(700);
  r.tip = await page.locator('.tip').first().evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, font: getComputedStyle(el).fontFamily.slice(0, 40), text: el.innerText.slice(0, 120).replace(/\s+/g, ' ') })).catch(() => 'no tip');
  r.tipContrast = await contrast(page, '.tip *');
  await page.screenshot({ path: path.join(out, `${theme}-tip.png`) });
  await page.mouse.move(2, 2);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 0));
  // search
  await page.keyboard.press('/');
  await page.waitForTimeout(500);
  await page.keyboard.type('theme');
  await page.waitForTimeout(500);
  r.search = await page.evaluate(() => { const d = document.querySelector('[role=dialog], .search, .srch'); return d ? { cls: d.className, bg: getComputedStyle(d).backgroundColor, text: d.innerText.slice(0, 300).replace(/\s+/g, ' ') } : 'no search dialog'; });
  r.searchContrast = await contrast(page, 'body *');
  await page.screenshot({ path: path.join(out, `${theme}-search.png`) });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await ctx.close();
}
writeFileSync(path.join(out, 'colour-report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
await browser.close();
