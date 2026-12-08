/**
 * Shared state model, live calculations, validation, randomizer, and ForgeSpec serializer
 * for the Dual-Mode Character Creation Studio (Guided D&D Beyond-style Builder + Freeform Expert Builder).
 */
import {
  BACKGROUND_CATALOG,
  CLASS_CATALOG,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  suggestedAbilitiesFor,
  type BookCode,
  type ForgeClassSlice,
  type ForgeSpec,
} from '../../model/catalog/expanded5e';
import {
  RANDOM_BONDS,
  RANDOM_FLAWS,
  RANDOM_IDEALS,
  RANDOM_NAMES,
  RANDOM_TRAITS,
  SHOP_CATALOG,
  STARTING_EQUIP_GROUPS,
  classRuleFor,
  countAsiMilestones,
  defaultPackChoicesFor,
  pickRandom,
  resolvePackItemIds,
  roll4d6Pool,
  type RolledAbilityPool,
} from '../../model/catalog/builder5e';
import type { AbilityKey, DamageType, ProfRank, SkillKey } from '../../model/types';

export const ABILITIES: readonly AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const ALIGNMENTS = [
  'Lawful Good',
  'Neutral Good',
  'Chaotic Good',
  'Lawful Neutral',
  'True Neutral',
  'Chaotic Neutral',
  'Lawful Evil',
  'Neutral Evil',
  'Chaotic Evil',
] as const;

export const EXTRA_LANGUAGES = [
  'Elvish',
  'Dwarvish',
  'Draconic',
  'Sylvan',
  'Infernal',
  'Celestial',
  'Abyssal',
  'Undercommon',
  'Giant',
  'Goblin',
  'Orc',
  'Gnomish',
  'Halfling',
  'Primordial',
  'Deep Speech',
  'Thieves’ Cant',
] as const;

export type AbilityMethod = 'standard' | 'pointbuy' | 'rolled' | 'manual';
export type EquipmentMode = 'packs' | 'gold';

export interface AsiSlotPick {
  kind: 'asi' | 'feat';
  /** When kind === 'asi': e.g. { DEX: 2 } or { STR: 1, CON: 1 }. */
  bonuses: Partial<Record<AbilityKey, number>>;
  /** When kind === 'feat': feat id from FEAT_CATALOG. */
  featId: string;
}

export interface BuilderDraft {
  // Step 1: Home & Rules
  name: string;
  player: string;
  portrait: string | null;
  advancement: 'milestone' | 'xp';
  hpMethod: 'average' | 'max';
  useTashaOrigin: boolean;
  originSpread: '2-1' | '1-1-1';
  originPlus2: AbilityKey;
  originPlus1A: AbilityKey;
  originPlus1B: AbilityKey;
  originPlus1C: AbilityKey;
  enabledBooks: BookCode[];
  allowHomebrew: boolean;

  // Step 2: Species / Race
  raceId: string;
  customRace: string;
  extraLanguages: string[];
  walkSpeedOverride: string;
  darkvisionOverride: string;

  // Step 3: Class, Subclass, Multiclass & Class Choices
  classes: ForgeClassSlice[];
  skillRanks: Partial<Record<SkillKey, ProfRank>>;
  fightingStyleIds: string[];
  pactBoonId: string | null;
  invocationIds: string[];
  metamagicIds: string[];
  infusionIds: string[];
  asiPicks: AsiSlotPick[];
  customFeats: string[];

  // Step 4: Ability Scores (BASE scores before origin + ASI/Feats)
  abilityMethod: AbilityMethod;
  baseAbilities: Record<AbilityKey, number>;
  rolledPools: RolledAbilityPool[];
  /** Maps ability -> rolledPools[i].id when abilityMethod === 'rolled'. */
  rolledAssign: Partial<Record<AbilityKey, string>>;

  // Step 5: Background & Roleplay
  backgroundId: string;
  customBackground: string;
  alignment: string;
  faith: string;
  backstory: string;
  details: {
    age: string;
    height: string;
    eyes: string;
    skin: string;
    hair: string;
    bodyWeightLb: number;
  };
  roleplay: {
    personality: string;
    ideals: string;
    bonds: string;
    flaws: string;
  };

