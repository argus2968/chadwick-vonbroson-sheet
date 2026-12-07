/**
 * The outcome stage. Every roll performs in one fixed home: the total lands in the sun (the big
 * vermilion disc in the corner of the mast), the dice, the reasons and the follow-ups print on the
 * strip beside it (`.deck`: the strip, then the scene tabs). The strip grows with what it holds;
 * controls added to it (the DM caption, copy, a dice pad) go inside `.strip` and push the stage down. Nothing here covers a control: the sun and the strip have their own ground, and
 * the impact marks that cross the mast for a few stepped beats take no pointer events.
 * Order is cause, then effect: dice land, dropped dice go to a dot screen, the total slams in,
 * the verdict is stamped.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result, RollResult } from '../view/controller';
import type { RollBoost } from '../view/types';
import { Icon } from '../icons';
import { Mark, markDef } from '../seams/marks';
import { Btn, Key } from '../primitives/kit';
import { useImages } from '../view/images';
import { sfx } from '../seams/sound';
import { fx } from '../seams/fx';
import { signed } from '../view/format';
import { SceneTabs } from './Stage';
import { territoryOf, territoryOfRoll } from '../theme/territory';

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

function CopyKey() {
  const { act, live } = usePlay();
  const copied = live.lastRoll !== null && live.copiedSeq === live.lastRoll.seq;
  return (
    <Btn size="sm" k="M" data-done={copied} onClick={() => void act.copyLastRoll()}>
      <Icon name={copied ? 'check' : 'copy'} size={11} />
      {copied ? 'Copied' : 'Copy for DM'}
    </Btn>
  );
}

interface Verdict {
  text: string;
  good: boolean;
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
  useEffect(() => {
    onVerdict(text ? { text, good: passed === true } : null);
    if (text && !r.nat20 && !still) fx.play(passed ? 'hit' : 'miss', { at: document.querySelector('.sun'), valence: passed ? 'favour' : 'harm' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, passed]);
  const why = r.outlook.canceled
    ? `Advantage (${r.outlook.adv.join(', ')}) and disadvantage (${r.outlook.dis.join(', ')}) cancel: one d20.`
    : r.outlook.mode === 'adv'
      ? `Advantage: ${r.outlook.adv.join(', ')}. Highest of ${r.outlook.pool} kept.`
      : r.outlook.mode === 'dis'
        ? `Disadvantage: ${r.outlook.dis.join(', ')}. Lowest kept.`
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
        {r.nat20 && attack && <span>Damage dice are doubled; dice that only apply later are not.</span>}
      </p>
      <div className="strip__keys">
        {attack && (
          <Btn tone="offence" size="sm" k="Enter" data-primary onClick={() => act.rollDamage(attack.id)}>
            {r.nat20 ? 'Critical damage' : 'Roll damage'}
          </Btn>
        )}
        {boosts.map((b) => (
          <Btn key={b.id} tone="tempo" size="sm" k={b.hotkey} onClick={() => act.boostRoll(b.id)}>
            {b.name} <small>{live.pools[b.poolId]}</small>
          </Btn>
        ))}
        <CopyKey />
        <Btn size="sm" k="Esc" className="strip__away" aria-label="Put the result away" onClick={act.dismissRoll}>
          Clear
        </Btn>
      </div>
    </>
  );
}

function AmountStrip({ r, still }: { r: AmountResult; still: boolean }) {
  const { act, view } = usePlay();
  const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
  let k = 0;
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
      <div className="strip__dice" data-kind={r.kind} data-many={r.groups.reduce((n, g) => n + g.dice.length, 0) > 8}>
        {r.groups.map((g, gi) => (
          <span key={gi} className="grp" data-kind={g.kind} data-territory={g.kind === 'healing' ? 'heal' : (territoryOf({ damageTypes: g.type ? [g.type] : [] }) ?? undefined)}>
            <span className="grp__dice">
              {g.type && <Mark group="damage" id={g.type} size={15} />}
              {g.dice.map((d, i) => (
                <Die key={i} value={d} sides={g.sides} delay={80 + Math.min(k++, 6) * 24} still={still} />
              ))}
            </span>
            <small>
              {g.dice.length}d{g.sides} {g.label}
              {r.crit && <em data-doubled={!!g.doubled}>{g.doubled ? ' ×2' : ' ×1'}</em>}
            </small>
          </span>
        ))}
        {r.flat !== 0 && <span className="strip__math">{signed(r.flat)}</span>}
      </div>
      <p className="strip__why">
        <span data-on="true">{r.kind === 'healing' ? `${r.total} hit points regained.` : split.length > 1 ? `${r.total} damage: ${split.map(([t, v]) => `${v} ${t}`).join(' + ')}.` : `${r.total} ${r.type} damage.`}</span>
        {r.crit && <span>Critical hit: weapon, spell and Sneak Attack dice are doubled.</span>}
      </p>
      <div className="strip__keys">
        {r.kind === 'damage' &&
          attack?.riders?.map((rd, i) => (
            <Btn key={rd.id} tone="offence" size="sm" k={i === 0 ? 'R' : undefined} onClick={() => act.rollRider(attack.id, rd.id)}>
              {rd.label}
            </Btn>
          ))}
        <CopyKey />
        <Btn size="sm" k="Esc" className="strip__away" aria-label="Put the result away" onClick={act.dismissRoll}>
          Clear
        </Btn>
      </div>
    </>
  );
}

const LEGEND: [string, string][] = [
  ['/', 'search'],
  ['1 2 3', 'scene'],
  ['N', 'new turn'],
  ['Z', 'undo'],
  ['H', 'hit points'],
  ['D', 'defend'],
  ['K', 'conditions'],
  ['M', 'copy'],
];

/** Seeded scatter for the ink off the sun, so a roll's landing is the same if it is drawn twice. */
function splatter(seed: number, count: number): CSSProperties[] {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 233280 + 49297) % 2147483647) / 2147483647);
  return Array.from({ length: count }, () => {
    const a = rnd() * Math.PI * 2;
    const d = 228 + rnd() * 70;
    const size = 5 + rnd() * 15;
    return { left: 140 + Math.cos(a) * d - size / 2, top: 175 + Math.sin(a) * d * 0.9 - size / 2, width: size, height: size * (0.7 + rnd() * 0.5) };
  });
}

