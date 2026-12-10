// Steps to the tavern, then looks at the paper: hand, slip, sheet pulled up. node scripts/v5.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'p'; fs.mkdirSync(`shots/${tag}`, { recursive: true });
  const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 900)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 800)));
  await p.goto(`http://127.0.0.1:${port}/?step`);
  await p.waitForFunction(() => window.__vista, null, { timeout: 60000 }).catch(() => logs.push('never ready'));
  let n = 0; const shot = async (name) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 }); };
  const step = (secs, fps = 24) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.round(s * f); for (let i = 0; i < k; i++) { v.frame(1 / f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, Math.round(v.painted * 100), v.cur]; }, [secs, fps]);
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 12; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[2] === 1) break; }
  console.log('at', await step(4.2)); await p.waitForTimeout(900); await step(0.2); await shot('seated');
  await p.mouse.move(560, 640); await p.waitForTimeout(500); await step(0.1); await shot('hover');
  await p.mouse.click(560, 600); await p.waitForTimeout(600); await step(0.1); await shot('held');
  await p.keyboard.press('Escape'); await p.click('.sheet .head'); await p.waitForTimeout(300); await step(1.6); await p.waitForTimeout(700); await shot('sheet');
  await p.mouse.move(300, 400); await p.mouse.wheel(0, 700); await p.waitForTimeout(500); await step(0.1); await shot('sheet-scrolled');
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors');
  await b.close(); srv.close();
})();
