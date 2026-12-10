// Steps the living painting frame by frame and keeps stills. node scripts/v4.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'v'; fs.mkdirSync(`shots/${tag}`, { recursive: true });
  const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader|WebGL/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 800)));
  await p.goto(`http://127.0.0.1:${port}/?step`);
  await p.waitForFunction(() => window.__vista, null, { timeout: 60000 }).catch(() => logs.push('never ready'));
  let n = 0; const shot = async (name) => { n++; const t0 = Date.now(); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 }); if (n === 1) console.log('first shot took', Date.now() - t0, 'ms', await p.evaluate(() => window.__vista.renderer.getContext().isContextLost())); };
  const step = (secs, fps = 30) => p.evaluate(([s, f]) => { const v = window.__vista; const k = Math.round(s * f); const gl = v.renderer.getContext(); for (let i = 0; i < k; i++) { v.frame(1 / f); if (i % 4 === 3) gl.finish(); } gl.finish(); return [v.phase, Math.round(v.painted * 100), v.motes.length]; }, [secs, fps]);
  await p.mouse.move(900, 380);
  console.log('ink', await step(1.2)); await shot('ink');
  await p.evaluate(() => window.__vista.arrive());
  for (const [dt, name] of [[0.4, 'a0.4'], [0.5, 'a0.9'], [0.6, 'a1.5'], [0.7, 'a2.2'], [0.8, 'a3.0'], [1.0, 'a4.0'], [1.5, 'a5.5'], [2.0, 'a7.5'], [2.5, 'a10']]) { const s = await step(dt); await shot(name); console.log(name, s); if (s[0] === 'painted') break; }
  console.log('settle', await step(3)); await shot('painted');
  if (process.env.TRAVEL) {
    await p.evaluate(() => window.__vista.travel(1));
    for (const [dt, name] of [[0.6, 't0.6'], [0.9, 't1.5'], [1.0, 't2.5'], [1.2, 't3.7'], [0.6, 't4.3'], [0.6, 't4.9'], [0.6, 't5.5'], [0.7, 't6.2'], [0.8, 't7.0'], [1.0, 't8.0'], [1.2, 't9.2'], [1.5, 't10.7'], [2.0, 't12.7'], [2.5, 't15']]) { const s = await step(dt); await shot(name); console.log(name, s, await p.evaluate(() => window.__vista.cur)); if (s[0] === 'painted') break; }
    console.log('settle', await step(2.5)); await shot('tavern');
  } else if (!process.env.NOLEAVE) {
    await p.evaluate(() => window.__vista.leave());
    for (const [dt, name] of [[0.5, 'l0.5'], [0.7, 'l1.2'], [0.8, 'l2.0'], [1.0, 'l3.0'], [1.5, 'l4.5'], [2.0, 'l6.5'], [2.5, 'l9']]) { const s = await step(dt); await shot(name); console.log(name, s); if (s[0] === 'ink') break; }
    console.log('settle', await step(2)); await shot('ink-again');
  }
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors');
  await b.close(); srv.close();
})();
