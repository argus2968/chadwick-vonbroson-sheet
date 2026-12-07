// Art director: one board of the same crop from several stills.
//   node scripts/checks/proof/ad-crops.mjs <out.png> <x,y,w,h> <cellW> <cols> <prefix or file>...
// A prefix (no .png) takes every still in the review folder whose name starts with it.
import fs from 'node:fs';
import { launch, crops, out } from './ad-lib.mjs';

const [name, c, cellW, cols, ...rest] = process.argv.slice(2);
const [x, y, w, h] = c.split(',').map(Number);
const files = [];
for (const r of rest) {
  if (r.endsWith('.png')) files.push(r);
  else files.push(...fs.readdirSync(out).filter((f) => f.startsWith(r) && f.endsWith('.png')).sort());
}
const browser = await launch();
await crops(browser, files, name, { clip: { x, y, w, h }, cellW: Number(cellW), cols: Number(cols) });
await browser.close();
console.log(`${files.length} stills -> ${name}`);
