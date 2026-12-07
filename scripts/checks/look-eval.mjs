// Runs an expression on the page at a size and prints the result (integration probe): url w h expr
import { chromium } from 'playwright';
const [url, w, h, expr] = process.argv.slice(2);
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(800);
console.log(JSON.stringify(await p.evaluate(expr), null, 1));
await b.close();
