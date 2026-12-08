/**
 * Complete 2014–2023 Multi-Book D&D 5e Catalog & Multiclass Character Forge Engine.
 *
 * Covers official options across PHB, XGtE, TCoE, SCAG, MPMM (Volo's/MToF), ERLW (Eberron),
 * FTD (Fizban's), VRGtR (Ravenloft), SCC (Strixhaven), EGtW (Wildemount), AAG (Spelljammer),
 * BGG (Bigby's), DSotDQ (Dragonlance), SatO (Planescape), MOoT (Theros), GGR (Ravnica),
 * AI (Acquisitions Inc.), and DMG — PLUS unrestricted Custom / Homebrew entries everywhere.
 */
import { CLASS_CATALOG, classInfo, classRecord } from './classes';
import {
  ARTIFICER_INFUSIONS,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  SHOP_CATALOG,
  buildItemFromShop,
  choiceOptionToFeature,
  classRuleFor,
  makeGoldCoinItem,
  xpForLevel,
} from './builder5e';
import { SRD_SKILLS, computeSpellSlots } from './srd5e';
import {
  SUBCLASS_BONUS_SPELLS,
  classFeaturesUpTo,
  maxLearnableSpellLevelFor,
  spellListClassesFor,
  warlockArcanumLevels,
} from './classRoadmap5e';
import { SCHEMA_VERSION } from '../types';
import type {
  AbilityKey,
  AttackEntry,
  Character,
  CharacterClass,
  DamageType,
  Effect,
  Feature,
  HitDieSize,
  Identity,
  Item,
  ProfRank,
  ResourcePool,
  SkillKey,
  Spell,
} from '../types';

export type BookCode =
  | 'PHB'
  | 'XGtE'
  | 'TCoE'
  | 'SCAG'
  | 'MPMM'
  | 'ERLW'
  | 'FTD'
  | 'VRGtR'
  | 'SCC'
  | 'EGtW'
  | 'AAG'
  | 'BGG'
  | 'DSotDQ'
  | 'SatO'
  | 'MOoT'
  | 'GGR'
  | 'AI'
  | 'DMG'
  | 'Homebrew';

export interface SubclassEntry {
  name: string;
  book: BookCode;
  brief: string;
}

/** All 13 official 5e classes × 124+ official 2014–2023 subclasses. */
export const SUBCLASS_CATALOG: Record<string, readonly SubclassEntry[]> = {
  Artificer: [
    { name: 'Alchemist', book: 'TCoE', brief: 'Experimental elixirs, alchemical savant healing & acid/poison/fire boosts.' },
    { name: 'Armorer', book: 'TCoE', brief: 'Arcane Power Armor switching between Guardian thunder gauntlets & Infiltrator stealth.' },
    { name: 'Artillerist', book: 'TCoE', brief: 'Deployable Eldritch Cannon (Flamethrower, Force Ballista, or Protector temp HP).' },
    { name: 'Battle Smith', book: 'TCoE', brief: 'INT-based magic weapon attacks, martial weapons, and Steel Defender companion.' },
  ],
  Barbarian: [
    { name: 'Path of the Berserker', book: 'PHB', brief: 'Frenzy bonus-action weapon attacks and Mindless Rage charm/fear immunity.' },
    { name: 'Path of the Totem Warrior', book: 'PHB', brief: 'Spirit animal totems (Bear all-but-psychic resistance, Wolf pack advantage, Eagle dash).' },
    { name: 'Path of the Battlerager', book: 'SCAG', brief: 'Spiked armor brawling, grapple damage, and reckless temp HP.' },
    { name: 'Path of the Ancestral Guardian', book: 'XGtE', brief: 'Spectral ancestors impose disadvantage and half damage on foes attacking allies.' },
    { name: 'Path of the Storm Herald', book: 'XGtE', brief: 'Raging elemental aura of Desert fire, Sea lightning, or Tundra frost temp HP.' },
    { name: 'Path of the Zealot', book: 'XGtE', brief: 'Bonus radiant/necrotic divine fury strikes and free resurrection.' },
    { name: 'Path of the Beast', book: 'TCoE', brief: 'Manifest natural bite, claws, or defensive tail weapons while raging.' },
    { name: 'Path of Wild Magic', book: 'TCoE', brief: 'Surging chaotic magic table on rage and slot-restoring Bolstering Magic.' },
    { name: 'Path of the Giant', book: 'BGG', brief: 'Grow to Large/Huge size with elemental cleaver thrown weapons and mighty toss.' },
  ],
  Bard: [
    { name: 'College of Lore', book: 'PHB', brief: 'Cutting Words reaction penalty, 3 bonus skills, and early Additional Magical Secrets.' },
    { name: 'College of Valor', book: 'PHB', brief: 'Medium armor, shields, martial weapons, Extra Attack, and Combat Inspiration.' },
    { name: 'College of Glamour', book: 'XGtE', brief: 'Mantle of Inspiration temp HP & free repositioning plus Fey charm performance.' },
    { name: 'College of Swords', book: 'XGtE', brief: 'Blade Flourishes (Defensive, Mobile, Slashing), fighting style, and Extra Attack.' },
    { name: 'College of Whispers', book: 'XGtE', brief: 'Psychic Blades burst damage and covert identity-stealing shadows.' },
    { name: 'College of Creation', book: 'TCoE', brief: 'Mote of Potential inspiration upgrades and animating objects via Song of Creation.' },
    { name: 'College of Eloquence', book: 'TCoE', brief: 'Silver Tongue floor of 10 on Persuasion/Deception and Unsettling Words save penalty.' },
    { name: 'College of Spirits', book: 'VRGtR', brief: 'Spiritual Focus spellcasting and eerie Tales from Beyond rolled on your inspiration die.' },
  ],
  Cleric: [
    { name: 'Knowledge Domain', book: 'PHB', brief: 'Double proficiency in lore skills and Channel Divinity instant skill/tool mastery.' },
    { name: 'Life Domain', book: 'PHB', brief: 'Heavy armor and amplified healing spells plus Preserve Life AoE recovery.' },
    { name: 'Light Domain', book: 'PHB', brief: 'Warding Flare disadvantage reaction, Radiance of the Dawn, and fiery blasting spells.' },
    { name: 'Nature Domain', book: 'PHB', brief: 'Heavy armor, druid cantrip, and Dampen Elements reaction resistance.' },
    { name: 'Tempest Domain', book: 'PHB', brief: 'Heavy armor, martial weapons, and maximized thunder/lightning Channel Divinity.' },
    { name: 'Trickery Domain', book: 'PHB', brief: 'Blessing of the Trickster stealth boost, Invoke Duplicity illusion, and stealth spells.' },
    { name: 'War Domain', book: 'PHB', brief: 'Heavy armor, bonus-action War Priest attacks, and +10 Guided Strike Channel Divinity.' },
    { name: 'Death Domain', book: 'DMG', brief: 'Twinned Reaper necromancy cantrips and Touch of Death necrotic burst.' },
    { name: 'Arcana Domain', book: 'SCAG', brief: 'Wizard cantrips, Arcane Abjuration, and Spell Breaker dispelling heals.' },
    { name: 'Forge Domain', book: 'XGtE', brief: 'Heavy armor, Blessing of the Forge +1 weapon/armor, and fire resistance.' },
    { name: 'Grave Domain', book: 'XGtE', brief: 'Max healing on 0 HP allies, Path to the Grave vulnerability curse, and crit negation.' },
    { name: 'Order Domain', book: 'TCoE', brief: 'Heavy armor and Voice of Authority granting allies immediate reaction weapon attacks.' },
    { name: 'Peace Domain', book: 'TCoE', brief: 'Emboldening Bond (+1d4 to attacks/checks/saves) and Protective Bond damage sharing.' },
    { name: 'Twilight Domain', book: 'TCoE', brief: '300 ft sharable Darkvision, initiative advantage, heavy armor, and Twilight Sanctuary temp HP.' },
  ],
  Druid: [
    { name: 'Circle of the Land', book: 'PHB', brief: 'Bonus terrain circle spells and Natural Recovery short-rest spell slot recharge.' },
    { name: 'Circle of the Moon', book: 'PHB', brief: 'Bonus-action high-CR Combat Wild Shape and elemental forms.' },
    { name: 'Circle of Dreams', book: 'XGtE', brief: 'Balm of the Summer Court ranged bonus-action healing dice and fey rest wards.' },
    { name: 'Circle of the Shepherd', book: 'XGtE', brief: 'Hawk/Bear/Unicorn Spirit Totem auras empowering summoned beasts and allies.' },
    { name: 'Circle of Spores', book: 'TCoE', brief: 'Symbiotic Entity temp HP, halo of spores necrotic aura, and fungal zombies.' },
    { name: 'Circle of Stars', book: 'TCoE', brief: 'Free Guiding Bolt casts and Starry Form (Archer bolt, Chalice heal, Dragon concentration).' },
    { name: 'Circle of Wildfire', book: 'TCoE', brief: 'Summonable Wildfire Spirit with AoE fiery teleportation and fire/heal boosts.' },
  ],
  Fighter: [
    { name: 'Champion', book: 'PHB', brief: 'Expanded critical hit range (19–20), Remarkable Athlete, and extra fighting style.' },
    { name: 'Battle Master', book: 'PHB', brief: 'Short-rest Superiority Dice fueling tactical combat maneuvers (Precision, Riposte, Trip).' },
    { name: 'Eldritch Knight', book: 'PHB', brief: 'Abjuration/Evocation Wizard third-caster with Weapon Bond and War Magic.' },
    { name: 'Purple Dragon Knight', book: 'SCAG', brief: 'Banneret leadership extending Second Wind, Action Surge, and Indomitable to allies.' },
    { name: 'Arcane Archer', book: 'XGtE', brief: 'Short-rest Arcane Shots infusing arrows with grasping vines, shadow, or banishment.' },
    { name: 'Cavalier', book: 'XGtE', brief: 'Unwavering Mark frontline lockdown, mounted mastery, and Warding Maneuver.' },
    { name: 'Samurai', book: 'XGtE', brief: 'Fighting Spirit bonus-action advantage + temp HP and Wisdom save proficiency.' },
    { name: 'Echo Knight', book: 'EGtW', brief: 'Manifest a shadow Echo to attack, swap positions, and make extra melee strikes from its space.' },
    { name: 'Psi Warrior', book: 'TCoE', brief: 'Psionic Energy Dice for protective shields, telekinetic strikes, and leaping.' },
    { name: 'Rune Knight', book: 'TCoE', brief: 'Giant’s Might growth + bonus damage and inscribed Giant Runes (Cloud, Fire, Stone, Storm).' },
  ],
  Monk: [
    { name: 'Way of the Open Hand', book: 'PHB', brief: 'Flurry of Blows knockdowns/pushes, Wholeness of Body heal, and Quivering Palm.' },
    { name: 'Way of Shadow', book: 'PHB', brief: 'Ki-cast Darkness, Pass without Trace, Silence, and dim-light Shadow Step.' },
    { name: 'Way of the Four Elements', book: 'PHB', brief: 'Spend Ki to channel elemental disciplines and sweeping spell-like strikes.' },
    { name: 'Way of the Long Death', book: 'SCAG', brief: 'Touch of Death temp HP on kills, Hour of Reaping fear, and Mastery of Death.' },
    { name: 'Way of the Drunken Master', book: 'XGtE', brief: 'Free Disengage +10 ft speed on Flurry of Blows and redirecting missed attacks.' },
    { name: 'Way of the Kensei', book: 'XGtE', brief: 'Master chosen martial weapons as Monk weapons with Agile Parry +2 AC.' },
    { name: 'Way of the Sun Soul', book: 'XGtE', brief: '30 ft Radiant Sun Bolt ranged attacks and Searing Arc Strike.' },
    { name: 'Way of the Astral Self', book: 'TCoE', brief: 'WIS-based 10 ft spectral Arms of the Astral Self and mystical visage senses.' },
    { name: 'Way of Mercy', book: 'TCoE', brief: 'Hand of Healing and Hand of Harm (poisoned rider) woven directly into Flurry of Blows.' },
    { name: 'Way of the Ascendant Dragon', book: 'FTD', brief: 'Elemental unarmed strikes, Breath of the Dragon cones, and unfurling spectral wings.' },
  ],
  Paladin: [
    { name: 'Oath of Devotion', book: 'PHB', brief: 'Sacred Weapon (+CHA to hit), charm immunity aura, and classic radiant protection.' },
    { name: 'Oath of the Ancients', book: 'PHB', brief: 'Aura of Warding halving all spell damage and nature-bound ensnaring strikes.' },
    { name: 'Oath of Vengeance', book: 'PHB', brief: 'Vow of Enmity advantage, Hunter’s Mark, Misty Step, and relentless pursuit.' },
    { name: 'Oathbreaker', book: 'DMG', brief: 'Dreadful Aspect fear, Control Undead, and Aura of Hate (+CHA melee damage).' },
    { name: 'Oath of the Crown', book: 'SCAG', brief: 'Champion Challenge taunts, Turn the Tide heal, and Divine Allegiance intercept.' },
    { name: 'Oath of Conquest', book: 'XGtE', brief: 'Conquering Presence fear paired with Aura of Conquest locking frightened foes at 0 speed.' },
    { name: 'Oath of Redemption', book: 'XGtE', brief: 'Rebuke the Violent reflecting damage and Aura of the Guardian ally interception.' },
    { name: 'Oath of Glory', book: 'TCoE', brief: 'Inspiring Smite temp HP, athletic prowess, and Aura of Alacrity +10 ft speed.' },
    { name: 'Oath of the Watchers', book: 'TCoE', brief: 'Mental save advantage and Aura of the Sentinel adding Proficiency Bonus to party initiative.' },
  ],
  Ranger: [
    { name: 'Hunter', book: 'PHB', brief: 'Colossus Slayer (+1d8), Horde Breaker, Multiattack Defense, and Volley/Whirlwind.' },
    { name: 'Beast Master', book: 'PHB', brief: 'Primal Companion (Beast of Land/Sky/Sea — TCoE) acting on your bonus action.' },
    { name: 'Gloom Stalker', book: 'XGtE', brief: '+WIS to initiative, Dread Ambusher Turn-1 extra attack (+1d8), and invisible to Darkvision.' },
    { name: 'Horizon Walker', book: 'XGtE', brief: 'Planar Warrior force conversion + bonus dice, Misty Step, and Distant Strike teleports.' },
    { name: 'Monster Slayer', book: 'XGtE', brief: 'Slayer’s Prey extra d6, Hunter’s Sense weakness analysis, and anti-caster counters.' },
    { name: 'Fey Wanderer', book: 'TCoE', brief: 'Dreadful Strikes psychic damage, +WIS to Charisma checks, and Beguiling Twist.' },
    { name: 'Swarmkeeper', book: 'TCoE', brief: 'Gathered Swarm adds 1d6 piercing, forced 15 ft push, or 5 ft free reposition every turn.' },
    { name: 'Drakewarden', book: 'FTD', brief: 'Elemental Drake Companion scaling from tactical striker to flying draconic mount.' },
  ],
  Rogue: [
    { name: 'Thief', book: 'PHB', brief: 'Fast Hands bonus-action item use, Second-Story Work climbing, and Use Magic Device.' },
    { name: 'Assassin', book: 'PHB', brief: 'Advantage vs unacted foes and automatic critical hits against surprised targets.' },
    { name: 'Arcane Trickster', book: 'PHB', brief: 'Illusion/Enchantment Wizard third-caster with invisible Mage Hand Legerdemain.' },
    { name: 'Mastermind', book: 'XGtE', brief: '30 ft Bonus Action Help for allies and master of disguise, accents, and intrigue.' },
    { name: 'Swashbuckler', book: 'XGtE', brief: 'Fancy Footwork free disengage, +CHA to initiative, and solo 1v1 Rakish Audacity Sneak Attack.' },
    { name: 'Inquisitive', book: 'XGtE', brief: 'Ear for Deceit floor and Insightful Fighting unlocking Sneak Attack on any marked foe.' },
    { name: 'Scout', book: 'XGtE', brief: 'Skirmisher reaction retreat without opportunity attacks plus Nature & Survival Expertise.' },
    { name: 'Phantom', book: 'TCoE', brief: 'Wails from the Grave cleave necrotic Sneak Attack and Whispers of the Dead floating proficiency.' },
    { name: 'Soulknife', book: 'TCoE', brief: 'Psychic Blades (no weapon needed), Psi-Bolstered Knack skill boosts, and party telepathy.' },
  ],
  Sorcerer: [
    { name: 'Draconic Bloodline', book: 'PHB', brief: '+1 HP/level, natural 13+DEX draconic scales, and elemental affinity bonus damage.' },
    { name: 'Wild Magic', book: 'PHB', brief: 'Tides of Chaos on-demand advantage, Bend Luck ±1d4 reaction, and Wild Magic Surges.' },
    { name: 'Storm Sorcery', book: 'XGtE', brief: 'Tempestuous Magic 10 ft no-OA flight on spell cast and thunder/lightning heart.' },
    { name: 'Divine Soul', book: 'XGtE', brief: 'Full Cleric spell list access plus Favored by the Gods (+2d4 short-rest clutch save/attack).' },
    { name: 'Shadow Magic', book: 'XGtE', brief: '120 ft Darkvision, Strength of the Grave death defiance, and Hound of Ill Omen.' },
    { name: 'Aberrant Mind', book: 'TCoE', brief: 'Expanded psionic spell list, silent Psionic Sorcery casting, and telepathic speech.' },
    { name: 'Clockwork Soul', book: 'TCoE', brief: 'Expanded abjuration/transmutation list, Restore Balance cancelling adv/dis, and Bastion of Law.' },
    { name: 'Lunar Sorcery', book: 'DSotDQ', brief: 'Phase-shifting Full/New/Crescent moon bonus spells and discounted Metamagic.' },
  ],
  Warlock: [
    { name: 'The Archfey', book: 'PHB', brief: 'Fey Presence charm/fear burst, Misty Escape vanish reaction, and fey illusions.' },
    { name: 'The Fiend', book: 'PHB', brief: 'Dark One’s Blessing temp HP on kills, Dark One’s Own Luck +1d10, and Fireball.' },
    { name: 'The Great Old One', book: 'PHB', brief: 'Awakened Mind 30 ft telepathy, Entropic Ward disadvantage, and psychic shielding.' },
    { name: 'The Undying', book: 'SCAG', brief: 'Spare the Dying, Defy Death recovery, and undead ward.' },
    { name: 'The Celestial', book: 'XGtE', brief: 'Bonus-action Healing Light d6 pool, Sacred Flame/Light cantrips, and Cleric spells.' },
    { name: 'The Hexblade', book: 'XGtE', brief: 'Medium armor, shields, martial weapons using CHA, and 19–20 crit Hexblade’s Curse.' },
    { name: 'The Fathomless', book: 'TCoE', brief: 'Bonus-action Tentacle of the Deeps (slow + cold damage), swim speed, and defensive coil.' },
    { name: 'The Genie', book: 'TCoE', brief: 'Dao/Djinni/Efreeti/Marid elemental vessel sanctuary, +PB bonus elemental damage, and flight.' },
    { name: 'The Undead', book: 'VRGtR', brief: 'Form of Dread temp HP + fright on hit + fear immunity, and Grave Touched extra necrotic die.' },
  ],
  Wizard: [
    { name: 'School of Abjuration', book: 'PHB', brief: 'Rechargeable Arcane Ward HP barrier and +PB bonus to Counterspell/Dispel Magic.' },
    { name: 'School of Conjuration', book: 'PHB', brief: 'Benign Transposition teleports and unbreakable concentration on conjuration spells.' },
    { name: 'School of Divination', book: 'PHB', brief: 'Portent pre-rolled d20s replacing any seen attack, save, or check before rolling.' },
    { name: 'School of Enchantment', book: 'PHB', brief: 'Hypnotic Gaze lockdown, Instinctive Charm deflection, and Split Enchantment.' },
    { name: 'School of Evocation', book: 'PHB', brief: 'Sculpt Spells protecting allies from AoE blasts and Empowered Evocation (+INT damage).' },
    { name: 'School of Illusion', book: 'PHB', brief: 'Improved Minor Illusion, Malleable Illusions, and Illusory Reality.' },
    { name: 'School of Necromancy', book: 'PHB', brief: 'Grim Harvest life drain and enhanced Undead Thralls with bonus HP and damage.' },
    { name: 'School of Transmutation', book: 'PHB', brief: 'Transmuter’s Stone granting CON save proficiency, speed, darkvision, or resistance.' },
    { name: 'Bladesinging', book: 'TCoE', brief: 'Bladesong (+INT AC, +10 ft speed, +INT concentration) and cantrip-weaving Extra Attack.' },
    { name: 'War Magic', book: 'XGtE', brief: 'Arcane Deflection (+2 AC / +4 save reaction) and Tactical Wit (+INT to initiative).' },
    { name: 'Order of Scribes', book: 'TCoE', brief: 'Damage-type swapping Awakened Spellbook, rapid rituals, and remote Manifest Mind casting.' },
    { name: 'Chronurgy Magic', book: 'EGtW', brief: '+INT to initiative, Chronal Shift reroll reaction, and Arcane Abeyance spell bead.' },
    { name: 'Graviturgy Magic', book: 'EGtW', brief: 'Adjust Density weight manipulation and Gravity Well forced spell repositioning.' },
  ],
};

export interface RaceClassicAsi {
  fixed?: Partial<Record<AbilityKey, number>>;
  /** e.g. Human (+1 to all 6). */
  all?: number;
  /** e.g. Half-Elf (+1 to 2 others), Variant Human (+1 to 2), Custom Lineage (+2 to 1). */
  choose?: { count: number; amount: number; exclude?: AbilityKey[] };
}

