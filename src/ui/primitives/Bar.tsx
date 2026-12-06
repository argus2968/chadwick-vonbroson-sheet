import clsx from 'clsx';
import { motion } from 'motion/react';

interface Props {
  value: number;
  max: number;
  tone?: 'ink' | 'brass' | 'ox' | 'temp';
  ticks?: boolean;
  /** Second, lighter fill drawn past `value`, e.g. temporary hit points. */
  extra?: number;
  label: string;
  className?: string;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function Bar({ value, max, tone = 'ink', ticks, extra = 0, label, className }: Props) {
  const frac = max > 0 ? clamp01(value / max) : 0;
  const extraFrac = max > 0 ? clamp01((value + extra) / max) : 0;
  return (
    <div className={clsx('bar', className)} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      {extra > 0 && <div className="bar__fill bar__fill--temp" style={{ width: `${extraFrac * 100}%` }} />}
      {/* the part just lost stays for a moment in oxblood, then drains */}
      <motion.div className="bar__ghost" initial={false} animate={{ width: `${frac * 100}%` }} transition={{ duration: 0.7, delay: 0.25, ease: [0.2, 0.8, 0.2, 1] }} />
      <motion.div
        className={clsx('bar__fill', tone !== 'ink' && `bar__fill--${tone}`)}
        initial={false}
        animate={{ width: `${frac * 100}%` }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      />
      {ticks && <div className="bar__ticks" />}
    </div>
  );
}
