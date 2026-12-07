/**
 * Moments: things that happen in play and are not rolls, but are events all the same (a spell cast,
 * a teleport, a rest, a level gained, getting back up). The outcome disc answers them the way it
 * answers a roll: it takes the ink of what happened and prints its name. A moment stays on the disc
 * until the next roll lands or it is put away.
 *
 * Who publishes: the stage's own controls for actions that have no roll (a bonus action card, a
 * reaction that is not a spell), and the outcome stage for changes it reads from the character's
 * log (a spell cast, a rest, a level applied), whoever made them. Nothing here names a character.
 */
import { create } from 'zustand';
import type { Territory } from '../../theme/territory';

export interface Moment {
  id: number;
  /** A few words, printed large: the spell, the feature, "Long rest". */
  title: string;
  /** One line under it: what it did. */
  sub: string;
  territory: Territory | null;
  /** The roll that was on the strip when it happened (null: none). A newer roll takes the disc back. */
  rollSeq: number | null;
}

interface MomentState {
  moment: Moment | null;
  show(m: Omit<Moment, 'id'>): void;
  clear(): void;
}

let count = 0;
export const useMoment = create<MomentState>()((set) => ({
  moment: null,
  show: (m) => set({ moment: { ...m, id: ++count } }),
  clear: () => set({ moment: null }),
}));
