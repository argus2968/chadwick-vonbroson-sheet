/**
 * ArenaHud: Compact, Persona-angled full-width Command Bar (~92px tall).
 * Replaces the bloated 830px Mast + MastSide wall from Milestone 3 while preserving
 * 100% of interactive vitals, F2 editing, 1-click Initiative, Movement Modes, 3-plate
 * AC Shield, draggable Split-Flap HP, Concentration, Rest Sheet, Rule Warnings,
 * 3-Bus Audio Popover, Split-Sheet toggle, and all 3 visual skins.
 */
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { SlotId } from '../../model/types';
import type { RestKind } from '../../engine/restPreview';
import { useSheet } from '../../store/store';
import { Icon } from '../icons';
import { THEMES, usePrefs } from '../prefs';
import { Btn, Key, Num, Scale, useRoll } from '../primitives/kit';
import { Term, useTip } from '../primitives/Tooltip';
import { PlateSplit, SplitFlap, fx, punch } from '../seams/fx';
import { Mark, PoolMark } from '../seams/marks';
import { sfx } from '../seams/sound';
import { TerritoryMark } from '../theme/TerritoryMark';
import { signed } from '../view/format';
import { usePlay } from '../view/PlayContext';
import { bare, outlookWords } from '../play/combat/words';
import { useEditKeys, useEditing } from '../play/editing/editMode';
import { AcEdit, IdentEdit, MaxHpEdit, NameEdit, SpeedEdit } from '../play/editing/mastEdits';
import { EditTool, Pencil } from '../play/editing/parts';
import { RestSheet, useRestSheet } from '../play/widgets/RestSheet';
import { WarnCount, WarnMark } from '../play/widgets/RuleWarnings';
import { Art } from '../table/art';
import { Gear } from '../table/Gear';
import { pressThing, useTable } from '../table/store';
import { gearArt, gearStatus } from '../table/things';
import { AudioPopover } from './AudioPopover';
import { useDismissable } from './primitives';

const SHIELD = 'M2 2H94V52C94 82 70 99 48 110C26 99 2 82 2 52Z';

function T({ k, children }: { k: string | undefined; children: ReactNode }) {
  return k ? (
    <Term k={k} quiet>
      {children}
    </Term>
  ) : (
    <>{children}</>
  );
}

