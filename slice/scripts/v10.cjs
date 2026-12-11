// The card lab: every kind of damage on the creature cards, one still each. node scripts/v10.cjs <tag>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'lab'; fs.mkdirSync(`shots/${tag}`, { recursive: true }); const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = Number(process.env.W || 1600), H = Math.round(W*9/16);
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?step`); await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 });
  await p.evaluate(() => { window.__play.director.gate = () => new Promise(() => {}); });        // the fight is laid out but never starts
  let n = 0; const shot = async (name, clip) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 90, timeout: 120000, clip }); };
  const step = (secs, fps = 20) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.max(1, Math.round(s*f)); for (let i = 0; i < k; i++) { v.frame(1/f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, v.cur]; }, [secs, fps]);
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 14; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[1] === 1) break; }
  await step(3.6); await p.waitForTimeout(400); await step(0.5); await shot('arriving-as-drawings');
  await step(1.0); await shot('painting-in'); await step(3.0); await shot('clean');
  const ids = await p.evaluate(() => window.__play.figs.ids()); console.log(ids.join(' '));
  const clip = { x: Math.round(W*0.30), y: Math.round(H*0.20), width: Math.round(W*0.62), height: Math.round(H*0.50) };
  const rounds = [['slashing', 'piercing', 'bludgeoning', 'fire'], ['thunder', 'radiant', 'cold', 'acid'], ['poison', 'lightning', 'necrotic', 'psychic']];
  for (const r of rounds) {
    await p.evaluate(([ids, r]) => { const f = window.__play.figs; ids.slice(0, 4).forEach((id, i) => { f.clear(id); f.strike(id, r[i], 1.0); }); }, [ids, r]);
    await step(0.35); await shot('fresh-' + r.join('-'), clip); await step(4.0); await shot('later-' + r.join('-'), clip);
  }
  // one card taking a beating: it wears down as the marks build up
  await p.evaluate((ids) => { const f = window.__play.figs; ids.slice(0, 4).forEach((id) => f.clear(id)); }, ids);
  const beat = ['slashing', 'piercing', 'fire', 'slashing', 'cold', 'bludgeoning', 'acid'];
  for (let i = 0; i < beat.length; i++) { await p.evaluate(([ids, t, i]) => { const f = window.__play.figs; f.strike(ids[2], t, 0.7 + (i % 3)*0.4); f.strike(ids[3], t === 'slashing' ? 'piercing' : 'slashing', 0.9); f.lab(ids[2], { wear: Math.min(1, (i + 1)/6) }); f.lab(ids[3], { wear: Math.min(1, (i + 1)/7) }); }, [ids, beat[i], i]); await step(0.9); if (i === 2 || i === 4) await shot('worn-' + (i + 1), clip); }
  await step(2.5); await shot('worn-to-the-end', clip); await shot('whole-screen-worn');
  // the room and the cards as drawings
  await p.evaluate(() => window.__vista.setQuiet(true)); await step(0.45); await shot('going-to-drawing'); await step(1.6); await shot('as-drawings');
  await p.evaluate(() => window.__vista.setQuiet(false)); await step(2.6);
  // three ways to die
  await p.evaluate((ids) => { const f = window.__play.figs; f.lab(ids[3], { slay: 'slashing' }); f.lab(ids[2], { slay: 'acid' }); f.lab(ids[1], { slay: 'fire' }); }, ids);
  await step(0.12); await shot('dying-1', clip); await step(0.28); await shot('dying-2', clip); await step(0.35); await shot('dying-3', clip);
  console.log(logs.slice(0, 5).join('\n---\n') || 'no errors'); await b.close(); srv.close();
})();
