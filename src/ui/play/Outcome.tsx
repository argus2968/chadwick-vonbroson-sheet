/**
 * The outcome stage. Every roll performs in one fixed home: the total lands in the sun (the big
 * disc in the corner of the mast), and beside and under it, always in the same places:
 *
 *   the strip      the dice as they fell, the sum, why, and the follow-ups with their keys
 *                  (Enter damage, U and G the roll boosts, R the follow-up roll)
 *   the scene tabs
 *   the dice pad   under the sun: loose dice, d4 to d100, with a count
 *   the caption    the line for the DM, whether it is on the clipboard, Copy [M], auto-copy
 *
 * Nothing here changes size when a roll lands: each part keeps the room its fullest state needs
 * (the strip's height is a band variable, the caption scrolls inside its box), so nothing below
 * moves under the pointer. At rest the strip lists the last things that happened.
 *
 * Order is cause, then effect: dice land, dropped dice go to a dot screen, the sum prints, the
 * total slams into the sun, the verdict is stamped. The effects are fired by play events
 * (combat/feedback.ts); a result put back by undo or a reload is printed still.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result } from '../view/controller';
import type { RollBoost } from '../view/types';
import { Mark, markDef } from '../seams/marks';
import { Btn, Key } from '../primitives/kit';
import { useImages } from '../view/images';
import { emitPlayEvent } from '../view/feedback';
import { signed } from '../view/format';
import { SceneTabs } from './Stage';
import { territoryOf, territoryOfRoll } from '../theme/territory';
import { Caption, Ledger } from './combat/Caption';
import { DicePad } from './combat/DicePad';
import { RuleNote } from './combat/RuleNote';
import { useOutcomeFeedback } from './combat/feedback';
import { plainReason } from './combat/words';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One die. It shows two passing faces, then lands on what was rolled. */
function Die({ value, sides, kept = true, boost, delay, still }: { value: number; sides: number; kept?: boolean; boost?: boolean; delay: number; still: boolean }) {
  const quiet = still || reduced();
  const [shown, setShown] = useState<number | null>(quiet ? value : null);
  useEffect(() => {
    if (quiet) {
      setShown(value);
      return;
    }
    const other = () => {
      let v = value;
      while (v === value && sides > 1) v = 1 + Math.floor(Math.random() * sides);
      return v;
    };
    setShown(other());
    const a = window.setTimeout(() => setShown(other()), 40);
    const b = window.setTimeout(() => setShown(value), delay);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [value, sides, delay, quiet]);
  return (
    <span className="die" data-kept={kept} data-set={shown === value} data-boost={boost} data-sides={sides}>
      {shown ?? ''}
    </span>
  );
}

/** Roll boosts that can still be spent on this roll. */
function useBoosts(r: D20Result, failed: boolean): RollBoost[] {
  const { view, live } = usePlay();
  return view.rollBoosts.filter((b) => b.appliesTo.includes(r.spec.kind) && (live.pools[b.poolId] ?? 0) > 0 && !r.boosts?.some((x) => x.name === b.name) && (!b.onFailOnly || failed));
}

interface Verdict {
  text: string;
  good: boolean;
}

/** The key that puts the result away: small, in the strip's corner. */
function Away() {
  const { act } = usePlay();
  return (
    <button type="button" className="strip__away" aria-label="Put the result away" aria-keyshortcuts="Escape" onClick={act.dismissRoll}>
      Clear <Key>Esc</Key>
    </button>
  );
}

function D20Strip({ r, still, onVerdict }: { r: D20Result; still: boolean; onVerdict(v: Verdict | null): void }) {
  const { act, view, live, sneak } = usePlay();
  const attack = r.spec.attack ? view.attacks.find((a) => a.id === r.spec.attack?.id) : undefined;
  const isAttack = r.spec.kind === 'attack';
  // a concentration save knows its DC
  const preset = r.spec.id === view.vitals.concentrationSave.id && live.concentrationDc !== null ? String(live.concentrationDc) : '';
  const [vs, setVs] = useState(preset);
  const [ready, setReady] = useState(preset !== '');
  // the verdict is stamped once: after two digits, after a pause, or on Enter
  useEffect(() => {
    if (vs === '') return setReady(false);
    if (vs.length >= 2) return setReady(true);
    const id = window.setTimeout(() => setReady(true), 500);
    return () => window.clearTimeout(id);
  }, [vs]);
  const target = vs === '' || !ready ? null : Number(vs);
  // 2014 rules: a natural 20 or 1 decides attack rolls only; checks and saves compare totals
  const passed = isAttack && r.nat20 ? true : isAttack && r.nat1 ? false : target === null ? null : r.total >= target;
  const boosts = useBoosts(r, passed === false);
  const keptAt = r.dice.indexOf(r.kept);
  const lucky = r.boosts?.filter((b) => b.kind === 'extra-d20') ?? [];
  const added = r.boosts?.filter((b) => b.kind === 'add-dice') ?? [];
  const luckyKept = keptAt < 0;
  const sa = attack ? sneak(attack) : null;
  const text = isAttack ? (r.nat20 ? 'Critical hit' : r.nat1 ? 'Natural 1' : passed === null ? null : passed ? 'Hit' : 'Miss') : passed === null ? null : passed ? 'Pass' : 'Fail';
  const first = useRef(true);
  useEffect(() => {
    onVerdict(text ? { text, good: passed === true } : null);
    // A verdict that a target number made is an event of its own: the attack hit, or missed. (A
    // natural 20 or 1 was published by the roll itself; a result printed still publishes nothing.)
    const typed = isAttack && !r.nat20 && !r.nat1 && passed !== null;
    if (typed && !(first.current && still)) emitPlayEvent({ kind: passed ? 'attack-hit' : 'attack-miss', at: Date.now(), tags: { roll: 'attack' }, amount: r.total, ...(attack ? { sourceId: attack.id } : {}) });
    first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, passed]);
  // "Advantage: set by hand", never "Advantage: Advantage set by hand"
  const adv = r.outlook.adv.map((x) => plainReason(x).replace(/^advantage /i, ''));
  const dis = r.outlook.dis.map((x) => plainReason(x).replace(/^disadvantage /i, ''));
  const why = r.outlook.flat10
    ? 'Clockwork Amulet: no die, the d20 counts as 10.'
    : r.outlook.canceled
      ? `Advantage (${adv.join(', ')}) and disadvantage (${dis.join(', ')}) cancel: one d20.`
      : r.outlook.mode === 'adv'
        ? `Advantage: ${adv.join(', ')}. Highest of ${r.outlook.pool} kept.`
        : r.outlook.mode === 'dis'
          ? `Disadvantage: ${dis.join(', ')}. Lowest kept.`
          : 'One d20.';
  return (
    <>
      <div className="strip__dice" data-mode={r.outlook.mode}>
        {r.dice.map((d, i) => (
          <Die key={i} value={d} sides={20} kept={!luckyKept && i === keptAt} delay={80 + i * 36} still={still} />
        ))}
        {lucky.map((b) => b.dice.map((d, i) => <Die key={`${b.name}${i}`} value={d} sides={20} kept={luckyKept} boost delay={80} still={still} />))}
        {r.outlook.pool > 1 && <Mark group="situation" id={r.outlook.mode === 'dis' ? 'disadvantage' : 'advantage'} size={16} className="strip__keep" />}
        <span className="strip__math">
          {signed(r.bonus)}
          {added.map((b) => (
            <span key={b.name} className="strip__added">
              +{b.dice.reduce((a, d) => a + d, 0)} <small>{b.name}</small>
            </span>
          ))}
          <b className="strip__sum">= {r.total}</b>
        </span>
        <label className="strip__vs">
          <span className="cap">{isAttack ? 'vs AC' : 'vs DC'}</span>
          <input
            className="field"
            inputMode="numeric"
            data-hotkey="v"
            aria-label={isAttack ? 'Target armor class' : 'Difficulty class'}
            value={vs}
            onChange={(e) => setVs(e.target.value.replace(/\D/g, '').slice(0, 2))}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              e.stopPropagation();
              setReady(vs !== '');
              e.currentTarget.blur();
              if (attack && (r.nat20 || (vs !== '' && r.total >= Number(vs) && !r.nat1))) act.rollDamage(attack.id);
            }}
          />
          <Key>V</Key>
        </label>
      </div>
      <p className="strip__why">
        <span>{why}</span>
        {lucky.length > 0 && <span>Lucky: one more d20, the higher is used.</span>}
        {sa && isAttack && <span data-on={sa.applies}>{sa.reason}.</span>}
        {r.nat20 && attack && <span>Critical: damage dice doubled.</span>}
      </p>
      <div className="strip__keys">
        {attack && (
          <Btn tone="offence" size="sm" k="Enter" data-primary onClick={() => act.rollDamage(attack.id)}>
            {r.nat20 ? 'Critical damage' : 'Roll damage'}
          </Btn>
        )}
        {boosts.map((b) => (
          <Btn key={b.id} tone="tempo" size="sm" k={b.hotkey} aria-label={`${b.name}: ${live.pools[b.poolId]} left. ${b.effect}`} onClick={() => act.boostRoll(b.id)}>
            <span className="strip__boost">{b.name}</span> <small>{live.pools[b.poolId]}</small>
          </Btn>
        ))}
        <Away />
      </div>
    </>
  );
}

