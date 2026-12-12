/**
 * Unified V2 `Combatant` & `MonsterStatblock` model and strict 2014–2023 RAW 5e mechanics.
 * Covers PC, Monster, NPC, Summon, and Mount with zero cover double-counting and full auditable math.
 * 100% pure ES2023 TypeScript.
 */
import { derive } from '../character/engine/derive';
import { CONDITION_RULES, EXHAUSTION } from '../character/engine/derive/registry';
import { buildFacts, has as hasSpecial } from '../character/engine/derive/facts';
import { concentrationDc } from '../character/engine/commands/hp';
import { DEATH_SAVE } from '../character/engine/rolls/registry';
import { rollDie } from '../character/engine/dice';
import type { Rng } from '../character/engine/types';
import { ABILITY_KEYS, SKILLS, abilityMod } from '../character/model/catalog/rules';
import type {
  AbilityKey,
  Character,
  ConditionId,
  DamageType,
  Recharge,
  SkillKey,
} from '../character/model/types';
import type { RuleWarning } from '../character/store/commands';
import {
  auditableFromTotal,
  makeAuditableValue,
  rollCombatantD20,
  rollDiceFormula,
} from './auditable';
import type { AuditableValue, D20Mode } from './auditable';

export type CreatureSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan';

export const SIZE_ORDER: readonly CreatureSize[] = [
  'tiny',
  'small',
  'medium',
  'large',
  'huge',
  'gargantuan',
] as const;

export type CombatantKind = 'pc' | 'monster' | 'npc' | 'summon' | 'mount';

export type CombatantSide = 'party' | 'hostile' | 'neutral';

export type CoverLevel = 'none' | 'half' | 'three-quarters' | 'total';

export const COVER_AC_BONUS: Readonly<Record<CoverLevel, 0 | 2 | 5 | null>> = {
  none: 0,
  half: 2,
  'three-quarters': 5,
  total: null,
} as const;

export type HpVisibility = 'exact' | 'bloodied' | 'hidden';

export type DamageQualifier = 'nonmagical' | 'non-silvered' | 'non-adamantine';

export interface DamageTrait {
  type: DamageType | 'all';
  qualifier?: DamageQualifier;
  sourceId?: string;
  label?: string;
}

export type ReactionId =
  | 'shield'
  | 'uncanny-dodge'
  | 'absorb-elements'
  | 'counterspell'
  | 'silvery-barbs'
  | 'cutting-words'
  | 'sentinel'
  | 'deflect-missiles'
  | 'protection';

export const ALL_REACTION_IDS: readonly ReactionId[] = [
  'shield',
  'uncanny-dodge',
  'absorb-elements',
  'counterspell',
  'silvery-barbs',
  'cutting-words',
  'sentinel',
  'deflect-missiles',
  'protection',
] as const;

export interface CombatantTrait {
  id: string;
  name: string;
  text: string;
  tooltipId?: string;
}

export interface CombatantActionDamage {
  formula: string;
  damageType: DamageType;
  doublesOnCrit?: boolean;
  label?: string;
}

export interface CombatantAction {
  id: string;
  name: string;
  kind: 'melee' | 'ranged' | 'spell' | 'save' | 'multiattack' | 'utility';
  toHit?: AuditableValue;
  reachFt?: number;
  rangeNormalFt?: number;
  rangeLongFt?: number;
  damage?: CombatantActionDamage[];
  save?: { ability: AbilityKey; dc: number; halfOnSuccess?: boolean };
  critOn?: number;
  isMagical?: boolean;
  isSilvered?: boolean;
  isAdamantine?: boolean;
  multiattack?: { text: string; sequence: Array<{ actionId: string; count: number }> };
  recharge?: { min: number; max: number; ready: boolean };
  usesPerDay?: { cur: number; max: number };
  legendaryCost?: number;
  description?: string;
  tooltipId?: string;
}

export interface StatblockActionInput {
  id: string;
  name: string;
  kind: 'melee' | 'ranged' | 'spell' | 'save' | 'multiattack' | 'utility';
  toHit?: AuditableValue | number;
  reachFt?: number;
  rangeNormalFt?: number;
  rangeLongFt?: number;
  damage?: CombatantActionDamage[];
  save?: { ability: AbilityKey; dc: number; halfOnSuccess?: boolean };
  critOn?: number;
  isMagical?: boolean;
  isSilvered?: boolean;
  isAdamantine?: boolean;
  multiattack?: { text: string; sequence: Array<{ actionId: string; count: number }> };
  recharge?: { min: number; max: number; ready?: boolean };
  usesPerDay?: { cur?: number; max: number };
  legendaryCost?: number;
  description?: string;
  tooltipId?: string;
}

export interface MonsterStatblock {
  id: string;
  name: string;
  size: CreatureSize;
  creatureType: string;
  subtype?: string;
  alignment?: string;
  source?: string;
  cr: number;
  xp: number;
  ac: number;
  acNote?: string;
  hp: number;
  hitDice?: string;
  speed: {
    walk: number;
    fly?: number;
    swim?: number;
    climb?: number;
    burrow?: number;
    hover?: boolean;
  };
  abilities: Record<AbilityKey, number>;
  saves?: Partial<Record<AbilityKey, number>>;
  skills?: Partial<Record<SkillKey, number>>;
  damageResistances?: DamageTrait[];
  damageImmunities?: DamageTrait[];
  damageVulnerabilities?: DamageTrait[];
  conditionImmunities?: ConditionId[];
  senses?: {
    darkvision?: number;
    blindsight?: number;
    tremorsense?: number;
    truesight?: number;
    passivePerception?: number;
  };
  languages?: string[];
  traits?: CombatantTrait[];
  actions?: StatblockActionInput[];
  bonusActions?: StatblockActionInput[];
  reactions?: StatblockActionInput[];
  reactionAbilities?: ReactionId[];
  legendaryActions?: { perRound: number; actions: StatblockActionInput[] };
  lairActions?: { initiative: number; actions: StatblockActionInput[] };
  spellcasting?: {
    ability: AbilityKey;
    saveDc: number;
    attackBonus: number;
    slots?: Record<string, number>;
    atWill?: string[];
    perDay?: Record<string, string[]>;
    spells?: string[];
  };
}

export interface CombatantVisibility {
  hidden: boolean;
  hpVisibility: HpVisibility;
  acVisible: boolean;
}

export interface CombatantDeathSaves {
  successes: number;
  failures: number;
  stable: boolean;
  dead: boolean;
}

export interface CombatantConcentration {
  spellId: string;
  spellName: string;
  pendingSave?: { dc: number; damage: number } | null;
}

export interface CombatantEconomy {
  actionUsed: boolean;
  bonusUsed: boolean;
  reactionUsed: boolean;
  sneakAttackUsed: boolean;
  movementRemaining: number;
  movementMax: number;
  disengagedThisTurn?: boolean;
  attackedTargetIdsThisTurn?: string[];
}

export interface CombatantResource {
  id: string;
  name: string;
  cur: number;
  max: number;
  recharge: Recharge;
  die?: number;
}

export interface CombatantSpellcasting {
  ability: AbilityKey;
  saveDc: AuditableValue;
  attackBonus: AuditableValue;
  slots: Record<string, { cur: number; max: number }>;
  spells: string[];
}

export interface Combatant {
  id: string;
  name: string;
  kind: CombatantKind;
  side: CombatantSide;
  size: CreatureSize;
  characterId?: string;
  statblockId?: string;
  portrait?: string | null;
  cr?: number;
  xp?: number;

  hp: number;
  maxHp: number;
  tempHp: number;
  usesDeathSaves: boolean;
  deathSaves: CombatantDeathSaves;
  exhaustion: 0 | 1 | 2 | 3 | 4 | 5 | 6;

  /** Uncovered AC breakdown (cover is stored canonically on `this.cover` so it is NEVER double-counted). */
  ac: AuditableValue;
  cover: CoverLevel;
  shieldHeld: boolean;
  hasCloakOfDisplacement: boolean;
  displaced: boolean;
  deathWardActive: boolean;

