// Two moments on their own: the roll being read out, and being asked to react. node scripts/v11.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'm'; fs.mkdirSync(`shots/${tag}`, { recursive: true }); const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = Number(process.env.W || 1280), H = Math.round(W*9/16);
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?step`); await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 });
  await p.evaluate(() => { window.__play.director.gate = () => new Promise(() => {}); });
  let n = 0; const shot = async (name) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 90, timeout: 120000 }); };
  const step = (secs, fps = 20) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.max(1, Math.round(s*f)); for (let i = 0; i < k; i++) { v.frame(1/f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, v.cur]; }, [secs, fps]);
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 14; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[1] === 1) break; }
  await step(3.6); await p.waitForTimeout(400); await step(4.0);
  const ids = await p.evaluate(() => window.__play.figs.ids());
  // the roll: one die, then the sum
  await p.evaluate(() => { const P = window.__play; window.__vista.setHush(true); P.dice.roll([{ kind: 'd20', value: 17, kept: true, tone: 'crimson' }], { size: 1 }).then(() => { P.dice.mark(); }); });
  await step(0.9); await shot('roll-in-the-air'); await step(0.45); await shot('roll-rocking'); await step(0.6);
  await p.evaluate(() => { const d = window.__play.dash; d.readout = { id: 901, label: '+1 Rapier', total: '25', detail: '17|+ 8|against AC 17', outcome: 'Hit', bad: false, crit: false }; });
  await p.waitForTimeout(1500); await step(0.2); await shot('roll-read-out');
  await p.evaluate((ids) => { const P = window.__play; P.dash.readout = null; P.dice.clear(); window.__vista.setHush(false); P.figs.strike(ids[2], 'piercing', 1.1); P.dash.pop({ target: ids[2], text: '14', sub: '6 piercing, 8 sneak attack', tone: '#d0122a', kind: 'dmg' }, 60000); }, ids);
  await step(0.5); await p.waitForTimeout(700); await shot('hit-lands');
  // being asked to react: the room goes back to its drawing while you choose
  await p.evaluate(() => { const d = window.__play.dash; d.pops = []; void d.askReaction({ title: "Brass's corsair sabre hits you", line: '25 against your AC 21 · 11 slashing on its way', attackerId: null, targetId: 'chadwick', timerMs: 600000, options: [{ id: 'shield', name: 'Shield', art: '', big: '+5 AC', note: '', verdict: 'Shield raises AC to 26, turning 25 into a miss.', enabled: true, cost: 'Reaction · 1 charge from the ring or a slot' }, { id: 'dodge', name: 'Uncanny Dodge', art: '', big: '½', note: '', verdict: 'Halves the damage from 11 to 5.', enabled: true, cost: 'Reaction' }] }); });
  await p.waitForTimeout(300); await step(0.35); await shot('asked-room-leaving'); await step(1.6); await p.waitForTimeout(300); await shot('asked-room-is-a-drawing');
  await p.evaluate(() => window.__play.dash.answerReaction('shield')); await p.waitForTimeout(200); await step(0.5); await shot('answered-paint-coming-back');
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors'); await b.close(); srv.close();
})();
