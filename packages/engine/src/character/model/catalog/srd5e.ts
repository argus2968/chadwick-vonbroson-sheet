/**
 * Pure 2014–2023 D&D 5e SRD Catalog & Universal Character Factory.
 * Zero dependency on legacy-catalog.json or any specific character.
 *
 * Provides:
 * - Standard 5e abilities, skills, conditions (PHB Appendix A), and tactical states
 * - Complete Lv 1–20 multiclass spell slot table (PHB p. 165) and Warlock Pact Magic table (PHB p. 106)
 * - `computeSpellSlots(classes)` for any single-class or multiclass Lv 1–20 build
 * - `createBlankCharacter(opts)` for instantiating any clean, Zod-valid 5e character from scratch
 */
import { CLASS_CATALOG, classInfo, classRecord } from './classes';
import { SCHEMA_VERSION } from '../types';
import type {
  AbilityKey,
  Character,
  CharacterClass,
  ConditionId,
  HitDieSize,
  ProfRank,
  ResourcePool,
  SelfStateId,
  SkillKey,
  TargetStateId,
} from '../types';

export type CasterKind = 'full' | 'half' | 'half-up' | 'third' | 'pact' | 'none';

export const CLASS_CASTER_KIND: Record<string, CasterKind> = {
  artificer: 'half-up',
  barbarian: 'none',
  bard: 'full',
  cleric: 'full',
  druid: 'full',
  fighter: 'none',
  monk: 'none',
  paladin: 'half',
  ranger: 'half',
  rogue: 'none',
  sorcerer: 'full',
  warlock: 'pact',
  wizard: 'full',
};

