import { z } from 'zod';
import { compendiumKindSchema, compendiumSourceTierSchema } from '@chadwick/compendium';

export const abilityKeySchema = z.enum(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
export const memoryKindSchema = z.enum(['npc', 'faction', 'location', 'quest', 'recap', 'ruling']);

export const getTableBriefingSchema = z.object({
  includeMemory: z.boolean().optional(),
  chronicleLimit: z.number().int().min(1).max(20).optional(),
  maxTokens: z.number().int().min(200).max(1200).optional(),
});

export const getCombatantDetailSchema = z.object({
  combatantId: z.string().min(1),
});

export const lookupCompendiumSchema = z.object({
  query: z.string().optional(),
  kind: compendiumKindSchema.optional(),
  crMin: z.number().min(0).max(30).optional(),
  crMax: z.number().min(0).max(30).optional(),
  creatureType: z.string().optional(),
  spellLevel: z.number().int().min(0).max(9).optional(),
  school: z.string().optional(),
  classTag: z.string().optional(),
  rarity: z.string().optional(),
  source: z.string().optional(),
  sourceTiers: z.array(compendiumSourceTierSchema).optional(),
  facetTags: z.array(z.string()).optional(),
  collapseReprints: z.boolean().optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export const getCompendiumEntrySchema = z.object({
  kind: compendiumKindSchema.optional(),
  id: z.string().min(1).optional(),
  packId: z.string().min(1).optional(),
  refs: z
    .array(
      z.object({
        kind: compendiumKindSchema,
        id: z.string().min(1),
        packId: z.string().min(1).optional(),
      }),
    )
    .optional(),
  ids: z.array(z.string().min(1)).optional(),
});

export const searchCampaignMemorySchema = z.object({
  query: z.string().optional(),
  kind: memoryKindSchema.optional(),
  kinds: z.array(memoryKindSchema).optional(),
  includeGmSecrets: z.boolean().optional(),
  limit: z.number().int().min(1).max(25).optional(),
});

export const planEncounterSchema = z.object({
  targetDifficulty: z.enum(['easy', 'medium', 'hard', 'deadly']).optional(),
  creatureType: z.string().optional(),
  theme: z.string().optional(),
  crMin: z.number().min(0).max(30).optional(),
  crMax: z.number().min(0).max(30).optional(),
  maxSuggestions: z.number().int().min(1).max(10).optional(),
  monsters: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().optional(),
        cr: z.number().min(0).max(30),
        xp: z.number().min(0).optional(),
        count: z.number().int().min(1).optional(),
      }),
    )
    .optional(),
});

export const narrateSchema = z.object({
  speaker: z.string().optional(),
  npcId: z.string().optional(),
  mood: z.string().optional(),
  text: z.string().min(1),
  visibility: z.enum(['party', 'gm', 'whisper']).optional(),
  recipientHeroIds: z.array(z.string()).optional(),
  kind: z
    .enum(['narration', 'npc_dialogue', 'whisper', 'scene_shift', 'combat', 'roll', 'secret_roll', 'loot', 'ruling', 'system'])
    .optional(),
});

export const runGmBatchSchema = z.object({
  actions: z
    .array(
      z.object({
        tool: z.string().min(1),
        args: z.record(z.string(), z.unknown()).default({}),
      }),
    )
    .min(1),
  summaryNarration: z.string().optional(),
  atomic: z.boolean().optional(),
});