/** Single-row interactive equipped loadout strip + "+ Gear (N)" popover for all worn/carried pieces. */
function QuickLoadout() {
  const c = usePlay();
  const { live } = c;
  const items = useSheet((s) => s.character.items);
  const openSlipId = useTable((s) => (s.slip?.kind === 'gear' ? s.slip.id : s.slip?.kind === 'slot' ? s.slip.id : null));
  const [gearOpen, setGearOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useDismissable(popRef, gearOpen, () => setGearOpen(false), {
    ignoreClosest: '.slip, .tip',
    canEscape: () => !useTable.getState().slip,
  });

  const bySlot = (slot: SlotId) => {
    const model = items.find((i) => 'slot' in i.loc && i.loc.slot === slot);
    const it = model ? live.items.find((x) => x.id === model.id) : undefined;
    return model && it ? { model, it } : null;
  };

  const mainHand = bySlot('main-hand');
  const offHand = bySlot('off-hand');
  // Highlight up to 2 notable active worn pieces (cloak / ring / feet) directly in the 1-row strip
  const cloakRec = items.find((i) => 'slot' in i.loc && i.effects.some((x) => x.type === 'special' && x.key === 'cloak-of-displacement'));
  const cloakItem = cloakRec ? live.items.find((x) => x.id === cloakRec.id) : undefined;
  const ringRec = items.find((i) => 'slot' in i.loc && (i.storage || i.kind === 'ring'));
  const ringItem = ringRec ? live.items.find((x) => x.id === ringRec.id) : undefined;

  const totalWorn = items.filter((i) => 'slot' in i.loc || ('carried' in i.loc && (i.container || ['weapon', 'shield', 'armor', 'wondrous', 'ring'].includes(i.kind)))).length;

  return (
    <div className="hud-gear" ref={popRef}>
      <div className="hud-gear__strip">
        {(['main-hand', 'off-hand'] as const).map((slot) => {
          const entry = slot === 'main-hand' ? mainHand : offHand;
          if (!entry) {
            return (
              <button
                key={slot}
                type="button"
                className="gchip gchip--empty"
                data-thing="slot"
                data-open={openSlipId === slot || undefined}
                onClick={(e) => pressThing('slot', slot, e.currentTarget)}
              >
                <span className="gchip__tag">{slot === 'main-hand' ? 'MH' : 'OH'}</span>
                <b>Empty</b>
              </button>
            );
          }
          return (
            <button
              key={slot}
              type="button"
              className="gchip"
              data-thing="gear"
              data-open={openSlipId === entry.model.id || undefined}
              aria-label={`${slot === 'main-hand' ? 'Main hand' : 'Off hand'}: ${bare(entry.it.name)}`}
              onClick={(e) => pressThing('gear', entry.model.id, e.currentTarget)}
            >
              <Art art={gearArt(entry.it, entry.model)} size={14} tone="key" />
              <b>{bare(entry.it.name)}</b>
            </button>
          );
        })}

        {cloakRec && cloakItem && (
          <button
            type="button"
            className="gchip gchip--cloak"
            data-thing="gear"
            data-state={live.cloakOn ? 'on' : 'off'}
            data-open={openSlipId === cloakRec.id || undefined}
            onClick={(e) => pressThing('gear', cloakRec.id, e.currentTarget)}
          >
            <Art art={{ glyph: 'cloak' }} size={13} tone="key" />
            <b>Cloak</b>
            <em>{live.cloakOn ? 'ON' : 'OFF'}</em>
          </button>
        )}

        {ringRec && ringItem && (
          <button
            type="button"
            className="gchip gchip--ring"
            data-thing="gear"
            data-open={openSlipId === ringRec.id || undefined}
            title={bare(ringItem.name)}
            onClick={(e) => pressThing('gear', ringRec.id, e.currentTarget)}
          >
            <Art art={{ glyph: 'ring' }} size={13} tone="key" />
            <b>{bare(ringItem.name).replace(/^Ring of /i, '').replace(/Spell Storing/i, 'Spell Ring')}</b>
            <em>{gearStatus(c, ringItem, ringRec).text.replace(/\s*stored/i, '')}</em>
          </button>
        )}
      </div>

      <button
        type="button"
        className="gchip gchip--more"
        aria-expanded={gearOpen}
        aria-haspopup="dialog"
        onClick={() => {
          sfx('click');
          setGearOpen((v) => !v);
        }}
      >
        <b>+ Gear</b>
        <em>{totalWorn}</em>
      </button>

      {gearOpen && (
        <div className="hud-gear__pop" role="dialog" aria-label="Equipped and carried gear">
          <header className="hud-gear__head">
            <span>Equipped &amp; On You</span>
            <button type="button" className="hud-gear__close" aria-label="Close gear" onClick={() => setGearOpen(false)}>
              ×
            </button>
          </header>
          <Gear />
        </div>
      )}
    </div>
  );
}

/** Compact Split-Flap HP + draggable gauge + inline Amount [H] + Concentration selector. */
function HudVitals() {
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

  const pv = preview.hp;
  const hp = pv ? pv.hp : live.hp;
  const temp = pv ? pv.tempHp : live.tempHp;
  const low = live.hp <= max / 4;
  const down = live.atZero;
  const heal = preview.heal;
  const maxTerm = view.terms?.maxHp;

  useEffect(() => {
    const lost = prevHp.current - live.hp;
    const rose = prevHp.current === 0 && live.hp > 0;
    prevHp.current = live.hp;
    if (rose) {
      punch(boxRef.current, 'pop');
      return;
    }
    if (lost <= 0) return;
    if (live.hp === 0) {
      fx.play('drop-to-zero', { at: boxRef.current, valence: 'harm' });
      punch(boxRef.current, 'slam', { strength: 1.5 });
      const at = document.activeElement;
      if (at instanceof HTMLElement && boxRef.current?.contains(at)) at.blur();
    } else {
      punch(nowRef.current, 'shake');
      fx.play('damage-taken', { at: nowRef.current, valence: 'harm', text: `−${lost}` });
    }
  }, [live.hp]);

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
            <SplitFlap value={hp} onFlip={() => sfx('flap', 0, 0.45)} />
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

          {/* Compact Concentration Selector / Save Alert */}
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

/** Defense Shield (3-plate Cloak displacement) + Cover + 1-click Initiative + Movement Mode selector. */
function HudDefenseMove() {
  const { view, live, act, ac, speed, preview, outlook, cloakSuppressedBy } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const editingAc = useEditing('ac');
  const editingMove = useEditing('move');
  const acOpen = useTable((s) => s.slip?.kind === 'ac');
  const [moveOpen, setMoveOpen] = useState(false);
  const moveRef = useRef<HTMLDivElement>(null);

  useDismissable(moveRef, moveOpen, () => setMoveOpen(false));

  const cloakOn = (preview.cloakOn ?? live.cloakOn) && !live.atZero && !cloakSuppressedBy;
  const shieldPreview = preview.ac !== null && !live.shieldUp;
  const init = view.vitals.initiative;
  const initOut = outlook(init);
  const sp = preview.speed ?? speed;
  const curMode = view.vitals.moveModes.find((m) => m.id === live.moveMode) ?? view.vitals.moveModes[0];

  return (
    <div className="hud-def">
      {/* Live 3-plate AC Shield Emblem */}
      <div className="hud-ac" data-territory="defence" data-cloak={cloakOn ? 'on' : 'off'} data-shield={live.shieldUp ? 'up' : shieldPreview ? 'preview' : 'none'}>
        <button
          type="button"
          className="ac__emblem hud-ac__shield"
          data-thing="ac"
          aria-expanded={acOpen}
          aria-label={`Armor class ${ac}${live.shieldUp ? `, Shield +${view.vitals.shieldSpellBonus}` : ''}. Click for breakdown`}
          onClick={(e) => {
            sfx('click');
            pressThing('ac', 'ac', e.currentTarget);
          }}
          {...tip(view.terms?.ac ?? 'card:ac')}
        >
          <PlateSplit
            active={cloakOn}
            drift={1.6}
            offset={4.5}
            inks={{ stock: 'var(--slab)', spot2: 'var(--cream)', spot: 'var(--plate-1)' }}
            ghost={
              <svg viewBox="-12 -6 124 126" aria-hidden="true">
                <path className="ac__p1" d={SHIELD} />
              </svg>
            }
          >
            <svg viewBox="-12 -6 124 126" aria-hidden="true">
              <defs>
                <clipPath id="hud-ac-clip">
                  <path d={SHIELD} />
                </clipPath>
              </defs>
              <path className="ac__p1" d={SHIELD} />
              <g clipPath="url(#hud-ac-clip)">
                {live.cover > 0 && <rect className="ac__cover" x="0" y={live.cover === 5 ? 74 : 88} width="96" height="40" />}
                <rect className="ac__band" x="0" y="0" width="96" height="24" />
              </g>
            </svg>
            <Num value={ac} className="ac__num" />
          </PlateSplit>
          {shieldPreview && <span className="ac__ghost">{preview.ac}</span>}
        </button>

        <div className="hud-ac__meta">
          <div className="hud-ac__row">
            <span className="hud-ac__cap">AC</span>
            <Pencil section="ac" label="armor class modifiers" onSlab />
          </div>
          <div className="hud-cover" role="radiogroup" aria-label="Cover bonus">
            {([0, 2, 5] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={live.cover === v}
                className="hud-cover__btn"
                title={v === 0 ? 'No cover' : v === 2 ? 'Half cover (+2 AC)' : 'Three-quarters cover (+5 AC)'}
                onClick={() => {
                  sfx('click');
                  act.setCover(v);
                }}
              >
                {v === 0 ? '0' : `+${v}`}
              </button>
            ))}
          </div>
        </div>
        {editingAc && <AcEdit />}
      </div>

      {/* Initiative + Movement Stack */}
      <div className="hud-tempo">
        <button
          type="button"
          className="hud-init"
          data-mode={initOut.mode}
          data-roll={init.id}
          aria-label={`Roll initiative, ${signed(init.bonus)}, ${outlookWords(initOut)}`}
          onClick={(e) => roll(init, e)}
          {...tip(`roll:${init.id}`)}
        >
          <span className="hud-init__val">{signed(init.bonus)}</span>
          <span className="hud-init__meta">
            <b>Init</b>
            {initOut.mode !== 'normal' && <PoolMark pool={initOut.pool} mode={initOut.mode} size={11} />}
          </span>
        </button>

        <div className="hud-move" ref={moveRef} data-zero={sp.zero || undefined}>
          <button
            type="button"
            className="hud-move__btn"
            aria-expanded={moveOpen}
            aria-haspopup="menu"
            aria-label={`Movement: ${sp.value} ${sp.unit}. Click to switch movement mode`}
            onClick={() => {
              sfx('click');
              setMoveOpen((v) => !v);
            }}
          >
            <Mark group="move" id={sp.zero ? 'walk' : (curMode?.type ?? 'walk')} size={13} />
            <b>{sp.value}</b>
            <span>{sp.unit.replace(/ft\s*/i, 'ft ')}</span>
            <Icon name="chevron-down" size={9} />
          </button>
          <Pencil section="move" label="speed" onSlab />
          {moveOpen && (
            <div className="hud-move__menu" role="menu">
              {view.vitals.moveModes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={live.moveMode === m.id}
                  onClick={() => {
                    sfx('click');
                    act.setMoveMode(m.id);
                    setMoveOpen(false);
                  }}
                >
                  <Mark group="move" id={m.type} size={14} />
                  <span>
                    <b>{m.name}</b>
                    <small>{m.note}</small>
                  </span>
                  <em>{m.speed}</em>
                </button>
              ))}
            </div>
          )}
          {editingMove && <SpeedEdit />}
        </div>
      </div>
    </div>
  );
}

