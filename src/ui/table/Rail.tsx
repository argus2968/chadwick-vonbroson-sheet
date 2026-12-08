/**
 * The rail between the stage and the hand: which scene is on the table, and the turn itself.
 * The boons he holds in reserve stand on the YOU plate (Situation.tsx), beside the dice they can
 * change.
 *
 * A boon is a pool of uses that no card and no worn thing carries on its own face: luck, a feature
 * that mends a failed roll, spell slots, Inspiration. Each is a token. While a roll it can change
 * is on the stage (and its dice have landed) the token is lit and a press spends it on that roll,
 * in front of him; otherwise a press opens its slip (what it is, what he can do with it).
 *
 * End turn writes the turn's one line for the DM and copies it; then the table is on the other
 * side's turn (reactions stay live, an incoming attack is typed on the stage) until his turn starts.
 */
import { useMemo, type CSSProperties } from 'react';
import { setRollOriginFromEl } from '../gpu/rollOrigin';
import { playAdapter } from '../view/adapter';
import { usePlay } from '../view/PlayContext';
import type { Pool } from '../view/types';
import { Key } from '../primitives/kit';
import { punch } from '../seams/fx';
import { territoryOfPool } from '../theme/territory';
import { useMoment } from '../play/combat/moment';
import { Art, type ArtSpec } from './art';
import { artOfEffects, type TableCard } from './hand';
import { pressThing, useTable } from './store';
import { boostsFor, passed } from './verdict';

/** The pools that stand in reserve: every pool no card and no worn item shows as its own. */
export function boonPools(pools: readonly Pool[], cards: readonly TableCard[], itemTerms: ReadonlySet<string>): Pool[] {
  const onCard = new Set(cards.map((k) => k.uses?.poolId).filter((id): id is string => !!id));
  const lettered = new Set(pools.filter((p) => p.pips).map((p) => p.term));
  return pools.filter((p) => !p.pips && p.kind !== 'storage' && !lettered.has(p.term) && !onCard.has(p.id) && !(p.term && itemTerms.has(p.term)));
}

const poolArt = (p: Pool): ArtSpec => (p.kind === 'slots' ? { mark: { group: 'situation', id: 'concentration' } } : artOfEffects(p.tags, undefined, { glyph: 'star' }));

