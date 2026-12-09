/**
 * Schema v4 `Campaign` Root Aggregate, Command Bus types, Domain Events & Patch records.
 * Matches `PROJECT.md` Interface Contract #1 verbatim.
 * 100% pure ES2023 TypeScript.
 */
import type {
  AbilityKey,
  Character,
  ConditionId,
  DamageType,
  Item,
  SkillKey,
  Theme,
} from '../character/model/types';
import type { RuleWarning } from '../character/store/commands';
import type { D20Mode } from '../combat/auditable';
import type {
  Combatant,
  CombatantVisibility,
  CoverLevel,
  MonsterStatblock,
} from '../combat/combatant';
import type { EffectExpiryTrigger, EncounterTimedEffect } from '../combat/clock';
import type { EncounterState, RechargeRollResult } from '../combat/encounter';
import type { EligibleReaction, ReactionId } from '../combat/reactions';
import type {
  ChronicleEntry,
  ChronicleKind,
  ChronicleVisibility,
  DialogueMood,
  MemoryEntityKind,
  MemoryRelationship,
  MemoryVisibility,
  WorldMemory,
} from '../memory/types';
import type { MemoryEntityPayload } from '../memory/world';
import type { PendingAiAction, TablePrompt } from '../prompts/types';
import type { SpatialMoveRequest } from '../spatial/actions';
import type {
  LightingTemp,
  RangeBand,
  Scene,
  SceneMood,
  SpatialEdge,
  SpatialHazard,
  SpatialState,
  SpatialZone,
} from '../spatial/types';

export const CAMPAIGN_SCHEMA_VERSION = 4 as const;

export interface Coins {
  cp: number;
  sp: number;
  ep: number;
  gp: number;
  pp: number;
}

export interface PartyStash {
  coins: Coins;
  items: Item[];
}

export interface CampaignSettings {
  flanking: boolean;
  crunchyCrits: boolean;
  hpRule: 'average' | 'rolled' | 'max';
  encumbrance: 'none' | 'standard' | 'variant';
  aiAutoApprove: boolean;
  allowPlayerOverrides: boolean;
  defaultTheme: Theme;
  /** Strict 2014 RAW default is `false` (dropping to 0 HP breaks concentration). */
  zeroHpKeepsConcentration?: boolean;
  /** Strict 2014 RAW default is `false` (healing from 0 HP clears death saves). */
  healingKeepsDeathSavePips?: boolean;
}

export interface CampaignPatch {
  op: 'add' | 'remove' | 'replace';
  path: Array<string | number>;
  value?: unknown;
}

export type ActionActor =
  | { role: 'gm'; name?: string }
  | { role: 'ai-gm'; name?: string; clientId?: string }
  | { role: 'player'; heroId: string; playerName?: string }
  | { role: 'system' };

/** 1:1 with M4 `@chadwick/graphics` WebGL2/2D FX Bus signatures. */
export type CombatVfxSignature =
  | 'melee'
  | 'thunder'
  | 'fire'
  | 'psychic'
  | 'arcane'
  | 'shield'
  | 'heal'
  | 'crit'
  | 'miss'
  | 'damage-taken'
  | 'cloak-snap'
  | 'stealth'
  | 'rest'
  | 'mod-spark';

export interface CombatAttackEvent {
  kind: 'combat:attack';
  visibility: 'party' | 'gm';
  attackerId: string;
  attackerName: string;
  targetId: string;
  targetIds: string[];
  attackName: string;
  /** MUST be `'miss'` when `isMiss === true` (never offensive hit lightning on a miss / Nat 1!). */
  vfxSignature: CombatVfxSignature;
  rollMode: D20Mode;
  d20s: number[];
  keptD20: number;
  toHitBonus: number;
  attackTotal: number;
  /** Stripped by `projectDomainEventForViewer` when target `visibility.acVisible === false`. */
  targetAc?: number;
  isHit: boolean;
  isCrit: boolean;
  isMiss: boolean;
  isNat1: boolean;
  damagePopped: number;
  damageType: DamageType;
  damageBreakdown?: Array<{ formula: string; rolls: number[]; total: number; damageType: DamageType }>;
  hitStop: boolean;
  cloakSnapped?: boolean;
  reactionTriggers: EligibleReaction[];
  promptId?: string;
  concentrationPromptId?: string;
  originNormalized?: { x: number; y: number };
  seed?: number;
}

