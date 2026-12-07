// Proof helper: run a few steps on the built single file and dump the form that opens.
// node scripts/checks/proof/b34-probe.mjs '<js body using page>'
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(url);
await page.waitForTimeout(1000);
const dump = async (scope = 'body') => console.log((await page.evaluate((scope) => [...document.querySelectorAll(`${scope} :is(button,input,select,textarea,[role=button],[role=option],[role=switch],[role=checkbox])`)].filter((e) => e.getBoundingClientRect().width).map((el) => `${el.tagName.toLowerCase()}${el.type ? ':' + el.type : ''}.${String(el.className).split(' ')[0]} "${el.getAttribute('aria-label') || el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) || el.getAttribute('placeholder') || ''}" ${el.value !== undefined && el.tagName !== 'BUTTON' ? '=' + JSON.stringify(el.value).slice(0, 40) : ''}`), scope)).join('\n'));
const txt = (s) => page.locator(s).first().innerText().catch(() => '(none)');
const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'));
const fn = new Function('page', 'dump', 'txt', 'store', `return (async () => { ${process.argv[2]} })()`);
await fn(page, dump, txt, store);
await browser.close();
