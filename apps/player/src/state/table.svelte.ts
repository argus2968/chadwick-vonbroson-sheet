// What the screen is showing right now. The game lives in the host; this only holds the picture of it,
// and the lettering the stage's director asks for.
import type { GameView, Lettering, Pop, Readout } from '@table/stage';

export interface PopOn extends Pop { id: number }
export interface Banner { id: number; text: string; kind: 'round' | 'turn' | 'crit' | 'victory' }

export class Table implements Lettering {
  view = $state.raw<GameView | null>(null);
  /** the card you are holding */
  picked = $state<string | null>(null);
  /** the creature card under your pointer */
  hover = $state<string | null>(null);
  /** a card of yours is crossing the place right now */
  flying = $state(false);
  hint = $state('');
  pops = $state.raw<PopOn[]>([]);
  read = $state.raw<Readout | null>(null);
  banner = $state.raw<Banner | null>(null);
  /** counts the blows you have taken, so the sheet can shake once for each */
  struck = $state(0);
  private n = 1; private hintT: ReturnType<typeof setTimeout> | null = null;

  say(text: string, kind: Banner['kind'], ms: number): void { const id = this.n++; this.banner = { id, text, kind }; setTimeout(() => { if (this.banner?.id === id) this.banner = null; }, ms); }
  pop(p: Pop, ms = 1500): void { const id = this.n++; this.pops = [...this.pops, { ...p, id }]; setTimeout(() => { this.pops = this.pops.filter((x) => x.id !== id); }, ms); }
  readout(r: Readout | null): void { this.read = r; }
  hit(): void { this.struck++; }
  /** one line of plain words, for a few seconds */
  tell(text: string, ms = 4200): void { this.hint = text; if (this.hintT) clearTimeout(this.hintT); if (text && ms) this.hintT = setTimeout(() => { this.hint = ''; }, ms); }
}
