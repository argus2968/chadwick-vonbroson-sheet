/**
 * Print ink tokens mapped to CSS custom properties with safe 6-digit hex fallbacks.
 */
export const INK = {
  paper: 'var(--paper, #f4ecd8)',
  ink: 'var(--ink, #1f1d1b)',
  vermilion: 'var(--vermilion, var(--verm, #cf3a12))',
  cobalt: 'var(--cobalt, #1f47b8)',
  ochre: 'var(--ochre, #e9a91c)',
  emerald: 'var(--emerald, #137a58)',
  amethyst: 'var(--amethyst, #8f43ba)',
  cyan: 'var(--cyan, #12a4d2)',
  magenta: 'var(--magenta, #d81f7b)',
  violet: 'var(--violet, #5b37b0)',
  green: 'var(--green, #4f9a2f)',
  yellow: 'var(--yellow, #f7d417)',
} as const;

export type InkName = keyof typeof INK;
export type Ink = InkName | (string & {});

export const inkOf = (v: Ink): string => (Object.hasOwn(INK, v) ? INK[v as InkName] : v);

export interface Inks {
  key?: Ink;
  spot?: Ink;
  spot2?: Ink;
  stock?: Ink;
}

export function inkVars(inks: Inks | undefined): Record<string, string> {
  const o: Record<string, string> = {};
  if (inks?.key) o['--fx-key'] = inkOf(inks.key);
  if (inks?.spot) o['--fx-spot'] = inkOf(inks.spot);
  if (inks?.spot2) o['--fx-spot-2'] = inkOf(inks.spot2);
  if (inks?.stock) o['--fx-stock'] = inkOf(inks.stock);
  return o;
}

export const plate = {
  key: (d: Ink = 'vermilion') => `var(--fx-key, ${inkOf(d)})`,
  spot: (d: Ink = 'ochre') => `var(--fx-spot, ${inkOf(d)})`,
  spot2: (d: Ink = 'cobalt') => `var(--fx-spot-2, ${inkOf(d)})`,
  stock: (d: Ink = 'paper') => `var(--fx-stock, ${inkOf(d)})`,
  shadow: () => `var(--fx-shadow, ${INK.ink})`,
};
