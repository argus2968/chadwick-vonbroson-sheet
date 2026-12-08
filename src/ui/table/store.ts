/**
 * The table's own screen state: which card is on the stage, what the stage is asking, which thing
 * has its slip open, multi-foe encounter state (with per-foe AC/state/rider isolation), and
 * optional AI-DM turn narration note. Character data lives only in the sheet store.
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

/** A follow-up rider left on a specific target after a hit (e.g. Booming Blade movement). */
export interface PendingRider {
  attackId: string;
  riderId: string;
  label: string;
  dice: string;
}

/** A tracked combatant on the right-flank Encounter Roster with isolated AC, maxHp, initiative, states, rider & damage. */
export interface EncounterFoe {
  id: string;
  name: string;
  damageDealt: number;
  maxHp: number | null;
  initiative: number | null;
  defeated: boolean;
  ac: number | null;
  hitAt: number | null;
  missAt: number | null;
  targetStates: string[];
  rider: PendingRider | null;
}

export interface TargetSnapshot {
  ac: number | null;
  hitAt: number | null;
  missAt: number | null;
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
  /** A follow-up left on the active target after a hit (Booming Blade's movement). Mirrors active foe's rider. */
  rider: PendingRider | null;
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
  /** Optional 1-line flavor/narration note shared between TurnChronicle and End Turn [N]. */
  turnFlavor: string;
  /** Tracked foes in the current encounter (starts with 1 default target for zero friction). */
  foes: EncounterFoe[];
  activeFoeId: string;
  /** Board-wide hover reactivity: hovered card's action lane & concentration flag. */
  hoverLane: 'action' | 'bonus' | 'reaction' | null;
  hoverConc: boolean;
  /** True while hovering a posture or target state that grants Advantage or Sneak Attack. */
  hoverIgnite: boolean;
  /** Live hover provenance readout displayed cleanly in the Hero Cockpit. */
  prov: { title: string; detail: string } | null;
  /** Brief impact choreographer trigger (crit shake, hit slash, shield ward ripple, arcane ring). */
  impactBeat: { n: number; kind: 'crit' | 'hit' | 'deflect' | 'spell' } | null;

  setCloakWhy(why: CloakWhy): void;
  setActiveOutfit(itemId: string, index: number): void;
  setTurnFlavor(text: string): void;
  setHoverMeta(lane: 'action' | 'bonus' | 'reaction' | null, conc: boolean): void;
  setHoverIgnite(on: boolean): void;
  setProv(prov: { title: string; detail: string } | null): void;
  triggerImpact(kind: 'crit' | 'hit' | 'deflect' | 'spell'): void;
  nextRound(): void;
  resetRound(): void;
  addFoe(name?: string): EncounterFoe;
  selectFoe(id: string): EncounterFoe | null;
  syncActiveFoe(patch: Partial<Pick<EncounterFoe, 'ac' | 'hitAt' | 'missAt' | 'targetStates' | 'rider'>>): void;
  renameFoe(id: string, name: string): void;
  setFoeStats(id: string, patch: Partial<Pick<EncounterFoe, 'maxHp' | 'initiative'>>): void;
  sortFoesByInitiative(): void;
  damageFoe(amount: number, foeId?: string): void;
  toggleFoeDefeated(id: string): void;
  removeFoe(id: string): EncounterFoe;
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
  setRider(rider: PendingRider | null): void;
  clearStage(): void;
}

let n = 0;
let foeSeq = 1;

function makeFoe(id: string, name: string): EncounterFoe {
  return {
    id,
    name,
    damageDealt: 0,
    maxHp: null,
    initiative: null,
    defeated: false,
    ac: null,
    hitAt: null,
    missAt: null,
    targetStates: [],
    rider: null,
  };
}