export const manageEncounterSchema = z.object({
  action: z.enum([
    'start',
    'end',
    'spawn',
    'remove_combatant',
    'roll_initiative',
    'set_initiative',
    'advance_turn',
    'set_visibility',
  ]),
  id: z.string().optional(),
  name: z.string().optional(),
  includeParty: z.boolean().optional(),
  rollInitiative: z.boolean().optional(),
  skipDeadMonsters: z.boolean().optional(),
  gmNotes: z.string().optional(),
  clearPrompts: z.boolean().optional(),
  monsterName: z.string().optional(),
  statblockId: z.string().optional(),
  packId: z.string().optional(),
  count: z.number().int().min(1).max(20).optional(),
  namePrefix: z.string().optional(),
  hpMode: z.enum(['avg', 'roll']).optional(),
  side: z.enum(['party', 'hostile', 'neutral']).optional(),
  zoneId: z.string().optional(),
  band: z.enum(['engaged', 'near', 'far', 'distant']).optional(),
  initiative: z.number().optional(),
  tieBreaker: z.number().optional(),
  combatantId: z.string().optional(),
  entries: z
    .array(
      z.object({
        combatantId: z.string().min(1),
        initiative: z.number(),
        isLair: z.boolean().optional(),
        tieBreaker: z.number().optional(),
        label: z.string().optional(),
      }),
    )
    .optional(),
  overrides: z.record(z.string(), z.number()).optional(),
  rerollAll: z.boolean().optional(),
  visibility: z
    .object({
      hidden: z.boolean().optional(),
      hpVisibility: z.enum(['exact', 'bloodied', 'hidden']).optional(),
      acVisible: z.boolean().optional(),
    })
    .optional(),
  hidden: z.boolean().optional(),
  hpVisibility: z.enum(['exact', 'bloodied', 'hidden']).optional(),
  acVisible: z.boolean().optional(),
  nameAlias: z.string().nullable().optional(),
  customMonster: z.record(z.string(), z.unknown()).optional(),
});

export const resolveAttackOrCheckSchema = z.object({
  mode: z
    .enum([
      'attack',
      'multiattack',
      'save',
      'check',
      'push_attack_prompt',
      'push_save_prompt',
      'push_skill_prompt',
      'push_choice_prompt',
    ])
    .optional(),
  attackerId: z.string().optional(),
  targetId: z.string().optional(),
  targetIds: z.array(z.string()).optional(),
  combatantId: z.string().optional(),
  actionId: z.string().optional(),
  attackName: z.string().optional(),
  attackKind: z.enum(['melee', 'ranged', 'spell']).optional(),
  toHitBonus: z.number().optional(),
  attackRoll: z.number().optional(),
  damageFormula: z.string().optional(),
  damageType: z.string().optional(),
  rollMode: z.enum(['normal', 'advantage', 'disadvantage', 'elven-accuracy']).optional(),
  pauseForReactions: z.boolean().optional(),
  isMagicMissile: z.boolean().optional(),
  isMagical: z.boolean().optional(),
  isSilvered: z.boolean().optional(),
  isAdamantine: z.boolean().optional(),
  nonLethal: z.boolean().optional(),
  checkKind: z.enum(['ability', 'skill', 'save', 'death_save', 'grapple', 'shove', 'concentration']).optional(),
  ability: abilityKeySchema.optional(),
  skill: z.string().optional(),
  dc: z.number().optional(),
  dcVisible: z.boolean().optional(),
  halfOnSuccess: z.boolean().optional(),
  reason: z.string().optional(),
  stakes: z.string().optional(),
  spellName: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  privateToTargets: z.boolean().optional(),
  options: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        description: z.string().optional(),
      }),
    )
    .optional(),
  allowMultiple: z.boolean().optional(),
  shoveMode: z.enum(['prone', 'push']).optional(),
  allowOverride: z.boolean().optional(),
});

export const rollSecretCheckSchema = z.object({
  kind: z.enum(['ability', 'skill', 'save', 'passive']).optional(),
  heroId: z.string().optional(),
  combatantId: z.string().optional(),
  ability: abilityKeySchema.optional(),
  skill: z.string().optional(),
  modifier: z.number().optional(),
  bonus: z.number().optional(),
  dc: z.number().optional(),
  passiveKind: z.enum(['perception', 'insight', 'investigation']).optional(),
  mode: z.enum(['normal', 'advantage', 'disadvantage', 'elven-accuracy']).optional(),
  label: z.string().optional(),
});

