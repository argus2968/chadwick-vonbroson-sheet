/**
 * The rulings panel's data: every switch of src/engine/rulings.ts with what the 2014 to 2023 books
 * say (page from docs/RULES-REVIEW.md), what the old sheet does, and the value the character plays
 * with now; and the house rules Charlie keeps.
 *
 * A switch named after the old sheet's behaviour is `true` when the old behaviour is on (the
 * default). Turning it off follows the books. Nothing here changes a value: `setRuling`,
 * `resetRulings` and `setHouseRule` (src/engine/commands/editing.ts) do, and store the choice with
 * the character (`settings.rulings`).
 */
import type { Character } from '../model/types';
import { RULINGS, RULING_IDS, rulingsOf } from './rulings';
import type { RulingId } from './rulings';

export type ReviewVerdict = 'FIX' | 'JUDGMENT' | 'KEEP' | 'HOUSE RULE';

export interface RulingInfo {
  id: RulingId;
  /** Short name of what the switch decides. */
  title: string;
  /** What the old sheet does (the switch on). */
  oldSheet: string;
  /** What the books say (the switch off). */
  books: string;
  /** Book pages, as docs/RULES-REVIEW.md gives them. */
  source: string;
  /** Item number in docs/RULES-REVIEW.md, or null when the review does not list it. */
  review: string | null;
  verdict: ReviewVerdict | null;
}

