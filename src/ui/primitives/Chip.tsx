import clsx from 'clsx';
import type { ButtonHTMLAttributes } from 'react';
import { Icon } from '../icons';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  pressed?: boolean;
  tone?: 'ink' | 'buff' | 'danger' | 'magic';
  icon?: string;
}

/** A toggle: a printed field that inks in solid when on. */
export function Chip({ pressed, tone = 'ink', icon, className, children, ...rest }: Props) {
  return (
    <button type="button" aria-pressed={pressed} className={clsx('chip', tone !== 'ink' && `chip--${tone}`, className)} {...rest}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </button>
  );
}
