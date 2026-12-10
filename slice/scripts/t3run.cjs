// Plays the fight for a few rounds on the lit table and keeps a still of each kind of moment.
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 'run'; const maxTurns = Number(process.argv[3] || 4); require('fs').mkdirSync(`shots/${tag}`, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('console', (m) => { if (m.type() === 'error' && !/GPU stall/.test(m.text())) logs.push(m.text().slice(0, 900)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 900)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__poc && window.__poc.dash.loaded, null, { timeout: 90000 });
  let n = 0; const shot = async (name) => { n++; await p.screenshot({ path: `shots/${tag}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 90 }); };
  await p.waitForTimeout(1200); await shot('title');
  await p.click('.cover button');
  const st = () => p.evaluate(() => { const v = window.__poc.dash.view; return { ph: v.phase, hp: v.hero.hp, dead: Object.values(v.figures).filter((f) => f.dead).length, pops: window.__poc.dash.pops.length, rd: !!window.__poc.dash.readout, round: v.round }; });
  const at = (kind, id) => p.evaluate(([k, i]) => window.__poc.table.screenOf(k, i), [kind, id]);
  let turns = 0, last = await st(), seen = {}; const once = async (key, name, max = 1) => { seen[key] = (seen[key] || 0) + 1; if (seen[key] <= max) await shot(name + (max > 1 ? seen[key] : '')); };
  for (let i = 0; i < 1400 && turns <= maxTurns; i++) {
    await p.waitForTimeout(160); const s = await st();
    if (s.hp < last.hp) { await once('hurt', 'hurt', 3); await p.waitForTimeout(250); await once('hurtb', 'hurt-after', 2); }
    if (s.dead > last.dead) { await once('kill', 'kill', 2); await p.waitForTimeout(500); await once('killb', 'kill-after', 2); await p.waitForTimeout(900); await once('killc', 'kill-settled', 2); }
    if (s.rd && !last.rd) { await p.waitForTimeout(120); await once('read', 'readout', 3); }
    if (s.pops > last.pops) await once('pop', 'pop', 5);
    last = s;
    if (s.ph === 'reaction') { await p.waitForTimeout(900); await once('reaction', 'reaction', 2); seen.rn = (seen.rn || 0) + 1; if (process.env.PASS || seen.rn % 2 === 0) { await p.click('.pass button').catch(() => {}); } else { const id = await p.evaluate(() => window.__poc.dash.reaction?.options.find((o) => o.enabled)?.id); if (id) { const c = await at('offer', id); await p.mouse.move(c.x, c.y - 150); await p.waitForTimeout(350); await once('reaction-hover', 'reaction-hover', 1); await p.mouse.click(c.x, c.y - 150); await p.waitForTimeout(260); await once('reaction-take', 'reaction-take', 2); } } continue; }
    if (s.ph === 'choice') { await p.waitForTimeout(900); await once('choice', 'choice', 2); const id = await p.evaluate(() => window.__poc.dash.choice?.options[0]?.id); if (id) { const c = await at('offer', id); await p.mouse.click(c.x, c.y - 150); } continue; }
    if (s.ph === 'victory' || s.ph === 'defeat') { await p.waitForTimeout(3200); await shot(s.ph); break; }
    if (s.ph === 'player') {
      await p.waitForTimeout(900);
      const pick = await p.evaluate(() => { const v = window.__poc.dash.view; const c = v.cards.filter((c) => c.tabs.includes('ready') && c.enabled && c.needsTarget).map((c) => ({ id: c.id, t: Object.values(c.targets).filter((t) => t.legal).map((t) => t.id) })).filter((c) => c.t.length); if (!c.length) return null; const k = c[Math.floor(Math.random() * c.length)]; return { id: k.id, t: k.t[0] }; });
      if (pick) {
        turns++; if (turns > maxTurns) break;
        await once('turn', 'turn', 3);
        const c = await at('card', pick.id); await p.mouse.move(c.x, c.y - 30); await p.waitForTimeout(450); await once('hover', 'hover', 2); await p.mouse.click(c.x, c.y - 50); await p.waitForTimeout(700);
        const f = await at('cloth', pick.t); await p.mouse.move(f.x, f.y); await p.waitForTimeout(450); await once('aim', 'aim', 2); await p.mouse.click(f.x, f.y);
        await p.waitForTimeout(330); await once('fly', 'fly', 6); await p.waitForTimeout(200); await once('flyb', 'fly-later', 6);
        for (let k = 0; k < 60; k++) { await p.waitForTimeout(160); const s2 = await st(); if (s2.rd && !last.rd) { await p.waitForTimeout(150); await once('read', 'readout', 3); } if (s2.pops > last.pops) { await once('pop', 'pop', 5); await p.waitForTimeout(140); await once('popb', 'pop-after', 4); } if (s2.dead > last.dead) { await once('kill', 'kill', 2); await p.waitForTimeout(500); await once('killb', 'kill-after', 2); await p.waitForTimeout(900); await once('killc', 'kill-settled', 2); } last = s2; if (s2.ph === 'choice') { await p.waitForTimeout(900); await once('choice', 'choice', 2); const id = await p.evaluate(() => window.__poc.dash.choice?.options[0]?.id); if (id) { const c = await at('offer', id); await p.mouse.click(c.x, c.y - 150); } } if (s2.ph === 'player' && k > 8) break; if (s2.ph === 'victory') break; }
      }
      const s3 = await st(); if (s3.ph === 'player') { await p.waitForTimeout(500); const c = await at('fig', 'x'); await p.keyboard.press('n'); await p.waitForTimeout(700); await once('watch', 'foes-turn', 3); }
    }
  }
  console.log('turns', turns, JSON.stringify(await st())); console.log(logs.slice(0, 5).join('\n---\n') || 'no errors');
  await b.close();
})();
