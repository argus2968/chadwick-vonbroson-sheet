// What the Svelte UI reads. The game view comes from the referee; the rest is
// screen state: what is picked up, what is open, what is floating over the stage.
import type { ChoicePrompt, GameView, ReactionPrompt, Tab } from '../game/types';

export interface Popup { id: number; anchor: string; x: number; y: number; text: string; sub: string; kind: 'damage' | 'heal' | 'miss' | 'word' | 'crit' | 'learn'; tone: string; big: boolean }
export interface TitleCard { id: number; text: string; sub: string; kind: 'place' | 'cut' | 'round' | 'turn' | 'crit' | 'victory' | 'defeat' | 'zone' }
export interface Readout { id: number; x: number; y: number; total: string; label: string; detail: string; versus: string; outcome: string; hero: boolean; who: string; small: boolean }

class UIState {
  view = $state.raw<GameView | null>(null);
  loadProgress = $state(0);
  loaded = $state(false);
  loadError = $state('');
  started = $state(false);
  picked = $state<string | null>(null);
  hoverTarget = $state<string | null>(null);
  hoverCard = $state<string | null>(null);
  /** cards in flight from the hand to the stage */
  flies = $state.raw<{ id: number; art: string; bar: string; x: number; y: number; w: number; h: number; dx: number; dy: number; ms: number }[]>([]);
  /** true for the moment between letting a card go and the stage taking over */
  flying = $state(false);
  /** a card being dragged out over the stage */
  drag = $state.raw<{ x: number; y: number; vx: number } | null>(null);
  tab = $state<Tab>('ready');
  sheetOpen = $state(false);
  sheetTab = $state<'sheet' | 'spells' | 'inventory' | 'features' | 'journal'>('sheet');
  panel = $state<'log' | 'party' | 'menu' | null>(null);
  popups = $state<Popup[]>([]);
  titles = $state<TitleCard[]>([]);
  readout = $state<Readout | null>(null);
  reaction = $state.raw<ReactionPrompt | null>(null);
  reactionEnds = $state(0);
  reactionTotal = $state(1);
  choice = $state.raw<ChoicePrompt | null>(null);
  bannersShown = $state(0);
  intro = $state(true);
  scrapHit = $state<{ id: string; n: number } | null>(null);
  matchLine = $state('');
  showMatch = $state(false);
  saying = $state(false);
  hint = $state('');
  settings = $state({ master: 0.8, sfx: 0.9, music: 0.5, amb: 0.6, drama: 1, speed: 1, art: 'painted' as 'painted' | 'ink', poses: false, muted: false });
  tableTop = $state(726);
  private nid = 1;
  private reactionResolve: ((id: string) => void) | null = null;
  private choiceResolve: ((id: string) => void) | null = null;
  private reactionTimer: ReturnType<typeof setTimeout> | null = null;
  anchors: Record<string, { x: number; y: number }> = {};

  id(): number { return this.nid++; }

  popup(p: Omit<Popup, 'id'>, ms = 1500): void {
    const id = this.id();
    this.popups = [...this.popups, { ...p, id }];
    setTimeout(() => { this.popups = this.popups.filter((x) => x.id !== id); }, ms);
  }
  title(t: Omit<TitleCard, 'id'>, ms = 1700): void {
    const id = this.id();
    this.titles = [...this.titles, { ...t, id }];
    setTimeout(() => { this.titles = this.titles.filter((x) => x.id !== id); }, ms);
  }

  askReaction(p: ReactionPrompt): Promise<string> {
    return new Promise((resolve) => {
      this.reaction = p; this.reactionTotal = p.timerMs; this.reactionEnds = performance.now() + p.timerMs;
      this.reactionResolve = resolve;
      this.reactionTimer = setTimeout(() => this.answerReaction('pass'), p.timerMs);
    });
  }
  answerReaction(id: string): void {
    if (!this.reactionResolve) return;
    if (this.reactionTimer) clearTimeout(this.reactionTimer);
    const r = this.reactionResolve; this.reactionResolve = null; this.reaction = null;
    r(id);
  }
  askChoice(p: ChoicePrompt): Promise<string> {
    return new Promise((resolve) => { this.choice = p; this.choiceResolve = resolve; });
  }
  answerChoice(id: string): void {
    if (!this.choiceResolve) return;
    const r = this.choiceResolve; this.choiceResolve = null; this.choice = null;
    r(id);
  }
}

export const ui = new UIState();