  // Step 6: Equipment & Gold
  equipmentMode: EquipmentMode;
  packChoices: Record<string, string>;
  startingGoldBudget: number;
  shopItemIds: string[];
  customWeaponOn: boolean;
  customWeaponName: string;
  customWeaponDmg: string;
  customWeaponType: DamageType;
  customWeaponStat: AbilityKey | 'finesse';

  // Step 7: Spells
  spellIds: string[];
  customSpells: { name: string; level: number; brief: string }[];
}

export const ALL_BOOKS: readonly BookCode[] = [
  'PHB',
  'XGtE',
  'TCoE',
  'MPMM',
  'SCAG',
  'ERLW',
  'FTD',
  'VRGtR',
  'EGtW',
  'SCC',
  'AAG',
  'BGG',
  'DSotDQ',
  'MOoT',
  'GGR',
  'DMG',
];

export function createInitialDraft(): BuilderDraft {
  const defaultClass = 'Fighter';
  return {
    name: '',
    player: '',
    portrait: null,
    advancement: 'milestone',
    hpMethod: 'average',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'STR',
    originPlus1A: 'CON',
    originPlus1B: 'DEX',
    originPlus1C: 'WIS',
    enabledBooks: [...ALL_BOOKS],
    allowHomebrew: true,

    raceId: 'human',
    customRace: '',
    extraLanguages: [],
    walkSpeedOverride: '',
    darkvisionOverride: '',

    classes: [{ className: defaultClass, subclass: '', level: 1 }],
    skillRanks: { athletics: 1, perception: 1 },
    fightingStyleIds: ['defense'],
    pactBoonId: null,
    invocationIds: [],
    metamagicIds: [],
    infusionIds: [],
    asiPicks: [],
    customFeats: [],

    abilityMethod: 'standard',
    baseAbilities: { STR: 15, DEX: 13, CON: 14, INT: 10, WIS: 12, CHA: 8 },
    rolledPools: Array.from({ length: 6 }, (_, i) => roll4d6Pool(`roll-${i + 1}`)),
    rolledAssign: {},

    backgroundId: 'soldier',
    customBackground: '',
    alignment: 'Neutral Good',
    faith: '',
    backstory: '',
    details: { age: '26', height: `5'11"`, eyes: 'Amber', skin: 'Warm Tan', hair: 'Dark Brown', bodyWeightLb: 175 },
    roleplay: { personality: '', ideals: '', bonds: '', flaws: '' },

    equipmentMode: 'packs',
    packChoices: defaultPackChoicesFor(defaultClass),
    startingGoldBudget: classRuleFor(defaultClass)?.startingGoldAvg ?? 125,
    shopItemIds: [],
    customWeaponOn: false,
    customWeaponName: '',
    customWeaponDmg: '1d8',
    customWeaponType: 'slashing',
    customWeaponStat: 'STR',

    spellIds: [],
    customSpells: [],
  };
}

/** Computes Origin ability bonuses from Tasha's +2/+1 or +1/+1/+1 selection. */
export function computeOriginBonuses(d: BuilderDraft): Record<AbilityKey, number> {
  const out: Record<AbilityKey, number> = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
  if (!d.useTashaOrigin) {
    if (d.raceId === 'human') {
      for (const k of ABILITIES) out[k] = 1;
      return out;
    }
    // Classic fallback +2/+1 based on chosen origin slots
    out[d.originPlus2] += 2;
    if (d.originPlus1A !== d.originPlus2) out[d.originPlus1A] += 1;
    return out;
  }
  if (d.originSpread === '2-1') {
    out[d.originPlus2] += 2;
    if (d.originPlus1A !== d.originPlus2) out[d.originPlus1A] += 1;
  } else {
    const picks = Array.from(new Set([d.originPlus1A, d.originPlus1B, d.originPlus1C]));
    for (const k of picks.slice(0, 3)) out[k] += 1;
  }
  return out;
}

/** Computes ASI / Feat ability bonuses from all picked ASI milestones. */
export function computeAsiBonuses(d: BuilderDraft): Record<AbilityKey, number> {
  const out: Record<AbilityKey, number> = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
  const slots = countAsiMilestones(d.classes);
  for (const pick of d.asiPicks.slice(0, slots)) {
    if (pick.kind === 'asi') {
      for (const [k, v] of Object.entries(pick.bonuses)) {
        out[k as AbilityKey] += v ?? 0;
      }
    } else if (pick.kind === 'feat' && pick.featId) {
      const f = FEAT_CATALOG.find((x) => x.id === pick.featId);
      for (const eff of f?.effects ?? []) {
        if (eff.type === 'ability.increase') out[eff.ability] += eff.value;
      }
      if (pick.featId === 'resilient-con') out.CON += 1;
      if (pick.featId === 'resilient-wis') out.WIS += 1;
      if (pick.featId === 'resilient-dex') out.DEX += 1;
    }
  }
  return out;
}

