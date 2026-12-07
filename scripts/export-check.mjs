// Headless checks of the classic sheet, the exports and the editing kit. No window is shown.
//   node scripts/export-check.mjs                 everything below
//   node scripts/export-check.mjs --only=pdf      print: exactly 4 US Letter pages, nothing clipped, black on white
//   node scripts/export-check.mjs --only=panel    panel C frames + Markdown copy, JSON import rejection, reset, JSON download
//   node scripts/export-check.mjs --only=edit     frames of edit-lab.html into docs/design/shots/m3/edit/
//   node scripts/export-check.mjs --only=portable builds the lab as one file and as a multi-file site, downloads the
//                                                 portable .html from each, opens it in a fresh browser from disk
// Hosts the panel through edit-lab.html?view=classic (the real store), on the dev server at port 5193.
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? '').slice(k.length + 3);
const only = arg('only').split(',').filter(Boolean);
const want = (name) => only.length === 0 || only.includes(name);
const PORT = 5193;
const shots = path.join(root, 'docs', 'design', 'shots', 'm3');
const work = path.join(root, 'node_modules', '.export-check');
mkdirSync(work, { recursive: true });

const results = {};
const problems = [];
const note = (k, v) => {
  results[k] = v;
  console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
};
const fail = (msg) => {
  problems.push(msg);
  console.log(`  FAIL ${msg}`);
};

const browser = await chromium.launch({ headless: true });
const watch = (page, label) => {
  page.on('console', (m) => m.type() === 'error' && fail(`${label} console: ${m.text()}`));
  page.on('pageerror', (e) => fail(`${label} pageerror: ${e.message}`));
  page.on('request', (r) => /^https?:\/\/(?!127\.0\.0\.1|localhost)/.test(r.url()) && fail(`${label} outside request: ${r.url()}`));
};

let server = null;
async function devServer() {
  if (server) return `http://127.0.0.1:${PORT}`;
  server = await createServer({ root, logLevel: 'error', cacheDir: 'node_modules/.vite-exportcheck', server: { port: PORT, strictPort: true, open: false, host: '127.0.0.1' } });
  await server.listen();
  return `http://127.0.0.1:${PORT}`;
}

/** Counts the pages of a PDF from its page objects. */
const pdfPages = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;

/** In print media: every page's content inside its box, no clipped text, and only greys. */
async function printAudit(page) {
  return page.evaluate(() => {
    const out = { pages: [], clipped: [], colours: new Set(), fits: [] };
    const grey = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return true;
      const [r, g, b, a = 1] = m[1].split(',').map((x) => Number(x.trim()));
      return a === 0 || (Math.abs(r - g) < 3 && Math.abs(g - b) < 3);
    };
    for (const p of document.querySelectorAll('.cs-print-root .cs-page')) {
      const inner = p.querySelector('.cs-page__inner').getBoundingClientRect();
      out.fits.push(Number(p.dataset.fit));
      out.pages.push({ page: p.dataset.page, overflow: p.dataset.overflow, fit: p.dataset.fit, w: p.getBoundingClientRect().width, h: p.getBoundingClientRect().height });
      for (const el of p.querySelectorAll('.cs-page__inner *')) {
        const cs = getComputedStyle(el);
        if (!grey(cs.color)) out.colours.add(`text ${cs.color} on ${el.className || el.tagName}`);
        if (!grey(cs.backgroundColor)) out.colours.add(`fill ${cs.backgroundColor} on ${el.className || el.tagName}`);
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!hasText) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.bottom > inner.bottom + 1 || r.right > inner.right + 1 || r.left < inner.left - 1)
          out.clipped.push(`${p.dataset.page}: "${el.textContent.trim().slice(0, 40)}" at ${Math.round(r.right)},${Math.round(r.bottom)} outside ${Math.round(inner.right)},${Math.round(inner.bottom)}`);
        if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible')
          out.clipped.push(`${p.dataset.page}: "${el.textContent.trim().slice(0, 40)}" cut on the right (${el.scrollWidth} in ${el.clientWidth})`);
      }
    }
    return { ...out, colours: [...out.colours].slice(0, 12) };
  });
}