export interface CombatCheckEvent {
  kind: 'combat:check';
  visibility: 'party' | 'gm';
  combatantId: string;
  combatantName: string;
  checkKind: 'ability' | 'skill' | 'save' | 'death_save' | 'grapple' | 'shove' | 'concentration';
  label: string;
  rollMode: D20Mode;
  d20s: number[];
  keptD20: number;
  bonus: number;
  total: number;
  dc?: number;
  passed?: boolean;
  targetId?: string;
  targetTotal?: number;
}

export interface CombatSecretCheckEvent {
  kind: 'combat:secret_check';
  visibility: 'gm';
  combatantId?: string;
  heroId?: string;
  label: string;
  d20s: number[];
  bonus: number;
  total: number;
  dc?: number;
  passiveTarget?: number;
  margin?: number;
  passed?: boolean;
}

export interface CombatDamageEvent {
  kind: 'combat:damage';
  visibility: 'party' | 'gm';
  targetId: string;
  targetName: string;
  damagePopped: number;
  damageType: DamageType;
  vfxSignature: CombatVfxSignature;
  hitStop: boolean;
  droppedToZero: boolean;
  instantDeath: boolean;
  cloakSnapped: boolean;
  concentrationPromptId?: string;
}

export interface CombatHealEvent {
  kind: 'combat:heal';
  visibility: 'party' | 'gm';
  targetId: string;
  targetName: string;
  healed: number;
  revivedFromZero: boolean;
  vfxSignature: CombatVfxSignature;
}

export interface CombatTurnAdvancedEvent {
  kind: 'combat:turn_advanced';
  visibility: 'party' | 'gm';
  round: number;
  activeCombatantId: string | null;
  isLairActionTurn: boolean;
  expiredEffectNames: string[];
  publicExpiredEffectNames?: string[];
  rechargeRolls: RechargeRollResult[];
  deathSaveDue: boolean;
}

export interface SpatialMovedEvent {
  kind: 'spatial:moved';
  visibility: 'party' | 'gm';
  combatantId: string;
  fromZoneId?: string | null;
  toZoneId?: string | null;
  fromBand?: RangeBand | null;
  toBand?: RangeBand | null;
  opportunityAttackProvokers: string[];
  hazardTriggered?: SpatialHazard | null;
}

export interface PromptPushedEvent {
  kind: 'prompt:pushed';
  visibility: 'party' | 'gm';
  promptId: string;
  promptKind: TablePrompt['kind'];
  title: string;
  targetHeroIds: string[];
  reactionCount: number;
  privateToTargets?: boolean;
  attackerId?: string | null;
  attackerName?: string;
  combatantId?: string;
}

export interface PromptResolvedEvent {
  kind: 'prompt:resolved';
  visibility: 'party' | 'gm';
  promptId: string;
  responderHeroId: string;
  reactionId?: ReactionId;
  verdict: string;
  vfxSignature?: CombatVfxSignature;
  privateToTargets?: boolean;
  targetHeroIds?: string[];
}

export interface CinemaDialogueEvent {
  kind: 'cinema:dialogue';
  visibility: 'party' | 'gm';
  entryId: string;
  speaker: string;
  npcId?: string;
  mood: DialogueMood;
  text: string;
  bustSeed?: string;
  portraitUrl?: string | null;
}

export interface CinemaSceneEvent {
  kind: 'cinema:scene';
  visibility: 'party' | 'gm';
  sceneId: string;
  title: string;
  subtitle?: string;
  mood: SceneMood;
  lightingTemp: LightingTemp;
  ambientHint?: string | null;
}

export interface CinemaWhisperEvent {
  kind: 'cinema:whisper';
  visibility: 'whisper';
  recipientHeroIds: string[];
  entryId: string;
  speaker: string;
  text: string;
  mood: DialogueMood;
}

export interface LootGrantedEvent {
  kind: 'loot:granted';
  visibility: 'party' | 'gm';
  xp?: number;
  milestoneLevelUp?: boolean;
  coins?: Partial<Coins>;
  itemNames: string[];
  levelUpEligibleHeroIds: string[];
}