/** Returns final ability scores = Base + Origin + ASI/Feat (capped at 20 for standard creation). */
export function computeFinalAbilities(d: BuilderDraft): Record<AbilityKey, number> {
  const origin = computeOriginBonuses(d);
  const asi = computeAsiBonuses(d);
  const out = {} as Record<AbilityKey, number>;
  for (const k of ABILITIES) {
    const raw = (d.baseAbilities[k] ?? 10) + origin[k] + asi[k];
    out[k] = Math.max(3, Math.min(20, raw));
  }
  return out;
}

export function pointBuySpent(base: Record<AbilityKey, number>): number {
  return ABILITIES.reduce((sum, k) => sum + (POINT_BUY_COST[base[k]] ?? 0), 0);
}

export function computeGoldSpent(shopItemIds: readonly string[]): number {
  return shopItemIds.reduce((sum, id) => {
    const item = SHOP_CATALOG.find((x) => x.id === id);
    return sum + (item?.costGp ?? 0);
  }, 0);
}

/** Converts a BuilderDraft into a 100% ready-to-forge ForgeSpec! */
export function draftToForgeSpec(d: BuilderDraft): ForgeSpec {
  const finalAbilities = computeFinalAbilities(d);
  const primaryClass = d.classes[0]?.className || 'Fighter';
  const asiSlots = countAsiMilestones(d.classes);
  const featIds = d.asiPicks
    .slice(0, asiSlots)
    .filter((p) => p.kind === 'feat' && p.featId)
    .map((p) => p.featId);

  const startingGearIds =
    d.equipmentMode === 'packs'
      ? [...resolvePackItemIds(primaryClass, d.packChoices), ...d.shopItemIds]
      : [...d.shopItemIds];

  const goldSpent = computeGoldSpent(d.shopItemIds);
  const startingGoldGp =
    d.equipmentMode === 'gold' ? Math.max(0, Math.round(d.startingGoldBudget - goldSpent)) : 15;

  return {
    name: d.name.trim() || 'Adventurer',
    player: d.player.trim(),
    alignment: d.alignment,
    raceId: d.raceId === 'custom' ? undefined : d.raceId,
    customRace: d.raceId === 'custom' ? d.customRace.trim() || 'Custom Species' : undefined,
    backgroundId: d.backgroundId === 'custom' ? undefined : d.backgroundId,
    customBackground: d.backgroundId === 'custom' ? d.customBackground.trim() || 'Custom Background' : undefined,
    classes: d.classes,
    abilities: finalAbilities,
    skillRanks: d.skillRanks,
    featIds,
    customFeats: d.customFeats,
    spellIds: d.spellIds,
    customSpells: d.customSpells,
    hpMethod: d.hpMethod,
    walkSpeedOverride: d.walkSpeedOverride.trim() ? Number(d.walkSpeedOverride) : undefined,
    darkvisionOverride: d.darkvisionOverride.trim() ? Number(d.darkvisionOverride) : undefined,
    portrait: d.portrait,
    starterKit: true,
    startingGearIds,
    startingGoldGp,
    fightingStyleIds: d.fightingStyleIds,
    pactBoonId: d.pactBoonId,
    invocationIds: d.invocationIds,
    metamagicIds: d.metamagicIds,
    infusionIds: d.infusionIds,
    languages: d.extraLanguages,
    advancement: d.advancement,
    faith: d.faith,
    backstory: d.backstory,
    details: d.details,
    roleplay: d.roleplay,
    customWeapon:
      d.customWeaponOn && d.customWeaponName.trim()
        ? {
            name: d.customWeaponName.trim(),
            damage: d.customWeaponDmg.trim() || '1d8',
            damageType: d.customWeaponType,
            ability: d.customWeaponStat,
          }
        : null,
  };
}

