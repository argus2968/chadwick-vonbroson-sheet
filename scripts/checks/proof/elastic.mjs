// Reviewer proof: elastic zones with 12 attacks, 10 pools, 30 spells and a three-class label.
// Imports big.json through panel C, then measures the whole sheet at 1280, 390 and 2560 wide.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';

const OUT = resolve('docs/design/shots/m3/proof/generic');
const charFile = resolve(process.argv[2] ?? `${OUT}/big.json`);
const label = process.argv[3] ?? 'big';
const file = pathToFileURL(resolve('dist-single/index.html')).href;
const browser = await chromium.launch({ headless: true });
const report = {};
for (const width of [1280, 390, 2560]) {
  const context = await browser.newContext({ viewport: { width, height: 1300 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(file, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.keyboard.press('c');
  await page.waitForTimeout(500);
  await page.locator('.insert input[type="file"]').first().setInputFiles(charFile);
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => {
    const se = document.scrollingElement;
    let tallest = se, h = se.scrollHeight;
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > h) { tallest = el; h = el.scrollHeight; }
    }
    const rows = [...document.querySelectorAll('.combat [class*="atk"], .combat [class*="attack"]')].length;
    const plate = document.querySelector('.ident, [class*="ident"]')?.innerText ?? '';
    return { scroller: tallest === se ? 'document' : tallest.className.toString().slice(0, 60), height: h, rows, plate: plate.slice(0, 160) };
  });
  await page.setViewportSize({ width, height: Math.min(info.height + 20, 9000) });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${label}-${width}-whole.png`, fullPage: true });
  const attacks = await page.evaluate(() => {
    // attack rows: elements whose aria-label begins with "Roll" or which contain a to-hit plate
    const names = [...document.querySelectorAll('.combat h3, .combat .atk__name, .combat [class*="name"]')].map((e) => e.textContent.trim()).filter((t) => t.length > 2).slice(0, 40);
    const keys = [...document.querySelectorAll('.combat kbd, .combat [class*="key"]')].map((e) => e.textContent.trim()).slice(0, 40);
    const pools = [...document.querySelectorAll('[class*="pool"]')].map((e) => e.className.toString().split(' ')[0]).filter((v, i, a) => a.indexOf(v) === i);
    const cut = [];
    for (const el of document.querySelectorAll('.combat *, .mast *, [class*="pool"] *')) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (el.classList.contains('sr-only')) continue;
      if (el.scrollWidth > el.clientWidth + 2 && /hidden|clip/.test(cs.overflowX + cs.overflow) && el.textContent.trim()) cut.push({ cls: el.className.toString().slice(0, 50), text: el.textContent.trim().slice(0, 50), sw: el.scrollWidth, cw: el.clientWidth });
      if (r.right > innerWidth + 1 && cs.position !== 'fixed' && el.textContent.trim()) cut.push({ offRight: Math.round(r.right), cls: el.className.toString().slice(0, 50), text: el.textContent.trim().slice(0, 40) });
    }
    return { names, keys, pools, cut: cut.slice(0, 30) };
  });
  // spells panel with 30 spells
  await page.setViewportSize({ width, height: 1300 });
  await page.keyboard.press('s');
  await page.waitForTimeout(700);
  const sp = await page.evaluate(() => {
    const ins = document.querySelector('.insert');
    if (!ins) return null;
    const body = ins.querySelector('.insert__body') ?? ins;
    return { cards: ins.querySelectorAll('h3, [class*="spell-card"], [class*="spellcard"]').length, scrollH: body.scrollHeight, clientH: body.clientHeight, text: ins.innerText.length };
  });
  await page.screenshot({ path: `${OUT}/${label}-${width}-spells.png` });
  report[width] = { info, attacks, spells: sp, errors };
  await context.close();
}
await browser.close();
writeFileSync(`${OUT}/${label}-elastic-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(report).map(([k, v]) => [k, { info: v.info, cut: v.attacks.cut.length, spells: v.spells, errors: v.errors }])), null, 1));
