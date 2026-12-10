// A contact sheet of every damage response: one row per damage type, frames across time, slowed so stills can show motion.
const { chromium } = require('playwright');
(async () => {
  const types = (process.argv[2] || 'slashing,piercing,bludgeoning,fire,lightning,thunder,psychic,force,cold,acid,poison,necrotic,radiant').split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('pageerror', (e) => logs.push(String(e.message).slice(0, 300)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.evaluate(() => { window.__slice.ui.settings.speed = 2; });
  await p.click('button.go');
  for (let i = 0; i < 300; i++) { if ((await p.evaluate(() => window.__slice.ui.view.phase)) === 'player') break; await p.waitForTimeout(400); }
  await p.waitForTimeout(1200);
  // slow everything down so a still frame every 150 ms samples the motion finely
  await p.evaluate(() => { const s = window.__slice; s.ui.settings.speed = 0.5; s.stage.timeScale = 0.35; });
  const clip = { x: 700, y: 60, width: 420, height: 500 };
  for (const t of types) {
    p.evaluate((t) => { const r = window.__slice.referee; return r.applyDamage('captain-harker-brass-1', 'chadwick', [{ type: t, amount: 6, dice: [], label: t }], { damageType: t, delivery: 'melee' }, 'Test', { melee: true }); }, t).catch(() => {});
    for (let k = 0; k < 6; k++) { await p.waitForTimeout(k === 0 ? 120 : 190); await p.screenshot({ path: `shots/fx-${t}-${k}.jpg`, type: 'jpeg', quality: 70, clip }); }
    await p.waitForTimeout(2600);
  }
  console.log('errors:', logs.join('\n'));
  await b.close();
})();
