// Records one whole fight from the slice's rules adapter and writes it in the Phase 1 contract's shapes
// (frames with patches, prompts with ids, marks on figures, faces on cards), so the new player shell can be
// built and tested against real rules output before the real host exists.
//   SEED=11 npx tsx scripts/record.ts out.json
import { writeFileSync } from 'node:fs';
import { Referee, HERO, FLOOR, BALCONY } from '../src/game/referee';
import type { Beat, CardView, ChoicePrompt, Director, GameView, ReactionPrompt } from '../src/game/types';

let seed = Number(process.env.SEED ?? 11);
const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const out = process.argv[2] ?? 'fight.json';
type Any = any;

const TYPES = ['slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'lightning', 'thunder', 'acid', 'poison', 'necrotic', 'radiant', 'psychic', 'force'];
const KINDS14 = ['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead'];
const TIER: Record<string, string> = { healthy: 'unhurt', hurt: 'bruised', bloodied: 'bloodied', critical: 'critical', down: 'down', dead: 'dead', unknown: 'unknown' };
const STAND: Record<string, string | null> = { [FLOOR]: 'floor', [BALCONY]: 'balcony' };

// ---------------------------------------------------------------- the old shapes, as the new ones
interface Mark { seq: number; type: string; frac: number; crit: boolean; ref: number }
const marks: Record<string, Mark[]> = {};
let frameSeq = 0;

function face(c: CardView): string {
  const t = c.tags.find((x) => ['fire', 'cold', 'lightning', 'thunder', 'psychic', 'acid', 'poison', 'necrotic', 'radiant', 'force'].includes(x));
  if (t) return t;
  if (c.tags.some((x) => ['slashing', 'piercing', 'bludgeoning'].includes(x))) return 'steel';
  if (c.kind === 'heal') return 'healing';
  if (c.cost === 'reaction' || c.tags.includes('defend') || /shield|ward|absorb|dodge/i.test(c.name)) return 'ward';
  return 'plain';
}
function card(c: CardView): Any {
  const { art: _a, ...rest } = c as Any; void _a;
  const source = c.tabs.includes('spells') ? 'spell' : c.tabs.includes('items') ? 'item' : c.tabs.includes('moves') ? 'move' : c.tabs.includes('attacks') ? 'weapon' : c.kind === 'utility' ? 'feature' : 'action';
  return { ...rest, face: face(c), damageTypes: c.tags.filter((x) => TYPES.includes(x)), source, upcast: null };
}
function figure(f: Any, yielded: boolean): Any {
  const { art: _a, hpFrac: _h, dead, stealth, displaced: _d, notches: _n, ...rest } = f; void _a; void _h; void _d; void _n;
  return { ...rest, tier: TIER[f.tier] ?? 'unknown', creatureType: KINDS14.includes(f.kind) ? f.kind : 'humanoid', portrait: null,
    out: yielded ? 'yielded' : dead ? 'dead' : null, hidden: !!stealth, marks: (marks[f.id] ?? []).map(({ ref: _r, ...m }) => { void _r; return m; }) };
}
let promptN = 0; let promptId = '';
function view(ref: Referee, over: Record<string, Any> = {}): Any {
  const v: GameView = ref.buildView(); const yielded = (ref.aux as Any).yielded as string[];
  const { busyLabel: _b, stats, ...rest } = v as Any; void _b; const { nat20Die: _n, ...st } = stats; void _n;
  const walk = Number(/(\d+)\s*ft/.exec(v.hero.speedText)?.[1] ?? 30);
  const { sneak: _s, ...economy } = v.hero.economy as Any; void _s;
  const prompt = (p: Any) => { if (!p) return null; const { timerMs, options, ...r } = p; return { promptId, msLeft: timerMs ?? null, ...r, options: options.map(({ art: _x, ...o }: Any) => { void _x; return o; }) }; };
  return {
    ...rest, seq: frameSeq, placeId: 'gilded-anchor', vibe: 'dusk',
    figures: Object.fromEntries(Object.values(v.figures).map((f) => [f.id, figure(f, yielded.includes(f.id))])),
    hero: { ...v.hero, economy, move: { walk, fly: v.hero.move.fly, left: v.hero.move.walk, text: v.hero.move.text } },
    cards: v.cards.map(card), zones: v.zones.map((z) => ({ ...z, stand: STAND[z.id] ?? null })),
    log: v.log.slice(-14).map((l) => ({ ...l, at: 0 })), reaction: prompt(v.reaction), choice: prompt(v.choice),
    pendingRoll: null, speaker: null, aiStatus: { state: 'absent' }, canRedo: false, stats: st, ...over,
  };
}
function beat(b: Beat): Any { const { seq: _s, ...r } = b as Any; void _s; return r; }
/** only the keys of the view that changed */
function diff(a: Any, b: Any): Any { const p: Any = {}; for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) p[k] = b[k]; return p; }

