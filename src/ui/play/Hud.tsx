import { useState, type FormEvent } from 'react';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon } from '../icons';
import { Bar } from '../primitives/Bar';
import { Button } from '../primitives/Button';
import { Pool } from '../primitives/Dice';
import { Term } from '../primitives/Tooltip';
import { signed } from '../session/dice';

export const PANELS: { id: PanelId; name: string; hotkey: string }[] = [
  { id: 'inventory', name: 'Inventory', hotkey: 'I' },
  { id: 'spells', name: 'Spells', hotkey: 'S' },
  { id: 'features', name: 'Features', hotkey: 'F' },
  { id: 'campaign', name: 'Campaign', hotkey: 'J' },
  { id: 'levels', name: 'Levels', hotkey: 'L' },
  { id: 'sheet', name: 'Classic sheet', hotkey: 'C' },
];

export function TopBar() {
  const { live, act } = usePlay();
  return (
    <header className="topbar">
      <nav className="topbar__panels" aria-label="Panels">
        {PANELS.map((p) => (
          <button key={p.id} type="button" className="topbar__panel" aria-pressed={live.panel === p.id} onClick={() => act.togglePanel(p.id)}>
            {p.name}
            <kbd>{p.hotkey}</kbd>
          </button>
        ))}
      </nav>
      <div className="topbar__tools">
        <span className="topbar__rules">2014 rules</span>
        <button
          type="button"
          className="topbar__panel"
          onClick={() => act.setTheme(live.theme === 'dark' ? 'paper' : 'dark')}
          aria-label={live.theme === 'dark' ? 'Switch to the Paper theme' : 'Switch to the dark theme'}
        >
          <Icon name={live.theme === 'dark' ? 'sun' : 'moon'} size={13} />
          {live.theme === 'dark' ? 'Paper' : 'Dark'}
        </button>
      </div>
    </header>
  );
}

/** The heater-shield outline used for armor class. */
const SHIELD = 'M6 5H90V52C90 80 68 97 48 106C28 97 6 80 6 52Z';

function ArmorClass() {
  const { view, live, act, ac } = usePlay();
  const parts = view.vitals.acParts.map((p) => `${p.label} ${p.value}`).join(' + ');
  const cloakState = live.cloakOn ? 'active' : 'off';
  return (
    <div className="hud__ac">
      <button
        type="button"
        className="ac"
        data-shield={live.shieldUp}
        data-cloak={cloakState}
        aria-pressed={live.shieldUp}
        aria-label={`Armor class ${ac}. ${live.shieldUp ? 'Shield spell is up.' : 'Press to mark the Shield spell as up (+5).'}`}
        title={`${parts}${live.cover ? ` + cover ${live.cover}` : ''}${live.shieldUp ? ' + Shield 5' : ''} = ${ac}`}
        onClick={act.toggleShieldSpell}
      >
        <svg className="ac__svg" viewBox="0 0 96 112" aria-hidden="true">
          {/* the Cloak of Displacement draws a second, displaced outline while it is active */}
          <path className="ac__ghost" d={SHIELD} />
          <path className="ac__plate" d={SHIELD} />
          <path className="ac__inner" d="M12 11H84V52C84 75.500 65.500 90.500 48 99C30.500 90.500 12 75.500 12 52Z" />
          {live.shieldUp && <path className="ac__ward" d={SHIELD} />}
        </svg>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={ac}
            className="num ac__num"
            initial={{ y: -8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 32 }}
          >
            {ac}
          </motion.span>
        </AnimatePresence>
      </button>
      <div className="hud__ac-text">
        <span className="caps">Armor class</span>
        <span className="hud__ac-line">
          {live.shieldUp ? (
            <span className="hud__ac-shield">Shield up until your next turn</span>
          ) : (
            <span>{ac + view.vitals.shieldSpellBonus} with Shield</span>
          )}
        </span>
        <Term k={view.vitals.cloak.term} className={clsx('cloak', `cloak--${cloakState}`)}>
          {live.cloakOn ? 'Cloak active' : 'Cloak off until your turn'}
        </Term>
      </div>
    </div>
  );
}

