const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e.message).slice(0, 200))); p.on('requestfailed', (r) => { if (logs.length < 8) logs.push('REQFAIL ' + r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')); });
  try { await p.goto('https://www.shopify.com/editions/winter2026', { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('GOTO FAIL', String(e.message).slice(0, 300)); }
  console.log('title:', await p.title().catch(() => '?'));
  let n = 0; const shot = async (tag) => { n++; await p.screenshot({ path: `shop/${String(n).padStart(3, '0')}-${tag}.jpg`, type: 'jpeg', quality: 82 }); };
  for (const t of [1500, 2500, 3500, 5000, 7000, 9000, 12000]) { await p.waitForTimeout(t === 1500 ? 1500 : 1200); await shot('load'); }
  await p.mouse.move(720, 450);
  const steps = Number(process.argv[2] || 70), dy = Number(process.argv[3] || 45);
  for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, dy); await p.waitForTimeout(420); const y = await p.evaluate(() => Math.round(window.scrollY)); await shot('y' + String(y).padStart(5, '0')); }
  console.log('frames', n); console.log(logs.join('\n'));
  await b.close();
})();
