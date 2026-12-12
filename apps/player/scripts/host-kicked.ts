// Starts the real host for checking the player against it, and does the one thing the host does not yet do for itself:
// when no AI DM is attached and it is somebody else's turn with nothing happening, it tells the host's own autopilot to
// take that turn. (On 12 Dec 2026 the demo opened on an ally's turn and waited for ever, because the autopilot only
// ran after the player ended a turn.) Nothing here changes the game or its rules; it only calls the host's own method.
//   npx tsx apps/player/scripts/host-kicked.ts        (from the repository root; DATA_DIR and PORT as for `pnpm start`)
import { resolve } from 'node:path';
import { startDesktopBackend } from '../../desktop/src/backend';

const port = Number(process.env.PORT ?? 4173);
const dataDir = process.env.DATA_DIR ?? resolve(process.cwd(), 'data');
const running = await startDesktopBackend({ dataDir, port });
console.log(`host ready at ${running.server.url}`);
let busy = false;
setInterval(() => {
  if (busy) return;
  const enc = running.host.getCampaign().encounter;
  if (!enc?.active) return;
  const active = enc.order[enc.turnIndex]?.combatantId;
  if (!active || active === running.host.getActiveHeroId()) return;
  const v = running.host.getPlayerView(); if (v.reaction || v.choice || v.pendingRoll) return;      // the player is being asked something: the host is waiting on purpose
  busy = true;
  running.host.runAutopilot().then((n) => { if (n) console.log(`autopilot took ${n} turn${n === 1 ? '' : 's'}`); }, (e) => console.error('autopilot failed:', e)).finally(() => { busy = false; });
}, 500);
const stop = async () => { await running.close(); process.exit(0); };
process.on('SIGINT', () => void stop()); process.on('SIGTERM', () => void stop());
