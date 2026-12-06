import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { StateGroup } from '../view/controller';
import type { StateDef } from '../view/types';
import { useFlight } from '../primitives/Flight';
import { LetteredPips, Pips } from '../primitives/Pips';
import { Term } from '../primitives/Tooltip';

/**
 * The full list of conditions and states. Pointing at one shows what it does and marks every
 * place on the sheet it would change; pressing it stamps it on.
 */
export function ConditionPicker({ onClose }: { onClose(): void }) {
  const { view, live, act, preview, speed } = usePlay();
  const launch = useFlight();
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
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return () => act.setPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // what the pointed-at state would change, in words
  const changes: string[] = [];
  if (preview.active && focus) {
    const modes = (specs: { roll?: Parameters<typeof preview.outlook>[0] }[]) => {
      const set = new Set<string>();
      for (const s of specs) {
        const o = s.roll ? preview.outlook(s.roll) : null;
        if (o) set.add(o.mode === 'adv' ? `${o.pool}d20, keep highest` : o.mode === 'dis' ? '2d20, keep lowest' : '1d20');
      }
      return [...set];
    };
    const atk = modes(view.attacks.map((a) => ({ roll: a.toHit })));
    if (atk.length) changes.push(`Attack rolls: ${atk.join(' or ')}`);
    const chk = modes(view.skills);
    if (chk.length) changes.push(`Skill checks: ${chk.join(' or ')}`);
    const sav = modes(view.saves);
    if (sav.length) changes.push(`Saves: ${sav.join(' or ')}`);
    if (preview.speed) changes.push(`Speed ${speed.value} to ${preview.speed.value}`);
    if (preview.cloakOn !== null) changes.push(preview.cloakOn ? `${view.vitals.cloak.name} back on` : `${view.vitals.cloak.name} suppressed`);
  }

  const column = (title: string, group: StateGroup, defs: StateDef[]) => (
    <div className="picker__col">
      <h4 className="caps">{title}</h4>
      <ul>
        {defs.map((d) => {
          const on = live[group].includes(d.id);
          const point = () => {
            setFocus(d);
            act.setPreview({ kind: 'state', group, id: d.id });
          };
          return (
            <li key={d.id}>
              <button
                type="button"
                className="picker__opt"
                data-valence={d.valence}
                aria-pressed={on}
                onClick={(e) => {
                  if (!on) launch(e.currentTarget, d.short ?? d.name, { to: 'status', shape: 'chip' });
                  act.toggleState(group, d.id);
                }}
                onPointerEnter={point}
                onFocus={point}
              >
                <i className="picker__box" />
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
      initial={{ opacity: 0, y: -10, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ type: 'spring', stiffness: 620, damping: 38 }}
      onPointerLeave={() => act.setPreview(null)}
    >
      <div className="picker__cols">
        {column('Conditions', 'conditions', view.states.conditions)}
        {column('Your situation', 'states', view.states.self)}
        {column('Target', 'targetStates', view.states.target)}
      </div>
      <div className="picker__effect" aria-live="polite">
        {focus ? (
          <>
            <p>
              <strong>{focus.name}.</strong> {focus.effect}
            </p>
            {changes.length > 0 && (
              <p className="picker__changes">
                <span className="caps">Would change</span>
                {changes.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </p>
            )}
          </>
        ) : (
          <p>Point at a state to read what it does and see what it would change on the sheet.</p>
        )}
      </div>
    </motion.div>
  );
}

const RECHARGE: Record<string, string> = {
  'short rest': 'Short rest',
  'long rest': 'Long rest',
  dawn: 'Dawn',
  sunset: 'Sunset',
  manual: 'Recast',
};

/** Every pool of uses, as punch cards, and hit dice as tear-off stubs. */
export function ResourceStrip() {
  const { view, live, act, preview } = usePlay();
  const spellPools = new Set(view.reactions.flatMap((r) => r.sources ?? []).map((s) => s.poolId));
  return (
    <section className="res" aria-label="Resources" data-squeegee="rest">
      {view.pools.map((p) => {
        const tone = spellPools.has(p.id) ? 'magic' : 'ink';
        const pv = preview.spend?.poolId === p.id ? preview.spend.index : null;
        return (
          <div key={p.id} className="res__pool">
            <div className="res__name">
              {p.term ? (
                <Term k={p.term} quiet>
                  {p.name}
                </Term>
              ) : (
                p.name
              )}
            </div>
            <div className="res__row">
              {p.pips ? (
                <LetteredPips name={p.name} pips={p.pips} stored={live.ringStored} tone={tone} preview={pv} onToggle={act.setRingStored} />
              ) : (
                <Pips name={p.name} max={p.max} value={live.pools[p.id] ?? 0} tone={tone} preview={pv} onChange={(v) => act.setPool(p.id, v)} />
              )}
            </div>
            <div className="res__rech">{RECHARGE[p.recharge]}</div>
          </div>
        );
      })}
      <div className="res__pool res__pool--hd">
        <div className="res__name">Hit dice</div>
        <div className="res__row">
          {view.hitDice.map((h) => {
            const left = live.hitDice[h.die] ?? 0;
            return (
              <span key={h.die} className="stubs" role="group" aria-label={`Hit dice ${h.die} (${h.source}): ${left} of ${h.max} left`}>
                {Array.from({ length: h.max }, (_, i) => (
                  <button key={i} type="button" className="stub" data-torn={i >= left} title={`${h.source} ${h.die}`} aria-label={i >= left ? `Restore a ${h.die}` : `Spend a ${h.die}`} onClick={() => act.setHitDie(h.die, i >= left ? i + 1 : i)}>
                    {h.die}
                  </button>
                ))}
              </span>
            );
          })}
        </div>
        <div className="res__rech">Long rest: half back</div>
      </div>
    </section>
  );
}
