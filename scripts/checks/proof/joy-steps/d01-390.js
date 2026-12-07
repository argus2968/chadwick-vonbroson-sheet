// Phone, 390 x 844, touch. The first minute: what the first screen is, an attack by touch, damage, being hit, a panel.
const out = {};
const c = () => lib.sheet(page);
const scrollTop = () => page.evaluate(() => document.querySelector('.app').scrollTop);
out.pageH = await lib.pageHeight(page);
out.overflowX = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, app: document.querySelector('.app').scrollWidth, w: window.innerWidth }));
out.order = await page.evaluate(() => ['.mast', '.hp', '.ac', '.sun', '.strip', '.caption', '.combat__bar', '[data-row]', '.defend', '.tiles', '.pools', '.rail', '.ref, .reference'].map((s) => { const e = document.querySelector(s); return e ? `${s}@${Math.round(e.getBoundingClientRect().top + document.querySelector('.app').scrollTop)}+${Math.round(e.getBoundingClientRect().height)}` : `${s}:none`; }));
out.small = await page.evaluate(() => [...document.querySelectorAll('.sheet__frame button, .sheet__frame [role="button"], .sheet__frame input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 40 || r.width < 40) && !e.classList.contains('term') ; }).map((e) => `${(e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').slice(0, 28)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`).slice(0, 25));
out.cut = await page.evaluate(() => [...document.querySelectorAll('.sheet__frame *')].filter((e) => { const r = e.getBoundingClientRect(); return e.children.length === 0 && r.width > 0 && r.right > window.innerWidth + 1 && (e.textContent ?? '').trim(); }).map((e) => `${String(e.className).slice(0, 20)} "${e.textContent.trim().slice(0, 24)}" right=${Math.round(e.getBoundingClientRect().right)}`).slice(0, 12));
await lib.shot(page, 'd01-390-rest');
await lib.tallShot(page, 'd02-390-whole');
// tap the first attack
const go = page.locator('[data-row="atk-bb"] .atk__go');
await go.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
out.scrollToAttack = await scrollTop();
await lib.shot(page, 'd03-390-at-attacks');
await lib.faces(page, [[17, 20]]);
const gb = await go.boundingBox();
await page.touchscreen.tap(gb.x + gb.width / 2, gb.y + 20);
await page.waitForTimeout(1300);
out.scrollAfterTap = await scrollTop();
out.sunInView = await page.evaluate(() => { const r = document.querySelector('.sun')?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom), window.innerHeight] : null; });
out.stripInView = await page.evaluate(() => { const r = document.querySelector('.strip')?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom)] : null; });
out.strip = await lib.stripText(page);
await lib.shot(page, 'd04-390-after-tap');
// damage
const dmg = page.locator('[data-row="atk-bb"] .dmgbtn');
const db = await dmg.boundingBox();
await page.touchscreen.tap(db.x + db.width / 2, db.y + db.height / 2);
await page.waitForTimeout(1500);
out.dmgStrip = await lib.stripText(page);
out.scrollAfterDmg = await scrollTop();
await lib.shot(page, 'd05-390-after-damage');
// the tab bar and a panel
out.tabs = await page.evaluate(() => [...document.querySelectorAll('.ptabs button, .paneltabs button, [class*="tabs"] button')].filter((e) => getComputedStyle(e.parentElement).position === 'fixed' || getComputedStyle(e.parentElement.parentElement).position === 'fixed').map((e) => `${e.textContent.replace(/\s+/g, ' ')} ${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)}`));
const inv = page.locator('button').filter({ hasText: /INVENTORY/i }).last();
await inv.tap().catch(async () => { await inv.click(); });
await page.waitForTimeout(800);
out.insert = await lib.boxes(page, ['.insert']);
await lib.shot(page, 'd06-390-inventory');
await page.locator('.insert').getByRole('button', { name: /close/i }).first().tap().catch(() => {});
await page.waitForTimeout(400);
return out;
