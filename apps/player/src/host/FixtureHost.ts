// A recorded game with the same door as the real one. It holds one whole fight, recorded from real rules output and
// written in the contract's shapes, so the screen can be built and tested before the real host exists.
// It contains no rules. It answers the recorded move with the recorded result, and tells you plainly if you try another.
import type { CommandResult, Frame, GameView, HostMessage, PlaceSummary, PlayerCommand, SessionHost } from '@table/stage';

interface Step { command: PlayerCommand; frames: Frame[]; view: GameView }
interface Recording { v: 1; about: string; seed: number; view0: unknown; steps: unknown; pool: unknown[] }
const FILES: Record<string, URL> = { fight: new URL('../fixtures/fight.json', import.meta.url), long: new URL('../fixtures/fight-long.json', import.meta.url) };

/** the recording writes every large repeated piece once, in `pool`, and points at it with {"$": n} */
function unpack(v: unknown, pool: unknown[], done: Map<number, unknown>): unknown {
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => unpack(x, pool, done));
  const o = v as Record<string, unknown>; const keys = Object.keys(o);
  if (keys.length === 1 && keys[0] === '$') { const n = o.$ as number; if (!done.has(n)) done.set(n, unpack(pool[n], pool, done)); return done.get(n); }
  return Object.fromEntries(keys.map((k) => [k, unpack(o[k], pool, done)]));
}

export class FixtureHost implements SessionHost {
  assetBase = './';
  private steps: Step[]; private view: GameView; private i = 0; private subs = new Set<(m: HostMessage) => void>();
  private constructor(view0: GameView, steps: Step[]) { this.view = view0; this.steps = steps; }
  static async open(which: string): Promise<FixtureHost> {
    const doc = (await (await fetch(FILES[which] ?? FILES.fight)).json()) as Recording; const done = new Map<number, unknown>();
    return new FixtureHost(unpack(doc.view0, doc.pool, done) as GameView, unpack(doc.steps, doc.pool, done) as Step[]);
  }
  /** what the recording does next, or null when it is over */
  next(): PlayerCommand | null { return this.steps[this.i]?.command ?? null; }
  /** the same, in words */
  nextInWords(): string {
    const c = this.next(); if (!c) return 'nothing: the recording is over';
    const card = (id: string) => this.view.cards.find((x) => x.id === id)?.name ?? id; const who = (id?: string) => (id ? this.view.figures[id]?.short ?? id : '');
    switch (c.t) {
      case 'play_card': return `${card(c.cardId)}${c.option ? ` (${c.option})` : ''}${c.targetId ? ` on ${who(c.targetId)}` : ''}`;
      case 'end_turn': return 'end the turn';
      case 'undo': return 'take the last thing back';
      case 'say_action': return 'say what you do (anything)';
      case 'respond_reaction': return c.optionId === 'pass' ? 'let it land' : this.view.reaction?.options.find((o) => o.id === c.optionId)?.name ?? c.optionId;
      case 'respond_choice': return this.view.choice?.options.find((o) => o.id === c.optionId)?.label ?? c.optionId;
      case 'respond_roll': return 'roll';
      default: return c.t;
    }
  }
  private same(a: PlayerCommand, b: PlayerCommand): boolean {
    if (a.t !== b.t) return false;
    if (a.t === 'say_action') return true;
    if (a.t === 'play_card' && b.t === 'play_card') return a.cardId === b.cardId && (a.targetId ?? '') === (b.targetId ?? '') && (a.option ?? '') === (b.option ?? '');
    if ((a.t === 'respond_reaction' && b.t === 'respond_reaction') || (a.t === 'respond_choice' && b.t === 'respond_choice')) return a.promptId === b.promptId && a.optionId === b.optionId;
    return true;
  }
  /** why the recording would refuse this, or null if it is the recorded move */
  refuses(c: PlayerCommand): string | null { const step = this.steps[this.i]; return !step ? 'This recorded fight is over.' : this.same(step.command, c) ? null : `This is a recording. Its next move is: ${this.nextInWords()}.`; }
  async state(): Promise<GameView> { return this.view; }
  async places(): Promise<PlaceSummary[]> {
    const ids = ((await (await fetch(`${this.assetBase}places/index.json`)).json()) as { places: string[] }).places;
    return Promise.all(ids.map(async (id) => { const d = await (await fetch(`${this.assetBase}places/${id}/place.json`)).json(); return { id, title: d.title, line: d.line, stands: Object.keys(d.stands ?? {}), vibes: d.vibes ?? [] }; }));
  }
  async command(c: PlayerCommand): Promise<CommandResult> {
    const no = this.refuses(c); if (no) return { ok: false, error: no };
    const step = this.steps[this.i++]; this.view = step.view;
    setTimeout(() => { for (const s of this.subs) s({ type: 'frames', frames: step.frames, view: step.view }); }, 40);
    return { ok: true, seq: step.view.seq };
  }
  subscribe(on: (m: HostMessage) => void): () => void { this.subs.add(on); return () => { this.subs.delete(on); }; }
}
