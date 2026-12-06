/**
 * Chadwick's default state as the screens show it. Every value here is read from the legacy
 * sheet (legacy/index.html defaults and its Markdown export). Weights the old sheet does not
 * state per item come from the 2014 PHB equipment tables and are marked with `weightNote`.
 * The adapter from the real store replaces this file.
 */
import type {
  AbilityKey,
  AttackView,
  BonusPart,
  CheckCard,
  ItemView,
  PlayView,
  RollSpec,
  SkillView,
  StateCatalog,
} from './types';

const PHB = 'Weight from the 2014 PHB; the old sheet does not state it.';
const BAG = 'bag-of-holding';
const inBag = { at: 'container', id: BAG } as const;

const abilityNames: Record<AbilityKey, string> = {
  STR: 'Strength',
  DEX: 'Dexterity',
  CON: 'Constitution',
  INT: 'Intelligence',
  WIS: 'Wisdom',
  CHA: 'Charisma',
};

const scores: Record<AbilityKey, [score: number, mod: number]> = {
  STR: [8, -1],
  DEX: [18, 4],
  CON: [14, 2],
  INT: [10, 0],
  WIS: [14, 2],
  CHA: [16, 3],
};

/** Stone of Good Luck: +1 to ability checks and saving throws (already inside every bonus below). */
const STONE = 1;

const saveBonus: Record<AbilityKey, [bonus: number, proficient: boolean]> = {
  STR: [1, false],
  DEX: [6, false],
  CON: [7, true],
  INT: [2, false],
  WIS: [7, true],
  CHA: [8, true],
};

const PB = 3;
const part = (label: string, value: number, term?: string): BonusPart => ({ label, value, ...(term ? { term } : {}) });
const abil = (k: AbilityKey): BonusPart => part(`${abilityNames[k]} modifier`, scores[k][1]);
const stone = part('Stone of Good Luck', STONE, 'stone-good-luck');
/** Parts are listed only when they add up to the bonus the old sheet states. */
const sum = (bonus: number, parts: BonusPart[]): { parts?: BonusPart[] } => (parts.reduce((s, p) => s + p.value, 0) === bonus ? { parts } : {});
const saveParts = (k: AbilityKey) => sum(saveBonus[k][0], [abil(k), ...(saveBonus[k][1] ? [part('Proficiency', PB)] : []), stone, part('Blessing of Protection', 1, 'blessing-protection')]);

const skillRows: [name: string, ability: AbilityKey, rank: 0 | 1 | 2, bonus: number, use: string][] = [
  ['Acrobatics', 'DEX', 1, 8, 'Balance, aerial stunts, and escaping grapples (contested vs. Athletics).'],
  ['Animal Handling', 'WIS', 0, 3, 'Calming mounts or guiding mundane beasts.'],
  ['Arcana', 'INT', 1, 4, 'Magic lore, planar runes, and scribing 1st-level spell scrolls (25 gp + 1 day, XGtE p. 133).'],
  ['Athletics', 'STR', 0, 0, 'Climbing, swimming, jumping, grappling, or shoving.'],
  ['Deception', 'CHA', 1, 7, 'Lying, aliases, forgery and disguise bluffs.'],
  ['History', 'INT', 0, 1, 'Waterdeep nobility, ancient planar empires, and forgotten lore.'],
  ['Insight', 'WIS', 1, 6, 'Spotting lies and reading motives.'],
  ['Intimidation', 'CHA', 0, 4, 'Coercion and threats.'],
  ['Investigation', 'INT', 1, 4, 'Finding traps, secret doors, mechanisms, and illusions.'],
  ['Medicine', 'WIS', 0, 3, 'Diagnosing wounds or stabilizing.'],
  ['Nature', 'INT', 0, 1, 'Beasts, terrain, and natural hazards.'],
  ['Perception', 'WIS', 2, 9, 'Spotting ambushes and hidden threats. The Sentinel Shield gives advantage (+5 passive).'],
  ['Performance', 'CHA', 0, 4, 'Acting, mimicry, or entertaining.'],
  ['Persuasion', 'CHA', 2, 10, 'Diplomacy, guild deals and negotiations.'],
  ['Religion', 'INT', 0, 1, 'Deities, fiends, undead, and planar cults.'],
  ['Sleight of Hand', 'DEX', 0, 5, 'Pickpocketing, palming keys, and legerdemain.'],
  ['Stealth', 'DEX', 2, 11, 'Sneaking and hiding. Serpent Scale Armor gives no Stealth disadvantage.'],
  ['Survival', 'WIS', 0, 3, 'Tracking, foraging, and overland navigation.'],
];

const skills: SkillView[] = skillRows.map(([name, ability, rank, bonus, use]) => ({
  name,
  ability,
  rank,
  use,
  roll: {
    id: `skill:${name}`,
    label: name,
    kind: 'skill',
    bonus,
    ability,
    skill: name,
    ...sum(bonus, [abil(ability), ...(rank ? [part(rank === 2 ? 'Expertise: proficiency doubled' : 'Proficiency', PB * rank)] : []), stone]),
    ...(name === 'Perception' ? { advantage: 'Sentinel Shield' } : {}),
  },
}));

const skill = (name: string): SkillView => {
  const s = skills.find((x) => x.name === name);
  if (!s) throw new Error(`No skill ${name}`);
  return s;
};
const check = (name: string): CheckCard => {
  const s = skill(name);
  return { roll: s.roll, name: s.name, ability: s.ability, rank: s.rank, use: s.use };
};

