/**
 * Level 7 to 17 plan and what each level adds. The rows and texts come from the old sheet
 * (ROADMAP_LEVELS at legacy 1315-1327 and applyLevelPreset at 3669-3749).
 */
import raw from './legacy-catalog.json';
import type { AttackEntry, Feature, ResourcePool, RoadmapLevel } from '../types';

/** Class split by total level, as the old sheet computes it (legacy 1573-1575). */
export function classSplit(level: number): { sorcerer: number; fighter: number; rogue: number } {
  const sorcerer = 1;
  const fighter = level >= 11 ? 3 : level >= 10 ? 2 : 1;
  return { sorcerer, fighter, rogue: Math.max(1, level - sorcerer - fighter) };
}

export const ROADMAP: RoadmapLevel[] = raw.roadmap.map((r) => ({
  level: r.lv,
  classLabel: r.cls,
  classes: classSplit(r.lv),
  hp: r.hp,
  hitDice: { d8: r.hdMax.d8, d10: r.hdMax.d10, d6: r.hdMax.d6 },
  sneakDice: r.sa,
  dex: r.dex,
  expertiseUpgrade: r.exp,
  description: r.desc,
}));

export const ROADMAP_MIN_LEVEL = 7;
export const ROADMAP_MAX_LEVEL = 17;

/** The CON modifier the roadmap HP column assumes (CON 14). */
export const ROADMAP_BASE_CON_MOD = 2;

/** Skills and tools that go from proficient to Expertise at Rogue 6 (level 8). */
export const LEVEL_8_EXPERTISE = { skill: 'deception' as const, tool: 'thieves-tools' };

/** A feature that exists from `minLevel` on. Texts are the old sheet's. */
export interface LevelFeature {
  minLevel: number;
  feature: Feature;
}

