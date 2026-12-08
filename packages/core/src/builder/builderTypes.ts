/**
 * Shared state model, canonical 2014–2023 5e rules calculations, stale-choice pruning,
 * skill provenance engine, honest build validation, Quick-Build auto-optimizer,
 * Hero Edit/Respec reverse-hydration, localStorage draft autosave, and ForgeSpec serializer
 * for the Unified Dual-Mode Character Creation Studio.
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
  type ForgeFeatChoice,
  type ForgeSpec,
  type IconicPreset,
} from '../character/model/catalog/expanded5e';
import {
  ARTIFICER_INFUSIONS,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  RANDOM_BONDS,
  RANDOM_FLAWS,
  RANDOM_IDEALS,
  RANDOM_NAMES,
  RANDOM_TRAITS,
  SHOP_CATALOG,
  STARTING_EQUIP_GROUPS,
  checkMulticlassPrereqs,
  classRuleFor,
  countAsiMilestones,
  defaultPackChoicesFor,
  pickRandom,
  resolvePackItemIds,
  roll4d6Pool,
  type RolledAbilityPool,
} from '../character/model/catalog/builder5e';
import {
  maxLearnableSpellLevelFor,
  spellListClassesFor,
  warlockArcanumLevels,
} from '../character/model/catalog/classRoadmap5e';
import { SRD_SKILLS } from '../character/model/catalog/srd5e';
import { resolveCharacterClasses } from '../character/engine/levelUp';
import type { AbilityKey, Character, DamageType, ProfRank, SkillKey } from '../character/model/types';
import type { StorageLike } from '../character/store/persistence';

export type PortraitResolver = (className: string) => string | null;

let portraitResolver: PortraitResolver = () => null;

/** Registers a UI/graphics class-portrait resolver (e.g. `@chadwick/graphics` `defaultPortraitForClass`). */
export function setBuilderPortraitResolver(resolver: PortraitResolver | null): void {
  portraitResolver = resolver ?? (() => null);
}

/** Resolves a default portrait for `className` via the active resolver (or `null` in headless core). */
export function resolveDefaultPortraitForClass(className: string): string | null {
  return portraitResolver(className);
}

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
  'SatO',
  'MOoT',
  'GGR',
  'AI',
  'DMG',
];

export type AbilityMethod = 'standard' | 'pointbuy' | 'rolled' | 'manual';
export type EquipmentMode = 'packs' | 'gold';

export interface AsiSlotPick {
  kind: 'asi' | 'feat';
  /** When kind === 'asi': e.g. { DEX: 2 } or { STR: 1, CON: 1 }. */
  bonuses: Partial<Record<AbilityKey, number>>;
  /** When kind === 'feat': feat id from FEAT_CATALOG. */
  featId: string;
  /** Chosen +1 ability for half-feats (Fey Touched, Elven Accuracy, Skill Expert, Telekinetic, Crusher, etc.). */
  halfFeatAbility?: AbilityKey;
  /** Chosen sub-option (spellId, fightingStyleId, invocationId, metamagicId, or expertise skillKey). */
  subChoiceId?: string;
}

export interface BuilderDraft {
  /** Non-null when editing / respec'ing an existing Hero Vault roster slot in-place. */
  editingHeroId: string | null;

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
  /** Chosen variable stats for classic PHB races when Tasha's is OFF (Half-Elf +1/+1, Variant Human +1/+1, Custom Lineage +2, Warforged +1). */
  classicOriginPicks: AbilityKey[];
  enabledBooks: BookCode[];
  allowHomebrew: boolean;

  // Step 2: Class, Subclass, Multiclass & Scoped Class Choices
  classes: ForgeClassSlice[];
  fightingStyleIds: string[];
  pactBoonId: string | null;
  invocationIds: string[];
  metamagicIds: string[];
  infusionIds: string[];

  // Step 3: Species / Race
  raceId: string;
  customRace: string;
  extraLanguages: string[];
  walkSpeedOverride: string;
  darkvisionOverride: string;

  // Step 4: Story, Background & Unified Skills / Expertise
  backgroundId: string;
  customBackground: string;
  classSkills: SkillKey[];
  bonusSkills: SkillKey[];
  expertiseSkills: SkillKey[];
  extraTools: string[];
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

  // Step 5: Abilities, Origin ASIs & Feats
  abilityMethod: AbilityMethod;
  baseAbilities: Record<AbilityKey, number>;
  rolledPools: RolledAbilityPool[];
  rolledAssign: Partial<Record<AbilityKey, string>>;
  asiPicks: AsiSlotPick[];
  /** Level 1 Bonus Feats (Variant Human / Custom Lineage / Origin-Feat BG) + Freeform Expert extra feats — NEVER truncated! */
  bonusFeatPicks: AsiSlotPick[];
  customFeats: string[];

