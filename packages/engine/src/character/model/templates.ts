/**
 * The known things Chadwick has, one record each, with their mechanical effects.
 * The seed (src/model/seed.ts) and the legacy-save migration (src/legacy/migrate.ts) both
 * build from these, so the two cannot drift apart.
 *
 * Texts marked "old sheet" are copied from legacy/index.html through legacy-catalog.json or
 * quoted from its lines; numbers follow the weight rules in docs/ARCHITECTURE.md.
 */
import raw from './catalog/legacy-catalog.json';
import { PHB_WEIGHT_LB, COIN_GP_VALUE, COINS_PER_LB } from './catalog/weights';
import type { AttackEntry, Feature, Item, Mount, Place, ResourcePool, Spell } from './types';

// --- helpers ----------------------------------------------------------------------------------

function legacyRow<T extends { id: string }>(rows: T[], id: string): T {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`legacy default row missing: ${id}`);
  return row;
}
const gear = (id: string) => legacyRow(raw.defaults.gear, id);
const cons = (id: string) => legacyRow(raw.defaults.consumables, id);
const feat = (id: string) => legacyRow(raw.defaults.feats, id);
const feature = (id: string) => legacyRow(raw.defaults.features, id);
const cantrip = (id: string) => legacyRow(raw.defaults.cantrips, id);
const spell1 = (id: string) => legacyRow(raw.defaults.spellsLv1, id);

export const BAG_ID = 'bag-of-holding';
export const RING_ID = 'ring-of-spell-storing';
export const STABLE_ID = 'waterdeep-stable';

const inBag = { container: BAG_ID } as const;

// --- places -----------------------------------------------------------------------------------

export const PLACES: Place[] = [{ id: STABLE_ID, name: 'Waterdeep stable', note: null }];

// --- items ------------------------------------------------------------------------------------

const BUNDLE_COMMONS = gear('g-comm');
const BUNDLE_POUCH = gear('g-pouch');