export const RULING_INFO: Record<RulingId, Omit<RulingInfo, 'id'>> = {
  steadyAimLastsUntilNewTurn: {
    title: 'Steady Aim lasts until New Turn',
    oldSheet: 'Advantage on every attack roll until New Turn, reaction attacks included.',
    books: 'Advantage on the next attack roll on the current turn only; the attack roll ends it.',
    source: 'TCoE p. 62',
    review: '2',
    verdict: 'FIX',
  },
  incapacitatedSetsSpeedZero: {
    title: 'Incapacitated sets speed to 0',
    oldSheet: 'Incapacitated sets walking and flying speed to 0.',
    books: 'Incapacitated stops actions and reactions and says nothing about speed.',
    source: 'PHB p. 290',
    review: '3',
    verdict: 'FIX',
  },
  oilNegatesParalyzedAndRestrained: {
    title: 'Oil of Slipperiness refuses Paralyzed and Restrained',
    oldSheet: 'With the Oil on, Paralyzed and Restrained cannot be added and their penalties are ignored.',
    books: 'Freedom of Movement stops magical paralysis and restraint only; a nonmagical cause still applies (5 ft of movement escapes a nonmagical restraint).',
    source: 'DMG p. 184, PHB p. 244',
    review: '4',
    verdict: 'FIX',
  },
  underwaterDisadvantageOnSpellAttacks: {
    title: 'Underwater disadvantage on spell attacks',
    oldSheet: 'Underwater gives disadvantage to spell attacks as well as weapon attacks.',
    books: 'Underwater combat penalties apply to weapon attacks only.',
    source: 'PHB p. 198',
    review: '5a',
    verdict: 'FIX',
  },
  rangedAtProneWithin5ftIsDisadvantage: {
    title: 'Ranged attack at a prone target within 5 ft',
    oldSheet: 'Flat disadvantage.',
    books: 'Advantage (attacker within 5 ft of a prone target) and disadvantage (ranged attack with a hostile creature within 5 ft) cancel: a straight roll.',
    source: 'PHB p. 292, p. 195, p. 173',
    review: '6',
    verdict: 'FIX',
  },
  grappledSuppressesCloak: {
    title: 'Grappled suppresses the Cloak of Displacement',
    oldSheet: 'Grappled (speed 0) suppresses the Cloak.',
    books: 'Suppressed while incapacitated, restrained or otherwise unable to move; whether speed 0 counts is a judgment (the review recommends keeping the old reading).',
    source: 'DMG p. 158',
    review: '7a',
    verdict: 'JUDGMENT',
  },
  steadyAimLeavesCloakOn: {
    title: 'Steady Aim leaves the Cloak on',
    oldSheet: 'Steady Aim sets speed to 0 but the Cloak keeps working.',
    books: 'By the same reading as Grappled, speed 0 from Steady Aim suppresses the Cloak until the end of that turn.',
    source: 'DMG p. 158',
    review: '7a',
    verdict: 'JUDGMENT',
  },
  deathWardTriggerLeavesCloakOn: {
    title: 'Death Ward hit leaves the Cloak on',
    oldSheet: 'When Death Ward turns 0 HP into 1, the Cloak stays on.',
    books: 'Any damage switches the Cloak off until the start of his next turn; Death Ward does not change that.',
    source: 'DMG p. 158, PHB p. 230',
    review: '7b',
    verdict: 'FIX',
  },
  sneakAttackNotLimitedPerTurn: {
    title: 'Sneak Attack not limited to once per turn',
    oldSheet: 'Sneak Attack dice are added to every damage roll that qualifies; the "used" chip is only a marker.',
    books: 'Once per turn; a reaction attack on another creature\'s turn can have its own.',
    source: 'PHB p. 96',
    review: '8',
    verdict: 'FIX',
  },
  rakishAudacityIgnoresMount: {
    title: 'Rakish Audacity ignores the mount',
    oldSheet: 'The solo Sneak Attack rule works while mounted.',
    books: 'No other creature may be within 5 ft of him, and the mount he rides is one.',
    source: 'XGtE p. 47',
    review: '9',
    verdict: 'FIX',
  },
  opportunityAttackAlwaysAddsMoveDice: {
    title: 'Opportunity attack always adds Booming Blade movement dice',
    oldSheet: 'The War Caster opportunity attack rolls the movement dice with the hit.',
    books: 'The movement dice are a separate roll, only if the target then moves 5 ft or more.',
    source: 'TCoE p. 106, PHB p. 195',
    review: '10',
    verdict: 'FIX',
  },
  newTurnEndsAllResistance: {
    title: 'New Turn ends every "resist all" effect',
    oldSheet: 'New Turn ends the Raven Queen resistance and the 1-minute potion alike.',
    books: 'Raven Queen lasts until his next turn; the Potion of Invulnerability lasts 1 minute.',
    source: 'MPMM p. 31, DMG p. 188',
    review: '11',
    verdict: 'FIX',
  },
  luckyFavoredLeaveDeathSavePips: {
    title: 'Lucky and Favored leave death save marks',
    oldSheet: 'Lucky or Favored by the Gods on a death save changes the total but not the marks.',
    books: 'They can change the outcome: the marks follow the new total.',
    source: 'XGtE p. 50, PHB p. 167, p. 197',
    review: '12',
    verdict: 'FIX',
  },
  clockworkAttackKeepsHiddenAndInspiration: {
    title: 'Clockwork Amulet attack keeps Hidden and Inspiration',
    oldSheet: 'A Clockwork Amulet attack does not end Hidden or spend Inspiration (nor mark a reaction attack\'s Reaction).',
    books: 'An attack ends Hidden and Inspiration is spent when used; the amulet only replaces the d20 with a 10.',
    source: 'PHB p. 195, p. 125, XGtE p. 137',
    review: '13',
    verdict: 'FIX',
  },
  ringCastCostsOneLevel: {
    title: 'Ring of Spell Storing casts cost 1 level',
    oldSheet: 'Any cast from the Ring takes 1 level off.',
    books: 'A stored spell takes and frees space equal to the level it was stored at; only stored spells can come out.',
    source: 'DMG p. 192',
    review: '14',
    verdict: 'FIX',
  },
  dawnDuskItemsRefillOnLongRest: {
    title: 'Dawn and dusk items refill on a Long Rest',
    oldSheet: 'The Clockwork Amulet and the Masque Charm refill on a Long Rest.',
    books: 'The Amulet comes back at dawn and the Charm at sunset.',
    source: 'XGtE p. 137, SCC p. 39',
    review: 'T2',
    verdict: 'FIX',
  },
  mountSharesShieldUnmounted: {
    title: 'The mount gets the Shield spell unmounted',
    oldSheet: 'The mount shows the Shield spell\'s +5 AC whether or not he rides it.',
    books: 'A spell he casts on himself also targets the mount only while he is mounted on it.',
    source: 'XGtE p. 156',
    review: '15a',
    verdict: 'FIX',
  },
  mountRollsIgnoreBless: {
    title: "The mount's rolls leave out Bless",
    oldSheet: "The mount's saves and attack never add Bless.",
    books: 'Each creature Bless targets adds 1d4 to its attack rolls and saving throws.',
    source: 'PHB p. 219',
    review: '15b',
    verdict: 'FIX',
  },
  longRestKeepsTempHpAndEffects: {
    title: 'Long Rest keeps temporary hit points and effects',
    oldSheet: 'A Long Rest keeps temp HP, Death Ward and the antitoxin, and clears no conditions.',
    books: 'Temporary hit points end on a long rest; antitoxin lasts 1 hour. Death Ward (8 hours) and conditions are kept.',
    source: 'PHB p. 198, p. 151',
    review: '16a, 16c',
    verdict: 'FIX',
  },
  hitDieHealsAtLeastOne: {
    title: 'A Hit Die heals at least 1',
    oldSheet: 'A spent Hit Die heals at least 1.',
    books: 'The total of a Hit Die has a minimum of 0.',
    source: 'PHB p. 186 (errata)',
    review: '16e',
    verdict: 'FIX',
  },
  inspirationAppliesAutomatically: {
    title: 'Inspiration is spent automatically',
    oldSheet: 'With Inspiration, the next attack, check or save gets advantage and spends it, even if it already had advantage.',
    books: 'He chooses the roll he spends Inspiration on.',
    source: 'PHB p. 125',
    review: '17',
    verdict: 'FIX',
  },
  inspirationSkipsDeathSaves: {
    title: 'Inspiration skips death saves',
    oldSheet: 'Inspiration never applies to a death save.',
    books: 'A death save is a saving throw, so Inspiration can be spent on it.',
    source: 'PHB p. 125, p. 197',
    review: '17',
    verdict: 'FIX',
  },
  blindFightingIgnoresBlindedOnPerception: {
    title: 'Blind Fighting ignores Blinded on Perception',
    oldSheet: 'With Blind Fighting, Blinded gives nothing on Perception checks at any range.',
    books: 'Blinded fails checks that need sight; blindsight reaches 10 ft, so sight beyond 10 ft still fails.',
    source: 'PHB p. 290, TCoE p. 41',
    review: '18',
    verdict: 'FIX',
  },
  scrollsIgnoreSilence: {
    title: 'Spell scrolls work inside Silence',
    oldSheet: 'A spell scroll is cast inside Silence whatever its components.',
    books: 'A scroll of a spell with a verbal component cannot be read inside Silence, as with a slot.',
    source: 'PHB p. 203, DMG p. 200',
    review: null,
    verdict: null,
  },
  luckyFavoredForgetAdvantage: {
    title: 'Lucky or Favored drop the attack roll\'s advantage for Sneak Attack',
    oldSheet: 'After Lucky or Favored on an attack roll, the damage roll no longer counts that roll\'s advantage for Sneak Attack.',
    books: 'The attack was still made with advantage, so it still counts.',
    source: 'PHB p. 96',
    review: null,
    verdict: null,
  },
  favoredAlwaysReoffersLucky: {
    title: 'Favored offers Lucky again',
    oldSheet: 'Once Favored by the Gods is added, Lucky is offered on that roll again, even if it was used or the roll was a Clockwork flat 10.',
    books: 'Favored leaves the roll\'s Lucky offer as it was.',
    source: 'PHB p. 167, XGtE p. 50',
    review: null,
    verdict: null,
  },
  mountCritKeepsNormalDice: {
    title: "The mount's critical hit keeps normal dice",
    oldSheet: 'A natural 20 on the mount\'s attack is tagged "CRIT!" but its damage dice are not doubled.',
    books: 'On a critical hit, roll the attack\'s damage dice twice.',
    source: 'PHB p. 196',
    review: 'N7',
    verdict: 'FIX',
  },
  healingKeepsDeathSavePips: {
    title: 'Healing keeps death save marks',
    oldSheet: 'Healing leaves the death save marks; only a natural 20 or a Long Rest clears them.',
    books: 'Regaining any hit points resets the death save marks.',
    source: 'PHB p. 197',
    review: null,
    verdict: null,
  },
  rulesTextAssumesSkillRanks: {
    title: 'Rules texts assume his skill ranks',
    oldSheet: 'Some rules texts print Expertise for Stealth, Persuasion and Perception and proficiency for Deception, Investigation and Arcana, whatever the ranks are.',
    books: 'The texts print the character\'s own ranks.',
    source: 'PHB p. 174',
    review: null,
    verdict: null,
  },
  weaponRowsAlwaysUseDex: {
    title: 'Weapon rows always use DEX',
    oldSheet: 'Every built-in weapon row adds the DEX modifier, a finesse weapon too when STR is higher.',
    books: 'A finesse weapon uses the better of STR and DEX, the same for attack and damage.',
    source: 'PHB p. 147',
    review: 'N9',
    verdict: 'FIX',
  },
};

