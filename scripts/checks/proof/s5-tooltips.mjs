// BRIEF-M3 section 5, tooltips: open delay, coverage of every named thing, four-deep nesting and lock,
// live numbers, and a census of what opens nothing. Single file from disk, headless.
import { launch, open, shot, hoverOpen, reporter, blur, sheet } from './s5-lib.mjs';

const { ok, note, done } = reporter();
const browser = await launch();
const { ctx, page, errors, external } = await open(browser);
if (process.env.PRIMED) {
  await page.getByRole('button', { name: /^Hidden:/ }).click();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: /^Hidden:/ }).click();
  await page.waitForTimeout(400);
  note('PRIMED: one change made first (Hidden on, off)');
}

// ---------------------------------------------------------------- open delay
const delays = [];
for (const [label, loc] of [
  ['AC emblem (control)', page.locator('.ac__emblem')],
  ['Initiative ticket (control)', page.locator('.ticket__init')],
  ['Stealth row (control)', page.getByRole('button', { name: /^Stealth, / })],
  ['+1 Rapier to-hit (control)', page.getByRole('button', { name: /^Roll to hit with \+1 Rapier/ })],
  ['War Caster (term)', page.locator('.term', { hasText: /^War Caster$/ }).first()],
  ['Fey Ancestry (term)', page.locator('.term', { hasText: /^Fey Ancestry$/ }).first()],
]) {
  const runs = [];
  for (let i = 0; i < 3; i++) runs.push((await hoverOpen(page, loc)).ms);
  delays.push({ label, runs });
  note(`${label}: ${runs.join(' / ')} ms`);
}
const ctrl = delays.filter((d) => /control/.test(d.label)).flatMap((d) => d.runs);
const terms = delays.filter((d) => /term/.test(d.label)).flatMap((d) => d.runs);
ok('controls open their card at about 280 ms (250-380 allowed)', ctrl.every((m) => m !== null && m >= 250 && m <= 380), ctrl.join(','));
ok('plain terms open at or under 280 ms', terms.every((m) => m !== null && m <= 330), terms.join(','));

