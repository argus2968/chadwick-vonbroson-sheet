// Copies the single-file build next to the site as portable.html, so the Pages build's
// "Portable .html" button can fetch it (src/export/portable.ts). Run after both builds.
import { copyFileSync, existsSync } from 'node:fs';

const from = 'dist-single/index.html';
if (!existsSync(from)) {
  console.error(`copy-portable: ${from} is missing; run "vite build --mode single" first.`);
  process.exit(1);
}
copyFileSync(from, 'dist/portable.html');
console.log('copy-portable: dist/portable.html written');
