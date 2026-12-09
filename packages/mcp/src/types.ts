import type { CompendiumEntry, CompendiumKind, CompendiumPackBundle, CompendiumSearchHit, CompendiumSearchQuery } from '@chadwick/compendium';
import type {
  ActionActor,
  Campaign,
  CampaignCommand,
  DispatchOutcome,
  PendingAiAction,
} from '@chadwick/core';
import type { CompendiumEntryRef, MemorySearchHit, MemorySearchQuery } from '@chadwick/storage';

export const MCP_PACKAGE_VERSION = '2.0.0' as const;
export const MCP_TOOL_COUNT = 17 as const;

export const EXPECTED_MCP_TOOLS = [
  'get_table_briefing',
  'get_combatant_detail',
  'lookup_compendium',
  'get_compendium_entry',
  'search_campaign_memory',
  'plan_encounter',
  'narrate',
  'run_gm_batch',
  'manage_encounter',
  'resolve_attack_or_check',
  'roll_secret_check',
  'mutate_combatant',
  'manage_scene_and_space',
  'grant_loot_or_xp',
  'update_campaign_memory',
  'upsert_homebrew',
  'undo_last_action',
] as const;

export type McpToolName = (typeof EXPECTED_MCP_TOOLS)[number];

export const READ_ONLY_MCP_TOOLS: ReadonlySet<string> = new Set<string>([
  'get_table_briefing',
  'get_combatant_detail',
  'lookup_compendium',
  'get_compendium_entry',
  'search_campaign_memory',
  'plan_encounter',
]);

export const EXPECTED_MCP_RESOURCES = [
  'table://briefing',
  'table://scene',
  'table://party',
] as const;

export const EXPECTED_MCP_PROMPT = 'master_ai_gm_director' as const;

export interface McpToolTextContent {
  type: 'text';
  text: string;
}

export interface McpToolResult {
  content: McpToolTextContent[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface CoDmDecisionRequest {
  pendingId: string;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
}

export type CoDmResolution =
  | { decision: 'approve'; pendingId: string }
  | { decision: 'edit'; pendingId: string; editedArgs: Record<string, unknown> }
  | { decision: 'reject'; pendingId: string; reason?: string };

export interface GmToolBackend {
  getCampaign(): Promise<Campaign | null>;
  dispatchCommand(command: CampaignCommand, actor?: ActionActor): Promise<DispatchOutcome>;
  searchCompendium(query: CompendiumSearchQuery): Promise<CompendiumSearchHit[]>;
  getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string): Promise<CompendiumEntry | null>;
  getCompendiumEntriesByIds(refs: ReadonlyArray<CompendiumEntryRef>): Promise<CompendiumEntry[]>;
  saveHomebrewPackEntry(
    campaignId: string,
    packId: string,
    entry: CompendiumEntry,
  ): Promise<CompendiumPackBundle | void>;
  searchCampaignMemory(campaignId: string, query?: MemorySearchQuery): Promise<MemorySearchHit[]>;
  /**
   * Enqueues a mutating tool call when `campaign.settings.aiAutoApprove === false` and resolves
   * once the human GM decides (`approve`, `edit`, or `reject`).
   * If undefined, mutating tools execute immediately (solo / offline stdio fallback).
   */
  requestCoDmApproval?(
    req: Omit<CoDmDecisionRequest, 'pendingId'>,
  ): Promise<{ resolution: CoDmResolution; pendingAction?: PendingAiAction }>;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
