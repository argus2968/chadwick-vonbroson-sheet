/**
 * Strict Zod v4 (`4.6.7`) Schema for Schema v4 `Campaign` with bidirectional compile-time type lock,
 * `parseCampaign()`, `createCampaign()`, and `migrateToCampaignV4()`.
 * 100% pure ES2023 TypeScript.
 */
import { z } from 'zod';
import { forgeCharacter } from '../character/model/catalog/expanded5e';
import { characterSchema, itemSchema, parseCharacter } from '../character/model/schema';
import { importJson } from '../character/store/persistence';
import type { AbilityKey, Character, ProfRank, SkillKey } from '../character/model/types';
import { createEmptyWorldMemory } from '../memory/world';
import type { Scene } from '../spatial/types';
import {
  CAMPAIGN_COMMAND_TYPES,
  CAMPAIGN_SCHEMA_VERSION,
} from './types';
import type {
  Campaign,
  CampaignCommand,
  CampaignSettings,
  Coins,
} from './types';

const abilityKeySchema = z.enum(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
const skillKeySchema = z.enum([
  'acrobatics',
  'animal-handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight-of-hand',
  'stealth',
  'survival',
]);
const conditionIdSchema = z.enum([
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'surprised',
  'unconscious',
]);
const damageTypeSchema = z.enum([
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
]);
const rechargeSchema = z.enum(['short', 'long', 'dawn', 'dusk', 'manual']);
const themeSchema = z.enum(['dark', 'paper', 'grimoire', 'vellum']);
const territorySchema = z.enum(['heal', 'arcane', 'defence', 'offence', 'tempo']);
const d20ModeSchema = z.enum(['normal', 'advantage', 'disadvantage', 'elven-accuracy']);

const auditablePartSchema = z.object({
  label: z.string(),
  value: z.number(),
  sourceId: z.string().optional(),
  sourceKind: z
    .enum(['item', 'feature', 'spell', 'ability', 'proficiency', 'state', 'rule', 'manual', 'statblock', 'effect'])
    .optional(),
  tooltipId: z.string().optional(),
});

const auditableValueSchema = z.object({
  total: z.number(),
  parts: z.array(auditablePartSchema),
  sourceId: z.string().optional(),
  tooltipId: z.string().optional(),
  formula: z.string().optional(),
});

const ruleWarningSchema = z.object({
  code: z.string(),
  text: z.string(),
  source: z.string().optional(),
  recordId: z.string().optional(),
  id: z.string().optional(),
  severity: z.enum(['warning', 'info']).optional(),
});

const reactionIdSchema = z.enum([
  'shield',
  'uncanny-dodge',
  'absorb-elements',
  'counterspell',
  'silvery-barbs',
  'cutting-words',
  'sentinel',
  'deflect-missiles',
  'protection',
]);

const eligibleReactionSchema = z.object({
  combatantId: z.string(),
  heroId: z.string().optional(),
  combatantName: z.string(),
  reactionId: reactionIdSchema,
  reactionName: z.string(),
  eligible: z.boolean(),
  canOverride: z.boolean(),
  verdict: z.string(),
  summary: z.string(),
  tooltipId: z.string(),
  territory: territorySchema,
  sourceLabel: z.string().optional(),
  minSlotLevel: z.number().optional(),
  maxSlotLevel: z.number().optional(),
  warnings: z.array(ruleWarningSchema),
});

export const coinsSchema = z.object({
  cp: z.number().min(0),
  sp: z.number().min(0),
  ep: z.number().min(0),
  gp: z.number().min(0),
  pp: z.number().min(0),
});

export const campaignSettingsSchema = z.object({
  flanking: z.boolean(),
  crunchyCrits: z.boolean(),
  hpRule: z.enum(['average', 'rolled', 'max']),
  encumbrance: z.enum(['none', 'standard', 'variant']),
  aiAutoApprove: z.boolean(),
  allowPlayerOverrides: z.boolean(),
  defaultTheme: themeSchema,
  zeroHpKeepsConcentration: z.boolean().optional(),
  healingKeepsDeathSavePips: z.boolean().optional(),
});

const damageTraitSchema = z.object({
  type: z.union([damageTypeSchema, z.literal('all')]),
  qualifier: z.enum(['nonmagical', 'non-silvered', 'non-adamantine']).optional(),
  sourceId: z.string().optional(),
  label: z.string().optional(),
});

const combatantActionDamageSchema = z.object({
  formula: z.string(),
  damageType: damageTypeSchema,
  doublesOnCrit: z.boolean().optional(),
  label: z.string().optional(),
});

const combatantActionSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['melee', 'ranged', 'spell', 'save', 'multiattack', 'utility']),
  toHit: auditableValueSchema.optional(),
  reachFt: z.number().optional(),
  rangeNormalFt: z.number().optional(),
  rangeLongFt: z.number().optional(),
  damage: z.array(combatantActionDamageSchema).optional(),
  save: z.object({ ability: abilityKeySchema, dc: z.number(), halfOnSuccess: z.boolean().optional() }).optional(),
  critOn: z.number().optional(),
  isMagical: z.boolean().optional(),
  isSilvered: z.boolean().optional(),
  isAdamantine: z.boolean().optional(),
  multiattack: z
    .object({
      text: z.string(),
      sequence: z.array(z.object({ actionId: z.string(), count: z.number().int().min(1) })),
    })
    .optional(),
  recharge: z.object({ min: z.number().int(), max: z.number().int(), ready: z.boolean() }).optional(),
  usesPerDay: z.object({ cur: z.number().int(), max: z.number().int() }).optional(),
  legendaryCost: z.number().int().min(1).optional(),
  description: z.string().optional(),
  tooltipId: z.string().optional(),
});

const combatantTraitSchema = z.object({
  id: z.string(),
  name: z.string(),
  text: z.string(),
  tooltipId: z.string().optional(),
});

const exhaustionLevelSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);

const coverLevelSchema = z.enum(['none', 'half', 'three-quarters', 'total']);

export const combatantSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['pc', 'monster', 'npc', 'summon', 'mount']),
  side: z.enum(['party', 'hostile', 'neutral']),
  size: z.enum(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']),
  characterId: z.string().optional(),
  statblockId: z.string().optional(),
  portrait: z.string().nullable().optional(),
  cr: z.number().optional(),
  xp: z.number().optional(),

  hp: z.number().min(0),
  maxHp: z.number().min(1),
  tempHp: z.number().min(0),
  usesDeathSaves: z.boolean(),
  deathSaves: z.object({
    successes: z.number().int().min(0).max(3),
    failures: z.number().int().min(0).max(3),
    stable: z.boolean(),
    dead: z.boolean(),
  }),
  exhaustion: exhaustionLevelSchema,

  ac: auditableValueSchema,
  cover: coverLevelSchema,
  shieldHeld: z.boolean(),
  hasCloakOfDisplacement: z.boolean(),
  displaced: z.boolean(),
  deathWardActive: z.boolean(),

  damageResistances: z.array(damageTraitSchema),
  damageImmunities: z.array(damageTraitSchema),
  damageVulnerabilities: z.array(damageTraitSchema),
  conditionImmunities: z.array(conditionIdSchema),

  abilities: z.record(abilityKeySchema, z.object({ score: z.number(), mod: z.number() })),
  proficiencyBonus: z.number(),
  saves: z.record(abilityKeySchema, auditableValueSchema),
  skills: z.record(skillKeySchema, auditableValueSchema),
  initiativeBonus: auditableValueSchema,
  initiativeAdvantage: z.boolean(),
  passives: z.object({
    perception: auditableValueSchema,
    insight: auditableValueSchema,
    investigation: auditableValueSchema,
  }),
  speed: z.object({
    walk: z.number(),
    fly: z.number(),
    swim: z.number(),
    climb: z.number(),
    burrow: z.number(),
    hover: z.boolean(),
  }),
  senses: z.array(z.object({ sense: z.string(), range: z.number() })),

  conditions: z.array(conditionIdSchema),
  grappledBy: z.string().nullable().optional(),
  concentration: z
    .object({
      spellId: z.string(),
      spellName: z.string(),
      pendingSave: z.object({ dc: z.number(), damage: z.number() }).nullable().optional(),
    })
    .nullable(),
  economy: z.object({
    actionUsed: z.boolean(),
    bonusUsed: z.boolean(),
    reactionUsed: z.boolean(),
    sneakAttackUsed: z.boolean(),
    movementRemaining: z.number(),
    movementMax: z.number(),
    disengagedThisTurn: z.boolean().optional(),
    attackedTargetIdsThisTurn: z.array(z.string()).optional(),
  }),
  hidden: z.boolean(),
  dodging: z.boolean(),
  silenced: z.boolean(),
  critOn: z.number().int().min(2).max(20),
  elvenAccuracy: z.boolean(),
  hasFancyFootwork: z.boolean().optional(),
  hasSentinel: z.boolean().optional(),

  traits: z.array(combatantTraitSchema),
  actions: z.array(combatantActionSchema),
  bonusActions: z.array(combatantActionSchema),
  reactions: z.array(combatantActionSchema),
  reactionAbilities: z.array(reactionIdSchema),
  legendaryPool: z.object({ cur: z.number().int().min(0), max: z.number().int().min(0) }).optional(),
  legendaryActions: z.array(combatantActionSchema).optional(),
  lairActions: z
    .object({
      initiative: z.number(),
      actions: z.array(combatantActionSchema),
      lastUsedActionId: z.string().nullable().optional(),
    })
    .optional(),
  spellcasting: z
    .object({
      ability: abilityKeySchema,
      saveDc: auditableValueSchema,
      attackBonus: auditableValueSchema,
      slots: z.record(z.string(), z.object({ cur: z.number().int().min(0), max: z.number().int().min(0) })),
      spells: z.array(z.string()),
    })
    .optional(),
  resources: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      cur: z.number(),
      max: z.number(),
      recharge: rechargeSchema,
      die: z.number().optional(),
    }),
  ),

  visibility: z.object({
    hidden: z.boolean(),
    hpVisibility: z.enum(['exact', 'bloodied', 'hidden']),
    acVisible: z.boolean(),
  }),
  gmNotes: z.string().optional(),
});

const encounterTimedEffectSchema = z.object({
  id: z.string(),
  name: z.string(),
  sourceId: z.string().nullable(),
  sourceName: z.string().optional(),
  targetId: z.string(),
  visibility: z.enum(['party', 'gm']).optional(),
  condition: conditionIdSchema.optional(),
  acBonus: z.number().optional(),
  resistance: z.union([damageTypeSchema, z.literal('all')]).optional(),
  concentration: z.boolean().optional(),
  expiryTrigger: z.enum([
    'start_of_source_turn',
    'end_of_source_turn',
    'start_of_target_turn',
    'end_of_target_turn',
    'concentration',
    'manual',
  ]),
  remainingRounds: z.number().int().optional(),
  appliedRound: z.number().int(),
  appliedTurnIndex: z.number().int(),
  tooltipId: z.string().optional(),
  note: z.string().optional(),
});

const initiativeEntrySchema = z.object({
  combatantId: z.string(),
  initiative: z.number(),
  dexMod: z.number(),
  tieBreaker: z.number().optional(),
  kind: z.enum(['pc', 'monster', 'npc', 'summon', 'mount']).optional(),
  isLairAction: z.boolean().optional(),
  label: z.string().optional(),
});

const combatantTurnFlagsSchema = z.object({
  dashed: z.boolean().optional(),
  aimed: z.boolean().optional(),
  dodging: z.boolean().optional(),
  attackedThisTurn: z.boolean().optional(),
  helpedBy: z.array(z.string()).optional(),
});