const INITIAL_FOE: EncounterFoe = makeFoe('foe-1', 'Primary Foe');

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
  turnFlavor: '',
  foes: [INITIAL_FOE],
  activeFoeId: INITIAL_FOE.id,
  hoverLane: null,
  hoverConc: false,
  hoverIgnite: false,
  prov: null,
  impactBeat: null,
  setCloakWhy: (cloakWhy) => set((s) => (JSON.stringify(s.cloakWhy) === JSON.stringify(cloakWhy) ? s : { cloakWhy })),
  setActiveOutfit: (itemId, index) => set((s) => ({ activeOutfits: { ...s.activeOutfits, [itemId]: index } })),
  setTurnFlavor: (turnFlavor) => set({ turnFlavor }),
  setHoverMeta: (hoverLane, hoverConc) =>
    set((s) => (s.hoverLane === hoverLane && s.hoverConc === hoverConc ? s : { hoverLane, hoverConc })),
  setHoverIgnite: (hoverIgnite) => set((s) => (s.hoverIgnite === hoverIgnite ? s : { hoverIgnite })),
  setProv: (prov) => set({ prov }),
  triggerImpact: (kind) => {
    const mine = ++n;
    set({ impactBeat: { n: mine, kind } });
    setTimeout(() => {
      if (get().impactBeat?.n === mine) set({ impactBeat: null });
    }, 640);
  },
  nextRound: () => set((s) => ({ round: s.round + 1 })),
  resetRound: () => set({ round: 1 }),
  addFoe: (name) => {
    foeSeq += 1;
    const id = `foe-${foeSeq}`;
    let created = makeFoe(id, name?.trim() || `Foe ${get().foes.length + 1}`);
    set((s) => {
      created = makeFoe(id, name?.trim() || `Foe ${s.foes.length + 1}`);
      return { foes: [...s.foes, created], activeFoeId: id, rider: null };
    });
    return created;
  },
  selectFoe: (id) => {
    const found = get().foes.find((f) => f.id === id) ?? null;
    if (!found) return null;
    set({ activeFoeId: id, rider: found.rider });
    return found;
  },
  syncActiveFoe: (patch) =>
    set((s) => {
      const idx = s.foes.findIndex((f) => f.id === s.activeFoeId);
      if (idx < 0) return s;
      const cur = s.foes[idx]!;
      const next: EncounterFoe = {
        ...cur,
        ...(patch.ac !== undefined ? { ac: patch.ac } : {}),
        ...(patch.hitAt !== undefined ? { hitAt: patch.hitAt } : {}),
        ...(patch.missAt !== undefined ? { missAt: patch.missAt } : {}),
        ...(patch.targetStates !== undefined ? { targetStates: [...patch.targetStates] } : {}),
        ...(patch.rider !== undefined ? { rider: patch.rider } : {}),
      };
      if (
        cur.ac === next.ac &&
        cur.hitAt === next.hitAt &&
        cur.missAt === next.missAt &&
        cur.rider === next.rider &&
        cur.targetStates.length === next.targetStates.length &&
        cur.targetStates.every((v, i) => v === next.targetStates[i])
      ) {
        return s;
      }
      const foes = [...s.foes];
      foes[idx] = next;
      return { foes };
    }),
  renameFoe: (id, name) =>
    set((s) => ({
      foes: s.foes.map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)),
    })),
  setFoeStats: (id, patch) =>
    set((s) => ({
      foes: s.foes.map((f) => {
        if (f.id !== id) return f;
        const maxHp = patch.maxHp !== undefined ? patch.maxHp : f.maxHp;
        const initiative = patch.initiative !== undefined ? patch.initiative : f.initiative;
        const defeated = maxHp !== null && maxHp > 0 && f.damageDealt >= maxHp ? true : f.defeated;
        return { ...f, maxHp, initiative, defeated };
      }),
    })),
  sortFoesByInitiative: () =>
    set((s) => ({
      foes: [...s.foes].sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999)),
    })),
  damageFoe: (amount, foeId) =>
    set((s) => {
      if (!Number.isFinite(amount) || amount <= 0) return s;
      const tid = foeId ?? s.activeFoeId;
      return {
        foes: s.foes.map((f) => {
          if (f.id !== tid) return f;
          const nextDmg = f.damageDealt + Math.round(amount);
          const autoKo = f.maxHp !== null && f.maxHp > 0 && nextDmg >= f.maxHp;
          return { ...f, damageDealt: nextDmg, ...(autoKo ? { defeated: true } : {}) };
        }),
      };
    }),
  toggleFoeDefeated: (id) =>
    set((s) => ({
      foes: s.foes.map((f) => (f.id === id ? { ...f, defeated: !f.defeated } : f)),
    })),
  removeFoe: (id) => {
    let active: EncounterFoe = makeFoe(INITIAL_FOE.id, INITIAL_FOE.name);
    set((s) => {
      if (s.foes.length <= 1) {
        active = makeFoe(INITIAL_FOE.id, INITIAL_FOE.name);
        return { foes: [active], activeFoeId: active.id, rider: null };
      }
      const next = s.foes.filter((f) => f.id !== id);
      const nextId = s.activeFoeId === id ? next[0]!.id : s.activeFoeId;
      active = next.find((f) => f.id === nextId) ?? next[0]!;
      return { foes: next, activeFoeId: active.id, rider: active.rider };
    });
    return active;
  },
  resetFoes: () => set({ foes: [makeFoe(INITIAL_FOE.id, INITIAL_FOE.name)], activeFoeId: INITIAL_FOE.id, rider: null, round: 1 }),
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
  setRider: (rider) =>
    set((s) => ({
      rider,
      foes: s.foes.map((f) => (f.id === s.activeFoeId ? { ...f, rider } : f)),
    })),
  clearStage: () => set({ played: null, ask: null, refused: null, say: null, landed: null, aftermath: null, rolling: false, bag: null }),
}));

