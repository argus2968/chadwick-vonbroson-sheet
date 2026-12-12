/**
 * Complete D&D 5e Character Creation, Starting Equipment, Class Feature Choices,
 * 5e Gear & Magic Item Shop Catalog, XP Thresholds, and Random Hero Generator.
 *
 * All items, choices, and rules strictly match 2014–2023 5e PHB / XGtE / TCoE / DMG
 * and produce 100% Schema-v3 compliant Character records.
 */
import type {
  AbilityKey,
  AttackEntry,
  AttackProfile,
  DamageType,
  Effect,
  Feature,
  Item,
  ItemKind,
  ItemLoc,
  Rarity,
  SkillKey,
  SlotId,
} from '../types';
import type { BookCode } from './expanded5e';

// =============================================================================
// 1. 5e EXPERIENCE POINTS TABLE (PHB p. 15)
// =============================================================================

export const XP_THRESHOLDS: readonly number[] = [
  0, // Lv 1
  300, // Lv 2
  900, // Lv 3
  2700, // Lv 4
  6500, // Lv 5
  14000, // Lv 6
  23000, // Lv 7
  34000, // Lv 8
  48000, // Lv 9
  64000, // Lv 10
  85000, // Lv 11
  100000, // Lv 12
  120000, // Lv 13
  140000, // Lv 14
  165000, // Lv 15
  195000, // Lv 16
  225000, // Lv 17
  265000, // Lv 18
  305000, // Lv 19
  355000, // Lv 20
];

export function xpForLevel(level: number): number {
  const idx = Math.max(1, Math.min(20, Math.floor(level))) - 1;
  return XP_THRESHOLDS[idx] ?? 0;
}

export function nextLevelXp(level: number): number | null {
  if (level >= 20) return null;
  return XP_THRESHOLDS[Math.max(1, Math.min(19, Math.floor(level)))] ?? null;
}

