// Your hand of cards: at rest, reached for, held, aimed, played. node scripts/v13.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'h'; fs.mkdirSync(`shots/${tag}`, { recursive: true }); const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = Number(process.env.W || 1280), H = Math.round(W*9/16);
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?step`); await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 });
  let n = 0; const shot = async (name) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 90, timeout: 120000 }); };
  const step = (secs, fps = 20) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.max(1, Math.round(s*f)); for (let i = 0; i < k; i++) { v.frame(1/f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, v.cur]; }, [secs, fps]);
  const run = async (ms, until) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { await step(0.2); await p.waitForTimeout(30); await p.evaluate(() => { const D = window.__play.dash; if (D.reaction) D.answerReaction('pass'); if (D.choice) D.answerChoice(D.choice.options[D.choice.options.length - 1].id); }); if (until && await p.evaluate(until)) return true; } return false; };
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 14; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[1] === 1) break; }
  await step(3.6); await p.waitForTimeout(1700);
  console.log('my turn:', await run(300000, () => window.__play.dash.view?.phase === 'player'));
  await p.mouse.move(W*0.5, H*0.2); await step(1.2); await shot('hand-at-rest');
  const pk = await p.evaluate(() => { const v = window.__play.dash.view; for (const c of v.cards) { if (!c.enabled || !c.needsTarget || !c.tabs.includes('ready')) continue; const t = Object.values(c.targets).find((x) => x.legal); if (t) return { card: c.id, target: t.id, name: c.name }; } return null; });
  console.log('card', JSON.stringify(pk));
  const fire = await p.evaluate(() => { const v = window.__play.dash.view; const c = v.cards.find((x) => /green-flame|gfb/i.test(x.id + x.name) && x.tabs.includes('ready')); return c ? c.id : null; });
  for (const id of [fire, pk.card].filter(Boolean)) { const pos = await p.evaluate((id) => window.__play.hand.screenOf(id), id); await p.mouse.move(pos.x, pos.y - 40); await step(0.35); await shot('reaching-' + (id === fire ? 'fire' : 'card') + '-a'); await step(0.9); await shot('reaching-' + (id === fire ? 'fire' : 'card') + '-b'); }
  const pos = await p.evaluate((id) => window.__play.hand.screenOf(id), pk.card); await p.mouse.click(pos.x, pos.y - 30); await step(0.8);
  const tp = await p.evaluate((id) => window.__play.figs.screenOf(id), pk.target); await p.mouse.move(tp.x, tp.y); await step(0.6); await shot('held-and-aiming');
  await p.mouse.click(tp.x, tp.y); await step(0.2); await shot('card-crossing'); await step(0.2); await shot('card-landing'); await step(0.2); await shot('card-destroyed-1'); await step(0.25); await shot('card-destroyed-2');
  await run(60000, () => !!window.__play.dash.readout); await step(0.9); await shot('roll');
  await run(60000, () => window.__play.dash.pops.length > 0); await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.currentTime = 500; a.pause(); } catch (e) {} })); await step(0.3); await shot('hit');
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors'); await b.close(); srv.close();
})();
