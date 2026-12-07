// Round 2 by keyboard: same turn second attack (is Sneak Attack offered twice?), new turn, disadvantage, Clockwork, Sneak control, Mind Sliver, Lucky.
const out = {};
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
const last = async () => {
  const u = await lib.ui(page);
  return u.lastRoll ? { kind: u.lastRoll.kind, title: u.lastRoll.title, total: u.lastRoll.total } : null;
};
const dmLast = async () => ((await lib.dmText(page)) ?? []).slice(-1)[0];
const dmBox = () =>
  page.evaluate(() => {
    const el = document.querySelector('.caption__text, .caption pre, .caption__body, .caption');
    const inner = [...document.querySelectorAll('.caption *')].find((e) => e.scrollHeight > e.clientHeight + 2);
    return { cls: el?.className, scroller: inner ? { cls: inner.className, scrollH: inner.scrollHeight, clientH: inner.clientHeight, scrollTop: inner.scrollTop } : null };
  });
out.dmBox = await dmBox();

// same turn: Q then Enter. Sneak Attack was used by the crit.
await lib.faces(page, [[12, 20], [3, 20], [5, 20]]);
await page.keyboard.press('q');
await page.waitForTimeout(1300);
out.sameTurnHit = await lib.stripText(page);
await page.keyboard.press('Enter');
await page.waitForTimeout(1500);
out.sameTurnDmg = await lib.stripText(page);
out.sameTurnDm = await dmLast();
await lib.shot(page, 'a10-same-turn-second-attack');

// N: new turn
out.newTurnMs = await lib.timed(page, () => page.keyboard.press('n'), () => /available/.test(document.querySelector('.econ')?.getAttribute('aria-label') ?? ''));
await page.waitForTimeout(300);
out.turnAfterN = await page.evaluate(() => [...document.querySelectorAll('.econ')].map((e) => e.getAttribute('aria-label')).join(' | '));
out.barAfterN = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));

// X: disadvantage; Q rapier
await page.keyboard.press('x');
await page.waitForTimeout(350);
out.modeX = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));
out.sneakNoteX = await page.evaluate(() => document.querySelector('.combat__bar, .rollbar')?.innerText.replace(/\s+/g, ' ').slice(-120));
await lib.shot(page, 'a11-armed-dis');
await lib.faces(page, [[17, 20], [6, 20]]);
await page.keyboard.press('q');
await page.waitForTimeout(1400);
out.disHit = await lib.stripText(page);
await lib.shot(page, 'a12-dis-roll');
// U: Lucky on it
await lib.faces(page, [[15, 20]]);
await page.keyboard.press('u');
await page.waitForTimeout(1300);
out.lucky = await lib.stripText(page);
out.luckyDm = await dmLast();
await lib.shot(page, 'a13-lucky');
await page.keyboard.press('Enter');
await page.waitForTimeout(1300);
out.disDmg = await lib.stripText(page);
out.disDm = await dmLast();
out.rowsAfter = await rows();

// X again: back to normal. N. "=" Clockwork, E Green-Flame Blade
await page.keyboard.press('n');
await page.waitForTimeout(200);
await page.keyboard.press('x');
await page.waitForTimeout(300);
out.modeBack = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));
await page.keyboard.press('=');
await page.waitForTimeout(350);
out.modeClock = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));
await lib.shot(page, 'a14-armed-clockwork');
await page.keyboard.press('e');
await page.waitForTimeout(1400);
out.clockHit = await lib.stripText(page);
out.clockDm = await dmLast();
await lib.shot(page, 'a15-clockwork-roll');
out.modeAfterClock = await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode'));
out.amulet = (await lib.sheet(page)).resources?.find?.((r) => /clockwork/i.test(r.name ?? r.id))?.cur;

// B: Sneak Attack control cycles
const sneak = () => page.evaluate(() => [...document.querySelectorAll('.seg3__o')].find((e) => e.getAttribute('aria-checked') === 'true')?.innerText);
out.sneak0 = await sneak();
await page.keyboard.press('b');
await page.waitForTimeout(200);
out.sneak1 = await sneak();
await page.keyboard.press('b');
await page.waitForTimeout(200);
out.sneak2 = await sneak();
await lib.shot(page, 'a16-sneak-hold');
await page.keyboard.press('Enter');
await page.waitForTimeout(1300);
out.holdDmg = await lib.stripText(page);
out.holdDm = await dmLast();
await page.keyboard.press('b');
await page.waitForTimeout(200);
out.sneak3 = await sneak();

// T: Mind Sliver (save attack -> its damage)
await page.keyboard.press('n');
await page.waitForTimeout(200);
await page.keyboard.press('t');
await page.waitForTimeout(1400);
out.sliver = await lib.stripText(page);
out.sliverDm = await dmLast();
await lib.shot(page, 'a17-mind-sliver');
out.rowsEnd = await rows();
out.dmBoxEnd = await dmBox();
return out;
