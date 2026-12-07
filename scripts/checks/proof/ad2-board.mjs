// Art director r2: several stills of r2/ side by side in one image.
//   node scripts/checks/proof/ad2-board.mjs <out.png> <cols> <cellW> <file> [file ...]
import { launch, board } from './ad2-lib.mjs';

const [name, cols, cellW, ...files] = process.argv.slice(2);
const browser = await launch();
await board(browser, files, name, { cols: Number(cols), cellW: Number(cellW), labels: files.map((f) => f.replace(/\.png$/, '')) });
await browser.close();
console.log('wrote', name, files.length, 'stills');
