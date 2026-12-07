/**
 * The slip of a thing on the table: one sheet for an item, a pool, a turn token, a condition, a
 * spell he is concentrating on, the target, how he moves. It stands beside the thing that was
 * pressed and answers three questions in place:
 *
 *   Now      what it is doing right now
 *   You can  each thing he can do with it, as one press
 *   Then     under each of those, what would change, worked out by the engine on a copy
 *
 * Nothing changes until one of the presses is made, and each press is a registered command (or a
 * card of the hand being played). Esc, a press outside, or a second press on the thing closes it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSheet } from '../../store/store';
import { punch } from '../fx';
import { usePlay } from '../view/PlayContext';
import { Fn } from '../play/combat/parts';
import { Art } from './art';
import type { TableCard } from './hand';
import { useCardPlay } from './play';
import { useTable } from './store';
import { thenOf, thingOf, type ThingAct } from './things';

const WIDTH = 332;
const GAP = 12;

/** Where the slip stands: beside the thing, on the side with room, kept inside the window. */
function place(rect: { x: number; y: number; w: number; h: number }, height: number): { left: number; top: number; side: 'right' | 'left' | 'under' } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const roomRight = vw - (rect.x + rect.w) - GAP - 8;
  const roomLeft = rect.x - GAP - 8;
  let side: 'right' | 'left' | 'under' = roomRight >= WIDTH ? 'right' : roomLeft >= WIDTH ? 'left' : 'under';
  let left = side === 'right' ? rect.x + rect.w + GAP : side === 'left' ? rect.x - GAP - WIDTH : Math.min(Math.max(8, rect.x + rect.w / 2 - WIDTH / 2), vw - WIDTH - 8);
  let top = side === 'under' ? rect.y + rect.h + GAP : rect.y - 10;
  if (side === 'under' && top + height > vh - 8 && rect.y - GAP - height > 8) top = rect.y - GAP - height;
  top = Math.max(8, Math.min(top, vh - height - 8));
  left = Math.max(8, left);
  if (side === 'under' && top < rect.y + rect.h && top + height > rect.y) side = 'right';
  return { left, top, side };
}

function Act({ act, onDone }: { act: ThingAct; onDone: (closes: boolean) => void }) {
  const c = usePlay();
  const then = useMemo(() => thenOf(c, act), [c, act]);
  const refused = !!then?.refused;
  const lines = then?.lines ?? [];
  const shown = lines.slice(0, 5);
  const nothing = !!then && !refused && lines.length === 0;
  return (
    <li className="sact" data-tone={act.tone ?? 'plain'} data-refused={refused || undefined}>
      <button
        type="button"
        className="sact__go"
        disabled={refused || (!act.consider && !act.run)}
        onClick={(e) => {
          punch(e.currentTarget, 'press');
          onDone(!!act.closes);
        }}
      >
        <span className="sact__label">{act.label}</span>
        {act.cost && <span className="sact__cost">{act.cost}</span>}
        <i className="sact__arrow" aria-hidden="true" />
      </button>
      {(shown.length > 0 || act.note || refused || nothing) && (
        <ul className="sact__then" aria-label="What would change">
          {refused && <li data-tone="bad">The rules do not allow it right now.</li>}
          {shown.map((l, i) => (
            <li key={i} data-tone={l.tone}>
              {l.text}
            </li>
          ))}
          {lines.length > shown.length && <li data-tone="plain">and {lines.length - shown.length} more</li>}
          {nothing && <li data-tone="plain">{then?.said ?? 'Nothing else changes.'}</li>}
          {act.note && <li data-tone="plain">{act.note}</li>}
        </ul>
      )}
    </li>
  );
}