/** Extracts an integer XP figure from `identity.experienceLabel` if present (e.g. "23,500 XP · Lv 7"). */
export function parseXpFromLabel(label: string, fallbackLevel: number): number {
  const m = label.match(/([\d,]+)\s*xp/i);
  if (m) {
    const n = Number(m[1]!.replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  return xpForLevel(fallbackLevel);
}

// =============================================================================
// 2. CLASS CREATION RULES (SKILLS, SUBCLASS LEVEL, ASI, MULTICLASS PREREQS, GOLD)
// =============================================================================

export interface ClassBuildRule {
  className: string;
  id: string;
  role: 'martial' | 'arcane' | 'divine' | 'skill';
  primaryStats: AbilityKey[];
  subclassLevel: number;
  subclassTitle: string;
  skillCount: number;
  /** Empty array means "any skill" (Bard). */
  allowedSkills: SkillKey[];
  asiLevels: number[];
  multiclassPrereq: { mode: 'all' | 'any'; stats: { ability: AbilityKey; min: number }[] };
  armorProfs: string[];
  weaponProfs: string[];
  toolProfs: string[];
  /** PHB p. 164 proficiencies gained when multiclassing INTO this class (not starting class). */
  multiclassArmorProfs: string[];
  multiclassWeaponProfs: string[];
  multiclassToolProfs: string[];
  multiclassSkillCount: number;
  startingGoldFormula: string;
  startingGoldDice: { count: number; sides: number; mult: number };
  startingGoldAvg: number;
  fightingStyleAt?: number;
  fightingStylePool?: string[];
  fightingStyleCount?: (lv: number, subclass?: string) => number;
  expertiseAt?: number[];
  expertiseCount?: (lv: number) => number;
  invocationsAt?: number;
  invocationCount?: (lv: number) => number;
  pactBoonAt?: number;
  metamagicAt?: number;
  metamagicCount?: (lv: number) => number;
  infusionsAt?: number;
  infusionCount?: (lv: number) => number;
  cantripCount?: (lv: number, subclass?: string) => number;
  spellsPreparedGuide?: (lv: number, mod: number, subclass?: string) => { label: string; count: number };
}

export const CLASS_BUILD_RULES: Record<string, ClassBuildRule> = {
  Artificer: {
    className: 'Artificer',
    id: 'artificer',
    role: 'arcane',
    primaryStats: ['INT', 'CON'],
    subclassLevel: 3,
    subclassTitle: 'Artificer Specialist',
    skillCount: 2,
    allowedSkills: ['arcana', 'history', 'investigation', 'medicine', 'nature', 'perception', 'sleight-of-hand'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'INT', min: 13 }] },
    armorProfs: ['Light armor', 'Medium armor', 'Shields'],
    weaponProfs: ['Simple weapons'],
    toolProfs: ["Thieves' Tools", "Tinker's Tools"],
    multiclassArmorProfs: ['Light armor', 'Medium armor', 'Shields'],
    multiclassWeaponProfs: [],
    multiclassToolProfs: ["Thieves' Tools", "Tinker's Tools"],
    multiclassSkillCount: 0,
    startingGoldFormula: '5d4 × 10 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 10 },
    startingGoldAvg: 125,
    infusionsAt: 2,
    infusionCount: (lv) => (lv < 2 ? 0 : lv >= 18 ? 12 : lv >= 14 ? 10 : lv >= 10 ? 8 : lv >= 6 ? 6 : 4),
    cantripCount: (lv) => (lv >= 14 ? 4 : lv >= 10 ? 3 : 2),
    spellsPreparedGuide: (lv, mod) => ({ label: 'Prepared', count: Math.max(1, mod + Math.floor(lv / 2)) }),
  },
  Barbarian: {
    className: 'Barbarian',
    id: 'barbarian',
    role: 'martial',
    primaryStats: ['STR', 'CON'],
    subclassLevel: 3,
    subclassTitle: 'Primal Path',
    skillCount: 2,
    allowedSkills: ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'STR', min: 13 }] },
    armorProfs: ['Light armor', 'Medium armor', 'Shields'],
    weaponProfs: ['Simple weapons', 'Martial weapons'],
    toolProfs: [],
    multiclassArmorProfs: ['Shields'],
    multiclassWeaponProfs: ['Simple weapons', 'Martial weapons'],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '2d4 × 10 gp',
    startingGoldDice: { count: 2, sides: 4, mult: 10 },
    startingGoldAvg: 50,
  },
  Bard: {
    className: 'Bard',
    id: 'bard',
    role: 'skill',
    primaryStats: ['CHA', 'DEX'],
    subclassLevel: 3,
    subclassTitle: 'Bard College',
    skillCount: 3,
    allowedSkills: [], // Any skill
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'CHA', min: 13 }] },
    armorProfs: ['Light armor'],
    weaponProfs: ['Simple weapons', 'Hand crossbows', 'Longswords', 'Rapiers', 'Shortswords'],
    toolProfs: ['Three Musical Instruments'],
    multiclassArmorProfs: ['Light armor'],
    multiclassWeaponProfs: [],
    multiclassToolProfs: ['One Musical Instrument'],
    multiclassSkillCount: 1,
    startingGoldFormula: '5d4 × 10 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 10 },
    startingGoldAvg: 125,
    expertiseAt: [3, 10],
    expertiseCount: (lv) => (lv >= 10 ? 4 : lv >= 3 ? 2 : 0),
    cantripCount: (lv) => (lv >= 10 ? 4 : lv >= 4 ? 3 : 2),
    spellsPreparedGuide: (lv) => ({
      label: 'Spells Known',
      count: [0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22][Math.min(20, lv)] ?? 4,
    }),
  },
  Cleric: {
    className: 'Cleric',
    id: 'cleric',
    role: 'divine',
    primaryStats: ['WIS', 'CON'],
    subclassLevel: 1,
    subclassTitle: 'Divine Domain',
    skillCount: 2,
    allowedSkills: ['history', 'insight', 'medicine', 'persuasion', 'religion'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'WIS', min: 13 }] },
    armorProfs: ['Light armor', 'Medium armor', 'Shields'],
    weaponProfs: ['Simple weapons'],
    toolProfs: [],
    multiclassArmorProfs: ['Light armor', 'Medium armor', 'Shields'],
    multiclassWeaponProfs: [],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '5d4 × 10 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 10 },
    startingGoldAvg: 125,
    cantripCount: (lv) => (lv >= 10 ? 5 : lv >= 4 ? 4 : 3),
    spellsPreparedGuide: (lv, mod) => ({ label: 'Prepared', count: Math.max(1, mod + lv) }),
  },
  Druid: {
    className: 'Druid',
    id: 'druid',
    role: 'divine',
    primaryStats: ['WIS', 'CON'],
    subclassLevel: 2,
    subclassTitle: 'Druid Circle',
    skillCount: 2,
    allowedSkills: ['arcana', 'animal-handling', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'WIS', min: 13 }] },
    armorProfs: ['Light armor', 'Medium armor (nonmetal)', 'Shields (nonmetal)'],
    weaponProfs: ['Clubs', 'Daggers', 'Darts', 'Javelins', 'Maces', 'Quarterstaffs', 'Scimitars', 'Sickles', 'Slings', 'Spears'],
    toolProfs: ['Herbalism Kit'],
    multiclassArmorProfs: ['Light armor', 'Medium armor (nonmetal)', 'Shields (nonmetal)'],
    multiclassWeaponProfs: [],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '2d4 × 10 gp',
    startingGoldDice: { count: 2, sides: 4, mult: 10 },
    startingGoldAvg: 50,
    cantripCount: (lv) => (lv >= 10 ? 4 : lv >= 4 ? 3 : 2),
    spellsPreparedGuide: (lv, mod) => ({ label: 'Prepared', count: Math.max(1, mod + lv) }),
  },
  Fighter: {
    className: 'Fighter',
    id: 'fighter',
    role: 'martial',
    primaryStats: ['STR', 'DEX', 'CON'],
    subclassLevel: 3,
    subclassTitle: 'Martial Archetype',
    skillCount: 2,
    allowedSkills: ['acrobatics', 'animal-handling', 'athletics', 'history', 'insight', 'intimidation', 'perception', 'survival'],
    asiLevels: [4, 6, 8, 12, 14, 16, 19],
    multiclassPrereq: { mode: 'any', stats: [{ ability: 'STR', min: 13 }, { ability: 'DEX', min: 13 }] },
    armorProfs: ['All armor', 'Shields'],
    weaponProfs: ['Simple weapons', 'Martial weapons'],
    toolProfs: [],
    multiclassArmorProfs: ['Light armor', 'Medium armor', 'Shields'],
    multiclassWeaponProfs: ['Simple weapons', 'Martial weapons'],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '5d4 × 10 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 10 },
    startingGoldAvg: 125,
    fightingStyleAt: 1,
    fightingStylePool: ['archery', 'blind-fighting', 'defense', 'dueling', 'great-weapon', 'interception', 'protection', 'superior-technique', 'thrown-weapon', 'two-weapon', 'unarmed'],
    fightingStyleCount: (lv, sub) => (lv >= 10 && /champion/i.test(sub ?? '') ? 2 : 1),
    cantripCount: (lv, sub) => (/eldritch knight/i.test(sub ?? '') && lv >= 3 ? (lv >= 10 ? 3 : 2) : 0),
    spellsPreparedGuide: (lv, _mod, sub) =>
      /eldritch knight/i.test(sub ?? '') && lv >= 3
        ? { label: 'Spells Known', count: [0, 0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13][Math.min(20, lv)] ?? 3 }
        : { label: 'Spells', count: 0 },
  },
  Monk: {
    className: 'Monk',
    id: 'monk',
    role: 'martial',
    primaryStats: ['DEX', 'WIS'],
    subclassLevel: 3,
    subclassTitle: 'Monastic Tradition',
    skillCount: 2,
    allowedSkills: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'DEX', min: 13 }, { ability: 'WIS', min: 13 }] },
    armorProfs: [],
    weaponProfs: ['Simple weapons', 'Shortswords'],
    toolProfs: ["One Artisan's Tool or Instrument"],
    multiclassArmorProfs: [],
    multiclassWeaponProfs: ['Simple weapons', 'Shortswords'],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '5d4 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 1 },
    startingGoldAvg: 12,
  },
  Paladin: {
    className: 'Paladin',
    id: 'paladin',
    role: 'divine',
    primaryStats: ['STR', 'CHA'],
    subclassLevel: 3,
    subclassTitle: 'Sacred Oath',
    skillCount: 2,
    allowedSkills: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'STR', min: 13 }, { ability: 'CHA', min: 13 }] },
    armorProfs: ['All armor', 'Shields'],
    weaponProfs: ['Simple weapons', 'Martial weapons'],
    toolProfs: [],
    multiclassArmorProfs: ['Light armor', 'Medium armor', 'Shields'],
    multiclassWeaponProfs: ['Simple weapons', 'Martial weapons'],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '5d4 × 10 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 10 },
    startingGoldAvg: 125,
    fightingStyleAt: 2,
    fightingStylePool: ['blind-fighting', 'defense', 'dueling', 'great-weapon', 'interception', 'protection', 'blessed-warrior'],
    fightingStyleCount: (lv) => (lv >= 2 ? 1 : 0),
    spellsPreparedGuide: (lv, mod) => ({ label: 'Prepared', count: lv >= 2 ? Math.max(1, mod + Math.floor(lv / 2)) : 0 }),
  },
  Ranger: {
    className: 'Ranger',
    id: 'ranger',
    role: 'skill',
    primaryStats: ['DEX', 'WIS'],
    subclassLevel: 3,
    subclassTitle: 'Ranger Archetype',
    skillCount: 3,
    allowedSkills: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'DEX', min: 13 }, { ability: 'WIS', min: 13 }] },
    armorProfs: ['Light armor', 'Medium armor', 'Shields'],
    weaponProfs: ['Simple weapons', 'Martial weapons'],
    toolProfs: [],
    multiclassArmorProfs: ['Light armor', 'Medium armor', 'Shields'],
    multiclassWeaponProfs: ['Simple weapons', 'Martial weapons'],
    multiclassToolProfs: [],
    multiclassSkillCount: 1,
    startingGoldFormula: '5d4 × 10 gp',
    startingGoldDice: { count: 5, sides: 4, mult: 10 },
    startingGoldAvg: 125,
    fightingStyleAt: 2,
    fightingStylePool: ['archery', 'blind-fighting', 'defense', 'dueling', 'thrown-weapon', 'two-weapon', 'druidic-warrior'],
    fightingStyleCount: (lv) => (lv >= 2 ? 1 : 0),
    expertiseAt: [1],
    expertiseCount: (lv) => (lv >= 1 ? 1 : 0), // TCoE Deft Explorer: Canny
    spellsPreparedGuide: (lv) => ({
      label: 'Spells Known',
      count: lv < 2 ? 0 : Math.min(11, Math.ceil(lv / 2) + 1),
    }),
  },
  Rogue: {
    className: 'Rogue',
    id: 'rogue',
    role: 'skill',
    primaryStats: ['DEX', 'CHA'],
    subclassLevel: 3,
    subclassTitle: 'Roguish Archetype',
    skillCount: 4,
    allowedSkills: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception', 'performance', 'persuasion', 'sleight-of-hand', 'stealth'],
    asiLevels: [4, 8, 10, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'DEX', min: 13 }] },
    armorProfs: ['Light armor'],
    weaponProfs: ['Simple weapons', 'Hand crossbows', 'Longswords', 'Rapiers', 'Shortswords'],
    toolProfs: ["Thieves' Tools"],
    multiclassArmorProfs: ['Light armor'],
    multiclassWeaponProfs: [],
    multiclassToolProfs: ["Thieves' Tools"],
    multiclassSkillCount: 1,
    startingGoldFormula: '4d4 × 10 gp',
    startingGoldDice: { count: 4, sides: 4, mult: 10 },
    startingGoldAvg: 100,
    expertiseAt: [1, 6],
    expertiseCount: (lv) => (lv >= 6 ? 4 : 2),
    cantripCount: (lv, sub) => (/arcane trickster/i.test(sub ?? '') && lv >= 3 ? (lv >= 10 ? 4 : 3) : 0),
    spellsPreparedGuide: (lv, _mod, sub) =>
      /arcane trickster/i.test(sub ?? '') && lv >= 3
        ? { label: 'Spells Known', count: [0, 0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13][Math.min(20, lv)] ?? 3 }
        : { label: 'Spells', count: 0 },
  },
  Sorcerer: {
    className: 'Sorcerer',
    id: 'sorcerer',
    role: 'arcane',
    primaryStats: ['CHA', 'CON'],
    subclassLevel: 1,
    subclassTitle: 'Sorcerous Origin',
    skillCount: 2,
    allowedSkills: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'CHA', min: 13 }] },
    armorProfs: [],
    weaponProfs: ['Daggers', 'Darts', 'Slings', 'Quarterstaffs', 'Light crossbows'],
    toolProfs: [],
    multiclassArmorProfs: [],
    multiclassWeaponProfs: [],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '3d4 × 10 gp',
    startingGoldDice: { count: 3, sides: 4, mult: 10 },
    startingGoldAvg: 75,
    metamagicAt: 3,
    metamagicCount: (lv) => (lv >= 17 ? 4 : lv >= 10 ? 3 : lv >= 3 ? 2 : 0),
    cantripCount: (lv) => (lv >= 10 ? 6 : lv >= 4 ? 5 : 4),
    spellsPreparedGuide: (lv) => ({
      label: 'Spells Known',
      count: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15][Math.min(20, lv)] ?? 2,
    }),
  },
  Warlock: {
    className: 'Warlock',
    id: 'warlock',
    role: 'arcane',
    primaryStats: ['CHA', 'CON'],
    subclassLevel: 1,
    subclassTitle: 'Otherworldly Patron',
    skillCount: 2,
    allowedSkills: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'CHA', min: 13 }] },
    armorProfs: ['Light armor'],
    weaponProfs: ['Simple weapons'],
    toolProfs: [],
    multiclassArmorProfs: ['Light armor'],
    multiclassWeaponProfs: ['Simple weapons'],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '4d4 × 10 gp',
    startingGoldDice: { count: 4, sides: 4, mult: 10 },
    startingGoldAvg: 100,
    invocationsAt: 2,
    invocationCount: (lv) => (lv < 2 ? 0 : lv >= 18 ? 8 : lv >= 15 ? 7 : lv >= 12 ? 6 : lv >= 9 ? 5 : lv >= 7 ? 4 : lv >= 5 ? 3 : 2),
    pactBoonAt: 3,
    cantripCount: (lv) => (lv >= 10 ? 4 : lv >= 4 ? 3 : 2),
    spellsPreparedGuide: (lv) => ({
      label: 'Spells Known',
      count: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15][Math.min(20, lv)] ?? 2,
    }),
  },
  Wizard: {
    className: 'Wizard',
    id: 'wizard',
    role: 'arcane',
    primaryStats: ['INT', 'CON'],
    subclassLevel: 2,
    subclassTitle: 'Arcane Tradition',
    skillCount: 2,
    allowedSkills: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'religion'],
    asiLevels: [4, 8, 12, 16, 19],
    multiclassPrereq: { mode: 'all', stats: [{ ability: 'INT', min: 13 }] },
    armorProfs: [],
    weaponProfs: ['Daggers', 'Darts', 'Slings', 'Quarterstaffs', 'Light crossbows'],
    toolProfs: [],
    multiclassArmorProfs: [],
    multiclassWeaponProfs: [],
    multiclassToolProfs: [],
    multiclassSkillCount: 0,
    startingGoldFormula: '4d4 × 10 gp',
    startingGoldDice: { count: 4, sides: 4, mult: 10 },
    startingGoldAvg: 100,
    cantripCount: (lv) => (lv >= 10 ? 5 : lv >= 4 ? 4 : 3),
    spellsPreparedGuide: (lv, mod) => ({ label: 'Prepared', count: Math.max(1, mod + lv) }),
  },
};