/** The 13 items on his person, in the old sheet's row order (bundled rows split in place). */
const WORN_ITEMS: Item[] = [
  {
    id: 'cloak-of-displacement',
    name: 'Cloak of Displacement',
    kind: 'wondrous',
    qty: 1,
    weight: gear('g-cloak').wt,
    weightSource: 'sheet',
    rarity: 'rare',
    attunement: { required: true, attuned: true },
    ck: 'cloak-displacement',
    note: gear('g-cloak').note,
    source: 'DMG p. 158',
    loc: { slot: 'cloak' },
    effects: [{ type: 'special', key: 'cloak-of-displacement' }],
    legacy: { from: 'gear:g-cloak' },
  },
  {
    id: RING_ID,
    name: 'Ring of Spell Storing',
    kind: 'ring',
    qty: 1,
    weight: gear('g-ring').wt,
    weightSource: 'sheet',
    rarity: 'rare',
    attunement: { required: true, attuned: true },
    ck: 'ring-spell-storing',
    note: gear('g-ring').note,
    source: 'DMG p. 192',
    loc: { slot: 'finger' },
    effects: [{ type: 'special', key: 'ring-of-spell-storing' }],
    storage: {
      capacityLevels: 5,
      stored: [
        { spell: 'shield', name: 'Shield', level: 1 },
        { spell: 'shield', name: 'Shield', level: 1 },
        { spell: 'shield', name: 'Shield', level: 1 },
        { spell: 'absorb-elements', name: 'Absorb Elements', level: 1 },
        { spell: 'bless', name: 'Bless', level: 1 },
      ],
      note: '[Waterdeep Upgrade Slot: Greater Invisibility (4th) + Shield (1st)]',
    },
    legacy: { from: 'gear:g-ring' },
  },
  {
    id: 'stone-of-good-luck',
    name: 'Stone of Good Luck',
    kind: 'wondrous',
    qty: 1,
    weight: gear('g-stone').wt,
    weightSource: 'sheet',
    rarity: 'uncommon',
    attunement: { required: true, attuned: true },
    ck: 'stone-good-luck',
    note: gear('g-stone').note,
    source: 'DMG p. 205',
    loc: { slot: 'pocket' },
    effects: [
      { type: 'check.bonus', value: 1 },
      { type: 'save.bonus', value: 1, deathSaves: true },
      { type: 'special', key: 'stone-of-good-luck' },
    ],
    legacy: { from: 'gear:g-stone' },
  },
  {
    id: 'serpent-scale-armor',
    name: 'Serpent Scale Armor',
    kind: 'armor',
    qty: 1,
    weight: gear('g-armor').wt,
    weightSource: 'sheet',
    rarity: 'uncommon',
    attunement: null,
    ck: 'serpent-scale',
    note: gear('g-armor').note,
    source: 'CM p. 98',
    loc: { slot: 'armor' },
    effects: [{ type: 'ac.base', base: gear('g-armor').acBase, dexCap: gear('g-armor').dexCap }],
    legacy: { from: 'gear:g-armor' },
  },
  {
    id: 'sentinel-shield',
    name: 'Sentinel Shield',
    kind: 'shield',
    qty: 1,
    weight: gear('g-shield').wt,
    weightSource: 'sheet',
    rarity: 'uncommon',
    attunement: null,
    ck: 'sentinel-shield',
    note: gear('g-shield').note,
    source: 'DMG p. 199',
    loc: { slot: 'off-hand' },
    effects: [
      { type: 'ac.bonus', value: gear('g-shield').acBonus, when: ['held'] },
      { type: 'advantage', on: ['initiative', 'skill:perception'], when: ['held'] },
      { type: 'special', key: 'sentinel-shield' },
    ],
    legacy: { from: 'gear:g-shield' },
  },
  {
    id: 'rapier-plus-1',
    name: '+1 Rapier',
    kind: 'weapon',
    qty: 1,
    weight: gear('g-rapier').wt,
    weightSource: 'sheet',
    rarity: 'uncommon',
    attunement: null,
    ck: 'rapier-plus-1',
    note: gear('g-rapier').note,
    source: 'DMG p. 213',
    loc: { slot: 'main-hand' },
    effects: [
      {
        type: 'attack',
        profile: {
          ability: 'finesse',
          magicBonus: 1,
          damage: [{ count: 1, sides: 8 }],
          damageType: 'piercing',
          range: { kind: 'melee', reach: 5 },
          properties: ['finesse'],
          silvered: false,
          ammunition: null,
        },
      },
    ],
    legacy: { from: 'gear:g-rapier' },
  },
  {
    id: 'shadow-step-boots',
    name: 'Shadow-Step Boots',
    kind: 'wondrous',
    qty: 1,
    weight: gear('g-boots').wt,
    weightSource: 'sheet',
    rarity: 'uncommon',
    attunement: null,
    ck: 'shadow-step-boots',
    note: gear('g-boots').note,
    source: 'DM ruling: sideways trade from Broom of Flying (DMG p. 156)',
    loc: { slot: 'feet' },
    effects: [
      { type: 'speed', mode: 'fly', value: 30, hover: true, when: ['load-within-capacity'] },
      { type: 'special', key: 'shadow-step-boots' },
    ],
    legacy: { from: 'gear:g-boots' },
  },
  {
    id: BAG_ID,
    name: 'Bag of Holding (Campaign)',
    kind: 'container',
    qty: 1,
    weight: gear('g-bag').wt,
    weightSource: 'sheet',
    rarity: 'uncommon',
    attunement: null,
    ck: 'bag-of-holding',
    note: gear('g-bag').note,
    source: 'DMG p. 153',
    loc: { carried: true },
    effects: [{ type: 'special', key: 'bag-of-holding' }],
    container: { capacityLb: 500, contentsCountTowardLoad: false, retrieveCost: 'action' },
    legacy: { from: 'gear:g-bag' },
  },
  {
    id: 'clockwork-amulet',
    name: 'Clockwork Amulet',
    kind: 'wondrous',
    qty: 1,
    weight: BUNDLE_COMMONS.wt / 3,
    weightSource: 'split',
    rarity: 'common',
    attunement: null,
    ck: 'clockwork-amulet',
    note: null,
    source: 'XGtE p. 137',
    loc: { slot: 'neck' },
    effects: [
      { type: 'resource', pool: 'clockwork-amulet' },
      { type: 'special', key: 'clockwork-amulet' },
    ],
    legacy: {
      from: 'gear:g-comm',
      rowName: BUNDLE_COMMONS.name,
      rowWeight: BUNDLE_COMMONS.wt,
      rowNote: BUNDLE_COMMONS.note,
    },
  },
  {
    id: 'masque-charm',
    name: 'Masque Charm',
    kind: 'wondrous',
    qty: 1,
    weight: BUNDLE_COMMONS.wt / 3,
    weightSource: 'split',
    rarity: 'common',
    attunement: null,
    ck: 'masque-charm',
    note: null,
    source: 'SCC p. 39',
    loc: { slot: 'worn' },
    effects: [
      { type: 'resource', pool: 'masque-charm' },
      { type: 'cast', spell: 'disguise-self', components: 'none', consumes: 'pool' },
      { type: 'special', key: 'masque-charm' },
    ],
    legacy: {
      from: 'gear:g-comm',
      rowName: BUNDLE_COMMONS.name,
      rowWeight: BUNDLE_COMMONS.wt,
      rowNote: BUNDLE_COMMONS.note,
    },
  },
  {
    id: 'shiftweave',
    name: 'Shiftweave',
    kind: 'clothing',
    qty: 1,
    weight: BUNDLE_COMMONS.wt / 3,
    weightSource: 'split',
    rarity: 'common',
    attunement: null,
    ck: 'shiftweave',
    note: null,
    source: 'ERLW p. 279',
    loc: { slot: 'worn' },
    effects: [{ type: 'special', key: 'shiftweave' }],
    legacy: {
      from: 'gear:g-comm',
      rowName: BUNDLE_COMMONS.name,
      rowWeight: BUNDLE_COMMONS.wt,
      rowNote: BUNDLE_COMMONS.note,
    },
  },
  {
    id: 'component-pouch',
    name: 'Component Pouch',
    kind: 'gear',
    qty: 1,
    weight: BUNDLE_POUCH.wt / 2,
    weightSource: 'split',
    rarity: 'mundane',
    attunement: null,
    ck: 'pouch-thieves',
    note: null,
    source: 'PHB p. 151',
    loc: { slot: 'belt' },
    effects: [],
    legacy: {
      from: 'gear:g-pouch',
      rowName: BUNDLE_POUCH.name,
      rowWeight: BUNDLE_POUCH.wt,
      rowNote: BUNDLE_POUCH.note,
    },
  },
  {
    id: 'thieves-tools',
    name: "Thieves' Tools",
    kind: 'tool',
    qty: 1,
    weight: BUNDLE_POUCH.wt / 2,
    weightSource: 'split',
    rarity: 'mundane',
    attunement: null,
    ck: 'pouch-thieves',
    note: null,
    source: 'PHB p. 154',
    loc: { slot: 'belt' },
    effects: [],
    legacy: {
      from: 'gear:g-pouch',
      rowName: BUNDLE_POUCH.name,
      rowWeight: BUNDLE_POUCH.wt,
      rowNote: BUNDLE_POUCH.note,
    },
  },
];

function tattoo(id: string, legacyId: string, name: string, spell: string, extra: Partial<Item> = {}): Item {
  return {
    id,
    name,
    kind: 'tattoo',
    qty: 1,
    weight: 0,
    weightSource: 'none',
    rarity: 'rare',
    attunement: null,
    ck: cons(legacyId).ck,
    note: cons(legacyId).note,
    source: 'TCoE p. 135',
    loc: { slot: 'skin' },
    effects: [{ type: 'cast', spell, components: 'none', consumes: 'item' }],
    legacy: { from: `consumables:${legacyId}` },
    ...extra,
  };
}

