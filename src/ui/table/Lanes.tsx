/**
 * The hand, laid out by what pays for a card: the action lane (attacks first, then what he can
 * cast, use or do with his action), the bonus lane and the reaction lane, each under the token that
 * pays for it. Spending a token turns its whole lane to a line screen at once, so what is left to
 * do this turn is what is still printed in full. Out of combat the hand is the scene's checks and
 * no token pays.
 *
 * The hand is one stop for the Tab key; the arrow keys walk the cards by position.
 */
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePlay } from '../view/PlayContext';
import { Mark } from '../seams/marks';
import { ExploreNotes, SocialNotes } from '../play/combat/Scenes';
import { Card } from './Card';
import type { Lane, TableCard } from './hand';
import { pressThing, useTable } from './store';

const TOKEN_NAME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction' } as const;
type TokenId = keyof typeof TOKEN_NAME;

/** A turn token: a printed disc that pays for one card of its lane, turned over when it is spent. */
export function TurnToken({ id }: { id: TokenId }) {
  const { live } = usePlay();
  const open = useTable((s) => s.slip?.kind === 'token' && s.slip.id === id);
  const used = live.economy[id];
  const theirs = live.turn.phase === 'theirs';
  const words = used ? 'Used' : theirs && id !== 'reaction' ? 'Their turn' : 'Ready';
  return (
    <button type="button" className="ttoken" data-thing="token" data-token={id} data-used={used} data-open={open || undefined} aria-expanded={open} aria-label={`${TOKEN_NAME[id]}: ${words.toLowerCase()}. What it is and what you can do with it`} onClick={(e) => pressThing('token', id, e.currentTarget)}>
      <span className="ttoken__coin" aria-hidden="true">
        <span className="ttoken__face ttoken__face--up">
          <Mark group="action" id={id} size={24} />
        </span>
        <span className="ttoken__face ttoken__face--down">
          <Mark group="action" id={id} size={24} />
        </span>
      </span>
      <span className="ttoken__words">
        <b>{TOKEN_NAME[id]}</b>
        <small>{words}</small>
      </span>
    </button>
  );
}

/** How he moves this turn, as a token beside the action: the speed, and the way of moving. */
function MoveToken() {
  const { view, live, speed } = usePlay();
  const open = useTable((s) => s.slip?.kind === 'move');
  const mode = view.vitals.moveModes.find((m) => m.id === live.moveMode);
  return (
    <button type="button" className="ttoken ttoken--move" data-thing="move" data-zero={speed.zero || undefined} data-open={open || undefined} aria-expanded={open} aria-label={`Movement: ${speed.value} ${speed.unit}${speed.reason ? `. ${speed.reason}` : ''}. How you move and what you can change`} onClick={(e) => pressThing('move', 'move', e.currentTarget)}>
      <span className="ttoken__coin ttoken__coin--move" aria-hidden="true">
        <Mark group="move" id={speed.zero ? 'walk' : (mode?.type ?? 'walk')} size={22} />
      </span>
      <span className="ttoken__words">
        <b>
          {speed.value} <i>ft</i>
        </b>
        <small>{speed.zero ? (speed.reason ?? 'No movement') : (mode?.note ?? 'Movement')}</small>
      </span>
    </button>
  );
}

const LANE_HINT = { action: 'One of these', bonus: 'One of these', reaction: 'One, on any turn', free: '' } as const;

