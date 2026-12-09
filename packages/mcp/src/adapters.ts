import type { GmToolExecutor } from './executor';
import { MCP_TOOL_SCHEMAS } from './schemas';
import type { McpToolResult } from './types';

export interface JsonActionEnvelope {
  tool: string;
  args?: Record<string, unknown>;
}

/**
 * Parses either a single `{ tool, args }` JSON object, an array of `{ tool, args }`,
 * or a fenced ```json ... ``` markdown block from Copy/Paste AI web UIs (ChatGPT/Claude/Gemini)
 * and executes all actions through the shared `GmToolExecutor` (preserving Co-DM queue & Zod validation).
 */
export async function executeCopyPasteJsonActions(
  executor: GmToolExecutor,
  rawText: string,
): Promise<{
  ok: boolean;
  results: Array<{ tool: string; result: McpToolResult }>;
  error?: string;
}> {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch (err) {
    return {
      ok: false,
      results: [],
      error: `Invalid JSON action payload: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const envelopes: JsonActionEnvelope[] = Array.isArray(parsed)
    ? (parsed as JsonActionEnvelope[])
    : parsed && typeof parsed === 'object' && 'actions' in parsed && Array.isArray((parsed as { actions: unknown }).actions)
      ? ((parsed as { actions: JsonActionEnvelope[] }).actions)
      : [parsed as JsonActionEnvelope];

  const results: Array<{ tool: string; result: McpToolResult }> = [];
  for (const env of envelopes) {
    if (!env || typeof env.tool !== 'string') {
      return {
        ok: false,
        results,
        error: 'Each action must be an object with `{ tool: string, args?: object }`.',
      };
    }
    const res = await executor.executeTool(env.tool, env.args ?? {});
    results.push({ tool: env.tool, result: res });
  }

  return {
    ok: results.every((r) => !r.result.isError),
    results,
  };
}

export interface OllamaToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OllamaChatConfig {
  baseUrl?: string;
  model: string;
  systemPrompt?: string;
  apiKey?: string;
  maxToolRounds?: number;
}

/**
 * Exports all 17 Chadwick V2 MCP tools as OpenAI/Ollama-compatible function tool definitions.
 */
export function buildByokToolDefinitions(): OllamaToolDefinition[] {
  return Object.keys(MCP_TOOL_SCHEMAS).map((name) => ({
    type: 'function',
    function: {
      name,
      description: `Execute Chadwick V2 GM tool "${name}".`,
      parameters: { type: 'object', additionalProperties: true },
    },
  }));
}

/**
 * Clean BYOK / Ollama tool-calling loop sharing `GmToolExecutor`.
 */
export async function runByokGmTurn(
  executor: GmToolExecutor,
  userPrompt: string,
  config: OllamaChatConfig,
): Promise<{
  reply: string;
  toolCalls: Array<{ tool: string; args: Record<string, unknown>; result: McpToolResult }>;
}> {
  const endpoint = `${(config.baseUrl ?? 'http://127.0.0.1:11434/v1').replace(/\/+$/, '')}/chat/completions`;
  const systemText = config.systemPrompt ?? executor.getPrompt('master_ai_gm_director').messages[0]!.content.text;
  const briefing = await executor.executeTool('get_table_briefing', {});

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemText },
    { role: 'user', content: `Table State:\n${briefing.content[0]?.text ?? '{}'}\n\nPlayer/GM Request:\n${userPrompt}` },
  ];

  const tools = buildByokToolDefinitions();
  const executedCalls: Array<{ tool: string; args: Record<string, unknown>; result: McpToolResult }> = [];
  const maxRounds = config.maxToolRounds ?? 4;

  for (let round = 0; round < maxRounds; round++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        tools,
      }),
    });

    if (!res.ok) {
      throw new Error(`BYOK LLM endpoint returned HTTP ${res.status}: ${await res.text()}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function?: { name?: string; arguments?: string | Record<string, unknown> };
          }>;
        };
      }>;
    };

    const msg = data.choices?.[0]?.message;
    if (!msg) break;

    const toolCalls = msg.tool_calls ?? [];
    if (toolCalls.length === 0) {
      return {
        reply: msg.content ?? '',
        toolCalls: executedCalls,
      };
    }

    messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: toolCalls });

    for (const tc of toolCalls) {
      const fnName = tc.function?.name ?? '';
      const rawArgs = tc.function?.arguments;
      let parsedArgs: Record<string, unknown> = {};
      if (typeof rawArgs === 'string') {
        try {
          parsedArgs = JSON.parse(rawArgs) as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }
      } else if (rawArgs && typeof rawArgs === 'object') {
        parsedArgs = rawArgs;
      }

      const result = await executor.executeTool(fnName, parsedArgs);
      executedCalls.push({ tool: fnName, args: parsedArgs, result });
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: result.content.map((c) => c.text).join('\n'),
      });
    }
  }

  return {
    reply: 'Turn completed.',
    toolCalls: executedCalls,
  };
}