/** The quiet landing of a roll that is no event of its own (a check, a save, an attack roll before its verdict): two rings and a little ink off the sun. */
function Impact({ r, settle }: { r: RollResult; settle: number }) {
  const blobs = splatter(r.seq, 4).filter((b) => (b.left as number) > 4 && (b.top as number) > 4);
  return (
    <div key={r.seq} className="imp" data-kind={r.kind} style={{ ['--settle' as string]: `${settle}ms` }} aria-hidden="true">
      <i className="imp__ring" />
      <i className="imp__ring imp__ring--2" />
      {blobs.map((b, i) => (
        <i key={i} className="imp__blob" style={b} />
      ))}
    </div>
  );
}

const KIND: Record<string, string> = { attack: 'To hit', check: 'Check', skill: 'Check', tool: 'Check', save: 'Save', initiative: 'Initiative', damage: 'Damage', healing: 'Healing' };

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
  // Which event this result is. A critical hit, a damage roll and a healing roll are sequences of
  // the effects library, each its own; anything else lands quietly with the sheet's own rings.
  const event: 'crit' | 'hit' | 'heal' | null = !r ? null : r.kind === 'd20' ? (r.nat20 && r.spec.kind === 'attack' ? 'crit' : null) : r.kind === 'healing' ? 'heal' : r.crit ? 'crit' : 'hit';
  useEffect(() => {
    if (seq === undefined || still || !r) return;
    if (!event) {
      sfx('clack', 80);
      sfx('thud', settle);
      return;
    }
    const damageTypes = r.kind === 'd20' ? [] : [...new Set(r.groups.flatMap((g) => (g.type ? [g.type] : [])))];
    // cause before effect: the dice land, then the sequence fires as the total arrives. A crit prints
    // the total in its burst (its slab covers the sun for the beat); a hit's burst is hollow over the
    // sun's own numeral. The sheet's verdict stamp is the only lettering, so the sequence prints none.
    const id = window.setTimeout(() => fx.play(event, { at: document.querySelector('.sun__disc'), damageTypes, label: null, ...(event === 'crit' ? { text: r.total } : {}) }), settle);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  useEffect(() => {
    if (!r || r.kind !== 'd20') setVerdict(r?.crit ? { text: 'Critical', good: true } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  const crit = !!r && (r.kind === 'd20' ? r.nat20 && r.spec.kind === 'attack' : r.crit);
  const kind = r ? (r.kind === 'd20' ? r.spec.kind : r.kind) : 'rest';
  const types = r && r.kind !== 'd20' ? [...new Set(r.groups.map((g) => g.type).filter((t) => t && markDef('damage', t)))] : [];
  const style = { ['--settle' as string]: `${settle}ms` };
  // the sun prints in the ink of what was rolled: healing, a save, an arcane attack; a check lands on the stage's own
  const territory = r ? territoryOfRoll(r, view.attacks) : null;
  return (
    <div className="outcome">
      <i className="sun__shade" aria-hidden="true" />
      <div className="sun" data-kind={kind} data-territory={territory ?? undefined} data-crit={crit} data-on={!!r} data-still={still}>
        <i className="sun__p2" aria-hidden="true" />
      <i className="sun__p3" aria-hidden="true" />
        <i className="sun__disc" aria-hidden="true" />
        <i className="sun__dots" aria-hidden="true" />
        {r ? (
          <div key={r.seq} className="sun__body" style={style}>
            <span className="sun__title">{r.title}</span>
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
          <div className="strip__rest">
            {[LEGEND.slice(0, 4), LEGEND.slice(4)].map((row, i) => (
              <ul key={i} className="strip__legend">
                {row.map(([k, what]) => (
                  <li key={k}>
                    {k.split(' ').map((cap) => (
                      <kbd key={cap} className="keycap">
                        {cap}
                      </kbd>
                    ))}
                    <b>{what}</b>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        )}
      </section>
      <SceneTabs />
      </div>
      {r && !event && !still && !reduced() && <Impact r={r} settle={settle} />}
    </div>
  );
}
