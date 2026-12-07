// Shared helpers for the table's checks and frames. Headless only: no window is shown.
// Runs against a dev server: TABLE_URL, default http://localhost:5250/.
import path from 'node:path';
import fs from 'node:fs';

process.env.FIX_URL = process.env.TABLE_URL ?? process.env.FIX_URL ?? 'http://localhost:5250/';
const lib = await import('../playfix/lib.mjs');

export const { root, url, launch, open, ui, sheet, faces, box, text, reporter, smallText } = lib;
export const shots = path.join(root, 'docs', 'design', 'shots', 'm3', 'table');
fs.mkdirSync(shots, { recursive: true });

export const shot = (page, name, clip) => page.screenshot({ path: path.isAbsolute(name) ? name : path.join(shots, name), ...(clip ? { clip } : { fullPage: false }) });
export const full = (page, name) => page.screenshot({ path: path.isAbsolute(name) ? name : path.join(shots, name), fullPage: true });

/** The card of the hand whose name is `name` (its button). */
export const card = (page, name) => page.locator('.tcard', { has: page.locator('.tcard__name', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }) }).first();

/** Waits until the stage has settled: no die still tumbling, the next beat on it. */
export async function settled(page, ms = 900) {
  await page.waitForTimeout(ms);
}

/** The table's own state, read off the page. */
export const stage = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const t = (s) => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return {
      beat: q('.ev')?.getAttribute('data-beat') ?? null,
      title: t('.ev__title b'),
      total: t('.sun__total'),
      verdict: t('.verdict'),
      dice: [...document.querySelectorAll('.ev__dice .sdie')].map((d) => `${d.textContent.trim()}${d.dataset.state === 'dropped' ? 'x' : ''}`),
      offers: [...document.querySelectorAll('.offer')].map((o) => o.dataset.boost),
      next: [...document.querySelectorAll('.ev__next .go, .ev__next .btn, .ev__choices .go')].map((b) => (b.querySelector('b')?.textContent ?? b.textContent).trim()),
      say: t('.ev__say'),
      tokens: Object.fromEntries([...document.querySelectorAll('.ttoken[data-token]')].map((b) => [b.dataset.token, b.dataset.used === 'true' ? 'used' : 'ready'])),
      phase: q('.table')?.getAttribute('data-phase') ?? null,
      caption: t('.tline__body'),
      bark: t('.ev__bark'),
    };
  });
