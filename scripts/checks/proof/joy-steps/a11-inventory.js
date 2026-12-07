// The Inventory panel by key: open, look, add an item into the Bag of Holding, check the load.
const out = {};
const c = () => lib.sheet(page);
await lib.blurAll(page);
out.openMs = await lib.timed(page, () => page.keyboard.press('i'), () => !!document.querySelector('.insert'));
await page.waitForTimeout(700);
out.insertBox = await lib.boxes(page, ['.insert', '.insert__body']);
out.covered = await page.evaluate(() => {
  const ins = document.querySelector('.insert')?.getBoundingClientRect();
  if (!ins) return null;
  const hit = (sel) => [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.right > ins.left && r.left < ins.right && r.bottom > ins.top && r.top < ins.bottom && r.width > 0; }).length;
  return { insertLeft: Math.round(ins.left), insertTop: Math.round(ins.top), attackNames: hit('.atk__name'), dmgPlates: hit('.dmgbtn'), toHit: hit('.tohit, .atk__hit'), strip: hit('.strip') };
});
await lib.shot(page, 'a70-inventory-open');
out.panelText = await page.evaluate(() => document.querySelector('.insert')?.innerText.replace(/\s+/g, ' ').slice(0, 1200));
out.controls = await page.evaluate(() => [...document.querySelectorAll('.insert button, .insert input, .insert select')].slice(0, 60).map((e) => `${e.tagName[0]}:${(e.getAttribute('aria-label') ?? e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 36)}`));
return out;
