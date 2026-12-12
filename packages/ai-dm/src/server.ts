/**
 * 9-Tool Compound AI-DM MCP Server (`server.ts`).
 *
 * Wraps an authoritative `SessionHost` with 9 compound tools, compact state briefings
 * (`<= 1,100` tokens), automatic `ai_status` broadcasts to the Living Painting stage,
 * and live player Reaction / Roll pause-resume.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { derive, type AbilityKey, type SkillKey } from '@table/engine';
import type { SessionHost } from '@table/host';
import { AI_DM_TOOL_NAMES, AI_DM_TOOL_SCHEMAS, type AiDmToolName } from './schemas';

export const AI_DM_SERVER_INSTRUCTIONS = [
  'Solo + AI DM 2014 D&D 5e Tabletop Server (9 Compound Tools).',
  '1. Call get_table_state first (compact <=1100 tokens; pass sinceSeq for deltas).',
  '2. Use lookup_rules (SQLite FTS5) for exact 5e monsters, spells, items, and class/subclass features instead of inventing stats.',
  '3. Use set_scene, speak, manage_encounter, and run_turn (1-call compound turn with automatic player Reaction pause/resume).',
  '4. Store private GM plot secrets via memory(op="upsert", visibility="gm") — never revealed to the player.',
].join(' ');

const TOOL_DESCRIPTIONS: Record<AiDmToolName, string> = {
  get_table_state:
    'Returns a compact GM snapshot (<=1100 tokens): active scene, hero vitals, full encounter combatants (including hidden foes/HP/AC), pending prompts, and recent player speech/deltas.',
  lookup_rules:
    'Sub-5ms SQLite FTS5 lookup across SRD, imported 5etools (including classFeature & subclassFeature), and Homebrew rules. Pass kind + entryId to fetch full structured JSON.',
  memory:
    'Search, upsert, or delete Living World Bible entries (NPCs, factions, locations, quests, recaps, rulings, or GM-only secrets with visibility="gm").',
  set_scene:
    'Switch the Living Painting Place, mood/vibe, zones, and opening narration in a single call.',
  speak:
    'Display an NPC speech bust, mood, and dialogue line on the player stage and record it in the chronicle.',
  manage_encounter:
    'Start/end combat, spawn/reveal/hide/remove/move combatants across zones (including spawning by compendiumMonsterId), or advance turns.',
  run_turn:
    'Compound monster/NPC turn: narrate + move + attack in one call. Automatically pauses and awaits player Shield / Uncanny Dodge / Absorb Elements if triggered.',
  request_roll:
    'Ask the player to roll an ability check or saving throw on the 3D dice stage (keeps DC secret unless revealDc=true) and returns the exact roll result.',
  modify_table:
    'Zero-handcuffs DM table tool: adjust HP/tempHP, conditions, rests, gold, or record table rulings.',
};

const READ_ONLY_TOOLS = new Set<AiDmToolName>(['get_table_state', 'lookup_rules']);

export interface AiDmToolOutput {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent: Record<string, unknown>;
  isError?: boolean;
}

function okResult(data: Record<string, unknown>): AiDmToolOutput {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errResult(message: string): AiDmToolOutput {
  const data = { ok: false, error: message };
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
    isError: true,
  };
}

/** Direct typed execution of any of the 9 compound AI-DM tools against `SessionHost`. */
export async function executeAiDmTool(
  host: SessionHost,
  toolName: AiDmToolName,
  rawArgs: Record<string, unknown>,
): Promise<AiDmToolOutput> {
  const schema = AI_DM_TOOL_SCHEMAS[toolName];
  const parsed = schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return errResult(`Invalid arguments for ${toolName}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }

  const isMutating = !READ_ONLY_TOOLS.has(toolName);
  host.setAiStatus({ state: isMutating ? 'acting' : 'thinking', label: toolName });

  try {
    switch (toolName) {
      case 'get_table_state': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.get_table_state.parse>;
        const snap = host.getGmSnapshot({ sinceSeq: args.sinceSeq });
        let fullHero: Record<string, unknown> | undefined;
        if (args.includeFullHero) {
          const hero = host.getCampaign().party[snap.heroId];
          if (hero) {
            const d = derive(hero);
            fullHero = {
              level: hero.level,
              attacks: d.attacks.map((a) => ({ id: a.id, name: a.name, hit: a.hitLabel, dmg: a.damageLabel })),
              spells: hero.spells.map((s) => ({ id: s.id, name: s.name, level: s.level })),
              resources: d.resources.map((r) => ({ id: r.id, name: r.name, cur: r.cur, max: r.max })),
            };
          }
        }
        return okResult({ ok: true, ...snap, ...(fullHero ? { fullHero } : {}) });
      }

      case 'lookup_rules': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.lookup_rules.parse>;
        if (args.entryId && args.kind) {
          const entry = host.getCompendiumEntry(args.kind, args.entryId);
          if (!entry) return errResult(`Compendium entry not found: ${args.kind}/${args.entryId}`);
          return okResult({ ok: true, entry });
        }
        const hits = host.searchCompendium({
          query: args.query,
          kind: args.kind,
          crMin: args.crMin,
          crMax: args.crMax,
          spellLevel: args.spellLevel,
          classTag: args.classTag,
          limit: args.limit,
        });
        return okResult({ ok: true, count: hits.length, hits });
      }

      case 'memory': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.memory.parse>;
        if (args.op === 'search') {
          const entries = host.searchMemory({
            query: args.query,
            kind: args.kind,
            includeGmSecrets: true,
            limit: args.limit,
          });
          return okResult({ ok: true, count: entries.length, entries });
        }
        if (args.op === 'upsert') {
          if (!args.title || !args.kind) {
            return errResult('memory upsert requires kind and title');
          }
          const id = args.id ?? `${args.kind}-${args.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
          const saved = host.upsertMemory({
            id,
            kind: args.kind,
            title: args.title,
            visibility: args.visibility ?? 'party',
            tags: args.tags ?? [],
            body: args.body ?? '',
            data: {},
          });
          return okResult({ ok: true, entry: saved });
        }
        if (!args.id) return errResult('memory delete requires id');
        const deleted = host.deleteMemory(args.id);
        return okResult({ ok: true, deleted, id: args.id });
      }

      case 'set_scene': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.set_scene.parse>;
        const out = host.setScene(args);
        return okResult({ ok: true, placeId: out.view.placeId, place: out.view.place, vibe: out.view.vibe, zones: out.view.zones.map((z) => z.id) });
      }

      case 'speak': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.speak.parse>;
        host.speak(args);
        return okResult({ ok: true, name: args.name, text: args.text });
      }

      case 'manage_encounter': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.manage_encounter.parse>;
        const out = host.manageEncounter(args);
        if (!out.ok) return errResult(out.error ?? 'manage_encounter failed');
        return okResult({ ok: true, summary: out.summary, activeCombatantId: out.view.activeId, round: out.view.round });
      }

      case 'run_turn': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.run_turn.parse>;
        const out = await host.runMonsterTurn(
          {
            actorId: args.actorId,
            moveToZone: args.moveToZone,
            actionId: args.actionId,
            actionName: args.actionName,
            targetId: args.targetId,
            narration: args.narration,
          },
          { waitForReactionMs: args.waitForReactionMs },
        );
        if (!out.ok) return errResult(out.error ?? 'run_turn failed');
        return okResult({
          ok: true,
          summary: out.summary,
          awaitingReaction: Boolean(out.awaitingReaction),
          ...(out.reactionPromptId ? { reactionPromptId: out.reactionPromptId } : {}),
          ...(out.reactionUsed ? { reactionUsed: out.reactionUsed } : {}),
          beatCount: out.beats.length,
        });
      }

      case 'request_roll': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.request_roll.parse>;
        const out = await host.requestPlayerRoll(
          {
            purpose: args.purpose,
            ability: args.ability as AbilityKey | undefined,
            skill: args.skill as SkillKey | undefined,
            dc: args.dc,
            revealDc: args.revealDc,
            label: args.label,
            reason: args.reason,
          },
          { waitForRollMs: args.waitForRollMs },
        );
        return okResult({ ok: true, ...out });
      }

      case 'modify_table': {
        const args = parsed.data as ReturnType<typeof AI_DM_TOOL_SCHEMAS.modify_table.parse>;
        const out = host.modifyTable(args);
        return okResult({ ok: true, summary: out.summary, heroHp: out.view.hero.hp, heroMaxHp: out.view.hero.maxHp });
      }
    }
  } finally {
    host.setAiStatus({ state: 'idle' });
  }
}