const inferredAcBoundsSchema = z.object({
  lo: z.number().int().optional(),
  hi: z.number().int().optional(),
  known: z.boolean().optional(),
});

const encounterStatsSchema = z.object({
  dealt: z.number().int().min(0),
  taken: z.number().int().min(0),
  crits: z.number().int().min(0),
  kills: z.array(z.string()),
  nat20Die: z.boolean(),
  rounds: z.number().int().min(1),
});

const combatMarkSchema = z.object({
  seq: z.number().int().min(0),
  type: z.string(),
  frac: z.number().min(0),
  crit: z.boolean(),
});

export const combatTrackerSchema = z.object({
  boomingTargetOf: z.record(z.string(), z.string()),
  mindSliverPenalty: z.record(z.string(), z.boolean()),
  moveRemainingFt: z.record(z.string(), z.number().int().min(0)),
  turnFlags: z.record(z.string(), combatantTurnFlagsSchema),
  revealTier: z.record(z.string(), z.union([z.literal(0), z.literal(1), z.literal(2)])),
  inferredAc: z.record(z.string(), inferredAcBoundsSchema),
  reactionAvailable: z.record(z.string(), z.boolean()),
  blessedIds: z.array(z.string()),
  itemUses: z.record(z.string(), z.record(z.string(), z.number().int().min(0))),
  notches: z.record(z.string(), z.number().int().min(0)),
  yieldedIds: z.array(z.string()),
  marksByCombatant: z.record(z.string(), z.array(combatMarkSchema)).optional(),
  outByCombatant: z.record(z.string(), z.enum(['dead', 'fled', 'yielded'])).optional(),
  zoneStands: z.record(z.string(), z.string()).optional(),
  stats: encounterStatsSchema,
});

export const encounterSchema = z.object({
  id: z.string(),
  name: z.string(),
  active: z.boolean(),
  round: z.number().int().min(1),
  turnIndex: z.number().int().min(0),
  order: z.array(initiativeEntrySchema),
  combatants: z.record(z.string(), combatantSchema),
  timedEffects: z.array(encounterTimedEffectSchema),
  skipDeadMonsters: z.boolean(),
  gmNotes: z.string().optional(),
  tracker: combatTrackerSchema.optional(),
});

// Spatial & Scene Schemas
const rangeBandSchema = z.enum(['engaged', 'near', 'far', 'distant']);

const spatialHazardSchema = z.object({
  name: z.string(),
  damageFormula: z.string().optional(),
  damageType: damageTypeSchema.optional(),
  saveAbility: abilityKeySchema.optional(),
  saveDc: z.number().optional(),
  note: z.string().optional(),
});

const spatialZoneSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  elevation: z.number(),
  terrain: z.enum(['normal', 'difficult', 'hazard']),
  light: z.enum(['bright', 'dim', 'darkness']),
  defaultCover: coverLevelSchema.optional(),
  hazard: spatialHazardSchema.optional(),
  pos: z.object({ x: z.number(), y: z.number() }).optional(),
  visibility: z.enum(['party', 'gm']),
  gmNotes: z.string().optional(),
});

const spatialEdgeSchema = z.object({
  id: z.string(),
  fromZoneId: z.string(),
  toZoneId: z.string(),
  kind: z.enum(['open', 'difficult', 'door', 'locked', 'hazard', 'elevation']),
  bidirectional: z.boolean(),
  label: z.string().optional(),
  dc: z.number().optional(),
  hazard: spatialHazardSchema.optional(),
  hidden: z.boolean().optional(),
  gmNotes: z.string().optional(),
});

const preservedZoneGraphSchema = z.object({
  zones: z.record(z.string(), spatialZoneSchema),
  edges: z.array(spatialEdgeSchema),
  combatantZones: z.record(z.string(), z.string()),
});

export const spatialStateSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('theater'),
    bands: z.record(z.string(), rangeBandSchema),
    positions: z.record(
      z.string(),
      z.object({
        band: rangeBandSchema,
        engagedWith: z.array(z.string()),
        cover: coverLevelSchema,
        elevation: z.number(),
      }),
    ),
    preservedZones: preservedZoneGraphSchema.optional(),
  }),
  z.object({
    mode: z.literal('zones'),
    zones: z.record(z.string(), spatialZoneSchema),
    edges: z.array(spatialEdgeSchema),
    placements: z.record(
      z.string(),
      z.object({
        zoneId: z.string(),
        engagedWith: z.array(z.string()),
        cover: coverLevelSchema,
        elevation: z.number(),
      }),
    ),
  }),
  z.object({
    mode: z.literal('grid'),
    gridMeta: z.object({ cellFeet: z.number(), width: z.number(), height: z.number() }),
    placements: z.record(
      z.string(),
      z.object({
        x: z.number(),
        y: z.number(),
        elevation: z.number().optional(),
        cover: coverLevelSchema.optional(),
        engagedWith: z.array(z.string()).optional(),
      }),
    ),
    preservedZones: preservedZoneGraphSchema.optional(),
  }),
]);

const sceneMoodSchema = z.enum(['calm', 'tavern', 'tense', 'combat', 'dread', 'stealth', 'arcane', 'triumph']);
const lightingTempSchema = z.enum(['warm', 'neutral', 'cool', 'crimson', 'arcane']);

export const sceneSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  description: z.string(),
  mood: sceneMoodSchema,
  lightingTemp: lightingTempSchema,
  ambientHint: z.string().nullable().optional(),
  spatial: spatialStateSchema,
  visibility: z.enum(['party', 'gm']),
  gmNotes: z.string().optional(),
});

