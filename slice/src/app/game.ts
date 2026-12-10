// Wires the three layers together: rules (referee), picture (stage), and the UI state.
import { Stage } from '../stage/Stage';
import { Referee } from '../game/referee';
import { StageDirector } from './director';
import { sound } from './audio';
import { ui } from './store.svelte';
import type { CardView } from '../game/types';
import { HERO } from '../game/setup';

export let stage: Stage;
export let referee: Referee;
export let director: StageDirector;

export async function init(canvas: HTMLCanvasElement): Promise<void> {
  try {
    stage = new Stage(canvas);
  } catch (e) {
    // no WebGL (an old machine, a locked-down browser): say so instead of sitting at 0%
    ui.loadError = 'This screen draws its stage with WebGL, and this browser would not start it. Try another browser, or switch on hardware acceleration.';
    return;
  }
  director = new StageDirector(stage);
  referee = new Referee(director);
  stage.resize(window.innerWidth, window.innerHeight, window.innerHeight);
  try { await stage.load((p) => { ui.loadProgress = p; }); }
  catch (e) { ui.loadError = 'Some of the pictures did not load. Reload the page to try again.'; return; }
  referee.boot();
  ui.loaded = true;
  (window as any).__slice = { stage, referee, ui, sound };
}

export function begin(): void {
  if (ui.started) return;
  sound.start();
  for (const k of ['master', 'sfx', 'music', 'amb'] as const) sound.setVol(k, ui.settings[k]);
  ui.started = true;
  void referee.begin();
}

export const cardById = (id: string | null): CardView | null => (id ? ui.view?.cards.find((c) => c.id === id) ?? null : null);

export function pick(id: string): void {
  const v = ui.view; if (!v) return;
  const c = cardById(id); if (!c || ui.flying) return;
  if (ui.picked === id) { drop(); return; }
  if (!c.enabled) { sound.play('ui.deny'); ui.hint = c.disabledReason; ui.picked = id; return; }
  sound.play('card.pick');
  ui.picked = id; ui.hint = '';
}
export function drop(): void { if (ui.picked) sound.play('card.drop'); ui.picked = null; ui.hoverTarget = null; ui.hint = ''; }

export function playPicked(targetId: string | null = null, option: string | null = null): void {
  const c = cardById(ui.picked); if (!c || !c.enabled || ui.flying) return;
  if (c.needsTarget && (!targetId || !c.targets[targetId]?.legal)) { sound.play('ui.deny'); return; }
  sound.play('card.play');
  const id = c.id;
  // the card leaves the hand: it crosses to your character's hand on the stage and burns up there, and only then does the stage move
  const el = document.querySelector('.lift .lcard') as HTMLElement | null;
  const speed = Math.max(0.5, ui.settings.speed);
  let delay = 0;
  if (el && stage.visible(HERO)) {
    const r = el.getBoundingClientRect(); const to = stage.screenPoint(HERO, 'hand');
    const ms = 230 / speed; delay = ms * 0.82;
    const fly = { id: ui.id(), art: c.art === 'opportunity' ? 'booming' : c.art, bar: c.cost === 'action' ? 'var(--red)' : c.cost === 'bonus' ? 'var(--brass)' : c.cost === 'reaction' ? 'var(--teal)' : 'var(--cream)', x: r.left, y: r.top, w: r.width, h: r.height, dx: to.x - (r.left + r.width / 2), dy: to.y - (r.top + r.height / 2), ms };
    ui.flies = [...ui.flies, fly];
    setTimeout(() => { ui.flies = ui.flies.filter((f) => f.id !== fly.id); }, ms + 40);
    setTimeout(() => { void stage.mark(1, stage.point(HERO, 'hand'), 190, 300, '#fff6e6', '#e2c184', { add: true, rot: Math.random() * 6.28 }); stage.punch(0.012, 260); }, delay);
  }
  ui.picked = null; ui.hoverTarget = null; ui.hint = '';
  ui.flying = true;
  setTimeout(() => { ui.flying = false; void referee.playCard(id, targetId, option); }, delay);
}
export function endTurn(): void { if (ui.view?.phase !== 'player') return; drop(); sound.play('turn.end'); void referee.endTurn(); }
export function undo(): void { if (!ui.view?.canUndo) return; drop(); void referee.undo(); }
export function rollCheck(kind: 'skill' | 'ability' | 'save', key: string): void { sound.play('ui.tick'); void referee.rollCheck(kind, key); }
export function say(text: string): void { if (!text.trim()) return; sound.play('card.play'); void referee.sayWhatYouDo(text); }
export function restart(): void { ui.picked = null; ui.panel = null; ui.sheetOpen = false; ui.popups = []; ui.titles = []; ui.readout = null; stage.clearTraces(); stage.dice.clear(0); for (const id of [...stage.figs.keys()]) stage.restore(id); ui.started = false; referee.restart(); }
/** painted poses are an optional extra: the rule is one picture per figure, posed in code */
export function setPoses(on: boolean): void { ui.settings.poses = on; stage.setOnePicture(!on); }
export function setArt(mode: 'painted' | 'ink'): void { ui.settings.art = mode; stage.setArtMode(mode); }
