import clsx from 'clsx';
import type { ButtonHTMLAttributes } from 'react';
import { Icon } from '../icons';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  pressed?: boolean;
  tone?: 'brass' | 'cold' | 'ox';
  icon?: string;
}

/** A toggle. `pressed` undefined makes it a plain label chip. */
export function Chip({ pressed, tone = 'brass', icon, className, children, ...rest }: Props) {
  return (
    <button type="button" aria-pressed={pressed} className={clsx('chip', tone !== 'brass' && `chip--${tone}`, className)} {...rest}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </button>
  );
}