// WorldMemory & Chronicle Schemas
const memoryVisibilitySchema = z.enum(['party', 'gm']);
const dialogueMoodSchema = z.enum([
  'neutral',
  'friendly',
  'alarmed',
  'hostile',
  'menacing',
  'mysterious',
  'triumphant',
  'sorrowful',
]);
const npcDispositionSchema = z.enum(['ally', 'friendly', 'neutral', 'suspicious', 'hostile']);
const memoryEntityKindSchema = z.enum(['npc', 'faction', 'location', 'quest', 'recap', 'ruling']);

export const worldMemorySchema = z.object({
  npcs: z.record(
    z.string(),
    z.object({
      id: z.string(),
      name: z.string(),
      title: z.string().optional(),
      species: z.string().optional(),
      role: z.string().optional(),
      disposition: npcDispositionSchema,
      mood: dialogueMoodSchema,
      bustSeed: z.string().optional(),
      portraitUrl: z.string().nullable().optional(),
      publicBio: z.string(),
      gmSecrets: z.string().optional(),
      gmNotes: z.string().optional(),
      factionIds: z.array(z.string()).optional(),
      locationId: z.string().nullable().optional(),
      combatantId: z.string().nullable().optional(),
      tags: z.array(z.string()).optional(),
      visibility: memoryVisibilitySchema,
      updatedAt: z.number(),
    }),
  ),
  factions: z.record(
    z.string(),
    z.object({
      id: z.string(),
      name: z.string(),
      summary: z.string(),
      disposition: npcDispositionSchema,
      gmSecrets: z.string().optional(),
      gmNotes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      visibility: memoryVisibilitySchema,
      updatedAt: z.number(),
    }),
  ),
  locations: z.record(
    z.string(),
    z.object({
      id: z.string(),
      name: z.string(),
      region: z.string().optional(),
      description: z.string(),
      gmSecrets: z.string().optional(),
      gmNotes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      visibility: memoryVisibilitySchema,
      updatedAt: z.number(),
    }),
  ),
  quests: z.record(
    z.string(),
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.enum(['active', 'completed', 'failed', 'rumor']),
      summary: z.string(),
      pinned: z.boolean().optional(),
      objectives: z.array(
        z.object({
          id: z.string(),
          text: z.string(),
          done: z.boolean(),
          visibility: memoryVisibilitySchema,
        }),
      ),
      gmSecrets: z.string().optional(),
      gmNotes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      visibility: memoryVisibilitySchema,
      updatedAt: z.number(),
    }),
  ),
  recaps: z.record(
    z.string(),
    z.object({
      id: z.string(),
      sessionNumber: z.number().int(),
      title: z.string(),
      summary: z.string(),
      gmNotes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      visibility: memoryVisibilitySchema,
      createdAt: z.number(),
    }),
  ),
  rulings: z.record(
    z.string(),
    z.object({
      id: z.string(),
      title: z.string(),
      ruling: z.string(),
      source: z.string().optional(),
      gmNotes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      visibility: memoryVisibilitySchema,
      updatedAt: z.number(),
    }),
  ),
  relationships: z.array(
    z.object({
      id: z.string(),
      fromId: z.string(),
      fromKind: memoryEntityKindSchema,
      toId: z.string(),
      toKind: memoryEntityKindSchema,
      label: z.string(),
      visibility: memoryVisibilitySchema,
      gmNotes: z.string().optional(),
    }),
  ),
});

