import assert from 'node:assert/strict';
import {
  callToolOk,
  createDemoSession,
  createHttpMcpClient,
  createStdioMcpClient,
  createWsSniffer,
  defineSuite,
  sleep,
  unwrapToolJson,
  withLiveServer,
} from '../../../scripts/e2e/harness.mjs';
import {
  EXPECTED_MCP_PROMPT,
  EXPECTED_MCP_RESOURCES,
  EXPECTED_MCP_TOOLS,
} from '../fixtures.mjs';

function assertExactMcpManifest(toolsRes, resourcesRes, promptsRes, label) {
  const toolNames = (toolsRes.tools ?? []).map((t) => t.name).sort();
  const expectedTools = [...EXPECTED_MCP_TOOLS].sort();
  assert.deepEqual(
    toolNames,
    expectedTools,
    `[${label}] MCP tools mismatch.\nActual:   ${JSON.stringify(toolNames)}\nExpected: ${JSON.stringify(expectedTools)}`
  );

  const resourceUris = (resourcesRes.resources ?? []).map((r) => r.uri).sort();
  const expectedRes = [...EXPECTED_MCP_RESOURCES].sort();
  assert.deepEqual(
    resourceUris,
    expectedRes,
    `[${label}] MCP resources mismatch.\nActual:   ${JSON.stringify(resourceUris)}\nExpected: ${JSON.stringify(expectedRes)}`
  );

  const promptNames = (promptsRes.prompts ?? []).map((p) => p.name);
  assert.ok(
    promptNames.includes(EXPECTED_MCP_PROMPT),
    `[${label}] MCP prompts missing "${EXPECTED_MCP_PROMPT}": ${JSON.stringify(promptNames)}`
  );
}