export function Boons({ cards, dc }: { cards: TableCard[]; dc: number | null }) {
  const c = usePlay();
  const { view, live, act } = c;
  const openSlip = useTable((s) => s.openSlip);
  const slip = useTable((s) => s.slip);
  const rolling = useTable((s) => s.rolling);
  const itemTerms = useMemo(() => new Set(live.items.filter((i) => i.where.at === 'worn' || i.where.at === 'carried' || i.where.at === 'skin').map((i) => i.term ?? `item:${i.id}`)), [live.items]);
  const boons = boonPools(view.pools, cards, itemTerms);
  const r = live.lastRoll;
  // nothing lights before the total has landed
  const lit = r?.kind === 'd20' && !rolling ? boostsFor(c, r, passed(c, r, dc) === false) : [];
  const insp = live.rollBar.options.find((o) => o.id === 'inspiration');
  const inspArmed = live.inspiration && (live.rules.inspirationAuto || live.rollBar.value === 'inspiration');
  /** A pool as chips in a rack: one chip a use, an empty socket where one was spent; the front chip carries its mark. */
  const chips = (max: number, left: number, art: ArtSpec) => {
    const shown = Math.min(max, 5);
    const have = Math.min(left, shown);
    return (
      <span className="boon__stack" data-n={shown} aria-hidden="true">
        {Array.from({ length: shown }, (_, i) => (
          <i key={i} className="chip" data-spent={i >= have || undefined}>
            {i === have - 1 && <Art art={art} size={15} tone="key" />}
          </i>
        ))}
        {max > 5 && <em>{left}</em>}
      </span>
    );
  };
  return (
    <div className="boons" role="group" aria-label="What you hold in reserve" style={{ ['--n' as string]: boons.length + (insp && !insp.absent ? 1 : 0) } as CSSProperties}>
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
                setRollOriginFromEl(e.currentTarget, boost.id);
                punch(e.currentTarget, 'press');
                openSlip(null);
                act.boostRoll(boost.id);
              } else pressThing('pool', p.id, e.currentTarget);
            }}
          >
            {chips(p.max, left, poolArt(p))}
            <b className="boon__name">{p.name.replace(/\s*\((\d\w\w)\)$/, ' $1').replace(/^Sorcerer |^Spell /, '')}</b>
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
          data-armed={inspArmed || undefined}
          data-open={(slip?.kind === 'effect' && slip.id === 'inspiration') || undefined}
          aria-expanded={slip?.kind === 'effect' && slip.id === 'inspiration'}
          aria-pressed={live.inspiration && !live.rules.inspirationAuto ? live.rollBar.value === 'inspiration' : undefined}
          aria-label={
            !live.inspiration
              ? 'Inspiration: none. What it is and what you can do with it'
              : live.rules.inspirationAuto
                ? 'Inspiration: held; your next roll takes it. What it is and what you can do with it'
                : live.rollBar.value === 'inspiration'
                  ? 'Inspiration: on your next roll. Press to take it off'
                  : 'Inspiration: held. Press to use it on your next roll'
          }
          onClick={(e) => {
            // he chooses the roll: one press arms it for the next roll, a second takes it off again
            if (live.inspiration && !live.rules.inspirationAuto) {
              punch(e.currentTarget, 'press');
              openSlip(null);
              act.setRollBar(live.rollBar.value === 'inspiration' ? 'normal' : 'inspiration');
            } else pressThing('effect', 'inspiration', e.currentTarget);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            pressThing('effect', 'inspiration', e.currentTarget);
          }}
        >
          {chips(1, live.inspiration ? 1 : 0, { mark: { group: 'situation', id: 'inspiration' } })}
          <b className="boon__name">Inspiration</b>
          {inspArmed && <small className="boon__note">next roll</small>}
        </button>
      )}
    </div>
  );
}

/** Ends or starts the turn: the stage is cleared, and what was left on the target goes with a new turn. */
export function pressTurn(theirs: boolean, act: { startTurn(): void; endTurn(flavor?: string): Promise<boolean> }): void {
  const table = useTable.getState();
  table.clearStage();
  table.setIncoming({ roll: '', damage: '' });
  // the disc goes back to rest with the turn: a spell's name from last turn is not this turn's news
  useMoment.getState().clear();
  if (theirs) {
    table.setRider(null);
    table.setCloakByHand(false);
    table.setTurnFlavor('');
    act.startTurn();
  } else {
    const flavor = table.turnFlavor.trim();
    if (flavor) table.setTurnFlavor('');
    // the turn's one line is shown on the stage as it goes to the clipboard, before their turn begins
    void act.endTurn(flavor || undefined).then((copied) => {
      const text = playAdapter().getController().dmText;
      if (text) useTable.getState().end({ stamp: copied ? 'Copied for the DM' : 'For the DM', tone: 'good', text });
    });
  }
}

/** The turn's own press: End turn, then Start your turn. It stands at the head of the hand, beside the tokens it brings back. */
export function EndTurn() {
  const { live, act } = usePlay();
  if (live.tab !== 'combat') return null;
  const theirs = live.turn.phase === 'theirs';
  const nothingLeft = !theirs && live.economy.action && live.economy.bonus;
  return (
    <button
      type="button"
      className="endturn"
      data-phase={live.turn.phase}
      data-ready={nothingLeft || undefined}
      disabled={live.fate?.kind === 'dead'}
      aria-keyshortcuts="N"
      onClick={(e) => {
        punch(e.currentTarget, 'press');
        pressTurn(theirs, act);
      }}
    >
      <b>{theirs ? 'Start your turn' : 'End turn'}</b>
      <small>{theirs ? 'tokens back' : 'one line for the DM'}</small>
      <Key>N</Key>
    </button>
  );
}

/** The edge where the table's dark ground begins, under the stage. */
export function Rail() {
  return <div className="trail" aria-hidden="true" />;
}
