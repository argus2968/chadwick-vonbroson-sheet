/**
 * `@table/ai-dm` — Lean 9-Tool Compound AI-DM MCP Server.
 */

export { AI_DM_TOOL_COUNT, AI_DM_TOOL_NAMES, AI_DM_TOOL_SCHEMAS } from './schemas';
export type { AiDmToolName } from './schemas';
export { AI_DM_SERVER_INSTRUCTIONS, createAiDmMcpServer, executeAiDmTool } from './server';
export type { AiDmToolOutput } from './server';
export { createAiDmHttpHandler } from './http';
export { parseAiDmStdioArgs } from './stdio';
