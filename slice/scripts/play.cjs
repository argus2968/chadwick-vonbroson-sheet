// Drives the real page like a player: waits for the hero's turn, picks a card, clicks a target, ends the turn.
const { chromium } = require('playwright');
(async () => {
  const plan = (process.argv[2] || 'atk:atk-bb').split(',');
  const turns = Number(process.argv[3] || 1);
  const tag = process.argv[4] || 'p';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = [];
  p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  await p.evaluate(() => { window.__slice.ui.settings.speed = 2; });
  await p.click('button.go');
  let n = 0;
  const shot = async (name) => { n++; await p.screenshot({ path: `shots/${tag}${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 78 }); };
  const phase = () => p.evaluate(() => window.__slice.ui.view.phase);
  const waitPlayer = async () => {
    for (let i = 0; i < 500; i++) {
      const ph = await phase();
      if (ph === 'reaction') { await p.waitForTimeout(500); await shot('reaction'); await p.click('.opt').catch(() => {}); }
      if (ph === 'choice') { await p.waitForTimeout(300); await shot('choice'); await p.click('.copt').catch(() => {}); }
      if (ph === 'player' || ph === 'victory' || ph === 'defeat' || ph === 'deathsave') return ph;
      await p.waitForTimeout(500);
    }
    return 'timeout';
  };
  await p.waitForTimeout(3000); await shot('intro');
  for (let t = 0; t < turns; t++) {
    const ph = await waitPlayer();
    if (ph !== 'player') { console.log('stopped at', ph); break; }
    await p.waitForTimeout(1200); await shot('myturn');
    const cardId = plan[t % plan.length];
    const idx = await p.evaluate((id) => { const v = window.__slice.ui.view; window.__slice.ui.tab = 'ready'; return v.cards.filter((c) => c.tabs.includes('ready')).findIndex((c) => c.id === id); }, cardId);
    await p.waitForTimeout(300);
    const cards = await p.$$('.hand .card');
    if (idx >= 0 && cards[idx]) { await cards[idx].click(); await p.waitForTimeout(600); await shot('picked'); }
    const tgt = await p.$('.hit.legal');
    if (tgt) {
      await tgt.hover(); await p.waitForTimeout(500); await shot('hover');
      await tgt.click();
      for (let k = 0; k < 7; k++) { await p.waitForTimeout(k === 0 ? 500 : 420); await shot('strike' + k); }
    } else { const pb = await p.$('.playb, .optb'); if (pb) await pb.click(); await p.waitForTimeout(900); await shot('used'); }
    await waitPlayer(); await p.waitForTimeout(700); await shot('after');
    await p.keyboard.press('n'); await p.waitForTimeout(2200); await shot('watching');
  }
  const state = await p.evaluate(() => { const v = window.__slice.ui.view; return { phase: v.phase, round: v.round, log: v.log.slice(-10).map((l) => l.who + ': ' + l.text) }; });
  console.log(JSON.stringify(state, null, 1)); console.log(logs.slice(0, 20).join('\n'));
  await b.close();
})();
