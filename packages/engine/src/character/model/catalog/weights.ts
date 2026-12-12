/**
 * Weights from the 2014 Player's Handbook equipment tables (chapter 5), in pounds per unit.
 * Used only where the old sheet stated no weight for an item; such items get
 * weightSource 'phb'. Where the old sheet states a number, that number wins.
 */
export const PHB_WEIGHT_LB = {
  longbow: 2,
  /** A quiver's worth is 20 arrows for 1 lb. */
  arrow: 0.05,
  dagger: 1,
  'disguise-kit': 3,
  'forgery-kit': 5,
  'herbalism-kit': 3,
  'poisoners-kit': 2,
  /** Rope, silk (50 feet). */
  'silk-rope-50ft': 5,
  'grappling-hook': 4,
  crowbar: 5,
  'steel-mirror': 0.5,
  /** Ball bearings (bag of 1,000). */
  'ball-bearings': 2,
  'fine-clothes': 6,
  'component-pouch': 2,
  'thieves-tools': 1,
  'holy-water': 1,
  'potion-of-healing': 0.5,
} as const;

/** 50 coins weigh one pound (2014 PHB p. 143). */
export const COINS_PER_LB = 50;

export const COIN_GP_VALUE = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 } as const;

/** Carrying capacity is STR x 15 lb (2014 PHB p. 176). */
export const CARRY_CAPACITY_PER_STR = 15;
