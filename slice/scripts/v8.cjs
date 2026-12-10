// One still of the roll being read out. node scripts/v8.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'r'; fs.mkdirSync(`shots/${tag}`, { recursive: true }); const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = []; p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?step`); await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 });
  const step = (secs, fps = 24) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.max(1, Math.round(s*f)); for (let i = 0; i < k; i++) { v.frame(1/f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, v.cur]; }, [secs, fps]);
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 14; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[1] === 1) break; }
  await step(3.6); await p.waitForTimeout(300); await step(1.5);
  await p.evaluate(() => { const P = window.__play; P.dice.roll([{ kind: 'd20', value: 19, kept: true, tone: 'crimson' }, { kind: 'd20', value: 7, kept: false, tone: 'crimson' }], { size: 1 }).then(() => { P.dice.mark(); P.dice.flare(false); }); });
  await step(1.6);
  await p.evaluate(() => { const d = window.__play.dash; d.readout = { id: 1, label: '+1 Rapier', total: '27', detail: '19, 7 → 19 + 8, against armour 17', outcome: 'Hit', bad: false, crit: false }; d.pop({ target: 'captain-harker-brass-1', text: '14', sub: 'piercing', tone: '#c9d6e8', kind: 'dmg' }, 60000); });
  await p.waitForTimeout(500); await step(0.3);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/readout.jpg`, type: 'jpeg', quality: 90, timeout: 120000 });
  console.log(logs.join('\n') || 'no errors'); await b.close(); srv.close();
})();
