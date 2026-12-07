import { launch, open, shots, ui, faces } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
// make the store save once, then edit the saved character and reload
const { ctx, page } = await open(b, { w: 1280, h: 1300 });
await page.keyboard.press('a'); await page.waitForTimeout(200); await page.keyboard.press('a'); await page.waitForTimeout(400);
const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('chadwick_vonbroson_v3')));
const c = stored.character ?? stored;
const base = c.attacks;
const add = [
  { ...base.find((a) => a.id === 'atk-rapier'), id: 'atk-x1', name: 'Shortsword of Long Testing Name', ck: null, legacy: undefined },
  { ...base.find((a) => a.id === 'atk-rapier'), id: 'atk-x2', name: 'Whip', ck: null, legacy: undefined },
  { ...base.find((a) => a.id === 'atk-rapier'), id: 'atk-x3', name: 'Hand Crossbow', kind: 'ranged', ck: null, legacy: undefined },
];
c.attacks = [...base, ...add];
const lucky = c.resources.find((p) => p.id === 'lucky');
c.resources = [...c.resources, { ...lucky, id: 'pool-x1', name: 'Bardic Inspiration (test)', max: 4, cur: 4, ck: null }, { ...lucky, id: 'pool-x2', name: 'Ki Points (test)', max: 7, cur: 7, recharge: 'short', ck: null }];
const f0 = c.features[0];
c.features = [...c.features, ...Array.from({ length: 10 }, (_, i) => ({ ...c.features[(i % 10) + 3], id: `feat-x${i}`, name: `Test Feature Number ${i + 1}`, ck: null, legacy: undefined, effects: [] }))];
await page.evaluate((s) => localStorage.setItem('chadwick_vonbroson_v3', s), JSON.stringify(stored));
await ctx.close();
// reopen in new contexts with that storage
for (const [w, h] of [[1280, 1300], [960, 1040]]) {
  const ctx2 = await b.newContext({ viewport: { width: w, height: h } });
  await ctx2.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('chadwick_vonbroson_v3', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(stored));
  const p = await ctx2.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  const { url } = await import('./b12-lib.mjs');
  await p.goto(url); await p.waitForTimeout(1800); await p.mouse.move(2, 2);
  const r = await p.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > 0.05; };
    const boxes = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => e.getBoundingClientRect());
    const overl = (sel) => { const B = boxes(sel); let n = 0; const ex = []; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], c = B[j]; const w = Math.min(a.right, c.right) - Math.max(a.left, c.left), h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (w > 2 && h > 2) { n++; ex.push(`${i}x${j} ${Math.round(w)}x${Math.round(h)}`); } } return { count: B.length, overlaps: n, ex: ex.slice(0, 5) }; };
    // big zones must not overlap
    const zones = overl('.mast--main, .outcome, .rollbar, .combat, .bonus, .pools, .rail, .mast--side, .defend, .mount, .ref');
    const names = [...document.querySelectorAll('.atk__name')].map((e) => e.textContent);
    const poolNames = [...document.querySelectorAll('.pools .pool')].map((e) => e.innerText.replace(/\n/g, ' ').slice(0, 40));
    const feats = [...document.querySelectorAll('.feats li')].map((e) => e.innerText.replace(/\n/g, ' ').slice(0, 30));
    const app = document.querySelector('.app');
    return { names, atkRows: overl('.atks > li'), pools: overl('.pools .pool'), poolNames, feats: overl('.feats li'), featNames: feats.filter((f) => /Test Feature/.test(f)), zones, frameH: Math.round(document.querySelector('.sheet__frame').getBoundingClientRect().height), appScroll: app?.scrollHeight };
  });
  console.log(w, JSON.stringify(r, null, 0), errs);
  // capture whole height by scrolling
  for (let i = 0, y = 0; y < r.appScroll; i++, y += h - 100) {
    await p.evaluate((yy) => (document.querySelector('.app').scrollTop = yy), y); await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(shots, `${w}-stress-${i}.png`) });
  }
  // roll a new attack
  await p.evaluate(() => (document.querySelector('.app').scrollTop = 0));
  const keys = await p.$$eval('.atks > li', (ls) => ls.map((l) => (l.querySelector('.tohit .key')?.textContent ?? '∅') + ':' + l.querySelector('.atk__name')?.textContent));
  console.log(' keys', keys.join(' | '));
  await ctx2.close();
}
await b.close();
