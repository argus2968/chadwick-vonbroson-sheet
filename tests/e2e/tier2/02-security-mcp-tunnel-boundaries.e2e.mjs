import assert from 'node:assert/strict';
import {
  callToolOk,
  createDemoSession,
  createHttpMcpClient,
  createMockCloudflared,
  createWsSniffer,
  defineSuite,
  isPidAlive,
  sleep,
  startServer,
  unwrapToolJson,
  withLiveServer,
  withTempDir,
} from '../../../scripts/e2e/harness.mjs';
import { makeValidSchemaV3Hero, WIRE_CANARIES } from '../fixtures.mjs';

export default defineSuite(
  {
    id: 'tier2-02-security-mcp-tunnel-boundaries',
    tier: 2,
    area: 'F-G',
    title: 'Tier 2 Boundaries — Wire-Security Zero-Leak Canaries, Auth/Tunnel Edge Cases & MCP/Co-DM Protocol Boundaries',
  },
  [
    // =========================================================================
    // AREA F BOUNDARIES — Wire Security Zero-Leak Canaries, Auth & Tunnel (8 tests)
    // =========================================================================
    {
      id: 'T2-F1',
      area: 'F',
      name: 'ZERO-LEAK CANARY: GM Notes & World Secrets appear on GM socket and NEVER leak a single byte onto Hero A raw WS stream',
      features: [10, 19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA] = session.heroIds;
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const heroAWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([gmWs.waitForStateFull(), heroAWs.waitForStateFull()]);

            const res = unwrapToolJson(
              await mcp.callTool('update_campaign_memory', {
                kind: 'npc',
                name: 'Innkeeper Marta Canary',
                summary: 'Friendly innkeeper serving spiced cider',
                visibility: 'party',
                gmNotes: WIRE_CANARIES.GM_NOTES,
                gmSecrets: [WIRE_CANARIES.WORLD_SECRET],
              })
            );
            assert.equal(res.isError, false, `update_campaign_memory failed: ${res.text}`);

            // Positive control: GM MUST receive both secrets!
            await gmWs.waitForFrame(
              (f, raw) => raw.includes(WIRE_CANARIES.GM_NOTES) && raw.includes(WIRE_CANARIES.WORLD_SECRET),
              6000
            );
            // Hero A receives public summary patch
            await heroAWs.waitForFrame((f, raw) => raw.includes('Innkeeper Marta Canary'), 6000);

            // Also reconnect Hero A to audit fresh state:full snapshot!
            const heroAReconnect = await createWsSniffer(session.seats[heroA].wsUrl);
            try {
              await heroAReconnect.waitForStateFull();
              heroAWs.assertNoCanaries([WIRE_CANARIES.GM_NOTES, WIRE_CANARIES.WORLD_SECRET], 'T2-F1:HeroA-Live');
              heroAReconnect.assertNoCanaries([WIRE_CANARIES.GM_NOTES, WIRE_CANARIES.WORLD_SECRET], 'T2-F1:HeroA-Reconnect');
            } finally {
              await heroAReconnect.close();
            }
          } finally {
            await mcp.close();
            await heroAWs.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'T2-F2',
      area: 'F',
      name: 'ZERO-LEAK CANARY: Hidden monster omitted completely & Bloodied-only monster never leaks exact HP (47/94) or AC (19) to Hero A',
      features: [10, 19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const heroAWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([gmWs.waitForStateFull(), heroAWs.waitForStateFull()]);

            // Spawn hidden assassin canary
            assert.equal(
              unwrapToolJson(
                await mcp.callTool('manage_encounter', {
                  action: 'spawn',
                  customMonster: {
                    name: WIRE_CANARIES.HIDDEN_MONSTER,
                    hp: 55,
                    maxHp: 55,
                    ac: 16,
                    hidden: true,
                    hpVisibility: 'hidden',
                    acVisible: false,
                  },
                })
              ).isError,
              false
            );

            // Spawn bloodied-only monster canary (47/94 HP, AC 19)
            const b = WIRE_CANARIES.BLOODIED_HP_AC;
            assert.equal(
              unwrapToolJson(
                await mcp.callTool('manage_encounter', {
                  action: 'spawn',
                  customMonster: {
                    name: b.tag,
                    hp: b.hp,
                    maxHp: b.maxHp,
                    ac: b.ac,
                    hidden: false,
                    hpVisibility: 'bloodied',
                    acVisible: false,
                  },
                })
              ).isError,
              false
            );

            // Positive control: GM sees hidden assassin & exact 47/94/19
            await gmWs.waitForFrame((f, raw) => raw.includes(WIRE_CANARIES.HIDDEN_MONSTER), 6000);
            const gmBloodied = await gmWs.waitForFrame((f, raw) => raw.includes(b.tag) && raw.includes('47'), 6000);
            assert.ok(gmBloodied, 'Positive control failed: GM did not see bloodied monster exact HP 47');

            // Hero A sees visible bloodied monster tag (WITHOUT exact 47, 94, 19) and NEVER sees hidden assassin
            const heroPatch = await heroAWs.waitForFrame((f, raw) => raw.includes(b.tag), 6000);
            heroAWs.assertNoCanaries([WIRE_CANARIES.HIDDEN_MONSTER], 'T2-F2:HeroA-HiddenMonster');

            const combatants = Object.values(heroPatch.frame.campaign?.encounter?.combatants ?? {});
            const bloodiedObj = combatants.find((c) => String(c.name).includes(b.tag));
            assert.ok(bloodiedObj, 'Visible bloodied monster missing from Hero A projection');
            assert.equal(bloodiedObj.hp, undefined, `Bloodied monster leaked exact hp=${bloodiedObj.hp} to Hero A!`);
            assert.equal(bloodiedObj.maxHp, undefined, `Bloodied monster leaked exact maxHp=${bloodiedObj.maxHp} to Hero A!`);
            assert.equal(bloodiedObj.ac, undefined, `Hidden-AC monster leaked exact ac=${bloodiedObj.ac} to Hero A!`);
          } finally {
            await mcp.close();
            await heroAWs.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'T2-F3',
      area: 'F',
      name: 'ZERO-LEAK CANARY: Secret GM roll (roll_secret_check) NEVER triggers any WS frame or chronicle leak on Hero A socket',
      features: [10, 17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const heroAWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await heroAWs.waitForStateFull();
            const countBefore = heroAWs.rawFrames.length;

            const secret = unwrapToolJson(
              await mcp.callTool('roll_secret_check', {
                kind: 'skill',
                skill: 'perception',
                modifier: 5,
                dc: 15,
                label: WIRE_CANARIES.SECRET_ROLL,
              })
            );
            assert.equal(secret.isError, false, `roll_secret_check failed: ${secret.text}`);
            assert.equal(typeof secret.json?.total, 'number', 'Positive control failed: secret roll missing total');

            await sleep(400);
            heroAWs.assertNoCanaries([WIRE_CANARIES.SECRET_ROLL], 'T2-F3:HeroA-SecretRoll');
            assert.equal(heroAWs.rawFrames.length, countBefore, 'Secret GM roll broadcast an unexpected frame to Player socket!');
          } finally {
            await mcp.close();
            await heroAWs.close();
          }
        });
      },
    },
    {
      id: 'T2-F4',
      area: 'F',
      name: 'ZERO-LEAK CANARY: Cross-Hero private whisper arrives on Hero B + GM and ZERO bytes reach Hero A (live & post-reconnect)',
      features: [10, 19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA, heroB] = session.heroIds;
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const heroAWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const heroBWs = await createWsSniffer(session.seats[heroB].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([gmWs.waitForStateFull(), heroAWs.waitForStateFull(), heroBWs.waitForStateFull()]);

            const wRes = unwrapToolJson(
              await mcp.callTool('narrate', {
                speaker: 'Hidden Informant',
                mood: 'hushed',
                visibility: 'whisper',
                recipientHeroIds: [heroB],
                text: WIRE_CANARIES.HEROB_WHISPER,
              })
            );
            assert.equal(wRes.isError, false, `Whisper narrate failed: ${wRes.text}`);

            // Positive controls: BOTH Hero B and GM MUST receive the whisper!
            await Promise.all([
              heroBWs.waitForFrame((f, raw) => raw.includes(WIRE_CANARIES.HEROB_WHISPER), 6000),
              gmWs.waitForFrame((f, raw) => raw.includes(WIRE_CANARIES.HEROB_WHISPER), 6000),
            ]);
            await sleep(300);
            heroAWs.assertNoCanaries([WIRE_CANARIES.HEROB_WHISPER], 'T2-F4:HeroA-Live');

            // Reconnect Hero A and inspect full state:full snapshot for chronicle leak
            const heroA2 = await createWsSniffer(session.seats[heroA].wsUrl);
            try {
              await heroA2.waitForStateFull();
              heroA2.assertNoCanaries([WIRE_CANARIES.HEROB_WHISPER], 'T2-F4:HeroA-Reconnect');
            } finally {
              await heroA2.close();
            }
          } finally {
            await mcp.close();
            await heroBWs.close();
            await heroAWs.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'T2-F5',
      area: 'F',
      name: 'Authorization enforcement (401/403/WS FORBIDDEN): Player seat rejected on GM commands, co_dm:decide & /api/mcp/config',
      features: [10, 19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
            (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
          );
          assert.ok(enemy, 'T2-F5: Expected visible enemy combatant in demo');

          // Unauthenticated & player-token calls to /api/mcp/config MUST return 401 or 403
          const noAuth = await server.request('/api/mcp/config');
          assert.ok(noAuth.status === 401 || noAuth.status === 403, `Expected 401/403 on unauth /api/mcp/config, got ${noAuth.status}`);
          const playerAuth = await server.request('/api/mcp/config', {
            headers: { Authorization: `Bearer ${session.seats[heroA].seatCode}` },
          });
          assert.ok(playerAuth.status === 401 || playerAuth.status === 403, `Player seat token accessed /api/mcp/config (${playerAuth.status})!`);

          const pWs = await createWsSniffer(session.seats[heroA].wsUrl);
          try {
            await pWs.waitForStateFull();
            pWs.send({
              type: 'command',
              reqId: 'forbid-spawn',
              command: { name: 'manage_encounter', args: { action: 'spawn', monsterName: 'Tarrasque', count: 1 } },
            });
            const err1 = await pWs.waitForFrame((f) => f.type === 'error' && f.reqId === 'forbid-spawn', 5000);
            assert.match(String(err1.frame.code || err1.frame.message), /FORBIDDEN|UNAUTHORIZED|GM/i);

            pWs.send({
              type: 'command',
              reqId: 'forbid-enemy',
              command: { name: 'mutate_combatant', args: { combatantId: enemy.id, damage: { amount: 999, type: 'radiant' } } },
            });
            await pWs.waitForFrame((f) => f.type === 'error' && f.reqId === 'forbid-enemy', 5000);

            const sinceDecide = pWs.mark();
            pWs.send({
              type: 'co_dm:decide',
              pendingId: 'fake-id',
              decision: 'approve',
            });
            const err3 = await pWs.waitForFrame((f) => f.type === 'error', 5000, sinceDecide);
            assert.match(String(err3.frame.code || err3.frame.message), /FORBIDDEN|UNAUTHORIZED|GM/i);
          } finally {
            await pWs.close();
          }
        });
      },
    },
    {
      id: 'T2-F6',
      area: 'F',
      name: 'Invalid Room / Invalid WS Token handshake fails cleanly (404/401/WS close) without crashing server',
      features: [19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const bogusRoom = await server.request('/api/rooms/BOGUS999');
          assert.equal(bogusRoom.status, 404, `Expected 404 for bogus room, got ${bogusRoom.status}`);
          const bogusJoin = await server.request('/api/rooms/BOGUS999/join', {
            method: 'POST',
            body: { playerName: 'Intruder' },
          });
          assert.equal(bogusJoin.status, 404, `Expected 404 for bogus join, got ${bogusJoin.status}`);

          const badWs = await createWsSniffer(`${server.wsBaseUrl}/ws?room=BOGUS999&token=BADTOKEN`, {
            allowReject: true,
            timeoutMs: 4000,
          });
          try {
            if (badWs.opened) {
              const closed = await badWs.waitForClose(3000);
              assert.ok(
                closed !== null || badWs.frames.some((f) => f.type === 'error'),
                'Bogus WS connection stayed open without error or close!'
              );
            }
          } finally {
            await badWs.close();
          }

          // Server must still be completely healthy
          const health = await server.request('/api/health');
          assert.equal(health.status, 200);
          assert.equal(health.json?.ok, true);
        });
      },
    },
    {
      id: 'T2-F7',
      area: 'F',
      name: 'Missing cloudflared binary degrades gracefully on POST /api/tunnel/start with unavailable state, lanUrls & installHint',
      features: [20],
      fn: async () => {
        await withLiveServer({ cloudflaredBin: '/nonexistent/cloudflared-e2e-missing' }, async (server) => {
          const health = await server.request('/api/health');
          assert.equal(health.json?.cloudflaredAvailable, false);

          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const start = await server.request('/api/tunnel/start', {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.gmToken}` },
            body: { roomCode: session.roomCode },
          });
          assert.ok(start.status === 200 || start.status === 503, `Expected graceful 200/503, got ${start.status}: ${start.text}`);
          assert.equal(start.json?.state, 'unavailable', `Expected state:"unavailable", got ${start.text}`);
          assert.ok(Array.isArray(start.json?.lanUrls), 'Missing fallback lanUrls');
          assert.ok(typeof start.json?.installHint === 'string' && start.json.installHint.length > 5, 'Missing installHint');

          const healthAfter = await server.request('/api/health');
          assert.equal(healthAfter.status, 200);
        });
      },
    },
    {
      id: 'T2-F8',
      area: 'F',
      name: 'Mock cloudflared non-zero exit transitions cleanly AND server SIGTERM leaves ZERO orphan tunnel child PIDs',
      features: [20],
      fn: async () => {
        await withTempDir('chadwick-cf-crash-', async (tmpDir) => {
          const crashingMock = await createMockCloudflared(tmpDir, { exitCode: 1, delayMs: 60, filename: 'crash-cf.mjs' });
          await withLiveServer({ cloudflaredBin: crashingMock.binPath }, async (server) => {
            const session = await createDemoSession(server, { joinHeroCount: 0 });
            await server.request('/api/tunnel/start', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.gmToken}` },
              body: { roomCode: session.roomCode },
            });
            await sleep(300);
            const status = await server.request('/api/tunnel/status');
            assert.equal(status.status, 200);
            assert.ok(['error', 'stopped', 'idle', 'unavailable'].includes(status.json?.state), `Unexpected state after crash: ${status.text}`);
          });

          // Now test live active tunnel teardown when server receives SIGTERM
          const liveMock = await createMockCloudflared(tmpDir, {
            url: 'https://e2e-sigterm-check.trycloudflare.com',
            filename: 'live-cf.mjs',
          });
          const srv = await startServer({ cloudflaredBin: liveMock.binPath });
          let childPid;
          try {
            const session = await createDemoSession(srv, { joinHeroCount: 0 });
            const start = await srv.request('/api/tunnel/start', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.gmToken}` },
              body: { roomCode: session.roomCode },
            });
            assert.equal(start.json?.state, 'active', `Tunnel failed to start: ${start.text}`);
            const meta = await liveMock.readMeta();
            childPid = meta.pid;
            assert.equal(isPidAlive(childPid), true);
          } finally {
            await srv.stop();
          }
          await sleep(400);
          assert.equal(isPidAlive(childPid), false, `Orphan cloudflared child PID ${childPid} survived server SIGTERM!`);
        });
      },
    },

    // =========================================================================
    // AREA G BOUNDARIES — MCP Protocol Auth/Headers, Zod, Batch Partial Failure & Co-DM (8 tests)
    // =========================================================================
    {
      id: 'T2-G1',
      area: 'G',
      name: 'Streamable HTTP /mcp rejects missing or wrong Authorization Bearer token with HTTP 401',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          await createDemoSession(server, { joinHeroCount: 0 });
          const noAuth = await server.fetchRaw('/mcp', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json, text/event-stream',
            },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bad', version: '1' } } }),
          });
          assert.equal(noAuth.status, 401, `Expected HTTP 401 without bearer token, got ${noAuth.status}`);

          const badAuth = await server.fetchRaw('/mcp', {
            method: 'POST',
            headers: {
              Authorization: 'Bearer WRONG_TOKEN_999999',
              'Content-Type': 'application/json',
              Accept: 'application/json, text/event-stream',
            },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bad', version: '1' } } }),
          });
          assert.equal(badAuth.status, 401, `Expected HTTP 401 with wrong bearer token, got ${badAuth.status}`);
        });
      },
    },
    {
      id: 'T2-G2',
      area: 'G',
      name: 'Streamable HTTP /mcp without Accept: text/event-stream returns HTTP 406 Not Acceptable',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const res = await server.fetchRaw('/mcp', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${session.mcpBearerToken}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'initialize',
              params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } },
            }),
          });
          assert.equal(res.status, 406, `Expected HTTP 406 when Accept lacks text/event-stream, got ${res.status}`);
        });
      },
    },
    {
      id: 'T2-G3',
      area: 'G',
      name: 'MCP rejects unknown tool name and invalid Zod parameter types with structured error without crashing server',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const unknown = unwrapToolJson(await mcp.callTool('totally_nonexistent_tool_xyz', {}));
            assert.equal(unknown.isError, true, `Expected error for unknown tool, got: ${unknown.text}`);

            const badArgs = unwrapToolJson(await mcp.callTool('mutate_combatant', { combatantId: 12345, damage: 'not-an-object' }));
            assert.equal(badArgs.isError, true, `Expected Zod validation error for bad args, got: ${badArgs.text}`);

            // Server & session remain healthy
            const brief = unwrapToolJson(await mcp.callTool('get_table_briefing', {}));
            assert.equal(brief.isError, false);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-G4',
      area: 'G',
      name: 'run_gm_batch partial failure (invalid combatant in step #3) reports per-step diagnostics cleanly & undo restores state',
      features: [17, 9],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const before = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-G4:before');
            const startHp = before.json?.hp?.current ?? before.json?.hp ?? before.json?.combatant?.hp;

            const batch = unwrapToolJson(
              await mcp.callTool('run_gm_batch', {
                actions: [
                  { tool: 'narrate', args: { speaker: 'GM', visibility: 'party', mood: 'tense', text: 'Step 1 ok' } },
                  { tool: 'mutate_combatant', args: { combatantId: heroId, damage: { amount: 5, type: 'piercing' } } },
                  { tool: 'mutate_combatant', args: { combatantId: 'nonexistent-combatant-999', damage: { amount: 5, type: 'fire' } } },
                  { tool: 'narrate', args: { speaker: 'GM', visibility: 'party', mood: 'tense', text: 'Step 4' } },
                ],
              })
            );
            assert.match(batch.text, /nonexistent|not found|error|fail/i, `Partial batch failure lacked error diagnostics: ${batch.text}`);

            await callToolOk(mcp, 'undo_last_action', { steps: 5 }, 'T2-G4:undo');
            const after = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-G4:after');
            const afterHp = after.json?.hp?.current ?? after.json?.hp ?? after.json?.combatant?.hp;
            assert.equal(afterHp, startHp, `Expected pre-batch HP ${startHp} restored via undo, got ${afterHp}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-G5',
      area: 'G',
      name: 'Co-DM queue isolation: read-only tools bypass approval queue while mutating tools queue strictly for GM (0 player leak)',
      features: [18, 10],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const heroAWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([gmWs.waitForStateFull(), heroAWs.waitForStateFull()]);
            gmWs.send({ type: 'command', reqId: 'set-review', command: { name: 'update_settings', args: { aiAutoApprove: false } } });
            await gmWs.waitForFrame((f) => f.reqId === 'set-review');

            // Read-only tools MUST return immediately without queueing!
            const brief = unwrapToolJson(await mcp.callTool('get_table_briefing', {}, 3000));
            assert.equal(brief.isError, false);
            const lookup = unwrapToolJson(await mcp.callTool('lookup_compendium', { query: 'goblin', limit: 3 }, 3000));
            assert.equal(lookup.isError, false);

            // Mutating call queues for GM ONLY
            const sinceQueue = gmWs.mark();
            const pendingPromise = mcp.callTool('narrate', { speaker: 'AI', visibility: 'party', mood: 'calm', text: 'Queued line' });
            const qFrame = await gmWs.waitForFrame((f) => f.type === 'co_dm:queue' && f.pending?.length >= 1, 5000, sinceQueue);
            const pendingId = qFrame.frame.pending[0].pendingId ?? qFrame.frame.pending[0].id;
            await sleep(200);
            assert.equal(heroAWs.frames.some((f) => f.type === 'co_dm:queue'), false, 'co_dm:queue leaked to Player WS!');

            gmWs.send({ type: 'co_dm:decide', pendingId, decision: 'reject', reason: 'cleanup' });
            await pendingPromise;
          } finally {
            await mcp.close();
            await heroAWs.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'T2-G6',
      area: 'G',
      name: 'Co-DM queue double-decision & bogus pendingId rejected cleanly without double-applying damage',
      features: [18],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const init = await gmWs.waitForStateFull();
            const startHp = init.frame.campaign.party[heroA]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroA]?.hp;
            gmWs.send({ type: 'command', reqId: 'set-review-2', command: { name: 'update_settings', args: { aiAutoApprove: false } } });
            await gmWs.waitForFrame((f) => f.reqId === 'set-review-2');

            const sinceQueue = gmWs.mark();
            const callP = mcp.callTool('mutate_combatant', { combatantId: heroA, damage: { amount: 10, type: 'fire' } });
            const qFrame = await gmWs.waitForFrame((f) => f.type === 'co_dm:queue' && f.pending?.length >= 1, 5000, sinceQueue);
            const pendingId = qFrame.frame.pending[0].pendingId ?? qFrame.frame.pending[0].id;

            // Approve once, then immediately attempt duplicate approve + bogus ID
            gmWs.send({ type: 'co_dm:decide', pendingId, decision: 'approve' });
            const approvedRes = unwrapToolJson(await callP);
            assert.equal(approvedRes.isError, false, `T2-G6: Approved call failed: ${approvedRes.text}`);

            const sinceDup = gmWs.mark();
            gmWs.send({ type: 'co_dm:decide', pendingId, decision: 'approve' });
            await gmWs.waitForFrame((f) => f.type === 'error', 5000, sinceDup);

            const sinceBogus = gmWs.mark();
            gmWs.send({ type: 'co_dm:decide', pendingId: 'bogus-pending-id-999', decision: 'approve' });
            await gmWs.waitForFrame((f) => f.type === 'error', 5000, sinceBogus);

            const det = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroA }, 'T2-G6:detail');
            const finalHp = det.json?.hp?.current ?? det.json?.hp ?? det.json?.combatant?.hp;
            assert.equal(finalHp, startHp - 10, `Double-approve applied damage twice! Expected ${startHp - 10}, got ${finalHp}`);
          } finally {
            await mcp.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'T2-G7',
      area: 'G',
      name: 'Token budget enforcement under heavy campaign (6 PCs, 10 monsters, 50 chronicle + 50 memory entries)',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const party6 = {};
          for (let i = 1; i <= 6; i++) {
            party6[`heavy-pc-${i}`] = makeValidSchemaV3Hero({ id: `heavy-pc-${i}`, name: `Heavy Hero ${i}` });
          }
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'Heavy Token Budget Test', party: party6 } });
          const campId = campRes.json?.campaign?.id ?? campRes.json?.id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: roomRes.json.mcpBearerToken });
          try {
            await callToolOk(mcp, 'manage_encounter', { action: 'start' }, 'T2-G7:start');
            await callToolOk(mcp, 'manage_encounter', { action: 'spawn', monsterName: 'Goblin', count: 10 }, 'T2-G7:spawn');
            for (let i = 0; i < 50; i++) {
              await callToolOk(
                mcp,
                'narrate',
                { speaker: 'Narrator', visibility: 'party', mood: 'calm', text: `Long chronicle paragraph number ${i} describing tavern lanterns, rain on cobblestones, and whispered rumors.` },
                `T2-G7:narrate-${i}`
              );
              await callToolOk(
                mcp,
                'update_campaign_memory',
                { kind: 'recap', name: `Session ${i}`, summary: `Detailed summary for session ${i} in the docks.` },
                `T2-G7:recap-${i}`
              );
            }
            const brief = await callToolOk(mcp, 'get_table_briefing', {}, 'T2-G7:briefing');
            assert.ok(brief.tokens <= 1200, `Heavy campaign get_table_briefing blew token budget: ${brief.tokens} > 1200`);

            const lookup = await callToolOk(mcp, 'lookup_compendium', { query: 'dragon', limit: 6 }, 'T2-G7:lookup');
            assert.ok(lookup.tokens <= 400, `Heavy campaign lookup_compendium blew token budget: ${lookup.tokens} > 400`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-G8',
      area: 'G',
      name: 'Unknown MCP resource URI (table://does-not-exist) & unknown prompt name return structured JSON-RPC error cleanly',
      features: [17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const badRes = await mcp.readResource('table://does-not-exist');
            assert.ok(badRes.error, `Expected JSON-RPC error for unknown resource URI, got: ${JSON.stringify(badRes)}`);
            const badPrompt = await mcp.getPrompt('nonexistent_prompt_xyz', {});
            assert.ok(badPrompt.error, `Expected JSON-RPC error for unknown prompt, got: ${JSON.stringify(badPrompt)}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
  ]
);