export interface RaceEntry {
  id: string;
  name: string;
  book: BookCode;
  walkSpeed: number;
  flySpeed?: number;
  swimSpeed?: number;
  climbSpeed?: number;
  darkvision?: number;
  resistances?: DamageType[];
  languages: string[];
  hpPerLevel?: number;
  traits: string[];
  /** Classic 2014 PHB / pre-MPMM racial ability increases when Tasha's Custom Origin is OFF. */
  classicAsi?: RaceClassicAsi;
  /** True for post-TCoE / MPMM / VRGtR / FTD / AAG races whose printed rule IS +2/+1 or +1/+1/+1. */
  flexibleByDefault?: boolean;
  /** Variant Human & Custom Lineage grant 1 bonus Feat at Level 1. */
  grantsBonusFeat?: boolean;
  /** Automatic fixed skill proficiencies granted by this race (e.g. Elf -> Perception). */
  grantsSkills?: SkillKey[];
  /** Additional chosen skill proficiencies granted by this race (e.g. Half-Elf -> 2, Variant Human -> 1). */
  bonusSkillCount?: number;
  /** Natural Armor AC calculation (active whenever not wearing armor). */
  naturalAc?: { base: number; dexCap: number | null; ability?: AbilityKey; allowsShield?: boolean };
  /** Racial innate spells unlocked by character level. */
  innateSpells?: { id: string; minLevel: number }[];
  /** Signature limited-use racial resource pool. */
  racialResource?: { id: string; name: string; max: number | 'pb'; recharge: 'short' | 'long' };
}

/** 52 official 2014–2023 races & lineages across all major sourcebooks with full 5e mechanical metadata. */
export const RACE_CATALOG: readonly RaceEntry[] = [
  // PHB Classics
  {
    id: 'human',
    name: 'Human',
    book: 'PHB',
    walkSpeed: 30,
    languages: ['Common', 'One Extra'],
    classicAsi: { all: 1 },
    traits: ['Versatile (+1 to all six ability scores in classic PHB, or Tasha’s flexible bonuses).'],
  },
  {
    id: 'variant-human',
    name: 'Human (Variant)',
    book: 'PHB',
    walkSpeed: 30,
    languages: ['Common', 'One Extra'],
    classicAsi: { choose: { count: 2, amount: 1 } },
    grantsBonusFeat: true,
    bonusSkillCount: 1,
    traits: ['+1 to two different scores, 1 Bonus Skill Proficiency, and 1 Bonus Feat at Level 1.'],
  },
  {
    id: 'custom-lineage',
    name: 'Custom Lineage',
    book: 'TCoE',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'One Extra'],
    classicAsi: { choose: { count: 1, amount: 2 } },
    flexibleByDefault: true,
    grantsBonusFeat: true,
    traits: ['+2 to one ability score, 1 Bonus Feat at Level 1, and Darkvision 60 ft (or 1 Skill).'],
  },
  {
    id: 'high-elf',
    name: 'Elf (High)',
    book: 'PHB',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Elvish', 'One Extra'],
    classicAsi: { fixed: { DEX: 2, INT: 1 } },
    grantsSkills: ['perception'],
    traits: ['Fey Ancestry (adv vs charm, sleep immune), Trance, Keen Senses (Perception), 1 Wizard Cantrip.'],
  },
  {
    id: 'wood-elf',
    name: 'Elf (Wood)',
    book: 'PHB',
    walkSpeed: 35,
    darkvision: 60,
    languages: ['Common', 'Elvish'],
    classicAsi: { fixed: { DEX: 2, WIS: 1 } },
    grantsSkills: ['perception'],
    traits: ['Fleet of Foot (35 ft), Mask of the Wild, Keen Senses (Perception), Fey Ancestry, Trance.'],
  },
  {
    id: 'drow',
    name: 'Elf (Drow)',
    book: 'PHB',
    walkSpeed: 30,
    darkvision: 120,
    languages: ['Common', 'Elvish'],
    classicAsi: { fixed: { DEX: 2, CHA: 1 } },
    grantsSkills: ['perception'],
    innateSpells: [
      { id: 'faerie-fire', minLevel: 3 },
      { id: 'darkness', minLevel: 5 },
    ],
    traits: ['Superior Darkvision 120 ft, Keen Senses (Perception), Drow Magic (Dancing Lights, Faerie Fire Lv 3, Darkness Lv 5), Fey Ancestry.'],
  },
  {
    id: 'shadar-kai',
    name: 'Elf (Shadar-kai)',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    resistances: ['necrotic'],
    languages: ['Common', 'Elvish'],
    flexibleByDefault: true,
    grantsSkills: ['perception'],
    racialResource: { id: 'blessing-raven-queen', name: 'Blessing of the Raven Queen', max: 'pb', recharge: 'long' },
    traits: ['Blessing of the Raven Queen (PB/long 30 ft bonus teleport + resistance to all damage), Necrotic Resistance, Keen Senses, Trance (2 floating profs).'],
  },
  {
    id: 'eladrin',
    name: 'Elf (Eladrin)',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Elvish'],
    flexibleByDefault: true,
    grantsSkills: ['perception'],
    racialResource: { id: 'fey-step', name: 'Fey Step', max: 'pb', recharge: 'long' },
    traits: ['Fey Step (PB/long 30 ft bonus teleport with seasonal Autumn/Winter/Spring/Summer effect), Keen Senses, Trance.'],
  },
  {
    id: 'sea-elf',
    name: 'Elf (Sea)',
    book: 'MPMM',
    walkSpeed: 30,
    swimSpeed: 30,
    darkvision: 60,
    resistances: ['cold'],
    languages: ['Common', 'Elvish', 'Aquan'],
    flexibleByDefault: true,
    grantsSkills: ['perception'],
    traits: ['Child of the Sea (30 ft swim, amphibious, Cold Resistance), Keen Senses, Trance.'],
  },
  {
    id: 'astral-elf',
    name: 'Elf (Astral)',
    book: 'AAG',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Elvish'],
    flexibleByDefault: true,
    grantsSkills: ['perception'],
    racialResource: { id: 'starlight-step', name: 'Starlight Step', max: 'pb', recharge: 'long' },
    traits: ['Starlight Step (PB/long 30 ft bonus teleport), Astral Fire cantrip, Keen Senses, Astral Trance.'],
  },
  {
    id: 'half-elf',
    name: 'Half-Elf',
    book: 'PHB',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Elvish', 'One Extra'],
    classicAsi: { fixed: { CHA: 2 }, choose: { count: 2, amount: 1, exclude: ['CHA'] } },
    bonusSkillCount: 2,
    traits: ['+2 CHA & +1 to two other scores (classic), Fey Ancestry (adv vs charm), Skill Versatility (+2 skills).'],
  },
  {
    id: 'hill-dwarf',
    name: 'Dwarf (Hill)',
    book: 'PHB',
    walkSpeed: 25,
    darkvision: 60,
    resistances: ['poison'],
    hpPerLevel: 1,
    languages: ['Common', 'Dwarvish'],
    classicAsi: { fixed: { CON: 2, WIS: 1 } },
    traits: ['Dwarven Toughness (+1 max HP per level), Dwarven Resilience (poison res & save adv), Stonecunning.'],
  },
  {
    id: 'mountain-dwarf',
    name: 'Dwarf (Mountain)',
    book: 'PHB',
    walkSpeed: 25,
    darkvision: 60,
    resistances: ['poison'],
    languages: ['Common', 'Dwarvish'],
    classicAsi: { fixed: { STR: 2, CON: 2 } },
    traits: ['+2 STR & +2 CON (classic), Dwarven Armor Training (light/medium armor), Dwarven Resilience (poison res).'],
  },
  {
    id: 'duergar',
    name: 'Duergar',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 120,
    resistances: ['poison'],
    languages: ['Common', 'Dwarvish', 'Undercommon'],
    flexibleByDefault: true,
    innateSpells: [{ id: 'invisibility', minLevel: 5 }],
    traits: ['120 ft Darkvision, Duergar Magic (Enlarge/Reduce Lv 3, Invisibility Lv 5), adv vs charm/stun/paralyze/poison.'],
  },
  {
    id: 'lightfoot-halfling',
    name: 'Halfling (Lightfoot)',
    book: 'PHB',
    walkSpeed: 25,
    languages: ['Common', 'Halfling'],
    classicAsi: { fixed: { DEX: 2, CHA: 1 } },
    traits: ['Lucky (reroll nat 1s), Brave (adv vs frightened), Halfling Nimbleness, Naturally Stealthy.'],
  },
  {
    id: 'stout-halfling',
    name: 'Halfling (Stout)',
    book: 'PHB',
    walkSpeed: 25,
    resistances: ['poison'],
    languages: ['Common', 'Halfling'],
    classicAsi: { fixed: { DEX: 2, CON: 1 } },
    traits: ['Lucky (reroll nat 1s), Brave, Stout Resilience (poison resistance & save adv).'],
  },
  {
    id: 'tiefling',
    name: 'Tiefling (Asmodeus / Bloodline)',
    book: 'PHB',
    walkSpeed: 30,
    darkvision: 60,
    resistances: ['fire'],
    languages: ['Common', 'Infernal'],
    classicAsi: { fixed: { CHA: 2, INT: 1 } },
    innateSpells: [{ id: 'darkness', minLevel: 5 }],
    traits: ['Hellish Resistance (fire), Infernal Legacy (Thaumaturgy, Hellish Rebuke Lv 3, Darkness Lv 5).'],
  },
  {
    id: 'dragonborn-chromatic',
    name: 'Dragonborn (Chromatic / PHB)',
    book: 'FTD',
    walkSpeed: 30,
    resistances: ['fire'],
    languages: ['Common', 'Draconic'],
    classicAsi: { fixed: { STR: 2, CHA: 1 } },
    flexibleByDefault: true,
    racialResource: { id: 'breath-weapon', name: 'Breath Weapon', max: 'pb', recharge: 'long' },
    traits: ['Attack-replacement Breath Weapon (PB/long), Elemental Resistance, Chromatic Warding immunity (Lv 5).'],
  },
  {
    id: 'dragonborn-gem',
    name: 'Dragonborn (Gem)',
    book: 'FTD',
    walkSpeed: 30,
    resistances: ['force'],
    languages: ['Common', 'Draconic'],
    flexibleByDefault: true,
    racialResource: { id: 'breath-weapon', name: 'Gem Breath Weapon', max: 'pb', recharge: 'long' },
    traits: ['Psionic Mind telepathy (30 ft), Gem Breath Weapon, Gem Flight (30 ft hover 1 min/long at Lv 5).'],
  },
  {
    id: 'dragonborn-metallic',
    name: 'Dragonborn (Metallic)',
    book: 'FTD',
    walkSpeed: 30,
    resistances: ['lightning'],
    languages: ['Common', 'Draconic'],
    flexibleByDefault: true,
    racialResource: { id: 'breath-weapon', name: 'Metallic Breath', max: 'pb', recharge: 'long' },
    traits: ['Elemental Breath Weapon, Enervating/Repulsion Metallic Breath at Lv 5.'],
  },
  {
    id: 'half-orc',
    name: 'Half-Orc',
    book: 'PHB',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Orc'],
    classicAsi: { fixed: { STR: 2, CON: 1 } },
    grantsSkills: ['intimidation'],
    racialResource: { id: 'relentless-endurance', name: 'Relentless Endurance', max: 1, recharge: 'long' },
    traits: ['Relentless Endurance (drop to 1 HP once/long), Savage Attacks (+1 extra crit weapon die), Menacing (Intimidation).'],
  },
  {
    id: 'forest-gnome',
    name: 'Gnome (Forest / Rock)',
    book: 'PHB',
    walkSpeed: 25,
    darkvision: 60,
    languages: ['Common', 'Gnomish'],
    classicAsi: { fixed: { INT: 2, DEX: 1 } },
    innateSpells: [{ id: 'minor-illusion', minLevel: 1 }],
    traits: ['Gnome Cunning (advantage on INT, WIS, CHA saves vs magic), Minor Illusion or Artificer’s Lore.'],
  },
  {
    id: 'deep-gnome',
    name: 'Deep Gnome (Svirfneblin)',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 120,
    languages: ['Common', 'Gnomish', 'Undercommon'],
    flexibleByDefault: true,
    innateSpells: [{ id: 'disguise-self', minLevel: 3 }],
    traits: ['120 ft Darkvision, Gift of the Svirfneblin (Disguise Self, Nondetection), Svirfneblin Camouflage, Magic Save Adv.'],
  },
  // MPMM / Volo's / MToF
  {
    id: 'aasimar',
    name: 'Aasimar',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    resistances: ['necrotic', 'radiant'],
    languages: ['Common', 'Celestial'],
    flexibleByDefault: true,
    racialResource: { id: 'healing-hands', name: 'Healing Hands / Revelation', max: 1, recharge: 'long' },
    traits: ['Celestial Resistance (necrotic & radiant), Healing Hands, Celestial Revelation (Radiant Soul/Consumption/Necrotic Shroud at Lv 3).'],
  },
  {
    id: 'goliath',
    name: 'Goliath',
    book: 'MPMM',
    walkSpeed: 30,
    resistances: ['cold'],
    languages: ['Common', 'Giant'],
    flexibleByDefault: true,
    grantsSkills: ['athletics'],
    racialResource: { id: 'stones-endurance', name: 'Stone’s Endurance', max: 'pb', recharge: 'long' },
    traits: ['Stone’s Endurance (PB/long reaction reduce damage by 1d12+CON), Cold Resistance, Little Giant (Athletics), Powerful Build.'],
  },
  {
    id: 'tabaxi',
    name: 'Tabaxi',
    book: 'MPMM',
    walkSpeed: 30,
    climbSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    grantsSkills: ['perception', 'stealth'],
    traits: ['Feline Agility (double speed burst), 30 ft Climb, Cat’s Talent (Perception & Stealth), Cat’s Claws (1d6).'],
  },
  {
    id: 'goblin',
    name: 'Goblin',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Goblin'],
    flexibleByDefault: true,
    racialResource: { id: 'fury-of-the-small', name: 'Fury of the Small', max: 'pb', recharge: 'long' },
    traits: ['Nimble Escape (bonus-action Disengage or Hide), Fury of the Small (+PB damage PB/long), Fey Ancestry.'],
  },
  {
    id: 'bugbear',
    name: 'Bugbear',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Goblin'],
    flexibleByDefault: true,
    grantsSkills: ['stealth'],
    traits: ['Long-Limbed (+5 ft melee reach on your turn), Surprise Attack (+2d6 vs creatures that haven’t acted), Sneaky (Stealth).'],
  },
  {
    id: 'hobgoblin',
    name: 'Hobgoblin',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Goblin'],
    flexibleByDefault: true,
    racialResource: { id: 'fey-gift', name: 'Fey Gift / Fortune', max: 'pb', recharge: 'long' },
    traits: ['Fey Gift (PB/long bonus-action Help with hospitality/passage/spite rider), Fortune from the Many.'],
  },
  {
    id: 'kobold',
    name: 'Kobold',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Draconic'],
    flexibleByDefault: true,
    racialResource: { id: 'draconic-cry', name: 'Draconic Cry', max: 'pb', recharge: 'long' },
    traits: ['Draconic Cry (PB/long bonus action grants allies advantage within 10 ft), Kobold Legacy.'],
  },
  {
    id: 'orc',
    name: 'Orc',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Orc'],
    flexibleByDefault: true,
    racialResource: { id: 'adrenaline-rush', name: 'Adrenaline Rush', max: 'pb', recharge: 'long' },
    traits: ['Adrenaline Rush (PB/long bonus Dash + PB temp HP), Relentless Endurance, Powerful Build.'],
  },
  {
    id: 'firbolg',
    name: 'Firbolg',
    book: 'MPMM',
    walkSpeed: 30,
    languages: ['Common', 'Elvish', 'Giant'],
    flexibleByDefault: true,
    innateSpells: [
      { id: 'detect-magic', minLevel: 1 },
      { id: 'disguise-self', minLevel: 1 },
    ],
    racialResource: { id: 'hidden-step', name: 'Hidden Step', max: 'pb', recharge: 'long' },
    traits: ['Hidden Step (PB/long bonus invisibility), Firbolg Magic (Detect Magic, Disguise Self), Speech of Beast and Leaf.'],
  },
  {
    id: 'tortle',
    name: 'Tortle',
    book: 'MPMM',
    walkSpeed: 30,
    languages: ['Common', 'Aquan'],
    flexibleByDefault: true,
    bonusSkillCount: 1,
    naturalAc: { base: 17, dexCap: 0 },
    traits: ['Natural Armor (Base AC 17 without armor; shield allowed), Hold Breath 1 hr, Nature’s Intuition (+1 skill), Shell Defense.'],
  },
  {
    id: 'kenku',
    name: 'Kenku',
    book: 'MPMM',
    walkSpeed: 30,
    languages: ['Common', 'Auran'],
    flexibleByDefault: true,
    bonusSkillCount: 2,
    racialResource: { id: 'kenku-recall', name: 'Kenku Recall', max: 'pb', recharge: 'long' },
    traits: ['Expert Duplication, Kenku Recall (+2 skills & PB/long advantage on proficient skill checks), Mimicry.'],
  },
  {
    id: 'lizardfolk',
    name: 'Lizardfolk',
    book: 'MPMM',
    walkSpeed: 30,
    swimSpeed: 30,
    languages: ['Common', 'Draconic'],
    flexibleByDefault: true,
    bonusSkillCount: 2,
    naturalAc: { base: 13, dexCap: null },
    racialResource: { id: 'hungry-jaws', name: 'Hungry Jaws', max: 'pb', recharge: 'long' },
    traits: ['Natural Armor (13 + DEX), Hungry Jaws (PB/long bonus bite + temp HP), Nature’s Intuition (+2 skills), 30 ft Swim.'],
  },
  {
    id: 'yuan-ti',
    name: 'Yuan-ti',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    resistances: ['poison'],
    languages: ['Common', 'Abyssal', 'Draconic'],
    flexibleByDefault: true,
    innateSpells: [{ id: 'suggestion', minLevel: 3 }],
    traits: ['Magic Resistance (advantage on saves vs spells), Poison Resilience, Serpentine Spellcasting (Suggestion Lv 3).'],
  },
  {
    id: 'harengon',
    name: 'Harengon',
    book: 'MPMM',
    walkSpeed: 30,
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    grantsSkills: ['perception'],
    racialResource: { id: 'rabbit-hop', name: 'Rabbit Hop', max: 'pb', recharge: 'long' },
    traits: ['Hare-Trigger (+PB to Initiative), Leporine Senses (Perception), Rabbit Hop (PB/long bonus no-OA leap), Lucky Footwork.'],
  },
  {
    id: 'fairy',
    name: 'Fairy',
    book: 'MPMM',
    walkSpeed: 30,
    flySpeed: 30,
    languages: ['Common', 'Sylvan'],
    flexibleByDefault: true,
    innateSpells: [{ id: 'faerie-fire', minLevel: 3 }],
    traits: ['30 ft Flight (light/no armor), Fairy Magic (Druidcraft, Faerie Fire Lv 3, Enlarge/Reduce Lv 5), Fey creature type.'],
  },
  {
    id: 'aarakocra',
    name: 'Aarakocra',
    book: 'MPMM',
    walkSpeed: 30,
    flySpeed: 30,
    languages: ['Common', 'Auran'],
    flexibleByDefault: true,
    traits: ['30 ft Flight (light/no armor), Wind Caller (Gust of Wind Lv 3), Talons (1d6).'],
  },
  {
    id: 'owlin',
    name: 'Owlin',
    book: 'SCC',
    walkSpeed: 30,
    flySpeed: 30,
    darkvision: 120,
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    grantsSkills: ['stealth'],
    traits: ['30 ft Flight (light/no armor), 120 ft Darkvision, Silent Feathers (Stealth proficiency).'],
  },
  {
    id: 'genasi',
    name: 'Genasi (Air / Earth / Fire / Water)',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Primordial'],
    flexibleByDefault: true,
    innateSpells: [{ id: 'pass-without-trace', minLevel: 5 }],
    traits: ['Elemental resistance & innate spells (Air 35 ft/Feather Fall, Earth Pass without Trace, Fire Produce Flame, Water Swim).'],
  },
  {
    id: 'githyanki',
    name: 'Githyanki',
    book: 'MPMM',
    walkSpeed: 30,
    resistances: ['psychic'],
    languages: ['Common', 'Gith'],
    flexibleByDefault: true,
    innateSpells: [
      { id: 'mage-hand', minLevel: 1 },
      { id: 'misty-step', minLevel: 5 },
    ],
    traits: ['Astral Knowledge (floating skill/tool prof), Psychic Resilience, Githyanki Psionics (Mage Hand, Jump Lv 3, Misty Step Lv 5).'],
  },
  {
    id: 'githzerai',
    name: 'Githzerai',
    book: 'MPMM',
    walkSpeed: 30,
    resistances: ['psychic'],
    languages: ['Common', 'Gith'],
    flexibleByDefault: true,
    innateSpells: [
      { id: 'mage-hand', minLevel: 1 },
      { id: 'shield', minLevel: 3 },
      { id: 'detect-thoughts', minLevel: 5 },
    ],
    traits: ['Mental Discipline (adv vs charm/frightened), Psychic Resilience, Githzerai Psionics (Mage Hand, Shield Lv 3, Detect Thoughts Lv 5).'],
  },
  {
    id: 'satyr',
    name: 'Satyr',
    book: 'MPMM',
    walkSpeed: 35,
    languages: ['Common', 'Sylvan'],
    flexibleByDefault: true,
    grantsSkills: ['performance', 'persuasion'],
    traits: ['35 ft Speed, Magic Resistance (adv on saves vs spells), Reveler (Performance & Persuasion), Mirthful Leaps, Fey creature type.'],
  },
  {
    id: 'minotaur',
    name: 'Minotaur',
    book: 'MPMM',
    walkSpeed: 30,
    languages: ['Common', 'Minotaur'],
    flexibleByDefault: true,
    traits: ['Horns (1d6), Goring Rush bonus gore after Dash, Hammering Horns 10 ft shove.'],
  },
  {
    id: 'centaur',
    name: 'Centaur',
    book: 'MPMM',
    walkSpeed: 40,
    languages: ['Common', 'Sylvan'],
    flexibleByDefault: true,
    bonusSkillCount: 1,
    traits: ['40 ft Speed, Charge bonus hoof strike, Natural Affinity (+1 skill), Equine Build, Fey creature type.'],
  },
  {
    id: 'triton',
    name: 'Triton',
    book: 'MPMM',
    walkSpeed: 30,
    swimSpeed: 30,
    darkvision: 60,
    resistances: ['cold'],
    languages: ['Common', 'Primordial'],
    flexibleByDefault: true,
    innateSpells: [{ id: 'fog-cloud', minLevel: 1 }],
    traits: ['Amphibious, 30 ft Swim, Cold Resistance, Control Air and Water (Fog Cloud, Gust of Wind, Wall of Water).'],
  },
  {
    id: 'changeling',
    name: 'Changeling',
    book: 'MPMM',
    walkSpeed: 30,
    languages: ['Common', 'Two Extra'],
    flexibleByDefault: true,
    bonusSkillCount: 2,
    traits: ['Shapechanger (at-will physical disguise), Changeling Instincts (+2 social skills), Fey creature type.'],
  },
  {
    id: 'shifter',
    name: 'Shifter',
    book: 'MPMM',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common'],
    flexibleByDefault: true,
    bonusSkillCount: 1,
    racialResource: { id: 'shifting', name: 'Shifting', max: 'pb', recharge: 'long' },
    traits: ['Shifting (PB/long bonus temp HP + Beasthide/Longtooth/Swiftstride/Wildhunt trait), Bestial Instincts (+1 skill).'],
  },
  // Eberron, Ravenloft, Spelljammer, Ravnica, Theros
  {
    id: 'warforged',
    name: 'Warforged',
    book: 'ERLW',
    walkSpeed: 30,
    resistances: ['poison'],
    languages: ['Common', 'One Extra'],
    classicAsi: { fixed: { CON: 2 }, choose: { count: 1, amount: 1, exclude: ['CON'] } },
    bonusSkillCount: 1,
    traits: ['Integrated Protection (+1 AC & bond armor), Constructed Resilience (poison res, no sleep/eat/breathe), Specialized Design (+1 skill & tool).'],
  },
  {
    id: 'kalashtar',
    name: 'Kalashtar',
    book: 'ERLW',
    walkSpeed: 30,
    resistances: ['psychic'],
    languages: ['Common', 'Quori'],
    classicAsi: { fixed: { WIS: 2, CHA: 1 } },
    traits: ['Dual Mind (advantage on ALL Wisdom saves), Mental Discipline (psychic res), Mind Link telepathy.'],
  },
  {
    id: 'dhampir',
    name: 'Dhampir (Lineage)',
    book: 'VRGtR',
    walkSpeed: 35,
    climbSpeed: 35,
    darkvision: 60,
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    bonusSkillCount: 2,
    traits: ['35 ft Speed, Spider Climb (hands-free wall/ceiling walking at Lv 3), Vampiric Bite (CON-based heal/bonus), Ancestral Legacy (+2 skills).'],
  },
  {
    id: 'reborn',
    name: 'Reborn (Lineage)',
    book: 'VRGtR',
    walkSpeed: 30,
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    bonusSkillCount: 2,
    racialResource: { id: 'past-life-knowledge', name: 'Knowledge from a Past Life', max: 'pb', recharge: 'long' },
    traits: ['Knowledge from a Past Life (PB/long +1d6 on ability checks), Deathless Nature (adv on death saves & poison), Ancestral Legacy (+2 skills).'],
  },
  {
    id: 'hexblood',
    name: 'Hexblood (Lineage)',
    book: 'VRGtR',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    bonusSkillCount: 2,
    innateSpells: [
      { id: 'disguise-self', minLevel: 1 },
      { id: 'hex', minLevel: 1 },
    ],
    traits: ['Eerie Token telepathic/scrying charm, Hex Magic (Disguise Self, Hex), Ancestral Legacy (+2 skills), Fey creature type.'],
  },
  {
    id: 'autognome',
    name: 'Autognome',
    book: 'AAG',
    walkSpeed: 30,
    resistances: ['poison'],
    languages: ['Common', 'Gnomish'],
    flexibleByDefault: true,
    naturalAc: { base: 13, dexCap: null },
    racialResource: { id: 'built-for-success', name: 'Built for Success', max: 'pb', recharge: 'long' },
    traits: ['Armored Casing (13+DEX), Built for Success (PB/long +1d4 to d20), Construct with healing compatibility.'],
  },
  {
    id: 'plasmoid',
    name: 'Plasmoid',
    book: 'AAG',
    walkSpeed: 30,
    darkvision: 60,
    resistances: ['acid', 'poison'],
    languages: ['Common', 'One Extra'],
    flexibleByDefault: true,
    traits: ['Amorphous (squeeze through 1-inch gaps, adv on grapple), Acid & Poison Resistance, Pseudopod.'],
  },
  {
    id: 'thri-kreen',
    name: 'Thri-kreen',
    book: 'AAG',
    walkSpeed: 30,
    darkvision: 60,
    languages: ['Common', 'Thri-kreen Telepathy'],
    flexibleByDefault: true,
    naturalAc: { base: 13, dexCap: null },
    traits: ['Chameleon Carapace (13+DEX & Stealth adv), Secondary Arms (hold extra light weapons/focus), 120 ft Telepathy.'],
  },
  {
    id: 'leonin',
    name: 'Leonin',
    book: 'MOoT',
    walkSpeed: 35,
    darkvision: 60,
    languages: ['Common', 'Leonin'],
    classicAsi: { fixed: { CON: 2, STR: 1 } },
    bonusSkillCount: 1,
    racialResource: { id: 'daunting-roar', name: 'Daunting Roar', max: 1, recharge: 'short' },
    traits: ['35 ft Speed, Daunting Roar (short-rest bonus AoE fear), Hunter’s Instincts (+1 skill).'],
  },
  {
    id: 'loxodon',
    name: 'Loxodon',
    book: 'GGR',
    walkSpeed: 30,
    languages: ['Common', 'Loxodon'],
    classicAsi: { fixed: { CON: 2, WIS: 1 } },
    naturalAc: { base: 12, dexCap: 0, ability: 'CON' },
    traits: ['Natural Armor (12+CON), Trunk utility, Loxodon Serenity (adv vs charm/frightened).'],
  },
  {
    id: 'vedalken',
    name: 'Vedalken',
    book: 'GGR',
    walkSpeed: 30,
    languages: ['Common', 'Vedalken', 'One Extra'],
    classicAsi: { fixed: { INT: 2, WIS: 1 } },
    bonusSkillCount: 1,
    traits: ['Vedalken Dispassion (advantage on INT, WIS, CHA saves), Tireless Precision (+1 skill/tool & +1d4 on it).'],
  },
];

