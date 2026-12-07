// Referee-lens proof helpers (table review, 2026-12-07). Headless only: no window is shown.
// Opens the built single file from disk (dist-single/index.html) with seeded dice.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
process.env.FIX_URL = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const lib = await import('../playfix/lib.mjs');
const t = await import('../table/lib.mjs');
export const { launch, open, sheet, ui, faces, reporter } = lib;
export const { stage, card } = t;
export const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'table-review', 'referee');
fs.mkdirSync(out, { recursive: true });
export const snap = (page, name) => page.screenshot({ path: path.join(out, name) });

/** The hand as the page shows it. */
export const hand = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.tcard[data-card]')].map((c) => ({
      id: c.dataset.card,
      name: (c.querySelector('.tcard__name')?.textContent ?? '').trim(),
      off: c.getAttribute('aria-disabled') === 'true' || c.dataset.playable === 'false' || c.dataset.off === 'true',
      text: c.innerText.replace(/\s+/g, ' ').trim().slice(0, 160),
      key: c.getAttribute('aria-keyshortcuts'),
      attrs: Object.fromEntries([...c.attributes].filter((a) => a.name.startsWith('data-') || a.name.startsWith('aria-')).map((a) => [a.name, a.value])),
    })),
  );

export const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
export const wait = (page, ms = 900) => page.waitForTimeout(ms);
export const pools = async (page) => {
  const s = await sheet(page);
  return s;
};
