/**
 * The situation rail: the switches for the states of most fights (yours with an ochre key, the
 * target's with a vermilion one), and one line of what is on now: the conditions on you as bold
 * stamps, and any other situation switch that is on, beside the chunky "+ Condition" key (K). The
 * key opens the picker with every condition, the levels of exhaustion and every situation switch,
 * so the less common switches cost no room until they are on. A switch that is on is unmistakable:
 * the plate drops, inverts its ink and its knob is thrown to the far end. Pointing at one shows on
 * the rows what it would change before it is thrown. Roll mode is not here: it lives on the roll
 * bar, in one place.
 */
import { useState, type KeyboardEvent } from 'react';
import { usePlay } from '../../view/PlayContext';
import type { StateGroup } from '../../view/controller';
import type { StateDef } from '../../view/types';
import { Mark } from '../../seams/marks';
import { useTip } from '../../primitives/Tooltip';
import { ConditionStamps } from './Conditions';

export function Rail() {
  const { view, live, act } = usePlay();
  const tip = useTip();
  // the switch just thrown shows the fact, not the preview of throwing it back
  const [just, setJust] = useState<string | null>(null);
  const cell = (group: StateGroup, d: StateDef, kind: 'lead' | 'minor') => {
    const on = live[group].includes(d.id);
    const t = tip(`state:${d.id}`);
    const point = () => just !== d.id && act.setPreview({ kind: 'state', group, id: d.id });
    return (
      <button
        key={d.id}
        type="button"
        className={`sw sw--${kind}`}
        data-valence={d.valence ?? 'none'}
        data-state-id={d.id}
        aria-pressed={on}
        aria-label={`${d.name}: ${on ? 'on' : 'off'}`}
        onClick={(e) => {
          setJust(d.id);
          act.setPreview(null);
          // a press acts; it never leaves a rule card opening behind it
          t?.onPointerLeave(e as never);
          act.toggleState(group, d.id);
        }}
        onPointerEnter={(e) => {
          point();
          t?.onPointerEnter(e);
        }}
        onPointerMove={(e) => t?.onPointerMove(e)}
        onPointerLeave={(e) => {
          setJust(null);
          act.setPreview(null);
          t?.onPointerLeave(e);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) point();
          t?.onFocus(e);
        }}
        onBlur={() => {
          act.setPreview(null);
          t?.onBlur();
        }}
      >
        <span className="sw__knob">
          <Mark group="situation" id={d.tag} size={kind === 'lead' ? 30 : 17} />
        </span>
        <span className="sw__label">{d.short ?? d.name}</span>
      </button>
    );
  };
  // arrow keys walk the rail by position, so the groups behave as one field
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === 'ArrowRight' ? [1, 0] : e.key === 'ArrowLeft' ? [-1, 0] : e.key === 'ArrowDown' ? [0, 1] : e.key === 'ArrowUp' ? [0, -1] : null;
    const from = document.activeElement as HTMLElement | null;
    if (!dir || !from?.classList.contains('sw')) return;
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let bestD = Infinity;
    for (const el of e.currentTarget.querySelectorAll<HTMLElement>('button.sw')) {
      if (el === from) continue;
      const b = el.getBoundingClientRect();
      const dx = b.x + b.width / 2 - (a.x + a.width / 2);
      const dy = b.y + b.height / 2 - (a.y + a.height / 2);
      const along = dx * (dir[0] ?? 0) + dy * (dir[1] ?? 0);
      const across = Math.abs(dx * (dir[1] ?? 0)) + Math.abs(dy * (dir[0] ?? 0));
      if (along < 6) continue;
      const dist = along + across * 3;
      if (dist < bestD) {
        bestD = dist;
        best = el;
      }
    }
    if (!best) return;
    e.preventDefault();
    best.focus();
  };
  const self = view.states.self;
  const target = view.states.target;
  // the less common switches that are on: a stamp each on the line of what is on, a press takes it off
  const minorOn = [
    ...self.filter((d) => !d.lead && live.states.includes(d.id)).map((d) => ({ d, group: 'states' as const, who: 'You' })),
    ...target.filter((d) => !d.lead && live.targetStates.includes(d.id)).map((d) => ({ d, group: 'targetStates' as const, who: 'Target' })),
  ];
  return (
    <div className="rail" role="group" aria-label="Situation and conditions" onKeyDown={onKey}>
      <i className="rail__slab" aria-hidden="true" />
      <div className="rail__grp rail__grp--you">
        <span className="rail__tab">You</span>
        <div className="rail__lead">{self.filter((d) => d.lead).map((d) => cell('states', d, 'lead'))}</div>
      </div>
      <div className="rail__grp rail__grp--target">
        <span className="rail__tab">Target</span>
        <div className="rail__lead">{target.filter((d) => d.lead).map((d) => cell('targetStates', d, 'lead'))}</div>
      </div>
      <div className="rail__grp rail__grp--cond">
        <span className="rail__tab">On</span>
        <ConditionStamps>
          {minorOn.map(({ d, group, who }) => (
            <span key={`${group}:${d.id}`} className="cstamp cstamp--sit" data-valence={d.valence ?? 'none'} data-state-id={d.id} {...tip(`state:${d.id}`)}>
              <button type="button" className="cstamp__off" aria-label={`${who}: ${d.name}: on. Press to take it off`} onClick={() => act.toggleState(group, d.id)}>
                <Mark group="situation" id={d.tag} size={16} />
                <small>{who}</small>
                <b>{d.short ?? d.name}</b>
                <i aria-hidden="true">×</i>
              </button>
            </span>
          ))}
        </ConditionStamps>
      </div>
    </div>
  );
}
