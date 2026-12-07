/**
 * One card of the hand. A printed thing: a field of its territory's ink with its mark as a poster,
 * a plate with its name and the number that matters, the token it costs in the corner, the key that
 * plays it. It stands on the table on a hard edge, lifts and leans toward the pointer, drops when
 * pressed, and can be dragged onto the stage. A card that cannot be played now is printed as a
 * line screen and carries the reason on a band.
 *
 * The slot keeps the card's place in the hand; the card moves inside it, so nothing around it
 * shifts. The lifted card's note stands above it: what it would roll and why, what it deals, what
 * it costs.
 */
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Key } from '../primitives/kit';
import { Mark, PoolMark } from '../seams/marks';
import { Fn } from '../play/combat/parts';
import { Art } from './art';
import { cardLabel, type CardSource, type TableCard } from './hand';
import { useCardPlay } from './play';
import { useTable } from './store';

const LANE_NAME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction', free: 'No cost' } as const;

/** A source's uses as pips: gems for slots, discs for stored spells, tickets for scrolls. */
function SourcePips({ s, tight }: { s: CardSource; tight: boolean }) {
  // more than fit as pips: one pip and the count
  const n = tight && s.left > 2 ? 1 : Math.min(s.left, 4);
  return (
    <span className="tcard__src" data-kind={s.kind} data-blocked={!!s.blocked || undefined}>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} />
      ))}
      {n === 0 && <i data-spent="true" />}
      {n < s.left && <b>{s.left}</b>}
    </span>
  );
}

function costWords(card: TableCard): string {
  const parts: string[] = [LANE_NAME[card.lane]];
  for (const s of card.sources) parts.push(`${s.label} ${s.left}${s.blocked ? ` (${s.blocked})` : ''}`);
  if (card.uses) parts.push(`${card.uses.left} of ${card.uses.max} uses`);
  if (card.qty !== null) parts.push(`${card.qty} left`);
  return parts.join(' · ');
}

