// Headless play-through: a bot plays the hero so the rules layer gets shaken out without a screen.
import { Referee } from '../src/game/referee';
import type { Beat, ChoicePrompt, Director, GameView, ReactionPrompt } from '../src/game/types';

const verbose = process.argv.includes('-v');
const runs = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 1);
let seed = Number(process.env.SEED ?? 7);
const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const beatCount: Record<string, number> = {};

async function one(n: number) {
  let view!: GameView;
  const dir: Director = {
    async play(b: Beat) { beatCount[b.k] = (beatCount[b.k] ?? 0) + 1; if (verbose) console.log('   ·', b.k, JSON.stringify(b).slice(0, 170)); },
    async askReaction(p: ReactionPrompt) { if (verbose) console.log('   ? reaction', p.title, '|', p.line, '|', p.options.map((o) => o.id + ' ' + o.note).join(' / ')); return rng() < 0.75 && p.options.length ? p.options[Math.floor(rng() * p.options.length)].id : 'pass'; },
    async askChoice(p: ChoicePrompt) { if (verbose) console.log('   ? choice', p.title, p.options.map((o) => o.id).join('/')); return p.options[Math.floor(rng() * p.options.length)].id; },
    publish(v: GameView) { view = v; },
  };
  const ref = new Referee(dir, rng);
  ref.boot();
  await ref.begin();
  let guard = 0;
  while (view.phase !== 'victory' && view.phase !== 'defeat' && guard++ < 400) {
    if (view.phase === 'deathsave') { await ref.rollDeathSave(); continue; }
    if (view.phase !== 'player') throw new Error('stuck in phase ' + view.phase);
    const playable = view.cards.filter((c) => c.enabled && (!c.needsTarget || Object.values(c.targets).some((t) => t.legal)));
    const acts = playable.filter((c) => c.cost !== 'free');
    const r = rng();
    if (r < 0.06) { await ref.sayWhatYouDo(['I look up at the balcony', 'Drop your sword, Brass!', 'I swing from the chandelier', 'I study his guard'][Math.floor(rng() * 4)]); continue; }
    if (r < 0.10) { await ref.rollCheck('skill', 'perception'); continue; }
    if (r < 0.13 && view.canUndo) { await ref.undo(); continue; }
    const pickFrom = acts.length ? (rng() < 0.15 ? playable : acts) : [];
    if (!pickFrom.length) { await ref.endTurn(); continue; }
    const c = pickFrom[Math.floor(rng() * pickFrom.length)];
    const legal = Object.values(c.targets).filter((t) => t.legal).map((t) => t.id);
    const target = c.needsTarget ? legal[Math.floor(rng() * legal.length)] : null;
    const option = c.options ? c.options[Math.floor(rng() * c.options.length)] : null;
    if (verbose) console.log(`> R${view.round} play ${c.id} -> ${target ?? ''} ${option ?? ''}`);
    await ref.playCard(c.id, target, option);
  }
  const f = Object.values(view.figures).map((x) => `${x.short}:${x.hp ? x.hp.cur : x.tier}`).join(' ');
  console.log(`#${n} ${view.phase} in ${view.round} rounds | ${f} | log ${view.log.length} | dealt ${view.stats.dealt} taken ${view.stats.taken}`);
  if (verbose) for (const l of view.log.slice(-400)) console.log(`   [R${l.round}] ${l.who}: ${l.text}${l.detail ? '  {' + l.detail + '}' : ''}`);
  return view.phase;
}
const tally: Record<string, number> = {};
for (let i = 0; i < runs; i++) { const p = await one(i + 1); tally[p] = (tally[p] ?? 0) + 1; }
console.log('tally', tally, 'beats', beatCount);