/** 2014 PHB p. 165 Multiclass Spellcaster Slot Table (index = effective caster level 1..20, values = 1st..9th slots). */
export const MULTICLASS_SPELL_SLOTS: readonly (readonly number[])[] = [
  [],
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** 2014 PHB p. 106 Warlock Pact Magic Table (index = warlock level 1..20). */
export const WARLOCK_PACT_SLOTS: readonly { slots: number; level: number }[] = [
  { slots: 0, level: 0 },
  { slots: 1, level: 1 },
  { slots: 2, level: 1 },
  { slots: 2, level: 2 },
  { slots: 2, level: 2 },
  { slots: 2, level: 3 },
  { slots: 2, level: 3 },
  { slots: 2, level: 4 },
  { slots: 2, level: 4 },
  { slots: 2, level: 5 },
  { slots: 2, level: 5 },
  { slots: 3, level: 5 },
  { slots: 3, level: 5 },
  { slots: 3, level: 5 },
  { slots: 3, level: 5 },
  { slots: 3, level: 5 },
  { slots: 3, level: 5 },
  { slots: 4, level: 5 },
  { slots: 4, level: 5 },
  { slots: 4, level: 5 },
  { slots: 4, level: 5 },
];

export interface SpellSlotSummary {
  /** Standard long-rest spell slots indexed 1..9 (empty if non-caster). */
  slots: Record<number, number>;
  /** Warlock short-rest Pact Magic slots, if the character has Warlock levels. */
  pact: { slots: number; level: number } | null;
}

/** Computes 2014–2023 5e RAW spell slots & Warlock Pact Magic for any single-class or multiclass build. */
export function computeSpellSlots(classes: readonly Pick<CharacterClass, 'id' | 'level' | 'subclass'>[]): SpellSlotSummary {
  const casterClasses = classes.filter((c) => c.level > 0);
  const single = casterClasses.length === 1 ? casterClasses[0]! : null;
  let effective = 0;
  let warlockLevels = 0;

  for (const cls of casterClasses) {
    const id = cls.id.toLowerCase();
    const sub = (cls.subclass ?? '').toLowerCase();
    const kind: CasterKind =
      id === 'fighter' && /eldritch knight/i.test(sub)
        ? 'third'
        : id === 'rogue' && /arcane trickster/i.test(sub)
          ? 'third'
          : (CLASS_CASTER_KIND[id] ?? 'none');

    if (kind === 'pact') {
      warlockLevels += cls.level;
    } else if (kind === 'full') {
      effective += cls.level;
    } else if (kind === 'half-up') {
      effective += single ? Math.ceil(cls.level / 2) : Math.ceil(cls.level / 2);
    } else if (kind === 'half') {
      // Single-class Paladin/Ranger gets slots at Lv 2; multiclass rounds down (PHB p. 164)
      if (single) effective += cls.level >= 2 ? Math.ceil(cls.level / 2) : 0;
      else effective += Math.floor(cls.level / 2);
    } else if (kind === 'third') {
      if (single) effective += cls.level >= 3 ? Math.ceil(cls.level / 3) : 0;
      else effective += Math.floor(cls.level / 3);
    }
  }

  const clamped = Math.max(0, Math.min(20, effective));
  const row = MULTICLASS_SPELL_SLOTS[clamped] ?? [];
  const slots: Record<number, number> = {};
  row.forEach((count, idx) => {
    if (count > 0) slots[idx + 1] = count;
  });

  const wl = Math.max(0, Math.min(20, warlockLevels));
  const pact = wl > 0 ? (WARLOCK_PACT_SLOTS[wl] ?? null) : null;
  return { slots, pact };
}

export const SRD_ABILITIES: readonly { key: AbilityKey; name: string }[] = [
  { key: 'STR', name: 'Strength' },
  { key: 'DEX', name: 'Dexterity' },
  { key: 'CON', name: 'Constitution' },
  { key: 'INT', name: 'Intelligence' },
  { key: 'WIS', name: 'Wisdom' },
  { key: 'CHA', name: 'Charisma' },
];

export const SRD_SKILLS: readonly { key: SkillKey; name: string; ability: AbilityKey; guide: string }[] = [
  { key: 'acrobatics', name: 'Acrobatics', ability: 'DEX', guide: 'Balance, tumbling, aerial maneuvers, and escaping grapples.' },
  { key: 'animal-handling', name: 'Animal Handling', ability: 'WIS', guide: 'Calming domesticated beasts, controlling mounts, and reading animal intent.' },
  { key: 'arcana', name: 'Arcana', ability: 'INT', guide: 'Spells, magic items, eldritch symbols, magical traditions, and the planes.' },
  { key: 'athletics', name: 'Athletics', ability: 'STR', guide: 'Climbing, jumping, swimming, grappling, and shoving.' },
  { key: 'deception', name: 'Deception', ability: 'CHA', guide: 'Misleading others verbally or through disguise, fast-talk, and bluffing.' },
  { key: 'history', name: 'History', ability: 'INT', guide: 'Historical events, legendary figures, ancient kingdoms, and past wars.' },
  { key: 'insight', name: 'Insight', ability: 'WIS', guide: 'Reading body language, detecting lies, and predicting a creature’s next move.' },
  { key: 'intimidation', name: 'Intimidation', ability: 'CHA', guide: 'Influencing others through overt threats, hostile actions, and presence.' },
  { key: 'investigation', name: 'Investigation', ability: 'INT', guide: 'Deducing clues, inspecting traps, spotting illusions, and searching records.' },
  { key: 'medicine', name: 'Medicine', ability: 'WIS', guide: 'Stabilizing a dying companion and diagnosing illness or wounds.' },
  { key: 'nature', name: 'Nature', ability: 'INT', guide: 'Terrain, plants, animals, weather, and natural cycles.' },
  { key: 'perception', name: 'Perception', ability: 'WIS', guide: 'Spotting hidden creatures, ambushes, and distant details with your senses.' },
  { key: 'performance', name: 'Performance', ability: 'CHA', guide: 'Delighting an audience with music, dance, acting, or storytelling.' },
  { key: 'persuasion', name: 'Persuasion', ability: 'CHA', guide: 'Influencing others with tact, social graces, negotiation, and good nature.' },
  { key: 'religion', name: 'Religion', ability: 'INT', guide: 'Deities, rites, prayers, religious hierarchies, and extraplanar cults.' },
  { key: 'sleight-of-hand', name: 'Sleight of Hand', ability: 'DEX', guide: 'Manual trickery, pickpocketing, and concealing objects on your person.' },
  { key: 'stealth', name: 'Stealth', ability: 'DEX', guide: 'Moving silently and concealing yourself from enemies.' },
  { key: 'survival', name: 'Survival', ability: 'WIS', guide: 'Tracking quarry, foraging, guiding travel, and reading natural hazards.' },
];

export const SRD_CONDITIONS: readonly { id: ConditionId; label: string; summary: string }[] = [
  { id: 'surprised', label: 'Surprised', summary: 'Cannot move or take actions on your first turn of combat, and cannot take reactions until that turn ends (PHB p. 189).' },
  { id: 'prone', label: 'Prone', summary: 'Crawl only (half speed to stand). Disadvantage on attacks; attacks within 5 ft have advantage against you, beyond 5 ft have disadvantage.' },
  { id: 'frightened', label: 'Frightened', summary: 'Disadvantage on ability checks and attack rolls while the source of fear is in line of sight; cannot willingly move closer.' },
  { id: 'poisoned', label: 'Poisoned', summary: 'Disadvantage on attack rolls and ability checks.' },
  { id: 'restrained', label: 'Restrained', summary: 'Speed becomes 0. Attack rolls against you have advantage; your attacks and DEX saving throws have disadvantage.' },
  { id: 'blinded', label: 'Blinded', summary: 'Auto-fail checks requiring sight. Attacks against you have advantage; your attacks have disadvantage.' },
  { id: 'invisible', label: 'Invisible', summary: 'Impossible to see without special sense. Attacks against you have disadvantage; your attacks have advantage.' },
  { id: 'grappled', label: 'Grappled', summary: 'Speed becomes 0 and cannot benefit from any bonus to speed.' },
  { id: 'charmed', label: 'Charmed', summary: 'Cannot attack the charmer or target them with harmful abilities; charmer has advantage on social checks against you.' },
  { id: 'deafened', label: 'Deafened', summary: 'Cannot hear and automatically fails any ability check that requires hearing.' },
  { id: 'incapacitated', label: 'Incapacitated', summary: 'Cannot take actions or reactions; immediately ends concentration.' },
  { id: 'paralyzed', label: 'Paralyzed', summary: 'Incapacitated, speed 0, auto-fail STR/DEX saves, attacks against you have advantage, melee hits within 5 ft are critical hits.' },
  { id: 'stunned', label: 'Stunned', summary: 'Incapacitated, speed 0, auto-fail STR/DEX saves, attacks against you have advantage.' },
  { id: 'petrified', label: 'Petrified', summary: 'Transformed to solid stone (weight ×10), incapacitated, speed 0, auto-fail STR/DEX saves, resistance to all damage.' },
  { id: 'unconscious', label: 'Unconscious', summary: 'Incapacitated, prone, drops held items, speed 0, auto-fail STR/DEX saves, melee hits within 5 ft are critical hits.' },
];

export const SRD_SELF_STATES: readonly { id: SelfStateId; label: string; summary: string }[] = [
  { id: 'hidden', label: 'Hidden', summary: 'Unseen attacker: advantage on your next attack roll (reveals your position), and unseen enemies roll disadvantage against you.' },
  { id: 'steady-aim', label: 'Steady Aim', summary: 'Bonus action (0 ft movement this turn): advantage on your next attack roll this turn (TCoE p. 62).' },
  { id: 'dodging', label: 'Dodging', summary: 'Until your next turn, attackers you can see have disadvantage against you and you have advantage on DEX saving throws.' },
  { id: 'lightly-obs', label: 'Light Obsc.', summary: 'Lightly obscured (dim light, patchy fog): disadvantage on sight-based Wisdom (Perception) checks (-5 passive).' },
  { id: 'heavy-fog', label: 'Dark/Fog ≤10\'', summary: 'Heavily obscured within close range (e.g. Blindsight/Devil’s Sight advantage against blinded foes).' },
  { id: 'heavy-obsc-far', label: 'Dark/Fog >10\'', summary: 'Heavily obscured beyond special senses: unseen attacker advantage and blinded disadvantage cancel to a normal roll.' },
  { id: 'mounted', label: 'Mounted', summary: 'Riding a mount (PHB p. 198): controlled mount shares your initiative and can Dash, Disengage, or Dodge.' },
  { id: 'squeezing', label: 'Squeezing', summary: 'Moving through a smaller space costs extra movement; disadvantage on attacks and DEX saves; attackers gain advantage.' },
  { id: 'silence', label: 'Silence', summary: 'Immune to thunder damage; spells with verbal (V) components cannot be cast.' },
  { id: 'underwater', label: 'Underwater', summary: 'Without a swimming speed, melee attacks other than dagger/javelin/shortsword/spear/trident have disadvantage.' },
  { id: 'oil-fom', label: 'Freedom of Mvt', summary: 'Freedom of Movement: difficult terrain costs no extra movement; immune to paralysis/restraint speed loss and underwater weapon penalties.' },
];

export const SRD_TARGET_STATES: readonly { id: TargetStateId; label: string; summary: string }[] = [
  { id: 'target-adv', label: 'Target Adv', summary: 'Target grants advantage on attack rolls (e.g. Faerie Fire, Guiding Bolt, Help, Reckless, Blinded, Restrained).' },
  { id: 'target-prone-near', label: 'Prone ≤5\'', summary: 'Prone target within 5 ft: attack rolls against it have advantage.' },
  { id: 'target-prone-far', label: 'Prone >5\'', summary: 'Prone target beyond 5 ft: attack rolls against it have disadvantage.' },
  { id: 'ally-5ft', label: 'Ally in 5\'', summary: 'Non-incapacitated ally within 5 ft of target (enables Rogue Sneak Attack without disadvantage).' },
  { id: 'crowded-melee', label: '2+ Foes 5\'', summary: 'Another enemy is within 5 ft of you (disables solo duelist features like Rakish Audacity).' },
  { id: 'long-range', label: 'Long Range', summary: 'Attacking beyond normal weapon range imposes disadvantage on the attack roll.' },
];

export interface BlankCharacterOptions {
  name: string;
  className: string;
  subclass?: string;
  level?: number;
  race?: string;
  background?: string;
  alignment?: string;
  player?: string;
  abilities?: Partial<Record<AbilityKey, number>>;
  skillProficiencies?: SkillKey[];
  walkSpeed?: number;
  /** Populate class-appropriate PHB starter weapon, armor, attacks, spells, and features (default true). */
  starterKit?: boolean;
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

function makeStarterKit(
  classId: string,
  level: number,
  spellStat: AbilityKey | null,
): {
  items: Character['items'];
  attacks: Character['attacks'];
  spells: Character['spells'];
  features: Character['features'];
  extraResources: ResourcePool[];
} {
  const items: Character['items'] = [];
  const attacks: Character['attacks'] = [];
  const spells: Character['spells'] = [];
  const features: Character['features'] = [];
  const extraResources: ResourcePool[] = [];
  const cantripDice = level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;

  const baseItem = {
    qty: 1,
    weightSource: 'phb' as const,
    rarity: 'mundane' as const,
    attunement: null,
    ck: null,
    source: 'PHB',
    origin: 'official' as const,
  };

  const addWeapon = (
    id: string,
    name: string,
    ability: AbilityKey | 'finesse',
    sides: number,
    damageType: 'slashing' | 'piercing' | 'bludgeoning',
    range: { kind: 'melee'; reach: number } | { kind: 'ranged'; normal: number; long: number },
    slot: 'main-hand' | 'off-hand' | 'carried',
    properties: string[],
    sneak = false,
  ) => {
    items.push({
      ...baseItem,
      id,
      name,
      kind: 'weapon',
      weight: 3,
      note: properties.join(', '),
      loc: slot === 'carried' ? { carried: true } : { slot },
      effects: [
        {
          type: 'attack',
          profile: {
            ability,
            magicBonus: 0,
            damage: [{ count: 1, sides }],
            damageType,
            range,
            properties,
            silvered: false,
            ammunition: null,
          },
        },
      ],
    });
    attacks.push({
      id: `atk-${id}`,
      name,
      kind: range.kind === 'ranged' ? 'ranged' : 'melee',
      weapon: id,
      spell: null,
      cost: 'action',
      builtin: null,
      sneak,
      elven: false,
      ck: null,
      note: properties.join(' · '),
      custom: null,
      origin: 'official',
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

  const addSpell = (
    id: string,
    name: string,
    lv: number,
    school: NonNullable<Character['spells'][number]['school']>,
    castingTime: 'action' | 'bonus' | 'reaction',
    concentration: boolean,
    brief: string,
    via: string,
  ) => {
    spells.push({
      id,
      name,
      level: lv,
      school,
      known: true,
      knownVia: via,
      castingTime,
      concentration,
      components: { v: true, s: true, m: false, material: null },
      meta: `${lv === 0 ? 'Cantrip' : `Level ${lv}`} ${school}`,
      ck: null,
      brief,
      detail: brief,
      origin: 'official',
    });
  };

  if (classId === 'wizard' || classId === 'sorcerer') {
    const via = classId === 'wizard' ? 'Wizard' : 'Sorcerer';
    addWeapon('quarterstaff', 'Quarterstaff', 'STR', 6, 'bludgeoning', { kind: 'melee', reach: 5 }, 'main-hand', ['Versatile (1d8)']);
    addSpell('fire-bolt', 'Fire Bolt', 0, 'evocation', 'action', false, `Ranged spell attack (120 ft) dealing ${cantripDice}d10 fire damage.`, via);
    addSpell('shield', 'Shield', 1, 'abjuration', 'reaction', false, '+5 AC until start of your next turn and blocks Magic Missile.', via);
    addSpell('magic-missile', 'Magic Missile', 1, 'evocation', 'action', false, '3 darts dealing 1d4+1 force damage each (auto-hit).', via);
    if (level >= 3) addSpell('misty-step', 'Misty Step', 2, 'conjuration', 'bonus', false, 'Teleport up to 30 ft to an unoccupied space you can see.', via);
    if (level >= 5) addSpell('fireball', 'Fireball', 3, 'evocation', 'action', false, '20 ft sphere, DEX save or 8d6 fire damage (half on save).', via);
    attacks.push({
      id: 'atk-fire-bolt',
      name: 'Fire Bolt',
      kind: 'ranged',
      weapon: null,
      spell: 'fire-bolt',
      cost: 'action',
      builtin: null,
      sneak: false,
      elven: false,
      ck: null,
      note: '120 ft · Evocation cantrip',
      custom: {
        stat: spellStat ?? 'INT',
        bonus: 0,
        damage: `${cantripDice}d10`,
        proficient: true,
        damageTypes: ['fire'],
        range: '120 ft',
      },
      origin: 'official',
    });
    features.push({
      id: 'arcane-recovery',
      name: classId === 'wizard' ? 'Arcane Recovery' : 'Font of Magic',
      source: { kind: 'class', label: via, level: 1 },
      ck: null,
      brief:
        classId === 'wizard'
          ? `Once per day on a short rest, recover spell slots totaling up to ${Math.ceil(level / 2)} levels.`
          : 'Channel sorcery points to shape metamagic or create spell slots.',
      detail: null,
      effects: [],
      origin: 'official',
    });
  } else if (classId === 'warlock') {
    addArmor('studded-leather', 'Studded Leather', 12, null, 13);
    addWeapon('dagger', 'Dagger', 'finesse', 4, 'piercing', { kind: 'melee', reach: 5 }, 'main-hand', ['Finesse', 'Light', 'Thrown (20/60)']);
    addSpell('eldritch-blast', 'Eldritch Blast', 0, 'evocation', 'action', false, `${cantripDice} beam(s) at 120 ft, 1d10 force damage each.`, 'Warlock');
    addSpell('hex', 'Hex', 1, 'enchantment', 'bonus', true, '+1d6 necrotic on hits against cursed target + disadvantage on one ability check.', 'Warlock');
    addSpell('armor-of-agathys', 'Armor of Agathys', 1, 'abjuration', 'action', false, 'Gain 5 temp HP per slot level; melee attackers take matching cold damage.', 'Warlock');
    attacks.push({
      id: 'atk-eldritch-blast',
      name: 'Eldritch Blast',
      kind: 'ranged',
      weapon: null,
      spell: 'eldritch-blast',
      cost: 'action',
      builtin: null,
      sneak: false,
      elven: false,
      ck: null,
      note: `120 ft · ${cantripDice} beam(s)`,
      custom: {
        stat: 'CHA',
        bonus: 0,
        damage: `${cantripDice}d10`,
        proficient: true,
        damageTypes: ['force'],
        range: '120 ft',
      },
      origin: 'official',
    });
  } else if (classId === 'paladin' || classId === 'cleric') {
    const via = classId === 'paladin' ? 'Paladin' : 'Cleric';
    addArmor('chain-mail', 'Chain Mail', 16, 0, 55);
    addShield();
    addWeapon('longsword', classId === 'paladin' ? 'Longsword' : 'Warhammer', 'STR', 8, classId === 'paladin' ? 'slashing' : 'bludgeoning', { kind: 'melee', reach: 5 }, 'main-hand', ['Versatile (1d10)']);
    addSpell('bless', 'Bless', 1, 'enchantment', 'action', true, 'Up to 3 allies add 1d4 to attack rolls and saving throws.', via);
    addSpell('cure-wounds', 'Cure Wounds', 1, 'evocation', 'action', false, 'Touch ally to restore 1d8 + spellcasting modifier HP.', via);
    if (classId === 'paladin') {
      extraResources.push({
        id: 'lay-on-hands',
        name: 'Lay on Hands',
        owner: { kind: 'feature', id: 'paladin-loh' },
        max: level * 5,
        cur: level * 5,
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
        brief: `Restore up to ${level * 5} HP from your healing pool as an action.`,
        detail: null,
        effects: [],
        activation: { cost: 'action', pool: 'lay-on-hands' },
        territory: 'heal',
        origin: 'official',
      });
      if (level >= 2) {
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
    } else {
      addSpell('sacred-flame', 'Sacred Flame', 0, 'evocation', 'action', false, `60 ft, DEX save or ${cantripDice}d8 radiant damage (ignores cover).`, 'Cleric');
      addSpell('healing-word', 'Healing Word', 1, 'evocation', 'bonus', false, '60 ft bonus action heal: 1d4 + WIS modifier.', 'Cleric');
    }
  } else if (classId === 'rogue') {
    addArmor('studded-leather', 'Studded Leather', 12, null, 13);
    addWeapon('rapier', 'Rapier', 'finesse', 8, 'piercing', { kind: 'melee', reach: 5 }, 'main-hand', ['Finesse'], true);
    addWeapon('shortbow', 'Shortbow', 'DEX', 6, 'piercing', { kind: 'ranged', normal: 80, long: 320 }, 'carried', ['Ammunition', 'Two-handed'], true);
    features.push({
      id: 'sneak-attack',
      name: 'Sneak Attack',
      source: { kind: 'class', label: 'Rogue', level: 1 },
      ck: null,
      brief: `Once per turn, add +${Math.ceil(level / 2)}d6 damage with finesse/ranged weapon when you have Advantage or an ally within 5 ft.`,
      detail: null,
      effects: [{ type: 'special', key: 'sneak-attack' }],
      origin: 'official',
    });
    if (level >= 2) {
      features.push({
        id: 'cunning-action',
        name: 'Cunning Action',
        source: { kind: 'class', label: 'Rogue', level: 2 },
        ck: null,
        brief: 'Bonus action: Dash, Disengage, or Hide.',
        detail: null,
        effects: [{ type: 'special', key: 'cunning-action' }],
        activation: { cost: 'bonus', options: ['Dash', 'Disengage', 'Hide'] },
        origin: 'official',
      });
    }
  } else {
    // Fighter, Barbarian, Ranger, Monk, Bard, Druid, Artificer clean default martial/hybrid kit
    if (classId !== 'barbarian' && classId !== 'monk') {
      addArmor('scale-mail', 'Scale Mail', 14, 2, 45);
    }
    addWeapon(
      'starter-main',
      classId === 'barbarian' ? 'Greataxe' : classId === 'ranger' ? 'Longbow' : 'Longsword',
      classId === 'ranger' ? 'DEX' : 'STR',
      classId === 'barbarian' ? 12 : 8,
      classId === 'ranger' ? 'piercing' : 'slashing',
      classId === 'ranger' ? { kind: 'ranged', normal: 150, long: 600 } : { kind: 'melee', reach: 5 },
      'main-hand',
      classId === 'barbarian' ? ['Heavy', 'Two-handed'] : classId === 'ranger' ? ['Ammunition', 'Heavy', 'Two-handed'] : ['Versatile (1d10)'],
    );
    if (classId === 'fighter') {
      addShield();
      extraResources.push({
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
        brief: `Bonus action: regain 1d10 + ${level} HP once per short rest.`,
        detail: null,
        effects: [{ type: 'special', key: 'second-wind' }],
        activation: { cost: 'bonus', pool: 'second-wind', heal: `1d10+${level}` },
        territory: 'heal',
        origin: 'official',
      });
    }
  }

  return { items, attacks, spells, features, extraResources };
}

/** Ready-to-play Lv 5 universal 5e presets for testing and instant multi-character campaigns. */
export const UNIVERSAL_PRESETS: readonly BlankCharacterOptions[] = [
  {
    name: 'Margo Kettlewell',
    className: 'Wizard',
    subclass: 'Evocation',
    level: 5,
    race: 'High Elf',
    background: 'Sage',
    abilities: { STR: 8, DEX: 14, CON: 14, INT: 18, WIS: 12, CHA: 10 },
    skillProficiencies: ['arcana', 'history', 'investigation', 'perception'],
  },
  {
    name: 'Garrick Dunstable',
    className: 'Paladin',
    subclass: 'Vengeance',
    level: 5,
    race: 'Human',
    background: 'Noble',
    abilities: { STR: 18, DEX: 10, CON: 14, INT: 10, WIS: 12, CHA: 16 },
    skillProficiencies: ['athletics', 'insight', 'intimidation', 'persuasion'],
  },
  {
    name: 'Nadia Kozlov',
    className: 'Warlock',
    subclass: 'Fiend',
    level: 5,
    race: 'Tiefling',
    background: 'Charlatan',
    abilities: { STR: 8, DEX: 14, CON: 14, INT: 12, WIS: 10, CHA: 18 },
    skillProficiencies: ['arcana', 'deception', 'intimidation', 'stealth'],
  },
];

/**
 * Instantiates a clean, Zod-valid Lv 1–20 5e character for ANY class in CLASS_CATALOG
 * (zero Chadwick seed records, zero legacy-catalog dependency).
 */
export function createBlankCharacter(opts: BlankCharacterOptions): Character {
  const level = Math.max(1, Math.min(20, Math.floor(opts.level ?? 1)));
  const info = classInfo(opts.className) ?? CLASS_CATALOG[5]!; // fallback Fighter
  const cls = classRecord(info.name, level, opts.subclass);
  const scores: Record<AbilityKey, number> = {
    STR: opts.abilities?.STR ?? 10,
    DEX: opts.abilities?.DEX ?? 10,
    CON: opts.abilities?.CON ?? 10,
    INT: opts.abilities?.INT ?? 10,
    WIS: opts.abilities?.WIS ?? 10,
    CHA: opts.abilities?.CHA ?? 10,
  };
  const conMod = Math.floor((scores.CON - 10) / 2);
  const avgGain = Math.floor(info.hitDie / 2) + 1;
  const maxHp = Math.max(1, info.hitDie + conMod + Math.max(0, level - 1) * Math.max(1, avgGain + conMod));

  const hitDice: Character['vitals']['hitDice'] = {
    d6: { cur: 0, max: 0 },
    d8: { cur: 0, max: 0 },
    d10: { cur: 0, max: 0 },
  };
  const dieKey: HitDieSize = info.hitDie <= 6 ? 'd6' : info.hitDie <= 8 ? 'd8' : info.hitDie <= 10 ? 'd10' : 'd12';
  hitDice[dieKey] = { cur: level, max: level };

  const skills = Object.fromEntries(
    SRD_SKILLS.map((s) => [s.key, opts.skillProficiencies?.includes(s.key) ? 1 : 0]),
  ) as Record<SkillKey, ProfRank>;

  const { slots, pact } = computeSpellSlots([cls]);
  const resources: ResourcePool[] = [];
  for (const [lvStr, count] of Object.entries(slots)) {
    const lv = Number(lvStr);
    resources.push({
      id: `slots-${lv}`,
      name: `${ORDINAL[lv] ?? `${lv}th`}-level Slots`,
      owner: { kind: 'feature', id: cls.id },
      max: count,
      cur: count,
      recharge: 'long',
      legacyRest: 'long',
      legacyKey: '',
      ck: null,
      slotLevel: lv,
    });
  }
  if (pact && pact.slots > 0) {
    resources.push({
      id: 'pact-slots',
      name: `Pact Slots (${ORDINAL[pact.level] ?? `${pact.level}th`})`,
      owner: { kind: 'feature', id: cls.id },
      max: pact.slots,
      cur: pact.slots,
      recharge: 'short',
      legacyRest: 'short',
      legacyKey: '',
      ck: null,
      slotLevel: pact.level,
    });
  }

  const kit =
    opts.starterKit === false
      ? { items: [], attacks: [], spells: [], features: [], extraResources: [] }
      : makeStarterKit(cls.id, level, cls.spellcasting ?? null);
  resources.push(...kit.extraResources);

  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: 0,
    identity: {
      name: opts.name.trim() || 'Adventurer',
      player: opts.player ?? '',
      alignment: opts.alignment ?? 'Neutral',
      race: opts.race ?? 'Human',
      background: opts.background ?? 'Custom',
      classLabel: `${cls.subclass ?? cls.name} ${level}`,
      experienceLabel: `Lv ${level}`,
      spellcastingLabel: cls.spellcasting ? `${cls.name} (${cls.spellcasting})` : 'None',
      details: { age: '', height: '', eyes: '', skin: '', hair: '', bodyWeightLb: 160 },
      roleplay: { personality: '', ideals: '', bonds: '', flaws: '' },
    },
    level,
    classes: [cls],
    abilities: scores,
    vitals: {
      hp: maxHp,
      maxHp,
      temp: 0,
      hitDice,
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: false,
    },
    proficiencies: {
      saves: [...cls.saves],
      skills,
      tools: [],
      armor: [],
      weapons: [],
      languages: ['Common'],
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
      sneakAttackOn: true,
      critNext: false,
      clockworkArmed: false,
    },
    features: kit.features,
    attacks: kit.attacks,
    spells: kit.spells,
    resources,
    items: kit.items,
    places: [],
    mount: null,
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: '',
      acqHq: '',
      ledger: '',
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
      theme: 'paper',
      houseRules: { maxHpPerLevel: false },
      manual: {
        acMisc: 0,
        sneakDiceOverride: null,
        ...(opts.walkSpeed && opts.walkSpeed !== 30 ? { walkSpeed: opts.walkSpeed } : {}),
      },
      upgrades: [],
    },
  };
}