function AmountStrip({ r, still }: { r: AmountResult; still: boolean }) {
  const { act, view } = usePlay();
  const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
  const loose = r.kind === 'damage' && r.type === 'dice';
  let k = 0;
  // the total split by damage type: Sneak Attack and the flat bonus are the attack's own type
  const byType = new Map<string, number>();
  for (const g of r.groups) {
    const type = g.kind === 'sneak' || g.kind === 'weapon' ? r.type : g.label;
    byType.set(type, (byType.get(type) ?? 0) + g.dice.reduce((a, d) => a + d, 0));
  }
  byType.set(r.type, (byType.get(r.type) ?? 0) + r.flat);
  const split = [...byType].filter(([, v]) => v > 0);
  const count = r.groups.reduce((n, g) => n + g.dice.length, 0);
  return (
    <>
      <div className="strip__dice" data-kind={r.kind} data-many={count > 8} data-crowd={count > 14}>
        {r.groups.map((g, gi) => (
          <span key={gi} className="grp" data-kind={g.kind} data-territory={g.kind === 'healing' ? 'heal' : (territoryOf({ damageTypes: g.type ? [g.type] : [] }) ?? undefined)}>
            <span className="grp__dice">
              {g.type && <Mark group="damage" id={g.type} size={15} />}
              {g.dice.map((d, i) => (
                <Die key={i} value={d} sides={g.sides} delay={80 + Math.min(k++, 6) * 24} still={still} />
              ))}
            </span>
            <small>
              {g.dice.length}d{g.sides} {loose ? '' : g.label}
              {r.crit && <em data-doubled={!!g.doubled}>{g.doubled ? ' ×2' : ' ×1'}</em>}
            </small>
          </span>
        ))}
        <span className="strip__math">
          {r.flat !== 0 && signed(r.flat)}
          <b className="strip__sum">= {r.total}</b>
        </span>
      </div>
      <p className="strip__why">
        <span data-on="true">
          {r.kind === 'healing' ? `${r.total} hit points regained.` : loose ? `Loose dice: ${r.total}.` : split.length > 1 ? `${r.total} damage: ${split.map(([t, v]) => `${v} ${t}`).join(' + ')}.` : `${r.total} ${r.type} damage.`}
        </span>
        {r.crit && <span>Critical hit: weapon, spell and Sneak Attack dice are doubled.</span>}
      </p>
      <div className="strip__keys">
        {r.kind === 'damage' &&
          attack?.riders?.map((rd, i) => (
            <Btn key={rd.id} tone="offence" size="sm" k={i === 0 ? 'R' : undefined} onClick={() => act.rollRider(attack.id, rd.id)}>
              <span className="strip__boost">{rd.label}</span>
            </Btn>
          ))}
        <Away />
      </div>
    </>
  );
}

