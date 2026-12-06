import clsx from 'clsx';

interface Props {
  name: string;
  max: number;
  value: number;
  onChange(value: number): void;
}

/** A pool of uses. Click a filled pip to spend down to it, an empty one to restore up to it. */
export function Pips({ name, max, value, onChange }: Props) {
  return (
    <span className="pips" role="group" aria-label={`${name}: ${value} of ${max} left`}>
      {Array.from({ length: max }, (_, i) => {
        const spent = i >= value;
        return (
          <button
            key={i}
            type="button"
            className="pip"
            data-spent={spent}
            aria-label={spent ? `Restore ${name} ${i + 1}` : `Spend ${name} ${i + 1}`}
            onClick={() => onChange(spent ? i + 1 : i)}
          />
        );
      })}
    </span>
  );
}

interface LetteredProps {
  name: string;
  pips: { label: string; title: string }[];
  stored: boolean[];
  onToggle(index: number, stored: boolean): void;
}

/** Pips that each stand for one named thing, e.g. the spells held in the Ring of Spell Storing. */
export function LetteredPips({ name, pips, stored, onToggle }: LetteredProps) {
  return (
    <span className="pips" role="group" aria-label={name}>
      {pips.map((p, i) => {
        const has = stored[i] ?? false;
        return (
          <button
            key={i}
            type="button"
            className={clsx('pip', 'pip--lettered')}
            data-spent={!has}
            title={`${p.title}${has ? '' : ': cast'}`}
            aria-label={`${p.title}: ${has ? 'stored' : 'cast'}`}
            onClick={() => onToggle(i, !has)}
          >
            {p.label}
          </button>
        );
      })}
    </span>
  );
}
