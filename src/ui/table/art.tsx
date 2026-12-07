/**
 * The table's own glyphs, for things the marks library has no tag for: what a thing is as an
 * object (a flask, a ring, a cloak, a boot) and a few effects (healing, a teleport, a use held in
 * reserve). Drawn on the marks library's 48 grid with its own path helpers, in two plates, so they
 * print beside the marks as one family. Chosen by what a record is in 5e (item kind, body slot,
 * effect tag), never by a character's names.
 */
import type { CSSProperties } from 'react';
import { ARC, ARROW, B, C, CROSS, N, P, R, RC, S, type Glyph } from '../marks/glyphs';
import { Mark } from '../seams/marks';

const GLYPHS = {
  /** hit points regained */
  heal: { key: [CROSS(24, 24, 44, 15)], spot: [CROSS(24, 24, 44, 15)] },
  /** a potion */
  flask: {
    key: [R(16.5, 1.5, 15, 5), P(19.5, 6.5, 28.5, 6.5, 28.5, 17, 43, 39.5, 39.5, 46.5, 8.5, 46.5, 5, 39.5, 19.5, 17) + P(12.2, 31.5, 35.8, 31.5, 38.7, 37.5, 36.8, 42, 11.2, 42, 9.3, 37.5)],
    spot: [P(12.2, 31.5, 35.8, 31.5, 38.7, 37.5, 36.8, 42, 11.2, 42, 9.3, 37.5)],
  },
  /** a step through space: a broken ring and the way out of it */
  teleport: { key: [ARC(21, 27, 11.5, 19.5, 60, 330), ARROW(33.5, 14.5, 26, 13, 20, 7.5, -45)], spot: [ARROW(33.5, 14.5, 26, 13, 20, 7.5, -45)] },
  /** tempo: go again, go faster */
  tempo: { key: [P(2, 4, 15, 4, 28, 24, 15, 44, 2, 44, 15, 24), P(20, 4, 33, 4, 46, 24, 33, 44, 20, 44, 33, 24)], spot: [P(20, 4, 33, 4, 46, 24, 33, 44, 20, 44, 33, 24)] },
  /** a use held in reserve: a boon, a feat */
  star: { key: [S(24, 25, 23.5, 10, 5)], spot: [N(24, 25, 8, 5)] },
  /** luck, a reroll: a die turned over */
  luck: { key: [RC(3, 3, 42, 42, 8) + C(14, 14, 4.2) + C(34, 34, 4.2) + C(24, 24, 4.2) + C(34, 14, 4.2) + C(14, 34, 4.2)], spot: [C(24, 24, 4.2)] },
  /** a gem, a stone, a wondrous thing in a pocket */
  gem: { key: [P(13, 4, 35, 4, 46, 17, 24, 45, 2, 17) + P(16.5, 10, 31.5, 10, 37.5, 17.5, 24, 35, 10.5, 17.5)], spot: [P(16.5, 10, 31.5, 10, 37.5, 17.5, 24, 35, 10.5, 17.5)] },
  /** a ring */
  ring: { key: [C(24, 29.5, 16.5) + C(24, 29.5, 10), P(24, 0.5, 33, 9.5, 24, 18.5, 15, 9.5)], spot: [P(24, 0.5, 33, 9.5, 24, 18.5, 15, 9.5)] },
  /** body armor */
  cuirass: { key: [P(7, 3, 17.5, 3, 24, 10, 30.5, 3, 41, 3, 46, 15.5, 39, 21.5, 39, 45, 9, 45, 9, 21.5, 2, 15.5) + R(13, 31, 22, 4.5)], spot: [R(13, 31, 22, 4.5)] },
  /** a cloak */
  cloak: { key: [P(24, 2, 35, 6.5, 46, 44, 31.5, 39, 24, 46.5, 16.5, 39, 2, 44, 13, 6.5) + C(24, 11, 4.4)], spot: [C(24, 11, 4.4)] },
  /** something on a chain */
  amulet: { key: [P(4, 1.5, 9.5, 1.5, 24, 23, 38.5, 1.5, 44, 1.5, 27, 27, 21, 27), N(24, 34, 12.5, 6) + N(24, 34, 5.5, 6)], spot: [N(24, 34, 5.5, 6)] },
  /** footwear */
  boot: { key: [P(12, 2, 29, 2, 29, 23, 45, 32.5, 45, 40, 9, 40, 9, 29, 12, 24), R(9, 42, 36, 4.5)], spot: [R(9, 42, 36, 4.5)] },
  /** a bag, a container */
  bag: { key: [P(15.5, 1.5, 32.5, 1.5, 30, 9.5, 41, 20, 43.5, 45.5, 4.5, 45.5, 7, 20, 18, 9.5) + R(17, 13.5, 14, 4)], spot: [R(17, 13.5, 14, 4)] },
  /** a mark on the skin that holds a spell */
  tattoo: { key: [S(24, 24, 23, 12.5, 8) + C(24, 24, 7.5), C(24, 24, 3.4)], spot: [C(24, 24, 3.4)] },
  /** a tool, a kit */
  tool: { key: [B(24, 24, 46, 8.5, 45), B(24, 24, 46, 8.5, -45), C(24, 24, 7)], spot: [C(24, 24, 7)] },
  /** a scroll */
  scroll: { key: [RC(7.5, 2.5, 33, 43, 5) + R(14, 12.5, 20, 3.4) + R(14, 21, 20, 3.4) + R(14, 29.5, 13, 3.4)], spot: [R(7.5, 2.5, 33, 6)] },
  /** clothing */
  clothes: { key: [P(14, 2, 20, 2, 24, 7.5, 28, 2, 34, 2, 46.5, 12.5, 39.5, 21, 35, 17.5, 35, 46, 13, 46, 13, 17.5, 8.5, 21, 1.5, 12.5)], spot: [P(20, 2, 24, 7.5, 28, 2)] },
  /** a mount, a companion */
  mount: { key: [P(6, 44, 6, 22, 16, 12, 22, 2, 28, 10, 40, 12, 46, 24, 38, 30, 30, 24, 24, 30, 24, 44)], spot: [C(30, 15, 2.6)] },
  /** something he owns that has no shape of its own here */
  item: { key: [RC(4, 9, 40, 34, 6) + R(4, 20, 40, 4.5), P(15, 9, 19, 3, 29, 3, 33, 9)], spot: [R(4, 20, 40, 4.5)] },
  /** an empty hand, an empty place */
  empty: { key: [ARC(24, 24, 16, 21, 15, 75), ARC(24, 24, 16, 21, 105, 165), ARC(24, 24, 16, 21, 195, 255), ARC(24, 24, 16, 21, 285, 345)] },
} satisfies Record<string, Glyph>;

