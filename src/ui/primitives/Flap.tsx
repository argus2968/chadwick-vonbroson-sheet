import { useEffect, useRef, useState, type CSSProperties } from 'react';
import clsx from 'clsx';

/**
 * A number set as split-flap cells, like a departure board: each character sits on a card with a
 * split through its middle and flips when it changes. Used for every number that changes in play.
 */
export function Flap({ value, className, label }: { value: string | number; className?: string; label?: string }) {
  const chars = String(value).split('');
  return (
    <span className={clsx('flap', className)} role="img" aria-label={label ?? String(value)}>
      {chars.map((c, i) => (
        <span key={`${chars.length - i}:${c}`} className="flap__cell" style={{ '--i': i } as CSSProperties} aria-hidden="true">
          {c}
        </span>
      ))}
    </span>
  );
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A Flap that steps through a few values on its way to a new one. */
export function FlapCounter({ value, className, label, format = String }: { value: number; className?: string; label?: string; format?(n: number): string }) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);
  useEffect(() => {
    const from = at.current;
    const delta = value - from;
    if (delta === 0) return;
    if (reduced()) {
      at.current = value;
      setShown(value);
      return;
    }
    const steps = Math.min(Math.abs(Math.round(delta)), 6);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      const v = i >= steps ? value : Math.round(from + (delta * i) / steps);
      at.current = v;
      setShown(v);
      if (i >= steps) window.clearInterval(id);
    }, 46);
    return () => window.clearInterval(id);
  }, [value]);
  return <Flap value={format(shown)} className={className} label={label ?? format(value)} />;
}