function LaneBlock({ lane, cards, active, setActive, onArrow, children }: { lane: Lane; cards: TableCard[]; active: string | null; setActive(id: string): void; onArrow(e: KeyboardEvent<HTMLElement>): void; children?: ReactNode }) {
  const { live } = usePlay();
  if (cards.length === 0 && lane !== 'action') return null;
  const used = lane !== 'free' && live.economy[lane];
  const theirs = live.turn.phase === 'theirs';
  const dim = lane !== 'free' && (used || (theirs && lane !== 'reaction') || live.atZero);
  return (
    <div className="lane" data-lane={lane} data-used={used || undefined} data-dim={dim || undefined} data-lit={(lane === 'reaction' && theirs && !used) || undefined}>
      {lane !== 'free' && (
        <header className="lane__head">
          <TurnToken id={lane} />
          <span className="lane__hint" aria-hidden="true">
            {used ? 'Spent this turn' : LANE_HINT[lane]}
          </span>
          <span className="lane__rule" aria-hidden="true" />
          {children}
        </header>
      )}
      {rowsOf(lane, cards).map((row) => (
        <div key={row.id} className="lane__row" data-row={row.id} data-n={row.cards.length}>
          {row.label && (
            <span className="lane__tag" aria-hidden="true">
              {row.label}
            </span>
          )}
          <ul
            className="lane__cards"
            aria-label={lane === 'free' ? 'Checks' : `${TOKEN_NAME[lane]}: ${row.label ?? 'cards'}`}
            onFocus={(e) => {
              const id = (e.target as HTMLElement).dataset.card;
              if (id) setActive(id);
            }}
          >
            {row.cards.map((card, i) => (
              <Card key={card.id} card={card} index={i} tabbable={card.id === active} onArrow={onArrow} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The rows of a lane: the action lane is laid out by what a card is (attack, cast or act, use); the others are one row. */
function rowsOf(lane: Lane, cards: TableCard[]): { id: string; label: string | null; cards: TableCard[] }[] {
  if (lane !== 'action') return [{ id: lane, label: null, cards }];
  const rows = [
    { id: 'attack', label: 'Attack', cards: cards.filter((k) => k.group === 'attack') },
    { id: 'cast', label: 'Cast · act', cards: cards.filter((k) => k.group === 'cast' || k.group === 'move') },
    { id: 'use', label: 'Use', cards: cards.filter((k) => k.group === 'use') },
  ].filter((r) => r.cards.length > 0);
  const rest = cards.filter((k) => !['attack', 'cast', 'move', 'use'].includes(k.group));
  if (rest.length) rows.push({ id: 'more', label: 'More', cards: rest });
  return rows;
}

export function Lanes({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live } = c;
  const [picked, setPicked] = useState<string | null>(null);
  // the hand is one tab stop: the card the keyboard was last on, else the first that can be played
  const active = cards.some((k) => k.id === picked) ? picked : (cards.find((k) => k.playable)?.id ?? cards[0]?.id ?? null);
  const by = (lane: Lane) => cards.filter((k) => k.lane === lane);
  // arrow keys walk the cards by position, across the lanes
  const onArrow = (e: KeyboardEvent<HTMLElement>) => {
    const dir = e.key === 'ArrowRight' ? [1, 0] : e.key === 'ArrowLeft' ? [-1, 0] : e.key === 'ArrowDown' ? [0, 1] : e.key === 'ArrowUp' ? [0, -1] : null;
    const from = e.currentTarget;
    const host = from.closest('.hand');
    if (!dir || !host) return;
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let bestD = Infinity;
    for (const el of host.querySelectorAll<HTMLElement>('.tcard')) {
      if (el === from) continue;
      const b = el.getBoundingClientRect();
      const dx = b.x + b.width / 2 - (a.x + a.width / 2);
      const dy = b.y + b.height / 2 - (a.y + a.height / 2);
      const along = dx * dir[0]! + dy * dir[1]!;
      const across = Math.abs(dx * dir[1]!) + Math.abs(dy * dir[0]!);
      if (along < 8) continue;
      const dist = along + across * 2.5;
      if (dist < bestD) {
        bestD = dist;
        best = el;
      }
    }
    if (!best) return;
    e.preventDefault();
    best.focus();
  };
  if (live.tab !== 'combat') {
    return (
      <section className="hand hand--scene" data-scene={live.tab} aria-label="Hand">
        <LaneBlock lane="free" cards={cards} active={active} setActive={setPicked} onArrow={onArrow} />
        {live.tab === 'explore' ? <ExploreNotes /> : <SocialNotes />}
      </section>
    );
  }
  return (
    <section className="hand" data-scene="combat" data-phase={live.turn.phase} aria-label="Hand">
      <LaneBlock lane="action" cards={by('action')} active={active} setActive={setPicked} onArrow={onArrow}>
        <MoveToken />
      </LaneBlock>
      <div className="hand__side">
        <LaneBlock lane="bonus" cards={by('bonus')} active={active} setActive={setPicked} onArrow={onArrow} />
        <LaneBlock lane="reaction" cards={by('reaction')} active={active} setActive={setPicked} onArrow={onArrow} />
      </div>
    </section>
  );
}