const chronicleEntrySchema = z.object({
  id: z.string(),
  at: z.number(),
  kind: z.enum([
    'narration',
    'npc_dialogue',
    'whisper',
    'scene_shift',
    'combat',
    'roll',
    'secret_roll',
    'loot',
    'ruling',
    'system',
  ]),
  visibility: z.enum(['party', 'gm', 'whisper']),
  recipientHeroIds: z.array(z.string()).optional(),
  speaker: z.string().optional(),
  npcId: z.string().optional(),
  combatantId: z.string().optional(),
  mood: dialogueMoodSchema.optional(),
  text: z.string(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

// Prompts & Pending AI Actions
const promptResponseSchema = z.object({
  id: z.string(),
  at: z.number(),
  heroId: z.string(),
  combatantId: z.string().optional(),
  action: z.enum(['reaction', 'pass', 'roll', 'choose']),
  reactionId: reactionIdSchema.optional(),
  slotLevel: z.number().int().optional(),
  rollTotal: z.number().optional(),
  d20s: z.array(z.number()).optional(),
  choiceId: z.string().optional(),
  verdict: z.string().optional(),
  note: z.string().optional(),
});

const promptBaseShape = {
  id: z.string(),
  createdAt: z.number(),
  status: z.enum(['open', 'resolved', 'dismissed']),
  visibility: z.enum(['party', 'gm']),
  privateToTargets: z.boolean().optional(),
  title: z.string(),
  description: z.string().optional(),
  targetHeroIds: z.array(z.string()),
  targetCombatantIds: z.array(z.string()),
  eligibleReactions: z.array(eligibleReactionSchema),
  responses: z.array(promptResponseSchema),
  gmNotes: z.string().optional(),
};

export const tablePromptSchema = z.discriminatedUnion('kind', [
  z.object({
    ...promptBaseShape,
    kind: z.literal('incoming_attack'),
    attackerId: z.string().nullable(),
    attackerName: z.string(),
    targetId: z.string(),
    targetName: z.string(),
    attackName: z.string(),
    attackKind: z.enum(['melee', 'ranged', 'spell']),
    attackRoll: z.number(),
    toHitBonus: z.number().optional(),
    isCrit: z.boolean(),
    isMagicMissile: z.boolean().optional(),
    pendingDamage: z.number(),
    damageType: damageTypeSchema,
    isMagical: z.boolean().optional(),
    isSilvered: z.boolean().optional(),
    isAdamantine: z.boolean().optional(),
    applied: z.boolean().optional(),
  }),
  z.object({
    ...promptBaseShape,
    kind: z.literal('saving_throw'),
    sourceId: z.string().nullable().optional(),
    sourceName: z.string().optional(),
    ability: abilityKeySchema,
    dc: z.number().optional(),
    dcVisible: z.boolean().optional(),
    halfOnSuccess: z.boolean().optional(),
    damageFormula: z.string().optional(),
    damageType: damageTypeSchema.optional(),
    onFailEffect: z.string().optional(),
  }),
  z.object({
    ...promptBaseShape,
    kind: z.literal('skill_check'),
    skill: skillKeySchema.optional(),
    ability: abilityKeySchema,
    dc: z.number().optional(),
    dcVisible: z.boolean().optional(),
    stakes: z.string().optional(),
  }),
  z.object({
    ...promptBaseShape,
    kind: z.literal('concentration_save'),
    combatantId: z.string(),
    spellId: z.string(),
    spellName: z.string(),
    damageTaken: z.number(),
    dc: z.number(),
  }),
  z.object({
    ...promptBaseShape,
    kind: z.literal('choice'),
    options: z.array(z.object({ id: z.string(), label: z.string(), description: z.string().optional() })),
    allowMultiple: z.boolean().optional(),
  }),
]);

const pendingAiActionSchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  toolName: z.string(),
  summary: z.string(),
  args: z.record(z.string(), z.unknown()),
  status: z.enum(['pending', 'approved', 'edited', 'rejected']),
  clientId: z.string().optional(),
  decidedAt: z.number().optional(),
  decidedBy: z.string().optional(),
  rejectionReason: z.string().optional(),
});

// Event Log, Domain Events & Patches
const vfxSignatureSchema = z.enum([
  'melee',
  'thunder',
  'fire',
  'psychic',
  'arcane',
  'shield',
  'heal',
  'crit',
  'miss',
  'damage-taken',
  'cloak-snap',
  'stealth',
  'rest',
  'mod-spark',
]);

const rechargeRollSchema = z.object({
  combatantId: z.string(),
  actionId: z.string(),
  actionName: z.string(),
  roll: z.number(),
  needed: z.number(),
  recharged: z.boolean(),
});

const domainEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('combat:attack'),
    visibility: z.enum(['party', 'gm']),
    attackerId: z.string(),
    attackerName: z.string(),
    targetId: z.string(),
    targetIds: z.array(z.string()),
    attackName: z.string(),
    vfxSignature: vfxSignatureSchema,
    rollMode: d20ModeSchema,
    d20s: z.array(z.number()),
    keptD20: z.number(),
    toHitBonus: z.number(),
    attackTotal: z.number(),
    targetAc: z.number().optional(),
    isHit: z.boolean(),
    isCrit: z.boolean(),
    isMiss: z.boolean(),
    isNat1: z.boolean(),
    damagePopped: z.number(),
    damageType: damageTypeSchema,
    damageBreakdown: z
      .array(
        z.object({
          formula: z.string(),
          rolls: z.array(z.number()),
          total: z.number(),
          damageType: damageTypeSchema,
        }),
      )
      .optional(),
    hitStop: z.boolean(),
    cloakSnapped: z.boolean().optional(),
    reactionTriggers: z.array(eligibleReactionSchema),
    promptId: z.string().optional(),
    concentrationPromptId: z.string().optional(),
    originNormalized: z.object({ x: z.number(), y: z.number() }).optional(),
    seed: z.number().optional(),
  }),
  z.object({
    kind: z.literal('combat:check'),
    visibility: z.enum(['party', 'gm']),
    combatantId: z.string(),
    combatantName: z.string(),
    checkKind: z.enum(['ability', 'skill', 'save', 'death_save', 'grapple', 'shove', 'concentration']),
    label: z.string(),
    rollMode: d20ModeSchema,
    d20s: z.array(z.number()),
    keptD20: z.number(),
    bonus: z.number(),
    total: z.number(),
    dc: z.number().optional(),
    passed: z.boolean().optional(),
    targetId: z.string().optional(),
    targetTotal: z.number().optional(),
  }),
  z.object({
    kind: z.literal('combat:secret_check'),
    visibility: z.literal('gm'),
    combatantId: z.string().optional(),
    heroId: z.string().optional(),
    label: z.string(),
    d20s: z.array(z.number()),
    bonus: z.number(),
    total: z.number(),
    dc: z.number().optional(),
    passiveTarget: z.number().optional(),
    margin: z.number().optional(),
    passed: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('combat:damage'),
    visibility: z.enum(['party', 'gm']),
    targetId: z.string(),
    targetName: z.string(),
    damagePopped: z.number(),
    damageType: damageTypeSchema,
    vfxSignature: vfxSignatureSchema,
    hitStop: z.boolean(),
    droppedToZero: z.boolean(),
    instantDeath: z.boolean(),
    cloakSnapped: z.boolean(),
    concentrationPromptId: z.string().optional(),
  }),
  z.object({
    kind: z.literal('combat:heal'),
    visibility: z.enum(['party', 'gm']),
    targetId: z.string(),
    targetName: z.string(),
    healed: z.number(),
    revivedFromZero: z.boolean(),
    vfxSignature: vfxSignatureSchema,
  }),
  z.object({
    kind: z.literal('combat:turn_advanced'),
    visibility: z.enum(['party', 'gm']),
    round: z.number(),
    activeCombatantId: z.string().nullable(),
    isLairActionTurn: z.boolean(),
    expiredEffectNames: z.array(z.string()),
    publicExpiredEffectNames: z.array(z.string()).optional(),
    rechargeRolls: z.array(rechargeRollSchema),
    deathSaveDue: z.boolean(),
  }),
  z.object({
    kind: z.literal('spatial:moved'),
    visibility: z.enum(['party', 'gm']),
    combatantId: z.string(),
    fromZoneId: z.string().nullable().optional(),
    toZoneId: z.string().nullable().optional(),
    fromBand: rangeBandSchema.nullable().optional(),
    toBand: rangeBandSchema.nullable().optional(),
    opportunityAttackProvokers: z.array(z.string()),
    hazardTriggered: spatialHazardSchema.nullable().optional(),
  }),
  z.object({
    kind: z.literal('prompt:pushed'),
    visibility: z.enum(['party', 'gm']),
    promptId: z.string(),
    promptKind: z.enum(['incoming_attack', 'saving_throw', 'skill_check', 'concentration_save', 'choice']),
    title: z.string(),
    targetHeroIds: z.array(z.string()),
    reactionCount: z.number(),
    privateToTargets: z.boolean().optional(),
    attackerId: z.string().nullable().optional(),
    attackerName: z.string().optional(),
    combatantId: z.string().optional(),
  }),
  z.object({
    kind: z.literal('prompt:resolved'),
    visibility: z.enum(['party', 'gm']),
    promptId: z.string(),
    responderHeroId: z.string(),
    reactionId: reactionIdSchema.optional(),
    verdict: z.string(),
    vfxSignature: vfxSignatureSchema.optional(),
    privateToTargets: z.boolean().optional(),
    targetHeroIds: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal('cinema:dialogue'),
    visibility: z.enum(['party', 'gm']),
    entryId: z.string(),
    speaker: z.string(),
    npcId: z.string().optional(),
    mood: dialogueMoodSchema,
    text: z.string(),
    bustSeed: z.string().optional(),
    portraitUrl: z.string().nullable().optional(),
  }),
  z.object({
    kind: z.literal('cinema:scene'),
    visibility: z.enum(['party', 'gm']),
    sceneId: z.string(),
    title: z.string(),
    subtitle: z.string().optional(),
    mood: sceneMoodSchema,
    lightingTemp: lightingTempSchema,
    ambientHint: z.string().nullable().optional(),
  }),
  z.object({
    kind: z.literal('cinema:whisper'),
    visibility: z.literal('whisper'),
    recipientHeroIds: z.array(z.string()),
    entryId: z.string(),
    speaker: z.string(),
    text: z.string(),
    mood: dialogueMoodSchema,
  }),
  z.object({
    kind: z.literal('loot:granted'),
    visibility: z.enum(['party', 'gm']),
    xp: z.number().optional(),
    milestoneLevelUp: z.boolean().optional(),
    coins: coinsSchema.partial().optional(),
    itemNames: z.array(z.string()),
    levelUpEligibleHeroIds: z.array(z.string()),
  }),
  z.object({
    kind: z.literal('co_dm:updated'),
    visibility: z.literal('gm'),
    actionId: z.string(),
    status: z.enum(['pending', 'approved', 'edited', 'rejected']),
    toolName: z.string(),
  }),
]);

const actionActorSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('gm'), name: z.string().optional() }),
  z.object({ role: z.literal('ai-gm'), name: z.string().optional(), clientId: z.string().optional() }),
  z.object({ role: z.literal('player'), heroId: z.string(), playerName: z.string().optional() }),
  z.object({ role: z.literal('system') }),
]);

const campaignPatchSchema = z.object({
  op: z.enum(['add', 'remove', 'replace']),
  path: z.array(z.union([z.string(), z.number()])),
  value: z.unknown().optional(),
});

function isValidCampaignCommandObject(val: unknown): val is CampaignCommand {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const rec = val as Record<string, unknown>;
  if (typeof rec.type !== 'string') return false;
  if (!CAMPAIGN_COMMAND_TYPES.has(rec.type as CampaignCommand['type'])) return false;
  if (rec.type === 'batch:execute') {
    if (!Array.isArray(rec.commands)) return false;
    return rec.commands.every((sub) => isValidCampaignCommandObject(sub));
  }
  return true;
}

const campaignCommandSchema = z.custom<CampaignCommand>(
  (v) => isValidCampaignCommandObject(v),
  { message: 'Expected a valid CampaignCommand object with a recognized `type`.' },
);

const campaignEventSchema = z.object({
  id: z.string(),
  seq: z.number().int().min(1),
  at: z.number(),
  actor: actionActorSchema,
  command: campaignCommandSchema,
  visibility: z.enum(['party', 'gm', 'whisper']),
  recipientHeroIds: z.array(z.string()).optional(),
  summary: z.string(),
  publicSummary: z.string().optional(),
  warnings: z.array(ruleWarningSchema).optional(),
  emittedEvents: z.array(domainEventSchema),
  forwardPatches: z.array(campaignPatchSchema),
  inversePatches: z.array(campaignPatchSchema),
  rngDraws: z.array(z.number()).optional(),
});

export const campaignSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  schemaVersion: z.literal(CAMPAIGN_SCHEMA_VERSION),
  system: z.literal('dnd5e-2014'),
  createdAt: z.number(),
  updatedAt: z.number(),
  settings: campaignSettingsSchema,
  party: z.record(z.string(), characterSchema),
  partyStash: z.object({
    coins: coinsSchema,
    items: z.array(itemSchema),
  }),
  scenes: z.record(z.string(), sceneSchema),
  activeSceneId: z.string().min(1),
  encounter: encounterSchema.nullable(),
  worldMemory: worldMemorySchema,
  chronicle: z.array(chronicleEntrySchema),
  pendingPrompts: z.array(tablePromptSchema),
  pendingAiActions: z.array(pendingAiActionSchema),
  homebrewPackId: z.string().optional(),
  eventLog: z.array(campaignEventSchema),
  undoCursor: z.number().int().min(0),
  lastEventSeq: z.number().int().min(0).optional(),
});

// Compile-time bidirectional schema-to-type lock (matches character/model/schema.ts:617-621)
type SchemaOut = z.infer<typeof campaignSchema>;
type Assert<T extends true> = T;
type IsAssignable<A, B> = [A] extends [B] ? true : false;
export type _CampaignSchemaMatchesType = Assert<IsAssignable<SchemaOut, Campaign>>;
export type _CampaignTypeMatchesSchema = Assert<IsAssignable<Campaign, SchemaOut>>;