function HitPoints() {
  const { view, live, act } = usePlay();
  const [amount, setAmount] = useState('');
  const n = Math.max(0, Math.floor(Number(amount)) || 0);
  const submit = (kind: 'damage' | 'heal') => (e?: FormEvent) => {
    e?.preventDefault();
    if (!n) return;
    if (kind === 'damage') act.damage(n);
    else act.heal(n);
    setAmount('');
  };
  const low = live.hp <= view.vitals.hpMax / 4;
  return (
    <div className="hud__hp" data-low={low}>
      <div className="hud__hp-head">
        <span className="caps">Hit points</span>
        <label className="hud__temp">
          <span className="caps">Temp</span>
          <input
            className="field hud__temp-field"
            inputMode="numeric"
            aria-label="Temporary hit points"
            value={live.tempHp || ''}
            placeholder="0"
            onChange={(e) => act.setTempHp(Number(e.target.value.replace(/\D/g, '')))}
          />
        </label>
      </div>
      <div className="hud__hp-row">
        <div className="hud__hp-nums" aria-label={`${live.hp} of ${view.vitals.hpMax} hit points`}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={live.hp}
              className="num hud__hp-now"
              initial={{ y: -10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 10, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 480, damping: 34 }}
            >
              {live.hp}
            </motion.span>
          </AnimatePresence>
          <span className="num hud__hp-max">/ {view.vitals.hpMax}</span>
        </div>
        <form className="hud__hp-adjust" onSubmit={submit('damage')}>
          <input
            className="field"
            inputMode="numeric"
            aria-label="Amount of damage or healing"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 3))}
          />
          <Button tone="danger" size="sm" type="submit" disabled={!n}>
            Damage
          </Button>
          <Button tone="good" size="sm" disabled={!n} onClick={() => submit('heal')()}>
            Heal
          </Button>
        </form>
      </div>
      <Bar value={live.hp} max={view.vitals.hpMax} extra={live.tempHp} ticks tone={low ? 'ox' : 'ink'} label="Hit points" className="hud__hp-bar" />
    </div>
  );
}

function Speed() {
  const { view, live, act, load } = usePlay();
  const mode = view.vitals.moveModes.find((m) => m.id === live.moveMode) ?? view.vitals.moveModes[0];
  const grounded = live.moveMode === 'boots' && !load.canFly;
  const icons = { foot: 'walk', boots: 'wing', pegasus: 'mount' } as const;
  const big = grounded ? '30' : (mode?.speed.match(/\d+/)?.[0] ?? '');
  const unit = grounded ? 'ft on foot' : live.moveMode === 'foot' ? 'ft on foot' : live.moveMode === 'boots' ? 'ft fly, hover' : 'ft fly, mounted';
  return (
    <div className="stat">
      <span className="caps">Speed</span>
      <span className="stat__value">
        <span className="num stat__num">{big}</span>
        <span className="stat__unit">{unit}</span>
      </span>
      <span className="seg stat__modes" role="radiogroup" aria-label="Movement">
        {view.vitals.moveModes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={live.moveMode === m.id}
            className="seg__btn stat__mode"
            title={`${m.name}: ${m.speed} (${m.note.toLowerCase()})`}
            onClick={() => act.setMoveMode(m.id)}
          >
            <Icon name={icons[m.id]} size={13} />
            <span className="sr-only">{m.name}</span>
          </button>
        ))}
      </span>
      {grounded && <span className="stat__warn">{load.reason}</span>}
    </div>
  );
}

export function Hud() {
  const { view, live, act, outlook } = usePlay();
  const id = view.identity;
  const init = outlook(view.vitals.initiative);
  return (
    <section className="hud" aria-label="Vitals">
      <div className="hud__id">
        <div className="crest" aria-hidden="true">
          <span className="crest__in">
            <span className="crest__mono">{id.monogram}</span>
          </span>
        </div>
        <div className="hud__id-text">
          <h1 className="hud__name">{id.name}</h1>
          <p className="hud__class">{id.classes.map((c) => `${c.name} ${c.level}`).join(' · ')}</p>
          <p className="caps hud__meta">
            Level {id.level} <i /> {id.race} <i /> {id.alignment}
          </p>
        </div>
      </div>

      <HitPoints />
      <ArmorClass />

      <div className="hud__stats">
        <button type="button" className="stat stat--roll roll" onClick={() => act.roll(view.vitals.initiative)} aria-label={`Roll initiative, ${signed(view.vitals.initiative.bonus)}`}>
          <span className="caps">Initiative</span>
          <span className="stat__value">
            <span className="num stat__num">{signed(view.vitals.initiative.bonus)}</span>
          </span>
          <Pool outlook={init} />
        </button>
        <Speed />
      </div>
      {live.concentrationDc !== null && <span className="sr-only">Concentration save needed</span>}
    </section>
  );
}