/** Creates an MCP Server instance exposing strictly the 9 compound AI-DM tools + live briefing resource. */
export function createAiDmMcpServer(host: SessionHost): McpServer {
  const server = new McpServer(
    { name: 'solo-tabletop-ai-dm', version: '3.0.0' },
    {
      capabilities: { tools: {}, resources: {}, prompts: {} },
      instructions: AI_DM_SERVER_INSTRUCTIONS,
    },
  );

  for (const toolName of AI_DM_TOOL_NAMES) {
    const schema = AI_DM_TOOL_SCHEMAS[toolName];
    server.registerTool(
      toolName,
      {
        description: TOOL_DESCRIPTIONS[toolName],
        inputSchema: schema,
        annotations: {
          readOnlyHint: READ_ONLY_TOOLS.has(toolName),
          destructiveHint: false,
          openWorldHint: false,
        },
      },
      async (args: Record<string, unknown>) => {
        const res = await executeAiDmTool(host, toolName, args);
        return {
          content: res.content,
          structuredContent: res.structuredContent,
          ...(res.isError ? { isError: true } : {}),
        };
      },
    );
  }

  server.registerResource(
    'table-state',
    'table://state',
    {
      title: 'Live Solo Table GM State',
      description: 'Compact unredacted GM snapshot of scene, hero, encounter, and recent player speech.',
      mimeType: 'application/json',
    },
    async () => ({
      contents: [
        {
          uri: 'table://state',
          mimeType: 'application/json',
          text: JSON.stringify(host.getGmSnapshot(), null, 2),
        },
      ],
    }),
  );

  server.registerPrompt(
    'solo-ai-dm',
    {
      title: 'Solo Living-Painting AI DM Director',
      description: 'Directs a solo 2014 D&D 5e campaign cleanly through the 9 compound MCP tools.',
    },
    async () => ({
      messages: [
        {
          role: 'user',
          content: { type: 'text', text: AI_DM_SERVER_INSTRUCTIONS },
        },
      ],
    }),
  );

  return server;
}
