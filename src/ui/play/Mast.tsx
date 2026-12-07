import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { usePlay } from '../view/PlayContext';
import { useSheet } from '../../store/store';
import { Icon } from '../icons';
import { Mark, PoolMark } from '../seams/marks';
import { Btn, Key, Num, Scale, Stamp, useRoll } from '../primitives/kit';
import { Term, useTip } from '../primitives/Tooltip';
import { usePrefs } from '../prefs';
import { sfx } from '../seams/sound';
import { PlateSplit, SplitFlap, fx, punch } from '../seams/fx';
import { signed } from '../view/format';
import { THEMES } from '../prefs';
import { TerritoryMark } from '../theme/TerritoryMark';
import type { RollOutlook } from '../view/controller';
import { outlookWords, plainReason } from './combat/words';
import { useEditKeys, useEditing } from './editing/editMode';
import { AcEdit, IdentEdit, MaxHpEdit, NameEdit, SpeedEdit } from './editing/mastEdits';
import { EditTool, Pencil } from './editing/parts';
import { DeathSaves } from './widgets/DeathSaves';
import { RestSheet, useRestSheet } from './widgets/RestSheet';
import { WarnCount, WarnMark } from './widgets/RuleWarnings';
import type { RestKind } from '../../engine/restPreview';
import { Gear } from '../table/Gear';
import { pressThing, useTable, type SlipTarget } from '../table/store';

/** The dice a roll is made with and why, in a few plain words, for the ticket. */
function poolLine(o: RollOutlook): string {
  if (o.flat10) return 'the d20 counts as 10';
  if (o.canceled) return '1d20: advantage and disadvantage cancel';
  if (o.mode === 'adv') return `Advantage${o.pool > 2 ? `, ${o.pool}d20` : ''}: ${o.adv.map((x) => plainReason(x).replace(/^advantage /i, '')).join(', ')}`;
  if (o.mode === 'dis') return `Disadvantage: ${o.dis.map((x) => plainReason(x).replace(/^disadvantage /i, '')).join(', ')}`;
  return '1d20';
}

const ARROW = { undo: 'M11 4.500H5.500a3 3 0 0 0 0 6H10M11 4.500 8.500 2M11 4.500 8.500 7', redo: 'M3 4.500h5.500a3 3 0 0 1 0 6H4M3 4.500 5.500 2M3 4.500 5.500 7' };

/**
 * The tools that act on the whole sheet, in two rows: what you do (search, take back, bring back,
 * rest), then how the sheet is set (edit, the rule warnings, copying, sound, the theme).
 */
