// Reads the recorded fights and the pictures they point at, without a browser, and says whether they hold together:
// every frame in order, every card face and creature stand something the kit and the places really have, every wound
// within the limit, and none of the names this project has ruled out. node scripts/check-fixture.mjs
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const FACES = ['steel', 'fire', 'cold', 'lightning', 'thunder', 'acid', 'poison', 'necrotic', 'radiant', 'psychic', 'force', 'healing', 'ward', 'plain'];
const TYPES = ['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead'];
const TIERS = ['unhurt', 'bruised', 'bloodied', 'critical', 'down', 'dead', 'unknown'];
const RULED_OUT = /\b(vane|thorne|corvus|vesper|vance|kaelen|lyra|elara)\b/i;
const bad = []; const no = (m) => bad.push(m);
const unpack = (v, pool, done) => (!v || typeof v !== 'object' ? v : Array.isArray(v) ? v.map((x) => unpack(x, pool, done)) : Object.keys(v).length === 1 && '$' in v ? (done.has(v.$) ? done.get(v.$) : (done.set(v.$, unpack(pool[v.$], pool, done)), done.get(v.$))) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, pool, done)])));
const kit = JSON.parse(readFileSync(here('../../../assets/kit/index.json'), 'utf8'));
for (const f of kit.faces) for (const s of ['', '_ink']) if (!existsSync(here(`../../../assets/kit/faces/${f}${s}.webp`))) no(`kit lists face ${f} but ${f}${s}.webp is missing`);
for (const k of Object.keys(kit.subjects)) for (const s of ['', '_ink']) if (!existsSync(here(`../../../assets/kit/subjects/${k}${s}.webp`))) no(`kit lists subject ${k} but ${k}${s}.webp is missing`);

for (const name of ['fight', 'fight-long']) {
  const raw = readFileSync(here(`../src/fixtures/${name}.json`), 'utf8'); const doc = JSON.parse(raw); const done = new Map();
  const view0 = unpack(doc.view0, doc.pool, done), steps = unpack(doc.steps, doc.pool, done);
  if (RULED_OUT.test(raw)) no(`${name}: holds a name that is ruled out (${raw.match(RULED_OUT)[0]})`);
  const places = new Map(); let seq = 0, frames = 0;
  const view = (v, at) => {
    if (!places.has(v.placeId)) { const p = here(`../../../assets/places/${v.placeId}/place.json`); places.set(v.placeId, existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null); }
    const pl = places.get(v.placeId); if (!pl) { no(`${name} ${at}: place ${v.placeId} has no folder`); return; }
    for (const z of v.zones) if (z.stand != null && !pl.stands[z.stand]) no(`${name} ${at}: zone ${z.id} stands on "${z.stand}", which ${v.placeId} does not have`);
    for (const f of Object.values(v.figures)) {
      if (!TYPES.includes(f.creatureType)) no(`${name} ${at}: ${f.id} has creature type ${f.creatureType}`);
      if (!TIERS.includes(f.tier)) no(`${name} ${at}: ${f.id} has tier ${f.tier}`);
      if (f.marks.length > 8) no(`${name} ${at}: ${f.id} carries ${f.marks.length} marks`);
      if (f.marks.some((m, i) => i && m.seq <= f.marks[i - 1].seq)) no(`${name} ${at}: ${f.id} has marks out of order`);
      if (!v.zones.some((z) => z.id === f.zoneId)) no(`${name} ${at}: ${f.id} is in zone ${f.zoneId}, which the view does not list`);
    }
    for (const c of v.cards) if (!FACES.includes(c.face)) no(`${name} ${at}: card ${c.id} has face ${c.face}`);
    for (const p of [v.reaction, v.choice, v.pendingRoll]) if (p && !p.promptId) no(`${name} ${at}: a question with no id`);
  };
  view(view0, 'opening');
  steps.forEach((s, i) => {
    if (!s.command?.t) no(`${name} step ${i}: no command`);
    for (const f of s.frames) { frames++; if (f.seq <= seq) no(`${name} step ${i}: frame ${f.seq} after ${seq}`); seq = f.seq; if (!f.beat?.k) no(`${name} step ${i}: a frame with no beat`); }
    if (s.view.seq !== seq) no(`${name} step ${i}: view says seq ${s.view.seq}, its last frame was ${seq}`);
    view(s.view, `step ${i}`);
  });
  const last = steps[steps.length - 1].view;
  console.log(`${name}: ${steps.length} steps, ${frames} frames, ends in ${last.phase} after ${last.round} rounds, places ${[...places.keys()].join(' and ')}`);
}
console.log(bad.length ? `NOT RIGHT (${bad.length}):\n  ${[...new Set(bad)].slice(0, 20).join('\n  ')}` : 'the recordings and the kit hold together');
process.exit(bad.length ? 1 : 0);