async function openPanel(base, theme = 'paper', viewport = { width: 1000, height: 1200 }, storage = null) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  if (storage) await ctx.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), storage);
  const page = await ctx.newPage();
  watch(page, `panel ${theme}`);
  await page.goto(`${base}/edit-lab.html?view=classic&theme=${theme}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return { ctx, page };
}

// ------------------------------------------------------------------------------------------------
if (want('pdf')) {
  const base = await devServer();
  const { ctx, page } = await openPanel(base);
  const pdf = await page.pdf({ format: 'Letter', printBackground: true });
  writeFileSync(path.join(work, 'classic.pdf'), pdf);
  const n = pdfPages(pdf);
  note('pdf.pages', n);
  if (n !== 4) fail(`print gives ${n} pages, not 4`);
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(200);
  const audit = await printAudit(page);
  note('pdf.pageBoxes', audit.pages);
  note('pdf.clipped', audit.clipped.length ? audit.clipped.slice(0, 10) : 'none');
  note('pdf.nonGreyColours', audit.colours.length ? audit.colours : 'none');
  if (audit.clipped.length) fail(`${audit.clipped.length} clipped text elements in print`);
  if (audit.colours.length) fail('colour in print (should be black on white)');
  if (audit.pages.some((p) => p.overflow === 'true')) fail('a page still overflows at the smallest type scale');
  const visibleInPrint = await page.evaluate(() => [...document.body.children].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.className || e.id || e.tagName));
  note('pdf.visibleInPrint', visibleInPrint);
  if (visibleInPrint.length !== 1 || visibleInPrint[0] !== 'cs-print-root') fail('something other than the classic sheet prints');
  // page images, in print media, for looking at
  mkdirSync(path.join(shots, 'classic'), { recursive: true });
  await page.evaluate(() => {
    const r = document.querySelector('.cs-print-root');
    r.style.cssText = 'position:static;visibility:visible';
  });
  const pages = await page.$$('.cs-print-root .cs-page');
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(shots, 'classic', `page-${i + 1}.png`) });
  note('pdf.pageImages', pages.length);
  await page.emulateMedia({ media: 'screen' });

  // stress: a character with three times the features and twice the items still prints on 4 pages
  const [jd] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save JSON/ }).click()]);
  const jf = path.join(work, 'stress-base.json');
  await jd.saveAs(jf);
  const big = JSON.parse(readFileSync(jf, 'utf8'));
  const feats = big.features;
  big.features = [...feats, ...feats.map((f) => ({ ...f, id: f.id + '-b' })), ...feats.map((f) => ({ ...f, id: f.id + '-c' }))];
  big.items = [...big.items, ...big.items.filter((i) => !i.coin && !i.container).map((i) => ({ ...i, id: i.id + '-b' }))];
  await ctx.close();
  const stress = await openPanel(base, 'paper', undefined, { chadwick_vonbroson_v3: JSON.stringify(big) });
  const pdf2 = await stress.page.pdf({ format: 'Letter', printBackground: true });
  const n2 = pdfPages(pdf2);
  await stress.page.emulateMedia({ media: 'print' });
  await stress.page.waitForTimeout(200);
  const audit2 = await printAudit(stress.page);
  note('pdf.stress', { features: big.features.length, items: big.items.length, pages: n2, fits: audit2.fits, overflow: audit2.pages.map((x) => x.overflow), clipped: audit2.clipped.length });
  if (n2 !== 4) fail(`stress character prints ${n2} pages`);
  if (audit2.clipped.length) fail(`stress character: ${audit2.clipped.length} clipped text elements (${audit2.clipped[0]})`);
  await stress.ctx.close();
}

// ------------------------------------------------------------------------------------------------
if (want('panel')) {
  const base = await devServer();
  mkdirSync(path.join(shots, 'classic'), { recursive: true });
  for (const theme of ['paper', 'dark', 'grimoire']) {
    const { ctx, page } = await openPanel(base, theme);
    await page.screenshot({ path: path.join(shots, 'classic', `panel-${theme}.png`), fullPage: false });
    if (theme === 'paper') {
      // Markdown tab and copy
      await page.getByRole('tab', { name: /DM Markdown/ }).click();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(shots, 'classic', 'panel-markdown.png') });
      await page.getByRole('button', { name: /Copy for the DM/ }).click();
      await page.waitForTimeout(200);
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      note('panel.copiedChars', clip.length);
      if (!clip.includes('# Chadwick VonBroson') || !clip.includes('Shadow-Step Boots')) fail('copied Markdown is not the character summary');
      // JSON download
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save JSON/ }).click()]);
      const jsonPath = path.join(work, dl.suggestedFilename());
      await dl.saveAs(jsonPath);
      const json = JSON.parse(readFileSync(jsonPath, 'utf8'));
      note('panel.jsonDownload', `${dl.suggestedFilename()} name=${json.identity?.name}`);
      // Markdown download
      const [md] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download \.md/ }).click()]);
      note('panel.mdDownload', md.suggestedFilename());
      // import a bad file: rejected, message, nothing changed
      const before = await page.evaluate(() => localStorage.getItem('chadwick_vonbroson_v3'));
      const bad = path.join(work, 'not-a-character.json');
      writeFileSync(bad, JSON.stringify({ hello: 'world' }));
      await page.locator('input[type=file]').setInputFiles(bad);
      await page.waitForTimeout(300);
      const msg = await page.locator('.cp-status__msg').innerText();
      const after = await page.evaluate(() => localStorage.getItem('chadwick_vonbroson_v3'));
      note('panel.badImport', msg.split('\n')[0]);
      if (!/Nothing was changed/.test(msg)) fail('bad import gives no clear message');
      if (before !== after) fail('bad import changed the saved character');
      await page.screenshot({ path: path.join(shots, 'classic', 'panel-import-rejected.png') });
      // import a good file (the downloaded JSON with a new name), then undo
      json.identity.name = 'Import Check';
      const good = path.join(work, 'import-check.json');
      writeFileSync(good, JSON.stringify(json));
      await page.locator('input[type=file]').setInputFiles(good);
      await page.waitForTimeout(300);
      const who = await page.getByTestId('who').innerText();
      note('panel.goodImport', who);
      if (!who.startsWith('Import Check')) fail('good import did not replace the character');
      await page.getByRole('button', { name: 'Undo' }).click();
      await page.waitForTimeout(200);
      const back = await page.getByTestId('who').innerText();
      if (!back.startsWith('Chadwick VonBroson')) fail('undo of import did not put the character back');
      // reset needs two presses
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3'));
        return s;
      });
      await page.getByRole('button', { name: /^Reset/ }).click();
      await page.waitForTimeout(100);
      await page.screenshot({ path: path.join(shots, 'classic', 'panel-reset-armed.png') });
      const armedLabel = await page.locator('.cp-tile[data-armed=true]').innerText();
      note('panel.resetArmed', armedLabel.replace(/\n/g, ' '));
      await page.getByRole('button', { name: /Press again/ }).click();
      await page.waitForTimeout(200);
      const resetMsg = await page.locator('.cp-status__msg').innerText();
      note('panel.reset', resetMsg);
      if (!/defaults/.test(resetMsg)) fail('reset did not run on the second press');
      // reset disarms by itself
      await page.getByRole('button', { name: /^Reset/ }).click();
      await page.waitForTimeout(4300);
      const disarmed = await page.locator('.cp-tile[data-armed=true]').count();
      if (disarmed) fail('reset stayed armed');
    }
    // narrow insert (half-screen phone fallback)
    if (theme === 'paper') {
      await page.setViewportSize({ width: 420, height: 900 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(shots, 'classic', 'panel-narrow.png') });
      const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      note('panel.narrowHorizontalScroll', hscroll);
      if (hscroll) fail('panel scrolls sideways at 420 px');
    }
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------
if (want('edit')) {
  const base = await devServer();
  const out = path.join(shots, 'edit');
  mkdirSync(out, { recursive: true });
  for (const theme of ['paper', 'dark', 'grimoire']) {
    const ctx = await browser.newContext({ viewport: { width: 1240, height: 1500 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    watch(page, `edit ${theme}`);
    await page.goto(`${base}/edit-lab.html?theme=${theme}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `01-all-${theme}.png`), fullPage: true });
    if (theme !== 'paper') {
      await ctx.close();
      continue;
    }
    // stepper: three presses, then a typed value with arrows
    const dex = page.getByLabel('Dexterity', { exact: true });
    await dex.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(80);
    const dexVal = await dex.inputValue();
    note('edit.dexAfterArrows', dexVal);
    if (dexVal !== '21') fail(`arrows did not step DEX to 21 (got ${dexVal})`);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const numCard = page.locator('.lab-spec').nth(0);
    await numCard.screenshot({ path: path.join(out, '02-number-warned.png') });
    // Escape puts a typed value back
    await dex.focus();
    await page.keyboard.type('5');
    await page.keyboard.press('Escape');
    const dexBack = await dex.inputValue();
    if (dexBack !== '21') fail(`Escape did not put DEX back (got ${dexBack})`);
    await page.keyboard.press('Tab');
    // malformed dice: refused with a message
    const dmg = page.getByLabel('Damage', { exact: true });
    await dmg.fill('1d8+x');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
    await page.locator('.lab-spec').nth(1).screenshot({ path: path.join(out, '03-text-error.png') });
    const err = await page.locator('.lab-spec').nth(1).locator('.ek-error').count();
    if (!err) fail('malformed dice not refused');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    // select list open
    await page.getByRole('combobox', { name: 'Alignment' }).click();
    await page.waitForTimeout(250);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(60);
    const selCard = page.locator('.lab-spec').nth(2);
    const box = await selCard.boundingBox();
    await page.screenshot({ path: path.join(out, '04-select-open.png'), clip: { x: box.x - 10, y: box.y - 10, width: box.width + 20, height: box.height + 260 } });
    await page.keyboard.press('Enter');
    // rank: expertise on Athletics carries a warning
    await page.getByRole('button', { name: /Athletics: None/ }).click();
    await page.getByRole('button', { name: /Athletics: Proficient/ }).click();
    await page.waitForTimeout(120);
    await page.locator('.lab-spec').nth(3).screenshot({ path: path.join(out, '05-rank.png') });
    // undo strip and buttons
    await page.getByRole('button', { name: 'Show the undo strip' }).click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Edit Shadow-Step Boots' }).hover();
    await page.locator('.lab-spec').nth(4).screenshot({ path: path.join(out, '06-buttons-undo.png') });
    // record form: attuned on with three attuned elsewhere -> warning; empty name -> error
    const form = page.locator('.ek-form').first();
    await form.screenshot({ path: path.join(out, '07-form.png') });
    const nameField = form.getByLabel('Name', { exact: true });
    await nameField.fill('');
    await nameField.press('Enter');
    await page.waitForTimeout(250);
    await form.screenshot({ path: path.join(out, '08-form-error.png') });
    const formErr = await form.locator('.ek-form__errors').count();
    if (!formErr) fail('empty required name did not block the form');
    const warn = await form.locator('.ek-warn').count();
    note('edit.formWarnings', warn);
    if (!warn) fail('the attunement warning did not show in the form');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    // edit list: delete a row -> undo strip in place -> undo
    const list = page.locator('.ek-elist');
    const firstName = await list.locator('.ek-elist__row b').first().innerText();
    await list.getByRole('button', { name: `Delete ${firstName}` }).click();
    await page.waitForTimeout(260);
    await list.screenshot({ path: path.join(out, '09-list-deleted.png') });
    await list.getByRole('button', { name: 'Undo' }).click();
    await page.waitForTimeout(150);
    const restored = await list.locator('.ek-elist__row b').first().innerText();
    if (restored !== firstName) fail('undo did not restore the deleted row in place');
    // edit list: add
    await list.getByRole('button', { name: 'Add item' }).click();
    await page.waitForTimeout(250);
    await list.screenshot({ path: path.join(out, '10-list-add.png') });
    await page.keyboard.type('Grappling Hook');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const added = await list.locator('.ek-elist__row b').last().innerText();
    note('edit.added', added);
    if (added !== 'Grappling Hook') fail('adding through the form did not add the row');
    // keyboard events reached the log
    const log = await page.locator('.lab__log li').allInnerTexts();
    note('edit.eventLog', log.slice(0, 3));
    await ctx.close();
  }
}

