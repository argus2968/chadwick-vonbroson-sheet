// Holds the scroll at fixed places and keeps a still of each. node scripts/v6.cjs <tag> <T,T,...>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 's'; const stops = (process.argv[3] || '0,0.35,0.6,1,1.25,1.75,2.5,3').split(',').map(Number); fs.mkdirSync(`shots/${tag}`, { recursive: true });
  const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = Number(process.env.W || 1280), H = Math.round(W * 9 / 16);
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1200)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 800)));
  await p.goto(`http://127.0.0.1:${port}/?step`);
  await p.waitForFunction(() => window.__vista, null, { timeout: 60000 }).catch(() => logs.push('never ready'));
  let n = 0; const shot = async (name) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 90, timeout: 120000 }); };
  await p.mouse.move(W * 0.7, H * 0.4);
  for (const T of stops) {
    const st = await p.evaluate((T) => { const v = window.__vista; const gl = v.renderer.getContext(); v.auto = false; v.lastScrub = v.time + 99; for (let i = 0; i < 400; i++) { v.Tt = T; v.lastScrub = v.time; v.frame(1 / 24); if (i % 3 === 2) gl.finish(); if (Math.abs(v.T - T) < 0.002 && i > 20) break; } gl.finish(); return [v.phase, Math.round(v.T * 100) / 100, v.cur, v.motes.length]; }, T);
    await shot('T' + T); console.log(T, st);
  }
  console.log(logs.slice(0, 4).join('\n---\n') || 'no errors');
  await b.close(); srv.close();
})();
