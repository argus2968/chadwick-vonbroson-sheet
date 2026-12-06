import clsx from 'clsx';
import type { CSSProperties, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  tone?: 'ink' | 'danger' | 'buff' | 'magic';
  /** Outline-only type: the mark for anything unseen (Hidden, Invisible). */
  knockout?: boolean;
  size?: 'sm' | 'md' | 'lg';
  title?: string;
  onClick?(): void;
  label?: string;
  className?: string;
}

/** A small stable tilt from the text, so the same stamp always sits the same way. */
function tilt(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 997;
  return ((h % 9) - 4) * 0.55;
}

/** An ink stamp: something that just happened and is now true. Lands with weight, slightly off square. */
export function Stamp({ children, tone = 'ink', knockout, size = 'md', title, onClick, label, className }: Props) {
  const style = { '--tilt': `${tilt(typeof children === 'string' ? children : (label ?? ''))}deg` } as CSSProperties;
  const cls = clsx('stamp', `stamp--${tone}`, size !== 'md' && `stamp--${size}`, knockout && 'stamp--knockout', className);
  if (onClick)
    return (
      <button type="button" className={cls} style={style} title={title} aria-label={label} onClick={onClick}>
        {children}
      </button>
    );
  return (
    <span className={cls} style={style} title={title}>
      {children}
    </span>
  );
}
