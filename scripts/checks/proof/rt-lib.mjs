// Rules-lens critic helpers: the built single file opened from disk, headless, seeded dice.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..');
process.env.TABLE_URL = pathToFileURL(path.join(here, 'dist-single', 'index.html')).href;
const lib = await import('../table/lib.mjs');
export const { launch, open, faces, card, stage, root, reporter } = lib;
export const dir = path.join(root, 'docs', 'design', 'shots', 'm3', 'table-review', 'rules');
fs.mkdirSync(dir, { recursive: true });
export const txt = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | '), sel);
export const whole = (page, name) => page.screenshot({ path: path.join(dir, name) });
export const click = async (page, sel, ms = 400) => {
  const l = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await l.scrollIntoViewIfNeeded().catch(() => {});
  await l.click();
  await page.waitForTimeout(ms);
};
export const fresh = async (browser, o = {}) => (await open(browser, { w: 1280, h: 1300, touch: false, ...o })).page;
export const pools = (page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    const c = v?.character ?? v;
    return { pools: c?.pools ?? c?.resources ?? null, vitals: c?.vitals ?? null };
  });
export const raw = (page) => page.evaluate(() => localStorage.getItem('chadwick_vonbroson_v3'));
export const evText = (page) => txt(page, '.ev');
export const clip = (page) => page.evaluate(() => navigator.clipboard.readText()).catch(() => '(unreadable)');
