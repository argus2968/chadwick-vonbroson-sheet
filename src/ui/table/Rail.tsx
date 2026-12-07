/**
 * The rail between the stage and the hand: which scene is on the table, the boons he holds in
 * reserve, and the turn itself.
 *
 * A boon is a pool of uses that no card and no worn thing carries on its own face: luck, a feature
 * that mends a failed roll, spell slots, Inspiration. Each is a token. While a roll it can change
 * is on the stage the token is lit and a press spends it on that roll, in front of him; otherwise
 * a press opens its slip (what it is, what he can do with it).
 *
 * End turn writes the turn's one line for the DM and copies it; then the table is on the other
 * side's turn (reactions stay live, an incoming attack is typed on the stage) until his turn starts.
 */
import { useMemo } from 'react';
import { usePlay } from '../view/PlayContext';
import type { Pool } from '../view/types';
import { Key } from '../primitives/kit';
import { punch } from '../seams/fx';
import { territoryOfPool } from '../theme/territory';
import { Art, type ArtSpec } from './art';
import { artOfEffects, type TableCard } from './hand';
import { pressThing, useTable } from './store';
import { boostsFor, passed } from './verdict';

/** The pools that stand on the rail: every pool no card and no worn item shows as its own. */
export function boonPools(pools: readonly Pool[], cards: readonly TableCard[], itemTerms: ReadonlySet<string>): Pool[] {
  const onCard = new Set(cards.map((k) => k.uses?.poolId).filter((id): id is string => !!id));
  const lettered = new Set(pools.filter((p) => p.pips).map((p) => p.term));
  return pools.filter((p) => !p.pips && p.kind !== 'storage' && !lettered.has(p.term) && !onCard.has(p.id) && !(p.term && itemTerms.has(p.term)));
}

const poolArt = (p: Pool): ArtSpec => (p.kind === 'slots' ? { mark: { group: 'situation', id: 'concentration' } } : artOfEffects(p.tags, undefined, { glyph: 'star' }));

export function Rail({ cards, dc }: { cards: TableCard[]; dc: number | null }) {
  const c = usePlay();
  const { view, live, act } = c;
  const openSlip = useTable((s) => s.openSlip);
  const slip = useTable((s) => s.slip);
  const itemTerms = useMemo(() => new Set(live.items.filter((i) => i.where.at === 'worn' || i.where.at === 'carried' || i.where.at === 'skin').map((i) => i.term ?? `item:${i.id}`)), [live.items]);
  const boons = boonPools(view.pools, cards, itemTerms);
  const r = live.lastRoll;
  const lit = r?.kind === 'd20' ? boostsFor(c, r, passed(c, r, dc) === false) : [];
  const combat = live.tab === 'combat';
  const theirs = live.turn.phase === 'theirs';
  const nothingLeft = combat && !theirs && live.economy.action && live.economy.bonus;
  const insp = live.rollBar.options.find((o) => o.id === 'inspiration');
  return (
    <div className="trail" role="group" aria-label="The turn">
      <div className="boons" role="group" aria-label="What you hold in reserve">
        {boons.map((p) => {
          const boost = lit.find((b) => b.poolId === p.id);
          const left = live.pools[p.id] ?? 0;
          const territory = territoryOfPool(p, view);
          const open = slip?.kind === 'pool' && slip.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className="boon"
              data-territory={territory ?? undefined}
              data-thing="pool"
              data-pool={p.id}
              data-lit={boost ? 'true' : undefined}
              data-spent={left === 0 || undefined}
              data-open={open || undefined}
              aria-expanded={open}
              aria-keyshortcuts={boost?.hotkey}
              aria-label={boost ? `${p.name}: spend one on the roll on the stage. ${left} of ${p.max} left` : `${p.name}: ${left} of ${p.max} left. What it is and what you can do with it`}
              onClick={(e) => {
                if (boost) {
                  punch(e.currentTarget, 'press');
                  openSlip(null);
                  act.boostRoll(boost.id);
                } else pressThing('pool', p.id, e.currentTarget);
              }}
            >
              <span className="boon__coin" aria-hidden="true">
                <Art art={poolArt(p)} size={17} tone="key" />
              </span>
              <span className="boon__words">
                <b>{p.name.replace(/\s*\((\d\w\w)\)$/, ' $1').replace(/^Sorcerer |^Spell /, '')}</b>
                <span className="boon__pips" data-kind={p.kind === 'slots' ? 'gem' : 'disc'} aria-hidden="true">
                  {Array.from({ length: Math.min(p.max, 8) }, (_, i) => (
                    <i key={i} data-spent={i >= left || undefined} />
                  ))}
                  {p.max > 8 && <em>{left}</em>}
                </span>
              </span>
              {boost?.hotkey && <Key>{boost.hotkey}</Key>}
            </button>
          );
        })}
        {insp && !insp.absent && (
          <button
            type="button"
            className="boon boon--insp"
            data-territory="tempo"
            data-thing="effect"
            data-pool="inspiration"
            data-spent={!live.inspiration || undefined}
            data-armed={(live.inspiration && live.rollBar.value === 'inspiration') || undefined}
            data-open={(slip?.kind === 'effect' && slip.id === 'inspiration') || undefined}
            aria-expanded={slip?.kind === 'effect' && slip.id === 'inspiration'}
            aria-label={`Inspiration: ${live.inspiration ? 'held' : 'none'}. What it is and what you can do with it`}
            onClick={(e) => pressThing('effect', 'inspiration', e.currentTarget)}
          >
            <span className="boon__coin" aria-hidden="true">
              <Art art={{ mark: { group: 'situation', id: 'inspiration' } }} size={17} tone="key" />
            </span>
            <span className="boon__words">
              <b>Inspiration</b>
              <span className="boon__pips" aria-hidden="true">
                <i data-spent={!live.inspiration || undefined} />
              </span>
            </span>
          </button>
        )}
      </div>
      {combat && (
        <button
          type="button"
          className="endturn"
          data-phase={live.turn.phase}
          data-ready={nothingLeft || undefined}
          aria-keyshortcuts="N"
          onClick={(e) => {
            punch(e.currentTarget, 'press');
            useTable.getState().clearStage();
            useTable.getState().setIncoming({ roll: '', damage: '' });
            if (theirs) act.startTurn();
            else void act.endTurn();
          }}
        >
          <b>{theirs ? 'Start your turn' : 'End turn'}</b>
          <small>{theirs ? 'tokens back' : 'one line for the DM'}</small>
          <Key>N</Key>
        </button>
      )}
    </div>
  );
}