export interface RulingView extends RulingInfo {
  kind: 'ruling';
  /** The value the character plays with now. true = the old sheet's behaviour. */
  value: boolean;
  /** The app's default (the old sheet's behaviour). */
  defaultValue: boolean;
  /** true when the value follows the books (the switch is off). */
  followsBooks: boolean;
  /** The command that sets it, as a remote caller would send it. */
  command: { name: 'setRuling'; args: { id: RulingId; value: boolean } };
}

/** Every switch with its value for this character, in the order of src/engine/rulings.ts. */
export function listRulings(character: Character): RulingView[] {
  const now = rulingsOf(character);
  return RULING_IDS.map((id) => ({
    id,
    ...RULING_INFO[id],
    kind: 'ruling',
    value: now[id],
    defaultValue: RULINGS[id],
    followsBooks: !now[id],
    command: { name: 'setRuling', args: { id, value: !now[id] } },
  }));
}

export type HouseRuleId = 'maxHpPerLevel' | 'shadowStepBoots';

export interface HouseRuleView {
  id: HouseRuleId;
  kind: 'house-rule';
  title: string;
  /** What the house rule does. */
  text: string;
  /** What the books say instead. */
  books: string;
  source: string;
  review: string;
  /** On/off for a switch; for the boots, the flight ruling in use. */
  value: boolean | string;
  options?: { value: string; label: string }[];
  /** The command that changes it (`args` without the new value for options). */
  command: { name: 'setHouseRule' | 'setBootsMode'; args: Record<string, unknown> };
}

