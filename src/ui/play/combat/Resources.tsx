/**
 * Under the attacks: the bonus actions as cards and every pool of uses as a punch row. With the
 * attacks above and the reactions beside them, the three kinds of move of a turn are on one screen.
 * A card prints in the ink of what the action does (healing, a teleport, tempo); a pool in the ink
 * of what it pays for.
 */
import { usePlay } from '../../view/PlayContext';
import { Mark } from '../../seams/marks';
import { Btn, LetteredPips, Pips, rangeOf } from '../../primitives/kit';
import { Term, useTip } from '../../primitives/Tooltip';
import { sfx } from '../../seams/sound';
import { TerritoryMark } from '../../theme/TerritoryMark';
import { bonusTags, territoryOf, territoryOfPool, territoryRank } from '../../theme/territory';
import { useMoment } from './moment';
import { Fn } from './parts';
import { plainLine } from './words';
import { useEditing } from '../editing/editMode';
import { Pencil } from '../editing/parts';
import { PoolsEdit } from '../editing/railEdits';

/** How often a card's uses come back, printed beside its pips (so the line need not say it). */
const AGAIN: Record<string, string> = { 'short rest': 'short rest', 'long rest': 'long rest', dawn: 'dawn', sunset: 'sunset', manual: 'by hand' };
/** "(once per short rest)", "(proficiency bonus times per long rest)": what the pips beside the line already say. */
const USES = /\s*\((?:once|twice|[^()]*\btimes?\b)[^()]*\bper\b[^()]*\)/gi;

/** A card's line without its cost: the sigil already says it is a bonus action; with pips, without its uses. */
const cardLine = (text: string, pooled = false): string => {
  const t = (pooled ? plainLine(text).replace(USES, '') : plainLine(text)).replace(/^bonus action(?:\s*\(([^)]*)\))?:\s*/i, (_m, cond: string | undefined) => (cond ? `${cond[0]!.toUpperCase()}${cond.slice(1)}: ` : ''));
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
};

