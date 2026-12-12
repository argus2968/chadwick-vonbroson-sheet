/**
 * Zod v4 Input Schemas for the 9 Compound Solo AI-DM MCP Tools (`schemas.ts`).
 *
 * Strictly aligned with frozen `@table/engine/contracts` B7/B8/B9/B12.
 */

import { z } from 'zod';
import { ALL_COMPENDIUM_KINDS } from '@table/compendium';

const VIBE_ENUM = z.enum(['plain', 'dawn', 'day', 'dusk', 'night', 'storm', 'fog', 'firelit', 'eerie']);

export const AI_DM_TOOL_SCHEMAS = {
  get_table_state: z.object({
    sinceSeq: z.number().int().min(0).optional().describe('Only include chronicle/event delta newer than this sequence number.'),
    includeFullHero: z.boolean().optional().describe('Include full hero attacks, spells, and resource pools.'),
  }),

  lookup_rules: z.object({
    query: z.string().optional().describe('Full-text search query (e.g. "goblin", "fireball", "action surge", "grappled").'),
    kind: z.enum(ALL_COMPENDIUM_KINDS).optional().describe('Optional filter by entry kind.'),
    entryId: z.string().optional().describe('Exact entry id to fetch full structured JSON (requires kind).'),
    crMin: z.number().min(0).max(30).optional(),
    crMax: z.number().min(0).max(30).optional(),
    spellLevel: z.number().int().min(0).max(9).optional(),
    classTag: z.string().optional(),
    limit: z.number().int().min(1).max(30).optional().default(10),
  }),

  memory: z.object({
    op: z.enum(['search', 'upsert', 'delete']),
    id: z.string().optional(),
    kind: z.enum(['npc', 'faction', 'location', 'quest', 'recap', 'ruling', 'secret']).optional(),
    title: z.string().optional(),
    body: z.string().optional(),
    visibility: z.enum(['party', 'gm']).optional().default('party'),
    tags: z.array(z.string()).optional(),
    query: z.string().optional(),
    limit: z.number().int().min(1).max(30).optional().default(10),
  }),

  set_scene: z.object({
    placeId: z.string().min(1).describe('Living Painting place id from get_table_state.places (e.g. "gilded-anchor", "watch-hill").'),
    title: z.string().min(1),
    line: z.string().optional().describe('Short painted subtitle.'),
    vibe: VIBE_ENUM.optional().describe('Closed Vibe union: plain | dawn | day | dusk | night | storm | fog | firelit | eerie.'),
    description: z.string().optional(),
    narration: z.string().optional().describe('Opening narration beat spoken to the player.'),
    zones: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          elevation: z.number().optional(),
          note: z.string().optional(),
          stand: z.string().optional().describe('Standing line name from PlaceSummary.stands (B7).'),
        }),
      )
      .optional(),
  }),

  speak: z.object({
    speakerId: z.string().nullable().optional().describe('Figure id on stage if speaker is already present, else null (B8).'),
    name: z.string().min(1).describe('Speaker display name.'),
    kind: z.string().nullable().optional().describe('Creature/art kind tag (e.g. "humanoid", "goblinoid", "dragon").'),
    mood: z.string().optional(),
    text: z.string().min(1),
  }),

  manage_encounter: z.object({
    action: z.enum(['start', 'end', 'spawn', 'remove', 'reveal', 'hide', 'move', 'next_turn', 'mark_out']),
    combatantId: z.string().optional(),
    name: z.string().optional(),
    compendiumMonsterId: z.string().optional().describe('Optional monster id from lookup_rules to spawn exact 5e statblock.'),
    zoneId: z.string().optional(),
    hidden: z.boolean().optional(),
    side: z.enum(['hostile', 'party', 'neutral']).optional(),
    outWhy: z.enum(['fled', 'yielded']).optional().describe('Used with action="mark_out" when a foe flees or yields (B12).'),
  }),

  run_turn: z.object({
    actorId: z.string().min(1).describe('Acting monster or NPC combatant id.'),
    moveToZone: z.string().optional(),
    actionId: z.string().optional(),
    actionName: z.string().optional(),
    targetId: z.string().optional(),
    narration: z.string().optional(),
    waitForReactionMs: z.number().int().min(0).max(60_000).optional().default(15_000),
  }),

  request_roll: z.object({
    purpose: z.enum(['check', 'save']),
    ability: z.enum(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']).optional(),
    skill: z.string().optional(),
    dc: z.number().int().min(1).max(40).optional(),
    revealDc: z.boolean().optional().default(false),
    label: z.string().min(1),
    reason: z.string().min(1),
    waitForRollMs: z.number().int().min(0).max(60_000).optional().default(30_000),
  }),

  modify_table: z.object({
    targetId: z.string().optional(),
    hpDelta: z.number().int().optional(),
    setHp: z.number().int().min(0).optional(),
    tempHp: z.number().int().min(0).optional(),
    addCondition: z.string().optional(),
    removeCondition: z.string().optional(),
    rest: z.enum(['short', 'long']).optional(),
    grantGoldGp: z.number().int().min(0).optional(),
    note: z.string().optional(),
  }),
} as const;

export type AiDmToolName = keyof typeof AI_DM_TOOL_SCHEMAS;

export const AI_DM_TOOL_NAMES = Object.keys(AI_DM_TOOL_SCHEMAS) as AiDmToolName[];
export const AI_DM_TOOL_COUNT = 9 as const;
