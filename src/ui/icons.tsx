import type { ReactNode, SVGProps } from 'react';
import type { Cost, ItemKind } from './view/types';

/**
 * One drawn icon set: 16 x 16 grid, 1.4 stroke, square caps and mitred joins, no fills except
 * the solid marks. Item kinds each have one mark; a few items have their own.
 */
const P: Record<string, ReactNode> = {
  sword: <path d="M13.5 2.5 5.4 10.6M3.6 8.8l3.6 3.6M4.6 11.4l-2.1 2.1M13.5 2.5l-2.6.4M13.5 2.5l-.4 2.6" />,
  shield: <path d="M3 2.5h10v5c0 3.3-2.4 5.4-5 6.5-2.6-1.1-5-3.2-5-6.5Z" />,
  bow: <path d="M4 2c6 2 6 10 0 12M4 2v12M2 8h11M11 6l2 2-2 2" />,
  dagger: <path d="M8 1.5 9.5 9h-3ZM5 9h6M8 9v4.5" />,
  armor: <path d="M4.5 2.5 6.5 3.5h3l2-1L13 5l-1.5 1.5v7h-7v-7L3 5ZM8 3.5v10" />,
  cloak: <path d="M5.5 2.5h5l2.5 11H3ZM6.5 2.5Q8 5 9.5 2.5" />,
  ring: (
    <>
      <circle cx="8" cy="9.8" r="3.9" />
      <path d="M8 2.2 9.6 4 8 5.8 6.4 4Z" />
    </>
  ),
  gem: <path d="M5 3h6l2.5 3.5L8 13.5 2.5 6.5ZM2.5 6.5h11M6.2 6.5 8 13.5l1.8-7" />,
  boot: <path d="M5 2h4v6.5l4 2V13H5ZM5 10.5h8" />,
  amulet: (
    <>
      <path d="M4 2q4 7 8 0" />
      <circle cx="8" cy="10.6" r="2.6" />
    </>
  ),
  mask: (
    <>
      <path d="M2.5 5h11v3c0 2.5-2 3.5-3.5 3.5-1 0-1.5-1-2-1s-1 1-2 1c-1.5 0-3.5-1-3.5-3.5Z" />
      <path d="M5 7.2h1.8M9.2 7.2H11" />
    </>
  ),
  clothing: <path d="M5.5 2.5 8 4l2.5-1.5L14 5l-1.5 2.5-1.5-.7v6.7H5V6.8l-1.5.7L2 5Z" />,
  pouch: <path d="M5 5.5h6l1.5 7.5h-9ZM5.5 3h5M6 5.5 7 3M10 5.5 9 3" />,
  tool: <path d="M2.5 13.5 9 7M9 7l3-3 1.5 1.5M4.5 9.5l2 2" />,
  bag: <path d="M4 6h8l1.5 7.5h-11ZM5.5 6c0-3.5 5-3.5 5 0" />,
  potion: <path d="M6.5 2h3M7 2v3.5L3.6 11.8q-.6 1.7 1 1.7h6.8q1.6 0 1-1.7L9 5.5V2M5 10h6" />,
  scroll: <path d="M4 3.5h8.5V11M4 3.5v9h7M11 12.5q1.5 0 1.5-1.5M6 6h4.5M6 8.5h4.5" />,
  ammunition: <path d="M3 13 12 4M9 4h3v3M3 13v-2.5M3 13h2.5" />,
  kit: <path d="M2.5 5.5h11V13h-11ZM6 5.5v-2h4v2M2.5 9h11" />,
  gear: (
    <>
      <circle cx="8" cy="8" r="5.2" />
      <circle cx="8" cy="8" r="2.2" />
    </>
  ),
  coin: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5.2v5.6M6.2 6.6h2.9M6.2 9.4h3.6" />
    </>
  ),
  mount: <path d="M4 13.5V9l2-4-.5-2.5L8 4l3 .5 2.5 3.5L12 9.5 9.500 8l-1 2v3.5" />,
  tattoo: (
    <>
      <path d="M8 2l6 6-6 6-6-6Z" />
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  wing: <path d="M2 10.2C5 3.2 10 2.6 14 3c-1 2-2.5 3-4 3.3 1 .3 2 .4 2.8.3C11.5 9 8.5 10.6 2 10.200Z" />,
  walk: <path d="M8 3 5 9.5V13M8 3l3 6.5V13M3.5 13h9" />,
  d20: <path d="M8 1.5 13.6 4.75v6.5L8 14.5l-5.6-3.25v-6.500ZM8 4.6l3.5 5.9h-7ZM8 1.5v3.1M2.4 11.25l2.1-.75M13.6 11.25l-2.1-.75" />,
  pin: <path d="M9.5 2 14 6.5M11.8 4.2 8.5 7.5l-4-.5 4.5 4.5-.5-4M6.7 9.3l-4.2 4.2" />,
  close: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />,
  'chevron-down': <path d="M3.5 6 8 10.5 12.5 6" />,
  'chevron-right': <path d="M6 3.5 10.5 8 6 12.5" />,
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2l3.300 3.3" />
    </>
  ),
  sun: (
    <>
      <circle cx="8" cy="8" r="2.800" />
      <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.400 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.600l1.400-1.4M11.2 4.8l1.4-1.4" />
    </>
  ),
  moon: <path d="M12.8 9.6A5.5 5.5 0 1 1 6.4 3.2a4.4 4.4 0 0 0 6.4 6.400Z" />,
  copy: <path d="M5.5 5.5h8v8h-8ZM2.5 10.500v-8h8" />,
  attune: <path d="M5.5 4.5 9 8l-3.5 3.5L2 8ZM10.5 4.5 14 8l-3.5 3.5L7 8Z" />,
  place: (
    <>
      <path d="M8 14c-3-4-4.5-6-4.500-8a4.5 4.5 0 0 1 9 0c0 2-1.5 4-4.5 8Z" />
      <circle cx="8" cy="6" r="1.5" />
    </>
  ),
  cover: <path d="M2.5 13V7H6V4h4v3h3.5v6Z" />,
  spark: <path d="M8 2.5 9.3 6.7 13.5 8 9.3 9.3 8 13.500 6.700 9.3 2.5 8 6.7 6.700Z" />,
  check: <path d="M3 8.500 6.5 12 13 4.5" />,
  move: <path d="M2.5 8h11M10 4.5 13.5 8 10 11.500" />,
  edit: <path d="M3 13l.6-3L10.8 2.8l2.4 2.4L6 12.400ZM9.2 4.400l2.4 2.4" />,
  image: (
    <>
      <path d="M2.5 3.500h11v9h-11Z" />
      <path d="M2.5 10.500 6 7l3 3 1.800-1.800 2.700 2.700" />
      <circle cx="10.6" cy="6" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  book: <path d="M2.5 3h4.500q1 0 1 1v9q0-1-1-1H2.500ZM13.500 3H9q-1 0-1 1v9q0-1 1-1h4.500Z" />,
  panel: <path d="M2.500 3h11v10h-11ZM9.500 3v10" />,
  turn: <path d="M3 8a5 5 0 0 1 9.300-2.500M13 8a5 5 0 0 1-9.300 2.500M12.500 2.500v3h-3M3.500 13.500v-3h3" />,
  flag: <path d="M4 14V2.500h8.500l-2 3 2 3H4" />,
  bolt: <path d="M9 1.5L3.5 9h4.2L6.8 14.5 12.5 7H8.3Z" />,
};

