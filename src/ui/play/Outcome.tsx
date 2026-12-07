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
 * Nothing here changes size when a roll lands: each part keeps the room its fullest ordinary state
 * needs (the strip's height is a band variable, the caption keeps the rows of a whole exchange and
 * only grows past them, never cutting a line), so nothing below moves under the pointer. At rest
 * the strip lists the last things that happened.
 *
 * Order is cause, then effect: dice land, dropped dice go to a dot screen, the sum prints, the
 * total slams into the sun, the verdict is stamped. The effects are fired by play events
 * (combat/feedback.ts); a result put back by undo or a reload is printed still.
 *
 * The disc also answers what is not a roll: a spell cast, a teleport, a rest, a level, getting
 * back up (combat/moment.ts). A moment takes the disc in the ink of what happened and gives it
 * back to the next roll.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { sheetStore, useSheet } from '../../store/store';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result, PlayController, RollResult } from '../view/controller';
import type { RollBoost } from '../view/types';
import { Mark, markDef } from '../seams/marks';
import { fx, punch } from '../seams/fx';
import { Btn, DamageLine, Key } from '../primitives/kit';
import { shrink, useImages } from '../view/images';
import { emitPlayEvent, onPlayEvent } from '../view/feedback';
import { signed } from '../view/format';
import { SceneTabs } from './Stage';
import { territoryOf, territoryOfRoll, type Territory } from '../theme/territory';
import { Caption, Ledger } from './combat/Caption';
import { DicePad } from './combat/DicePad';
import { useOutcomeFeedback } from './combat/feedback';
import { useMoment, type Moment } from './combat/moment';
import { attackLabel } from './combat/parts';
import { plainLine, plainReasons, properAfterColon, riderName } from './combat/words';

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

/** Roll boosts that can still be spent on this roll (the engine says which a roll takes: a mount's own roll takes none). */
function useBoosts(r: D20Result, failed: boolean): RollBoost[] {
  const { view, live } = usePlay();
  return view.rollBoosts.filter(
    (b) => b.appliesTo.includes(r.spec.kind) && (live.pools[b.poolId] ?? 0) > 0 && !r.boosts?.some((x) => x.name === b.name) && (!b.onFailOnly || failed) && (b.id === 'lucky' ? r.can?.lucky !== false : b.id === 'favored' ? r.can?.favored !== false : true),
  );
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
      <span className="strip__away-w">Clear</span> <Key>Esc</Key>
    </button>
  );
}

