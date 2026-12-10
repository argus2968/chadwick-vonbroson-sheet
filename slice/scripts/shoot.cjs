const { chromium } = require('playwright');
(async () => {
const args = process.argv.slice(2);
const steps = args.length ? args.map(Number) : [1500, 4000, 9000, 14000];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text().slice(0, 400)}`); });
p.on('pageerror', (e) => logs.push('[pageerror] ' + String(e.message).slice(0, 500)));
await p.goto('http://127.0.0.1:4188/');
await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 }).catch(() => logs.push('load timeout'));
await p.waitForTimeout(600);
await p.screenshot({ path: 'shots/00-title.jpg', type: 'jpeg', quality: 80 });
await p.click('button.go').catch((e) => logs.push('no begin: ' + e.message.slice(0, 100)));
let t = 0, i = 1;
for (const s of steps) { await p.waitForTimeout(s - t); t = s; await p.screenshot({ path: `shots/${String(i).padStart(2, '0')}-t${s}.jpg`, type: 'jpeg', quality: 80 }); i++; }
const state = await p.evaluate(() => { const v = window.__slice.ui.view; return v ? { phase: v.phase, round: v.round, active: v.activeId, cards: v.cards.length, narration: v.narration } : null; });
console.log(JSON.stringify(state));
console.log(logs.slice(0, 30).join('\n'));
await b.close();
})();