export type IconName = keyof typeof P & string;

export function Icon({ name, size = 16, ...rest }: { name: string; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {P[name] ?? null}
    </svg>
  );
}

/**
 * What a thing costs to do, as a flat geometric mark: a circle is an action, a triangle a bonus
 * action, a diamond a reaction, a half disc Sneak Attack. Solid = available, outline = spent.
 */
export type ShapeKind = Cost | 'sneak';

const SHAPES: Record<ShapeKind, string> = {
  action: 'M8 2.2a5.8 5.8 0 1 0 0 11.6a5.8 5.8 0 1 0 0-11.600Z',
  bonus: 'M8 2 14.600 13.400H1.400Z',
  reaction: 'M8 1.200 14.800 8 8 14.800 1.200 8Z',
  sneak: 'M1.800 11.600a6.200 6.200 0 0 1 12.400 0Z',
  free: 'M8 4.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 1 0 0-7Z',
};

export function Shape({ kind, spent, size = 16, ...rest }: { kind: ShapeKind; spent?: boolean; size?: number } & Omit<SVGProps<SVGSVGElement>, 'kind'>) {
  const hollow = spent || kind === 'free';
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" {...rest}>
      <path d={SHAPES[kind]} fill={hollow ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth={hollow ? 1.5 : 0} strokeLinejoin="miter" />
    </svg>
  );
}

export const KIND_ICON: Record<ItemKind, string> = {
  weapon: 'sword',
  'ranged weapon': 'bow',
  ammunition: 'ammunition',
  armor: 'armor',
  shield: 'shield',
  'wondrous item': 'gem',
  ring: 'ring',
  clothing: 'clothing',
  potion: 'potion',
  scroll: 'scroll',
  tattoo: 'tattoo',
  tool: 'kit',
  gear: 'gear',
  container: 'bag',
  coin: 'coin',
  mount: 'mount',
};

/** Words in an item's name that pick a more specific mark than its kind's. */
const NAME_ICON: [RegExp, string][] = [
  [/\bcloak\b/i, 'cloak'],
  [/\bboots?\b/i, 'boot'],
  [/\bamulet\b/i, 'amulet'],
  [/\b(mask|masque)\b/i, 'mask'],
  [/\bpouch\b/i, 'pouch'],
  [/\bthieves/i, 'tool'],
  [/\bdagger\b/i, 'dagger'],
];

export function itemIcon(name: string, kind: ItemKind): string {
  return NAME_ICON.find(([re]) => re.test(name))?.[1] ?? KIND_ICON[kind];
}