export function Card({ card, index, tabbable, onArrow }: { card: TableCard; index: number; tabbable: boolean; onArrow(e: KeyboardEvent<HTMLElement>): void }) {
  const play = useCardPlay();
  const lift = useTable((s) => s.lift);
  const refused = useTable((s) => (s.refused?.cardId === card.id ? s.refused.n : 0));
  const onStage = useTable((s) => s.played?.cardId === card.id);
  const slot = useRef<HTMLLIElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number; on: boolean; id: number } | null>(null);
  const dragged = useRef(false);

  const lean = (e: RPointerEvent<HTMLLIElement>) => {
    const el = slot.current;
    const b = btn.current;
    if (!el || !b || drag.current?.on || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const px = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5));
    const py = Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5));
    b.style.setProperty('--ry', `${(px * 13).toFixed(1)}deg`);
    b.style.setProperty('--rx', `${(-py * 9).toFixed(1)}deg`);
    b.style.setProperty('--sx', `${(-px * 7).toFixed(1)}px`);
  };
  const settle = () => {
    const b = btn.current;
    if (!b) return;
    b.style.removeProperty('--ry');
    b.style.removeProperty('--rx');
    b.style.removeProperty('--sx');
  };
  /** Where the note stands: it never runs off the table's edge. */
  const place = () => {
    const el = slot.current;
    const host = el?.closest('.hand');
    if (!el || !host) return;
    const r = el.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    el.dataset.note = r.left - h.left < 70 ? 'left' : h.right - r.right < 70 ? 'right' : 'mid';
  };

  const onDown = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
    dragged.current = false;
  };
  const onMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const b = btn.current;
    if (!d || !b || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.hypot(dx, dy) < 9) return;
      d.on = true;
      dragged.current = true;
      b.setPointerCapture(e.pointerId);
      b.dataset.drag = 'true';
      document.body.dataset.cardDrag = card.playable ? 'true' : 'dim';
    }
    b.style.setProperty('--dx', `${dx}px`);
    b.style.setProperty('--dy', `${dy}px`);
    b.style.setProperty('--ry', `${Math.max(-14, Math.min(14, dx / 9)).toFixed(1)}deg`);
    const stage = document.querySelector('[data-stage-drop]')?.getBoundingClientRect();
    document.body.dataset.cardOver = stage && e.clientY < stage.bottom + 12 ? 'true' : 'false';
  };
  const onUp = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const b = btn.current;
    drag.current = null;
    if (!d || !b || !d.on) return;
    const over = document.body.dataset.cardOver === 'true';
    delete document.body.dataset.cardDrag;
    delete document.body.dataset.cardOver;
    delete b.dataset.drag;
    if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
    if (over) {
      // it is played from where it was let go
      play(card, { el: b });
    }
    b.style.removeProperty('--dx');
    b.style.removeProperty('--dy');
    settle();
  };

  const o = card.roll?.outlook;
  const mode = o ? (o.flat10 ? 'flat' : o.canceled ? 'cancel' : o.mode) : 'none';
  const sneakOn = card.sneak?.applies === true;
  return (
    <li
      ref={slot}
      className="slot"
      style={{ ['--i' as string]: index } as CSSProperties}
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return;
        place();
        lift(card.id);
      }}
      onPointerMove={lean}
      onPointerLeave={() => {
        settle();
        lift(null);
      }}
    >
      <button
        ref={btn}
        type="button"
        className="tcard"
        data-card={card.id}
        data-territory={card.territory ?? undefined}
        data-lane={card.lane}
        data-group={card.group}
        data-playable={card.playable}
        data-dim={card.dimBy ?? undefined}
        data-stage={onStage || undefined}
        data-mode={mode}
        data-refused={refused ? refused % 2 === 0 ? 'a' : 'b' : undefined}
        tabIndex={tabbable ? 0 : -1}
        aria-keyshortcuts={card.hotkey ?? undefined}
        aria-label={`${cardLabel(card)}. ${card.stat ? `${card.stat.value} ${card.stat.label}. ` : ''}${costWords(card)}.${card.playable ? '' : ` Cannot be played now: ${card.whyLong ?? card.why ?? ''} Press twice to play it anyway.`}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={(e) => {
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          play(card, { el: e.currentTarget });
          // after a pointer press the card gives up the keyboard, so Enter belongs to the stage
          if (e.detail > 0) e.currentTarget.blur();
        }}
        onFocus={(e) => {
          if (!e.currentTarget.matches(':focus-visible')) return;
          place();
          lift(card.id);
        }}
        onBlur={() => lift(null)}
        onKeyDown={onArrow}
      >
        <span className="tcard__art" aria-hidden="true">
          <i className="tcard__screen" />
          <span className="tcard__poster">
            <Art art={card.art} size={58} tone="spot" className="tcard__mark" />
          </span>
          {card.art.second && (
            <span className="tcard__second">
              <Mark group="damage" id={card.art.second} size={20} />
            </span>
          )}
          {card.lane !== 'free' && (
            <span className="tcard__cost" data-token={card.lane}>
              <Mark group="action" id={card.lane} size={15} />
            </span>
          )}
          {card.hotkey && <Key>{card.hotkey}</Key>}
          {o && mode !== 'normal' && (
            <span className="tcard__pool" data-mode={mode}>
              {o.flat10 ? <b>10</b> : <PoolMark pool={o.pool} mode={o.mode} size={15} />}
            </span>
          )}
        </span>
        <span className="tcard__body">
          <span className="tcard__kicker">{card.kicker}</span>
          <b className="tcard__name" data-long={card.name.length > 17 || card.name.split(/[\s-]+/).some((w) => w.length > 11) || undefined}>
            {card.name}
          </b>
          <span className="tcard__foot">
            {!card.stat && !card.aside && card.kicker && <span className="tcard__kind">{card.kicker}</span>}
            {card.stat && (
              <span className="tcard__stat" data-wide={card.stat.value.length > 3 || undefined}>
                <b>{card.stat.value}</b>
                <small>{card.stat.label}</small>
              </span>
            )}
            {card.aside && (
              <span className="tcard__aside" data-sneak={card.sneak ? sneakOn : undefined} data-long={card.aside.replace(/\s/g, '').length > 9 || undefined}>
                {card.aside.replace(/\s*\+\s*/g, '+')}
              </span>
            )}
            {(card.sources.length > 0 || card.uses || card.qty !== null) && (
              <span className="tcard__pips">
                {card.sources.map((s) => (
                  <SourcePips key={s.id} s={s} tight={card.sources.length > 1 && !!card.stat} />
                ))}
                {card.uses && (
                  <span className="tcard__src" data-kind="uses">
                    {Array.from({ length: card.uses.max }, (_, i) => (
                      <i key={i} data-spent={i >= card.uses!.left || undefined} />
                    ))}
                  </span>
                )}
                {card.qty !== null && <span className="tcard__qty">×{card.qty}</span>}
              </span>
            )}
          </span>
        </span>
        {card.dimBy === 'own' && card.why && <span className="tcard__why">{card.why}</span>}
      </button>
      <Fn k={card.term ?? undefined} label={cardLabel(card)} className="tcard__fn" />
      <div className="tcard__note" aria-hidden="true">
        <b className="tcard__note-name">{cardLabel(card)}</b>
        {card.attack && card.attack.weapon !== card.name && card.attack.weapon !== 'Cantrip' && !card.attack.modeLabel && <span className="tcard__note-sub">{card.attack.weapon}</span>}
        {card.lines.map((l, i) => (
          <span key={i} className="tcard__note-line" data-tone={l.tone ?? 'plain'}>
            {l.text}
          </span>
        ))}
        <span className="tcard__note-cost">{costWords(card)}</span>
        {!card.playable && (
          <span className="tcard__note-why">
            {card.whyLong} <em>Press it twice to play it anyway.</em>
          </span>
        )}
      </div>
    </li>
  );
}
