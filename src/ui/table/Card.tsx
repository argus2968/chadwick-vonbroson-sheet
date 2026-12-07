/**
 * One card of the hand. A printed thing with thickness: a poster field in its territory's ink with
 * its mark bleeding off the edge, a second plate out of register under it, its name on a charcoal
 * slab across the seam, the number that matters in a seal, its damage as dice, the coin of the
 * token it costs in the corner.
 *
 * The slot keeps the card's place in the hand and is the whole press area; the printed card moves
 * inside it (lifts, grows and leans toward the pointer), so nothing around it shifts and no edge of
 * it is dead. A lifted card grows its own plate upward with what it would roll and why, what it
 * deals and what it costs; a card with a choice (Dash, Disengage, Hide; a slot or the ring) carries
 * the choices on that plate, so the choice is one press beside the card. The plate goes the moment
 * the card is pressed or dragged and stays away until the pointer has left and come back.
 *
 * A card that cannot be played now sinks and goes grey, and carries the reason on a band.
 */
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Key } from '../primitives/kit';
import { Mark, PoolMark } from '../seams/marks';
import { Fn } from '../play/combat/parts';
import type { DamageSpec } from '../view/types';
import { signed } from '../view/format';
import { Art, type ArtSpec } from './art';
import { cardLabel, type CardSource, type TableCard } from './hand';
import { useCardPlay } from './play';
import { useTable } from './store';

const LANE_NAME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction', free: 'No cost' } as const;
export type CardSize = 'lg' | 'md' | 'sm';
const MARK: Record<CardSize, number> = { lg: 124, md: 70, sm: 58 };

/** A source's uses as pips: gems for slots, discs for stored spells, tickets for scrolls. */
function SourcePips({ s, tight }: { s: CardSource; tight: boolean }) {
  // more than fit as pips: one pip and the count
  const n = tight && s.left > 2 ? 1 : Math.min(s.left, 4);
  return (
    <span className="tcard__src" data-kind={s.kind} data-blocked={!!s.blocked || undefined} title={`${s.label}: ${s.left} left${s.blocked ? ` (${s.blocked})` : ''}`}>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} />
      ))}
      {n === 0 && <i data-spent="true" />}
      {n < s.left && <b>{s.left}</b>}
    </span>
  );
}

