// Walks the states a plain play-through does not reach: sheet, panels, ink mode, a spell on the balcony, undo,
// moving up to the balcony, the reaction window, a kill and the victory card.
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 't';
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
  let reactionShots = 0;
  const waitPlayer = async (max = 400) => {
    for (let i = 0; i < max; i++) {
      const ph = await phase();
      if (ph === 'reaction') { await p.waitForTimeout(450); if (reactionShots++ < 2) await shot('reaction'); await p.click('.opt').catch(() => {}); }
      if (ph === 'choice') { await p.waitForTimeout(300); await p.click('.copt').catch(() => {}); }
      if (ph === 'player' || ph === 'victory' || ph === 'defeat' || ph === 'deathsave') return ph;
      await p.waitForTimeout(400);
    }
    return 'timeout';
  };
  const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('STEP FAILED', name, String(e.message).slice(0, 200)); } };
  const tab = async (label) => { const t = await p.$(`.tabs button:has-text("${label}")`); if (t) { await t.click(); await p.waitForTimeout(350); } return !!t; };

  console.log('first turn:', await waitPlayer());
  await p.waitForTimeout(1000);

  await step('sheet', async () => {
    await p.keyboard.press('c'); await p.waitForTimeout(900); await shot('sheet');
    const tabs = await p.$$('.stabs button');
    for (let i = 1; i < Math.min(tabs.length, 5); i++) { await tabs[i].click(); await p.waitForTimeout(450); await shot('sheet' + i); }
    await p.keyboard.press('c'); await p.waitForTimeout(600);
  });
  await step('panels', async () => {
    await p.keyboard.press('l'); await p.waitForTimeout(600); await shot('log'); await p.keyboard.press('l');
    await p.keyboard.press('p'); await p.waitForTimeout(600); await shot('party'); await p.keyboard.press('p');
    await p.evaluate(() => { window.__slice.ui.panel = 'menu'; }); await p.waitForTimeout(600); await shot('menu');
    await p.evaluate(() => { window.__slice.ui.panel = null; });
  });
  await step('ink', async () => {
    await p.evaluate(() => { const s = window.__slice; s.ui.settings.art = 'ink'; s.stage.setArtMode('ink'); }); await p.waitForTimeout(1400); await shot('ink');
    await p.evaluate(() => { const s = window.__slice; s.ui.settings.art = 'painted'; s.stage.setArtMode('painted'); }); await p.waitForTimeout(700);
  });
  await step('tabs', async () => { for (const t of ['Spells', 'Bonus', 'Reactions', 'Items', 'Moves']) { if (await tab(t)) await shot('tab-' + t.toLowerCase()); } });
  await step('spell at the balcony', async () => {
    await tab('Ready');
    const idx = await p.evaluate(() => window.__slice.ui.view.cards.filter((c) => c.tabs.includes('ready')).findIndex((c) => c.id === 'atk:atk-ms'));
    const cards = await p.$$('.hand .card'); await cards[idx].click(); await p.waitForTimeout(600);
    const mini = await p.$('.mini.legal');
    if (mini) { await mini.hover(); await p.waitForTimeout(450); await shot('spell-aim'); await mini.click(); for (let k = 0; k < 5; k++) { await p.waitForTimeout(450); await shot('spell' + k); } }
    else { console.log('no scrap target'); await p.keyboard.press('Escape'); }
    await waitPlayer();
  });
  await step('undo', async () => { await p.waitForTimeout(500); await p.keyboard.press('z'); await p.waitForTimeout(350); await shot('undo'); await p.waitForTimeout(1200); await shot('undone'); await waitPlayer(); });
  await step('say', async () => {
    await tab('Ready');
    const s = await p.$('.saycard'); if (!s) { console.log('no say card'); return; }
    await s.click(); await p.waitForTimeout(400); await p.keyboard.type('I look up at the balcony for whoever is hiding'); await shot('say'); await p.keyboard.press('Enter');
    for (let k = 0; k < 4; k++) { await p.waitForTimeout(700); await shot('say' + k); }
    await waitPlayer();
  });
  await step('strike then go up', async () => {
    await tab('Ready');
    const idx = await p.evaluate(() => window.__slice.ui.view.cards.filter((c) => c.tabs.includes('ready')).findIndex((c) => c.id === 'atk:atk-rapier'));
    const cards = await p.$$('.hand .card'); if (cards[idx]) await cards[idx].click(); await p.waitForTimeout(500);
    const tgt = await p.$('.hit.legal'); if (tgt) { await tgt.click(); for (let k = 0; k < 4; k++) { await p.waitForTimeout(500); await shot('hit' + k); } }
    await waitPlayer(); await p.waitForTimeout(600);
    await tab('Moves'); await shot('moves');
    const mv = await p.evaluate(() => window.__slice.ui.view.cards.filter((c) => c.tabs.includes('moves')).map((c) => c.id + '|' + c.name + '|' + (c.disabled || '')));
    console.log('moves:', mv.join('  '));
    const mi = await p.evaluate(() => window.__slice.ui.view.cards.filter((c) => c.tabs.includes('moves')).findIndex((c) => /balcony/i.test(c.name) && !c.disabled));
    const mc = await p.$$('.hand .card');
    if (mi >= 0 && mc[mi]) {
      await mc[mi].click(); await p.waitForTimeout(600); await shot('move-picked');
      const pb = await p.$('.playb, .optb'); if (pb) await pb.click();
      for (let k = 0; k < 5; k++) { await p.waitForTimeout(600); await shot('move' + k); }
    }
    await waitPlayer(); await p.waitForTimeout(800); await shot('on-balcony');
  });
  await step('watch a round', async () => {
    await p.keyboard.press('n');
    for (let k = 0; k < 6; k++) { await p.waitForTimeout(1500); if ((await phase()) === 'reaction') break; await shot('watch' + k); }
    console.log('next turn:', await waitPlayer());
    await p.waitForTimeout(900); await shot('turn2');
  });
  await step('kills and victory', async () => {
    const foes = await p.evaluate(() => window.__slice.referee.foes());
    for (let i = 0; i < foes.length; i++) {
      p.evaluate((id) => { const r = window.__slice.referee; return r.applyDamage(id, 'chadwick', [{ type: i % 2 ? 'fire' : 'slashing', amount: 400, dice: [], label: 'test' }], { damageType: 'slashing', delivery: 'melee' }, 'Test blow', { melee: true, crit: true }); }, foes[i]).catch(() => {});
      for (let k = 0; k < 5; k++) { await p.waitForTimeout(520); await shot('kill' + i + '-' + k); }
      await p.waitForTimeout(1500);
    }
    await p.evaluate(() => window.__slice.referee.checkEnd());
    for (let k = 0; k < 4; k++) { await p.waitForTimeout(1300); await shot('end' + k); }
  });
  const state = await p.evaluate(() => { const v = window.__slice.ui.view; return { phase: v.phase, round: v.round, log: v.log.slice(-14).map((l) => l.who + ': ' + l.text) }; });
  console.log(JSON.stringify(state, null, 1)); console.log('ERRORS:', logs.slice(0, 20).join('\n'));
  await b.close();
})();