/** Low-frequency controls (Skins, Auto-Copy, Search, F2 Edit Mode, Rule Warnings) inside a crisp System Deck Popover. */
function SystemMenu() {
  const { live, act } = usePlay();
  const [open, setOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useDismissable(hostRef, open, () => setOpen(false), {
    ignoreClosest: '.tip',
  });

  const activeTheme = THEMES.find((t) => t.id === live.theme) ?? THEMES[0]!;

  return (
    <div className="sysmenu" ref={hostRef}>
      <button
        type="button"
        className="hud-btn hud-btn--sys"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`System deck (${activeTheme.name} skin, settings, edit mode)`}
        onClick={() => {
          sfx('click');
          setOpen((v) => !v);
        }}
      >
        <i className="hud-theme__dot" data-theme={live.theme} aria-hidden="true" />
        <span>Deck</span>
        {live.autoCopy && <i className="sysmenu__pip" title="Auto-copy active" aria-hidden="true" />}
        <Icon name="chevron-down" size={9} />
      </button>

      {open && (
        <div className="sysmenu__panel" role="dialog" aria-label="System deck, skins, and tools">
          <div className="sysmenu__sec">
            <span className="sysmenu__cap">Visual Skin</span>
            <div className="sysmenu__themes" role="group" aria-label="Visual skin">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="hud-theme"
                  aria-pressed={live.theme === t.id}
                  aria-label={`${t.name} skin`}
                  onClick={() => {
                    sfx('click');
                    act.setTheme(t.id);
                  }}
                >
                  <i className="hud-theme__dot" data-theme={t.id} aria-hidden="true" />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sysmenu__sec">
            <span className="sysmenu__cap">Play &amp; Authoring</span>
            <div className="sysmenu__grid">
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  sfx('click');
                  setOpen(false);
                  act.setSearchOpen(true);
                }}
              >
                <Icon name="search" size={11} />
                <span>Search Sheet</span>
                <Key>/</Key>
              </button>

              <EditTool />

              <button
                type="button"
                className="hud-btn"
                aria-pressed={live.autoCopy}
                onClick={() => {
                  sfx('click');
                  act.toggleAutoCopy();
                }}
                title="Automatically copy each roll to your clipboard for the AI DM"
              >
                <span>Auto-Copy</span>
                <em>{live.autoCopy ? 'ON' : 'OFF'}</em>
              </button>
            </div>
          </div>

          <div className="sysmenu__foot">
            <WarnCount />
          </div>
        </div>
      )}
    </div>
  );
}

