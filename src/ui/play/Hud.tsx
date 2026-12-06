import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import clsx from 'clsx';
import { AnimatePresence } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon, Shape, type ShapeKind } from '../icons';
import { Button } from '../primitives/Button';
import { FlapCounter } from '../primitives/Flap';
import { Scale } from '../primitives/Scale';
import { Stamp } from '../primitives/Stamp';
import { Term } from '../primitives/Tooltip';
import { signed } from '../session/dice';
import { useImages } from '../session/images';
import { Pool, poolReason } from '../primitives/Dice';
import { useRoll } from './RollDisc';
import { useSqueegee } from './Furniture';
import { ConditionPicker } from './Status';

export const PANELS: { id: PanelId; name: string; hotkey: string }[] = [
  { id: 'inventory', name: 'Inventory', hotkey: 'I' },
  { id: 'spells', name: 'Spells', hotkey: 'S' },
  { id: 'features', name: 'Features', hotkey: 'F' },
  { id: 'campaign', name: 'Campaign', hotkey: 'J' },
  { id: 'levels', name: 'Levels', hotkey: 'L' },
  { id: 'sheet', name: 'Classic sheet', hotkey: 'C' },
];

/** The top line: the last result on the left, the tools that act on the whole sheet on the right. */
function Mast() {
  const { live, act } = usePlay();
  const pull = useSqueegee();
  const r = live.lastRoll;
  const last = live.log.find((l) => l.tone === 'roll' || l.tone === 'damage' || l.tone === 'heal');
  return (
    <div className="mast">
      <div className="mast__last" aria-live="polite">
        <span className="caps">Last</span>
        {last ? <span className="mast__line">{last.text}</span> : <span className="mast__line mast__line--none">Nothing rolled yet</span>}
        {r && live.copiedSeq === r.seq && (
          <span className="mast__copied">
            <Icon name="check" size={11} /> on the clipboard
          </span>
        )}
      </div>
      <div className="mast__tools">
        <button type="button" className="tool" onClick={() => act.setSearchOpen(true)}>
          <Icon name="search" size={13} />
          Search
          <kbd>/</kbd>
        </button>
        <button type="button" className="tool" disabled={live.undoDepth === 0} onClick={act.undo}>
          Undo
          <kbd>Z</kbd>
        </button>
        <button
          type="button"
          className="tool"
          onClick={() => {
            pull('short');
            act.rest('short');
          }}
        >
          Short rest
        </button>
        <button
          type="button"
          className="tool"
          onClick={() => {
            pull('long');
            act.rest('long');
          }}
        >
          Long rest
        </button>
        <button type="button" className="tool" aria-pressed={live.autoCopy} onClick={act.toggleAutoCopy} title="Copy each roll for the DM as it is made">
          <Icon name="copy" size={12} />
          Auto-copy
        </button>
        <button type="button" className="tool" onClick={() => act.setTheme(live.theme === 'dark' ? 'paper' : 'dark')} aria-label={live.theme === 'dark' ? 'Switch to the Paper theme' : 'Switch to the Dark theme'}>
          <Icon name={live.theme === 'dark' ? 'sun' : 'moon'} size={12} />
          {live.theme === 'dark' ? 'Paper' : 'Dark'}
        </button>
      </div>
    </div>
  );
}

/** The portrait frame: a monogram until a picture is added by click or by dropping a file on it. */
function Portrait() {
  const { view } = usePlay();
  const portrait = useImages((s) => s.portrait);
  const setPortrait = useImages((s) => s.setPortrait);
  const [over, setOver] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file) void setPortrait(file);
  };
  return (
    <div
      className="portrait"
      data-over={over}
      data-has={!!portrait}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <label className="portrait__frame" title={portrait ? 'Change the portrait' : 'Add a portrait: click, or drop a picture here'}>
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
        {portrait ? (
          <img src={portrait} alt={`Portrait of ${view.identity.name}`} />
        ) : (
          <>
            <span className="portrait__mono" aria-hidden="true">
              {view.identity.monogram}
            </span>
            <span className="portrait__hint">
              <Icon name="image" size={11} /> Portrait
            </span>
          </>
        )}
      </label>
      {portrait && (
        <button type="button" className="portrait__remove" aria-label="Remove the portrait" onClick={() => void setPortrait(null)}>
          <Icon name="close" size={10} />
        </button>
      )}
    </div>
  );
}