  damageResistances: DamageTrait[];
  damageImmunities: DamageTrait[];
  damageVulnerabilities: DamageTrait[];
  conditionImmunities: ConditionId[];

  abilities: Record<AbilityKey, { score: number; mod: number }>;
  proficiencyBonus: number;
  /** Uncovered save breakdowns (DEX cover is added cleanly by `effectiveSave`). */
  saves: Record<AbilityKey, AuditableValue>;
  skills: Record<SkillKey, AuditableValue>;
  initiativeBonus: AuditableValue;
  initiativeAdvantage: boolean;
  passives: {
    perception: AuditableValue;
    insight: AuditableValue;
    investigation: AuditableValue;
  };
  speed: {
    walk: number;
    fly: number;
    swim: number;
    climb: number;
    burrow: number;
    hover: boolean;
  };
  senses: Array<{ sense: string; range: number }>;

  conditions: ConditionId[];
  grappledBy?: string | null;
  concentration: CombatantConcentration | null;
  economy: CombatantEconomy;
  hidden: boolean;
  dodging: boolean;
  silenced: boolean;
  critOn: number;
  elvenAccuracy: boolean;
  hasFancyFootwork?: boolean;
  hasSentinel?: boolean;

  traits: CombatantTrait[];
  actions: CombatantAction[];
  bonusActions: CombatantAction[];
  reactions: CombatantAction[];
  reactionAbilities: ReactionId[];
  legendaryPool?: { cur: number; max: number };
  legendaryActions?: CombatantAction[];
  lairActions?: { initiative: number; actions: CombatantAction[]; lastUsedActionId?: string | null };
  spellcasting?: CombatantSpellcasting;
  resources: CombatantResource[];

  visibility: CombatantVisibility;
  gmNotes?: string;
}

export type CombatantHealthTier = 'healthy' | 'bloodied' | 'critical' | 'down' | 'dead';

// -----------------------------------------------------------------------------
// Derived Combatant Accessors (Single Source of Truth)
// -----------------------------------------------------------------------------

export function effectiveMaxHp(c: Pick<Combatant, 'maxHp' | 'exhaustion'>): number {
  const base = Math.max(1, Math.floor(c.maxHp));
  return c.exhaustion >= EXHAUSTION.halfMaxHp ? Math.max(1, Math.floor(base / 2)) : base;
}

export function isCombatantIncapacitated(c: Pick<Combatant, 'conditions' | 'hp' | 'deathSaves'>): boolean {
  if (c.deathSaves.dead || c.hp <= 0) return true;
  return c.conditions.some((id) => CONDITION_RULES[id]?.incapacitates === true);
}

export function effectiveSpeed(
  c: Pick<Combatant, 'speed' | 'exhaustion' | 'conditions'>,
  opts?: { incapacitatedSetsSpeedZero?: boolean },
): { walk: number; fly: number; swim: number; climb: number; burrow: number; immobilized: boolean; halved: boolean } {
  const incZero = opts?.incapacitatedSetsSpeedZero ?? false;
  const stoppedByCondition = c.conditions.some((id) => {
    if (id === 'incapacitated' && !incZero) return false;
    return CONDITION_RULES[id]?.stopsMovement === true;
  });
  if (c.exhaustion >= EXHAUSTION.speedZero || stoppedByCondition) {
    return { walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0, immobilized: true, halved: false };
  }
  const halved = c.exhaustion >= EXHAUSTION.halfSpeed;
  const scale = (n: number): number => (halved ? Math.floor(n / 2) : n);
  return {
    walk: scale(c.speed.walk),
    fly: scale(c.speed.fly),
    swim: scale(c.speed.swim),
    climb: scale(c.speed.climb),
    burrow: scale(c.speed.burrow),
    immobilized: false,
    halved,
  };
}

export function isCloakSuppressed(c: Pick<Combatant, 'conditions' | 'exhaustion' | 'deathSaves' | 'hp'>): boolean {
  if (c.deathSaves.dead || c.hp <= 0) return true;
  if (c.exhaustion >= EXHAUSTION.speedZero) return true;
  return c.conditions.some((id) => CONDITION_RULES[id]?.suppressesCloak === true);
}

/** Computes effective AC adding canonical `cover` bonus cleanly (never double-counted). */
export function effectiveAc(
  c: Pick<Combatant, 'id' | 'ac' | 'cover'>,
  extraModifiers?: ReadonlyArray<{ label: string; value: number; sourceId?: string; tooltipId?: string }>,
): AuditableValue {
  const parts = [...c.ac.parts];
  const coverBonus = COVER_AC_BONUS[c.cover];
  if (coverBonus && coverBonus > 0) {
    parts.push({
      label: c.cover === 'half' ? 'Half Cover' : 'Three-Quarters Cover',
      value: coverBonus,
      sourceKind: 'rule',
      tooltipId: 'cover-rules',
    });
  }
  if (extraModifiers) {
    for (const m of extraModifiers) {
      parts.push({
        label: m.label,
        value: m.value,
        sourceKind: 'effect',
        ...(m.sourceId ? { sourceId: m.sourceId } : {}),
        ...(m.tooltipId ? { tooltipId: m.tooltipId } : {}),
      });
    }
  }
  return makeAuditableValue(parts, {
    sourceId: c.id,
    tooltipId: `combatant-${c.id}-ac`,
    ...(c.ac.formula ? { formula: c.ac.formula } : {}),
  });
}

/** Computes effective saving throw modifier, adding canonical `cover` bonus to DEX saves only. */
export function effectiveSave(c: Pick<Combatant, 'id' | 'saves' | 'cover'>, ability: AbilityKey): AuditableValue {
  const base = c.saves[ability];
  const parts = [...base.parts];
  if (ability === 'DEX') {
    const coverBonus = COVER_AC_BONUS[c.cover];
    if (coverBonus && coverBonus > 0) {
      parts.push({
        label: c.cover === 'half' ? 'Half Cover' : 'Three-Quarters Cover',
        value: coverBonus,
        sourceKind: 'rule',
        tooltipId: 'cover-rules',
      });
    }
  }
  return makeAuditableValue(parts, {
    sourceId: c.id,
    tooltipId: `combatant-${c.id}-save-${ability}`,
  });
}

/** Canonical health tier separating 5e Bloodied (50%) from Spider-Verse Critical Warning (25%). */
export function combatantHealthTier(hp: number, maxHp: number, dead = false): CombatantHealthTier {
  if (dead) return 'dead';
  if (hp <= 0) return 'down';
  const effMax = Math.max(1, maxHp);
  if (hp <= Math.floor(effMax * 0.25)) return 'critical';
  if (hp <= Math.floor(effMax / 2)) return 'bloodied';
  return 'healthy';
}

// -----------------------------------------------------------------------------
// Reaction Presence Detection (Zero False Positives!)
// -----------------------------------------------------------------------------

export function characterHasSentinelFeat(character: Character): boolean {
  return character.features.some(
    (f) =>
      f.id === 'feat-sentinel' ||
      f.id === 'sentinel' ||
      (f.source.kind === 'feat' && /^sentinel$/i.test(f.name.trim())),
  );
}

export function characterHasProtectionStyle(character: Character): boolean {
  return character.features.some(
    (f) =>
      f.id === 'style-protection' ||
      f.id === 'fighting-style-protection' ||
      ((f.source.kind === 'class' || f.source.kind === 'feat') &&
        /^(?:fighting style:\s*)?protection$/i.test(f.name.trim())),
  );
}

export function characterHasFancyFootwork(character: Character): boolean {
  return (
    character.classes?.some((cls) => cls.id === 'rogue' && /swashbuckler/i.test(cls.subclass ?? '') && cls.level >= 3) ===
      true ||
    character.features.some((f) => /fancy.?footwork/i.test(f.id) || /fancy footwork/i.test(f.name))
  );
}

