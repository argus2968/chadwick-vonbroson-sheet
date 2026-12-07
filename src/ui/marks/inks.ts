/**
 * Every mark and effect takes its inks from CSS custom properties, so the app's theme (the blocks
 * of src/styles/tokens.css, and any theme added there later) drives them:
 *
 *   --paper --ink --vermilion --cobalt --ochre      the app's tokens. The hex values below are
 *   --emerald --amethyst                            fallbacks for a page that defines none (a bare
 *                                                   test page); the app never prints them.
 *   --cyan --magenta --violet --green --yellow      optional extra spot inks for tag families
 *   --fx-key --fx-spot --fx-spot-2 --fx-stock       plates of an effect; set on any ancestor, or pass
 *                                                   the `inks` prop
 *   --mark-key --mark-spot --mark-stock             plates of a <Mark>
 *   --mark-<kind>-<tag>-key / -spot                 one tag's signature inks (e.g. --mark-damage-fire-key)
 *   --fx-<sequence>-key / -spot / -spot-2           one effect sequence's plates (e.g. --fx-heal-key)
 *
 * tokens.css sets the per-tag and per-sequence inks that belong to a colour territory (psychic and
 * force in amethyst, the healing sequence in emerald), so marks and effects follow the theme.
 *
 * An ink is named ('vermilion') or is any CSS colour ('var(--magenta)', 'currentColor').
 */
export const INK = {
  paper: 'var(--paper, #f4ecd8)',
  ink: 'var(--ink, #1f1d1b)',
  vermilion: 'var(--vermilion, var(--verm, #cf3a12))',
  cobalt: 'var(--cobalt, #1f47b8)',
  ochre: 'var(--ochre, #e9a91c)',
  /* the two inks with a territory of their own: healing, and arcane magic */
  emerald: 'var(--emerald, #137a58)',
  amethyst: 'var(--amethyst, #8f43ba)',
  /* spot inks a tag family may bring; the app can define any of them as a token */
  cyan: 'var(--cyan, #12a4d2)',
  magenta: 'var(--magenta, #d81f7b)',
  violet: 'var(--violet, #5b37b0)',
  green: 'var(--green, #4f9a2f)',
  yellow: 'var(--yellow, #f7d417)',
} as const;
export type InkName = keyof typeof INK;
export type Ink = InkName | (string & {});

/** A named ink or any CSS colour, as a CSS value. */
export const inkOf = (v: Ink): string => (Object.hasOwn(INK, v) ? INK[v as InkName] : v);

/** The plates of one effect. Anything left out falls back to the ancestor's --fx-* and then to the effect's own default. */
export interface Inks {
  key?: Ink;
  spot?: Ink;
  spot2?: Ink;
  stock?: Ink;
}

/** Inline custom properties for the plates that were passed. */
export function inkVars(inks: Inks | undefined): Record<string, string> {
  const o: Record<string, string> = {};
  if (inks?.key) o['--fx-key'] = inkOf(inks.key);
  if (inks?.spot) o['--fx-spot'] = inkOf(inks.spot);
  if (inks?.spot2) o['--fx-spot-2'] = inkOf(inks.spot2);
  if (inks?.stock) o['--fx-stock'] = inkOf(inks.stock);
  return o;
}

/** `var(--fx-key, <default>)` and friends: what an effect's shapes are filled with. */
export const plate = {
  key: (d: Ink = 'vermilion') => `var(--fx-key, ${inkOf(d)})`,
  spot: (d: Ink = 'ochre') => `var(--fx-spot, ${inkOf(d)})`,
  spot2: (d: Ink = 'cobalt') => `var(--fx-spot-2, ${inkOf(d)})`,
  stock: (d: Ink = 'paper') => `var(--fx-stock, ${inkOf(d)})`,
  /** The hard offset shadow under a shape: always the structural ink. */
  shadow: () => `var(--fx-shadow, ${INK.ink})`,
};
