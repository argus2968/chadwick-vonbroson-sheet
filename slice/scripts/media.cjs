// Stills of the stage in each medium. node scripts/media.cjs [tag]
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 'm';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text().slice(0, 600)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.message).slice(0, 400)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.evaluate(() => { window.__slice.ui.settings.speed = 3; });
  await p.click('button.go');
  for (let i = 0; i < 300; i++) { if ((await p.evaluate(() => window.__slice.ui.view.phase)) === 'player') break; await p.waitForTimeout(400); }
  await p.waitForTimeout(2500);
  for (const m of ['paint', 'print', 'water']) {
    await p.evaluate((m) => { const s = window.__slice.stage; s.sheet.setMedium(m, false); }, m);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `shots/${tag}-${m}.jpg`, type: 'jpeg', quality: 86 });
  }
  console.log(logs.slice(0, 8).join('\n') || 'no errors');
  await b.close();
})();
