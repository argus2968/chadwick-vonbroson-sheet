/**
 * The stage's effects, fired by play events on the feedback bus (src/ui/view/feedback.ts). Nothing
 * here is called by a control: the adapter publishes what happened and this hook chooses the look
 * by the event's kind and its 5e tags, after the dice of the event have landed on the stage.
 *
 *   critical hit      the finishing splash: slab, burst with the total, lines (one loud beat)
 *   damage            one cut per damage type, in that type's inks; a critical hit's damage is the splash again
 *   hit (a verdict)   a short cut and a hollow burst on the disc
 *   miss              a thin arc past the mark
 *   healing roll      crosses rising off the disc
 *   attack roll       the quiet landing in the attack's ink, waiting for its verdict
 *   save              a shield ring in the defence ink
 *   check, loose dice two plain rings
 *   new turn          the tokens come back with a jolt
 *
 * Events that arrive together are one moment (an attack roll that is a critical hit; damage that
 * confirms a hit): the loudest one plays. A result put back by undo or a reload publishes nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { fx, punch } from '../seams/fx';
import { sfx } from '../seams/sound';
import { onPlayEvent, type PlayEvent } from '../view/feedback';

export type LandingKind = 'attack' | 'save' | 'check' | 'dice';
export interface Landing {
  id: number;
  kind: LandingKind;
}

const disc = () => document.querySelector('.sun__disc') ?? document.querySelector('.sun');

/** `settle`: when the dice and the sum of the result on the stage are all there, so the effect follows its cause. */
export function useStageFeedback(settle: number, seq: number | undefined): Landing | null {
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
      const fresh = seqRef.current !== lastSeq;
      lastSeq = seqRef.current;
      const crit = find('critical-hit');
      const dealt = find('damage-dealt');
      const healed = find('healing');
      const miss = find('attack-miss');
      const hit = find('attack-hit');
      const roll = find('roll');
      if (find('new-turn')) {
        document.querySelectorAll('.ttoken').forEach((el, i) => punch(el, 'pop', { delay: i * 60 }));
        document.querySelectorAll('.tcard[data-playable="true"]').forEach((el, i) => punch(el, 'press', { delay: 90 + Math.min(i, 12) * 18 }));
      }
      // a natural 20 is the die's own moment (it bursts where it lands, table-r1.css) and a short cut
      // on the disc; the full splash is kept for the critical damage, once
      if (crit) return later(() => fx.play('hit', { at: disc(), valence: 'favour', label: null }), wait);
      if (dealt) {
        const damageTypes = dealt.tags.damageTypes ?? [];
        return later(() => {
          fx.play(dealt.tags.crit ? 'crit' : 'hit', { at: disc(), damageTypes, label: null, ...(dealt.tags.crit ? { text: dealt.amount ?? null } : {}) });
          punch(document.querySelector('.ev'), 'recoil', { strength: 0.5 });
        }, wait);
      }
      if (healed && fresh && document.querySelector('.sun[data-kind="healing"]')) return later(() => fx.play('heal', { at: disc(), label: null }), wait);
      if (miss) return later(() => fx.play('miss', { at: document.querySelector('.sun'), valence: 'harm' }), roll ? wait : 0);
      if (hit) return later(() => fx.play('hit', { at: document.querySelector('.sun'), valence: 'favour' }), roll ? wait : 0);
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