export interface BackgroundEntry {
  id: string;
  name: string;
  book: BookCode;
  skills: SkillKey[];
  brief: string;
  tools?: string[];
  extraLanguages?: number;
  startingGoldGp?: number;
  /** Backgrounds from SCC/BGG/DSotDQ/SatO/AAG that grant an official Level 1 Origin Feat! */
  grantsOriginFeat?: string[];
}

/** 34 official 2014–2023 backgrounds across PHB, SCAG, VRGtR, SCC, BGG, DSotDQ, SatO, AI, EGtW. */
export const BACKGROUND_CATALOG: readonly BackgroundEntry[] = [
  { id: 'acolyte', name: 'Acolyte', book: 'PHB', skills: ['insight', 'religion'], extraLanguages: 2, startingGoldGp: 15, brief: 'Shelter of the Faithful temple sanctuary & two extra languages.' },
  { id: 'charlatan', name: 'Charlatan', book: 'PHB', skills: ['deception', 'sleight-of-hand'], tools: ['Disguise Kit', 'Forgery Kit'], startingGoldGp: 15, brief: 'False Identity papers, disguise kit, and forgery tools.' },
  { id: 'criminal', name: 'Criminal / Spy', book: 'PHB', skills: ['deception', 'stealth'], tools: ["Thieves' Tools", 'Gaming Set'], startingGoldGp: 15, brief: 'Underworld criminal contact and thieves’ tools.' },
  { id: 'entertainer', name: 'Entertainer', book: 'PHB', skills: ['acrobatics', 'performance'], tools: ['Disguise Kit', 'Musical Instrument'], startingGoldGp: 15, brief: 'By Popular Demand lodging and disguise/instrument tools.' },
  { id: 'folk-hero', name: 'Folk Hero', book: 'PHB', skills: ['animal-handling', 'survival'], tools: ["Artisan's Tools", 'Land Vehicles'], startingGoldGp: 10, brief: 'Rustic Hospitality among common folk.' },
  { id: 'guild-artisan', name: 'Guild Artisan', book: 'PHB', skills: ['insight', 'persuasion'], tools: ["Artisan's Tools"], extraLanguages: 1, startingGoldGp: 15, brief: 'Guild Membership network and artisan tools.' },
  { id: 'hermit', name: 'Hermit', book: 'PHB', skills: ['medicine', 'religion'], tools: ['Herbalism Kit'], extraLanguages: 1, startingGoldGp: 5, brief: 'Quiet Discovery insight and herbalism kit.' },
  { id: 'noble', name: 'Noble', book: 'PHB', skills: ['history', 'persuasion'], tools: ['Gaming Set'], extraLanguages: 1, startingGoldGp: 25, brief: 'Position of Privilege among high society.' },
  { id: 'outlander', name: 'Outlander', book: 'PHB', skills: ['athletics', 'survival'], tools: ['Musical Instrument'], extraLanguages: 1, startingGoldGp: 10, brief: 'Wanderer map memory and wilderness foraging.' },
  { id: 'sage', name: 'Sage', book: 'PHB', skills: ['arcana', 'history'], extraLanguages: 2, startingGoldGp: 10, brief: 'Researcher lore network and two ancient languages.' },
  { id: 'sailor', name: 'Sailor / Pirate', book: 'PHB', skills: ['athletics', 'perception'], tools: ["Navigator's Tools", 'Water Vehicles'], startingGoldGp: 10, brief: 'Ship’s Passage (or Bad Reputation) and navigator’s tools.' },
  { id: 'soldier', name: 'Soldier', book: 'PHB', skills: ['athletics', 'intimidation'], tools: ['Gaming Set', 'Land Vehicles'], startingGoldGp: 10, brief: 'Military Rank authority and land vehicles.' },
  { id: 'urchin', name: 'Urchin', book: 'PHB', skills: ['sleight-of-hand', 'stealth'], tools: ['Disguise Kit', "Thieves' Tools"], startingGoldGp: 10, brief: 'City Secrets double urban travel pace and thieves’ tools.' },
  { id: 'city-watch', name: 'City Watch / Investigator', book: 'SCAG', skills: ['athletics', 'insight'], extraLanguages: 2, startingGoldGp: 10, brief: 'Watcher’s Eye spotting local watch posts and dens.' },
  { id: 'courtier', name: 'Courtier', book: 'SCAG', skills: ['insight', 'persuasion'], extraLanguages: 2, startingGoldGp: 5, brief: 'Court Functionary access to noble bureaucracy.' },
  { id: 'far-traveler', name: 'Far Traveler', book: 'SCAG', skills: ['insight', 'perception'], tools: ['Musical Instrument'], extraLanguages: 1, startingGoldGp: 5, brief: 'All Eyes on You intrigue from distant realms.' },
  { id: 'urban-bounty-hunter', name: 'Urban Bounty Hunter', book: 'SCAG', skills: ['deception', 'stealth'], tools: ["Thieves' Tools", 'Gaming Set'], startingGoldGp: 20, brief: 'Ear to the Ground street informant network.' },
  { id: 'haunted-one', name: 'Haunted One', book: 'VRGtR', skills: ['arcana', 'investigation'], extraLanguages: 2, startingGoldGp: 5, brief: 'Heart of Darkness drawing commoners’ sympathy against dread.' },
  { id: 'investigator-vr', name: 'Investigator (Ravenloft)', book: 'VRGtR', skills: ['investigation', 'insight'], tools: ['Disguise Kit', "Thieves' Tools"], startingGoldGp: 10, brief: 'Official Inquiry access to forbidden archives and crime scenes.' },
  { id: 'celebrity-adventurer', name: 'Celebrity Adventurer’s Scion', book: 'AI', skills: ['perception', 'performance'], tools: ['Disguise Kit'], startingGoldGp: 30, brief: 'Name Dropping leverage from famous family exploits.' },
  { id: 'failed-merchant', name: 'Failed Merchant', book: 'AI', skills: ['investigation', 'persuasion'], tools: ["Artisan's Tools"], extraLanguages: 1, startingGoldGp: 10, brief: 'Supply Chain contacts across trade guilds.' },
  { id: 'gambler', name: 'Gambler', book: 'AI', skills: ['deception', 'insight'], tools: ['Gaming Set'], extraLanguages: 1, startingGoldGp: 15, brief: 'Never Tell Me the Odds reading marks and gaming houses.' },
  { id: 'plaintiff', name: 'Plaintiff / Rival Intern', book: 'AI', skills: ['history', 'investigation'], tools: ["Artisan's Tools"], extraLanguages: 1, startingGoldGp: 20, brief: 'Franchise acumen and Acquisitions Inc. corporate savvy.' },
  { id: 'silverquill', name: 'Strixhaven Student (College Initiate)', book: 'SCC', skills: ['arcana', 'persuasion'], extraLanguages: 2, startingGoldGp: 15, grantsOriginFeat: ['magic-initiate'], brief: 'Expanded college spell list and Strixhaven / Magic Initiate origin feat.' },
  { id: 'giant-foundling', name: 'Giant Foundling', book: 'BGG', skills: ['intimidation', 'survival'], extraLanguages: 1, startingGoldGp: 10, grantsOriginFeat: ['strike-giants'], brief: 'Raised among giants; grants Strike of the Giants origin feat.' },
  { id: 'rune-carver', name: 'Rune Carver', book: 'BGG', skills: ['history', 'perception'], tools: ["Artisan's Tools"], extraLanguages: 1, startingGoldGp: 10, grantsOriginFeat: ['magic-initiate'], brief: 'Ancient runic lore; grants Rune Shaper / runic magic origin feat.' },
  { id: 'knight-solamnia', name: 'Knight of Solamnia', book: 'DSotDQ', skills: ['athletics', 'survival'], tools: ['Musical Instrument'], extraLanguages: 1, startingGoldGp: 10, grantsOriginFeat: ['squire-solamnia'], brief: 'Order discipline; grants Squire of Solamnia origin feat.' },
  { id: 'mage-high-sorcery', name: 'Mage of High Sorcery', book: 'DSotDQ', skills: ['arcana', 'history'], extraLanguages: 2, startingGoldGp: 10, grantsOriginFeat: ['magic-initiate'], brief: 'Tower affiliation; grants Initiate of High Sorcery origin feat.' },
  { id: 'gate-warden', name: 'Gate Warden / Planar Philosopher', book: 'SatO', skills: ['arcana', 'persuasion'], extraLanguages: 2, startingGoldGp: 10, grantsOriginFeat: ['scion-outer-planes'], brief: 'Sigil & Outlands savvy; grants Scion of the Outer Planes origin feat.' },
  { id: 'rewarded', name: 'Rewarded / Ruined', book: 'SatO', skills: ['insight', 'persuasion'], tools: ['Gaming Set'], extraLanguages: 1, startingGoldGp: 15, grantsOriginFeat: ['lucky', 'magic-initiate', 'alert', 'tough'], brief: 'Fated turn of fortune granting Lucky, Magic Initiate, Alert, or Tough.' },
  { id: 'wildspacer', name: 'Wildspacer / Astral Drifter', book: 'AAG', skills: ['athletics', 'survival'], tools: ["Navigator's Tools", 'Spelljamming Helm'], startingGoldGp: 10, grantsOriginFeat: ['tough', 'magic-initiate'], brief: 'Void-faring veteran granting Tough or Magic Initiate.' },
  { id: 'feylost', name: 'Feylost', book: 'MPMM', skills: ['deception', 'survival'], tools: ['Musical Instrument'], extraLanguages: 1, startingGoldGp: 8, brief: 'Feywild Connection and uncanny planar visitors.' },
  { id: 'volstrucker', name: 'Volstrucker Agent / Cobalt Scholar', book: 'EGtW', skills: ['deception', 'stealth'], tools: ["Poisoner's Kit"], extraLanguages: 1, startingGoldGp: 10, brief: 'Shadow Network covert correspondence across Wildemount.' },
  { id: 'house-agent', name: 'Dragonmarked House Agent', book: 'ERLW', skills: ['investigation', 'persuasion'], tools: ["Artisan's Tools"], startingGoldGp: 20, brief: 'House Connections and enclave access across Khorvaire.' },
];

export type FeatSubChoiceKind =
  | 'fighting-style'
  | 'invocation'
  | 'metamagic'
  | 'fey-spell'
  | 'shadow-spell'
  | 'magic-initiate-spell'
  | 'skill-expert';

export interface FeatEntry {
  id: string;
  name: string;
  book: BookCode;
  brief: string;
  effects?: Effect[];
  hpPerLevel?: number;
  speedBonus?: number;
  resource?: { id: string; name: string; max: number | 'pb'; recharge: 'short' | 'long' };
  grantsSpells?: string[];
  /** Half-feats: eligible abilities that receive +1 when this feat is selected. */
  asiChoices?: AbilityKey[];
  /** Interactive secondary choice required by this feat (spell, fighting style, invocation, skill, etc.). */
  subChoiceKind?: FeatSubChoiceKind;
}

const ALL_AB: AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

