const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('console', (m) => { if (!/GPU stall/.test(m.text())) console.log('PAGE:', m.type(), m.text().slice(0, 600)); }); p.on('pageerror', (e) => console.log('PAGEERR', String(e.stack || e.message).slice(0, 600)));
  let t = Date.now(); const lap = (s) => { console.log(s, Date.now() - t, 'ms'); t = Date.now(); };
  await p.goto(`http://127.0.0.1:${port}/?step`); lap('goto');
  await p.waitForFunction(() => window.__vista, null, { timeout: 60000 }); lap('ready');
  console.log(await p.evaluate(() => { const v = window.__vista; const t0 = performance.now(); v.frame(1 / 30); const a = performance.now() - t0; v.renderer.getContext().finish(); return ['one frame ms', Math.round(a), 'with finish', Math.round(performance.now() - t0), 'lost', v.renderer.getContext().isContextLost()]; })); lap('frame1');
  console.log(await p.evaluate(() => { const v = window.__vista; const t0 = performance.now(); for (let i = 0; i < 5; i++) v.frame(1 / 30); v.renderer.getContext().finish(); return ['5 frames ms', Math.round(performance.now() - t0)]; })); lap('frames');
  await p.screenshot({ path: 'shots/_dbg.jpg', type: 'jpeg', quality: 80, timeout: 60000 }).then(() => lap('shot ok')).catch((e) => lap('shot FAIL ' + String(e.message).slice(0, 80)));
  await b.close(); srv.close();
})();
