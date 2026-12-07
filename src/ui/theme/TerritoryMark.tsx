/**
 * The mark of each colour territory: a territory never rests on its ink alone. One flat glyph per
 * meaning, printed in the current text colour (a cross, a spark, a shield, a blade, a chevron),
 * so a plate still says what it is for in greyscale and for colour-blind eyes.
 */
import type { CSSProperties } from 'react';
import type { Territory } from './territory';

const GLYPH: Record<Territory, string> = {
  // a broad cross: hit points regained
  heal: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z',
  // a four-point spark: arcane and planar magic
  arcane: 'M12 0.5 14.7 9.3 23.5 12 14.7 14.7 12 23.5 9.3 14.7 0.5 12 9.3 9.3z',
  // a heater shield: defence
  defence: 'M3 2h18v9.5c0 6-4.4 9.2-9 11.5-4.6-2.3-9-5.5-9-11.5z',
  // a blade on the system angle: offence
  offence: 'M22 1.5 23 8 11.5 19.5 13.5 21.5 11.5 23.5 8.2 20.2 4.5 23.5 0.5 19.5 3.8 15.8 0.5 12.5 2.5 10.5 4.5 12.5 16 1z',
  // a double chevron: tempo, your move
  tempo: 'M1.5 3h6l7 9-7 9h-6l7-9zM11 3h6l7 9-7 9h-6l7-9z',
};

interface Props {
  territory: Territory | null | undefined;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

/** Draws nothing for a thing with no territory. */
export function TerritoryMark({ territory, size = 14, className, style }: Props) {
  if (!territory) return null;
  return (
    <svg className={className ? `tmark ${className}` : 'tmark'} data-tmark={territory} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>
      <path d={GLYPH[territory]} fill="currentColor" />
    </svg>
  );
}
