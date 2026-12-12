// Opens the built player on the recorded fight in a real browser, drives it with its own clock, and saves pictures.
// The browser here has no graphics card, so frames are stepped rather than timed: what is checked is that it draws,
// that nothing errors, and that the game gets where it should. It says nothing about speed on a real machine.
//   node scripts/look.cjs stills <outdir>     the opening, the journey, the first turn, the first blows
//   node scripts/look.cjs full <outdir>       the whole recorded fight, to the end
//   node scripts/look.cjs mem <outdir>        walk between places and count what is held
//   node scripts/look.cjs away <outdir>       end a turn, step back out of the place while the others act, and see that the game waits
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const mode = process.argv[2] || 'stills'; const out = path.resolve(process.argv[3] || 'shots'); const fixture = process.argv[4] || 'fight';
const W = mode === 'full' ? 960 : 1280, H = mode === 'full' ? 540 : 720;
const clean = process.env.CLEAN === '1';      // pictures to show a person: sharper, and without the cost read-out in the corner
(async () => {
  const root = path.resolve(__dirname, '../dist'); fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/') || !path.extname(f)) f = path.join(root, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res)); const port = srv.address().port;
  // a browser other than the one this version of the driver would fetch can be named in CHROME_PATH
  const exe = process.env.CHROME_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  const b = await chromium.launch({ executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: clean ? 2 : 1 });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|willReadFrequently/.test(m.text())) logs.push(`${m.type()}: ${m.text().slice(0, 700)}`); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  p.on('response', (r) => { if (r.status() >= 400) logs.push(`${r.status()} ${r.url()}`); });
  await p.goto(`http://127.0.0.1:${port}/?fixture=${fixture}&step${clean ? '' : '&perf'}`); await p.waitForFunction(() => window.__table && window.__table.stage.view, null, { timeout: 60000 });
  await p.evaluate(() => {
    const T = window.__table, lp = T.stage.lp;
    // the page's clock, driven from here: so many seconds of the picture, one frame at a time, letting everything else breathe between frames
    window.__run = async (seconds, dt = 1/30) => { const n = Math.max(1, Math.round(seconds/dt)); for (let i = 0; i < n; i++) { lp.frame(dt); if (i % 2 === 0) await new Promise((r) => setTimeout(r, 0)); } };
    window.__until = async (ok, max = 60, dt = 1/30) => { let t = 0; while (!ok() && t < max) { await window.__run(0.2, dt); t += 0.2; } return ok(); };
    window.__say = () => { const v = T.table.view; return `T=${lp.T.toFixed(2)} cur=${lp.cur}/${lp.path.length} home=${lp.atHome} held=${lp.heldCount} phase=${v ? v.phase : '-'} r${v ? v.round : 0} seq=${v ? v.seq : -1} busy=${T.stage.director.busy} figs=${T.stage.figures.ids().length}`; };
  });
  const run = (s, dt) => p.evaluate(([s2, dt2]) => window.__run(s2, dt2), [s, dt ?? 1/30]);
  const until = (fn, max, dt) => p.evaluate(([f, m, d]) => window.__until(new Function('return (' + f + ')()'), m, d), [fn.toString(), max ?? 60, dt ?? 1/30]);
  const say = async (label) => console.log(label.padEnd(26), await p.evaluate(() => window.__say()));
  const shot = async (name) => { await p.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 90 }); };
  const perf = () => p.evaluate(() => { const i = window.__table.stage.lp.renderer.info; return { textures: i.memory.textures, geometries: i.memory.geometries, calls: i.render.calls, places: window.__table.stage.lp.heldCount }; });
  const t0 = Date.now();
  try {
    await until(() => !!window.__table.stage.lp.place, 30); await run(1.2); await say('the first place, drawn'); await shot('01-drawn');
    if (mode === 'mem') {
      const base = await perf(); console.log('held at the first place', JSON.stringify(base));
      await p.evaluate(() => { window.__table.stage.lp.scrub(1200); }); await until(() => window.__table.stage.lp.atHome, 30); await run(1);
      const painted = await perf(); console.log('painted', JSON.stringify(painted));
      await p.evaluate(() => window.__table.doRecorded()); await until(() => window.__table.stage.lp.cur === 1 && window.__table.stage.lp.atHome, 90, 1/20); await until(() => window.__table.table.view.phase === 'player' && !window.__table.stage.director.busy, 120, 1/15);
      await run(2); const there = await perf(); console.log('in the second place', JSON.stringify(there)); await say('second place');
      for (let k = 0; k < 3; k++) {
        await p.evaluate(() => { window.__table.stage.lp.step(-1); }); await until(() => window.__table.stage.lp.cur === 0 && Math.abs(window.__table.stage.lp.T - 1) < 0.02, 90, 1/15); await run(1.5, 1/15); const a = await perf();
        await p.evaluate(() => { window.__table.stage.lp.step(1); }); await until(() => window.__table.stage.lp.atHome, 90, 1/15); await run(1.5, 1/15); const c = await perf();
        console.log(`round trip ${k + 1}: back`, JSON.stringify(a), 'and there again', JSON.stringify(c));
      }
      await shot('mem-end');
    } else {
      await p.evaluate(() => { window.__table.stage.lp.scrub(520); }); await run(1.4); await shot('02-paint-arriving');
      await p.evaluate(() => { window.__table.stage.lp.scrub(900); }); await until(() => Math.abs(window.__table.stage.lp.T - 1) < 0.01, 30); await run(1.2); await shot('03-its-name'); await until(() => window.__table.stage.lp.atHome, 30); await run(2.2); await say('painted'); await shot('03-painted');
      await p.evaluate(() => window.__table.doRecorded());
      if (mode === 'stills') {
        await until(() => window.__table.stage.lp.T > 1.28, 40); await shot('04-paint-leaving');
        await until(() => window.__table.stage.lp.T > 1.78, 40); await shot('05-rubbed-out');
        await until(() => window.__table.stage.lp.T > 2.55, 60); await shot('06-next-arriving');
      }
      await until(() => window.__table.stage.lp.cur === 1 && window.__table.stage.lp.atHome, 90, 1/20); await run(1.0, 1/20); await say('arrived'); await shot('07-arrived');
      await until(() => window.__table.table.view.phase === 'player' && !window.__table.stage.director.busy, 120, 1/20); await run(1.6); await say('your turn'); await shot('08-your-turn');
      if (mode === 'away') {
        const seq = () => p.evaluate(() => window.__table.table.view.seq);
        const done = () => until(() => !window.__table.stage.director.busy && !window.__table.table.flying, 400, 1/15);
        for (let k = 0; k < 3; k++) { const before = await seq(); await p.evaluate(() => window.__table.doRecorded()); await until(`() => window.__table.table.view.seq > ${before}`, 30, 1/15); await done(); }
        console.log('next in the recording:', await p.evaluate(() => window.__table.host.nextInWords()));
        const s0 = await seq(); await p.evaluate(() => window.__table.doRecorded()); await until(`() => window.__table.table.view.seq > ${s0} + 2`, 30, 1/15);
        const sLeft = await seq(); await p.evaluate(() => { window.__table.stage.lp.step(-1); }); await run(4, 1/15); const sAway1 = await seq(); await run(8, 1/15); const sAway2 = await seq(); await say('away'); await shot('away');
        console.log(`shown up to frame ${sLeft} when I stepped out; ${sAway1} four seconds later; ${sAway2} eight seconds after that. The game waited: ${sAway2 === sAway1}`);
        await p.evaluate(() => { window.__table.stage.lp.step(1); }); await until(() => window.__table.stage.lp.atHome, 90, 1/15); await run(2, 1/15); const sBack = await seq(); await done(); const sEnd = await seq(); await say('back'); await shot('back');
        console.log(`back in the place it went on: ${sBack > sAway2 || sEnd > sAway2} (frame ${sEnd}, phase ${await p.evaluate(() => window.__table.table.view.phase)})`);
        throw Object.assign(new Error('done'), { fine: true });
      }
      const steps = mode === 'full' ? 400 : 3; let n = 0, lastPhase = '';
      for (let k = 0; k < steps; k++) {
        const st = await p.evaluate(() => ({ phase: window.__table.table.view.phase, next: window.__table.host.nextInWords(), left: !!window.__table.host.next() }));
        if (!st.left || st.phase === 'victory' || st.phase === 'defeat') break;
        if (st.phase !== lastPhase && (st.phase === 'reaction' || st.phase === 'choice')) { await run(1.2); await shot(`1${n}-${st.phase}`); }
        lastPhase = st.phase; console.log(`  step ${k}: ${st.phase}, does: ${st.next}`);
        const before = await p.evaluate(() => window.__table.table.view.seq);
        await p.evaluate(() => window.__table.doRecorded());
        await until(`() => window.__table.table.view.seq > ${before} || window.__table.table.flying`, 20, 1/20);
        if (mode === 'stills' && k < 4) { await run(0.9); await shot(`2${k}-a`); await run(1.6); await shot(`2${k}-b`); }
        const ok = await until(() => !window.__table.stage.director.busy && !window.__table.table.flying && window.__table.stage.director.view === window.__table.table.view, 400, 1/15);
        if (!ok) { await say('STUCK'); break; }
        await run(0.8, 1/15); n++; if (mode === 'stills') await shot(`3${k}-after`);
      }
      await run(2.5); await say('the end'); await shot('99-end');
    }
  } catch (e) { if (!e.fine) { console.log('FAILED', String(e.stack || e).slice(0, 900)); await shot('zz-failed').catch(() => {}); } }
  console.log(`took ${((Date.now() - t0)/1000).toFixed(0)} s`);
  console.log(logs.length ? [...new Set(logs)].slice(0, 12).join('\n---\n') : 'no errors or warnings');
  await b.close(); srv.close();
})();
