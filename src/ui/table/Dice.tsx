/**
 * Dice as print objects on the stage: flat inked plates cut in the outline of the die, no tray and
 * no 3D. A die shows two passing faces and lands on what was rolled with a jolt; the die that is
 * kept stands on a second plate out of register, a die that is dropped goes to a dot screen.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { reducedMotion } from '../fx';
import { sfx } from '../seams/sound';

interface DieProps {
  value: number;
  sides: number;
  /** Milliseconds until it lands. */
  delay: number;
  /** Printed as it stands, with no landing (a result put back by undo or a reload). */
  still: boolean;
  /** 'kept': the die the roll uses. 'dropped': rolled and not used. Undefined: every die counts (damage). */
  state?: 'kept' | 'dropped';
  /** A die that was added to the roll after it was made (Lucky). */
  boost?: string | undefined;
  /** A natural 20 or a natural 1 on a roll where that decides something. */
  natural?: 'high' | 'low' | undefined;
  size?: 'lg' | 'md' | 'sm';
}

export function StageDie({ value, sides, delay, still, state, boost, natural, size = 'lg' }: DieProps) {
  const quiet = still || reducedMotion();
  const [shown, setShown] = useState<number | null>(quiet ? value : null);
  const [set, setSet] = useState(quiet);
  // a die is thrown once, when it comes onto the stage: a reroll beside it (Lucky) or a new start
  // time for the event never throws it again. `still` turning true lands it at once (a skip).
  const landed = useRef(quiet);
  useEffect(() => {
    if (quiet || landed.current) {
      landed.current = true;
      setShown(value);
      setSet(true);
      return;
    }
    const other = () => {
      let v = value;
      while (v === value && sides > 1) v = 1 + Math.floor(Math.random() * sides);
      return v;
    };
    setSet(false);
    const timers: number[] = [];
    // two passing faces before it lands, held like frames
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 130)));
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 65)));
    timers.push(
      window.setTimeout(() => {
        landed.current = true;
        setShown(value);
        setSet(true);
        sfx('flap', 0, 0.5);
      }, delay),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, quiet]);
  return (
    <span className="sdie" data-sides={sides} data-size={size} data-set={set} data-state={state} data-boost={boost ? 'true' : undefined} data-natural={set ? natural : undefined} data-still={quiet || undefined} style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}>
      <i className="sdie__under" aria-hidden="true" />
      <b className="sdie__face">{shown ?? ''}</b>
      {boost && <small className="sdie__tag">{boost}</small>}
    </span>
  );
}

/** A number or a few words that join the sum, one beat after the last, with BG3-style ascending chime. */
export function Joins({ children, delay, still, tone, step }: { children: React.ReactNode; delay: number; still: boolean; tone?: 'flat' | 'add' | 'sum'; step?: number }) {
  const quiet = still || reducedMotion();
  useEffect(() => {
    if (quiet) return;
    if (tone === 'sum') sfx('thud', delay, 0.55);
    else sfx('mod-tick', delay, 0.55, step ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, quiet, tone, step]);
  return (
    <span className="join" data-tone={tone ?? 'flat'} data-still={quiet || undefined} style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}>
      {children}
    </span>
  );
}