/** Spellwrought tattoos. The two Death Ward rows of the old sheet are one record with qty 2. */
const TATTOOS: Item[] = [
  tattoo('tattoo-find-greater-steed', 'cs-peg', 'Spellwrought Tattoo: Find Greater Steed', 'find-greater-steed', {
    effects: [
      { type: 'cast', spell: 'find-greater-steed', components: 'none', consumes: 'item' },
      { type: 'special', key: 'find-greater-steed' },
    ],
  }),
  tattoo('tattoo-wall-of-force', 'cs-wof', 'Spellwrought Tattoo: Wall of Force', 'wall-of-force'),
  tattoo('tattoo-death-ward', 'cs-dw1', 'Spellwrought Tattoo: Death Ward', 'death-ward', {
    qty: 2,
    effects: [
      { type: 'cast', spell: 'death-ward', components: 'none', consumes: 'item' },
      { type: 'special', key: 'death-ward' },
    ],
    legacy: { from: 'consumables:cs-dw1+cs-dw2', notes: [cons('cs-dw1').note, cons('cs-dw2').note] },
  }),
  tattoo('tattoo-greater-restoration', 'cs-gr', 'Spellwrought Tattoo: Greater Restoration', 'greater-restoration'),
];

/**
 * The three loose consumables. The old sheet gives them no location and no weight, so they
 * start unplaced with a null weight until Charlie says where they are.
 */
const LOOSE_CONSUMABLES: Item[] = [
  {
    id: 'potion-of-invulnerability',
    name: 'Potion of Invulnerability',
    kind: 'potion',
    qty: 1,
    weight: null,
    weightSource: 'none',
    rarity: 'rare',
    attunement: null,
    ck: cons('cs-inv').ck,
    note: cons('cs-inv').note,
    source: 'DMG p. 188',
    loc: { unplaced: true },
    effects: [
      {
        type: 'consumable',
        action: 'action',
        use: { kind: 'timed-effect', effect: 'potion-of-invulnerability', duration: { kind: 'rounds', total: 10, left: 10 } },
      },
    ],
    legacy: { from: 'consumables:cs-inv' },
  },
  {
    id: 'potion-of-superior-healing',
    name: 'Potion of Superior Healing',
    kind: 'potion',
    qty: 1,
    weight: null,
    weightSource: 'none',
    rarity: 'rare',
    attunement: null,
    ck: cons('cs-sup').ck,
    note: cons('cs-sup').note,
    source: 'DMG p. 187',
    loc: { unplaced: true },
    effects: [{ type: 'consumable', action: 'action', use: { kind: 'heal', dice: [{ count: 8, sides: 4 }], flat: 8 } }],
    legacy: { from: 'consumables:cs-sup' },
  },
  {
    id: 'oil-of-slipperiness',
    name: 'Oil of Slipperiness',
    kind: 'potion',
    qty: 1,
    weight: null,
    weightSource: 'none',
    rarity: 'uncommon',
    attunement: null,
    ck: cons('cs-oil').ck,
    note: cons('cs-oil').note,
    source: 'DMG p. 184',
    loc: { unplaced: true },
    effects: [
      {
        type: 'consumable',
        action: 'action',
        use: { kind: 'self-state', state: 'oil-fom', duration: { kind: 'hours', total: 8 } },
      },
      { type: 'special', key: 'oil-of-slipperiness' },
    ],
    legacy: { from: 'consumables:cs-oil' },
  },
];

function mundane(
  id: string,
  name: string,
  kind: Item['kind'],
  qty: number,
  weight: number | null,
  weightSource: Item['weightSource'],
  extra: Partial<Item> = {},
): Item {
  return {
    id,
    name,
    kind,
    qty,
    weight,
    weightSource,
    rarity: 'mundane',
    attunement: null,
    ck: null,
    note: null,
    source: null,
    loc: inBag,
    effects: [],
    legacy: { from: 'bagHolding' },
    ...extra,
  };
}

function scroll(id: string, spellName: string, spellId: string, qty: number, counter: string): Item {
  return {
    id,
    name: `Spell Scroll: ${spellName}`,
    kind: 'scroll',
    qty,
    weight: null,
    weightSource: 'none',
    rarity: 'common',
    attunement: null,
    ck: 'spell-scrolls',
    note: '1st level',
    source: 'XGtE p. 133 & DMG p. 200',
    loc: inBag,
    effects: [{ type: 'cast', spell: spellId, components: 'normal', consumes: 'item' }],
    legacy: { from: `scrolls.${counter}` },
  };
}

function coin(denomination: 'cp' | 'sp' | 'ep' | 'gp' | 'pp', qty: number): Item {
  const names = { cp: 'Copper', sp: 'Silver', ep: 'Electrum', gp: 'Gold', pp: 'Platinum' } as const;
  return {
    id: `coins-${denomination}`,
    name: `${names[denomination]} pieces`,
    kind: 'coin',
    qty,
    weight: 1 / COINS_PER_LB,
    weightSource: 'sheet',
    rarity: 'mundane',
    attunement: null,
    ck: null,
    note: null,
    source: null,
    loc: inBag,
    effects: [],
    coin: { denomination, gpValue: COIN_GP_VALUE[denomination] },
    legacy: { from: `coins.${denomination.toUpperCase()}` },
  };
}

export function makeCoinItem(denomination: 'cp' | 'sp' | 'ep' | 'gp' | 'pp', qty: number): Item {
  return coin(denomination, qty);
}

