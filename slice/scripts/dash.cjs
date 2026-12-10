// Opens the dashboard proof, plays to the hero's turn and takes stills. node scripts/dash.cjs [tag] [steps]
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 'd'; const steps = (process.argv[3] || 'turn').split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 500)); }); p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.stack || e.message).slice(0, 700)));
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__poc && window.__poc.dash.loaded, null, { timeout: 60000 }).catch(() => {});
  let n = 0; const shot = async (name, clip) => { n++; const o = { path: `shots/${tag}${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 88 }; if (clip) o.clip = clip; await p.screenshot(o); };
  await p.waitForTimeout(600); await shot('title');
  await p.click('.title .end').catch((e) => logs.push('no begin button'));
  const phase = () => p.evaluate(() => window.__poc?.dash.view?.phase);
  const toPlayer = async () => { for (let i = 0; i < 400; i++) { const ph = await phase(); if (ph === 'reaction') { await p.waitForTimeout(500); if (steps.includes('reaction')) await shot('reaction'); await p.click('.ropt').catch(() => {}); } if (ph === 'choice') { await p.waitForTimeout(300); await p.click('.copts button').catch(() => {}); } if (ph === 'player' || ph === 'victory' || ph === 'defeat') return ph; await p.waitForTimeout(250); } return 'timeout'; };
  console.log('phase:', await toPlayer());
  await p.waitForTimeout(1600); await shot('turn');
  if (steps.includes('play')) {
    const idx = Number(process.env.CARD || 2);
    const cards = await p.$$('.hand .card'); if (cards[idx]) { await cards[idx].hover(); await p.waitForTimeout(350); await shot('hover'); await cards[idx].click(); await p.waitForTimeout(600); await shot('lifted'); }
    const t = await p.$('.tag.legal'); if (t) { await t.hover(); await p.waitForTimeout(400); await shot('aim'); await t.click(); for (let k = 0; k < 10; k++) { await p.waitForTimeout(k < 5 ? 130 : 420); await shot('play' + k); } }
    await toPlayer(); await p.waitForTimeout(900); await shot('after');
  }
  if (steps.includes('end')) { await p.keyboard.press('n'); for (let k = 0; k < 5; k++) { await p.waitForTimeout(1300); await shot('watch' + k); } }
  console.log(logs.slice(0, 8).join('\n') || 'no errors');
  await b.close();
})();