/** 48 official 2014–2023 feats with real 5e engine effects, half-feat +1 choices, and sub-pickers. */
export const FEAT_CATALOG: readonly FeatEntry[] = [
  // Core Power Feats (PHB)
  { id: 'alert', name: 'Alert', book: 'PHB', brief: '+5 to initiative, cannot be surprised while conscious, hidden foes gain no advantage.', effects: [{ type: 'initiative.bonus', value: 5 }, { type: 'special', key: 'alert' }] },
  { id: 'tough', name: 'Tough', book: 'PHB', brief: '+2 maximum HP per character level.', hpPerLevel: 2, effects: [{ type: 'special', key: 'tough' }] },
  { id: 'lucky', name: 'Lucky', book: 'PHB', brief: '3 luck points/long rest to roll an extra d20 on attacks, checks, saves, or incoming attacks.', effects: [{ type: 'special', key: 'lucky' }], resource: { id: 'lucky', name: 'Lucky', max: 3, recharge: 'long' } },
  { id: 'war-caster', name: 'War Caster', book: 'PHB', brief: 'Advantage on concentration saves, somatic spells with hands full, and spell opportunity attacks.', effects: [{ type: 'advantage', on: ['concentration'] }, { type: 'special', key: 'war-caster' }] },
  { id: 'mobile', name: 'Mobile', book: 'PHB', brief: '+10 ft speed, Dash ignores difficult terrain, and melee targets cannot make opportunity attacks against you.', speedBonus: 10 },
  { id: 'sharpshooter', name: 'Sharpshooter', book: 'PHB', brief: 'No long-range penalty, ignore half/three-quarters cover, optional -5 to hit for +10 ranged damage.' },
  { id: 'great-weapon-master', name: 'Great Weapon Master', book: 'PHB', brief: 'Bonus melee attack on crit or kill; optional -5 to hit for +10 heavy weapon damage.' },
  { id: 'polearm-master', name: 'Polearm Master', book: 'PHB', brief: '1d4 bonus butt-end strike and opportunity attack when enemies enter your polearm reach.' },
  { id: 'crossbow-expert', name: 'Crossbow Expert', book: 'PHB', brief: 'Ignore Loading, no close-quarters ranged disadvantage, and bonus-action hand crossbow shot.' },
  { id: 'sentinel', name: 'Sentinel', book: 'PHB', brief: 'Opportunity attacks drop foe speed to 0, bypass Disengage, and strike foes attacking adjacent allies.' },
  { id: 'resilient-con', name: 'Resilient (CON)', book: 'PHB', brief: '+1 CON and proficiency in Constitution saving throws.', asiChoices: ['CON'], effects: [{ type: 'proficiency', category: 'save', value: 'CON' }] },
  { id: 'resilient-wis', name: 'Resilient (WIS)', book: 'PHB', brief: '+1 WIS and proficiency in Wisdom saving throws.', asiChoices: ['WIS'], effects: [{ type: 'proficiency', category: 'save', value: 'WIS' }] },
  { id: 'resilient-dex', name: 'Resilient (DEX)', book: 'PHB', brief: '+1 DEX and proficiency in Dexterity saving throws.', asiChoices: ['DEX'], effects: [{ type: 'proficiency', category: 'save', value: 'DEX' }] },
  { id: 'shield-master', name: 'Shield Master', book: 'PHB', brief: 'Bonus-action shield shove, add shield AC bonus to single-target DEX saves, zero damage on pass.' },
  { id: 'magic-initiate', name: 'Magic Initiate', book: 'PHB', brief: 'Learn 2 cantrips and one 1st-level spell (1/long rest free) from any caster list.', subChoiceKind: 'magic-initiate-spell' },
  { id: 'ritual-caster', name: 'Ritual Caster', book: 'PHB', brief: 'Ritual book starting with two 1st-level ritual spells (Find Familiar, Detect Magic).', grantsSpells: ['find-familiar', 'detect-magic'] },
  { id: 'inspiring-leader', name: 'Inspiring Leader', book: 'PHB', brief: '10-minute speech grants up to 6 allies Level + CHA temporary HP once per short rest.' },
  { id: 'healer', name: 'Healer', book: 'PHB', brief: 'Healer’s kit restores 1d6+4+HD HP once per short rest per creature.' },
  { id: 'heavy-armor-master', name: 'Heavy Armor Master', book: 'PHB', brief: '+1 STR; nonmagical bludgeoning/piercing/slashing damage reduced by 3 in heavy armor.', asiChoices: ['STR'], effects: [{ type: 'special', key: 'heavy-armor-master' }] },
  { id: 'mage-slayer', name: 'Mage Slayer', book: 'PHB', brief: 'Reaction strike on adjacent caster, impose disadvantage on concentration, adv on nearby spell saves.' },
  { id: 'observant', name: 'Observant', book: 'PHB', brief: '+1 INT or WIS, read lips, and +5 to Passive Perception and Passive Investigation.', asiChoices: ['INT', 'WIS'], effects: [{ type: 'special', key: 'observant' }] },
  { id: 'spell-sniper', name: 'Spell Sniper', book: 'PHB', brief: 'Double attack-spell range, ignore half/three-quarters cover, learn 1 attack cantrip.' },
  { id: 'dual-wielder', name: 'Dual Wielder', book: 'PHB', brief: '+1 AC while wielding two melee weapons, dual-wield non-light one-handed weapons.', effects: [{ type: 'ac.bonus', value: 1, when: ['held'] }] },
  { id: 'defensive-duelist', name: 'Defensive Duelist', book: 'PHB', brief: 'Reaction with finesse weapon adds Proficiency Bonus to AC against one melee attack.' },
  { id: 'medium-armor-master', name: 'Medium Armor Master', book: 'PHB', brief: 'No stealth disadvantage in medium armor and DEX cap increases from +2 to +3.', effects: [{ type: 'special', key: 'medium-armor-master' }] },
  { id: 'lightly-armored', name: 'Moderately Armored', book: 'PHB', brief: '+1 STR or DEX and proficiency with medium armor and shields.', asiChoices: ['STR', 'DEX'] },
  // Xanathar's Racial Feats
  { id: 'elven-accuracy', name: 'Elven Accuracy', book: 'XGtE', brief: '+1 DEX/INT/WIS/CHA; roll 3d20 instead of 2d20 when attacking with advantage using those stats.', asiChoices: ['DEX', 'INT', 'WIS', 'CHA'], effects: [{ type: 'special', key: 'elven-accuracy' }] },
  { id: 'bountiful-luck', name: 'Bountiful Luck', book: 'XGtE', brief: 'Reaction lets an ally within 30 ft reroll a natural 1 on any d20.' },
  { id: 'fade-away', name: 'Fade Away', book: 'XGtE', brief: '+1 DEX or INT; short-rest reaction turns invisible until next turn after taking damage.', asiChoices: ['DEX', 'INT'], resource: { id: 'fade-away', name: 'Fade Away', max: 1, recharge: 'short' } },
  { id: 'flames-phlegethos', name: 'Flames of Phlegethos', book: 'XGtE', brief: '+1 INT or CHA; reroll 1s on fire spell damage and wreathe yourself in retaliatory 1d4 flames.', asiChoices: ['INT', 'CHA'] },
  { id: 'prodigy', name: 'Prodigy', book: 'XGtE', brief: 'Gain 1 skill proficiency, 1 tool, 1 language, and Expertise in one skill.', subChoiceKind: 'skill-expert' },
  { id: 'orcish-fury', name: 'Orcish Fury', book: 'XGtE', brief: '+1 STR or CON; short-rest extra weapon damage die and reaction strike on Relentless Endurance.', asiChoices: ['STR', 'CON'], resource: { id: 'orcish-fury', name: 'Orcish Fury', max: 1, recharge: 'short' } },
  // Tasha's Cauldron of Everything
  { id: 'fey-touched', name: 'Fey Touched', book: 'TCoE', brief: '+1 INT/WIS/CHA; learn Misty Step + one chosen 1st-level Divination/Enchantment spell (1/long free).', asiChoices: ['INT', 'WIS', 'CHA'], grantsSpells: ['misty-step'], subChoiceKind: 'fey-spell' },
  { id: 'shadow-touched', name: 'Shadow Touched', book: 'TCoE', brief: '+1 INT/WIS/CHA; learn Invisibility + one chosen 1st-level Illusion/Necromancy spell (1/long free).', asiChoices: ['INT', 'WIS', 'CHA'], grantsSpells: ['invisibility'], subChoiceKind: 'shadow-spell' },
  { id: 'telekinetic', name: 'Telekinetic', book: 'TCoE', brief: '+1 INT/WIS/CHA; invisible 60 ft Mage Hand and at-will bonus-action 5 ft telekinetic shove (STR save).', asiChoices: ['INT', 'WIS', 'CHA'], grantsSpells: ['mage-hand'] },
  { id: 'telepathic', name: 'Telepathic', book: 'TCoE', brief: '+1 INT/WIS/CHA; 60 ft telepathy and free 1/long Detect Thoughts.', asiChoices: ['INT', 'WIS', 'CHA'], grantsSpells: ['detect-thoughts'] },
  { id: 'skill-expert', name: 'Skill Expert', book: 'TCoE', brief: '+1 any ability, +1 skill proficiency, and +1 skill Expertise.', asiChoices: ALL_AB, subChoiceKind: 'skill-expert' },
  { id: 'metamagic-adept', name: 'Metamagic Adept', book: 'TCoE', brief: 'Learn 2 Metamagic options and gain 2 Sorcery Points (recharged on long rest).', subChoiceKind: 'metamagic', resource: { id: 'metamagic-adept', name: 'Metamagic Points', max: 2, recharge: 'long' } },
  { id: 'eldritch-adept', name: 'Eldritch Adept', book: 'TCoE', brief: 'Learn one Warlock Eldritch Invocation (e.g. Devil’s Sight, Agonizing Blast, Eldritch Mind).', subChoiceKind: 'invocation' },
  { id: 'fighting-initiate', name: 'Fighting Initiate', book: 'TCoE', brief: 'Learn any Fighter Fighting Style (Archery, Defense, Dueling, Blind Fighting, Superior Technique).', subChoiceKind: 'fighting-style' },
  { id: 'crusher', name: 'Crusher', book: 'TCoE', brief: '+1 STR or CON; move target 5 ft on bludgeoning hit; crits grant allies advantage until next turn.', asiChoices: ['STR', 'CON'] },
  { id: 'piercer', name: 'Piercer', book: 'TCoE', brief: '+1 STR or DEX; reroll 1 piercing damage die per turn and add +1 extra die on piercing crits.', asiChoices: ['STR', 'DEX'] },
  { id: 'slasher', name: 'Slasher', book: 'TCoE', brief: '+1 STR or DEX; -10 ft speed on slashing hit; crits impose disadvantage on target’s attacks.', asiChoices: ['STR', 'DEX'] },
  { id: 'gunner', name: 'Gunner', book: 'TCoE', brief: '+1 DEX, firearm proficiency, ignore Loading, no close-quarters ranged disadvantage.', asiChoices: ['DEX'] },
  { id: 'chef', name: 'Chef', book: 'TCoE', brief: '+1 CON or WIS; short-rest +1d8 healing meal and PB bonus-action temp HP treats.', asiChoices: ['CON', 'WIS'] },
  // Fizban's, Bigby's, Eberron, Dragonlance, Planescape
  { id: 'gift-chromatic-dragon', name: 'Gift of the Chromatic Dragon', book: 'FTD', brief: 'Bonus +1d4 elemental weapon infusion (1/long) and PB/long reaction elemental resistance.', resource: { id: 'chromatic-ward', name: 'Reactive Resistance', max: 'pb', recharge: 'long' } },
  { id: 'gift-metallic-dragon', name: 'Gift of the Metallic Dragon', book: 'FTD', brief: 'Learn Cure Wounds (1/long free) and PB/long Protective Wings reaction (+PB AC to self or adjacent ally).', grantsSpells: ['cure-wounds'], resource: { id: 'protective-wings', name: 'Protective Wings', max: 'pb', recharge: 'long' } },
  { id: 'gift-gem-dragon', name: 'Gift of the Gem Dragon', book: 'FTD', brief: '+1 INT/WIS/CHA; PB/long Telekinetic Reprisal reaction (2d8 force + 10 ft push on taking damage).', asiChoices: ['INT', 'WIS', 'CHA'], resource: { id: 'telekinetic-reprisal', name: 'Telekinetic Reprisal', max: 'pb', recharge: 'long' } },
  { id: 'strike-giants', name: 'Strike of the Giants', book: 'BGG', brief: 'PB/long giant-infused weapon strike (Cloud/Fire/Frost/Hill/Stone/Storm rider).', resource: { id: 'strike-giants', name: 'Strike of the Giants', max: 'pb', recharge: 'long' } },
  { id: 'cartomancer', name: 'Cartomancer', book: 'SatO', brief: 'Hidden Ace: imbue one leveled spell into a card each long rest to cast it as a bonus action.' },
  { id: 'scion-outer-planes', name: 'Scion of the Outer Planes', book: 'SatO', brief: 'Planar damage resistance and bonus cantrip attuned to Law/Chaos/Good/Evil/Outlands.' },
  { id: 'squire-solamnia', name: 'Squire of Solamnia', book: 'DSotDQ', brief: 'PB/long Precise Strike (+1d8 & advantage on weapon hit) and swift mounting.', resource: { id: 'precise-strike', name: 'Precise Strike', max: 'pb', recharge: 'long' } },
  { id: 'revenant-blade', name: 'Revenant Blade', book: 'ERLW', brief: '+1 STR or DEX, +1 AC with double-bladed scimitar, and treats it as a finesse weapon.', asiChoices: ['STR', 'DEX'] },
];

export interface ExpandedSpellEntry {
  id: string;
  name: string;
  level: number;
  school: NonNullable<Spell['school']>;
  book: BookCode;
  castingTime: 'action' | 'bonus' | 'reaction' | 'long';
  concentration: boolean;
  classes: string[];
  brief: string;
  attack?: {
    kind: 'melee' | 'ranged' | 'save';
    damage: string;
    damageType: DamageType;
    range: string;
    saveAbility?: AbilityKey;
    builtin?: AttackEntry['builtin'];
  };
}

