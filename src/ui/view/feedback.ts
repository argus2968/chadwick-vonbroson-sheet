/**
 * Play events and play state: what the feedback layers (the effects layer, the audio engine) react
 * to. Components and the adapter never play a sound or start an effect for a game reason directly;
 * they publish here, and the layers subscribe.
 *
 * - A play event is something that just happened, with 5e tags (damage types, spell school,
 *   delivery, condition id, pool id) so a layer can pick its motif by meaning, never by a
 *   character's names.
 * - The play state is what holds right now (Hidden, low hit points, concentrating, mounted, at 0
 *   hit points), for state-driven filters and music.
 *
 * The adapter (src/ui/view/adapter) emits events for every change to the Character, whoever made
 * it, by comparing the Character before and after; and for rolls, which it makes itself.
 * See docs/ADAPTER.md.
 */
import type { DamageType, Delivery, School } from './types';

export type PlayEventKind =
  /** A d20 roll of any kind was made (check, save, attack, initiative, death save). */
  | 'roll'
  /** Damage was rolled after an attack roll of the same attack: the attack hit. */
  | 'attack-hit'
  /** An attack roll came up a natural 20. */
  | 'critical-hit'
  /** An attack roll came up a natural 1 (an automatic miss). */
  | 'attack-miss'
  /** Damage dice were rolled (an attack's damage, a follow-up). */
  | 'damage-dealt'
  /** The character lost hit points or temporary hit points. */
  | 'damage-taken'
  /** The character regained hit points. */
  | 'healing'
  /** The character gained temporary hit points. */
  | 'temp-hp'
  | 'condition-gained'
  | 'condition-lost'
  /** One of his own states (Hidden, Mounted ...) started or ended. */
  | 'state-gained'
  | 'state-lost'
  /** A limited-use pool, a spell slot or a stored spell was spent. */
  | 'pool-spent'
  | 'pool-restored'
  | 'spell-cast'
  | 'item-used'
  | 'rest'
  | 'new-turn'
  | 'dropped-to-zero'
  | 'revived'
  | 'death-save'
  | 'undo'
  | 'redo';

export interface PlayEventTags {
  damageTypes?: DamageType[];
  school?: School;
  delivery?: Delivery;
  /** Condition id (5e condition names) or self-state id. */
  condition?: string;
  /** Pool id (a resource pool, a spell slot pool, or the spell-storing item's id). */
  pool?: string;
  rest?: 'short' | 'long' | 'dawn' | 'dusk';
  /** The d20 kind for 'roll': 'attack', 'save', 'check', 'skill', 'tool', 'initiative', 'death-save', 'mount'. */
  roll?: string;
  /** For 'roll': natural 20 / natural 1 / advantage / disadvantage / the Clockwork Amulet's flat 10. */
  natural?: 20 | 1;
  mode?: 'normal' | 'advantage' | 'disadvantage' | 'flat10';
  crit?: boolean;
  /** Death saves: the outcome of this save. */
  deathSave?: 'success' | 'failure' | 'two-failures' | 'revived';
}

export interface PlayEvent {
  kind: PlayEventKind;
  /** Milliseconds since the epoch. */
  at: number;
  tags: PlayEventTags;
  /** Hit points lost or regained, damage rolled, uses spent: the size of the event. */
  amount?: number;
  /** Id of the record it is about (attack row, item, feature, spell, pool), when there is one. */
  sourceId?: string;
  /** One plain line, e.g. the log line. */
  text?: string;
}

export interface PlayState {
  hidden: boolean;
  /** Hit points at or below a quarter of the maximum, and above 0. */
  lowHp: boolean;
  /** Current over effective maximum, 0 to 1. */
  hpFraction: number;
  concentrating: boolean;
  mounted: boolean;
  /** At 0 hit points (making death saves). */
  atZero: boolean;
  /** Active conditions (5e ids). */
  conditions: string[];
  /** Active states of his own (ids). */
  states: string[];
}

export const EMPTY_PLAY_STATE: PlayState = {
  hidden: false,
  lowHp: false,
  hpFraction: 1,
  concentrating: false,
  mounted: false,
  atZero: false,
  conditions: [],
  states: [],
};

type EventListener = (event: PlayEvent) => void;
type StateListener = (state: PlayState, previous: PlayState) => void;

const eventListeners = new Set<EventListener>();
const stateListeners = new Set<StateListener>();
let current: PlayState = EMPTY_PLAY_STATE;

/** Listens to play events. Returns the function that stops listening. */
export function onPlayEvent(listener: EventListener): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

/** Publishes one play event to every listener. A listener that throws does not stop the others. */
export function emitPlayEvent(event: PlayEvent): void {
  for (const l of [...eventListeners]) {
    try {
      l(event);
    } catch {
      /* a feedback layer must never break play */
    }
  }
}

/** The play state right now. */
export function getPlayState(): PlayState {
  return current;
}

/** Listens to changes of the play state. Returns the function that stops listening. */
export function onPlayState(listener: StateListener): () => void {
  stateListeners.add(listener);
  return () => stateListeners.delete(listener);
}

/** Publishes the play state; listeners hear only real changes. Called by the adapter. */
export function publishPlayState(next: PlayState): void {
  const prev = current;
  if (JSON.stringify(prev) === JSON.stringify(next)) return;
  current = next;
  for (const l of [...stateListeners]) {
    try {
      l(next, prev);
    } catch {
      /* a feedback layer must never break play */
    }
  }
}
