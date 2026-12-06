import clsx from 'clsx';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  max: number;
  value: number;
  /** A provisional value: drawn as a halftone band from `value` and an outline pointer. */
  ghost?: number | null;
  ghostTone?: 'ink' | 'danger' | 'buff';
  tone?: 'ink' | 'danger';
  /** Units between fine ticks, bold ticks and printed numerals. */
  minor: number;
  major: number;
  numbered?: number;
  /** Extra bands, e.g. temporary hit points. */
  children?: ReactNode;
}

const pct = (n: number, max: number) => `${Math.max(0, Math.min(100, (n / max) * 100))}%`;

/** An instrument scale: fine ticks, bold ticks, printed numerals and one bold pointer. */
export function Scale({ max, value, ghost, ghostTone = 'ink', tone = 'ink', minor, major, numbered, children, className, ...rest }: Props) {
  const marks = numbered ? Array.from({ length: Math.floor(max / numbered) + 1 }, (_, i) => i * numbered) : [];
  const lo = ghost == null ? value : Math.min(value, ghost);
  const hi = ghost == null ? value : Math.max(value, ghost);
  return (
    <div className={clsx('scale', className)} data-tone={tone} style={{ '--minor': max / minor, '--major': max / major } as CSSProperties} {...rest}>
      <div className="scale__track">
        <div className="scale__fill" style={{ width: pct(lo, max) }} />
        {ghost != null && ghost !== value && <div className="scale__ghost" data-tone={ghostTone} style={{ left: pct(lo, max), width: `calc(${pct(hi, max)} - ${pct(lo, max)})` }} />}
        {children}
      </div>
      <div className="scale__ticks" />
      {ghost != null && ghost !== value && <i className="scale__pointer scale__pointer--ghost" style={{ left: pct(ghost, max) }} />}
      <i className="scale__pointer" style={{ left: pct(value, max) }} />
      {marks.length > 0 && (
        <div className="scale__nums" aria-hidden="true">
          {marks.map((m) => (
            <span key={m} style={{ left: pct(m, max) }}>
              {m}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
