// Wires the rules engine to the lit table.
import { Referee } from '../game/referee';
import { Director3D } from './director';
import { Table3D } from './Table3D';
import { dash } from '../poc/state.svelte';
import { sound } from '../app/audio';
import { elementOf } from '../poc/elements';
import type { CardView } from '../game/types';

export let referee: Referee;
export let director: Director3D;
export let table: Table3D | null = null;

export async function init(canvas: HTMLCanvasElement): Promise<void> {
  director = new Director3D();
  referee = new Referee(director);
  try { table = new Table3D(canvas); table.resize(window.innerWidth, window.innerHeight); await table.load(); director.table = table; }
  catch (e) { table = null; dash.loadError = 'This screen is drawn in 3D and this browser would not start it. Try another browser, or switch on hardware acceleration.'; console.error(e); return; }
  referee.boot();
  dash.loaded = true;
  (window as any).__poc = { referee, dash, sound, director, table };
}
export function begin(): void { sound.start(); dash.started = true; void referee.begin(); }
export const cardById = (id: string | null): CardView | null => (id ? dash.view?.cards.find((c) => c.id === id) ?? null : null);
export function pick(id: string): void {
  const c = cardById(id); if (!c || dash.flying || dash.view?.phase !== 'player') return;
  if (dash.picked === id) { drop(); return; }
  if (!c.enabled) { sound.play('ui.deny'); dash.hint = c.disabledReason; return; }
  sound.play('card.pick'); dash.picked = id; dash.hint = '';
}
export function drop(): void { if (dash.picked) sound.play('card.drop'); dash.picked = null; dash.hoverTarget = null; dash.hint = ''; }
export function target(id: string): void {
  const c = cardById(dash.picked); if (!c || !c.needsTarget) return;
  const t = c.targets[id];
  if (!t?.legal) { sound.play('ui.deny'); dash.hint = t?.reason ?? 'Not a target for this'; return; }
  playPicked(id);
}
/** play the card you are holding: it crosses the table, is destroyed by its own element, and then the rules resolve it */
export function playPicked(targetId: string | null = null, option: string | null = null): void {
  const c = cardById(dash.picked); if (!c || !c.enabled || dash.flying) return;
  if (c.needsTarget && (!targetId || !c.targets[targetId]?.legal)) { sound.play('ui.deny'); return; }
  const { el } = elementOf(c); director.el = el;
  sound.play('card.play');
  sound.play(el === 'fire' ? 'hit.fire' : el === 'cold' ? 'hit.cold' : el === 'thunder' ? 'hit.thunder' : el === 'lightning' ? 'hit.lightning' : el === 'psychic' ? 'hit.psychic' : el === 'acid' ? 'hit.acid' : el === 'steel' ? 'cut' : 'paint', { gain: 0.5 });
  const id = c.id; dash.picked = null; dash.hoverTarget = null; dash.hint = ''; dash.flying = true;
  const go = () => { dash.flying = false; void referee.playCard(id, targetId, option); };
  if (table) void table.playCard(id, targetId).then(go); else go();
}
export function endTurn(): void { if (dash.view?.phase !== 'player' || dash.flying) return; drop(); sound.play('turn.end'); void referee.endTurn(); }
export function undo(): void { if (!dash.view?.canUndo) return; drop(); void referee.undo(); }
export function restart(): void { window.location.reload(); }
