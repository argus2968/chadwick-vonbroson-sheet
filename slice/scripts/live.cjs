// Keeps the page open on the hero's turn so the sheet shader can be swapped and photographed in seconds.
// Drop a JSON file at scripts/.go: { tag, media:[...], ev:[[kind, figureId|[x,y], r, power, rot]], shots:[ms...], crop:[x,y,w,h] }
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('console', (m) => { const t = m.text(); if (/ERROR|error|THREE/.test(t) && !/GPU stall/.test(t)) logs.push(t.slice(0, 900)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.message).slice(0, 400)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.evaluate(() => { window.__slice.ui.settings.speed = 3; });
  await p.click('button.go');
  for (let i = 0; i < 300; i++) { if ((await p.evaluate(() => window.__slice.ui.view.phase)) === 'player') break; await p.waitForTimeout(400); }
  await p.waitForTimeout(2000);
  fs.writeFileSync('scripts/.ready', '1'); console.log('ready');
  for (;;) {
    if (fs.existsSync('scripts/.quit')) break;
    if (!fs.existsSync('scripts/.go')) { await new Promise((r) => setTimeout(r, 300)); continue; }
    let job = {}; try { job = JSON.parse(fs.readFileSync('scripts/.go', 'utf8')); } catch (e) {}
    fs.unlinkSync('scripts/.go'); logs.length = 0;
    const frag = fs.existsSync('scripts/.frag') ? fs.readFileSync('scripts/.frag', 'utf8') : null;
    await p.evaluate(([frag, job]) => {
      const s = window.__slice.stage; const m = s.sheet.scene.children[0].material;
      if (frag) { m.fragmentShader = frag; m.needsUpdate = true; }
      if (job.shot) s.setShot(job.shot, false);
    }, [frag, job]);
    const media = job.media || ['paint', 'print', 'water'];
    for (const med of media) {
      await p.evaluate(([med, job]) => {
        const s = window.__slice.stage; s.sheet.setMedium(med, false); s.sheet.clear();
        for (const e of job.ev || []) { const at = typeof e[1] === 'string' ? s.point(e[1], 'chest') : { x: e[1][0], y: e[1][1] }; s.paper(e[0], at, e[2] || 150, { power: e[3] ?? 1, rot: e[4] ?? 0 }); }
      }, [med, job]);
      let t = 0; const shots = job.shots || [1200];
      for (const ms of shots) {
        await p.waitForTimeout(Math.max(0, ms - t)); t = ms;
        const o = { path: `shots/${job.tag || 'L'}-${med}${shots.length > 1 ? '-' + ms : ''}.jpg`, type: 'jpeg', quality: 88 };
        if (job.crop) o.clip = { x: job.crop[0], y: job.crop[1], width: job.crop[2], height: job.crop[3] };
        await p.screenshot(o);
      }
    }
    fs.writeFileSync('scripts/.done', logs.slice(0, 6).join('\n') || 'ok');
  }
  await b.close();
})();
