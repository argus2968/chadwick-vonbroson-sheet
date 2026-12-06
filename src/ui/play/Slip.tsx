import { useEffect, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result } from '../view/controller';
import type { RollBoost } from '../view/types';
import { Icon } from '../icons';
import { Flap } from '../primitives/Flap';
import { Stamp } from '../primitives/Stamp';
import { signed } from '../session/dice';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One die as a split-flap unit. It flips through a few faces and stops on what was rolled. */
function Unit({ value, sides, kept = true, kind, delay = 0 }: { value: number; sides: number; kept?: boolean; kind?: string; delay?: number }) {
  const [shown, setShown] = useState<number | null>(reduced() ? value : null);
  useEffect(() => {
    if (reduced()) {
      setShown(value);
      return;
    }
    let i = 0;
    let id = 0;
    const tick = () => {
      i += 1;
      // faces passing by on the way to the result; the result itself is the real roll
      if (i >= 4) setShown(value);
      else {
        setShown(((value * 7 + i * 11) % sides) + 1);
        id = window.setTimeout(tick, 42);
      }
    };
    id = window.setTimeout(tick, delay);
    return () => window.clearTimeout(id);
  }, [value, sides, delay]);
  return (
    <span className="unit" data-kept={kept} data-kind={kind} data-sides={sides} data-set={shown === value}>
      <span key={shown ?? 'blank'} className="unit__face">
        {shown ?? ''}
      </span>
    </span>
  );
}

/** Roll boosts that can still be spent on this roll. */
function useBoosts(r: D20Result, failed: boolean): RollBoost[] {
  const { view, live } = usePlay();
  return view.rollBoosts.filter((b) => b.appliesTo.includes(r.spec.kind) && (live.pools[b.poolId] ?? 0) > 0 && !r.boosts?.some((x) => x.name === b.name) && (!b.onFailOnly || failed));
}

