/**
 * The roll bar: how the next roll is made, decided in one place at the top of the stage.
 *
 *   [ what will be rolled, and why ] [ Disadvantage | Normal | Advantage ] [ Clockwork ] [ Inspiration ]
 *                                    [ Sneak Attack: Auto | Apply | Hold for later, and whether it is allowed ]
 *
 * The readout on the left heads the column of to-hit keys: it is the mode the rows will really be
 * rolled in (the states that grant or impose it, from the adapter's outlook) and the dice that
 * come with it. The keys beside it are what he sets by hand. An option that cannot be used now says
 * why, and can still be chosen: the roll then reports a rule warning. In Explore and Social the
 * second row holds the cantrip that adds a die to a check, where Combat has Sneak Attack.
 */
import type { ReactNode } from 'react';
import { rulingsOf } from '../../../engine/rulings';
import { useSheet } from '../../../store/store';
import { usePlay } from '../../view/PlayContext';
import type { RollBarOption, RollOutlook, SneakMode } from '../../view/controller';
import { Key } from '../../primitives/kit';
import { useTip } from '../../primitives/Tooltip';
import { Mark, PoolMark } from '../../seams/marks';
import { fx } from '../../seams/fx';
import { Fn, outlookSignature as signature, useLeadOutlook, useStageRows } from './parts';
import { diceWords, modeWord, plainReason } from './words';

const cap1 = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
/** A mode set by hand does not end with the roll: the reason says so. */
const byHand = (reason: string): string => (/set by hand/i.test(reason) ? `${reason}: stays until pressed again` : reason);
const lower1 = (s: string): string => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

export const ROLL_KEYS: Record<RollBarOption, string> = { dis: 'X', normal: '', adv: 'A', clockwork: '=', inspiration: '*' };
export const SNEAK_KEY = 'B';
const SNEAK_ORDER: SneakMode[] = ['auto', 'apply', 'hold'];
/** What each option is, said in full for labels read aloud. */
const FULL: Record<RollBarOption, string> = { dis: 'Disadvantage', normal: 'Normal', adv: 'Advantage', clockwork: 'Clockwork Amulet, the d20 counts as 10 on the next attack roll', inspiration: 'Inspiration: advantage on one roll' };

/** What pressing an option of the roll bar does: a second press of the one that is set goes back to a normal roll. */
export function useRollBarPress(): (id: RollBarOption) => void {
  const { live, act } = usePlay();
  return (id) => {
    const opt = live.rollBar.options.find((x) => x.id === id);
    if (id === 'normal') return act.setRollBar('normal');
    if (id === 'inspiration') {
      if (!isSet(live, 'inspiration')) return act.setRollBar('inspiration');
      // Inspiration that applies by itself stays until it is spent: giving it up is its own change
      return opt?.sticky ? act.toggleInspiration() : act.setRollBar('normal');
    }
    return act.setRollBar(isSet(live, id) ? 'normal' : id);
  };
}

/** Whether an option of the bar is on, read from what is true now (two can be: Inspiration he holds and a mode set by hand). */
function isSet(live: ReturnType<typeof usePlay>['live'], id: RollBarOption): boolean {
  if (id === 'clockwork') return live.clockworkArmed;
  if (id === 'inspiration') return live.rollBar.value === 'inspiration' || (live.inspiration && !!live.rollBar.options.find((x) => x.id === 'inspiration')?.sticky);
  if (id === 'normal') return live.rollMode === 'normal' && !live.clockworkArmed && !isSet(live, 'inspiration');
  return live.rollMode === id && !live.clockworkArmed;
}

export function useSneakCycle(): () => void {
  const { live, act } = usePlay();
  return () => act.setSneakMode(SNEAK_ORDER[(SNEAK_ORDER.indexOf(live.sneakMode) + 1) % SNEAK_ORDER.length]!);
}

