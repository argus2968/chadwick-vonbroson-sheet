/**
 * Rule entries for the tooltip cards. These 22 are the legacy sheet's own glossary texts
 * (legacy/index.html, buildDynamicGlossary), evaluated at the default state. Facts are unchanged;
 * sentences about the old sheet's buttons are removed and the all-caps / exclamation styling is
 * set in plain sentence case. The engine stage ports all 80
 * entries with live values and replaces this file.
 *
 * Markup: <strong>, <em>, <code>, <br>, and {{key|label}} for a nested term.
 */
export interface TermEntry {
  title: string;
  tag: string;
  body: string;
  /** The stricter rules note, shown in the inset block. */
  note?: string;
}

export const TERMS: Record<string, TermEntry> = {
  'serpent-scale': {
    title: 'Serpent Scale Armor',
    tag: 'Uncommon medium armor · No attunement · CM p. 98',
    body: 'Magical scale mail granting <strong>AC 14 + full DEX (+4 = 18)</strong> with <strong>no Stealth disadvantage</strong> (Stealth +11).',
    note: 'Requires medium armor proficiency (Fighter) and no attunement slot. Weight: 45 lb.',
  },
  'stone-good-luck': {
    title: 'Stone of Good Luck (Luckstone)',
    tag: 'Uncommon · Attuned · DMG p. 205',
    body: 'While attuned and on your person, adds <strong>+1 to all ability checks, saving throws, initiative, and death saves</strong>.',
  },
  'blessing-protection': {
    title: 'Blessing of Protection',
    tag: 'Supernatural gift · No attunement · DMG p. 228',
    body: 'Permanent <strong>+1 bonus to AC</strong> and <strong>+1 bonus to all saving throws</strong>, death saves included.',
    note: 'Stacks with the {{stone-good-luck|Luckstone}}, {{serpent-scale|Serpent Scale}}, and {{sentinel-shield|Sentinel Shield}} at no attunement cost.',
  },
  'cloak-displacement': {
    title: 'Cloak of Displacement',
    tag: 'Rare · Attunement · DMG p. 158',
    body: 'All attack rolls against you have <strong>disadvantage</strong> (enemy critical hits drop from 5% to <strong>0.25%</strong>). Suppressed until the start of your next turn if you take damage.',
    note: '<strong>DMG p. 158:</strong> also suppressed while <strong>incapacitated, restrained, grappled, paralyzed, petrified, stunned, unconscious, or at exhaustion 5 or more</strong>.',
  },
  'ring-spell-storing': {
    title: 'Ring of Spell Storing',
    tag: 'Rare · Attunement · DMG p. 192',
    body: 'Stores up to <strong>5 levels of spells</strong>, raising your daily pool to <strong>7 casts a day</strong> (2 Sorcerer slots + 5 in the Ring).',
    note: '<strong>DMG p. 141 + Sage Advice:</strong> spells cast from the Ring use <strong>no verbal, somatic or material components</strong>: they work inside <em>Silence</em> and <strong>cannot be counterspelled</strong>.',
  },
  'sentinel-shield': {
    title: 'Sentinel Shield',
    tag: 'Uncommon · No attunement · DMG p. 199',
    body: 'While held: <strong>+2 AC</strong>, <strong>advantage on initiative</strong> (2d20), and <strong>advantage on Perception</strong> (+5 passive, 24).',
    note: 'Doffing it to fire the two-handed {{longbow-steady|Longbow}} costs 1 action in combat (PHB p. 146).',
  },
  'rapier-plus-1': {
    title: '+1 Rapier',
    tag: 'Uncommon martial finesse weapon · No attunement · DMG p. 213',
    body: 'Rolls <strong>+8 to hit</strong>, <code>1d8+5</code> magical piercing, qualifies for {{sneak-attack|3d6 Sneak Attack}}, and serves as the material component for {{booming-blade|Booming Blade}} and Green-Flame Blade.',
    note: 'Sheds no light. Weight: 2 lb.',
  },
  'shadow-step-boots': {
    title: "Shadow-Step Boots (30' Fly · Hover)",
    tag: 'Uncommon footwear · No attunement · 2 lb',
    body: 'Tailored charcoal-black duelist boots with tarnished silver buckles and shadow-glass heel scrollwork; silent rings of compressed air shimmer beneath the soles.<br><strong>Air-Step (30 ft, hover):</strong> flying speed of <strong>30 feet (hover)</strong>. Needs no hands and uses your normal <strong>120 lb carrying capacity</strong>.',
    note: '<strong>PHB p. 191, hover:</strong> dropping to speed 0 in midair with {{steady-aim|Steady Aim}} never makes you fall. A one-for-one trade from the <em>Broom of Flying</em> (DMG p. 156): the same 30 ft hover, without the Broom’s 50 ft light-load speed and 1-mile recall.',
  },
  'bag-of-holding': {
    title: 'Bag of Holding',
    tag: 'Uncommon · No attunement · DMG p. 153',
    body: 'Holds up to <strong>500 lb</strong> (64 cubic ft) and always weighs <strong>15 lb</strong>, whatever is inside.',
    note: 'Retrieving an item costs 1 action. Never place it inside another extradimensional space.',
  },
  'masque-charm': {
    title: 'Masque Charm',
    tag: 'Common · No attunement · SCC p. 39',
    body: 'Cast <em>Disguise Self</em> once per <strong>sunset</strong> (1 hour, <strong>no concentration</strong>). Pairs with {{shiftweave|Shiftweave}} and the Disguise Kit.',
    note: 'Investigation DC 13 if physically inspected (SCC p. 39).',
  },
  shiftweave: {
    title: 'Shiftweave',
    tag: 'Common · No attunement · ERLW p. 279',
    body: '<strong>Bonus action:</strong> shift between <strong>5 woven outfits</strong> (Waterdeep Noble, Acq Inc Suit, Watch Uniform, Dockworker Cloak, Planar Travel Gear).',
    note: 'A real change of fabric: it cannot be dispelled or detected as an illusion.',
  },
  'second-wind': {
    title: 'Second Wind',
    tag: 'Fighter 1 · Bonus action · PHB p. 72',
    body: 'Bonus action: regain <code>1d10 + 1</code> hit points. Recharges on a <strong>short or long rest</strong>.',
  },
  'elven-accuracy': {
    title: 'Elven Accuracy',
    tag: 'Feat · XGtE p. 74',
    body: 'Whenever you have advantage on a <strong>Dexterity, Intelligence, Wisdom or Charisma attack roll</strong>, roll <strong>3d20 and take the highest</strong> (14.3% critical hit chance).',
    note: 'Attack rolls only: skills, saves, initiative and Strength attacks roll the regular <code>2d20</code>.',
  },
  'sneak-attack': {
    title: 'Sneak Attack (3d6)',
    tag: 'Rogue 5 · PHB p. 96',
    body: 'Once per <strong>turn</strong> (yours, and again on a reaction off your turn), add <strong>+3d6</strong> to a finesse or ranged hit with <strong>no disadvantage</strong> when you have advantage, an ally within 5 ft of the target, or are alone within 5 ft of it ({{fancy-footwork|Rakish Audacity}}).',
    note: 'Ranged attacks need advantage or an ally within 5 ft of the target. Doubles to <strong>6d6</strong> on a critical hit.',
  },
  'fancy-footwork': {
    title: 'Fancy Footwork & Rakish Audacity',
    tag: 'Swashbuckler 3 · XGtE p. 47',
    body: '<strong>Fancy Footwork:</strong> creatures you make a melee attack against on your turn cannot make opportunity attacks against you.<br><strong>Rakish Audacity:</strong> +3 (Charisma) to initiative, and {{sneak-attack|Sneak Attack}} alone within 5 ft, unless another creature is within 5 ft of you.',
    note: 'Step in with the {{shadow-step-boots|Shadow-Step Boots}}, cast {{booming-blade|Booming Blade}}, and step out without provoking.',
  },
  'steady-aim': {
    title: 'Steady Aim & Cunning Action',
    tag: 'Rogue 2 / 3 · PHB p. 96 · TCoE p. 62',
    body: '<strong>Cunning Action:</strong> bonus action to Dash, Disengage or Hide.<br><strong>Steady Aim:</strong> bonus action, no movement before or after: <strong>advantage</strong> on your next attack; your speed becomes 0.',
    note: 'Hovering in midair keeps you aloft at speed 0 (PHB p. 191).',
  },
  'uncanny-dodge': {
    title: 'Uncanny Dodge',
    tag: 'Rogue 5 · Reaction · PHB p. 96',
    body: 'Reaction when an attacker you can see hits you: <strong>halve the attack’s damage</strong>.',
    note: 'With resistance from the {{raven-queen|Raven Queen}} blessing, a quarter of the damage.',
  },
  'raven-queen': {
    title: 'Blessing of the Raven Queen',
    tag: 'Shadar-kai · 3 per long rest · MPMM p. 31',
    body: 'Bonus action: teleport <strong>30 ft</strong> (not a spell: works in <em>Silence</em>, escapes grapples and webs) and gain <strong>resistance to all damage</strong> until your next turn.',
  },
  'booming-blade': {
    title: 'Booming Blade',
    tag: 'Cantrip · 1 action · TCoE p. 106',
    body: 'Melee attack (<strong>+8</strong>): deals <code>1d8+5</code> + 3d6 Sneak Attack + <strong>1d8 thunder</strong> on a hit, plus <strong>2d8 thunder</strong> if the target willingly moves 5 ft or more.',
    note: 'The movement thunder is rolled separately and never doubles on a critical hit.',
  },
  'longbow-steady': {
    title: 'Longbow, silvered arrows',
    tag: 'Martial two-handed ranged weapon · PHB p. 146, 149',
    body: 'Two-handed ranged attack (<strong>+7</strong>, <code>1d8+4</code> piercing, + 3d6 Sneak Attack when you have advantage or an ally within 5 ft of the target). Silvered arrows bypass the nonmagical resistance of devils and lycanthropes.',
    note: '<strong>PHB p. 146:</strong> doffing a strapped shield costs 1 action. Take the {{sentinel-shield|Sentinel Shield}} off before firing.',
  },
  'shield-spell': {
    title: 'Shield',
    tag: '1st level · Reaction · PHB p. 275',
    body: 'Reaction when you are hit or targeted by <em>Magic Missile</em>: <strong>+5 AC (26)</strong> until your next turn, and no damage from <em>Magic Missile</em>.',
    note: 'Cast from the {{ring-spell-storing|Ring}} it needs no components, works in <em>Silence</em>, and cannot be counterspelled.',
  },
  'absorb-elements': {
    title: 'Absorb Elements',
    tag: '1st level · Reaction · Somatic only · XGtE p. 150',
    body: 'Reaction to acid, cold, fire, lightning or thunder damage: <strong>resistance</strong> until your next turn, and <strong>+1d6</strong> on your next melee hit.',
    note: 'Somatic only, so it works inside <em>Silence</em>.',
  },
};
