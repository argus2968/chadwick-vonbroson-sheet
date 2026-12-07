import { open, sheet, shot } from './pf-lib.mjs';
const out = {};
// 1. rename a built-in attack
{
  const { browser, page } = await open(1280, 1300);
  await page.getByRole('button', { name: 'Edit attacks' }).first().click();
  await page.waitForTimeout(400);
  out.editorNames = await page.$$eval('.atkedit input', (xs) => xs.map((x) => x.value));
  await page.getByRole('button', { name: 'Edit +1 Rapier', exact: true }).click();
  await page.waitForTimeout(300);
  const box = page.locator('.atkedit form input').first();
  await box.fill('Needle');
  await box.press('Enter');
  await page.waitForTimeout(500);
  const s = await sheet(page);
  out.rename = { stored: s.attacks.find((a) => a.id === 'atk-rapier')?.name, rows: await page.$$eval('.atk__name', (xs) => xs.slice(0, 3).map((x) => x.textContent)) };
  out.errs1 = page.errs;
  await browser.close();
}
// 2. panel open at 1280: damage plates reachable
{
  const { browser, page } = await open(1280, 1300);
  await page.keyboard.press('s');
  await page.waitForTimeout(900);
  out.reach = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.atks > li')];
    return rows.map((r) => {
      const name = r.querySelector('.atk__name');
      const dmg = r.querySelector('[class*="dmg"], .atk__dmg, .atk__damage');
      const hit = (el) => { if (!el) return '-'; const b = el.getBoundingClientRect(); const e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e && !e.closest('.insert') ? 'ok' : 'X'; };
      return `${hit(name)}/${hit(dmg)}`;
    });
  });
  out.insertBox = await page.$eval('.insert', (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; });
  await shot(page, '1280-panel-s-open.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.keyboard.press('i'); await page.waitForTimeout(800);
  await shot(page, '1280-panel-i-open.png');
  out.errs2 = page.errs;
  await browser.close();
}
// 3. 1920: pin I, open S
{
  const { browser, page } = await open(1920, 1080);
  await page.keyboard.press('i'); await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Pin Inventory/ }).click(); await page.waitForTimeout(300);
  await page.keyboard.press('s'); await page.waitForTimeout(900);
  out.w1920 = await page.evaluate(() => ({ sheetW: Math.round(document.querySelector('.sheet').getBoundingClientRect().width), inserts: [...document.querySelectorAll('.insert')].map((e) => { const b = e.getBoundingClientRect(); return [e.getAttribute('aria-label'), e.dataset.beside, Math.round(b.x), Math.round(b.width)]; }), rowsAbove: [...document.querySelectorAll('.atks > li')].filter((r) => r.getBoundingClientRect().bottom < innerHeight).length }));
  await shot(page, '1920-pinned-plus-open.png');
  await browser.close();
}
console.log(JSON.stringify(out, null, 1));
