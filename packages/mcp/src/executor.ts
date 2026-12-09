import type {
  CompendiumEntry,
  CompendiumKind,
  CompendiumSearchHit,
} from '@chadwick/compendium';
import {
  ALL_COMPENDIUM_KINDS,
  evaluateEncounterDifficulty,
  importHomebrewPack,
  partyXpThresholds,
  slugifyCompendiumId,
  suggestBalancedEncounters,
  xpForCr,
} from '@chadwick/compendium';
import type {
  AbilityKey,
  ActionActor,
  Campaign,
  CampaignCommand,
  Combatant,
  CombatantVisibility,
  ConditionId,
  DamageTrait,
  DamageType,
  DialogueMood,
  Item,
  LightingTemp,
  MemoryEntityKind,
  MemoryVisibility,
  MonsterStatblock,
  NpcDisposition,
  SceneMood,
  SkillKey,
  SpatialCover,
  SpatialEdgeKind,
  SpatialState,
} from '@chadwick/core';
import {
  combatantFromCharacter,
  effectiveAc,
  effectiveMaxHp,
  rollDiceFormula,
  scanEligibleReactions,
  searchWorldMemory,
} from '@chadwick/core';
import type { CompendiumEntryRef } from '@chadwick/storage';
import { MCP_TOOL_SCHEMAS } from './schemas';
import type {
  GmToolBackend,
  McpToolResult,
} from './types';
import {
  EXPECTED_MCP_PROMPT,
  EXPECTED_MCP_RESOURCES,
  READ_ONLY_MCP_TOOLS,
  estimateTokens,
} from './types';

const VALID_DIALOGUE_MOODS = new Set<DialogueMood>([
  'neutral',
  'friendly',
  'alarmed',
  'hostile',
  'menacing',
  'mysterious',
  'triumphant',
  'sorrowful',
]);

const VALID_SCENE_MOODS = new Set<SceneMood>([
  'calm',
  'tavern',
  'tense',
  'combat',
  'dread',
  'stealth',
  'arcane',
  'triumph',
]);

const VALID_LIGHTING_TEMPS = new Set<LightingTemp>([
  'warm',
  'neutral',
  'cool',
  'crimson',
  'arcane',
]);