/** Everything the old sheet's Bag of Holding text lists, in its order, then the scrolls and coins. */
const BAG_ITEMS: Item[] = [
  mundane('potion-of-healing', 'Potion of Healing', 'potion', 15, 0.5, 'sheet', {
    rarity: 'common',
    note: '2d4+2',
    effects: [{ type: 'consumable', action: 'action', use: { kind: 'heal', dice: [{ count: 2, sides: 4 }], flat: 2 } }],
    legacy: { from: 'supplies.healPot' },
  }),
  mundane('antitoxin', 'Antitoxin', 'potion', 10, 0.25, 'sheet', {
    note: '1-hr Adv vs. Poison',
    effects: [
      {
        type: 'consumable',
        action: 'action',
        use: { kind: 'timed-effect', effect: 'antitoxin', duration: { kind: 'hours', total: 1 } },
      },
    ],
    legacy: { from: 'supplies.antitoxin' },
  }),
  mundane('holy-water', 'Holy Water', 'gear', 6, 1, 'sheet', {
    effects: [
      {
        type: 'consumable',
        action: 'action',
        use: {
          kind: 'thrown-splash',
          dice: [{ count: 2, sides: 6 }],
          damageType: 'radiant',
          note: "Ranged 20' vs. Fiend/Undead",
        },
      },
    ],
    legacy: { from: 'supplies.holyWater' },
  }),
  mundane('longbow', 'Longbow', 'weapon', 1, PHB_WEIGHT_LB.longbow, 'phb', {
    ck: 'longbow-steady',
    source: 'PHB p. 146, 149',
    effects: [
      {
        type: 'attack',
        profile: {
          ability: 'DEX',
          magicBonus: 0,
          damage: [{ count: 1, sides: 8 }],
          damageType: 'piercing',
          range: { kind: 'ranged', normal: 150, long: 600 },
          properties: ['ammunition', 'heavy', 'two-handed'],
          silvered: false,
          ammunition: 'silvered-arrows',
        },
      },
    ],
  }),
  mundane('silvered-arrows', 'Silvered Arrows', 'ammo', 20, 0.05, 'sheet', { legacy: { from: 'supplies.silverArrows' } }),
  mundane('arrows', 'Arrows', 'ammo', 40, PHB_WEIGHT_LB.arrow, 'phb'),
  mundane('silvered-dagger', 'Silvered Dagger', 'weapon', 2, PHB_WEIGHT_LB.dagger, 'phb', {
    ck: 'silvered-dagger',
    source: 'PHB p. 148',
    effects: [
      {
        type: 'attack',
        profile: {
          ability: 'finesse',
          magicBonus: 0,
          damage: [{ count: 1, sides: 4 }],
          damageType: 'piercing',
          range: { kind: 'thrown', reach: 5, normal: 20, long: 60 },
          properties: ['finesse', 'light', 'thrown'],
          silvered: true,
          ammunition: null,
        },
      },
    ],
  }),
  mundane('disguise-kit', 'Disguise Kit', 'tool', 1, PHB_WEIGHT_LB['disguise-kit'], 'phb'),
  mundane('forgery-kit', 'Forgery Kit', 'tool', 1, PHB_WEIGHT_LB['forgery-kit'], 'phb'),
  mundane('herbalism-kit', 'Herbalism Kit', 'tool', 1, PHB_WEIGHT_LB['herbalism-kit'], 'phb'),
  mundane('poisoners-kit', "Poisoner's Kit", 'tool', 1, PHB_WEIGHT_LB['poisoners-kit'], 'phb'),
  mundane('silk-rope', "100' Silk Rope", 'gear', 1, PHB_WEIGHT_LB['silk-rope-50ft'] * 2, 'phb'),
  mundane('grappling-hook', 'Grappling Hook', 'gear', 1, PHB_WEIGHT_LB['grappling-hook'], 'phb'),
  mundane('crowbar', 'Crowbar', 'gear', 1, PHB_WEIGHT_LB.crowbar, 'phb'),
  mundane('steel-mirror', 'Steel Mirror', 'gear', 1, PHB_WEIGHT_LB['steel-mirror'], 'phb'),
  mundane('ball-bearings', 'Ball Bearings', 'gear', 1, PHB_WEIGHT_LB['ball-bearings'], 'phb'),
  mundane('fine-clothes', 'Fine Clothes', 'clothing', 1, PHB_WEIGHT_LB['fine-clothes'], 'phb'),
  scroll('spell-scroll-shield', 'Shield', 'shield', 6, 'shield'),
  scroll('spell-scroll-absorb-elements', 'Absorb Elements', 'absorb-elements', 4, 'absorb'),
  scroll('spell-scroll-bless', 'Bless', 'bless', 2, 'bless'),
  coin('pp', 150),
  coin('gp', 25),
];

const STASHED_ITEMS: Item[] = [
  {
    id: 'riding-horse',
    name: 'Riding Horse',
    kind: 'mount',
    qty: 1,
    weight: 0,
    weightSource: 'none',
    rarity: 'mundane',
    attunement: null,
    ck: null,
    note: 'Stabled in Waterdeep',
    source: null,
    loc: { stash: STABLE_ID },
    effects: [],
    legacy: { from: 'bagHolding' },
  },
];

/** All 43 item records of the default character, in display order. */
export const ITEM_TEMPLATES: Item[] = [
  ...WORN_ITEMS,
  ...TATTOOS,
  ...LOOSE_CONSUMABLES,
  ...BAG_ITEMS,
  ...STASHED_ITEMS,
];

export const ITEM_TEMPLATE_BY_ID: Record<string, Item> = Object.fromEntries(ITEM_TEMPLATES.map((i) => [i.id, i]));

// --- features ---------------------------------------------------------------------------------

const F_DSS = feature('f-dss');
const F_FTR = feature('f-ftr');
const F_SW = feature('f-sw');
const F_SK = feature('f-sk');

