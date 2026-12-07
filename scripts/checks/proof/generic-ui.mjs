// Reviewer proof (lens: nothing is Chadwick-only). Opens dist-single/index.html from disk in
// headless Chromium, imports a character through panel C's own JSON import (the file input), and
// walks the play screen and the six panels, recording any text that still assumes Chadwick, and
// overflow in the elastic zones. Usage: node scripts/checks/proof/generic-ui.mjs <character.json> <label>
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';

const charFile = resolve(process.argv[2]);
const label = process.argv[3] ?? 'wizard';
const OUT = resolve('docs/design/shots/m3/proof/generic');
mkdirSync(OUT, { recursive: true });
const file = pathToFileURL(resolve('dist-single/index.html')).href;

const SUSPECT = [
  'chadwick', 'vonbroson', 'rogue', 'swashbuckler', 'divine soul', 'sorcerer', 'fighter', 'battle master', 'sneak attack', 'sneak',
  'pegasus', 'clockwork', 'raven queen', 'raven', 'second wind', 'cunning action', 'steady aim', 'uncanny dodge', 'rakish',
  'booming blade', 'green-flame', 'mind sliver', 'rapier', 'longbow', 'silvered dagger', 'cloak of displacement', 'displacement', 'ring of spell storing',
  'masque', 'shadow-step', 'boots', 'elven accuracy', 'war caster', 'lucky', 'favored by the gods', 'stone of good luck', 'bag of holding',
  'rod of seven', 'acq inc', 'acquisitions', 'waterdeep', 'trance', 'level 7', 'lv 7', '7 → 17', 'fighter level', 'his ', ' he ', 'oil of slipperiness',
];

const report = { label, runs: [] };
const browser = await chromium.launch({ headless: true });

async function openWith(viewport) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && external.push(r.url()));
  await page.goto(file, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  // import through panel C
  await page.keyboard.press('c');
  await page.waitForTimeout(600);
  const input = page.locator('.insert input[type="file"]').first();
  const inputs = await input.count();
  if (inputs) await input.setInputFiles(charFile);
  await page.waitForTimeout(900);
  const afterImport = await page.evaluate(() => document.body.innerText.slice(0, 0));
  const name = await page.evaluate(() => JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null')?.identity?.name ?? null);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // make sure no panel open
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  return { context, page, errors, external, inputs, name, afterImport };
}

function hits(text) {
  const t = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  const out = {};
  for (const s of SUSPECT) {
    let i = t.indexOf(s);
    if (i < 0) continue;
    const ctx = [];
    let n = 0;
    while (i >= 0 && n < 3) { ctx.push(t.slice(Math.max(0, i - 50), i + s.length + 50).trim()); i = t.indexOf(s, i + 1); n++; }
    out[s] = ctx;
  }
  return out;
}

async function overflow(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // text cut: element whose content overflows horizontally and clips
      if (el.scrollWidth > el.clientWidth + 2 && (cs.overflowX === 'hidden' || cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis') && el.children.length < 4 && el.textContent.trim().length) {
        bad.push({ cls: el.className?.toString().slice(0, 60), text: el.textContent.trim().slice(0, 60), sw: el.scrollWidth, cw: el.clientWidth });
      }
      if (r.right > innerWidth + 1 && cs.position !== 'fixed') bad.push({ offRight: true, cls: el.className?.toString().slice(0, 60), text: el.textContent.trim().slice(0, 40), right: Math.round(r.right) });
    }
    return bad.slice(0, 40);
  });
}

for (const vp of [{ width: 1280, height: 1300 }, { width: 390, height: 844 }, { width: 2560, height: 1440 }]) {
  const { context, page, errors, external, inputs, name } = await openWith(vp);
  const tag = `${label}-${vp.width}`;
  await page.screenshot({ path: `${OUT}/${tag}-rest.png`, fullPage: vp.width !== 2560 ? true : false });
  const restText = await page.evaluate(() => document.body.innerText);
  const run = {
    viewport: vp, fileInputs: inputs, importedName: name, pageHeight: await page.evaluate(() => document.documentElement.scrollHeight),
    restHits: hits(restText), overflow: await overflow(page), panels: {},
  };
  if (vp.width === 1280) {
    run.restTextHead = restText.slice(0, 2500);
    for (const key of ['i', 's', 'f', 'j', 'l', 'c']) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      await page.keyboard.press(key);
      await page.waitForTimeout(700);
      const t = await page.evaluate(() => document.querySelector('.insert')?.innerText ?? '(no .insert)');
      await page.screenshot({ path: `${OUT}/${tag}-panel-${key}.png` });
      run.panels[key] = { length: t.length, head: t.slice(0, 600), hits: hits(t), overflow: (await overflow(page)).length };
    }
    await page.keyboard.press('Escape');
    // search
    await page.keyboard.press('/');
    await page.waitForTimeout(300);
    for (const q of ['clock', 'raven', 'sneak', 'pegasus', 'second', 'fire bolt', 'arcane']) {
      await page.keyboard.press('Control+a');
      await page.keyboard.type(q);
      await page.waitForTimeout(250);
      const items = await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 6).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 80)));
      run.search = run.search ?? {};
      run.search[q] = items;
    }
    await page.keyboard.press('Escape');
    // roll the first attack by key and read the DM line
    await page.waitForTimeout(200);
    const firstHot = await page.evaluate(() => document.querySelector('.combat [data-hotkey], .combat kbd')?.textContent ?? null);
    run.firstHotkey = firstHot;
  }
  run.errors = errors;
  run.external = external;
  report.runs.push(run);
  await context.close();
}
await browser.close();
writeFileSync(`${OUT}/${label}-ui-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.runs.map((r) => ({ vp: r.viewport.width, name: r.importedName, h: r.pageHeight, hits: Object.keys(r.restHits), overflow: r.overflow.length, errors: r.errors.length })), null, 1));