export function RollBar() {
  const { view, live, act, sneak } = usePlay();
  const tip = useTip();
  const rulings = rulingsOf(useSheet((s) => s.character));
  const press = useRollBarPress();
  const rows = useStageRows();
  const combat = live.tab === 'combat';

  // ---- what the rows will really be rolled with: the commonest outlook leads, the rest are named
  const { lead: o, signature: leadSig, outs: rowOuts } = useLeadOutlook();
  const outs = rowOuts.map((x) => ({ name: x.row.name, spec: x.row.spec!, o: x.o }));
  const others = outs.filter((x) => signature(x.o) !== leadSig);
  const headMode = o.flat10 ? 'flat' : o.canceled ? 'cancel' : o.mode;

  // ---- the dice each mode means for these rows
  const advPools = new Set(outs.map((x) => (x.spec.elvenAccuracy ? 3 : 2)));
  const advDice = advPools.size > 1 ? '2 or 3 d20' : `${[...advPools][0] ?? 2}d20`;
  // Inspiration: the plate says whether he holds it; pressing it spends what he holds on the next roll
  const insp = live.rollBar.options.find((x) => x.id === 'inspiration');
  const inspOn = isSet(live, 'inspiration');
  const inspNote = insp?.sticky && live.inspiration ? 'held: on the next roll' : insp?.available ? (inspOn ? 'spent on the next roll' : 'held: press to spend') : inspOn ? 'none held: rule bent' : 'none held';
  const sub: Record<RollBarOption, string> = { dis: '2d20 · lowest', normal: '1d20', adv: `${advDice} · highest`, clockwork: 'd20 = 10 · next attack', inspiration: inspNote };
  // the rule card of each key: the item that gives the option, or the rule
  const amulet = live.rollBar.options.find((x) => x.id === 'clockwork');
  const termOf: Record<RollBarOption, string | undefined> = {
    dis: 'adv-modes',
    normal: 'adv-modes',
    adv: 'adv-modes',
    clockwork: live.items.find((i) => !!amulet && amulet.label.startsWith(i.name))?.term,
    inspiration: 'inspiration-rule',
  };

  const option = (id: RollBarOption, label: string, extra?: ReactNode) => {
    const opt = live.rollBar.options.find((x) => x.id === id);
    if (!opt) return null;
    const on = isSet(live, id);
    const key = ROLL_KEYS[id];
    // the reason it cannot be used now takes the note's place, in its first few words (the label read aloud says it in full)
    const note = id === 'inspiration' ? sub[id] : !opt.available && opt.reason ? opt.reason.replace(/:.*$/, '') : (extra ?? sub[id]);
    return (
      <button
        type="button"
        className="rk"
        data-opt={id}
        data-available={opt.available}
        aria-pressed={on}
        aria-keyshortcuts={key || undefined}
        aria-label={`${FULL[id]}: ${on ? 'on' : 'off'}${opt.available ? '' : `. Not available now: ${opt.reason ?? ''}. It can still be set`}`}
        onClick={(e) => {
          if (id !== 'normal') fx.play(on ? 'disarm' : 'arm', { at: e.currentTarget, valence: id === 'dis' ? 'harm' : 'favour' });
          press(id);
        }}
        {...tip(termOf[id])}
      >
        {key && <Key>{key}</Key>}
        <span className="rk__l">
          <b>{label}</b>
          <small>{note}</small>
        </span>
      </button>
    );
  };

  // ---- the Clockwork option is left out for a character with nothing that offers it
  const ownsClock = !live.rollBar.options.find((x) => x.id === 'clockwork')?.absent;

  // ---- Sneak Attack: whether it is allowed now, said once for the rows
  const sneaky = rows.flatMap((r) => (r.attack?.sneak ? [{ name: r.name, dice: r.attack.sneak.dice, s: sneak(r.attack) }] : []));
  const sneakDice = sneaky[0]?.dice ?? 0;
  const yes = sneaky.filter((x) => x.s?.applies);
  const no = sneaky.filter((x) => x.s && !x.s.applies);
  const tail = (reason: string | undefined) => cap1((reason ?? '').replace(/^[^:]*:\s*/, '').replace(/^ranged:\s*/i, ''));
  // used this turn already: by the old sheet's ruling the dice are added again, and the bar says so
  const usedAgain = live.economy.sneak && rulings.sneakAttackNotLimitedPerTurn && yes.length > 0;
  const sneakLine =
    live.sneakMode === 'hold'
      ? 'Held: no Sneak Attack dice until you change this.'
      : live.sneakMode === 'apply'
        ? `Added to the next damage roll, whatever the rules say. Then back to Auto.`
        : usedAgain
          ? 'Used this turn. Your ruling adds it again (Rulings, J: once a turn by the book).'
        : yes.length === 0
          ? `Not allowed now: ${tail(no[0]?.s?.reason)}.`
          : no.length === 0
            ? `Allowed now: ${tail(yes[0]?.s?.reason)}.`
            : `Allowed on ${yes.length} of ${sneaky.length}. ${no.map((x) => x.name).join(', ')}: ${lower1(tail(no[0]?.s?.reason))}.`;
  const sneakOk = live.sneakMode === 'apply' || (live.sneakMode === 'auto' && yes.length > 0);

  const g = view.explore.guidance;
  const guiding = live.concentration === g.id;
  // the adapter names the cantrip only when the character knows one (its rule card key comes with it)
  const hasGuidance = !!g.term;

  return (
    <section className="rollbar" data-mode={headMode} data-scene={live.tab} aria-label="How the next roll is made">
      <i className="rollbar__slab" aria-hidden="true" />
      <div className="rollbar__head" data-mode={headMode} role="status">
        <span className="rollbar__cap">{combat ? 'To hit' : 'Checks'}</span>
        <span className="rollbar__dice" aria-hidden="true">
          {o.flat10 ? <b className="rollbar__ten">10</b> : <PoolMark pool={o.pool} mode={o.mode} size={30} />}
        </span>
        <b className="rollbar__mode">{modeWord(o)}</b>
        <span className="rollbar__count">{diceWords(o)}</span>
        <p className="rollbar__why">
          {o.adv.length === 0 && o.dis.length === 0 && others.length === 0 && <span className="rollbar__none">Nothing changes it.</span>}
          {o.adv.map((r) => (
            <span key={`a${r}`} className="why" data-kind="adv">
              <Mark group="situation" id="advantage" size={11} />
              {byHand(plainReason(r))}
            </span>
          ))}
          {o.dis.map((r) => (
            <span key={`d${r}`} className="why" data-kind="dis">
              <Mark group="situation" id="disadvantage" size={11} />
              {byHand(plainReason(r))}
            </span>
          ))}
          {o.canceled && <span className="rollbar__note">Advantage and disadvantage cancel: one d20.</span>}
          {others.length > 0 && (
            <span className="rollbar__note">
              {others.slice(0, 3).map((x) => `${x.name}: ${modeWord(x.o).toLowerCase()}`).join(', ')}
              {others.length > 3 ? ` and ${others.length - 3} more` : ''}.
            </span>
          )}
        </p>
      </div>
      <div className="rollbar__modes" role="group" aria-label="Roll mode">
        <div className="rollbar__three">
          {option('dis', 'Disadvantage')}
          {option('normal', 'Normal')}
          {option('adv', 'Advantage')}
        </div>
        {ownsClock && option('clockwork', 'Clockwork')}
        {option('inspiration', 'Inspiration')}
      </div>
      {combat && sneaky.length > 0 && (
        <div className="rollbar__extra" data-territory="offence" data-on={sneakOk}>
          <span className="rollbar__lab" {...tip('sneak-attack')}>
            <Mark group="action" id="once" size={13} />
            Sneak Attack
            <Key>{SNEAK_KEY}</Key>
          </span>
          <div className="seg3" role="radiogroup" aria-label="Sneak Attack">
            {(
              [
                ['auto', 'Auto'],
                ['apply', `Apply ${sneakDice}d6`],
                ['hold', 'Hold for later'],
              ] as [SneakMode, string][]
            ).map(([id, label]) => (
              <button key={id} type="button" role="radio" className="seg3__o" aria-checked={live.sneakMode === id} onClick={() => act.setSneakMode(id)}>
                {label}
              </button>
            ))}
          </div>
          <p className="rollbar__say" data-on={sneakOk}>
            {sneakLine}
          </p>
        </div>
      )}
      {!combat && hasGuidance && (
        <div className="rollbar__extra" data-territory="arcane" data-on={guiding}>
          <span className="rollbar__lab">
            <Mark group="school" id="divination" size={13} />
            {g.name}
            <Key>{SNEAK_KEY}</Key>
          </span>
          <div className="seg3">
            <button type="button" className="seg3__o" aria-pressed={guiding} aria-label={`${g.name}: ${guiding ? 'concentrating' : 'not cast'}`} onClick={() => act.setConcentration(guiding ? null : g.id)}>
              {guiding ? 'Concentrating' : 'Cast'}
            </button>
          </div>
          <p className="rollbar__say" data-on={guiding}>
            {guiding ? 'The next ability check adds 1d4. It ends your concentration on anything else.' : 'A cantrip: add 1d4 to one ability check. It takes your concentration.'}
          </p>
          <Fn k={g.term} label={g.name} className="rollbar__fn" />
        </div>
      )}
    </section>
  );
}
