// scratch probe (not a check): what shrinks above the hand when the pointer crosses cards at 960
import { chromium } from 'playwright';
const url = process.argv[2];
const b = await chromium.launch({ headless: true });
const ctx = await b.newContext({ viewport: { width: 960, height: 1040 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const p = await ctx.newPage();
await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(800);
const m = (label) => p.evaluate((label) => {
  const h = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : '-'; };
  const sit = document.querySelector('.sit');
  return `${label}: tdeck ${h('.tdeck')} ev ${h('.ev')} under ${h('.tdeck__under')} sit ${h('.sit')} (min ${sit?.style.minHeight}) sitW ${sit ? Math.round(sit.getBoundingClientRect().width) : '-'} for "${document.querySelector('.sit__for')?.textContent}" hand@${Math.round(document.querySelector('.hand').getBoundingClientRect().top)}`;
}, label);
console.log(await m('rest'));
const card = async (id) => p.locator(`.tcard[data-card="${id}"]`).boundingBox();
for (const id of ['attack:atk-gfb', 'attack:atk-ms', 'spell:wall-of-force']) {
  const bb = await card(id);
  await p.mouse.move(bb.x + bb.width / 2, bb.y + 20, { steps: 6 });
  await p.waitForTimeout(300);
  console.log(await m(`on ${id}`));
}
await p.mouse.move(4, 4, { steps: 4 });
await p.waitForTimeout(300);
console.log(await m('away'));
await b.close();
