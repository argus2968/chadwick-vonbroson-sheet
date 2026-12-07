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
  | { kind: 'incoming' }
  /** A card that cannot be played now was pressed: why, the one press that would make it playable, and the override. */
  | { kind: 'blocked'; cardId: string };

/** A card that rolled nothing has landed on the stage: what it did, what it cost. It stays until the next card. */
export interface Landed {
  n: number;
  cardId: string;
  title: string;
  /** The stamp on it: "Cast", "Used", "In effect". */
  stamp: string;
  lines: { text: string; tone?: 'good' | 'bad' | 'plain' }[];
  /** The roll that was on the stage when it landed: a newer roll takes the stage back. */
  rollSeq: number | null;
}

/** How an exchange on the stage ended, stamped for a beat and then left as a line: "MISS: 23 against AC 26". */
export interface Aftermath {
  n: number;
  stamp: string;
  text: string;
  tone: 'good' | 'bad' | 'plain';
  /** What the DM rolled and dealt, kept printed on the stage under the stamp. */
  roll?: number | null;
  damage?: number | null;
}

/** A thing on the table whose slip is open: what it is doing, what he can do with it, what would change. */
export interface SlipTarget {
  /** 'slot': an empty hand (id: 'main-hand' or 'off-hand'): what can go in it. */
  kind: 'gear' | 'slot' | 'pool' | 'token' | 'state' | 'effect' | 'target' | 'concentration' | 'move' | 'hp' | 'ac';
  id: string;
  /** Where the thing is on the page, so the slip stands beside it. */
  rect: { x: number; y: number; w: number; h: number };
}

/**
 * Why the displacement is off: he switched it off; he took damage; a condition is holding it off;
 * or a condition switched it off and has since ended (the engine keeps it off until his next turn).
 */
export type CloakWhy = { by: 'hand' } | { by: 'damage' } | { by: 'condition'; name: string; ended: boolean } | null;

/** A tracked combatant on the right-flank Encounter Roster (supports single-target default + multi-foe battles). */
export interface EncounterFoe {
  id: string;
  name: string;
  damageDealt: number;
  defeated: boolean;
}

interface TableState {
  /** The card that was played last and is on the stage (its id, and the roll it made, if it made one). */
  played: { cardId: string; n: number; seq: number } | null;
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
  /** A follow-up left on the target after a hit (Booming Blade's movement), by attack id. It stays through the other side's turn. */
  rider: { attackId: string; riderId: string; label: string; dice: string } | null;
  /** A performed roll whose dice have not all landed and summed: nothing that states its total shows yet. */
  rolling: boolean;
  landed: Landed | null;
  aftermath: Aftermath | null;
  /** He switched the cloak's displacement off himself (the engine keeps one switch for hand and damage). */
  cloakByHand: boolean;
  /** The container whose contents are spread on the table (the bag pile was pressed). */
  bag: string | null;
  /** Why the cloak's displacement is off, as far as the table saw it happen. */
  cloakWhy: CloakWhy;
  /** What only the fiction knows and he has answered for this target (the id of the fact): it is not asked again. */
  answered: string[];
  /** He rolled to hide and the DM has not said yet whether it worked: the Stealth total that is waiting. */
  hide: { total: number } | null;
  /** The banner that crosses the table when the turn changes hands. */
  banner: { n: number; text: string; phase: 'mine' | 'theirs' } | null;
  /** What just struck the target: stamped on its plate for a brief beat. */
  struck: { n: number; kind: 'hit' | 'miss' | 'crit' | 'damage'; text: string; foeId?: string } | null;
  /** Selected look/form index per multi-outfit garment item id (persisted across scene switches). */
  activeOutfits: Record<string, number>;
  /** Current combat round counter (increments on New Turn, resets on Rest or Reset Encounter). */
  round: number;
  /** Tracked foes in the current encounter (starts with 1 default target for zero friction). */
  foes: EncounterFoe[];
  activeFoeId: string;