// ---------------------------------------------------------------- the recording
interface Step { command: Any; frames: Any[]; view: Any }
const steps: Step[] = []; let frames: Any[] = []; let shown: Any = null; let pending: Any = null;
let ref!: Referee; let last!: GameView; let reacts = 0, choices = 0;
const close = (v: Any) => { steps.push({ command: pending, frames, view: v }); frames = []; shown = v; };

const dir: Director = {
  async play(b: Beat) {
    if (b.k === 'damage' && b.total > 0) {
      const main = [...b.parts].sort((x, y) => y.amount - x.amount)[0];
      const m = (marks[b.targetId] ??= []); m.push({ seq: frameSeq + 1, type: main?.type ?? 'slashing', frac: Math.round(b.frac*1000)/1000, crit: b.crit, ref: (b as Any).seq }); if (m.length > 8) m.shift();
    }
    if (b.k === 'undo') for (const id of Object.keys(marks)) marks[id] = marks[id].filter((m) => m.ref <= b.toSeq);
    frameSeq++; const v = view(ref); const patch = diff(shown, v); shown = { ...shown, ...patch };
    frames.push(Object.keys(patch).length ? { seq: frameSeq, beat: beat(b), patch } : { seq: frameSeq, beat: beat(b) });
  },
  async askReaction(p: ReactionPrompt) {
    promptId = 'p' + (++promptN); close(view(ref)); reacts++;
    const open = p.options.filter((o) => o.enabled);
    const pick = open.length && (reacts <= 2 || rng() < 0.6) ? open[Math.floor(rng()*open.length)].id : 'pass';
    pending = { t: 'respond_reaction', promptId, optionId: pick }; return pick;
  },
  async askChoice(p: ChoicePrompt) {
    promptId = 'p' + (++promptN); close(view(ref)); choices++;
    const take = p.options.filter((o) => o.id !== 'keep');
    const pick = take.length && (choices <= 1 || rng() < 0.5) ? take[0].id : (p.options.find((o) => o.id === 'keep') ?? p.options[0]).id;
    pending = { t: 'respond_choice', promptId, optionId: pick }; return pick;
  },
  publish(v: GameView) { last = v; },
};

ref = new Referee(dir, rng);
ref.boot();
// ---- before the fight: the party on the road. Nothing here comes from the rules; it is the scene a director would set.
const boot = view(ref);
const party = Object.fromEntries(Object.values(boot.figures as Record<string, Any>).filter((f) => f.side === 'party').map((f) => [f.id, { ...f, zoneId: 'road', active: false, engagedWith: [] }]));
const view0 = { ...boot, phase: 'scene', placeId: 'watch-hill', place: 'Watch Hill', zoneLabel: 'On the road', vibe: 'day', figures: party, order: [], activeId: null, isPlayerTurn: false, cards: [],
  zones: [{ id: 'road', name: 'On the road', note: '', elevation: 0, here: true, figures: Object.keys(party), reachable: false, locked: false, how: '', stand: 'road' }], heroZone: 'road',
  narration: 'The old watchtower is behind you. Below, the harbour lamps are coming on, and the Gilded Anchor with them.', log: [], canUndo: false };
shown = view0;
pending = { t: 'say_action', text: '*' };
const arrive = 'The Anchor is too quiet for this hour. Red sashes at the bar. A captain who does not look up.';
frameSeq++; frames.push({ seq: frameSeq, beat: { k: 'narrate', text: 'You take the road down to the docks.' }, patch: { narration: 'You take the road down to the docks.' } }); shown = { ...shown, narration: 'You take the road down to the docks.' };
{ frameSeq++; const v = view(ref, { phase: 'busy', narration: arrive }); const patch = diff(shown, v); shown = { ...shown, ...patch }; frames.push({ seq: frameSeq, beat: { k: 'scene_change', placeId: 'gilded-anchor', title: 'The Gilded Anchor', line: 'Red dusk on the docks.', vibe: 'dusk', narration: arrive }, patch }); }

