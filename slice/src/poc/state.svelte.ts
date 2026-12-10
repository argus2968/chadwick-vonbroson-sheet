// What the dashboard is showing right now. The rules live in the engine; this only holds the picture.
import type { GameView, ReactionPrompt, ChoicePrompt } from '../game/types';
import type { El } from './elements';

export interface Pop { id: number; target: string; text: string; sub: string; tone: string; kind: 'dmg' | 'word' | 'miss' | 'heal' | 'crit' }
export interface Mark { id: number; target: string; el: El; x: number; y: number; rot: number; seq: number; size: number }
export interface Readout { id: number; label: string; total: string; detail: string; outcome: string; bad: boolean; crit: boolean }
export interface Dying { id: number; el: El; hue: number; name: string; big: string; small: string; note: string; cost: string; x: number; y: number; w: number; h: number; dx: number; dy: number }
export interface Line { id: number; who: string; text: string; tone: string }

class Dash {
  view = $state.raw<GameView | null>(null);
  loaded = $state(false); started = $state(false); loadError = $state('');
  picked = $state<string | null>(null);
  hoverTarget = $state<string | null>(null);
  flying = $state(false);
  pops = $state.raw<Pop[]>([]);
  marks = $state.raw<Mark[]>([]);
  readout = $state.raw<Readout | null>(null);
  dying = $state.raw<Dying[]>([]);
  acting = $state<string | null>(null);
  struck = $state.raw<Record<string, number>>({});
  dodged = $state.raw<Record<string, number>>({});
  chip = $state.raw<Record<string, { text: string; n: number; bad: boolean }>>({});
  banner = $state.raw<{ id: number; text: string; sub: string; kind: string } | null>(null);
  shake = $state(0);
  reaction = $state.raw<ReactionPrompt | null>(null);
  reactionEnds = $state(0); reactionTotal = $state(1);
  choice = $state.raw<ChoicePrompt | null>(null);
  hint = $state('');
  private nid = 1;
  private rRes: ((id: string) => void) | null = null;
  private cRes: ((id: string) => void) | null = null;
  private rTimer: ReturnType<typeof setTimeout> | null = null;

  id(): number { return this.nid++; }
  pop(p: Omit<Pop, 'id'>, ms = 1500): void { const id = this.id(); this.pops = [...this.pops, { ...p, id }]; setTimeout(() => { this.pops = this.pops.filter((x) => x.id !== id); }, ms); }
  mark(m: Omit<Mark, 'id'>): void { this.marks = [...this.marks.slice(-40), { ...m, id: this.id() }]; }
  hit(id: string): void { this.struck = { ...this.struck, [id]: this.id() }; }
  dodge(id: string): void { this.dodged = { ...this.dodged, [id]: this.id() }; }
  say(text: string, sub = '', kind = 'turn', ms = 1300): void { const id = this.id(); this.banner = { id, text, sub, kind }; setTimeout(() => { if (this.banner?.id === id) this.banner = null; }, ms); }
  askReaction(p: ReactionPrompt): Promise<string> {
    return new Promise((resolve) => {
      this.reaction = p; this.reactionTotal = p.timerMs; this.reactionEnds = performance.now() + p.timerMs; this.rRes = resolve;
      this.rTimer = setTimeout(() => this.answerReaction('pass'), p.timerMs);
    });
  }
  answerReaction(id: string): void { if (!this.rRes) return; if (this.rTimer) clearTimeout(this.rTimer); const r = this.rRes; this.rRes = null; this.reaction = null; r(id); }
  askChoice(p: ChoicePrompt): Promise<string> { return new Promise((resolve) => { this.choice = p; this.cRes = resolve; }); }
  answerChoice(id: string): void { if (!this.cRes) return; const r = this.cRes; this.cRes = null; this.choice = null; r(id); }
}
export const dash = new Dash();
