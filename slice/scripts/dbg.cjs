const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = [];
  p.on('console', (m) => { logs.push(`[${m.type()}] ` + m.text().slice(0, 300)); });
  p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.evaluate(() => { window.__slice.ui.settings.speed = 3; });
  await p.click('button.go');
  for (let i = 0; i < 200; i++) { const ph = await p.evaluate(() => window.__slice.ui.view.phase); if (ph === 'player') break; await p.waitForTimeout(400); }
  await p.waitForTimeout(1500);
  const info = await p.evaluate(async () => {
    const s = window.__slice.stage;
    s.setPose('chadwick', 'attack'); s.setPose('foe-cutthroat-1', 'hurt');
    await new Promise((r) => setTimeout(r, 900));
    const out = {};
    for (const id of ['chadwick', 'foe-cutthroat-1']) { const f = s.figs.get(id); const b = s.screenBox(id); out[id] = { pose: f.pose, w: Math.round(f.w), h: Math.round(f.h), fg: f.foreground, box: b && Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v)])), alpha: f.u.uAlpha.value, diss: f.u.uDissolve.value, tier: f.u.uTier.value, flash: f.u.uFlash.value, squash: f.u.uSquash.value, meta: f.meta, mapOk: !!(f.u.uMap.value && f.u.uMap.value.image), order: f.mesh.renderOrder, vis: f.mesh.visible }; }
    return out;
  });
  console.log(JSON.stringify(info));
  await p.screenshot({ path: 'shots/dbg-pose.jpg', type: 'jpeg', quality: 80 });
  console.log(logs.filter((l) => !/GPU stall/.test(l)).slice(0, 12).join('\n'));
  await b.close();
})();
