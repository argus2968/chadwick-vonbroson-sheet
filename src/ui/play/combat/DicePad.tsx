/**
 * The quick dice pad: loose dice for anything the sheet has no button for. Each key is cut in the
 * outline of its die and rolls as many of it as the count says; the result lands on the outcome
 * strip and in the line for the DM like any roll. The count goes back to 1 after a roll.
 *
 * Keys: P puts the keyboard on the pad. Left and right move along the dice, up and down change the
 * count, a digit sets it, Enter rolls.
 */
import { useRef, useState, type KeyboardEvent } from 'react';
import { setRollOriginFromEl } from '../../gpu/rollOrigin';
import { usePlay } from '../../view/PlayContext';
import { Key } from '../../primitives/kit';

const MAX = 20;

export function DicePad() {
  const { view, act } = usePlay();
  const dice = view.dicePad ?? [];
  const [count, setCount] = useState(1);
  // the die the keyboard is on: one tab stop for the pad (a roving index)
  const [at, setAt] = useState(() => Math.max(0, dice.indexOf(20)));
  const ref = useRef<HTMLDivElement>(null);
  if (dice.length === 0) return null;
  const set = (n: number) => setCount(Math.max(1, Math.min(MAX, n)));
  const focusDie = (i: number) => {
    const next = (i + dice.length) % dice.length;
    setAt(next);
    ref.current?.querySelectorAll<HTMLElement>('.pad__die')[next]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight') focusDie(at + 1);
    else if (e.key === 'ArrowLeft') focusDie(at - 1);
    else if (e.key === 'ArrowUp') set(count + 1);
    else if (e.key === 'ArrowDown') set(count - 1);
    else if (/^[1-9]$/.test(e.key)) set(Number(e.key));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <section className="pad" aria-label="Quick dice" ref={ref} onKeyDown={onKey}>
      <header className="pad__head">
        <span className="pad__lab">
          Dice <Key>P</Key>
        </span>
        <span className="pad__count" role="group" aria-label={`How many dice: ${count}`}>
          <button type="button" className="pad__step" aria-label="One die fewer" disabled={count <= 1} onClick={() => set(count - 1)}>
            −
          </button>
          <b aria-hidden="true">{count}</b>
          <button type="button" className="pad__step" aria-label="One die more" disabled={count >= MAX} onClick={() => set(count + 1)}>
            +
          </button>
        </span>
      </header>
      <div className="pad__dice">
        {dice.map((sides, i) => (
          <button
            key={sides}
            type="button"
            className="pad__die"
            data-sides={sides}
            data-pad-die
            tabIndex={i === at ? 0 : -1}
            aria-label={`Roll ${count}d${sides}`}
            onFocus={() => setAt(i)}
            onClick={(e) => {
              setRollOriginFromEl(e.currentTarget, `d${sides}`);
              act.rollDice(sides, count);
              setCount(1);
            }}
          >
            <i aria-hidden="true" />
            <b>
              {count > 1 ? count : ''}d{sides}
            </b>
          </button>
        ))}
      </div>
    </section>
  );
}