function Tools() {
  const { live, act } = usePlay();
  const sound = usePrefs((s) => s.sound);
  const toggleSound = usePrefs((s) => s.toggleSound);
  // what the next Undo and Redo would take back and bring back, in the words of the log
  const lastText = useSheet((s) => s.past.at(-1)?.text ?? null);
  // End turn is a step too: the first Undo after it gives the turn back
  const undoText = live.undoEndsTurn ? 'End turn' : lastText;
  const redoText = useSheet((s) => s.future.at(-1)?.text ?? null);
  const restOpen = useRestSheet((s) => s.open);
  const rest = (kind: RestKind) => {
    sfx('click');
    useRestSheet.getState().show(kind, { hp: live.hp, hitDice: { ...live.hitDice } });
  };
  return (
    <div className="tools">
      <div className="tools__row">
        <button type="button" className="tool" onClick={() => act.setSearchOpen(true)}>
          <Icon name="search" size={11} />
          Search <Key>/</Key>
        </button>
        <span className="tools__pair" role="group" aria-label="Take back and bring back">
          <button
            type="button"
            className="tool tool--step"
            disabled={live.undoDepth === 0}
            onClick={act.undo}
            aria-label={live.undoDepth > 0 ? `Undo: ${live.undoDepth} step${live.undoDepth === 1 ? '' : 's'} to take back${undoText ? `. Next: ${undoText}` : ''}` : 'Undo: nothing to take back'}
          >
            <svg className="tool__arrow" viewBox="0 0 14 12" aria-hidden="true">
              <path d={ARROW.undo} />
            </svg>
            Undo <b className="tool__n">{live.undoDepth}</b> <Key>Z</Key>
          </button>
          <button
            type="button"
            className="tool tool--step"
            disabled={live.redoDepth === 0}
            onClick={act.redo}
            aria-label={live.redoDepth > 0 ? `Redo: ${live.redoDepth} step${live.redoDepth === 1 ? '' : 's'} to bring back${redoText ? `. Next: ${redoText}` : ''}` : 'Redo: nothing to bring back'}
          >
            <svg className="tool__arrow" viewBox="0 0 14 12" aria-hidden="true">
              <path d={ARROW.redo} />
            </svg>
            Redo <b className="tool__n">{live.redoDepth}</b> <Key>⇧Z</Key>
          </button>
        </span>
        <button type="button" className="tool tool--rest" aria-haspopup="dialog" aria-expanded={restOpen !== null} aria-label="Rest: short rest, long rest, dawn and sunset" onClick={() => rest('short')}>
          <svg className="tool__sun" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M1 10.500h12M3.500 10.500a3.500 3.500 0 0 1 7 0M7 2v2M2.200 5.200l1.400 1.400M11.800 5.200l-1.400 1.400" />
          </svg>
          Rest
        </button>
      </div>
      <div className="tools__row">
        <EditTool />
        <button type="button" className="tool" aria-pressed={live.autoCopy} onClick={act.toggleAutoCopy} aria-label={`Copy each roll for the DM as it is made: ${live.autoCopy ? 'on' : 'off'}`}>
          Auto-copy
        </button>
        <button type="button" className="tool" aria-pressed={sound} onClick={toggleSound} aria-label={`Sound: ${sound ? 'on' : 'off'}`}>
          Sound
        </button>
        {/* the three themes, each with a chip printed in its own stock and inks */}
        <div className="themes" role="group" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t.id} type="button" className="tool themes__t" aria-pressed={live.theme === t.id} aria-label={`${t.name} theme`} onClick={() => act.setTheme(t.id)}>
              <i className="themes__chip" data-theme={t.id} aria-hidden="true" />
              {t.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Your move, on one ochre ticket: initiative above the perforation, speed and how you travel below. */
function MoveTicket() {
  const { view, live, act, speed, preview, outlook } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const editing = useEditing('move');
  const init = view.vitals.initiative;
  const o = outlook(init);
  const would = preview.outlook(init);
  const sp = preview.speed ?? speed;
  const flying = /fly/i.test(sp.unit);
  const speedTerm = flying ? view.terms?.fly : view.terms?.speed;
  // each way of travelling opens the card of what gives it: the item, the mount
  const modeTerm = (m: (typeof view.vitals.moveModes)[number]): string | undefined => (m.id === 'mount' ? view.mount?.term : m.id === 'boots' ? live.items.find((i) => i.name === m.name)?.term : view.terms?.speed);
  return (
    <div className="ticket" data-editing={editing || undefined}>
      <i className="ticket__p2" aria-hidden="true" />
      <i className="ticket__p1" aria-hidden="true" />
      <button type="button" className="ticket__init" data-mode={o.mode} data-would={would?.mode} data-roll={init.id} aria-label={`Roll initiative, ${signed(init.bonus)}, ${outlookWords(o)}`} onClick={(e) => roll(init, e)} {...tip(`roll:${init.id}`)}>
        <span className="ticket__n">{signed(init.bonus)}</span>
        <span className="ticket__l">
          <b>Initiative</b>
          <span className="ticket__why">
            <PoolMark pool={(would ?? o).pool} mode={(would ?? o).mode} size={12} />
            {poolLine(would ?? o)}
          </span>
        </span>
      </button>
      <div className="ticket__move" data-zero={sp.zero} data-preview={preview.speed !== null} {...tip(speedTerm)}>
        <Num value={sp.value} className="ticket__n" />
        <span className="ticket__l">
          <b>
            {speedTerm ? (
              <Term k={speedTerm} quiet>
                {sp.unit}
              </Term>
            ) : (
              sp.unit
            )}
          </b>
          <span className="ticket__why ticket__why--speed">
            {sp.reason ?? (preview.speed ? 'if set' : 'Speed')}
            <Pencil section="move" label="speed" className="ticket__pencil" />
          </span>
        </span>
        {editing && <SpeedEdit />}
      </div>
      <div className="ticket__modes" role="radiogroup" aria-label="Movement">
        {view.vitals.moveModes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={live.moveMode === m.id}
            className="mode"
            onClick={() => {
              sfx('click');
              act.setMoveMode(m.id);
            }}
            {...tip(modeTerm(m))}
          >
            <Mark group="move" id={m.type} size={13} />
            <span className="mode__name">{m.name}</span>
            <span className="mode__speed">{m.speed}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Concentration() {
  const { view, live, act } = usePlay();
  const tip = useTip();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const spell = view.spells?.find((s) => s.id === live.concentration);
  const now = view.vitals.concentrationOptions.map((o) => ({ ...o, term: spell?.id === o.id ? spell.term : undefined })).find((o) => o.id === live.concentration);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  const pick = (id: string | null) => {
    sfx('click');
    act.setConcentration(id);
    setOpen(false);
  };
  return (
    <div className="conc" data-on={!!now} data-territory="arcane" ref={ref}>
      <button type="button" className="conc__btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)} {...tip(now?.term ?? 'concentration')}>
        <span className="conc__sigil">
          <Mark group="situation" id="concentration" size={14} />
        </span>
        {/* one line at every width: the word gives way before the spell's name does */}
        <span className="conc__say">
          {now ? (
            <>
              <i className="conc__pre">Concentrating: </i>
              {now.name}
            </>
          ) : (
            <>
              Not <i className="conc__pre conc__pre--long">concentrating</i>
              <i className="conc__short">conc.</i>
            </>
          )}
        </span>
        <Icon name="chevron-down" size={10} />
      </button>
      {open && (
        <div className="conc__menu" role="menu">
          {view.vitals.concentrationOptions.map((o) => (
            <button key={o.id} type="button" role="menuitemradio" aria-checked={live.concentration === o.id} onClick={() => pick(o.id)}>
              {o.name}
            </button>
          ))}
          <button type="button" role="menuitemradio" aria-checked={!live.concentration} onClick={() => pick(null)}>
            Not concentrating
          </button>
        </div>
      )}
    </div>
  );
}

function HitPoints() {
  const { view, live, act, preview } = usePlay();
  const editing = useEditing('hp');
  const max = view.vitals.hpMax;
  const total = live.hp + live.tempHp;
  const span = Math.max(max, total);
  const [amount, setAmount] = useState('');
  const n = Math.max(0, Math.floor(Number(amount)) || 0);
  const drag = useRef<{ x: number; perPx: number; value: number; moved: boolean } | null>(null);
  const keyed = useRef<number | null>(null);
  const pv = preview.hp;
  const hp = pv ? pv.hp : live.hp;
  const temp = pv ? pv.tempHp : live.tempHp;
  const low = live.hp <= max / 4;
  const down = live.atZero;
  const conSave = view.vitals.concentrationSave;

  // a hit lands: the numeral is jolted and the damage arrives as its own sequence, with the amount.
  // Dropping to 0 is its own event: the drop sequence, then the death save plate slams in.
  const now = useRef<HTMLSpanElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const prev = useRef(live.hp);
  // At 0 the death saves take the numeral's room and the ticket's beside it (he neither moves nor
  // rolls initiative while he is down), so the mast keeps its height and nothing under it moves.
  const [over, setOver] = useState(0);
  useLayoutEffect(() => {
    if (!down) return;
    const measure = () => {
      const b = body.current?.getBoundingClientRect();
      const t = box.current?.closest('.mast')?.querySelector('.ticket')?.getBoundingClientRect();
      // the ticket stands beside the numeral: the plate reaches over it
      // (in the one-column band every control is 44 px for touch: there the plate stands in the flow and takes the room it needs)
      const narrow = (box.current?.closest('.sheet')?.getBoundingClientRect().width ?? 9999) <= 820;
      const beside = !narrow && !!b && !!t && t.right <= b.left + 2 && t.top < b.bottom && t.bottom > b.top;
      setOver(beside && b && t ? Math.round(b.left - t.left) : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [down]);
  useEffect(() => {
    const lost = prev.current - live.hp;
    const rose = prev.current === 0 && live.hp > 0;
    prev.current = live.hp;
    if (rose) {
      punch(box.current, 'pop');
      return;
    }
    if (lost <= 0) return;
    if (live.hp === 0) {
      fx.play('drop-to-zero', { at: box.current, valence: 'harm' });
      punch(box.current, 'slam', { strength: 1.6 });
      // the amount field gives up the keyboard, so the death save's key rolls at once
      const at = document.activeElement;
      if (at instanceof HTMLElement && box.current?.contains(at)) at.blur();
    } else {
      punch(now.current, 'shake');
      fx.play('damage-taken', { at: now.current, valence: 'harm', text: `−${lost}` });
    }
  }, [live.hp]);

  const submit = (kind: 'damage' | 'heal') => (e?: FormEvent) => {
    e?.preventDefault();
    if (!n) return;
    if (kind === 'damage') act.damage(n);
    else act.heal(n);
    setAmount('');
  };
  const apply = (value: number) => {
    if (value < total) act.damage(total - value);
    else if (value > total) act.heal(value - total);
    act.setPreview(null);
  };
  const cancel = () => {
    drag.current = null;
    keyed.current = null;
    act.setPreview(null);
  };

  // direct manipulation: take hold of the scale anywhere and pull. Left is damage, right is healing.
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const w = e.currentTarget.getBoundingClientRect().width;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, perPx: span / Math.max(1, w), value: total, moved: false };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 3) return;
    d.moved = true;
    d.value = Math.max(0, Math.min(total + (max - live.hp), Math.round(total + dx * d.perPx)));
    act.setPreview({ kind: 'hp', value: d.value });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) apply(d.value);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const cur = keyed.current ?? total;
      keyed.current = Math.max(0, Math.min(total + (max - live.hp), cur + (e.key === 'ArrowLeft' ? -step : step)));
      act.setPreview({ kind: 'hp', value: keyed.current });
    } else if (e.key === 'Enter' && keyed.current !== null) {
      e.preventDefault();
      e.stopPropagation();
      const v = keyed.current;
      keyed.current = null;
      apply(v);
    } else if (e.key === 'Escape' && keyed.current !== null) {
      e.stopPropagation();
      cancel();
    }
  };
  useEffect(() => {
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && drag.current) {
        e.stopImmediatePropagation();
        cancel();
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  });

  const heal = preview.heal;
  const band = (from: number, to: number) => ({ left: `${(Math.min(from, span) / span) * 100}%`, width: `${((Math.min(to, span) - Math.min(from, span)) / span) * 100}%` });
  const maxTerm = view.terms?.maxHp;

  return (
    <div ref={box} className="hp" data-low={low} data-down={down || undefined} data-editing={editing || undefined} data-preview={pv ? (pv.delta < 0 ? 'harm' : 'good') : heal ? 'good' : undefined}>
      <div className="hp__head">
        <span className="cap">
          {maxTerm ? (
            <Term k={maxTerm} quiet>
              Hit points
            </Term>
          ) : (
            'Hit points'
          )}
        </span>
        <Pencil section="hp" label="maximum hit points" onSlab />
        {live.ward && <span className="hp__ward">{view.vitals.ward.name}</span>}
        <label className="hp__temp" data-territory="heal" data-on={live.tempHp > 0}>
          <span className="cap">
            <TerritoryMark territory="heal" size={10} /> Temp
          </span>
          <input className="field" inputMode="numeric" aria-label="Temporary hit points" value={live.tempHp || ''} placeholder="0" onChange={(e) => act.setTempHp(Number(e.target.value.replace(/\D/g, '')))} />
        </label>
      </div>

      <div ref={body} className="hp__body" data-down={down || undefined}>
        {/* at 0 hit points the death saves are laid over the numeral, which keeps its room */}
        {down && (
          <div className="hp__ds" style={{ ['--ds-over' as string]: `${over}px` }} data-wide={over > 0}>
            <DeathSaves onStage />
          </div>
        )}
        <div className="hp__rest" aria-hidden={down || undefined}>
          {/* the number is a thing: a press opens its slip (take damage, heal, temporary, with the amount in it) */}
          <div
            className="hp__nums"
            role="button"
            tabIndex={down ? -1 : 0}
            data-thing="hp"
            aria-label={`${live.hp} of ${max} hit points${live.tempHp ? `, ${live.tempHp} temporary` : ''}. Take damage, heal or set temporary hit points`}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.term')) return;
              pressThing('hp', 'hp', e.currentTarget);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              pressThing('hp', 'hp', e.currentTarget);
            }}
          >
            <span ref={now} className="hp__now" data-ghost={!!pv}>
              <SplitFlap value={hp} onFlip={() => sfx('flap', 0, 0.5)} />
            </span>
            <span className="hp__of">
              {pv && <em className="hp__real">now {live.hp}</em>}
              {temp > 0 && <i className="hp__plus">+{temp} temp</i>}
              <b>
                {maxTerm ? (
                  <Term k={maxTerm} quiet>
                    /{max}
                  </Term>
                ) : (
                  `/${max}`
                )}
                <WarnMark match="max-hp-override" onSlab />
              </b>
            </span>
          </div>

          <p className="hp__note" aria-live="polite">
            {pv ? (
              <>
                <b>{pv.delta < 0 ? `−${-pv.delta}` : `+${pv.delta}`}</b>
                {pv.concentrationDc !== null && <span>Concentration DC {pv.concentrationDc}</span>}
                {pv.cloakOff && <span>Cloak drops</span>}
                {pv.wardSpent && <span>{view.vitals.ward.name} spent: you stay at 1</span>}
                {pv.hp === 0 && <span>Down to 0</span>}
              </>
            ) : heal ? (
              <>
                <b>
                  +{heal.min} to {heal.max}
                </b>
                <span>
                  up to {Math.min(max, live.hp + heal.max)} / {max}
                </span>
              </>
            ) : (
              <span className="hp__hint">Pull · Enter harms · Shift+Enter heals</span>
            )}
          </p>

          <Scale
            className="hp__scale"
            max={span}
            value={live.hp}
            ghost={pv ? pv.hp : null}
            ghostTone={pv && pv.delta < 0 ? 'harm' : 'good'}
            major={10}
            role="slider"
            tabIndex={down ? -1 : 0}
            aria-label="Hit points: drag left for damage, right to heal, or use the arrow keys and Enter"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={hp}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={cancel}
            onKeyDown={onKey}
            onBlur={() => keyed.current !== null && cancel()}
          >
            {temp > 0 && <i className="scale__band scale__band--temp" style={band(hp, hp + temp)} />}
            {heal && !pv && (
              <>
                <i className="scale__band scale__band--heal" style={band(live.hp, Math.min(max, live.hp + heal.min))} />
                <i className="scale__band scale__band--maybe" style={band(Math.min(max, live.hp + heal.min), Math.min(max, live.hp + heal.max))} />
              </>
            )}
          </Scale>
        </div>
        {editing && <MaxHpEdit />}
      </div>

      <form className="hp__adjust" onSubmit={submit('damage')}>
        <span className="hp__amount">
          <input
            className="field"
            inputMode="numeric"
            aria-label="Amount of damage or healing"
            placeholder="Amount"
            data-hotkey="h"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 3))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.shiftKey) {
                e.preventDefault();
                submit('heal')();
              }
            }}
          />
          <Key>H</Key>
        </span>
        <Btn tone="offence" size="sm" type="submit" disabled={!n}>
          Damage
        </Btn>
        <Btn tone="heal" size="sm" disabled={!n} onClick={() => submit('heal')()}>
          <TerritoryMark territory="heal" size={10} />
          Heal
        </Btn>
      </form>

      <div className="hp__save" data-on={live.concentrationDc !== null} aria-live="polite">
        {live.concentrationDc !== null && !live.atZero ? (
          // the save is asked in one place, the stage (its prompt, key C); the bar only says that it is due
          <div className="concsave" data-territory="arcane" role="status" aria-label={`Concentration save due, DC ${live.concentrationDc}: answer it on the stage`}>
            <span className="concsave__what">
              <Term k={view.terms?.concentrationSave ?? 'card:concentration-save'} quiet>
                {view.vitals.concentrationOptions.find((x) => x.id === live.concentration)?.name ?? 'Concentration'}
              </Term>{' '}
              <b>DC {live.concentrationDc}</b>
            </span>
            <span className="concsave__k">save due: on the stage</span>
          </div>
        ) : (
          <Concentration />
        )}
      </div>
    </div>
  );
}

