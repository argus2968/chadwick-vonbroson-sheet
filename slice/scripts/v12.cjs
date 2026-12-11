// Stepping back out of the fight and coming back in: the fight must wait, and go on afterwards. node scripts/v12.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'b'; fs.mkdirSync(`shots/${tag}`, { recursive: true }); const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = Number(process.env.W || 1024), H = Math.round(W*9/16);
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?step`); await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 });
  let n = 0; const shot = async (name) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 }); };
  const step = (secs, fps = 20) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.max(1, Math.round(s*f)); for (let i = 0; i < k; i++) { v.frame(1/f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, v.cur, Math.round(v.T*100)/100]; }, [secs, fps]);
  const st = () => p.evaluate(() => { const d = window.__play.dash; const v = d.view; return { phase: v?.phase, round: v?.round, active: v?.activeId, fightShown: !!document.querySelector('.fight'), handUp: !!document.querySelector('.hand.up'), sheet: !!document.querySelector('.sheet'), T: Math.round(window.__vista.T*100)/100 }; });
  const run = async (ms, until) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { await step(0.2); await p.waitForTimeout(30); const d = await p.evaluate(() => { const D = window.__play.dash; if (D.reaction) D.answerReaction('pass'); if (D.choice) D.answerChoice(D.choice.options[D.choice.options.length - 1].id); return true; }); if (until && await p.evaluate(until)) return true; } return false; };
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 14; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[1] === 1) break; }
  await step(3.6); await p.waitForTimeout(1700);
  console.log('my turn reached:', await run(240000, () => window.__play.dash.view?.phase === 'player'), JSON.stringify(await st()));
  await step(0.6); await shot('in-the-fight');
  const before = await st();
  await p.evaluate(() => window.__vista.scrub(-700)); await step(2.6); await p.waitForTimeout(200); await shot('stepping-back-out'); console.log('stepped back:', JSON.stringify(await st()));
  await p.evaluate(() => window.__vista.scrub(-1600)); await step(7.0); await p.waitForTimeout(200); await shot('back-on-the-hill'); console.log('on the hill:', JSON.stringify(await st()));
  await p.evaluate(() => window.__vista.travel(1)); for (let i = 0; i < 16; i++) { const s = await step(1.0); if (s[0] === 'painted' && s[1] === 1 && s[2] >= 2.99) break; }
  await step(2.0); await p.waitForTimeout(300); await shot('back-in-the-fight'); const back = await st(); console.log('back in:', JSON.stringify(back));
  console.log('the fight waited:', before.round === back.round && before.active === back.active && back.phase === 'player');
  await p.evaluate(() => window.__play.endTurn());
  console.log('and goes on:', await run(120000, () => { const v = window.__play.dash.view; return v.activeId !== 'chadwick'; }), JSON.stringify(await st()));
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors'); await b.close(); srv.close();
})();
