/**
 * CardHand: Unified single-row full-size fanned Card Hand dock.
 * - Smart Deck Tabs (Ready · Actions · Bonus · Reactions · Spells · Bag & Items) scale Lv 1–20
 * - Auto-focuses Reactions during incoming enemy attacks with live outcome surge banners
 * - Individual card rendering & drag-to-foe physics live in ArenaCard.tsx
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { useIncoming } from '../table/Event';
import type { TableCard } from '../table/hand';
import { useTable } from '../table/store';
import { ArenaCard, type SurgeInfo } from './ArenaCard';
import { TurnToken } from './primitives';

export type DeckTab = 'ready' | 'action' | 'bonus' | 'reaction' | 'spell' | 'bag';

export function CardHand({ cards }: { cards: TableCard[] }) {
  const { live } = usePlay();
  const ask = useTable((s) => s.ask);
  const incomingState = useTable((s) => s.incoming);
  const incomingCtrl = useIncoming();
  const isIncoming = ask?.kind === 'incoming' || incomingState.roll !== '' || incomingState.damage !== '';

  const [deck, setDeck] = useState<DeckTab>('ready');
  const [spellLvl, setSpellLvl] = useState<number | 'all'>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Auto-switch deck to Reactions when an incoming attack opens or enemy turn starts, back to Ready on your turn
  const prevIncoming = useRef(isIncoming);
  const prevPhase = useRef(live.turn.phase);
  useEffect(() => {
    if (live.tab !== 'combat') return;
    if (isIncoming && !prevIncoming.current) {
      setDeck('reaction');
    } else if (!isIncoming && prevIncoming.current && live.turn.phase === 'mine') {
      setDeck('ready');
    } else if (live.turn.phase !== prevPhase.current) {
      setDeck(live.turn.phase === 'theirs' ? 'reaction' : 'ready');
    }
    prevIncoming.current = isIncoming;
    prevPhase.current = live.turn.phase;
  }, [isIncoming, live.turn.phase, live.tab]);

  // Categorize cards cleanly (universal Lv 1–20 scaling)
  const buckets = useMemo(() => {
    const out = cards.filter((k) => !k.bagId);
    const bag = cards.filter((k) => !!k.bagId || k.group === 'use');
    const actions = out.filter((k) => k.lane === 'action');
    const bonus = out.filter((k) => k.lane === 'bonus');
    const reactions = out.filter((k) => k.lane === 'reaction');
    const spells = cards.filter((k) => k.level !== null);

    // Ready hand: up to 7 high-signal full-size cards (fits cleanly on 1280px with zero clipping)
    const attacks = actions.filter((k) => k.group === 'attack');
    const readyAttacks = attacks.filter((k) => k.dimBy !== 'own');
    const leadAttacks = (readyAttacks.length > 0 ? readyAttacks : attacks).slice(0, 4);
    const sortedBonus = [...bonus].sort((a, b) => Number(b.playable) - Number(a.playable));
    const leadBonus = sortedBonus.slice(0, 2);
    const leadReact = reactions.slice(0, live.turn.phase === 'theirs' ? 3 : 1);
    const ready: TableCard[] = [];
    for (const k of [...leadAttacks, ...leadBonus, ...leadReact]) {
      if (ready.length >= 7) break;
      if (!ready.some((x) => x.id === k.id)) ready.push(k);
    }
    if (ready.length < 5) {
      for (const k of actions) {
        if (ready.length >= 7) break;
        if (!ready.some((x) => x.id === k.id)) ready.push(k);
      }
    }

    const spellLevels = [...new Set(spells.map((s) => s.level!).filter((l) => l >= 0))].sort((a, b) => a - b);

    return { ready, action: actions, bonus, reaction: reactions, spell: spells, bag, spellLevels };
  }, [cards, live.turn.phase]);

  const visibleCards = useMemo(() => {
    if (live.tab !== 'combat') return cards;
    if (deck === 'spell') {
      return spellLvl === 'all' ? buckets.spell : buckets.spell.filter((s) => s.level === spellLvl);
    }
    return buckets[deck];
  }, [live.tab, cards, deck, buckets, spellLvl]);

  // Compute surge banner for reaction cards during an active incoming enemy roll
  const surgeFor = (card: TableCard): SurgeInfo | null => {
    if (!isIncoming || card.lane !== 'reaction' || live.economy.reaction) return null;
    if (card.play.kind !== 'reaction' && card.play.kind !== 'reaction-attack') return null;
    const reactId = card.play.id;
    const opt = incomingCtrl.defense.options.find((o) => o.id === reactId);
    if (!opt || opt.unavailable) return null;
    if (opt.outcome.kind === 'miss') {
      return {
        label: `BLOCKS · ${opt.note.toUpperCase()}`,
        tone: 'good',
        onResolve: () => incomingCtrl.resolve(opt.id),
      };
    }
    if (opt.outcome.kind === 'take') {
      return {
        label: `HALVES → TAKE ${opt.outcome.amount}`,
        tone: 'good',
        onResolve: () => incomingCtrl.resolve(opt.id),
      };
    }
    return null;
  };

  const activeId = visibleCards.some((k) => k.id === picked)
    ? picked
    : (visibleCards.find((k) => k.playable)?.id ?? visibleCards[0]?.id ?? null);

  const onArrow = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const host = e.currentTarget.closest('.ahand__fan');
    if (!host) return;
    const all = [...host.querySelectorAll<HTMLElement>('.acard')];
    const at = all.indexOf(e.currentTarget as HTMLElement);
    if (at < 0) return;
    const next = all[(at + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  const TABS: { id: DeckTab; label: string; icon: string; count: number }[] = [
    { id: 'ready', label: 'Ready', icon: 'spark', count: buckets.ready.length },
    { id: 'action', label: 'Actions', icon: 'sword', count: buckets.action.length },
    { id: 'bonus', label: 'Bonus', icon: 'bolt', count: buckets.bonus.length },
    { id: 'reaction', label: 'Reactions', icon: 'shield', count: buckets.reaction.length },
    { id: 'spell', label: 'Spells', icon: 'book', count: buckets.spell.length },
    { id: 'bag', label: 'Bag & Items', icon: 'bag', count: buckets.bag.length },
  ];

  return (
    <section
      className="ahand hand"
      data-scene={live.tab}
      data-phase={live.turn.phase}
      data-incoming={isIncoming || undefined}
      data-down={live.atZero || undefined}
      aria-label="Action hand"
    >
      <div className="ahand__bar">
        {live.tab === 'combat' ? (
          <>
            <div className="deck-tabs" role="tablist" aria-label="Card deck filter">
              {TABS.filter((t) => t.id === 'ready' || t.count > 0).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="deck-tab"
                  data-deck={t.id}
                  data-alert={t.id === 'reaction' && isIncoming ? 'true' : undefined}
                  aria-selected={deck === t.id}
                  onClick={() => {
                    sfx('click');
                    setDeck(t.id);
                  }}
                >
                  <span className="deck-tab__ico" aria-hidden="true">
                    <Icon name={t.icon} size={12} />
                  </span>
                  <b>{t.label}</b>
                  <em>{t.count}</em>
                </button>
              ))}
            </div>

            {deck === 'spell' && buckets.spellLevels.length > 1 && (
              <div className="spell-lvls" role="group" aria-label="Spell level filter">
                <button
                  type="button"
                  className="slvl"
                  aria-pressed={spellLvl === 'all'}
                  onClick={() => setSpellLvl('all')}
                >
                  All
                </button>
                {buckets.spellLevels.map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    className="slvl"
                    aria-pressed={spellLvl === lv}
                    onClick={() => setSpellLvl(lv)}
                  >
                    {lv === 0 ? 'Cantrip' : `Lv ${lv}`}
                  </button>
                ))}
              </div>
            )}

            <div className="ahand__tokens" role="group" aria-label="Turn economy tokens">
              <TurnToken id="action" />
              <TurnToken id="bonus" />
              <TurnToken id="reaction" />
            </div>
          </>
        ) : (
          <div className="ahand__scene-bar">
            <span className="ahand__scene-cap">
              <Icon name="spark" size={12} />
              <span>{live.tab === 'explore' ? 'Exploration & Field Checks' : 'Social & Intrigue Checks'}</span>
            </span>
            <span className="ahand__scene-hint">Click any card, drag to the mat, or press its hotkey</span>
          </div>
        )}
      </div>

      <div className="ahand__scroll">
        <ul
          key={`${live.tab}-${deck}-${spellLvl}`}
          className="ahand__fan"
          data-n={visibleCards.length}
          aria-label={live.tab === 'combat' ? `${deck} cards` : `${live.tab} checks`}
          onFocus={(e) => {
            const id = (e.target as HTMLElement).dataset.card;
            if (id) setPicked(id);
          }}
          onPointerLeave={() => setHoveredIndex(null)}
        >
          {visibleCards.map((card, i) => (
            <ArenaCard
              key={card.id}
              card={card}
              index={i}
              count={visibleCards.length}
              hoveredIndex={hoveredIndex}
              onHoverIndex={setHoveredIndex}
              tabbable={card.id === activeId}
              surge={surgeFor(card)}
              onArrow={onArrow}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}