/** One record per feature. The four bundled rows of the old sheet are split here. */
export const FEATURE_TEMPLATES: Feature[] = [
  // Divine Soul Sorcerer 1
  {
    id: 'spellcasting-sorcerer',
    name: 'Spellcasting',
    source: { kind: 'class', label: 'Sorcerer 1', level: 1 },
    ck: 'spellcasting-stats',
    brief: 'CON/CHA saves; 4 cantrips; 2 first-level slots per Long Rest.',
    detail: null,
    effects: [
      { type: 'resource', pool: 'sorcerer-slots-1' },
      { type: 'proficiency', category: 'save', value: 'CON' },
      { type: 'proficiency', category: 'save', value: 'CHA' },
    ],
    legacy: { from: 'features:f-dss', rowName: F_DSS.name },
  },
  {
    id: 'divine-magic',
    name: 'Divine Magic (Law)',
    source: { kind: 'subclass', label: 'Divine Soul 1', level: 1 },
    ck: 'bless',
    brief: 'Free Bless (Law affinity).',
    detail: null,
    effects: [],
    legacy: { from: 'features:f-dss', rowName: F_DSS.name },
  },
  {
    id: 'favored-by-the-gods',
    name: 'Favored by the Gods',
    source: { kind: 'subclass', label: 'Divine Soul 1', level: 1 },
    ck: 'favored-by-gods',
    brief: '+2d4 to failed save or missed atk (1/SR).',
    detail: F_DSS.raw,
    effects: [
      { type: 'resource', pool: 'favored-by-the-gods' },
      { type: 'special', key: 'favored-by-the-gods' },
    ],
    legacy: { from: 'features:f-dss', rowName: F_DSS.name },
  },
  // Fighter 1
  {
    id: 'fighting-style',
    name: 'Fighting Style: Blind Fighting',
    source: { kind: 'class', label: 'Fighter 1', level: 1 },
    ck: 'blind-fighting',
    brief: '10 ft Blindsight (beats Darkness/Invisibility!)',
    detail: '<strong>Blind Fighting (TCoE p. 41):</strong> 10 ft Blindsight.',
    choice: 'blind-fighting',
    effects: [
      { type: 'sense', sense: 'blindsight', range: 10 },
      { type: 'special', key: 'blind-fighting' },
    ],
    legacy: { from: 'features:f-ftr', rowName: F_FTR.name },
  },
  {
    id: 'second-wind',
    name: 'Second Wind',
    source: { kind: 'class', label: 'Fighter 1', level: 1 },
    ck: 'second-wind',
    brief: 'BA heal 1d10 + Fighter level (1/SR).',
    detail: '<strong>Second Wind (1/SR):</strong> BA heal 1d10+Fighter Lv.',
    effects: [
      { type: 'resource', pool: 'second-wind' },
      { type: 'special', key: 'second-wind' },
    ],
    legacy: { from: 'features:f-ftr', rowName: F_FTR.name },
  },
  // Rogue 5 / Swashbuckler
  {
    id: 'expertise',
    name: 'Expertise',
    source: { kind: 'class', label: 'Rogue 1', level: 1 },
    ck: null,
    brief: 'Double proficiency bonus: Perception, Persuasion, Stealth.',
    detail: null,
    effects: [
      { type: 'proficiency', category: 'skill', value: 'perception', rank: 2 },
      { type: 'proficiency', category: 'skill', value: 'persuasion', rank: 2 },
      { type: 'proficiency', category: 'skill', value: 'stealth', rank: 2 },
    ],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'sneak-attack',
    name: 'Sneak Attack',
    source: { kind: 'class', label: 'Rogue 1', level: 1 },
    ck: 'sneak-attack',
    brief: 'Extra damage dice once per turn on a finesse or ranged hit.',
    detail: null,
    effects: [{ type: 'special', key: 'sneak-attack' }],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'thieves-cant',
    name: "Thieves' Cant",
    source: { kind: 'class', label: 'Rogue 1', level: 1 },
    ck: null,
    brief: "Language: Thieves' Cant.",
    detail: null,
    effects: [{ type: 'proficiency', category: 'language', value: "Thieves' Cant" }],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'cunning-action',
    name: 'Cunning Action',
    source: { kind: 'class', label: 'Rogue 2', level: 2 },
    ck: 'steady-aim',
    brief: 'BA Dash, Disengage, or Hide.',
    detail: null,
    effects: [{ type: 'special', key: 'cunning-action' }],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'steady-aim',
    name: 'Steady Aim',
    source: { kind: 'class', label: 'Rogue 3 (TCoE p. 62)', level: 3 },
    ck: 'steady-aim',
    brief: 'BA (0 move before/after): Advantage on next attack; speed becomes 0.',
    detail: null,
    effects: [{ type: 'special', key: 'steady-aim' }],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'fancy-footwork',
    name: 'Fancy Footwork',
    source: { kind: 'subclass', label: 'Swashbuckler 3', level: 3 },
    ck: 'fancy-footwork',
    brief: 'No OA from melee target.',
    detail: null,
    effects: [{ type: 'special', key: 'fancy-footwork' }],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'rakish-audacity',
    name: 'Rakish Audacity',
    source: { kind: 'subclass', label: 'Swashbuckler 3', level: 3 },
    ck: 'fancy-footwork',
    brief: "+CHA Init; solo 5' SA.",
    detail: '<strong>Rakish Audacity:</strong> +CHA Init &amp; solo melee Sneak Attack.',
    effects: [
      { type: 'initiative.bonus', value: 'CHA' },
      { type: 'special', key: 'rakish-audacity' },
    ],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  {
    id: 'uncanny-dodge',
    name: 'Uncanny Dodge',
    source: { kind: 'class', label: 'Rogue 5', level: 5 },
    ck: 'uncanny-dodge',
    brief: 'Reaction halve visible attack dmg (¼ w/ Resist!).',
    detail: '<strong>Uncanny Dodge:</strong> Reaction halve visible attack dmg (¼ w/ Resist!).',
    effects: [{ type: 'special', key: 'uncanny-dodge' }],
    legacy: { from: 'features:f-sw', rowName: F_SW.name },
  },
  // Shadar-kai
  {
    id: 'blessing-of-the-raven-queen',
    name: 'Blessing of the Raven Queen',
    source: { kind: 'race', label: F_SK.src },
    ck: 'raven-queen',
    brief: "BA 30' non-spell teleport + Resist ALL (PB/LR).",
    detail: null,
    effects: [
      { type: 'resource', pool: 'raven-queen' },
      { type: 'special', key: 'blessing-of-the-raven-queen' },
    ],
    legacy: { from: 'features:f-sk', rowName: F_SK.name },
  },
  {
    id: 'necrotic-resistance',
    name: 'Necrotic Resistance',
    source: { kind: 'race', label: F_SK.src },
    ck: 'shadar-kai-race',
    brief: 'Resistance to necrotic damage.',
    detail: null,
    effects: [{ type: 'resistance', damage: 'necrotic' }],
    legacy: { from: 'features:f-sk', rowName: F_SK.name },
  },
  {
    id: 'fey-ancestry',
    name: 'Fey Ancestry',
    source: { kind: 'race', label: F_SK.src },
    ck: 'fey-ancestry',
    brief: 'Adv vs. Charm; immune to magical sleep.',
    detail: null,
    effects: [{ type: 'advantage', on: ['save-vs-charmed'] }],
    legacy: { from: 'features:f-sk', rowName: F_SK.name },
  },
  {
    id: 'trance',
    name: 'Trance',
    source: { kind: 'race', label: F_SK.src },
    ck: 'trance',
    brief: '4-hr LR.',
    detail: F_SK.raw,
    effects: [{ type: 'special', key: 'trance' }],
    legacy: { from: 'features:f-sk', rowName: F_SK.name },
  },
  {
    id: 'darkvision',
    name: 'Darkvision',
    source: { kind: 'race', label: F_SK.src },
    ck: 'shadar-kai-race',
    brief: 'Darkvision 60 ft.',
    detail: null,
    effects: [{ type: 'sense', sense: 'darkvision', range: 60 }],
    legacy: { from: 'glossary:shadar-kai-race' },
  },
  {
    id: 'keen-senses',
    name: 'Keen Senses',
    source: { kind: 'race', label: F_SK.src },
    ck: 'shadar-kai-race',
    brief: 'Perception proficiency.',
    detail: null,
    effects: [{ type: 'proficiency', category: 'skill', value: 'perception', rank: 1 }],
    legacy: { from: 'glossary:shadar-kai-race' },
  },
  // Feats
  {
    id: 'elven-accuracy',
    name: 'Elven Accuracy',
    source: { kind: 'feat', label: feat('ft-ea').src },
    ck: 'elven-accuracy',
    brief: feat('ft-ea').desc,
    detail: null,
    effects: [
      { type: 'ability.increase', ability: 'DEX', value: 1 },
      { type: 'special', key: 'elven-accuracy' },
    ],
    legacy: { from: 'feats:ft-ea', rowName: feat('ft-ea').name },
  },
  {
    id: 'resilient-wisdom',
    name: 'Resilient (Wisdom)',
    source: { kind: 'feat', label: feat('ft-rw').src },
    ck: 'resilient-wis',
    brief: feat('ft-rw').desc,
    detail: null,
    effects: [
      { type: 'ability.increase', ability: 'WIS', value: 1 },
      { type: 'proficiency', category: 'save', value: 'WIS' },
    ],
    legacy: { from: 'feats:ft-rw', rowName: feat('ft-rw').name },
  },
  {
    id: 'lucky',
    name: 'Lucky',
    source: { kind: 'feat', label: feat('ft-lck').src },
    ck: 'lucky-feat',
    brief: feat('ft-lck').desc,
    detail: null,
    effects: [
      { type: 'resource', pool: 'lucky' },
      { type: 'special', key: 'lucky' },
    ],
    legacy: { from: 'feats:ft-lck', rowName: feat('ft-lck').name },
  },
  {
    id: 'war-caster',
    name: 'War Caster',
    source: { kind: 'feat', label: feat('ft-wc').src },
    ck: 'war-caster',
    brief: feat('ft-wc').desc,
    detail: null,
    effects: [
      { type: 'advantage', on: ['concentration'] },
      { type: 'special', key: 'war-caster' },
    ],
    legacy: { from: 'feats:ft-wc', rowName: feat('ft-wc').name },
  },
  // Supernatural gift
  {
    id: 'blessing-of-protection',
    name: 'Blessing of Protection',
    source: { kind: 'gift', label: feat('ft-gift').src },
    ck: 'blessing-protection',
    brief: feat('ft-gift').desc,
    detail: null,
    effects: [
      { type: 'ac.bonus', value: 1 },
      { type: 'save.bonus', value: 1, deathSaves: true },
    ],
    legacy: { from: 'feats:ft-gift', rowName: feat('ft-gift').name },
  },
  // Background
  {
    id: 'rewarded',
    name: 'Rewarded',
    source: { kind: 'background', label: 'Book of Many Things p. 34' },
    ck: 'rewarded-bg',
    brief: 'Lucky feat, Persuasion & Deception proficiencies, 1 gaming set, 2 languages (Abyssal & Celestial).',
    detail: null,
    effects: [],
    legacy: { from: 'glossary:rewarded-bg', rowName: 'Rewarded (Lucky)' },
  },
];

export const FEATURE_TEMPLATE_BY_ID: Record<string, Feature> = Object.fromEntries(
  FEATURE_TEMPLATES.map((f) => [f.id, f]),
);

/** Which new feature ids each bundled row of the old sheet turns into. */
export const LEGACY_FEATURE_ROWS: Record<string, string[]> = {
  'f-dss': ['spellcasting-sorcerer', 'divine-magic', 'favored-by-the-gods'],
  'f-ftr': ['fighting-style', 'second-wind'],
  'f-sw': [
    'expertise',
    'sneak-attack',
    'thieves-cant',
    'cunning-action',
    'steady-aim',
    'fancy-footwork',
    'rakish-audacity',
    'uncanny-dodge',
  ],
  'f-sk': [
    'blessing-of-the-raven-queen',
    'necrotic-resistance',
    'fey-ancestry',
    'trance',
    'darkvision',
    'keen-senses',
  ],
};

export const LEGACY_FEAT_ROWS: Record<string, string> = {
  'ft-ea': 'elven-accuracy',
  'ft-rw': 'resilient-wisdom',
  'ft-lck': 'lucky',
  'ft-wc': 'war-caster',
  'ft-gift': 'blessing-of-protection',
};

/** The Defense fighting style, the other option the old sheet's settings toggle offers. */
export const FIGHTING_STYLE_DEFENSE: Pick<Feature, 'name' | 'ck' | 'brief' | 'detail' | 'choice' | 'effects'> = {
  name: 'Fighting Style: Defense',
  ck: 'ac-shield',
  brief: '+1 AC while wearing armor',
  detail: null,
  choice: 'defense',
  effects: [
    { type: 'ac.bonus', value: 1, when: ['armored'] },
    { type: 'special', key: 'defense-style' },
  ],
};

// --- spells -----------------------------------------------------------------------------------

function knownCantrip(
  legacyId: string,
  id: string,
  components: NonNullable<Spell['components']>,
  concentration: boolean,
): Spell {
  const row = cantrip(legacyId);
  return {
    id,
    name: row.name,
    level: 0,
    known: true,
    knownVia: 'Sorcerer 1',
    castingTime: 'action',
    concentration,
    components,
    meta: row.meta,
    ck: row.ck,
    brief: null,
    detail: row.raw,
    legacy: { from: `cantrips:${legacyId}` },
  };
}

function known1st(
  legacyId: string,
  id: string,
  name: string,
  knownVia: string,
  castingTime: Spell['castingTime'],
  components: NonNullable<Spell['components']>,
  concentration: boolean,
): Spell {
  const row = spell1(legacyId);
  return {
    id,
    name,
    level: 1,
    known: true,
    knownVia,
    castingTime,
    concentration,
    components,
    meta: row.meta,
    ck: row.ck,
    brief: row.brief,
    detail: row.raw,
    legacy: { from: `spellsLv1:${legacyId}`, name: row.name },
  };
}

function itemOnlySpell(
  id: string,
  name: string,
  level: number,
  ck: string | null,
  castingTime: Spell['castingTime'],
  concentration: boolean,
): Spell {
  return {
    id,
    name,
    level,
    known: false,
    knownVia: null,
    castingTime,
    concentration,
    components: null,
    meta: null,
    ck,
    brief: null,
    detail: null,
  };
}

/** Schools of the spells below (PHB 2014, XGtE, TCoE). */
export const SPELL_SCHOOL: Record<string, NonNullable<Spell['school']>> = {
  'booming-blade': 'evocation',
  'green-flame-blade': 'evocation',
  guidance: 'divination',
  'mind-sliver': 'enchantment',
  shield: 'abjuration',
  'absorb-elements': 'abjuration',
  bless: 'enchantment',
  'find-greater-steed': 'conjuration',
  'wall-of-force': 'evocation',
  'death-ward': 'abjuration',
  'greater-restoration': 'abjuration',
  'disguise-self': 'illusion',
};

const withSchool = (s: Spell): Spell => (SPELL_SCHOOL[s.id] ? { ...s, school: SPELL_SCHOOL[s.id] } : s);

export const SPELL_TEMPLATES: Spell[] = [
  knownCantrip('c-bb', 'booming-blade', { v: false, s: true, m: true, material: 'Rapier' }, false),
  knownCantrip('c-gfb', 'green-flame-blade', { v: false, s: true, m: true, material: 'Rapier' }, false),
  knownCantrip('c-gu', 'guidance', { v: true, s: true, m: false, material: null }, true),
  knownCantrip('c-ms', 'mind-sliver', { v: true, s: false, m: false, material: null }, false),
  known1st('s-sh', 'shield', 'Shield', 'Sorcerer 1', 'reaction', { v: true, s: true, m: false, material: null }, false),
  known1st(
    's-ae',
    'absorb-elements',
    'Absorb Elements',
    'Sorcerer 1',
    'reaction',
    { v: false, s: true, m: false, material: null },
    false,
  ),
  known1st('s-bl', 'bless', 'Bless', 'Divine Magic (Law)', 'action', { v: true, s: true, m: true, material: null }, true),
  // Reachable only through an item. Levels as the old sheet and the item rules give them.
  itemOnlySpell('find-greater-steed', 'Find Greater Steed', 4, 'pegasus-steed', 'long', false),
  itemOnlySpell('wall-of-force', 'Wall of Force', 5, 'wall-of-force', 'action', true),
  itemOnlySpell('death-ward', 'Death Ward', 4, 'death-ward', 'action', false),
  itemOnlySpell('greater-restoration', 'Greater Restoration', 5, 'greater-restoration-tat', 'action', false),
  itemOnlySpell('disguise-self', 'Disguise Self', 1, 'masque-charm', 'action', false),
].map(withSchool);

export const SPELL_TEMPLATE_BY_ID: Record<string, Spell> = Object.fromEntries(SPELL_TEMPLATES.map((s) => [s.id, s]));

export const LEGACY_SPELL_ROWS: Record<string, string> = {
  'c-bb': 'booming-blade',
  'c-gfb': 'green-flame-blade',
  'c-gu': 'guidance',
  'c-ms': 'mind-sliver',
  's-sh': 'shield',
  's-ae': 'absorb-elements',
  's-bl': 'bless',
};

// --- attacks ----------------------------------------------------------------------------------

function builtinAttack(
  legacyId: string,
  kind: AttackEntry['kind'],
  weapon: string | null,
  spell: string | null,
  cost: AttackEntry['cost'],
  builtin: NonNullable<AttackEntry['builtin']>,
): AttackEntry {
  const row = legacyRow(raw.defaults.attacks, legacyId);
  return {
    id: legacyId,
    name: row.name,
    kind,
    weapon,
    spell,
    cost,
    builtin,
    sneak: row.sneak,
    elven: row.elven,
    ck: row.ck,
    note: row.note,
    custom: null,
    legacy: { from: `attacks:${legacyId}` },
  };
}

/** The six default attack rows, in the old sheet's order. Ids are kept from the old sheet. */
export const ATTACK_TEMPLATES: AttackEntry[] = [
  builtinAttack('atk-bb', 'melee', 'rapier-plus-1', 'booming-blade', 'action', 'booming-blade'),
  builtinAttack('atk-gfb', 'melee', 'rapier-plus-1', 'green-flame-blade', 'action', 'green-flame-blade'),
  builtinAttack('atk-oa', 'melee', 'rapier-plus-1', 'booming-blade', 'reaction', 'war-caster-oa'),
  builtinAttack('atk-ms', 'save', null, 'mind-sliver', 'action', 'mind-sliver'),
  builtinAttack('atk-bow', 'ranged', 'longbow', null, 'action', 'longbow'),
  builtinAttack('atk-dag', 'ranged', 'silvered-dagger', null, 'action', 'dagger'),
];

export const ATTACK_TEMPLATE_BY_ID: Record<string, AttackEntry> = Object.fromEntries(
  ATTACK_TEMPLATES.map((a) => [a.id, a]),
);

/**
 * Attack rows the old sheet did not have, added in Milestone 3 (Charlie, 2026-12-06: "there is NO
 * plain +1 Rapier attack ... and no melee Silvered Dagger option alongside Thrown"). Plain weapon
 * attacks: the engine computes them from the weapon item. The melee dagger row keeps the dagger's
 * behaviour key, which makes it exempt from the underwater penalty (PHB p. 198), and states its own
 * note because the shared dagger note describes the thrown use.
 */
export const EXTRA_ATTACK_TEMPLATES: { after: string | null; attack: AttackEntry }[] = [
  {
    after: null,
    attack: {
      id: 'atk-rapier',
      name: '+1 Rapier',
      kind: 'melee',
      weapon: 'rapier-plus-1',
      spell: null,
      cost: 'action',
      builtin: null,
      sneak: true,
      elven: true,
      ck: 'rapier-plus-1',
      note: '',
      custom: null,
    },
  },
  {
    after: 'atk-bow',
    attack: {
      id: 'atk-dag-melee',
      name: 'Silvered Dagger (melee)',
      kind: 'melee',
      weapon: 'silvered-dagger',
      spell: null,
      cost: 'action',
      builtin: 'dagger',
      sneak: true,
      elven: true,
      ck: null,
      note: "Melee 5' · Keep Shield ON · Underwater-safe · Silvered",
      custom: null,
    },
  },
];

/** Inserts the extra rows into a list of attack rows, each after the row it follows (or first). Rows already there are left alone. */
export function withExtraAttacks(attacks: AttackEntry[]): AttackEntry[] {
  const out = [...attacks];
  for (const { after, attack } of EXTRA_ATTACK_TEMPLATES) {
    if (out.some((a) => a.id === attack.id)) continue;
    const at = after == null ? 0 : out.findIndex((a) => a.id === after) + 1;
    out.splice(at <= 0 && after != null ? out.length : at, 0, JSON.parse(JSON.stringify(attack)) as AttackEntry);
  }
  return out;
}

// --- resources --------------------------------------------------------------------------------

/**
 * Limited-use pools, in the old sheet's tracker order. The Ring of Spell Storing has no pool:
 * its stored spells are the source of truth (see Item.storage).
 */
export const RESOURCE_TEMPLATES: ResourcePool[] = [
  {
    id: 'sorcerer-slots-1',
    name: 'Sorcerer Slots (1st)',
    owner: { kind: 'feature', id: 'spellcasting-sorcerer' },
    max: 2,
    cur: 2,
    recharge: 'long',
    legacyRest: 'long',
    legacyKey: 'sorc',
    ck: 'sorc-slots',
  },
  {
    id: 'lucky',
    name: 'Lucky',
    owner: { kind: 'feature', id: 'lucky' },
    max: 3,
    cur: 3,
    recharge: 'long',
    legacyRest: 'long',
    legacyKey: 'lucky',
    ck: 'lucky-feat',
  },
  {
    id: 'raven-queen',
    name: 'Blessing of the Raven Queen',
    owner: { kind: 'feature', id: 'blessing-of-the-raven-queen' },
    max: 'pb',
    cur: 3,
    recharge: 'long',
    legacyRest: 'long',
    legacyKey: 'raven',
    ck: 'raven-queen',
  },
  {
    id: 'favored-by-the-gods',
    name: 'Favored by the Gods',
    owner: { kind: 'feature', id: 'favored-by-the-gods' },
    max: 1,
    cur: 1,
    recharge: 'short',
    legacyRest: 'short',
    legacyKey: 'favored',
    ck: 'favored-by-gods',
  },
  {
    id: 'second-wind',
    name: 'Second Wind',
    owner: { kind: 'feature', id: 'second-wind' },
    max: 1,
    cur: 1,
    recharge: 'short',
    legacyRest: 'short',
    legacyKey: 'wind',
    ck: 'second-wind',
  },
  {
    id: 'clockwork-amulet',
    name: 'Clockwork Amulet',
    owner: { kind: 'item', id: 'clockwork-amulet' },
    max: 1,
    cur: 1,
    recharge: 'dawn',
    legacyRest: 'long',
    legacyKey: 'clockwork',
    ck: 'clockwork-amulet',
  },
  {
    id: 'masque-charm',
    name: 'Masque Charm',
    owner: { kind: 'item', id: 'masque-charm' },
    max: 1,
    cur: 1,
    recharge: 'dusk',
    legacyRest: 'long',
    legacyKey: 'masque',
    ck: 'masque-charm',
  },
];

export const RESOURCE_BY_LEGACY_KEY: Record<string, ResourcePool> = Object.fromEntries(
  RESOURCE_TEMPLATES.map((r) => [r.legacyKey, r]),
);

// --- mount ------------------------------------------------------------------------------------

/**
 * The Pegasus from the Find Greater Steed tattoo. Numbers are the ones the old sheet states
 * (legacy 2176-2180, 756-768, 4457-4462); ability scores it does not state are left out.
 */
export const PEGASUS_TEMPLATE: Mount = {
  id: 'pegasus',
  name: 'Pegasus Steed',
  sourceItem: 'tattoo-find-greater-steed',
  summoned: false,
  hp: 59,
  maxHp: 59,
  ac: 12,
  size: 'Large',
  creatureType: 'Celestial',
  speed: { walk: 60, fly: 90 },
  // MM p. 250 (Pegasus), the stat block Find Greater Steed uses
  abilities: { STR: 18, DEX: 15, CON: 16, INT: 10, WIS: 15, CHA: 13 },
  saves: { DEX: 4, WIS: 4, CHA: 3 },
  telepathy: '1 mile',
  attack: { name: 'Hooves', toHit: 6, damage: [{ count: 2, sides: 6 }], flat: 4, damageType: 'bludgeoning' },
  sharedSpells: ['shield', 'absorb-elements', 'greater-invisibility'],
  source: 'XGtE p. 156',
};
