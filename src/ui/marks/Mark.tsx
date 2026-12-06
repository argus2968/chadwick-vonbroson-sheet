import type { CSSProperties } from 'react';
import { TILE } from './glyphs';
import { INK, inkOf, type Ink } from './inks';
import { markFor } from './markFor';
import type { MarkKind } from './tags';

export type MarkTone = 'key' | 'spot' | 'knockout';

export interface MarkProps {
  /** Tag family: 'damage', 'school', 'condition', ... */
  kind?: MarkKind | (string & {});
  /** The 5e tag: 'thunder', 'evocation', 'prone', ... */
  tag?: string | null;
  /** Pixels. The mark is square. */
  size?: number;
  /**
   * key: one plate in the current text colour.
   * spot: two plates, the key over the tag's own spot ink, out of register.
   * knockout: the mark cut out of a solid tile of the key ink.
   */
  tone?: MarkTone;
  /** Key plate ink. Default: the current text colour. 'tag' uses the tag's signature ink. */
  ink?: Ink | 'tag';
  /** Spot plate ink. Default: the tag's own (markFor(kind, tag).ink.spot). */
  spot?: Ink;
  /** What shows through a knockout. Default: the stock (--paper). */
  stock?: Ink;
  /** How far the spot plate sits out of register, in grid units (the grid is 48 wide), as [dx, dy]. */
  register?: readonly [number, number];
  className?: string;
  style?: CSSProperties;
  /** Gives the mark a name for assistive tech; without it the mark is decorative. */
  title?: string;
  /** Same as kind / tag (older call sites). */
  group?: string;
  id?: string | null;
}

/**
 * One screenprinted mark for a universal 5e tag.
 *   <Mark kind="damage" tag="thunder" size={40} tone="spot" />
 * Inks can also come from CSS on any ancestor: --mark-key, --mark-spot, --mark-stock.
 */
export function Mark({ kind, tag, group, id, size = 24, tone = 'key', ink, spot, stock, register, className, style, title }: MarkProps) {
  const info = markFor(kind ?? group ?? 'action', tag ?? id);
  const g = info.glyph;
  const key = `var(--mark-key, ${ink ? (ink === 'tag' ? info.ink.key : inkOf(ink)) : 'currentColor'})`;
  const spotInk = `var(--mark-spot, ${spot ? inkOf(spot) : info.ink.spot})`;
  const stockInk = `var(--mark-stock, ${stock ? inkOf(stock) : `var(--fx-stock, ${INK.paper})`})`;
  // small marks need a bigger shift for the second plate to read at all
  const u = Math.max(1.5, (1.25 * 48) / Math.max(8, size));
  const [dx, dy] = register ?? [u, u];
  const isStamp = info.kind === 'condition' && info.known;
  return (
    <svg
      className={className ? `mark ${className}` : 'mark'}
      data-mark={`${info.kind}:${info.tag}`}
      data-tone={tone}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={{ flex: 'none', overflow: 'visible', ...style }}
    >
      {tone === 'spot' && (
        <g transform={`translate(${dx} ${dy})`} style={{ fill: spotInk }}>
          {(g.spot ?? g.key).map((d, i) => (
            <path key={i} d={d} fillRule="evenodd" />
          ))}
        </g>
      )}
      {tone === 'knockout' && !isStamp ? (
        <>
          <path d={TILE} style={{ fill: key }} />
          <g transform="translate(24 24) scale(0.74) translate(-24 -24)" style={{ fill: stockInk }}>
            {g.key.map((d, i) => (
              <path key={i} d={d} fillRule="evenodd" />
            ))}
          </g>
        </>
      ) : (
        <g style={{ fill: key }}>
          {g.key.map((d, i) => (
            <path key={i} d={d} fillRule="evenodd" />
          ))}
        </g>
      )}
    </svg>
  );
}

/** The dice a d20 roll will use: one die, or two or three and which way they keep. */
export function PoolMark({ pool, mode, ...rest }: { pool: number; mode: 'normal' | 'adv' | 'dis' } & Omit<MarkProps, 'kind' | 'tag' | 'group' | 'id'>) {
  const tag = mode === 'adv' ? (pool >= 3 ? 'elven-accuracy' : 'advantage') : mode === 'dis' ? 'disadvantage' : 'd20';
  return <Mark kind="pool" tag={tag} {...rest} />;
}