export function detectCharacterReactionAbilities(character: Character): ReactionId[] {
  const derived = derive(character);
  const facts = buildFacts(character);
  const found = new Set<ReactionId>();

  const hasSpellAccess = (spellId: string, nameRegex: RegExp): boolean => {
    if (character.spells.some((s) => s.known && (s.id === spellId || nameRegex.test(s.name)))) return true;
    if (derived.casting.some((c) => c.spell === spellId)) return true;
    return false;
  };

  if (hasSpellAccess('shield', /^shield$/i)) found.add('shield');
  if (hasSpellAccess('absorb-elements', /^absorb elements$/i)) found.add('absorb-elements');
  if (hasSpellAccess('counterspell', /^counterspell$/i)) found.add('counterspell');
  if (hasSpellAccess('silvery-barbs', /^silvery barbs$/i)) found.add('silvery-barbs');

  if (
    hasSpecial(facts, 'uncanny-dodge') ||
    character.features.some((f) => f.id === 'uncanny-dodge' || /^uncanny dodge$/i.test(f.name.trim())) ||
    (derived.classes.rogue ?? 0) >= 5
  ) {
    found.add('uncanny-dodge');
  }

  if (
    character.features.some((f) => /cutting.?words/i.test(f.id) || /cutting words/i.test(f.name)) ||
    character.classes?.some((cls) => cls.id === 'bard' && /lore/i.test(cls.subclass ?? '') && cls.level >= 3) === true
  ) {
    found.add('cutting-words');
  }

  if (characterHasSentinelFeat(character)) {
    found.add('sentinel');
  }

  if (
    character.features.some((f) => /deflect.?missiles/i.test(f.id) || /deflect missiles/i.test(f.name)) ||
    (derived.classes.monk ?? 0) >= 3
  ) {
    found.add('deflect-missiles');
  }

  if (characterHasProtectionStyle(character)) {
    found.add('protection');
  }

  return [...found];
}

// -----------------------------------------------------------------------------
// Constructors: `combatantFromCharacter` & `combatantFromStatblock`
// -----------------------------------------------------------------------------

function numericCoverToLevel(cover: 0 | 2 | 5): CoverLevel {
  return cover === 5 ? 'three-quarters' : cover === 2 ? 'half' : 'none';
}

function inferCharacterSize(character: Character): CreatureSize {
  const r = character.identity.race.toLowerCase();
  if (/\b(halfling|gnome|goblin|kobold|fairy|harengon)\b/.test(r)) return 'small';
  return 'medium';
}

function crToProficiencyBonus(cr: number): number {
  if (cr < 5) return 2;
  if (cr < 9) return 3;
  if (cr < 13) return 4;
  if (cr < 17) return 5;
  if (cr < 21) return 6;
  if (cr < 25) return 7;
  if (cr < 29) return 8;
  return 9;
}

