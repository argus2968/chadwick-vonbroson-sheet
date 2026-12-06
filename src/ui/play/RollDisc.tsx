import clsx from 'clsx';
import { usePlay } from '../view/PlayContext';
import type { RollSpec } from '../view/types';
import { Pool, poolReason } from '../primitives/Dice';
import { useFlight } from '../primitives/Flight';
import { signed } from '../session/dice';

/** Rolls a d20 and sends a mark from the pressed control to the result slip. */
export function useRoll(): (spec: RollSpec, from: Element | null) => void {
  const { act } = usePlay();
  const launch = useFlight();
  return (spec, from) => {
    act.roll(spec);
    launch(from, signed(spec.bonus));
  };
}

/**
 * The control you press to roll a d20: a flat disc with the bonus on it and, under the bonus, the
 * dice it will roll. Mustard is a plain roll, green advantage, vermilion disadvantage. While a
 * change is being previewed it wears a ring in the ink it would take.
 */
export function RollDisc({ spec, label, size = 'md' }: { spec: RollSpec; label: string; size?: 'sm' | 'md' | 'lg' }) {
  const { outlook, preview } = usePlay();
  const roll = useRoll();
  const o = outlook(spec);
  const would = preview.outlook(spec);
  return (
    <button
      type="button"
      className={clsx('disc', size !== 'md' && `disc--${size}`)}
      data-mode={o.mode}
      data-would={would?.mode}
      aria-label={`${label}, ${signed(spec.bonus)}, ${o.pool}d20${o.mode === 'adv' ? ' keep highest' : o.mode === 'dis' ? ' keep lowest' : ''}`}
      title={poolReason(would ?? o)}
      onClick={(e) => roll(spec, e.currentTarget)}
    >
      <span className="disc__num">{signed(spec.bonus)}</span>
      <Pool outlook={would ?? o} />
    </button>
  );
}
