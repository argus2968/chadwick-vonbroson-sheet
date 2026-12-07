/**
 * The slip of a thing on the table: one sheet for an item, a pool, a turn token, a condition, a
 * spell he is concentrating on, the target, how he moves, his hit points, his armor class. It
 * answers three questions:
 *
 *   Right now   what it is doing (the thing itself as a poster, its state stamped on it)
 *   You can     each thing he can do with it. The first is the thing's own use, as the one large
 *               press; the rest are quieter. A choice that is not open now is a line, never a button.
 *   Then        under each press, what would change, worked out by the engine on a copy and printed
 *               as before-and-after plates. A change every choice shares is printed once.
 *
 * It has a place of its own: beside the reference column under the gear, so going from one worn
 * thing to the next is one press each and the slip never lies on the gear or the hand's tokens.
 * (On a narrow sheet it is a drawer at the bottom.) Nothing changes until one of the presses is
 * made, and each press is a registered command or a card of the hand being played. Esc, a press
 * outside, or a second press on the thing closes it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

const WIDTH = 372;
const GAP = 12;

/**
 * Where the slip stands. With room, its own place: the top of the reference column, under the gear
 * (so it covers neither what he wears nor the hand). Otherwise beside the thing, kept in the window.
 */
function place(rect: { x: number; y: number; w: number; h: number }, height: number): { left: number; top: number; side: 'dock' | 'right' | 'left' | 'under' } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // the gear block lays its pieces out in the mast's own grid: its place is the box around the pieces
  const pieces = [...document.querySelectorAll('.gear .piece')].map((el) => el.getBoundingClientRect());
  const table = document.querySelector('.hand')?.getBoundingClientRect();
  if (pieces.length && table) {
    const gear = { left: Math.min(...pieces.map((r) => r.left)), right: Math.max(...pieces.map((r) => r.right)), bottom: Math.max(...pieces.map((r) => r.bottom)) };
    if (gear.left > table.right - 8 && gear.right - gear.left >= WIDTH - 60) {
      const top = Math.max(8, Math.min(gear.bottom + 26, vh - height - 8));
      return { left: Math.min(gear.left, vw - WIDTH - 8), top, side: 'dock' };
    }
  }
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

interface Planned {
  then: ReturnType<typeof thenOf>;
  all: { text: string; tone?: string }[];
  /** The changes no earlier choice has already printed. */
  fresh: { text: string; tone?: string }[];
}

function Act({ act, lead, plan, onDone }: { act: ThingAct; lead: boolean; plan: Planned; onDone: (closes: boolean) => void }) {
  const { then, all, fresh } = plan;
  const refused = !!then?.refused;
  const shown = fresh.slice(0, 5);
  const spends = act.consider?.name === 'changeGear' && (act.consider.args as { spend?: string }).spend === 'action';
  const nothing = !!then && !refused && all.length === 0;
  const dead = !!act.blocked || refused || (!act.consider && !act.run);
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
      {!dead && (shown.length > 0 || act.note || nothing || spends || fresh.length < all.length) && (
        <div className="sact__then" aria-label="What would change">
          {spends && <ChangePlate text="Your action is spent this turn." tone="bad" />}
          {shown.map((l, i) => (
            <ChangePlate key={i} text={l.text} tone={l.tone} />
          ))}
          {fresh.length > shown.length && <span className="chg chg--line">and {fresh.length - shown.length} more</span>}
          {fresh.length === 0 && all.length > 0 && <span className="chg chg--line">The same changes as above.</span>}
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
  const cloakByHand = useTable((s) => s.cloakByHand);
  const setCloakByHand = useTable((s) => s.setCloakByHand);
  const play = useCardPlay();
  const ref = useRef<HTMLElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; side: string } | null>(null);
  const thing = useMemo(() => (slip ? thingOf(c, character, slip, cards, cloakByHand) : null), [c, character, slip, cards, cloakByHand]);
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
    else if (a.run === 'roll' && a.spec) act.roll(a.spec);
    else if (a.consider) act.command(a.consider.name, a.consider.args);
    if (a.mark === 'cloak-off') setCloakByHand(true);
    if (a.mark === 'cloak-on') setCloakByHand(false);
    if (closes) openSlip(null);
    else punch(ref.current, 'pop', { strength: 0.4 });
  };

  // the thing's own use leads: the first press that is a move of the game and open right now
  const leadId = thing.acts.find((a) => a.tone === 'go' && !a.blocked && !a.override)?.id ?? null;
  const acts = [...thing.acts].sort((a, b) => Number(b.id === leadId) - Number(a.id === leadId));
  // what each press would change, by the engine on a copy; a change an earlier press printed is not printed again
  const seen = new Set<string>();
  const plans: Planned[] = acts.map((a) => {
    const then = thenOf(c, a);
    const all = then?.lines ?? [];
    const fresh = all.filter((l) => !seen.has(l.text));
    for (const l of all) seen.add(l.text);
    return { then, all, fresh };
  });

  return createPortal(
    <aside ref={ref} className="slip" role="dialog" aria-label={thing.title} tabIndex={-1} data-territory={thing.territory ?? undefined} data-side={narrow ? 'sheet' : (at?.side ?? 'right')} data-placed={!!at || narrow} style={narrow ? undefined : { left: at?.left ?? -9999, top: at?.top ?? 0, width: WIDTH }}>
      <header className="slip__head">
        <span className="slip__art" data-state={thing.stamp?.state} aria-hidden="true">
          <i className="slip__screen" />
          <Art art={thing.art} size={58} tone="spot" />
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
          <div className="slip__plates">
            {thing.gives.lines.slice(0, 6).map((l, i) => (
              <span key={i} className="chg chg--line" data-tone={l.tone}>
                {l.text}
              </span>
            ))}
            {thing.gives.lines.length > 6 && <span className="chg chg--line">and {thing.gives.lines.length - 6} more</span>}
          </div>
        </section>
      )}
      {thing.target && <TargetControls />}
      {thing.hp && <HpControls />}
      {acts.length > 0 && (
        <section className="slip__do" aria-label="What you can do">
          <h4 className="slip__cap">You can</h4>
          <ul className="slip__acts">
            {acts.map((a, i) => (
              <Act key={a.id} act={a} lead={a.id === leadId} plan={plans[i]!} onDone={(closes) => run(a, closes)} />
            ))}
          </ul>
        </section>
      )}
    </aside>,
    document.body,
  );
}