export type GlyphName = keyof typeof GLYPHS;
export const GLYPH_NAMES = Object.keys(GLYPHS) as GlyphName[];

/** What a card or a thing is drawn with: one of the marks library's marks, one of the glyphs above, or letters. */
export interface ArtSpec {
  mark?: { group: string; id?: string | undefined };
  glyph?: GlyphName;
  /** A second damage type, printed small beside the first. */
  second?: string;
  text?: string;
}

interface ArtProps {
  art: ArtSpec;
  size: number;
  /** 'spot': two plates out of register. 'key': one plate in the current colour. */
  tone?: 'key' | 'spot';
  className?: string;
  style?: CSSProperties;
}

/** Draws an ArtSpec at `size` px. Inks come from the current colour and --mark-spot. */
export function Art({ art, size, tone = 'spot', className, style }: ArtProps) {
  if (art.text) {
    return (
      <span className={className ? `art art--text ${className}` : 'art art--text'} style={{ fontSize: Math.round(size * 0.62), ...style }} aria-hidden="true">
        {art.text}
      </span>
    );
  }
  if (art.glyph) {
    const g: Glyph = GLYPHS[art.glyph];
    const u = Math.max(1.5, (1.25 * 48) / Math.max(8, size));
    return (
      <svg className={className ? `art mark ${className}` : 'art mark'} data-glyph={art.glyph} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false" style={{ flex: 'none', overflow: 'visible', ...style }}>
        {tone === 'spot' && (
          <g transform={`translate(${u} ${u})`} style={{ fill: 'var(--mark-spot, currentColor)' }}>
            {(g.spot ?? g.key).map((d, i) => (
              <path key={i} d={d} fillRule="evenodd" />
            ))}
          </g>
        )}
        <g style={{ fill: 'var(--mark-key, currentColor)' }}>
          {g.key.map((d, i) => (
            <path key={i} d={d} fillRule="evenodd" />
          ))}
        </g>
      </svg>
    );
  }
  const m = art.mark ?? { group: 'action', id: 'action' };
  return <Mark group={m.group as never} id={m.id} size={size} tone={tone} {...(className ? { className: `art ${className}` } : { className: 'art' })} {...(style ? { style } : {})} />;
}

/** The glyph of an item, from its kind and where it is worn. */
export function itemArt(kind: string, slot?: string): ArtSpec {
  const s = (slot ?? '').toLowerCase();
  switch (kind) {
    case 'weapon':
      return { mark: { group: 'delivery', id: 'melee' } };
    case 'ranged weapon':
    case 'ammunition':
      return { mark: { group: 'delivery', id: 'ranged' } };
    case 'shield':
      return { mark: { group: 'school', id: 'abjuration' } };
    case 'armor':
      return { glyph: 'cuirass' };
    case 'ring':
      return { glyph: 'ring' };
    case 'potion':
      return { glyph: 'flask' };
    case 'scroll':
      return { glyph: 'scroll' };
    case 'tattoo':
      return { glyph: 'tattoo' };
    case 'tool':
      return { glyph: 'tool' };
    case 'container':
      return { glyph: 'bag' };
    case 'clothing':
      return { glyph: 'clothes' };
    case 'mount':
      return { glyph: 'mount' };
    default:
      if (/shoulder|cloak|back/.test(s)) return { glyph: 'cloak' };
      if (/neck/.test(s)) return { glyph: 'amulet' };
      if (/feet|foot/.test(s)) return { glyph: 'boot' };
      if (/finger/.test(s)) return { glyph: 'ring' };
      if (/pocket/.test(s)) return { glyph: 'gem' };
      return { glyph: kind === 'wondrous item' ? 'gem' : 'item' };
  }
}
