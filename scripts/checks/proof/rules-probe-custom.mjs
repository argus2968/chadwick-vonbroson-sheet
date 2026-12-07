// Rules lens: Elven Accuracy on custom attacks (any 5e character): a DEX custom row left at the
// form's defaults, and a STR row with the toggle on.
import { launch, close, open, ui, faces, draws, key, click, settle, text } from './rules-lib.mjs';
await launch();
const { page, errors } = await open();
async function add(name, stat, dmg, elven) {
  await click(page, /^Edit attacks/);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Add attack', exact: true }).last().click();
  await page.waitForTimeout(500);
  const form = page.locator('form').filter({ hasText: 'New attack' }).last();
  await form.getByLabel('Name', { exact: true }).fill(name);
  await form.getByLabel('Uses').selectOption(stat).catch(async (e) => { console.log('select fail', e.message.slice(0, 80)); });
  await form.getByLabel('Damage').fill(dmg);
  if (elven) await form.getByLabel('Elven Accuracy applies').click();
  await page.waitForTimeout(200);
  await form.getByRole('button', { name: /Add attack/ }).click();
  await page.waitForTimeout(600);

  await page.getByRole('button', { name: /^Stop editing attacks/ }).first().click().catch(() => {});
  await page.waitForTimeout(400);
}
try {
  await add('Hand Crossbow', 'DEX', '1d6+4', false);
  await add('Unarmed Strike', 'STR', '1+-1', true);
} catch (e) { console.log('form error', e.message.slice(0, 300)); await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/custom-form-error.png' }); }
const rows = await page.$$eval('button', (els) => els.map((e) => e.getAttribute('aria-label') || '').filter((t) => /^Roll to hit with (Hand|Unarmed)/.test(t)));
console.log('rows', rows);
for (const nm of ['Hand Crossbow', 'Unarmed Strike']) {
  await key(page, 'a');
  const bar = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));
  if (bar !== 'adv') await key(page, 'a');
  await faces(page, [[4, 20], [13, 20], [8, 20]]);
  await page.getByRole('button', { name: new RegExp('^Roll to hit with ' + nm) }).first().click().catch((e) => console.log('no row', nm));
  await settle(page);
  const u = await ui(page);
  const t = await text(page);
  console.log(nm, 'd20s', JSON.stringify(u.engineRoll?.d20s), u.dmLines, '| warn lines', t.split('\n').filter((l) => /elven|strength/i.test(l)).slice(0, 4));
}
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/custom-attacks.png' });
console.log(errors);
await close();