function D20Strip({ r, still, onVerdict }: { r: D20Result; still: boolean; onVerdict(v: Verdict | null): void }) {
  const { act, view, live, sneak } = usePlay();
  const attack = r.spec.attack ? view.attacks.find((a) => a.id === r.spec.attack?.id) : undefined;
  const isAttack = r.spec.kind === 'attack';
  const isDeath = !!view.deathSave && r.spec.id === view.deathSave.id;
  const isConc = r.spec.id === view.vitals.concentrationSave.id;
  // a concentration save knows its DC; a death save is always against 10
  const preset = isDeath ? '10' : isConc && live.concentrationDc !== null ? String(live.concentrationDc) : '';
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
  // 2014 rules: a natural 20 or 1 decides attack rolls only (and the death save's special cases); checks and saves compare totals
  const passed = isAttack && r.nat20 ? true : isAttack && r.nat1 ? false : isDeath && r.nat20 ? true : isDeath && r.nat1 ? false : target === null ? null : r.total >= target;
  const boosts = useBoosts(r, passed === false);
  // Lucky's die is rolled after the others: the engine lists it with them, the strip prints it once, marked
  const lucky = r.boosts?.filter((b) => b.kind === 'extra-d20') ?? [];
  const luckyCount = lucky.reduce((n, b) => n + b.dice.length, 0);
  const own = luckyCount === 0 ? r.dice : r.dice.length > luckyCount ? r.dice.slice(0, r.dice.length - luckyCount) : r.outlook.flat10 ? [10] : [];
  const added = r.boosts?.filter((b) => b.kind === 'add-dice') ?? [];
  const extras = r.extras ?? [];
  const flat = r.bonus - extras.reduce((n, e) => n + e.dice.reduce((a, d) => a + d, 0), 0);
  const keptAt = own.indexOf(r.kept);
  const luckyKept = keptAt < 0;
  // under disadvantage Lucky makes it a choice among all the dice (PHB p. 167): the "lowest kept" mark no longer holds
  const luckyChoice = luckyCount > 0 && r.outlook.mode === 'dis' && !r.outlook.canceled;
  const sa = attack ? sneak(attack) : null;
  const text = isDeath
    ? r.nat20
      ? 'Back up: 1 hit point'
      : r.nat1
        ? 'Natural 1: two failures'
        : passed === null
          ? null
          : passed
            ? 'Pass'
            : 'Failure'
    : isAttack
      ? r.nat20
        ? 'Critical hit'
        : r.nat1
          ? 'Natural 1: miss'
          : passed === null
            ? null
            : passed
              ? 'Hit'
              : 'Miss'
      : passed === null
        ? null
        : passed
          ? 'Pass'
          : 'Fail';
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
  // A concentration save answers its own prompt: a pass keeps the spell; a failure drops it once
  // nothing is left that could still change the roll (Lucky, Favored by the Gods). Kept and Lost on
  // the prompt stay for a ruling by hand.
  const pending = isConc && live.concentrationDc !== null && !still;
  const canStillChange = boosts.length > 0;
  useEffect(() => {
    if (!pending || passed === null) return;
    if (passed) act.answerConcentration(true);
    else if (!canStillChange) act.answerConcentration(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, passed, canStillChange, r.total]);
  // "Advantage: War Caster", never "Advantage: Advantage"
  const adv = plainReasons(r.outlook.adv, 'advantage', r.spec.advantage);
  const dis = plainReasons(r.outlook.dis, 'disadvantage');
  const why = r.outlook.flat10
    ? 'Clockwork Amulet: no die, the d20 counts as 10.'
    : r.outlook.canceled
      ? `Advantage (${adv.join(', ')}) and disadvantage (${dis.join(', ')}) cancel: one d20.`
      : r.outlook.mode === 'adv'
        ? `Advantage: ${adv.join(', ')}. Highest of ${r.outlook.pool} kept.`
        : r.outlook.mode === 'dis'
          ? `Disadvantage: ${dis.join(', ')}.${luckyChoice ? '' : ' Lowest kept.'}`
          : 'One d20.';
  const missed = isAttack && r.nat1;
  return (
    <>
      <div className="strip__dice" data-mode={r.outlook.mode}>
        {own.map((d, i) => (
          <Die key={i} value={d} sides={20} kept={!luckyKept && i === keptAt} delay={80 + i * 36} still={still} />
        ))}
        {lucky.map((b) =>
          b.dice.map((d, i) => (
            <span key={`${b.name}${i}`} className="strip__lucky" title={`${b.name}: one more d20`}>
              <Die value={d} sides={20} kept={luckyKept} boost delay={80} still={still} />
              <small>{b.name}</small>
            </span>
          )),
        )}
        {r.outlook.pool > 1 && !luckyChoice && <Mark group="situation" id={r.outlook.mode === 'dis' ? 'disadvantage' : 'advantage'} size={16} className="strip__keep" />}
        <span className="strip__math">
          {signed(flat)}
          {extras.map((e) => (
            <span key={e.label} className="strip__extra" title={`${e.label}: ${e.dice.length}d${e.sides}`}>
              +
              {e.dice.map((d, i) => (
                <Die key={i} value={d} sides={e.sides} delay={110 + i * 24} still={still} />
              ))}
              <small>{e.label}</small>
            </span>
          ))}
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
        {/* in order of weight: where the lines run out (two on the standard band) the last sentence is the one cut */}
        <span>{why}</span>
        {missed && <span>A natural 1 misses whatever the total.</span>}
        {r.note && <span data-on="true">{plainLine(r.note)}.</span>}
        {sa && isAttack && !missed && <span data-on={sa.applies}>{properAfterColon(sa.reason)}.</span>}
        {r.nat20 && attack && <span>Critical: damage dice doubled.</span>}
        {luckyCount > 0 && <span>{luckyChoice ? 'Lucky: a third d20, choose any of the three.' : 'Lucky: one more d20, the higher is used.'}</span>}
      </p>
      {/* with two boosts on offer the row is full: the names take two lines and Clear keeps its key cap only */}
      <div className="strip__keys" data-crowd={(attack && boosts.length >= 2) || undefined}>
        {attack && (
          <Btn tone="offence" size="sm" k="Enter" data-primary data-dim={missed || undefined} aria-label={missed ? 'Roll damage anyway: a natural 1 is a miss' : undefined} onClick={() => act.rollDamage(attack.id)}>
            {r.nat20 ? 'Critical damage' : missed ? 'Roll anyway' : 'Roll damage'}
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
  // an attack that states no damage type deals "9 damage", not "9 damage damage"
  const typed = r.type && r.type !== 'damage' ? `${r.type} ` : '';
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
        {r.groups.map((g, gi) => {
          // on a critical hit a doubled group says its own dice and the doubling ("1d8 ×2"), so 2d8 is never read as four dice
          const doubled = r.crit && !!g.doubled && g.dice.length % 2 === 0;
          return (
            <span key={gi} className="grp" data-kind={g.kind} data-territory={g.kind === 'healing' ? 'heal' : (territoryOf({ damageTypes: g.type ? [g.type] : [] }) ?? undefined)}>
              <span className="grp__dice">
                {g.type && <Mark group="damage" id={g.type} size={15} />}
                {g.dice.map((d, i) => (
                  <Die key={i} value={d} sides={g.sides} delay={80 + Math.min(k++, 6) * 24} still={still} />
                ))}
              </span>
              <small>
                {doubled ? g.dice.length / 2 : g.dice.length}d{g.sides}
                {r.crit && <em data-doubled={doubled}>{doubled ? ' ×2' : ' ×1'}</em>} {loose ? '' : g.label}
              </small>
            </span>
          );
        })}
        <span className="strip__math">
          {r.flat !== 0 && signed(r.flat)}
          <b className="strip__sum">= {r.total}</b>
        </span>
      </div>
      <p className="strip__why">
        <span data-on="true">
          {r.kind === 'healing' ? `${r.total} hit points regained.` : loose ? `Loose dice: ${r.total}.` : split.length > 1 ? `${r.total} damage: ${split.map(([t, v]) => `${v} ${t}`).join(' + ')}.` : `${r.total} ${typed}damage.`}
        </span>
        {r.crit && <span>Critical hit: weapon, spell and Sneak Attack dice are doubled.</span>}
      </p>
      <div className="strip__keys">
        {r.kind === 'damage' &&
          attack?.riders?.map((rd, i) => (
            <Btn key={rd.id} tone="offence" size="sm" k={i === 0 ? 'R' : undefined} aria-label={`${rd.label}: roll`} onClick={() => act.rollRider(attack.id, rd.id)}>
              {/* one line: what it is, without the attack's own name, and the dice it rolls */}
              <span className="strip__rider">
                {riderName(rd.label, attack.name)} <DamageLine spec={rd.damage} compact />
              </span>
            </Btn>
          ))}
        <Away />
      </div>
    </>
  );
}

export const KIND: Record<string, string> = { attack: 'To hit', check: 'Check', skill: 'Check', tool: 'Check', save: 'Save', initiative: 'Initiative', damage: 'Damage', healing: 'Healing', dice: 'Dice' };

/**
 * What was rolled, in the words the rows use. The engine titles a roll with the attack record's
 * stored name (the old sheet's shorthand, which the line for the DM keeps); the disc says the name
 * printed on the row.
 */
export function useShownTitle(r: RollResult | null): string {
  const { view } = usePlay();
  const records = useSheet((s) => s.character.attacks);
  if (!r) return '';
  const id = r.kind === 'd20' ? r.spec.attack?.id : r.attackId;
  const attack = id ? view.attacks.find((a) => a.id === id) : undefined;
  const record = id ? records.find((a) => a.id === id) : undefined;
  if (!attack || !record) return plainLine(r.title) || r.title;
  const shown = attackLabel(attack);
  return r.title.startsWith(record.name) ? `${shown}${r.title.slice(record.name.length)}` : r.title;
}

const REST: Record<string, [string, string, Territory]> = {
  short: ['Short rest', 'Short-rest uses are back', 'heal'],
  long: ['Long rest', 'Hit points, slots and uses are back', 'heal'],
  dawn: ['Dawn', 'What recharges at dawn is back', 'tempo'],
  dusk: ['Sunset', 'What recharges at sunset is back', 'tempo'],
};

/**
 * Publishes the moments the outcome stage can read from the character itself, whoever caused them:
 * a spell cast (the log), a rest (the play event), a level applied, getting back up from 0.
 * Returns the moment to print, while no newer roll has taken the disc back.
 */
export function useMoments(c: PlayController): Moment | null {
  const now = useRef(c);
  now.current = c;
  const last = useSheet((s) => s.character.log.at(-1));
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null) seen.current = new Set(sheetStore().getState().character.log.map((e) => e.id));
  const level = c.view.identity.level;
  const wasLevel = useRef(level);
  const acWas = useRef(c.ac);
  const show = (m: { title: string; sub: string; territory: Territory | null }, effect: 'arm' | 'heal' | 'rest' | null = 'arm') => {
    // after the screen has printed the change, so the roll on the strip (if this change made one) is known
    window.setTimeout(() => {
      useMoment.getState().show({ ...m, rollSeq: now.current.live.lastRoll?.seq ?? null });
      const sun = document.querySelector('.sun');
      punch(sun, 'pop');
      if (effect) fx.play(effect, { at: document.querySelector('.sun__disc') ?? sun, valence: 'favour', label: null });
    }, 0);
  };
  useEffect(() => {
    const ac = acWas.current;
    acWas.current = c.ac;
    if (!last || seen.current!.has(last.id)) return;
    seen.current!.add(last.id);
    // an entry that came with an imported file or an undone step is history, not a moment
    if (Date.now() - last.at > 4000) return;
    const { view, live } = now.current;
    if (last.command === 'castSpell') {
      const spell = (view.spells ?? []).filter((s) => last.text.toLowerCase().includes(s.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
      if (!spell) return;
      const sub = now.current.ac !== ac ? `Armor class ${now.current.ac}` : live.concentration === spell.id ? 'Concentrating' : spell.level === 0 ? 'Cantrip' : `Level ${spell.level} spell`;
      show({ title: spell.name, sub, territory: territoryOf({ ...(spell.school ? { school: spell.school } : {}) }, 'arcane') });
    } else if (last.command === 'applyLevel' && view.identity.level !== wasLevel.current) {
      show({ title: `Level ${view.identity.level}`, sub: view.identity.classes.map((x) => `${x.name} ${x.level}`).join(' · '), territory: 'tempo' });
    }
    wasLevel.current = view.identity.level;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id]);
  useEffect(
    () =>
      onPlayEvent((e) => {
        if (e.kind === 'rest' && e.tags.rest) {
          const [title, sub, territory] = REST[e.tags.rest] ?? REST.short!;
          show({ title, sub, territory }, null);
        } else if (e.kind === 'revived') {
          // a death save's natural 20 is a roll: its own verdict says it. This is for healing that brings him back.
          window.setTimeout(() => {
            const { live } = now.current;
            if (live.lastRoll?.kind === 'd20' && live.lastRoll.spec.id === now.current.view.deathSave?.id && live.lastRoll.nat20) return;
            show({ title: 'Back up', sub: `${live.hp} hit point${live.hp === 1 ? '' : 's'}`, territory: 'heal' }, 'heal');
          }, 0);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const moment = useMoment((s) => s.moment);
  return moment && moment.rollSeq === (c.live.lastRoll?.seq ?? null) ? moment : null;
}

/** The one-column band of the layout (src/styles/layout.css): the sheet is this wide or narrower. */
const ONE_COLUMN_MAX = 820;

/**
 * In one column the strip and the line for the DM are printed in the stage's slot, between the roll
 * bar and the rows, so a roll, its result and its line are on one screen (the strip stays at the top
 * of the window while the rows scroll). Returns that slot while the sheet is that narrow, else null.
 */
function useStageSlot(): Element | null {
  const [slot, setSlot] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const sheet = document.querySelector('.sheet');
    if (!sheet) return;
    const find = () => setSlot(sheet.getBoundingClientRect().width <= ONE_COLUMN_MAX ? document.querySelector('[data-strip-slot]') : null);
    find();
    const seen = new ResizeObserver(find);
    seen.observe(sheet);
    return () => seen.disconnect();
  }, []);
  return slot && slot.isConnected ? slot : null;
}

/** The size a moment's words are set at, so the longest word fits the disc. */
export const wordSize = (title: string): number => {
  const longest = Math.max(...title.split(/\s+/).map((w) => w.length), 1);
  return Math.round(Math.max(40, Math.min(124, 470 / longest)));
};

export function Outcome() {
  const c = usePlay();
  const { live, view } = c;
  const r = live.lastRoll;
  // The portrait is part of the character (identity.portrait), so it travels with the export, an
  // import brings it back, each character has its own and a command can set it. Only an image held
  // in the character itself is shown: a web address would be a request to another host.
  const kept = useSheet((s) => s.character.identity.portrait ?? null);
  const portrait = kept && kept.startsWith('data:image/') ? kept : null;
  const setPortrait = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    try {
      c.act.command('updateIdentity', { patch: { portrait: await shrink(file, 640) } });
    } catch {
      /* not a readable image: the portrait stays as it was */
    }
  };
  // a portrait added while it was kept by this browser alone moves into the character, once
  useEffect(() => {
    const old = useImages.getState().portrait;
    if (!old) return;
    if (!sheetStore().getState().character.identity.portrait) c.act.command('updateIdentity', { patch: { portrait: old } });
    void useImages.getState().setPortrait(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const title = useShownTitle(r);
  const moment = useMoments(c);
  const slot = useStageSlot();
  // a result that was already on the sheet when it opened (reload) is printed still, not performed
  // (the same goes for a result that undo puts back). Decided once per result, so a re-render mid-beat changes nothing.
  const seen = useRef(r?.seq ?? -1);
  const decided = useRef<{ seq: number; still: boolean }>({ seq: r?.seq ?? -1, still: true });
  if (r && decided.current.seq !== r.seq) {
    decided.current = { seq: r.seq, still: r.seq <= seen.current };
    seen.current = Math.max(seen.current, r.seq);
  }
  const still = !!r && decided.current.still;
  const n = r ? (r.kind === 'd20' ? r.dice.length : r.groups.reduce((s, g) => s + g.dice.length, 0)) : 0;
  const settle = !r || still || reduced() ? 0 : r.kind === 'd20' ? 80 + (r.dice.length - 1) * 36 + 70 : 80 + Math.min(n - 1, 6) * 24 + 70;
  const seq = r?.seq;
  const landing = useOutcomeFeedback(settle, seq);
  useEffect(() => {
    if (!r || r.kind !== 'd20') setVerdict(r?.crit ? { text: 'Critical', good: true } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  const crit = !!r && (r.kind === 'd20' ? r.nat20 && r.spec.kind === 'attack' : r.crit);
  const loose = !!r && r.kind === 'damage' && r.type === 'dice';
  const kind = moment ? 'moment' : r ? (r.kind === 'd20' ? r.spec.kind : loose ? 'dice' : r.kind) : 'rest';
  const types = r && r.kind !== 'd20' ? [...new Set(r.groups.map((g) => g.type).filter((t) => t && markDef('damage', t)))] : [];
  const style = { ['--settle' as string]: `${settle}ms` } as CSSProperties;
  // the sun prints in the ink of what was rolled: healing, a save, an arcane attack; a check and loose dice land on the stage's own
  const territory = moment ? moment.territory : r && !loose ? territoryOfRoll(r, view.attacks) : null;
  const strip = (
    <section className="strip" data-on={!!r} aria-live="polite" aria-label="Roll result">
      {r ? (
        <div key={r.seq} className="strip__feed" data-still={still} style={style}>
          {r.kind === 'd20' ? <D20Strip r={r} still={still} onVerdict={setVerdict} /> : <AmountStrip r={r} still={still} />}
        </div>
      ) : (
        <Ledger />
      )}
    </section>
  );
  return (
    <div className="outcome" data-on={!!r} data-split={!!slot || undefined}>
      <i className="sun__shade" aria-hidden="true" />
      <div className="sun" data-kind={kind} data-territory={territory ?? undefined} data-crit={crit && !moment} data-on={!!r || !!moment} data-still={still && !moment}>
        <i className="sun__p2" aria-hidden="true" />
        <i className="sun__p3" aria-hidden="true" />
        <i className="sun__disc" aria-hidden="true" />
        <i className="sun__dots" aria-hidden="true" />
        {moment ? (
          <div key={`m${moment.id}`} className="sun__body sun__body--moment" role="status">
            <span className="sun__word" style={{ fontSize: wordSize(moment.title) }}>
              {moment.title}
            </span>
            <span className="sun__kind sun__kind--moment">{moment.sub}</span>
          </div>
        ) : r ? (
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
      {r && !moment && (
        <span key={`t${r.seq}`} className="sun__label" data-still={still}>
          {title}
        </span>
      )}
      {r && !moment && verdict && (
        <span key={`${r.seq}${verdict.text}`} className="verdict" data-good={verdict.good} data-crit={crit} data-long={verdict.text.length > 12 || undefined} style={style}>
          {verdict.text}
        </span>
      )}
      <div className="deck">
        {!slot && strip}
        <SceneTabs />
        <DicePad />
        {!slot && <Caption />}
      </div>
      {slot &&
        createPortal(
          <>
            <Caption />
            {strip}
          </>,
          slot,
        )}
      {landing && !reduced() && !moment && (
        <div key={landing.id} className="land" data-kind={landing.kind} data-territory={territory ?? undefined} style={style} aria-hidden="true">
          <i className="land__ring" />
          <i className="land__ring land__ring--2" />
          <i className="land__mark" />
        </div>
      )}
    </div>
  );
}