function Identity() {
  const { view, live } = usePlay();
  const id = view.identity;
  // outline-only type is the mark for unseen
  const unseen = live.states.includes('hidden') || live.conditions.includes('invisible');
  return (
    <div className="ident">
      <Portrait />
      <div className="ident__text">
        <h1 className="ident__name" data-unseen={unseen} aria-label={id.name}>
          {id.nameLines.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </h1>
        <p className="ident__class hud-detail">{id.classes.map((c) => `${c.name} ${c.level}`).join(' · ')}</p>
        <p className="caps ident__meta hud-detail">
          Level {id.level} · {id.race} · {id.alignment}
        </p>
      </div>
    </div>
  );
}

function HitPoints() {
  const { view, live, act, preview } = usePlay();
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
  const low = hp <= max / 4;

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
      if (e.key === 'Escape' && drag.current) cancel();
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  });

  const heal = preview.heal;
  const band = (from: number, to: number) => ({ left: `${(Math.min(from, span) / span) * 100}%`, width: `${((Math.min(to, span) - Math.min(from, span)) / span) * 100}%` });

  return (
    <div className="hp" data-low={low} data-preview={pv ? (pv.delta < 0 ? 'damage' : 'heal') : heal ? 'heal' : undefined}>
      <div className="hp__head">
        <span className="caps">Hit points</span>
        {live.ward && (
          <span className="hp__ward" title={view.vitals.ward.effect}>
            <i /> {view.vitals.ward.name}
          </span>
        )}
        <p className="hp__note" aria-live="polite">
          {pv ? (
            <>
              <b className="hp__delta">{pv.delta < 0 ? `−${-pv.delta}` : `+${pv.delta}`}</b>
              {pv.concentrationDc !== null && <span>Concentration save DC {pv.concentrationDc}</span>}
              {pv.cloakOff && <span>Cloak switches off</span>}
              {pv.wardSpent && <span>{view.vitals.ward.name} spent: you stay at 1</span>}
              {pv.hp === 0 && <span>Down to 0</span>}
            </>
          ) : heal ? (
            <>
              <b className="hp__delta">
                +{heal.min} to {heal.max}
              </b>
              <span>
                up to {Math.min(max, live.hp + heal.max)} / {max}
              </span>
            </>
          ) : null}
        </p>
        <label className="hp__temp">
          <span className="caps">Temp</span>
          <input className="field field--sm" inputMode="numeric" aria-label="Temporary hit points" value={live.tempHp || ''} placeholder="0" onChange={(e) => act.setTempHp(Number(e.target.value.replace(/\D/g, '')))} />
        </label>
      </div>

      <div className="hp__row">
        <div className="hp__nums" aria-label={`${live.hp} of ${max} hit points${live.tempHp ? `, ${live.tempHp} temporary` : ''}`}>
          <FlapCounter value={hp} className="num hp__now" />
          <span className="hp__of">
            <span className="num hp__max">/{max}</span>
            {temp > 0 && <span className="hp__plus">+{temp} temp</span>}
          </span>
        </div>
        <form className="hp__adjust hud-detail" onSubmit={submit('damage')}>
          <span className="hp__amount">
            <input className="field" inputMode="numeric" aria-label="Amount of damage or healing" placeholder="Amount" data-hotkey="h" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <kbd>H</kbd>
          </span>
          <Button tone="danger" size="sm" type="submit" disabled={!n}>
            Damage
          </Button>
          <Button tone="good" size="sm" disabled={!n} onClick={() => submit('heal')()}>
            Heal
          </Button>
        </form>
      </div>

      <Scale
        className="hp__scale"
        max={span}
        value={live.hp}
        ghost={pv ? pv.hp : null}
        ghostTone={pv && pv.delta < 0 ? 'danger' : 'buff'}
        tone={low ? 'danger' : 'ink'}
        minor={1}
        major={10}
        numbered={10}
        role="slider"
        tabIndex={0}
        title="Pull left for damage, right to heal. Arrow keys, then Enter."
        aria-label="Hit points: drag or use the arrow keys, then Enter"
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
        {temp > 0 && <div className="scale__band scale__band--temp" style={band(hp, hp + temp)} />}
        {heal && !pv && (
          <>
            <div className="scale__band scale__band--heal" style={band(live.hp, Math.min(max, live.hp + heal.min))} />
            <div className="scale__band scale__band--heal scale__band--maybe" style={band(Math.min(max, live.hp + heal.min), Math.min(max, live.hp + heal.max))} />
          </>
        )}
        {live.ward && <i className="scale__ward" style={{ left: `${(1 / span) * 100}%` }} />}
      </Scale>
    </div>
  );
}