export function classRuleFor(className: string): ClassBuildRule | undefined {
  return CLASS_BUILD_RULES[className] ?? Object.values(CLASS_BUILD_RULES).find((r) => r.id === className.trim().toLowerCase());
}

/** Exact PHB p. 143 Starting Wealth roll by class with individual die breakdown. */
export function rollStartingGoldForClass(
  className: string,
  rng: () => number = Math.random,
): { dice: number[]; total: number; formula: string } {
  const rule = classRuleFor(className);
  const spec = rule?.startingGoldDice ?? { count: 4, sides: 4, mult: 10 };
  const dice = Array.from({ length: spec.count }, () => 1 + Math.floor(rng() * spec.sides));
  const sum = dice.reduce((a, b) => a + b, 0);
  return {
    dice,
    total: sum * spec.mult,
    formula: rule?.startingGoldFormula ?? `${spec.count}d${spec.sides} × ${spec.mult} gp`,
  };
}

/** Checks PHB p.165 Multiclassing Ability Score Prerequisites; warns cleanly without blocking homebrew. */
export function checkMulticlassPrereqs(
  classes: readonly { className: string; level: number }[],
  abilities: Record<AbilityKey, number>,
): { ok: boolean; unmet: string[] } {
  if (classes.length <= 1) return { ok: true, unmet: [] };
  const unmet: string[] = [];
  for (const slice of classes) {
    const rule = classRuleFor(slice.className);
    if (!rule) continue;
    const { mode, stats } = rule.multiclassPrereq;
    const passed =
      mode === 'all'
        ? stats.every((s) => abilities[s.ability] >= s.min)
        : stats.some((s) => abilities[s.ability] >= s.min);
    if (!passed) {
      const reqStr = stats.map((s) => `${s.ability} ${s.min}+`).join(mode === 'all' ? ' & ' : ' or ');
      unmet.push(`${rule.className} requires ${reqStr}`);
    }
  }
  return { ok: unmet.length === 0, unmet };
}

/** Counts total ASI / Feat milestones unlocked across all classes in a build. */
export function countAsiMilestones(classes: readonly { className: string; level: number }[]): number {
  let total = 0;
  for (const sl of classes) {
    const rule = classRuleFor(sl.className);
    const levels = rule?.asiLevels ?? [4, 8, 12, 16, 19];
    total += levels.filter((lv) => sl.level >= lv).length;
  }
  return total;
}

// =============================================================================
// 3. CLASS CHOICES: FIGHTING STYLES, INVOCATIONS, PACT BOONS, METAMAGIC, INFUSIONS
// =============================================================================

export interface ChoiceOption {
  id: string;
  name: string;
  book: BookCode;
  brief: string;
  /** Optional minimum class level prerequisite (e.g. Thirsting Blade requires Warlock 5). */
  minLevel?: number;
  /** Optional Pact Boon prerequisite id (e.g. 'pact-blade', 'pact-tome', 'pact-chain'). */
  reqPact?: string;
  effects?: Effect[];
}

export const FIGHTING_STYLES: readonly ChoiceOption[] = [
  {
    id: 'archery',
    name: 'Archery',
    book: 'PHB',
    brief: '+2 bonus to attack rolls you make with ranged weapons.',
    effects: [{ type: 'special', key: 'archery-style' }],
  },
  {
    id: 'blind-fighting',
    name: 'Blind Fighting',
    book: 'TCoE',
    brief: 'Blindsight 10 ft — perceive invisible/obscured foes within 10 ft without sight.',
    effects: [{ type: 'sense', sense: 'blindsight', range: 10 }, { type: 'special', key: 'blind-fighting' }],
  },
  {
    id: 'defense',
    name: 'Defense',
    book: 'PHB',
    brief: '+1 bonus to AC while wearing armor.',
    effects: [{ type: 'ac.bonus', value: 1, when: ['armored'] }, { type: 'special', key: 'defense-style' }],
  },
  {
    id: 'dueling',
    name: 'Dueling',
    book: 'PHB',
    brief: '+2 bonus to damage rolls when wielding a melee weapon in one hand and no other weapons.',
    effects: [{ type: 'special', key: 'dueling-style' }],
  },
  { id: 'great-weapon', name: 'Great Weapon Fighting', book: 'PHB', brief: 'Reroll 1s and 2s on damage dice for two-handed / versatile melee weapons.' },
  { id: 'interception', name: 'Interception', book: 'TCoE', brief: 'Reaction: reduce damage an ally within 5 ft takes by 1d10 + Proficiency Bonus.' },
  { id: 'protection', name: 'Protection', book: 'PHB', brief: 'Reaction with a shield: impose disadvantage on an attack targeting an ally within 5 ft.' },
  { id: 'superior-technique', name: 'Superior Technique', book: 'TCoE', brief: 'Learn 1 Battle Master maneuver and gain one d6 Superiority Die (short rest).' },
  {
    id: 'thrown-weapon',
    name: 'Thrown Weapon Fighting',
    book: 'TCoE',
    brief: 'Draw a thrown weapon as part of the attack and gain +2 damage on ranged thrown hits.',
    effects: [{ type: 'special', key: 'thrown-weapon-style' }],
  },
  { id: 'two-weapon', name: 'Two-Weapon Fighting', book: 'PHB', brief: 'Add your ability modifier to the damage of your off-hand bonus action attack.' },
  {
    id: 'unarmed',
    name: 'Unarmed Fighting',
    book: 'TCoE',
    brief: 'Unarmed strikes deal 1d6 (1d8 with both hands free) + STR bludgeoning and 1d4 on grappled foes.',
    effects: [{ type: 'special', key: 'unarmed-fighting' }],
  },
  { id: 'blessed-warrior', name: 'Blessed Warrior', book: 'TCoE', brief: 'Learn two Cleric cantrips (casting with CHA) that count as Paladin spells.' },
  { id: 'druidic-warrior', name: 'Druidic Warrior', book: 'TCoE', brief: 'Learn two Druid cantrips (casting with WIS) that count as Ranger spells.' },
];

export const PACT_BOONS: readonly ChoiceOption[] = [
  { id: 'pact-blade', name: 'Pact of the Blade', book: 'PHB', brief: 'Conjure a magical pact weapon you are proficient with or bond an existing magic weapon.' },
  { id: 'pact-chain', name: 'Pact of the Chain', book: 'PHB', brief: 'Cast Find Familiar as a ritual for an Imp, Pseudodragon, Quasit, or Sprite scout.' },
  { id: 'pact-tome', name: 'Pact of the Tome', book: 'PHB', brief: 'Receive a Book of Shadows granting 3 cantrips from any class list.' },
  { id: 'pact-talisman', name: 'Pact of the Talisman', book: 'TCoE', brief: 'Wearer adds +1d4 to failed ability checks (PB/long rest).' },
];

export const ELDRITCH_INVOCATIONS: readonly ChoiceOption[] = [
  {
    id: 'agonizing-blast',
    name: 'Agonizing Blast',
    book: 'PHB',
    brief: 'Add your CHA modifier to every beam of Eldritch Blast.',
    effects: [{ type: 'special', key: 'agonizing-blast' }],
  },
  { id: 'devils-sight', name: "Devil's Sight", book: 'PHB', brief: 'See normally in magical and nonmagical darkness out to 120 ft.', effects: [{ type: 'sense', sense: 'darkvision', range: 120 }] },
  { id: 'repelling-blast', name: 'Repelling Blast', book: 'PHB', brief: 'Push Large or smaller creatures up to 10 ft straight away on each Eldritch Blast hit.' },
  { id: 'eldritch-mind', name: 'Eldritch Mind', book: 'TCoE', brief: 'Advantage on Constitution saving throws to maintain concentration.', effects: [{ type: 'advantage', on: ['concentration'] }] },
  {
    id: 'armor-of-shadows',
    name: 'Armor of Shadows',
    book: 'PHB',
    brief: 'Cast Mage Armor on yourself at will without expending a spell slot (AC 13 + DEX).',
    effects: [{ type: 'ac.base', base: 13, dexCap: null }],
  },
  { id: 'mask-of-many-faces', name: 'Mask of Many Faces', book: 'PHB', brief: 'Cast Disguise Self at will without expending a spell slot.' },
  { id: 'misty-visions', name: 'Misty Visions', book: 'PHB', brief: 'Cast Silent Image at will without expending a spell slot.' },
  { id: 'book-of-ancient-secrets', name: 'Book of Ancient Secrets', book: 'PHB', reqPact: 'pact-tome', brief: 'Req: Pact of the Tome. Inscribe and cast ritual spells from any class in your Book of Shadows.' },
  { id: 'improved-pact-weapon', name: 'Improved Pact Weapon', book: 'XGtE', reqPact: 'pact-blade', brief: 'Req: Pact of the Blade. Pact weapon becomes +1, acts as focus, and can form bows or crossbows.' },
  { id: 'thirsting-blade', name: 'Thirsting Blade', book: 'PHB', minLevel: 5, reqPact: 'pact-blade', brief: 'Req: Warlock 5, Pact of the Blade. Attack twice with your pact weapon when you take the Attack action.' },
  { id: 'eldritch-smite', name: 'Eldritch Smite', book: 'XGtE', minLevel: 5, reqPact: 'pact-blade', brief: 'Req: Warlock 5, Pact of the Blade. Expend a Pact Slot on hit for +1d8 (+1d8/slot) force and knock prone.' },
  { id: 'voice-of-chain-master', name: 'Voice of the Chain Master', book: 'PHB', reqPact: 'pact-chain', brief: 'Req: Pact of the Chain. Communicate and perceive through your familiar across the same plane.' },
  { id: 'investment-chain-master', name: 'Investment of the Chain Master', book: 'TCoE', reqPact: 'pact-chain', brief: 'Req: Pact of the Chain. Empower familiar with fly/swim 40 ft, bonus attack, and your spell save DC.' },
  { id: 'lance-of-lethargy', name: 'Lance of Lethargy', book: 'XGtE', brief: 'Once per turn on an Eldritch Blast hit, reduce target speed by 10 ft.' },
  { id: 'lifedrinker', name: 'Lifedrinker', book: 'PHB', minLevel: 12, reqPact: 'pact-blade', brief: 'Req: Warlock 12, Pact of the Blade. Pact weapon hits deal extra necrotic damage equal to CHA mod.' },
];