await ref.begin();
let guard = 0, undone = false, plays = 0; const used: Record<string, number> = {};
while (last.phase !== 'victory' && last.phase !== 'defeat' && guard++ < 300) {
  if (last.phase === 'deathsave') { promptId = 'p' + (++promptN); close(view(ref, { pendingRoll: { promptId, title: 'Death saving throw', line: '10 or higher holds on.', msLeft: null, purpose: 'save', dc: 10, label: 'Death save', reason: 'You are down.' } })); pending = { t: 'respond_roll', promptId }; await ref.rollDeathSave(); continue; }
  if (last.phase !== 'player') throw new Error('stuck in phase ' + last.phase);
  close(view(ref));
  if (!undone && plays === 1 && last.canUndo) { undone = true; pending = { t: 'undo' }; await ref.undo(); continue; }
  const can = last.cards.filter((c) => c.enabled && (!c.needsTarget || Object.values(c.targets).some((t) => t.legal)));
  const score = (c: CardView) => { const best = Math.max(0, ...Object.values(c.targets).filter((x) => x.legal).map((x) => x.odds ?? 50)); return -(used[c.id] ?? 0)*60 + best + rng()*10; };
  const attacks = can.filter((c) => c.cost === 'action' && c.needsTarget && ['melee', 'ranged', 'save'].includes(c.kind)).sort((a, b) => score(b) - score(a));
  const bonus = can.filter((c) => c.cost === 'bonus' && c.kind !== 'move').sort((a, b) => (used[a.id] ?? 0) - (used[b.id] ?? 0) || rng() - 0.5);
  const moves = can.filter((c) => c.kind === 'move' && c.cost !== 'bonus');
  const c = attacks[0] ?? (rng() < 0.7 ? bonus[0] : undefined) ?? (!last.hero.economy.action && moves.length ? moves[0] : undefined);
  if (!c) { pending = { t: 'end_turn' }; await ref.endTurn(); continue; }
  const legal = Object.values(c.targets).filter((t) => t.legal).sort((a, b) => (b.odds ?? 50) - (a.odds ?? 50));
  const target = c.needsTarget ? legal[0].id : undefined; const option = c.options ? c.options[Math.floor(rng()*c.options.length)] : undefined;
  used[c.id] = (used[c.id] ?? 0) + 1;
  pending = { t: 'play_card', cardId: c.id, ...(target ? { targetId: target } : {}), ...(option ? { option } : {}) }; plays++;
  await ref.playCard(c.id, target ?? null, option ?? null);
}
close(view(ref));

const doc = { v: 1, about: 'One whole fight, recorded from the vertical slice rules adapter and rewritten in the Phase 1 contract shapes. For building the screen against; not rules.', seed: Number(process.env.SEED ?? 11), view0, steps };
// Any large piece that repeats (the character sheet, an unchanged card) is written once in `pool` and pointed at with {"$": n}.
const count = new Map<string, number>();
const walk = (v: Any): void => { if (!v || typeof v !== 'object') return; const raw = JSON.stringify(v); if (raw.length >= 140) count.set(raw, (count.get(raw) ?? 0) + 1); for (const c of Array.isArray(v) ? v : Object.values(v)) walk(c); };
walk(doc);
const pool: Any[] = []; const at = new Map<string, number>();
const kids = (v: Any): Any => (Array.isArray(v) ? v.map(enc) : Object.fromEntries(Object.entries(v).map(([k, c]) => [k, enc(c)])));
function enc(v: Any): Any {
  if (!v || typeof v !== 'object') return v; const raw = JSON.stringify(v);
  if (raw.length >= 140 && (count.get(raw) ?? 0) >= 2) { let i = at.get(raw); if (i == null) { i = pool.length; pool.push(null); at.set(raw, i); pool[i] = kids(v); } return { $: i }; }
  return kids(v);
}
const packed = { ...doc, view0: enc(doc.view0), steps: enc(doc.steps), pool };
let text = JSON.stringify(packed);
// check: unpacking gives back exactly what was recorded
const inflate = (v: Any): Any => (!v || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(inflate) : '$' in v && Object.keys(v).length === 1 ? inflate(pool[v.$]) : Object.fromEntries(Object.entries(v).map(([k, c]) => [k, inflate(c)])));
if (JSON.stringify(inflate(packed.steps)) !== JSON.stringify(doc.steps) || JSON.stringify(inflate(packed.view0)) !== JSON.stringify(doc.view0)) throw new Error('packing lost something');
writeFileSync(out, text);
const kinds: Record<string, number> = {}; for (const s of steps) for (const f of s.frames) kinds[f.beat.k] = (kinds[f.beat.k] ?? 0) + 1;
console.log(`${last.phase} in ${last.round} rounds, ${steps.length} steps, ${frameSeq} frames, ${(text.length/1024).toFixed(0)} kB`);
console.log('commands', steps.map((s) => s.command?.t).reduce((m: Any, k) => { m[k] = (m[k] ?? 0) + 1; return m; }, {}));
console.log('beats', kinds);
console.log('marks', Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v.map((m) => m.type).join(',')])));