/** The heater-shield outline used for armor class. */
const SHIELD = 'M4 4H92V52C92 81 69 98 48 108C27 98 4 81 4 52Z';

function ArmorClass() {
  const { view, live, act, ac, preview, cloakSuppressedBy } = usePlay();
  const cloakOn = preview.cloakOn ?? live.cloakOn;
  const suppressedBy = preview.cloakOn === false ? preview.cloakSuppressedBy : cloakSuppressedBy;
  const cloakChanging = preview.cloakOn !== null;
  const shieldPreview = preview.ac !== null && !live.shieldUp;
  const shown = preview.ac ?? ac;
  return (
    <div className="ac" data-cloak={cloakOn ? 'on' : 'off'} data-shield={live.shieldUp ? 'up' : shieldPreview ? 'preview' : 'none'}>
      <button
        type="button"
        className="ac__emblem"
        aria-pressed={live.shieldUp}
        aria-label={`Armor class ${ac}. ${live.shieldUp ? 'The Shield spell is up.' : `Press to mark the Shield spell as up (+${view.vitals.shieldSpellBonus}).`}`}
        onClick={act.toggleShieldSpell}
      >
        <svg viewBox="-12 -4 116 122" aria-hidden="true">
          <defs>
            <clipPath id="ac-clip">
              <path d={SHIELD} />
            </clipPath>
          </defs>
          {/* the Cloak of Displacement: the emblem printed a second time, out of register */}
          <path className="ac__second" d={SHIELD} data-changing={cloakChanging} />
          <path className="ac__plate" d={SHIELD} />
          <g clipPath="url(#ac-clip)">
            {live.cover > 0 && <rect className="ac__cover" x="0" y={live.cover === 5 ? 78 : 90} width="96" height="40" />}
            {(live.shieldUp || shieldPreview) && <rect className="ac__band" x="0" y="0" width="96" height="24" />}
          </g>
        </svg>
        <FlapCounter value={shown} className="num ac__num" />
      </button>
      <div className="ac__sum hud-detail">
        <span className="caps">Armor class</span>
        <dl className="ac__rows">
          {view.vitals.acParts.map((p) => (
            <div key={p.label} className="lrow">
              <dt>{p.term ? <Term k={p.term} quiet>{p.label}</Term> : p.label}</dt>
              <i className="lead" />
              <dd>{p.value}</dd>
            </div>
          ))}
          {live.cover > 0 && (
            <div className="lrow ac__extra ac__extra--cover">
              <dt>Cover</dt>
              <i className="lead" />
              <dd>+{live.cover}</dd>
            </div>
          )}
          {(live.shieldUp || shieldPreview) && (
            <div className={clsx('lrow ac__extra ac__extra--shield', shieldPreview && 'is-preview')}>
              <dt>Shield spell</dt>
              <i className="lead" />
              <dd>+{view.vitals.shieldSpellBonus}</dd>
            </div>
          )}
        </dl>
        <div className="lrow ac__cloak">
          <dt>
            <i className="ac__cloak-mark" />
            <Term k={view.vitals.cloak.term} quiet>
              {view.vitals.cloak.name}
            </Term>
          </dt>
          <i className="lead" />
          <dd>{cloakOn ? 'active' : suppressedBy ? 'suppressed' : 'off'}</dd>
        </div>
        <p className="ac__why">{cloakOn ? 'Attackers have disadvantage until you take damage.' : suppressedBy ? `Suppressed while ${suppressedBy}.` : 'You took damage: it is back at the start of your next turn.'}</p>
      </div>
    </div>
  );
}

