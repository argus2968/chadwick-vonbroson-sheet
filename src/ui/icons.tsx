import type { ReactNode, SVGProps } from 'react';
import type { Cost, ItemKind } from './view/types';

/**
 * One drawn icon set: 16 x 16 grid, 1.25 stroke, square caps and mitred joins.
 * Action costs are solid marks (● action, ▲ bonus action, ✦ reaction), as on the old sheet.
 */
const P: Record<string, ReactNode> = {
  action: <circle cx="8" cy="8" r="4.6" fill="currentColor" stroke="none" />,
  bonus: <path d="M8 2.8 13.4 12.6H2.6Z" fill="currentColor" stroke="none" />,
  reaction: <path d="M8 1.2 9.7 6.3 14.8 8 9.7 9.7 8 14.8 6.3 9.7 1.2 8 6.3 6.3Z" fill="currentColor" stroke="none" />,
  free: <circle cx="8" cy="8" r="4" />,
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
      <path d="M2.5 5h11v3c0 2.5-2 3.5-3.5 3.5-1 0-1.5-1-2-1s-1 1-2 1c-1.500 0-3.500-1-3.500-3.500Z" />
      <path d="M5 7.200h1.800M9.200 7.200H11" />
    </>
  ),
  clothing: <path d="M5.500 2.500 8 4l2.500-1.500L14 5l-1.500 2.500-1.500-.7v6.700H5V6.800l-1.500.7L2 5Z" />,
  pouch: <path d="M5 5.500h6l1.500 7.500h-9ZM5.500 3h5M6 5.500 7 3M10 5.500 9 3" />,
  tool: <path d="M2.500 13.500 9 7M9 7l3-3 1.500 1.500M4.500 9.500l2 2" />,
  bag: <path d="M4 6h8l1.500 7.500h-11ZM5.500 6c0-3.500 5-3.500 5 0" />,
  potion: <path d="M6.500 2h3M7 2v3.500L3.600 11.800q-.6 1.700 1 1.700h6.800q1.600 0 1-1.700L9 5.500V2M5 10h6" />,
  scroll: <path d="M4 3.500h8.500V11M4 3.500v9h7M11 12.500q1.500 0 1.500-1.500M6 6h4.500M6 8.500h4.500" />,
  ammunition: <path d="M3 13 12 4M9 4h3v3M3 13v-2.500M3 13h2.500" />,
  kit: <path d="M2.500 5.500h11V13h-11ZM6 5.500v-2h4v2M2.500 9h11" />,
  gear: (
    <>
      <circle cx="8" cy="8" r="5.200" />
      <circle cx="8" cy="8" r="2.200" />
    </>
  ),
  coin: (
    <>
      <circle cx="8" cy="8" r="5.500" />
      <circle cx="8" cy="8" r="2.600" />
    </>
  ),
  mount: <path d="M4 13.500V9l2-4-.5-2.500L8 4l3 .5 2.500 3.500L12 9.500 9.500 8l-1 2v3.500" />,
  tattoo: (
    <>
      <path d="M8 2l6 6-6 6-6-6Z" />
      <circle cx="8" cy="8" r="1.400" fill="currentColor" stroke="none" />
    </>
  ),
  wing: <path d="M2 10.200C5 3.200 10 2.600 14 3c-1 2-2.500 3-4 3.300 1 .3 2 .4 2.800.300C11.500 9 8.500 10.600 2 10.200Z" />,
  walk: <path d="M8 3 5 9.500V13M8 3l3 6.500V13M3.500 13h9" />,
  eye: (
    <>
      <path d="M1.500 8c2.500-4.500 10.500-4.500 13 0-2.500 4.500-10.500 4.500-13 0Z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  d20: <path d="M8 1.500 13.600 4.750v6.500L8 14.500l-5.600-3.250v-6.500ZM8 4.600l3.500 5.900h-7ZM8 1.500v3.100M2.400 11.250l2.100-.750M13.600 11.250l-2.100-.750" />,
  pin: <path d="M9.500 2 14 6.500M11.800 4.200 8.500 7.500l-4-.5 4.500 4.500-.5-4M6.700 9.300l-4.200 4.200" />,
  close: <path d="M3.500 3.500l9 9M12.500 3.500l-9 9" />,
  'chevron-down': <path d="M3.500 6 8 10.500 12.500 6" />,
  'chevron-right': <path d="M6 3.500 10.500 8 6 12.500" />,
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.200" />
      <path d="M10.200 10.200l3.300 3.300" />
    </>
  ),
  sun: (
    <>
      <circle cx="8" cy="8" r="2.800" />
      <path d="M8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M3.400 12.600l1.400-1.400M11.200 4.800l1.400-1.400" />
    </>
  ),
  moon: <path d="M12.800 9.600A5.500 5.500 0 1 1 6.400 3.200a4.400 4.400 0 0 0 6.400 6.400Z" />,
  copy: <path d="M5.500 5.500h8v8h-8ZM2.500 10.500v-8h8" />,
  attune: <path d="M5.500 4.500 9 8l-3.500 3.500L2 8ZM10.500 4.500 14 8l-3.500 3.500L7 8Z" />,
  target: (
    <>
      <circle cx="8" cy="8" r="5.500" />
      <circle cx="8" cy="8" r="1.800" />
    </>
  ),
  weight: (
    <>
      <path d="M5 5.500h6l2 7.500H3Z" />
      <circle cx="8" cy="3.800" r="1.500" />
    </>
  ),
  place: (
    <>
      <path d="M8 14c-3-4-4.500-6-4.500-8a4.500 4.500 0 0 1 9 0c0 2-1.500 4-4.500 8Z" />
      <circle cx="8" cy="6" r="1.500" />
    </>
  ),
  cover: <path d="M2.500 13V7H6V4h4v3h3.500v6Z" />,
  spark: <path d="M8 2.500 9.300 6.700 13.500 8 9.300 9.300 8 13.500 6.700 9.300 2.500 8 6.700 6.700Z" />,
  export: <path d="M8 2v8M5 5l3-3 3 3M3 10v3.500h10V10" />,
  rest: <path d="M2.500 12.500h11M4 12.500C4 9 6 8 8 4.500 10 8 12 9 12 12.500M8 12.500V10" />,
  check: <path d="M3 8.500 6.500 12 13 4.500" />,
  move: <path d="M2.500 8h11M10 4.500 13.500 8 10 11.500" />,
  edit: <path d="M3 13l.6-3L10.800 2.800l2.400 2.400L6 12.400ZM9.200 4.400l2.400 2.400" />,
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
      strokeWidth={1.25}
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

export const COST_ICON: Record<Cost, string> = { action: 'action', bonus: 'bonus', reaction: 'reaction', free: 'free' };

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

/** A few items read better with their own mark than with their kind's. */
export const ITEM_ICON: Record<string, string> = {
  cloak: 'cloak',
  boots: 'boot',
  amulet: 'amulet',
  masque: 'mask',
  pouch: 'pouch',
  'thieves-tools': 'tool',
  'dagger-silvered': 'dagger',
};

export function itemIcon(id: string, kind: ItemKind): string {
  return ITEM_ICON[id] ?? KIND_ICON[kind];
}