export function BonusTiles() {
  const { view, live, act } = usePlay();
  if (view.bonusActions.length === 0) return null;
  return (
    <ul className="bonus" aria-label="Bonus actions">
      {view.bonusActions.map((b) => {
        const pool = b.poolId ? view.pools.find((p) => p.id === b.poolId) : undefined;
        const left = pool ? (live.pools[pool.id] ?? 0) : null;
        const heal = b.heal ? rangeOf(b.heal) : null;
        // what the action does decides its ink; its cost (a bonus action) is the mark on its sigil
        const territory = territoryOf(bonusTags(b));
        // an action with no roll is answered by the disc: its name, what it does, in its ink
        const moment = (option?: string) => useMoment.getState().show({ title: b.name, sub: option ?? cardLine(b.effect, !!pool), territory, rollSeq: live.lastRoll?.seq ?? null });
        const use = () => {
          sfx('click');
          act.setPreview(null);
          act.useBonusAction(b.id);
          if (!b.heal) moment();
        };
        return (
          <li key={b.id} className="tile" data-territory={territory ?? undefined} data-spent={left === 0} data-used={live.economy.bonus} data-options={!!b.options}>
            {!b.options && (
              <button
                type="button"
                className="tile__press"
                disabled={left === 0}
                aria-label={`${b.name}: ${b.heal ? 'roll' : 'use'}`}
                onClick={use}
                onPointerEnter={() => heal && left !== 0 && act.setPreview({ kind: 'heal', ...heal })}
                onPointerLeave={() => heal && act.setPreview(null)}
              />
            )}
            <TerritoryMark territory={territory} size={15} className="tile__tmark" />
            <div className="tile__head">
              <Mark group="action" id="bonus" size={15} />
              <h4>{b.name}</h4>
              <Fn k={b.term} label={b.name} className="tile__fn" />
            </div>
            <p className="tile__fx">{cardLine(b.effect, !!pool)}</p>
            <div className="tile__act">
              {b.options ? (
                b.options.map((o) => (
                  <Btn
                    key={o}
                    tone="tempo"
                    size="sm"
                    onClick={() => {
                      act.useBonusAction(b.id, o);
                      moment(o);
                    }}
                  >
                    {o}
                  </Btn>
                ))
              ) : (
                <span className="tile__go">{left === 0 ? 'Spent' : b.heal ? 'Press to roll' : 'Press to use'}</span>
              )}
              {pool && left !== null && (
                <span className="tile__uses">
                  <Pips name={pool.name} max={pool.max} value={left} territory={territory} onChange={(v) => act.setPool(pool.id, v)} />
                  <small>{AGAIN[pool.recharge] ?? pool.recharge}</small>
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const RECHARGE: Record<string, string> = { 'short rest': 'Short rest', 'long rest': 'Long rest', dawn: 'Dawn', sunset: 'Sunset', manual: 'Recast' };

/** Every pool of uses as a punch row, and hit dice as tear-off stubs. */
export function Pools() {
  const { view, live, act, preview } = usePlay();
  const tip = useTip();
  // a stable sort: pools keep the character's order inside each territory
  // a spell-storing item is printed once, as its lettered pips: the derived count of its levels (same record, same rule card) is left out
  const lettered = new Set(view.pools.filter((p) => p.pips).map((p) => p.term));
  const pools = view.pools
    .filter((p) => p.pips || !lettered.has(p.term))
    .map((p) => ({ p, territory: territoryOfPool(p, view) }))
    .sort((a, b) => territoryRank(a.territory) - territoryRank(b.territory));
  const editing = useEditing('pools');
  // in edit mode the pools turn into their editor in the same place (F2 or the pencil by Hit dice)
  if (editing)
    return (
      <section className="pools pools-edit ref__sec ref__sec--edit" aria-label="Resource pools and hit dice">
        <h3 className="lab">
          Resource pools and hit dice
          <Pencil section="pools" label="resource pools and hit dice" />
        </h3>
        <PoolsEdit />
      </section>
    );
  return (
    <section className="pools" aria-label="Resources">
      {pools.map(({ p, territory }, i) => {
        const pv = preview.spend?.poolId === p.id ? preview.spend.index : null;
        return (
          <div key={p.id} className="pool" data-territory={territory ?? undefined} data-first={territory !== pools[i - 1]?.territory || undefined}>
            <div className="pool__name">
              <TerritoryMark territory={territory} size={10} />
              {p.term ? (
                <Term k={p.term} quiet>
                  {p.name}
                </Term>
              ) : (
                p.name
              )}
            </div>
            {p.pips ? (
              <LetteredPips name={p.name} pips={p.pips} stored={live.ringStored} territory={territory} preview={pv} onToggle={act.setRingStored} />
            ) : (
              <Pips name={p.name} max={p.max} value={live.pools[p.id] ?? 0} territory={territory} preview={pv} onChange={(v) => act.setPool(p.id, v)} />
            )}
            <div className="pool__re">{RECHARGE[p.recharge]}</div>
          </div>
        );
      })}
      <div className="pool pool--hd" data-territory="heal" data-first="true">
        <div className="pool__name">
          <TerritoryMark territory="heal" size={10} />
          Hit dice
          <Pencil section="pools" label="resource pools and hit dice" />
        </div>
        <div className="stubs">
          {view.hitDice.map((h) => {
            const left = live.hitDice[h.die] ?? 0;
            return Array.from({ length: h.max }, (_, i) => (
              <button
                key={`${h.die}${i}`}
                type="button"
                className="stub"
                data-torn={i >= left}
                aria-label={i >= left ? `Restore a ${h.die} (${h.source})` : `Roll a ${h.die} hit die (${h.source}) and heal. Shift: only mark it spent.`}
                {...tip(h.term ?? 'hit-dice')}
                onClick={(e) => {
                  sfx('click');
                  if (i >= left) act.setHitDie(h.die, left + 1);
                  else if (e.shiftKey) act.setHitDie(h.die, left - 1);
                  else act.rollHitDie(h.die);
                }}
              >
                {h.die}
              </button>
            ));
          })}
        </div>
        <div className="pool__re">Press rolls and heals · Shift marks</div>
      </div>
    </section>
  );
}
