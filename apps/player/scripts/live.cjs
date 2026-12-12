// Opens the built player on the REAL host (through `vite preview`, which passes /api and /ws on to it), drives it with
// its own clock, and plays a few turns by clicking what a person would click. Saves pictures and prints what it saw.
//   pnpm start                      (the host, port 4173)
//   pnpm --filter @table/player preview
//   node scripts/live.cjs <outdir> [turns]
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const out = path.resolve(process.argv[2] || 'shots-live'); const turns = Number(process.argv[3] || 2); const url = process.env.PLAYER_URL || 'http://127.0.0.1:5174/';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const exe = process.env.CHROME_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  const b = await chromium.launch({ executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const clean = process.env.CLEAN === '1';
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: clean ? 2 : 1 });
  const logs = []; p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|willReadFrequently/.test(m.text())) logs.push(`${m.type()}: ${m.text().slice(0, 500)}`); });
  p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900))); p.on('response', (r) => { if (r.status() >= 400) logs.push(`${r.status()} ${r.url()}`); });
  await p.goto(url + (clean ? '?step' : '?step&perf')); await p.waitForFunction(() => window.__table && window.__table.stage.view, null, { timeout: 60000 });
  await p.evaluate(() => {
    const T = window.__table, lp = T.stage.lp;
    window.__run = async (seconds, dt = 1/20) => { const n = Math.max(1, Math.round(seconds/dt)); for (let i = 0; i < n; i++) { lp.frame(dt); await new Promise((r) => setTimeout(r, 0)); } };
    window.__until = async (ok, max = 60, dt = 1/20) => { let t = 0; while (!ok() && t < max) { await window.__run(0.25, dt); t += 0.25; } return ok(); };
    window.__say = () => { const v = T.table.view; return `T=${lp.T.toFixed(2)} home=${lp.atHome} phase=${v.phase} r${v.round} seq=${v.seq} active=${v.activeId} mine=${v.isPlayerTurn} busy=${T.stage.director.busy} figs=${T.stage.figures.ids().length} cards=${v.cards.length} hint="${T.table.hint}"`; };
  });
  const run = (s) => p.evaluate((s2) => window.__run(s2), s);
  const until = (fn, max) => p.evaluate(([f, m]) => window.__until(new Function('return (' + f + ')()'), m), [fn.toString(), max ?? 60]);
  const say = async (label) => console.log(label.padEnd(22), await p.evaluate(() => window.__say()));
  const shot = (name) => p.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 90 });
  const settled = () => until(() => !window.__table.stage.director.busy && !window.__table.table.flying, 240);
  try {
    await until(() => !!window.__table.stage.lp.place, 30); await run(0.5); await say('opened'); await shot('01-opened');
    await until(() => window.__table.stage.lp.atHome, 40); await run(1.5); await say('in the place'); await shot('02-in-the-place');
    // nothing has been asked of the host yet: does anything happen on its own?
    await until(() => window.__table.table.view.phase === 'player' || window.__table.table.view.seq > 0, 12); await settled(); await say('after waiting');
    for (let t = 0; t < turns; t++) {
      const st = await p.evaluate(() => { const v = window.__table.table.view; return { phase: v.phase, cards: v.cards.filter((c) => c.enabled).map((c) => ({ id: c.id, name: c.name, needsTarget: c.needsTarget, kind: c.kind, tabs: c.tabs, legal: Object.values(c.targets).filter((x) => x.legal).map((x) => x.id) })) }; });
      console.log(`  turn ${t}: phase ${st.phase}; can play: ${st.cards.map((c) => c.name + (c.needsTarget ? `→${c.legal.length}` : '')).join(', ') || 'nothing'}`);
      if (st.phase === 'reaction' || st.phase === 'choice' || st.phase === 'roll' || st.phase === 'deathsave') {
        await shot(`1${t}-asked`); const r = await p.evaluate(() => { const v = window.__table.table.view; const q = v.reaction || v.choice || v.pendingRoll; const opt = v.reaction ? (v.reaction.options.find((o) => o.enabled)?.id ?? 'pass') : v.choice ? v.choice.options[0].id : ''; return window.__table.send(v.reaction ? { t: 'respond_reaction', promptId: q.promptId, optionId: opt } : v.choice ? { t: 'respond_choice', promptId: q.promptId, optionId: opt } : { t: 'respond_roll', promptId: q.promptId }); });
        console.log('   answered:', r); await run(1); await settled(); await say('   after answering'); continue;
      }
      if (st.phase !== 'player') { console.log('   not my turn and nothing is moving'); break; }
      const atk = st.cards.find((c) => c.needsTarget && c.legal.length && ['melee', 'ranged', 'save'].includes(c.kind));
      if (atk) {
        // by hand: look at the pile it is in, pick it up, aim it
        await p.evaluate(([id]) => { const T = window.__table; T.pick(id); }, [atk.id]); await run(0.9); await shot(`2${t}-holding`);
        const before = await p.evaluate(() => window.__table.table.view.seq);
        await p.evaluate(([tid]) => window.__table.aim(tid), [atk.legal[0]]); await run(1.2); await shot(`2${t}-played`);
        await until(`() => window.__table.table.view.seq > ${before}`, 20); await run(1.5); await shot(`2${t}-rolling`); await settled(); await run(1); await say(`   after ${atk.name}`); await shot(`2${t}-after`);
      }
      const before = await p.evaluate(() => window.__table.table.view.seq);
      const ok = await p.evaluate(() => window.__table.send({ t: 'end_turn' })); console.log('   end turn accepted:', ok);
      await until(`() => window.__table.table.view.seq > ${before}`, 20); await run(2); await shot(`3${t}-others`);
      await until(() => !window.__table.stage.director.busy && ['player', 'reaction', 'choice', 'roll', 'deathsave', 'victory', 'defeat'].includes(window.__table.table.view.phase), 400); await run(1); await say('   round went on'); await shot(`3${t}-after`);
    }
    await say('the end'); await shot('99-end');
  } catch (e) { console.log('FAILED', String(e.stack || e).slice(0, 900)); await shot('zz-failed').catch(() => {}); }
  console.log(logs.length ? [...new Set(logs)].slice(0, 12).join('\n---\n') : 'no errors or warnings');
  await b.close();
})();