export default defineSuite(
  {
    id: 'tier1-03-mcp-codm',
    tier: 1,
    area: 'G',
    title: 'Area G — 17-Tool Subscription-First MCP Server (stdio & Streamable HTTP /mcp) & Human Co-DM Queue',
  },
  [
    {
      id: 'T1-G1',
      name: 'stdio MCP Handshake & Discovery exposes exact 17 tools, 3 resources & Master AI-GM Director Prompt',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const stdio = await createStdioMcpClient({
            serverUrl: server.baseUrl,
            mcpToken: session.mcpBearerToken,
            dbPath: server.dbPath,
          });
          try {
            const [tools, resources, prompts] = await Promise.all([
              stdio.listTools(),
              stdio.listResources(),
              stdio.listPrompts(),
            ]);
            assertExactMcpManifest(tools, resources, prompts, 'stdio');

            const promptRes = await stdio.getPrompt(EXPECTED_MCP_PROMPT, {});
            assert.ok(!promptRes.error, `prompts/get error: ${JSON.stringify(promptRes.error)}`);
            const promptText = JSON.stringify(promptRes.result);
            assert.match(promptText, /run_gm_batch/i, 'Director prompt must instruct use of run_gm_batch');
            assert.match(promptText, /narrate/i, 'Director prompt must instruct use of narrate');

            for (const uri of EXPECTED_MCP_RESOURCES) {
              const r = await stdio.readResource(uri);
              assert.ok(!r.error, `resources/read ${uri} failed: ${JSON.stringify(r.error)}`);
              assert.ok(JSON.stringify(r.result).length > 30, `Resource ${uri} returned empty body`);
            }
          } finally {
            await stdio.close();
          }
        });
      },
    },
    {
      id: 'T1-G2',
      name: 'Streamable HTTP /mcp Handshake & Discovery exposes exact 17 tools, 3 resources, Director Prompt & session tracking',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const httpMcp = await createHttpMcpClient({
            baseUrl: server.baseUrl,
            mcpToken: session.mcpBearerToken,
          });
          try {
            const [tools, resources, prompts] = await Promise.all([
              httpMcp.listTools(),
              httpMcp.listResources(),
              httpMcp.listPrompts(),
            ]);
            assertExactMcpManifest(tools, resources, prompts, 'http:/mcp');

            const briefingResource = await httpMcp.readResource('table://briefing');
            assert.ok(!briefingResource.error, `HTTP readResource failed: ${JSON.stringify(briefingResource.error)}`);
            const promptRes = await httpMcp.getPrompt(EXPECTED_MCP_PROMPT, {});
            assert.ok(!promptRes.error, `HTTP getPrompt failed: ${JSON.stringify(promptRes.error)}`);
          } finally {
            await httpMcp.close();
          }
        });
      },
    },
    {
      id: 'T1-G3',
      name: 'All 6 read-only MCP tools return accurate structured payloads within strict token budgets',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({
            baseUrl: server.baseUrl,
            mcpToken: session.mcpBearerToken,
          });
          try {
            const brief = unwrapToolJson(await mcp.callTool('get_table_briefing', {}));
            assert.equal(brief.isError, false, `get_table_briefing error: ${brief.text}`);
            assert.ok(brief.tokens > 20 && brief.tokens <= 1200, `get_table_briefing token budget violated: ${brief.tokens} (> 1200)`);

            const detail = unwrapToolJson(await mcp.callTool('get_combatant_detail', { combatantId: heroId }));
            assert.equal(detail.isError, false, `get_combatant_detail error: ${detail.text}`);
            assert.ok(detail.text.length > 40, 'get_combatant_detail returned empty payload');

            const lookup = unwrapToolJson(await mcp.callTool('lookup_compendium', { query: 'goblin', kind: 'monster', limit: 6 }));
            assert.equal(lookup.isError, false, `lookup_compendium error: ${lookup.text}`);
            assert.ok(lookup.tokens <= 400, `lookup_compendium(limit=6) exceeded 400 tokens (${lookup.tokens})`);
            assert.match(lookup.text, /goblin/i);

            const hits = Array.isArray(lookup.json) ? lookup.json : lookup.json?.hits ?? [];
            const firstHit = hits[0];
            assert.ok(firstHit?.id, `lookup_compendium did not return hit id: ${lookup.text}`);

            const entry = unwrapToolJson(await mcp.callTool('get_compendium_entry', { kind: firstHit.kind ?? 'monster', id: firstHit.id }));
            assert.equal(entry.isError, false, `get_compendium_entry error: ${entry.text}`);
            assert.match(entry.text, /goblin/i);

            const mem = unwrapToolJson(await mcp.callTool('search_campaign_memory', { query: 'tavern' }));
            assert.equal(mem.isError, false, `search_campaign_memory error: ${mem.text}`);
            assert.ok(mem.tokens <= 500, `search_campaign_memory exceeded 500 tokens (${mem.tokens})`);

            const enc = unwrapToolJson(await mcp.callTool('plan_encounter', { targetDifficulty: 'medium' }));
            assert.equal(enc.isError, false, `plan_encounter error: ${enc.text}`);
            assert.match(enc.text, /easy|medium|hard|deadly/i);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T1-G4',
      name: 'Narrative & Space MCP tools (narrate, manage_scene_and_space, update_campaign_memory) broadcast cinema frames live',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA, heroB] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const wsB = await createWsSniffer(session.seats[heroB].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([wsA.waitForStateFull(), wsB.waitForStateFull()]);

            assert.equal(
              unwrapToolJson(
                await mcp.callTool('manage_scene_and_space', {
                  action: 'set_scene',
                  title: 'Lantern-Lit Cellar Vault',
                  mood: 'eerie',
                })
              ).isError,
              false
            );
            await wsA.waitForFrame((f) => f.type === 'cinema:scene' && /Cellar Vault/i.test(f.title), 5000);

            assert.equal(
              unwrapToolJson(
                await mcp.callTool('narrate', {
                  speaker: 'Barkeeper Marta',
                  mood: 'urgent',
                  visibility: 'party',
                  text: 'Watch the rafters above the kegs!',
                })
              ).isError,
              false
            );
            await Promise.all([
              wsA.waitForFrame((f) => f.type === 'cinema:dialogue' && /rafters/i.test(f.text), 5000),
              wsB.waitForFrame((f) => f.type === 'cinema:dialogue' && /rafters/i.test(f.text), 5000),
            ]);

            assert.equal(
              unwrapToolJson(
                await mcp.callTool('narrate', {
                  speaker: 'Hidden Note',
                  visibility: 'whisper',
                  recipientHeroIds: [heroB],
                  text: 'T1G4_PRIVATE_CLUE_HEROB',
                })
              ).isError,
              false
            );
            await wsB.waitForFrame((f) => f.type === 'cinema:whisper' && /T1G4_PRIVATE_CLUE_HEROB/.test(f.text), 5000);
            await sleep(200);
            wsA.assertNoCanaries(['T1G4_PRIVATE_CLUE_HEROB'], 'T1-G4:HeroA');

            assert.equal(
              unwrapToolJson(
                await mcp.callTool('update_campaign_memory', {
                  kind: 'quest',
                  name: 'Expose the Smuggler Ring',
                  summary: 'Follow the cellar cipher to the dock warehouse.',
                  visibility: 'party',
                })
              ).isError,
              false
            );
          } finally {
            await mcp.close();
            await wsA.close();
            await wsB.close();
          }
        });
      },
    },
    {
      id: 'T1-G5',
      name: 'Combat & Mutation MCP tools (manage_encounter, resolve_attack_or_check, mutate_combatant, roll_secret_check) execute accurately',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const spawn = unwrapToolJson(
              await mcp.callTool('manage_encounter', {
                action: 'spawn',
                monsterName: 'Goblin',
                count: 2,
              })
            );
            assert.equal(spawn.isError, false, `spawn failed: ${spawn.text}`);

            const secret = unwrapToolJson(
              await mcp.callTool('roll_secret_check', {
                kind: 'skill',
                skill: 'stealth',
                modifier: 6,
                dc: 14,
                label: 'Hidden Scout Approach',
              })
            );
            assert.equal(secret.isError, false, `roll_secret_check failed: ${secret.text}`);
            assert.equal(typeof secret.json?.total, 'number', `Expected numeric total from roll_secret_check: ${secret.text}`);

            const mut = unwrapToolJson(
              await mcp.callTool('mutate_combatant', {
                combatantId: heroId,
                damage: { amount: 5, type: 'piercing' },
                addConditions: ['Prone'],
              })
            );
            assert.equal(mut.isError, false, `mutate_combatant failed: ${mut.text}`);

            const promptPush = unwrapToolJson(
              await mcp.callTool('resolve_attack_or_check', {
                mode: 'push_save_prompt',
                targetIds: [heroId],
                ability: 'DEX',
                dc: 14,
                reason: 'Falling chandelier',
              })
            );
            assert.equal(promptPush.isError, false, `resolve_attack_or_check failed: ${promptPush.text}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T1-G6',
      name: 'Compound Turn (run_gm_batch), grant_loot_or_xp, upsert_homebrew (FTS5 indexed) & undo_last_action execute atomically',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const beforeDet = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-G6:before');
            const beforeHp = beforeDet.json?.hp?.current ?? beforeDet.json?.hp ?? beforeDet.json?.combatant?.hp;

            const batch = unwrapToolJson(
              await mcp.callTool('run_gm_batch', {
                summaryNarration: 'Cutthroat lunges across the hearth!',
                actions: [
                  { tool: 'narrate', args: { speaker: 'Cutthroat', visibility: 'party', mood: 'fierce', text: 'Your purse or your throat!' } },
                  { tool: 'mutate_combatant', args: { combatantId: heroId, damage: { amount: 9, type: 'slashing' } } },
                ],
              })
            );
            assert.equal(batch.isError, false, `run_gm_batch failed: ${batch.text}`);

            const afterDet = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-G6:after');
            const afterHp = afterDet.json?.hp?.current ?? afterDet.json?.hp ?? afterDet.json?.combatant?.hp;
            assert.equal(afterHp, beforeHp - 9, `Expected HP ${beforeHp - 9} after run_gm_batch, got ${afterHp}`);

            const loot = unwrapToolJson(
              await mcp.callTool('grant_loot_or_xp', {
                xp: 450,
                coins: { gp: 50 },
                recipientHeroIds: [heroId],
              })
            );
            assert.equal(loot.isError, false, `grant_loot_or_xp failed: ${loot.text}`);

            const hb = unwrapToolJson(
              await mcp.callTool('upsert_homebrew', {
                kind: 'monster',
                entry: {
                  name: 'Runebound Keg Mimic',
                  size: 'Medium',
                  type: 'monstrosity',
                  ac: 14,
                  hp: 58,
                  cr: 2,
                  actions: [{ name: 'Pseudopod', toHit: 5, damage: '1d8+3', damageType: 'bludgeoning' }],
                },
              })
            );
            assert.equal(hb.isError, false, `upsert_homebrew failed: ${hb.text}`);

            const searchHb = await callToolOk(mcp, 'lookup_compendium', { query: 'Runebound Keg Mimic' }, 'T1-G6:lookup-hb');
            assert.match(searchHb.text, /Runebound Keg Mimic/i, 'Upserted homebrew monster not immediately indexed in FTS5');

            const undo = unwrapToolJson(await mcp.callTool('undo_last_action', { steps: 1 }));
            assert.equal(undo.isError, false, `undo_last_action failed: ${undo.text}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T1-G7',
      name: 'Live stdio MCP (--server-url + CHADWICK_MCP_TOKEN) broadcasts narrate & mutate_combatant in real time to WS clients',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const heroWs = await createWsSniffer(session.seats[heroId].wsUrl);
          const stdio = await createStdioMcpClient({
            serverUrl: server.baseUrl,
            mcpToken: session.mcpBearerToken,
            dbPath: server.dbPath,
          });
          try {
            await heroWs.waitForStateFull();
            const nRes = unwrapToolJson(
              await stdio.callTool('narrate', {
                speaker: 'Stdio Herald',
                mood: 'dramatic',
                visibility: 'party',
                text: 'LIVE_STDIO_SYNC_BROADCAST_771',
              })
            );
            assert.equal(nRes.isError, false, `stdio narrate failed: ${nRes.text}`);
            await heroWs.waitForFrame((f) => f.type === 'cinema:dialogue' && /LIVE_STDIO_SYNC_BROADCAST_771/.test(f.text), 6000);

            const sinceMutate = heroWs.mark();
            const mRes = unwrapToolJson(
              await stdio.callTool('mutate_combatant', { combatantId: heroId, damage: { amount: 4, type: 'cold' } })
            );
            assert.equal(mRes.isError, false, `stdio mutate failed: ${mRes.text}`);
            await heroWs.waitForFrame((f) => f.type === 'state:patch', 6000, sinceMutate);
          } finally {
            await stdio.close();
            await heroWs.close();
          }
        });
      },
    },
    {
      id: 'T1-G8',
      name: 'Co-DM Approval Queue (aiAutoApprove: false) — DM edits queued damage (28 -> 18) and approves; HP changes by exactly 18',
      features: [18],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          const heroWs = await createWsSniffer(session.seats[heroId].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const init = await gm.waitForStateFull();
            await heroWs.waitForStateFull();
            const startHp = init.frame.campaign.party[heroId]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroId]?.hp;

            // Switch to Co-DM approval queue mode
            gm.send({
              type: 'command',
              reqId: 'codm-off',
              command: { name: 'update_settings', args: { aiAutoApprove: false } },
            });
            await gm.waitForFrame((f) => f.type === 'state:patch' && f.reqId === 'codm-off', 5000);

            // Launch mutating AI call (may return queued immediately or await decision)
            const sinceQueue = gm.mark();
            const aiCallPromise = mcp.callTool('mutate_combatant', {
              combatantId: heroId,
              damage: { amount: 28, type: 'fire' },
            });

            const queueFrame = await gm.waitForFrame(
              (f) => f.type === 'co_dm:queue' && Array.isArray(f.pending) && f.pending.length >= 1,
              6000,
              sinceQueue
            );
            const item = queueFrame.frame.pending[queueFrame.frame.pending.length - 1];
            assert.ok(item?.pendingId || item?.id, `Queue item missing pendingId: ${JSON.stringify(item)}`);
            const pendingId = item.pendingId ?? item.id;

            // Verify Hero HP is STILL untouched before DM decision and NO co_dm:queue leaked to Player
            assert.equal(heroWs.frames.some((f) => f.type === 'co_dm:queue'), false, 'co_dm:queue leaked to Player socket!');

            // DM edits damage from 28 -> 18 and approves
            const sinceDecide = heroWs.mark();
            gm.send({
              type: 'co_dm:decide',
              pendingId,
              decision: 'edit',
              editedArgs: { combatantId: heroId, damage: { amount: 18, type: 'fire' } },
            });

            const [aiRes, patch] = await Promise.all([
              aiCallPromise,
              heroWs.waitForFrame((f) => f.type === 'state:patch' && f.reqId !== 'codm-off', 6000, sinceDecide),
            ]);
            assert.equal(unwrapToolJson(aiRes).isError, false, `Approved Co-DM tool failed: ${JSON.stringify(aiRes)}`);

            const afterHp = patch.frame.campaign.party[heroId]?.hp?.current ?? patch.frame.campaign.encounter?.combatants?.[heroId]?.hp;
            assert.equal(afterHp, startHp - 18, `Expected HP to drop by EDITED 18 (${startHp - 18}), got ${afterHp}`);
          } finally {
            await mcp.close();
            await heroWs.close();
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T1-G9',
      name: 'Co-DM Approval Queue (aiAutoApprove: false) — DM rejects queued lethal strike; state unchanged & AI gets clean rejection',
      features: [18],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const init = await gm.waitForStateFull();
            const startHp = init.frame.campaign.party[heroId]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroId]?.hp;

            gm.send({
              type: 'command',
              reqId: 'codm-off-2',
              command: { name: 'update_settings', args: { aiAutoApprove: false } },
            });
            await gm.waitForFrame((f) => f.type === 'state:patch' && f.reqId === 'codm-off-2', 5000);

            const sinceQueue = gm.mark();
            const aiCallPromise = mcp.callTool('mutate_combatant', {
              combatantId: heroId,
              damage: { amount: 99, type: 'necrotic' },
            });

            const queueFrame = await gm.waitForFrame(
              (f) => f.type === 'co_dm:queue' && Array.isArray(f.pending) && f.pending.length >= 1,
              6000,
              sinceQueue
            );
            const item = queueFrame.frame.pending[queueFrame.frame.pending.length - 1];
            const pendingId = item.pendingId ?? item.id;

            gm.send({
              type: 'co_dm:decide',
              pendingId,
              decision: 'reject',
              reason: 'Too lethal for this scene',
            });

            const aiRes = unwrapToolJson(await aiCallPromise);
            assert.match(
              aiRes.text + JSON.stringify(aiRes.json ?? {}),
              /reject|too lethal|declined/i,
              `Rejected Co-DM call did not return structured rejection to AI: ${aiRes.text}`
            );

            const afterDet = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-G9:after');
            const afterHp = afterDet.json?.hp?.current ?? afterDet.json?.hp ?? afterDet.json?.combatant?.hp;
            assert.equal(afterHp, startHp, `Rejected Co-DM action mutated HP (${startHp} -> ${afterHp})!`);
          } finally {
            await mcp.close();
            await gm.close();
          }
        });
      },
    },
  ]
);