function D20Slip({ r, vs, setVs }: { r: D20Result; vs: string; setVs(v: string): void }) {
  const { act, view, live, sneak } = usePlay();
  const attack = r.spec.attack ? view.attacks.find((a) => a.id === r.spec.attack?.id) : undefined;
  const isAttack = r.spec.kind === 'attack';
  const target = vs === '' ? null : Number(vs);
  const passed = target === null ? null : r.nat20 ? true : r.nat1 ? false : r.total >= target;
  const boosts = useBoosts(r, passed === false);
  const keptAt = r.dice.indexOf(r.kept);
  const lucky = r.boosts?.filter((b) => b.kind === 'extra-d20') ?? [];
  const added = r.boosts?.filter((b) => b.kind === 'add-dice') ?? [];
  const luckyKept = keptAt < 0;
  const sa = attack ? sneak(attack) : null;
  const why = r.outlook.canceled
    ? `Advantage (${r.outlook.adv.join(', ')}) and disadvantage (${r.outlook.dis.join(', ')}) cancel`
    : r.outlook.mode === 'adv'
      ? `Advantage: ${r.outlook.adv.join(', ')}`
      : r.outlook.mode === 'dis'
        ? `Disadvantage: ${r.outlook.dis.join(', ')}`
        : null;
  return (
    <>
      <div className="slip__main" data-crit={r.nat20} data-fumble={r.nat1}>
        {r.nat20 && <i className="slip__sun" aria-hidden="true" />}
        <div className="slip__dice" data-mode={r.outlook.mode}>
          {r.dice.map((d, i) => (
            <Unit key={i} value={d} sides={20} kept={!luckyKept && i === keptAt} delay={i * 36} />
          ))}
          {lucky.map((b) => b.dice.map((d, i) => <Unit key={`${b.name}${i}`} value={d} sides={20} kept={luckyKept} kind="buff" />))}
          {r.outlook.pool > 1 && <i className="slip__keep" data-mode={r.outlook.mode} title={r.outlook.mode === 'dis' ? 'Keep the lowest' : 'Keep the highest'} />}
          <label className="slip__vs">
            <span className="caps">{isAttack ? 'vs AC' : 'vs DC'}</span>
            <input className="field field--sm" inputMode="numeric" placeholder="" data-hotkey="v" aria-label={isAttack ? 'Target armor class' : 'Difficulty class'} value={vs} onChange={(e) => setVs(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            <kbd>V</kbd>
          </label>
          <span className="slip__math">
            {signed(r.bonus)}
            {added.map((b) => (
              <span key={b.name} className="slip__added">
                {' '}
                +{b.dice.reduce((a, d) => a + d, 0)} <small>{b.name}</small>
              </span>
            ))}
          </span>
        </div>
        <Flap value={r.total} className="num slip__total" />
      </div>

      <div className="slip__notes">
        {r.nat20 && (
          <Stamp tone="danger" size="lg">
            Critical hit
          </Stamp>
        )}
        {r.nat1 && (
          <Stamp tone="danger" size="lg">
            Natural 1
          </Stamp>
        )}
        {passed !== null && !r.nat20 && !r.nat1 && (
          <Stamp tone={passed ? 'buff' : 'danger'} size="lg">
            {isAttack ? (passed ? 'Hit' : 'Miss') : passed ? 'Pass' : 'Fail'}
          </Stamp>
        )}
        <div className="slip__lines">
          {why && <span>{why}</span>}
          {lucky.length > 0 && <span>Lucky: one more d20, the higher is used</span>}
          {sa && isAttack && <span data-on={sa.applies}>{sa.reason}</span>}
          {r.nat20 && attack && <span>Damage dice are doubled; dice that only apply later are not.</span>}
        </div>
      </div>

      <div className="slip__stubs">
        {attack && (
          <button type="button" className="stubbtn stubbtn--main" onClick={() => act.rollDamage(attack.id)}>
            {r.nat20 ? 'Roll critical damage' : 'Roll damage'} <kbd>Enter</kbd>
          </button>
        )}
        {boosts.map((b) => (
          <button key={b.id} type="button" className="stubbtn" title={b.effect} onClick={() => act.boostRoll(b.id)}>
            {b.name} <small>{live.pools[b.poolId]}</small> {b.hotkey && <kbd>{b.hotkey}</kbd>}
          </button>
        ))}
        <CopyStub />
      </div>
    </>
  );
}

function AmountSlip({ r }: { r: AmountResult }) {
  const { act, view } = usePlay();
  const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
  let n = 0;
  // the total split by damage type: Sneak Attack and the flat bonus are the attack's own type
  const byType = new Map<string, number>();
  for (const g of r.groups) {
    const type = g.kind === 'sneak' || g.kind === 'weapon' ? r.type : g.label;
    byType.set(type, (byType.get(type) ?? 0) + g.dice.reduce((a, d) => a + d, 0));
  }
  byType.set(r.type, (byType.get(r.type) ?? 0) + r.flat);
  const split = [...byType].filter(([, v]) => v > 0);
  return (
    <>
      <div className="slip__main" data-crit={r.crit} data-kind={r.kind}>
        {r.crit && <i className="slip__sun" aria-hidden="true" />}
        <div className="slip__groups">
          {r.groups.map((g, gi) => {
            const half = g.doubled ? g.dice.length / 2 : g.dice.length;
            return (
              <div key={gi} className="slip__group" data-kind={g.kind}>
                <span className="slip__gdice">
                  {g.dice.map((d, i) => (
                    <span key={i} className={i === half ? 'slip__twice' : undefined}>
                      <Unit value={d} sides={g.sides} kind={g.kind} delay={Math.min(n++, 8) * 22} />
                    </span>
                  ))}
                </span>
                <span className="slip__glabel">
                  {g.dice.length}d{g.sides} {g.label}
                  {r.crit && <em data-doubled={!!g.doubled}>{g.doubled ? 'doubled' : 'not doubled'}</em>}
                </span>
              </div>
            );
          })}
          {r.flat !== 0 && <span className="slip__math">{signed(r.flat)}</span>}
        </div>
        <Flap value={r.total} className="num slip__total" />
      </div>
      <div className="slip__notes">
        {r.crit && (
          <Stamp tone="danger" size="lg">
            Critical hit
          </Stamp>
        )}
        <div className="slip__lines">
          <span data-on="true">{r.kind === 'healing' ? `${r.total} hit points regained` : split.length > 1 ? `${r.total} damage` : `${r.total} ${r.type} damage`}</span>
          {r.kind === 'damage' && split.length > 1 && <span>{split.map(([t, v]) => `${v} ${t}`).join(' + ')}</span>}
        </div>
      </div>
      <div className="slip__stubs">
        {r.kind === 'damage' &&
          attack?.riders?.map((rd) => (
            <button key={rd.id} type="button" className="stubbtn" onClick={() => act.rollRider(attack.id, rd.id)}>
              {rd.label}
            </button>
          ))}
        <CopyStub />
      </div>
    </>
  );
}

function CopyStub() {
  const { act, live } = usePlay();
  const copied = live.lastRoll !== null && live.copiedSeq === live.lastRoll.seq;
  return (
    <button type="button" className="stubbtn" data-done={copied} onClick={() => void act.copyLastRoll()}>
      <Icon name={copied ? 'check' : 'copy'} size={11} />
      {copied ? 'Copied for DM' : 'Copy for DM'} <kbd>M</kbd>
    </button>
  );
}

/**
 * The result of a roll, issued as a printed slip in the bottom corner: split-flap dice, the total
 * at poster scale, why the dice were what they were, the line that goes to the DM, and tear-off
 * actions. It takes no room on the sheet, stays until the next roll or until it is put away, and
 * the roll stays in the log.
 */
export function Slip() {
  const { live, act, dmText } = usePlay();
  const r = live.lastRoll;
  const [vs, setVs] = useState('');
  const title = r?.title;
  useEffect(() => setVs(''), [title]);
  return (
    <AnimatePresence>
      {r && (
        <motion.aside
          key="slip"
          className="slip"
          data-kind={r.kind}
          data-flight-target="roll"
          aria-live="polite"
          aria-label="Roll result"
          initial={{ y: 60, opacity: 0, rotate: 1.5 }}
          animate={{ y: 0, opacity: 1, rotate: -0.5 }}
          exit={{ y: 34, opacity: 0, scale: 0.92, transition: { duration: 0.14 } }}
          transition={{ type: 'spring', stiffness: 700, damping: 36, mass: 0.7 }}
        >
          <header className="slip__head">
            <span className="slip__title">{r.title}</span>
            <span className="slip__no">No. {String(r.seq).padStart(3, '0')}</span>
            <button type="button" className="slip__close" aria-label="Put the slip away" onClick={act.dismissRoll}>
              <Icon name="close" size={11} />
              <kbd>Esc</kbd>
            </button>
          </header>
          <div key={r.seq} className="slip__feed" style={{ '--seq': r.seq } as CSSProperties}>
            {r.kind === 'd20' ? <D20Slip r={r} vs={vs} setVs={setVs} /> : <AmountSlip r={r} />}
          </div>
          <pre className="slip__dm" title="What Copy for DM copies">
            {dmText}
          </pre>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