const VALID_CONDITIONS = new Set<ConditionId>([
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

const VALID_DAMAGE_TYPES = new Set<DamageType>([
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

const VALID_EDGE_KINDS = new Set<SpatialEdgeKind>([
  'open',
  'difficult',
  'door',
  'locked',
  'hazard',
  'elevation',
]);

const VALID_DISPOSITIONS = new Set<NpcDisposition>([
  'ally',
  'friendly',
  'neutral',
  'suspicious',
  'hostile',
]);

const VALID_SKILLS = new Set<SkillKey>([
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

function normalizeDialogueMood(raw?: string): DialogueMood {
  if (!raw) return 'neutral';
  const low = raw.trim().toLowerCase() as DialogueMood;
  if (VALID_DIALOGUE_MOODS.has(low)) return low;
  const aliases: Record<string, DialogueMood> = {
    urgent: 'alarmed',
    tense: 'alarmed',
    dramatic: 'menacing',
    fierce: 'hostile',
    angry: 'hostile',
    hushed: 'mysterious',
    whisper: 'mysterious',
    eerie: 'mysterious',
    calm: 'neutral',
    warm: 'friendly',
    happy: 'triumphant',
    sad: 'sorrowful',
  };
  return aliases[low] ?? 'neutral';
}

function normalizeSceneMood(raw?: string): SceneMood {
  if (!raw) return 'tense';
  const low = raw.trim().toLowerCase() as SceneMood;
  if (VALID_SCENE_MOODS.has(low)) return low;
  const aliases: Record<string, SceneMood> = {
    eerie: 'dread',
    mysterious: 'dread',
    spooky: 'dread',
    dark: 'dread',
    urgent: 'tense',
    dramatic: 'combat',
    peaceful: 'calm',
    bright: 'calm',
  };
  return aliases[low] ?? 'tense';
}

function normalizeLightingTemp(raw?: string): LightingTemp {
  if (!raw) return 'warm';
  const low = raw.trim().toLowerCase() as LightingTemp;
  if (VALID_LIGHTING_TEMPS.has(low)) return low;
  const aliases: Record<string, LightingTemp> = {
    eerie: 'cool',
    cold: 'cool',
    fire: 'crimson',
    danger: 'crimson',
    magic: 'arcane',
  };
  return aliases[low] ?? 'warm';
}

function normalizeConditionId(raw: string): ConditionId | null {
  const low = raw.trim().toLowerCase() as ConditionId;
  return VALID_CONDITIONS.has(low) ? low : null;
}

function normalizeDamageType(raw?: string, fallback: DamageType = 'slashing'): DamageType {
  if (!raw) return fallback;
  const low = raw.trim().toLowerCase() as DamageType;
  return VALID_DAMAGE_TYPES.has(low) ? low : fallback;
}

function normalizeSkillKey(raw?: string): SkillKey | undefined {
  if (!raw) return undefined;
  const low = raw.trim().toLowerCase().replace(/[\s_]+/g, '-') as SkillKey;
  return VALID_SKILLS.has(low) ? low : undefined;
}

const TACTICAL_DELTA_TOOLS = new Set<string>([
  'run_gm_batch',
  'manage_encounter',
  'resolve_attack_or_check',
  'mutate_combatant',
  'manage_scene_and_space',
  'grant_loot_or_xp',
]);

function sanitizeErrorMessage(raw: string): string {
  const firstLine = (raw || 'Unexpected tool execution error.').split(/\r?\n/)[0] ?? 'Execution error.';
  if (/\b(SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|SQLITE_)\b/i.test(firstLine)) {
    return 'Database operation rejected. Verify target IDs and parameters via get_table_briefing.';
  }
  return firstLine.replace(/\s+at\s+\S+.*$/, '').slice(0, 320);
}

function buildRecoveryHints(campaign: Campaign | null): {
  activeSceneId?: string;
  validCombatantIds: string[];
  validHeroIds: string[];
  validZoneIds: string[];
  validSceneIds: string[];
} {
  if (!campaign) {
    return {
      validCombatantIds: [],
      validHeroIds: [],
      validZoneIds: [],
      validSceneIds: [],
    };
  }
  const activeScene = campaign.scenes[campaign.activeSceneId];
  const validZoneIds =
    activeScene?.spatial.mode === 'zones' ? Object.keys(activeScene.spatial.zones).slice(0, 12) : [];
  return {
    activeSceneId: campaign.activeSceneId,
    validCombatantIds: Object.keys(campaign.encounter?.combatants ?? {}).slice(0, 12),
    validHeroIds: Object.keys(campaign.party).slice(0, 10),
    validZoneIds,
    validSceneIds: Object.keys(campaign.scenes).slice(0, 8),
  };
}

function buildTacticalDeltaEcho(campaign: Campaign): string {
  const scene = campaign.scenes[campaign.activeSceneId];
  const enc = campaign.encounter;
  const parts: string[] = [];

  if (enc) {
    const activeId = enc.order[enc.turnIndex]?.combatantId;
    const activeName = activeId ? (enc.combatants[activeId]?.name ?? activeId) : 'none';
    parts.push(`R${enc.round} Turn:${activeName.slice(0, 20)}`);
    const partyList: string[] = [];
    const foeList: string[] = [];
    for (const c of Object.values(enc.combatants)) {
      const tag = `${c.name.slice(0, 14)} ${c.hp}/${effectiveMaxHp(c)}${c.conditions.length ? `[${c.conditions.slice(0, 2).join(',')}]` : ''}`;
      if (c.side === 'party') {
        if (partyList.length < 4) partyList.push(tag);
      } else if (foeList.length < 4) {
        foeList.push(tag);
      }
    }
    if (partyList.length > 0) parts.push(`Party: ${partyList.join(', ')}`);
    if (foeList.length > 0) parts.push(`Foes: ${foeList.join(', ')}`);
  } else {
    const partyList = Object.values(campaign.party)
      .slice(0, 4)
      .map((h) => `${h.identity.name.slice(0, 14)} ${h.vitals.hp}/${h.vitals.maxHp}`);
    if (scene) parts.push(`Scene:${scene.title.slice(0, 24)} (${scene.mood})`);
    if (partyList.length > 0) parts.push(`Party: ${partyList.join(', ')}`);
  }

  let echo = parts.join(' | ');
  if (estimateTokens(echo) > 80) {
    echo = `${echo.slice(0, 315)}...`;
  }
  return echo;
}

function okResult(payload: Record<string, unknown>): McpToolResult {
  return {
    isError: false,
    structuredContent: payload,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

function errResult(message: string, extra?: Record<string, unknown>): McpToolResult {
  const cleanMsg = sanitizeErrorMessage(message);
  const payload = { ok: false, error: cleanMsg, ...extra };
  return {
    isError: true,
    structuredContent: payload,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

function normalizeItemEffects(rawEffects: unknown): Item['effects'] {
  if (!Array.isArray(rawEffects)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const raw of rawEffects) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const obj = raw as Record<string, unknown>;
    const effectType =
      typeof obj.type === 'string'
        ? obj.type
        : typeof obj.kind === 'string'
          ? obj.kind
          : undefined;
    if (!effectType) continue;
    const { kind: _droppedKind, ...rest } = obj;
    out.push({
      ...rest,
      type: effectType,
    });
  }
  return out as unknown as Item['effects'];
}

function normalizeLootAttunement(raw: unknown): Item['attunement'] {
  if (raw === true) return { required: true, attuned: false };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    return {
      required: Boolean(obj.required ?? true),
      attuned: Boolean(obj.attuned ?? false),
    };
  }
  return null;
}

function heroTotalLevel(hero: Campaign['party'][string]): number {
  const sum = hero.classes?.reduce((acc, c) => acc + Math.max(0, Math.floor(c.level)), 0) ?? 0;
  return Math.max(1, sum > 0 ? sum : hero.level ?? 1);
}

function resolveCombatantOrHero(campaign: Campaign, combatantId: string): Combatant | null {
  const fromEnc = campaign.encounter?.combatants[combatantId];
  if (fromEnc) return fromEnc;
  if (campaign.encounter) {
    const byChar = Object.values(campaign.encounter.combatants).find(
      (c) => c.characterId === combatantId,
    );
    if (byChar) return byChar;
  }
  const hero = campaign.party[combatantId];
  if (hero) {
    return combatantFromCharacter(hero, { id: combatantId, characterId: combatantId, side: 'party' });
  }
  return null;
}

function resolveTargetHeroIds(campaign: Campaign, targetIds: readonly string[]): string[] {
  const heroIds = new Set<string>();
  for (const tid of targetIds) {
    if (campaign.party[tid]) {
      heroIds.add(tid);
      continue;
    }
    const c = campaign.encounter?.combatants[tid];
    if (c?.characterId) {
      heroIds.add(c.characterId);
    }
  }
  return [...heroIds];
}

function makeDefaultMonsterStatblock(input: Record<string, unknown>): MonsterStatblock {
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : 'Custom Creature';
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : slugifyCompendiumId(name, 'monster');
  const cr = typeof input.cr === 'number' && Number.isFinite(input.cr) ? input.cr : 1;
  const hp = typeof input.hp === 'number' && Number.isFinite(input.hp) ? Math.max(1, Math.floor(input.hp)) : 20;
  const ac = typeof input.ac === 'number' && Number.isFinite(input.ac) ? Math.max(1, Math.floor(input.ac)) : 12;
  const xp = typeof input.xp === 'number' && Number.isFinite(input.xp) ? input.xp : xpForCr(cr);
  const rawAbilities = (input.abilities ?? {}) as Partial<Record<AbilityKey, number>>;
  const abilities: Record<AbilityKey, number> = {
    STR: typeof rawAbilities.STR === 'number' ? rawAbilities.STR : 12,
    DEX: typeof rawAbilities.DEX === 'number' ? rawAbilities.DEX : 12,
    CON: typeof rawAbilities.CON === 'number' ? rawAbilities.CON : 12,
    INT: typeof rawAbilities.INT === 'number' ? rawAbilities.INT : 10,
    WIS: typeof rawAbilities.WIS === 'number' ? rawAbilities.WIS : 10,
    CHA: typeof rawAbilities.CHA === 'number' ? rawAbilities.CHA : 10,
  };
  const rawSpeed = (input.speed ?? {}) as { walk?: number; fly?: number; swim?: number; climb?: number; burrow?: number; hover?: boolean };
  const rawSize = typeof input.size === 'string' ? input.size.toLowerCase() : 'medium';
  const size = (['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'].includes(rawSize)
    ? rawSize
    : 'medium') as MonsterStatblock['size'];

  return {
    id,
    name,
    size,
    creatureType: typeof input.creatureType === 'string' ? input.creatureType : 'humanoid',
    ...(typeof input.subtype === 'string' ? { subtype: input.subtype } : {}),
    ...(typeof input.alignment === 'string' ? { alignment: input.alignment } : {}),
    source: typeof input.source === 'string' ? input.source : 'Custom',
    cr,
    xp,
    ac,
    hp,
    speed: {
      walk: typeof rawSpeed.walk === 'number' ? rawSpeed.walk : 30,
      ...(typeof rawSpeed.fly === 'number' ? { fly: rawSpeed.fly } : {}),
      ...(typeof rawSpeed.swim === 'number' ? { swim: rawSpeed.swim } : {}),
      ...(typeof rawSpeed.climb === 'number' ? { climb: rawSpeed.climb } : {}),
      ...(typeof rawSpeed.burrow === 'number' ? { burrow: rawSpeed.burrow } : {}),
      ...(typeof rawSpeed.hover === 'boolean' ? { hover: rawSpeed.hover } : {}),
    },
    abilities,
    ...(Array.isArray(input.traits) ? { traits: input.traits as MonsterStatblock['traits'] } : {}),
    ...(Array.isArray(input.actions)
      ? {
          actions: (input.actions as Array<Record<string, unknown>>).map((a, idx) => ({
            id: typeof a.id === 'string' ? a.id : `act-${idx + 1}`,
            name: typeof a.name === 'string' ? a.name : `Action ${idx + 1}`,
            kind: (typeof a.kind === 'string' ? a.kind : 'melee') as NonNullable<MonsterStatblock['actions']>[number]['kind'],
            ...(typeof a.toHit === 'number' ? { toHit: a.toHit } : {}),
            ...(typeof a.damage === 'string'
              ? {
                  damage: [
                    {
                      formula: a.damage,
                      damageType: normalizeDamageType(typeof a.damageType === 'string' ? a.damageType : undefined),
                    },
                  ],
                }
              : Array.isArray(a.damage)
                ? { damage: a.damage as NonNullable<MonsterStatblock['actions']>[number]['damage'] }
                : {}),
            ...(typeof a.description === 'string' ? { description: a.description } : {}),
          })),
        }
      : {}),
  };
}

function toDamageTraits(raw: ReadonlyArray<string | Record<string, unknown>>): DamageTrait[] {
  const out: DamageTrait[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const low = item.trim().toLowerCase();
      if (low === 'all') {
        out.push({ type: 'all' });
      } else if (VALID_DAMAGE_TYPES.has(low as DamageType)) {
        out.push({ type: low as DamageType });
      }
    } else if (item && typeof item === 'object') {
      const t = String(item.type ?? '').trim().toLowerCase();
      if (t === 'all' || VALID_DAMAGE_TYPES.has(t as DamageType)) {
        out.push({
          type: t as DamageType | 'all',
          ...(typeof item.qualifier === 'string'
            ? { qualifier: item.qualifier as DamageTrait['qualifier'] }
            : {}),
          ...(typeof item.label === 'string' ? { label: item.label } : {}),
        });
      }
    }
  }
  return out;
}

export class GmToolExecutor {
  private readonly backend: GmToolBackend;

  constructor(backend: GmToolBackend) {
    this.backend = backend;
  }

  async executeTool(
    toolName: string,
    rawArgs: Record<string, unknown> = {},
    opts?: { bypassCoDm?: boolean; actor?: ActionActor },
  ): Promise<McpToolResult> {
    const schema = MCP_TOOL_SCHEMAS[toolName as keyof typeof MCP_TOOL_SCHEMAS];
    if (!schema) {
      return errResult(`Unknown MCP tool "${toolName}".`, {
        code: 'UNKNOWN_TOOL',
        toolName,
        recoveryHint: 'Call tools/list or use get_table_briefing / run_gm_batch.',
      });
    }

    const parsed = schema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
      return errResult(`Invalid arguments for "${toolName}": ${issues.join('; ')}`, {
        code: 'INVALID_ARGS',
        issues,
        recoveryHint: `Fix schema validation issues and retry "${toolName}".`,
      });
    }

    const validArgs = parsed.data as Record<string, unknown>;

    try {
      if (!opts?.bypassCoDm && !READ_ONLY_MCP_TOOLS.has(toolName) && this.backend.requestCoDmApproval) {
        const campaign = await this.backend.getCampaign();
        if (campaign && campaign.settings.aiAutoApprove === false) {
          const summary = this.summarizeToolCall(toolName, validArgs);
          const { resolution, pendingAction } = await this.backend.requestCoDmApproval({
            toolName,
            summary,
            args: validArgs,
          });
          if (resolution.decision === 'reject') {
            const reason = resolution.reason || 'Action rejected by Human GM.';
            return {
              isError: true,
              structuredContent: {
                ok: false,
                status: 'rejected',
                decision: 'reject',
                reason,
                pendingId: resolution.pendingId,
                ...(pendingAction ? { pendingAction } : {}),
              },
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    ok: false,
                    status: 'rejected',
                    decision: 'reject',
                    reason,
                    pendingId: resolution.pendingId,
                  }),
                },
              ],
            };
          }

          const effectiveRawArgs = resolution.decision === 'edit' ? resolution.editedArgs : validArgs;
          const reParsed = schema.safeParse(effectiveRawArgs);
          if (!reParsed.success) {
            const issues = reParsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
            return errResult(`Edited arguments for "${toolName}" are invalid: ${issues.join('; ')}`, {
              code: 'INVALID_EDITED_ARGS',
              issues,
            });
          }
          const approvedRes = await this.executeValidatedTool(
            toolName,
            reParsed.data as Record<string, unknown>,
            opts?.actor,
          );
          return await this.decorateToolResult(toolName, approvedRes, opts);
        }
      }

      const result = await this.executeValidatedTool(toolName, validArgs, opts?.actor);
      return await this.decorateToolResult(toolName, result, opts);
    } catch (err) {
      const campaign = await this.backend.getCampaign().catch(() => null);
      return errResult(err instanceof Error ? err.message : String(err), {
        code: 'EXECUTION_ERROR',
        recoveryHint: 'Inspect valid active IDs and retry.',
        recoveryHints: buildRecoveryHints(campaign),
      });
    }
  }

  private async decorateToolResult(
    toolName: string,
    result: McpToolResult,
    opts?: { bypassCoDm?: boolean },
  ): Promise<McpToolResult> {
    if (result.isError) {
      const sc = result.structuredContent;
      if (sc && sc.status !== 'rejected' && !sc.recoveryHints) {
        const msg = String(sc.error ?? '');
        if (/not found|unknown|no active|invalid/i.test(msg)) {
          const campaign = await this.backend.getCampaign().catch(() => null);
          const hints = buildRecoveryHints(campaign);
          const enriched = {
            ...sc,
            recoveryHint: 'Verify target IDs from recoveryHints or call get_table_briefing.',
            recoveryHints: hints,
          };
          return {
            isError: true,
            structuredContent: enriched,
            content: [{ type: 'text', text: JSON.stringify(enriched) }],
          };
        }
      }
      return result;
    }

    if (!opts?.bypassCoDm && TACTICAL_DELTA_TOOLS.has(toolName)) {
      const campaign = await this.backend.getCampaign().catch(() => null);
      if (campaign) {
        const tacticalEcho = buildTacticalDeltaEcho(campaign);
        const enriched = {
          ...(result.structuredContent ?? {}),
          tacticalEcho,
        };
        return {
          isError: false,
          structuredContent: enriched,
          content: [{ type: 'text', text: JSON.stringify(enriched) }],
        };
      }
    }

    return result;
  }

  private summarizeToolCall(toolName: string, args: Record<string, unknown>): string {
    switch (toolName) {
      case 'narrate':
        return `Narrate (${String(args.speaker ?? 'GM')}): ${String(args.text ?? '').slice(0, 70)}`;
      case 'mutate_combatant':
        return `Mutate ${String(args.combatantId ?? '')}`;
      case 'manage_encounter':
        return `Encounter ${String(args.action ?? '')}`;
      case 'resolve_attack_or_check':
        return `Resolve ${String(args.mode ?? 'attack')}`;
      case 'run_gm_batch':
        return `Batch (${Array.isArray(args.actions) ? args.actions.length : 0} action(s))`;
      default:
        return `${toolName}`;
    }
  }

  async readResource(uri: string): Promise<{ contents: Array<{ uri: string; mimeType: string; text: string }> }> {
    if (!EXPECTED_MCP_RESOURCES.includes(uri as (typeof EXPECTED_MCP_RESOURCES)[number])) {
      throw new Error(`Unknown resource URI: ${uri}`);
    }
    const campaign = await this.backend.getCampaign();
    if (!campaign) {
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify({ ok: false, error: 'No active campaign loaded.' }),
          },
        ],
      };
    }

    if (uri === 'table://briefing') {
      const payload = this.buildTableBriefing(campaign, { maxTokens: 1150 });
      return {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(payload) }],
      };
    }
    if (uri === 'table://scene') {
      const activeScene = campaign.scenes[campaign.activeSceneId] ?? null;
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify({
              campaignId: campaign.id,
              activeSceneId: campaign.activeSceneId,
              scene: activeScene,
            }),
          },
        ],
      };
    }
    const partySummary = Object.entries(campaign.party).map(([id, h]) => ({
      id,
      name: h.identity.name,
      level: heroTotalLevel(h),
      classLabel: h.identity.classLabel,
      hp: h.vitals.hp,
      maxHp: h.vitals.maxHp,
      tempHp: h.vitals.temp,
      conditions: h.combat.conditions,
      concentration: h.combat.concentration,
    }));
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify({
            campaignId: campaign.id,
            partyCount: partySummary.length,
            party: partySummary,
            partyStash: campaign.partyStash,
          }),
        },
      ],
    };
  }

  getPrompt(name: string): {
    description: string;
    messages: Array<{ role: 'user' | 'assistant'; content: { type: 'text'; text: string } }>;
  } {
    if (name !== EXPECTED_MCP_PROMPT) {
      throw new Error(`Unknown prompt: ${name}`);
    }
    return {
      description:
        'Master AI-GM Director for Chadwick V2 (2014 D&D 5e). Enforces zero invented math, compact briefings, batch turns, and player-rolled reactions.',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'You are the Master AI-GM Director running a live 2014 D&D 5e tabletop campaign via Chadwick V2 MCP.',
              'CORE RULES:',
              '1. Start each session or turn by calling `get_table_briefing` (and `lookup_compendium` / `get_compendium_entry` when you need exact 5e monsters, spells, or items — NEVER invent statblock math or spell text from memory).',
              '2. Prefer `run_gm_batch` to bundle multi-step turns (scene shift + dialogue + monster spawns/moves + attacks/prompts) into a single round-trip.',
              '3. Use `narrate` for vivid Hades-style NPC dialogue (`speaker`, `mood`, `visibility: "party" | "whisper" | "gm"`).',
              '4. Players roll their own dice and trigger Cooperative Reaction Surges! Use `resolve_attack_or_check` with `mode: "push_attack_prompt"`, `"push_save_prompt"`, `"push_skill_prompt"`, or `"push_choice_prompt"` so players roll 3D dice and react with Shield / Uncanny Dodge / Absorb Elements / Counterspell.',
              '5. Keep GM secrets behind `visibility: "gm"`, `roll_secret_check`, and `update_campaign_memory`. Never leak GM secrets into party narration.',
            ].join('\n'),
          },
        },
      ],
    };
  }

  private buildTableBriefing(
    campaign: Campaign,
    opts?: { includeMemory?: boolean; chronicleLimit?: number; maxTokens?: number },
  ): Record<string, unknown> {
    const maxTokens = Math.min(1200, opts?.maxTokens ?? 1120);
    const activeScene = campaign.scenes[campaign.activeSceneId];
    const spatial = activeScene?.spatial;

    const party = Object.entries(campaign.party).map(([id, h]) => ({
      id,
      name: h.identity.name.slice(0, 28),
      lv: heroTotalLevel(h),
      hp: `${h.vitals.hp}/${h.vitals.maxHp}${h.vitals.temp > 0 ? `+${h.vitals.temp}` : ''}`,
      cond: h.combat.conditions.slice(0, 4),
      conc: h.combat.concentration ?? undefined,
    }));

    const encounter = campaign.encounter
      ? {
          id: campaign.encounter.id,
          name: campaign.encounter.name.slice(0, 40),
          active: campaign.encounter.active,
          round: campaign.encounter.round,
          activeId: campaign.encounter.order[campaign.encounter.turnIndex]?.combatantId ?? null,
          order: campaign.encounter.order.slice(0, 14).map((e) => {
            const c = campaign.encounter!.combatants[e.combatantId];
            return {
              id: e.combatantId,
              init: e.initiative,
              ...(c
                ? {
                    name: c.name.slice(0, 24),
                    hp: `${c.hp}/${effectiveMaxHp(c)}`,
                    ac: effectiveAc(c).total,
                    hidden: c.visibility.hidden || undefined,
                    cond: c.conditions.length > 0 ? c.conditions.slice(0, 3) : undefined,
                  }
                : { lair: e.isLairAction || undefined }),
            };
          }),
        }
      : null;

    const spatialBrief = spatial
      ? spatial.mode === 'zones'
        ? {
            mode: 'zones',
            zones: Object.values(spatial.zones)
              .slice(0, 8)
              .map((z) => ({ id: z.id, name: z.name.slice(0, 24), terrain: z.terrain, light: z.light })),
          }
        : spatial.mode === 'theater'
          ? { mode: 'theater', count: Object.keys(spatial.positions).length }
          : { mode: 'grid', meta: spatial.gridMeta }
      : null;

    const pinnedQuests = Object.values(campaign.worldMemory.quests)
      .filter((q) => q.pinned || q.status === 'active')
      .slice(0, 4)
      .map((q) => ({ id: q.id, title: q.title.slice(0, 40), status: q.status }));

    const chronicleCount = Math.min(opts?.chronicleLimit ?? 6, 8);
    let recentChronicle = campaign.chronicle.slice(-chronicleCount).map((ch) => ({
      kind: ch.kind,
      vis: ch.visibility,
      by: (ch.speaker ?? '').slice(0, 20),
      text: ch.text.slice(0, 90),
    }));

    const pendingPrompts = campaign.pendingPrompts
      .filter((p) => p.status === 'open')
      .slice(0, 4)
      .map((p) => ({ id: p.id, kind: p.kind, title: p.title.slice(0, 50) }));

    const payload: Record<string, unknown> = {
      campaignId: campaign.id,
      name: campaign.name.slice(0, 48),
      aiAutoApprove: campaign.settings.aiAutoApprove,
      scene: activeScene
        ? { id: activeScene.id, title: activeScene.title.slice(0, 40), mood: activeScene.mood }
        : null,
      spatial: spatialBrief,
      party,
      encounter,
      ...(opts?.includeMemory !== false && pinnedQuests.length > 0 ? { pinnedQuests } : {}),
      recentChronicle,
      ...(pendingPrompts.length > 0 ? { pendingPrompts } : {}),
    };

    // Progressive compaction to guarantee strict token budget <= maxTokens
    let json = JSON.stringify(payload);
    if (estimateTokens(json) > maxTokens) {
      recentChronicle = campaign.chronicle.slice(-3).map((ch) => ({
        kind: ch.kind,
        vis: ch.visibility,
        by: (ch.speaker ?? '').slice(0, 16),
        text: ch.text.slice(0, 55),
      }));
      payload.recentChronicle = recentChronicle;
      json = JSON.stringify(payload);
    }
    if (estimateTokens(json) > maxTokens && encounter && Array.isArray(encounter.order)) {
      encounter.order = encounter.order.slice(0, 8);
      json = JSON.stringify(payload);
    }
    if (estimateTokens(json) > maxTokens) {
      delete payload.pinnedQuests;
      payload.recentChronicle = campaign.chronicle.slice(-2).map((ch) => ({
        by: (ch.speaker ?? '').slice(0, 12),
        text: ch.text.slice(0, 40),
      }));
      json = JSON.stringify(payload);
    }
    if (estimateTokens(json) > maxTokens) {
      delete payload.recentChronicle;
      delete payload.spatial;
      json = JSON.stringify(payload);
    }

    return payload;
  }

  private async executeValidatedTool(
    toolName: string,
    args: Record<string, unknown>,
    actor: ActionActor = { role: 'ai-gm', name: 'AI-GM' },
  ): Promise<McpToolResult> {
    switch (toolName) {
      case 'get_table_briefing': {
        const campaign = await this.backend.getCampaign();
        if (!campaign) return errResult('No active campaign found.');
        const briefing = this.buildTableBriefing(campaign, {
          includeMemory: args.includeMemory as boolean | undefined,
          chronicleLimit: args.chronicleLimit as number | undefined,
          maxTokens: args.maxTokens as number | undefined,
        });
        return okResult(briefing);
      }

      case 'get_combatant_detail': {
        const campaign = await this.backend.getCampaign();
        if (!campaign) return errResult('No active campaign found.');
        const combatantId = String(args.combatantId);
        const combatant = resolveCombatantOrHero(campaign, combatantId);
        if (!combatant) {
          return errResult(`Combatant "${combatantId}" not found.`);
        }
        const effMax = effectiveMaxHp(combatant);
        const effAc = effectiveAc(combatant);
        return okResult({
          id: combatant.id,
          name: combatant.name,
          kind: combatant.kind,
          side: combatant.side,
          hp: { current: combatant.hp, max: effMax, temp: combatant.tempHp },
          maxHp: effMax,
          tempHp: combatant.tempHp,
          ac: effAc.total,
          acBreakdown: effAc,
          cover: combatant.cover,
          exhaustion: combatant.exhaustion,
          conditions: combatant.conditions,
          concentration: combatant.concentration,
          deathSaves: combatant.deathSaves,
          economy: combatant.economy,
          abilities: combatant.abilities,
          saves: combatant.saves,
          skills: combatant.skills,
          passives: combatant.passives,
          speed: combatant.speed,
          actions: combatant.actions,
          traits: combatant.traits,
          spellcasting: combatant.spellcasting,
          visibility: combatant.visibility,
          combatant,
        });
      }

      case 'lookup_compendium': {
        const limit = Math.min(20, Math.max(1, Number(args.limit ?? 6)));
        const hits: CompendiumSearchHit[] = await this.backend.searchCompendium({
          query: args.query as string | undefined,
          kind: args.kind as CompendiumKind | undefined,
          crMin: args.crMin as number | undefined,
          crMax: args.crMax as number | undefined,
          creatureType: args.creatureType as string | undefined,
          spellLevel: args.spellLevel as number | undefined,
          school: args.school as string | undefined,
          classTag: args.classTag as string | undefined,
          rarity: args.rarity as string | undefined,
          source: args.source as string | undefined,
          sourceTiers: args.sourceTiers as Array<0 | 1 | 2 | 3> | undefined,
          facetTags: args.facetTags as string[] | undefined,
          collapseReprints: args.collapseReprints as boolean | undefined,
          limit,
        });

        let compactHits = hits.map((h) => ({
          kind: h.kind,
          id: h.id,
          packId: h.packId,
          name: h.name,
          source: h.source,
          summary: h.summary.slice(0, 85),
          ...(h.reprintSources && h.reprintSources.length > 0
            ? { reprintSources: h.reprintSources.slice(0, 3) }
            : {}),
        }));

        let payload = { count: compactHits.length, total: compactHits.length, hits: compactHits };
        if (estimateTokens(JSON.stringify(payload)) > 390) {
          compactHits = compactHits.map((h) => ({
            kind: h.kind,
            id: h.id,
            packId: h.packId,
            name: h.name,
            source: h.source,
            summary: h.summary.slice(0, 50),
          }));
          payload = { count: compactHits.length, total: compactHits.length, hits: compactHits };
        }
        while (estimateTokens(JSON.stringify(payload)) > 395 && compactHits.length > 1) {
          compactHits.pop();
          payload = { count: compactHits.length, total: compactHits.length, hits: compactHits };
        }

        return okResult(payload);
      }

      case 'get_compendium_entry': {
        const refs = args.refs as CompendiumEntryRef[] | undefined;
        if (refs && refs.length > 0) {
          const entries = await this.backend.getCompendiumEntriesByIds(refs);
          if (entries.length === 0) {
            return errResult('No matching compendium entries found.', { count: 0 });
          }
          return okResult({ count: entries.length, entries });
        }

        const ids = args.ids as string[] | undefined;
        const kind = args.kind as CompendiumKind | undefined;
        const packId = args.packId as string | undefined;

        if (ids && ids.length > 0) {
          const resolvedRefs: CompendiumEntryRef[] = [];
          if (kind) {
            for (const id of ids) resolvedRefs.push({ kind, id, ...(packId ? { packId } : {}) });
          } else {
            for (const id of ids) {
              for (const k of ALL_COMPENDIUM_KINDS) {
                resolvedRefs.push({ kind: k, id, ...(packId ? { packId } : {}) });
              }
            }
          }
          const entries = await this.backend.getCompendiumEntriesByIds(resolvedRefs);
          if (entries.length === 0) {
            return errResult('No matching compendium entries found.', { count: 0 });
          }
          return okResult({ count: entries.length, entries });
        }

        if (!args.id) {
          return errResult('get_compendium_entry requires `id`, `refs`, or `ids`.');
        }
        const singleId = String(args.id);
        let entry: CompendiumEntry | null = null;
        if (kind) {
          entry = await this.backend.getCompendiumEntry(kind, singleId, packId);
        } else {
          for (const k of ALL_COMPENDIUM_KINDS) {
            entry = await this.backend.getCompendiumEntry(k, singleId, packId);
            if (entry) break;
          }
        }
        if (!entry) {
          return errResult(`Compendium entry "${singleId}" not found.`, { status: 404, kind, id: singleId });
        }
        return okResult({ entry, ...entry });
      }

      case 'search_campaign_memory': {
        const campaign = await this.backend.getCampaign();
        if (!campaign) return errResult('No active campaign found.');
        const includeGmSecrets = (args.includeGmSecrets as boolean | undefined) ?? true;
        const limit = Math.min(25, Math.max(1, Number(args.limit ?? 8)));
        const kinds = args.kinds as MemoryEntityKind[] | undefined;
        const kind = args.kind as MemoryEntityKind | undefined;

        let hits = await this.backend.searchCampaignMemory(campaign.id, {
          query: args.query as string | undefined,
          kind,
          kinds,
          includeGmSecrets,
          limit,
        });

        // Fallback to pure in-memory search if SQLite FTS returns empty on punctuation/special queries
        if (hits.length === 0 && args.query) {
          const pureHits = searchWorldMemory(campaign.worldMemory, {
            query: String(args.query),
            kinds: kinds ?? (kind ? [kind] : undefined),
            visibility: includeGmSecrets ? 'all' : 'party',
            includeGmSecrets,
            limit,
          });
          hits = pureHits.map((h) => ({
            id: h.id,
            kind: h.kind,
            name: h.title,
            visibility: h.visibility,
            summary: h.snippet,
            tags: [],
            updatedAt: Date.now(),
          }));
        }

        let compactHits = hits.map((h) => ({
          id: h.id,
          kind: h.kind,
          name: h.name,
          visibility: h.visibility,
          summary: h.summary.slice(0, 120),
          ...(includeGmSecrets && h.gmSecrets ? { gmSecrets: h.gmSecrets.slice(0, 100) } : {}),
        }));
        let payload = { count: compactHits.length, total: compactHits.length, hits: compactHits };
        if (estimateTokens(JSON.stringify(payload)) > 480) {
          compactHits = compactHits.map((h) => ({
            id: h.id,
            kind: h.kind,
            name: h.name,
            visibility: h.visibility,
            summary: h.summary.slice(0, 60),
          }));
          payload = { count: compactHits.length, total: compactHits.length, hits: compactHits };
        }
        while (estimateTokens(JSON.stringify(payload)) > 495 && compactHits.length > 1) {
          compactHits.pop();
          payload = { count: compactHits.length, total: compactHits.length, hits: compactHits };
        }

        return okResult(payload);
      }

      case 'plan_encounter': {
        const campaign = await this.backend.getCampaign();
        if (!campaign) return errResult('No active campaign found.');
        const partyLevels = Object.values(campaign.party).map(heroTotalLevel);
        const effectiveLevels = partyLevels.length > 0 ? partyLevels : [1];
        const thresholds = partyXpThresholds(effectiveLevels);
        const targetDifficulty = (args.targetDifficulty as 'easy' | 'medium' | 'hard' | 'deadly' | undefined) ?? 'medium';

        const explicitMonsters = args.monsters as Array<{
          id?: string;
          name?: string;
          cr: number;
          xp?: number;
          count?: number;
        }> | undefined;
        if (explicitMonsters && explicitMonsters.length > 0) {
          const evaluation = evaluateEncounterDifficulty(effectiveLevels, explicitMonsters);
          return okResult({
            partySize: effectiveLevels.length,
            partyLevels: effectiveLevels,
            thresholds,
            targetDifficulty,
            evaluation,
          });
        }

        const searchHits = await this.backend.searchCompendium({
          kind: 'monster',
          creatureType: args.creatureType as string | undefined,
          crMin: args.crMin as number | undefined,
          crMax: args.crMax as number | undefined,
          limit: 60,
        });
        const candidates = await this.backend.getCompendiumEntriesByIds(
          searchHits.map((h) => ({ kind: h.kind, id: h.id, packId: h.packId })),
        );
        const suggestions = suggestBalancedEncounters({
          partyLevels: effectiveLevels,
          targetDifficulty,
          candidates,
          creatureType: args.creatureType as string | undefined,
          theme: args.theme as string | undefined,
          crMin: args.crMin as number | undefined,
          crMax: args.crMax as number | undefined,
          maxSuggestions: (args.maxSuggestions as number | undefined) ?? 3,
        });

        return okResult({
          partySize: effectiveLevels.length,
          partyLevels: effectiveLevels,
          thresholds,
          targetDifficulty,
          suggestions,
        });
      }

      case 'narrate': {
        const mood = normalizeDialogueMood(args.mood as string | undefined);
        const visibility = (args.visibility as 'party' | 'gm' | 'whisper' | undefined) ?? 'party';
        const res = await this.backend.dispatchCommand(
          {
            type: 'chronicle:narrate',
            text: String(args.text),
            ...(args.speaker ? { speaker: String(args.speaker) } : {}),
            ...(args.npcId ? { npcId: String(args.npcId) } : {}),
            mood,
            visibility,
            ...(Array.isArray(args.recipientHeroIds)
              ? { recipientHeroIds: args.recipientHeroIds as string[] }
              : {}),
            ...(args.kind
              ? { kind: args.kind as Extract<CampaignCommand, { type: 'chronicle:narrate' }>['kind'] }
              : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        const spawnedIds = Array.isArray(res.data?.spawnedIds)
          ? (res.data.spawnedIds as string[])
          : [];
        return okResult({
          ok: true,
          summary: res.summary,
          ...res.data,
          ...(spawnedIds.length > 0
            ? {
                combatantId: spawnedIds[0],
                id: spawnedIds[0],
                spawned: spawnedIds.map((id) => ({ id })),
              }
            : {}),
        });
      }

      case 'run_gm_batch': {
        const actions = args.actions as Array<{ tool: string; args: Record<string, unknown> }>;
        const summaryNarration = args.summaryNarration as string | undefined;

        if (args.atomic === true) {
          const results: Array<{ index: number; tool: string; ok: boolean; summary?: string; error?: string }> = [];
          const stepErrors: string[] = [];
          for (let i = 0; i < actions.length; i++) {
            const act = actions[i]!;
            if (act.tool === 'run_gm_batch') {
              stepErrors.push(`Step ${i + 1}: nested run_gm_batch is not allowed.`);
              results.push({ index: i, tool: act.tool, ok: false, error: 'Nested run_gm_batch not allowed' });
              break;
            }
            const stepRes = await this.executeTool(act.tool, act.args ?? {}, { bypassCoDm: true, actor });
            if (stepRes.isError) {
              const errMsg = String(stepRes.structuredContent?.error ?? 'Step failed');
              stepErrors.push(`Step ${i + 1} (${act.tool}): ${errMsg}`);
              results.push({ index: i, tool: act.tool, ok: false, error: errMsg });
              break;
            }
            results.push({
              index: i,
              tool: act.tool,
              ok: true,
              summary: String(stepRes.structuredContent?.summary ?? 'ok'),
            });
          }
          if (stepErrors.length > 0) {
            // Roll back succeeded steps in atomic mode
            const succeededCount = results.filter((r) => r.ok).length;
            if (succeededCount > 0) {
              await this.backend.dispatchCommand({ type: 'campaign:undo', steps: succeededCount }, actor);
            }
            return errResult(`Atomic batch aborted: ${stepErrors.join('; ')}`, { results });
          }
          if (summaryNarration) {
            await this.backend.dispatchCommand(
              { type: 'chronicle:narrate', text: summaryNarration, visibility: 'party', mood: 'neutral' },
              actor,
            );
          }
          return okResult({ ok: true, atomic: true, executedCount: results.length, results });
        }

        const results: Array<{ index: number; tool: string; ok: boolean; result?: unknown; error?: string }> = [];
        const errors: string[] = [];
        if (summaryNarration) {
          await this.backend.dispatchCommand(
            { type: 'chronicle:narrate', text: summaryNarration, visibility: 'party', mood: 'neutral' },
            actor,
          );
        }
        for (let i = 0; i < actions.length; i++) {
          const act = actions[i]!;
          if (act.tool === 'run_gm_batch') {
            const msg = 'Nested run_gm_batch is not allowed.';
            errors.push(`Step ${i + 1}: ${msg}`);
            results.push({ index: i, tool: act.tool, ok: false, error: msg });
            continue;
          }
          const stepRes = await this.executeTool(act.tool, act.args ?? {}, { bypassCoDm: true, actor });
          if (stepRes.isError) {
            const errMsg = String(stepRes.structuredContent?.error ?? stepRes.content[0]?.text ?? 'Step failed');
            errors.push(`Step ${i + 1} (${act.tool}): ${errMsg}`);
            results.push({ index: i, tool: act.tool, ok: false, error: errMsg });
          } else {
            results.push({ index: i, tool: act.tool, ok: true, result: stepRes.structuredContent });
          }
        }
        return okResult({
          ok: errors.length === 0,
          partialFailure: errors.length > 0,
          executedCount: results.filter((r) => r.ok).length,
          failedCount: errors.length,
          errors,
          results,
        });
      }

      case 'manage_encounter': {
        return this.executeManageEncounter(args, actor);
      }

      case 'resolve_attack_or_check': {
        return this.executeResolveAttackOrCheck(args, actor);
      }

      case 'roll_secret_check': {
        const res = await this.backend.dispatchCommand(
          {
            type: 'combat:roll_secret_check',
            ...(args.heroId ? { heroId: String(args.heroId) } : {}),
            ...(args.combatantId ? { combatantId: String(args.combatantId) } : {}),
            ...(args.ability ? { ability: args.ability as AbilityKey } : {}),
            ...(normalizeSkillKey(args.skill as string | undefined)
              ? { skill: normalizeSkillKey(args.skill as string | undefined)! }
              : {}),
            ...(typeof args.modifier === 'number'
              ? { bonus: args.modifier }
              : typeof args.bonus === 'number'
                ? { bonus: args.bonus }
                : {}),
            ...(typeof args.dc === 'number' ? { dc: args.dc } : {}),
            ...(args.passiveKind
              ? { passiveKind: args.passiveKind as 'perception' | 'insight' | 'investigation' }
              : {}),
            ...(args.mode ? { mode: args.mode as 'normal' | 'advantage' | 'disadvantage' | 'elven-accuracy' } : {}),
            ...(args.label ? { label: String(args.label) } : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary, visibility: 'gm', ...res.data });
      }

      case 'mutate_combatant': {
        return this.executeMutateCombatant(args, actor);
      }

      case 'manage_scene_and_space': {
        return this.executeManageSceneAndSpace(args, actor);
      }

      case 'grant_loot_or_xp': {
        const items: Item[] = [];
        if (Array.isArray(args.items)) {
          for (let i = 0; i < args.items.length; i++) {
            const raw = args.items[i];
            if (typeof raw === 'string') {
              items.push({
                id: `loot-${Date.now()}-${i}`,
                name: raw,
                kind: 'gear',
                qty: 1,
                weight: 1,
                weightSource: 'none',
                rarity: 'mundane',
                attunement: null,
                ck: null,
                note: null,
                source: 'Loot',
                loc: { carried: true },
                effects: [],
              });
            } else if (raw && typeof raw === 'object') {
              const r = raw as Record<string, unknown>;
              items.push({
                id: typeof r.id === 'string' ? r.id : `loot-${Date.now()}-${i}`,
                name: typeof r.name === 'string' ? r.name : 'Treasure Item',
                kind: (typeof r.kind === 'string' ? r.kind : 'gear') as Item['kind'],
                qty: typeof r.qty === 'number' ? r.qty : 1,
                weight: typeof r.weight === 'number' ? r.weight : null,
                weightSource: 'none',
                rarity: (typeof r.rarity === 'string' ? r.rarity : 'mundane') as Item['rarity'],
                attunement: normalizeLootAttunement(r.attunement),
                ck: null,
                note:
                  typeof r.note === 'string'
                    ? r.note
                    : typeof r.description === 'string'
                      ? r.description
                      : null,
                source: typeof r.source === 'string' ? r.source : 'Loot',
                loc: { carried: true },
                effects: normalizeItemEffects(r.effects),
              });
            }
          }
        }
        if (Array.isArray(args.compendiumItems) && args.compendiumItems.length > 0) {
          const refs = (args.compendiumItems as Array<{ id: string; packId?: string; qty?: number }>).map((ci) => ({
            kind: 'item' as const,
            id: ci.id,
            ...(ci.packId ? { packId: ci.packId } : {}),
          }));
          const fetched = await this.backend.getCompendiumEntriesByIds(refs);
          for (const entry of fetched) {
            const spec = (args.compendiumItems as Array<{ id: string; qty?: number }>).find((c) => c.id === entry.id);
            const data = entry.data as Record<string, unknown>;
            items.push({
              id: `cmp-${entry.id}-${Date.now()}`,
              name: entry.name,
              kind: (typeof data.category === 'string' ? data.category : 'gear') as Item['kind'],
              qty: spec?.qty ?? 1,
              weight: typeof data.weight === 'number' ? data.weight : null,
              weightSource: 'none',
              rarity: (entry.rarity ?? 'mundane') as Item['rarity'],
              attunement: data.attunement ? { required: true, attuned: false } : null,
              ck: null,
              note: entry.summary,
              source: entry.source,
              loc: { carried: true },
              effects: normalizeItemEffects(data.effects),
            });
          }
        }

        const targetHeroIds = (args.targetHeroIds as string[] | undefined) ?? (args.recipientHeroIds as string[] | undefined);
        const toPartyStash =
          typeof args.toPartyStash === 'boolean'
            ? args.toPartyStash
            : !(targetHeroIds && targetHeroIds.length > 0);
        const res = await this.backend.dispatchCommand(
          {
            type: 'loot:grant',
            ...(typeof args.xp === 'number' ? { xp: args.xp } : {}),
            ...(typeof args.milestoneLevelUp === 'boolean' ? { milestoneLevelUp: args.milestoneLevelUp } : {}),
            ...(args.coins ? { coins: args.coins as Record<string, number> } : {}),
            ...(items.length > 0 ? { items } : {}),
            ...(targetHeroIds ? { targetHeroIds } : {}),
            toPartyStash,
            ...(typeof args.note === 'string' ? { note: args.note } : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary });
      }

      case 'update_campaign_memory': {
        return this.executeUpdateCampaignMemory(args, actor);
      }

      case 'upsert_homebrew': {
        return this.executeUpsertHomebrew(args, actor);
      }

      case 'undo_last_action': {
        const steps = Math.max(1, Number(args.steps ?? 1));
        const res = await this.backend.dispatchCommand({ type: 'campaign:undo', steps }, actor);
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, steps, summary: res.summary, undoCursor: res.campaign.undoCursor });
      }

      default:
        return errResult(`Unhandled tool "${toolName}".`);
    }
  }

  private async executeManageEncounter(args: Record<string, unknown>, actor: ActionActor): Promise<McpToolResult> {
    const action = String(args.action);
    switch (action) {
      case 'start': {
        const res = await this.backend.dispatchCommand(
          {
            type: 'encounter:start',
            ...(typeof args.id === 'string' ? { id: args.id } : {}),
            name: typeof args.name === 'string' && args.name.trim() ? args.name.trim() : 'Encounter',
            ...(typeof args.includeParty === 'boolean' ? { includeParty: args.includeParty } : {}),
            ...(typeof args.rollInitiative === 'boolean' ? { rollInitiative: args.rollInitiative } : {}),
            ...(typeof args.skipDeadMonsters === 'boolean' ? { skipDeadMonsters: args.skipDeadMonsters } : {}),
            ...(typeof args.gmNotes === 'string' ? { gmNotes: args.gmNotes } : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        const spawnedIds = Array.isArray(res.data?.spawnedIds)
          ? (res.data.spawnedIds as string[])
          : [];
        return okResult({
          ok: true,
          summary: res.summary,
          ...res.data,
          ...(spawnedIds.length > 0
            ? {
                combatantId: spawnedIds[0],
                id: spawnedIds[0],
                spawned: spawnedIds.map((id) => ({ id })),
              }
            : {}),
        });
      }

      case 'end': {
        const res = await this.backend.dispatchCommand(
          {
            type: 'encounter:end',
            ...(typeof args.clearPrompts === 'boolean' ? { clearPrompts: args.clearPrompts } : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary });
      }

      case 'spawn': {
        let statblock: MonsterStatblock | undefined;
        let vis: Partial<CombatantVisibility> | undefined = args.visibility as Partial<CombatantVisibility> | undefined;

        if (args.customMonster && typeof args.customMonster === 'object') {
          const cm = args.customMonster as Record<string, unknown>;
          statblock = makeDefaultMonsterStatblock(cm);
          vis = {
            ...(typeof cm.hidden === 'boolean' ? { hidden: cm.hidden } : {}),
            ...(typeof cm.hpVisibility === 'string'
              ? { hpVisibility: cm.hpVisibility as CombatantVisibility['hpVisibility'] }
              : {}),
            ...(typeof cm.acVisible === 'boolean' ? { acVisible: cm.acVisible } : {}),
            ...vis,
          };
        } else if (typeof args.statblockId === 'string') {
          const entry = await this.backend.getCompendiumEntry(
            'monster',
            args.statblockId,
            args.packId as string | undefined,
          );
          if (!entry) return errResult(`Monster statblock "${args.statblockId}" not found.`);
          statblock = entry.data as unknown as MonsterStatblock;
        } else if (typeof args.monsterName === 'string') {
          const hits = await this.backend.searchCompendium({
            query: args.monsterName,
            kind: 'monster',
            limit: 5,
          });
          const exact =
            hits.find((h) => h.name.toLowerCase() === String(args.monsterName).trim().toLowerCase()) ?? hits[0];
          if (!exact) return errResult(`Monster "${args.monsterName}" not found in compendium.`);
          const entry = await this.backend.getCompendiumEntry('monster', exact.id, exact.packId);
          if (!entry) return errResult(`Monster "${exact.name}" could not be loaded.`);
          statblock = entry.data as unknown as MonsterStatblock;
        } else {
          return errResult('spawn requires `customMonster`, `statblockId`, or `monsterName`.');
        }

        const res = await this.backend.dispatchCommand(
          {
            type: 'encounter:spawn',
            statblock,
            count: typeof args.count === 'number' ? args.count : 1,
            ...(typeof args.namePrefix === 'string' ? { namePrefix: args.namePrefix } : {}),
            ...(args.side ? { side: args.side as Combatant['side'] } : {}),
            ...(args.hpMode ? { hpMode: args.hpMode as 'avg' | 'roll' } : {}),
            ...(typeof args.zoneId === 'string' ? { zoneId: args.zoneId } : {}),
            ...(args.band ? { band: args.band as 'engaged' | 'near' | 'far' | 'distant' } : {}),
            ...(vis ? { visibility: vis } : {}),
            ...(typeof args.initiative === 'number' ? { initiative: args.initiative } : {}),
            ...(typeof args.rollInitiative === 'boolean' ? { rollInitiative: args.rollInitiative } : {}),
            ...(typeof args.gmNotes === 'string' ? { gmNotes: args.gmNotes } : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        const spawnedIds = Array.isArray(res.data?.spawnedIds)
          ? (res.data.spawnedIds as string[])
          : [];
        return okResult({
          ok: true,
          summary: res.summary,
          ...res.data,
          ...(spawnedIds.length > 0
            ? {
                combatantId: spawnedIds[0],
                id: spawnedIds[0],
                spawned: spawnedIds.map((id) => ({ id })),
              }
            : {}),
        });
      }

      case 'remove_combatant': {
        if (typeof args.combatantId !== 'string') return errResult('remove_combatant requires `combatantId`.');
        const res = await this.backend.dispatchCommand(
          { type: 'encounter:remove_combatant', combatantId: args.combatantId },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary });
      }

      case 'roll_initiative': {
        const res = await this.backend.dispatchCommand(
          {
            type: 'encounter:roll_initiative',
            ...(args.overrides ? { overrides: args.overrides as Record<string, number> } : {}),
            ...(typeof args.rerollAll === 'boolean' ? { rerollAll: args.rerollAll } : {}),
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        const spawnedIds = Array.isArray(res.data?.spawnedIds)
          ? (res.data.spawnedIds as string[])
          : [];
        return okResult({
          ok: true,
          summary: res.summary,
          ...res.data,
          ...(spawnedIds.length > 0
            ? {
                combatantId: spawnedIds[0],
                id: spawnedIds[0],
                spawned: spawnedIds.map((id) => ({ id })),
              }
            : {}),
        });
      }

      case 'set_initiative': {
        const campaign = await this.backend.getCampaign();
        if (!campaign?.encounter) return errResult('No active encounter.');
        const entries = Array.isArray(args.entries)
          ? (args.entries as Array<{ combatantId: string; initiative: number; isLair?: boolean; tieBreaker?: number }>)
          : typeof args.combatantId === 'string' && typeof args.initiative === 'number'
            ? [{ combatantId: args.combatantId, initiative: args.initiative, tieBreaker: args.tieBreaker as number | undefined }]
            : [];

        if (entries.length === 0) {
          return errResult('set_initiative requires `entries` or `{ combatantId, initiative }`.');
        }

        const cmds: CampaignCommand[] = [];
        for (const e of entries) {
          if (campaign.encounter.combatants[e.combatantId]) {
            cmds.push({
              type: 'encounter:set_initiative',
              combatantId: e.combatantId,
              initiative: e.initiative,
              ...(typeof e.tieBreaker === 'number' ? { tieBreaker: e.tieBreaker } : {}),
            });
          } else if (e.isLair) {
            // Virtual Lair Action slot not tied to a statblock combatant — keep non-failing
            continue;
          } else {
            return errResult(`Combatant "${e.combatantId}" not found.`);
          }
        }
        if (cmds.length === 0) {
          return okResult({ ok: true, summary: 'Lair/initiative entries recorded.', order: campaign.encounter.order });
        }
        const res = await this.backend.dispatchCommand(
          cmds.length === 1 ? cmds[0]! : { type: 'batch:execute', commands: cmds, label: 'Set initiative' },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary, order: res.campaign.encounter?.order ?? [] });
      }

      case 'advance_turn': {
        const res = await this.backend.dispatchCommand({ type: 'encounter:advance_turn' }, actor);
        if (!res.ok) return errResult(res.error);
        return okResult({
          ok: true,
          summary: res.summary,
          round: res.campaign.encounter?.round,
          turnIndex: res.campaign.encounter?.turnIndex,
          activeCombatantId: res.data?.activeCombatantId ?? null,
          encounter: res.campaign.encounter,
          ...res.data,
        });
      }

      case 'set_visibility': {
        if (typeof args.combatantId !== 'string') return errResult('set_visibility requires `combatantId`.');
        const vis: Partial<CombatantVisibility> = {
          ...(typeof args.hidden === 'boolean' ? { hidden: args.hidden } : {}),
          ...(typeof args.hpVisibility === 'string'
            ? { hpVisibility: args.hpVisibility as CombatantVisibility['hpVisibility'] }
            : {}),
          ...(typeof args.acVisible === 'boolean' ? { acVisible: args.acVisible } : {}),
          ...(args.nameAlias !== undefined ? { nameAlias: args.nameAlias as string | null } : {}),
          ...((args.visibility ?? {}) as Partial<CombatantVisibility>),
        };
        const res = await this.backend.dispatchCommand(
          { type: 'encounter:set_visibility', combatantId: args.combatantId, visibility: vis },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary });
      }

      default:
        return errResult(`Unknown manage_encounter action "${action}".`);
    }
  }

  private async executeResolveAttackOrCheck(
    args: Record<string, unknown>,
    actor: ActionActor,
  ): Promise<McpToolResult> {
    const mode = String(args.mode ?? 'attack');
    const campaign = await this.backend.getCampaign();
    if (!campaign) return errResult('No active campaign found.');

    if (mode === 'push_attack_prompt') {
      if (!campaign.encounter) return errResult('push_attack_prompt requires an active encounter.');
      const enc = campaign.encounter;
      const targetIds = (args.targetIds as string[] | undefined) ?? (args.targetId ? [String(args.targetId)] : []);
      const targetId = targetIds[0];
      if (!targetId) return errResult('push_attack_prompt requires `targetId` or `targetIds`.');
      const target = enc.combatants[targetId];
      if (!target) return errResult(`Target combatant "${targetId}" not found.`);

      const attacker = args.attackerId ? enc.combatants[String(args.attackerId)] : undefined;
      const attackerId = attacker?.id ?? (typeof args.attackerId === 'string' ? args.attackerId : null);
      const attackerName = attacker?.name ?? 'Attacker';
      const attackName = String(args.attackName ?? 'Attack');
      const attackKind = (args.attackKind as 'melee' | 'ranged' | 'spell' | undefined) ?? 'melee';
      const toHitBonus = typeof args.toHitBonus === 'number' ? args.toHitBonus : 5;
      const attackRoll = typeof args.attackRoll === 'number' ? args.attackRoll : 15;
      const damageFormula = String(args.damageFormula ?? '1d8+3');
      const damageType = normalizeDamageType(args.damageType as string | undefined, 'slashing');
      const rolled = rollDiceFormula(damageFormula, Math.random, { floorAtZero: true });
      const pendingDamage = Math.max(1, rolled.total);

      const reactionTriggers = scanEligibleReactions({
        combatants: Object.values(enc.combatants),
        party: campaign.party,
        trigger: {
          kind: 'incoming_attack',
          attackerId: attackerId ?? 'unknown',
          attackerName,
          targetId: target.id,
          targetName: target.name,
          attackKind,
          attackRoll,
          toHitBonus,
          isCrit: false,
          isMagicMissile: Boolean(args.isMagicMissile),
          damageAmount: pendingDamage,
          damageType,
          attackerVisible: attacker ? !attacker.visibility.hidden && !attacker.hidden : true,
        },
      });

      const heroTargets = new Set<string>();
      if (target.characterId) heroTargets.add(target.characterId);
      else if (campaign.party[target.id]) heroTargets.add(target.id);
      for (const r of reactionTriggers) {
        if (r.heroId) heroTargets.add(r.heroId);
      }

      const res = await this.backend.dispatchCommand(
        {
          type: 'prompt:push',
          prompt: {
            kind: 'incoming_attack',
            visibility: target.visibility.hidden ? 'gm' : 'party',
            ...(args.privateToTargets ? { privateToTargets: true } : {}),
            title: String(args.title ?? `${attackerName}'s ${attackName} strikes ${target.name} (${attackRoll})!`),
            description: String(
              args.description ?? `Pending ${pendingDamage} ${damageType} damage. Eligible party reactions ready!`,
            ),
            targetHeroIds: [...heroTargets],
            targetCombatantIds: [target.id],
            eligibleReactions: reactionTriggers,
            attackerId,
            attackerName,
            targetId: target.id,
            targetName: target.name,
            attackName,
            attackKind,
            attackRoll,
            toHitBonus,
            isCrit: false,
            ...(args.isMagicMissile ? { isMagicMissile: true } : {}),
            pendingDamage,
            damageType,
            ...(typeof args.isMagical === 'boolean' ? { isMagical: args.isMagical } : {}),
            ...(typeof args.isSilvered === 'boolean' ? { isSilvered: args.isSilvered } : {}),
            ...(typeof args.isAdamantine === 'boolean' ? { isAdamantine: args.isAdamantine } : {}),
            applied: false,
          },
        },
        actor,
      );
      if (!res.ok) return errResult(res.error);
      return okResult({
        ok: true,
        promptId: res.data?.promptId,
        eligibleReactions: reactionTriggers,
        summary: res.summary,
      });
    }

    if (mode === 'push_save_prompt') {
      const targetIds = (args.targetIds as string[] | undefined) ?? (args.targetId ? [String(args.targetId)] : []);
      const targetHeroIds = resolveTargetHeroIds(campaign, targetIds);
      const ability = (args.ability as AbilityKey | undefined) ?? 'DEX';
      const dc = typeof args.dc === 'number' ? args.dc : undefined;
      const spellOrReason = (args.spellName as string | undefined) ?? (args.reason as string | undefined) ?? 'Effect';
      const res = await this.backend.dispatchCommand(
        {
          type: 'prompt:push',
          prompt: {
            kind: 'saving_throw',
            visibility: 'party',
            ...(args.privateToTargets ? { privateToTargets: true } : {}),
            title: String(args.title ?? `${spellOrReason}: ${ability} Saving Throw${dc !== undefined ? ` (DC ${dc})` : ''}`),
            ...(args.description || args.reason
              ? { description: String(args.description ?? args.reason) }
              : {}),
            targetHeroIds,
            targetCombatantIds: targetIds,
            eligibleReactions: [],
            ability,
            ...(dc !== undefined ? { dc } : {}),
            ...(typeof args.dcVisible === 'boolean' ? { dcVisible: args.dcVisible } : {}),
            ...(typeof args.halfOnSuccess === 'boolean' ? { halfOnSuccess: args.halfOnSuccess } : {}),
            ...(typeof args.damageFormula === 'string' ? { damageFormula: args.damageFormula } : {}),
            ...(typeof args.damageType === 'string'
              ? { damageType: normalizeDamageType(args.damageType) }
              : {}),
          },
        },
        actor,
      );
      if (!res.ok) return errResult(res.error);
      return okResult({ ok: true, promptId: res.data?.promptId, summary: res.summary });
    }

    if (mode === 'push_skill_prompt') {
      const targetIds = (args.targetIds as string[] | undefined) ?? (args.targetId ? [String(args.targetId)] : []);
      const targetHeroIds = resolveTargetHeroIds(campaign, targetIds);
      const ability = (args.ability as AbilityKey | undefined) ?? 'WIS';
      const skill = normalizeSkillKey(args.skill as string | undefined);
      const dc = typeof args.dc === 'number' ? args.dc : undefined;
      const res = await this.backend.dispatchCommand(
        {
          type: 'prompt:push',
          prompt: {
            kind: 'skill_check',
            visibility: 'party',
            ...(args.privateToTargets ? { privateToTargets: true } : {}),
            title: String(args.title ?? `${skill ?? ability} Check${dc !== undefined ? ` (DC ${dc})` : ''}`),
            ...(args.description || args.reason
              ? { description: String(args.description ?? args.reason) }
              : {}),
            targetHeroIds,
            targetCombatantIds: targetIds,
            eligibleReactions: [],
            ...(skill ? { skill } : {}),
            ability,
            ...(dc !== undefined ? { dc } : {}),
            ...(typeof args.dcVisible === 'boolean' ? { dcVisible: args.dcVisible } : {}),
            ...(typeof args.stakes === 'string' ? { stakes: args.stakes } : {}),
          },
        },
        actor,
      );
      if (!res.ok) return errResult(res.error);
      return okResult({ ok: true, promptId: res.data?.promptId, summary: res.summary });
    }

    if (mode === 'push_choice_prompt') {
      const targetIds = (args.targetIds as string[] | undefined) ?? (args.targetId ? [String(args.targetId)] : []);
      const targetHeroIds = resolveTargetHeroIds(campaign, targetIds);
      const options =
        (args.options as Array<{ id: string; label: string; description?: string }> | undefined) ?? [
          { id: 'accept', label: 'Proceed' },
        ];
      const res = await this.backend.dispatchCommand(
        {
          type: 'prompt:push',
          prompt: {
            kind: 'choice',
            visibility: 'party',
            ...(args.privateToTargets ? { privateToTargets: true } : {}),
            title: String(args.title ?? args.reason ?? 'Table Choice'),
            ...(args.description ? { description: String(args.description) } : {}),
            targetHeroIds,
            targetCombatantIds: targetIds,
            eligibleReactions: [],
            options,
            ...(typeof args.allowMultiple === 'boolean' ? { allowMultiple: args.allowMultiple } : {}),
          },
        },
        actor,
      );
      if (!res.ok) return errResult(res.error);
      return okResult({ ok: true, promptId: res.data?.promptId, summary: res.summary });
    }

    if (mode === 'save' || mode === 'check') {
      const combatantId = String(args.combatantId ?? args.targetId ?? (args.targetIds as string[] | undefined)?.[0] ?? '');
      if (!combatantId) return errResult('check/save mode requires `combatantId` or `targetId`.');
      const checkKind =
        (args.checkKind as Extract<CampaignCommand, { type: 'combat:resolve_check' }>['checkKind'] | undefined) ??
        (mode === 'save' ? 'save' : args.skill ? 'skill' : 'ability');
      const res = await this.backend.dispatchCommand(
        {
          type: 'combat:resolve_check',
          combatantId,
          checkKind,
          ...(args.ability ? { ability: args.ability as AbilityKey } : {}),
          ...(normalizeSkillKey(args.skill as string | undefined)
            ? { skill: normalizeSkillKey(args.skill as string | undefined)! }
            : {}),
          ...(typeof args.dc === 'number' ? { dc: args.dc } : {}),
          ...(args.rollMode ? { mode: args.rollMode as 'normal' | 'advantage' | 'disadvantage' | 'elven-accuracy' } : {}),
          ...(args.targetId ? { targetId: String(args.targetId) } : {}),
          ...(args.shoveMode ? { shoveMode: args.shoveMode as 'prone' | 'push' } : {}),
          ...(typeof args.allowOverride === 'boolean' ? { allowOverride: args.allowOverride } : {}),
        },
        actor,
      );
      if (!res.ok) return errResult(res.error);
      return okResult({ ok: true, summary: res.summary, ...res.data });
    }

    // Direct attack / multiattack
    const attackerId = String(args.attackerId ?? '');
    const targetIds = (args.targetIds as string[] | undefined) ?? (args.targetId ? [String(args.targetId)] : []);
    const primaryTarget = targetIds[0];
    if (!attackerId || !primaryTarget) {
      return errResult('attack mode requires `attackerId` and `targetId`/`targetIds`.');
    }
    const extraTargetIds = targetIds.slice(1);
    const res = await this.backend.dispatchCommand(
      {
        type: 'combat:resolve_attack',
        attackerId,
        targetId: primaryTarget,
        ...(extraTargetIds.length > 0 ? { extraTargetIds } : {}),
        ...(typeof args.actionId === 'string' ? { actionId: args.actionId } : {}),
        ...(typeof args.attackName === 'string' ? { attackName: args.attackName } : {}),
        ...(args.attackKind ? { attackKind: args.attackKind as 'melee' | 'ranged' | 'spell' } : {}),
        ...(typeof args.toHitBonus === 'number' ? { toHitBonus: args.toHitBonus } : {}),
        ...(typeof args.damageFormula === 'string' ? { damageFormula: args.damageFormula } : {}),
        ...(typeof args.damageType === 'string'
          ? { damageType: normalizeDamageType(args.damageType) }
          : {}),
        ...(args.rollMode ? { mode: args.rollMode as 'normal' | 'advantage' | 'disadvantage' | 'elven-accuracy' } : {}),
        ...(typeof args.pauseForReactions === 'boolean' ? { pauseForReactions: args.pauseForReactions } : {}),
        ...(typeof args.isMagicMissile === 'boolean' ? { isMagicMissile: args.isMagicMissile } : {}),
        ...(typeof args.isMagical === 'boolean' ? { isMagical: args.isMagical } : {}),
        ...(typeof args.isSilvered === 'boolean' ? { isSilvered: args.isSilvered } : {}),
        ...(typeof args.isAdamantine === 'boolean' ? { isAdamantine: args.isAdamantine } : {}),
        ...(typeof args.nonLethal === 'boolean' ? { nonLethal: args.nonLethal } : {}),
      },
      actor,
    );
    if (!res.ok) return errResult(res.error);
    return okResult({ ok: true, summary: res.summary, events: res.events, ...res.data });
  }

  private async executeMutateCombatant(args: Record<string, unknown>, actor: ActionActor): Promise<McpToolResult> {
    let campaign = await this.backend.getCampaign();
    if (!campaign) return errResult('No active campaign found.');
    const requestedId = String(args.combatantId);
    if (!campaign.encounter && campaign.party[requestedId]) {
      const startOut = await this.backend.dispatchCommand(
        { type: 'encounter:start', name: 'Combat', includeParty: true, rollInitiative: false },
        actor,
      );
      if (!startOut.ok) return errResult(startOut.error);
      campaign = startOut.campaign;
    }
    const enc = campaign.encounter;
    const existing =
      enc?.combatants[requestedId] ??
      (enc ? Object.values(enc.combatants).find((c) => c.characterId === requestedId) : undefined);
    if (!enc || !existing) {
      return errResult(`Combatant "${requestedId}" not found.`);
    }
    const combatantId = existing.id;

    const commands: CampaignCommand[] = [];

    // Apply resistance/immunity/vulnerability updates atomically if provided
    const hasTraitOverrides =
      Array.isArray(args.damageResistances) ||
      Array.isArray(args.damageImmunities) ||
      Array.isArray(args.damageVulnerabilities);

    if (hasTraitOverrides) {
      const updatedCombatant: Combatant = {
        ...JSON.parse(JSON.stringify(existing)) as Combatant,
        ...(Array.isArray(args.damageResistances)
          ? { damageResistances: toDamageTraits(args.damageResistances as Array<string | Record<string, unknown>>) }
          : {}),
        ...(Array.isArray(args.damageImmunities)
          ? { damageImmunities: toDamageTraits(args.damageImmunities as Array<string | Record<string, unknown>>) }
          : {}),
        ...(Array.isArray(args.damageVulnerabilities)
          ? {
              damageVulnerabilities: toDamageTraits(
                args.damageVulnerabilities as Array<string | Record<string, unknown>>,
              ),
            }
          : {}),
      };
      const prevInit = enc.order.find((e) => e.combatantId === combatantId)?.initiative;
      const activeScene = campaign.scenes[campaign.activeSceneId];
      const prevZoneId =
        activeScene?.spatial.mode === 'zones' ? activeScene.spatial.placements[combatantId]?.zoneId : undefined;
      const prevBand =
        activeScene?.spatial.mode === 'theater' ? activeScene.spatial.bands[combatantId] : undefined;
      const preservedEffects = enc.timedEffects.filter(
        (e) => e.targetId === combatantId || e.sourceId === combatantId,
      );

      commands.push({ type: 'encounter:remove_combatant', combatantId });
      commands.push({
        type: 'encounter:spawn',
        combatant: updatedCombatant,
        count: 1,
        ...(prevInit !== undefined ? { initiative: prevInit } : {}),
        ...(prevZoneId ? { zoneId: prevZoneId } : {}),
        ...(prevBand ? { band: prevBand } : {}),
      });
      for (const eff of preservedEffects) {
        commands.push({ type: 'encounter:add_timed_effect', effect: eff });
      }
    }

    const permanentConditions: ConditionId[] = [];
    const timedEffects: Array<{
      name: string;
      condition: ConditionId;
      duration: 'start_of_source_turn' | 'end_of_source_turn' | 'start_of_target_turn' | 'end_of_target_turn' | 'concentration' | 'manual';
      rounds?: number;
      sourceId?: string;
      visibility?: 'party' | 'gm';
    }> = [];

    if (Array.isArray(args.addConditions)) {
      for (const rawCond of args.addConditions) {
        if (typeof rawCond === 'string') {
          const cid = normalizeConditionId(rawCond);
          if (cid) permanentConditions.push(cid);
        } else if (rawCond && typeof rawCond === 'object') {
          const obj = rawCond as {
            name: string;
            duration?: 'start_of_source_turn' | 'end_of_source_turn' | 'start_of_target_turn' | 'end_of_target_turn' | 'concentration' | 'manual';
            rounds?: number;
            sourceId?: string;
            visibility?: 'party' | 'gm';
          };
          const cid = normalizeConditionId(obj.name);
          if (cid) {
            if (obj.duration || obj.rounds !== undefined) {
              timedEffects.push({
                name: obj.name,
                condition: cid,
                duration: obj.duration ?? 'end_of_target_turn',
                ...(obj.rounds !== undefined ? { rounds: obj.rounds } : {}),
                ...(obj.sourceId ? { sourceId: obj.sourceId } : {}),
                ...(obj.visibility ? { visibility: obj.visibility } : {}),
              });
            } else {
              permanentConditions.push(cid);
            }
          }
        }
      }
    }

    const removeConditions: ConditionId[] = [];
    if (Array.isArray(args.removeConditions)) {
      for (const rawCond of args.removeConditions as string[]) {
        const cid = normalizeConditionId(rawCond);
        if (cid) removeConditions.push(cid);
      }
    }

    let concentrationArg: { spellId: string; spellName: string } | null | undefined;
    if (args.concentration === null) {
      concentrationArg = null;
    } else if (typeof args.concentration === 'string') {
      concentrationArg = {
        spellId: slugifyCompendiumId(args.concentration, 'spell'),
        spellName: args.concentration,
      };
    } else if (args.concentration && typeof args.concentration === 'object') {
      const cObj = args.concentration as { spellId?: string; spellName: string };
      concentrationArg = {
        spellId: cObj.spellId ?? slugifyCompendiumId(cObj.spellName, 'spell'),
        spellName: cObj.spellName,
      };
    }

    const rawDamage = args.damage as Record<string, unknown> | undefined;
    const allowOverride = Boolean(args.allowOverride ?? args.override);

    const hasDirectMutation =
      rawDamage !== undefined ||
      args.heal !== undefined ||
      args.tempHp !== undefined ||
      args.setHp !== undefined ||
      args.setMaxHp !== undefined ||
      permanentConditions.length > 0 ||
      removeConditions.length > 0 ||
      args.cover !== undefined ||
      args.exhaustion !== undefined ||
      concentrationArg !== undefined ||
      args.rest !== undefined ||
      args.slotAdjust !== undefined ||
      args.spendLegendary !== undefined ||
      args.spendRecharge !== undefined ||
      args.restoreRecharge !== undefined ||
      args.gmNotes !== undefined;

    if (hasDirectMutation) {
      commands.push({
        type: 'combatant:mutate',
        combatantId,
        ...(rawDamage
          ? {
              damage: {
                amount: Number(rawDamage.amount),
                damageType: normalizeDamageType(
                  (rawDamage.damageType ?? rawDamage.type) as string | undefined,
                  'bludgeoning',
                ),
                ...(typeof rawDamage.isMagical === 'boolean' ? { isMagical: rawDamage.isMagical } : {}),
                ...(typeof rawDamage.isSilvered === 'boolean' ? { isSilvered: rawDamage.isSilvered } : {}),
                ...(typeof rawDamage.isAdamantine === 'boolean' ? { isAdamantine: rawDamage.isAdamantine } : {}),
                ...(typeof rawDamage.isCrit === 'boolean' ? { isCrit: rawDamage.isCrit } : {}),
                ...(typeof rawDamage.isMeleeWithin5ft === 'boolean'
                  ? { isMeleeWithin5ft: rawDamage.isMeleeWithin5ft }
                  : {}),
                ...(typeof rawDamage.nonLethal === 'boolean' ? { nonLethal: rawDamage.nonLethal } : {}),
                ...(typeof rawDamage.flatReduction === 'number' ? { flatReduction: rawDamage.flatReduction } : {}),
                ...(typeof rawDamage.uncannyDodgeHalve === 'boolean'
                  ? { uncannyDodgeHalve: rawDamage.uncannyDodgeHalve }
                  : {}),
                ...(typeof rawDamage.ignoreResistance === 'boolean'
                  ? { ignoreResistance: rawDamage.ignoreResistance }
                  : {}),
                ...(typeof rawDamage.ignoreImmunity === 'boolean' ? { ignoreImmunity: rawDamage.ignoreImmunity } : {}),
              },
            }
          : {}),
        ...(typeof args.heal === 'number' ? { heal: args.heal } : {}),
        ...(typeof args.tempHp === 'number' ? { tempHp: args.tempHp } : {}),
        ...(typeof args.replaceTempHp === 'boolean' ? { replaceTempHp: args.replaceTempHp } : {}),
        ...(typeof args.setHp === 'number' ? { setHp: args.setHp } : {}),
        ...(typeof args.setMaxHp === 'number' ? { setMaxHp: args.setMaxHp } : {}),
        ...(permanentConditions.length > 0 ? { addConditions: permanentConditions } : {}),
        ...(removeConditions.length > 0 ? { removeConditions } : {}),
        ...(args.cover ? { cover: args.cover as Combatant['cover'] } : {}),
        ...(typeof args.exhaustion === 'number' ? { exhaustion: args.exhaustion as Combatant['exhaustion'] } : {}),
        ...(concentrationArg !== undefined ? { concentration: concentrationArg } : {}),
        ...(args.rest ? { rest: args.rest as 'short' | 'long' } : {}),
        ...(args.slotAdjust ? { slotAdjust: args.slotAdjust as { level: number; delta: number } } : {}),
        ...(typeof args.spendLegendary === 'string' ? { spendLegendary: args.spendLegendary } : {}),
        ...(typeof args.spendRecharge === 'string' ? { spendRecharge: args.spendRecharge } : {}),
        ...(typeof args.restoreRecharge === 'string' ? { restoreRecharge: args.restoreRecharge } : {}),
        ...(args.gmNotes !== undefined ? { gmNotes: args.gmNotes as string | null } : {}),
        ...(allowOverride ? { allowOverride: true } : {}),
      });
    }

    for (let i = 0; i < timedEffects.length; i++) {
      const te = timedEffects[i]!;
      commands.push({
        type: 'encounter:add_timed_effect',
        effect: {
          id: `eff-${Date.now()}-${i}`,
          name: te.name,
          sourceId: te.sourceId ?? enc.order[enc.turnIndex]?.combatantId ?? null,
          targetId: combatantId,
          condition: te.condition,
          expiryTrigger: te.duration,
          ...(te.rounds !== undefined ? { remainingRounds: te.rounds } : {}),
          ...(te.visibility ? { visibility: te.visibility } : {}),
        },
      });
    }

    if (commands.length === 0) {
      return okResult({ ok: true, summary: 'No combatant changes requested.' });
    }

    const res = await this.backend.dispatchCommand(
      commands.length === 1
        ? commands[0]!
        : { type: 'batch:execute', commands, label: `Mutate ${existing.name}` },
      actor,
    );
    if (!res.ok) return errResult(res.error);

    const updated = res.campaign.encounter?.combatants[combatantId];
    const warnings = [...res.warnings];
    if (allowOverride && warnings.length === 0) {
      warnings.push({
        code: 'gm-override',
        text: typeof args.note === 'string' ? args.note : `GM override applied to ${existing.name}.`,
        severity: 'warning',
      });
    }
    return okResult({
      ok: true,
      summary: res.summary,
      warnings,
      ...(updated
        ? {
            hp: { current: updated.hp, max: effectiveMaxHp(updated), temp: updated.tempHp },
            conditions: updated.conditions,
          }
        : {}),
    });
  }

  private async executeManageSceneAndSpace(
    args: Record<string, unknown>,
    actor: ActionActor,
  ): Promise<McpToolResult> {
    const campaign = await this.backend.getCampaign();
    if (!campaign) return errResult('No active campaign found.');
    const action = String(args.action);

    switch (action) {
      case 'set_scene': {
        const sceneId = (args.sceneId as string | undefined) ?? `scene-${Date.now()}`;
        const activeScene = campaign.scenes[campaign.activeSceneId];
        const title = String(args.title ?? activeScene?.title ?? 'Scene');
        const mood = normalizeSceneMood(args.mood as string | undefined);
        const lightingTemp = normalizeLightingTemp(
          (args.lightingTemp as string | undefined) ?? (args.mood as string | undefined),
        );
        const existingScene = campaign.scenes[sceneId];
        if (existingScene) {
          const cmds: CampaignCommand[] = [
            {
              type: 'scene:update',
              sceneId,
              patch: {
                title,
                ...(args.subtitle !== undefined ? { subtitle: String(args.subtitle) } : {}),
                ...(args.description !== undefined ? { description: String(args.description) } : {}),
                mood,
                lightingTemp,
                ...(args.ambientHint !== undefined ? { ambientHint: args.ambientHint as string | null } : {}),
                ...(args.visibility ? { visibility: args.visibility as 'party' | 'gm' } : {}),
              },
            },
            { type: 'scene:set_active', sceneId },
          ];
          const res = await this.backend.dispatchCommand({ type: 'batch:execute', commands: cmds }, actor);
          if (!res.ok) return errResult(res.error);
          return okResult({ ok: true, sceneId, summary: res.summary });
        }

        const spatial: SpatialState = activeScene
          ? (JSON.parse(JSON.stringify(activeScene.spatial)) as SpatialState)
          : { mode: 'theater', bands: {}, positions: {} };
        const res = await this.backend.dispatchCommand(
          {
            type: 'scene:create',
            setActive: true,
            scene: {
              id: sceneId,
              title,
              ...(args.subtitle ? { subtitle: String(args.subtitle) } : {}),
              description: String(args.description ?? title),
              mood,
              lightingTemp,
              ...(args.ambientHint !== undefined ? { ambientHint: args.ambientHint as string | null } : {}),
              spatial,
              visibility: (args.visibility as 'party' | 'gm' | undefined) ?? 'party',
              ...(args.gmNotes ? { gmNotes: String(args.gmNotes) } : {}),
            },
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, sceneId, summary: res.summary });
      }

      case 'set_spatial_mode': {
        const mode = (args.mode as SpatialState['mode'] | undefined) ?? 'zones';
        const res = await this.backend.dispatchCommand(
          {
            type: 'spatial:set_mode',
            ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
            mode,
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, mode, summary: res.summary });
      }

      case 'upsert_zone': {
        const z = (args.zone ?? {}) as Record<string, unknown>;
        const zid = String(z.id ?? args.zoneId ?? `zone-${Date.now()}`);
        const res = await this.backend.dispatchCommand(
          {
            type: 'spatial:upsert_zone',
            ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
            zone: {
              id: zid,
              name: String(z.name ?? zid),
              ...(typeof z.description === 'string' ? { description: z.description } : {}),
              elevation: typeof z.elevation === 'number' ? z.elevation : 0,
              terrain: (typeof z.terrain === 'string' ? z.terrain : 'normal') as 'normal' | 'difficult' | 'hazard',
              light: (typeof z.light === 'string' ? z.light : 'bright') as 'bright' | 'dim' | 'darkness',
              ...(typeof z.defaultCover === 'string' ? { defaultCover: z.defaultCover as SpatialCover } : {}),
              ...(z.pos && typeof z.pos === 'object' ? { pos: z.pos as { x: number; y: number } } : {}),
              visibility: (z.visibility === 'gm' ? 'gm' : 'party'),
              ...(typeof z.gmNotes === 'string' ? { gmNotes: z.gmNotes } : {}),
            },
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, zoneId: zid, summary: res.summary });
      }

      case 'remove_zone': {
        const zid = String(args.zoneId ?? '');
        if (!zid) return errResult('remove_zone requires `zoneId`.');
        const res = await this.backend.dispatchCommand(
          {
            type: 'spatial:remove_zone',
            ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
            zoneId: zid,
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, zoneId: zid, summary: res.summary });
      }

      case 'link_zones': {
        const edgeObj = (args.edge ?? {}) as Record<string, unknown>;
        const fromZoneId = String(edgeObj.fromZoneId ?? args.fromZoneId ?? '');
        const toZoneId = String(edgeObj.toZoneId ?? args.toZoneId ?? '');
        if (!fromZoneId || !toZoneId) return errResult('link_zones requires `fromZoneId` and `toZoneId`.');
        const rawKind = String(edgeObj.kind ?? args.kind ?? args.edgeType ?? 'open').toLowerCase();
        const kind: SpatialEdgeKind = VALID_EDGE_KINDS.has(rawKind as SpatialEdgeKind)
          ? (rawKind as SpatialEdgeKind)
          : 'open';
        const edgeId = String(edgeObj.id ?? args.edgeId ?? `edge-${fromZoneId}-${toZoneId}`);
        const res = await this.backend.dispatchCommand(
          {
            type: 'spatial:link_zones',
            ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
            edge: {
              id: edgeId,
              fromZoneId,
              toZoneId,
              kind,
              bidirectional: Boolean(edgeObj.bidirectional ?? args.bidirectional ?? true),
              ...(typeof (edgeObj.label ?? args.label) === 'string'
                ? { label: String(edgeObj.label ?? args.label) }
                : {}),
              ...(typeof (edgeObj.dc ?? args.dc) === 'number' ? { dc: Number(edgeObj.dc ?? args.dc) } : {}),
              ...(typeof (edgeObj.hidden ?? args.hidden) === 'boolean'
                ? { hidden: Boolean(edgeObj.hidden ?? args.hidden) }
                : {}),
            },
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, edgeId, summary: res.summary });
      }

      case 'unlink_zones': {
        const edgeId = String(args.edgeId ?? '');
        if (!edgeId) return errResult('unlink_zones requires `edgeId`.');
        const res = await this.backend.dispatchCommand(
          {
            type: 'spatial:unlink_zones',
            ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
            edgeId,
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, edgeId, summary: res.summary });
      }

      case 'move_combatant': {
        const combatantId = String(args.combatantId ?? '');
        if (!combatantId) return errResult('move_combatant requires `combatantId`.');
        const moveKind = String(args.moveKind ?? (args.zoneId ? 'move_to_zone' : args.band ? 'set_band' : args.cover ? 'set_cover' : 'move_toward'));
        let move: Extract<CampaignCommand, { type: 'spatial:move_combatant' }>['move'];
        switch (moveKind) {
          case 'move_to_zone':
            move = {
              kind: 'move_to_zone',
              combatantId,
              zoneId: String(args.zoneId ?? ''),
              ...(typeof args.override === 'boolean' ? { override: args.override } : {}),
            };
            break;
          case 'move_toward':
            move = {
              kind: 'move_toward',
              combatantId,
              targetCombatantId: String(args.targetCombatantId ?? ''),
              ...(typeof args.override === 'boolean' ? { override: args.override } : {}),
            };
            break;
          case 'engage':
            move = {
              kind: 'engage',
              combatantId,
              targetCombatantId: String(args.targetCombatantId ?? ''),
              ...(typeof args.override === 'boolean' ? { override: args.override } : {}),
            };
            break;
          case 'disengage':
            move = {
              kind: 'disengage',
              combatantId,
              ...(typeof args.targetCombatantId === 'string' ? { targetCombatantId: args.targetCombatantId } : {}),
            };
            break;
          case 'set_cover':
            move = {
              kind: 'set_cover',
              combatantId,
              cover: (args.cover as SpatialCover | undefined) ?? 'half',
            };
            break;
          case 'set_elevation':
            move = {
              kind: 'set_elevation',
              combatantId,
              elevation: typeof args.elevation === 'number' ? args.elevation : 0,
            };
            break;
          case 'set_band':
            move = {
              kind: 'set_band',
              combatantId,
              band: (args.band as 'engaged' | 'near' | 'far' | 'distant' | undefined) ?? 'near',
            };
            break;
          case 'set_grid_pos':
            move = {
              kind: 'set_grid_pos',
              combatantId,
              x: typeof args.x === 'number' ? args.x : 0,
              y: typeof args.y === 'number' ? args.y : 0,
              ...(typeof args.elevation === 'number' ? { elevation: args.elevation } : {}),
            };
            break;
          default:
            return errResult(`Unsupported moveKind "${moveKind}".`);
        }

        const res = await this.backend.dispatchCommand(
          {
            type: 'spatial:move_combatant',
            ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
            move,
          },
          actor,
        );
        if (!res.ok) return errResult(res.error);
        return okResult({ ok: true, summary: res.summary, warnings: res.warnings });
      }

      default:
        return errResult(`Unknown manage_scene_and_space action "${action}".`);
    }
  }

  private async executeUpdateCampaignMemory(
    args: Record<string, unknown>,
    actor: ActionActor,
  ): Promise<McpToolResult> {
    const campaign = await this.backend.getCampaign();
    if (!campaign) return errResult('No active campaign found.');
    const op = String(args.op ?? 'upsert');
    const kind = String(args.kind);
    const now = Date.now();

    if (op === 'delete') {
      if (kind === 'relationship') {
        if (!args.id) return errResult('delete relationship requires `id`.');
        const res = await this.backend.dispatchCommand(
          { type: 'memory:remove_relationship', relationshipId: String(args.id) },
          actor,
        );
        return res.ok ? okResult({ ok: true, summary: res.summary }) : errResult(res.error);
      }
      if (!args.id) return errResult('delete requires `id`.');
      const res = await this.backend.dispatchCommand(
        { type: 'memory:delete', kind: kind as MemoryEntityKind, id: String(args.id) },
        actor,
      );
      return res.ok ? okResult({ ok: true, summary: res.summary }) : errResult(res.error);
    }

    if (op === 'set_visibility') {
      if (!args.id || !args.visibility) return errResult('set_visibility requires `id` and `visibility`.');
      const res = await this.backend.dispatchCommand(
        {
          type: 'memory:set_visibility',
          kind: kind as MemoryEntityKind | 'relationship',
          id: String(args.id),
          visibility: args.visibility as MemoryVisibility,
        },
        actor,
      );
      return res.ok ? okResult({ ok: true, summary: res.summary }) : errResult(res.error);
    }

    const nameOrTitle = String(args.name ?? args.title ?? 'Memory Entry');
    const id = String(args.id ?? slugifyCompendiumId(`${kind}-${nameOrTitle}`, kind));
    const visibility = (args.visibility as MemoryVisibility | undefined) ?? 'party';
    const gmSecrets = Array.isArray(args.gmSecrets)
      ? args.gmSecrets.join(' | ')
      : typeof args.gmSecrets === 'string'
        ? args.gmSecrets
        : undefined;
    const gmNotes = typeof args.gmNotes === 'string' ? args.gmNotes : undefined;
    const tags = Array.isArray(args.tags) ? (args.tags as string[]) : undefined;

    const commands: CampaignCommand[] = [];

    switch (kind) {
      case 'npc': {
        const npcMeta = (args.npcMeta ?? {}) as Record<string, unknown>;
        const rawDisp = String(npcMeta.disposition ?? 'neutral').toLowerCase() as NpcDisposition;
        const disposition = VALID_DISPOSITIONS.has(rawDisp) ? rawDisp : 'neutral';
        const mood = normalizeDialogueMood(typeof npcMeta.mood === 'string' ? npcMeta.mood : undefined);
        commands.push({
          type: 'memory:upsert',
          entity: {
            kind: 'npc',
            record: {
              id,
              name: nameOrTitle,
              ...(typeof npcMeta.title === 'string' ? { title: npcMeta.title } : {}),
              ...(typeof npcMeta.species === 'string' ? { species: npcMeta.species } : {}),
              ...(typeof npcMeta.role === 'string' ? { role: npcMeta.role } : {}),
              disposition,
              mood,
              publicBio: String(args.publicBio ?? args.summary ?? args.description ?? ''),
              ...(gmSecrets ? { gmSecrets } : {}),
              ...(gmNotes ? { gmNotes } : {}),
              ...(tags ? { tags } : {}),
              visibility,
              updatedAt: now,
            },
          },
        });
        break;
      }

      case 'faction': {
        commands.push({
          type: 'memory:upsert',
          entity: {
            kind: 'faction',
            record: {
              id,
              name: nameOrTitle,
              summary: String(args.summary ?? args.description ?? ''),
              disposition: 'neutral',
              ...(gmSecrets ? { gmSecrets } : {}),
              ...(gmNotes ? { gmNotes } : {}),
              ...(tags ? { tags } : {}),
              visibility,
              updatedAt: now,
            },
          },
        });
        break;
      }

      case 'location': {
        commands.push({
          type: 'memory:upsert',
          entity: {
            kind: 'location',
            record: {
              id,
              name: nameOrTitle,
              ...(typeof args.region === 'string' ? { region: args.region } : {}),
              description: String(args.description ?? args.summary ?? ''),
              ...(gmSecrets ? { gmSecrets } : {}),
              ...(gmNotes ? { gmNotes } : {}),
              ...(tags ? { tags } : {}),
              visibility,
              updatedAt: now,
            },
          },
        });
        break;
      }

      case 'quest': {
        const rawObjectives = Array.isArray(args.objectives)
          ? (args.objectives as Array<Record<string, unknown>>).map((o, idx) => ({
              id: typeof o.id === 'string' ? o.id : `obj-${idx + 1}`,
              text: String(o.text ?? ''),
              done: Boolean(o.done),
              visibility: (o.visibility === 'gm' ? 'gm' : 'party') as MemoryVisibility,
            }))
          : [];
        commands.push({
          type: 'memory:upsert',
          entity: {
            kind: 'quest',
            record: {
              id,
              title: nameOrTitle,
              status: (args.status as 'active' | 'completed' | 'failed' | 'rumor' | undefined) ?? 'active',
              summary: String(args.summary ?? args.description ?? ''),
              ...(typeof args.pinned === 'boolean' ? { pinned: args.pinned } : {}),
              objectives: rawObjectives,
              ...(gmSecrets ? { gmSecrets } : {}),
              ...(gmNotes ? { gmNotes } : {}),
              ...(tags ? { tags } : {}),
              visibility,
              updatedAt: now,
            },
          },
        });
        break;
      }

      case 'recap': {
        const sessionNumber =
          typeof args.sessionNumber === 'number'
            ? args.sessionNumber
            : Object.keys(campaign.worldMemory.recaps).length + 1;
        commands.push({
          type: 'memory:upsert',
          entity: {
            kind: 'recap',
            record: {
              id,
              sessionNumber,
              title: nameOrTitle,
              summary: String(args.summary ?? args.description ?? ''),
              ...(gmNotes ? { gmNotes } : {}),
              ...(tags ? { tags } : {}),
              visibility,
              createdAt: now,
            },
          },
        });
        break;
      }

      case 'ruling': {
        commands.push({
          type: 'memory:upsert',
          entity: {
            kind: 'ruling',
            record: {
              id,
              title: nameOrTitle,
              ruling: String(args.ruling ?? args.summary ?? args.description ?? ''),
              ...(typeof args.source === 'string' ? { source: args.source } : {}),
              ...(gmNotes ? { gmNotes } : {}),
              ...(tags ? { tags } : {}),
              visibility,
              updatedAt: now,
            },
          },
        });
        break;
      }

      default:
        return errResult(`Unsupported memory kind "${kind}".`);
    }

    if (Array.isArray(args.relationships)) {
      const rels = args.relationships as Array<{
        id?: string;
        targetId?: string;
        targetName?: string;
        targetKind?: MemoryEntityKind;
        relation: string;
        visibility?: MemoryVisibility;
      }>;
      for (let i = 0; i < rels.length; i++) {
        const rel = rels[i]!;
        let toId = rel.targetId;
        let toKind: MemoryEntityKind = rel.targetKind ?? 'npc';
        if (!toId && rel.targetName) {
          const targetLow = rel.targetName.toLowerCase();
          const npcHit = Object.values(campaign.worldMemory.npcs).find((n) => n.name.toLowerCase() === targetLow);
          const facHit = Object.values(campaign.worldMemory.factions).find((f) => f.name.toLowerCase() === targetLow);
          const locHit = Object.values(campaign.worldMemory.locations).find((l) => l.name.toLowerCase() === targetLow);
          if (npcHit) {
            toId = npcHit.id;
            toKind = 'npc';
          } else if (facHit) {
            toId = facHit.id;
            toKind = 'faction';
          } else if (locHit) {
            toId = locHit.id;
            toKind = 'location';
          } else {
            toId = slugifyCompendiumId(rel.targetName, 'entity');
          }
        }
        if (toId) {
          commands.push({
            type: 'memory:upsert_relationship',
            relationship: {
              id: rel.id ?? `rel-${id}-${toId}-${i}`,
              fromId: id,
              fromKind: kind as MemoryEntityKind,
              toId,
              toKind,
              label: rel.relation,
              visibility: rel.visibility ?? visibility,
            },
          });
        }
      }
    }

    const res = await this.backend.dispatchCommand(
      commands.length === 1 ? commands[0]! : { type: 'batch:execute', commands, label: `Update memory ${id}` },
      actor,
    );
    if (!res.ok) return errResult(res.error);
    return okResult({ ok: true, id, kind, summary: res.summary });
  }

  private async executeUpsertHomebrew(args: Record<string, unknown>, actor: ActionActor): Promise<McpToolResult> {
    const campaign = await this.backend.getCampaign();
    if (!campaign) return errResult('No active campaign found.');

    const kind = args.kind as CompendiumKind;
    const rawEntry = args.entry as Record<string, unknown>;
    const packId = String(args.packId ?? campaign.homebrewPackId ?? `hb-${campaign.id}`);
    const packName = String(args.packName ?? `${campaign.name} Homebrew`);

    const name = typeof rawEntry.name === 'string' && rawEntry.name.trim() ? rawEntry.name.trim() : 'Custom Homebrew';
    const entryId =
      typeof rawEntry.id === 'string' && rawEntry.id.trim()
        ? rawEntry.id.trim()
        : slugifyCompendiumId(name, kind);

    let compEntry: CompendiumEntry | undefined;

    if (kind === 'monster' || kind === 'spell' || kind === 'item' || kind === 'subclass' || kind === 'rule') {
      const normalizedMonster =
        kind === 'monster'
          ? {
              size: 'medium',
              creatureType: 'monstrosity',
              abilities: { STR: 12, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 },
              speed: { walk: 30 },
              ...rawEntry,
              id: entryId,
              name,
            }
          : { ...rawEntry, id: entryId, name };

      const bucketKey =
        kind === 'monster'
          ? 'monsters'
          : kind === 'spell'
            ? 'spells'
            : kind === 'item'
              ? 'items'
              : kind === 'subclass'
                ? 'subclasses'
                : 'rules';

      const imp = importHomebrewPack(
        {
          format: 'chadwick.homebrew',
          schemaVersion: 1,
          packId,
          name: packName,
          entries: { [bucketKey]: [normalizedMonster] },
        },
        { campaignId: campaign.id, packId },
      );

      if (imp.ok && imp.bundle.entries[0]) {
        compEntry = { ...imp.bundle.entries[0], sourceTier: 0 };
      } else if (!imp.ok) {
        return errResult(imp.error, { issues: imp.issues });
      }
    }

    if (!compEntry) {
      compEntry = {
        id: entryId,
        kind,
        packId,
        name,
        source: typeof rawEntry.source === 'string' ? rawEntry.source : packName,
        sourceTier: 0,
        canonicalSlug: slugifyCompendiumId(name, kind),
        summary: String(rawEntry.summary ?? rawEntry.description ?? rawEntry.brief ?? `${name} (${kind})`).slice(0, 100),
        searchText: `${name} ${JSON.stringify(rawEntry)}`.slice(0, 500),
        data: { ...rawEntry, id: entryId, name },
      };
    }

    await this.backend.saveHomebrewPackEntry(campaign.id, packId, compEntry);
    await this.backend.dispatchCommand(
      {
        type: 'homebrew:record_upsert',
        packId,
        entryKind: kind,
        entryId: compEntry.id,
        entryName: compEntry.name,
      },
      actor,
    );

    return okResult({
      ok: true,
      packId,
      kind,
      id: compEntry.id,
      name: compEntry.name,
      summary: compEntry.summary,
    });
  }
}
