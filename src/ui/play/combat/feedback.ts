/**
 * The combat zone's effects, fired by play events on the feedback bus (src/ui/view/feedback.ts).
 * Nothing here is called by a control: the adapter publishes what happened (a roll, a critical
 * hit, damage, a condition), the outcome strip publishes a verdict once a target number makes one,
 * and these hooks choose the look by the event's kind and its 5e tags:
 *
 *   critical hit      the finishing splash: slab, burst with the total, lines (one loud beat)
 *   damage            one cut per damage type, in that type's inks; a critical hit's damage is the splash again
 *   hit (a verdict)   a short cut and a hollow burst on the sun
 *   miss              a thin arc past the mark
 *   healing roll      crosses rising off the sun
 *   attack roll       the quiet landing in the attack's ink, waiting for its verdict
 *   save              a shield ring in the defence ink
 *   check, loose dice two plain rings
 *   condition, state  the stamp slams on or tears off where it is printed
 *
 * Events that arrive together are one moment (an attack roll that is a critical hit; damage that
 * confirms a hit): the loudest one plays. A result put back by undo or a reload publishes nothing,
 * so it is printed still.
 */
import { useEffect, useRef, useState } from 'react';
import { fx } from '../../seams/fx';
import { sfx } from '../../seams/sound';
import { onPlayEvent, type PlayEvent } from '../../view/feedback';

export type LandingKind = 'attack' | 'save' | 'check' | 'dice';
export interface Landing {
  id: number;
  kind: LandingKind;
}

const sun = () => document.querySelector('.sun__disc') ?? document.querySelector('.sun');

/**
 * Plays the outcome stage's effects. `settle` is how long the dice on the strip take to land, so
 * the effect follows its cause. Returns the quiet landing to draw, if one is in flight.
 */
export function useOutcomeFeedback(settle: number, seq: number | undefined): Landing | null {
  const settleRef = useRef(settle);
  settleRef.current = settle;
  const seqRef = useRef(seq);
  seqRef.current = seq;
  const [landing, setLanding] = useState<Landing | null>(null);
  useEffect(() => {
    let batch: PlayEvent[] = [];
    let timer = 0;
    let n = 0;
    let lastSeq = seqRef.current;
    const timers = new Set<number>();
    const later = (f: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        f();
      }, ms);
      timers.add(id);
    };
    const flush = () => {
      timer = 0;
      const events = batch;
      batch = [];
      const find = (kind: PlayEvent['kind']) => events.find((e) => e.kind === kind);
      const wait = settleRef.current;
      // whether the strip holds a result it did not hold at the last moment
      const fresh = seqRef.current !== lastSeq;
      lastSeq = seqRef.current;
      const crit = find('critical-hit');
      const dealt = find('damage-dealt');
      const healed = find('healing');
      const miss = find('attack-miss');
      const hit = find('attack-hit');
      const roll = find('roll');
      if (crit) return later(() => fx.play('crit', { at: sun(), text: crit.amount ?? null, label: null }), wait);
      if (dealt) {
        const damageTypes = dealt.tags.damageTypes ?? [];
        return later(() => fx.play(dealt.tags.crit ? 'crit' : 'hit', { at: sun(), damageTypes, label: null, ...(dealt.tags.crit ? { text: dealt.amount ?? null } : {}) }), wait);
      }
      // a healing roll on the strip (Second Wind, a potion, a hit die); hit points typed in by hand are the mast's
      if (healed && fresh && document.querySelector('.sun[data-kind="healing"]')) return later(() => fx.play('heal', { at: sun(), label: null }), wait);
      if (miss) return later(() => fx.play('miss', { at: document.querySelector('.sun'), valence: 'harm' }), roll ? wait : 0);
      if (hit) return void fx.play('hit', { at: document.querySelector('.sun'), valence: 'favour' });
      if (roll) {
        const k = roll.tags.roll;
        const kind: LandingKind = k === 'attack' || k === 'mount' ? 'attack' : k === 'save' || k === 'death-save' ? 'save' : k === 'dice' ? 'dice' : 'check';
        sfx('clack', 80);
        sfx('thud', wait);
        const id = ++n;
        setLanding({ id, kind });
        later(() => setLanding((cur) => (cur?.id === id ? null : cur)), wait + 900);
      }
    };
    const stop = onPlayEvent((e) => {
      batch.push(e);
      if (!timer) timer = window.setTimeout(flush, 0);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);
  return landing;
}

/** A condition or a state of his own going on or off: the stamp slams or tears where it is printed. */
export function useStateFeedback(valenceOf: (id: string) => 'favour' | 'harm' | undefined): void {
  const ref = useRef(valenceOf);
  ref.current = valenceOf;
  useEffect(
    () =>
      onPlayEvent((e) => {
        const id = e.tags.condition;
        if (!id) return;
        const on = e.kind === 'condition-gained' || e.kind === 'state-gained';
        if (!on && e.kind !== 'condition-lost' && e.kind !== 'state-lost') return;
        const condition = e.kind === 'condition-gained' || e.kind === 'condition-lost';
        const valence = ref.current(id);
        // after the screen has printed the change, so the effect lands on the stamp or the switch itself
        window.setTimeout(() => {
          const at = document.querySelector(`[data-state-id="${CSS.escape(id)}"]`) ?? document.querySelector('[data-condition-key]') ?? document.querySelector('.rollbar__head');
          if (!at) return;
          fx.play(condition ? (on ? 'condition-on' : 'condition-off') : on ? 'arm' : 'disarm', { at, ...(valence ? { valence } : {}), ...(condition ? { condition: id } : {}) });
        }, 0);
      }),
    [],
  );
}
