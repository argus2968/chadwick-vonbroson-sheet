/**
 * How the 15 conditions and the situation states are presented on the play screen: a mark tag (a
 * 5e condition name or a situation key of the mark registry), whether the state helps or hurts,
 * whether it is set larger on the rail, a short name for the situation matrix, and a plain-words
 * effect line. Moved here from the Milestone 2 stand-in view (src/ui/view/defaultView.ts) so the
 * adapter reads it as data. The rules themselves are in src/engine; the old sheet's full rules
 * text is in catalog/rules.ts (CONDITIONS, SELF_STATES, TARGET_STATES).
 *
 * Some effect lines name this character's gear (the Cloak of Displacement, Blind Fighting, the
 * Sentinel Shield), as the approved Milestone 2 screen did; a later pass should split the generic
 * 5e text from what the engine says the state does to this character.
 */

export interface StatePresentation {
  id: string;
  tag: string;
  name: string;
  short?: string;
  lead?: boolean;
  valence?: 'favour' | 'harm';
  effect: string;
}

export interface StatePresentationCatalog {
  conditions: StatePresentation[];
  self: StatePresentation[];
  target: StatePresentation[];
}

export const STATE_PRESENTATION: StatePresentationCatalog = {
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

/** Plain-words line for each skill, from the Milestone 2 screen (the old sheet's SKILL_GUIDE, reworded). */
export const SKILL_USE: Record<string, string> = {
  'acrobatics': 'Balance, aerial stunts, and escaping grapples (contested vs. Athletics).',
  'animal-handling': 'Calming mounts or guiding mundane beasts.',
  'arcana': 'Magic lore, planar runes, and scribing 1st-level spell scrolls (25 gp + 1 day, XGtE p. 133).',
  'athletics': 'Climbing, swimming, jumping, grappling, or shoving.',
  'deception': 'Lying, aliases, forgery and disguise bluffs.',
  'history': 'Waterdeep nobility, ancient planar empires, and forgotten lore.',
  'insight': 'Spotting lies and reading motives.',
  'intimidation': 'Coercion and threats.',
  'investigation': 'Finding traps, secret doors, mechanisms, and illusions.',
  'medicine': 'Diagnosing wounds or stabilizing.',
  'nature': 'Beasts, terrain, and natural hazards.',
  'perception': 'Spotting ambushes and hidden threats. The Sentinel Shield gives advantage (+5 passive).',
  'performance': 'Acting, mimicry, or entertaining.',
  'persuasion': 'Diplomacy, guild deals and negotiations.',
  'religion': 'Deities, fiends, undead, and planar cults.',
  'sleight-of-hand': 'Pickpocketing, palming keys, and legerdemain.',
  'stealth': 'Sneaking and hiding. Serpent Scale Armor gives no Stealth disadvantage.',
  'survival': 'Tracking, foraging, and overland navigation.',
};