/** The heater-shield outline used for armor class. */
const SHIELD = 'M2 2H94V52C94 82 70 99 48 110C26 99 2 82 2 52Z';

function ArmorClass() {
  const { view, live, act, ac, preview, cloakSuppressedBy } = usePlay();
  const tip = useTip();
  const editing = useEditing('ac');
  const cloakOn = preview.cloakOn ?? live.cloakOn;
  const suppressedBy = (preview.cloakOn === false ? preview.cloakSuppressedBy : cloakSuppressedBy) ?? (live.exhaustion >= 5 ? `at exhaustion ${live.exhaustion}` : null);
  const shieldPreview = preview.ac !== null && !live.shieldUp;
  const bonus = view.vitals.shieldSpellBonus;
  // the item whose effect the engine reads as the displacement plate, wherever it is: the readout opens its slip
  const cloakRec = useSheet((s) => s.character.items.find((i) => i.effects.some((x) => x.type === 'special' && x.key === 'cloak-of-displacement')) ?? null);
  const cloakItem = cloakRec?.id ?? null;
  const cloakWorn = !!cloakRec && 'slot' in cloakRec.loc;
  const cloakByHand = useTable((s) => s.cloakByHand);
  const acOpen = useTable((s) => s.slip?.kind === 'ac');
  const down = live.atZero;
  const cloakState = !cloakWorn ? 'away' : down ? 'suppressed' : cloakOn ? 'on' : suppressedBy ? 'suppressed' : 'off';
  void act;
  return (
    <div className="ac" data-territory="defence" data-editing={editing || undefined} data-cloak={cloakState === 'on' ? 'on' : 'off'} data-would={preview.cloakOn !== null} data-shield={live.shieldUp ? 'up' : shieldPreview ? 'preview' : 'none'}>
      <button
        type="button"
        className="ac__emblem"
        data-thing="ac"
        aria-expanded={acOpen}
        aria-label={`Armor class ${ac}${live.shieldUp ? `, the Shield spell is up (+${bonus})` : ''}. Where it comes from and what you can do`}
        onClick={(e) => {
          sfx('click');
          // the number is a thing like any other: its slip says where it comes from. The Shield
          // spell goes up through its card or as the answer to an attack, never by a free switch here.
          pressThing('ac', 'ac', e.currentTarget);
        }}
        {...tip(view.terms?.ac ?? 'card:ac')}
      >
        {/* the Cloak of Displacement: while it is active the emblem prints as three plates out of
            register, drifting; when damage suppresses it they snap into one */}
        <PlateSplit active={cloakState === 'on'} drift={1.6} offset={5} inks={{ stock: 'var(--slab)', spot2: 'var(--cream)', spot: 'var(--plate-1)' }} ghost={<svg viewBox="-12 -6 124 126" aria-hidden="true"><path className="ac__p1" d={SHIELD} /></svg>}>
          <svg viewBox="-12 -6 124 126" aria-hidden="true">
            <defs>
              <clipPath id="ac-clip">
                <path d={SHIELD} />
              </clipPath>
            </defs>
            <path className="ac__p1" d={SHIELD} />
            <g clipPath="url(#ac-clip)">
              {live.cover > 0 && <rect className="ac__cover" x="0" y={live.cover === 5 ? 74 : 88} width="96" height="40" />}
              <rect className="ac__band" x="0" y="0" width="96" height="26" />
            </g>
          </svg>
          <Num value={ac} className="ac__num" />
        </PlateSplit>
        {shieldPreview && <span className="ac__ghost">{preview.ac}</span>}
      </button>
      <dl className="ac__sum">
        <div className="ac__row ac__row--head">
          <dt className="cap">
            <Term k="card:ac" quiet>
              Armor class
            </Term>
          </dt>
          <dd>
            <Pencil section="ac" label="armor class modifiers" onSlab />
          </dd>
        </div>
        {view.vitals.acParts.map((p) => (
          <div key={p.label} className="ac__row">
            <dt>{p.term ? <Term k={p.term} quiet>{p.label}</Term> : p.label}</dt>
            <dd>{p.value}</dd>
          </div>
        ))}
        <div className="ac__row ac__row--cover" data-on={live.cover > 0}>
          <dt>
            <Term k="cover-rules" quiet>
              Cover
            </Term>
          </dt>
          <dd className="seg" role="radiogroup" aria-label="Cover">
            {([0, 2, 5] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={live.cover === v} aria-label={v === 0 ? 'No cover' : v === 2 ? 'Half cover, +2' : 'Three-quarters cover, +5'} onClick={() => act.setCover(v)}>
                {v === 0 ? '0' : `+${v}`}
              </button>
            ))}
          </dd>
        </div>
        <div className="ac__row ac__row--shield" data-state={live.shieldUp ? 'up' : shieldPreview ? 'preview' : 'off'}>
          <dt>
            <Term k="shield-spell" quiet>
              Shield spell
            </Term>
          </dt>
          <dd>+{bonus}</dd>
        </div>
      </dl>
      {editing && <AcEdit />}
      <div
        className="ac__cloak"
        data-state={cloakState === 'away' ? 'off' : cloakState}
        {...(cloakItem
          ? {
              role: 'button',
              tabIndex: 0,
              'data-thing': 'gear',
              'aria-label': `${view.vitals.cloak.name}: ${cloakState === 'on' ? 'active' : cloakState === 'away' ? 'not worn' : 'off'}. What it is doing and what you can do with it`,
              onClick: (e: React.MouseEvent<HTMLElement>) => {
                if ((e.target as HTMLElement).closest('.term')) return;
                pressThing('gear', cloakItem, e.currentTarget);
              },
              onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                pressThing('gear', cloakItem, e.currentTarget);
              },
            }
          : {})}
      >
        <p className="ac__cloak-l1">
          <i className="ac__cloak-mark" aria-hidden="true" />
          <Term k={view.vitals.cloak.term} quiet>
            {view.vitals.cloak.name}
          </Term>
          <b>{cloakState === 'on' ? 'Active' : cloakState === 'away' ? 'Not worn' : cloakState === 'suppressed' ? 'Suppressed' : 'Off'}</b>
        </p>
        <p className="ac__cloak-l2">
          {cloakState === 'away'
            ? 'Carried, not worn: it does nothing. Press to put it on.'
            : down
              ? 'Suppressed: you are down (unconscious).'
              : cloakOn
                ? 'Attackers have disadvantage until you take damage.'
                : suppressedBy
                  ? `Suppressed while ${suppressedBy}.`
                  : live.cloakOffBy === 'condition'
                    ? 'Off: back when what suppresses it ends.'
                    : cloakByHand
                      ? 'Off: switched off by you until your next turn.'
                      : 'You took damage: back at the start of your next turn.'}
        </p>
      </div>
    </div>
  );
}