const ECONOMY: { key: 'action' | 'bonus' | 'reaction' | 'sneak'; name: string; shape: ShapeKind }[] = [
  { key: 'action', name: 'Action', shape: 'action' },
  { key: 'bonus', name: 'Bonus', shape: 'bonus' },
  { key: 'reaction', name: 'Reaction', shape: 'reaction' },
  { key: 'sneak', name: 'Sneak', shape: 'sneak' },
];

function TurnAndMove() {
  const { view, live, act, speed, preview, outlook } = usePlay();
  const pull = useSqueegee();
  const roll = useRoll();
  const icons = { foot: 'walk', boots: 'wing', pegasus: 'mount' } as const;
  const sp = preview.speed ?? speed;
  const init = view.vitals.initiative;
  const io = preview.outlook(init) ?? outlook(init);
  return (
    <div className="turn">
      <div className="turn__head">
        <span className="caps">This turn</span>
        <button
          type="button"
          className="tool"
          onClick={() => {
            pull('turn');
            act.newTurn();
          }}
        >
          New turn <kbd>N</kbd>
        </button>
      </div>
      <div className="turn__marks" data-squeegee="turn">
        {ECONOMY.map((m) => (
          <button key={m.key} type="button" className="turn__mark" data-used={live.economy[m.key]} aria-pressed={live.economy[m.key]} aria-label={`${m.name}: ${live.economy[m.key] ? 'used' : 'available'}`} onClick={() => act.toggleEconomy(m.key)}>
            <Shape kind={m.shape} spent={live.economy[m.key]} size={30} />
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      <div className="turn__rows hud-detail">
        <button type="button" className="lrow lrow--roll turn__row" data-mode={io.mode} aria-label={`Roll initiative, ${signed(init.bonus)}`} title={poolReason(io)} onClick={(e) => roll(init, e.currentTarget)}>
          <span className="lrow__name">Initiative</span>
          <i className="lead" />
          {io.pool > 1 && <Pool outlook={io} />}
          <span className="lrow__val">{signed(init.bonus)}</span>
        </button>
        <div className="lrow turn__row turn__speed" data-zero={sp.zero} data-preview={preview.speed !== null}>
          <span className="lrow__name">Speed</span>
          <span className="turn__unit">
            {sp.unit.replace(/^ft\s*/, '')}
            {sp.reason && <em>{sp.reason}</em>}
          </span>
          <i className="lead" />
          <span className="lrow__val">
            <FlapCounter value={sp.value} /> ft
          </span>
        </div>
        <span className="seg seg--icons turn__modes" role="radiogroup" aria-label="Movement">
          {view.vitals.moveModes.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={live.moveMode === m.id} className="seg__btn" title={`${m.name}: ${m.speed} (${m.note.toLowerCase()})`} onClick={() => act.setMoveMode(m.id)}>
              <Icon name={icons[m.id]} size={13} />
              <span>{m.name}</span>
            </button>
          ))}
        </span>
      </div>
    </div>
  );
}

const COVER: { value: 0 | 2 | 5; name: string }[] = [
  { value: 0, name: 'No cover' },
  { value: 2, name: 'Half cover +2' },
  { value: 5, name: 'Three-quarters cover +5' },
];

/** Standing state: concentration, inspiration, cover, exhaustion, and every condition as a stamp. */
function StatusRow() {
  const { view, live, act } = usePlay();
  const active = [
    ...view.states.conditions.filter((d) => live.conditions.includes(d.id)).map((def) => ({ group: 'conditions' as const, def })),
    ...view.states.self.filter((d) => live.states.includes(d.id)).map((def) => ({ group: 'states' as const, def })),
    ...view.states.target.filter((d) => live.targetStates.includes(d.id)).map((def) => ({ group: 'targetStates' as const, def })),
  ];
  const conSave = view.vitals.concentrationSave;
  return (
    <div className="status">
      <label className="status__conc" data-on={!!live.concentration}>
        <i className="status__ring" aria-hidden="true" />
        <span className="sr-only">Concentration</span>
        <select className="select" value={live.concentration ?? ''} onChange={(e) => act.setConcentration(e.target.value || null)}>
          <option value="">Not concentrating</option>
          {view.vitals.concentrationOptions.map((o) => (
            <option key={o.id} value={o.id}>
              Concentrating: {o.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="chip" aria-pressed={live.inspiration} onClick={act.toggleInspiration}>
        <Icon name="spark" size={12} />
        Inspiration
      </button>
      <label className="status__field">
        <span className="sr-only">Cover</span>
        <select className="select" value={live.cover} onChange={(e) => act.setCover(Number(e.target.value) as 0 | 2 | 5)} data-on={live.cover > 0}>
          {COVER.map((c) => (
            <option key={c.value} value={c.value}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <span className="status__exh" data-on={live.exhaustion > 0}>
        <span>Exhaustion</span>
        <button type="button" aria-label="Lower exhaustion" disabled={live.exhaustion === 0} onClick={() => act.setExhaustion(live.exhaustion - 1)}>
          <Icon name="minus" size={10} />
        </button>
        <b className="mono">{live.exhaustion}</b>
        <button type="button" aria-label="Raise exhaustion" disabled={live.exhaustion === 6} onClick={() => act.setExhaustion(live.exhaustion + 1)}>
          <Icon name="plus" size={10} />
        </button>
      </span>

      <div className="status__active" data-flight-target="status">
        {active.map(({ group, def }) => (
          <Stamp
            key={def.id}
            tone={def.valence === 'harm' ? 'danger' : def.valence === 'favour' ? 'buff' : 'ink'}
            size="sm"
            knockout={def.id === 'hidden' || def.id === 'invisible'}
            title={`${def.effect} Press to remove.`}
            label={`${def.name}: remove`}
            onClick={() => act.toggleState(group, def.id)}
          >
            {def.short ?? def.name}
          </Stamp>
        ))}
        {live.shieldUp && (
          <Stamp tone="magic" size="sm" title="Shield spell: +5 AC until your next turn. Press to end it." label="Shield spell: end" onClick={act.toggleShieldSpell}>
            Shield +{view.vitals.shieldSpellBonus}
          </Stamp>
        )}
        {live.resistAll && (
          <Stamp tone="buff" size="sm" title="Resistance to all damage until your next turn">
            Resistance
          </Stamp>
        )}
      </div>

      {live.concentrationDc !== null ? (
        <div className="status__save">
          <span>
            Concentration: Constitution save <b>DC {live.concentrationDc}</b>
          </span>
          <Button size="sm" variant="solid" onClick={() => act.roll({ ...conSave, label: `${conSave.label} (DC ${live.concentrationDc})` })}>
            Roll
          </Button>
          <Button size="sm" tone="good" onClick={() => act.answerConcentration(true)}>
            Kept
          </Button>
          <Button size="sm" tone="danger" onClick={() => act.answerConcentration(false)}>
            Lost
          </Button>
        </div>
      ) : (
        <button type="button" className="tool status__more" aria-expanded={live.pickerOpen} data-picker-toggle onClick={() => act.setPickerOpen(!live.pickerOpen)}>
          <Icon name="plus" size={11} />
          Conditions
          <kbd>K</kbd>
        </button>
      )}
    </div>
  );
}

export function Hud() {
  const { live, act } = usePlay();
  return (
    <header className="hud">
      <Mast />
      <div className="hud__grid">
        <Identity />
        <HitPoints />
        <ArmorClass />
        <TurnAndMove />
      </div>
      <StatusRow />
      <AnimatePresence>{live.pickerOpen && <ConditionPicker onClose={() => act.setPickerOpen(false)} />}</AnimatePresence>
    </header>
  );
}