export const METAMAGIC_OPTIONS: readonly ChoiceOption[] = [
  { id: 'quickened-spell', name: 'Quickened Spell', book: 'PHB', brief: '2 SP: Change a 1-action spell casting time to 1 bonus action.' },
  { id: 'twinned-spell', name: 'Twinned Spell', book: 'PHB', brief: 'Spell Lv SP (1 for cantrip): Target a second creature with a single-target spell.' },
  { id: 'subtle-spell', name: 'Subtle Spell', book: 'PHB', brief: '1 SP: Cast without Verbal or Somatic components (uncounterable, casts silently).' },
  { id: 'careful-spell', name: 'Careful Spell', book: 'PHB', brief: '1 SP: Up to CHA mod allies automatically succeed on your AoE spell save.' },
  { id: 'empowered-spell', name: 'Empowered Spell', book: 'PHB', brief: '1 SP: Reroll up to CHA mod damage dice on a spell.' },
  { id: 'heightened-spell', name: 'Heightened Spell', book: 'PHB', brief: '3 SP: Give one target disadvantage on its first save against the spell.' },
  { id: 'distant-spell', name: 'Distant Spell', book: 'PHB', brief: '1 SP: Double spell range (or turn Touch range into 30 ft).' },
  { id: 'extended-spell', name: 'Extended Spell', book: 'PHB', brief: '1 SP: Double spell duration up to 24 hours.' },
  { id: 'transmuted-spell', name: 'Transmuted Spell', book: 'TCoE', brief: '1 SP: Swap elemental damage type (acid, cold, fire, lightning, poison, thunder).' },
  { id: 'seeking-spell', name: 'Seeking Spell', book: 'TCoE', brief: '2 SP: Reroll a missed spell attack roll.' },
];

export const ARTIFICER_INFUSIONS: readonly ChoiceOption[] = [
  {
    id: 'enhanced-defense',
    name: 'Enhanced Defense',
    book: 'TCoE',
    brief: '+1 AC (+2 at Lv 10) on a suit of armor or a shield.',
    effects: [{ type: 'ac.bonus', value: 1, when: ['armored'] }],
  },
  { id: 'enhanced-weapon', name: 'Enhanced Weapon', book: 'TCoE', brief: '+1 (+2 at Lv 10) magic attack & damage bonus on a weapon.' },
  { id: 'repeating-shot', name: 'Repeating Shot', book: 'TCoE', brief: '+1 magic ranged weapon that creates its own ammo and ignores Loading.' },
  { id: 'mind-sharpener', name: 'Mind Sharpener', book: 'TCoE', brief: '4 charges: reaction to automatically succeed on a failed concentration check.' },
  { id: 'replicate-bag-holding', name: 'Replicate: Bag of Holding', book: 'TCoE', brief: 'Create a 500 lb extradimensional Bag of Holding.' },
  { id: 'homunculus-servant', name: 'Homunculus Servant', book: 'TCoE', brief: 'Animate a flying tiny mechanical helper that delivers touch spells and fires force strikes.' },
  { id: 'radiant-weapon', name: 'Radiant Weapon', book: 'TCoE', minLevel: 6, brief: 'Req: Artificer 6. +1 magic weapon shedding bright light with a 4-charge blinding reaction.' },
  { id: 'repulsion-shield', name: 'Repulsion Shield', book: 'TCoE', minLevel: 6, brief: 'Req: Artificer 6. +1 AC shield with 4 charges to reaction-push melee attackers 15 ft.' },
  { id: 'winged-boots-infusion', name: 'Replicate: Winged Boots', book: 'TCoE', minLevel: 10, brief: 'Req: Artificer 10. Replicate Winged Boots (flying speed equal to walk speed).' },
];

// =============================================================================
// 4. 5e EQUIPMENT, WEAPONS, ARMOR, PACKS, POTIONS & MAGIC ITEMS SHOP CATALOG
// =============================================================================

export type ShopCategory = 'weapon' | 'armor' | 'pack' | 'potion' | 'gear' | 'magic';

export interface ShopItemEntry {
  id: string;
  name: string;
  category: ShopCategory;
  kind: ItemKind;
  costGp: number;
  weight: number;
  rarity: Rarity;
  book: BookCode;
  brief: string;
  defaultSlot?: SlotId;
  attunement?: boolean;
  effects?: Effect[];
  attackProfile?: AttackProfile;
  container?: Item['container'];
  qty?: number;
}

