// Rules lens proof (Milestone 3): CLAUDE.md hard rules 1-6 driven through the built single file,
// opened from disk, headless, seeded dice. Usage: node scripts/checks/proof/rules-proof.mjs
import { launch, close, open, ui, sheet, faces, draws, key, click, settle, text, ok, results, blur } from './rules-lib.mjs';
import { writeFileSync } from 'node:fs';

const SHOTS = 'docs/design/shots/m3/proof/rules';
const log = [];
const note = (...a) => { const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(s); console.log('   ' + s); };
await launch();

async function pick(page, re) {
  await key(page, 'k', 600);
  await page.getByRole('option', { name: re }).first().click({ timeout: 4000 });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}
async function roll(page, name, fs, wait = 1300) {
  await faces(page, fs);
  await click(page, name);
  await settle(page, wait);
  const u = await ui(page);
  return { u, r: u.engineRoll, d: await draws(page) };
}
async function dmg(page, name, fs) {
  await faces(page, fs);
  await click(page, name);
  await settle(page);
  const u = await ui(page);
  return { u, dm: u.engineDamage, d: await draws(page), lines: u.dmLines };
}
const lineAfter = (t, head) => { const ls = t.split('\n').map((x) => x.trim()); const i = ls.findIndex((x) => x === head); return i < 0 ? null : ls.slice(i + 1, i + 4).filter(Boolean).join(' / '); };

// ---------------------------------------------------------------- rule 4: Elven Accuracy
{
  const { page, ctx, errors } = await open();
  await key(page, 'a');
  const cases = [
    ['+1 Rapier (DEX attack)', /^Roll to hit with \+1 Rapier/, 3],
    ['Longbow (DEX attack)', /^Roll to hit with Longbow/, 3],
    ['Booming Blade (DEX attack)', /^Roll to hit with Booming Blade/, 3],
    ['Stealth (skill)', /^Stealth, \+11/, 2],
    ['Dexterity save', /^Dexterity save/, 2],
    ['Dexterity check', /^Dexterity check/, 2],
    ["Thieves' Tools (tool)", /^Thieves' Tools/, 2],
    ['Initiative', /^Roll initiative/, 2],
  ];
  for (const [label, re, want] of cases) {
    const { r, d } = await roll(page, re, [[4, 20], [13, 20], [8, 20]]);
    ok(`Elven Accuracy: ${label} with Advantage rolls ${want} d20`, r?.d20s?.length === want && d.drawn === want, `d20s=${JSON.stringify(r?.d20s)} drawn=${d.drawn} tag=${r?.tag} detail=${r?.detail}`);
    await key(page, 'a'); // the bar may clear after an attack; set again
    const bar = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));
    if (bar !== 'adv') await key(page, 'a');
  }
  // spell attack (CHA) is not on the play screen rows; checked through the engine plan in unit tests only
  await ctx.close();
}
// Elven Accuracy is a per-row toggle; check a STR row / a character without the feat at the engine level is out of the app; noted in report.