/** High-frequency combat utility controls + Audio Mixer + System Deck Popover. */
function HudTools() {
  const { live, act } = usePlay();
  const workspace = usePrefs((s) => s.workspace);
  const toggleWorkspace = usePrefs((s) => s.toggleWorkspace);
  const restOpen = useRestSheet((s) => s.open);

  const rest = (kind: RestKind) => {
    sfx('click');
    useRestSheet.getState().show(kind, { hp: live.hp, hitDice: { ...live.hitDice } });
  };

  return (
    <div className="hud-tools">
      <div className="hud-tools__row">
        <span className="hud-pair" role="group" aria-label="Undo and redo">
          <button
            type="button"
            className="hud-btn hud-btn--step"
            disabled={live.undoDepth === 0}
            onClick={act.undo}
            aria-label={`Undo (${live.undoDepth})`}
          >
            Undo <b>{live.undoDepth}</b>
          </button>
          <button
            type="button"
            className="hud-btn hud-btn--step"
            disabled={live.redoDepth === 0}
            onClick={act.redo}
            aria-label={`Redo (${live.redoDepth})`}
          >
            Redo <b>{live.redoDepth}</b>
          </button>
        </span>

        <button
          type="button"
          className="hud-btn hud-btn--rest"
          aria-haspopup="dialog"
          aria-expanded={restOpen !== null}
          onClick={() => rest('short')}
        >
          Rest
        </button>

        <button
          type="button"
          className="hud-btn hud-btn--sheet"
          aria-pressed={workspace === 'split'}
          aria-label={workspace === 'split' ? 'Hide Reference Sheet (Arena Focus)' : 'Show Reference Sheet'}
          onClick={() => {
            sfx('click');
            toggleWorkspace();
          }}
        >
          <span>Sheet</span>
          <Key>`</Key>
        </button>
      </div>

      <div className="hud-tools__row">
        <button
          type="button"
          className="hud-btn hud-btn--icon"
          onClick={() => {
            sfx('click');
            act.setSearchOpen(true);
          }}
          aria-label="Search sheet (/)"
          title="Search sheet (/)"
        >
          <Icon name="search" size={11} />
          <Key>/</Key>
        </button>

        <AudioPopover />

        <SystemMenu />
      </div>
    </div>
  );
}

export function ArenaHud() {
  const { view, live } = usePlay();
  const editingName = useEditing('name');
  const restOpen = useRestSheet((s) => s.open !== null);
  useEditKeys(live.searchOpen || restOpen);
  const id = view.identity;

  return (
    <header className="ahud" data-down={live.atZero || undefined} data-low={live.hp <= view.vitals.hpMax / 4 || undefined}>
      <i className="ahud__trim" aria-hidden="true" />
      <div className="ahud__id">
        <div className="ahud__name-row">
          {editingName ? (
            <NameEdit />
          ) : (
            <h1 className="ahud__name" data-text={id.name}>
              {id.name}
            </h1>
          )}
          <Pencil section="name" label="name and classes" onSlab />
          <div className="ahud__ident" data-editing={editingName || undefined}>
            {editingName ? (
              <IdentEdit />
            ) : (
              <p className="ident">
                {id.classes.map((cl, i) => (
                  <span key={`${cl.name}${i}`} className="ident__c">
                    <T k={id.terms?.classes}>{cl.name}</T> <b className="ident__lv">{cl.level}</b>
                  </span>
                ))}
                <span className="ident__r">
                  <T k={id.terms?.level}>Lv {id.level}</T>
                </span>
                {id.race && (
                  <span className="ident__r">
                    <T k={id.terms?.race}>{id.race}</T>
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
        <QuickLoadout />
      </div>

      <HudVitals />
      <HudDefenseMove />
      <HudTools />
      <RestSheet />
    </header>
  );
}