const timedConditionObjectSchema = z.object({
  name: z.string().min(1),
  duration: z
    .enum([
      'start_of_source_turn',
      'end_of_source_turn',
      'start_of_target_turn',
      'end_of_target_turn',
      'concentration',
      'manual',
    ])
    .optional(),
  rounds: z.number().int().min(1).optional(),
  sourceId: z.string().optional(),
  visibility: z.enum(['party', 'gm']).optional(),
});

export const mutateCombatantSchema = z.object({
  combatantId: z.string().min(1),
  damage: z
    .object({
      amount: z.number().min(0),
      type: z.string().optional(),
      damageType: z.string().optional(),
      isMagical: z.boolean().optional(),
      isSilvered: z.boolean().optional(),
      isAdamantine: z.boolean().optional(),
      isCrit: z.boolean().optional(),
      isMeleeWithin5ft: z.boolean().optional(),
      nonLethal: z.boolean().optional(),
      flatReduction: z.number().optional(),
      uncannyDodgeHalve: z.boolean().optional(),
      ignoreResistance: z.boolean().optional(),
      ignoreImmunity: z.boolean().optional(),
    })
    .optional(),
  heal: z.number().min(0).optional(),
  tempHp: z.number().min(0).optional(),
  replaceTempHp: z.boolean().optional(),
  setHp: z.number().min(0).optional(),
  setMaxHp: z.number().min(1).optional(),
  addConditions: z.array(z.union([z.string().min(1), timedConditionObjectSchema])).optional(),
  removeConditions: z.array(z.string().min(1)).optional(),
  cover: z.enum(['none', 'half', 'three-quarters', 'total']).optional(),
  exhaustion: z.number().int().min(0).max(6).optional(),
  concentration: z
    .union([
      z.string().min(1),
      z.object({ spellId: z.string().optional(), spellName: z.string().min(1) }),
      z.null(),
    ])
    .optional(),
  rest: z.enum(['short', 'long']).optional(),
  slotAdjust: z.object({ level: z.number().int().min(1).max(9), delta: z.number().int() }).optional(),
  spendLegendary: z.string().optional(),
  spendRecharge: z.string().optional(),
  restoreRecharge: z.string().optional(),
  damageResistances: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])).optional(),
  damageImmunities: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])).optional(),
  damageVulnerabilities: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])).optional(),
  gmNotes: z.union([z.string(), z.null()]).optional(),
  override: z.boolean().optional(),
  allowOverride: z.boolean().optional(),
  note: z.string().optional(),
});

export const manageSceneAndSpaceSchema = z.object({
  action: z.enum([
    'set_scene',
    'set_spatial_mode',
    'upsert_zone',
    'remove_zone',
    'link_zones',
    'unlink_zones',
    'move_combatant',
  ]),
  sceneId: z.string().optional(),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  description: z.string().optional(),
  mood: z.string().optional(),
  lightingTemp: z.string().optional(),
  ambientHint: z.string().nullable().optional(),
  visibility: z.enum(['party', 'gm']).optional(),
  gmNotes: z.string().optional(),
  mode: z.enum(['theater', 'zones', 'grid']).optional(),
  zone: z.record(z.string(), z.unknown()).optional(),
  zoneId: z.string().optional(),
  edge: z.record(z.string(), z.unknown()).optional(),
  edgeId: z.string().optional(),
  fromZoneId: z.string().optional(),
  toZoneId: z.string().optional(),
  kind: z.string().optional(),
  edgeType: z.string().optional(),
  bidirectional: z.boolean().optional(),
  label: z.string().optional(),
  dc: z.number().optional(),
  hidden: z.boolean().optional(),
  combatantId: z.string().optional(),
  moveKind: z.string().optional(),
  targetCombatantId: z.string().optional(),
  band: z.enum(['engaged', 'near', 'far', 'distant']).optional(),
  cover: z.enum(['none', 'half', 'three-quarters', 'total']).optional(),
  elevation: z.number().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  override: z.boolean().optional(),
});