// ---------------------------------------------------------------- rule 6 and nat 20 / nat 1
{
  const { page, ctx } = await open();
  let x = await roll(page, /^Athletics, \+0/, [[20, 20]]);
  ok('Natural 20 on a skill check: no automatic success, no critical', x.r?.total === 20 && !x.r?.critical && !/crit|success|auto/i.test(x.u.dmLines.join(' ')), `${x.u.dmLines.join(' | ')} critical=${x.r?.critical} passed=${x.r?.passed}`);
  x = await roll(page, /^Strength save/, [[1, 20]]);
  ok('Natural 1 on a saving throw: no automatic failure, total is 1 + bonus', x.r?.total === 2 && !/fail|miss/i.test(x.u.dmLines.join(' ')), `${x.u.dmLines.join(' | ')} passed=${x.r?.passed}`);
  x = await roll(page, /^Strength save/, [[20, 20]]);
  ok('Natural 20 on a saving throw: no automatic success', x.r?.total === 21 && !/crit|auto/i.test(x.u.dmLines.join(' ')), `${x.u.dmLines.join(' | ')}`);
  x = await roll(page, /^Roll to hit with \+1 Rapier/, [[1, 20]]);
  ok('Natural 1 on an attack: flagged NAT 1 (an automatic miss) in the DM line', x.r?.natural1 && /nat 1|miss/i.test(x.u.dmLines.join(' ')), `${x.u.dmLines.join(' | ')} tag=${x.r?.tag} critical=${x.r?.critical}`);
  note('nat 1 attack: the line says NAT 1 but not MISS; damage button still offered?', await page.getByRole('button', { name: /^Roll damage$|Roll damage/ }).count());
  await page.screenshot({ path: `${SHOTS}/nat1-attack.png` });
  x = await roll(page, /^Roll to hit with \+1 Rapier/, [[20, 20]]);
  ok('Natural 20 on an attack: critical hit', x.r?.critical && /crit/i.test(x.u.dmLines.join(' ') + ' ' + x.r?.tag), `${x.u.dmLines.join(' | ')} tag=${x.r?.tag}`);
  // damage after the crit: 1d8 weapon -> 2d8, sneak 3d6 -> 6d6 (rapier sneak via Rakish Audacity solo)
  const dd = await dmg(page, /^Roll damage for \+1 Rapier/, [[1, 8], [2, 8], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6]]);
  ok('Critical hit damage after a natural 20 doubles weapon and Sneak Attack dice (2d8 + 6d6 + 5)', dd.d.drawn === 8 && dd.dm?.total === 3 + 21 + 5, `drawn=${dd.d.drawn} total=${dd.dm?.total} line=${dd.lines.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- death saves
{
  const { page, ctx } = await open();
  const box = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
  await box.fill('70');
  await click(page, 'Damage', { exact: true });
  await settle(page, 1500);
  const s = await sheet(page);
  ok('70 damage drops him to 0 hit points (no instant death: 0 excess < 70 max)', s.vitals.hp === 0, `hp=${s.vitals.hp}`);
  // the first press on the death save button, with the pointer still where the Damage button was
  {
    const rb = page.getByRole('button', { name: /^Roll a death save/ }).first();
    const pinnedNow = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /^PINNED$/i.test(e.textContent?.trim() ?? '')).length);
    await faces(page, [[15, 20], [15, 20], [15, 20]]);
    await rb.click();
    await settle(page, 1300);
    const ds = (await sheet(page)).vitals.deathSaves;
    ok('First press on the death save button right after dropping to 0 (pointer still there) rolls it', ds?.successes === 1, `pinned rule cards before the press=${pinnedNow}; deathSaves after=${JSON.stringify(ds)}; line=${(await ui(page)).dmLines.join(' | ')}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.mouse.move(2, 2); await page.waitForTimeout(300);
  }
  const deathBtns = await page.$$eval('button', (els) => els.map((e) => e.getAttribute('aria-label') || e.textContent.trim()).filter((t) => /death/i.test(t)));
  note('death buttons:', deathBtns);
  await page.screenshot({ path: `${SHOTS}/zero-hp.png` });
  const dsName = /^Roll a death save/;
  await key(page, 'a');
  let x = await roll(page, dsName, [[4, 20], [12, 20], [3, 20]]);
  ok('Death save with Advantage rolls 2 d20 (never 3)', x.r?.d20s?.length === 2, `d20s=${JSON.stringify(x.r?.d20s)} line=${x.u.dmLines.join(' | ')}`);
  let s2 = await sheet(page);
  note('death saves after 12:', s2.vitals.deathSaves ?? s2.combat?.deathSaves);
  // nat 1 -> two failures
  const dsBefore = (await sheet(page)).vitals.deathSaves;
  x = await roll(page, dsName, [[1, 20], [1, 20], [1, 20]]);
  const dsAfter = (await sheet(page)).vitals.deathSaves;
  ok('Death save natural 1 counts as two failures', dsAfter && dsBefore && dsAfter.failures - dsBefore.failures === 2 && x.r?.d20s?.length === 2, `before=${JSON.stringify(dsBefore)} after=${JSON.stringify(dsAfter)} dice=${JSON.stringify(x.r?.d20s)} line=${x.u.dmLines.join(' | ')}`);
  // nat 20 -> regain 1 hp
  x = await roll(page, dsName, [[20, 20], [20, 20], [20, 20]]);
  const s3 = await sheet(page);
  ok('Death save natural 20 regains 1 hit point', s3.vitals.hp === 1, `hp=${s3.vitals.hp} line=${x.u.dmLines.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- War Caster opportunity attack crit
{
  const { page, ctx } = await open();
  const label = await page.getByRole('button', { name: /^Roll damage for Opportunity attack/ }).first().textContent();
  note('OA damage label at rest:', label);
  let x = await roll(page, /^Roll to hit with Opportunity attack/, [[20, 20], [20, 20], [20, 20]]);
  ok('OA roll: natural 20 is a critical hit', x.r?.critical, `d20s=${JSON.stringify(x.r?.d20s)} line=${x.u.dmLines.join(' | ')} sneak=${JSON.stringify(x.r?.plan?.sneakAttack)}`);
  // feed 1s so we can count: rapier 2d8, BB hit 2d8, sneak 6d6, move 2d8 (not 4d8)
  const fs = Array.from({ length: 30 }, () => [1, 8]);
  const dd = await dmg(page, /^Roll damage for Opportunity attack/, fs);
  note('OA crit damage', JSON.stringify(dd.dm).slice(0, 1800));
  const terms = (dd.dm?.terms ?? dd.dm?.parts ?? []);
  ok('War Caster OA crit: weapon 2d8, Booming Blade hit 2d8, Sneak Attack 6d6, movement 2d8 (12 dice)', dd.d.drawn === 12 && /BB Move \(no crit\)/.test(dd.lines.join(' ')) && /2d8\[[^\]]*\] BB Move/.test(dd.lines.join(' ')), `drawn=${dd.d.drawn} total=${dd.dm?.total} line=${dd.lines.join(' | ')}`);
  await page.screenshot({ path: `${SHOTS}/oa-crit.png` });
  await ctx.close();
}

// ---------------------------------------------------------------- Clockwork Amulet keeps disadvantage
{
  const { page, ctx } = await open();
  await pick(page, /^Poisoned/);
  await key(page, '=');
  let x = await roll(page, /^Roll to hit with \+1 Rapier/, [[19, 20], [19, 20]]);
  ok('Clockwork Amulet: no d20 drawn, d20 counts as 10 (total 18)', x.d.drawn === 0 && x.r?.total === 18, `drawn=${x.d.drawn} total=${x.r?.total} detail=${x.r?.detail} line=${x.u.dmLines.join(' | ')}`);
  ok('Clockwork Amulet keeps disadvantage (Poisoned) and that blocks Sneak Attack', x.r?.plan?.disadvantageReasons?.length > 0 && x.r?.plan?.sneakAttack?.eligible === false, `dis=${JSON.stringify(x.r?.plan?.disadvantageReasons)} sneak=${JSON.stringify(x.r?.plan?.sneakAttack)}`);
  const dd = await dmg(page, /^Roll damage for \+1 Rapier/, Array.from({ length: 10 }, () => [1, 8]));
  ok('Damage after the Clockwork roll under disadvantage: no Sneak Attack dice (1d8 only)', dd.d.drawn === 1, `drawn=${dd.d.drawn} line=${dd.lines.join(' | ')}`);
  await page.screenshot({ path: `${SHOTS}/clockwork-poisoned.png` });
  await ctx.close();
}
{
  const { page, ctx } = await open();
  await key(page, '=');
  let x = await roll(page, /^Roll to hit with \+1 Rapier/, [[19, 20]]);
  ok('Clockwork Amulet without disadvantage: Sneak Attack allowed (Rakish Audacity solo melee)', x.d.drawn === 0 && x.r?.plan?.sneakAttack?.eligible === true, `sneak=${JSON.stringify(x.r?.plan?.sneakAttack)} line=${x.u.dmLines.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- Longbow Sneak Attack
{
  const { page, ctx } = await open();
  let x = await roll(page, /^Roll to hit with Longbow/, [[12, 20]]);
  ok('Longbow, straight roll, no ally: Sneak Attack not eligible (no Rakish Audacity at range)', x.r?.plan?.sneakAttack?.eligible === false, JSON.stringify(x.r?.plan?.sneakAttack));
  let dd = await dmg(page, /^Roll damage for Longbow/, Array.from({ length: 10 }, () => [1, 8]));
  ok('Longbow damage without advantage or ally: 1 die (no 3d6)', dd.d.drawn === 1, `drawn=${dd.d.drawn} ${dd.lines.join(' | ')}`);
  await click(page, /^Ally within 5 ft of target/);
  x = await roll(page, /^Roll to hit with Longbow/, [[12, 20]]);
  ok('Longbow with an ally within 5 ft of the target: Sneak Attack eligible', x.r?.plan?.sneakAttack?.eligible === true, JSON.stringify(x.r?.plan?.sneakAttack));
  await click(page, /^Ally within 5 ft of target/);
  await key(page, 'a');
  x = await roll(page, /^Roll to hit with Longbow/, [[12, 20], [3, 20], [4, 20]]);
  ok('Longbow with advantage: Sneak Attack eligible', x.r?.plan?.sneakAttack?.eligible === true, JSON.stringify(x.r?.plan?.sneakAttack));
  dd = await dmg(page, /^Roll damage for Longbow/, Array.from({ length: 10 }, () => [1, 8]));
  ok('Longbow damage after an advantage roll: 1d8 + 3d6 (4 dice)', dd.d.drawn === 4, `drawn=${dd.d.drawn} ${dd.lines.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- Cloak of Displacement
const cloakOf = async (page) => lineAfter(await text(page), 'CLOAK OF DISPLACEMENT');
{
  const { page, ctx } = await open();
  note('cloak at rest:', await cloakOf(page));
  const box = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
  await box.fill('3');
  await click(page, 'Damage', { exact: true });
  await settle(page, 1200);
  const c1 = await cloakOf(page);
  ok('Cloak of Displacement is suppressed after taking damage', !/^ACTIVE/.test(c1 ?? ''), c1);
  await page.screenshot({ path: `${SHOTS}/cloak-after-damage.png` });
  await key(page, 'n', 900);
  ok('Cloak back after New Turn', /^ACTIVE/.test((await cloakOf(page)) ?? ''), await cloakOf(page));
  await ctx.close();
}
const SUPPRESS = ['Grappled', 'Restrained', 'Incapacitated', 'Paralyzed', 'Petrified', 'Stunned', 'Unconscious', 'Level 5'];
const KEEP = ['Prone', 'Poisoned', 'Blinded', 'Frightened', 'Charmed', 'Deafened', 'Invisible', 'Level 4'];
for (const c of [...SUPPRESS, ...KEEP]) {
  const { page, ctx } = await open();
  await pick(page, new RegExp(`^${c}`));
  const cl = await cloakOf(page);
  if (c.startsWith('Level')) { const sc = await sheet(page); note(`exhaustion ${c}: hp=${sc?.vitals?.hp}/${sc?.vitals?.hpMax ?? ''} exhaustion=${sc?.combat?.exhaustion ?? sc?.vitals?.exhaustion} cloakOn=${sc?.combat?.cloakOn} dm=${((await ui(page)).dmLines ?? []).join(' | ')}`); }
  const want = SUPPRESS.includes(c);
  ok(`Cloak with ${c.startsWith('Level') ? 'exhaustion ' + c : c}: ${want ? 'suppressed' : 'still active'}`, want ? !/^ACTIVE/.test(cl ?? '') : /^ACTIVE/.test(cl ?? ''), cl);
  await ctx.close();
}

// ---------------------------------------------------------------- Ring of Spell Storing: no components
{
  const { page, ctx } = await open();
  await pick(page, /^Silence/);
  const t0 = await text(page);
  await click(page, /^Shield from ring/);
  await settle(page, 1200);
  const u1 = await ui(page);
  const t1 = await text(page);
  const s1 = await sheet(page);
  const warnRing = /silence|verbal/i.test(t1.replace(t0, ''));
  note('ring cast line:', u1.dmLines);
  ok('Shield from the Ring inside Silence: cast with no verbal-component warning', /shield/i.test(u1.dmLines.join(' ')) && !/silence|verbal/i.test(u1.dmLines.join(' ')) && !/verbal/i.test(t1), `${u1.dmLines.join(' | ')}`);
  await key(page, 'n', 800);
  await click(page, /^Shield from slot/);
  await settle(page, 1200);
  const u2 = await ui(page);
  const t2 = await text(page);
  const verbal = t2.split('\n').filter((l) => /verbal|silence/i.test(l));
  ok('Shield from a spell slot inside Silence: cast and warned (verbal component), not refused', /shield/i.test(u2.dmLines.join(' ')) && verbal.length > 0, `${u2.dmLines.join(' | ')} || warn lines: ${verbal.slice(0, 4).join(' / ')}`);
  await page.screenshot({ path: `${SHOTS}/silence-slot-warning.png` });
  await ctx.close();
}

// ---------------------------------------------------------------- Lucky under disadvantage
{
  const { page, ctx } = await open();
  await key(page, 'x');
  let x = await roll(page, /^Roll to hit with \+1 Rapier/, [[5, 20], [17, 20]]);
  ok('Disadvantage keeps the lower die (5)', x.r?.kept === 5, `d20s=${JSON.stringify(x.r?.d20s)} kept=${x.r?.kept}`);
  await faces(page, [[12, 20]]);
  await click(page, /^Lucky: /);
  await settle(page);
  const u = await ui(page);
  const r = u.engineRoll;
  ok('Lucky under disadvantage: a third d20, choose any of the three (PHB p. 167): uses 17', r?.used === 17 || r?.kept === 17, `d20s=${JSON.stringify(r?.d20s)} kept=${r?.kept} used=${r?.used} total=${r?.total} boosts=${JSON.stringify(r?.boosts)} line=${u.dmLines.join(' | ')}`);
  await page.screenshot({ path: `${SHOTS}/lucky-disadvantage.png` });
  await ctx.close();
}

// ---------------------------------------------------------------- Pegasus isolation
{
  const { page, ctx } = await open();
  await pick(page, /^Poisoned/);
  await pick(page, /^Hidden/);
  await key(page, 'x');
  let x = await roll(page, /^Roll Hooves for Pegasus/, [[11, 20], [2, 20], [3, 20], [1, 6], [1, 6], [1, 6], [1, 6]], 1600);
  ok('Pegasus Hooves while he is Poisoned, Hidden and the bar is on Disadvantage: one d20, +6', x.r?.d20s?.length === 1 && x.r?.total === 17, `d20s=${JSON.stringify(x.r?.d20s)} total=${x.r?.total} line=${x.u.dmLines.join(' | ')}`);
  const s = await sheet(page);
  ok('Pegasus roll leaves his Hidden state alone', (s.combat.selfStates ?? s.combat.states ?? []).includes?.('hidden') ?? JSON.stringify(s.combat).includes('hidden'), JSON.stringify(s.combat).slice(0, 300));
  await ctx.close();
}

// ---------------------------------------------------------------- rule 5: nothing from RULES-REVIEW applied by default
{
  const { page, ctx } = await open();
  await key(page, 'n', 600);
  const s = await sheet(page);
  ok('Fresh save carries no ruling switches (settings.rulings empty)', !s.settings?.rulings || Object.keys(s.settings.rulings).length === 0, JSON.stringify(s.settings?.rulings));
  // #10 OA includes BB move dice (old behaviour)
  const lab = await page.getByRole('button', { name: /^Roll damage for Opportunity attack/ }).first().textContent();
  ok('#10 kept: the opportunity attack still adds the Booming Blade movement dice (old sheet)', /2d8/.test(lab), lab);
  // #2 Steady Aim still on after one attack
  await click(page, /^Steady Aim: use/);
  await settle(page, 600);
  let x = await roll(page, /^Roll to hit with \+1 Rapier/, [[3, 20], [4, 20], [5, 20]]);
  x = await roll(page, /^Roll to hit with Booming Blade/, [[3, 20], [4, 20], [5, 20]]);
  ok('#2 kept: Steady Aim still gives advantage to a second attack (old sheet)', x.r?.d20s?.length === 3, `${JSON.stringify(x.r?.d20s)} ${x.r?.plan?.advantageReasons}`);
  // #8 Sneak Attack twice in a turn (old)
  let dd = await dmg(page, /^Roll damage for Booming Blade/, Array.from({ length: 12 }, () => [1, 8]));
  note('2nd sneak in turn drawn', dd.d.drawn, dd.lines);
  // #3 Incapacitated speed 0
  await pick(page, /^Incapacitated/);
  const t = await text(page);
  const sp = t.split('\n').slice(0, 30).join(' ');
  note('speed area with Incapacitated:', sp.slice(0, 200));
  // T6 weight: body weight 190 lb (266 lb w/ gear) appears in the classic panel
  await ctx.close();
}

// ---------------------------------------------------------------- rule 3: personal details, classic sheet + markdown
{
  const { page, ctx } = await open();
  await key(page, 'c', 1200);
  const t = await text(page);
  writeFileSync(`${SHOTS}/classic-panel.txt`, t);
  const want = ['Chadwick VonBroson', 'Charlie', 'Chaotic Good', '38', `5'11"`, '190 lb (266 lb w/ gear)', 'Green Hazel', 'Sun Kissed Bronze Tan', 'Dirty Blonde', 'Shadow-Step Boots'];
  for (const w of want) ok(`Personal detail on the Classic panel: ${w}`, t.toLowerCase().includes(w.toLowerCase()), '');
  await page.screenshot({ path: `${SHOTS}/classic-panel.png` });
  await ctx.close();
}

writeFileSync(`${SHOTS}/rules-proof.json`, JSON.stringify({ results, log }, null, 1));
const f = results.filter((r) => !r.pass);
console.log(`\n${results.length - f.length}/${results.length} pass`);
await close();
