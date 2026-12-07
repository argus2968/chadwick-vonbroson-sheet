/**
 * The rule note: what the last action bent, said once and never in the way. Guardrails warn and
 * never block, so a press that goes against the rules (Sneak Attack applied without advantage, the
 * Clockwork Amulet with no charge, a condition he is immune to) is carried out, and this slip says
 * what it bent and where the rule is written. It has a line of its own inside the caption box, above
 * the line for the DM: it lies over no text and no control, and the rows the box keeps usually hold
 * it, so nothing moves. It goes with the next action, its × or Esc.
 *
 * A refusal (malformed or impossible: no uses left) prints here too, in the same place.
 */
import { useEffect, useRef } from 'react';
import { usePlay } from '../../view/PlayContext';

export function RuleNote() {
  const { live, act } = usePlay();
  const warnings = live.warnings;
  const refusal = live.refusal;
  // an open panel prints its own note for what was done in it
  const shown = (warnings.length > 0 || !!refusal) && !live.panel;
  // Esc takes the note away first, before the result on the strip (one layer per press)
  const ref = useRef(shown);
  ref.current = shown;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !ref.current || e.defaultPrevented || document.querySelector('.tip, .picker')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      act.dismissWarnings();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [act]);
  if (!shown) return null;
  return (
    <aside className="rulenote" data-kind={refusal ? 'refusal' : 'warning'} role="status" aria-label={refusal ? 'Not done' : 'Rule bent'}>
      <b className="rulenote__lab">{refusal ? 'Not done' : warnings.length > 1 ? `${warnings.length} rules bent` : 'Rule bent'}</b>
      <ul className="rulenote__list">
        {refusal && <li>{refusal}</li>}
        {warnings.map((w, i) => (
          <li key={`${w.code}${i}`}>
            {w.text}
            {w.source && <small> {w.source}</small>}
          </li>
        ))}
      </ul>
      <button type="button" className="rulenote__x" aria-label="Dismiss the rule note" onClick={act.dismissWarnings}>
        ×
      </button>
    </aside>
  );
}