const thievesTools: RollSpec = {
  id: 'tool:thieves-tools',
  label: "Thieves' tools",
  kind: 'tool',
  bonus: 8,
  ability: 'DEX',
  ...sum(8, [abil('DEX'), part('Proficiency', PB), stone]),
};

const rapierHit = (id: string, label: string): RollSpec => ({
  id: `attack:${id}`,
  label,
  kind: 'attack',
  bonus: 8,
  ability: 'DEX',
  elvenAccuracy: true,
  attack: { range: 'melee', id },
  ...sum(8, [abil('DEX'), part('Proficiency', PB), part('+1 Rapier', 1, 'rapier-plus-1')]),
});

const attacks: AttackView[] = [
  {
    id: 'atk-bb',
    delivery: 'melee',
    school: 'evocation',
    name: 'Booming Blade',
    weapon: '+1 Rapier',
    range: 'Melee, 5 ft',
    cost: 'action',
    toHit: rapierHit('atk-bb', 'Booming Blade'),
    damage: {
      terms: [
        { count: 1, sides: 8, kind: 'weapon', type: 'piercing', label: 'piercing' },
        { count: 1, sides: 8, kind: 'thunder', type: 'thunder', label: 'thunder' },
      ],
      flat: 5,
      type: 'piercing',
    },
    sneak: { dice: 3, rule: 'melee' },
    riders: [
      {
        id: 'bb-move',
        label: 'Target willingly moves 5 ft or more',
        damage: { terms: [{ count: 2, sides: 8, kind: 'thunder', type: 'thunder', label: 'thunder', critDoubles: false }], flat: 0, type: 'thunder' },
      },
    ],
    notes: ['Fancy Footwork: that target cannot make opportunity attacks against you this turn.'],
    term: 'booming-blade',
  },
  {
    id: 'atk-gfb',
    delivery: 'melee',
    school: 'evocation',
    name: 'Green-Flame Blade',
    weapon: '+1 Rapier',
    range: 'Melee, 5 ft',
    cost: 'action',
    toHit: rapierHit('atk-gfb', 'Green-Flame Blade'),
    damage: {
      terms: [
        { count: 1, sides: 8, kind: 'weapon', type: 'piercing', label: 'piercing' },
        { count: 1, sides: 8, kind: 'fire', type: 'fire', label: 'fire' },
      ],
      flat: 5,
      type: 'piercing',
    },
    sneak: { dice: 3, rule: 'melee' },
    riders: [
      {
        id: 'gfb-splash',
        label: 'Fire leaps to a second creature within 5 ft',
        damage: { terms: [{ count: 1, sides: 8, kind: 'fire', type: 'fire', label: 'fire', critDoubles: false }], flat: 3, type: 'fire' },
      },
    ],
    notes: ['Fancy Footwork: that target cannot make opportunity attacks against you this turn.'],
  },
  {
    id: 'atk-ms',
    delivery: 'spell',
    school: 'enchantment',
    name: 'Mind Sliver',
    weapon: 'Cantrip',
    range: '60 ft',
    cost: 'action',
    save: { ability: 'INT', dc: 14, effect: 'On a failed save: the damage, and -1d4 on its next saving throw.' },
    damage: { terms: [{ count: 2, sides: 6, kind: 'psychic', type: 'psychic', label: 'psychic', critDoubles: false }], flat: 0, type: 'psychic' },
    notes: ['Verbal component only.'],
  },
  {
    id: 'atk-bow',
    delivery: 'ranged',
    name: 'Longbow',
    weapon: 'Silvered arrows',
    range: 'Ranged, 150 / 600 ft',
    cost: 'action',
    toHit: {
      id: 'attack:atk-bow',
      label: 'Longbow',
      kind: 'attack',
      bonus: 7,
      ability: 'DEX',
      elvenAccuracy: true,
      ...sum(7, [abil('DEX'), part('Proficiency', PB)]),
      attack: { range: 'ranged', id: 'atk-bow' },
    },
    damage: { terms: [{ count: 1, sides: 8, kind: 'weapon', type: 'piercing', label: 'piercing' }], flat: 4, type: 'piercing' },
    sneak: { dice: 3, rule: 'ranged' },
    notes: ['Two-handed: doff the Sentinel Shield first (1 action).'],
    term: 'longbow-steady',
    where: 'In the Bag of Holding',
  },
  {
    id: 'atk-dag',
    delivery: 'thrown',
    name: 'Silvered Dagger',
    weapon: 'Thrown',
    range: 'Thrown, 20 / 60 ft',
    cost: 'action',
    toHit: {
      id: 'attack:atk-dag',
      label: 'Silvered Dagger',
      kind: 'attack',
      bonus: 7,
      ability: 'DEX',
      elvenAccuracy: true,
      ...sum(7, [abil('DEX'), part('Proficiency', PB)]),
      attack: { range: 'ranged', id: 'atk-dag' },
    },
    damage: { terms: [{ count: 1, sides: 4, kind: 'weapon', type: 'piercing', label: 'piercing' }], flat: 4, type: 'piercing' },
    sneak: { dice: 3, rule: 'ranged' },
    notes: ['One-handed: the shield stays on. No disadvantage underwater.'],
    where: 'In the Bag of Holding',
  },
  {
    id: 'atk-oa',
    delivery: 'melee',
    school: 'evocation',
    name: 'Opportunity attack: Booming Blade',
    weapon: '+1 Rapier',
    range: 'Melee, 5 ft',
    cost: 'reaction',
    toHit: rapierHit('atk-oa', 'Opportunity attack: Booming Blade'),
    damage: {
      terms: [
        { count: 1, sides: 8, kind: 'weapon', type: 'piercing', label: 'piercing' },
        { count: 1, sides: 8, kind: 'thunder', type: 'thunder', label: 'thunder' },
      ],
      flat: 5,
      type: 'piercing',
    },
    sneak: { dice: 3, rule: 'melee' },
    riders: [
      {
        id: 'oa-move',
        label: 'Target keeps moving 5 ft or more',
        damage: { terms: [{ count: 2, sides: 8, kind: 'thunder', type: 'thunder', label: 'thunder', critDoubles: false }], flat: 0, type: 'thunder' },
      },
    ],
    notes: ['War Caster: a spell in place of the opportunity attack. Sneak Attack is once per turn, so it applies again off your turn.'],
  },
];

