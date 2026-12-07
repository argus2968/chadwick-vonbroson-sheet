/**
 * Death saves. At 0 hit points the hit point numeral gives its place to this plate: three passes,
 * three failures, and the roll. It is the one thing to do, so it is printed as a danger plate with
 * the roll as its biggest control.
 *
 *   - Roll: 1d20 plus the bonuses that apply (the engine's death save context). 10 or more is a
 *     pass. A natural 20 puts him on 1 hit point and the plate leaves; a natural 1 is two failures.
 *   - Lucky and Favored by the Gods are offered on the roll just made, with their keys.
 *   - Pips are pressed by hand like every other pip: a filled one takes one off, an empty one adds one.
 *   - Damage at 0 hit points is a failure (two on a critical hit, PHB p. 197): two buttons mark it.
 *   - Three passes: stable. Three failures: dead. Each is its own state, and neither rolls.
 *   - Any healing ends it (the Heal control stays under the plate).
 *
 * Nothing here names a character: the roll, its bonus and the boosts come from the view.
 */
import { useEffect, useRef } from 'react';
import { rulingsOf } from '../../../engine/rulings';
import { useSheet } from '../../../store/store';
import { usePlay } from '../../view/PlayContext';
import type { D20Result, RollResult } from '../../view/controller';
import { onPlayEvent } from '../../view/feedback';
import { playAdapter } from '../../view/adapter';
import { Key, poolWords, useRoll } from '../../primitives/kit';
import { Term, useTip } from '../../primitives/Tooltip';
import { PoolMark } from '../../seams/marks';
import { sfx } from '../../seams/sound';
import { punch } from '../../seams/fx';
import { signed } from '../../view/format';
import { TerritoryMark } from '../../theme/TerritoryMark';
import '../../../styles/widgets.css';

/**
 * The key that rolls the death save: 0, for 0 hit points. Only live while he is there. (Every
 * letter is taken by play: the attack rows, the roll modes, the panels.)
 */
export const DEATH_SAVE_KEY = '0';
const DC = 10;

type Kind = 'pass' | 'fail';

/**
 * The roll that was on the outcome strip when he last dropped to 0: a death save from before that
 * belongs to an earlier fall and is not offered for Lucky again. Undefined after a reload (then the
 * roll on the strip counts as this fall's).
 */
let rollAtFall: RollResult | null | undefined;
if (typeof window !== 'undefined')
  onPlayEvent((e) => {
    if (e.kind === 'dropped-to-zero') rollAtFall = playAdapter().getController().live.lastRoll;
  });