/** Damage as dice: a die of each kind with how many, the flat bonus on the first, Sneak Attack's in the signal ink. */
function DiceGlyphs({ spec, sneak }: { spec: DamageSpec; sneak: { dice: number; applies: boolean } | null }) {
  return (
    <span className="tcard__dmg">
      {spec.terms.map((t, i) => (
        <span key={i} className="tcard__die">
          <i className="dg" data-sides={t.sides} aria-hidden="true" />
          <b>
            {t.count}d{t.sides}
            {i === 0 && spec.flat ? signed(spec.flat) : ''}
          </b>
        </span>
      ))}
      {spec.terms.length === 0 && spec.flat !== 0 && <b>{spec.flat}</b>}
      {sneak && (
        <span className="tcard__die" data-sneak={sneak.applies}>
          <i className="dg" data-sides={6} aria-hidden="true" />
          <b>{sneak.dice}d6</b>
        </span>
      )}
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

export function Card({ card, index, count, size, tabbable, onArrow }: { card: TableCard; index: number; count: number; size: CardSize; tabbable: boolean; onArrow(e: KeyboardEvent<HTMLElement>): void }) {
  const play = useCardPlay();
  const lift = useTable((s) => s.lift);
  const onStage = useTable((s) => s.played?.cardId === card.id);
  const asked = useTable((s) => !!s.ask && 'cardId' in s.ask && s.ask.cardId === card.id);
  // the hand that holds its weapon is under the pointer: its cards answer
  const linked = useTable((s) => !!card.itemId && s.lifted === `held:${card.itemId}`);
  const slot = useRef<HTMLLIElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number; on: boolean; id: number } | null>(null);
  const dragged = useRef(false);
  /** Lifted by the pointer or the keyboard; quiet: pressed or dragged, so its plate stays away until the pointer returns. */
  const [lifted, setLifted] = useState(false);
  const [quiet, setQuiet] = useState(false);

  const lean = (e: RPointerEvent<HTMLLIElement>) => {
    const el = slot.current;
    const b = btn.current;
    if (!el || !b || drag.current?.on || e.pointerType === 'touch') return;
    const r = b.getBoundingClientRect();
    const px = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5));
    const py = Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5));
    b.style.setProperty('--ry', `${(px * 13).toFixed(1)}deg`);
    b.style.setProperty('--rx', `${(-py * 8).toFixed(1)}deg`);
    b.style.setProperty('--sx', `${(-px * 7).toFixed(1)}px`);
  };
  const settle = () => {
    const b = btn.current;
    if (!b) return;
    b.style.removeProperty('--ry');
    b.style.removeProperty('--rx');
    b.style.removeProperty('--sx');
  };
  /** Where the plate stands: it never runs off the table's edge. */
  const place = () => {
    const el = slot.current;
    const host = el?.closest('.hand');
    if (!el || !host) return;
    const r = el.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    el.dataset.note = r.left - h.left < 90 ? 'left' : h.right - r.right < 90 ? 'right' : 'mid';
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
      setQuiet(true);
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
  // a weapon attack that carries a spell (a blade cantrip) is known by what the spell adds: that
  // damage type is its picture, bled off the card's edge, and the weapon's own goes to the corner.
  // So three cards of one weapon are three different pictures.
  const hero: ArtSpec = card.art.second ? { mark: { group: 'damage', id: card.art.second } } : card.art;
  const corner = card.art.second ? (card.art.mark?.id ?? null) : null;
  // a card with a choice (Dash, Disengage or Hide; a slot or the ring) asks on the stage: nothing
  // ever slides under the pointer and takes the press meant for the card
  const showNote = lifted && !quiet;
  return (
    <li
      ref={slot}
      className="slot"
      data-size={size}
      data-lift={lifted || undefined}
      data-note-on={showNote || undefined}
      style={{ ['--i' as string]: index, ['--n' as string]: count } as CSSProperties}
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return;
        place();
        setLifted(true);
        lift(card.id);
      }}
      onPointerMove={lean}
      onPointerLeave={() => {
        settle();
        setLifted(false);
        setQuiet(false);
        lift(null);
      }}
    >
      <button
        ref={btn}
        type="button"
        className="tcard"
        data-card={card.id}
        data-size={size}
        data-territory={card.territory ?? undefined}
        data-ability={card.group === 'check' ? card.art.text : undefined}
        data-lane={card.lane}
        data-group={card.group}
        data-playable={card.playable}
        data-dim={card.dimBy ?? undefined}
        data-stage={onStage || undefined}
        data-asked={asked || undefined}
        data-linked={linked || undefined}
        data-mode={mode}
        tabIndex={tabbable ? 0 : -1}
        aria-keyshortcuts={card.hotkey ?? undefined}
        aria-label={`${cardLabel(card)}. ${card.stat ? `${card.stat.value} ${card.stat.label}. ` : ''}${costWords(card)}.${card.playable ? '' : ` Cannot be played now: ${card.whyLong ?? card.why ?? ''}`}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={(e) => {
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          setQuiet(true);
          play(card, { el: e.currentTarget });
          // after a pointer press the card gives up the keyboard, so Enter belongs to the stage
          if (e.detail > 0) e.currentTarget.blur();
        }}
        onFocus={(e) => {
          if (!e.currentTarget.matches(':focus-visible')) return;
          place();
          setLifted(true);
          lift(card.id);
        }}
        onBlur={() => {
          if (slot.current?.matches(':hover')) return;
          setLifted(false);
          lift(null);
        }}
        onKeyDown={onArrow}
      >
        <span className="tcard__lift">
          <i className="tcard__plate" aria-hidden="true" />
          <span className="tcard__face">
            <span className="tcard__poster" aria-hidden="true">
              <i className="tcard__screen" />
              <Art art={hero} size={MARK[size]} tone="spot" className="tcard__mark" />
              {corner && (
                <span className="tcard__second">
                  <Mark group="damage" id={corner} size={size === 'lg' ? 26 : 16} />
                </span>
              )}
              {card.level !== null && card.level > 0 && (
                <span className="tcard__lvl">
                  {Array.from({ length: Math.min(card.level, 9) }, (_, i) => (
                    <i key={i} />
                  ))}
                </span>
              )}
            </span>
            {card.lane !== 'free' && (
              <span className="tcard__cost" data-token={card.lane} aria-hidden="true">
                <Mark group="action" id={card.lane} size={size === 'lg' ? 16 : 12} />
              </span>
            )}
            {o && mode !== 'normal' && (
              <span className="tcard__pool" data-mode={mode} aria-hidden="true">
                {o.flat10 ? <b>10</b> : <PoolMark pool={o.pool} mode={o.mode} size={size === 'lg' ? 16 : 13} />}
              </span>
            )}
            {card.hotkey && <Key>{card.hotkey}</Key>}
            <span className="tcard__body">
              {size === 'lg' && <span className="tcard__kicker">{card.kicker}</span>}
              <b className="tcard__name" data-long={card.name.length > 15 || card.name.split(/[\s-]+/).some((w) => w.length > 10) || undefined} data-xlong={card.name.split(/[\s-]+/).some((w) => w.length > 12) || undefined}>
                {card.name}
              </b>
              {card.options.length > 0 && (
                <span className="tcard__opts" aria-hidden="true">
                  {card.options.map((x) => (
                    <i key={x.id}>{x.label}</i>
                  ))}
                </span>
              )}
              <span className="tcard__foot">
                {card.stat && (
                  <span className="tcard__stat" data-wide={card.stat.value.length > 3 || undefined}>
                    <b>{card.stat.value}</b>
                    <small>{card.stat.label}</small>
                  </span>
                )}
                {card.attack && size === 'lg' ? (
                  <DiceGlyphs spec={card.attack.damage} sneak={card.attack.sneak ? { dice: card.attack.sneak.dice, applies: card.sneak?.applies === true } : null} />
                ) : (
                  card.aside && size !== 'sm' && !card.stat && <span className="tcard__aside">{card.aside.replace(/\s*\+\s*/g, '+')}</span>
                )}
                {(card.sources.length > 0 || card.uses || card.qty !== null) && (
                  <span className="tcard__pips">
                    {card.sources.map((s) => (
                      <SourcePips key={s.id} s={s} tight={card.sources.length > 1 || size === 'sm'} />
                    ))}
                    {card.uses && (
                      <span className="tcard__src" data-kind="uses" title={`${card.uses.name}: ${card.uses.left} of ${card.uses.max} left`}>
                        {Array.from({ length: Math.min(card.uses.max, 5) }, (_, i) => (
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
          </span>
        </span>
      </button>
      <Fn k={card.term ?? undefined} label={cardLabel(card)} className="tcard__fn" />
      <div className="tcard__note" data-territory={card.territory ?? undefined} aria-hidden="true">
        <b className="tcard__note-name">{cardLabel(card)}</b>
        {card.lines.slice(0, 4).map((l, i) => (
          <span key={i} className="tcard__note-line" data-tone={l.tone ?? 'plain'}>
            {l.text}
          </span>
        ))}
        <span className="tcard__note-cost">{costWords(card)}</span>
        {!card.playable && <span className="tcard__note-why">{card.whyLong}</span>}
      </div>
    </li>
  );
}
