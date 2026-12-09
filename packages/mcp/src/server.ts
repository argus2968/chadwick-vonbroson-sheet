import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { GmToolExecutor } from './executor';
import { MCP_TOOL_SCHEMAS } from './schemas';
import {
  EXPECTED_MCP_PROMPT,
  MCP_PACKAGE_VERSION,
  READ_ONLY_MCP_TOOLS,
} from './types';

interface McpToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

const IDEMPOTENT_MUTATING_TOOLS = new Set<string>([
  'update_campaign_memory',
  'upsert_homebrew',
]);

function getToolAnnotations(toolName: string): McpToolAnnotations {
  if (READ_ONLY_MCP_TOOLS.has(toolName)) {
    return {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    };
  }
  return {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: IDEMPOTENT_MUTATING_TOOLS.has(toolName),
    openWorldHint: false,
  };
}

const SERVER_INSTRUCTIONS = [
  'Chadwick V2 (2014 D&D 5e) Live Tabletop GM Server.',
  'Workflow:',
  '1. Orient first with `get_table_briefing` (<=1200 tokens); use `lookup_compendium` + `get_compendium_entry` (batch `refs`/`ids`) instead of inventing 5e stats.',
  '2. Prefer `run_gm_batch` whenever executing 2+ turn steps together (e.g., scene update + spawn/move + attack/prompt + narrate) to avoid multiple MCP round-trips.',
  '3. Use `resolve_attack_or_check` `push_*_prompt` modes so players roll their own dice and trigger Cooperative Reaction Surges.',
  '4. Respect `visibility: "gm"` / `roll_secret_check` for hidden GM rolls and secrets.',
].join(' ');

const TOOL_DESCRIPTIONS: Record<keyof typeof MCP_TOOL_SCHEMAS, string> = {
  get_table_briefing:
    'Returns a compact (<=1200 tokens) live table snapshot: active scene, spatial mode/zones, party vitals, encounter turn order, pinned quests, recent chronicle beats, and pending prompts.',
  get_combatant_detail:
    'Returns full 5e statblock/sheet, actions, traits, saves, skills, and spellcasting for one combatantId.',
  lookup_compendium:
    'Sub-5ms FTS5 compendium search returning compact (~25 tokens/hit) previews across monsters, spells, items, classes, feats, conditions, and rules.',
  get_compendium_entry:
    'Fetches full compendium JSON for a single entry (kind + id) OR batch lookup via `refs` / `ids`.',
  search_campaign_memory:
    'Searches Living World Bible (NPCs, Factions, Locations, Quests, Recaps, Rulings) within <=500 tokens.',
  plan_encounter:
    'Computes exact 2014 DMG Easy/Medium/Hard/Deadly XP thresholds for the live party and suggests balanced encounters from compendium monsters.',
  narrate:
    'Posts a single Hades-style dialogue, narration, or private hero whisper (`visibility: party | gm | whisper`). Use `run_gm_batch` instead when combining narration with spawns, moves, or attacks in one turn.',
  run_gm_batch:
    'PREFERRED for multi-step GM turns: executes multiple actions (scene changes, narration, encounter spawns/turns, movement, attacks, prompts, mutations, memory updates) in a single MCP round-trip.',
  manage_encounter:
    'Performs one encounter lifecycle step (start/end, spawn compendium or custom monsters, remove combatant, roll/set initiative, advance turn, visibility). Use `run_gm_batch` instead when combining multiple steps in one turn.',
  resolve_attack_or_check:
    'Resolves a single engine-RNG attack/save/check OR pushes an interactive player prompt (`push_attack_prompt`, `push_save_prompt`, `push_skill_prompt`, `push_choice_prompt`). Use `run_gm_batch` instead when issuing multiple attacks or combining with movement/narration.',
  roll_secret_check:
    'Rolls a strictly GM-only secret check (`visibility: gm`, never sent to player WS sockets).',
  mutate_combatant:
    'Applies a single combatant state update (damage, healing, tempHP, timed conditions, cover, exhaustion, concentration, rest, slots, legendary/recharge spends). Use `run_gm_batch` instead when updating multiple targets or chaining with turn advancement.',
  manage_scene_and_space:
    'Updates active scene mood/title, switches spatial mode (`theater` | `zones` | `grid`), edits/links zones, or moves one combatant. Use `run_gm_batch` instead when moving multiple combatants or shifting scene + spawning.',
  grant_loot_or_xp:
    'Awards XP, milestone level-ups, coins, and items/compendium items to party stash or specific heroes.',
  update_campaign_memory:
    'Idempotently upserts, deletes, or toggles visibility on World Bible NPCs, Factions, Locations, Quests, Recaps, Rulings, and Relationships.',
  upsert_homebrew:
    'Idempotently creates or updates custom homebrew monsters, spells, items, subclasses, or rules and indexes them immediately into FTS5.',
  undo_last_action:
    'Atomically reverts `steps` (>= 1) actions via the campaign event log.',
};

export function createChadwickMcpServer(executor: GmToolExecutor): McpServer {
  const server = new McpServer(
    {
      name: 'chadwick-v2-gm',
      version: MCP_PACKAGE_VERSION,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  for (const [toolName, schema] of Object.entries(MCP_TOOL_SCHEMAS) as Array<
    [keyof typeof MCP_TOOL_SCHEMAS, (typeof MCP_TOOL_SCHEMAS)[keyof typeof MCP_TOOL_SCHEMAS]]
  >) {
    server.registerTool(
      toolName,
      {
        description: TOOL_DESCRIPTIONS[toolName],
        inputSchema: schema,
        annotations: getToolAnnotations(toolName),
      },
      async (args: Record<string, unknown>) => {
        const res = await executor.executeTool(toolName, args);
        return {
          content: res.content,
          ...(res.structuredContent ? { structuredContent: res.structuredContent } : {}),
          ...(res.isError ? { isError: true } : {}),
        };
      },
    );
  }

  server.registerResource(
    'table-briefing',
    'table://briefing',
    {
      title: 'Live Table Briefing',
      description: 'Compact snapshot of scene, party, active encounter, and recent chronicle.',
      mimeType: 'application/json',
    },
    async () => executor.readResource('table://briefing'),
  );

  server.registerResource(
    'table-scene',
    'table://scene',
    {
      title: 'Active Scene & Spatial Graph',
      description: 'Active scene description, mood, lighting, and spatial zones/placements.',
      mimeType: 'application/json',
    },
    async () => executor.readResource('table://scene'),
  );

  server.registerResource(
    'table-party',
    'table://party',
    {
      title: 'Party Roster & Stash',
      description: 'Current party vitals, conditions, concentration, and shared stash.',
      mimeType: 'application/json',
    },
    async () => executor.readResource('table://party'),
  );

  server.registerPrompt(
    EXPECTED_MCP_PROMPT,
    {
      title: 'Master AI-GM Director',
      description:
        'System directive for running 2014 D&D 5e via Chadwick V2 MCP with zero invented math, batch turns, and player-rolled reactions.',
    },
    async () => executor.getPrompt(EXPECTED_MCP_PROMPT),
  );

  return server;
}