export type CampaignParseResult = { ok: true; campaign: Campaign } | { ok: false; errors: string[] };

/** Strictly validates unknown data as a Schema v4 `Campaign`. Never throws. */
export function parseCampaign(raw: unknown): CampaignParseResult {
  const res = campaignSchema.safeParse(raw);
  if (res.success) {
    return { ok: true, campaign: res.data as Campaign };
  }
  return {
    ok: false,
    errors: res.error.issues
      .slice(0, 20)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

export function defaultCampaignSettings(overrides?: Partial<CampaignSettings>): CampaignSettings {
  return {
    flanking: false,
    crunchyCrits: false,
    hpRule: 'average',
    encumbrance: 'none',
    aiAutoApprove: false,
    allowPlayerOverrides: true,
    defaultTheme: 'grimoire',
    zeroHpKeepsConcentration: false,
    healingKeepsDeathSavePips: false,
    ...overrides,
  };
}

export function emptyCoins(): Coins {
  return { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
}

export interface CreateCampaignOptions {
  id?: string;
  name: string;
  now?: number;
  settings?: Partial<CampaignSettings>;
  party?: Record<string, Character>;
  initialScene?: Scene;
  homebrewPackId?: string;
}

function coercePartyMember(raw: unknown): Character | null {
  const direct = parseCharacter(raw);
  if (direct.ok) return direct.character;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const asLegacy = importJson(JSON.stringify(raw));
  if (asLegacy.ok) return asLegacy.character;

  const idObj =
    obj.identity && typeof obj.identity === 'object' && !Array.isArray(obj.identity)
      ? (obj.identity as Record<string, unknown>)
      : {};
  const name =
    (typeof idObj.name === 'string' && idObj.name.trim()) ||
    (typeof obj.name === 'string' && obj.name.trim()) ||
    '';
  if (!name) return null;

  const rawClasses = Array.isArray(idObj.classes)
    ? idObj.classes
    : Array.isArray(obj.classes)
      ? obj.classes
      : [];
  const classes = rawClasses
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => ({
      className:
        (typeof c.className === 'string' && c.className.trim()) ||
        (typeof c.name === 'string' && c.name.trim()) ||
        'Fighter',
      level: Math.max(1, Math.min(20, Math.round(Number(c.level) || 1))),
      ...(typeof c.subclass === 'string' && c.subclass.trim() ? { subclass: c.subclass.trim() } : {}),
    }));
  if (classes.length === 0) {
    const lv = typeof obj.level === 'number' && Number.isFinite(obj.level) ? Math.max(1, Math.min(20, Math.round(obj.level))) : 1;
    classes.push({ className: 'Fighter', level: lv });
  }

  const abRaw =
    obj.abilities && typeof obj.abilities === 'object' && !Array.isArray(obj.abilities)
      ? (obj.abilities as Record<string, unknown>)
      : {};
  const abVal = (k: AbilityKey): number => {
    const v = abRaw[k] ?? abRaw[k.toLowerCase()];
    const n = typeof v === 'number' ? v : typeof v === 'object' && v !== null ? Number((v as { score?: unknown }).score) : NaN;
    return Number.isFinite(n) ? Math.max(1, Math.min(30, Math.round(n))) : 10;
  };
  const abilities: Record<AbilityKey, number> = {
    STR: abVal('STR'),
    DEX: abVal('DEX'),
    CON: abVal('CON'),
    INT: abVal('INT'),
    WIS: abVal('WIS'),
    CHA: abVal('CHA'),
  };

  const profRaw =
    obj.proficiencies && typeof obj.proficiencies === 'object' && !Array.isArray(obj.proficiencies)
      ? (obj.proficiencies as Record<string, unknown>)
      : {};
  const skillRanks: Partial<Record<SkillKey, ProfRank>> = {};
  if (profRaw.skills && typeof profRaw.skills === 'object' && !Array.isArray(profRaw.skills)) {
    for (const [sk, r] of Object.entries(profRaw.skills as Record<string, unknown>)) {
      const n = Number(r);
      if (n === 1 || n === 2) skillRanks[sk as SkillKey] = n;
    }
  }

  const forged = forgeCharacter({
    name,
    alignment: typeof idObj.alignment === 'string' ? idObj.alignment : undefined,
    customRace: typeof idObj.race === 'string' && idObj.race.trim() ? idObj.race.trim() : 'Human',
    customBackground: typeof idObj.background === 'string' && idObj.background.trim() ? idObj.background.trim() : 'Folk Hero',
    classes,
    abilities,
    skillRanks,
    walkSpeedOverride:
      obj.speed && typeof obj.speed === 'object' && typeof (obj.speed as { walk?: unknown }).walk === 'number'
        ? (obj.speed as { walk: number }).walk
        : undefined,
    portrait:
      typeof obj.portraitUrl === 'string'
        ? obj.portraitUrl
        : typeof idObj.portrait === 'string'
          ? idObj.portrait
          : undefined,
  });

  const hpObj = obj.hp && typeof obj.hp === 'object' ? (obj.hp as Record<string, unknown>) : undefined;
  if (hpObj) {
    const maxHp = Math.max(1, Math.round(Number(hpObj.max) || forged.vitals.maxHp));
    const curHp = Math.max(0, Math.min(maxHp, Math.round(hpObj.current !== undefined ? Number(hpObj.current) : maxHp)));
    const temp = Math.max(0, Math.round(Number(hpObj.temp) || 0));
    forged.vitals.maxHp = maxHp;
    forged.vitals.hp = curHp;
    forged.vitals.temp = temp;
  }

  if (Array.isArray(profRaw.saves)) {
    const validSaves = profRaw.saves.filter((s): s is AbilityKey =>
      typeof s === 'string' && ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].includes(s),
    );
    if (validSaves.length > 0) forged.proficiencies.saves = validSaves;
  }

  const check = parseCharacter(forged);
  return check.ok ? check.character : null;
}

/** Creates a clean, Zod-valid Schema v4 `Campaign`. */
export function createCampaign(opts: CreateCampaignOptions): Campaign {
  const now = opts.now ?? Date.now();
  const slug = opts.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'campaign';
  const id = opts.id ?? `camp-${slug}-${now}`;

  const party: Record<string, Character> = {};
  if (opts.party) {
    for (const [hid, heroVal] of Object.entries(opts.party)) {
      party[hid] = coercePartyMember(heroVal) ?? heroVal;
    }
  }

  const defaultScene: Scene = opts.initialScene ?? {
    id: 'scene-opening',
    title: opts.name,
    description: 'The table gathers as the adventure begins.',
    mood: 'calm',
    lightingTemp: 'warm',
    ambientHint: null,
    spatial: {
      mode: 'theater',
      bands: {},
      positions: {},
    },
    visibility: 'party',
  };

  return {
    id,
    name: opts.name,
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    system: 'dnd5e-2014',
    createdAt: now,
    updatedAt: now,
    settings: defaultCampaignSettings(opts.settings),
    party,
    partyStash: { coins: emptyCoins(), items: [] },
    scenes: { [defaultScene.id]: defaultScene },
    activeSceneId: defaultScene.id,
    encounter: null,
    worldMemory: createEmptyWorldMemory(),
    chronicle: [],
    pendingPrompts: [],
    pendingAiActions: [],
    ...(opts.homebrewPackId ? { homebrewPackId: opts.homebrewPackId } : {}),
    eventLog: [],
    undoCursor: 0,
    lastEventSeq: 0,
  };
}

/**
 * Migrates unknown raw data (an existing Schema v4 Campaign, a partial Campaign object,
 * a Schema v3 Character, or a Legacy v1/v2 Character save) into a strictly valid Schema v4 `Campaign`.
 */
export function migrateToCampaignV4(
  raw: unknown,
  opts?: { now?: number; defaultName?: string; campaignId?: string },
): CampaignParseResult {
  const now = opts?.now ?? Date.now();

  // 1. Already a valid Schema v4 Campaign
  const direct = parseCampaign(raw);
  if (direct.ok) return direct;

  // 2. Single Schema v3 Character -> wrap in a fresh Campaign
  const asChar = parseCharacter(raw);
  if (asChar.ok) {
    const hero = asChar.character;
    const heroSlug = hero.identity.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hero';
    const camp = createCampaign({
      id: opts?.campaignId ?? `camp-${heroSlug}`,
      name: opts?.defaultName ?? `${hero.identity.name}'s Campaign`,
      now,
      party: { [`hero-${heroSlug}`]: hero },
    });
    return parseCampaign(camp);
  }

  // 3. Legacy v1/v2 Character save -> migrate via `importJson` then wrap
  if (raw && typeof raw === 'object') {
    const legacy = importJson(JSON.stringify(raw));
    if (legacy.ok) {
      const hero = legacy.character;
      const heroSlug = hero.identity.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hero';
      const camp = createCampaign({
        id: opts?.campaignId ?? `camp-${heroSlug}`,
        name: opts?.defaultName ?? `${hero.identity.name}'s Campaign`,
        now,
        party: { [`hero-${heroSlug}`]: hero },
      });
      return parseCampaign(camp);
    }
  }

  // 4. Partial / older-version Campaign-like object -> normalize defaults and validate
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const hasCampaignSignals =
      typeof obj.name === 'string' &&
      ('party' in obj || 'scenes' in obj || 'worldMemory' in obj || 'schemaVersion' in obj);
    if (hasCampaignSignals) {
      const base = createCampaign({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : opts?.campaignId ?? 'camp-migrated',
        name: (obj.name as string).trim() || opts?.defaultName || 'Migrated Campaign',
        now,
      });

      const migratedParty: Record<string, Character> = {};
      if (obj.party && typeof obj.party === 'object' && !Array.isArray(obj.party)) {
        for (const [hid, hVal] of Object.entries(obj.party as Record<string, unknown>)) {
          const coerced = coercePartyMember(hVal);
          if (coerced) migratedParty[hid] = coerced;
        }
      }

      const rawSettings =
        obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
          ? (obj.settings as Partial<CampaignSettings>)
          : undefined;

      const candidate = {
        ...base,
        createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
        updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : now,
        settings: defaultCampaignSettings(rawSettings),
        party: migratedParty,
        partyStash:
          obj.partyStash && typeof obj.partyStash === 'object' ? obj.partyStash : base.partyStash,
        scenes:
          obj.scenes && typeof obj.scenes === 'object' && Object.keys(obj.scenes as object).length > 0
            ? obj.scenes
            : base.scenes,
        activeSceneId:
          typeof obj.activeSceneId === 'string' && obj.activeSceneId.trim()
            ? obj.activeSceneId
            : base.activeSceneId,
        encounter: obj.encounter ?? null,
        worldMemory:
          obj.worldMemory && typeof obj.worldMemory === 'object' ? obj.worldMemory : base.worldMemory,
        chronicle: Array.isArray(obj.chronicle) ? obj.chronicle : [],
        pendingPrompts: Array.isArray(obj.pendingPrompts) ? obj.pendingPrompts : [],
        pendingAiActions: Array.isArray(obj.pendingAiActions) ? obj.pendingAiActions : [],
        ...(typeof obj.homebrewPackId === 'string' ? { homebrewPackId: obj.homebrewPackId } : {}),
        eventLog: Array.isArray(obj.eventLog) ? obj.eventLog : [],
        undoCursor: typeof obj.undoCursor === 'number' ? Math.max(0, Math.floor(obj.undoCursor)) : 0,
        lastEventSeq: typeof obj.lastEventSeq === 'number' ? Math.max(0, Math.floor(obj.lastEventSeq)) : 0,
      };
      return parseCampaign(candidate);
    }
  }

  return direct;
}