const BOOTS_OPTIONS = [
  { value: 'standard', label: "Charlie's ruling: flat 30 ft hover while the load is within STR × 15" },
  { value: 'sprint50', label: 'Old sheet option: 50 ft while the load is within STR × 15' },
  { value: 'raw-broom', label: 'Broom of Flying as written: 50 ft up to 200 lb, 30 ft up to 400 lb' },
];

/** The house rules Charlie keeps, shown as house rules (not as switches toward the books). */
export function listHouseRules(character: Character): HouseRuleView[] {
  const out: HouseRuleView[] = [
    {
      id: 'maxHpPerLevel',
      kind: 'house-rule',
      title: 'Maximum hit die at every level',
      text: 'Max HP counts the highest roll of every Hit Die (70 at level 7 with CON 14).',
      books: 'The highest roll at 1st level only, then roll or take the fixed average at each later level.',
      source: 'PHB p. 12, p. 15',
      review: '1',
      value: character.settings.houseRules.maxHpPerLevel,
      command: { name: 'setHouseRule', args: { id: 'maxHpPerLevel', on: !character.settings.houseRules.maxHpPerLevel } },
    },
  ];
  // The boots are an item: the house rule is shown only for a character who has an item with their behaviour.
  const boots = character.items.find((i) => i.effects.some((e) => e.type === 'special' && e.key === 'shadow-step-boots'));
  if (boots) {
    out.push({
      id: 'shadowStepBoots',
      kind: 'house-rule',
      title: boots.name,
      text: `${boots.name}: ${boots.rarity ? boots.rarity[0]!.toUpperCase() + boots.rarity.slice(1).replace('-', ' ') : 'no rarity stated'}, ${boots.weight ?? 0} lb, ${boots.attunement?.required ? 'needs attunement' : 'no attunement'}, flat 30 ft fly (hover) while the load is within the normal STR capacity; a 1-for-1 trade from the Broom of Flying.`,
      books: 'Not in any book; traded from the Broom of Flying.',
      source: 'DMG p. 156',
      review: 'H',
      value: character.movement.bootsMode,
      options: BOOTS_OPTIONS,
      command: { name: 'setBootsMode', args: {} },
    });
  }
  return out;
}
