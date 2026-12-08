/** Compact Split-Flap HP + draggable gauge + inline Amount [H] + Concentration selector. */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../../icons';
import { Btn, Key, Scale } from '../../primitives/kit';
import { Term, useTip } from '../../primitives/Tooltip';
import { SplitFlap, punch } from '../../seams/fx';
import { directImpact } from '../../fx/director';
import { Mark } from '../../seams/marks';
import { sfx } from '../../seams/sound';
import { TerritoryMark } from '../../theme/TerritoryMark';
import { usePlay } from '../../view/PlayContext';
import { useEditing } from '../../play/editing/editMode';
import { MaxHpEdit } from '../../play/editing/mastEdits';
import { Pencil } from '../../play/editing/parts';
import { WarnMark } from '../../play/widgets/RuleWarnings';
import { pressThing } from '../../table/store';
import { useDismissable } from '../primitives';

export function HudVitals() {
  const { view, live, act, preview } = usePlay();
  const tip = useTip();
  const editingHp = useEditing('hp');
  const max = view.vitals.hpMax;
  const total = live.hp + live.tempHp;
  const span = Math.max(max, total, 1);

  const [amount, setAmount] = useState('');
  const [concOpen, setConcOpen] = useState(false);
  const concRef = useRef<HTMLDivElement>(null);

  const n = Math.max(0, Math.floor(Number(amount)) || 0);
  const drag = useRef<{ x: number; perPx: number; value: number; moved: boolean } | null>(null);
  const keyed = useRef<number | null>(null);
  const nowRef = useRef<HTMLSpanElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const prevHp = useRef(live.hp);
  const prevHero = useRef(view.identity.name);

  const pv = preview.hp;
  const hp = pv ? pv.hp : live.hp;
  const temp = pv ? pv.tempHp : live.tempHp;
  const low = live.hp <= max / 4;
  const down = live.atZero;
  const heal = preview.heal;
  const maxTerm = view.terms?.maxHp;

  useEffect(() => {
    const heroChanged = prevHero.current !== view.identity.name;
    prevHero.current = view.identity.name;
    const lost = prevHp.current - live.hp;
    const rose = prevHp.current === 0 && live.hp > 0;
    prevHp.current = live.hp;
    if (heroChanged) return;
    if (rose) {
      punch(boxRef.current, 'pop');
      directImpact('heal');
      return;
    }
    if (lost <= 0) return;
    if (live.hp === 0) {
      sfx('thud', 0, 0.95);
      directImpact('drop-to-zero');
      punch(boxRef.current, 'slam', { strength: 1.35 });
      const at = document.activeElement;
      if (at instanceof HTMLElement && boxRef.current?.contains(at)) at.blur();
    } else {
      sfx('thud', 0, 0.72);
      punch(nowRef.current, 'shake');
      directImpact('damage-taken');
    }
  }, [live.hp, view.identity.name]);

  useDismissable(concRef, concOpen, () => setConcOpen(false));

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
  const onScaleKey = (e: KeyboardEvent<HTMLDivElement>) => {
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

  const band = (from: number, to: number) => ({
    left: `${(Math.min(from, span) / span) * 100}%`,
    width: `${((Math.min(to, span) - Math.min(from, span)) / span) * 100}%`,
  });

  const activeConc = view.vitals.concentrationOptions.find((o) => o.id === live.concentration);

  return (
    <div
      ref={boxRef}
      className="hud-hp"
      data-low={low || undefined}
      data-down={down || undefined}
      data-editing={editingHp || undefined}
      data-preview={pv ? (pv.delta < 0 ? 'harm' : 'good') : heal ? 'good' : undefined}
    >
      <div className="hud-hp__top">
        <div
          className="hud-hp__readout"
          role="button"
          tabIndex={0}
          data-thing="hp"
          aria-label={`${live.hp} of ${max} hit points${live.tempHp ? `, ${live.tempHp} temporary` : ''}. Click for damage, healing or temp HP`}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('.term, .pencil')) return;
            pressThing('hp', 'hp', e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            pressThing('hp', 'hp', e.currentTarget);
          }}
        >
          <span className="hud-hp__lab">HP</span>
          <span ref={nowRef} className="hud-hp__now" data-ghost={!!pv || undefined}>
            {pv ? (
              <span className="hud-hp__pv-num">{hp}</span>
            ) : (
              <SplitFlap value={live.hp} onFlip={() => sfx('flap', 0, 0.45)} />
            )}
          </span>
          <span className="hud-hp__max">
            {maxTerm ? <Term k={maxTerm} quiet>/{max}</Term> : `/${max}`}
            <WarnMark match="max-hp-override" onSlab />
          </span>
          {temp > 0 && <span className="hud-hp__temp-pill">+{temp}</span>}
          {live.ward && <span className="hud-hp__ward">{view.vitals.ward.name}</span>}
        </div>
        <Pencil section="hp" label="maximum hit points" onSlab />

        <form className="hud-hp__form" onSubmit={submit('damage')}>
          <span className="hud-hp__in">
            <input
              className="hud-field"
              inputMode="numeric"
              aria-label="Amount of damage or healing"
              placeholder="Amt"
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
            Dmg
          </Btn>
          <Btn tone="heal" size="sm" disabled={!n} onClick={() => submit('heal')()}>
            Heal
          </Btn>
        </form>
      </div>

      <div className="hud-hp__bar">
        <Scale
          className="hud-hp__scale"
          max={span}
          value={live.hp}
          ghost={pv ? pv.hp : null}
          ghostTone={pv && pv.delta < 0 ? 'harm' : 'good'}
          major={10}
          role="slider"
          tabIndex={0}
          aria-label="Hit points: drag left for damage, right to heal"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={hp}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={cancel}
          onKeyDown={onScaleKey}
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

        <div className="hud-hp__sub">
          {pv ? (
            <span className="hud-hp__pv" data-tone={pv.delta < 0 ? 'bad' : 'good'}>
              <b>{pv.delta < 0 ? `−${-pv.delta}` : `+${pv.delta}`}</b>
              {pv.concentrationDc !== null && ` · Conc DC ${pv.concentrationDc}`}
              {pv.cloakOff && ' · Cloak drops'}
              {pv.wardSpent && ` · ${view.vitals.ward.name} saves at 1`}
              {pv.hp === 0 && ' · Down to 0'}
            </span>
          ) : (
            <label className="hud-temp" data-on={live.tempHp > 0 || undefined}>
              <TerritoryMark territory="heal" size={9} />
              <span>Temp</span>
              <input
                inputMode="numeric"
                aria-label="Temporary hit points"
                value={live.tempHp || ''}
                placeholder="0"
                onChange={(e) => act.setTempHp(Number(e.target.value.replace(/\D/g, '')))}
              />
            </label>
          )}

          <div className="hud-conc" data-on={!!activeConc || undefined} data-alert={live.concentrationDc !== null || undefined} ref={concRef}>
            {live.concentrationDc !== null && !live.atZero ? (
              <span className="hud-conc__alert" role="status">
                <Mark group="situation" id="concentration" size={12} />
                <b>Conc DC {live.concentrationDc}</b>
              </span>
            ) : (
              <>
                <button
                  type="button"
                  className="hud-conc__btn"
                  aria-expanded={concOpen}
                  aria-haspopup="menu"
                  onClick={() => setConcOpen((v) => !v)}
                  {...tip('concentration')}
                >
                  <Mark group="situation" id="concentration" size={12} />
                  <span>{activeConc ? activeConc.name : 'No Conc.'}</span>
                  <Icon name="chevron-down" size={9} />
                </button>
                {concOpen && (
                  <div className="hud-conc__menu" role="menu">
                    {view.vitals.concentrationOptions.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={live.concentration === o.id}
                        onClick={() => {
                          sfx('click');
                          act.setConcentration(o.id);
                          setConcOpen(false);
                        }}
                      >
                        {o.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={!live.concentration}
                      onClick={() => {
                        sfx('click');
                        act.setConcentration(null);
                        setConcOpen(false);
                      }}
                    >
                      Not concentrating
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {editingHp && <MaxHpEdit />}
    </div>
  );
}
