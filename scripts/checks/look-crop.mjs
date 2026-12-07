// Frame of one region of the page at a size (integration probe): url out w h selector [theme]
import { chromium } from 'playwright';
const [url, out, w, h, sel, theme] = process.argv.slice(2);
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
await p.goto(url, { waitUntil: 'networkidle' });
if (theme) await p.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
await p.waitForTimeout(800);
await p.locator(sel).first().screenshot({ path: out });
await b.close();
