/**
 * The slip of a thing on the table: one sheet for an item, an empty hand, a pool, a turn token, a
 * condition, a spell he is concentrating on, the target, how he moves, his hit points, his armor
 * class. It answers three questions:
 *
 *   You can     the thing's own use first, as the one large press right under its name, with what
 *               it would change as before-and-after plates. The other choices are smaller; each
 *               shows its own changes when the pointer or the keyboard is on it. A choice that is
 *               not open now is a line, never a button.
 *   Right now   what it is doing (its state is stamped on its picture)
 *   Because     what it gives while it is where it is
 *
 * It grows out of the thing that was pressed and stands beside it (right, else left, else under),
 * so the first press is a short move from the pointer, and its close is always its own top right
 * corner. (On a narrow sheet it is a drawer at the bottom.) Nothing changes until one of the
 * presses is made, and each press is a registered command or a card of the hand being played.
 * Esc, a press outside, or a second press on the thing closes it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useSheet } from '../../store/store';
import { punch } from '../fx';
import { usePlay } from '../view/PlayContext';
import { Fn } from '../play/combat/parts';
import { Art } from './art';
import { ChangePlate } from './Event';
import type { TableCard } from './hand';
import { useCardPlay } from './play';
import { useTable } from './store';
import { thenOf, thingOf, type ThingAct } from './things';

const WIDTH = 340;
const GAP = 10;

interface Place {
  left: number;
  top: number;
  side: 'right' | 'left' | 'under' | 'over';
  fly: 'right' | 'left';
  /** Where it grows from, in its own box (the pressed thing). */
  ox: number;
  oy: number;
}

/** Beside the thing that was pressed, kept in the window: right, else left, else under, else over it. */
function place(rect: { x: number; y: number; w: number; h: number }, height: number): Place {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const roomRight = vw - (rect.x + rect.w) - GAP - 8;
  const roomLeft = rect.x - GAP - 8;
  const roomUnder = vh - (rect.y + rect.h) - GAP - 8;
  const side: Place['side'] = roomRight >= WIDTH ? 'right' : roomLeft >= WIDTH ? 'left' : roomUnder >= Math.min(height, 260) ? 'under' : 'over';
  let left = side === 'right' ? rect.x + rect.w + GAP : side === 'left' ? rect.x - GAP - WIDTH : rect.x + rect.w / 2 - WIDTH / 2;
  let top = side === 'under' ? rect.y + rect.h + GAP : side === 'over' ? rect.y - GAP - height : rect.y - 6;
  left = Math.max(8, Math.min(left, vw - WIDTH - 8));
  top = Math.max(8, Math.min(top, vh - height - 8));
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  // what a smaller choice would change opens beside the slip, on the side that has the room
  const fly = left + WIDTH + 244 <= vw - 8 ? 'right' : 'left';
  return { left, top, side, fly, ox: Math.max(0, Math.min(WIDTH, cx - left)), oy: Math.max(0, Math.min(height, cy - top)) };
}

interface Planned {
  then: ReturnType<typeof thenOf>;
  lines: { text: string; tone?: string }[];
}

