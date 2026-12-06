import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { StateDef } from '../view/types';
import { Icon } from '../icons';
import { Button } from '../primitives/Button';
import { Chip } from '../primitives/Chip';
import { LetteredPips, Pips } from '../primitives/Pips';
import { Term } from '../primitives/Tooltip';

type Group = 'conditions' | 'states' | 'targetStates';

const COVER: { value: 0 | 2 | 5; name: string }[] = [
  { value: 0, name: 'No cover' },
  { value: 2, name: 'Half cover +2' },
  { value: 5, name: 'Three-quarters cover +5' },
];

function ConditionPicker({ onClose }: { onClose(): void }) {
  const { view, live, act } = usePlay();
  const [focus, setFocus] = useState<StateDef | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (ref.current && el && !ref.current.contains(el) && !el.closest('[data-picker-toggle]')) onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [onClose]);

  const column = (title: string, group: Group, defs: StateDef[], tone: 'ox' | 'cold' | 'brass') => (
    <div className="picker__col">
      <h4 className="caps">{title}</h4>
      <ul>
        {defs.map((d) => {
          const on = live[group].includes(d.id);
          return (
            <li key={d.id}>
              <button
                type="button"
                className="picker__opt"
                data-tone={tone}
                aria-pressed={on}
                onClick={() => act.toggleState(group, d.id)}
                onPointerEnter={() => setFocus(d)}
                onFocus={() => setFocus(d)}
              >
                <span className="picker__box">{on && <Icon name="check" size={10} />}</span>
                {d.name}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <motion.div
      ref={ref}
      className="picker"
      role="dialog"
      aria-label="Conditions and states"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div className="picker__cols">
        {column('Conditions', 'conditions', view.states.conditions, 'ox')}
        {column('Your situation', 'states', view.states.self, 'cold')}
        {column('Target', 'targetStates', view.states.target, 'brass')}
      </div>
      <p className="picker__effect" aria-live="polite">
        {focus ? (
          <>
            <strong>{focus.name}.</strong> {focus.effect}
          </>
        ) : (
          'Point at a state to read what it does.'
        )}
      </p>
    </motion.div>
  );
}

export function StatusRow() {
  const { view, live, act } = usePlay();
  const active: { group: Group; def: StateDef; tone: 'ox' | 'cold' | 'brass' }[] = [
    ...view.states.conditions.filter((d) => live.conditions.includes(d.id)).map((def) => ({ group: 'conditions' as const, def, tone: 'ox' as const })),
    ...view.states.self.filter((d) => live.states.includes(d.id)).map((def) => ({ group: 'states' as const, def, tone: 'cold' as const })),
    ...view.states.target.filter((d) => live.targetStates.includes(d.id)).map((def) => ({ group: 'targetStates' as const, def, tone: 'brass' as const })),
  ];
  const conSave = view.saves.find((s) => s.key === 'CON');
  return (
    <div className="status">
      <label className="status__field">
        <Icon name="target" size={13} />
        <span className="sr-only">Concentration</span>
        <select className="select" value={live.concentration ?? ''} onChange={(e) => act.setConcentration(e.target.value || null)} data-on={!!live.concentration}>
          <option value="">Not concentrating</option>
          {view.vitals.concentrationOptions.map((o) => (
            <option key={o.id} value={o.id}>
              Concentrating: {o.name}
            </option>
          ))}
        </select>
      </label>
      <Chip pressed={live.inspiration} icon="spark" onClick={act.toggleInspiration}>
        Inspiration
      </Chip>
      <label className="status__field">
        <Icon name="cover" size={13} />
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

      <span className="status__rule" />

      <div className="status__active">
        <AnimatePresence initial={false}>
          {active.map(({ group, def, tone }) => (
            <motion.span
              key={def.id}
              layout
              initial={{ opacity: 0, scale: 0.9, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 520, damping: 34 }}
            >
              <Chip pressed tone={tone} title={`${def.effect} Click to remove.`} onClick={() => act.toggleState(group, def.id)}>
                {def.name}
                <Icon name="close" size={9} />
              </Chip>
            </motion.span>
          ))}
        </AnimatePresence>
        {active.length === 0 && <span className="status__none">No conditions</span>}
      </div>

      <div className="status__picker">
        <Button size="sm" icon="plus" aria-expanded={live.pickerOpen} data-picker-toggle onClick={() => act.setPickerOpen(!live.pickerOpen)}>
          Conditions
        </Button>
        <AnimatePresence>{live.pickerOpen && <ConditionPicker onClose={() => act.setPickerOpen(false)} />}</AnimatePresence>
      </div>

      <AnimatePresence>
        {live.concentrationDc !== null && conSave && (
          <motion.div className="status__conc" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span>
              Concentration: Constitution save, <b>DC {live.concentrationDc}</b>
            </span>
            <Button size="sm" variant="solid" onClick={() => act.roll({ ...conSave.roll, label: `Concentration save (DC ${live.concentrationDc})`, advantage: 'War Caster' })}>
              Roll
            </Button>
            <Button size="sm" onClick={() => act.answerConcentration(true)}>
              Kept
            </Button>
            <Button size="sm" tone="danger" onClick={() => act.answerConcentration(false)}>
              Lost
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const RECHARGE_SHORT: Record<string, string> = {
  'short rest': 'short rest',
  'long rest': 'long rest',
  dawn: 'at dawn',
  sunset: 'at sunset',
  manual: 'recast to refill',
};

export function ResourceStrip() {
  const { view, live, act } = usePlay();
  return (
    <section className="res" aria-label="Resources">
      {view.pools.map((p) => (
        <div key={p.id} className="res__pool">
          <div className="res__name caps">{p.term ? (
              <Term k={p.term} quiet>
                {p.name}
              </Term>
            ) : (
              p.name
            )}</div>
          <div className="res__row">
            {p.pips ? (
              <LetteredPips name={p.name} pips={p.pips} stored={live.ringStored} onToggle={act.setRingStored} />
            ) : (
              <Pips name={p.name} max={p.max} value={live.pools[p.id] ?? 0} onChange={(v) => act.setPool(p.id, v)} />
            )}
            <span className="res__rech">{RECHARGE_SHORT[p.recharge]}</span>
          </div>
        </div>
      ))}
      <div className="res__pool res__pool--hd">
        <div className="res__name caps">Hit dice</div>
        <div className="res__row">
          {view.hitDice.map((h) => (
            <span key={h.die} className="res__hd" title={`${h.source}: ${h.die}`}>
              <span className="mono">{h.die}</span>
              <Pips name={`Hit dice ${h.die}`} max={h.max} value={live.hitDice[h.die] ?? 0} onChange={(v) => act.setHitDie(h.die, v)} />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
