/**
 * The stage of the table: the disc that breaks out of the mast, and beside it the event strip.
 * A played card flies to the dock at the strip's left; its dice land on the strip; the total slams
 * into the disc; the verdict is stamped over the disc's edge. Under the disc stand the situation
 * (what the fiction says of him and his target) and the line for the DM.
 *
 * A result that was already on the sheet when it opened, or that undo put back, is printed still.
 * The disc also answers what is not a roll: a spell cast, a teleport, a rest (moments).
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { sheetStore, useSheet } from '../../store/store';
import { reducedMotion } from '../fx';
import { usePlay } from '../view/PlayContext';
import { shrink, useImages } from '../view/images';
import { Mark, markDef } from '../seams/marks';
import { territoryOfRoll } from '../theme/territory';
import { KIND, useMoments, useShownTitle, wordSize } from '../play/Outcome';
import { SceneTabs } from '../play/Stage';
import { useEditing } from '../play/editing/editMode';
import { Event, settleOf } from './Event';
import { useStageFeedback } from './feedback';
import type { TableCard } from './hand';
import { FLIGHT_MS } from './play';
import { TargetPlate, YouPlate } from './Situation';
import { useTable } from './store';
import { TurnLine } from './TurnLine';
import { boostsFor, isConcentrationSave, isDeathSave, passed, stampOf } from './verdict';

/** The faces the disc passes through while the dice are in the air (a fixed run: it is a flicker, not a result). */
const TUMBLE = [7, 15, 3, 19, 11, 4, 18, 9];

/** The DC of the concentration save on the stage, kept for the roll (the prompt's DC goes when it is answered). */
export function useRollDc(): number | null {
  const c = usePlay();
  const { live } = c;
  const r = live.lastRoll;
  const kept = useRef<Record<number, number>>({});
  if (r?.kind !== 'd20' || !isConcentrationSave(c, r)) return null;
  const chain = r.seq - (r.boosts?.length ?? 0);
  if (live.concentrationDc !== null && kept.current[chain] === undefined) kept.current = { [chain]: live.concentrationDc };
  return kept.current[chain] ?? null;
}