const states: StateCatalog = {
  conditions: [
    { id: 'surprised', tag: 'surprised', valence: 'harm', name: 'Surprised', effect: 'Cannot move or take actions or reactions on round 1 until your first turn ends (PHB p. 189).' },
    { id: 'prone', tag: 'prone', valence: 'harm', name: 'Prone', effect: 'Half speed to stand. Disadvantage on your attacks; melee within 5 ft has advantage against you; ranged beyond 5 ft has disadvantage.' },
    { id: 'frightened', tag: 'frightened', valence: 'harm', name: 'Frightened', effect: 'Disadvantage on ability checks and attack rolls while the source of fear is visible; cannot willingly move closer.' },
    { id: 'poisoned', tag: 'poisoned', valence: 'harm', name: 'Poisoned', effect: 'Disadvantage on attack rolls and ability checks. Blocks Sneak Attack unless cancelled by advantage.' },
    { id: 'restrained', tag: 'restrained', valence: 'harm', name: 'Restrained', effect: 'Speed 0; advantage against you (suppresses the Cloak); disadvantage on attacks and Dexterity saves.' },
    { id: 'blinded', tag: 'blinded', valence: 'harm', name: 'Blinded', effect: 'Within 10 ft, Blind Fighting ignores it. Beyond 10 ft: disadvantage on attacks and advantage against you.' },
    { id: 'invisible', tag: 'invisible', valence: 'favour', name: 'Invisible', effect: 'Unseen: attacks against you have disadvantage; your attacks have advantage (3d20 with Elven Accuracy).' },
    { id: 'grappled', tag: 'grappled', valence: 'harm', name: 'Grappled', effect: 'Speed 0 (suppresses the Cloak of Displacement). Escape with an action (Acrobatics) or the Raven Queen teleport.' },
    { id: 'charmed', tag: 'charmed', valence: 'harm', name: 'Charmed', effect: 'Cannot attack the charmer or target it with harmful abilities; it has advantage on social checks against you. Fey Ancestry: advantage on saves against being charmed.' },
    { id: 'deafened', tag: 'deafened', valence: 'harm', name: 'Deafened', effect: 'Cannot hear; automatically fails checks that require hearing.' },
    { id: 'incapacitated', tag: 'incapacitated', valence: 'harm', name: 'Incapacitated', effect: 'Cannot take actions or reactions. Drops concentration (PHB p. 203) and suppresses the Cloak of Displacement (DMG p. 158).' },
    { id: 'paralyzed', tag: 'paralyzed', valence: 'harm', name: 'Paralyzed', effect: 'Incapacitated, speed 0, automatically fails Strength and Dexterity saves, advantage against you, hits within 5 ft are critical hits.' },
    { id: 'stunned', tag: 'stunned', valence: 'harm', name: 'Stunned', effect: 'Incapacitated, speed 0, automatically fails Strength and Dexterity saves, advantage against you.' },
    { id: 'petrified', tag: 'petrified', valence: 'harm', name: 'Petrified', effect: 'Turned to stone (weight x10, no flight), incapacitated, speed 0, automatically fails Strength and Dexterity saves, resistance to all damage.' },
    { id: 'unconscious', tag: 'unconscious', valence: 'harm', name: 'Unconscious', effect: 'Incapacitated, prone, speed 0, drops held items, automatically fails Strength and Dexterity saves, hits within 5 ft are critical hits.' },
  ],
  self: [
    { id: 'hidden', lead: true, tag: 'unseen', valence: 'favour', name: 'Hidden', effect: 'Unseen attacker (PHB p. 194): advantage on your next attack, which then reveals you. Unseen foes attack you with disadvantage.' },
    { id: 'steady-aim', lead: true, tag: 'aim', valence: 'favour', name: 'Steady Aim', effect: 'Bonus action, no movement before or after (TCoE p. 62): speed 0 this turn and advantage on your next attack.' },
    { id: 'dodging', lead: true, tag: 'dodge', valence: 'favour', name: 'Dodging', effect: 'Dodge action (PHB p. 192): visible attackers have disadvantage against you; advantage on Dexterity saves until your next turn.' },
    { id: 'lightly-obs', tag: 'obscured', valence: 'harm', short: 'Lightly obscured', name: 'Lightly obscured', effect: 'Dim light, thin fog (PHB p. 183): disadvantage on sight Perception, which cancels the Sentinel Shield advantage (-5 passive) beyond 10 ft blindsight.' },
    { id: 'heavy-fog', tag: 'darkness-near', valence: 'favour', short: 'Dark within 10 ft', name: 'Darkness or fog within 10 ft', effect: 'Heavily obscured (PHB p. 183): with 10 ft blindsight you see foes within 10 ft while they are blind: advantage on melee attacks.' },
    { id: 'heavy-obsc-far', tag: 'darkness-far', short: 'Dark beyond 10 ft', name: 'Darkness or fog beyond 10 ft', effect: 'Heavily obscured past blindsight (PHB p. 183): both sides unseen; advantage and disadvantage cancel to 1d20.' },
    { id: 'mounted', tag: 'mounted', name: 'Mounted', effect: 'Mounted combat (PHB p. 198): riding the Pegasus (fly 90 ft, controlled mount). Shield and Absorb Elements cast on yourself also affect the mount.' },
    { id: 'squeezing', tag: 'squeeze', valence: 'harm', name: 'Squeezing', effect: 'Squeezing (PHB p. 192): double movement cost; disadvantage on attack rolls and Dexterity saves; attacks against you have advantage.' },
    { id: 'silence', tag: 'silence', name: 'Silence', effect: 'Silence (PHB p. 275): immune to thunder; no verbal spells. Ring of Spell Storing spells and Absorb Elements still work.' },
    { id: 'underwater', tag: 'underwater', valence: 'harm', name: 'Underwater', effect: 'Underwater combat (PHB p. 198): rapier and longbow attack with disadvantage; the dagger does not.' },
    { id: 'oil-fom', tag: 'freedom', valence: 'favour', name: 'Oil of Slipperiness', effect: 'Freedom of Movement for 8 hours (DMG p. 184): cannot be paralyzed or restrained by magic, no underwater attack penalties.' },
  ],
  target: [
    { id: 'target-adv', lead: true, tag: 'target', valence: 'favour', short: 'Grants advantage', name: 'Target grants advantage', effect: 'The target is blinded, restrained, paralyzed, stunned, or otherwise gives you advantage on attacks.' },
    { id: 'target-prone-near', tag: 'prone', valence: 'favour', short: 'Prone within 5 ft', name: 'Target prone within 5 ft', effect: 'Prone target within 5 ft (PHB p. 292): advantage on your melee attacks.' },
    { id: 'target-prone-far', tag: 'prone-far', valence: 'harm', short: 'Prone beyond 5 ft', name: 'Target prone beyond 5 ft', effect: 'Prone target beyond 5 ft (PHB p. 292): disadvantage on your ranged attacks.' },
    { id: 'ally-5ft', lead: true, tag: 'ally', valence: 'favour', short: 'Ally within 5 ft', name: 'Ally within 5 ft of target', effect: 'A non-incapacitated ally within 5 ft of the target (PHB p. 96): enables Sneak Attack, provided you do not have disadvantage.' },
    { id: 'crowded-melee', lead: true, tag: 'crowd', valence: 'harm', short: 'Crowded', name: 'Another creature within 5 ft of you', effect: 'Rakish Audacity (XGtE p. 47) needs no other creature within 5 ft of you: Sneak Attack then needs advantage or an ally.' },
    { id: 'long-range', tag: 'long-range', valence: 'harm', name: 'Long range', effect: 'Beyond normal range (PHB p. 147): longbow 151 to 600 ft, dagger 21 to 60 ft: disadvantage.' },
  ],
};