export const SHOP_CATALOG: readonly ShopItemEntry[] = [
  // --- WEAPONS ---
  {
    id: 'shop-longsword',
    name: 'Longsword',
    category: 'weapon',
    kind: 'weapon',
    costGp: 15,
    weight: 3,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d8 slashing (versatile 1d10). Classic martial blade.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'slashing', range: { kind: 'melee', reach: 5 }, properties: ['versatile'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-greatsword',
    name: 'Greatsword',
    category: 'weapon',
    kind: 'weapon',
    costGp: 50,
    weight: 6,
    rarity: 'mundane',
    book: 'PHB',
    brief: '2d6 slashing · Heavy, Two-Handed.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 2, sides: 6 }], damageType: 'slashing', range: { kind: 'melee', reach: 5 }, properties: ['heavy', 'two-handed'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-greataxe',
    name: 'Greataxe',
    category: 'weapon',
    kind: 'weapon',
    costGp: 30,
    weight: 7,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d12 slashing · Heavy, Two-Handed.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 12 }], damageType: 'slashing', range: { kind: 'melee', reach: 5 }, properties: ['heavy', 'two-handed'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-rapier',
    name: 'Rapier',
    category: 'weapon',
    kind: 'weapon',
    costGp: 25,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d8 piercing · Finesse.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'finesse', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'piercing', range: { kind: 'melee', reach: 5 }, properties: ['finesse'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-shortsword',
    name: 'Shortsword',
    category: 'weapon',
    kind: 'weapon',
    costGp: 10,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 piercing · Finesse, Light.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'finesse', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'piercing', range: { kind: 'melee', reach: 5 }, properties: ['finesse', 'light'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-scimitar',
    name: 'Scimitar',
    category: 'weapon',
    kind: 'weapon',
    costGp: 25,
    weight: 3,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 slashing · Finesse, Light.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'finesse', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'slashing', range: { kind: 'melee', reach: 5 }, properties: ['finesse', 'light'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-dagger',
    name: 'Dagger',
    category: 'weapon',
    kind: 'weapon',
    costGp: 2,
    weight: 1,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d4 piercing · Finesse, Light, Thrown (20/60).',
    defaultSlot: 'off-hand',
    attackProfile: { ability: 'finesse', magicBonus: 0, damage: [{ count: 1, sides: 4 }], damageType: 'piercing', range: { kind: 'thrown', reach: 5, normal: 20, long: 60 }, properties: ['finesse', 'light', 'thrown'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-warhammer',
    name: 'Warhammer',
    category: 'weapon',
    kind: 'weapon',
    costGp: 15,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d8 bludgeoning · Versatile (1d10).',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'bludgeoning', range: { kind: 'melee', reach: 5 }, properties: ['versatile'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-battleaxe',
    name: 'Battleaxe',
    category: 'weapon',
    kind: 'weapon',
    costGp: 10,
    weight: 4,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d8 slashing · Versatile (1d10).',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'slashing', range: { kind: 'melee', reach: 5 }, properties: ['versatile'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-halberd',
    name: 'Halberd',
    category: 'weapon',
    kind: 'weapon',
    costGp: 20,
    weight: 6,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d10 slashing · Heavy, Reach (10 ft), Two-Handed.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 10 }], damageType: 'slashing', range: { kind: 'melee', reach: 10 }, properties: ['heavy', 'reach', 'two-handed'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-quarterstaff',
    name: 'Quarterstaff',
    category: 'weapon',
    kind: 'weapon',
    costGp: 0.2,
    weight: 4,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 bludgeoning · Versatile (1d8).',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'bludgeoning', range: { kind: 'melee', reach: 5 }, properties: ['versatile'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-mace',
    name: 'Mace',
    category: 'weapon',
    kind: 'weapon',
    costGp: 5,
    weight: 4,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 bludgeoning · Simple melee weapon.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'bludgeoning', range: { kind: 'melee', reach: 5 }, properties: [], silvered: false, ammunition: null },
  },
  {
    id: 'shop-spear',
    name: 'Spear',
    category: 'weapon',
    kind: 'weapon',
    costGp: 1,
    weight: 3,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 piercing · Thrown (20/60), Versatile (1d8).',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'piercing', range: { kind: 'thrown', reach: 5, normal: 20, long: 60 }, properties: ['thrown', 'versatile'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-handaxe',
    name: 'Handaxe',
    category: 'weapon',
    kind: 'weapon',
    costGp: 5,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 slashing · Light, Thrown (20/60).',
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'slashing', range: { kind: 'thrown', reach: 5, normal: 20, long: 60 }, properties: ['light', 'thrown'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-javelin',
    name: 'Javelin',
    category: 'weapon',
    kind: 'weapon',
    costGp: 0.5,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 piercing · Thrown (30/120).',
    qty: 4,
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'piercing', range: { kind: 'thrown', reach: 5, normal: 30, long: 120 }, properties: ['thrown'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-longbow',
    name: 'Longbow',
    category: 'weapon',
    kind: 'weapon',
    costGp: 50,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d8 piercing · 150/600 ft · Heavy, Two-Handed.',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'DEX', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'piercing', range: { kind: 'ranged', normal: 150, long: 600 }, properties: ['ammunition', 'heavy', 'two-handed'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-shortbow',
    name: 'Shortbow',
    category: 'weapon',
    kind: 'weapon',
    costGp: 25,
    weight: 2,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 piercing · 80/320 ft · Two-Handed.',
    attackProfile: { ability: 'DEX', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'piercing', range: { kind: 'ranged', normal: 80, long: 320 }, properties: ['ammunition', 'two-handed'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-light-crossbow',
    name: 'Light Crossbow',
    category: 'weapon',
    kind: 'weapon',
    costGp: 25,
    weight: 5,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d8 piercing · 80/320 ft · Loading, Two-Handed.',
    attackProfile: { ability: 'DEX', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'piercing', range: { kind: 'ranged', normal: 80, long: 320 }, properties: ['ammunition', 'loading', 'two-handed'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-hand-crossbow',
    name: 'Hand Crossbow',
    category: 'weapon',
    kind: 'weapon',
    costGp: 75,
    weight: 3,
    rarity: 'mundane',
    book: 'PHB',
    brief: '1d6 piercing · 30/120 ft · Light, Loading.',
    attackProfile: { ability: 'DEX', magicBonus: 0, damage: [{ count: 1, sides: 6 }], damageType: 'piercing', range: { kind: 'ranged', normal: 30, long: 120 }, properties: ['ammunition', 'light', 'loading'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-rapier-plus1',
    name: 'Rapier +1',
    category: 'magic',
    kind: 'weapon',
    costGp: 500,
    weight: 2,
    rarity: 'uncommon',
    book: 'DMG',
    brief: '+1 magic attack & damage (1d8+1 piercing · Finesse).',
    defaultSlot: 'main-hand',
    attackProfile: { ability: 'finesse', magicBonus: 1, damage: [{ count: 1, sides: 8 }], damageType: 'piercing', range: { kind: 'melee', reach: 5 }, properties: ['finesse'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-flame-tongue',
    name: 'Flame Tongue Longsword',
    category: 'magic',
    kind: 'weapon',
    costGp: 2500,
    weight: 3,
    rarity: 'rare',
    book: 'DMG',
    brief: 'Bonus action ignite: +2d6 fire damage & 40 ft bright light (attunement).',
    defaultSlot: 'main-hand',
    attunement: true,
    attackProfile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 8 }, { count: 2, sides: 6 }], damageType: 'fire', range: { kind: 'melee', reach: 5 }, properties: ['versatile'], silvered: false, ammunition: null },
  },
  {
    id: 'shop-sun-blade',
    name: 'Sun Blade',
    category: 'magic',
    kind: 'weapon',
    costGp: 3500,
    weight: 2,
    rarity: 'rare',
    book: 'DMG',
    brief: '+2 finesse radiant longsword (1d8+2 radiant, +1d8 vs undead; attunement).',
    defaultSlot: 'main-hand',
    attunement: true,
    attackProfile: { ability: 'finesse', magicBonus: 2, damage: [{ count: 1, sides: 8 }], damageType: 'radiant', range: { kind: 'melee', reach: 5 }, properties: ['finesse', 'versatile'], silvered: false, ammunition: null },
  },

  // --- ARMOR & SHIELDS ---
  { id: 'shop-leather-armor', name: 'Leather Armor', category: 'armor', kind: 'armor', costGp: 10, weight: 10, rarity: 'mundane', book: 'PHB', brief: 'Light armor · AC 11 + DEX.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 11, dexCap: null }] },
  { id: 'shop-studded-leather', name: 'Studded Leather', category: 'armor', kind: 'armor', costGp: 45, weight: 13, rarity: 'mundane', book: 'PHB', brief: 'Light armor · AC 12 + DEX.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 12, dexCap: null }] },
  { id: 'shop-chain-shirt', name: 'Chain Shirt', category: 'armor', kind: 'armor', costGp: 50, weight: 20, rarity: 'mundane', book: 'PHB', brief: 'Medium armor · AC 13 + DEX (max 2). Quiet Stealth.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 13, dexCap: 2 }] },
  { id: 'shop-scale-mail', name: 'Scale Mail', category: 'armor', kind: 'armor', costGp: 50, weight: 45, rarity: 'mundane', book: 'PHB', brief: 'Medium armor · AC 14 + DEX (max 2). Stealth disadv.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 14, dexCap: 2 }] },
  { id: 'shop-breastplate', name: 'Breastplate', category: 'armor', kind: 'armor', costGp: 400, weight: 20, rarity: 'mundane', book: 'PHB', brief: 'Medium armor · AC 14 + DEX (max 2). No Stealth penalty.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 14, dexCap: 2 }] },
  { id: 'shop-half-plate', name: 'Half Plate', category: 'armor', kind: 'armor', costGp: 750, weight: 40, rarity: 'mundane', book: 'PHB', brief: 'Medium armor · AC 15 + DEX (max 2). Stealth disadv.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 15, dexCap: 2 }] },
  { id: 'shop-chain-mail', name: 'Chain Mail', category: 'armor', kind: 'armor', costGp: 75, weight: 55, rarity: 'mundane', book: 'PHB', brief: 'Heavy armor · AC 16 (STR 13). Stealth disadv.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 16, dexCap: 0 }] },
  { id: 'shop-splint-armor', name: 'Splint Armor', category: 'armor', kind: 'armor', costGp: 200, weight: 60, rarity: 'mundane', book: 'PHB', brief: 'Heavy armor · AC 17 (STR 15). Stealth disadv.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 17, dexCap: 0 }] },
  { id: 'shop-plate-armor', name: 'Plate Armor', category: 'armor', kind: 'armor', costGp: 1500, weight: 65, rarity: 'mundane', book: 'PHB', brief: 'Heavy armor · AC 18 (STR 15). Stealth disadv.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 18, dexCap: 0 }] },
  { id: 'shop-shield', name: 'Shield', category: 'armor', kind: 'shield', costGp: 10, weight: 6, rarity: 'mundane', book: 'PHB', brief: '+2 AC while held in off-hand.', defaultSlot: 'off-hand', effects: [{ type: 'ac.bonus', value: 2, when: ['held'] }] },
  { id: 'shop-shield-plus1', name: 'Shield +1', category: 'magic', kind: 'shield', costGp: 750, weight: 6, rarity: 'uncommon', book: 'DMG', brief: '+3 total AC while held in off-hand (no attunement).', defaultSlot: 'off-hand', effects: [{ type: 'ac.bonus', value: 3, when: ['held'] }] },
  { id: 'shop-mithral-half-plate', name: 'Mithral Half Plate', category: 'magic', kind: 'armor', costGp: 1200, weight: 20, rarity: 'uncommon', book: 'DMG', brief: 'AC 15 + DEX (max 2), no Stealth disadvantage, half weight.', defaultSlot: 'armor', effects: [{ type: 'ac.base', base: 15, dexCap: 2 }] },

  // --- ADVENTURING PACKS ---
  { id: 'shop-explorers-pack', name: "Explorer's Pack", category: 'pack', kind: 'gear', costGp: 10, weight: 59, rarity: 'mundane', book: 'PHB', brief: 'Backpack, bedroll, mess kit, tinderbox, 10 torches, 10 days rations, waterskin, 50 ft hempen rope.' },
  { id: 'shop-dungeoneers-pack', name: "Dungeoneer's Pack", category: 'pack', kind: 'gear', costGp: 12, weight: 61.5, rarity: 'mundane', book: 'PHB', brief: 'Backpack, crowbar, hammer, 10 pitons, 10 torches, tinderbox, 10 rations, waterskin, 50 ft rope.' },
  { id: 'shop-burglars-pack', name: "Burglar's Pack", category: 'pack', kind: 'gear', costGp: 16, weight: 46.5, rarity: 'mundane', book: 'PHB', brief: 'Backpack, 1,000 ball bearings, 10 ft string, bell, 5 candles, crowbar, hooded lantern, oil, rations, rope.' },
  { id: 'shop-diplomats-pack', name: "Diplomat's Pack", category: 'pack', kind: 'gear', costGp: 39, weight: 36, rarity: 'mundane', book: 'PHB', brief: 'Chest, 2 map cases, fine clothes, ink & pen, lamp, 2 oil flasks, 5 sheets paper, perfume, sealing wax.' },
  { id: 'shop-scholars-pack', name: "Scholar's Pack", category: 'pack', kind: 'gear', costGp: 40, weight: 10, rarity: 'mundane', book: 'PHB', brief: 'Backpack, book of lore, bottle of ink, ink pen, 10 sheets parchment, little bag of sand, small knife.' },
  { id: 'shop-priests-pack', name: "Priest's Pack", category: 'pack', kind: 'gear', costGp: 19, weight: 24, rarity: 'mundane', book: 'PHB', brief: 'Backpack, blanket, 10 candles, tinderbox, alms box, 2 incense blocks, censer, vestments, rations.' },
  { id: 'shop-entertainers-pack', name: "Entertainer's Pack", category: 'pack', kind: 'gear', costGp: 40, weight: 38, rarity: 'mundane', book: 'PHB', brief: 'Backpack, bedroll, 2 costumes, 5 candles, 5 days rations, waterskin, disguise kit.' },

  // --- TOOLS & ADVENTURING GEAR ---
  { id: 'shop-thieves-tools', name: "Thieves' Tools", category: 'gear', kind: 'tool', costGp: 25, weight: 1, rarity: 'mundane', book: 'PHB', brief: 'Lockpicks, small file, mirror on handle, narrow scissors, pliers.' },
  { id: 'shop-component-pouch', name: 'Component Pouch', category: 'gear', kind: 'gear', costGp: 25, weight: 2, rarity: 'mundane', book: 'PHB', brief: 'Watertight belt pouch holding non-costly material spell components.' },
  { id: 'shop-arcane-focus', name: 'Arcane Focus (Crystal)', category: 'gear', kind: 'gear', costGp: 10, weight: 1, rarity: 'mundane', book: 'PHB', brief: 'Faceted focus channeling arcane spells in place of non-costly materials.' },
  { id: 'shop-holy-symbol', name: 'Holy Symbol (Amulet)', category: 'gear', kind: 'gear', costGp: 5, weight: 1, rarity: 'mundane', book: 'PHB', brief: 'Sacred emblem worn on neck or emblazoned on shield for Cleric/Paladin magic.' },
  { id: 'shop-druidic-focus', name: 'Druidic Focus (Yew Wand)', category: 'gear', kind: 'gear', costGp: 10, weight: 1, rarity: 'mundane', book: 'PHB', brief: 'Carved natural focus for Druid/Ranger spellcasting.' },
  { id: 'shop-healers-kit', name: "Healer's Kit", category: 'gear', kind: 'tool', costGp: 5, weight: 3, rarity: 'mundane', book: 'PHB', brief: '10 uses: stabilize a dying creature at 0 HP without a Medicine check.' },
  { id: 'shop-arrows-20', name: 'Arrows (20)', category: 'gear', kind: 'ammo', costGp: 1, weight: 1, rarity: 'mundane', book: 'PHB', brief: 'Quiver of 20 fletched steel-tipped arrows.', qty: 20 },
  { id: 'shop-bolts-20', name: 'Crossbow Bolts (20)', category: 'gear', kind: 'ammo', costGp: 1, weight: 1.5, rarity: 'mundane', book: 'PHB', brief: 'Case of 20 steel-tipped crossbow bolts.', qty: 20 },

  // --- POTIONS & CONSUMABLES ---
  {
    id: 'shop-potion-healing',
    name: 'Potion of Healing',
    category: 'potion',
    kind: 'potion',
    costGp: 50,
    weight: 0.5,
    rarity: 'common',
    book: 'PHB',
    brief: 'Drink (action) to restore 2d4 + 2 hit points.',
    effects: [{ type: 'consumable', action: 'action', use: { kind: 'heal', dice: [{ count: 2, sides: 4 }], flat: 2 } }],
  },
  {
    id: 'shop-potion-greater-healing',
    name: 'Potion of Greater Healing',
    category: 'potion',
    kind: 'potion',
    costGp: 150,
    weight: 0.5,
    rarity: 'uncommon',
    book: 'DMG',
    brief: 'Drink (action) to restore 4d4 + 4 hit points.',
    effects: [{ type: 'consumable', action: 'action', use: { kind: 'heal', dice: [{ count: 4, sides: 4 }], flat: 4 } }],
  },
  {
    id: 'shop-potion-superior-healing',
    name: 'Potion of Superior Healing',
    category: 'potion',
    kind: 'potion',
    costGp: 500,
    weight: 0.5,
    rarity: 'rare',
    book: 'DMG',
    brief: 'Drink (action) to restore 8d4 + 8 hit points.',
    effects: [{ type: 'consumable', action: 'action', use: { kind: 'heal', dice: [{ count: 8, sides: 4 }], flat: 8 } }],
  },
  {
    id: 'shop-antitoxin',
    name: 'Antitoxin',
    category: 'potion',
    kind: 'potion',
    costGp: 50,
    weight: 0.1,
    rarity: 'mundane',
    book: 'PHB',
    brief: 'Advantage on saving throws against poison for 1 hour.',
    effects: [{ type: 'consumable', action: 'action', use: { kind: 'timed-effect', effect: 'antitoxin', duration: { kind: 'hours', total: 1 } } }],
  },

  // --- WONDROUS & MAGIC ITEMS ---
  {
    id: 'shop-bag-of-holding',
    name: 'Bag of Holding',
    category: 'magic',
    kind: 'container',
    costGp: 500,
    weight: 15,
    rarity: 'uncommon',
    book: 'DMG',
    brief: 'Extradimensional satchel holding up to 500 lb while always weighing 15 lb.',
    effects: [{ type: 'special', key: 'bag-of-holding' }],
    container: { capacityLb: 500, contentsCountTowardLoad: false, retrieveCost: 'action' },
  },
  {
    id: 'shop-cloak-of-protection',
    name: 'Cloak of Protection',
    category: 'magic',
    kind: 'wondrous',
    costGp: 750,
    weight: 1,
    rarity: 'uncommon',
    book: 'DMG',
    brief: '+1 bonus to AC and all saving throws while worn & attuned.',
    defaultSlot: 'cloak',
    attunement: true,
    effects: [
      { type: 'ac.bonus', value: 1, when: ['attuned'] },
      { type: 'save.bonus', value: 1, deathSaves: true },
    ],
  },
  {
    id: 'shop-ring-of-protection',
    name: 'Ring of Protection',
    category: 'magic',
    kind: 'ring',
    costGp: 1500,
    weight: 0,
    rarity: 'rare',
    book: 'DMG',
    brief: '+1 bonus to AC and all saving throws while worn & attuned.',
    defaultSlot: 'finger',
    attunement: true,
    effects: [
      { type: 'ac.bonus', value: 1, when: ['attuned'] },
      { type: 'save.bonus', value: 1, deathSaves: true },
    ],
  },
  {
    id: 'shop-luckstone',
    name: 'Stone of Good Luck (Luckstone)',
    category: 'magic',
    kind: 'wondrous',
    costGp: 1000,
    weight: 0.2,
    rarity: 'uncommon',
    book: 'DMG',
    brief: '+1 bonus to ability checks (including initiative) and saving throws (attunement).',
    defaultSlot: 'pocket',
    attunement: true,
    effects: [
      { type: 'check.bonus', value: 1 },
      { type: 'save.bonus', value: 1, deathSaves: true },
      { type: 'special', key: 'stone-of-good-luck' },
    ],
  },
  {
    id: 'shop-sentinel-shield',
    name: 'Sentinel Shield',
    category: 'magic',
    kind: 'shield',
    costGp: 800,
    weight: 6,
    rarity: 'uncommon',
    book: 'DMG',
    brief: '+2 AC and advantage on Initiative & Perception checks while held (no attunement).',
    defaultSlot: 'off-hand',
    effects: [
      { type: 'ac.bonus', value: 2, when: ['held'] },
      { type: 'advantage', on: ['initiative', 'skill:perception'], when: ['held'] },
      { type: 'special', key: 'sentinel-shield' },
    ],
  },
  {
    id: 'shop-winged-boots',
    name: 'Winged Boots',
    category: 'magic',
    kind: 'wondrous',
    costGp: 1200,
    weight: 2,
    rarity: 'uncommon',
    book: 'DMG',
    brief: 'Flying speed equal to walking speed for up to 4 hours (attunement).',
    defaultSlot: 'feet',
    attunement: true,
    effects: [{ type: 'speed', mode: 'fly', value: 30, when: ['attuned'] }],
  },
  {
    id: 'shop-boots-elvenkind',
    name: 'Boots of Elvenkind',
    category: 'magic',
    kind: 'wondrous',
    costGp: 600,
    weight: 1,
    rarity: 'uncommon',
    book: 'DMG',
    brief: 'Silent footsteps granting advantage on Stealth checks that rely on moving silently.',
    defaultSlot: 'feet',
    effects: [{ type: 'advantage', on: ['skill:stealth'] }],
  },
  {
    id: 'shop-cloak-displacement',
    name: 'Cloak of Displacement',
    category: 'magic',
    kind: 'wondrous',
    costGp: 3000,
    weight: 1,
    rarity: 'rare',
    book: 'DMG',
    brief: 'Attackers have disadvantage against you until you take damage each round (attunement).',
    defaultSlot: 'cloak',
    attunement: true,
    effects: [{ type: 'special', key: 'cloak-of-displacement' }],
  },
  {
    id: 'shop-goggles-night',
    name: 'Goggles of Night',
    category: 'magic',
    kind: 'wondrous',
    costGp: 500,
    weight: 0.5,
    rarity: 'uncommon',
    book: 'DMG',
    brief: 'Grants Darkvision 60 ft (or extends existing Darkvision by 60 ft).',
    defaultSlot: 'worn',
    effects: [{ type: 'sense', sense: 'darkvision', range: 60 }],
  },
  {
    id: 'shop-pearl-of-power',
    name: 'Pearl of Power',
    category: 'magic',
    kind: 'wondrous',
    costGp: 800,
    weight: 0,
    rarity: 'uncommon',
    book: 'DMG',
    brief: 'Action (1/dawn): regain one expended spell slot up to 3rd level (attunement).',
    defaultSlot: 'pocket',
    attunement: true,
  },
];

/** Converts any catalog item into a 100% Schema-v3 compliant Item + optional AttackEntry. */
export function buildItemFromShop(
  entry: ShopItemEntry,
  opts?: { loc?: ItemLoc; qty?: number; attuned?: boolean; idSuffix?: string; hasElvenAcc?: boolean; hasRogue?: boolean },
): { item: Item; attack: AttackEntry | null } {
  const baseId = entry.id.replace(/^shop-/, '');
  const id = opts?.idSuffix ? `${baseId}-${opts.idSuffix}` : baseId;
  const loc: ItemLoc = opts?.loc ?? (entry.defaultSlot ? { slot: entry.defaultSlot } : { carried: true });
  const effects: Effect[] = [...(entry.effects ?? [])];
  if (entry.attackProfile) {
    effects.push({ type: 'attack', profile: JSON.parse(JSON.stringify(entry.attackProfile)) });
  }
  const item: Item = {
    id,
    name: entry.name,
    kind: entry.kind,
    qty: opts?.qty ?? entry.qty ?? 1,
    weight: entry.weight,
    weightSource: 'phb',
    rarity: entry.rarity,
    attunement: entry.attunement ? { required: true, attuned: opts?.attuned ?? true } : null,
    ck: null,
    note: entry.brief,
    source: entry.book,
    loc,
    effects,
    ...(entry.container ? { container: { ...entry.container } } : {}),
    origin: 'official',
  };

  let attack: AttackEntry | null = null;
  if (entry.attackProfile) {
    const prof = entry.attackProfile;
    const isRanged = prof.range.kind === 'ranged';
    const isFinesseOrRanged = prof.ability === 'finesse' || prof.ability === 'DEX' || isRanged;
    attack = {
      id: `atk-${id}`,
      name: entry.name,
      kind: isRanged ? 'ranged' : 'melee',
      weapon: id,
      spell: null,
      cost: 'action',
      builtin: null,
      sneak: Boolean(opts?.hasRogue && isFinesseOrRanged),
      elven: Boolean(opts?.hasElvenAcc && prof.ability !== 'STR'),
      ck: null,
      note: entry.brief,
      custom: null,
      origin: 'official',
    };
  }
  return { item, attack };
}

// =============================================================================
// 5. STARTING EQUIPMENT PACKS PER CLASS (CHOICE A / CHOICE B)
// =============================================================================

export interface EquipmentChoiceGroup {
  id: string;
  label: string;
  options: { id: string; label: string; itemIds: string[] }[];
}

export const STARTING_EQUIP_GROUPS: Record<string, EquipmentChoiceGroup[]> = {
  Fighter: [
    {
      id: 'armor',
      label: 'Starting Armor',
      options: [
        { id: 'chain', label: 'Chain Mail (AC 16)', itemIds: ['shop-chain-mail'] },
        { id: 'leather-bow', label: 'Leather Armor + Longbow + 20 Arrows', itemIds: ['shop-leather-armor', 'shop-longbow', 'shop-arrows-20'] },
      ],
    },
    {
      id: 'weapons',
      label: 'Primary Armament',
      options: [
        { id: 'sword-shield', label: 'Longsword & Shield (+2 AC)', itemIds: ['shop-longsword', 'shop-shield'] },
        { id: 'greatsword', label: 'Greatsword (2d6) + 2 Handaxes', itemIds: ['shop-greatsword', 'shop-handaxe'] },
        { id: 'rapier-shield', label: 'Rapier & Shield (Finesse)', itemIds: ['shop-rapier', 'shop-shield'] },
      ],
    },
    {
      id: 'pack',
      label: 'Adventuring Pack',
      options: [
        { id: 'dungeoneer', label: "Dungeoneer's Pack", itemIds: ['shop-dungeoneers-pack'] },
        { id: 'explorer', label: "Explorer's Pack", itemIds: ['shop-explorers-pack'] },
      ],
    },
  ],
  Rogue: [
    {
      id: 'primary',
      label: 'Primary Blade',
      options: [
        { id: 'rapier', label: 'Rapier (1d8 finesse)', itemIds: ['shop-rapier'] },
        { id: 'shortsword', label: 'Shortsword (1d6 light finesse)', itemIds: ['shop-shortsword'] },
      ],
    },
    {
      id: 'secondary',
      label: 'Secondary Weapon',
      options: [
        { id: 'shortbow', label: 'Shortbow + 20 Arrows', itemIds: ['shop-shortbow', 'shop-arrows-20'] },
        { id: 'twin-shortsword', label: 'Off-hand Dagger + Light Crossbow', itemIds: ['shop-dagger', 'shop-light-crossbow'] },
      ],
    },
    {
      id: 'kit',
      label: 'Kit & Armor',
      options: [
        { id: 'burglar', label: "Leather Armor + Thieves' Tools + Burglar's Pack", itemIds: ['shop-leather-armor', 'shop-thieves-tools', 'shop-burglars-pack', 'shop-dagger'] },
        { id: 'explorer', label: "Studded Leather + Thieves' Tools + Explorer's Pack", itemIds: ['shop-studded-leather', 'shop-thieves-tools', 'shop-explorers-pack', 'shop-dagger'] },
      ],
    },
  ],
  Wizard: [
    {
      id: 'weapon',
      label: 'Weapon',
      options: [
        { id: 'staff', label: 'Quarterstaff', itemIds: ['shop-quarterstaff'] },
        { id: 'dagger', label: 'Dagger', itemIds: ['shop-dagger'] },
      ],
    },
    {
      id: 'focus',
      label: 'Spellcasting Focus',
      options: [
        { id: 'crystal', label: 'Arcane Focus (Crystal)', itemIds: ['shop-arcane-focus'] },
        { id: 'pouch', label: 'Component Pouch', itemIds: ['shop-component-pouch'] },
      ],
    },
    {
      id: 'pack',
      label: 'Adventuring Pack',
      options: [
        { id: 'scholar', label: "Scholar's Pack + Potion of Healing", itemIds: ['shop-scholars-pack', 'shop-potion-healing'] },
        { id: 'explorer', label: "Explorer's Pack", itemIds: ['shop-explorers-pack'] },
      ],
    },
  ],
  Cleric: [
    {
      id: 'weapon',
      label: 'Weapon',
      options: [
        { id: 'warhammer', label: 'Warhammer + Shield', itemIds: ['shop-warhammer', 'shop-shield'] },
        { id: 'mace', label: 'Mace + Shield', itemIds: ['shop-mace', 'shop-shield'] },
      ],
    },
    {
      id: 'armor',
      label: 'Armor',
      options: [
        { id: 'scale', label: 'Scale Mail (AC 14 + DEX max 2)', itemIds: ['shop-scale-mail'] },
        { id: 'chain', label: 'Chain Mail (Heavy · AC 16)', itemIds: ['shop-chain-mail'] },
        { id: 'leather', label: 'Leather Armor', itemIds: ['shop-leather-armor'] },
      ],
    },
    {
      id: 'pack',
      label: 'Holy Kit',
      options: [
        { id: 'priest', label: "Holy Symbol + Priest's Pack", itemIds: ['shop-holy-symbol', 'shop-priests-pack'] },
        { id: 'explorer', label: "Holy Symbol + Explorer's Pack", itemIds: ['shop-holy-symbol', 'shop-explorers-pack'] },
      ],
    },
  ],
  Paladin: [
    {
      id: 'weapon',
      label: 'Primary Armament',
      options: [
        { id: 'sword-shield', label: 'Longsword & Shield', itemIds: ['shop-longsword', 'shop-shield'] },
        { id: 'greatsword', label: 'Greatsword (2d6)', itemIds: ['shop-greatsword'] },
        { id: 'halberd', label: 'Halberd (1d10 Reach)', itemIds: ['shop-halberd'] },
      ],
    },
    {
      id: 'armor',
      label: 'Armor & Javelins',
      options: [
        { id: 'chain-jav', label: 'Chain Mail + 4 Javelins + Holy Symbol', itemIds: ['shop-chain-mail', 'shop-javelin', 'shop-holy-symbol'] },
        { id: 'splint', label: 'Breastplate + Holy Symbol', itemIds: ['shop-breastplate', 'shop-holy-symbol'] },
      ],
    },
    {
      id: 'pack',
      label: 'Adventuring Pack',
      options: [
        { id: 'priest', label: "Priest's Pack", itemIds: ['shop-priests-pack'] },
        { id: 'explorer', label: "Explorer's Pack", itemIds: ['shop-explorers-pack'] },
      ],
    },
  ],
  Barbarian: [
    {
      id: 'weapon',
      label: 'Primary Weapon',
      options: [
        { id: 'greataxe', label: 'Greataxe (1d12)', itemIds: ['shop-greataxe'] },
        { id: 'greatsword', label: 'Greatsword (2d6)', itemIds: ['shop-greatsword'] },
        { id: 'battleaxe', label: 'Battleaxe + Shield', itemIds: ['shop-battleaxe', 'shop-shield'] },
      ],
    },
    {
      id: 'pack',
      label: 'Sidearms & Pack',
      options: [
        { id: 'handaxe', label: "Handaxe + 4 Javelins + Explorer's Pack", itemIds: ['shop-handaxe', 'shop-javelin', 'shop-explorers-pack'] },
        { id: 'dungeoneer', label: "4 Javelins + Dungeoneer's Pack", itemIds: ['shop-javelin', 'shop-dungeoneers-pack'] },
      ],
    },
  ],
  Ranger: [
    {
      id: 'armor',
      label: 'Armor',
      options: [
        { id: 'scale', label: 'Scale Mail (AC 14 + DEX max 2)', itemIds: ['shop-scale-mail'] },
        { id: 'leather', label: 'Studded Leather (AC 12 + DEX)', itemIds: ['shop-studded-leather'] },
      ],
    },
    {
      id: 'weapons',
      label: 'Weapons',
      options: [
        { id: 'longbow-swords', label: 'Longbow + 20 Arrows + Shortsword', itemIds: ['shop-longbow', 'shop-arrows-20', 'shop-shortsword'] },
        { id: 'rapier-bow', label: 'Rapier + Shortbow + 20 Arrows', itemIds: ['shop-rapier', 'shop-shortbow', 'shop-arrows-20'] },
      ],
    },
    {
      id: 'pack',
      label: 'Pack',
      options: [
        { id: 'explorer', label: "Explorer's Pack", itemIds: ['shop-explorers-pack'] },
        { id: 'dungeoneer', label: "Dungeoneer's Pack", itemIds: ['shop-dungeoneers-pack'] },
      ],
    },
  ],
  Bard: [
    {
      id: 'weapon',
      label: 'Weapon',
      options: [
        { id: 'rapier', label: 'Rapier + Dagger', itemIds: ['shop-rapier', 'shop-dagger'] },
        { id: 'longsword', label: 'Longsword + Dagger', itemIds: ['shop-longsword', 'shop-dagger'] },
      ],
    },
    {
      id: 'pack',
      label: 'Armor & Pack',
      options: [
        { id: 'diplomat', label: "Leather Armor + Diplomat's Pack", itemIds: ['shop-leather-armor', 'shop-diplomats-pack'] },
        { id: 'entertainer', label: "Studded Leather + Entertainer's Pack", itemIds: ['shop-studded-leather', 'shop-entertainers-pack'] },
      ],
    },
  ],
  Druid: [
    {
      id: 'weapon',
      label: 'Weapon & Shield',
      options: [
        { id: 'staff-shield', label: 'Quarterstaff + Wooden Shield', itemIds: ['shop-quarterstaff', 'shop-shield'] },
        { id: 'scimitar-shield', label: 'Scimitar + Wooden Shield', itemIds: ['shop-scimitar', 'shop-shield'] },
      ],
    },
    {
      id: 'kit',
      label: 'Armor & Focus',
      options: [
        { id: 'classic', label: "Leather Armor + Druidic Focus + Explorer's Pack", itemIds: ['shop-leather-armor', 'shop-druidic-focus', 'shop-explorers-pack'] },
        { id: 'healer', label: "Leather Armor + Druidic Focus + Healer's Kit", itemIds: ['shop-leather-armor', 'shop-druidic-focus', 'shop-healers-kit', 'shop-explorers-pack'] },
      ],
    },
  ],
  Monk: [
    {
      id: 'weapon',
      label: 'Monk Weapon',
      options: [
        { id: 'shortsword', label: 'Shortsword', itemIds: ['shop-shortsword'] },
        { id: 'spear', label: 'Spear', itemIds: ['shop-spear'] },
        { id: 'quarterstaff', label: 'Quarterstaff', itemIds: ['shop-quarterstaff'] },
      ],
    },
    {
      id: 'pack',
      label: 'Pack',
      options: [
        { id: 'explorer', label: "Explorer's Pack + Potion of Healing", itemIds: ['shop-explorers-pack', 'shop-potion-healing'] },
        { id: 'dungeoneer', label: "Dungeoneer's Pack", itemIds: ['shop-dungeoneers-pack'] },
      ],
    },
  ],
  Sorcerer: [
    {
      id: 'weapon',
      label: 'Sidearm',
      options: [
        { id: 'crossbow', label: 'Light Crossbow + 20 Bolts + Dagger', itemIds: ['shop-light-crossbow', 'shop-bolts-20', 'shop-dagger'] },
        { id: 'staff', label: 'Quarterstaff + Dagger', itemIds: ['shop-quarterstaff', 'shop-dagger'] },
      ],
    },
    {
      id: 'focus',
      label: 'Focus & Pack',
      options: [
        { id: 'crystal', label: "Arcane Focus + Dungeoneer's Pack", itemIds: ['shop-arcane-focus', 'shop-dungeoneers-pack'] },
        { id: 'pouch', label: "Component Pouch + Explorer's Pack", itemIds: ['shop-component-pouch', 'shop-explorers-pack'] },
      ],
    },
  ],
  Warlock: [
    {
      id: 'weapon',
      label: 'Weapon',
      options: [
        { id: 'rapier', label: 'Rapier + Dagger (Hexblade / Pact Blade)', itemIds: ['shop-rapier', 'shop-dagger'] },
        { id: 'crossbow', label: 'Light Crossbow + 20 Bolts + Dagger', itemIds: ['shop-light-crossbow', 'shop-bolts-20', 'shop-dagger'] },
      ],
    },
    {
      id: 'kit',
      label: 'Armor & Focus',
      options: [
        { id: 'scholar', label: "Leather Armor + Arcane Focus + Scholar's Pack", itemIds: ['shop-leather-armor', 'shop-arcane-focus', 'shop-scholars-pack'] },
        { id: 'dungeoneer', label: "Studded Leather + Component Pouch + Dungeoneer's Pack", itemIds: ['shop-studded-leather', 'shop-component-pouch', 'shop-dungeoneers-pack'] },
      ],
    },
  ],
  Artificer: [
    {
      id: 'armor',
      label: 'Armor',
      options: [
        { id: 'scale', label: 'Scale Mail + Shield', itemIds: ['shop-scale-mail', 'shop-shield'] },
        { id: 'studded', label: 'Studded Leather + Shield', itemIds: ['shop-studded-leather', 'shop-shield'] },
      ],
    },
    {
      id: 'weapon',
      label: 'Armament & Tools',
      options: [
        { id: 'crossbow', label: "Light Crossbow + 20 Bolts + Thieves' Tools + Dungeoneer's Pack", itemIds: ['shop-light-crossbow', 'shop-bolts-20', 'shop-thieves-tools', 'shop-dungeoneers-pack'] },
        { id: 'hammer', label: "Warhammer + Thieves' Tools + Dungeoneer's Pack", itemIds: ['shop-warhammer', 'shop-thieves-tools', 'shop-dungeoneers-pack'] },
      ],
    },
  ],
};

export function defaultPackChoicesFor(className: string): Record<string, string> {
  const groups = STARTING_EQUIP_GROUPS[className] ?? STARTING_EQUIP_GROUPS.Fighter!;
  const out: Record<string, string> = {};
  for (const g of groups) {
    if (g.options[0]) out[g.id] = g.options[0].id;
  }
  return out;
}

export function resolvePackItemIds(className: string, choices: Record<string, string>): string[] {
  const groups = STARTING_EQUIP_GROUPS[className] ?? STARTING_EQUIP_GROUPS.Fighter!;
  const ids: string[] = [];
  for (const g of groups) {
    const opt = g.options.find((o) => o.id === choices[g.id]) ?? g.options[0];
    if (opt) ids.push(...opt.itemIds);
  }
  return ids;
}

// =============================================================================
// 6. RANDOM ROLEPLAY TABLES & ONE-CLICK HERO RANDOMIZER
// =============================================================================

export const RANDOM_NAMES = [
  'Dorian Halbrook',
  'Seraphina Voss',
  'Thorn Ironbound',
  'Tamsin Mercer',
  'Dorian Blackwood',
  'Mirella Dawnstrider',
  'Vexis Emberthorn',
  'Garrick Stonehelm',
  'Nyx Shadowmend',
  'Orin Starweaver',
  'Isolde Valen',
  'Caspian Nightbreeze',
  'Riven Crownguard',
  'Talia Brightforge',
  'Zephyr Kestrel',
];

export const RANDOM_TRAITS = [
  'I keep a pocket ledger of every favor owed to me—and every slight.',
  'I speak calmly even while arrows whistle past my ears.',
  'I sketch strange monsters and dungeon architecture in charcoal during every rest.',
  'I judge people by how they treat tavern staff and stray hounds.',
  'I always have a dry quip ready before kicking open a locked door.',
  'I polish my gear obsessively whenever I am nervous.',
];

export const RANDOM_IDEALS = [
  'Freedom. Chains belong on vault doors, never on living souls.',
  'Craft. Mastery is built one disciplined strike at a time.',
  'Curiosity. Every sealed door hides a truth worth risking my neck for.',
  'Honor. My word is heavier than plate steel.',
  'Redemption. Even a cracked blade can be reforged stronger.',
];

export const RANDOM_BONDS = [
  'I carry a broken signet ring belonging to my missing mentor and will find out what happened to them.',
  'My party is the only family that has never abandoned me.',
  'I stole an artifact from a powerful guild—and I still have not decided whether to return it.',
  'I swore an oath to protect the border town where I grew up.',
  'A strange voice in my dreams led me to my current path.',
];

export const RANDOM_FLAWS = [
  'I cannot walk past a wager or a locked chest without testing my luck.',
  'I assume I am the smartest person in the room until proven painfully wrong.',
  'I hold grudges longer than dwarves hold mountain holds.',
  'I routinely underestimate danger if the reward sounds legendary.',
  'I struggle to trust authority figures, even helpful ones.',
];

export function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/** Converts a chosen Class ChoiceOption into a Schema-v3 Feature record cleanly. */
export function choiceOptionToFeature(
  opt: ChoiceOption,
  categoryLabel: string,
  sourceKind: Feature['source']['kind'] = 'class',
  prefix = 'choice',
): Feature {
  return {
    id: `${prefix}-${opt.id}`,
    name: `${categoryLabel}: ${opt.name}`,
    source: { kind: sourceKind, label: `${categoryLabel} (${opt.book})` },
    ck: null,
    brief: opt.brief,
    detail: null,
    choice: opt.id,
    effects: opt.effects ? JSON.parse(JSON.stringify(opt.effects)) : [],
    origin: 'official',
  };
}

/** Helper to roll 4d6 drop lowest with individual die breakdown for the Guided Ability Roller. */
export interface RolledAbilityPool {
  id: string;
  dice: [number, number, number, number];
  droppedIndex: number;
  total: number;
}

export function roll4d6Pool(id: string, rng: () => number = Math.random): RolledAbilityPool {
  const dice: [number, number, number, number] = [
    1 + Math.floor(rng() * 6),
    1 + Math.floor(rng() * 6),
    1 + Math.floor(rng() * 6),
    1 + Math.floor(rng() * 6),
  ];
  let droppedIndex = 0;
  for (let i = 1; i < 4; i++) {
    if (dice[i]! < dice[droppedIndex]!) droppedIndex = i;
  }
  const total = dice.reduce((sum, v, idx) => (idx === droppedIndex ? sum : sum + v), 0);
  return { id, dice, droppedIndex, total };
}

/** Formats starting gold coins as a clean Schema-v3 Coin item. */
export function makeGoldCoinItem(gpAmount: number, id = 'coins-gp'): Item {
  return {
    id,
    name: 'Gold Pieces (gp)',
    kind: 'coin',
    qty: Math.max(0, Math.floor(gpAmount)),
    weight: 0.02,
    weightSource: 'phb',
    rarity: 'mundane',
    attunement: null,
    ck: null,
    note: 'Standard gold currency (50 coins = 1 lb).',
    source: 'PHB',
    loc: { carried: true },
    effects: [],
    coin: { denomination: 'gp', gpValue: 1 },
    origin: 'official',
  };
}