/** One-click flavorful, rules-valid 5e Hero Randomizer! */
export function buildRandomHeroDraft(levelOverride?: number): BuilderDraft {
  const cls = pickRandom(CLASS_CATALOG);
  const rule = classRuleFor(cls.name);
  const level = levelOverride ?? pickRandom([1, 3, 5, 5, 7]);
  const subList = SUBCLASS_CATALOG[cls.name] ?? [];
  const subclass = rule && level >= rule.subclassLevel && subList.length > 0 ? pickRandom(subList).name : '';
  const race = pickRandom(RACE_CATALOG);
  const bg = pickRandom(BACKGROUND_CATALOG);

  // Build optimal standard-array base abilities for this class
  const suggested = suggestedAbilitiesFor(cls.name);
  const sortedStats = [...ABILITIES].sort((a, b) => suggested[b] - suggested[a]);
  const baseAbilities = {} as Record<AbilityKey, number>;
  sortedStats.forEach((k, i) => {
    baseAbilities[k] = STANDARD_ARRAY[i] ?? 10;
  });

  // Auto-pick class skills
  const skillRanks: Partial<Record<SkillKey, ProfRank>> = {};
  for (const sk of bg.skills) skillRanks[sk] = 1;
  const pool = (rule && rule.allowedSkills.length > 0 ? rule.allowedSkills : (['perception', 'stealth', 'athletics', 'insight', 'persuasion', 'arcana'] as SkillKey[])).filter(
    (sk) => !skillRanks[sk],
  );
  const need = rule?.skillCount ?? 2;
  for (const sk of pool.slice(0, need)) skillRanks[sk] = 1;
  if (rule?.expertiseAt?.some((lv) => level >= lv)) {
    const profKeys = Object.keys(skillRanks) as SkillKey[];
    for (const sk of profKeys.slice(0, 2)) skillRanks[sk] = 2;
  }

  // Pick starter spells if caster
  const spellIds: string[] = [];
  if (cls.spellcasting) {
    const maxSpellLv = Math.min(5, Math.ceil(level / 2));
    for (const sp of EXPANDED_SPELLS) {
      if (sp.level <= maxSpellLv && sp.classes.includes(cls.name)) {
        spellIds.push(sp.id);
        if (spellIds.length >= 6) break;
      }
    }
  }

  const asiCount = countAsiMilestones([{ className: cls.name, level }]);
  const asiPicks: AsiSlotPick[] = Array.from({ length: asiCount }, () => ({
    kind: 'asi',
    bonuses: { [sortedStats[0]!]: 2 },
    featId: '',
  }));

  const packChoices = defaultPackChoicesFor(cls.name);
  const groups = STARTING_EQUIP_GROUPS[cls.name] ?? [];
  for (const g of groups) {
    if (g.options.length > 0) packChoices[g.id] = pickRandom(g.options).id;
  }

  return {
    ...createInitialDraft(),
    name: pickRandom(RANDOM_NAMES),
    raceId: race.id,
    backgroundId: bg.id,
    alignment: pickRandom(ALIGNMENTS),
    classes: [{ className: cls.name, subclass, level }],
    originPlus2: sortedStats[0]!,
    originPlus1A: sortedStats[1]!,
    baseAbilities,
    skillRanks,
    fightingStyleIds: rule?.fightingStyleAt && level >= rule.fightingStyleAt && rule.fightingStylePool?.[0] ? [rule.fightingStylePool[0]] : [],
    pactBoonId: cls.name === 'Warlock' && level >= 3 ? 'pact-blade' : null,
    invocationIds: cls.name === 'Warlock' && level >= 2 ? ['agonizing-blast', 'eldritch-mind'] : [],
    metamagicIds: cls.name === 'Sorcerer' && level >= 3 ? ['quickened-spell', 'twinned-spell'] : [],
    infusionIds: cls.name === 'Artificer' && level >= 2 ? ['enhanced-defense', 'enhanced-weapon'] : [],
    asiPicks,
    packChoices,
    startingGoldBudget: rule?.startingGoldAvg ?? 100,
    spellIds,
    roleplay: {
      personality: pickRandom(RANDOM_TRAITS),
      ideals: pickRandom(RANDOM_IDEALS),
      bonds: pickRandom(RANDOM_BONDS),
      flaws: pickRandom(RANDOM_FLAWS),
    },
  };
}