const items: ItemView[] = [
  // worn and held
  { id: 'rapier', name: '+1 Rapier', kind: 'weapon', qty: 1, weight: 2, rarity: 'uncommon', where: { at: 'worn', slot: 'Main hand' }, summary: '+1 to attack and damage rolls. The material component for Booming Blade and Green-Flame Blade.', term: 'rapier-plus-1' },
  { id: 'shield', name: 'Sentinel Shield', kind: 'shield', qty: 1, weight: 6, rarity: 'uncommon', where: { at: 'worn', slot: 'Off hand' }, summary: '+2 AC. Advantage on initiative and on Perception checks while held.', term: 'sentinel-shield' },
  { id: 'armor', name: 'Serpent Scale Armor', kind: 'armor', qty: 1, weight: 45, rarity: 'uncommon', where: { at: 'worn', slot: 'Body' }, summary: 'AC 14 + full Dexterity. No Stealth disadvantage.', term: 'serpent-scale' },
  { id: 'cloak', name: 'Cloak of Displacement', kind: 'wondrous item', qty: 1, weight: 1, rarity: 'rare', attuned: true, where: { at: 'worn', slot: 'Shoulders' }, summary: 'Attack rolls against you have disadvantage until you take damage.', term: 'cloak-displacement' },
  { id: 'ring', name: 'Ring of Spell Storing', kind: 'ring', qty: 1, weight: 0, rarity: 'rare', attuned: true, where: { at: 'worn', slot: 'Finger' }, summary: 'Stores up to 5 levels of spells. Holds 3 Shield, 1 Absorb Elements, 1 Bless.', term: 'ring-spell-storing' },
  { id: 'stone', name: 'Stone of Good Luck', kind: 'wondrous item', qty: 1, weight: 0, rarity: 'uncommon', attuned: true, where: { at: 'worn', slot: 'Pocket' }, summary: '+1 to ability checks and saving throws.', term: 'stone-good-luck' },
  { id: 'boots', name: 'Shadow-Step Boots', kind: 'wondrous item', qty: 1, weight: 2, rarity: 'uncommon', where: { at: 'worn', slot: 'Feet' }, summary: 'Flying speed 30 ft (hover) while your load is within your carrying capacity. No attunement.', term: 'shadow-step-boots' },
  { id: 'amulet', name: 'Clockwork Amulet', kind: 'wondrous item', qty: 1, weight: 1, weightNote: 'The old sheet lists Clockwork Amulet, Masque Charm and Shiftweave together at 3 lb.', rarity: 'common', where: { at: 'worn', slot: 'Neck' }, summary: 'Once per dawn: take a 10 on one attack roll instead of rolling.' },
  { id: 'masque', name: 'Masque Charm', kind: 'wondrous item', qty: 1, weight: 1, weightNote: 'The old sheet lists Clockwork Amulet, Masque Charm and Shiftweave together at 3 lb.', rarity: 'common', where: { at: 'worn', slot: 'Charm' }, summary: 'Disguise Self once per sunset: 1 hour, no concentration.', term: 'masque-charm' },
  { id: 'shiftweave', name: 'Shiftweave', kind: 'clothing', qty: 1, weight: 1, weightNote: 'The old sheet lists Clockwork Amulet, Masque Charm and Shiftweave together at 3 lb.', rarity: 'common', where: { at: 'worn', slot: 'Clothing' }, summary: 'Bonus action: shift between 5 woven outfits.', term: 'shiftweave' },
  // on skin
  { id: 'tat-steed', name: 'Spellwrought Tattoo: Find Greater Steed', kind: 'tattoo', qty: 1, rarity: 'rare', where: { at: 'skin' }, summary: 'Summons the Pegasus (59 HP, fly 90 ft).' },
  { id: 'tat-wall', name: 'Spellwrought Tattoo: Wall of Force', kind: 'tattoo', qty: 1, rarity: 'rare', where: { at: 'skin' }, summary: '5th level. 10 minutes, no saving throw; cannot be dispelled by Dispel Magic.' },
  { id: 'tat-ward', name: 'Spellwrought Tattoo: Death Ward', kind: 'tattoo', qty: 2, rarity: 'rare', where: { at: 'skin' }, summary: '8 hours, no concentration: drop to 1 HP instead of 0.', use: { label: 'Activate', cost: 'action', effect: 'death-ward' } },
  { id: 'tat-restore', name: 'Spellwrought Tattoo: Greater Restoration', kind: 'tattoo', qty: 1, rarity: 'rare', where: { at: 'skin' }, summary: 'Ends a curse, ability or hit point reduction, petrification, or one level of exhaustion.' },
  // carried
  { id: 'pouch', name: 'Component Pouch', kind: 'gear', qty: 1, weight: 1, weightNote: "The old sheet lists Component Pouch and Thieves' Tools together at 2 lb.", where: { at: 'carried', slot: 'Belt' }, summary: 'Material components when a hand is free.' },
  { id: 'thieves-tools', name: "Thieves' Tools", kind: 'tool', qty: 1, weight: 1, weightNote: "The old sheet lists Component Pouch and Thieves' Tools together at 2 lb.", where: { at: 'carried', slot: 'Belt' }, summary: '+8 to pick locks and disarm traps.' },
  { id: BAG, name: 'Bag of Holding', kind: 'container', qty: 1, weight: 15, rarity: 'uncommon', where: { at: 'carried' }, summary: 'Holds up to 500 lb (64 cubic ft) and always weighs 15 lb.', term: 'bag-of-holding', container: { capacity: 500, retrieve: '1 action to retrieve' } },
  // in the Bag of Holding
  { id: 'potion-healing', name: 'Potion of Healing', kind: 'potion', qty: 15, weight: 0.5, rarity: 'common', where: inBag, summary: 'Regain 2d4 + 2 hit points.', use: { label: 'Drink', cost: 'action', heal: { terms: [{ count: 2, sides: 4, kind: 'healing', label: 'healing' }], flat: 2, type: 'healing' } } },
  { id: 'antitoxin', name: 'Antitoxin', kind: 'potion', qty: 10, weight: 0.25, where: inBag, summary: 'Advantage on saving throws against poison for 1 hour.' },
  { id: 'holy-water', name: 'Holy Water', kind: 'gear', qty: 6, weight: 1, where: inBag },
  { id: 'longbow', name: 'Longbow', kind: 'ranged weapon', qty: 1, weight: 2, weightNote: PHB, where: inBag, summary: '1d8 piercing, range 150 / 600 ft, two-handed.', term: 'longbow-steady' },
  { id: 'arrows-silvered', name: 'Silvered Arrows', kind: 'ammunition', qty: 20, weight: 0.05, where: inBag },
  { id: 'arrows', name: 'Arrows', kind: 'ammunition', qty: 40, weight: 0.05, weightNote: PHB, where: inBag },
  { id: 'dagger-silvered', name: 'Silvered Dagger', kind: 'weapon', qty: 2, weight: 1, weightNote: PHB, where: inBag, summary: '1d4 piercing, finesse, thrown 20 / 60 ft.' },
  { id: 'kit-disguise', name: 'Disguise Kit', kind: 'tool', qty: 1, weight: 3, weightNote: PHB, where: inBag },
  { id: 'kit-forgery', name: 'Forgery Kit', kind: 'tool', qty: 1, weight: 5, weightNote: PHB, where: inBag },
  { id: 'kit-herbalism', name: 'Herbalism Kit', kind: 'tool', qty: 1, weight: 3, weightNote: PHB, where: inBag },
  { id: 'kit-poisoner', name: "Poisoner's Kit", kind: 'tool', qty: 1, weight: 2, weightNote: PHB, where: inBag },
  { id: 'rope', name: 'Silk Rope, 100 ft', kind: 'gear', qty: 1, weight: 10, weightNote: PHB, where: inBag },
  { id: 'hook', name: 'Grappling Hook', kind: 'gear', qty: 1, weight: 4, weightNote: PHB, where: inBag },
  { id: 'crowbar', name: 'Crowbar', kind: 'gear', qty: 1, weight: 5, weightNote: PHB, where: inBag, summary: 'Advantage on Strength checks where its leverage applies.' },
  { id: 'mirror', name: 'Steel Mirror', kind: 'gear', qty: 1, weight: 0.5, weightNote: PHB, where: inBag },
  { id: 'bearings', name: 'Ball Bearings', kind: 'gear', qty: 1, weight: 2, weightNote: PHB, where: inBag, summary: 'Action: cover a 10 ft square. DC 10 Dexterity save or fall prone.' },
  { id: 'clothes', name: 'Fine Clothes', kind: 'clothing', qty: 1, weight: 6, weightNote: PHB, where: inBag },
  { id: 'scroll-shield', name: 'Spell Scroll: Shield', kind: 'scroll', qty: 6, where: inBag, summary: '1st level. Reaction.' },
  { id: 'scroll-absorb', name: 'Spell Scroll: Absorb Elements', kind: 'scroll', qty: 4, where: inBag, summary: '1st level. Reaction.' },
  { id: 'scroll-bless', name: 'Spell Scroll: Bless', kind: 'scroll', qty: 2, where: inBag, summary: '1st level. Action, concentration.' },
  { id: 'coin-pp', name: 'Platinum pieces', kind: 'coin', qty: 150, weight: 0.02, where: inBag, summary: '1,500 gp.' },
  { id: 'coin-gp', name: 'Gold pieces', kind: 'coin', qty: 25, weight: 0.02, where: inBag },
  // stashed
  { id: 'horse', name: 'Riding Horse', kind: 'mount', qty: 1, where: { at: 'stash', place: 'Waterdeep stable' } },
  // the old sheet gives these no location
  { id: 'potion-invuln', name: 'Potion of Invulnerability', kind: 'potion', qty: 1, rarity: 'rare', where: { at: 'unplaced' }, summary: 'Resistance to all damage for 1 minute, no concentration.' },
  { id: 'potion-superior', name: 'Potion of Superior Healing', kind: 'potion', qty: 1, rarity: 'rare', where: { at: 'unplaced' }, summary: 'Regain 8d4 + 8 hit points.', use: { label: 'Drink', cost: 'action', heal: { terms: [{ count: 8, sides: 4, kind: 'healing', label: 'healing' }], flat: 8, type: 'healing' } } },
  { id: 'oil', name: 'Oil of Slipperiness', kind: 'potion', qty: 1, rarity: 'uncommon', where: { at: 'unplaced' }, summary: 'Freedom of Movement for 8 hours.' },
];

