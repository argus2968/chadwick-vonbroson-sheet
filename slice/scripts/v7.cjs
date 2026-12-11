// Plays the fight inside the painting and keeps stills. node scripts/v7.cjs <tag> [turns]
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const tag = process.argv[2] || 'f'; const TURNS = Number(process.argv[3] || 2); fs.mkdirSync(`shots/${tag}`, { recursive: true });
  const root = path.resolve('dist');
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = Number(process.env.W || 1280), H = Math.round(W*9/16);
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || /THREE|shader/i.test(m.text())) && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 1200)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto(`http://127.0.0.1:${port}/?step`);
  await p.waitForFunction(() => window.__vista && window.__play, null, { timeout: 60000 }).catch(() => logs.push('never ready'));
  let n = 0; const shot = async (name) => { n++; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 }); };
  const step = (secs, fps = 24) => p.evaluate(([s, f]) => { const v = window.__vista; const gl = v.renderer.getContext(); const k = Math.max(1, Math.round(s*f)); for (let i = 0; i < k; i++) { v.frame(1/f); if (i % 3 === 2) gl.finish(); } gl.finish(); return [v.phase, v.cur]; }, [secs, fps]);
  const st = () => p.evaluate(() => { const d = window.__play.dash; const v = d.view; return v ? { phase: v.phase, round: v.round, active: v.activeId, mine: v.isPlayerTurn, reaction: !!d.reaction, choice: !!d.choice, readout: d.readout ? d.readout.total + ' ' + d.readout.outcome : '', pops: d.pops.map((x) => x.text).join(','), hp: v.hero.hp, foes: Object.values(v.figures).filter((f) => f.side === 'hostile').map((f) => `${f.short}:${f.tier}:${f.reveal}${f.dead ? ':dead' : ''}`).join(' ') } : null; });
  // run the clock: the picture is stepped by hand, the rules wait in real time
  const run = async (ms, until) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { await step(0.16); await p.waitForTimeout(40); if (until && await p.evaluate(until)) return true; } return false; };
  await p.evaluate(() => window.__vista.travel(1));
  for (let i = 0; i < 14; i++) { const s = await step(1.2); if (s[0] === 'painted' && s[1] === 1) break; }
  await step(3.6); await run(900); await shot('laid-out');
  await run(1500); await shot('begins');
  await run(2600, () => !!window.__play.dash.readout); await run(300); await shot('initiative');
  let turns = 0; const seen = new Set();
  for (let guard = 0; guard < 400 && turns < TURNS; guard++) {
    const s = await st(); if (!s) break;
    if (s.phase === 'victory' || s.phase === 'defeat') { await run(1500); await shot(s.phase); break; }
    if (s.reaction) { await run(1400); if (!seen.has('reaction')) { seen.add('reaction'); await shot('reaction'); } await p.evaluate(() => { const d = window.__play.dash; const o = d.reaction.options.find((x) => x.enabled); d.answerReaction(o ? o.id : 'pass'); }); await run(400); continue; }
    if (s.choice) { if (!seen.has('choice')) { seen.add('choice'); await shot('choice'); } await p.evaluate(() => { const d = window.__play.dash; d.answerChoice(d.choice.options[0].id); }); await run(400); continue; }
    if (s.phase === 'player' && s.mine) {
      await run(700);
      const pickd = await p.evaluate(() => { const v = window.__play.dash.view; const order = ['attacks', 'spells']; for (const tab of order) for (const c of v.cards) { if (!c.enabled || !c.needsTarget || !c.tabs.includes(tab) || c.cost !== 'action') continue; const t = Object.values(c.targets).find((x) => x.legal); if (t) return { card: c.id, name: c.name, target: t.id }; } return null; });
      if (!pickd) { console.log('turn', turns, 'nothing to play', JSON.stringify(s)); await p.evaluate(() => window.__play.endTurn()); turns++; await run(600); continue; }
      if (turns === 0) await shot('your-turn');
      await p.evaluate((id) => window.__play.pick(id), pickd.card); await run(450);
      const pos = await p.evaluate((id) => window.__play.figs.screenOf(id), pickd.target);
      if (pos) await p.mouse.move(pos.x, pos.y); await run(450);
      if (turns < 2) await shot('aiming');
      console.log('turn', turns, 'play', pickd.name, '->', pickd.target);
      await p.evaluate((id) => window.__play.aim(id), pickd.target);
      await run(260); if (turns === 0) await shot('card-flies');
      await run(40000, () => !!window.__play.dash.readout); if (turns < 2) { await shot('roll'); await run(1500, () => false); await shot('roll-sum'); }
      await run(2600, () => window.__play.dash.pops.length > 0 && !window.__play.dash.readout); await run(200); if (turns < 2) await shot('lands');
      await run(2500, () => window.__play.dash.view.phase === 'player');
      console.log('  after', JSON.stringify(await st()));
      await p.mouse.move(W*0.5, H*0.25); await p.evaluate(() => window.__play.endTurn()); turns++; await run(500);
      continue;
    }
    const got = await run(900, () => window.__play.dash.pops.length > 0);
    if (got && !seen.has('theirs') && !s.mine) { seen.add('theirs'); await run(120); await shot('their-turn'); }
  }
  await run(800); await shot('end'); console.log('final', JSON.stringify(await st()));
  console.log(logs.slice(0, 6).join('\n---\n') || 'no errors');
  await b.close(); srv.close();
})();
