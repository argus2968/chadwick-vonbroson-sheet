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
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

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

  const hitDice: Record<HitDieSize, { cur: number; max: number }> = {
    d6: { cur: 0, max: 0 },
    d8: { cur: 0, max: 0 },
    d10: { cur: 0, max: 0 },
  };
  const dieKey: HitDieSize = info.hitDie <= 6 ? 'd6' : info.hitDie <= 8 ? 'd8' : 'd10';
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
    features: [],
    attacks: [],
    spells: [],
    resources,
    items: [],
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
