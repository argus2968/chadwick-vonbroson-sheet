// Second pass: ink mode, sheet strip, drag a card onto a foe, kills, the win card.
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 'f';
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
  const waitPlayer = async (max = 400) => {
    for (let i = 0; i < max; i++) {
      const ph = await phase();
      if (ph === 'reaction') { await p.waitForTimeout(450); await shot('reaction'); await p.click('.opt').catch(() => {}); }
      if (ph === 'choice') { await p.waitForTimeout(300); await p.click('.copt').catch(() => {}); }
      if (ph === 'player' || ph === 'victory' || ph === 'defeat' || ph === 'deathsave') return ph;
      await p.waitForTimeout(400);
    }
    return 'timeout';
  };
  const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('STEP FAILED', name, String(e.message).slice(0, 300)); } };
  console.log('first turn:', await waitPlayer());
  await p.waitForTimeout(900);
  await step('ink', async () => {
    await p.evaluate(() => { const s = window.__slice; s.ui.settings.art = 'ink'; s.stage.setArtMode('ink'); }); await p.waitForTimeout(1500); await shot('ink');
    await p.evaluate(() => { const s = window.__slice; s.ui.settings.art = 'painted'; s.stage.setArtMode('painted'); }); await p.waitForTimeout(800);
  });
  await step('sheet', async () => { await p.keyboard.press('c'); await p.waitForTimeout(1400); await shot('sheet'); await p.keyboard.press('c'); await p.waitForTimeout(1200); });
  await step('drag', async () => {
    const cards = await p.$$('.hand .card'); const bb = await cards[1].boundingBox();
    const tgt = await p.$('.hit.legal') ; 
    await p.mouse.move(bb.x + 40, bb.y + 60); await p.mouse.down(); await p.mouse.move(bb.x + 70, bb.y + 10, { steps: 4 });
    const hits = await p.$$('.hit'); let tb = null;
    for (const h of hits) { const cls = await h.getAttribute('class'); if (cls.includes('legal')) { tb = await h.boundingBox(); break; } }
    if (!tb) { console.log('no legal target while dragging'); await p.mouse.up(); return; }
    await p.mouse.move(tb.x + tb.width / 2 - 160, tb.y + tb.height / 2 + 80, { steps: 8 }); await p.waitForTimeout(250); await shot('drag-mid');
    await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 }); await p.waitForTimeout(350); await shot('drag-over');
    await p.mouse.up();
    for (let k = 0; k < 5; k++) { await p.waitForTimeout(430); await shot('drag-play' + k); }
    await waitPlayer();
  });
  await step('watch for a reaction', async () => {
    await p.keyboard.press('n'); console.log('next turn:', await waitPlayer()); await p.waitForTimeout(900); await shot('turn2');
  });
  await step('kills and victory', async () => {
    const foes = await p.evaluate(() => window.__slice.referee.foes());
    console.log('foes:', foes.join(','));
    for (let i = 0; i < foes.length; i++) {
      p.evaluate(([id, i]) => { const r = window.__slice.referee; return r.applyDamage(id, 'chadwick', [{ type: i % 2 ? 'fire' : 'slashing', amount: 400, dice: [], label: 'test' }], { damageType: i % 2 ? 'fire' : 'slashing', delivery: 'melee' }, 'Test blow', { melee: true, crit: true }); }, [foes[i], i]).catch((e) => console.log('kill failed', String(e.message).slice(0, 200)));
      for (let k = 0; k < 6; k++) { await p.waitForTimeout(430); await shot('kill' + i + '-' + k); }
      await p.waitForTimeout(1500);
    }
    p.evaluate(() => window.__slice.referee.checkEnd()).catch(() => {});
    for (let k = 0; k < 5; k++) { await p.waitForTimeout(1300); await shot('end' + k); }
  });
  const state = await p.evaluate(() => { const v = window.__slice.ui.view; return { phase: v.phase, round: v.round, log: v.log.slice(-8).map((l) => l.who + ': ' + l.text) }; });
  console.log(JSON.stringify(state)); console.log('ERRORS:', logs.slice(0, 20).join('\n'));
  await b.close();
})();