export const defaultView: PlayView = {
  identity: {
    name: 'Chadwick VonBroson',
    nameLines: ['Chadwick', 'VonBroson'],
    player: 'Charlie',
    classes: [
      { name: 'Divine Soul', level: 1 },
      { name: 'Fighter', level: 1 },
      { name: 'Swashbuckler', level: 5 },
    ],
    level: 7,
    race: 'Shadar-kai',
    background: 'Rewarded',
    alignment: 'Chaotic Good',
    monogram: 'CV',
  },
  vitals: {
    ward: { name: 'Death Ward', effect: 'The first time you would drop to 0 hit points, you drop to 1 instead.' },
    hp: 70,
    hpMax: 70,
    tempHp: 0,
    ac: 21,
    acParts: [
      { label: 'Serpent Scale Armor', value: 14, term: 'serpent-scale' },
      { label: 'Dexterity', value: 4 },
      { label: 'Sentinel Shield', value: 2, term: 'sentinel-shield' },
      { label: 'Blessing of Protection', value: 1, term: 'blessing-protection' },
    ],
    shieldSpellBonus: 5,
    cloak: { name: 'Cloak of Displacement', term: 'cloak-displacement' },
    initiative: { id: 'initiative', label: 'Initiative', kind: 'initiative', bonus: 8, ability: 'DEX', advantage: 'Sentinel Shield', ...sum(8, [abil('DEX'), part('Rakish Audacity: Charisma modifier', scores.CHA[1]), stone]) },
    proficiencyBonus: 3,
    passives: [
      { label: 'Perception', value: 24 },
      { label: 'Insight', value: 16 },
      { label: 'Investigation', value: 14 },
    ],
    moveModes: [
      { id: 'foot', type: 'walk', name: 'On foot', speed: '30 ft', note: 'Walking' },
      { id: 'boots', type: 'fly', name: 'Shadow-Step Boots', speed: 'Fly 30 ft', note: 'Hover' },
      { id: 'pegasus', type: 'fly', name: 'Pegasus', speed: 'Fly 90 ft', note: 'Mounted' },
    ],
    moveMode: 'boots',
    spellSaveDc: 14,
    spellAttack: 6,
    concentrationOptions: [
      { id: 'bless', name: 'Bless' },
      { id: 'guidance', name: 'Guidance' },
      { id: 'wall-of-force', name: 'Wall of Force' },
      { id: 'greater-invis', name: 'Greater Invisibility' },
      { id: 'pass-without-trace', name: 'Pass without Trace' },
      { id: 'ring', name: 'Ring spell' },
    ],
    concentrationSave: { id: 'save:concentration', label: 'Concentration save', kind: 'save', bonus: saveBonus.CON[0], ability: 'CON', advantage: 'War Caster', ...saveParts('CON') },
    senses: [
      { name: 'Blindsight', range: '10 ft', source: 'Blind Fighting' },
      { name: 'Darkvision', range: '60 ft', source: 'Shadar-kai' },
    ],
  },
  states,
  pools: [
    { id: 'sorc', name: 'Sorcerer slots', max: 2, recharge: 'long rest', note: '1st level' },
    {
      id: 'ring',
      name: 'Ring of Spell Storing',
      max: 5,
      recharge: 'manual',
      term: 'ring-spell-storing',
      note: '5 spell levels',
      pips: [
        { label: 'S', title: 'Shield (1st level)' },
        { label: 'S', title: 'Shield (1st level)' },
        { label: 'S', title: 'Shield (1st level)' },
        { label: 'A', title: 'Absorb Elements (1st level)' },
        { label: 'B', title: 'Bless (1st level)' },
      ],
    },
    { id: 'lucky', name: 'Lucky', max: 3, recharge: 'long rest' },
    { id: 'raven', name: 'Raven Queen', max: 3, recharge: 'long rest', term: 'raven-queen' },
    { id: 'favored', name: 'Favored by the Gods', max: 1, recharge: 'short rest' },
    { id: 'wind', name: 'Second Wind', max: 1, recharge: 'short rest', term: 'second-wind' },
    { id: 'clockwork', name: 'Clockwork Amulet', max: 1, recharge: 'dawn' },
    { id: 'masque', name: 'Masque Charm', max: 1, recharge: 'sunset', term: 'masque-charm' },
  ],
  hitDice: [
    { die: 'd8', max: 5, source: 'Rogue' },
    { die: 'd10', max: 1, source: 'Fighter' },
    { die: 'd6', max: 1, source: 'Sorcerer' },
  ],
  abilities: (Object.keys(scores) as AbilityKey[]).map((key) => ({
    key,
    name: abilityNames[key],
    score: scores[key][0],
    mod: scores[key][1],
    roll: { id: `check:${key}`, label: `${abilityNames[key]} check`, kind: 'check', bonus: scores[key][1] + STONE, ability: key, parts: [abil(key), stone] },
  })),
  saves: (Object.keys(saveBonus) as AbilityKey[]).map((key) => ({
    key,
    name: abilityNames[key],
    proficient: saveBonus[key][1],
    roll: { id: `save:${key}`, label: `${abilityNames[key]} save`, kind: 'save', bonus: saveBonus[key][0], ability: key, ...saveParts(key) },
  })),
  saveNotes: ['Advantage on Constitution saves for concentration (War Caster)', 'Advantage against being charmed (Fey Ancestry)'],
  skills,
  tools: [
    { name: "Thieves' tools", note: 'Proficient', roll: thievesTools },
    { name: 'Herbalism kit', note: 'Trance', roll: { id: 'tool:herbalism-kit', label: 'Herbalism kit', kind: 'tool', bonus: 6, ability: 'WIS', ...sum(6, [abil('WIS'), part('Proficiency', PB), stone]) } },
    { name: "Poisoner's kit", note: 'Trance', roll: { id: 'tool:poisoners-kit', label: "Poisoner's kit", kind: 'tool', bonus: 6, ability: 'WIS', ...sum(6, [abil('WIS'), part('Proficiency', PB), stone]) } },
  ],
  attacks,
  bonusActions: [
    { id: 'steady-aim', name: 'Steady Aim', effect: 'Advantage on your next attack this turn. No movement before it; speed 0 after.', term: 'steady-aim' },
    { id: 'cunning-action', name: 'Cunning Action', effect: 'Dash, Disengage or Hide.', term: 'steady-aim', options: ['Dash', 'Disengage', 'Hide'] },
    { id: 'raven-queen', name: 'Raven Queen', effect: 'Teleport 30 ft. Resistance to all damage until your next turn.', term: 'raven-queen', poolId: 'raven' },
    { id: 'second-wind', name: 'Second Wind', effect: 'Regain 1d10 + 1 hit points.', term: 'second-wind', poolId: 'wind', heal: { terms: [{ count: 1, sides: 10, kind: 'healing', label: 'healing' }], flat: 1, type: 'healing' } },
  ],
  reactions: [
    {
      id: 'shield',
      name: 'Shield',
      school: 'abjuration',
      effect: '+5 AC until your next turn (AC 26). No damage from Magic Missile.',
      term: 'shield-spell',
      sources: [
        { id: 'shield-slot', kind: 'slot', label: 'Slot', count: 2, poolId: 'sorc' },
        { id: 'shield-ring', kind: 'ring', label: 'Ring', count: 3, poolId: 'ring' },
        { id: 'shield-scroll', kind: 'scroll', label: 'Scroll', count: 6, caveat: 'In the Bag of Holding: 1 action to retrieve' },
      ],
    },
    { id: 'uncanny-dodge', name: 'Uncanny Dodge', effect: 'Halve the damage of one attack that hits you, from an attacker you can see.', term: 'uncanny-dodge' },
    {
      id: 'absorb-elements',
      name: 'Absorb Elements',
      school: 'abjuration',
      effect: 'Resistance to acid, cold, fire, lightning or thunder until your next turn. +1d6 on your next melee hit.',
      term: 'absorb-elements',
      sources: [
        { id: 'absorb-slot', kind: 'slot', label: 'Slot', count: 2, poolId: 'sorc' },
        { id: 'absorb-ring', kind: 'ring', label: 'Ring', count: 1, poolId: 'ring' },
        { id: 'absorb-scroll', kind: 'scroll', label: 'Scroll', count: 4, caveat: 'In the Bag of Holding: 1 action to retrieve' },
      ],
    },
    { id: 'war-caster-oa', name: 'Opportunity attack', effect: 'A creature leaves your reach: cast Booming Blade at it (War Caster).', attackId: 'atk-oa' },
  ],
  // Each line restates a fact carried elsewhere in this file or in the rule cards (tooltips/rules.ts).
  features: [
    { name: 'Sneak Attack', brief: '3d6, once per turn', source: 'Rogue', term: 'sneak-attack' },
    { name: 'Rakish Audacity', brief: 'Sneak Attack alone in melee', source: 'Swashbuckler', term: 'sneak-attack' },
    { name: 'Fancy Footwork', brief: 'No opportunity attacks from your target', source: 'Swashbuckler', term: 'fancy-footwork' },
    { name: 'Cunning Action', brief: 'Dash, Disengage or Hide', source: 'Rogue', term: 'steady-aim' },
    { name: 'Steady Aim', brief: 'Advantage, speed 0', source: 'Rogue', term: 'steady-aim' },
    { name: 'Uncanny Dodge', brief: 'Halve one hit', source: 'Rogue', term: 'uncanny-dodge' },
    { name: 'Elven Accuracy', brief: '3d20 with advantage', source: 'Feat', term: 'elven-accuracy' },
    { name: 'War Caster', brief: 'Concentration, spell as opportunity attack', source: 'Feat' },
    { name: 'Lucky', brief: '3 luck points', source: 'Feat' },
    { name: 'Blind Fighting', brief: 'Blindsight 10 ft', source: 'Fighter' },
    { name: 'Second Wind', brief: '1d10 + 1 hit points', source: 'Fighter', term: 'second-wind' },
    { name: 'Favored by the Gods', brief: '+2d4 to a failed roll', source: 'Divine Soul' },
    { name: 'Blessing of the Raven Queen', brief: 'Teleport 30 ft, resistance', source: 'Shadar-kai', term: 'raven-queen' },
    { name: 'Fey Ancestry', brief: 'Advantage against charm', source: 'Shadar-kai' },
    { name: 'Blessing of Protection', brief: '+1 AC', source: 'Gift', term: 'blessing-protection' },
  ],
  rollBoosts: [
    { id: 'lucky', name: 'Lucky', poolId: 'lucky', kind: 'extra-d20', hotkey: 'U', appliesTo: ['attack', 'check', 'skill', 'tool', 'save', 'initiative'], effect: 'Roll one more d20 and choose which to use (PHB p. 167).' },
    { id: 'favored', name: 'Favored by the Gods', poolId: 'favored', kind: 'add-dice', onFailOnly: true, hotkey: 'G', dice: { count: 2, sides: 4 }, appliesTo: ['attack', 'save'], effect: 'After a failed save or a missed attack: add 2d4 to the total (XGtE p. 50).' },
  ],
  explore: {
    checks: [
      check('Stealth'),
      check('Perception'),
      check('Investigation'),
      { roll: thievesTools, name: "Thieves' tools", ability: 'DEX', rank: 1, use: 'Picking locks and disarming traps.' },
      check('Acrobatics'),
      check('Athletics'),
    ],
    kit: [
      { itemId: 'thieves-tools', name: "Thieves' Tools", detail: 'On the belt' },
      { itemId: 'rope', name: 'Silk Rope, 100 ft', detail: '2 hit points; burst with a DC 17 Strength check.', where: 'Bag of Holding' },
      { itemId: 'hook', name: 'Grappling Hook', detail: '', where: 'Bag of Holding' },
      { itemId: 'crowbar', name: 'Crowbar', detail: 'Advantage on Strength checks where its leverage applies.', where: 'Bag of Holding' },
      { itemId: 'mirror', name: 'Steel Mirror', detail: '', where: 'Bag of Holding' },
      { itemId: 'bearings', name: 'Ball Bearings', detail: 'Action: cover a 10 ft square. DC 10 Dexterity save or fall prone.', where: 'Bag of Holding' },
    ],
    guidance: { id: 'guidance', name: 'Guidance', effect: '+1d4 to one ability check within 1 minute. Action, touch, concentration.' },
  },
  social: {
    checks: [check('Persuasion'), check('Deception'), check('Insight'), check('Intimidation'), check('Performance')],
    kit: [
      { itemId: 'masque', name: 'Masque Charm', detail: 'Disguise Self once per sunset: 1 hour, no concentration.', term: 'masque-charm' },
      { itemId: 'shiftweave', name: 'Shiftweave', detail: 'Bonus action: Waterdeep Noble, Acq Inc Suit, Watch Uniform, Dockworker Cloak, Planar Travel Gear.', term: 'shiftweave' },
      { itemId: 'kit-disguise', name: 'Disguise Kit', detail: 'Proficient', where: 'Bag of Holding' },
      { itemId: 'kit-forgery', name: 'Forgery Kit', detail: 'Proficient', where: 'Bag of Holding' },
    ],
    languages: ['Common', 'Elvish', "Thieves' Cant", 'Abyssal', 'Celestial', 'Primordial (Auran)', 'Undercommon'],
    role: { title: 'Field Operative / Decisionist', place: 'Acquisitions Incorporated, Waterdeep Franchise' },
    traits: [
      { label: 'Personality', text: 'Cool-headed duelist; treats lethal planar crises like billable corporate fieldwork.' },
      { label: 'Ideals', text: 'Freedom & Leverage — Outsmart tyrants and planar bullies; read the fine print so nobody owns you.' },
      { label: 'Bonds', text: 'Waterdeep franchise ambitions and the scattered law-forged pieces of the Rod.' },
      { label: 'Flaws', text: 'Never backs down from outwitting a room that thinks one elf is outnumbered.' },
    ],
  },
  quickItemIds: ['potion-healing', 'potion-superior', 'potion-invuln', 'antitoxin', 'oil', 'tat-ward'],
  inventory: {
    items,
    stashes: ['Waterdeep stable'],
    wornLabel: 'On Chadwick',
    carryCapacity: 120,
    flight: { item: 'Shadow-Step Boots', rule: 'Flight needs your load within your carrying capacity.' },
    attunement: { max: 3 },
    bodyWeight: 190,
  },
};
