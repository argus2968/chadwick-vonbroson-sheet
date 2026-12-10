// Does the stage clock advance under the virtual clock? Prints stage time, tween count and rAF count per step.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 600 } });
  const cdp = await p.context().newCDPSession(p);
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.evaluate(() => { window.__raf = 0; const tick = () => { window.__raf++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); window.__to = 0; setInterval(() => window.__to++, 10); });
  await p.waitForTimeout(500);
  const read = () => p.evaluate(() => ({ raf: window.__raf, to: window.__to, stageTime: +window.__slice.stage.time.toFixed(3), perf: Math.round(performance.now()), tweens: window.__slice.stage.tweens.length }));
  console.log('real time', JSON.stringify(await read()));
  await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pause' });
  console.log('paused   ', JSON.stringify(await read()));
  for (let i = 0; i < 6; i++) {
    const done = new Promise((r) => cdp.once('Emulation.virtualTimeBudgetExpired', r));
    const t0 = Date.now();
    await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: 100 });
    await done;
    const shot = process.argv[2] === 'shot';
    if (shot) await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
    console.log('+100ms   ', JSON.stringify(await read()), 'took', Date.now() - t0, 'ms');
  }
  await b.close();
})();