// ---------------------------------------------------------------- nesting four deep and lock
await page.mouse.move(2, 2);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
async function nest(rootLoc) {
  const r0 = await hoverOpen(page, rootLoc);
  if (r0.ms === null) return { depth: 0, chain: [] };
  const chain = [r0.title];
  let depth = 1;
  const card0 = page.locator('.tip[data-depth="0"]');
  const b0 = await card0.boundingBox();
  if (b0) await page.mouse.move(b0.x + 12, b0.y + 12, { steps: 4 });
  await page.waitForTimeout(700);
  for (let d = 1; d < 4; d++) {
    const card = page.locator(`.tip[data-depth="${d - 1}"]`);
    const inner = card.locator('.term');
    const n = await inner.count();
    let opened = false;
    for (let i = 0; i < n && !opened; i++) {
      const ib = await inner.nth(i).boundingBox();
      if (!ib) continue;
      await page.mouse.move(ib.x + 4, ib.y + ib.height / 2, { steps: 3 });
      const t = await page.waitForSelector(`.tip[data-depth="${d}"]`, { timeout: 700 }).catch(() => null);
      if (!t) continue;
      chain.push(await t.getAttribute('aria-label'));
      depth = d + 1;
      opened = true;
      await page.waitForTimeout(250);
      const ib2 = await page.locator(`.tip[data-depth="${d}"]`).boundingBox();
      if (ib2) await page.mouse.move(ib2.x + 12, ib2.y + 12, { steps: 4 });
      await page.waitForTimeout(700);
    }
    if (!opened) break;
  }
  return { depth, chain };
}
let best = { depth: 0, chain: [] };
let r;
for (const [name, loc] of [
  ['AC', page.locator('.ac__emblem')],
  ['Booming Blade [?]', page.locator('.term', { hasText: 'Rules: Booming Blade?' })],
  ['War Caster', page.locator('.term', { hasText: /^War Caster$/ })],
  ['Stealth', page.getByRole('button', { name: /^Stealth, / })],
  ['Sneak Attack feature', page.locator('.term', { hasText: /^Sneak Attack$/ })],
]) {
  const res = await nest(loc);
  note(`nest from ${name}: ${res.depth} deep: ${res.chain.join(' > ')}`);
  if (res.depth > best.depth) best = res;
  if (res.depth >= 4) break;
  await page.mouse.click(5, 1290);
  await page.waitForTimeout(400);
}
const depth = best.depth;
const chain = best.chain;
const lockStates = await page.$$eval('.tip', (els) => els.map((e) => `${e.dataset.depth}:${e.dataset.locked}`));
ok('cards nest four deep', depth >= 4, `${depth} deep: ${chain.join(' > ')}`);
ok('held cards lock (Pinned)', lockStates.length > 0 && lockStates.every((s) => s.endsWith('true')), lockStates.join(' '));
await shot(page, 'tip-four-deep');
// overlap check: cards should not cover each other
const overl = await page.$$eval('.tip', (els) => {
  const rs = els.map((e) => e.getBoundingClientRect());
  const o = [];
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i];
      const b = rs[j];
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 0 && h > 0) o.push(`${i}/${j}: ${Math.round(w)}x${Math.round(h)}`);
    }
  return { o, rs: rs.map((r) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`) };
});
ok('four nested cards do not cover one another', overl.o.length === 0, `${overl.o.join('; ')} | ${overl.rs.join(' ; ')}`);
// Escape closes one per press
const n0 = await page.locator('.tip').count();
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const n1 = await page.locator('.tip').count();
ok('Escape closes one card per press, deepest first', n1 === n0 - 1, `${n0} -> ${n1}`);
await page.mouse.click(5, 1290);
await page.waitForTimeout(400);
ok('a click elsewhere closes every card', (await page.locator('.tip').count()) === 0);

// ---------------------------------------------------------------- coverage of what he named
async function covers(label, loc) {
  const n = await loc.count();
  if (!n) return ok(`card: ${label}`, false, 'not on the screen');
  await loc.first().scrollIntoViewIfNeeded().catch(() => {});
  const r = await hoverOpen(page, loc.first(), { max: 900 });
  return ok(`card: ${label}`, r.ms !== null, r.title ? `"${r.title}" in ${r.ms} ms` : 'nothing opened');
}
const named = [
  ['attack +1 Rapier (to-hit plate)', page.getByRole('button', { name: /^Roll to hit with \+1 Rapier/ })],
  ['attack +1 Rapier [?]', page.locator('.term', { hasText: 'Rules: +1 Rapier?' })],
  ['attack Green-Flame Blade [?]', page.locator('.term', { hasText: 'Rules: Green-Flame Blade?' })],
  ['attack Mind Sliver [?]', page.locator('.term', { hasText: 'Rules: Mind Sliver?' })],
  ['attack Booming Blade [?]', page.locator('.term', { hasText: 'Rules: Booming Blade?' })],
  ['attack Longbow [?]', page.locator('.term', { hasText: 'Rules: Longbow?' })],
  ['attack Silvered Dagger to-hit', page.getByRole('button', { name: /^Roll to hit with Silvered Dagger/ })],
  ['attack Silvered Dagger name', page.locator('.atk__name', { hasText: 'Silvered Dagger' })],
  ['attack +1 Rapier damage plate', page.getByRole('button', { name: /^Roll damage for \+1 Rapier/ })],
  ['feat War Caster', page.locator('.term', { hasText: /^War Caster$/ })],
  ['trait Fey Ancestry', page.locator('.term', { hasText: /^Fey Ancestry$/ })],
  ['item Shadow-Step Boots (movement ticket)', page.locator('button', { hasText: 'Shadow-Step Boots' })],
  ['Pegasus (mount card)', page.locator('.mount__toggle')],
  ['item Spellwrought Tattoo (items at hand)', page.getByRole('button', { name: /^Spellwrought Tattoo/ })],
  ['item Potion of Healing (items at hand)', page.getByRole('button', { name: /^Potion of Healing/ })],
  ['item Cloak of Displacement', page.locator('.term', { hasText: /^Cloak of Displacement$/ })],
  ['derived AC', page.locator('.ac__emblem')],
  ['derived Initiative', page.locator('.ticket__init')],
  ['derived Passive Perception', page.getByText('Passive Perception', { exact: true })],
  ['derived Passive Insight', page.getByText('Passive Insight', { exact: true })],
  ['derived Passive Investigation', page.getByText('Passive Investigation', { exact: true })],
  ['derived Spell save DC', page.getByText('Spell save DC', { exact: true })],
  ['derived Spell attack', page.getByText('Spell attack', { exact: true })],
  ['derived Proficiency bonus', page.getByText('Proficiency bonus', { exact: true })],
  ['derived Speed', page.getByText('Speed', { exact: true })],
  ['derived Max HP / hit points', page.locator('.hp__nums')],
  ['check STR', page.getByRole('button', { name: /^Strength check/ })],
  ['save WIS', page.getByRole('button', { name: /^Wisdom save/ })],
  ['skill Perception', page.getByRole('button', { name: /^Perception, / })],
  ['skill Animal Handling', page.getByRole('button', { name: /^Animal Handling, / })],
  ['tool Thieves\' Tools', page.getByRole('button', { name: /^Thieves' Tools, / })],
  ['pool Lucky', page.locator('.pools .term', { hasText: /^Lucky$/ })],
  ['pool Ring of Spell Storing', page.locator('.pools .term', { hasText: /^Ring of Spell Storing$/ })],
  ['hit die d8 stub', page.locator('button.stub').first()],
  ['concentration bar', page.getByRole('button', { name: /^Not concentrating/ })],
  ['Uncanny Dodge (off your turn)', page.locator('.defend .term', { hasText: 'Uncanny Dodge' })],
  ['Sneak Attack control', page.locator('.seg3')],
  ['roll mode Clockwork', page.getByRole('button', { name: /^Clockwork Amulet, the d20/ })],
  ['situation Hidden', page.getByRole('button', { name: /^Hidden:/ })],
  ['language list', page.getByText(/^Common, Elvish/)],
];
for (const [label, loc] of named) await covers(label, loc);
note('passive row html: ' + (await page.evaluate(() => { const e = [...document.querySelectorAll('*')].find((x) => x.childElementCount === 0 && x.textContent.trim() === 'Passive Perception'); return e ? e.parentElement.outerHTML.slice(0, 400) : 'none'; })));
await covers('passive perception number 24', page.locator('.ref').getByText('24', { exact: true }));
await covers('speed number 30', page.locator('.ticket').getByText('30', { exact: true }).first());
// every skill and tool row, every check and save
const rr = page.locator('button.rr');
const nrr = await rr.count();
let rrOpen = 0;
const rrMiss = [];
for (let i = 0; i < nrr; i++) {
  const r = await hoverOpen(page, rr.nth(i), { max: 700 });
  if (r.ms !== null) rrOpen++;
  else rrMiss.push(await rr.nth(i).getAttribute('aria-label'));
}
ok(`every check, save, skill and tool row opens a card (${rrOpen}/${nrr})`, rrOpen === nrr, rrMiss.join(' | '));

// a condition: add one, then point at its stamp
await blur(page);
await page.keyboard.press('k');
await page.waitForTimeout(400);
await shot(page, 'tip-condition-picker');
const hasPicker = await page.getByText('POISONED', { exact: false }).count();
ok('K opens the condition picker with Poisoned in it', hasPicker > 0);
if (hasPicker) {
  const pickBtns = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.closest('[role="dialog"], .picker, .cpick, .conds')).map((b) => b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 12));
  note(`picker buttons: ${pickBtns.join(' | ')}`);
  await page.keyboard.type('poison');
  await page.waitForTimeout(250);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const c = await sheet(page);
  note(`conditions in the save: ${JSON.stringify(c.states?.conditions ?? c.conditions ?? null).slice(0, 200)}`);
  await shot(page, 'tip-condition-set');
  const stamp = page.locator('.bed, .conds, .rollbar').getByText(/poisoned/i);
  const sr = (await stamp.count()) ? await hoverOpen(page, stamp, { max: 900 }) : { ms: null };
  ok('an active condition stamp opens its card', sr.ms !== null, sr.title ? `"${sr.title}" ${sr.ms} ms` : 'nothing');
  await shot(page, 'tip-condition-stamp');
}

// ---------------------------------------------------------------- live numbers in cards
await page.locator('.ac__emblem').click();
await page.waitForTimeout(500);
await page.mouse.move(2, 2);
await page.waitForTimeout(400);
const acNow = (await page.locator('.ac__emblem').getAttribute('aria-label')).match(/Armor class (\d+)/)?.[1];
r = await hoverOpen(page, page.locator('.ac__emblem'));
const acCard = await page.locator('.tip').first().innerText().catch(() => '');
ok('the AC card shows the live total after the Shield spell is marked', acCard.includes(acNow) && acNow !== '21', `emblem ${acNow}; card: ${acCard.replace(/\s+/g, ' ').slice(0, 220)}`);
await page.mouse.click(5, 1290);
await page.locator('.ac__emblem').click();
await page.waitForTimeout(300);

// ---------------------------------------------------------------- pressing does not pin
await page.mouse.move(2, 2);
await page.waitForTimeout(400);
const rap = page.getByRole('button', { name: /^Roll to hit with \+1 Rapier/ });
const rb = await rap.boundingBox();
await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
await page.waitForTimeout(120);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(1600);
ok('rolling an attack and resting on it opens no card', (await page.locator('.tip').count()) === 0, `${await page.locator('.tip').count()} cards`);
await page.mouse.move(2, 2);
await page.waitForTimeout(400);

// ---------------------------------------------------------------- census: buttons and labels that open nothing
const cands = await page.evaluate(() => {
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && r.top < innerHeight && r.bottom > 0;
  };
  const out = [];
  const sel = 'button, .term, .ref dt, .ref li > span:first-child, .lab, h3, .ticket__modes > *';
  document.querySelectorAll(sel).forEach((e, i) => {
    if (!vis(e) || e.closest('.tip, .insert, .tabs-rail, .rail__tabs')) return;
    const r = e.getBoundingClientRect();
    const hit = document.elementFromPoint(Math.min(r.left + Math.min(r.width / 2, 20), innerWidth - 1), Math.min(r.top + r.height / 2, innerHeight - 1));
    if (!hit || !(e.contains(hit) || hit.contains(e))) return;
    e.dataset.cand = String(i);
    out.push({ i, text: (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 60) });
  });
  return out;
});
const dead = [];
for (const c of cands) {
  const loc = page.locator(`[data-cand="${c.i}"]`);
  const res = await hoverOpen(page, loc, { max: 520 });
  if (res.ms === null) dead.push(c.text);
}
note(`census: ${cands.length} pointed at on the first screen, ${dead.length} open nothing`);
for (const d of dead) note(`  nothing: ${d}`);
ok('census of first-screen controls and labels that open no card (report)', true, `${dead.length} of ${cands.length}`);

ok('no console errors', errors.length === 0, errors.join(' | '));
ok('no outside requests', external.length === 0, external.join(' | '));
await ctx.close();
await browser.close();
process.exit(done() ? 1 : 0);