function PipRow({ kind, count, onSet }: { kind: Kind; count: number; onSet(next: number): void }) {
  const word = kind === 'pass' ? 'success' : 'failure';
  return (
    <div className="ds__row" data-kind={kind} role="group" aria-label={`Death save ${kind === 'pass' ? 'successes' : 'failures'}: ${count} of 3`}>
      <span className="ds__lab">{kind === 'pass' ? 'Pass' : 'Fail'}</span>
      {[0, 1, 2].map((i) => {
        const on = i < count;
        return (
          <button
            key={i}
            type="button"
            className="ds__pip"
            data-on={on}
            aria-label={on ? `Take back one ${word}` : `Mark one ${word}`}
            onClick={() => {
              sfx('click');
              onSet(on ? count - 1 : count + 1);
            }}
          >
            {kind === 'pass' ? (
              <TerritoryMark territory="heal" size={15} />
            ) : (
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M2 4.2 4.2 2 8 5.8 11.8 2 14 4.2 10.2 8 14 11.800 11.800 14 8 10.200 4.2 14 2 11.800 5.800 8z" fill="currentColor" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** `onStage`: the table's stage rolls and answers the save; this widget is then the marks only. */
export function DeathSaves({ onStage = false }: { onStage?: boolean } = {}) {
  const { view, live, act, outlook } = usePlay();
  const character = useSheet((s) => s.character);
  const roll = useRoll();
  const tip = useTip();
  const root = useRef<HTMLDivElement>(null);
  const spec = view.deathSave;
  const { successes, failures } = live.deathSaves;
  const state = failures >= 3 ? 'dead' : successes >= 3 ? 'stable' : 'dying';

  // the roll just made, while it is still the death save on the outcome strip
  const last: D20Result | null = live.lastRoll?.kind === 'd20' && spec && live.lastRoll.spec.id === spec.id && live.lastRoll !== rollAtFall ? live.lastRoll : null;
  const failed = !!last && (last.nat1 || (!last.nat20 && last.total < DC));
  // offered on the roll that killed him too: Lucky can still change that roll
  const boosts = last && state !== 'stable' ? view.rollBoosts.filter((b) => b.appliesTo.includes(last.spec.kind) && (live.pools[b.poolId] ?? 0) > 0 && !last.boosts?.some((x) => x.name === b.name) && (!b.onFailOnly || failed)) : [];

  // the marks as they stood when he dropped (this widget is on the sheet only while he is at 0)
  const atFall = useRef({ successes, failures });
  // a pip that fills is punched in; the plate itself slams in once, when he drops
  const was = useRef({ successes, failures });
  useEffect(() => {
    const grew = successes > was.current.successes || failures > was.current.failures;
    was.current = { successes, failures };
    if (grew) punch(root.current, 'shake');
  }, [successes, failures]);

  // 0 rolls while he is down, unless a field is being typed in
  const rollRef = useRef<() => void>(() => {});
  rollRef.current = () => {
    if (spec && state === 'dying') act.rollDeathSave();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key !== DEATH_SAVE_KEY) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (typing || document.querySelector('.rest, [cmdk-root]')) return;
      e.preventDefault();
      rollRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!spec) return null;
  const o = outlook(spec);
  const set = (s: number, f: number) => act.setDeathSaves(Math.max(0, Math.min(3, s)), Math.max(0, Math.min(3, f)));
  // damage at 0 hit points: a failure, two on a critical hit. A stable creature starts over.
  const hit = (n: number) => (state === 'stable' ? set(0, n) : set(successes, failures + n));
  // by the ruling in use, Lucky and Favored change the total and leave the marks of the first roll
  const marksKept = !!last?.boosts?.length && rulingsOf(character).luckyFavoredLeaveDeathSavePips;
  // marks left from an earlier fall: the ruling in use keeps them through healing (the books clear them)
  // (the marks that were already there when he fell this time; a mark made since is this fall's own)
  const leftOver = atFall.current.successes + atFall.current.failures > 0 && successes >= atFall.current.successes && failures >= atFall.current.failures && successes + failures === atFall.current.successes + atFall.current.failures && rulingsOf(character).healingKeepsDeathSavePips;
  const verdict = !last ? null : last.nat20 ? 'Natural 20' : last.nat1 ? 'Natural 1: two failures' : last.total >= DC ? 'Pass' : 'Failure';
  // the boosted roll passes while the marks still say it failed: one press moves the mark (the ruling itself is left alone)
  const rolledOne = !!last && last.dice.length > 0 && last.dice[0] === 1;
  const canCount = marksKept && !!last && !failed && failures > 0 && successes < 3;
  const countIt = () => set(successes + 1, failures - (rolledOne ? 2 : 1));

  return (
    <div ref={root} className="ds" data-state={state} role="group" aria-label="Death saves">
      <i className="ds__tape" aria-hidden="true" />
      <header className="ds__head">
        <h3 className="ds__title">
          <Term k="death-saves" quiet>
            Death saves
          </Term>
        </h3>
        <span className="ds__state" aria-live="polite">
          {state === 'dead' ? 'Dead' : state === 'stable' ? 'Stable' : '0 hit points'}
        </span>
      </header>

      <div className="ds__pips">
        <PipRow kind="pass" count={successes} onSet={(n) => set(n, failures)} />
        <PipRow kind="fail" count={failures} onSet={(n) => set(successes, n)} />
      </div>

      {/* on the table the save itself is rolled and answered on the stage (the one place for it): the
          mast keeps the marks, and the marks for damage taken at 0 */}
      {onStage ? (
        <p className="ds__final ds__final--stage">{state === 'dying' ? 'Rolled on the stage.' : state === 'stable' ? 'Three passes: stable.' : 'Three failures.'}</p>
      ) : state === 'dying' ? (
        <button
          type="button"
          className="ds__roll"
          data-roll={spec.id}
          data-mode={o.mode}
          aria-label={`Roll a death save, ${signed(spec.bonus)}, ${poolWords(o)}. ${DC} or more is a pass.`}
          onClick={(e) => roll(spec, e)}
          {...tip(spec.term ?? view.terms?.deathSave ?? `roll:${spec.id}`)}
        >
          <span className="ds__roll-l">
            <b>Roll</b>
            <small>
              {o.mode !== 'normal' && <PoolMark pool={o.pool} mode={o.mode} size={11} />}
              {o.mode === 'normal' ? `1d20, ${DC} or more passes` : poolWords(o)}
            </small>
          </span>
          <span className="ds__bonus">{signed(spec.bonus)}</span>
          <Key>{DEATH_SAVE_KEY}</Key>
        </button>
      ) : (
        <p className="ds__final">{state === 'stable' ? 'Three passes. You are unconscious and stable: no more rolls.' : 'Three failures.'}</p>
      )}

      {!onStage && (
      <p className="ds__last" aria-live="polite">
        {last && verdict ? (
          <>
            <b data-good={!failed}>{verdict}</b>
            <span>
              {last.kept}
              {last.bonus ? ` ${signed(last.bonus)}` : ''}
              {last.boosts?.filter((b) => b.kind === 'add-dice').map((b) => ` + ${b.dice.join(' + ')}`)} = {last.total}
            </span>
          </>
        ) : (
          <span>{state === 'dying' ? 'Any healing brings you back.' : state === 'stable' ? 'Healing wakes you.' : 'Take the marks off if the table rules otherwise.'}</span>
        )}
      </p>
      )}

      {!onStage && leftOver && (
        <p className="ds__note">
          These marks are from an earlier fall: healing keeps them by a ruling on the Campaign panel (<Key>J</Key>). Clear them to start over.
        </p>
      )}
      {!onStage && marksKept && (
        <p className="ds__note">
          The marks still show the first roll (the old sheet's ruling, Rulings no. 12 on the Campaign panel, <Key>J</Key>).
          {canCount && (
            <button type="button" className="ds__count" onClick={countIt} aria-label="Count the changed roll: take the failure off and mark a pass">
              Count it as a pass
            </button>
          )}
        </p>
      )}

      {!onStage && boosts.length > 0 && (
        <div className="ds__boosts">
          {boosts.map((b) => (
            <button key={b.id} type="button" className="ds__boost" onClick={() => act.boostRoll(b.id)} aria-label={`${b.name}: ${b.effect} ${live.pools[b.poolId] ?? 0} left`} {...tip(view.pools.find((p) => p.id === b.poolId)?.term)}>
              {b.name}
              {b.dice && (
                <small>
                  +{b.dice.count}d{b.dice.sides}
                </small>
              )}
              {b.hotkey && <Key>{b.hotkey}</Key>}
            </button>
          ))}
        </div>
      )}

      {state !== 'dead' && (
        <div className="ds__hit" role="group" aria-label="Damage taken at 0 hit points">
          <span>Hit at 0</span>
          <button type="button" onClick={() => hit(1)} aria-label="Damage taken at 0 hit points: one failure">
            +1 fail
          </button>
          <button type="button" onClick={() => hit(2)} aria-label="A critical hit taken at 0 hit points: two failures">
            Crit +2
          </button>
        </div>
      )}
      {(state !== 'dying' || leftOver) && (
        <button type="button" className="ds__clear" onClick={() => set(0, 0)}>
          Clear the pips
        </button>
      )}
    </div>
  );
}
