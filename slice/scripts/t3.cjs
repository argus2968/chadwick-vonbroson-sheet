// Opens the lit table and takes stills. node scripts/t3.cjs <tag> <steps>   steps: turn,hover,pick,aim,play,end
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 't'; require('fs').mkdirSync(`shots/${tag}`, { recursive: true }); const steps = (process.argv[3] || 'turn').split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('console', (m) => { if (m.type() === 'error' || /THREE|WebGL|shader/i.test(m.text())) logs.push(m.text().slice(0, 1800)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto('http://127.0.0.1:4188/' + (process.env.URLQ ? '?' + process.env.URLQ : ''));
  await p.waitForFunction(() => window.__poc && window.__poc.dash.loaded, null, { timeout: 90000 }).catch(() => logs.push('never loaded'));
  let n = 0; const shot = async (name) => { n++; await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 90 }); };
  await p.waitForTimeout(1500); if (steps.includes('title')) await shot('title');
  await p.click('.cover button').catch(() => logs.push('no begin button'));
  const phase = () => p.evaluate(() => window.__poc?.dash.view?.phase);
  const toPlayer = async () => { for (let i = 0; i < 500; i++) { const ph = await phase(); if (ph === 'reaction') { await p.waitForTimeout(700); if (steps.includes('reaction')) await shot('reaction'); await p.click('.ask button').catch(() => {}); } if (ph === 'choice') { await p.waitForTimeout(300); await p.click('.ask button').catch(() => {}); } if (ph === 'player' || ph === 'victory' || ph === 'defeat') return ph; await p.waitForTimeout(250); } return 'timeout'; };
  if (steps.includes('init')) { for (let k = 0; k < 6; k++) { await p.waitForTimeout(700); await shot('init' + k); } }
  console.log('phase:', await toPlayer());
  await p.waitForTimeout(2200); await shot('turn'); if (steps.includes('idle')) { await p.waitForTimeout(700); await shot('idle'); }
  if (steps.includes('look')) { await p.click('.look'); await p.waitForTimeout(2600); await shot('print'); }
  const at = (kind, id) => p.evaluate(([k, i]) => window.__poc.table.screenOf(k, i), [kind, id]);
  const cards = await p.evaluate(() => window.__poc.dash.view.cards.filter((c) => c.tabs.includes('ready')).map((c) => ({ id: c.id, name: c.name, enabled: c.enabled, needsTarget: c.needsTarget, legal: Object.values(c.targets).filter((t) => t.legal).map((t) => t.id) })));
  console.log(cards.map((c, i) => `${i}:${c.name}${c.enabled ? '' : '(off)'}`).join('  '));
  const idx = Number(process.env.CARD || 0); const c = cards[idx];
  if (c && (steps.includes('hover') || steps.includes('pick') || steps.includes('play'))) {
    const s = await at('card', c.id); await p.mouse.move(s.x, s.y - 30); await p.waitForTimeout(700); if (steps.includes('hover')) await shot('hover');
    if (steps.includes('pick') || steps.includes('play')) {
      await p.mouse.click(s.x, s.y - 60); await p.waitForTimeout(900); await shot('lifted');
      const tid = process.env.TARGET || c.legal[0];
      if (tid) { const f = await at('cloth', tid); await p.mouse.move(f.x, f.y); await p.waitForTimeout(600); await shot('aim');
        if (steps.includes('play')) { await p.mouse.click(f.x, f.y); const gaps = process.env.DENSE ? Array(34).fill(15) : [140, 140, 140, 160, 200, 300, 400, 500, 600, 700, 800, 900]; for (let k = 0; k < gaps.length; k++) { await p.waitForTimeout(gaps[k]); await shot('play' + String(k).padStart(2, '0')); } await toPlayer(); await p.waitForTimeout(1200); await shot('after'); } }
      else if (steps.includes('play')) { await p.keyboard.press('Enter'); for (let k = 0; k < 8; k++) { await p.waitForTimeout(220); await shot('play' + k); } }
    }
  }
  if (steps.includes('end')) {
    await p.keyboard.press('n'); let k = 0; let seenR = false;
    for (let i = 0; i < 90; i++) {
      await p.waitForTimeout(420); const ph = await phase();
      if (ph === 'reaction' && !seenR) { seenR = true; await p.waitForTimeout(500); await shot('reaction'); await p.click(process.env.PASS ? '.ask button.pass' : '.ask button').catch(() => {}); continue; }
      if (ph === 'reaction') { await p.click('.ask button').catch(() => {}); continue; }
      if (ph === 'choice') { await p.waitForTimeout(300); await shot('choice'); await p.click('.ask button').catch(() => {}); continue; }
      if (i % 2 === 0 && k < 26) { k++; await shot('watch' + String(k).padStart(2, '0')); }
      if ((ph === 'player' || ph === 'victory' || ph === 'defeat') && i > 6) break;
    }
    await p.waitForTimeout(1500); await shot('next');
  }
  console.log(logs.slice(0, 6).join('\n---\n') || 'no errors');
  await b.close();
})();