export interface CoDmUpdatedEvent {
  kind: 'co_dm:updated';
  visibility: 'gm';
  actionId: string;
  status: PendingAiAction['status'];
  toolName: string;
}

export type CampaignDomainEvent =
  | CombatAttackEvent
  | CombatCheckEvent
  | CombatSecretCheckEvent
  | CombatDamageEvent
  | CombatHealEvent
  | CombatTurnAdvancedEvent
  | SpatialMovedEvent
  | PromptPushedEvent
  | PromptResolvedEvent
  | CinemaDialogueEvent
  | CinemaSceneEvent
  | CinemaWhisperEvent
  | LootGrantedEvent
  | CoDmUpdatedEvent;

// -----------------------------------------------------------------------------
// Complete `CampaignCommand` Discriminated Union (All 17 MCP Tools + Arena + DM)
// -----------------------------------------------------------------------------

export type CampaignCommand =
  // Chronicle & Hades Cinema (`narrate`)
  | {
      type: 'chronicle:narrate';
      text: string;
      speaker?: string;
      npcId?: string;
      mood?: DialogueMood;
      visibility?: ChronicleVisibility;
      recipientHeroIds?: string[];
      kind?: ChronicleKind;
      metadata?: Record<string, unknown>;
    }
  // Batch & Co-DM Queue (`run_gm_batch` + Co-DM approval)
  | {
      type: 'batch:execute';
      commands: CampaignCommand[];
      label?: string;
      atomic?: boolean;
    }
  | {
      type: 'co_dm:enqueue';
      id?: string;
      toolName: string;
      summary: string;
      args: Record<string, unknown>;
      clientId?: string;
    }
  | {
      type: 'co_dm:resolve';
      actionId: string;
      decision: 'approve' | 'edit' | 'reject';
      editedArgs?: Record<string, unknown>;
      rejectionReason?: string;
      /** Optional concrete CampaignCommand to execute atomically on approve/edit. */
      executeCommand?: CampaignCommand;
    }
  // Encounter Lifecycle (`manage_encounter`)
  | {
      type: 'encounter:start';
      id?: string;
      name: string;
      includeParty?: boolean;
      rollInitiative?: boolean;
      skipDeadMonsters?: boolean;
      gmNotes?: string;
    }
  | {
      type: 'encounter:end';
      clearPrompts?: boolean;
    }
  | {
      type: 'encounter:spawn';
      statblock?: MonsterStatblock;
      combatant?: Combatant;
      count?: number;
      namePrefix?: string;
      side?: Combatant['side'];
      hpMode?: 'avg' | 'roll';
      zoneId?: string;
      band?: RangeBand;
      visibility?: Partial<CombatantVisibility>;
      initiative?: number;
      rollInitiative?: boolean;
      gmNotes?: string;
    }
  | {
      type: 'encounter:remove_combatant';
      combatantId: string;
    }
  | {
      type: 'encounter:roll_initiative';
      overrides?: Record<string, number>;
      rerollAll?: boolean;
    }
  | {
      type: 'encounter:set_initiative';
      combatantId: string;
      initiative: number;
      tieBreaker?: number;
    }
  | {
      type: 'encounter:advance_turn';
    }
  | {
      type: 'encounter:set_visibility';
      combatantId: string;
      visibility: Partial<CombatantVisibility>;
    }
  | {
      type: 'encounter:add_timed_effect';
      effect: Omit<EncounterTimedEffect, 'appliedRound' | 'appliedTurnIndex'> & {
        appliedRound?: number;
        appliedTurnIndex?: number;
      };
    }
  | {
      type: 'encounter:remove_timed_effect';
      effectId: string;
    }
  // Attacks, Checks, Secret Rolls & Cooperative Reactions (`resolve_attack_or_check`, `roll_secret_check`)
  | {
      type: 'combat:resolve_attack';
      attackerId: string;
      targetId: string;
      extraTargetIds?: string[];
      actionId?: string;
      attackName?: string;
      attackKind?: 'melee' | 'ranged' | 'spell';
      toHitBonus?: number;
      damageFormula?: string;
      damageType?: DamageType;
      mode?: D20Mode;
      critOn?: number;
      isMagical?: boolean;
      isSilvered?: boolean;
      isAdamantine?: boolean;
      isMagicMissile?: boolean;
      nonLethal?: boolean;
      /** When true and eligible reactions exist, opens an IncomingAttackPrompt instead of applying damage immediately. */
      pauseForReactions?: boolean;
      originNormalized?: { x: number; y: number };
      seed?: number;
    }
  | {
      type: 'combat:resolve_check';
      combatantId: string;
      checkKind: 'ability' | 'skill' | 'save' | 'death_save' | 'grapple' | 'shove' | 'concentration';
      ability?: AbilityKey;
      skill?: SkillKey;
      dc?: number;
      mode?: D20Mode;
      targetId?: string;
      shoveMode?: 'prone' | 'push';
      allowOverride?: boolean;
    }
  | {
      type: 'combat:roll_secret_check';
      heroId?: string;
      combatantId?: string;
      ability?: AbilityKey;
      skill?: SkillKey;
      bonus?: number;
      dc?: number;
      passiveKind?: 'perception' | 'insight' | 'investigation';
      mode?: D20Mode;
      label?: string;
    }
  // Combatant Mutation (`mutate_combatant`)
  | {
      type: 'combatant:mutate';
      combatantId: string;
      damage?: {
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
      };
      heal?: number;
      tempHp?: number;
      replaceTempHp?: boolean;
      setHp?: number;
      setMaxHp?: number;
      addConditions?: ConditionId[];
      removeConditions?: ConditionId[];
      cover?: CoverLevel;
      exhaustion?: number;
      concentration?: { spellId: string; spellName: string } | null;
      rest?: 'short' | 'long';
      slotAdjust?: { level: number; delta: number };
      spendLegendary?: string;
      spendRecharge?: string;
      restoreRecharge?: string;
      gmNotes?: string | null;
      allowOverride?: boolean;
    }
  // Prompts & Reaction Surge (`prompt:push`, `prompt:respond`, `prompt:dismiss`)
  | {
      type: 'prompt:push';
      prompt: {
        [K in TablePrompt['kind']]: Omit<
          Extract<TablePrompt, { kind: K }>,
          'id' | 'createdAt' | 'status' | 'responses'
        > & { id?: string };
      }[TablePrompt['kind']];
    }
  | {
      type: 'prompt:respond';
      promptId: string;
      responderHeroId: string;
      action: 'reaction' | 'pass' | 'roll' | 'choose';
      reactionId?: ReactionId;
      slotLevel?: number;
      choiceId?: string;
      mode?: D20Mode;
      note?: string;
      allowOverride?: boolean;
    }
  | {
      type: 'prompt:dismiss';
      promptId: string;
    }
  // Scenes & Spatial Combat (`manage_scene_and_space`)
  | {
      type: 'scene:create';
      scene: Scene;
      setActive?: boolean;
    }
  | {
      type: 'scene:set_active';
      sceneId: string;
    }
  | {
      type: 'scene:update';
      sceneId: string;
      patch: Partial<Omit<Scene, 'id' | 'spatial'>>;
    }
  | {
      type: 'spatial:set_mode';
      sceneId?: string;
      mode: SpatialState['mode'];
    }
  | {
      type: 'spatial:upsert_zone';
      sceneId?: string;
      zone: SpatialZone;
    }
  | {
      type: 'spatial:remove_zone';
      sceneId?: string;
      zoneId: string;
    }
  | {
      type: 'spatial:link_zones';
      sceneId?: string;
      edge: SpatialEdge;
    }
  | {
      type: 'spatial:unlink_zones';
      sceneId?: string;
      edgeId: string;
    }
  | {
      type: 'spatial:move_combatant';
      sceneId?: string;
      move: SpatialMoveRequest;
    }
  // Loot & XP (`grant_loot_or_xp`)
  | {
      type: 'loot:grant';
      xp?: number;
      milestoneLevelUp?: boolean;
      coins?: Partial<Coins>;
      items?: Item[];
      targetHeroIds?: string[];
      toPartyStash?: boolean;
      note?: string;
    }
  | {
      type: 'loot:transfer';
      from: 'party_stash' | string;
      to: 'party_stash' | string;
      itemId?: string;
      qty?: number;
      coins?: Partial<Coins>;
    }
  // World Bible (`update_campaign_memory`)
  | {
      type: 'memory:upsert';
      entity: MemoryEntityPayload;
    }
  | {
      type: 'memory:delete';
      kind: MemoryEntityKind;
      id: string;
    }
  | {
      type: 'memory:set_visibility';
      kind: MemoryEntityKind | 'relationship';
      id: string;
      visibility: MemoryVisibility;
    }
  | {
      type: 'memory:upsert_relationship';
      relationship: MemoryRelationship;
    }
  | {
      type: 'memory:remove_relationship';
      relationshipId: string;
    }
  // Homebrew audit (`upsert_homebrew`)
  | {
      type: 'homebrew:record_upsert';
      packId: string;
      entryKind: string;
      entryId: string;
      entryName: string;
    }
  // Party & Character Commands
  | {
      type: 'party:add_hero';
      heroId: string;
      character: Character;
      addToEncounter?: boolean;
    }
  | {
      type: 'party:remove_hero';
      heroId: string;
    }
  | {
      type: 'party:update_hero';
      heroId: string;
      character: Character;
    }
  | {
      type: 'party:character_command';
      heroId: string;
      commandName: string;
      args?: unknown;
    }
  // Campaign Settings & Undo/Redo (`undo_last_action`)
  | {
      type: 'campaign:update_settings';
      patch: Partial<CampaignSettings>;
    }
  | {
      type: 'campaign:undo';
      steps?: number;
    }
  | {
      type: 'campaign:redo';
      steps?: number;
    };