  // Step 6: Equipment & Gold
  equipmentMode: EquipmentMode;
  packChoices: Record<string, string>;
  startingGoldBudget: number;
  rolledGoldBreakdown: { dice: number[]; total: number; formula: string } | null;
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

export interface ClassChoiceQuotas {
  fightingStylePool: string[];
  fightingStyleCap: number;
  hasPactBoon: boolean;
  warlockLevel: number;
  invocationCap: number;
  sorcererLevel: number;
  metamagicCap: number;
  artificerLevel: number;
  infusionCap: number;
}

export type SkillSourceTag = 'race' | 'background' | 'class' | 'bonus' | 'overlap' | 'none';

export interface SkillProvenanceState {
  raceLocked: SkillKey[];
  bgLocked: SkillKey[];
  lockedAll: Set<SkillKey>;
  overlapCount: number;
  classPool: SkillKey[];
  classQuota: number;
  bonusQuota: number;
  expertiseQuota: number;
  classPicked: SkillKey[];
  bonusPicked: SkillKey[];
  expertisePicked: SkillKey[];
  finalRanks: Record<SkillKey, ProfRank>;
  sourceOf: Record<SkillKey, SkillSourceTag>;
}

export interface SpellcastingSummary {
  isCaster: boolean;
  maxSpellLevel: number;
  allowedListClasses: string[];
  maxByList: Record<string, number>;
  arcanumLevels: number[];
  cantripTarget: number;
  preparedLabel: string;
  preparedTarget: number;
}

export interface BuildIssue {
  /** Guided step index 0..7 to jump straight to the issue. */
  step: number;
  severity: 'missing' | 'warning';
  label: string;
}

export const DRAFT_STORAGE_KEY = 'sheet:builder:draft:v2';

export function createInitialDraft(resolvePortrait: PortraitResolver = resolveDefaultPortraitForClass): BuilderDraft {
  const defaultClass = 'Fighter';
  return {
    editingHeroId: null,

    name: '',
    player: '',
    portrait: resolvePortrait(defaultClass),
    advancement: 'milestone',
    hpMethod: 'average',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'STR',
    originPlus1A: 'CON',
    originPlus1B: 'DEX',
    originPlus1C: 'WIS',
    classicOriginPicks: ['STR', 'CON'],
    enabledBooks: [...ALL_BOOKS],
    allowHomebrew: true,

    classes: [{ className: defaultClass, subclass: '', level: 1 }],
    fightingStyleIds: ['defense'],
    pactBoonId: null,
    invocationIds: [],
    metamagicIds: [],
    infusionIds: [],

    raceId: 'human',
    customRace: '',
    extraLanguages: [],
    walkSpeedOverride: '',
    darkvisionOverride: '',

    backgroundId: 'soldier',
    customBackground: '',
    classSkills: ['perception', 'survival'],
    bonusSkills: [],
    expertiseSkills: [],
    extraTools: [],
    alignment: 'Neutral Good',
    faith: '',
    backstory: '',
    details: { age: '26', height: `5'11"`, eyes: 'Amber', skin: 'Warm Tan', hair: 'Dark Brown', bodyWeightLb: 175 },
    roleplay: { personality: '', ideals: '', bonds: '', flaws: '' },

    abilityMethod: 'standard',
    baseAbilities: { STR: 15, DEX: 13, CON: 14, INT: 10, WIS: 12, CHA: 8 },
    rolledPools: Array.from({ length: 6 }, (_, i) => roll4d6Pool(`roll-${i + 1}`)),
    rolledAssign: {},
    asiPicks: [],
    bonusFeatPicks: [],
    customFeats: [],

    equipmentMode: 'packs',
    packChoices: defaultPackChoicesFor(defaultClass),
    startingGoldBudget: classRuleFor(defaultClass)?.startingGoldAvg ?? 125,
    rolledGoldBreakdown: null,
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

/** True when flexible Tasha's/MPMM +2/+1 or +1/+1/+1 Origin bonuses govern this species. */
export function isFlexibleOriginActive(d: BuilderDraft): boolean {
  if (d.useTashaOrigin || d.raceId === 'custom') return true;
  const race = RACE_CATALOG.find((r) => r.id === d.raceId);
  return Boolean(race?.flexibleByDefault);
}

/**
 * Honest 2014–2023 Origin Ability Score Increase calculator.
 * - Tasha's ON (or post-TCoE/MPMM species whose printed rule is flexible): +2/+1 or +1/+1/+1.
 * - Tasha's OFF on classic PHB/SCAG/ERLW/GGR/MOoT species: exact printed `race.classicAsi`!
 */
export function computeOriginBonuses(d: BuilderDraft): Record<AbilityKey, number> {
  const out: Record<AbilityKey, number> = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
  const race = RACE_CATALOG.find((r) => r.id === d.raceId);

  if (!isFlexibleOriginActive(d) && race?.classicAsi) {
    const ca = race.classicAsi;
    if (ca.all) {
      for (const k of ABILITIES) out[k] += ca.all;
    }
    if (ca.fixed) {
      for (const [k, v] of Object.entries(ca.fixed)) {
        out[k as AbilityKey] += v ?? 0;
      }
    }
    if (ca.choose) {
      const excluded = new Set<AbilityKey>(ca.choose.exclude ?? []);
      const valid = Array.from(new Set(d.classicOriginPicks.filter((k) => !excluded.has(k))));
      for (const k of valid.slice(0, ca.choose.count)) {
        out[k] += ca.choose.amount;
      }
    }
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

/** Counts Level 1 Bonus Feats granted by Variant Human, Custom Lineage, or Strixhaven/Dragonlance/Bigby's/Planescape backgrounds. */
export function countLevel1BonusFeats(d: BuilderDraft): number {
  let count = 0;
  const race = RACE_CATALOG.find((r) => r.id === d.raceId);
  if (race?.grantsBonusFeat) count += 1;
  const bg = BACKGROUND_CATALOG.find((b) => b.id === d.backgroundId);
  if (bg?.grantsOriginFeat) count += 1;
  return count;
}

/** Returns ALL active feat picks across both Class ASI milestones AND Level-1/Freeform bonus feats (never truncates bonus feats!). */
export function getAllActiveFeatPicks(d: BuilderDraft): AsiSlotPick[] {
  const slots = countAsiMilestones(d.classes);
  const fromAsi = d.asiPicks.slice(0, slots).filter((p) => p.kind === 'feat' && p.featId);
  const fromBonus = d.bonusFeatPicks.filter((p) => p.kind === 'feat' && p.featId);
  return [...fromBonus, ...fromAsi];
}

/** Computes ASI & Half-Feat ability bonuses across ALL active class ASI slots AND Level-1/Freeform bonus feats! */
export function computeAsiBonuses(d: BuilderDraft): Record<AbilityKey, number> {
  const out: Record<AbilityKey, number> = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
  const slots = countAsiMilestones(d.classes);
  const applyFeat = (pick: AsiSlotPick) => {
    const f = FEAT_CATALOG.find((x) => x.id === pick.featId);
    if (!f) return;
    const appliedFromEffect = new Set<AbilityKey>();
    for (const eff of f.effects ?? []) {
      if (eff.type === 'ability.increase') {
        out[eff.ability] += eff.value;
        appliedFromEffect.add(eff.ability);
      }
    }
    if (f.asiChoices && f.asiChoices.length > 0) {
      const chosen =
        pick.halfFeatAbility && f.asiChoices.includes(pick.halfFeatAbility)
          ? pick.halfFeatAbility
          : f.asiChoices.length === 1
            ? f.asiChoices[0]
            : undefined;
      if (chosen && !appliedFromEffect.has(chosen)) {
        out[chosen] += 1;
      }
    }
  };

  for (const pick of d.asiPicks.slice(0, slots)) {
    if (pick.kind === 'asi') {
      for (const [k, v] of Object.entries(pick.bonuses)) {
        out[k as AbilityKey] += v ?? 0;
      }
    } else if (pick.kind === 'feat' && pick.featId) {
      applyFeat(pick);
    }
  }
  for (const pick of d.bonusFeatPicks) {
    if (pick.kind === 'feat' && pick.featId) applyFeat(pick);
  }
  return out;
}

/** Final ability scores = Base + Origin + ASI/Half-Feats (+ Primal Champion +4 STR/CON at Barbarian 20). */
export function computeFinalAbilities(d: BuilderDraft): Record<AbilityKey, number> {
  const origin = computeOriginBonuses(d);
  const asi = computeAsiBonuses(d);
  const hasPrimalChamp = d.classes.some((c) => c.className.toLowerCase() === 'barbarian' && c.level >= 20);
  const out = {} as Record<AbilityKey, number>;
  for (const k of ABILITIES) {
    const raw = (d.baseAbilities[k] ?? 10) + origin[k] + asi[k];
    const primal = hasPrimalChamp && (k === 'STR' || k === 'CON') ? 4 : 0;
    const cap = hasPrimalChamp && (k === 'STR' || k === 'CON') ? 24 : 20;
    out[k] = Math.max(3, Math.min(cap, raw + primal));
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

/** Exact PHB + TCoE scoped Class Choice Quotas across all multiclass slices. */
export function getClassChoiceQuotas(classes: readonly ForgeClassSlice[]): ClassChoiceQuotas {
  const stylePool = new Set<string>();
  let fightingStyleCap = 0;
  let hasPactBoon = false;
  let warlockLevel = 0;
  let invocationCap = 0;
  let sorcererLevel = 0;
  let metamagicCap = 0;
  let artificerLevel = 0;
  let infusionCap = 0;

  for (const c of classes) {
    if (c.level <= 0) continue;
    const rule = classRuleFor(c.className);
    if (!rule) continue;
    if (rule.fightingStyleAt && c.level >= rule.fightingStyleAt) {
      fightingStyleCap += rule.fightingStyleCount ? rule.fightingStyleCount(c.level, c.subclass) : 1;
      for (const s of rule.fightingStylePool ?? []) stylePool.add(s);
    }
    if (rule.id === 'warlock') {
      warlockLevel += c.level;
      if (rule.pactBoonAt && c.level >= rule.pactBoonAt) hasPactBoon = true;
      if (rule.invocationCount) invocationCap += rule.invocationCount(c.level);
    }
    if (rule.id === 'sorcerer') {
      sorcererLevel += c.level;
      if (rule.metamagicCount) metamagicCap += rule.metamagicCount(c.level);
    }
    if (rule.id === 'artificer') {
      artificerLevel += c.level;
      if (rule.infusionCount) infusionCap += rule.infusionCount(c.level);
    }
  }

  return {
    fightingStylePool: [...stylePool],
    fightingStyleCap,
    hasPactBoon,
    warlockLevel,
    invocationCap,
    sorcererLevel,
    metamagicCap,
    artificerLevel,
    infusionCap,
  };
}

/** Per-class PHB p.164 spellcasting eligibility summary across all classes + Eldritch Knight / Arcane Trickster / Mystic Arcanum. */
export function getSpellcastingSummary(classes: readonly ForgeClassSlice[], abilities: Record<AbilityKey, number>): SpellcastingSummary {
  const maxByList: Record<string, number> = {};
  let maxSpellLevel = 0;
  let cantripTarget = 0;
  let preparedTarget = 0;
  let preparedLabel = 'Spells';
  const arcanumSet = new Set<number>();

  for (const c of classes) {
    if (c.level <= 0) continue;
    const rule = classRuleFor(c.className);
    const lists = spellListClassesFor(c.className, c.subclass);
    const lvCap = maxLearnableSpellLevelFor(c.className, c.level, c.subclass);
    if (lists.length > 0 && (lvCap > 0 || (rule?.cantripCount?.(c.level, c.subclass) ?? 0) > 0)) {
      for (const l of lists) {
        maxByList[l] = Math.max(maxByList[l] ?? -1, lvCap);
      }
      maxSpellLevel = Math.max(maxSpellLevel, lvCap);
    }
    if (c.className.toLowerCase() === 'warlock') {
      for (const lv of warlockArcanumLevels(c.level)) arcanumSet.add(lv);
    }
    if (rule?.cantripCount) {
      cantripTarget += rule.cantripCount(c.level, c.subclass);
    }
    if (rule?.spellsPreparedGuide) {
      const cat = CLASS_CATALOG.find((x) => x.id === rule.id);
      const stat: AbilityKey =
        cat?.spellcasting ??
        (/eldritch knight|arcane trickster/i.test(c.subclass ?? '') ? 'INT' : 'CHA');
      const mod = Math.floor(((abilities[stat] ?? 10) - 10) / 2);
      const g = rule.spellsPreparedGuide(c.level, mod, c.subclass);
      if (g.count > 0) {
        preparedLabel = g.label;
        preparedTarget += g.count;
      }
    }
  }

  const allowedListClasses = Object.keys(maxByList);
  const isCaster = allowedListClasses.length > 0 || cantripTarget > 0;
  return {
    isCaster,
    maxSpellLevel,
    allowedListClasses,
    maxByList,
    arcanumLevels: [...arcanumSet].sort((a, b) => a - b),
    cantripTarget,
    preparedLabel,
    preparedTarget,
  };
}

/** Unified PHB p.125 + TCoE Skill & Expertise Provenance Engine. */
export function computeSkillState(d: BuilderDraft): SkillProvenanceState {
  const race = RACE_CATALOG.find((r) => r.id === d.raceId);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === d.backgroundId);

  const raceLocked = [...(race?.grantsSkills ?? [])];
  const bgLocked = [...(bg?.skills ?? [])];
  const raceSet = new Set<SkillKey>(raceLocked);
  const overlapCount = bgLocked.filter((sk) => raceSet.has(sk)).length;
  const lockedAll = new Set<SkillKey>([...raceLocked, ...bgLocked]);

  // Class skill quota & pool (Primary class gives full starting skills; multiclassing adds PHB p.164 subset)
  const primary = d.classes[0];
  const primaryRule = primary ? classRuleFor(primary.className) : undefined;
  let classQuota = primaryRule?.skillCount ?? 2;
  const poolSet = new Set<SkillKey>(
    primaryRule && primaryRule.allowedSkills.length > 0
      ? primaryRule.allowedSkills
      : SRD_SKILLS.map((s) => s.key),
  );
  for (const extra of d.classes.slice(1)) {
    const r = classRuleFor(extra.className);
    if (!r || r.multiclassSkillCount <= 0) continue;
    classQuota += r.multiclassSkillCount;
    if (r.allowedSkills.length === 0) {
      SRD_SKILLS.forEach((s) => poolSet.add(s.key));
    } else {
      r.allowedSkills.forEach((sk) => poolSet.add(sk));
    }
  }
  const classPool = [...poolSet];

  // Bonus skill quota: Racial free skills (Half-Elf/V.Human/Kenku) + PHB p.125 BG/Race overlap swaps + Feats + TCoE Barbarian Primal Knowledge
  let bonusQuota = (race?.bonusSkillCount ?? 0) + overlapCount;
  let expertiseQuota = 0;
  for (const c of d.classes) {
    const r = classRuleFor(c.className);
    if (r?.expertiseCount) expertiseQuota += r.expertiseCount(c.level);
    if (r?.id === 'barbarian') {
      if (c.level >= 3) bonusQuota += 1;
      if (c.level >= 10) bonusQuota += 1;
    }
  }
  for (const fp of getAllActiveFeatPicks(d)) {
    if (fp.featId === 'skilled') bonusQuota += 3;
    if (fp.featId === 'skill-expert' || fp.featId === 'prodigy') {
      bonusQuota += 1;
      expertiseQuota += 1;
    }
  }

  const classPicked = Array.from(new Set(d.classSkills.filter((sk) => !lockedAll.has(sk) && poolSet.has(sk)))).slice(
    0,
    classQuota,
  );
  const classPickedSet = new Set<SkillKey>(classPicked);
  const bonusPicked = Array.from(
    new Set(d.bonusSkills.filter((sk) => !lockedAll.has(sk) && !classPickedSet.has(sk))),
  ).slice(0, bonusQuota);

  const proficientSet = new Set<SkillKey>([...lockedAll, ...classPicked, ...bonusPicked]);
  const expertisePicked = Array.from(new Set(d.expertiseSkills.filter((sk) => proficientSet.has(sk)))).slice(
    0,
    expertiseQuota,
  );
  const expSet = new Set<SkillKey>(expertisePicked);

  const finalRanks = {} as Record<SkillKey, ProfRank>;
  const sourceOf = {} as Record<SkillKey, SkillSourceTag>;
  for (const s of SRD_SKILLS) {
    const k = s.key;
    if (raceSet.has(k)) sourceOf[k] = 'race';
    else if (bgLocked.includes(k)) sourceOf[k] = 'background';
    else if (classPickedSet.has(k)) sourceOf[k] = 'class';
    else if (bonusPicked.includes(k)) sourceOf[k] = overlapCount > 0 ? 'overlap' : 'bonus';
    else sourceOf[k] = 'none';

    finalRanks[k] = expSet.has(k) ? 2 : proficientSet.has(k) ? 1 : 0;
  }

  return {
    raceLocked,
    bgLocked,
    lockedAll,
    overlapCount,
    classPool,
    classQuota,
    bonusQuota,
    expertiseQuota,
    classPicked,
    bonusPicked,
    expertisePicked,
    finalRanks,
    sourceOf,
  };
}

/**
 * P0 Sanitizer: strips stale / illegal Fighting Styles, Pact Boon, Invocations, Metamagic,
 * Infusions, class skills, expertise, and spells whenever classes, subclasses, levels, or Pact Boon change.
 */
export function pruneDraftForClasses(d: BuilderDraft): BuilderDraft {
  const q = getClassChoiceQuotas(d.classes);
  const stylePoolSet = new Set(q.fightingStylePool);
  const fightingStyleIds = d.fightingStyleIds.filter((id) => stylePoolSet.has(id)).slice(0, q.fightingStyleCap);
  const pactBoonId = q.hasPactBoon ? d.pactBoonId : null;
  const invocationIds = d.invocationIds
    .filter((id) => {
      const inv = ELDRITCH_INVOCATIONS.find((x) => x.id === id);
      if (!inv) return false;
      if (inv.minLevel && q.warlockLevel < inv.minLevel) return false;
      if (inv.reqPact && inv.reqPact !== pactBoonId) return false;
      return true;
    })
    .slice(0, q.invocationCap);
  const metamagicIds = d.metamagicIds.slice(0, q.metamagicCap);
  const infusionIds = d.infusionIds
    .filter((id) => {
      const inf = ARTIFICER_INFUSIONS.find((x) => x.id === id);
      if (!inf) return false;
      if (inf.minLevel && q.artificerLevel < inf.minLevel) return false;
      return true;
    })
    .slice(0, q.infusionCap);

  const prelim: BuilderDraft = {
    ...d,
    fightingStyleIds,
    pactBoonId,
    invocationIds,
    metamagicIds,
    infusionIds,
  };
  const sk = computeSkillState(prelim);
  const cast = getSpellcastingSummary(prelim.classes, computeFinalAbilities(prelim));
  const spellIds = prelim.spellIds.filter((spId) => {
    const sp = EXPANDED_SPELLS.find((x) => x.id === spId);
    if (!sp) return false;
    if (!cast.isCaster) return false;
    return sp.classes.some((cName) => {
      const cap = cast.maxByList[cName];
      return cap !== undefined && sp.level <= cap;
    });
  });

  // Sync pack choices when primary class changed and none of its group ids are present
  const primaryName = prelim.classes[0]?.className || 'Fighter';
  const groups = STARTING_EQUIP_GROUPS[primaryName] ?? [];
  let packChoices = prelim.packChoices;
  if (groups.length > 0 && !groups.some((g) => packChoices[g.id])) {
    packChoices = defaultPackChoicesFor(primaryName);
  }

  return {
    ...prelim,
    classSkills: sk.classPicked,
    bonusSkills: sk.bonusPicked,
    expertiseSkills: sk.expertisePicked,
    spellIds,
    packChoices,
  };
}

/** Real, honest 5e build validation checklist with clickable step jump indices (0..7). */
export function validateBuilderDraft(d: BuilderDraft): BuildIssue[] {
  const issues: BuildIssue[] = [];
  const finalAbilities = computeFinalAbilities(d);
  const q = getClassChoiceQuotas(d.classes);
  const sk = computeSkillState(d);
  const cast = getSpellcastingSummary(d.classes, finalAbilities);
  const race = RACE_CATALOG.find((r) => r.id === d.raceId);

  // Step 0 (Rules & Identity)
  if (!d.name.trim()) {
    issues.push({ step: 0, severity: 'missing', label: 'Enter a character name' });
  }

  // Step 1 (Class, Subclass & Scoped Choices)
  for (const c of d.classes) {
    const rule = classRuleFor(c.className);
    if (rule && c.level >= rule.subclassLevel && !c.subclass?.trim()) {
      issues.push({
        step: 1,
        severity: 'missing',
        label: `Choose ${c.className} ${rule.subclassTitle} (unlocks Lv ${rule.subclassLevel})`,
      });
    }
  }
  if (q.fightingStyleCap > d.fightingStyleIds.length) {
    issues.push({
      step: 1,
      severity: 'missing',
      label: `Pick ${q.fightingStyleCap - d.fightingStyleIds.length} Fighting Style`,
    });
  }
  if (q.hasPactBoon && !d.pactBoonId) {
    issues.push({ step: 1, severity: 'missing', label: 'Pick a Warlock Pact Boon' });
  }
  if (q.invocationCap > d.invocationIds.length) {
    issues.push({
      step: 1,
      severity: 'missing',
      label: `Pick ${q.invocationCap - d.invocationIds.length} Eldritch Invocation(s)`,
    });
  }
  if (q.metamagicCap > d.metamagicIds.length) {
    issues.push({
      step: 1,
      severity: 'missing',
      label: `Pick ${q.metamagicCap - d.metamagicIds.length} Metamagic option(s)`,
    });
  }
  if (q.infusionCap > d.infusionIds.length) {
    issues.push({
      step: 1,
      severity: 'missing',
      label: `Pick ${q.infusionCap - d.infusionIds.length} Artificer Infusion(s)`,
    });
  }

  // Step 3 (Story & Skills)
  if (sk.classPicked.length < sk.classQuota) {
    issues.push({
      step: 3,
      severity: 'missing',
      label: `Pick ${sk.classQuota - sk.classPicked.length} more class skill(s)`,
    });
  }
  if (sk.bonusPicked.length < sk.bonusQuota) {
    issues.push({
      step: 3,
      severity: 'missing',
      label: `Pick ${sk.bonusQuota - sk.bonusPicked.length} bonus/overlap skill(s)`,
    });
  }
  if (sk.expertisePicked.length < sk.expertiseQuota) {
    issues.push({
      step: 3,
      severity: 'missing',
      label: `Pick ${sk.expertiseQuota - sk.expertisePicked.length} Expertise skill(s)`,
    });
  }

  // Step 4 (Abilities, Origin & Feats)
  if (d.abilityMethod === 'pointbuy') {
    const spent = pointBuySpent(d.baseAbilities);
    if (spent < 27) {
      issues.push({ step: 4, severity: 'warning', label: `${27 - spent} Point Buy points unspent` });
    } else if (spent > 27) {
      issues.push({ step: 4, severity: 'missing', label: `Point Buy exceeds 27 pts by ${spent - 27}` });
    }
  }
  if (d.abilityMethod === 'rolled') {
    const assigned = Object.values(d.rolledAssign).filter(Boolean).length;
    if (assigned < 6) {
      issues.push({ step: 4, severity: 'missing', label: `Assign ${6 - assigned} rolled 4d6 score(s)` });
    }
  }
  if (!isFlexibleOriginActive(d) && race?.classicAsi?.choose) {
    const excluded = new Set<AbilityKey>(race.classicAsi.choose.exclude ?? []);
    const valid = Array.from(new Set(d.classicOriginPicks.filter((k) => !excluded.has(k))));
    if (valid.length < race.classicAsi.choose.count) {
      issues.push({
        step: 4,
        severity: 'missing',
        label: `Pick ${race.classicAsi.choose.count - valid.length} classic ${race.name} ability increase(s)`,
      });
    }
  }
  const lv1BonusCount = countLevel1BonusFeats(d);
  const pickedBonusFeats = d.bonusFeatPicks.filter((p) => p.kind === 'feat' && p.featId).length;
  if (lv1BonusCount > pickedBonusFeats) {
    issues.push({
      step: 4,
      severity: 'missing',
      label: `Choose ${lv1BonusCount - pickedBonusFeats} Level 1 Bonus Feat`,
    });
  }
  const asiSlots = countAsiMilestones(d.classes);
  for (let i = 0; i < asiSlots; i++) {
    const pick = d.asiPicks[i];
    if (!pick) {
      issues.push({ step: 4, severity: 'missing', label: `Choose ASI / Feat Slot #${i + 1}` });
    } else if (pick.kind === 'asi') {
      const sum = Object.values(pick.bonuses).reduce((s, v) => s + (v ?? 0), 0);
      if (sum < 2) issues.push({ step: 4, severity: 'missing', label: `Allocate +${2 - sum} in ASI Slot #${i + 1}` });
    } else if (pick.kind === 'feat' && !pick.featId) {
      issues.push({ step: 4, severity: 'missing', label: `Select a Feat in Slot #${i + 1}` });
    }
  }
  for (const fp of getAllActiveFeatPicks(d)) {
    const feat = FEAT_CATALOG.find((x) => x.id === fp.featId);
    if (!feat) continue;
    if (feat.asiChoices && feat.asiChoices.length > 1 && (!fp.halfFeatAbility || !feat.asiChoices.includes(fp.halfFeatAbility))) {
      issues.push({ step: 4, severity: 'missing', label: `Pick +1 ability for ${feat.name}` });
    }
    if (feat.subChoiceKind && !fp.subChoiceId) {
      issues.push({ step: 4, severity: 'warning', label: `Pick sub-option for ${feat.name}` });
    }
  }
  const mcCheck = checkMulticlassPrereqs(d.classes, finalAbilities);
  if (!mcCheck.ok) {
    issues.push({ step: 4, severity: 'warning', label: `Multiclass prereq: ${mcCheck.unmet[0]}` });
  }

  // Step 5 (Gear)
  if (d.equipmentMode === 'gold') {
    const spent = computeGoldSpent(d.shopItemIds);
    if (spent > d.startingGoldBudget) {
      issues.push({ step: 5, severity: 'warning', label: `Gold overspent by ${spent - d.startingGoldBudget} gp` });
    }
  }

  // Step 6 (Spells)
  if (cast.isCaster && d.spellIds.length === 0 && d.customSpells.length === 0) {
    issues.push({ step: 6, severity: 'warning', label: 'No spells chosen yet (auto-picks on launch if left blank)' });
  }

  return issues;
}

/** Converts a BuilderDraft into a 100% ready-to-forge ForgeSpec! */
export function draftToForgeSpec(d: BuilderDraft): ForgeSpec {
  const finalAbilities = computeFinalAbilities(d);
  const primaryClass = d.classes[0]?.className || 'Fighter';
  const sk = computeSkillState(d);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === d.backgroundId);

  const activeFeats = getAllActiveFeatPicks(d);
  const featIds = activeFeats.map((p) => p.featId);
  const featChoices: ForgeFeatChoice[] = activeFeats.map((p) => ({
    featId: p.featId,
    ...(p.halfFeatAbility ? { ability: p.halfFeatAbility } : {}),
    ...(p.subChoiceId ? { subChoiceId: p.subChoiceId } : {}),
  }));

  const startingGearIds =
    d.equipmentMode === 'packs'
      ? [...resolvePackItemIds(primaryClass, d.packChoices), ...d.shopItemIds]
      : [...d.shopItemIds];

  const goldSpent = computeGoldSpent(d.shopItemIds);
  const startingGoldGp =
    d.equipmentMode === 'gold'
      ? Math.max(0, Math.round(d.startingGoldBudget - goldSpent))
      : (bg?.startingGoldGp ?? 15);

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
    skillRanks: sk.finalRanks,
    featIds,
    featChoices,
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
    tools: d.extraTools,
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

/**
 * 15-Second Quick Build & "Optimize for Class" Engine!
 * Preserves the hero's chosen Name, Species, Classes/Levels/Subclasses, Background, and Rules
 * while filling optimal abilities, origin ASIs, legal skills/expertise, class choices,
 * ASIs/Feats, starting equipment pack, and spells up to max learnable level.
 */
export function autoOptimizeDraft(
  d: BuilderDraft,
  resolvePortrait: PortraitResolver = resolveDefaultPortraitForClass,
): BuilderDraft {
  const primary = d.classes[0] ?? { className: 'Fighter', subclass: '', level: 1 };
  const rule = classRuleFor(primary.className);
  const race = RACE_CATALOG.find((r) => r.id === d.raceId);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === d.backgroundId);

  const suggested = suggestedAbilitiesFor(primary.className);
  const sortedStats = [...ABILITIES].sort((a, b) => suggested[b] - suggested[a]);
  const baseAbilities = {} as Record<AbilityKey, number>;
  sortedStats.forEach((k, i) => {
    baseAbilities[k] = STANDARD_ARRAY[i] ?? 10;
  });

  // Classic origin picks if Tasha's is OFF
  const classicOriginPicks: AbilityKey[] = [];
  if (race?.classicAsi?.choose) {
    const excl = new Set<AbilityKey>(race.classicAsi.choose.exclude ?? []);
    for (const st of sortedStats) {
      if (!excl.has(st)) classicOriginPicks.push(st);
      if (classicOriginPicks.length >= race.classicAsi.choose.count) break;
    }
  }

  // Scoped Class Choices
  const q = getClassChoiceQuotas(d.classes);
  const fightingStyleIds = q.fightingStylePool.slice(0, q.fightingStyleCap);
  const pactBoonId = q.hasPactBoon ? (d.pactBoonId || 'pact-blade') : null;
  const eligibleInvs = ELDRITCH_INVOCATIONS.filter(
    (inv) => (!inv.minLevel || q.warlockLevel >= inv.minLevel) && (!inv.reqPact || inv.reqPact === pactBoonId),
  );
  const invocationIds = eligibleInvs.slice(0, q.invocationCap).map((x) => x.id);
  const metamagicIds = METAMAGIC_OPTIONS.slice(0, q.metamagicCap).map((x) => x.id);
  const eligibleInfs = ARTIFICER_INFUSIONS.filter((inf) => !inf.minLevel || q.artificerLevel >= inf.minLevel);
  const infusionIds = eligibleInfs.slice(0, q.infusionCap).map((x) => x.id);

  // Level 1 Bonus Feats (Variant Human / Custom Lineage / Origin-Feat BG)
  const bonusFeatCount = countLevel1BonusFeats(d);
  const preferredFeatsByRole: Record<string, string[]> = {
    martial: ['great-weapon-master', 'tough', 'alert'],
    arcane: ['war-caster', 'fey-touched', 'resilient-con'],
    divine: ['resilient-con', 'war-caster', 'tough'],
    skill: ['alert', 'lucky', 'mobile'],
  };
  const featPool = preferredFeatsByRole[rule?.role ?? 'martial'] ?? ['tough', 'alert', 'lucky'];
  const bonusFeatPicks: AsiSlotPick[] = Array.from({ length: bonusFeatCount }, (_, i) => {
    const fid = featPool[i] ?? 'tough';
    const f = FEAT_CATALOG.find((x) => x.id === fid);
    const halfAb = f?.asiChoices?.find((a) => sortedStats.includes(a)) ?? f?.asiChoices?.[0];
    return { kind: 'feat', bonuses: {}, featId: fid, ...(halfAb ? { halfFeatAbility: halfAb } : {}) };
  });

  // Class ASI milestones: smart 5e optimizer rounds up two odd key stats (+1/+1) before pure +2!
  const asiCount = countAsiMilestones(d.classes);
  const running = { ...baseAbilities };
  running[sortedStats[0]!] += 2;
  running[sortedStats[1]!] += 1;
  const asiPicks: AsiSlotPick[] = [];
  for (let i = 0; i < asiCount; i++) {
    const oddTop = sortedStats.slice(0, 3).filter((k) => running[k] < 20 && running[k] % 2 === 1);
    if (oddTop.length >= 2) {
      const a = oddTop[0]!;
      const b = oddTop[1]!;
      running[a] = Math.min(20, running[a] + 1);
      running[b] = Math.min(20, running[b] + 1);
      asiPicks.push({ kind: 'asi', bonuses: { [a]: 1, [b]: 1 }, featId: '' });
    } else {
      const target = sortedStats.find((k) => running[k] <= 18) ?? sortedStats[0]!;
      running[target] = Math.min(20, running[target] + 2);
      asiPicks.push({ kind: 'asi', bonuses: { [target]: 2 }, featId: '' });
    }
  }

  const draftWithCore: BuilderDraft = {
    ...d,
    name: d.name.trim() || pickRandom(RANDOM_NAMES),
    portrait: d.portrait || resolvePortrait(primary.className),
    abilityMethod: 'standard',
    baseAbilities,
    originSpread: '2-1',
    originPlus2: sortedStats[0]!,
    originPlus1A: sortedStats[1]!,
    originPlus1B: sortedStats[2]!,
    originPlus1C: sortedStats[3]!,
    classicOriginPicks,
    fightingStyleIds,
    pactBoonId,
    invocationIds,
    metamagicIds,
    infusionIds,
    asiPicks,
    bonusFeatPicks,
    equipmentMode: 'packs',
    packChoices: defaultPackChoicesFor(primary.className),
    startingGoldBudget: rule?.startingGoldAvg ?? 100,
  };

  // Auto-fill legal class skills, bonus skills, and expertise
  const sk = computeSkillState(draftWithCore);
  const classSkills = sk.classPool.filter((k) => !sk.lockedAll.has(k)).slice(0, sk.classQuota);
  const usedSet = new Set<SkillKey>([...sk.lockedAll, ...classSkills]);
  const fallbackPriority: SkillKey[] = ['perception', 'stealth', 'athletics', 'insight', 'persuasion', 'investigation', 'acrobatics', 'arcana'];
  const bonusSkills = fallbackPriority.filter((k) => !usedSet.has(k)).slice(0, sk.bonusQuota);
  const allProficient = [...sk.lockedAll, ...classSkills, ...bonusSkills];
  const expertiseSkills = allProficient.slice(0, sk.expertiseQuota);

  // Auto-fill legal spells across all spellcasting classes (honoring enabledBooks & PHB p.164 max levels)
  const bookSet = new Set<BookCode>(d.enabledBooks);
  const finalAb = computeFinalAbilities(draftWithCore);
  const cast = getSpellcastingSummary(draftWithCore.classes, finalAb);
  const spellIds: string[] = [];
  if (cast.isCaster) {
    const eligible = EXPANDED_SPELLS.filter(
      (sp) =>
        bookSet.has(sp.book) &&
        sp.classes.some((cn) => {
          const cap = cast.maxByList[cn];
          return cap !== undefined && sp.level <= cap;
        }),
    );
    const cantrips = eligible.filter((sp) => sp.level === 0).slice(0, Math.max(2, cast.cantripTarget));
    const leveled = eligible
      .filter((sp) => sp.level > 0)
      .sort((a, b) => b.level - a.level)
      .slice(0, Math.max(3, Math.min(10, cast.preparedTarget || 6)));
    for (const sp of [...cantrips, ...leveled]) {
      if (!spellIds.includes(sp.id)) spellIds.push(sp.id);
    }
  }

  // Ensure background is valid if empty
  const backgroundId = d.backgroundId || bg?.id || 'soldier';
  return pruneDraftForClasses({
    ...draftWithCore,
    backgroundId,
    classSkills,
    bonusSkills,
    expertiseSkills,
    spellIds,
  });
}

/** One-click flavorful, rules-valid 5e Hero Randomizer! */
export function buildRandomHeroDraft(
  levelOverride?: number,
  resolvePortrait: PortraitResolver = resolveDefaultPortraitForClass,
): BuilderDraft {
  const cls = pickRandom(CLASS_CATALOG);
  const rule = classRuleFor(cls.name);
  const level = levelOverride ?? pickRandom([1, 3, 5, 5, 7]);
  const subList = SUBCLASS_CATALOG[cls.name] ?? [];
  const subclass = rule && level >= rule.subclassLevel && subList.length > 0 ? pickRandom(subList).name : '';
  const race = pickRandom(RACE_CATALOG);
  const bg = pickRandom(BACKGROUND_CATALOG);

  const base: BuilderDraft = {
    ...createInitialDraft(resolvePortrait),
    name: pickRandom(RANDOM_NAMES),
    portrait: resolvePortrait(cls.name),
    raceId: race.id,
    backgroundId: bg.id,
    alignment: pickRandom(ALIGNMENTS),
    classes: [{ className: cls.name, subclass, level }],
    roleplay: {
      personality: pickRandom(RANDOM_TRAITS),
      ideals: pickRandom(RANDOM_IDEALS),
      bonds: pickRandom(RANDOM_BONDS),
      flaws: pickRandom(RANDOM_FLAWS),
    },
  };
  const opt = autoOptimizeDraft(base, resolvePortrait);
  // Randomize pack options for extra flavor
  const packChoices = { ...opt.packChoices };
  for (const g of STARTING_EQUIP_GROUPS[cls.name] ?? []) {
    if (g.options.length > 0) packChoices[g.id] = pickRandom(g.options).id;
  }
  return { ...opt, packChoices };
}

/** Loads any Starter Preset cleanly INTO the Studio workbench for full editing! */
export function presetToBuilderDraft(
  preset: IconicPreset,
  resolvePortrait: PortraitResolver = resolveDefaultPortraitForClass,
): BuilderDraft {
  const spec = preset.spec;
  const primary = spec.classes[0]?.className || 'Fighter';
  const race = RACE_CATALOG.find((r) => r.id === spec.raceId);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === spec.backgroundId);
  const locked = new Set<SkillKey>([...(race?.grantsSkills ?? []), ...(bg?.skills ?? [])]);
  const classSkills: SkillKey[] = [];
  const bonusSkills: SkillKey[] = [];
  const expertiseSkills: SkillKey[] = [];
  const primaryRule = classRuleFor(primary);
  const allowedPool = new Set<SkillKey>(
    primaryRule && primaryRule.allowedSkills.length > 0 ? primaryRule.allowedSkills : SRD_SKILLS.map((s) => s.key),
  );
  for (const [k, rank] of Object.entries(spec.skillRanks ?? {})) {
    const sk = k as SkillKey;
    if (rank === 2) expertiseSkills.push(sk);
    if ((rank === 1 || rank === 2) && !locked.has(sk)) {
      if (allowedPool.has(sk) && classSkills.length < (primaryRule?.skillCount ?? 2)) {
        classSkills.push(sk);
      } else {
        bonusSkills.push(sk);
      }
    }
  }

  // Split feats into class ASI slots + Level-1/extra bonus feats (so zero feats are dropped!)
  const asiCount = countAsiMilestones(spec.classes);
  const allFeats = spec.featIds ?? [];
  const asiPicks: AsiSlotPick[] = [];
  const bonusFeatPicks: AsiSlotPick[] = [];
  allFeats.forEach((fid, idx) => {
    const f = FEAT_CATALOG.find((x) => x.id === fid);
    const pick: AsiSlotPick = {
      kind: 'feat',
      bonuses: {},
      featId: fid,
      ...(f?.asiChoices?.[0] ? { halfFeatAbility: f.asiChoices[0] } : {}),
    };
    if (idx < asiCount) asiPicks.push(pick);
    else bonusFeatPicks.push(pick);
  });

  // Back-solve baseAbilities so finalAbilities match preset.spec.abilities cleanly
  const draftSeed: BuilderDraft = {
    ...createInitialDraft(resolvePortrait),
    name: spec.name,
    portrait: resolvePortrait(primary),
    alignment: spec.alignment ?? 'Neutral Good',
    raceId: spec.raceId ?? 'human',
    backgroundId: spec.backgroundId ?? 'soldier',
    classes: spec.classes.map((c) => ({ ...c })),
    abilityMethod: 'manual',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: primaryRule?.primaryStats[0] ?? 'STR',
    originPlus1A: primaryRule?.primaryStats[1] ?? 'CON',
    classSkills,
    bonusSkills,
    expertiseSkills,
    asiPicks,
    bonusFeatPicks,
    spellIds: [...(spec.spellIds ?? [])],
    packChoices: defaultPackChoicesFor(primary),
    startingGoldBudget: primaryRule?.startingGoldAvg ?? 100,
  };
  const origin = computeOriginBonuses(draftSeed);
  const asi = computeAsiBonuses(draftSeed);
  const baseAbilities = {} as Record<AbilityKey, number>;
  for (const k of ABILITIES) {
    baseAbilities[k] = Math.max(3, Math.min(20, (spec.abilities[k] ?? 10) - origin[k] - asi[k]));
  }

  // Pick legal default class choices for the preset's classes
  const q = getClassChoiceQuotas(spec.classes);
  const fightingStyleIds = spec.fightingStyleIds?.length
    ? [...spec.fightingStyleIds]
    : q.fightingStylePool.slice(0, q.fightingStyleCap);
  const pactBoonId = spec.pactBoonId ?? (q.hasPactBoon ? 'pact-blade' : null);
  const invocationIds = spec.invocationIds?.length
    ? [...spec.invocationIds]
    : ELDRITCH_INVOCATIONS.filter(
        (inv) => (!inv.minLevel || q.warlockLevel >= inv.minLevel) && (!inv.reqPact || inv.reqPact === pactBoonId),
      )
        .slice(0, q.invocationCap)
        .map((x) => x.id);
  const metamagicIds = spec.metamagicIds?.length
    ? [...spec.metamagicIds]
    : METAMAGIC_OPTIONS.slice(0, q.metamagicCap).map((x) => x.id);
  const infusionIds = spec.infusionIds?.length
    ? [...spec.infusionIds]
    : ARTIFICER_INFUSIONS.filter((inf) => !inf.minLevel || q.artificerLevel >= inf.minLevel)
        .slice(0, q.infusionCap)
        .map((x) => x.id);

  return pruneDraftForClasses({
    ...draftSeed,
    baseAbilities,
    fightingStyleIds,
    pactBoonId,
    invocationIds,
    metamagicIds,
    infusionIds,
  });
}

/** Reverse-hydrates ANY existing Roster Character into a BuilderDraft for full Edit / Respec in Studio! */
export function characterToBuilderDraft(
  hero: Character,
  entryId: string,
  resolvePortrait: PortraitResolver = resolveDefaultPortraitForClass,
): BuilderDraft {
  const resolvedClasses = resolveCharacterClasses(hero);
  const classes: ForgeClassSlice[] = resolvedClasses.map((c) => ({
    className: c.name,
    subclass: c.subclass ?? '',
    level: c.level,
  }));
  const primary = classes[0]?.className || 'Fighter';
  const primaryRule = classRuleFor(primary);

  const raceMatch = RACE_CATALOG.find(
    (r) =>
      r.name.toLowerCase() === hero.identity.race.trim().toLowerCase() ||
      r.id === hero.identity.race.trim().toLowerCase(),
  );
  const bgMatch = BACKGROUND_CATALOG.find(
    (b) =>
      b.name.toLowerCase() === hero.identity.background.trim().toLowerCase() ||
      b.id === hero.identity.background.trim().toLowerCase(),
  );

  // Extract feats (official + custom)
  const officialFeats: AsiSlotPick[] = [];
  const customFeats: string[] = [];
  const fightingStyleIds: string[] = [];
  const invocationIds: string[] = [];
  const metamagicIds: string[] = [];
  const infusionIds: string[] = [];
  let pactBoonId: string | null = null;

  for (const f of hero.features) {
    if (f.id.startsWith('style-')) {
      const id = f.id.slice('style-'.length);
      if (FIGHTING_STYLES.some((x) => x.id === id) && !fightingStyleIds.includes(id)) fightingStyleIds.push(id);
    } else if (f.id.startsWith('inv-')) {
      const id = f.id.slice('inv-'.length);
      if (ELDRITCH_INVOCATIONS.some((x) => x.id === id) && !invocationIds.includes(id)) invocationIds.push(id);
    } else if (f.id.startsWith('boon-')) {
      const id = f.id.slice('boon-'.length);
      if (PACT_BOONS.some((x) => x.id === id)) pactBoonId = id;
    } else if (f.id.startsWith('meta-')) {
      const id = f.id.slice('meta-'.length);
      if (METAMAGIC_OPTIONS.some((x) => x.id === id) && !metamagicIds.includes(id)) metamagicIds.push(id);
    } else if (f.id.startsWith('inf-')) {
      const id = f.id.slice('inf-'.length);
      if (ARTIFICER_INFUSIONS.some((x) => x.id === id) && !infusionIds.includes(id)) infusionIds.push(id);
    } else if (f.source.kind === 'feat') {
      const catFeat = FEAT_CATALOG.find(
        (x) => `feat-${x.id}` === f.id || x.name.toLowerCase() === f.name.toLowerCase(),
      );
      if (catFeat) {
        const abMatch = f.detail?.match(/Chosen \+1 (STR|DEX|CON|INT|WIS|CHA)/);
        const subMatch = f.detail?.match(/Selection: ([a-z0-9-]+)/i);
        officialFeats.push({
          kind: 'feat',
          bonuses: {},
          featId: catFeat.id,
          ...(abMatch ? { halfFeatAbility: abMatch[1] as AbilityKey } : catFeat.asiChoices?.[0] ? { halfFeatAbility: catFeat.asiChoices[0] } : {}),
          ...(subMatch ? { subChoiceId: subMatch[1] } : {}),
        });
      } else {
        customFeats.push(f.name);
      }
    }
  }

  const asiCount = countAsiMilestones(classes);
  const asiPicks: AsiSlotPick[] = officialFeats.slice(0, asiCount);
  while (asiPicks.length < asiCount) {
    const stat = primaryRule?.primaryStats[asiPicks.length % (primaryRule.primaryStats.length || 1)] ?? 'STR';
    asiPicks.push({ kind: 'asi', bonuses: { [stat]: 2 }, featId: '' });
  }
  const bonusFeatPicks = officialFeats.slice(asiCount);

  // Extract skills provenance
  const locked = new Set<SkillKey>([...(raceMatch?.grantsSkills ?? []), ...(bgMatch?.skills ?? [])]);
  const allowedPool = new Set<SkillKey>(
    primaryRule && primaryRule.allowedSkills.length > 0 ? primaryRule.allowedSkills : SRD_SKILLS.map((s) => s.key),
  );
  const classSkills: SkillKey[] = [];
  const bonusSkills: SkillKey[] = [];
  const expertiseSkills: SkillKey[] = [];
  for (const s of SRD_SKILLS) {
    const rank = hero.proficiencies.skills[s.key] ?? 0;
    if (rank === 2) expertiseSkills.push(s.key);
    if ((rank === 1 || rank === 2) && !locked.has(s.key)) {
      if (allowedPool.has(s.key) && classSkills.length < (primaryRule?.skillCount ?? 2)) {
        classSkills.push(s.key);
      } else {
        bonusSkills.push(s.key);
      }
    }
  }

  // Extract spells (official vs custom)
  const spellIds: string[] = [];
  const customSpells: { name: string; level: number; brief: string }[] = [];
  for (const sp of hero.spells) {
    const match = EXPANDED_SPELLS.find((x) => x.id === sp.id || x.name.toLowerCase() === sp.name.toLowerCase());
    if (match) {
      if (!spellIds.includes(match.id)) spellIds.push(match.id);
    } else {
      customSpells.push({ name: sp.name, level: sp.level, brief: sp.brief || '' });
    }
  }

  // Extract languages beyond race defaults
  const raceLangs = new Set(raceMatch?.languages ?? ['Common']);
  const extraLanguages = hero.proficiencies.languages.filter((l) => !raceLangs.has(l));

  // Extract shop item matches so gear stays intact on respec
  const shopItemIds: string[] = [];
  let goldAmt = 0;
  for (const it of hero.items) {
    if (it.id === 'gold-coins' || /^gold\s*\(/i.test(it.name)) {
      goldAmt += it.qty || 0;
      continue;
    }
    const shopMatch = SHOP_CATALOG.find((s) => s.id === it.id || s.name.toLowerCase() === it.name.toLowerCase());
    if (shopMatch) shopItemIds.push(shopMatch.id);
  }

  // Back-solve baseAbilities so finalAbilities = hero.abilities cleanly (manual method avoids clamping!)
  const draftSeed: BuilderDraft = {
    ...createInitialDraft(resolvePortrait),
    editingHeroId: entryId,
    name: hero.identity.name,
    player: hero.identity.player,
    portrait: hero.identity.portrait ?? resolvePortrait(primary),
    advancement: /\bxp\b/i.test(hero.identity.experienceLabel) ? 'xp' : 'milestone',
    hpMethod: hero.settings.houseRules.maxHpPerLevel ? 'max' : 'average',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: primaryRule?.primaryStats[0] ?? 'STR',
    originPlus1A: primaryRule?.primaryStats[1] ?? 'CON',
    raceId: raceMatch ? raceMatch.id : 'custom',
    customRace: raceMatch ? '' : hero.identity.race,
    extraLanguages,
    walkSpeedOverride: hero.settings.manual.walkSpeed ? String(hero.settings.manual.walkSpeed) : '',
    darkvisionOverride: '',
    classes,
    fightingStyleIds,
    pactBoonId,
    invocationIds,
    metamagicIds,
    infusionIds,
    backgroundId: bgMatch ? bgMatch.id : 'custom',
    customBackground: bgMatch ? '' : hero.identity.background,
    classSkills,
    bonusSkills,
    expertiseSkills,
    extraTools: hero.proficiencies.tools.map((t) => t.name),
    alignment: hero.identity.alignment || 'Neutral Good',
    faith: '',
    backstory: hero.campaign.ledger || '',
    details: { ...hero.identity.details },
    roleplay: { ...hero.identity.roleplay },
    abilityMethod: 'manual',
    asiPicks,
    bonusFeatPicks,
    customFeats,
    equipmentMode: shopItemIds.length > 0 ? 'gold' : 'packs',
    packChoices: defaultPackChoicesFor(primary),
    startingGoldBudget: Math.max(goldAmt + computeGoldSpent(shopItemIds), primaryRule?.startingGoldAvg ?? 100),
    shopItemIds,
    spellIds,
    customSpells,
  };

  const origin = computeOriginBonuses(draftSeed);
  const asi = computeAsiBonuses(draftSeed);
  const baseAbilities = {} as Record<AbilityKey, number>;
  for (const k of ABILITIES) {
    baseAbilities[k] = Math.max(3, Math.min(20, (hero.abilities[k] ?? 10) - origin[k] - asi[k]));
  }
  return { ...draftSeed, baseAbilities };
}

function defaultDraftStorage(): StorageLike | null {
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

/** Resilient autosave accepting an optional injected `StorageLike` (defaults to `globalThis.localStorage` when available). */
export function saveDraft(d: BuilderDraft, storage: StorageLike | null = defaultDraftStorage()): void {
  if (!storage || d.editingHeroId) return;
  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(d));
  } catch {
    /* storage full or unavailable */
  }
}

export function loadSavedDraft(storage: StorageLike | null = defaultDraftStorage()): BuilderDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BuilderDraft>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.classes) || parsed.classes.length === 0) {
      return null;
    }
    const base = createInitialDraft();
    return pruneDraftForClasses({
      ...base,
      ...parsed,
      editingHeroId: null,
      details: { ...base.details, ...(parsed.details ?? {}) },
      roleplay: { ...base.roleplay, ...(parsed.roleplay ?? {}) },
      baseAbilities: { ...base.baseAbilities, ...(parsed.baseAbilities ?? {}) },
    });
  } catch {
    return null;
  }
}

export function clearSavedDraft(storage: StorageLike | null = defaultDraftStorage()): void {
  if (!storage) return;
  try {
    if (storage.removeItem) storage.removeItem(DRAFT_STORAGE_KEY);
    else storage.setItem(DRAFT_STORAGE_KEY, '');
  } catch {
    /* ignore */
  }
}
