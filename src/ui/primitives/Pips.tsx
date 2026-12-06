import clsx from 'clsx';

interface Props {
  name: string;
  max: number;
  value: number;
  tone?: 'ink' | 'magic';
  /** Index of the pip a previewed action would punch. */
  preview?: number | null;
  onChange(value: number): void;
}

/**
 * A pool of uses, printed as discs. Spending one punches it out: the hole shows what is under
 * the paper. Click a disc to spend down to it, a hole to restore up to it.
 */
export function Pips({ name, max, value, tone = 'ink', preview, onChange }: Props) {
  return (
    <span className="pips" data-tone={tone} role="group" aria-label={`${name}: ${value} of ${max} left`}>
      {Array.from({ length: max }, (_, i) => {
        const spent = i >= value;
        return (
          <button
            key={i}
            type="button"
            className="pip"
            data-spent={spent}
            data-preview={preview === i && !spent}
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
  tone?: 'ink' | 'magic';
  preview?: number | null;
  onToggle(index: number, stored: boolean): void;
}

/** Pips that each stand for one named thing, e.g. the spells held in a Ring of Spell Storing. */
export function LetteredPips({ name, pips, stored, tone = 'ink', preview, onToggle }: LetteredProps) {
  return (
    <span className="pips" data-tone={tone} role="group" aria-label={name}>
      {pips.map((p, i) => {
        const has = stored[i] ?? false;
        return (
          <button
            key={i}
            type="button"
            className={clsx('pip', 'pip--lettered')}
            data-spent={!has}
            data-preview={preview === i && has}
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