function normalizeStatblockAction(input: StatblockActionInput, combatantId: string): CombatantAction {
  let toHit: AuditableValue | undefined;
  if (typeof input.toHit === 'number') {
    toHit = makeAuditableValue(
      [{ label: `${input.name} Attack`, value: input.toHit, sourceKind: 'statblock', sourceId: input.id }],
      { sourceId: input.id, tooltipId: `combatant-${combatantId}-attack-${input.id}` },
    );
  } else if (input.toHit) {
    toHit = input.toHit;
  }
  return {
    id: input.id,
    name: input.name,
    kind: input.kind,
    ...(toHit ? { toHit } : {}),
    ...(input.reachFt !== undefined ? { reachFt: input.reachFt } : {}),
    ...(input.rangeNormalFt !== undefined ? { rangeNormalFt: input.rangeNormalFt } : {}),
    ...(input.rangeLongFt !== undefined ? { rangeLongFt: input.rangeLongFt } : {}),
    ...(input.damage ? { damage: input.damage.map((d) => ({ ...d })) } : {}),
    ...(input.save ? { save: { ...input.save } } : {}),
    ...(input.critOn !== undefined ? { critOn: input.critOn } : {}),
    ...(input.isMagical !== undefined ? { isMagical: input.isMagical } : {}),
    ...(input.isSilvered !== undefined ? { isSilvered: input.isSilvered } : {}),
    ...(input.isAdamantine !== undefined ? { isAdamantine: input.isAdamantine } : {}),
    ...(input.multiattack
      ? { multiattack: { text: input.multiattack.text, sequence: input.multiattack.sequence.map((s) => ({ ...s })) } }
      : {}),
    ...(input.recharge
      ? { recharge: { min: input.recharge.min, max: input.recharge.max, ready: input.recharge.ready ?? true } }
      : {}),
    ...(input.usesPerDay ? { usesPerDay: { cur: input.usesPerDay.cur ?? input.usesPerDay.max, max: input.usesPerDay.max } } : {}),
    ...(input.legendaryCost !== undefined ? { legendaryCost: input.legendaryCost } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    tooltipId: input.tooltipId ?? `combatant-${combatantId}-action-${input.id}`,
  };
}

/**
 * Builds a unified `Combatant` from a Schema v3 `Character`.
 * Strips `key === 'cover'` from AC & DEX save so cover is stored canonically on `combatant.cover` and NEVER double-counted.
 */
export function combatantFromCharacter(
  character: Character,
  opts?: { id?: string; characterId?: string; side?: CombatantSide; hidden?: boolean },
): Combatant {
  const derived = derive(character);
  const facts = buildFacts(character);
  const charId = opts?.characterId ?? opts?.id ?? `hero-${character.identity.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const id = opts?.id ?? charId;

  const saves = {} as Record<AbilityKey, AuditableValue>;
  for (const ab of ABILITY_KEYS) {
    saves[ab] = auditableFromTotal(derived.saves[ab].bonus, character, {
      sourceId: id,
      tooltipId: `combatant-${id}-save-${ab}`,
      excludeKeys: ab === 'DEX' ? ['cover'] : undefined,
    });
  }

  const skills = {} as Record<SkillKey, AuditableValue>;
  for (const sk of SKILLS) {
    skills[sk.key] = auditableFromTotal(derived.skills[sk.key].bonus, character, {
      sourceId: id,
      tooltipId: `combatant-${id}-skill-${sk.key}`,
    });
  }

  const abilities = {} as Record<AbilityKey, { score: number; mod: number }>;
  for (const ab of ABILITY_KEYS) {
    abilities[ab] = { score: derived.abilities[ab].score, mod: derived.abilities[ab].mod };
  }

  // Strip 'cover' from AC so effectiveAc adds cover canonically once
  const ac = auditableFromTotal(derived.ac.total, character, {
    sourceId: id,
    tooltipId: `combatant-${id}-ac`,
    formula: derived.ac.formula,
    excludeKeys: ['cover'],
  });

  // Extract spell slots
  const slots: Record<string, { cur: number; max: number }> = {};
  for (const res of derived.resources) {
    if (res.slotLevel !== undefined && res.slotLevel >= 1 && res.slotLevel <= 9) {
      const key = String(res.slotLevel);
      const prev = slots[key];
      slots[key] = { cur: (prev?.cur ?? 0) + res.cur, max: (prev?.max ?? 0) + res.max };
    }
  }

  // Convert derived attacks to CombatantAction[]
  const actions: CombatantAction[] = derived.attacks.map((atk) => {
    const damage: CombatantActionDamage[] = atk.damage.terms.map((t, idx) => {
      const flat = idx === 0 ? atk.damage.flat.total : 0;
      const flatStr = flat > 0 ? `+${flat}` : flat < 0 ? `${flat}` : '';
      return {
        formula: `${t.dice.count}d${t.dice.sides}${flatStr}`,
        damageType: t.damageType ?? 'slashing',
        doublesOnCrit: t.doublesOnCrit,
        label: t.label,
      };
    });
    const toHit = atk.toHit
      ? auditableFromTotal(atk.toHit, character, {
          sourceId: atk.id,
          tooltipId: `combatant-${id}-attack-${atk.id}`,
        })
      : undefined;
    const rawAtk = character.attacks.find((a) => a.id === atk.id);
    const weaponId = rawAtk?.weapon ?? null;
    const isMagicWeapon = weaponId
      ? character.items.some((i) => i.id === weaponId && (i.rarity !== 'mundane' || i.effects.some((e) => e.type === 'attack' && e.profile.magicBonus > 0)))
      : false;
    return {
      id: atk.id,
      name: atk.name,
      kind: atk.kind,
      ...(toHit ? { toHit } : {}),
      ...(atk.kind === 'melee' ? { reachFt: 5 } : atk.kind === 'ranged' ? { rangeNormalFt: 80, rangeLongFt: 320 } : {}),
      ...(damage.length > 0 ? { damage } : {}),
      ...(atk.saveDc !== null ? { save: { ability: 'INT', dc: atk.saveDc } } : {}),
      ...(isMagicWeapon ? { isMagical: true } : {}),
      description: atk.note,
      tooltipId: `combatant-${id}-attack-${atk.id}`,
    };
  });

  // Champion expanded crit detection
  const fighterCls = character.classes?.find((c) => c.id === 'fighter');
  const isChampion = fighterCls && /champion/i.test(fighterCls.subclass ?? '');
  const critOn = isChampion && fighterCls.level >= 15 ? 18 : isChampion && fighterCls.level >= 3 ? 19 : 20;

  // Concentration
  const concSpellId = character.combat.concentration;
  const concSpell = concSpellId ? character.spells.find((s) => s.id === concSpellId) : null;
  const concentration: CombatantConcentration | null = concSpellId
    ? {
        spellId: concSpellId,
        spellName: concSpell?.name ?? concSpellId,
        pendingSave: character.combat.concentrationCheck
          ? { dc: character.combat.concentrationCheck.dc, damage: character.combat.concentrationCheck.damage }
          : null,
      }
    : null;

  const deathWardActive = character.combat.effects.some((e) => e.key === 'death-ward');
  const resistances: DamageTrait[] = derived.resistances.map((r) => ({
    type: r.damage,
    ...(r.sourceId ? { sourceId: r.sourceId } : {}),
    label: r.label,
  }));

  const traits: CombatantTrait[] = character.features.map((f) => ({
    id: f.id,
    name: f.name,
    text: f.brief || f.detail || '',
    tooltipId: f.ck ?? `feature-${f.id}`,
  }));

  const walk = derived.movement.walk;
  const hasSpellcasting = character.spells.length > 0 || Object.keys(slots).length > 0;
  const exhaustion = Math.max(0, Math.min(6, Math.floor(character.vitals.exhaustion))) as Combatant['exhaustion'];

  return {
    id,
    name: character.identity.name,
    kind: 'pc',
    side: opts?.side ?? 'party',
    size: inferCharacterSize(character),
    characterId: charId,
    portrait: character.identity.portrait ?? null,

    hp: Math.max(0, Math.floor(character.vitals.hp)),
    maxHp: Math.max(1, Math.floor(character.vitals.maxHp)),
    tempHp: Math.max(0, Math.floor(character.vitals.temp)),
    usesDeathSaves: true,
    deathSaves: {
      successes: character.vitals.deathSaves.successes,
      failures: character.vitals.deathSaves.failures,
      stable: character.vitals.deathSaves.successes >= DEATH_SAVE.pips && character.vitals.hp === 0,
      dead: character.vitals.deathSaves.failures >= DEATH_SAVE.pips || exhaustion >= EXHAUSTION.death,
    },
    exhaustion,

    ac,
    cover: numericCoverToLevel(character.combat.cover),
    shieldHeld: derived.ac.shieldHeld,
    hasCloakOfDisplacement: derived.cloak.present,
    displaced: derived.cloak.on,
    deathWardActive,

    damageResistances: resistances,
    damageImmunities: [],
    damageVulnerabilities: [],
    conditionImmunities: [],

    abilities,
    proficiencyBonus: derived.proficiencyBonus,
    saves,
    skills,
    initiativeBonus: auditableFromTotal(derived.initiative.bonus, character, {
      sourceId: id,
      tooltipId: `combatant-${id}-init`,
    }),
    initiativeAdvantage: derived.initiative.roll.mode === 'advantage',
    passives: {
      perception: auditableFromTotal(derived.passives.perception, character, { sourceId: id }),
      insight: auditableFromTotal(derived.passives.insight, character, { sourceId: id }),
      investigation: auditableFromTotal(derived.passives.investigation, character, { sourceId: id }),
    },
    speed: {
      walk,
      fly: derived.movement.fly,
      swim: 0,
      climb: 0,
      burrow: 0,
      hover: derived.movement.hover,
    },
    senses: derived.senses.map((s) => ({ sense: s.sense, range: s.range })),

    conditions: [...character.combat.conditions],
    grappledBy: null,
    concentration,
    economy: {
      actionUsed: character.combat.economy.action,
      bonusUsed: character.combat.economy.bonus,
      reactionUsed: character.combat.economy.reaction,
      sneakAttackUsed: character.combat.economy.sneakAttack,
      movementRemaining: walk,
      movementMax: walk,
      disengagedThisTurn: false,
      attackedTargetIdsThisTurn: [],
    },
    hidden: character.combat.selfStates.includes('hidden'),
    dodging: character.combat.selfStates.includes('dodging'),
    silenced: character.combat.selfStates.includes('silence'),
    critOn,
    elvenAccuracy: hasSpecial(facts, 'elven-accuracy'),
    hasFancyFootwork: characterHasFancyFootwork(character),
    hasSentinel: characterHasSentinelFeat(character),

    traits,
    actions,
    bonusActions: [],
    reactions: [],
    reactionAbilities: detectCharacterReactionAbilities(character),
    ...(hasSpellcasting
      ? {
          spellcasting: {
            ability: derived.spellcasting.ability,
            saveDc: auditableFromTotal(derived.spellcasting.saveDc, character, { sourceId: id }),
            attackBonus: auditableFromTotal(derived.spellcasting.attackBonus, character, { sourceId: id }),
            slots,
            spells: character.spells.filter((s) => s.known).map((s) => s.id),
          },
        }
      : {}),
    resources: character.resources.map((r) => {
      const dRes = derived.resources.find((dr) => dr.id === r.id);
      return {
        id: r.id,
        name: r.name,
        cur: r.cur,
        max: dRes?.max ?? (typeof r.max === 'number' ? r.max : derived.proficiencyBonus),
        recharge: r.recharge,
        ...(r.die !== undefined ? { die: r.die } : {}),
      };
    }),

    visibility: {
      hidden: opts?.hidden ?? false,
      hpVisibility: 'exact',
      acVisible: true,
    },
  };
}

/** Builds a unified `Combatant` from a `MonsterStatblock` with complete auditable AC, saves, skills, passives & actions. */
export function combatantFromStatblock(
  statblock: MonsterStatblock,
  opts?: {
    id?: string;
    name?: string;
    kind?: CombatantKind;
    side?: CombatantSide;
    hpMode?: 'avg' | 'roll';
    rng?: Rng;
    visibility?: Partial<CombatantVisibility>;
    usesDeathSaves?: boolean;
    gmNotes?: string;
    portrait?: string | null;
  },
): Combatant {
  const id = opts?.id ?? `foe-${statblock.id}`;
  const pb = crToProficiencyBonus(statblock.cr);

  let maxHp = Math.max(1, Math.floor(statblock.hp));
  if (opts?.hpMode === 'roll' && statblock.hitDice && opts.rng) {
    maxHp = Math.max(1, rollDiceFormula(statblock.hitDice, opts.rng).total);
  }

  const abilities = {} as Record<AbilityKey, { score: number; mod: number }>;
  for (const ab of ABILITY_KEYS) {
    const score = statblock.abilities[ab];
    abilities[ab] = { score, mod: abilityMod(score) };
  }

  const ac = makeAuditableValue(
    [
      {
        label: statblock.acNote ? `Armor (${statblock.acNote})` : 'Base AC',
        value: statblock.ac,
        sourceKind: 'statblock',
        sourceId: statblock.id,
      },
    ],
    {
      sourceId: id,
      tooltipId: `combatant-${id}-ac`,
      formula: statblock.acNote ? `${statblock.ac} (${statblock.acNote})` : String(statblock.ac),
    },
  );

  const saves = {} as Record<AbilityKey, AuditableValue>;
  for (const ab of ABILITY_KEYS) {
    const explicit = statblock.saves?.[ab];
    const mod = abilities[ab].mod;
    const parts =
      explicit !== undefined && explicit !== mod
        ? [
            { label: `${ab} mod`, value: mod, sourceKind: 'ability' as const, tooltipId: `ab-${ab}` },
            { label: 'Save Bonus', value: explicit - mod, sourceKind: 'statblock' as const, sourceId: statblock.id },
          ]
        : [{ label: `${ab} mod`, value: mod, sourceKind: 'ability' as const, tooltipId: `ab-${ab}` }];
    saves[ab] = makeAuditableValue(parts, { sourceId: id, tooltipId: `combatant-${id}-save-${ab}` });
  }

  const skills = {} as Record<SkillKey, AuditableValue>;
  for (const sk of SKILLS) {
    const explicit = statblock.skills?.[sk.key];
    const mod = abilities[sk.ability].mod;
    const parts =
      explicit !== undefined && explicit !== mod
        ? [
            { label: `${sk.ability} mod`, value: mod, sourceKind: 'ability' as const, tooltipId: `ab-${sk.ability}` },
            { label: 'Skill Bonus', value: explicit - mod, sourceKind: 'statblock' as const, sourceId: statblock.id },
          ]
        : [{ label: `${sk.ability} mod`, value: mod, sourceKind: 'ability' as const, tooltipId: `ab-${sk.ability}` }];
    skills[sk.key] = makeAuditableValue(parts, { sourceId: id, tooltipId: `combatant-${id}-skill-${sk.key}` });
  }

  const initiativeBonus = makeAuditableValue(
    [{ label: 'DEX mod', value: abilities.DEX.mod, sourceKind: 'ability', tooltipId: 'ab-DEX' }],
    { sourceId: id, tooltipId: `combatant-${id}-init` },
  );

  const percVal = statblock.senses?.passivePerception ?? 10 + skills.perception.total;
  const passives = {
    perception: makeAuditableValue(
      [
        { label: 'Base', value: 10, sourceKind: 'rule' },
        { label: 'Perception', value: percVal - 10, sourceKind: 'statblock', sourceId: statblock.id },
      ],
      { sourceId: id },
    ),
    insight: makeAuditableValue(
      [
        { label: 'Base', value: 10, sourceKind: 'rule' },
        { label: 'Insight', value: skills.insight.total, sourceKind: 'statblock', sourceId: statblock.id },
      ],
      { sourceId: id },
    ),
    investigation: makeAuditableValue(
      [
        { label: 'Base', value: 10, sourceKind: 'rule' },
        { label: 'Investigation', value: skills.investigation.total, sourceKind: 'statblock', sourceId: statblock.id },
      ],
      { sourceId: id },
    ),
  };

  const senses: Array<{ sense: string; range: number }> = [];
  if (statblock.senses?.darkvision) senses.push({ sense: 'Darkvision', range: statblock.senses.darkvision });
  if (statblock.senses?.blindsight) senses.push({ sense: 'Blindsight', range: statblock.senses.blindsight });
  if (statblock.senses?.tremorsense) senses.push({ sense: 'Tremorsense', range: statblock.senses.tremorsense });
  if (statblock.senses?.truesight) senses.push({ sense: 'Truesight', range: statblock.senses.truesight });

  const traits: CombatantTrait[] = (statblock.traits ?? []).map((t) => ({
    ...t,
    tooltipId: t.tooltipId ?? `combatant-${id}-trait-${t.id}`,
  }));

  const actions = (statblock.actions ?? []).map((a) => normalizeStatblockAction(a, id));
  const bonusActions = (statblock.bonusActions ?? []).map((a) => normalizeStatblockAction(a, id));
  const reactions = (statblock.reactions ?? []).map((a) => normalizeStatblockAction(a, id));
  const legendaryActions = statblock.legendaryActions
    ? statblock.legendaryActions.actions.map((a) => normalizeStatblockAction(a, id))
    : undefined;
  const lairActions = statblock.lairActions
    ? {
        initiative: statblock.lairActions.initiative,
        actions: statblock.lairActions.actions.map((a) => normalizeStatblockAction(a, id)),
        lastUsedActionId: null,
      }
    : undefined;

  let spellcasting: CombatantSpellcasting | undefined;
  if (statblock.spellcasting) {
    const sc = statblock.spellcasting;
    const slots: Record<string, { cur: number; max: number }> = {};
    for (const [lv, count] of Object.entries(sc.slots ?? {})) {
      slots[lv] = { cur: count, max: count };
    }
    spellcasting = {
      ability: sc.ability,
      saveDc: makeAuditableValue(
        [{ label: 'Spell Save DC', value: sc.saveDc, sourceKind: 'statblock', sourceId: statblock.id }],
        { sourceId: id },
      ),
      attackBonus: makeAuditableValue(
        [{ label: 'Spell Attack', value: sc.attackBonus, sourceKind: 'statblock', sourceId: statblock.id }],
        { sourceId: id },
      ),
      slots,
      spells: [...(sc.spells ?? []), ...(sc.atWill ?? [])],
    };
  }

  const walk = statblock.speed.walk;
  const shieldHeld = /\bshield\b/i.test(statblock.acNote ?? '');

  return {
    id,
    name: opts?.name ?? statblock.name,
    kind: opts?.kind ?? 'monster',
    side: opts?.side ?? 'hostile',
    size: statblock.size,
    statblockId: statblock.id,
    portrait: opts?.portrait ?? null,
    cr: statblock.cr,
    xp: statblock.xp,

    hp: maxHp,
    maxHp,
    tempHp: 0,
    usesDeathSaves: opts?.usesDeathSaves ?? false,
    deathSaves: { successes: 0, failures: 0, stable: false, dead: false },
    exhaustion: 0,

    ac,
    cover: 'none',
    shieldHeld,
    hasCloakOfDisplacement: false,
    displaced: false,
    deathWardActive: false,

    damageResistances: (statblock.damageResistances ?? []).map((t) => ({ ...t })),
    damageImmunities: (statblock.damageImmunities ?? []).map((t) => ({ ...t })),
    damageVulnerabilities: (statblock.damageVulnerabilities ?? []).map((t) => ({ ...t })),
    conditionImmunities: [...(statblock.conditionImmunities ?? [])],

    abilities,
    proficiencyBonus: pb,
    saves,
    skills,
    initiativeBonus,
    initiativeAdvantage: false,
    passives,
    speed: {
      walk,
      fly: statblock.speed.fly ?? 0,
      swim: statblock.speed.swim ?? 0,
      climb: statblock.speed.climb ?? 0,
      burrow: statblock.speed.burrow ?? 0,
      hover: statblock.speed.hover ?? false,
    },
    senses,

    conditions: [],
    grappledBy: null,
    concentration: null,
    economy: {
      actionUsed: false,
      bonusUsed: false,
      reactionUsed: false,
      sneakAttackUsed: false,
      movementRemaining: walk,
      movementMax: walk,
      disengagedThisTurn: false,
      attackedTargetIdsThisTurn: [],
    },
    hidden: opts?.visibility?.hidden ?? false,
    dodging: false,
    silenced: false,
    critOn: 20,
    elvenAccuracy: false,

    traits,
    actions,
    bonusActions,
    reactions,
    reactionAbilities: [...(statblock.reactionAbilities ?? [])],
    ...(statblock.legendaryActions
      ? { legendaryPool: { cur: statblock.legendaryActions.perRound, max: statblock.legendaryActions.perRound } }
      : {}),
    ...(legendaryActions ? { legendaryActions } : {}),
    ...(lairActions ? { lairActions } : {}),
    ...(spellcasting ? { spellcasting } : {}),
    resources: [],

    visibility: {
      hidden: opts?.visibility?.hidden ?? false,
      hpVisibility: opts?.visibility?.hpVisibility ?? 'bloodied',
      acVisible: opts?.visibility?.acVisible ?? false,
    },
    ...(opts?.gmNotes !== undefined ? { gmNotes: opts.gmNotes } : {}),
  };
}

// -----------------------------------------------------------------------------
// Pure 2014–2023 RAW Combatant Rule Functions (Collision-Free Names)
// -----------------------------------------------------------------------------

export interface DamageApplicationInput {
  amount: number;
  damageType?: DamageType;
  isMagical?: boolean;
  isSilvered?: boolean;
  isAdamantine?: boolean;
  isCrit?: boolean;
  isMeleeWithin5ft?: boolean;
  nonLethal?: boolean;
  flatReduction?: number;
  uncannyDodgeHalve?: boolean;
  ignoreResistance?: boolean;
  ignoreImmunity?: boolean;
}

export interface DamageApplicationOptions {
  /** Strict 2014 PHB RAW default is `false` (dropping to 0 HP breaks concentration). */
  zeroHpKeepsConcentration?: boolean;
  deathWardTriggerLeavesCloakOn?: boolean;
}

export interface DamageApplicationOutcome {
  combatant: Combatant;
  rawDamage: number;
  finalDamage: number;
  immune: boolean;
  resisted: boolean;
  vulnerable: boolean;
  uncannyDodged: boolean;
  tempAbsorbed: number;
  hpLost: number;
  droppedToZero: boolean;
  instantDeath: boolean;
  deathWardTriggered: boolean;
  deathSaveFailuresAdded: number;
  cloakSnapped: boolean;
  concentrationDropped: boolean;
  concentrationSaveDc: number | null;
}

function qualifierMatches(trait: DamageTrait, input: DamageApplicationInput): boolean {
  if (trait.type !== 'all' && trait.type !== input.damageType) return false;
  switch (trait.qualifier) {
    case undefined:
      return true;
    case 'nonmagical':
      return !input.isMagical;
    case 'non-silvered':
      return !input.isMagical && !input.isSilvered;
    case 'non-adamantine':
      return !input.isMagical && !input.isAdamantine;
  }
}

/**
 * Applies damage to a `Combatant` following exact 2014 PHB p.197–198 order:
 * flat reduction -> immunity -> resistance (once) -> vulnerability (once) -> Uncanny Dodge halve ->
 * 0-HP death save / massive damage -> temp HP soak -> HP loss -> Death Ward -> massive damage instant death ->
 * Cloak of Displacement suppression -> Concentration drop / auto-DC (`max(10, floor(dmg/2))`).
 */
export function applyDamageToCombatant(
  combatant: Combatant,
  input: DamageApplicationInput,
  opts?: DamageApplicationOptions,
): DamageApplicationOutcome {
  const rawDamage = Math.max(0, Math.floor(input.amount));
  const zeroHpKeepsConc = opts?.zeroHpKeepsConcentration ?? false;

  const baseNoOp: DamageApplicationOutcome = {
    combatant,
    rawDamage,
    finalDamage: 0,
    immune: false,
    resisted: false,
    vulnerable: false,
    uncannyDodged: false,
    tempAbsorbed: 0,
    hpLost: 0,
    droppedToZero: false,
    instantDeath: false,
    deathWardTriggered: false,
    deathSaveFailuresAdded: 0,
    cloakSnapped: false,
    concentrationDropped: false,
    concentrationSaveDc: null,
  };

  if (rawDamage === 0) return baseNoOp;

  let dmg = Math.max(0, rawDamage - Math.max(0, Math.floor(input.flatReduction ?? 0)));
  if (dmg === 0) return baseNoOp;

  const isImmune =
    !input.ignoreImmunity &&
    combatant.damageImmunities.some((t) => qualifierMatches(t, input));
  if (isImmune) {
    return { ...baseNoOp, immune: true };
  }

  const isResistant =
    !input.ignoreResistance &&
    combatant.damageResistances.some((t) => qualifierMatches(t, input));
  const isVulnerable = combatant.damageVulnerabilities.some((t) => qualifierMatches(t, input));

  if (isResistant) dmg = Math.floor(dmg / 2);
  if (isVulnerable) dmg = dmg * 2;
  const uncannyDodged = Boolean(input.uncannyDodgeHalve);
  if (uncannyDodged) dmg = Math.floor(dmg / 2);

  if (dmg <= 0) {
    return {
      ...baseNoOp,
      resisted: isResistant,
      vulnerable: isVulnerable,
      uncannyDodged,
    };
  }

  const next: Combatant = {
    ...combatant,
    deathSaves: { ...combatant.deathSaves },
    conditions: [...combatant.conditions],
    concentration: combatant.concentration ? { ...combatant.concentration } : null,
  };

  const effMax = effectiveMaxHp(next);
  let tempAbsorbed = 0;
  let hpLost = 0;
  let droppedToZero = false;
  let instantDeath = false;
  let deathWardTriggered = false;
  let deathSaveFailuresAdded = 0;
  let cloakSnapped = false;
  let concentrationDropped = false;
  let concentrationSaveDc: number | null = null;

  // Temp HP absorbs damage FIRST even at 0 HP (2014 PHB p. 198)
  tempAbsorbed = Math.min(next.tempHp, dmg);
  next.tempHp -= tempAbsorbed;
  const remaining = dmg - tempAbsorbed;

  // Already at 0 HP branch (PHB p. 197-198)
  if (next.hp === 0 && next.usesDeathSaves && !next.deathSaves.dead) {
    if (remaining > 0) {
      const autoCrit =
        Boolean(input.isMeleeWithin5ft) &&
        (next.conditions.includes('unconscious') || next.conditions.includes('paralyzed'));
      const effectiveCrit = Boolean(input.isCrit) || autoCrit;

      if (remaining >= effMax) {
        instantDeath = true;
        next.deathSaves.dead = true;
        next.deathSaves.stable = false;
        next.deathSaves.failures = DEATH_SAVE.pips;
        deathSaveFailuresAdded = DEATH_SAVE.pips - combatant.deathSaves.failures;
      } else {
        const add = effectiveCrit ? 2 : 1;
        next.deathSaves.stable = false;
        const before = next.deathSaves.failures;
        next.deathSaves.failures = Math.min(DEATH_SAVE.pips, before + add);
        deathSaveFailuresAdded = next.deathSaves.failures - before;
        if (next.deathSaves.failures >= DEATH_SAVE.pips) {
          next.deathSaves.dead = true;
        }
      }
    }

    if (dmg > 0 && next.hasCloakOfDisplacement && next.displaced) {
      next.displaced = false;
      cloakSnapped = true;
    }

    if (next.concentration && dmg > 0) {
      if (!zeroHpKeepsConc) {
        next.concentration = null;
        concentrationDropped = true;
      } else {
        concentrationSaveDc = concentrationDc(dmg);
        next.concentration = {
          ...next.concentration,
          pendingSave: { dc: concentrationSaveDc, damage: dmg },
        };
      }
    }

    return {
      combatant: next,
      rawDamage,
      finalDamage: dmg,
      immune: false,
      resisted: isResistant,
      vulnerable: isVulnerable,
      uncannyDodged,
      tempAbsorbed,
      hpLost: 0,
      droppedToZero: false,
      instantDeath,
      deathWardTriggered: false,
      deathSaveFailuresAdded,
      cloakSnapped,
      concentrationDropped,
      concentrationSaveDc,
    };
  }

  // Normal damage path: remaining damage after Temp HP hits real HP
  const leftover = Math.max(0, remaining - next.hp);
  hpLost = Math.min(next.hp, remaining);
  next.hp = Math.max(0, next.hp - remaining);

  if (next.hp === 0 && combatant.hp > 0) {
    if (next.deathWardActive) {
      next.hp = 1;
      next.deathWardActive = false;
      deathWardTriggered = true;
    } else {
      droppedToZero = true;
      if (leftover >= effMax && !input.nonLethal) {
        instantDeath = true;
        next.deathSaves.dead = true;
        next.deathSaves.stable = false;
        next.deathSaves.failures = DEATH_SAVE.pips;
      } else if (!next.usesDeathSaves) {
        if (input.nonLethal) {
          if (!next.conditions.includes('unconscious')) next.conditions.push('unconscious');
          next.deathSaves.stable = true;
        } else {
          next.deathSaves.dead = true;
        }
      } else {
        if (!next.conditions.includes('unconscious')) next.conditions.push('unconscious');
        next.deathSaves.stable = Boolean(input.nonLethal);
      }
    }
  }

  // Cloak of Displacement suppression
  if (dmg > 0 && next.hasCloakOfDisplacement && next.displaced) {
    if (!(deathWardTriggered && opts?.deathWardTriggerLeavesCloakOn)) {
      next.displaced = false;
      cloakSnapped = true;
    }
  }

  // Concentration check / auto-drop at 0 HP
  if (next.concentration && dmg > 0) {
    if (next.hp === 0 && !zeroHpKeepsConc) {
      next.concentration = null;
      concentrationDropped = true;
    } else {
      concentrationSaveDc = concentrationDc(dmg);
      next.concentration = {
        ...next.concentration,
        pendingSave: { dc: concentrationSaveDc, damage: dmg },
      };
    }
  }

  return {
    combatant: next,
    rawDamage,
    finalDamage: dmg,
    immune: false,
    resisted: isResistant,
    vulnerable: isVulnerable,
    uncannyDodged,
    tempAbsorbed,
    hpLost,
    droppedToZero,
    instantDeath,
    deathWardTriggered,
    deathSaveFailuresAdded,
    cloakSnapped,
    concentrationDropped,
    concentrationSaveDc,
  };
}

export interface HealingOutcome {
  combatant: Combatant;
  healed: number;
  revivedFromZero: boolean;
  warnings: RuleWarning[];
}

export function applyHealingToCombatant(
  combatant: Combatant,
  amount: number,
  opts?: { allowOverride?: boolean; healingKeepsDeathSavePips?: boolean },
): HealingOutcome {
  const healAmt = Math.max(0, Math.floor(amount));
  const warnings: RuleWarning[] = [];

  if (combatant.deathSaves.dead) {
    if (!opts?.allowOverride) {
      return {
        combatant,
        healed: 0,
        revivedFromZero: false,
        warnings: [
          {
            code: 'heal-dead-combatant',
            text: `${combatant.name} is dead; standard healing cannot restore HP without resurrection or GM override.`,
            severity: 'warning',
          },
        ],
      };
    }
    warnings.push({
      code: 'heal-dead-override',
      text: `GM override healed dead combatant ${combatant.name}.`,
      severity: 'warning',
    });
  }

  if (healAmt === 0) return { combatant, healed: 0, revivedFromZero: false, warnings };

  const effMax = effectiveMaxHp(combatant);
  const wasAtZero = combatant.hp === 0;
  const nextHp = Math.min(effMax, combatant.hp + healAmt);
  const healed = Math.max(0, nextHp - combatant.hp);
  const revivedFromZero = wasAtZero && nextHp > 0;

  const next: Combatant = {
    ...combatant,
    hp: nextHp,
    deathSaves: revivedFromZero && !opts?.healingKeepsDeathSavePips
      ? { successes: 0, failures: 0, stable: false, dead: false }
      : { ...combatant.deathSaves, ...(opts?.allowOverride && nextHp > 0 ? { dead: false } : {}) },
    conditions: revivedFromZero
      ? combatant.conditions.filter((id) => id !== 'unconscious')
      : [...combatant.conditions],
  };

  return { combatant: next, healed, revivedFromZero, warnings };
}

/** Sets Temp HP respecting 2014 PHB non-stacking rule (keeps higher unless `replace: true` or `amount === 0`). */
export function setCombatantTempHp(
  combatant: Combatant,
  amount: number,
  opts?: { replace?: boolean },
): Combatant {
  const clean = Math.max(0, Math.floor(amount));
  const nextTemp = clean === 0 || opts?.replace ? clean : Math.max(combatant.tempHp, clean);
  if (nextTemp === combatant.tempHp) return combatant;
  return { ...combatant, tempHp: nextTemp };
}

export function setCombatantCover(combatant: Combatant, cover: CoverLevel): Combatant {
  if (combatant.cover === cover) return combatant;
  return { ...combatant, cover };
}

export function setCombatantExhaustion(combatant: Combatant, level: number): Combatant {
  const clamped = Math.max(0, Math.min(6, Math.floor(level))) as Combatant['exhaustion'];
  const effMax = clamped >= EXHAUSTION.halfMaxHp ? Math.max(1, Math.floor(combatant.maxHp / 2)) : combatant.maxHp;
  const deadByExhaustion = clamped >= EXHAUSTION.death;
  const nextHp = deadByExhaustion ? 0 : Math.min(combatant.hp, effMax);

  return {
    ...combatant,
    exhaustion: clamped,
    hp: nextHp,
    displaced: clamped >= EXHAUSTION.speedZero ? false : combatant.displaced,
    deathSaves: deadByExhaustion
      ? { ...combatant.deathSaves, dead: true, stable: false, failures: DEATH_SAVE.pips }
      : { ...combatant.deathSaves },
  };
}

export interface DeathSaveOutcome {
  combatant: Combatant;
  rolled: boolean;
  d20: number | null;
  total: number | null;
  verdict: 'skipped' | 'nat20-revived' | 'nat1-two-failures' | 'success' | 'stabilized' | 'failure' | 'dead';
  warnings: RuleWarning[];
}

export function applyDeathSaveRoll(
  combatant: Combatant,
  rng: Rng,
  opts?: { bonus?: number; mode?: D20Mode; allowOverride?: boolean },
): DeathSaveOutcome {
  const warnings: RuleWarning[] = [];
  if (combatant.deathSaves.dead || combatant.deathSaves.stable || combatant.hp > 0) {
    if (!opts?.allowOverride) {
      return {
        combatant,
        rolled: false,
        d20: null,
        total: null,
        verdict: 'skipped',
        warnings: [
          {
            code: 'death-save-locked',
            text: `${combatant.name} does not need a death save (HP ${combatant.hp}, stable=${combatant.deathSaves.stable}, dead=${combatant.deathSaves.dead}).`,
            severity: 'info',
          },
        ],
      };
    }
    warnings.push({ code: 'death-save-override', text: 'Death save rolled via override.', severity: 'warning' });
  }

  const mode = opts?.mode ?? (combatant.exhaustion >= EXHAUSTION.attackSaveDisadvantage ? 'disadvantage' : 'normal');
  const roll = rollCombatantD20(opts?.bonus ?? 0, mode, rng);

  const next: Combatant = {
    ...combatant,
    deathSaves: { ...combatant.deathSaves },
    conditions: [...combatant.conditions],
  };

  if (roll.isNat20) {
    next.hp = 1;
    next.deathSaves = { successes: 0, failures: 0, stable: false, dead: false };
    next.conditions = next.conditions.filter((id) => id !== 'unconscious');
    return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'nat20-revived', warnings };
  }

  if (roll.isNat1) {
    next.deathSaves.failures = Math.min(DEATH_SAVE.pips, next.deathSaves.failures + DEATH_SAVE.natural1Failures);
    if (next.deathSaves.failures >= DEATH_SAVE.pips) {
      next.deathSaves.dead = true;
      return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'dead', warnings };
    }
    return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'nat1-two-failures', warnings };
  }

  if (roll.total >= DEATH_SAVE.dc) {
    next.deathSaves.successes = Math.min(DEATH_SAVE.pips, next.deathSaves.successes + 1);
    if (next.deathSaves.successes >= DEATH_SAVE.pips) {
      next.deathSaves.stable = true;
      return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'stabilized', warnings };
    }
    return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'success', warnings };
  }

  next.deathSaves.failures = Math.min(DEATH_SAVE.pips, next.deathSaves.failures + 1);
  if (next.deathSaves.failures >= DEATH_SAVE.pips) {
    next.deathSaves.dead = true;
    return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'dead', warnings };
  }
  return { combatant: next, rolled: true, d20: roll.kept, total: roll.total, verdict: 'failure', warnings };
}

export interface ContestedCheckOptions {
  shoveMode?: 'prone' | 'push';
  defenderSkill?: 'athletics' | 'acrobatics';
  attackerMode?: D20Mode;
  defenderMode?: D20Mode;
  allowOverride?: boolean;
}

export interface ContestedCheckOutcome {
  ok: boolean;
  succeeded: boolean;
  kind: 'grapple' | 'shove';
  shoveMode?: 'prone' | 'push';
  attackerSkill: 'athletics';
  defenderSkill: 'athletics' | 'acrobatics';
  attackerRoll: number;
  attackerTotal: number;
  defenderRoll: number;
  defenderTotal: number;
  attacker: Combatant;
  defender: Combatant;
  pushedFeet: number;
  warnings: RuleWarning[];
  error?: string;
}

/**
 * Resolves 2014 PHB p.195 Grapple or Shove contested check:
 * Size limit (`targetSize <= attackerSize + 1`), Athletics vs higher/chosen Athletics/Acrobatics,
 * exhaustion Lv1+ check disadvantage, strict-exceed tie rule (`attackerTotal > defenderTotal`).
 */
export function resolveContestedCheck(
  attacker: Combatant,
  defender: Combatant,
  kind: 'grapple' | 'shove',
  rng: Rng,
  opts?: ContestedCheckOptions,
): ContestedCheckOutcome {
  const warnings: RuleWarning[] = [];
  const shoveMode = kind === 'shove' ? (opts?.shoveMode ?? 'prone') : undefined;

  const atkSizeIdx = SIZE_ORDER.indexOf(attacker.size);
  const defSizeIdx = SIZE_ORDER.indexOf(defender.size);
  if (defSizeIdx > atkSizeIdx + 1) {
    const msg = `${defender.name} (${defender.size}) is more than one size larger than ${attacker.name} (${attacker.size}).`;
    if (!opts?.allowOverride) {
      return {
        ok: false,
        succeeded: false,
        kind,
        ...(shoveMode ? { shoveMode } : {}),
        attackerSkill: 'athletics',
        defenderSkill: 'athletics',
        attackerRoll: 0,
        attackerTotal: 0,
        defenderRoll: 0,
        defenderTotal: 0,
        attacker,
        defender,
        pushedFeet: 0,
        warnings,
        error: msg,
      };
    }
    warnings.push({ code: 'grapple-size-limit', text: `Override: ${msg}`, source: 'PHB p. 195', severity: 'warning' });
  }

  const defSkill: 'athletics' | 'acrobatics' =
    opts?.defenderSkill ??
    (defender.skills.acrobatics.total > defender.skills.athletics.total ? 'acrobatics' : 'athletics');

  const atkMode: D20Mode =
    opts?.attackerMode ??
    (attacker.exhaustion >= EXHAUSTION.checkDisadvantage || attacker.conditions.includes('poisoned')
      ? 'disadvantage'
      : 'normal');
  const defMode: D20Mode =
    opts?.defenderMode ??
    (defender.exhaustion >= EXHAUSTION.checkDisadvantage || defender.conditions.includes('poisoned')
      ? 'disadvantage'
      : 'normal');

  const atkRoll = rollCombatantD20(attacker.skills.athletics.total, atkMode, rng);
  const defRoll = rollCombatantD20(defender.skills[defSkill].total, defMode, rng);

  // PHB p.174 contested tie rule: attacker must strictly exceed defender to change status quo
  const succeeded = atkRoll.total > defRoll.total;
  let nextDefender = defender;
  let pushedFeet = 0;

  if (succeeded) {
    if (kind === 'grapple') {
      if (defender.conditionImmunities.includes('grappled')) {
        warnings.push({
          code: 'condition-immune-grappled',
          text: `${defender.name} is immune to the Grappled condition.`,
          severity: 'warning',
        });
      } else {
        const conds = defender.conditions.includes('grappled')
          ? defender.conditions
          : [...defender.conditions, 'grappled' as const];
        nextDefender = { ...defender, conditions: conds, grappledBy: attacker.id };
      }
    } else if (shoveMode === 'prone') {
      if (defender.conditionImmunities.includes('prone')) {
        warnings.push({
          code: 'condition-immune-prone',
          text: `${defender.name} is immune to the Prone condition.`,
          severity: 'warning',
        });
      } else {
        const conds = defender.conditions.includes('prone')
          ? defender.conditions
          : [...defender.conditions, 'prone' as const];
        nextDefender = { ...defender, conditions: conds };
      }
    } else {
      pushedFeet = 5;
    }
  }

  return {
    ok: true,
    succeeded,
    kind,
    ...(shoveMode ? { shoveMode } : {}),
    attackerSkill: 'athletics',
    defenderSkill: defSkill,
    attackerRoll: atkRoll.kept,
    attackerTotal: atkRoll.total,
    defenderRoll: defRoll.kept,
    defenderTotal: defRoll.total,
    attacker,
    defender: nextDefender,
    pushedFeet,
    warnings,
  };
}

export function applyShortRestToCombatant(
  combatant: Combatant,
  opts?: { hitDieHeal?: number; songOfRestHeal?: number },
): Combatant {
  const healAmt = Math.max(0, Math.floor(opts?.hitDieHeal ?? 0)) + Math.max(0, Math.floor(opts?.songOfRestHeal ?? 0));
  const healed = healAmt > 0 ? applyHealingToCombatant(combatant, healAmt).combatant : combatant;
  const spd = effectiveSpeed(healed);
  return {
    ...healed,
    resources: healed.resources.map((r) => (r.recharge === 'short' ? { ...r, cur: r.max } : r)),
    economy: {
      actionUsed: false,
      bonusUsed: false,
      reactionUsed: false,
      sneakAttackUsed: false,
      movementRemaining: spd.walk,
      movementMax: spd.walk,
      disengagedThisTurn: false,
      attackedTargetIdsThisTurn: [],
    },
  };
}

export function applyLongRestToCombatant(combatant: Combatant): Combatant {
  const nextExhaustion = Math.max(0, combatant.exhaustion - 1) as Combatant['exhaustion'];
  const effMax =
    nextExhaustion >= EXHAUSTION.halfMaxHp ? Math.max(1, Math.floor(combatant.maxHp / 2)) : combatant.maxHp;

  const nextSpellcasting = combatant.spellcasting
    ? {
        ...combatant.spellcasting,
        slots: Object.fromEntries(
          Object.entries(combatant.spellcasting.slots).map(([lv, s]) => [lv, { cur: s.max, max: s.max }]),
        ),
      }
    : undefined;

  const restoreActions = (list: CombatantAction[]): CombatantAction[] =>
    list.map((a) => ({
      ...a,
      ...(a.recharge ? { recharge: { ...a.recharge, ready: true } } : {}),
      ...(a.usesPerDay ? { usesPerDay: { cur: a.usesPerDay.max, max: a.usesPerDay.max } } : {}),
    }));

  const nextBase: Combatant = {
    ...combatant,
    hp: effMax,
    tempHp: 0,
    exhaustion: nextExhaustion,
    deathSaves: { successes: 0, failures: 0, stable: false, dead: false },
    conditions: combatant.conditions.filter((c) => c !== 'unconscious'),
    concentration: null,
    deathWardActive: false,
    displaced: combatant.hasCloakOfDisplacement,
    resources: combatant.resources.map((r) =>
      r.recharge === 'short' || r.recharge === 'long' || r.recharge === 'dawn' ? { ...r, cur: r.max } : r,
    ),
    actions: restoreActions(combatant.actions),
    bonusActions: restoreActions(combatant.bonusActions),
    reactions: restoreActions(combatant.reactions),
    ...(combatant.legendaryPool ? { legendaryPool: { cur: combatant.legendaryPool.max, max: combatant.legendaryPool.max } } : {}),
    ...(nextSpellcasting ? { spellcasting: nextSpellcasting } : {}),
  };

  const spd = effectiveSpeed(nextBase);
  nextBase.economy = {
    actionUsed: false,
    bonusUsed: false,
    reactionUsed: false,
    sneakAttackUsed: false,
    movementRemaining: spd.walk,
    movementMax: spd.walk,
    disengagedThisTurn: false,
    attackedTargetIdsThisTurn: [],
  };

  return nextBase;
}

/** Deterministic Recharge d6 helper re-exported for Turn Clock. */
export function rollRechargeDie(rng: Rng, minFace: number): { roll: number; recharged: boolean } {
  const roll = rollDie(rng, 6);
  return { roll, recharged: roll >= minFace };
}
