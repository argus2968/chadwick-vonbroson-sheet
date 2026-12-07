/**
 * The table's own screen state: which card is on the stage, what the stage is asking, which thing
 * has its slip open. None of it is character data; everything that changes the character goes
 * through the adapter (src/ui/view/adapter).
 */
import { create } from 'zustand';

/** A question the stage is asking before a card can resolve, or an event it is showing. */
export type Ask =
  /** Which of the card's options (Cunning Action: Dash, Disengage or Hide). */
  | { kind: 'option'; cardId: string }
  /** Which source pays for it (a slot, or the spell stored in the ring). */
  | { kind: 'source'; cardId: string }
  /** A save attack was played: did the target fail its save? */
  | { kind: 'save'; cardId: string; attackId: string }
  /** An attack against him: the roll and the damage the DM gave. */
  | { kind: 'incoming' };

/** A thing on the table whose slip is open: what it is doing, what he can do with it, what would change. */
export interface SlipTarget {
  kind: 'gear' | 'pool' | 'token' | 'state' | 'effect' | 'target' | 'concentration' | 'move';
  id: string;
  /** Where the thing is on the page, so the slip stands beside it. */
  rect: { x: number; y: number; w: number; h: number };
}

interface TableState {
  /** The card that was played last and is on the stage (its id, and the roll it made, if it made one). */
  played: { cardId: string; n: number } | null;
  /** The card under the pointer or the keyboard. */
  lifted: string | null;
  ask: Ask | null;
  slip: SlipTarget | null;
  /** A card that could not be played was pressed: the stage says why once, and a second press plays it. */
  refused: { cardId: string; n: number; text: string } | null;
  /** What the DM rolled against him. */
  incoming: { roll: string; damage: string };
  /** One line the stage says about a thing that was pressed while nothing could use it. */
  say: { n: number; title: string; text: string } | null;
  /** A follow-up left on the target after a hit (Booming Blade's movement), by attack id. */
  rider: { attackId: string; riderId: string } | null;

  play(cardId: string): void;
  lift(cardId: string | null): void;
  setAsk(ask: Ask | null): void;
  openSlip(slip: SlipTarget | null): void;
  refuse(cardId: string, text: string): void;
  clearRefused(): void;
  setIncoming(next: Partial<{ roll: string; damage: string }>): void;
  tell(title: string, text: string): void;
  setRider(rider: TableState['rider']): void;
  clearStage(): void;
}

let n = 0;
export const useTable = create<TableState>()((set) => ({
  played: null,
  lifted: null,
  ask: null,
  slip: null,
  refused: null,
  incoming: { roll: '', damage: '' },
  say: null,
  rider: null,
  play: (cardId) => set({ played: { cardId, n: ++n }, refused: null, say: null }),
  lift: (lifted) => set((s) => (s.lifted === lifted ? s : { lifted })),
  setAsk: (ask) => set({ ask, ...(ask ? { say: null, refused: null } : {}) }),
  openSlip: (slip) => set({ slip }),
  refuse: (cardId, text) => set({ refused: { cardId, n: ++n, text }, say: null }),
  clearRefused: () => set({ refused: null }),
  setIncoming: (next) => set((s) => ({ incoming: { ...s.incoming, ...next } })),
  tell: (title, text) => set({ say: { n: ++n, title, text }, refused: null }),
  setRider: (rider) => set({ rider }),
  clearStage: () => set({ played: null, ask: null, refused: null, say: null }),
}));

/** The rectangle of an element in page terms, for a slip to stand beside. */
export function rectOf(el: Element): SlipTarget['rect'] {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** A thing was pressed: its slip opens beside it; a second press on the same thing closes it. */
export function pressThing(kind: SlipTarget['kind'], id: string, el: Element): void {
  const { slip, openSlip } = useTable.getState();
  if (slip && slip.kind === kind && slip.id === id) openSlip(null);
  else openSlip({ kind, id, rect: rectOf(el) });
}