  setCloakWhy(why: CloakWhy): void;
  setActiveOutfit(itemId: string, index: number): void;
  nextRound(): void;
  resetRound(): void;
  addFoe(name?: string): void;
  selectFoe(id: string): void;
  renameFoe(id: string, name: string): void;
  damageFoe(amount: number, foeId?: string): void;
  toggleFoeDefeated(id: string): void;
  removeFoe(id: string): void;
  resetFoes(): void;
  answer(id: string): void;
  forgetAnswers(): void;
  setHide(hide: TableState['hide']): void;
  showBanner(text: string, phase: 'mine' | 'theirs'): void;
  strike(kind: 'hit' | 'miss' | 'crit' | 'damage', text: string, foeId?: string): void;
  setRolling(rolling: boolean): void;
  land(landed: Omit<Landed, 'n'>): void;
  end(aftermath: Omit<Aftermath, 'n'> | null): void;
  setCloakByHand(on: boolean): void;
  openBag(id: string | null): void;
  /** `seq`: the number of the roll on the stage when the card was played (the roll it makes is the next one). */
  play(cardId: string, seq?: number): void;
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
let foeSeq = 1;
const INITIAL_FOE: EncounterFoe = { id: 'foe-1', name: 'Primary Foe', damageDealt: 0, defeated: false };

export const useTable = create<TableState>()((set, get) => ({
  played: null,
  lifted: null,
  ask: null,
  slip: null,
  refused: null,
  incoming: { roll: '', damage: '' },
  say: null,
  rider: null,
  rolling: false,
  landed: null,
  aftermath: null,
  cloakByHand: false,
  bag: null,
  cloakWhy: null,
  answered: [],
  hide: null,
  banner: null,
  struck: null,
  activeOutfits: {},
  round: 1,
  foes: [INITIAL_FOE],
  activeFoeId: INITIAL_FOE.id,
  setCloakWhy: (cloakWhy) => set((s) => (JSON.stringify(s.cloakWhy) === JSON.stringify(cloakWhy) ? s : { cloakWhy })),
  setActiveOutfit: (itemId, index) => set((s) => ({ activeOutfits: { ...s.activeOutfits, [itemId]: index } })),
  nextRound: () => set((s) => ({ round: s.round + 1 })),
  resetRound: () => set({ round: 1 }),
  addFoe: (name) =>
    set((s) => {
      foeSeq += 1;
      const id = `foe-${foeSeq}`;
      const foe: EncounterFoe = { id, name: name?.trim() || `Foe ${s.foes.length + 1}`, damageDealt: 0, defeated: false };
      return { foes: [...s.foes, foe], activeFoeId: id };
    }),
  selectFoe: (id) => set((s) => (s.foes.some((f) => f.id === id) ? { activeFoeId: id } : s)),
  renameFoe: (id, name) =>
    set((s) => ({
      foes: s.foes.map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)),
    })),
  damageFoe: (amount, foeId) =>
    set((s) => {
      if (!Number.isFinite(amount) || amount <= 0) return s;
      const tid = foeId ?? s.activeFoeId;
      return {
        foes: s.foes.map((f) => (f.id === tid ? { ...f, damageDealt: f.damageDealt + Math.round(amount) } : f)),
      };
    }),
  toggleFoeDefeated: (id) =>
    set((s) => ({
      foes: s.foes.map((f) => (f.id === id ? { ...f, defeated: !f.defeated } : f)),
    })),
  removeFoe: (id) =>
    set((s) => {
      if (s.foes.length <= 1) return { foes: [{ ...INITIAL_FOE, damageDealt: 0, defeated: false }], activeFoeId: INITIAL_FOE.id };
      const next = s.foes.filter((f) => f.id !== id);
      return { foes: next, activeFoeId: s.activeFoeId === id ? next[0]!.id : s.activeFoeId };
    }),
  resetFoes: () => set({ foes: [{ ...INITIAL_FOE, damageDealt: 0, defeated: false }], activeFoeId: INITIAL_FOE.id, round: 1 }),
  answer: (id) => set((s) => (s.answered.includes(id) ? s : { answered: [...s.answered, id] })),
  forgetAnswers: () => set({ answered: [], hide: null }),
  setHide: (hide) => set({ hide }),
  showBanner: (text, phase) => set({ banner: { n: ++n, text, phase } }),
  strike: (kind, text, foeId) => {
    const mine = ++n;
    const tid = foeId ?? get().activeFoeId;
    set({ struck: { n: mine, kind, text, foeId: tid } });
    // Brief kinetic comic hit burst, then clears cleanly so target plate stays crisp
    setTimeout(() => {
      if (get().struck?.n === mine) set({ struck: null });
    }, 1800);
  },
  setRolling: (rolling) => set((s) => (s.rolling === rolling ? s : { rolling })),
  land: (landed) => set({ landed: { ...landed, n: ++n }, aftermath: null }),
  end: (aftermath) => set({ aftermath: aftermath ? { ...aftermath, n: ++n } : null }),
  setCloakByHand: (cloakByHand) => set((s) => (s.cloakByHand === cloakByHand ? s : { cloakByHand })),
  openBag: (bag) => set({ bag }),
  play: (cardId, seq = 0) => set({ played: { cardId, n: ++n, seq }, refused: null, say: null, landed: null, aftermath: null }),
  lift: (lifted) => set((s) => (s.lifted === lifted ? s : { lifted })),
  setAsk: (ask) => set({ ask, ...(ask ? { say: null, refused: null, aftermath: null, ...(ask.kind === 'incoming' ? { struck: null } : {}) } : {}) }),
  openSlip: (slip) => set({ slip }),
  refuse: (cardId, text) => set({ refused: { cardId, n: ++n, text }, say: null }),
  clearRefused: () => set({ refused: null }),
  setIncoming: (next) => set((s) => ({ incoming: { ...s.incoming, ...next } })),
  tell: (title, text) => set({ say: { n: ++n, title, text }, refused: null }),
  setRider: (rider) => set({ rider }),
  clearStage: () => set({ played: null, ask: null, refused: null, say: null, landed: null, aftermath: null, rolling: false, bag: null }),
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