export const CAMPAIGN_COMMAND_TYPES: ReadonlySet<CampaignCommand['type']> = new Set<CampaignCommand['type']>([
  'chronicle:narrate',
  'batch:execute',
  'co_dm:enqueue',
  'co_dm:resolve',
  'encounter:start',
  'encounter:end',
  'encounter:spawn',
  'encounter:remove_combatant',
  'encounter:roll_initiative',
  'encounter:set_initiative',
  'encounter:advance_turn',
  'encounter:set_visibility',
  'encounter:add_timed_effect',
  'encounter:remove_timed_effect',
  'combat:resolve_attack',
  'combat:resolve_check',
  'combat:roll_secret_check',
  'combatant:mutate',
  'prompt:push',
  'prompt:respond',
  'prompt:dismiss',
  'scene:create',
  'scene:set_active',
  'scene:update',
  'spatial:set_mode',
  'spatial:upsert_zone',
  'spatial:remove_zone',
  'spatial:link_zones',
  'spatial:unlink_zones',
  'spatial:move_combatant',
  'loot:grant',
  'loot:transfer',
  'memory:upsert',
  'memory:delete',
  'memory:set_visibility',
  'memory:upsert_relationship',
  'memory:remove_relationship',
  'homebrew:record_upsert',
  'party:add_hero',
  'party:remove_hero',
  'party:update_hero',
  'party:character_command',
  'campaign:update_settings',
  'campaign:undo',
  'campaign:redo',
]);

