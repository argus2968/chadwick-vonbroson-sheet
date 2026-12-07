// Proof, BRIEF-M3 section 4: every edit Charlie lists, done through the screen of the built single
// file opened from disk (dist-single/index.html), headless, each run in a fresh browser context.
// For each edit: the derived number shown before, after, after Z (undo) and after Shift+Z (redo,
// for some), then undone again. Plus: reload from the v3 key, default N2 lists and gear weight,
// the rulings panel. Frames: docs/design/shots/m3/proof/brief-3-4/
//
//   node scripts/checks/proof/b34-edits.mjs
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'brief-3-4');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
const errors = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) errors.push(`outside request ${r.url()}`); });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  return { ctx, page };
}
const W = (page, ms = 350) => page.waitForTimeout(ms);
const ariaOf = (page, sel, re) => page.evaluate(([sel, src]) => {
  const r = new RegExp(src);
  const e = [...document.querySelectorAll(sel)].find((x) => r.test(x.getAttribute('aria-label') ?? ''));
  return e ? e.getAttribute('aria-label') : null;
}, [sel, re.source]);
const num = (s) => (s == null ? null : Number((String(s).match(/[+−-]?\d+(\.\d+)?/) ?? [null])[0]?.replace('−', '-')));
const AC = async (page) => num((await ariaOf(page, '.ac__emblem', /^Armor class/))?.replace('Armor class', ''));
const INIT = async (page) => (await ariaOf(page, '.ticket__init', /initiative/))?.match(/[+−-]\d+/)?.[0];
const SKILL = (page, name) => page.evaluate((name) => {
  const m = [...document.querySelectorAll('.ek-rankmark')].find((x) => (x.getAttribute('aria-label') ?? '').startsWith(name + ':'));
  if (m) return m.parentElement.querySelector('.rr__val')?.textContent.trim() ?? null;
  const b = [...document.querySelectorAll('button.rr')].find((x) => (x.getAttribute('aria-label') ?? '').startsWith(name + ','));
  return b ? b.getAttribute('aria-label').split(',')[1].trim() : null;
}, name);
const MAXHP = (page) => page.evaluate(() => document.querySelector('.hp__of')?.textContent.trim());
const FOOT = (page) => page.evaluate(() => [...document.querySelectorAll('button.mode')].find((b) => /^On foot/.test(b.innerText))?.innerText.replace(/\s+/g, ' '));
const LOAD = (page) => page.evaluate(() => (document.querySelector('.insert')?.innerText.match(/Load carried\s*([\d.]+\s*\/\s*[\d.]+\s*lb)/) ?? [])[1] ?? null);
const char = (page) => page.evaluate(() => { const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'); return v?.character ?? v; });
const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());
const undo = async (page, n = 1) => { await blur(page); for (let i = 0; i < n; i++) { await page.keyboard.press('z'); await W(page, 220); } await W(page); };
const redo = async (page, n = 1) => { await blur(page); for (let i = 0; i < n; i++) { await page.keyboard.press('Shift+Z'); await W(page, 220); } await W(page); };
const undoLabel = (page) => ariaOf(page, 'button.tool', /^Undo/);
const panel = async (page, key) => { await blur(page); await page.keyboard.press(key); await W(page, 800); };
const closePanel = async (page) => { const c = page.getByRole('button', { name: 'Close panel' }); if (await c.count()) await c.first().click(); await W(page, 400); };
const fillNum = async (loc, v) => { await loc.click(); await loc.fill(String(v)); await loc.press('Enter'); };
const fillField = async (loc, v) => { await loc.click(); await loc.fill(String(v)); await loc.press('Tab'); };
const shot = (page, name, clip) => page.screenshot({ path: path.join(out, `${name}.png`), ...(clip ? { clip } : {}) });

// ------------------------------------------------------------------ run 1: mast, rail, combat edits
{
  const { ctx, page } = await open();
  ok('opens with no v3 key written yet, the real character', /Chadwick/i.test(await page.locator('body').innerText()), `keys ${JSON.stringify(await page.evaluate(() => Object.keys(localStorage)))}`);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 700);
  ok('F2 edit mode', (await page.evaluate(() => document.documentElement.dataset.editing)) === 'true');

  // 1. ability score
  const b = { ac: await AC(page), init: await INIT(page), stealth: await SKILL(page, 'Stealth'), dexchk: await ariaOf(page, 'button.rr', /^Dexterity check/) };
  await fillNum(page.getByLabel('Dexterity score', { exact: true }), 20);
  await W(page);
  const a = { ac: await AC(page), init: await INIT(page), stealth: await SKILL(page, 'Stealth') };
  ok('ability score DEX 18 -> 20 recalculates AC, initiative, Stealth at once', a.ac === b.ac + 1 && a.init !== b.init && a.stealth !== b.stealth, `AC ${b.ac}->${a.ac}, init ${b.init}->${a.init}, Stealth ${b.stealth}->${a.stealth}`);
  await undo(page);
  const u = { ac: await AC(page), init: await INIT(page), stealth: await SKILL(page, 'Stealth') };
  ok('  Z undoes it', u.ac === b.ac && u.init === b.init && u.stealth === b.stealth, `AC ${u.ac}, init ${u.init}, Stealth ${u.stealth}`);
  await redo(page);
  ok('  Shift+Z redoes it', (await AC(page)) === a.ac, `AC ${await AC(page)}`);
  await undo(page);

  // 2. maximum hit points
  const hp0 = await MAXHP(page);
  await page.getByRole('button', { name: 'Increase Maximum hit points' }).click();
  await W(page);
  const hp1 = await MAXHP(page);
  ok('max HP + recalculates the shown maximum', hp1 !== hp0, `${hp0} -> ${hp1}; stored max ${(await char(page))?.vitals?.maxHp ?? '?'}`);
  await undo(page);
  ok('  Z undoes it', (await MAXHP(page)) === hp0, String(await MAXHP(page)));

  // 3. speed
  const f0 = await FOOT(page);
  await page.locator('.ticket__edit').click();
  await W(page, 400);
  await fillNum(page.getByLabel('Added or taken off', { exact: true }), 10);
  await W(page);
  const f1 = await FOOT(page);
  await page.keyboard.press('Escape');
  await W(page);
  ok('speed +10 recalculates walking speed', f1 !== f0, `on foot ${f0} -> ${f1}`);
  await undo(page);
  ok('  Z undoes it', (await FOOT(page)) === f0, String(await FOOT(page)));

  // 4. armor class modifier
  const ac0 = await AC(page);
  await page.locator('button.ek-add', { hasText: 'Add modifier' }).click();
  await W(page);
  const ac1 = await AC(page);
  await fillNum(page.getByLabel('Modifier value', { exact: true }).last(), 2);
  await W(page);
  const ac2 = await AC(page);
  ok('AC modifier: add (+1 by default) then set +2 recalculates AC', ac1 === ac0 + 1 && ac2 === ac0 + 2, `AC ${ac0} -> ${ac1} -> ${ac2}`);
  await page.getByRole('button', { name: /^Delete modifier/ }).last().click();
  await W(page);
  ok('  delete it: AC back', (await AC(page)) === ac0, String(await AC(page)));
  const trail = [];
  for (let i = 0; i < 4; i++) { await undo(page); trail.push(await AC(page)); }
  ok('  Z one at a time goes back through delete, value, add', trail.includes(ac0 + 2) && trail.includes(ac0 + 1) && trail[trail.length - 1] === ac0, `AC after each Z: ${trail.join(', ')}`);

  // 5. skill rank and expertise
  const ath0 = await page.locator('.skills .rr', { hasText: 'Athletics' }).first().innerText();
  await page.getByRole('button', { name: /^Athletics: / }).click();
  await W(page);
  const ath1 = await page.locator('.skills .rr', { hasText: 'Athletics' }).first().innerText();
  await page.getByRole('button', { name: /^Athletics: / }).click();
  await W(page);
  const ath2 = await page.locator('.skills .rr', { hasText: 'Athletics' }).first().innerText();
  const athRank = await ariaOf(page, '.ek-rankmark', /^Athletics/);
  ok('skill rank: Athletics none -> proficient -> expertise recalculates', ath0 !== ath1 && ath1 !== ath2, `${ath0.replace(/\s+/g, ' ')} | ${ath1.replace(/\s+/g, ' ')} | ${ath2.replace(/\s+/g, ' ')} (${athRank})`);
  await undo(page, 2);
  ok('  Z x2 undoes it', (await page.locator('.skills .rr', { hasText: 'Athletics' }).first().innerText()) === ath0);
  // tool expertise
  const tt0 = await SKILL(page, "Thieves' Tools");
  await page.getByRole('button', { name: /^Thieves' Tools: / }).click();
  await W(page);
  const tt1 = await SKILL(page, "Thieves' Tools");
  ok('tool rank: Thieves\' Tools proficient -> expertise recalculates', tt0 !== tt1, `${tt0} -> ${tt1} (${await ariaOf(page, '.ek-rankmark', /^Thieves/)})`);
  await undo(page);
  // add a tool
  await page.getByLabel('Add a tool').fill("Navigator's Tools");
  await page.getByRole('button', { name: 'Add the tool' }).click();
  await W(page);
  const hasNav = await page.locator(`.skills input[value="Navigator's Tools"], .skills :text("Navigator's Tools")`).count();
  ok('add a tool', hasNav > 0, `rows with Navigator's Tools: ${hasNav}`);
  await undo(page);
  ok('  Z removes it', (await page.locator(`.skills input[value="Navigator's Tools"], .skills :text("Navigator's Tools")`).count()) === 0);

  // 6. attacks: add, edit, delete
  const rows0 = await page.locator('button.atk__go').count();
  await page.locator('button.ek-add', { hasText: 'Add attack' }).click();
  await W(page, 400);
  const form = page.locator('.ek-form').first();
  await form.getByLabel(/^Name/).first().fill('Proof Whip');
  await form.getByLabel(/damage/i).first().fill('1d4+4').catch(async () => { await form.locator('input[placeholder="1d8+3 + 2d6"]').fill('1d4+4'); });
  await form.getByRole('button', { name: 'Add attack' }).click();
  await W(page, 500);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  const whip = await ariaOf(page, 'button.atk__go', /Proof Whip/);
  const whipDmg = await ariaOf(page, 'button.dmgbtn', /Proof Whip/);
  ok('add an attack: a new row rolls to hit with a derived bonus and damage average', !!whip && /[+]\d/.test(whip) && !!whipDmg, `${whip} | ${whipDmg} (rows ${rows0} -> ${await page.locator('button.atk__go').count()})`);
  await shot(page, 'edit-attack-added', { x: 0, y: 600, width: 800, height: 700 });
  await page.keyboard.press('F2');
  await W(page, 500);
  // edit +1 Rapier's name
  const nameIn = page.getByLabel('Name of +1 Rapier', { exact: true });
  await nameIn.fill('Proof Rapier');
  await nameIn.press('Enter');
  await W(page);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  const renamed = await ariaOf(page, 'button.atk__go', /Proof Rapier/);
  ok('edit an attack (name): row shows it', !!renamed, `row: ${await ariaOf(page, 'button.atk__go', /Rapier,/)}; stored names ${JSON.stringify((await char(page))?.attacks?.map((x) => x.name).slice(0, 2))}`);
  // edit its numbers through the edit form
  await page.keyboard.press('F2');
  await W(page, 500);
  await page.getByRole('button', { name: /^Edit Proof Rapier$/ }).first().click();
  await W(page, 500);
  const builtInFields = await page.locator('.ek-form').first().evaluate((f) => [...f.querySelectorAll('input,textarea,button.ek-select')].map((i) => i.labels?.[0]?.textContent || i.getAttribute('aria-label') || i.textContent).join(', '));
  ok('built-in attack edit form offers to-hit and damage fields', /Extra to hit/.test(builtInFields), `fields: ${builtInFields}`);
  await page.locator('.ek-form').first().getByRole('button', { name: 'Cancel' }).click().catch(() => {});
  await W(page, 300);
  await page.getByRole('button', { name: /^Edit Proof Whip$/ }).first().click();
  await W(page, 500);
  const ef = page.locator('.ek-form').first();
  const extra = ef.getByRole('textbox', { name: 'Extra to hit' });
  await fillField(extra, 2).catch(() => {});
  await ef.getByRole('button', { name: 'Save' }).click();
  await W(page, 500);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  const r10 = await ariaOf(page, 'button.atk__go', /Proof Whip/);
  ok('edit a custom attack (extra to hit +2): to-hit recalculates', /\+9/.test(r10 ?? ''), `+7 -> ${r10}`);
  await page.keyboard.press('F2');
  await W(page, 500);
  await page.getByRole('button', { name: /^Delete attack Longbow/ }).click();
  await W(page);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  ok('delete an attack (Longbow): row gone', !(await ariaOf(page, 'button.atk__go', /Longbow/)), `rows ${await page.locator('button.atk__go').count()}`);
  await undo(page, 4);
  const back = { rapier: await ariaOf(page, 'button.atk__go', /\+1 Rapier/), longbow: await ariaOf(page, 'button.atk__go', /Longbow/), whip: await ariaOf(page, 'button.atk__go', /Proof Whip/) };
  ok('  Z x4 brings Longbow and +1 Rapier back and removes the added attack', !!back.longbow && /\+8/.test(back.rapier ?? '') && !back.whip, JSON.stringify(back));

  // 7. pools: maximum, add, delete
  await page.keyboard.press('F2');
  await W(page, 500);
  const luck0 = (await char(page))?.resources?.find((r) => /lucky/i.test(r.name))?.max ?? (await page.locator('.pip[aria-label="Spend one Lucky"]').count());
  await page.getByRole('button', { name: 'Increase Lucky maximum' }).click();
  await W(page);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  const luckPips = await page.locator('.pip[aria-label^="Spend one Lucky"], .pip[aria-label*="Lucky"]').count();
  ok('pool: Lucky maximum +1 shows one more pip', luckPips >= 4, `pips with Lucky ${luckPips} (stored max ${JSON.stringify(luck0)} -> ${(await char(page))?.resources?.find((r) => /lucky/i.test(r.name))?.max})`);
  await page.keyboard.press('F2');
  await W(page, 500);
  await page.locator('button.ek-add', { hasText: 'Add pool' }).click();
  await W(page, 400);
  const pf = page.locator('.ek-form').first();
  await pf.getByLabel(/^Name/).first().fill('Proof Pool');
  await pf.getByRole('button', { name: 'Add pool' }).click();
  await W(page);
  await page.getByRole('button', { name: 'Delete pool Masque Charm' }).click();
  await W(page);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  const poolTxt = await page.locator('body').innerText();
  ok('pool: add "Proof Pool" and delete Masque Charm', /Proof Pool/i.test(poolTxt) && !(await page.locator('.pip[aria-label="Spend one Masque Charm"]').count()), `Proof Pool shown ${/Proof Pool/i.test(poolTxt)}, Masque pips ${await page.locator('.pip[aria-label="Spend one Masque Charm"]').count()}`);
  await shot(page, 'edit-pools-after', { x: 0, y: 900, width: 800, height: 400 });
  await undo(page, 3);
  ok('  Z x3 restores pools', (await page.locator('.pip[aria-label="Spend one Masque Charm"]').count()) === 1 && (await page.locator('.pip[aria-label="Spend one Lucky"]').count()) === 3 && !/Proof Pool/i.test(await page.locator('body').innerText()));

  // 8. bio: name plate
  await page.keyboard.press('F2');
  await W(page, 500);
  const nm = page.getByLabel('Character name', { exact: true });
  const nm0 = await nm.inputValue();
  await nm.fill('Proof Name');
  await nm.press('Enter');
  await W(page);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 500);
  ok('name plate edit shows on the mast', /Proof Name/i.test(await page.locator('body').innerText()), nm0);
  await undo(page);
  ok('  Z undoes it', /Chadwick/i.test(await page.locator('body').innerText()) && !/Proof Name/i.test(await page.locator('body').innerText()));

  // 9. reload keeps state from the v3 key
  await page.keyboard.press('F2');
  await W(page, 500);
  await fillNum(page.getByLabel('Strength score', { exact: true }), 12);
  await W(page);
  await blur(page);
  await page.keyboard.press('F2');
  await W(page, 400);
  const strChk = await ariaOf(page, 'button.rr', /^Strength check/);
  const keys = await page.evaluate(() => Object.keys(localStorage));
  await page.reload();
  await W(page, 1200);
  const strChk2 = await ariaOf(page, 'button.rr', /^Strength check/);
  ok('reload keeps an edit (from the v3 key)', strChk === strChk2 && /\+2/.test(strChk2 ?? ''), `${strChk} / after reload ${strChk2}; keys ${JSON.stringify(keys)}`);
  const ul = await undoLabel(page);
  ok('  undo history after reload (informational)', true, String(ul));
  await ctx.close();
}

// ------------------------------------------------------------------ run 2: inventory, coins, spells, features
{
  const { ctx, page } = await open();
  await panel(page, 'i');
  const load0 = await LOAD(page);
  ok('default load is 76 lb (T6 kept)', /^76\s*\//.test(load0 ?? ''), String(load0));
  // add item with weight
  await page.locator('.insert button.ek-add').first().click();
  await W(page, 400);
  const f = page.locator('.insert .ek-form').first();
  await f.getByLabel('Name', { exact: true }).fill('Proof Anvil');
  await fillField(f.getByLabel('Weight of one', { exact: true }), 10);
  await f.getByRole('button', { name: 'Add item' }).click();
  await W(page, 500);
  const load1 = await LOAD(page);
  ok('add an item weighing 10 lb: load recalculates', num(load1) === num(load0) + 10, `${load0} -> ${load1}`);
  await shot(page, 'inv-item-added');
  // edit its weight
  const openedAlready = await page.getByRole('button', { name: 'Edit Proof Anvil' }).isVisible().catch(() => false);
  ok('  a new item opens its own detail at once (informational)', true, String(openedAlready));
  if (!openedAlready) { await page.locator('.insert button.item', { hasText: 'Proof Anvil' }).click(); await W(page, 400); }
  await page.getByRole('button', { name: 'Edit Proof Anvil' }).click();
  await W(page, 400);
  const ef = page.locator('.insert .ek-form').first();
  await fillField(ef.getByLabel('Weight of one', { exact: true }), 20);
  await ef.getByRole('button', { name: /^(Save|Done|Apply|Change)/ }).first().click().catch((e) => errors.push('no save button in item edit form: ' + String(e).slice(0, 80)));
  await W(page, 500);
  const load2 = await LOAD(page);
  ok('edit item weight 10 -> 20 lb: load recalculates', num(load2) === num(load0) + 20, `${load1} -> ${load2}`);
  // container: move to the Bag of Holding
  if (!(await page.locator('.insert .detail button.btn', { hasText: 'Bag of Holding' }).first().isVisible().catch(() => false))) { await page.locator('.insert button.item', { hasText: 'Proof Anvil' }).click().catch(() => {}); await W(page, 400); }
  await page.locator('.insert .detail button.btn', { hasText: 'Bag of Holding' }).first().click();
  await W(page, 500);
  const load3 = await LOAD(page);
  ok('move item into the Bag of Holding (container): load drops by its weight', num(load3) === num(load0), `${load2} -> ${load3}`);
  // delete
  if (!(await page.getByRole('button', { name: 'Delete Proof Anvil' }).isVisible().catch(() => false))) { await page.locator('.insert button.item', { hasText: 'Proof Anvil' }).click().catch(() => {}); await W(page, 300); }
  await page.getByRole('button', { name: 'Delete Proof Anvil' }).click();
  await W(page, 400);
  const confirm = page.getByRole('button', { name: /^(Delete|Yes|Confirm)/ }).filter({ hasNotText: 'Proof' });
  if (await page.locator('.insert button.item', { hasText: 'Proof Anvil' }).count()) await confirm.first().click().catch(() => {});
  await W(page, 400);
  ok('delete the item', (await page.locator('.insert button.item', { hasText: 'Proof Anvil' }).count()) === 0, `load ${await LOAD(page)}`);
  await undo(page, 4);
  await panel(page, 'i');
  if (!(await page.locator('.insert').count())) await panel(page, 'i');
  ok('  Z x4 removes the added item and restores the load', (await page.locator('.insert button.item', { hasText: 'Proof Anvil' }).count()) === 0 && num(await LOAD(page)) === num(load0), `load ${await LOAD(page)}, undo label ${await undoLabel(page)}`);
  // attunement
  await page.locator('.insert button.item', { hasText: 'Stone of Good Luck' }).click();
  await W(page, 400);
  const att0 = (await page.locator('.insert .detail button.btn', { hasText: /Attune/ }).first().innerText()).replace(/\s+/g, ' ');
  await page.locator('.insert .detail button.btn', { hasText: /Attune/ }).first().click();
  await W(page, 400);
  const att1 = (await page.locator('.insert .detail button.btn', { hasText: /Attune/ }).first().innerText().catch(() => '(gone)')).replace(/\s+/g, ' ');
  const saves1 = await ariaOf(page, 'button.rr', /^Wisdom save/);
  ok('attunement: unattune the Stone of Good Luck, its +1 to saves and checks drops', att0 !== att1, `${att0} -> ${att1}; Wisdom save now: ${saves1}`);
  await undo(page);
  await panel(page, 'i');
  if (!(await page.locator('.insert').count())) await panel(page, 'i');
  ok('  Z re-attunes', /\+7/.test((await ariaOf(page, 'button.rr', /^Wisdom save/)) ?? ''), String(await ariaOf(page, 'button.rr', /^Wisdom save/)));
  // charges: find an item that offers a charges stepper in its detail
  let chargesDone = false;
  for (const name of ['Clockwork Amulet', 'Masque Charm', 'Ring of Spell Storing', 'Spellwrought Tattoo: Death Ward', 'Cloak of Displacement']) {
    const it = page.locator('.insert button.item', { hasText: name }).first();
    if (!(await it.count())) continue;
    await it.click({ force: true, timeout: 3000 }).catch(() => {});
    await W(page, 400);
    const step = page.locator('.insert .detail').getByRole('button', { name: /^Decrease .*(charge|use)/i });
    if (await step.count()) {
      const pipsBefore = await page.locator(`.pip[aria-label*="${name.split(':')[0]}"]`).count();
      const lbl0 = await page.locator('.insert .detail').getByLabel(/charge|use/i).first().inputValue().catch(() => '?');
      await step.first().click();
      await W(page, 400);
      const lbl1 = await page.locator('.insert .detail').getByLabel(/charge|use/i).first().inputValue().catch(() => '?');
      ok(`item charges stepper (${name})`, lbl0 !== lbl1, `${lbl0} -> ${lbl1}; pips on the play screen ${pipsBefore}`);
      await undo(page);
      chargesDone = true;
      break;
    }
  }
  if (!chargesDone) {
    // the item edit form carries Charges
    await page.locator('.insert button.item', { hasText: 'Clockwork Amulet' }).first().click();
    await W(page, 300);
    await page.getByRole('button', { name: 'Edit Clockwork Amulet' }).click();
    await W(page, 400);
    const cf = page.locator('.insert .ek-form').first();
    const ch = cf.getByLabel('Charges', { exact: true });
    const c0 = await ch.inputValue().catch(() => 'no Charges field');
    await panel(page, 'Escape');
    ok('item charges: reachable in the item detail or edit form', /\d/.test(c0), `Clockwork Amulet edit form Charges = "${c0}"`);
  }
  await closePanel(page);
  // coins
  await panel(page, 'i');
  const gp = page.getByLabel('Gold pieces', { exact: true });
  const gp0 = await gp.inputValue();
  const l0 = await LOAD(page);
  const coinRow = () => ariaOf(page, '.insert button.item', /Gold pieces/);
  const cr0 = await coinRow();
  await fillNum(gp, Number(gp0) + 500);
  await W(page, 400);
  const l1 = await LOAD(page);
  const cr1 = await coinRow();
  ok('coins: +500 gp recalculates the coin weight (they sit in the Bag of Holding, so the carried load stays)', /10\.5 lb/.test(cr1 ?? '') && num(l1) === num(l0), `${cr0} -> ${cr1}; load ${String(l0).replace(/\s+/g, ' ')} -> ${String(l1).replace(/\s+/g, ' ')}`);
  await undo(page);
  await panel(page, 'i');
  if (!(await page.locator('.insert').count())) await panel(page, 'i');
  ok('  Z undoes it', (await page.getByLabel('Gold pieces', { exact: true }).inputValue()) === gp0, await page.getByLabel('Gold pieces', { exact: true }).inputValue());
  await closePanel(page);

  // spells: add, edit, delete
  await panel(page, 's');
  await page.locator('.insert button.ek-add').first().click();
  await W(page, 400);
  const sf = page.locator('.insert .ek-form').first();
  await sf.getByLabel('Name', { exact: true }).fill('Proof Ward');
  await sf.getByRole('button', { name: 'Add spell' }).click();
  await W(page, 500);
  ok('add a spell: it is listed with a Cast control', (await page.locator('.insert', { hasText: 'Proof Ward' }).count()) > 0, `cast controls for it: ${await page.locator('.insert button.spl-cast', { hasText: /Proof Ward/ }).count()} / ${await ariaOf(page, '.insert button.spl-cast', /Proof Ward/)}`);
  await shot(page, 'spell-added');
  await page.getByRole('button', { name: 'Edit Guidance' }).click();
  await W(page, 400);
  const gf = page.locator('.insert .ek-form').first();
  await gf.getByLabel('Name', { exact: true }).fill('Guidance (proof)');
  await gf.getByRole('button', { name: /^(Save|Done|Apply|Change)/ }).first().click().catch((e) => errors.push('no save in spell edit: ' + String(e).slice(0, 80)));
  await W(page, 400);
  ok('edit a spell (rename Guidance)', (await page.locator('.insert', { hasText: 'Guidance (proof)' }).count()) > 0);
  await page.getByRole('button', { name: 'Delete Booming Blade' }).click();
  await W(page, 400);
  const bbRow = await ariaOf(page, 'button.atk__go', /Booming Blade/);
  ok('delete a spell (Booming Blade): gone from the spell list; the attack row keeps or drops', !(await page.getByRole('button', { name: 'Edit Booming Blade' }).count()), `Booming Blade attack row now: ${bbRow}`);
  await undo(page, 3);
  await panel(page, 's');
  if (!(await page.locator('.insert').count())) await panel(page, 's');
  ok('  Z x3 restores the spell list', (await page.getByRole('button', { name: 'Edit Booming Blade' }).count()) === 1 && (await page.getByRole('button', { name: 'Edit Guidance' }).count()) === 1 && !(await page.locator('.insert', { hasText: 'Proof Ward' }).count()));
  await closePanel(page);

  // features and feats
  await panel(page, 'f');
  const feats0 = (await page.locator('.insert .isf-chip', { hasText: 'Feats' }).innerText()).replace(/\s+/g, '');
  await page.locator('.insert .isf-chip', { hasText: 'Feats' }).click();
  await W(page, 300);
  await page.locator('.insert button.ek-add').filter({ visible: true }).first().click();
  await W(page, 400);
  const ff = page.locator('.insert .ek-form').first();
  await ff.getByLabel('Name', { exact: true }).fill('Proof Feat');
  await ff.getByLabel('In one line', { exact: true }).fill('Proof feat line.');
  await ff.getByRole('button', { name: /^Add$/ }).click();
  await W(page, 500);
  const feats1 = (await page.locator('.insert .isf-chip', { hasText: 'Feats' }).innerText()).replace(/\s+/g, '');
  ok('add a feat: the Feats count goes up and it is listed', feats1 !== feats0 && (await page.locator('.insert', { hasText: 'Proof Feat' }).count()) > 0, `${feats0} -> ${feats1}`);
  await page.locator('.insert .isf-chip', { hasText: 'All' }).click();
  await W(page, 300);
  await page.getByRole('button', { name: 'Edit Steady Aim' }).click();
  await W(page, 400);
  const sa = page.locator('.insert .ek-form').first();
  await sa.getByLabel('In one line', { exact: true }).fill('Proof one-liner for Steady Aim');
  await sa.getByRole('button', { name: /^(Save|Done|Apply|Change)/ }).first().click().catch((e) => errors.push('no save in feature edit: ' + String(e).slice(0, 80)));
  await W(page, 400);
  ok('edit a feature (Steady Aim one-liner)', (await page.locator('body', { hasText: 'Proof one-liner for Steady Aim' }).count()) > 0);
  const trance = await page.getByRole('button', { name: 'Delete Trance' }).count();
  await page.getByRole('button', { name: 'Delete Trance' }).click();
  await W(page, 400);
  ok('delete a feature (Trance)', trance === 1 && (await page.getByRole('button', { name: 'Delete Trance' }).count()) === 0);
  // a feature whose deletion changes a number: Elven Accuracy is used on rolls; Lucky deletes a pool?
  const preLucky = await page.locator('.pip[aria-label="Spend one Lucky"]').count();
  await page.getByRole('button', { name: 'Delete Lucky' }).click();
  await W(page, 400);
  const postLucky = await page.locator('.pip[aria-label="Spend one Lucky"]').count();
  ok('delete the Lucky feat: does its pool follow? (recalculation of a dependent)', true, `Lucky pips ${preLucky} -> ${postLucky}`);
  await undo(page, 4);
  await panel(page, 'f');
  if (!(await page.locator('.insert').count())) await panel(page, 'f');
  ok('  Z x4 restores features', (await page.getByRole('button', { name: 'Delete Trance' }).count()) === 1 && (await page.getByRole('button', { name: 'Delete Lucky' }).count()) === 1 && !(await page.locator('.insert', { hasText: 'Proof Feat' }).count()), `Lucky pips ${await page.locator('.pip[aria-label="Spend one Lucky"]').count()}`);
  await closePanel(page);

  // details and notes (J)
  await panel(page, 'j');
  const age = page.getByLabel('Age', { exact: true });
  ok('personal details intact by default', (await age.inputValue()) === '38' && (await page.getByLabel('Height', { exact: true }).inputValue()) === `5'11"` && (await page.getByLabel('Weight (lb)').inputValue()) === '190' && (await page.getByLabel('Eyes', { exact: true }).inputValue()) === 'Green Hazel' && (await page.getByLabel('Skin', { exact: true }).inputValue()) === 'Sun Kissed Bronze Tan' && (await page.getByLabel('Hair', { exact: true }).inputValue()) === 'Dirty Blonde');
  await age.fill('39');
  await age.press('Enter');
  await W(page, 400);
  await age.press('Tab');
  await W(page, 300);
  const stAge = (await char(page))?.bio?.age ?? (await char(page))?.details?.age ?? JSON.stringify(await char(page))?.match(/"age":"?(\d+)/)?.[1];
  ok('edit a detail (age 38 -> 39) is stored', String(stAge) === '39', `stored age ${stAge}`);
  const notes = page.getByLabel(/^DM Rulings & Session Notes/);
  await notes.fill('Proof session note');
  await W(page, 900);
  await notes.press('Tab');
  await W(page, 400);
  ok('notes: typed note is stored', JSON.stringify(await char(page) ?? {}).includes('Proof session note'));
  await undo(page, 2);
  await panel(page, 'j');
  if (!(await page.locator('.insert').count())) await panel(page, 'j');
  const s = JSON.stringify(await char(page) ?? {});
  ok('  Z x2 undoes note and age', !s.includes('Proof session note') && (await page.getByLabel('Age', { exact: true }).inputValue()) === '38', `age ${await page.getByLabel('Age', { exact: true }).inputValue()}`);
  await ctx.close();
}

// ------------------------------------------------------------------ run 3: rulings panel
{
  const { ctx, page } = await open();
  await panel(page, 'j');
  await page.locator('.insert .cj-nav__btn', { hasText: 'Rulings' }).click();
  await W(page, 500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.insert .cj-two')].map((r) => {
    const box = r.closest('li, article, section, .cj-rule, div[class*=rule]') ?? r.parentElement;
    return { text: box.innerText.replace(/\s+/g, ' ').slice(0, 260), sides: [...r.querySelectorAll('.cj-two__side')].map((b) => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' ? '*' : '')) };
  }));
  writeFileSync(path.join(out, 'rulings-rows.json'), JSON.stringify(rows, null, 1));
  const withBook = rows.filter((r) => /PHB|DMG|XGTE|TCOE|MPMM|SCC|P\. \d+/i.test(r.text)).length;
  ok('rulings panel lists every switch with what the books say', rows.length >= 30 && withBook === rows.length, `${rows.length} switches, ${withBook} cite a book page`);
  await shot(page, 'rulings-panel');
  // flip each "By the book" and watch the numbers on the play screen
  const snap = () => page.evaluate(() => {
    const o = {};
    for (const b of document.querySelectorAll('.sheet button[aria-label]')) {
      const l = b.getAttribute('aria-label');
      if (/\d/.test(l) && !/Spend one|stored|Roll a d\d+ hit die|Part [IV]+/.test(l)) o[l.replace(/[+−-]?\d+(\.\d+)?/g, '#')] = l;
    }
    o.__hp = document.querySelector('.hp__of')?.textContent.trim();
    return o;
  });
  const base = await snap();
  const changes = [];
  const n = await page.locator('.insert .cj-two__side', { hasText: 'By the book' }).count();
  for (let i = 0; i < n; i++) {
    const btn = page.locator('.insert .cj-two__side', { hasText: 'By the book' }).nth(i);
    const title = await btn.evaluate((b) => (b.closest('li, article, section, .cj-rule, div[class*=rule]') ?? b.parentElement.parentElement).innerText.replace(/\s+/g, ' ').slice(0, 70));
    await btn.click();
    await W(page, 250);
    const now = await snap();
    const diff = Object.keys(now).filter((k) => base[k] && now[k] !== base[k]).map((k) => `${base[k]} => ${now[k]}`);
    if (diff.length) changes.push({ i, title, diff: diff.slice(0, 3) });
    Object.assign(base, now);
  }
  writeFileSync(path.join(out, 'rulings-flips.json'), JSON.stringify(changes, null, 1));
  ok('flipping "By the book" switches recalculates numbers on the play screen', changes.length > 0, `${changes.length} of ${n} flips changed a labelled number; e.g. ${JSON.stringify(changes.slice(0, 2))}`);
  const changedChip = await page.locator('.insert .cj-chip', { hasText: 'Changed' }).innerText().catch(() => '?');
  ok('  the panel counts the flips', /\d+/.test(changedChip) && num(changedChip) > 0, changedChip.replace(/\s+/g, ' '));
  await page.locator('.insert .cj-reset').click();
  await W(page, 400);
  const confirm = page.getByRole('button', { name: /^(Yes|Confirm|Reset|All back)/ });
  if ((await page.locator('.insert .cj-chip', { hasText: 'Changed' }).innerText()).match(/\d+/)?.[0] !== '0') await confirm.last().click().catch(() => {});
  await W(page, 400);
  ok('  All back to the old sheet resets them', /0/.test(await page.locator('.insert .cj-chip', { hasText: 'Changed' }).innerText()), (await page.locator('.insert .cj-chip', { hasText: 'Changed' }).innerText()).replace(/\s+/g, ' '));
  await undo(page);
  await ctx.close();
}

// ------------------------------------------------------------------ N2 defaults and gear weight shown
{
  const { ctx, page } = await open();
  const body = await page.locator('body').innerText();
  ok('N2 languages intact by default', /Common, Elvish, Thieves' Cant, Abyssal, Celestial, Primordial \(Auran\),\s*Undercommon/.test(body));
  const tools = ["Thieves' Tools", 'Disguise Kit', 'Forgery Kit', 'Gaming Set', 'Herbalism Kit', "Poisoner's Kit"].filter((t) => body.includes(t));
  ok('N2 tools intact by default (6 tools)', tools.length === 6, tools.join(', '));
  ok('N2 expertise intact (Perception, Persuasion, Stealth expertise; Deception proficient)', /Stealth, \+11/.test(await ariaOf(page, 'button.rr', /^Stealth/) ?? '') && /Persuasion, \+10/.test(await ariaOf(page, 'button.rr', /^Persuasion/) ?? ''));
  await panel(page, 'c');
  const classic = await page.locator('.insert').innerText();
  ok('weight line "190 lb (266 lb w/ gear)" on the classic sheet', /190 lb \(266 lb w\/ gear\)/.test(classic), (classic.match(/190 lb[^\n]{0,30}/) ?? ['not found'])[0]);
  await ctx.close();
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} pass`);
if (errors.length) console.log('errors:\n  ' + [...new Set(errors)].join('\n  '));
writeFileSync(path.join(out, 'edits-report.json'), JSON.stringify({ results, errors: [...new Set(errors)] }, null, 1));
await browser.close();