const ECONOMY = [
  { key: 'action', name: 'Action' },
  { key: 'bonus', name: 'Bonus' },
  { key: 'reaction', name: 'Reaction' },
] as const;

function Turn() {
  const { view, live, act } = usePlay();
  const tip = useTip();
  // a once-a-turn rider is on the sheet only when a row can carry it (no Sneak Attack feature, no token)
  const hasSneak = view.attacks.some((a) => !!a.sneak);
  const press = (key: 'action' | 'bonus' | 'reaction' | 'sneak') => {
    sfx('click');
    act.toggleEconomy(key);
  };
  return (
    <div className="turn">
      <span className="cap">
        <Term k="turn-economy" quiet>
          This turn
        </Term>
      </span>
      <div className="turn__marks">
        {ECONOMY.map((m) => (
          <button key={m.key} type="button" className="econ" data-used={live.economy[m.key]} aria-pressed={live.economy[m.key]} aria-label={`${m.name}: ${live.economy[m.key] ? 'used' : 'available'}`} onClick={() => press(m.key)}>
            <Mark group="action" id={m.key} size={38} />
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      {hasSneak ? (
        <button type="button" className="econ econ--once" data-used={live.economy.sneak} aria-pressed={live.economy.sneak} aria-label={`Sneak Attack this turn: ${live.economy.sneak ? 'used' : 'available'}`} onClick={() => press('sneak')} {...tip('sneak-attack')}>
          <Mark group="action" id="once" size={16} />
          <span>Sneak Attack</span>
          <i>{live.economy.sneak ? 'used' : 'ready'}</i>
        </button>
      ) : (
        <span className="econ econ--none" aria-hidden="true" />
      )}
      <Btn tone="tempo" size="sm" k="N" className="turn__new" onClick={act.newTurn}>
        New turn
      </Btn>
    </div>
  );
}

/** What is true now, as stamps: conditions, the Shield spell, wards. The bed wraps onto more lines as it fills. */
function Bed() {
  const { view, live } = usePlay();
  const slip = useTable((s) => s.slip);
  // each stamp is a thing on the table: a press opens its slip (what it is doing, ending it, what that changes)
  const all: { key: string; kind: SlipTarget['kind']; id: string; tone: string; node: React.ReactNode }[] = [];
  for (const d of view.states.conditions.filter((x) => live.conditions.includes(x.id)))
    all.push({
      key: `c:${d.id}`,
      kind: 'state',
      id: `conditions:${d.id}`,
      tone: d.valence === 'favour' ? 'tempo' : 'offence',
      node: (
        <>
          <Mark group="condition" id={d.tag} size={14} />
          {d.name}
        </>
      ),
    });
  for (const d of view.states.self.filter((x) => live.states.includes(x.id)))
    all.push({
      key: `s:${d.id}`,
      kind: 'state',
      id: `states:${d.id}`,
      tone: d.valence === 'harm' ? 'offence' : 'tempo',
      node: (
        <>
          <Mark group="situation" id={d.tag} size={14} />
          {d.name}
        </>
      ),
    });
  if (live.exhaustion > 0)
    all.push({
      key: 'exh',
      kind: 'effect',
      id: 'exhaustion',
      tone: 'offence',
      node: (
        <>
          <Mark group="condition" id="exhaustion" size={11} />
          Exhaustion {live.exhaustion}
        </>
      ),
    });
  for (const a of live.active) {
    // the Shield spell is one stamp, whatever the engine calls its effect
    const shield = a.group === 'effect' && (a.id === 'shield-spell' || (live.shieldUp && /^shield\b/i.test(a.name)));
    if (shield && all.some((s) => s.id === 'shield-spell')) continue;
    if (a.group === 'effect') all.push({ key: `e:${a.id}`, kind: 'effect', id: shield ? 'shield-spell' : a.id, tone: 'defence', node: shield ? `Shield +${view.vitals.shieldSpellBonus} AC` : a.name });
    else if (a.group === 'concentration') all.push({ key: `k:${a.id}`, kind: 'concentration', id: a.id, tone: 'arcane', node: `Concentrating: ${a.name}` });
  }
  if (live.shieldUp && !all.some((s) => s.id === 'shield-spell')) all.push({ key: 'shield', kind: 'effect', id: 'shield-spell', tone: 'defence', node: `Shield +${view.vitals.shieldSpellBonus}` });
  if (live.inspiration) all.push({ key: 'insp', kind: 'effect', id: 'inspiration', tone: 'tempo', node: 'Inspiration' });
  return (
    <div className="bed" aria-label="In effect">
      <span className="cap">In effect</span>
      {all.length === 0 && <span className="bed__none">Nothing</span>}
      {all.map((s) => {
        const open = slip?.kind === s.kind && slip.id === s.id;
        return (
          <span key={s.key} className="bed__s">
            <button type="button" className="stamp" data-tone={s.tone} data-size="sm" data-thing={s.kind} data-open={open || undefined} aria-expanded={open} onClick={(e) => pressThing(s.kind, s.id, e.currentTarget)}>
              {s.node}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A term when there is a card for it, the plain words when there is none. */
function T({ k, children }: { k: string | undefined; children: React.ReactNode }) {
  return k ? (
    <Term k={k} quiet>
      {children}
    </Term>
  ) : (
    <>{children}</>
  );
}

/** The three plates of the slab. Each half of the mast prints its own; their shapes are in layout.css. */
function Plates({ ghost }: { ghost?: string }) {
  return (
    <>
      <i className="mast__p3" aria-hidden="true" />
      <i className="mast__p2" aria-hidden="true" />
      <i className="mast__slab" data-ghost={ghost} aria-hidden="true" />
    </>
  );
}

/** The mast over the stage: who he is, how he moves, his hit points. The cut on the bolt is its lower edge. */
export function Mast() {
  const { view } = usePlay();
  const editing = useEditing('name');
  const id = view.identity;
  return (
    <header className="mast mast--main" data-down={view.vitals.hp === 0 || undefined}>
      <Plates ghost={id.nameLines[id.nameLines.length - 1]} />
      <i className="mast__hazard" aria-hidden="true" />
      {editing ? (
        <NameEdit />
      ) : (
        <h1 className="name" data-text={id.name}>
          {id.name}
        </h1>
      )}
      <Pencil section="name" label="the name plate" onSlab className="name__pencil" />
      <div className="identbox" data-editing={editing || undefined}>
        {editing ? (
          <IdentEdit />
        ) : (
          // one line of chunks that wraps only between chunks: the classes with their levels, then
          // level, race and alignment; each opens its card
          <p className="ident">
            {id.classes.map((c, i) => (
              <span key={`${c.name}${i}`} className="ident__c">
                <T k={id.terms?.classes}>{c.name}</T> <b className="ident__lv">{c.level}</b>
              </span>
            ))}
            <span className="ident__r">
              <T k={id.terms?.level}>Level {id.level}</T>
            </span>
            {id.race && (
              <span className="ident__r">
                <T k={id.terms?.race}>{id.race}</T>
              </span>
            )}
            {id.alignment && (
              <span className="ident__r">
                <T k={id.terms?.alignment}>{id.alignment}</T>
              </span>
            )}
          </p>
        )}
      </div>
      <MoveTicket />
      <HitPoints />
    </header>
  );
}

/** The mast over the reference: the sheet's tools, armor class, this turn and what is in effect. */
export function MastSide() {
  const { live } = usePlay();
  const restOpen = useRestSheet((s) => s.open !== null);
  // the keys of edit mode are held back while search or the rest sheet has the keyboard
  useEditKeys(live.searchOpen || restOpen);
  return (
    <div className="mast mast--side">
      <Plates />
      <Tools />
      <ArmorClass />
      <Gear />
      <Bed />
      {/* the count of rule warnings prints here, in its own reserved place, so nothing above wraps or moves when a rule is bent */}
      <div className="mast__foot">
        <WarnCount />
        <span className="mast__saved">Saved in this browser</span>
      </div>
      <RestSheet />
    </div>
  );
}