export interface CampaignEvent {
  id: string;
  seq: number;
  at: number;
  actor: ActionActor;
  command: CampaignCommand;
  visibility: ChronicleVisibility;
  recipientHeroIds?: string[];
  summary: string;
  publicSummary?: string;
  warnings?: RuleWarning[];
  emittedEvents: CampaignDomainEvent[];
  forwardPatches: CampaignPatch[];
  inversePatches: CampaignPatch[];
  /** Recorded RNG floats drawn during execution for deterministic command replay. */
  rngDraws?: number[];
}

export interface Campaign {
  id: string;
  name: string;
  schemaVersion: typeof CAMPAIGN_SCHEMA_VERSION;
  system: 'dnd5e-2014';
  createdAt: number;
  updatedAt: number;
  settings: CampaignSettings;
  party: Record<string, Character>;
  partyStash: PartyStash;
  scenes: Record<string, Scene>;
  activeSceneId: string;
  encounter: EncounterState | null;
  worldMemory: WorldMemory;
  chronicle: ChronicleEntry[];
  pendingPrompts: TablePrompt[];
  pendingAiActions: PendingAiAction[];
  homebrewPackId?: string;
  eventLog: CampaignEvent[];
  undoCursor: number;
  /** Monotonic event sequence counter (prevents SQLite UNIQUE(campaign_id, seq) collisions after undo+branch). */
  lastEventSeq?: number;
}