function Act({ act, lead, plan, onDone }: { act: ThingAct; lead: boolean; plan: Planned; onDone: (closes: boolean) => void }) {
  const { then, lines } = plan;
  const refused = !!then?.refused;
  const shown = lines.slice(0, lead ? 5 : 4);
  const spends = act.consider?.name === 'changeGear' && (act.consider.args as { spend?: string }).spend === 'action';
  const nothing = !!then && !refused && lines.length === 0;
  const dead = !!act.blocked || refused || (!act.consider && !act.run);
  const hasThen = !dead && (shown.length > 0 || !!act.note || nothing || spends);
  return (
    <li className="sact" data-tone={act.tone ?? 'plain'} data-lead={lead || undefined} data-refused={refused || undefined} data-override={act.override || undefined} data-dead={dead || undefined}>
      {dead ? (
        <p className="sact__no">
          <b>{act.label}</b>
          <span>{act.blocked ?? (refused ? 'The rules do not allow it right now.' : (act.note ?? ''))}</span>
        </p>
      ) : (
        <button
          type="button"
          className="sact__go"
          onClick={(e) => {
            punch(e.currentTarget, 'press');
            onDone(!!act.closes);
          }}
        >
          <span className="sact__label">{act.label}</span>
          {act.cost && <span className="sact__cost">{act.cost}</span>}
          {act.override && <span className="sact__cost sact__cost--over">Overrule</span>}
        </button>
      )}
      {hasThen && (
        <div className="sact__then" aria-label="What would change">
          {spends && <ChangePlate text="Your action is spent this turn." tone="bad" />}
          {shown.map((l, i) => (
            <ChangePlate key={i} text={l.text} tone={l.tone} />
          ))}
          {lines.length > shown.length && <span className="chg chg--line">and {lines.length - shown.length} more</span>}
          {nothing && <span className="chg chg--line">{then?.said ?? 'Nothing else changes.'}</span>}
          {act.note && <span className="chg chg--line">{act.note}</span>}
        </div>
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

/** Hit points by hand: an amount, then what it is. */
function HpControls() {
  const { act, live } = usePlay();
  const [text, setText] = useState('');
  const n = parseInt(text, 10) || 0;
  const done = (f: () => void) => {
    if (!n) return;
    f();
    setText('');
  };
  return (
    <div className="slip__hp">
      <label className="slip__ac">
        <span>Amount</span>
        <input inputMode="numeric" autoFocus value={text} placeholder="0" aria-label="Amount of damage or healing" onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 3))} onKeyDown={(e) => e.key === 'Enter' && done(() => (e.shiftKey ? act.heal(n) : act.damage(n)))} />
      </label>
      <div className="slip__hp-go">
        <button type="button" className="sact__go" data-kind="harm" disabled={!n} onClick={() => done(() => act.damage(n))}>
          <span className="sact__label">Take {n || ''} damage</span>
        </button>
        <button type="button" className="sact__go" data-kind="heal" disabled={!n} onClick={() => done(() => act.heal(n))}>
          <span className="sact__label">Heal {n || ''}</span>
        </button>
        <button type="button" className="sact__go" data-kind="temp" disabled={!n && !live.tempHp} onClick={() => (n ? done(() => act.setTempHp(n)) : act.setTempHp(0))}>
          <span className="sact__label">{n ? `Temporary: ${n}` : 'Clear temporary'}</span>
        </button>
      </div>
    </div>
  );
}

export function Slip({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { act } = c;
  const character = useSheet((s) => s.character);
  const slip = useTable((s) => s.slip);
  const openSlip = useTable((s) => s.openSlip);
  const cloakWhy = useTable((s) => s.cloakWhy);
  const setCloakByHand = useTable((s) => s.setCloakByHand);
  const play = useCardPlay();
  const ref = useRef<HTMLElement>(null);
  const [at, setAt] = useState<Place | null>(null);
  const thing = useMemo(() => (slip ? thingOf(c, character, slip, cards, cloakWhy) : null), [c, character, slip, cards, cloakWhy]);
  const narrow = typeof window !== 'undefined' && window.innerWidth <= 560;

  // placed once per thing: a press inside it changes its height, never where its presses are
  useLayoutEffect(() => {
    if (!slip || !ref.current) return setAt(null);
    setAt(place(slip.rect, ref.current.offsetHeight));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slip]);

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
    else if (a.run === 'roll' && a.spec) act.roll(a.spec);
    else if (a.consider) act.command(a.consider.name, a.consider.args);
    if (a.mark === 'cloak-off') setCloakByHand(true);
    if (a.mark === 'cloak-on') setCloakByHand(false);
    if (closes) openSlip(null);
    else punch(ref.current, 'pop', { strength: 0.4 });
  };

  // the thing's own use leads: the first press that is a move of the game and open right now
  const leadId = thing.acts.find((a) => a.tone === 'go' && !a.blocked && !a.override)?.id ?? thing.acts.find((a) => a.tone !== 'quiet' && !a.blocked && !a.override && (a.consider || a.run))?.id ?? null;
  const acts = [...thing.acts].sort((a, b) => Number(b.id === leadId) - Number(a.id === leadId));
  // what each press would change, by the engine on a copy
  const plans: Planned[] = acts.map((a) => {
    const then = thenOf(c, a);
    return { then, lines: then?.lines ?? [] };
  });
  const lead = acts.findIndex((a) => a.id === leadId);
  const rest = acts.map((a, i) => ({ a, i })).filter(({ a }) => a.id !== leadId);
  const main = rest.filter(({ a }) => a.tone !== 'quiet');
  const quiet = rest.filter(({ a }) => a.tone === 'quiet');
  const style = narrow ? undefined : ({ left: at?.left ?? -9999, top: at?.top ?? 0, width: WIDTH, ['--ox' as string]: `${at?.ox ?? 0}px`, ['--oy' as string]: `${at?.oy ?? 0}px` } as CSSProperties);

  return createPortal(
    <aside ref={ref} className="slip" role="dialog" aria-label={thing.title} tabIndex={-1} data-territory={thing.territory ?? undefined} data-side={narrow ? 'sheet' : (at?.side ?? 'right')} data-fly={at?.fly ?? 'right'} data-placed={!!at || narrow} style={style}>
      <header className="slip__head">
        <span className="slip__art" data-state={thing.stamp?.state} aria-hidden="true">
          <i className="slip__screen" />
          <Art art={thing.art} size={46} tone="spot" />
        </span>
        <span className="slip__names">
          <span className="slip__kicker">{thing.kicker}</span>
          <span className="slip__title">{thing.title}</span>
          {thing.stamp && (
            <em className="slip__stamp" data-state={thing.stamp.state}>
              {thing.stamp.text}
            </em>
          )}
        </span>
        <Fn k={thing.term ?? undefined} label={thing.title} className="slip__fn" />
        <button type="button" className="slip__close" aria-label="Close" onClick={() => openSlip(null)}>
          <i aria-hidden="true" />
        </button>
      </header>
      <div className="slip__body">
        {lead >= 0 && (
          <ul className="slip__acts slip__acts--lead" aria-label="The first thing you can do">
            <Act act={acts[lead]!} lead plan={plans[lead]!} onDone={(closes) => run(acts[lead]!, closes)} />
          </ul>
        )}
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
        {thing.target && <TargetControls />}
        {thing.hp && <HpControls />}
        {main.length > 0 && (
          <section className="slip__do" aria-label="What else you can do">
            <h4 className="slip__cap">{lead >= 0 ? 'Or' : 'You can'}</h4>
            <ul className="slip__acts">
              {main.map(({ a, i }) => (
                <Act key={a.id} act={a} lead={false} plan={plans[i]!} onDone={(closes) => run(a, closes)} />
              ))}
            </ul>
          </section>
        )}
        {thing.gives && (
          <section className="slip__gives" aria-label={thing.gives.title}>
            <h4 className="slip__cap">{thing.gives.title}</h4>
            <div className="slip__plates">
              {thing.gives.lines.slice(0, 5).map((l, i) => (
                <span key={i} className="chg chg--line" data-tone={l.tone}>
                  {l.text}
                </span>
              ))}
              {thing.gives.lines.length > 5 && <span className="chg chg--line">and {thing.gives.lines.length - 5} more</span>}
            </div>
          </section>
        )}
        {quiet.length > 0 && (
          <ul className="slip__acts slip__acts--quiet" aria-label="Smaller choices">
            {quiet.map(({ a, i }) => (
              <Act key={a.id} act={a} lead={false} plan={plans[i]!} onDone={(closes) => run(a, closes)} />
            ))}
          </ul>
        )}
      </div>
    </aside>,
    document.body,
  );
}