if (server) {
  await server.close();
  server = null;
}

// ------------------------------------------------------------------------------------------------
if (want('portable')) {
  const single = path.join(work, 'single');
  const multi = path.join(work, 'multi');
  rmSync(single, { recursive: true, force: true });
  rmSync(multi, { recursive: true, force: true });
  await build({ root, mode: 'single', logLevel: 'error', build: { outDir: single, emptyOutDir: true, rollupOptions: { input: path.join(root, 'edit-lab.html') } } });
  await build({ root, logLevel: 'error', build: { outDir: multi, emptyOutDir: true, rollupOptions: { input: path.join(root, 'edit-lab.html') } } });
  copyFileSync(path.join(single, 'edit-lab.html'), path.join(multi, 'portable.html'));
  note('portable.singleKB', Math.round(readFileSync(path.join(single, 'edit-lab.html')).length / 1024));

  async function downloadFrom(url, label, name) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    watch(page, label);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    // give the character a test name through the same path a player uses: Save JSON, edit, Load file
    const [jd] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save JSON/ }).click()]);
    const jf = path.join(work, `${label}-out.json`);
    await jd.saveAs(jf);
    const json = JSON.parse(readFileSync(jf, 'utf8'));
    json.identity.name = name;
    const f = path.join(work, `${label}-in.json`);
    writeFileSync(f, JSON.stringify(json));
    await page.locator('input[type=file]').setInputFiles(f);
    await page.waitForTimeout(300);
    const who = await page.getByTestId('who').innerText();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.getByRole('button', { name: /Portable \.html/ }).click()]);
    const saved = path.join(work, `${label}-${dl.suggestedFilename()}`);
    await dl.saveAs(saved);
    const status = await page.locator('.cp-status__msg').innerText();
    await ctx.close();
    return { saved, who, status };
  }
  async function openSaved(file, label) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } }); // fresh: no save in this browser
    const page = await ctx.newPage();
    const requests = [];
    page.on('request', (r) => /^https?:/.test(r.url()) && requests.push(r.url()));
    watch(page, label);
    await page.goto(`${pathToFileURL(file).href}?view=classic`, { waitUntil: 'load' });
    await page.waitForTimeout(700);
    const who = await page.getByTestId('who').innerText();
    await page.screenshot({ path: path.join(shots, 'classic', `${label}.png`) });
    await ctx.close();
    return { who, requests: requests.length };
  }
  mkdirSync(path.join(shots, 'classic'), { recursive: true });

  // 1) from the single file opened from disk
  existsSync(path.join(single, 'edit-lab.html')) || fail('single build missing');
  const a = await downloadFrom(`${pathToFileURL(path.join(single, 'edit-lab.html')).href}?view=classic`, 'portable-from-file', 'Portable From File');
  note('portable.fromFile.status', a.status);
  const a2 = await openSaved(a.saved, 'portable-opened-from-file');
  note('portable.fromFile.opened', a2);
  if (!a2.who.startsWith('Portable From File')) fail('portable file made from the single file does not open on its character');
  if (a2.requests) fail('portable file made from the single file asks for network files');
  // a portable file made from a portable file (the embedded character is replaced, not doubled)
  const a3 = await downloadFrom(`${pathToFileURL(a.saved).href}?view=classic`, 'portable-from-portable', 'Second Generation');
  const a4 = await openSaved(a3.saved, 'portable-opened-second');
  note('portable.secondGeneration', a4);
  const embeds = (readFileSync(a3.saved, 'utf8').match(/id="embedded-character"/g) ?? []).length;
  if (embeds !== 1) fail(`second-generation file has ${embeds} embedded characters`);
  if (!a4.who.startsWith('Second Generation')) fail('second-generation portable file does not open on its character');

  // 2) from the multi-file site (as GitHub Pages serves it)
  const srv = await preview({ root, logLevel: 'error', build: { outDir: multi }, preview: { port: PORT, strictPort: true, open: false, host: '127.0.0.1' } });
  const b = await downloadFrom(`http://127.0.0.1:${PORT}/edit-lab.html?view=classic`, 'portable-from-site', 'Portable From Site');
  note('portable.fromSite.status', b.status);
  await new Promise((r) => srv.httpServer.close(r));
  const b2 = await openSaved(b.saved, 'portable-opened-from-site');
  note('portable.fromSite.opened', b2);
  if (!b2.who.startsWith('Portable From Site')) fail('portable file made from the site does not open on its character');
  if (b2.requests) fail('portable file made from the site asks for network files');
}

await browser.close();
console.log('\n' + (problems.length ? `PROBLEMS (${problems.length}):\n- ${problems.join('\n- ')}` : 'ALL CHECKS PASSED'));
writeFileSync(path.join(work, 'results.json'), JSON.stringify({ results, problems }, null, 1));
process.exit(problems.length ? 1 : 0);
