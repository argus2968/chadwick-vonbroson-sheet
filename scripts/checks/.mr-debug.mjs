import { chromium } from 'playwright';
import { createServer } from 'vite';
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 5232, strictPort: false, hmr: false, watch: { ignored: ['**/*'] } } });
await server.listen();
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' });
console.log(await p.evaluate(() => { const t = document.querySelector('.mast--side .tools'); const cs = getComputedStyle(t); return [...t.querySelectorAll('.tool')].map((x) => x.textContent.trim().slice(0, 8) + ':' + Math.round(x.getBoundingClientRect().width) + ':' + getComputedStyle(x).justifySelf); }));
await b.close(); await server.close();
