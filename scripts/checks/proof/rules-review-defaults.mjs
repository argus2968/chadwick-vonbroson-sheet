// Rules lens: does the app still play the old sheet's behaviour on the RULES-REVIEW items (rule 5)?
// Each item is driven through the built single file; PASS = the old behaviour (nothing applied by default).
import { launch, close, open, ui, sheet, faces, draws, key, click, settle, text, ok, results } from './rules-lib.mjs';
import { writeFileSync } from 'node:fs';
await launch();
const SHOTS = 'docs/design/shots/m3/proof/rules';
async function pick(page, re) {
  await key(page, 'k', 600);
  await page.getByRole('option', { name: re }).first().click({ timeout: 4000 });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}
async function longRest(page) {
  await page.getByRole('radio', { name: 'Long rest' }).click();
  await page.waitForTimeout(500);
  const t = await page.evaluate(() => document.querySelector('.rest')?.innerText ?? '');
  console.log('   long rest sheet says:', t.replace(/\s+/g, ' ').slice(0, 700));
  await page.getByRole('button', { name: /^(Take|Finish) the long rest/ }).click();
  await page.waitForTimeout(1000);
}
const rollBtn = async (page, name, fs) => { await faces(page, fs); await click(page, name); await settle(page, 1300); const u = await ui(page); return { u, r: u.engineRoll }; };

// #17: Inspiration is spent automatically by the next attack (old sheet)
{
  const { page, ctx } = await open();
  const insp = await page.getByRole('button', { name: /Spend Inspiration/ }).first().getAttribute('aria-label');
  // give him Inspiration: through search
  await key(page, '/', 400); await page.keyboard.type('inspiration'); await page.waitForTimeout(400);
  const top = await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 6).map((e) => e.textContent.trim().slice(0, 60)));
  console.log('search inspiration:', top);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => 0);
  writeFileSync(`${SHOTS}/insp-search.txt`, JSON.stringify(top));
  await ctx.close();
}
// #13 Clockwork attack leaves Hidden in place (old); #2 aside
{
  const { page, ctx } = await open();
  await click(page, /^Hidden: off/);
  await key(page, '=');
  const { u, r } = await rollBtn(page, /^Roll to hit with \+1 Rapier/, [[9, 20]]);
  const s = await sheet(page);
  ok('#13 kept (old sheet): a Clockwork attack leaves Hidden on', s.combat.selfStates.includes('hidden'), `selfStates=${JSON.stringify(s.combat.selfStates)} line=${u.dmLines.join(' | ')} consumes=${JSON.stringify(r?.plan?.consumes)}`);
  await ctx.close();
}
// Hidden without Clockwork: a normal attack ends Hidden (PHB p. 195, old sheet too)
{
  const { page, ctx } = await open();
  await click(page, /^Hidden: off/);
  const { u, r } = await rollBtn(page, /^Roll to hit with \+1 Rapier/, [[9, 20], [2, 20], [3, 20]]);
  const s = await sheet(page);
  ok('Hidden gives advantage (3d20 on the rapier) and the attack ends Hidden', r?.d20s?.length === 3 && !s.combat.selfStates.includes('hidden'), `d20s=${JSON.stringify(r?.d20s)} selfStates=${JSON.stringify(s.combat.selfStates)}`);
  await ctx.close();
}
// T2: long rest refills the Clockwork Amulet (old sheet)
{
  const { page, ctx } = await open();
  await click(page, /^Spend one Clockwork Amulet/);
  await settle(page, 500);
  const before = (await sheet(page)).resources.find((p) => p.id === 'clockwork-amulet')?.cur;
  await click(page, /^Rest: short rest/);
  await page.waitForTimeout(600);
  await longRest(page);
  const s = await sheet(page);
  const after = s.resources.find((p) => p.id === 'clockwork-amulet')?.cur;
  ok('T2 kept (old sheet): Long Rest refills the Clockwork Amulet', before === 0 && after === 1, `before=${before} after=${after} line=${(await ui(page)).dmLines?.join(' | ')}`);
  await page.screenshot({ path: `${SHOTS}/long-rest.png` });
  await ctx.close();
}
// #16a: long rest keeps temporary hit points (old)
{
  const { page, ctx } = await open();
  const temp = page.getByRole('textbox', { name: 'Temporary hit points' }).first();
  await temp.fill('5'); await temp.press('Enter'); await page.waitForTimeout(500);
  await click(page, /^Rest: short rest/);
  await page.waitForTimeout(600);
  await longRest(page);
  const s = await sheet(page);
  ok('#16a kept (old sheet): Long Rest keeps temporary hit points', s?.vitals?.temp === 5, `temp=${s?.vitals?.temp} line=${(await ui(page)).dmLines?.join(' | ')}`);
  await ctx.close();
}
// #15a: Pegasus shows AC 17 with the Shield spell even when not mounted (old)
{
  const { page, ctx } = await open();
  await click(page, /^Armor class 21\. Press to mark the Shield spell/);
  await settle(page, 600);
  const peg = await page.getByRole('button', { name: /^Pegasus Steed:/ }).first().getAttribute('aria-label');
  ok('#15a kept (old sheet): Shield spell on, not mounted: Pegasus AC 17', /armor class 17/.test(peg), peg);
  await ctx.close();
}
// #12: Favored by the Gods on a failed death save does not change the marks (old)
{
  const { page, ctx } = await open();
  const box = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
  await box.fill('70');
  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  await settle(page, 1800);
  await page.keyboard.press('Escape'); await page.mouse.move(2, 2); await page.waitForTimeout(400);
  const { u } = await rollBtn(page, /^Roll a death save/, [[6, 20]]);
  const ds1 = (await sheet(page)).vitals.deathSaves;
  const boosts = await page.$$eval('button', (els) => els.map((e) => e.getAttribute('aria-label') || e.textContent.trim()).filter((t) => /favored|lucky/i.test(t)));
  console.log('boost buttons after a failed death save:', boosts);
  await faces(page, [[4, 4], [4, 4]]);
  await page.getByRole('button', { name: /^Favored by the Gods/ }).first().click().catch((e) => console.log('no favored button', e.message.slice(0, 60)));
  await settle(page, 1300);
  const u2 = await ui(page);
  const ds2 = (await sheet(page)).vitals.deathSaves;
  ok('#12 kept (old sheet): Favored turns the 8 into 16 but the failure mark stays', JSON.stringify(ds1) === JSON.stringify(ds2) && u2.engineRoll?.total === 16, `before=${JSON.stringify(ds1)} after=${JSON.stringify(ds2)} total=${u2.engineRoll?.total} line=${u2.dmLines.join(' | ')}`);
  await ctx.close();
}
writeFileSync(`${SHOTS}/rules-review-defaults.json`, JSON.stringify(results, null, 1));
console.log(`${results.filter((r) => r.pass).length}/${results.length}`);
await close();