/** 116 iconic multi-book 5e spells spanning full Levels 0–9 across PHB, XGtE, TCoE, SCAG, SCC, FTD, EGtW. */
export const EXPANDED_SPELLS: readonly ExpandedSpellEntry[] = [
  // Cantrips (0)
  { id: 'booming-blade', name: 'Booming Blade', level: 0, school: 'evocation', book: 'TCoE', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: 'Melee weapon attack wrapped in booming thunder; moving willingly triggers extra thunder damage.' },
  { id: 'green-flame-blade', name: 'Green-Flame Blade', level: 0, school: 'evocation', book: 'TCoE', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: 'Melee weapon attack wreathed in emerald fire that leaps to a second foe within 5 ft.' },
  { id: 'eldritch-blast', name: 'Eldritch Blast', level: 0, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Warlock'], brief: '120 ft crackling force beam(s) dealing 1d10 force each (scales at Lv 5/11/17).', attack: { kind: 'ranged', damage: '1d10', damageType: 'force', range: '120 ft' } },
  { id: 'mind-sliver', name: 'Mind Sliver', level: 0, school: 'enchantment', book: 'TCoE', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft INT save or psychic spike + target subtracts 1d4 from its next saving throw.', attack: { kind: 'save', damage: '1d6', damageType: 'psychic', range: '60 ft', saveAbility: 'INT' } },
  { id: 'fire-bolt', name: 'Fire Bolt', level: 0, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard', 'Artificer'], brief: '120 ft ranged spell attack hurling fire (1d10 scaling).', attack: { kind: 'ranged', damage: '1d10', damageType: 'fire', range: '120 ft' } },
  { id: 'toll-the-dead', name: 'Toll the Dead', level: 0, school: 'necromancy', book: 'XGtE', castingTime: 'action', concentration: false, classes: ['Cleric', 'Warlock', 'Wizard'], brief: '60 ft WIS save or 1d8 necrotic (1d12 if target is missing any HP).', attack: { kind: 'save', damage: '1d12', damageType: 'necrotic', range: '60 ft', saveAbility: 'WIS' } },
  { id: 'sacred-flame', name: 'Sacred Flame', level: 0, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric'], brief: '60 ft DEX save (ignores cover) or radiant flame damage.', attack: { kind: 'save', damage: '1d8', damageType: 'radiant', range: '60 ft', saveAbility: 'DEX' } },
  { id: 'ray-of-frost', name: 'Ray of Frost', level: 0, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard', 'Artificer'], brief: '60 ft ranged spell attack dealing cold damage and reducing target speed by 10 ft.', attack: { kind: 'ranged', damage: '1d8', damageType: 'cold', range: '60 ft' } },
  { id: 'chill-touch', name: 'Chill Touch', level: 0, school: 'necromancy', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: '120 ft spectral hand deals 1d8 necrotic and blocks target HP regeneration until your next turn.', attack: { kind: 'ranged', damage: '1d8', damageType: 'necrotic', range: '120 ft' } },
  { id: 'shocking-grasp', name: 'Shocking Grasp', level: 0, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard', 'Artificer'], brief: 'Melee spell attack (adv vs metal armor): 1d8 lightning and target cannot take reactions.', attack: { kind: 'melee', damage: '1d8', damageType: 'lightning', range: 'Touch' } },
  { id: 'thorn-whip', name: 'Thorn Whip', level: 0, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Druid', 'Artificer'], brief: '30 ft melee spell attack: 1d6 piercing and pull Large or smaller target 10 ft closer.', attack: { kind: 'melee', damage: '1d6', damageType: 'piercing', range: '30 ft' } },
  { id: 'shillelagh', name: 'Shillelagh', level: 0, school: 'transmutation', book: 'PHB', castingTime: 'bonus', concentration: false, classes: ['Druid'], brief: 'Bonus action: imbue club/quarterstaff to attack using WIS with a 1d8 magical bludgeoning die.' },
  { id: 'vicious-mockery', name: 'Vicious Mockery', level: 0, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard'], brief: '60 ft WIS save or psychic damage and disadvantage on target’s next attack.', attack: { kind: 'save', damage: '1d4', damageType: 'psychic', range: '60 ft', saveAbility: 'WIS' } },
  { id: 'guidance', name: 'Guidance', level: 0, school: 'divination', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric', 'Druid', 'Artificer'], brief: 'Touch ally adds +1d4 to one ability check within 1 minute.' },
  { id: 'mage-hand', name: 'Mage Hand', level: 0, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: '30 ft spectral hand manipulates objects up to 10 lb.' },
  { id: 'minor-illusion', name: 'Minor Illusion', level: 0, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: 'Create a 5 ft illusory image or sound for 1 minute.' },
  { id: 'prestidigitation', name: 'Prestidigitation', level: 0, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: 'Minor sensory tricks, cleaning, lighting, and theatrical sparks.' },
  { id: 'thaumaturgy', name: 'Thaumaturgy', level: 0, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric'], brief: 'Minor divine wonders: booming voice, tremors, flickering flames, slamming doors.' },
  { id: 'light', name: 'Light', level: 0, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Sorcerer', 'Wizard', 'Artificer'], brief: 'Touch object sheds bright light in a 20 ft radius (and 20 ft dim) for 1 hour.' },
  // Level 1
  { id: 'shield', name: 'Shield', level: 1, school: 'abjuration', book: 'PHB', castingTime: 'reaction', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: 'Reaction: +5 AC until start of next turn and completely blocks Magic Missile.' },
  { id: 'silvery-barbs', name: 'Silvery Barbs', level: 1, school: 'enchantment', book: 'SCC', castingTime: 'reaction', concentration: false, classes: ['Bard', 'Sorcerer', 'Wizard'], brief: 'Reaction (60 ft): force successful foe to reroll d20 (use lower) and grant an ally advantage.' },
  { id: 'absorb-elements', name: 'Absorb Elements', level: 1, school: 'abjuration', book: 'XGtE', castingTime: 'reaction', concentration: false, classes: ['Druid', 'Ranger', 'Sorcerer', 'Wizard', 'Artificer'], brief: 'Reaction: gain resistance to triggering acid/cold/fire/lightning/thunder + 1d6 next melee hit.' },
  { id: 'mage-armor', name: 'Mage Armor', level: 1, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '8 hours (non-concentration): willing unarmored target’s base AC becomes 13 + DEX.' },
  { id: 'bless', name: 'Bless', level: 1, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric', 'Paladin'], brief: 'Up to 3 allies add +1d4 to attack rolls and saving throws.' },
  { id: 'bane', name: 'Bane', level: 1, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Cleric'], brief: 'Up to 3 foes (CHA save) subtract 1d4 from all attack rolls and saving throws.' },
  { id: 'command', name: 'Command', level: 1, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric', 'Paladin'], brief: '60 ft WIS save: compel target to obey a one-word command (Approach, Drop, Flee, Grovel, Halt).' },
  { id: 'sanctuary', name: 'Sanctuary', level: 1, school: 'abjuration', book: 'PHB', castingTime: 'bonus', concentration: false, classes: ['Cleric', 'Artificer'], brief: 'Bonus action: attackers must pass a WIS save to target the warded ally.' },
  { id: 'healing-word', name: 'Healing Word', level: 1, school: 'evocation', book: 'PHB', castingTime: 'bonus', concentration: false, classes: ['Bard', 'Cleric', 'Druid'], brief: '60 ft bonus action heal restoring 1d4 + spellcasting modifier HP.' },
  { id: 'cure-wounds', name: 'Cure Wounds', level: 1, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Artificer'], brief: 'Touch heal restoring 1d8 + spellcasting modifier HP.' },
  { id: 'hex', name: 'Hex', level: 1, school: 'enchantment', book: 'PHB', castingTime: 'bonus', concentration: true, classes: ['Warlock'], brief: '90 ft curse: +1d6 necrotic on your hits and disadvantage on one ability’s checks.' },
  { id: 'hunters-mark', name: 'Hunter’s Mark', level: 1, school: 'divination', book: 'PHB', castingTime: 'bonus', concentration: true, classes: ['Ranger'], brief: '90 ft quarry: +1d6 weapon damage and advantage on Perception/Survival to track.' },
  { id: 'armor-of-agathys', name: 'Armor of Agathys', level: 1, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Warlock'], brief: 'Gain 5 temp HP per slot level; melee attackers take matching cold damage while temp HP lasts.' },
  { id: 'magic-missile', name: 'Magic Missile', level: 1, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '120 ft: 3 glowing force darts auto-hit for 1d4+1 force damage each.' },
  { id: 'thunderwave', name: 'Thunderwave', level: 1, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Druid', 'Sorcerer', 'Wizard'], brief: '15 ft cube CON save: 2d8 thunder damage and push failed targets 10 ft away.', attack: { kind: 'save', damage: '2d8', damageType: 'thunder', range: '15 ft cube', saveAbility: 'CON' } },
  { id: 'find-familiar', name: 'Find Familiar', level: 1, school: 'conjuration', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Wizard'], brief: 'Ritual: summon a loyal spirit familiar (Owl flyby Help, scout senses, touch spell delivery).' },
  { id: 'detect-magic', name: 'Detect Magic', level: 1, school: 'divination', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Wizard', 'Artificer'], brief: 'Ritual: sense magical auras and their schools within 30 ft for 10 minutes.' },
  { id: 'identify', name: 'Identify', level: 1, school: 'divination', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Bard', 'Wizard', 'Artificer'], brief: 'Ritual: reveal all properties, charges, and attunement rules of a magic item or spell.' },
  { id: 'disguise-self', name: 'Disguise Self', level: 1, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Wizard', 'Artificer'], brief: '1 hour illusory transformation of appearance, clothes, and silhouette.' },
  { id: 'feather-fall', name: 'Feather Fall', level: 1, school: 'transmutation', book: 'PHB', castingTime: 'reaction', concentration: false, classes: ['Bard', 'Sorcerer', 'Wizard', 'Artificer'], brief: 'Reaction: up to 5 falling creatures within 60 ft descend safely at 60 ft/round with zero fall damage.' },
  { id: 'sleep', name: 'Sleep', level: 1, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Wizard'], brief: '90 ft, 20 ft radius: put 5d8 HP of creatures (lowest HP first) unconsciously asleep with no save.' },
  { id: 'fog-cloud', name: 'Fog Cloud', level: 1, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Ranger', 'Sorcerer', 'Wizard'], brief: '120 ft: 20 ft radius sphere of heavily obscured fog canceling sight-based abilities.' },
  { id: 'faerie-fire', name: 'Faerie Fire', level: 1, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Druid', 'Artificer'], brief: '20 ft cube DEX save: outlined foes grant advantage on attacks and cannot benefit from invisibility.' },
  { id: 'entangle', name: 'Entangle', level: 1, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Ranger'], brief: '20 ft square difficult terrain; STR save or Restrained by grasping vines.' },
  { id: 'dissonant-whispers', name: 'Dissonant Whispers', level: 1, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard'], brief: '60 ft WIS save: 3d6 psychic damage and foe must immediately use reaction to flee (provoking OAs).', attack: { kind: 'save', damage: '3d6', damageType: 'psychic', range: '60 ft', saveAbility: 'WIS' } },
  { id: 'guiding-bolt', name: 'Guiding Bolt', level: 1, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric'], brief: '120 ft ranged spell attack: 4d6 radiant damage and next attack against target has advantage.', attack: { kind: 'ranged', damage: '4d6', damageType: 'radiant', range: '120 ft' } },
  { id: 'gift-of-alacrity', name: 'Gift of Alacrity', level: 1, school: 'divination', book: 'EGtW', castingTime: 'long', concentration: false, classes: ['Wizard'], brief: '8 hours: target adds +1d8 to initiative rolls.' },
  { id: 'goodberry', name: 'Goodberry', level: 1, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Druid', 'Ranger'], brief: 'Conjure 10 nourishing berries restoring 1 HP each (24 hr shelf life).' },
  { id: 'wrathful-smite', name: 'Wrathful Smite', level: 1, school: 'evocation', book: 'PHB', castingTime: 'bonus', concentration: true, classes: ['Paladin'], brief: 'Next melee hit deals +1d6 psychic and WIS save or Frightened.' },
  { id: 'cause-fear', name: 'Cause Fear', level: 1, school: 'necromancy', book: 'XGtE', castingTime: 'action', concentration: true, classes: ['Warlock', 'Wizard'], brief: '60 ft WIS save: frighten a creature for up to 1 minute.' },
  // Level 2
  { id: 'misty-step', name: 'Misty Step', level: 2, school: 'conjuration', book: 'PHB', castingTime: 'bonus', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: 'Bonus action: teleport up to 30 ft to an unoccupied space you can see.' },
  { id: 'shadow-blade', name: 'Shadow Blade', level: 2, school: 'illusion', book: 'XGtE', castingTime: 'bonus', concentration: true, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: 'Conjure finesse light thrown psychic sword (2d8 psychic; advantage in dim light/darkness).' },
  { id: 'web', name: 'Web', level: 2, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Sorcerer', 'Wizard', 'Artificer'], brief: '20 ft cube of sticky webs: difficult terrain + DEX save or Restrained.' },
  { id: 'pass-without-trace', name: 'Pass without Trace', level: 2, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Ranger'], brief: '1 hour aura: you and allies within 30 ft gain +10 to Stealth checks and leave no tracks.' },
  { id: 'spiritual-weapon', name: 'Spiritual Weapon', level: 2, school: 'evocation', book: 'PHB', castingTime: 'bonus', concentration: false, classes: ['Cleric'], brief: 'Non-concentration bonus-action spectral weapon dealing 1d8 + WIS force damage.' },
  { id: 'tashas-mind-whip', name: 'Tasha’s Mind Whip', level: 2, school: 'enchantment', book: 'TCoE', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '90 ft INT save: 3d6 psychic, no reactions, and foe chooses only 1 of move/action/bonus.', attack: { kind: 'save', damage: '3d6', damageType: 'psychic', range: '90 ft', saveAbility: 'INT' } },
  { id: 'vortex-warp', name: 'Vortex Warp', level: 2, school: 'conjuration', book: 'SCC', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard', 'Artificer'], brief: '90 ft: teleport willing ally or CON-save-failing foe up to 90 ft.' },
  { id: 'invisibility', name: 'Invisibility', level: 2, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: 'Touch creature turns invisible for up to 1 hour until it attacks or casts a spell.' },
  { id: 'hold-person', name: 'Hold Person', level: 2, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Cleric', 'Druid', 'Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft WIS save: paralyze humanoid (auto-crit melee within 5 ft).' },
  { id: 'mirror-image', name: 'Mirror Image', level: 2, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: 'Non-concentration: 3 illusory duplicates absorb incoming attacks.' },
  { id: 'spike-growth', name: 'Spike Growth', level: 2, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Ranger'], brief: '20 ft radius difficult terrain dealing 2d4 piercing for every 5 ft moved.' },
  { id: 'darkness', name: 'Darkness', level: 2, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft: 15 ft sphere of magical darkness that normal darkvision cannot pierce.' },
  { id: 'suggestion', name: 'Suggestion', level: 2, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '30 ft WIS save: compel target to follow a reasonable course of action for up to 8 hours.' },
  { id: 'detect-thoughts', name: 'Detect Thoughts', level: 2, school: 'divination', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Wizard'], brief: 'Read surface thoughts within 30 ft or probe deeper on failed WIS save.' },
  { id: 'shatter', name: 'Shatter', level: 2, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft, 10 ft sphere CON save: 3d8 thunder damage (disadv for inorganic/stone creatures).', attack: { kind: 'save', damage: '3d8', damageType: 'thunder', range: '60 ft', saveAbility: 'CON' } },
  { id: 'aid', name: 'Aid', level: 2, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Paladin', 'Ranger', 'Artificer'], brief: '8 hours (non-concentration): up to 3 allies gain +5 current and maximum HP (+5/slot).' },
  { id: 'lesser-restoration', name: 'Lesser Restoration', level: 2, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Artificer'], brief: 'Touch: end one disease or blinded, deafened, paralyzed, or poisoned condition.' },
  { id: 'heat-metal', name: 'Heat Metal', level: 2, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Druid', 'Artificer'], brief: '60 ft: heat metal armor/weapon for 2d8 fire + bonus-action repeat and disadv/drop.', attack: { kind: 'save', damage: '2d8', damageType: 'fire', range: '60 ft', saveAbility: 'CON' } },
  { id: 'moonbeam', name: 'Moonbeam', level: 2, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid'], brief: '120 ft: movable 5 ft silvery beam dealing 2d10 radiant (CON save; disadv for shapechangers).', attack: { kind: 'save', damage: '2d10', damageType: 'radiant', range: '120 ft', saveAbility: 'CON' } },
  { id: 'enhance-ability', name: 'Enhance Ability', level: 2, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Cleric', 'Druid', 'Sorcerer', 'Wizard', 'Artificer'], brief: '1 hour: advantage on all ability checks with one chosen ability score.' },
  // Level 3
  { id: 'fireball', name: 'Fireball', level: 3, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '150 ft, 20 ft sphere: DEX save or 8d6 fire damage (half on save).', attack: { kind: 'save', damage: '8d6', damageType: 'fire', range: '150 ft', saveAbility: 'DEX' } },
  { id: 'lightning-bolt', name: 'Lightning Bolt', level: 3, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '100 ft × 5 ft line DEX save: 8d6 lightning damage (half on save).', attack: { kind: 'save', damage: '8d6', damageType: 'lightning', range: '100 ft line', saveAbility: 'DEX' } },
  { id: 'counterspell', name: 'Counterspell', level: 3, school: 'abjuration', book: 'PHB', castingTime: 'reaction', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: 'Reaction (60 ft): interrupt an enemy casting a spell (auto vs ≤3rd; ability check vs higher).' },
  { id: 'spirit-guardians', name: 'Spirit Guardians', level: 3, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric'], brief: '15 ft radiant/necrotic aura halves enemy speed and deals 3d8 WIS-save damage each turn.', attack: { kind: 'save', damage: '3d8', damageType: 'radiant', range: '15 ft aura', saveAbility: 'WIS' } },
  { id: 'hypnotic-pattern', name: 'Hypnotic Pattern', level: 3, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '30 ft cube WIS save: creatures become charmed, incapacitated, and speed 0.' },
  { id: 'fear', name: 'Fear', level: 3, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '30 ft cone WIS save: foes drop held items and must Dash away from you.' },
  { id: 'slow', name: 'Slow', level: 3, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Wizard'], brief: '120 ft, up to 6 foes WIS save: half speed, -2 AC/DEX saves, no reactions, 1 attack/turn.' },
  { id: 'haste', name: 'Haste', level: 3, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Sorcerer', 'Wizard', 'Artificer'], brief: 'Double speed, +2 AC, DEX save advantage, and an extra hasted action each turn.' },
  { id: 'revivify', name: 'Revivify', level: 3, school: 'necromancy', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric', 'Paladin', 'Artificer', 'Druid', 'Ranger'], brief: 'Touch creature dead ≤1 minute to restore life with 1 HP (300 gp diamond).' },
  { id: 'fly', name: 'Fly', level: 3, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: 'Touch willing creature gains a 60 ft flying speed for up to 10 minutes.' },
  { id: 'dispel-magic', name: 'Dispel Magic', level: 3, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Druid', 'Paladin', 'Sorcerer', 'Warlock', 'Wizard', 'Artificer'], brief: '120 ft: automatically end ≤3rd-level spells on target (check vs higher).' },
  { id: 'summon-fey', name: 'Summon Fey', level: 3, school: 'conjuration', book: 'TCoE', castingTime: 'action', concentration: true, classes: ['Druid', 'Ranger', 'Warlock', 'Wizard'], brief: 'Call a tactical Fey Spirit (Fuming/Mirthful/Tricksy) that teleports 30 ft and strikes.' },
  { id: 'conjure-animals', name: 'Conjure Animals', level: 3, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Ranger'], brief: 'Summon fey spirits in beast form (up to 8 CR ¼, 4 CR ½, 2 CR 1, or 1 CR 2).' },
  { id: 'aura-of-vitality', name: 'Aura of Vitality', level: 3, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric', 'Druid', 'Paladin'], brief: '1 minute: bonus action each turn restores 2d6 HP to a creature within 30 ft (20d6 total).' },
  { id: 'leomunds-tiny-hut', name: 'Leomund’s Tiny Hut', level: 3, school: 'evocation', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Bard', 'Wizard'], brief: 'Ritual: 10 ft radius impervious dome sheltering up to 9 allies for an 8-hour Long Rest.' },
  { id: 'sending', name: 'Sending', level: 3, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Wizard'], brief: 'Transmit a 25-word telepathic message across any distance or plane with an immediate reply.' },
  // Level 4
  { id: 'polymorph', name: 'Polymorph', level: 4, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Druid', 'Sorcerer', 'Wizard'], brief: 'Transform ally into a giant beast (T-Rex/Giant Ape) or foe into a harmless critter (WIS save).' },
  { id: 'dimension-door', name: 'Dimension Door', level: 4, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: 'Teleport yourself and one willing ally up to 500 ft anywhere you can visualize.' },
  { id: 'psychic-lance', name: 'Raulothim’s Psychic Lance', level: 4, school: 'enchantment', book: 'FTD', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '120 ft INT save: 7d6 psychic damage and Incapacitated until start of next turn.', attack: { kind: 'save', damage: '7d6', damageType: 'psychic', range: '120 ft', saveAbility: 'INT' } },
  { id: 'find-greater-steed', name: 'Find Greater Steed', level: 4, school: 'conjuration', book: 'XGtE', castingTime: 'long', concentration: false, classes: ['Paladin'], brief: 'Summon a telepathic winged mount (Pegasus, Griffon, Peryton, or Dire Wolf) that shares self-spells.' },
  { id: 'banishment', name: 'Banishment', level: 4, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric', 'Paladin', 'Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft CHA save: remove target to a harmless demiplane (or permanently return extraplanars).' },
  { id: 'greater-invisibility', name: 'Greater Invisibility', level: 4, school: 'illusion', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Wizard'], brief: '1 minute: target stays invisible even while attacking or casting spells.' },
  { id: 'wall-of-fire', name: 'Wall of Fire', level: 4, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Sorcerer', 'Wizard'], brief: '120 ft: blazing wall/ring dealing 5d8 fire damage (DEX save) on creation and turn ends.', attack: { kind: 'save', damage: '5d8', damageType: 'fire', range: '120 ft', saveAbility: 'DEX' } },
  { id: 'death-ward', name: 'Death Ward', level: 4, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric', 'Paladin'], brief: '8 hours (non-concentration): first time target would drop to 0 HP or die instantly, drop to 1 HP instead.' },
  { id: 'shadow-of-moil', name: 'Shadow of Moil', level: 4, school: 'necromancy', book: 'XGtE', castingTime: 'action', concentration: true, classes: ['Warlock'], brief: 'Heavily obscured flame-like shadows: radiant resistance and 2d8 necrotic retaliation vs melee hits.' },
  // Level 5
  { id: 'wall-of-force', name: 'Wall of Force', level: 5, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Wizard'], brief: 'Impervious invisible force barrier or dome dividing the battlefield with no save.' },
  { id: 'synaptic-static', name: 'Synaptic Static', level: 5, school: 'enchantment', book: 'XGtE', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '20 ft sphere INT save: 8d6 psychic and -1d6 to attacks/checks/concentration (non-concentration!).', attack: { kind: 'save', damage: '8d6', damageType: 'psychic', range: '120 ft', saveAbility: 'INT' } },
  { id: 'steel-wind-strike', name: 'Steel Wind Strike', level: 5, school: 'conjuration', book: 'XGtE', castingTime: 'action', concentration: false, classes: ['Ranger', 'Wizard'], brief: 'Melee spell attack against up to 5 foes within 30 ft for 6d10 force each, then teleport beside one.', attack: { kind: 'melee', damage: '6d10', damageType: 'force', range: '30 ft' } },
  { id: 'animate-objects', name: 'Animate Objects', level: 5, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Wizard', 'Artificer'], brief: 'Animate up to 10 Tiny objects (bonus action command: +8 to hit, 1d4+4 bludgeoning each).' },
  { id: 'greater-restoration', name: 'Greater Restoration', level: 5, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Druid', 'Ranger', 'Artificer'], brief: 'Touch: clear exhaustion, charm, petrification, curse, or ability/max-HP reduction.' },
  { id: 'mass-cure-wounds', name: 'Mass Cure Wounds', level: 5, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Druid'], brief: '60 ft, 30 ft sphere: heal up to 6 allies for 3d8 + spellcasting modifier HP.' },
  { id: 'cone-of-cold', name: 'Cone of Cold', level: 5, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Druid', 'Sorcerer', 'Wizard'], brief: '60 ft cone CON save: 8d8 cold damage (half on save).', attack: { kind: 'save', damage: '8d8', damageType: 'cold', range: '60 ft cone', saveAbility: 'CON' } },
  { id: 'hold-monster', name: 'Hold Monster', level: 5, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '90 ft WIS save: paralyze any non-undead creature (auto-crit within 5 ft).' },
  { id: 'telekinesis', name: 'Telekinesis', level: 5, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Sorcerer', 'Wizard'], brief: '60 ft: move Huge or smaller creatures (contested check → Restrained) or 1,000 lb objects.' },
  { id: 'banishing-smite', name: 'Banishing Smite', level: 5, school: 'abjuration', book: 'PHB', castingTime: 'bonus', concentration: true, classes: ['Paladin'], brief: 'Bonus action: next weapon hit deals +5d10 force and banishes targets reduced to ≤50 HP.' },
  { id: 'holy-weapon', name: 'Holy Weapon', level: 5, school: 'evocation', book: 'XGtE', castingTime: 'bonus', concentration: true, classes: ['Cleric', 'Paladin'], brief: 'Bonus action: imbue weapon with +2d8 radiant damage per hit and a 4d8 blinding dismissal burst.' },
  { id: 'wall-of-stone', name: 'Wall of Stone', level: 5, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Sorcerer', 'Wizard', 'Artificer'], brief: 'Sculpt ten 10×10 ft solid stone panels (permanent if concentrated for full 10 minutes).' },
  { id: 'summon-draconic-spirit', name: 'Summon Draconic Spirit', level: 5, school: 'conjuration', book: 'FTD', castingTime: 'action', concentration: true, classes: ['Druid', 'Sorcerer', 'Wizard'], brief: 'Call a flying Large dragon ally (breath weapon + multiattack) and gain its elemental resistance.' },
  // Level 6
  { id: 'chain-lightning', name: 'Chain Lightning', level: 6, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '150 ft DEX save: 10d8 lightning arcs from primary target to 3 additional foes within 30 ft.', attack: { kind: 'save', damage: '10d8', damageType: 'lightning', range: '150 ft', saveAbility: 'DEX' } },
  { id: 'disintegrate', name: 'Disintegrate', level: 6, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '60 ft DEX save: 10d6 + 40 force damage (turns target to ash at 0 HP; shatters Wall of Force).', attack: { kind: 'save', damage: '10d6+40', damageType: 'force', range: '60 ft', saveAbility: 'DEX' } },
  { id: 'heal', name: 'Heal', level: 6, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric', 'Druid'], brief: '60 ft: immediately restore 70 HP and cure blindness, deafness, and all diseases.' },
  { id: 'heroes-feast', name: 'Heroes’ Feast', level: 6, school: 'conjuration', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Bard', 'Cleric', 'Druid'], brief: '24 hr banquet for 12 allies: poison/fear immunity, WIS save adv, and +2d10 max HP.' },
  { id: 'mass-suggestion', name: 'Mass Suggestion', level: 6, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft (non-concentration!): WIS save on up to 12 targets to follow your suggestion for 24 hours.' },
  { id: 'globe-of-invulnerability', name: 'Globe of Invulnerability', level: 6, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Sorcerer', 'Wizard'], brief: '10 ft barrier completely negating all 1st–5th level spells cast from outside.' },
  { id: 'sunbeam', name: 'Sunbeam', level: 6, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric', 'Druid', 'Sorcerer', 'Wizard'], brief: '60 ft radiant line CON save: 6d8 radiant + Blinded; repeatable each turn as an action.', attack: { kind: 'save', damage: '6d8', damageType: 'radiant', range: '60 ft line', saveAbility: 'CON' } },
  { id: 'true-seeing', name: 'True Seeing', level: 6, school: 'divination', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Cleric', 'Sorcerer', 'Warlock', 'Wizard'], brief: '1 hour: grant 120 ft Truesight piercing illusions, invisibility, shapechangers, and the Ethereal.' },
  { id: 'ottos-irresistible-dance', name: 'Otto’s Irresistible Dance', level: 6, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Wizard'], brief: '30 ft (no initial save!): target dances in place, speed 0, disadv on DEX saves/attacks, adv vs it.' },
  // Level 7
  { id: 'forcecage', name: 'Forcecage', level: 7, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Warlock', 'Wizard'], brief: '100 ft (non-concentration, no save): trap foes inside an indestructible 20 ft cage or 10 ft box for 1 hr.' },
  { id: 'plane-shift', name: 'Plane Shift', level: 7, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric', 'Druid', 'Sorcerer', 'Warlock', 'Wizard'], brief: 'Transport up to 8 willing allies to another plane, or banish an unwilling foe (melee spell + CHA save).' },
  { id: 'teleport', name: 'Teleport', level: 7, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Wizard'], brief: 'Instantly transport yourself and up to 8 allies anywhere on the same plane.' },
  { id: 'simulacrum', name: 'Simulacrum', level: 7, school: 'illusion', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Wizard'], brief: 'Sculpt a half-HP snow/ice duplicate of a humanoid or beast that shares all its statistics and spells.' },
  { id: 'crown-of-stars', name: 'Crown of Stars', level: 7, school: 'evocation', book: 'XGtE', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: 'Non-concentration: 7 orbiting motes hurled as bonus-action ranged spell attacks for 4d12 radiant each.', attack: { kind: 'ranged', damage: '4d12', damageType: 'radiant', range: '120 ft' } },
  { id: 'reverse-gravity', name: 'Reverse Gravity', level: 7, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Sorcerer', 'Wizard'], brief: '100 ft, 50 ft cylinder: invert gravity 100 ft upward, suspending unanchored foes helplessly.' },
  { id: 'finger-of-death', name: 'Finger of Death', level: 7, school: 'necromancy', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft CON save: 7d8 + 30 necrotic damage; slain humanoids rise permanently as your zombie.', attack: { kind: 'save', damage: '7d8+30', damageType: 'necrotic', range: '60 ft', saveAbility: 'CON' } },
  { id: 'conjure-celestial', name: 'Conjure Celestial', level: 7, school: 'conjuration', book: 'PHB', castingTime: 'long', concentration: true, classes: ['Cleric'], brief: 'Summon a CR 4 Celestial ally (such as a Couatl with innate spellcasting and shapechanging).' },
  // Level 8
  { id: 'mind-blank', name: 'Mind Blank', level: 8, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Wizard'], brief: '24 hours: immunity to psychic damage, charmed, emotion/thought reading, and all divination.' },
  { id: 'maze', name: 'Maze', level: 8, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Wizard'], brief: '60 ft (no initial save!): banish target into a labyrinthine demiplane until it passes a DC 20 INT check.' },
  { id: 'holy-aura', name: 'Holy Aura', level: 8, school: 'abjuration', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Cleric'], brief: '30 ft aura: allies gain advantage on ALL saves, foes have disadvantage to hit them, fiends/undead blinded.' },
  { id: 'sunburst', name: 'Sunburst', level: 8, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric', 'Druid', 'Sorcerer', 'Wizard'], brief: '150 ft, 60 ft sphere CON save: 12d6 radiant damage + Blinded for 1 minute; dispels darkness.', attack: { kind: 'save', damage: '12d6', damageType: 'radiant', range: '150 ft', saveAbility: 'CON' } },
  { id: 'feeblemind', name: 'Feeblemind', level: 8, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Druid', 'Warlock', 'Wizard'], brief: '150 ft INT save: 4d6 psychic and target’s INT & CHA drop to 1 (no spells/items/speech).', attack: { kind: 'save', damage: '4d6', damageType: 'psychic', range: '150 ft', saveAbility: 'INT' } },
  { id: 'maddening-darkness', name: 'Maddening Darkness', level: 8, school: 'evocation', book: 'XGtE', castingTime: 'action', concentration: true, classes: ['Warlock', 'Wizard'], brief: '150 ft, 60 ft sphere of shrieking darkness: 8d8 psychic WIS save every turn.', attack: { kind: 'save', damage: '8d8', damageType: 'psychic', range: '150 ft', saveAbility: 'WIS' } },
  { id: 'dominate-monster', name: 'Dominate Monster', level: 8, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft WIS save: seize telepathic control of any creature for 1 hour.' },
  // Level 9
  { id: 'wish', name: 'Wish', level: 9, school: 'conjuration', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: 'The mightiest mortal spell: duplicate any 8th-level or lower spell instantaneously with zero cost, or reshape reality.' },
  { id: 'meteor-swarm', name: 'Meteor Swarm', level: 9, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Sorcerer', 'Wizard'], brief: '1 mile range, four 40 ft spheres DEX save: 20d6 fire + 20d6 bludgeoning total devastation.', attack: { kind: 'save', damage: '20d6+20d6', damageType: 'fire', range: '1 mile', saveAbility: 'DEX' } },
  { id: 'foresight', name: 'Foresight', level: 9, school: 'divination', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Bard', 'Druid', 'Warlock', 'Wizard'], brief: '8 hours (non-concentration): cannot be surprised, advantage on ALL attacks/checks/saves, disadv vs you.' },
  { id: 'true-polymorph', name: 'True Polymorph', level: 9, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Bard', 'Warlock', 'Wizard'], brief: 'Transform creature into any CR ≤ level monster (e.g. Adult Gold Dragon) — permanent after 1 hour.' },
  { id: 'mass-heal', name: 'Mass Heal', level: 9, school: 'evocation', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Cleric'], brief: '60 ft: distribute 700 hit points of healing across any number of allies and cure diseases/blind/deaf.' },
  { id: 'power-word-kill', name: 'Power Word Kill', level: 9, school: 'enchantment', book: 'PHB', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '60 ft (no save!): if the target has 100 hit points or fewer, it dies instantly.' },
  { id: 'psychic-scream', name: 'Psychic Scream', level: 9, school: 'enchantment', book: 'XGtE', castingTime: 'action', concentration: false, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'], brief: '90 ft, up to 10 targets INT save: 14d6 psychic damage and Stunned until saved.', attack: { kind: 'save', damage: '14d6', damageType: 'psychic', range: '90 ft', saveAbility: 'INT' } },
  { id: 'shapechange', name: 'Shapechange', level: 9, school: 'transmutation', book: 'PHB', castingTime: 'action', concentration: true, classes: ['Druid', 'Wizard'], brief: '1 hour: freely transform into CR ≤ level monsters while keeping all your class features & spellcasting.' },
  { id: 'true-resurrection', name: 'True Resurrection', level: 9, school: 'necromancy', book: 'PHB', castingTime: 'long', concentration: false, classes: ['Cleric', 'Druid'], brief: 'Restore any creature dead up to 200 years to full life and body (25,000 gp diamonds).' },
];

export interface ForgeClassSlice {
  className: string;
  subclass?: string;
  level: number;
}

export interface ForgeFeatChoice {
  featId: string;
  /** Chosen +1 ability for half-feats (already reflected in abilities, stored for provenance). */
  ability?: AbilityKey;
  /** Chosen sub-option (spellId, fightingStyleId, invocationId, metamagicId, or skillKey). */
  subChoiceId?: string;
}

export interface ForgeSpec {
  name: string;
  player?: string;
  alignment?: string;
  raceId?: string;
  customRace?: string;
  backgroundId?: string;
  customBackground?: string;
  classes: ForgeClassSlice[];
  abilities: Record<AbilityKey, number>;
  skillRanks?: Partial<Record<SkillKey, ProfRank>>;
  featIds?: string[];
  /** Detailed feat selections (half-feat ability & sub-choices for Fey Touched, Fighting Initiate, etc.). */
  featChoices?: ForgeFeatChoice[];
  customFeats?: string[];
  spellIds?: string[];
  customSpells?: { name: string; level: number; brief?: string }[];
  hpMethod?: 'average' | 'max';
  walkSpeedOverride?: number;
  darkvisionOverride?: number;
  portrait?: string | null;
  starterKit?: boolean;
  customWeapon?: { name: string; damage: string; damageType: DamageType; ability: AbilityKey | 'finesse' } | null;
  /** Class feature choices from Guided or Freeform Builder. */
  fightingStyleIds?: string[];
  invocationIds?: string[];
  pactBoonId?: string | null;
  metamagicIds?: string[];
  infusionIds?: string[];
  /** Explicit shop/pack item ids (overrides auto starter kit when non-empty). */
  startingGearIds?: string[];
  /** Starting gold coins added to purse. */
  startingGoldGp?: number;
  /** Extra chosen languages and tools. */
  languages?: string[];
  tools?: string[];
  /** Advancement style and starting XP. */
  advancement?: 'milestone' | 'xp';
  xp?: number;
  /** Roleplay, appearance, faith, and backstory. */
  faith?: string;
  backstory?: string;
  details?: Partial<Identity['details']>;
  roleplay?: Partial<Identity['roleplay']>;
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

function slugify(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom';
}

function parseDamageDice(expr: string): { count: number; sides: number }[] {
  const matches = [...expr.matchAll(/(\d+)\s*d\s*(\d+)/gi)];
  if (matches.length === 0) return [{ count: 1, sides: 8 }];
  return matches.map((m) => ({
    count: Math.max(1, Math.min(20, Number(m[1]) || 1)),
    sides: Math.max(4, Math.min(100, Number(m[2]) || 8)),
  }));
}

/** Suggested optimal ability spread for a given primary class (27-pt standard-style heroic array). */
export function suggestedAbilitiesFor(className: string): Record<AbilityKey, number> {
  const key = className.trim().toLowerCase();
  switch (key) {
    case 'wizard':
    case 'artificer':
      return { STR: 8, DEX: 14, CON: 14, INT: 17, WIS: 12, CHA: 10 };
    case 'cleric':
    case 'druid':
      return { STR: 12, DEX: 14, CON: 14, INT: 10, WIS: 17, CHA: 10 };
    case 'ranger':
      return { STR: 10, DEX: 17, CON: 14, INT: 10, WIS: 15, CHA: 8 };
    case 'warlock':
    case 'sorcerer':
    case 'bard':
      return { STR: 8, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 17 };
    case 'paladin':
      return { STR: 16, DEX: 10, CON: 14, INT: 8, WIS: 10, CHA: 16 };
    case 'rogue':
      return { STR: 8, DEX: 17, CON: 14, INT: 12, WIS: 12, CHA: 14 };
    case 'monk':
      return { STR: 10, DEX: 17, CON: 14, INT: 8, WIS: 16, CHA: 8 };
    case 'barbarian':
      return { STR: 17, DEX: 14, CON: 16, INT: 8, WIS: 10, CHA: 8 };
    default: // Fighter & custom martial
      return { STR: 17, DEX: 12, CON: 16, INT: 10, WIS: 12, CHA: 10 };
  }
}

/** Computes live preview metrics (Total Level, HP, PB, Spell Slots, Hit Dice) without mutating anything. */
export function previewForgeMetrics(spec: ForgeSpec): {
  totalLevel: number;
  pb: number;
  maxHp: number;
  initBonus: number;
  estAc: number;
  slots: Record<number, number>;
  pact: { slots: number; level: number } | null;
  classLabel: string;
} {
  const validSlices = spec.classes.filter((c) => c.level > 0);
  const slices = validSlices.length > 0 ? validSlices : [{ className: 'Fighter', level: 1 }];
  const classes = slices.map((s) => classRecord(s.className, Math.max(1, Math.min(20, Math.floor(s.level))), s.subclass?.trim() || undefined));
  const totalLevel = Math.max(1, Math.min(20, classes.reduce((sum, c) => sum + c.level, 0)));
  const pb = Math.ceil(totalLevel / 4) + 1;
  const conMod = Math.floor((spec.abilities.CON - 10) / 2);
  const dexMod = Math.floor((spec.abilities.DEX - 10) / 2);
  const chaMod = Math.floor((spec.abilities.CHA - 10) / 2);
  const wisMod = Math.floor((spec.abilities.WIS - 10) / 2);
  const intMod = Math.floor((spec.abilities.INT - 10) / 2);

  const race = RACE_CATALOG.find((r) => r.id === spec.raceId);
  const feats = (spec.featIds ?? []).map((id) => FEAT_CATALOG.find((f) => f.id === id)).filter((f): f is FeatEntry => !!f);

  // HP across multiclass levels (first class gets full hitDie at level 1)
  let hp = 0;
  let first = true;
  for (const cls of classes) {
    const perLv = spec.hpMethod === 'max' ? cls.hitDie : Math.floor(cls.hitDie / 2) + 1;
    for (let i = 0; i < cls.level; i++) {
      if (first) {
        hp += Math.max(1, cls.hitDie + conMod);
        first = false;
      } else {
        hp += Math.max(1, perLv + conMod);
      }
    }
    if (cls.id === 'sorcerer' && /draconic/i.test(cls.subclass ?? '')) hp += cls.level;
  }
  if (race?.hpPerLevel) hp += race.hpPerLevel * totalLevel;
  for (const f of feats) {
    if (f.hpPerLevel) hp += f.hpPerLevel * totalLevel;
  }

  let initBonus = dexMod;
  if (feats.some((f) => f.id === 'alert')) initBonus += 5;
  if (race?.id === 'harengon') initBonus += pb;
  if (classes.some((c) => c.id === 'rogue' && /swashbuckler/i.test(c.subclass ?? '') && c.level >= 3)) initBonus += chaMod;
  if (classes.some((c) => c.id === 'ranger' && /gloom stalker/i.test(c.subclass ?? '') && c.level >= 3)) initBonus += wisMod;
  if (classes.some((c) => c.id === 'wizard' && /(war magic|chronurgy)/i.test(c.subclass ?? '') && c.level >= 2)) initBonus += intMod;

  const primaryId = classes[0]!.id;
  let estAc = 10 + dexMod;
  if (race?.id === 'tortle') estAc = 17;
  else if (primaryId === 'paladin' || primaryId === 'fighter' || primaryId === 'cleric') estAc = 18;
  else if (primaryId === 'artificer' || primaryId === 'ranger' || primaryId === 'druid') estAc = 14 + Math.min(2, dexMod) + (primaryId === 'ranger' ? 0 : 2);
  else if (primaryId === 'rogue' || primaryId === 'bard' || primaryId === 'warlock') estAc = 12 + dexMod;
  else if (primaryId === 'barbarian') estAc = 10 + dexMod + conMod;
  else if (primaryId === 'monk') estAc = 10 + dexMod + wisMod;
  if (race?.id === 'warforged') estAc += 1;

  const { slots, pact } = computeSpellSlots(classes);
  const classLabel = classes
    .map((c) => (c.subclass ? `${c.subclass.replace(/^(Path of the|College of|Oath of the|Oath of|Circle of the|Circle of|Way of the|Way of|School of|The)\s+/i, '')} ${c.level}` : `${c.name} ${c.level}`))
    .join(' / ');

  return { totalLevel, pb, maxHp: Math.max(1, hp), initBonus, estAc, slots, pact, classLabel };
}

/**
 * Full Multi-Book 2014–2023 Multiclass Character Forger.
 * Produces a 100% Zod-valid Schema v3 Character ready for immediate Arena combat, spellcasting, and leveling.
 */
export function forgeCharacter(spec: ForgeSpec): Character {
  const rawSlices = spec.classes.filter((c) => c.level > 0);
  const slices = rawSlices.length > 0 ? rawSlices : [{ className: 'Fighter', level: 1 }];

  // Clamp total levels to 20 cleanly
  let budget = 20;
  const classes: CharacterClass[] = [];
  for (const sl of slices) {
    if (budget <= 0) break;
    const lv = Math.max(1, Math.min(budget, Math.floor(sl.level)));
    budget -= lv;
    const rec = classRecord(sl.className || 'Fighter', lv, sl.subclass?.trim() || undefined);
    // Recognize custom subclasses granting spellcasting (Eldritch Knight / Arcane Trickster)
    if (rec.id === 'fighter' && /eldritch knight/i.test(rec.subclass ?? '')) rec.spellcasting = 'INT';
    if (rec.id === 'rogue' && /arcane trickster/i.test(rec.subclass ?? '')) rec.spellcasting = 'INT';
    classes.push(rec);
  }

  const metrics = previewForgeMetrics({ ...spec, classes: classes.map((c) => ({ className: c.name, subclass: c.subclass, level: c.level })) });
  const totalLevel = metrics.totalLevel;
  const pb = metrics.pb;
  const primary = classes[0]!;
  const cantripDice = totalLevel >= 17 ? 4 : totalLevel >= 11 ? 3 : totalLevel >= 5 ? 2 : 1;

  const race = RACE_CATALOG.find((r) => r.id === spec.raceId);
  const raceName = spec.customRace?.trim() || race?.name || 'Human';
  const bg = BACKGROUND_CATALOG.find((b) => b.id === spec.backgroundId);
  const bgName = spec.customBackground?.trim() || bg?.name || 'Adventurer';

  // Hit Dice across all multiclass dice pools (full d6/d8/d10/d12 5e support)
  const hitDice: Character['vitals']['hitDice'] = {
    d6: { cur: 0, max: 0 },
    d8: { cur: 0, max: 0 },
    d10: { cur: 0, max: 0 },
  };
  for (const cls of classes) {
    const key: HitDieSize = cls.hitDie <= 6 ? 'd6' : cls.hitDie <= 8 ? 'd8' : cls.hitDie <= 10 ? 'd10' : 'd12';
    if (!hitDice[key]) hitDice[key] = { cur: 0, max: 0 };
    hitDice[key]!.cur += cls.level;
    hitDice[key]!.max += cls.level;
  }

  // Skills (merge racial + background defaults + explicit forge selections; 0 never wipes race/BG profs)
  const skills = Object.fromEntries(SRD_SKILLS.map((s) => [s.key, 0 as ProfRank])) as Record<SkillKey, ProfRank>;
  if (race?.grantsSkills) {
    for (const sk of race.grantsSkills) skills[sk] = Math.max(skills[sk], 1) as ProfRank;
  }
  if (bg) {
    for (const sk of bg.skills) skills[sk] = Math.max(skills[sk], 1) as ProfRank;
  }
  if (spec.skillRanks) {
    for (const [k, v] of Object.entries(spec.skillRanks)) {
      if (k in skills && (v === 0 || v === 1 || v === 2)) {
        skills[k as SkillKey] = Math.max(skills[k as SkillKey], v) as ProfRank;
      }
    }
  }

  // Saving throws (first class gives starting 2 saves; Resilient feats, Slippery Mind, Diamond Soul add saves)
  const saveSet = new Set<AbilityKey>(primary.saves);
  // PHB p. 164 Armor / Weapon / Tool Proficiencies: Primary gets full starting profs; multiclass adds PHB p.164 subset
  const primaryRule = classRuleFor(primary.name);
  const armorSet = new Set<string>(primaryRule ? primaryRule.armorProfs : ['Light armor', 'Medium armor', 'Shields']);
  const weaponSet = new Set<string>(primaryRule ? primaryRule.weaponProfs : ['Simple weapons', 'Martial weapons']);
  const toolNames = new Set<string>([...(primaryRule?.toolProfs ?? []), ...(bg?.tools ?? []), ...(spec.tools ?? [])]);
  for (const extraCls of classes.slice(1)) {
    const r = classRuleFor(extraCls.name);
    if (!r) continue;
    for (const a of r.multiclassArmorProfs) armorSet.add(a);
    for (const w of r.multiclassWeaponProfs) weaponSet.add(w);
    for (const t of r.multiclassToolProfs) toolNames.add(t);
  }

  const items: Item[] = [];
  const attacks: AttackEntry[] = [];
  const spells: Spell[] = [];
  const features: Feature[] = [];
  const resources: ResourcePool[] = [];
  const autoSpellProvenance = new Map<string, string>();

  // Spell Slots & Pact Slots
  for (const [lvStr, count] of Object.entries(metrics.slots)) {
    const lv = Number(lvStr);
    resources.push({
      id: `slots-${lv}`,
      name: `${ORDINAL[lv] ?? `${lv}th`}-level Slots`,
      owner: { kind: 'feature', id: primary.id },
      max: count,
      cur: count,
      recharge: 'long',
      legacyRest: 'long',
      legacyKey: '',
      ck: null,
      slotLevel: lv,
      territory: 'arcane',
    });
  }
  if (metrics.pact && metrics.pact.slots > 0) {
    resources.push({
      id: 'pact-slots',
      name: `Pact Slots (${ORDINAL[metrics.pact.level] ?? `${metrics.pact.level}th`})`,
      owner: { kind: 'feature', id: 'warlock' },
      max: metrics.pact.slots,
      cur: metrics.pact.slots,
      recharge: 'short',
      legacyRest: 'short',
      legacyKey: '',
      ck: null,
      slotLevel: metrics.pact.level,
      territory: 'arcane',
    });
  }

  // Race Features, Senses, Natural Armor, Resistances, Innate Spells & Resources
  const raceEffects: Effect[] = [];
  const dv = spec.darkvisionOverride ?? race?.darkvision ?? 0;
  if (dv > 0) raceEffects.push({ type: 'sense', sense: 'darkvision', range: dv });
  if (race?.flySpeed) raceEffects.push({ type: 'speed', mode: 'fly', value: race.flySpeed });
  if (race?.swimSpeed) raceEffects.push({ type: 'speed', mode: 'swim', value: race.swimSpeed });
  if (race?.climbSpeed) raceEffects.push({ type: 'speed', mode: 'climb', value: race.climbSpeed });
  if (race?.resistances) {
    for (const r of race.resistances) raceEffects.push({ type: 'resistance', damage: r });
  }
  if (race?.naturalAc) {
    raceEffects.push({
      type: 'ac.base',
      base: race.naturalAc.base,
      dexCap: race.naturalAc.dexCap,
      ...(race.naturalAc.ability ? { ability: race.naturalAc.ability } : {}),
      ...(race.naturalAc.allowsShield !== undefined ? { allowsShield: race.naturalAc.allowsShield } : {}),
    });
  }
  if (race?.id === 'warforged') raceEffects.push({ type: 'ac.bonus', value: 1 });
  if (race?.id === 'harengon') raceEffects.push({ type: 'initiative.bonus', value: pb });

  if (race?.innateSpells) {
    for (const ins of race.innateSpells) {
      if (totalLevel >= ins.minLevel && !autoSpellProvenance.has(ins.id)) {
        autoSpellProvenance.set(ins.id, `${race.name} (${race.book})`);
      }
    }
  }

  const raceFeatId = `race-${slugify(raceName)}`;
  if (race?.racialResource) {
    resources.push({
      id: race.racialResource.id,
      name: race.racialResource.name,
      owner: { kind: 'feature', id: raceFeatId },
      max: race.racialResource.max,
      cur: race.racialResource.max === 'pb' ? pb : race.racialResource.max,
      recharge: race.racialResource.recharge,
      legacyRest: race.racialResource.recharge,
      legacyKey: '',
      ck: null,
      territory: 'tempo',
    });
  }

  if (race || spec.customRace?.trim()) {
    features.push({
      id: raceFeatId,
      name: `${raceName} Heritage`,
      source: { kind: 'race', label: race ? `${race.name} (${race.book})` : raceName },
      ck: null,
      brief: race ? race.traits.join(' ') : 'Custom ancestry traits & heritage.',
      detail: null,
      effects: raceEffects,
      ...(race?.racialResource ? { activation: { cost: 'free' as const, pool: race.racialResource.id } } : {}),
      origin: race ? 'official' : 'homebrew',
    });
  }

  if (bg || spec.customBackground?.trim()) {
    features.push({
      id: `bg-${slugify(bgName)}`,
      name: `${bgName} Background`,
      source: { kind: 'background', label: bg ? `${bg.name} (${bg.book})` : bgName },
      ck: null,
      brief: bg ? bg.brief : 'Custom background feature and history.',
      detail: null,
      effects: [],
      origin: bg ? 'official' : 'homebrew',
    });
  }

  // Feats (Official + Detailed featChoices + Custom)
  let featSpeedBonus = 0;
  const featChoiceMap = new Map<string, ForgeFeatChoice>();
  for (const fc of spec.featChoices ?? []) {
    if (fc.featId && !featChoiceMap.has(fc.featId)) featChoiceMap.set(fc.featId, fc);
  }
  const allFeatIds = Array.from(
    new Set<string>([...(spec.featIds ?? []), ...(spec.featChoices ?? []).map((fc) => fc.featId)].filter(Boolean)),
  );
  for (const fid of allFeatIds) {
    const f = FEAT_CATALOG.find((x) => x.id === fid);
    if (!f) continue;
    const fc = featChoiceMap.get(fid);
    if (f.speedBonus) featSpeedBonus += f.speedBonus;
    if (f.grantsSpells) {
      for (const s of f.grantsSpells) {
        if (!autoSpellProvenance.has(s)) autoSpellProvenance.set(s, `${f.name} (${f.book})`);
      }
    }
    if (f.id === 'lightly-armored') {
      armorSet.add('Medium armor');
      armorSet.add('Shields');
    }
    if (f.effects) {
      for (const eff of f.effects) {
        if (eff.type === 'proficiency' && eff.category === 'save') {
          saveSet.add(eff.value as AbilityKey);
        }
      }
    }
    if (fc?.subChoiceId) {
      if (f.subChoiceKind === 'fighting-style') {
        const opt = FIGHTING_STYLES.find((x) => x.id === fc.subChoiceId);
        if (opt && !features.some((x) => x.id === `style-${opt.id}`)) {
          features.push(choiceOptionToFeature(opt, `${f.name} · Fighting Style`, 'feat', 'style'));
        }
      } else if (f.subChoiceKind === 'invocation') {
        const opt = ELDRITCH_INVOCATIONS.find((x) => x.id === fc.subChoiceId);
        if (opt && !features.some((x) => x.id === `inv-${opt.id}`)) {
          features.push(choiceOptionToFeature(opt, `${f.name} · Invocation`, 'feat', 'inv'));
        }
      } else if (f.subChoiceKind === 'metamagic') {
        const opt = METAMAGIC_OPTIONS.find((x) => x.id === fc.subChoiceId);
        if (opt && !features.some((x) => x.id === `meta-${opt.id}`)) {
          features.push(choiceOptionToFeature(opt, `${f.name} · Metamagic`, 'feat', 'meta'));
        }
      } else if (f.subChoiceKind === 'fey-spell' || f.subChoiceKind === 'shadow-spell' || f.subChoiceKind === 'magic-initiate-spell') {
        if (!autoSpellProvenance.has(fc.subChoiceId)) {
          autoSpellProvenance.set(fc.subChoiceId, `${f.name} (${f.book})`);
        }
      } else if (f.subChoiceKind === 'skill-expert' && fc.subChoiceId in skills) {
        skills[fc.subChoiceId as SkillKey] = 2;
      }
    }
    if (f.resource) {
      resources.push({
        id: f.resource.id,
        name: f.resource.name,
        owner: { kind: 'feature', id: `feat-${f.id}` },
        max: f.resource.max,
        cur: f.resource.max === 'pb' ? pb : f.resource.max,
        recharge: f.resource.recharge,
        legacyRest: f.resource.recharge,
        legacyKey: '',
        ck: null,
        territory: 'tempo',
      });
    }
    const detailNotes: string[] = [];
    if (fc?.ability) detailNotes.push(`Chosen +1 ${fc.ability}`);
    if (fc?.subChoiceId) detailNotes.push(`Selection: ${fc.subChoiceId}`);
    features.push({
      id: `feat-${f.id}`,
      name: f.name,
      source: { kind: 'feat', label: `Feat (${f.book})` },
      ck: null,
      brief: f.brief,
      detail: detailNotes.length > 0 ? detailNotes.join(' · ') : null,
      effects: f.effects ? [...f.effects] : [],
      ...(f.resource ? { activation: { cost: 'free' as const, pool: f.resource.id } } : {}),
      origin: 'official',
    });
  }
  for (const cf of spec.customFeats ?? []) {
    const clean = cf.trim();
    if (!clean) continue;
    features.push({
      id: `feat-custom-${slugify(clean)}`,
      name: clean,
      source: { kind: 'feat', label: 'Custom Feat' },
      ck: null,
      brief: 'Custom / Homebrew feat.',
      detail: null,
      effects: [],
      origin: 'homebrew',
    });
  }

  // Class & Subclass Features + Resource Pools for EVERY multiclass slice!
  for (const cls of classes) {
    const cid = cls.id;
    const sub = cls.subclass ?? '';
    const subInfo = SUBCLASS_CATALOG[cls.name]?.find((s) => s.name.toLowerCase() === sub.toLowerCase());

    if (sub) {
      const subEffects: Effect[] = [];
      if (cid === 'rogue' && /swashbuckler/i.test(sub) && cls.level >= 3) {
        subEffects.push({ type: 'special', key: 'rakish-audacity' }, { type: 'special', key: 'fancy-footwork' }, { type: 'initiative.bonus', value: 'CHA' });
      }
      if (cid === 'sorcerer' && /draconic/i.test(sub)) {
        subEffects.push({ type: 'ac.base', base: 13, dexCap: null, allowsShield: true });
      }
      if (cid === 'sorcerer' && /divine soul/i.test(sub)) {
        subEffects.push({ type: 'special', key: 'favored-by-the-gods' });
        resources.push({
          id: 'favored-by-the-gods',
          name: 'Favored by the Gods',
          owner: { kind: 'feature', id: `sub-${cid}` },
          max: 1,
          cur: 1,
          recharge: 'short',
          legacyRest: 'short',
          legacyKey: '',
          ck: null,
          territory: 'tempo',
        });
      }
      // Subclass armor & weapon proficiencies (Heavy Armor Cleric, Hexblade, Valor/Swords Bard, Bladesinger, Armorer/Battle Smith)
      if (cid === 'cleric' && /(life|tempest|war|forge|order|twilight|nature)/i.test(sub)) {
        armorSet.add('Heavy armor');
        if (/(tempest|war|twilight)/i.test(sub)) weaponSet.add('Martial weapons');
      }
      if (cid === 'warlock' && /hexblade/i.test(sub)) {
        armorSet.add('Medium armor');
        armorSet.add('Shields');
        weaponSet.add('Martial weapons');
      }
      if (cid === 'bard' && /valor/i.test(sub) && cls.level >= 3) {
        armorSet.add('Medium armor');
        armorSet.add('Shields');
        weaponSet.add('Martial weapons');
      }
      if (cid === 'bard' && /swords/i.test(sub) && cls.level >= 3) {
        armorSet.add('Medium armor');
        weaponSet.add('Scimitars');
      }
      if (cid === 'wizard' && /bladesinging/i.test(sub) && cls.level >= 2) {
        armorSet.add('Light armor');
      }
      if (cid === 'artificer' && /armorer/i.test(sub) && cls.level >= 3) {
        armorSet.add('Heavy armor');
      }
      if (cid === 'artificer' && /battle smith/i.test(sub) && cls.level >= 3) {
        weaponSet.add('Martial weapons');
      }
      // Subclass auto-prepared / expanded bonus spells
      const bonusEntry = Object.entries(SUBCLASS_BONUS_SPELLS).find(([k]) => k.toLowerCase() === sub.toLowerCase());
      if (bonusEntry) {
        for (const bs of bonusEntry[1]) {
          if (cls.level >= bs.minLevel && !autoSpellProvenance.has(bs.spellId)) {
            autoSpellProvenance.set(bs.spellId, `${sub}`);
          }
        }
      }
      if (cid === 'ranger' && /gloom stalker/i.test(sub) && cls.level >= 3) {
        subEffects.push({ type: 'initiative.bonus', value: 'WIS' }, { type: 'sense', sense: 'darkvision', range: dv >= 60 ? dv + 30 : 60 });
      }
      if (cid === 'cleric' && /twilight/i.test(sub)) {
        subEffects.push({ type: 'sense', sense: 'darkvision', range: 300 }, { type: 'advantage', on: ['initiative'] });
      }
      if (cid === 'wizard' && /(war magic|chronurgy)/i.test(sub) && cls.level >= 2) {
        subEffects.push({ type: 'initiative.bonus', value: 'INT' });
      }
      if (cid === 'wizard' && /bladesinging/i.test(sub) && cls.level >= 2) {
        resources.push({
          id: 'bladesong',
          name: 'Bladesong',
          owner: { kind: 'feature', id: `sub-${cid}` },
          max: 'pb',
          cur: pb,
          recharge: 'long',
          legacyRest: 'long',
          legacyKey: '',
          ck: null,
          territory: 'defence',
        });
      }
      if (cid === 'fighter' && /battle master/i.test(sub) && cls.level >= 3) {
        subEffects.push({ type: 'special', key: 'battle-master' });
        resources.push({
          id: 'superiority-dice',
          name: 'Superiority Dice',
          owner: { kind: 'feature', id: `sub-${cid}` },
          max: cls.level >= 15 ? 6 : cls.level >= 7 ? 5 : 4,
          cur: cls.level >= 15 ? 6 : cls.level >= 7 ? 5 : 4,
          die: cls.level >= 18 ? 12 : cls.level >= 10 ? 10 : 8,
          recharge: 'short',
          legacyRest: 'short',
          legacyKey: '',
          ck: null,
          territory: 'offence',
        });
      }
      features.push({
        id: `sub-${cid}`,
        name: sub,
        source: { kind: 'subclass', label: `${cls.name}${subInfo ? ` (${subInfo.book})` : ''}`, level: cls.level },
        ck: null,
        brief: subInfo?.brief ?? `${cls.name} archetype (${sub}).`,
        detail: null,
        effects: subEffects,
        origin: subInfo ? 'official' : 'homebrew',
      });
    }

    // Core class features & pools
    if (cid === 'rogue') {
      features.push({
        id: 'sneak-attack',
        name: 'Sneak Attack',
        source: { kind: 'class', label: 'Rogue', level: 1 },
        ck: null,
        brief: `Once per turn, deal +${Math.ceil(cls.level / 2)}d6 bonus damage with finesse or ranged weapons.`,
        detail: null,
        effects: [{ type: 'special', key: 'sneak-attack' }],
        territory: 'offence',
        origin: 'official',
      });
      if (cls.level >= 2) {
        features.push({
          id: 'cunning-action',
          name: 'Cunning Action',
          source: { kind: 'class', label: 'Rogue', level: 2 },
          ck: null,
          brief: 'Bonus action: Dash, Disengage, or Hide.',
          detail: null,
          effects: [{ type: 'special', key: 'cunning-action' }],
          activation: { cost: 'bonus', options: ['Dash', 'Disengage', 'Hide'] },
          territory: 'tempo',
          origin: 'official',
        });
      }
      if (cls.level >= 5) {
        features.push({
          id: 'uncanny-dodge',
          name: 'Uncanny Dodge',
          source: { kind: 'class', label: 'Rogue', level: 5 },
          ck: null,
          brief: 'Reaction: halve damage from an attack that hits you from an attacker you can see.',
          detail: null,
          effects: [{ type: 'special', key: 'uncanny-dodge' }],
          activation: { cost: 'reaction' },
          territory: 'defence',
          origin: 'official',
        });
      }
    } else if (cid === 'fighter') {
      resources.push({
        id: 'second-wind',
        name: 'Second Wind',
        owner: { kind: 'feature', id: 'feat-second-wind' },
        max: 1,
        cur: 1,
        recharge: 'short',
        legacyRest: 'short',
        legacyKey: '',
        ck: null,
        territory: 'heal',
      });
      features.push({
        id: 'feat-second-wind',
        name: 'Second Wind',
        source: { kind: 'class', label: 'Fighter', level: 1 },
        ck: null,
        brief: `Bonus action: regain 1d10 + ${cls.level} HP (1/short rest).`,
        detail: null,
        effects: [{ type: 'special', key: 'second-wind' }],
        activation: { cost: 'bonus', pool: 'second-wind', heal: `1d10+${cls.level}` },
        territory: 'heal',
        origin: 'official',
      });
      if (cls.level >= 2) {
        resources.push({
          id: 'action-surge',
          name: 'Action Surge',
          owner: { kind: 'feature', id: 'feat-action-surge' },
          max: cls.level >= 17 ? 2 : 1,
          cur: cls.level >= 17 ? 2 : 1,
          recharge: 'short',
          legacyRest: 'short',
          legacyKey: '',
          ck: null,
          territory: 'tempo',
        });
        features.push({
          id: 'feat-action-surge',
          name: 'Action Surge',
          source: { kind: 'class', label: 'Fighter', level: 2 },
          ck: null,
          brief: 'Take one additional full Action on your turn (recharges on short rest).',
          detail: null,
          effects: [{ type: 'special', key: 'action-surge' }],
          activation: { cost: 'free', pool: 'action-surge' },
          territory: 'tempo',
          origin: 'official',
        });
      }
    } else if (cid === 'paladin') {
      resources.push({
        id: 'lay-on-hands',
        name: 'Lay on Hands',
        owner: { kind: 'feature', id: 'paladin-loh' },
        max: cls.level * 5,
        cur: cls.level * 5,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        territory: 'heal',
      });
      features.push({
        id: 'paladin-loh',
        name: 'Lay on Hands',
        source: { kind: 'class', label: 'Paladin', level: 1 },
        ck: null,
        brief: `Healing pool of ${cls.level * 5} HP (or spend 5 to cure disease/poison).`,
        detail: null,
        effects: [],
        activation: { cost: 'action', pool: 'lay-on-hands' },
        territory: 'heal',
        origin: 'official',
      });
      if (cls.level >= 2) {
        features.push({
          id: 'divine-smite',
          name: 'Divine Smite',
          source: { kind: 'class', label: 'Paladin', level: 2 },
          ck: null,
          brief: 'On a melee hit, expend a spell slot for +2d8 radiant (+1d8/slot above 1st; +1d8 vs undead/fiend).',
          detail: null,
          effects: [],
          territory: 'offence',
          origin: 'official',
        });
      }
    } else if (cid === 'barbarian') {
      const rages = cls.level >= 17 ? 6 : cls.level >= 12 ? 5 : cls.level >= 6 ? 4 : cls.level >= 3 ? 3 : 2;
      const rageDmg = cls.level >= 16 ? 4 : cls.level >= 9 ? 3 : 2;
      resources.push({
        id: 'rage',
        name: 'Rage',
        owner: { kind: 'feature', id: 'feat-rage' },
        max: rages,
        cur: rages,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        territory: 'offence',
      });
      features.push({
        id: 'feat-rage',
        name: 'Rage',
        source: { kind: 'class', label: 'Barbarian', level: 1 },
        ck: null,
        brief: `Bonus action: advantage on STR checks/saves, +${rageDmg} melee damage, resistance to B/P/S damage.`,
        detail: null,
        effects: [],
        activation: { cost: 'bonus', pool: 'rage' },
        territory: 'offence',
        origin: 'official',
      });
    } else if (cid === 'monk' && cls.level >= 2) {
      resources.push({
        id: 'ki-points',
        name: 'Ki Points',
        owner: { kind: 'feature', id: 'feat-ki' },
        max: cls.level,
        cur: cls.level,
        recharge: 'short',
        legacyRest: 'short',
        legacyKey: '',
        ck: null,
        territory: 'tempo',
      });
      features.push({
        id: 'feat-ki',
        name: 'Ki & Martial Arts',
        source: { kind: 'class', label: 'Monk', level: 2 },
        ck: null,
        brief: `${cls.level} Ki/short rest for Flurry of Blows, Patient Defense, Step of the Wind${cls.level >= 5 ? ', and Stunning Strike' : ''}.`,
        detail: null,
        effects: [],
        activation: { cost: 'bonus', pool: 'ki-points' },
        territory: 'tempo',
        origin: 'official',
      });
    } else if (cid === 'bard') {
      const chaMod = Math.max(1, Math.floor((spec.abilities.CHA - 10) / 2));
      const die = cls.level >= 15 ? 12 : cls.level >= 10 ? 10 : cls.level >= 5 ? 8 : 6;
      resources.push({
        id: 'bardic-inspiration',
        name: 'Bardic Inspiration',
        owner: { kind: 'feature', id: 'feat-bardic' },
        max: chaMod,
        cur: chaMod,
        die,
        recharge: cls.level >= 5 ? 'short' : 'long',
        legacyRest: cls.level >= 5 ? 'short' : 'long',
        legacyKey: '',
        ck: null,
        territory: 'tempo',
      });
      features.push({
        id: 'feat-bardic',
        name: 'Bardic Inspiration',
        source: { kind: 'class', label: 'Bard', level: 1 },
        ck: null,
        brief: `Bonus action (60 ft): grant an ally a 1d${die} die to add to an attack, check, or save.`,
        detail: null,
        effects: [],
        activation: { cost: 'bonus', pool: 'bardic-inspiration' },
        territory: 'tempo',
        origin: 'official',
      });
    } else if (cid === 'cleric' && cls.level >= 2) {
      const uses = cls.level >= 18 ? 3 : cls.level >= 6 ? 2 : 1;
      resources.push({
        id: 'channel-divinity',
        name: 'Channel Divinity',
        owner: { kind: 'feature', id: 'feat-cd' },
        max: uses,
        cur: uses,
        recharge: 'short',
        legacyRest: 'short',
        legacyKey: '',
        ck: null,
        territory: 'arcane',
      });
      features.push({
        id: 'feat-cd',
        name: 'Channel Divinity',
        source: { kind: 'class', label: 'Cleric', level: 2 },
        ck: null,
        brief: 'Channel divine power for Turn Undead or your Domain’s signature power (short rest).',
        detail: null,
        effects: [],
        activation: { cost: 'action', pool: 'channel-divinity' },
        territory: 'arcane',
        origin: 'official',
      });
    } else if (cid === 'druid' && cls.level >= 2) {
      resources.push({
        id: 'wild-shape',
        name: 'Wild Shape',
        owner: { kind: 'feature', id: 'feat-wild-shape' },
        max: 2,
        cur: 2,
        recharge: 'short',
        legacyRest: 'short',
        legacyKey: '',
        ck: null,
        territory: 'tempo',
      });
      features.push({
        id: 'feat-wild-shape',
        name: 'Wild Shape',
        source: { kind: 'class', label: 'Druid', level: 2 },
        ck: null,
        brief: 'Transform into a beast or fuel your Circle’s Starry Form / Wildfire Spirit / Symbiotic Entity (2/short rest).',
        detail: null,
        effects: [],
        activation: { cost: 'action', pool: 'wild-shape' },
        territory: 'tempo',
        origin: 'official',
      });
    } else if (cid === 'sorcerer' && cls.level >= 2) {
      resources.push({
        id: 'sorcery-points',
        name: 'Sorcery Points',
        owner: { kind: 'feature', id: 'feat-sorcery' },
        max: cls.level,
        cur: cls.level,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        territory: 'arcane',
      });
      features.push({
        id: 'feat-sorcery',
        name: 'Font of Magic & Metamagic',
        source: { kind: 'class', label: 'Sorcerer', level: 2 },
        ck: null,
        brief: `Spend ${cls.level} Sorcery Points on Metamagic (Quicken, Twin, Subtle, Careful) or Flexible Casting slots.`,
        detail: null,
        effects: [],
        activation: { cost: 'bonus', pool: 'sorcery-points' },
        territory: 'arcane',
        origin: 'official',
      });
    } else if (cid === 'artificer' && cls.level >= 2) {
      features.push({
        id: 'feat-infusions',
        name: 'Infuse Item',
        source: { kind: 'class', label: 'Artificer (TCoE)', level: 2 },
        ck: null,
        brief: `Imbue up to ${cls.level >= 18 ? 6 : cls.level >= 14 ? 5 : cls.level >= 10 ? 4 : cls.level >= 6 ? 3 : 2} mundane objects with Artificer Infusions.`,
        detail: null,
        effects: [],
        territory: 'arcane',
        origin: 'official',
      });
      if (cls.level >= 7) {
        const intMod = Math.max(1, Math.floor((spec.abilities.INT - 10) / 2));
        resources.push({
          id: 'flash-of-genius',
          name: 'Flash of Genius',
          owner: { kind: 'feature', id: 'feat-flash' },
          max: intMod,
          cur: intMod,
          recharge: 'long',
          legacyRest: 'long',
          legacyKey: '',
          ck: null,
          territory: 'defence',
        });
        features.push({
          id: 'feat-flash',
          name: 'Flash of Genius',
          source: { kind: 'class', label: 'Artificer (TCoE)', level: 7 },
          ck: null,
          brief: `Reaction (30 ft): add +${intMod} (INT) to any ally’s ability check or saving throw.`,
          detail: null,
          effects: [],
          activation: { cost: 'reaction', pool: 'flash-of-genius' },
          territory: 'defence',
          origin: 'official',
        });
      }
    } else if (cid === 'wizard') {
      resources.push({
        id: 'arcane-recovery',
        name: 'Arcane Recovery',
        owner: { kind: 'feature', id: 'feat-arcane-recovery' },
        max: 1,
        cur: 1,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        territory: 'arcane',
      });
      features.push({
        id: 'feat-arcane-recovery',
        name: 'Arcane Recovery',
        source: { kind: 'class', label: 'Wizard', level: 1 },
        ck: null,
        brief: `Once per day on a short rest, recover up to ${Math.ceil(cls.level / 2)} combined levels of spell slots.`,
        detail: null,
        effects: [],
        activation: { cost: 'none', pool: 'arcane-recovery' },
        territory: 'arcane',
        origin: 'official',
      });
    } else if (cid === 'ranger') {
      resources.push({
        id: 'favored-foe',
        name: 'Favored Foe',
        owner: { kind: 'feature', id: 'feat-ranger-favored-foe' },
        max: 'pb',
        cur: pb,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        territory: 'offence',
      });
      const ffDie = cls.level >= 14 ? '1d8' : cls.level >= 6 ? '1d6' : '1d4';
      features.push({
        id: 'feat-ranger-favored-foe',
        name: 'Deft Explorer & Favored Foe',
        source: { kind: 'class', label: 'Ranger (TCoE)', level: 1 },
        ck: null,
        brief: `TCoE: Canny Expertise + mark a hit foe (PB/long) for +${ffDie} bonus damage on first hit each turn.`,
        detail: null,
        effects: [],
        activation: { cost: 'free', pool: 'favored-foe' },
        territory: 'offence',
        origin: 'official',
      });
    } else if (cid === 'warlock') {
      for (const arcLv of warlockArcanumLevels(cls.level)) {
        const resId = `mystic-arcanum-${arcLv}`;
        const featId = `feat-mystic-arcanum-${arcLv}`;
        resources.push({
          id: resId,
          name: `Mystic Arcanum (${ORDINAL[arcLv] ?? `${arcLv}th`})`,
          owner: { kind: 'feature', id: featId },
          max: 1,
          cur: 1,
          recharge: 'long',
          legacyRest: 'long',
          legacyKey: '',
          ck: null,
          territory: 'arcane',
        });
        features.push({
          id: featId,
          name: `Mystic Arcanum (${ORDINAL[arcLv] ?? `${arcLv}th`} Level)`,
          source: { kind: 'class', label: 'Warlock', level: arcLv * 2 - 1 },
          ck: null,
          brief: `Cast your chosen ${ORDINAL[arcLv] ?? `${arcLv}th`}-level Warlock spell once per Long Rest without expending a Pact Slot.`,
          detail: null,
          effects: [],
          activation: { cost: 'action', pool: resId },
          territory: 'arcane',
          origin: 'official',
        });
      }
    }

    // Emit ALL remaining canonical 2014–2023 PHB + TCoE class features up to cls.level (Unarmored Defense, Extra Attack, Aura of Protection, Evasion, etc.)
    const coveredKeywords = [
      'second wind',
      'action surge',
      'sneak attack',
      'cunning action',
      'uncanny dodge',
      'lay on hands',
      'divine smite',
      'rage',
      'ki &',
      'bardic inspiration',
      'channel divinity',
      'wild shape',
      'font of magic',
      'infuse item',
      'flash of genius',
      'arcane recovery',
      'deft explorer (canny)',
      'mystic arcanum',
    ];
    for (const m of classFeaturesUpTo(cid, cls.level)) {
      const mLow = m.name.toLowerCase();
      // Skip features already represented with dedicated resource pools above
      if (coveredKeywords.some((kw) => mLow === kw || mLow.startsWith(kw + ' ') || mLow.includes(kw))) {
        // Still apply effects from covered entries if any aren't already on features
        continue;
      }
      const fid = `cls-${cid}-${m.level}-${slugify(m.name)}`;
      if (features.some((f) => f.id === fid)) continue;
      if (m.effects) {
        for (const eff of m.effects) {
          if (eff.type === 'proficiency' && eff.category === 'save') {
            saveSet.add(eff.value as AbilityKey);
          }
        }
      }
      if (cid === 'monk' && m.level === 14 && /diamond soul/i.test(m.name)) {
        (['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as AbilityKey[]).forEach((ab) => saveSet.add(ab));
      }
      if (cid === 'ranger' && m.level === 6 && /roving/i.test(m.name)) {
        featSpeedBonus += 5;
      }
      features.push({
        id: fid,
        name: m.name,
        source: { kind: 'class', label: `${cls.name}${m.book ? ` (${m.book})` : ''}`, level: m.level },
        ck: null,
        brief: m.brief,
        detail: null,
        effects: m.effects ? [...m.effects] : [],
        origin: 'official',
      });
    }
  }

  // Starter Weapons & Armor tailored to primary class (plus custom signature weapon!)
  const hasRogue = classes.some((c) => c.id === 'rogue');
  const hasElvenAcc = allFeatIds.includes('elven-accuracy');
  const hasHexblade = classes.some((c) => c.id === 'warlock' && /hexblade/i.test(c.subclass ?? ''));
  const hasBattleSmith = classes.some((c) => c.id === 'artificer' && /battle smith/i.test(c.subclass ?? ''));
  const baseItem = { qty: 1, weightSource: 'phb' as const, rarity: 'mundane' as const, attunement: null, ck: null, source: 'PHB', origin: 'official' as const };

  const addWeapon = (
    id: string,
    name: string,
    ability: AbilityKey | 'finesse',
    damage: { count: number; sides: number }[],
    damageType: DamageType,
    range: { kind: 'melee'; reach: number } | { kind: 'ranged'; normal: number; long: number },
    slot: 'main-hand' | 'off-hand' | 'carried',
    properties: string[],
    sneak = false,
    magicBonus = 0,
    origin: 'official' | 'homebrew' = 'official',
  ) => {
    items.push({
      ...baseItem,
      id,
      name,
      kind: 'weapon',
      weight: 3,
      note: properties.join(', '),
      loc: slot === 'carried' ? { carried: true } : { slot },
      origin,
      effects: [{ type: 'attack', profile: { ability, magicBonus, damage, damageType, range, properties, silvered: false, ammunition: null } }],
    });
    attacks.push({
      id: `atk-${id}`,
      name,
      kind: range.kind === 'ranged' ? 'ranged' : 'melee',
      weapon: id,
      spell: null,
      cost: 'action',
      builtin: null,
      sneak: sneak && hasRogue,
      elven: hasElvenAcc && ability !== 'STR',
      ck: null,
      note: properties.join(' · '),
      custom: null,
      origin,
    });
  };

  const addArmor = (id: string, name: string, base: number, dexCap: number | null, weight: number) => {
    items.push({
      ...baseItem,
      id,
      name,
      kind: 'armor',
      weight,
      note: `AC ${base}${dexCap === null ? ' + DEX' : dexCap > 0 ? ` + DEX (max ${dexCap})` : ''}`,
      loc: { slot: 'armor' },
      effects: [{ type: 'ac.base', base, dexCap }],
    });
  };

  const addShield = () => {
    items.push({
      ...baseItem,
      id: 'starter-shield',
      name: 'Shield',
      kind: 'shield',
      weight: 6,
      note: '+2 AC while wielded',
      loc: { slot: 'off-hand' },
      effects: [{ type: 'ac.bonus', value: 2, when: ['held'] }],
    });
  };

  // Class Choices from Guided / Freeform Builder (Fighting Styles, Invocations, Pact Boon, Metamagic, Infusions)
  for (const id of spec.fightingStyleIds ?? []) {
    const opt = FIGHTING_STYLES.find((x) => x.id === id);
    if (opt && !features.some((f) => f.id === `style-${opt.id}`)) {
      features.push(choiceOptionToFeature(opt, 'Fighting Style', 'class', 'style'));
    }
  }
  for (const id of spec.invocationIds ?? []) {
    const opt = ELDRITCH_INVOCATIONS.find((x) => x.id === id);
    if (opt && !features.some((f) => f.id === `inv-${opt.id}`)) {
      features.push(choiceOptionToFeature(opt, 'Eldritch Invocation', 'class', 'inv'));
    }
  }
  if (spec.pactBoonId) {
    const boon = PACT_BOONS.find((x) => x.id === spec.pactBoonId);
    if (boon && !features.some((f) => f.id === `boon-${boon.id}`)) {
      features.push(choiceOptionToFeature(boon, 'Pact Boon', 'class', 'boon'));
    }
  }
  for (const id of spec.metamagicIds ?? []) {
    const opt = METAMAGIC_OPTIONS.find((x) => x.id === id);
    if (opt && !features.some((f) => f.id === `meta-${opt.id}`)) {
      features.push(choiceOptionToFeature(opt, 'Metamagic', 'class', 'meta'));
    }
  }
  for (const id of spec.infusionIds ?? []) {
    const opt = ARTIFICER_INFUSIONS.find((x) => x.id === id);
    if (opt && !features.some((f) => f.id === `inf-${opt.id}`)) {
      features.push(choiceOptionToFeature(opt, 'Artificer Infusion', 'class', 'inf'));
    }
  }

  const hasExplicitGear = Array.isArray(spec.startingGearIds) && spec.startingGearIds.length > 0;
  if (hasExplicitGear) {
    const occupiedSlots = new Set<string>();
    const idCount = new Map<string, number>();
    for (const gearId of spec.startingGearIds!) {
      const entry = SHOP_CATALOG.find((x) => x.id === gearId);
      if (!entry) continue;
      const n = (idCount.get(gearId) ?? 0) + 1;
      idCount.set(gearId, n);
      let loc: Item['loc'] = { carried: true };
      if (entry.defaultSlot && !occupiedSlots.has(entry.defaultSlot)) {
        loc = { slot: entry.defaultSlot };
        occupiedSlots.add(entry.defaultSlot);
      }
      const { item, attack } = buildItemFromShop(entry, {
        loc,
        idSuffix: n > 1 ? String(n) : undefined,
        hasElvenAcc,
        hasRogue,
      });
      items.push(item);
      if (attack && !attacks.some((a) => a.id === attack.id)) {
        attacks.push(attack);
      }
    }
    if (spec.customWeapon && spec.customWeapon.name.trim()) {
      const cw = spec.customWeapon;
      addWeapon(
        `wpn-${slugify(cw.name)}`,
        cw.name.trim(),
        cw.ability,
        parseDamageDice(cw.damage),
        cw.damageType,
        { kind: 'melee', reach: 5 },
        occupiedSlots.has('main-hand') ? 'carried' : 'main-hand',
        ['Custom Weapon'],
        cw.ability === 'finesse' || cw.ability === 'DEX',
        0,
        'homebrew',
      );
    }
  } else if (spec.starterKit !== false) {
    // Armor (Tortle uses Natural Armor AC 17 from its Race feature in both pack and starterKit modes)
    if (race?.id === 'tortle') {
      // Natural Armor AC 17 already granted via race feature effects
    } else if (primary.id === 'paladin' || primary.id === 'fighter' || (primary.id === 'cleric' && /(life|tempest|war|forge|order|twilight|nature)/i.test(primary.subclass ?? ''))) {
      addArmor('chain-mail', totalLevel >= 5 ? 'Splint Armor' : 'Chain Mail', totalLevel >= 5 ? 17 : 16, 0, 55);
      addShield();
    } else if (primary.id === 'artificer' || primary.id === 'ranger' || primary.id === 'druid' || hasHexblade || primary.id === 'cleric') {
      addArmor('breastplate', totalLevel >= 5 ? 'Half Plate' : 'Scale Mail', totalLevel >= 5 ? 15 : 14, 2, 40);
      if (primary.id !== 'ranger') addShield();
    } else if (primary.id === 'rogue' || primary.id === 'bard' || primary.id === 'warlock' || (primary.id === 'wizard' && /bladesinging/i.test(primary.subclass ?? ''))) {
      addArmor('studded-leather', 'Studded Leather', 12, null, 13);
    }

    // Custom signature weapon or class primary weapon
    if (spec.customWeapon && spec.customWeapon.name.trim()) {
      const cw = spec.customWeapon;
      addWeapon(
        `wpn-${slugify(cw.name)}`,
        cw.name.trim(),
        cw.ability,
        parseDamageDice(cw.damage),
        cw.damageType,
        { kind: 'melee', reach: 5 },
        'main-hand',
        ['Custom Weapon'],
        cw.ability === 'finesse' || cw.ability === 'DEX',
        0,
        'homebrew',
      );
    } else if (primary.id === 'rogue' || primary.id === 'bard' || (primary.id === 'wizard' && /bladesinging/i.test(primary.subclass ?? ''))) {
      addWeapon('rapier', 'Rapier', hasHexblade ? 'CHA' : 'finesse', [{ count: 1, sides: 8 }], 'piercing', { kind: 'melee', reach: 5 }, 'main-hand', ['finesse'], true);
      addWeapon('dagger', 'Dagger', 'finesse', [{ count: 1, sides: 4 }], 'piercing', { kind: 'melee', reach: 5 }, 'carried', ['finesse', 'light', 'thrown'], true);
    } else if (primary.id === 'ranger') {
      addWeapon('longbow', 'Longbow', 'DEX', [{ count: 1, sides: 8 }], 'piercing', { kind: 'ranged', normal: 150, long: 600 }, 'main-hand', ['ammunition', 'heavy', 'two-handed'], true);
      addWeapon('shortsword', 'Shortsword', 'finesse', [{ count: 1, sides: 6 }], 'piercing', { kind: 'melee', reach: 5 }, 'carried', ['finesse', 'light'], true);
    } else if (primary.id === 'barbarian') {
      addWeapon('greataxe', 'Greataxe', 'STR', [{ count: 1, sides: 12 }], 'slashing', { kind: 'melee', reach: 5 }, 'main-hand', ['heavy', 'two-handed']);
    } else if (primary.id === 'monk') {
      const die = primary.level >= 17 ? 10 : primary.level >= 11 ? 8 : primary.level >= 5 ? 6 : 4;
      addWeapon('unarmed', 'Unarmed Strike', 'finesse', [{ count: 1, sides: die }], 'bludgeoning', { kind: 'melee', reach: 5 }, 'main-hand', ['finesse', 'martial arts']);
    } else if (primary.id === 'artificer') {
      addWeapon('infused-weapon', hasBattleSmith ? 'Infused Warhammer (+1)' : 'Light Crossbow', hasBattleSmith ? 'INT' : 'DEX', [{ count: 1, sides: 8 }], hasBattleSmith ? 'bludgeoning' : 'piercing', hasBattleSmith ? { kind: 'melee', reach: 5 } : { kind: 'ranged', normal: 80, long: 320 }, 'main-hand', hasBattleSmith ? ['versatile', 'infused'] : ['ammunition', 'loading'], false, hasBattleSmith ? 1 : 0);
    } else if (primary.id === 'paladin' || primary.id === 'fighter' || primary.id === 'cleric' || hasHexblade) {
      addWeapon(
        'primary-blade',
        primary.id === 'cleric' ? 'Warhammer' : 'Longsword',
        hasHexblade ? 'CHA' : 'STR',
        [{ count: 1, sides: 8 }],
        primary.id === 'cleric' ? 'bludgeoning' : 'slashing',
        { kind: 'melee', reach: 5 },
        'main-hand',
        ['versatile'],
      );
    } else {
      addWeapon('quarterstaff', 'Arcane Quarterstaff', 'STR', [{ count: 1, sides: 6 }], 'bludgeoning', { kind: 'melee', reach: 5 }, 'main-hand', ['versatile', 'focus']);
    }
  }

  // Starting gold purse (defaults to official background starting gold when in packs/starterKit mode)
  const goldGp = spec.startingGoldGp ?? (spec.starterKit !== false ? (bg?.startingGoldGp ?? 15) : 0);
  if (goldGp > 0) {
    items.push(makeGoldCoinItem(goldGp));
  }

  // Class Movement Bonuses (Barbarian Fast Movement +10 ft if not wearing heavy armor; Monk Unarmored Movement if no armor/shield)
  const equippedArmor = items.find((it) => it.kind === 'armor' && 'slot' in it.loc && it.loc.slot === 'armor');
  const equippedShield = items.find((it) => it.kind === 'shield' && 'slot' in it.loc && it.loc.slot === 'off-hand');
  const wearingHeavyArmor = Boolean(
    equippedArmor && equippedArmor.effects.some((e) => e.type === 'ac.base' && e.dexCap === 0),
  );
  const barbSlice = classes.find((c) => c.id === 'barbarian');
  if (barbSlice && barbSlice.level >= 5 && !wearingHeavyArmor) {
    featSpeedBonus += 10;
  }
  const monkSlice = classes.find((c) => c.id === 'monk');
  if (monkSlice && monkSlice.level >= 2 && !equippedArmor && !equippedShield) {
    featSpeedBonus += monkSlice.level >= 18 ? 30 : monkSlice.level >= 14 ? 25 : monkSlice.level >= 10 ? 20 : monkSlice.level >= 6 ? 15 : 10;
  }

  // Spells (Explicitly chosen + auto-granted racial/feat/subclass spells + PHB p.164 auto-class starter spells if none chosen)
  const explicitSpellIds = new Set<string>(spec.spellIds ?? []);
  const primarySpellStat = classes.find((c) => c.spellcasting)?.spellcasting ?? null;
  if (explicitSpellIds.size === 0 && primarySpellStat && spec.starterKit !== false) {
    // Per-class max learnable spell level (PHB p. 164) & subclass spell lists (Eldritch Knight, Arcane Trickster, Divine Soul)
    const classMaxByList = new Map<string, number>();
    for (const c of classes) {
      const maxLv = maxLearnableSpellLevelFor(c.name, c.level, c.subclass);
      for (const listName of spellListClassesFor(c.name, c.subclass)) {
        classMaxByList.set(listName, Math.max(classMaxByList.get(listName) ?? -1, maxLv));
      }
    }
    for (const sp of EXPANDED_SPELLS) {
      const eligible = sp.classes.some((cName) => {
        const cap = classMaxByList.get(cName);
        return cap !== undefined && sp.level <= cap;
      });
      if (eligible) {
        explicitSpellIds.add(sp.id);
        if (explicitSpellIds.size >= 6) break;
      }
    }
  }
  const chosenSpellIds = new Set<string>([...explicitSpellIds, ...autoSpellProvenance.keys()]);

  for (const spId of chosenSpellIds) {
    const sp = EXPANDED_SPELLS.find((x) => x.id === spId);
    if (!sp) continue;
    const via = autoSpellProvenance.get(spId) ?? `${primary.name} (${sp.book})`;
    spells.push({
      id: sp.id,
      name: sp.name,
      level: sp.level,
      school: sp.school,
      known: true,
      knownVia: via,
      castingTime: sp.castingTime,
      concentration: sp.concentration,
      components: { v: true, s: true, m: false, material: null },
      meta: `${sp.level === 0 ? 'Cantrip' : `Level ${sp.level}`} ${sp.school} · ${sp.book}`,
      ck: null,
      brief: sp.brief,
      detail: sp.brief,
      origin: 'official',
    });
    if (sp.attack) {
      const dmg = sp.level === 0 ? sp.attack.damage.replace(/^1d/, `${cantripDice}d`) : sp.attack.damage;
      attacks.push({
        id: `atk-${sp.id}`,
        name: sp.name,
        kind: sp.attack.kind,
        weapon: null,
        spell: sp.id,
        cost: sp.castingTime === 'bonus' ? 'bonus' : sp.castingTime === 'reaction' ? 'reaction' : 'action',
        builtin: null,
        sneak: false,
        elven: hasElvenAcc && sp.attack.kind !== 'save',
        ck: null,
        note: `${sp.attack.range} · ${sp.book}`,
        custom: {
          stat: sp.attack.kind === 'save' ? 'SAVE' : (primarySpellStat ?? 'CHA'),
          bonus: 0,
          damage: dmg,
          proficient: true,
          damageTypes: [sp.attack.damageType],
          range: sp.attack.range,
          ...(sp.attack.saveAbility ? { saveAbility: sp.attack.saveAbility } : {}),
        },
        origin: 'official',
      });
    }
  }
  for (const cs of spec.customSpells ?? []) {
    const clean = cs.name.trim();
    if (!clean) continue;
    spells.push({
      id: `spell-custom-${slugify(clean)}`,
      name: clean,
      level: Math.max(0, Math.min(9, cs.level)),
      known: true,
      knownVia: 'Custom',
      castingTime: 'action',
      concentration: false,
      components: { v: true, s: true, m: false, material: null },
      meta: `${cs.level === 0 ? 'Cantrip' : `Level ${cs.level}`} · Homebrew`,
      ck: null,
      brief: cs.brief?.trim() || 'Custom / Homebrew spell.',
      detail: cs.brief?.trim() || null,
      origin: 'homebrew',
    });
  }

  const walkSpeed = spec.walkSpeedOverride ?? (race?.walkSpeed ?? 30);
  const spellLabels = classes.filter((c) => c.spellcasting).map((c) => `${c.name} (${c.spellcasting})`);
  const langList = Array.from(new Set<string>([...(race ? race.languages : ['Common']), ...(spec.languages ?? [])])).filter(Boolean);
  const expLabel =
    spec.advancement === 'xp'
      ? `${(spec.xp ?? xpForLevel(totalLevel)).toLocaleString()} XP · Lv ${totalLevel}`
      : `Milestone · Lv ${totalLevel}`;

  const backstoryParts: string[] = [];
  if (spec.faith?.trim()) backstoryParts.push(`Faith / Patron: ${spec.faith.trim()}`);
  if (spec.backstory?.trim()) backstoryParts.push(spec.backstory.trim());

  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    identity: {
      name: spec.name.trim() || 'Adventurer',
      player: spec.player?.trim() ?? '',
      alignment: spec.alignment?.trim() || 'Neutral Good',
      race: raceName,
      background: bgName,
      classLabel: metrics.classLabel,
      experienceLabel: expLabel,
      spellcastingLabel: spellLabels.length > 0 ? spellLabels.join(' / ') : 'None',
      details: {
        age: spec.details?.age?.trim() ?? '',
        height: spec.details?.height?.trim() ?? '',
        eyes: spec.details?.eyes?.trim() ?? '',
        skin: spec.details?.skin?.trim() ?? '',
        hair: spec.details?.hair?.trim() ?? '',
        bodyWeightLb: Math.max(20, Math.round(spec.details?.bodyWeightLb ?? 160)),
      },
      roleplay: {
        personality: spec.roleplay?.personality?.trim() ?? '',
        ideals: spec.roleplay?.ideals?.trim() ?? '',
        bonds: spec.roleplay?.bonds?.trim() ?? '',
        flaws: spec.roleplay?.flaws?.trim() ?? '',
      },
      ...(spec.portrait ? { portrait: spec.portrait } : {}),
    },
    level: totalLevel,
    classes,
    abilities: { ...spec.abilities },
    vitals: {
      hp: metrics.maxHp,
      maxHp: metrics.maxHp,
      temp: 0,
      hitDice,
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: false,
    },
    proficiencies: {
      saves: [...saveSet],
      skills,
      tools: [...toolNames].map((name) => ({ id: slugify(name), name, rank: 1 as ProfRank })),
      armor: [...armorSet],
      weapons: [...weaponSet],
      languages: langList.length > 0 ? langList : ['Common'],
      tranceTools: ['', ''],
    },
    movement: { mode: 'foot', bootsMode: 'standard', speedOverride: '' },
    combat: {
      cover: 0,
      concentration: null,
      conditions: [],
      selfStates: [],
      targetStates: [],
      rollMode: 'normal',
      economy: { action: false, bonus: false, reaction: false, sneakAttack: false },
      effects: [],
      cloakOn: false,
      sneakAttackOn: hasRogue,
      critNext: false,
      clockworkArmed: false,
    },
    features,
    attacks,
    spells,
    resources,
    items,
    places: [],
    mount: null,
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: '',
      acqHq: '',
      ledger: backstoryParts.join('\n\n'),
      rulings: [],
      sessionNotes: '',
      combatNotes: '',
      journal: [],
    },
    playbook: [],
    progression: [],
    log: [],
    migrationNotes: [],
    settings: {
      theme: 'grimoire',
      houseRules: { maxHpPerLevel: spec.hpMethod === 'max' },
      manual: {
        acMisc: 0,
        sneakDiceOverride: null,
        ...(walkSpeed !== 30 ? { walkSpeed } : {}),
        ...(featSpeedBonus > 0 ? { speedBonus: featSpeedBonus } : {}),
      },
      upgrades: [],
    },
  };
}

/** 6 Ready-to-Play Multi-Book 2014–2023 Starter Builds (PHB, XGtE, TCoE, SCAG, MPMM, ERLW, SCC). */
export interface IconicPreset {
  id: string;
  tagline: string;
  books: string;
  spec: ForgeSpec;
}

export const ICONIC_PRESETS: readonly IconicPreset[] = [
  {
    id: 'margo-bladesinger',
    tagline: 'Bladesong AC, Booming Blade, Counterspell, Shadow Blade',
    books: 'TCoE · SCAG · SCC',
    spec: {
      name: 'Margo Kettlewell',
      alignment: 'Chaotic Good',
      raceId: 'high-elf',
      backgroundId: 'sage',
      classes: [{ className: 'Wizard', subclass: 'Bladesinging', level: 5 }],
      abilities: { STR: 8, DEX: 16, CON: 14, INT: 18, WIS: 12, CHA: 10 },
      skillRanks: { arcana: 1, history: 1, investigation: 1, perception: 1, acrobatics: 1 },
      featIds: ['war-caster'],
      spellIds: ['booming-blade', 'fire-bolt', 'shield', 'silvery-barbs', 'misty-step', 'shadow-blade', 'counterspell', 'fireball'],
    },
  },
  {
    id: 'bram-gloom-scout',
    tagline: 'Longbow ambush, +WIS initiative, Expertise, Pass without Trace',
    books: 'XGtE · PHB',
    spec: {
      name: 'Bram Oakes',
      alignment: 'Neutral Good',
      raceId: 'wood-elf',
      backgroundId: 'outlander',
      classes: [
        { className: 'Ranger', subclass: 'Gloom Stalker', level: 5 },
        { className: 'Rogue', subclass: 'Scout', level: 3 },
      ],
      abilities: { STR: 10, DEX: 18, CON: 14, INT: 10, WIS: 16, CHA: 8 },
      skillRanks: { stealth: 2, perception: 2, survival: 2, nature: 2, athletics: 1, acrobatics: 1 },
      featIds: ['elven-accuracy', 'sharpshooter'],
      spellIds: ['absorb-elements', 'goodberry', 'hunters-mark', 'pass-without-trace'],
    },
  },
  {
    id: 'nadia-hexblade',
    tagline: 'CHA weapons, Medium Armor, Eldritch Blast, Hex, Pact Slots',
    books: 'XGtE · TCoE · PHB',
    spec: {
      name: 'Nadia Kozlov',
      alignment: 'Chaotic Neutral',
      raceId: 'tiefling',
      backgroundId: 'charlatan',
      classes: [{ className: 'Warlock', subclass: 'The Hexblade', level: 5 }],
      abilities: { STR: 8, DEX: 14, CON: 14, INT: 12, WIS: 10, CHA: 18 },
      skillRanks: { deception: 1, intimidation: 1, arcana: 1, stealth: 1 },
      featIds: ['fey-touched'],
      spellIds: ['eldritch-blast', 'booming-blade', 'shield', 'hex', 'armor-of-agathys', 'shadow-blade', 'counterspell'],
    },
  },
  {
    id: 'piotr-battlesmith',
    tagline: 'INT-infused hammer, Shield, Absorb Elements, Web, Vortex Warp',
    books: 'ERLW · TCoE · XGtE',
    spec: {
      name: 'Piotr Halvorsen',
      alignment: 'Lawful Neutral',
      raceId: 'warforged',
      backgroundId: 'guild-artisan',
      classes: [{ className: 'Artificer', subclass: 'Battle Smith', level: 6 }],
      abilities: { STR: 10, DEX: 14, CON: 16, INT: 18, WIS: 12, CHA: 8 },
      skillRanks: { arcana: 1, investigation: 1, perception: 1, insight: 1, persuasion: 1 },
      featIds: ['war-caster'],
      spellIds: ['guidance', 'fire-bolt', 'shield', 'absorb-elements', 'faerie-fire', 'web', 'vortex-warp'],
    },
  },
  {
    id: 'hester-twilight',
    tagline: '300 ft Darkvision, Heavy Armor, Spirit Guardians, Healing Word',
    books: 'MPMM · TCoE · XGtE',
    spec: {
      name: 'Hester Greaves',
      alignment: 'Lawful Good',
      raceId: 'aasimar',
      backgroundId: 'acolyte',
      classes: [{ className: 'Cleric', subclass: 'Twilight Domain', level: 5 }],
      abilities: { STR: 15, DEX: 10, CON: 14, INT: 10, WIS: 18, CHA: 12 },
      skillRanks: { insight: 1, religion: 1, perception: 1, medicine: 1 },
      featIds: ['resilient-con'],
      spellIds: ['guidance', 'toll-the-dead', 'bless', 'healing-word', 'guiding-bolt', 'spiritual-weapon', 'spirit-guardians', 'revivify'],
    },
  },
  {
    id: 'garrick-vengeance',
    tagline: 'Polearm Master, Sentinel, Divine Smite, Lay on Hands, Misty Step',
    books: 'PHB · XGtE',
    spec: {
      name: 'Garrick Dunstable',
      alignment: 'Lawful Good',
      raceId: 'variant-human',
      backgroundId: 'noble',
      classes: [{ className: 'Paladin', subclass: 'Oath of Vengeance', level: 5 }],
      abilities: { STR: 18, DEX: 10, CON: 14, INT: 10, WIS: 12, CHA: 16 },
      skillRanks: { athletics: 1, insight: 1, intimidation: 1, persuasion: 1, perception: 1 },
      featIds: ['polearm-master', 'sentinel'],
      spellIds: ['bless', 'cure-wounds', 'wrathful-smite', 'misty-step', 'hunters-mark'],
    },
  },
];

export { CLASS_CATALOG, classInfo };
