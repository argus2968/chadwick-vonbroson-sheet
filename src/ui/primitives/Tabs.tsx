import { motion } from 'motion/react';

interface Props<T extends string> {
  label: string;
  tabs: { id: T; name: string; hotkey?: string }[];
  value: T;
  onChange(id: T): void;
}

export function Tabs<T extends string>({ label, tabs, value, onChange }: Props<T>) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} className="tab" onClick={() => onChange(t.id)}>
          {t.name}
          {t.hotkey && <kbd>{t.hotkey}</kbd>}
          {t.id === value && <motion.span layoutId={`tabline-${label}`} className="tab__line" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
        </button>
      ))}
    </div>
  );
}