function TargetControls() {
  const c = usePlay();
  const { live, view, act } = c;
  const t = live.target;
  const [text, setText] = useState(t.ac === null ? '' : String(t.ac));
  useEffect(() => setText(t.ac === null ? '' : String(t.ac)), [t.ac]);
  const commit = (raw: string) => {
    const n = parseInt(raw, 10);
    act.setTargetAc(Number.isFinite(n) ? n : null);
  };
  return (
    <div className="slip__target">
      <label className="slip__ac">
        <span>Its armor class, if the DM says</span>
        <input
          inputMode="numeric"
          value={text}
          placeholder="?"
          aria-label="The target's armor class"
          onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 2))}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit((e.target as HTMLInputElement).value);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
      </label>
      <ul className="slip__facts" aria-label="What is true of the target">
        {view.states.target.map((d) => {
          const on = live.targetStates.includes(d.id);
          return (
            <li key={d.id}>
              <button type="button" className="fact" data-on={on} aria-pressed={on} onClick={() => act.toggleState('targetStates', d.id)}>
                {d.short ?? d.name}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Slip({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { act } = c;
  const character = useSheet((s) => s.character);
  const slip = useTable((s) => s.slip);
  const openSlip = useTable((s) => s.openSlip);
  const play = useCardPlay();
  const ref = useRef<HTMLElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; side: string } | null>(null);
  const thing = useMemo(() => (slip ? thingOf(c, character, slip, cards) : null), [c, character, slip, cards]);
  const narrow = typeof window !== 'undefined' && window.innerWidth <= 560;

  useLayoutEffect(() => {
    if (!slip || !ref.current) return setAt(null);
    setAt(place(slip.rect, ref.current.offsetHeight));
  }, [slip, thing]);

  // the thing is gone (the last potion was drunk): the slip goes with it
  useEffect(() => {
    if (slip && !thing) openSlip(null);
  }, [slip, thing, openSlip]);

  useEffect(() => {
    if (!slip) return;
    const down = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest('.slip, [data-thing], .tip')) return;
      openSlip(null);
    };
    const move = () => openSlip(null);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', move);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('resize', move);
    };
  }, [slip, openSlip]);

  // the slip takes the keyboard when it opens, so the next Tab is its first press
  useEffect(() => {
    if (slip && thing) ref.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slip?.kind, slip?.id]);

  if (!slip || !thing) return null;

  const run = (a: ThingAct, closes: boolean) => {
    if (a.run === 'card') {
      const card = cards.find((k) => k.id === a.cardId);
      if (card) play(card, { force: true });
    } else if (a.run === 'panel') {
      if (a.panel === 'inventory' && slip.kind === 'gear') act.selectItem(slip.id);
      if (a.panel) act.openPanel(a.panel);
    } else if (a.run === 'new-target') act.newTarget();
    else if (a.run === 'boost' && a.boostId) act.boostRoll(a.boostId);
    else if (a.consider) act.command(a.consider.name, a.consider.args);
    if (closes) openSlip(null);
    else punch(ref.current, 'pop', { strength: 0.4 });
  };

  return createPortal(
    <aside
      ref={ref}
      className="slip"
      role="dialog"
      aria-label={thing.title}
      tabIndex={-1}
      data-territory={thing.territory ?? undefined}
      data-side={narrow ? 'sheet' : (at?.side ?? 'right')}
      data-placed={!!at || narrow}
      style={narrow ? undefined : { left: at?.left ?? -9999, top: at?.top ?? 0, width: WIDTH }}
    >
      <header className="slip__head">
        <span className="slip__art" aria-hidden="true">
          <Art art={thing.art} size={34} />
        </span>
        <span className="slip__names">
          <span className="slip__kicker">{thing.kicker}</span>
          <span className="slip__title">{thing.title}</span>
        </span>
        <Fn k={thing.term ?? undefined} label={thing.title} className="slip__fn" />
        <button type="button" className="slip__close" aria-label="Close" onClick={() => openSlip(null)}>
          <i aria-hidden="true" />
        </button>
      </header>
      <section className="slip__now" aria-label="Right now">
        <h4 className="slip__cap">Right now</h4>
        <ul>
          {thing.now.map((l, i) => (
            <li key={i} data-tone={l.tone ?? 'plain'}>
              {l.text}
            </li>
          ))}
        </ul>
        {thing.pips && (
          <span className="slip__pips" role="img" aria-label={`${thing.pips.name}: ${thing.pips.left} of ${thing.pips.max}`}>
            {Array.from({ length: Math.min(thing.pips.max, 12) }, (_, i) => (
              <i key={i} data-on={i < thing.pips!.left} />
            ))}
            {thing.pips.max > 12 && <b>{thing.pips.left}</b>}
          </span>
        )}
      </section>
      {thing.gives && (
        <section className="slip__gives" aria-label={thing.gives.title}>
          <h4 className="slip__cap">{thing.gives.title}</h4>
          <ul>
            {thing.gives.lines.slice(0, 6).map((l, i) => (
              <li key={i} data-tone={l.tone}>
                {l.text}
              </li>
            ))}
            {thing.gives.lines.length > 6 && <li data-tone="plain">and {thing.gives.lines.length - 6} more</li>}
          </ul>
        </section>
      )}
      {thing.target && <TargetControls />}
      {thing.acts.length > 0 && (
        <section className="slip__do" aria-label="What you can do">
          <h4 className="slip__cap">You can</h4>
          <ul className="slip__acts">
            {thing.acts.map((a) => (
              <Act key={a.id} act={a} onDone={(closes) => run(a, closes)} />
            ))}
          </ul>
        </section>
      )}
    </aside>,
    document.body,
  );
}
