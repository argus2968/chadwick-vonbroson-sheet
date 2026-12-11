// The page as a person gets it: its own clock, no stepping. Waits for the fight to reach your turn. node scripts/v9.cjs
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const logs = []; p.on('console', (m) => { if (m.type() === 'error' && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 600)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?tavern`); await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 });
  const t0 = Date.now(); let last = '';
  for (let i = 0; i < 110; i++) {
    await p.waitForTimeout(2000);
    const s = await p.evaluate(() => { const v = window.__vista, d = window.__play.dash; return `${v.phase} T=${v.T.toFixed(2)} t=${v.time.toFixed(1)} view=${d.view ? d.view.phase + ' r' + d.view.round + ' ' + (d.view.activeId || '') : 'none'}`; });
    if (s !== last && i % 4 === 0) console.log(((Date.now() - t0)/1000).toFixed(0) + 's', s); last = s;
    if (/view=player/.test(s)) { console.log('reached your turn at', ((Date.now() - t0)/1000).toFixed(0) + 's', s); break; }
  }
  fs.mkdirSync('shots/final', { recursive: true }); await p.waitForTimeout(2500); await p.screenshot({ path: 'shots/final/your-turn.jpg', type: 'jpeg', quality: 88 });
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 3000) r(n/3); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  console.log('frames a second on the software renderer:', fps.toFixed(1));
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors'); await b.close(); srv.close();
})();