export const grantLootOrXpSchema = z.object({
  xp: z.number().min(0).optional(),
  milestoneLevelUp: z.boolean().optional(),
  coins: z
    .object({
      cp: z.number().min(0).optional(),
      sp: z.number().min(0).optional(),
      ep: z.number().min(0).optional(),
      gp: z.number().min(0).optional(),
      pp: z.number().min(0).optional(),
    })
    .optional(),
  items: z.array(z.union([z.string().min(1), z.record(z.string(), z.unknown())])).optional(),
  compendiumItems: z
    .array(
      z.object({
        id: z.string().min(1),
        packId: z.string().optional(),
        qty: z.number().int().min(1).optional(),
      }),
    )
    .optional(),
  recipientHeroIds: z.array(z.string()).optional(),
  targetHeroIds: z.array(z.string()).optional(),
  toPartyStash: z.boolean().optional(),
  note: z.string().optional(),
});

export const updateCampaignMemorySchema = z.object({
  op: z.enum(['upsert', 'delete', 'set_visibility', 'upsert_relationship', 'remove_relationship']).optional(),
  kind: z.enum(['npc', 'faction', 'location', 'quest', 'recap', 'ruling', 'relationship']),
  id: z.string().optional(),
  name: z.string().optional(),
  title: z.string().optional(),
  summary: z.string().optional(),
  description: z.string().optional(),
  ruling: z.string().optional(),
  publicBio: z.string().optional(),
  visibility: z.enum(['party', 'gm']).optional(),
  gmNotes: z.string().optional(),
  gmSecrets: z.union([z.string(), z.array(z.string())]).optional(),
  tags: z.array(z.string()).optional(),
  pinned: z.boolean().optional(),
  status: z.enum(['active', 'completed', 'failed', 'rumor']).optional(),
  sessionNumber: z.number().int().optional(),
  source: z.string().optional(),
  region: z.string().optional(),
  npcMeta: z.record(z.string(), z.unknown()).optional(),
  objectives: z.array(z.record(z.string(), z.unknown())).optional(),
  relationships: z
    .array(
      z.object({
        id: z.string().optional(),
        targetId: z.string().optional(),
        targetName: z.string().optional(),
        targetKind: memoryKindSchema.optional(),
        relation: z.string().min(1),
        visibility: z.enum(['party', 'gm']).optional(),
      }),
    )
    .optional(),
});

export const upsertHomebrewSchema = z.object({
  kind: compendiumKindSchema,
  entry: z.record(z.string(), z.unknown()),
  packId: z.string().optional(),
  packName: z.string().optional(),
});

export const undoLastActionSchema = z.object({
  steps: z.number().int().min(1).max(50).optional(),
});

export const MCP_TOOL_SCHEMAS = {
  get_table_briefing: getTableBriefingSchema,
  get_combatant_detail: getCombatantDetailSchema,
  lookup_compendium: lookupCompendiumSchema,
  get_compendium_entry: getCompendiumEntrySchema,
  search_campaign_memory: searchCampaignMemorySchema,
  plan_encounter: planEncounterSchema,
  narrate: narrateSchema,
  run_gm_batch: runGmBatchSchema,
  manage_encounter: manageEncounterSchema,
  resolve_attack_or_check: resolveAttackOrCheckSchema,
  roll_secret_check: rollSecretCheckSchema,
  mutate_combatant: mutateCombatantSchema,
  manage_scene_and_space: manageSceneAndSpaceSchema,
  grant_loot_or_xp: grantLootOrXpSchema,
  update_campaign_memory: updateCampaignMemorySchema,
  upsert_homebrew: upsertHomebrewSchema,
  undo_last_action: undoLastActionSchema,
} as const;
