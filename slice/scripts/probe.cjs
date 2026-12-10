const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = [];
  p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 700)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.click('button.go');
  await p.waitForTimeout(11000);
  const out = await p.evaluate(() => {
    const s = window.__slice.stage; const r = {};
    for (const [id, f] of s.figs) r[id] = { art: f.st.art, alpha: +f.u.uAlpha.value.toFixed(2), diss: +f.u.uDissolve.value.toFixed(2), tier: f.u.uTier.value, pos: f.pos, w: Math.round(f.w), h: Math.round(f.h), inShot: f.st.inShot, hasTex: !!f.u.uMap.value, gone: f.gone };
    return { figs: r, banners: (document.querySelector('.banners') || {}).innerHTML?.length, pens: document.querySelectorAll('.pen').length, pensIn: document.querySelectorAll('.pen.in').length, shown: window.__slice.ui.bannersShown, intro: window.__slice.ui.intro, order: window.__slice.ui.view.order };
  });
  console.log(JSON.stringify(out));
  console.log(logs.join('\n'));
  await b.close();
})();