const KIND: Record<string, string> = { attack: 'To hit', check: 'Check', skill: 'Check', tool: 'Check', save: 'Save', initiative: 'Initiative', damage: 'Damage', healing: 'Healing', dice: 'Dice' };

export function Outcome() {
  const { live, view } = usePlay();
  const r = live.lastRoll;
  const portrait = useImages((s) => s.portrait);
  const setPortrait = useImages((s) => s.setPortrait);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  // a result that was already on the sheet when it opened (reload) is printed still, not performed
  // (the same goes for a result that undo puts back). Decided once per result, so a re-render mid-beat changes nothing.
  const seen = useRef(r?.seq ?? -1);
  const decided = useRef<{ seq: number; still: boolean }>({ seq: r?.seq ?? -1, still: true });
  if (r && decided.current.seq !== r.seq) {
    decided.current = { seq: r.seq, still: r.seq <= seen.current };
    seen.current = Math.max(seen.current, r.seq);
  }
  const still = !!r && decided.current.still;
  const n = r ? (r.kind === 'd20' ? r.dice.length + (r.boosts?.filter((b) => b.kind === 'extra-d20').length ?? 0) : r.groups.reduce((s, g) => s + g.dice.length, 0)) : 0;
  const settle = !r || still || reduced() ? 0 : r.kind === 'd20' ? 80 + (r.dice.length - 1) * 36 + 70 : 80 + Math.min(n - 1, 6) * 24 + 70;
  const seq = r?.seq;
  const landing = useOutcomeFeedback(settle, seq);
  useEffect(() => {
    if (!r || r.kind !== 'd20') setVerdict(r?.crit ? { text: 'Critical', good: true } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  const crit = !!r && (r.kind === 'd20' ? r.nat20 && r.spec.kind === 'attack' : r.crit);
  const loose = !!r && r.kind === 'damage' && r.type === 'dice';
  const kind = r ? (r.kind === 'd20' ? r.spec.kind : loose ? 'dice' : r.kind) : 'rest';
  const types = r && r.kind !== 'd20' ? [...new Set(r.groups.map((g) => g.type).filter((t) => t && markDef('damage', t)))] : [];
  const style = { ['--settle' as string]: `${settle}ms` } as CSSProperties;
  // the sun prints in the ink of what was rolled: healing, a save, an arcane attack; a check and loose dice land on the stage's own
  const territory = r && !loose ? territoryOfRoll(r, view.attacks) : null;
  return (
    <div className="outcome" data-on={!!r}>
      <i className="sun__shade" aria-hidden="true" />
      <div className="sun" data-kind={kind} data-territory={territory ?? undefined} data-crit={crit} data-on={!!r} data-still={still}>
        <i className="sun__p2" aria-hidden="true" />
        <i className="sun__p3" aria-hidden="true" />
        <i className="sun__disc" aria-hidden="true" />
        <i className="sun__dots" aria-hidden="true" />
        {r ? (
          <div key={r.seq} className="sun__body" style={style}>
            <span className="sun__total" aria-label={`Total ${r.total}`}>
              {r.total}
            </span>
            <span className="sun__kind">
              {types.map((t) => (
                <Mark key={t} group="damage" id={t} size={30} tone="spot" />
              ))}
              {KIND[kind] ?? 'Roll'} · No. {String(r.seq).padStart(3, '0')}
            </span>
          </div>
        ) : (
          <div className="sun__body sun__body--rest">
            <label className="sun__portrait" aria-label={portrait ? 'Change the portrait' : 'Add a portrait'}>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void setPortrait(file);
                  e.target.value = '';
                }}
              />
              {portrait ? <img src={portrait} alt={`Portrait of ${view.identity.name}`} /> : <span className="sun__mono">{view.identity.monogram}</span>}
            </label>
            <span className="sun__kind">The outcome lands here</span>
          </div>
        )}
      </div>
      {/* what was rolled, on a label of its own above the effects: a loud beat never covers it */}
      {r && (
        <span key={`t${r.seq}`} className="sun__label" data-still={still}>
          {r.title}
        </span>
      )}
      {r && verdict && (
        <span key={`${r.seq}${verdict.text}`} className="verdict" data-good={verdict.good} data-crit={crit} style={style}>
          {verdict.text}
        </span>
      )}
      <div className="deck">
        <section className="strip" data-on={!!r} aria-live="polite" aria-label="Roll result">
          {r ? (
            <div key={r.seq} className="strip__feed" data-still={still} style={style}>
              {r.kind === 'd20' ? <D20Strip r={r} still={still} onVerdict={setVerdict} /> : <AmountStrip r={r} still={still} />}
            </div>
          ) : (
            <Ledger />
          )}
        </section>
        <SceneTabs />
        <DicePad />
        <Caption />
        <RuleNote />
      </div>
      {landing && !reduced() && (
        <div key={landing.id} className="land" data-kind={landing.kind} data-territory={territory ?? undefined} style={style} aria-hidden="true">
          <i className="land__ring" />
          <i className="land__ring land__ring--2" />
          <i className="land__mark" />
        </div>
      )}
    </div>
  );
}
