// The combat zone's check, rewritten for the table (docs/design/briefs/M3-table.md).
//
// The old combat zone (attack rows, the roll-mode bar, the situation slab, bonus-action tiles, pool
// bands) is no longer on the play screen: the table replaced it (src/ui/table). Its check, which
// was this file, pressed controls that are not rendered any more. The same ground is now covered
// by two scripts, run here one after the other:
//
//   scripts/checks/table/turn.mjs   one full turn by pointer, then by keyboard, a frame per beat
//   scripts/checks/table/wide.mjs   things as objects (slips), equipment and the hand, a known
//                                   armor class, incoming attacks, 0 hit points, Explore and
//                                   Social, every card, the other sizes and themes
//
// Headless: no window is shown. Both need the dev server (TABLE_URL, default http://localhost:5250/):
//   npx vite --port 5250 --strictPort
//   node scripts/checks/combat.mjs [--no-frames]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let failed = 0;
for (const script of ['turn.mjs', 'wide.mjs']) {
  console.log(`\n== table/${script}`);
  const r = spawnSync(process.execPath, [path.join(here, 'table', script), ...args], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