export const LEVEL_FEATURES: LevelFeature[] = [
  {
    minLevel: 9,
    feature: {
      id: 'evasion',
      name: 'Evasion',
      source: { kind: 'class', label: 'Rogue 7', level: 9 },
      ck: 'evasion',
      brief: '0 damage on passed DEX save, half damage on failed DEX save!',
      detail:
        '<strong>Evasion (PHB p. 96):</strong> Applies to all DEX-save-for-half effects (Fireball, Breath Weapons, traps).',
      effects: [{ type: 'special', key: 'evasion' }],
      legacy: { from: 'features:f-evasion' },
    },
  },
  {
    minLevel: 10,
    feature: {
      id: 'action-surge',
      name: 'Action Surge',
      source: { kind: 'class', label: 'Fighter 2', level: 10 },
      ck: 'action-surge',
      brief: '1 extra Action/SR — Action 1 Attack + Surge Ready Attack = 2× Sneak Attack!',
      detail:
        '<strong>PHB p. 193 Conc Rule:</strong> Ready a plain +1 Rapier attack while concentrating on Bless/Greater Invis!',
      effects: [
        { type: 'resource', pool: 'action-surge' },
        { type: 'special', key: 'action-surge' },
      ],
      legacy: { from: 'features:f-surge', rowName: 'Action Surge (1/SR)' },
    },
  },
  {
    minLevel: 11,
    feature: {
      id: 'battle-master',
      name: 'Battle Master',
      source: { kind: 'subclass', label: 'Fighter 3', level: 11 },
      ck: 'battle-master',
      brief: '4d8 Superiority Dice/SR for off-turn Sneak Attacks on misses/approaches.',
      detail: 'Recharges on every Short or Long Rest.',
      effects: [
        { type: 'resource', pool: 'superiority-dice' },
        { type: 'special', key: 'battle-master' },
      ],
      legacy: { from: 'features:f-bm', rowName: 'Battle Master (4d8/SR)' },
    },
  },
  {
    minLevel: 11,
    feature: {
      id: 'student-of-war',
      name: 'Student of War',
      source: { kind: 'subclass', label: 'Battle Master 3', level: 11 },
      ck: 'student-of-war',
      brief: 'Permanent proficiency with one artisan’s tool (e.g., Alchemist’s Supplies or Tinker’s Tools).',
      detail: '<strong>PHB p. 73:</strong> Frees up one daily Shadar-kai Trance tool slot.',
      effects: [{ type: 'special', key: 'student-of-war' }],
      legacy: { from: 'features:f-student' },
    },
  },
  {
    minLevel: 13,
    feature: {
      id: 'panache',
      name: 'Panache',
      source: { kind: 'subclass', label: 'Swashbuckler 9', level: 13 },
      ck: 'panache',
      brief: 'At-will Persuasion vs. Insight: duel-taunt hostiles OR non-magically charm NPCs 1 min.',
      detail: 'Zero spell slots, non-magical, infinite uses.',
      effects: [{ type: 'special', key: 'panache' }],
      legacy: { from: 'features:f-panache', rowName: 'Panache (At-Will)' },
    },
  },
  {
    minLevel: 14,
    feature: {
      id: 'alert',
      name: 'Alert',
      source: { kind: 'feat', label: 'Rogue 10 ASI', level: 14 },
      ck: 'alert-feat',
      brief: '+5 Initiative, immune to Surprised, unseen foes lose Advantage!',
      detail: null,
      effects: [
        { type: 'initiative.bonus', value: 5 },
        { type: 'special', key: 'alert' },
      ],
      legacy: { from: 'feats:ft-alert', rowName: 'Alert (+5 Init)' },
    },
  },
  {
    minLevel: 15,
    feature: {
      id: 'reliable-talent',
      name: 'Reliable Talent',
      source: { kind: 'class', label: 'Rogue 11', level: 15 },
      ck: 'reliable-talent',
      brief: 'Any d20 roll of 1–9 on proficient skills/tools automatically becomes 10!',
      detail:
        "Auto-enforced by the sheet dice roller on all proficient skills, Thieves' Tools, &amp; Trance Tools!",
      effects: [{ type: 'special', key: 'reliable-talent' }],
      legacy: { from: 'features:f-rt', rowName: 'Reliable Talent (Min 10)' },
    },
  },
  {
    minLevel: 16,
    feature: {
      id: 'tough',
      name: 'Tough',
      source: { kind: 'feat', label: 'Rogue 12 ASI', level: 16 },
      ck: 'tough-feat',
      brief: '+2 Max HP per level',
      detail: null,
      effects: [{ type: 'special', key: 'tough' }],
      legacy: { from: 'feats:ft-tough' },
    },
  },
  {
    minLevel: 17,
    feature: {
      id: 'elegant-maneuver',
      name: 'Elegant Maneuver',
      source: { kind: 'subclass', label: 'Swashbuckler 13', level: 17 },
      ck: 'elegant-maneuver',
      brief: 'Bonus Action: gain 2d20↑ Advantage on your next Acrobatics or Athletics check this turn!',
      detail: '<strong>XGtE p. 47:</strong> At-will grapple escape &amp; stunt mastery.',
      effects: [{ type: 'special', key: 'elegant-maneuver' }],
      legacy: { from: 'features:f-elegant' },
    },
  },
];

/** Resource pools that exist from a level on. */
export const LEVEL_RESOURCES: { minLevel: number; pool: ResourcePool }[] = [
  {
    minLevel: 10,
    pool: {
      id: 'action-surge',
      name: 'Action Surge',
      owner: { kind: 'feature', id: 'action-surge' },
      max: 1,
      cur: 1,
      recharge: 'short',
      legacyRest: 'short',
      legacyKey: 'surge',
      ck: 'action-surge',
    },
  },
  {
    minLevel: 11,
    pool: {
      id: 'superiority-dice',
      name: 'Superiority Dice',
      owner: { kind: 'feature', id: 'battle-master' },
      max: 4,
      cur: 4,
      recharge: 'short',
      legacyRest: 'short',
      legacyKey: 'bm',
      ck: 'battle-master',
      die: 8,
    },
  },
];

/** The Riposte / Brace reaction attack, added at level 11 after the War Caster attack. */
export const LEVEL_11_ATTACK: AttackEntry = {
  id: 'atk-bm',
  name: 'Riposte / Brace (BM +1d8)',
  kind: 'melee',
  weapon: 'rapier-plus-1',
  spell: null,
  cost: 'reaction',
  builtin: 'riposte-brace',
  sneak: true,
  elven: true,
  ck: 'battle-master',
  note: '',
  custom: null,
  legacy: { from: 'attacks:atk-bm' },
};

/** Index in the attack list where the old sheet inserts the Riposte row (legacy 3708). */
export const LEVEL_11_ATTACK_INDEX = 3;
