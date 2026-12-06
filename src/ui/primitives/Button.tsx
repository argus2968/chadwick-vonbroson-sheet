import clsx from 'clsx';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from '../icons';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'line' | 'solid' | 'ghost';
  tone?: 'danger' | 'good';
  size?: 'sm' | 'md';
  icon?: string;
  count?: ReactNode;
  hotkey?: string;
}

export function Button({ variant = 'line', tone, size = 'md', icon, count, hotkey, className, children, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={clsx('btn', variant !== 'line' && `btn--${variant}`, tone && `btn--${tone}`, size === 'sm' && 'btn--sm', className)}
      {...rest}
    >
      {icon && <Icon name={icon} size={13} />}
      {children}
      {count !== undefined && <span className="btn__count">{count}</span>}
      {hotkey && <kbd>{hotkey}</kbd>}
    </button>
  );
}