export function TableStage({ cards, dc }: { cards: TableCard[]; dc: number | null }) {
  const c = usePlay();
  const { live, view, act } = c;
  const r = live.lastRoll;
  const played = useTable((s) => s.played);
  const kept = useSheet((s) => s.character.identity.portrait ?? null);
  const portrait = kept && kept.startsWith('data:image/') ? kept : null;
  const setPortrait = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    try {
      act.command('updateIdentity', { patch: { portrait: await shrink(file, 640) } });
    } catch {
      /* not a readable image: the portrait stays as it was */
    }
  };
  // a portrait added while it was kept by this browser alone moves into the character, once
  useEffect(() => {
    const old = useImages.getState().portrait;
    if (!old) return;
    if (!sheetStore().getState().character.identity.portrait) act.command('updateIdentity', { patch: { portrait: old } });
    void useImages.getState().setPortrait(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const editingName = useEditing('name');
  const title = useShownTitle(r);
  const anyMoment = useMoments(c);
  // at 0 hit points the disc says so and nothing else: an old spell's name or armor class is not true any more
  const deathRollOn = r?.kind === 'd20' && isDeathSave(c, r);
  const rolling = useTable((s) => s.rolling);
  // (a death save shows its total; once it has decided his fate and the dice have landed, the disc says the fate)
  const down = live.atZero && (!deathRollOn || (!!live.fate && !rolling));
  const moment = live.atZero ? null : anyMoment;
  // performed or printed still: decided once per result, with the moment its card took off
  const seen = useRef(r?.seq ?? -1);
  const flewAt = useRef(0);
  const playedN = useRef(played?.n ?? 0);
  if ((played?.n ?? 0) !== playedN.current) {
    playedN.current = played?.n ?? 0;
    flewAt.current = performance.now();
  }
  const decided = useRef<{ seq: number; still: boolean; t0: number }>({ seq: r?.seq ?? -1, still: true, t0: 0 });
  if (r && decided.current.seq !== r.seq) {
    const boosted = r.kind === 'd20' && (r.boosts?.length ?? 0) > 0;
    const flew = !boosted && performance.now() - flewAt.current < 120 && !reducedMotion();
    decided.current = { seq: r.seq, still: r.seq <= seen.current, t0: flew ? FLIGHT_MS - 30 : 0 };
    seen.current = Math.max(seen.current, r.seq);
  }
  const still = !!r && decided.current.still;
  const t0 = still ? 0 : decided.current.t0;
  const settle = !r || still || reducedMotion() ? 0 : r.kind === 'd20' && (r.boosts?.length ?? 0) > 0 ? 320 : settleOf(r, t0);
  const landing = useStageFeedback(settle, r?.seq);
  // a concentration save answers its own prompt: a pass keeps the spell; a failure drops it once
  // nothing is left that could still change the roll
  const ok = r?.kind === 'd20' ? passed(c, r, dc) : null;
  const canStillChange = r?.kind === 'd20' ? boostsFor(c, r, ok === false).length > 0 : false;
  const pending = r?.kind === 'd20' && isConcentrationSave(c, r) && live.concentrationDc !== null && !still;
  useEffect(() => {
    if (!pending || ok === null) return;
    if (ok) act.answerConcentration(true);
    else if (!canStillChange) act.answerConcentration(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, ok, canStillChange, r?.total]);

  const stamp = moment ? null : stampOf(c, r, dc);
  const crit = !!r && (r.kind === 'd20' ? r.nat20 && r.spec.kind === 'attack' : r.crit);
  const loose = !!r && r.kind === 'damage' && r.type === 'dice';
  const kind = down ? 'down' : moment ? 'moment' : r ? (r.kind === 'd20' ? r.spec.kind : loose ? 'dice' : r.kind) : 'rest';
  const types = r && r.kind !== 'd20' ? [...new Set(r.groups.map((g) => g.type).filter((t) => t && markDef('damage', t)))] : [];
  const style = { ['--settle' as string]: `${settle}ms` } as CSSProperties;
  const territory = moment ? moment.territory : r && !loose ? territoryOfRoll(r, view.attacks) : null;
  const restWords = live.tab !== 'combat' ? (live.tab === 'explore' ? 'Exploring' : 'In company') : live.atZero ? 'Down' : live.turn.phase === 'theirs' ? 'Their turn' : 'Your turn';
  return (
    <div className="outcome tstage" data-on={!!r} data-phase={live.turn.phase}>
      <i className="sun__shade" aria-hidden="true" />
      <div className="sun" data-kind={kind} data-territory={down ? undefined : (territory ?? undefined)} data-crit={crit && !moment && !down} data-on={!!r || !!moment || down} data-still={still && !moment} data-fate={live.fate?.kind} data-verdict={r && !moment && !down && stamp ? (stamp.good ? 'good' : 'bad') : undefined}>
        <i className="sun__p2" aria-hidden="true" />
        <i className="sun__p3" aria-hidden="true" />
        <i className="sun__disc" aria-hidden="true" />
        <i className="sun__dots" aria-hidden="true" />
        {down ? (
          <div key="down" className="sun__body sun__body--moment sun__body--down" role="status">
            <span className="sun__word" style={{ fontSize: wordSize(live.fate?.kind === 'stable' ? 'Stable' : 'Down') }}>
              {live.fate?.kind === 'dead' ? 'Dead' : live.fate?.kind === 'stable' ? 'Stable' : 'Down'}
            </span>
            <span className="sun__kind sun__kind--moment">0 hit points</span>
          </div>
        ) : moment ? (
          <div key={`m${moment.id}`} className="sun__body sun__body--moment" role="status">
            <span className="sun__word" style={{ fontSize: wordSize(moment.title) }}>
              {moment.title}
            </span>
            <span className="sun__kind sun__kind--moment">{moment.sub}</span>
          </div>
        ) : r ? (
          <div key={r.seq} className="sun__body" style={style}>
            {/* while the dice tumble the disc is not empty: passing faces in outline, until the total slams */}
            {!still && settle > 200 && r.kind === 'd20' && (
              <span className="sun__tumble" aria-hidden="true">
                <i>{TUMBLE.map((n) => `${n}\n`).join('')}</i>
              </span>
            )}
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
            {/* the disc is the stage of the outcome: in play a press on it opens nothing. The portrait
                is changed while the name is being edited (its pencil, or F2), never by a stray press */}
            {editingName ? (
              <label className="sun__portrait sun__portrait--edit" aria-label={portrait ? 'Change the portrait' : 'Add a portrait'}>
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
                <small className="sun__portrait-cap">{portrait ? 'Change the portrait' : 'Add a portrait'}</small>
              </label>
            ) : (
              <span className="sun__portrait">{portrait ? <img src={portrait} alt={`Portrait of ${view.identity.name}`} /> : <span className="sun__mono">{view.identity.monogram}</span>}</span>
            )}
            <span className="sun__kind">{restWords}</span>
          </div>
        )}
      </div>
      {r && !moment && !down && (
        <span key={`t${r.seq}`} className="sun__label" data-still={still}>
          {title}
        </span>
      )}
      {r && !moment && !down && stamp && (
        <span key={`${r.seq}${stamp.text}`} className="verdict" data-good={stamp.good} data-crit={crit} data-long={stamp.text.length > 12 || undefined} style={style}>
          {stamp.text}
        </span>
      )}
      <div className="tdeck">
        <div className="tdeck__under">
          <YouPlate cards={cards} dc={dc} />
          {/* the scene is chosen at the foot of his own plate: it is navigation, not part of an event */}
          <SceneTabs />
        </div>
        <Event cards={cards} still={still} t0={t0} dc={dc}>
          <TargetPlate cards={cards} />
        </Event>
      </div>
      <TurnLine />
      {landing && !reducedMotion() && !moment && (
        <div key={landing.id} className="land" data-kind={landing.kind} data-territory={territory ?? undefined} style={style} aria-hidden="true">
          <i className="land__ring" />
          <i className="land__ring land__ring--2" />
          <i className="land__mark" />
        </div>
      )}
    </div>
  );
}
