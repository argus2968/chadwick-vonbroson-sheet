/**
 * The hand, in three sizes by how often a card is played, each group under the token that pays
 * for it:
 *
 *   the fan        what is in his hands, large and fanned: the attacks his weapons give him. At its
 *                  head stand the two hands themselves (what he holds), joined to the cards they
 *                  produce; at its end lie the piles of what is in a bag (a weapon, potions), which
 *                  spread their contents when pressed.
 *   the clusters   bonus actions and reactions, each hanging from its token
 *   the rank       what else his action can do: cast, act, use
 *
 * Spending a token sinks its cards at once, so what is left to do this turn is what still stands.
 * Out of combat the hand is the scene's checks and no token pays.
 *
 * The hand is one stop for the Tab key; the arrow keys walk the cards by position.
 */
import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useSheet } from '../../store/store';
import { usePlay } from '../view/PlayContext';
import { Mark } from '../seams/marks';
import { Art } from './art';
import { Card, type CardSize } from './Card';
import type { TableCard } from './hand';
import { EndTurn } from './Rail';
import { pressThing, useTable } from './store';
import { gearArt, gearStatus } from './things';

const TOKEN_NAME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction' } as const;
type TokenId = keyof typeof TOKEN_NAME;

/** A turn token: a printed disc that pays for one card of its lane, turned over when it is spent. */
export function TurnToken({ id }: { id: TokenId }) {
  const { live } = usePlay();
  const open = useTable((s) => s.slip?.kind === 'token' && s.slip.id === id);
  const used = live.economy[id];
  const theirs = live.turn.phase === 'theirs';
  // at 0 hit points he is unconscious: no token can be spent, whatever the engine holds
  const locked = live.atZero;
  const words = locked ? (live.fate?.kind === 'dead' ? 'Dead' : 'Down') : used ? 'Used' : theirs && id !== 'reaction' ? 'Their turn' : 'Ready';
  return (
    <button type="button" className="ttoken" data-thing="token" data-token={id} data-used={used} data-locked={locked || undefined} data-open={open || undefined} aria-expanded={open} aria-label={`${TOKEN_NAME[id]}: ${words.toLowerCase()}. What it is and what you can do with it`} onClick={(e) => pressThing('token', id, e.currentTarget)}>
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

const bare = (name: string): string => name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

/** The two hands at the head of the fan: what he holds makes the cards beside it. */
function Hands({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const items = useSheet((s) => s.character.items);
  const lifted = useTable((s) => s.lifted);
  const openId = useTable((s) => (s.slip?.kind === 'gear' ? s.slip.id : null));
  const lift = useTable((s) => s.lift);
  const liftedItem = cards.find((k) => k.id === lifted)?.itemId ?? null;
  const openSlot = useTable((s) => (s.slip?.kind === 'slot' ? s.slip.id : null));
  // a weapon or a shield he carries but does not hold stays beside his hands: nothing leaves the table when it leaves a hand
  const carried = items.filter((i) => 'carried' in i.loc && (i.kind === 'weapon' || i.kind === 'shield')).slice(0, 3);
  return (
    <div className="hands" role="group" aria-label="In your hands">
      {(['main-hand', 'off-hand'] as const).map((slot) => {
        const model = items.find((i) => 'slot' in i.loc && i.loc.slot === slot);
        const it = model ? c.live.items.find((i) => i.id === model.id) : undefined;
        if (!model || !it) {
          return (
            <button key={slot} type="button" className="hslot hslot--empty" data-thing="slot" data-slot={slot} data-open={openSlot === slot || undefined} aria-expanded={openSlot === slot} aria-label={`${slot === 'main-hand' ? 'Main hand' : 'Off hand'}: empty. What can go in it`} onClick={(e) => pressThing('slot', slot, e.currentTarget)}>
              <small>{slot === 'main-hand' ? 'Main hand' : 'Off hand'}</small>
              <i className="hslot__plus" aria-hidden="true" />
              <b>Empty</b>
            </button>
          );
        }
        const status = gearStatus(c, it, model);
        const makes = cards.filter((k) => k.itemId === model.id).map((k) => k.id);
        return (
          <button
            key={slot}
            type="button"
            className="hslot"
            data-thing="gear"
            data-item={model.id}
            data-open={openId === model.id || undefined}
            data-linked={liftedItem === model.id || undefined}
            aria-expanded={openId === model.id}
            aria-label={`${slot === 'main-hand' ? 'Main hand' : 'Off hand'}: ${bare(it.name)}, ${status.text}. What it is doing and what you can do with it`}
            onPointerEnter={() => makes[0] && lift(`held:${model.id}`)}
            onPointerLeave={() => lift(null)}
            onClick={(e) => pressThing('gear', model.id, e.currentTarget)}
          >
            <small>{slot === 'main-hand' ? 'Main hand' : 'Off hand'}</small>
            <span className="hslot__art" aria-hidden="true">
              <Art art={gearArt(it, model)} size={30} tone="spot" />
            </span>
            <b>{bare(it.name)}</b>
          </button>
        );
      })}
      {carried.map((model) => (
        <button key={model.id} type="button" className="hcarried" data-thing="gear" data-item={model.id} data-open={openId === model.id || undefined} aria-expanded={openId === model.id} aria-label={`${bare(model.name)}: carried, not in a hand. What you can do with it`} onClick={(e) => pressThing('gear', model.id, e.currentTarget)}>
          <small>Carried</small>
          <b>{bare(model.name)}</b>
        </button>
      ))}
    </div>
  );
}

/** A bag with cards in it: a pile at the end of the fan. Pressed, it spreads what is inside. */
function Pile({ bagId, cards, active, onArrow }: { bagId: string; cards: TableCard[]; active: string | null; onArrow(e: KeyboardEvent<HTMLElement>): void }) {
  const { live } = usePlay();
  const open = useTable((s) => s.bag === bagId);
  const openBag = useTable((s) => s.openBag);
  const bag = live.items.find((i) => i.id === bagId);
  // a press anywhere else puts the pile back
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest('.pile, .tray')) return;
      openBag(null);
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [open, openBag]);
  const name = bare(bag?.name ?? 'Bag');
  return (
    <li className="pile-slot">
      <button type="button" className="pile" data-open={open || undefined} aria-expanded={open} aria-label={`${name}: ${cards.length} ${cards.length === 1 ? 'card' : 'cards'} inside. Press to spread them`} onClick={() => openBag(open ? null : bagId)}>
        <i className="pile__under pile__under--2" aria-hidden="true" />
        <i className="pile__under" aria-hidden="true" />
        <span className="pile__face">
          <span className="pile__art" aria-hidden="true">
            <Art art={{ glyph: 'bag' }} size={30} tone="spot" />
          </span>
          <b className="pile__count">{cards.length}</b>
          <span className="pile__name">In the {name}</span>
          {/* what is in it is read off the pile, before it is opened */}
          <span className="pile__list">
            {cards.slice(0, cards.length > 4 ? 3 : 4).map((k) => (
              <i key={k.id}>{k.name}</i>
            ))}
            {cards.length > 4 && <i>and {cards.length - 3} more</i>}
          </span>
        </span>
      </button>
      {open && (
        <ul className="tray" aria-label={`In the ${name}`}>
          {cards.map((card, i) => (
            <Card key={card.id} card={card} index={i} count={cards.length} size="md" tabbable={card.id === active} onArrow={onArrow} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Cards({ cards, size, label, active, setActive, onArrow, className }: { cards: TableCard[]; size: CardSize; label: string; active: string | null; setActive(id: string): void; onArrow(e: KeyboardEvent<HTMLElement>): void; className?: string }) {
  return (
    <ul
      className={`lane__cards ${className ?? ''}`}
      data-size={size}
      data-n={cards.length}
      style={{ ['--fit' as string]: cards.length } as CSSProperties}
      aria-label={label}
      onFocus={(e) => {
        const id = (e.target as HTMLElement).dataset.card;
        if (id) setActive(id);
      }}
    >
      {cards.map((card, i) => (
        <Card key={card.id} card={card} index={i} count={cards.length} size={size} tabbable={card.id === active} onArrow={onArrow} />
      ))}
    </ul>
  );
}

export function Lanes({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live } = c;
  const [picked, setPicked] = useState<string | null>(null);
  // the hand is one tab stop: the card the keyboard was last on, else the first that can be played
  const active = cards.some((k) => k.id === picked) ? picked : (cards.find((k) => k.playable)?.id ?? cards[0]?.id ?? null);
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
  const share = { active, setActive: setPicked, onArrow };
  if (live.tab !== 'combat') {
    return (
      <section className="hand hand--scene" data-scene={live.tab} aria-label="Hand">
        <div className="lane" data-lane="free">
          <Cards cards={cards} size="lg" label="Checks" {...share} className="fan" />
        </div>
      </section>
    );
  }
  const theirs = live.turn.phase === 'theirs';
  const dim = (lane: TokenId) => live.economy[lane] || (theirs && lane !== 'reaction') || live.atZero;
  const inBag = cards.filter((k) => k.bagId);
  const bags = [...new Set(inBag.map((k) => k.bagId!))];
  const out = cards.filter((k) => !k.bagId);
  const attacks = out.filter((k) => k.lane === 'action' && k.group === 'attack');
  const rank = out.filter((k) => k.lane === 'action' && k.group !== 'attack');
  const bonus = out.filter((k) => k.lane === 'bonus');
  const reactions = out.filter((k) => k.lane === 'reaction');
  return (
    <section className="hand" data-scene="combat" data-phase={live.turn.phase} data-down={live.atZero || undefined} aria-label="Hand">
      <div className="lane lane--fan" data-lane="action" data-used={live.economy.action || undefined} data-dim={dim('action') || undefined}>
        <header className="lane__head">
          <TurnToken id="action" />
          <span className="lane__hint" aria-hidden="true">
            {live.economy.action ? 'Spent this turn' : 'One card'}
          </span>
          <span className="lane__rule" aria-hidden="true" />
          <MoveToken />
          <EndTurn />
        </header>
        <div className="fanrow">
          <Hands cards={cards} />
          <i className="fanrow__bracket" aria-hidden="true" />
          <ul
            className="lane__cards fan"
            data-size="lg"
            data-n={attacks.length + bags.length}
            style={{ ['--fit' as string]: attacks.length + bags.length } as CSSProperties}
            aria-label="Action: attacks"
            onFocus={(e) => {
              const id = (e.target as HTMLElement).dataset.card;
              if (id) setPicked(id);
            }}
          >
            {attacks.map((card, i) => (
              <Card key={card.id} card={card} index={i} count={attacks.length} size="lg" tabbable={card.id === active} onArrow={onArrow} />
            ))}
            {bags.map((id) => (
              <Pile key={id} bagId={id} cards={inBag.filter((k) => k.bagId === id)} active={active} onArrow={onArrow} />
            ))}
          </ul>
        </div>
      </div>
      <div className="hand__side">
        {bonus.length > 0 && (
          <div className="lane lane--cluster" data-lane="bonus" data-used={live.economy.bonus || undefined} data-dim={dim('bonus') || undefined}>
            <header className="lane__head">
              <TurnToken id="bonus" />
            </header>
            <Cards cards={bonus} size="md" label="Bonus action" {...share} />
          </div>
        )}
        {reactions.length > 0 && (
          <div className="lane lane--cluster" data-lane="reaction" data-used={live.economy.reaction || undefined} data-dim={dim('reaction') || undefined} data-lit={(theirs && !live.economy.reaction && !live.atZero) || undefined}>
            <header className="lane__head">
              <TurnToken id="reaction" />
            </header>
            <Cards cards={reactions} size="md" label="Reaction" {...share} />
          </div>
        )}
      </div>
      {rank.length > 0 && (
        <div className="lane lane--rank" data-lane="action" data-used={live.economy.action || undefined} data-dim={dim('action') || undefined}>
          <span className="lane__tag" aria-hidden="true">
            <Mark group="action" id="action" size={12} /> Your action can also cast, act or use
          </span>
          <Cards cards={rank} size="sm" label="Action: cast, act, use" {...share} />
        </div>
      )}
    </section>
  );
}