/**
 * Snapshots the outgoing active foe's AC, hit/miss bounds, target states, and armed rider,
 * switches to `nextFoeId`, and restores that foe's isolated target state into the adapter.
 */
export function switchEncounterFoe(
  nextFoeId: string,
  act: { restoreTarget(target: TargetSnapshot, targetStates: string[]): void },
  live: { target: TargetSnapshot; targetStates: string[] },
): void {
  const st = useTable.getState();
  if (st.activeFoeId === nextFoeId) return;
  const incoming = st.foes.find((f) => f.id === nextFoeId);
  if (!incoming) return;
  st.syncActiveFoe({
    ac: live.target.ac,
    hitAt: live.target.hitAt,
    missAt: live.target.missAt,
    targetStates: [...live.targetStates],
    rider: st.rider,
  });
  useTable.getState().selectFoe(nextFoeId);
  act.restoreTarget(
    { ac: incoming.ac, hitAt: incoming.hitAt, missAt: incoming.missAt },
    incoming.targetStates,
  );
}

/** Snapshots the outgoing foe, creates a fresh clean foe, selects it, and resets live target state. */
export function addEncounterFoe(
  name: string | undefined,
  act: { restoreTarget(target: TargetSnapshot, targetStates: string[]): void },
  live: { target: TargetSnapshot; targetStates: string[] },
): EncounterFoe {
  const st = useTable.getState();
  st.syncActiveFoe({
    ac: live.target.ac,
    hitAt: live.target.hitAt,
    missAt: live.target.missAt,
    targetStates: [...live.targetStates],
    rider: st.rider,
  });
  const created = useTable.getState().addFoe(name);
  act.restoreTarget({ ac: null, hitAt: null, missAt: null }, []);
  return created;
}

/** Removes a foe; if it was the active foe, restores the fallback foe's isolated AC/states/rider. */
export function removeEncounterFoe(
  id: string,
  act: { restoreTarget(target: TargetSnapshot, targetStates: string[]): void },
): void {
  const wasActive = useTable.getState().activeFoeId === id;
  const nextActive = useTable.getState().removeFoe(id);
  if (wasActive) {
    act.restoreTarget(
      { ac: nextActive.ac, hitAt: nextActive.hitAt, missAt: nextActive.missAt },
      nextActive.targetStates,
    );
  }
}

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
