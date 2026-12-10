// Wires the rules engine to the dashboard.
import { Referee } from '../game/referee';
import { DashDirector } from './director';
import { DiceLayer } from './DiceLayer';
import { dash } from './state.svelte';
import { sound } from '../app/audio';
import { elementOf } from './elements';
import type { CardView } from '../game/types';

export let referee: Referee;
export let director: DashDirector;
export let layer: DiceLayer | null = null;

const KIT = ['table.jpg', 'paper.webp', 'tok_seal.webp', 'tok_tri.webp', 'tok_gem.webp', ...['fire', 'cold', 'lightning', 'thunder', 'steel', 'psychic', 'acid', 'ward', 'plain'].map((e) => `card_${e}.webp`)];
const img = (src: string) => new Promise<void>((res) => { const i = new Image(); i.onload = () => res(); i.onerror = () => res(); i.src = src; });

export async function init(canvas: HTMLCanvasElement): Promise<void> {
  director = new DashDirector();
  referee = new Referee(director);
  await Promise.all([...KIT.map((k) => img(`./kit/${k}`)), img('./art/bg/tavern.jpg')]);
  try { layer = new DiceLayer(canvas); layer.resize(window.innerWidth, window.innerHeight); await layer.load(); director.layer = layer; }
  catch (e) { layer = null; }      // no 3D on this machine: the numbers still show
  referee.boot();
  dash.loaded = true;
  (window as any).__poc = { referee, dash, sound, director };
}
export function begin(): void { sound.start(); dash.started = true; void referee.begin(); }
export const cardById = (id: string | null): CardView | null => (id ? dash.view?.cards.find((c) => c.id === id) ?? null : null);
export function pick(id: string): void {
  const c = cardById(id); if (!c || dash.flying) return;
  if (dash.picked === id) { drop(); return; }
  if (!c.enabled) { sound.play('ui.deny'); dash.hint = c.disabledReason; dash.picked = id; return; }
  sound.play('card.pick'); dash.picked = id; dash.hint = '';
}
export function drop(): void { if (dash.picked) sound.play('card.drop'); dash.picked = null; dash.hoverTarget = null; dash.hint = ''; }

/** play the card you are holding: it is destroyed by its own element where it hangs, and then the engine resolves it */
export function playPicked(targetId: string | null = null, option: string | null = null): void {
  const c = cardById(dash.picked); if (!c || !c.enabled || dash.flying) return;
  if (c.needsTarget && (!targetId || !c.targets[targetId]?.legal)) { sound.play('ui.deny'); return; }
  const { el, hue } = elementOf(c);
  director.el = el;
  sound.play('card.play');
  const node = document.querySelector('[data-lifted]') as HTMLElement | null;
  let delay = 0;
  if (node) {
    const r = node.getBoundingClientRect();
    const tgt = targetId ? document.querySelector(`[data-tag="${targetId}"]`) : null;
    const t = tgt ? tgt.getBoundingClientRect() : null;
    const d = { id: dash.id(), el, hue, name: c.name, big: c.big, small: c.small, note: c.note, cost: c.cost, x: r.left, y: r.top, w: r.width, h: r.height, dx: t ? (t.left + t.width / 2 - (r.left + r.width / 2)) * 0.28 : 0, dy: t ? (t.top + t.height / 2 - (r.top + r.height / 2)) * 0.28 : -30 };
    dash.dying = [...dash.dying, d];
    setTimeout(() => { dash.dying = dash.dying.filter((x) => x.id !== d.id); }, 1100);
    sound.play(el === 'fire' ? 'hit.fire' : el === 'cold' ? 'hit.cold' : el === 'thunder' ? 'hit.thunder' : el === 'lightning' ? 'hit.lightning' : el === 'psychic' ? 'hit.psychic' : el === 'acid' ? 'hit.acid' : el === 'steel' ? 'cut' : 'paint', { gain: 0.55 });
    delay = 520;
  }
  const id = c.id;
  dash.picked = null; dash.hoverTarget = null; dash.hint = ''; dash.flying = true;
  setTimeout(() => { dash.flying = false; void referee.playCard(id, targetId, option); }, delay);
}
export function endTurn(): void { if (dash.view?.phase !== 'player' || dash.flying) return; drop(); sound.play('turn.end'); void referee.endTurn(); }
export function undo(): void { if (!dash.view?.canUndo) return; drop(); void referee.undo(); }
export function restart(): void { dash.picked = null; dash.marks = []; dash.pops = []; dash.readout = null; dash.started = false; layer?.dice.clear(0); referee.restart(); }
