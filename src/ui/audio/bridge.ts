/**
 * Connects the audio library to the play feedback bus (src/ui/view/feedback.ts) and to the editing
 * kit's events (src/ui/edit/events.ts), so sound follows play rather than component clicks.
 *
 * - Events: every play event kind maps to a list of cues by meaning (5e tags, outcome), never by a
 *   character's names. Kinds whose effect sequence already plays its own cues (critical hit, hit,
 *   miss, damage taken, drop to 0, rest, conditions, a rolled heal: see SOUND in
 *   src/ui/fx/FxLayer.tsx; and the hit point split-flap) map to nothing here, so nothing sounds
 *   twice while those effect calls stay where they are.
 * - State: the play state sets the master bus's low-pass (Hidden muffles, at 0 hit points muffles
 *   more, low hit points a little).
 *
 * This is the seam the full audio engine (buses, music stems, sample packs) replaces: it keeps the
 * same two inputs.
 */
import { onEditEvent, type EditEvent } from '../edit/events';
import { getPlayState, onPlayEvent, onPlayState, type PlayEvent, type PlayEventKind, type PlayState } from '../view/feedback';
import { playCue, setMasterCutoff, type Cue } from './synth';

type Hit = readonly [Cue, number, number?];

/** Cues per play event kind. An empty list: the effect sequence for it already sounds. */
const EVENT_CUES: Record<PlayEventKind, (e: PlayEvent) => readonly Hit[]> = {
  roll: () => [],
  'attack-hit': () => [],
  'critical-hit': () => [],
  'attack-miss': () => [],
  'damage-dealt': () => [],
  'damage-taken': () => [],
  'dropped-to-zero': () => [],
  rest: () => [],
  'condition-gained': () => [],
  'condition-lost': () => [],
  'state-gained': () => [],
  'state-lost': () => [],
  // the hit point numeral's split-flap plays a flap on every change, and a rolled heal fires the
  // heal sequence, so healing adds only the weight of coming back from 0
  healing: () => [],
  'temp-hp': () => [['flap', 0, 0.5]],
  revived: () => [['thud', 0, 0.5]],
  'pool-spent': () => [['clack', 0, 0.45]],
  'pool-restored': () => [['flap', 0, 0.4]],
  'spell-cast': () => [['tear', 0, 0.35], ['flap', 160, 0.5]],
  'item-used': () => [['clack', 0, 0.5]],
  'new-turn': () => [['flap', 0, 0.55]],
  'death-save': (e) => (e.tags.deathSave === 'success' ? [['flap', 0, 0.6]] : [['thud', 0, e.tags.deathSave === 'two-failures' ? 1 : 0.7]]),
  undo: () => [['click', 0, 0.5]],
  redo: () => [['click', 0, 0.5]],
};

const EDIT_CUES: Partial<Record<EditEvent['kind'], readonly Hit[]>> = {
  step: [['click', 0, 0.35]],
  commit: [['clack', 0, 0.45]],
  add: [['clack', 0, 0.5]],
  delete: [['tear', 0, 0.4]],
  undo: [['click', 0, 0.5]],
  invalid: [['thud', 0, 0.45]],
};

const play = (hits: readonly Hit[]) => {
  for (const [cue, delay, level] of hits) playCue(cue, delay, level ?? 1);
};

/** The master low-pass for a play state, in Hz. */
export function cutoffFor(s: PlayState): number {
  if (s.atZero) return 900;
  if (s.hidden) return 2400;
  if (s.lowHp) return 6000;
  return 20000;
}

/** The cues a play event plays (exported for tests). */
export const cuesFor = (e: PlayEvent): readonly Hit[] => EVENT_CUES[e.kind]?.(e) ?? [];

/** Starts listening. Returns the function that stops. Call once from the app shell. */
export function connectAudio(): () => void {
  setMasterCutoff(cutoffFor(getPlayState()), 0);
  const stops = [
    onPlayEvent((e) => play(cuesFor(e))),
    onPlayState((s) => setMasterCutoff(cutoffFor(s))),
    onEditEvent((e) => play(EDIT_CUES[e.kind] ?? [])),
  ];
  return () => stops.forEach((f) => f());
}
