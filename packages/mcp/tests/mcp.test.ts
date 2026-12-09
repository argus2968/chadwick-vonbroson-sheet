import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createTavernAmbushCampaign, dispatchAction, type Campaign } from '@chadwick/core';
import { SqliteCampaignRepository } from '@chadwick/storage/sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXPECTED_MCP_PROMPT,
  EXPECTED_MCP_RESOURCES,
  EXPECTED_MCP_TOOLS,
  GmToolExecutor,
  LocalSqliteGmBackend,
  READ_ONLY_MCP_TOOLS,
  buildByokToolDefinitions,
  createChadwickMcpServer,
  estimateTokens,
  executeCopyPasteJsonActions,
  runByokGmTurn,
  type CoDmResolution,
} from '../src/index';

const TEMP_DIRS: string[] = [];

function makeTempDbPath(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'chadwick-mcp-test-'));
  TEMP_DIRS.push(dir);
  return path.join(dir, 'test.sqlite');
}

afterEach(() => {
  while (TEMP_DIRS.length > 0) {
    const dir = TEMP_DIRS.pop()!;
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // ignore Windows temp lock
    }
  }
});

describe('@chadwick/mcp unit & integration', () => {
  it('exposes exact 17 tools with 2025-2026 annotations, instructions, 3 resources, and master_ai_gm_director prompt', async () => {
    const backend = new LocalSqliteGmBackend({ dbPath: makeTempDbPath() });
    await backend.ensureInitialized();
    const executor = new GmToolExecutor(backend);
    const mcpServer = createChadwickMcpServer(executor);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const serverInstructions = client.getInstructions();
      expect(serverInstructions).toBeTruthy();
      expect(serverInstructions).toContain('run_gm_batch');

      const toolsRes = await client.listTools();
      const toolNames = toolsRes.tools.map((t) => t.name);
      expect(toolNames).toHaveLength(17);
      expect(new Set(toolNames)).toEqual(new Set(EXPECTED_MCP_TOOLS));

      for (const tool of toolsRes.tools) {
        expect(tool.annotations).toBeDefined();
        expect(tool.annotations?.destructiveHint).toBe(false);
        expect(tool.annotations?.openWorldHint).toBe(false);
        if (READ_ONLY_MCP_TOOLS.has(tool.name)) {
          expect(tool.annotations?.readOnlyHint).toBe(true);
          expect(tool.annotations?.idempotentHint).toBe(true);
        } else {
          expect(tool.annotations?.readOnlyHint).toBe(false);
        }
        if (tool.name === 'update_campaign_memory' || tool.name === 'upsert_homebrew') {
          expect(tool.annotations?.idempotentHint).toBe(true);
        }
      }

      const resourcesRes = await client.listResources();
      expect(resourcesRes.resources.map((r) => r.uri)).toEqual([...EXPECTED_MCP_RESOURCES]);

      for (const uri of EXPECTED_MCP_RESOURCES) {
        const read = await client.readResource({ uri });
        const item = read.contents[0]!;
        expect('text' in item && item.text).toBeTruthy();
        if ('text' in item) {
          expect(() => JSON.parse(item.text)).not.toThrow();
        }
      }

      const promptsRes = await client.listPrompts();
      expect(promptsRes.prompts.map((p) => p.name)).toContain(EXPECTED_MCP_PROMPT);
      const prompt = await client.getPrompt({ name: EXPECTED_MCP_PROMPT });
      expect(prompt.messages.length).toBeGreaterThan(0);
    } finally {
      await client.close();
      await mcpServer.close();
      backend.close();
    }
  });

  it('enforces strict token budgets even under heavy campaign scale & returns clean empty searches', async () => {
    const repo = new SqliteCampaignRepository(makeTempDbPath());
    try {
      await repo.seedCoreCompendium();
      let campaign: Campaign = createTavernAmbushCampaign();

      // Inflate chronicle, quests, and encounter combatants
      for (let i = 0; i < 30; i += 1) {
        const out = dispatchAction(campaign, { role: 'gm' }, {
          type: 'chronicle:narrate',
          kind: 'narration',
          visibility: 'party',
          speaker: `Narrator_${i}`,
          mood: 'neutral',
          text: `Detailed chronicle entry number ${i} describing tavern brawl chaos and arcane sparks flying everywhere across the room.`,
        });
        if (out.ok) campaign = out.campaign;
      }
      for (let i = 0; i < 10; i += 1) {
        const out = dispatchAction(campaign, { role: 'gm' }, {
          type: 'memory:upsert',
          entity: {
            kind: 'quest',
            record: {
              id: `quest_${i}`,
              title: `Quest ${i}: Retrieve the Lost Relic of Dawn ${i}`,
              status: 'active',
              pinned: true,
              summary: 'A lengthy multi-part expedition across the haunted marshes.',
              objectives: [],
              visibility: 'party',
              tags: ['main'],
              updatedAt: Date.now(),
            },
          },
        });
        if (out.ok) campaign = out.campaign;
      }
      await repo.saveCampaign(campaign);

      const backend = new LocalSqliteGmBackend({ repo, campaignId: campaign.id });
      const executor = new GmToolExecutor(backend);

      const briefing = await executor.executeTool('get_table_briefing', { includeMemory: true, chronicleLimit: 8 });
      expect(briefing.isError).toBe(false);
      expect(estimateTokens(briefing.content[0]!.text)).toBeLessThanOrEqual(1200);

      const compSearch = await executor.executeTool('lookup_compendium', { query: 'dragon', kind: 'monster', limit: 6 });
      expect(compSearch.isError).toBe(false);
      expect(estimateTokens(compSearch.content[0]!.text)).toBeLessThanOrEqual(400);

      const emptySearch = await executor.executeTool('lookup_compendium', {
        query: 'xyzzynonexistentcreature999',
        kind: 'monster',
        limit: 6,
      });
      expect(emptySearch.isError).toBe(false);
      expect(emptySearch.structuredContent?.hits).toEqual([]);
      expect(emptySearch.structuredContent?.total).toBe(0);

      const memSearch = await executor.executeTool('search_campaign_memory', { query: 'Quest', limit: 10 });
      expect(memSearch.isError).toBe(false);
      expect(estimateTokens(memSearch.content[0]!.text)).toBeLessThanOrEqual(500);

      const emptyMem = await executor.executeTool('search_campaign_memory', { query: 'xyzzynonexistent999' });
      expect(emptyMem.isError).toBe(false);
      expect(emptyMem.structuredContent?.hits).toEqual([]);
      expect(emptyMem.structuredContent?.total).toBe(0);
    } finally {
      repo.close();
    }
  });

  it('exercises all tactical/compendium/memory/homebrew/undo tools with tacticalEcho & self-correcting recoveryHints', async () => {
    const repo = new SqliteCampaignRepository(makeTempDbPath());
    await repo.seedCoreCompendium();
    const campaign = createTavernAmbushCampaign();
    await repo.saveCampaign(campaign);

    const backend = new LocalSqliteGmBackend({ repo, campaignId: campaign.id });
    const executor = new GmToolExecutor(backend);

    // 1. Self-correcting recoveryHints on unknown combatantId (zero stack traces / raw SQL)
    const badDetail = await executor.executeTool('get_combatant_detail', { combatantId: 'does_not_exist' });
    expect(badDetail.isError).toBe(true);
    expect(badDetail.structuredContent?.recoveryHints).toBeDefined();
    expect(badDetail.content[0]!.text).not.toMatch(/at\s+Object\.|SELECT\s+/i);

    // 2. Batch get_compendium_entry via refs and ids
    const batchRefs = await executor.executeTool('get_compendium_entry', {
      refs: [
        { kind: 'monster', id: 'goblin' },
        { kind: 'spell', id: 'fireball' },
      ],
    });
    expect(batchRefs.isError).toBe(false);
    expect(Number(batchRefs.structuredContent?.count)).toBe(2);

    const batchIds = await executor.executeTool('get_compendium_entry', {
      kind: 'spell',
      ids: ['shield', 'magic-missile'],
    });
    expect(batchIds.isError).toBe(false);
    expect(Number(batchIds.structuredContent?.count)).toBe(2);

    // 3. plan_encounter
    const plan = await executor.executeTool('plan_encounter', { targetDifficulty: 'medium', maxSuggestions: 2 });
    expect(plan.isError).toBe(false);
    expect(Array.isArray(plan.structuredContent?.suggestions)).toBe(true);

    // 4. upsert_homebrew -> immediately searchable via lookup_compendium
    const hb = await executor.executeTool('upsert_homebrew', {
      kind: 'monster',
      entry: {
        id: 'ash-wyrmling',
        name: 'Ash Wyrmling',
        cr: 2,
        ac: 15,
        hp: 38,
      },
    });
    expect(hb.isError).toBe(false);
    const hbLookup = await executor.executeTool('lookup_compendium', { query: 'Ash Wyrmling', kind: 'monster' });
    expect(hbLookup.isError).toBe(false);
    expect(JSON.stringify(hbLookup.structuredContent)).toContain('Ash Wyrmling');

    // 5. run_gm_batch: scene update + spawn custom monster + narrate + tacticalEcho
    const batch = await executor.executeTool('run_gm_batch', {
      summaryNarration: 'The tavern floorboards erupt in soot!',
      actions: [
        {
          tool: 'manage_scene_and_space',
          args: { action: 'set_scene', title: 'Burning Taproom', mood: 'combat' },
        },
        {
          tool: 'manage_encounter',
          args: {
            action: 'spawn',
            customMonster: { id: 'soot_imp', name: 'Soot Imp', cr: 0.5, ac: 13, hp: 18 },
            count: 1,
            initiative: 14,
          },
        },
        {
          tool: 'narrate',
          args: { speaker: 'Soot Imp', text: 'Burn, mortals!', mood: 'menacing', visibility: 'party' },
        },
      ],
    });
    expect(batch.isError).toBe(false);
    expect(typeof batch.structuredContent?.tacticalEcho).toBe('string');
    expect(estimateTokens(String(batch.structuredContent?.tacticalEcho))).toBeLessThanOrEqual(85);

    // Check Lair action non-failing set_initiative
    const lairInit = await executor.executeTool('manage_encounter', {
      action: 'set_initiative',
      entries: [{ combatantId: 'lair', initiative: 20, isLair: true }],
    });
    expect(lairInit.isError).toBe(false);
    expect(typeof lairInit.structuredContent?.tacticalEcho).toBe('string');

    // Find spawned Soot Imp ID
    const updatedCamp = (await backend.getCampaign())!;
    const imp = Object.values(updatedCamp.encounter?.combatants ?? {}).find((c) => c.name.includes('Soot Imp'));
    expect(imp).toBeDefined();

    // 6. mutate_combatant: resistances + damage + timed condition
    const mut = await executor.executeTool('mutate_combatant', {
      combatantId: imp!.id,
      damageResistances: ['fire'],
      damage: { amount: 6, damageType: 'fire' },
      addConditions: [{ name: 'poisoned', rounds: 2 }],
    });
    expect(mut.isError).toBe(false);
    expect(typeof mut.structuredContent?.tacticalEcho).toBe('string');

    // 7. roll_secret_check
    const secret = await executor.executeTool('roll_secret_check', {
      combatantId: imp!.id,
      skill: 'stealth',
      dc: 14,
    });
    expect(secret.isError).toBe(false);
    expect(secret.structuredContent?.visibility).toBe('gm');

    // 8. resolve_attack_or_check (attack + prompt)
    const partyHeroId = Object.keys(updatedCamp.party)[0]!;
    const heroCombatant = Object.values(updatedCamp.encounter?.combatants ?? {}).find(
      (c) => c.characterId === partyHeroId,
    );
    expect(heroCombatant).toBeDefined();

    const atk = await executor.executeTool('resolve_attack_or_check', {
      mode: 'attack',
      attackerId: imp!.id,
      targetId: heroCombatant!.id,
      attackName: 'Claw',
      toHitBonus: 4,
      damageFormula: '1d4+2',
      damageType: 'slashing',
    });
    expect(atk.isError).toBe(false);
    expect(typeof atk.structuredContent?.tacticalEcho).toBe('string');

    // 9. grant_loot_or_xp (including homebrew item with effects[].kind & attunement: true) + set_visibility + update_campaign_memory
    const visSet = await executor.executeTool('manage_encounter', {
      action: 'set_visibility',
      combatantId: imp!.id,
      hidden: false,
      hpVisibility: 'exact',
      acVisible: true,
    });
    expect(visSet.isError).toBe(false);
    const campAfterVis = (await backend.getCampaign())!;
    expect(campAfterVis.encounter?.combatants[imp!.id]?.visibility.hpVisibility).toBe('exact');
    expect(campAfterVis.encounter?.combatants[imp!.id]?.visibility.acVisible).toBe(true);

    const loot = await executor.executeTool('grant_loot_or_xp', {
      xp: 150,
      coins: { gp: 25 },
      items: [
        'Charred Signet Ring',
        {
          id: 'hb-bulwark-shield',
          name: 'Bulwark of the Tavern Hearth',
          rarity: 'rare',
          kind: 'shield',
          attunement: true,
          effects: [{ kind: 'ac.bonus', value: 2 }],
          description: 'Oak-and-iron tavern buckler.',
        },
      ],
      toPartyStash: true,
    });
    expect(loot.isError).toBe(false);
    expect(typeof loot.structuredContent?.tacticalEcho).toBe('string');

    const memUpsert = await executor.executeTool('update_campaign_memory', {
      op: 'upsert',
      kind: 'npc',
      id: 'npc_varrick',
      name: 'Varrick the Barkeep',
      summary: 'Runs the Ember & Oak tavern.',
      gmSecrets: 'Secretly works for the Red Cowl guild.',
    });
    expect(memUpsert.isError).toBe(false);

    // 10. run_gm_batch partial failure returns partialFailure: true with failing index
    const partialBatch = await executor.executeTool('run_gm_batch', {
      actions: [
        { tool: 'narrate', args: { speaker: 'GM', text: 'First beat succeeds' } },
        { tool: 'mutate_combatant', args: { combatantId: 'bad_id_999', heal: 5 } },
      ],
    });
    expect(partialBatch.isError).toBe(false);
    expect(partialBatch.structuredContent?.partialFailure).toBe(true);
    expect(partialBatch.structuredContent?.executedCount).toBe(1);
    expect(partialBatch.structuredContent?.failedCount).toBe(1);

    // 11. undo_last_action
    const undo = await executor.executeTool('undo_last_action', { steps: 1 });
    expect(undo.isError).toBe(false);

    repo.close();
  });

  it('supports Co-DM approve, edit, and reject without mutating state on reject', async () => {
    const repo = new SqliteCampaignRepository(makeTempDbPath());
    const campaign = createTavernAmbushCampaign();
    campaign.settings.aiAutoApprove = false;
    await repo.saveCampaign(campaign);

    const baseBackend = new LocalSqliteGmBackend({ repo, campaignId: campaign.id });
    let nextDecision: CoDmResolution = { decision: 'approve', pendingId: 'p1' };

    const executor = new GmToolExecutor({
      getCampaign: () => baseBackend.getCampaign(),
      dispatchCommand: (cmd, actor) => baseBackend.dispatchCommand(cmd, actor),
      searchCompendium: (q) => baseBackend.searchCompendium(q),
      getCompendiumEntry: (k, id, p) => baseBackend.getCompendiumEntry(k, id, p),
      getCompendiumEntriesByIds: (refs) => baseBackend.getCompendiumEntriesByIds(refs),
      saveHomebrewPackEntry: (c, p, e) => baseBackend.saveHomebrewPackEntry(c, p, e),
      searchCampaignMemory: (c, q) => baseBackend.searchCampaignMemory(c, q),
      requestCoDmApproval: async () => ({ resolution: nextDecision }),
    });

    // Reject -> does not mutate chronicle
    const beforeLen = (await baseBackend.getCampaign())!.chronicle.length;
    nextDecision = { decision: 'reject', pendingId: 'p_rej', reason: 'Too harsh for level 1' };
    const rejected = await executor.executeTool('narrate', { speaker: 'GM', text: 'Rocks fall, everyone dies' });
    expect(rejected.isError).toBe(true);
    expect(rejected.structuredContent?.status).toBe('rejected');
    expect(rejected.structuredContent?.reason).toContain('Too harsh');
    expect((await baseBackend.getCampaign())!.chronicle.length).toBe(beforeLen);

    // Edit -> mutates with editedArgs
    nextDecision = {
      decision: 'edit',
      pendingId: 'p_edit',
      editedArgs: { speaker: 'GM', text: 'Rafters creak ominously', mood: 'tense', visibility: 'party' },
    };
    const edited = await executor.executeTool('narrate', { speaker: 'GM', text: 'Original draft' });
    expect(edited.isError).toBe(false);
    const afterEdit = (await baseBackend.getCampaign())!;
    expect(afterEdit.chronicle.at(-1)?.text).toBe('Rafters creak ominously');

    repo.close();
  });

  it('supports Copy/Paste JSON and BYOK/Ollama tool-call adapters sharing GmToolExecutor', async () => {
    const repo = new SqliteCampaignRepository(makeTempDbPath());
    const campaign = createTavernAmbushCampaign();
    await repo.saveCampaign(campaign);
    const backend = new LocalSqliteGmBackend({ repo, campaignId: campaign.id });
    const executor = new GmToolExecutor(backend);

    const cpResult = await executeCopyPasteJsonActions(
      executor,
      JSON.stringify([{ tool: 'narrate', args: { speaker: 'Innkeeper', text: 'Closing time!' } }]),
    );
    expect(cpResult.ok).toBe(true);
    expect(cpResult.results).toHaveLength(1);
    expect(cpResult.results[0]?.result.isError).toBe(false);

    const defs = buildByokToolDefinitions();
    expect(defs).toHaveLength(17);

    let callNum = 0;
    const mockFetch = vi.fn(async () => {
      callNum += 1;
      if (callNum === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  tool_calls: [
                    {
                      id: 'tc_1',
                      type: 'function',
                      function: {
                        name: 'get_table_briefing',
                        arguments: JSON.stringify({ includeMemory: false }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: 'Ready for the ambush.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    vi.stubGlobal('fetch', mockFetch);
    try {
      const byok = await runByokGmTurn(
        executor,
        'Brief me on the table.',
        { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1' },
      );
      expect(byok.toolCalls).toHaveLength(1);
      expect(byok.reply).toBe('Ready for the ambush.');
    } finally {
      vi.unstubAllGlobals();
      repo.close();
    }
  });

  it('serves strict newline-delimited JSON-RPC over stdio with zero stdout log pollution', async () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const stdioEntry = path.resolve(here, '../src/stdio.ts');
    const dbPath = makeTempDbPath();

    const child = spawn(
      process.execPath,
      ['--import', 'tsx', stdioEntry],
      {
        env: { ...process.env, DB_PATH: dbPath },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    const stdoutLines: string[] = [];
    let buffer = '';
    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line) stdoutLines.push(line);
      }
    });

    const sendRpc = (msg: Record<string, unknown>) => {
      child.stdin.write(`${JSON.stringify(msg)}\n`);
    };

    const waitForId = async (id: number, timeoutMs = 10_000): Promise<Record<string, unknown>> => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        for (const line of stdoutLines) {
          const parsed = JSON.parse(line) as Record<string, unknown>;
          if (parsed.id === id) return parsed;
        }
        await new Promise((r) => setTimeout(r, 40));
      }
      throw new Error(`Timed out waiting for JSON-RPC id ${id}. Lines: ${stdoutLines.join(' | ')}`);
    };

    try {
      sendRpc({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest-stdio', version: '1.0.0' },
        },
      });
      const initRes = await waitForId(1);
      expect(initRes.result).toBeDefined();

      sendRpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
      sendRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      const listRes = await waitForId(2);
      const tools = (listRes.result as { tools: Array<{ name: string }> }).tools;
      expect(tools).toHaveLength(17);

      sendRpc({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_table_briefing', arguments: {} },
      });
      const callRes = await waitForId(3);
      expect((callRes.result as { isError?: boolean }).isError).not.toBe(true);

      // Every single stdout line must be valid JSON-RPC
      for (const line of stdoutLines) {
        const obj = JSON.parse(line) as Record<string, unknown>;
        expect(obj.jsonrpc).toBe('2.0');
      }
    } finally {
      child.stdin.end();
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
    }
  }, 20_000);
});
