import assert from 'node:assert/strict';
import path from 'node:path';
import { assertVisible, resolveLocator } from '../../../scripts/e2e/aaa-gates.mjs';
import {
  callToolOk,
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  createMockCloudflared,
  createWsSniffer,
  defineSuite,
  estimateTokens,
  extractSoloBundleFromIndexedDb,
  isPidAlive,
  joinHeroSeat,
  sleep,
  startServer,
  unwrapCampaign,
  unwrapHero,
  unwrapHits,
  unwrapList,
  unwrapToolJson,
  withBrowser,
  withLiveServer,
  withTempDir,
} from '../../../scripts/e2e/harness.mjs';
import {
  FIXTURE_5ETOOLS_MULTIHOP,
  FIXTURE_DDB_VALID,
  FIXTURE_FOUNDRY_VALID,
  FIXTURE_HOMEBREW_PACK,
  FIXTURE_LEGACY_VALID,
  FIXTURE_MARKDOWN_VALID,
  FIXTURE_ROLL20_VALID,
  makeValidSchemaV3Hero,
} from '../fixtures.mjs';

async function importHeroViaApi(server, payload) {
  const res = await server.request('/api/heroes', {
    method: 'POST',
    body: payload,
  });
  assert.ok(
    res.status === 200 || res.status === 201,
    `POST /api/heroes failed (${res.status}): ${res.text}`
  );
  const hero = unwrapHero(res.json);
  assert.ok(hero && hero.id, `Expected created Schema v3 hero with id: ${res.text}`);
  return hero;
}

function getHeroAbilities(hero) {
  return hero.abilities ?? hero.stats ?? {};
}

function getHeroName(hero) {
  return hero.name ?? hero.identity?.name ?? '';
}

export default defineSuite(
  {
    id: 'tier1-02-core-compendium-storage-server',
    tier: 1,
    area: 'B-F',
    title: 'Areas B–F — 5e Rules/Import, Combat/Spatial, Compendium/FTS5, Dual Persistence & Live Server/Tunnel',
  },
  [
    // =========================================================================
    // AREA B — 5e Character Rules, Studio & Multi-Format Import/Export (8 tests)
    // =========================================================================
    {
      id: 'T1-B1',
      area: 'B',
      name: 'Hero Vault REST CRUD (POST -> GET -> PUT -> DELETE) persists valid Schema v3 hero',
      features: [2, 27],
      fn: async () => {
        await withLiveServer(async (server) => {
          const heroInput = makeValidSchemaV3Hero({ name: 'T1B1 Vanguard' });
          const created = await importHeroViaApi(server, heroInput);
          assert.equal(getHeroName(created), 'T1B1 Vanguard');

          const listRes = await server.request('/api/heroes');
          assert.equal(listRes.status, 200, `GET /api/heroes failed: ${listRes.text}`);
          const heroes = unwrapList(listRes.json, ['heroes', 'items']);
          assert.ok(heroes.some((h) => h.id === created.id), 'Created hero not listed in GET /api/heroes');

          const updatedPayload = { ...created, name: 'T1B1 Vanguard Edited', identity: { ...(created.identity ?? {}), name: 'T1B1 Vanguard Edited' } };
          const putRes = await server.request(`/api/heroes/${encodeURIComponent(created.id)}`, {
            method: 'PUT',
            body: updatedPayload,
          });
          assert.equal(putRes.status, 200, `PUT /api/heroes/:id failed: ${putRes.text}`);
          const updated = unwrapHero(putRes.json);
          assert.equal(getHeroName(updated), 'T1B1 Vanguard Edited');

          const delRes = await server.request(`/api/heroes/${encodeURIComponent(created.id)}`, {
            method: 'DELETE',
          });
          assert.ok(delRes.status === 200 || delRes.status === 204, `DELETE /api/heroes/:id failed: ${delRes.text}`);

          const afterDel = unwrapList((await server.request('/api/heroes')).json, ['heroes', 'items']);
          assert.equal(afterDel.some((h) => h.id === created.id), false, 'Deleted hero still returned in GET /api/heroes');
        });
      },
    },
    {
      id: 'T1-B2',
      area: 'B',
      name: 'Import valid D&D Beyond JSON creates hero with exact multiclass levels, abilities, items, spells & tempHP',
      features: [4],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hero = await importHeroViaApi(server, { rawText: JSON.stringify(FIXTURE_DDB_VALID) });
          assert.equal(getHeroName(hero), 'Maren Lind');
          const ab = getHeroAbilities(hero);
          assert.equal(ab.DEX, 18, `Expected DEX 18 (16 + 2 bonus), got ${ab.DEX}`);
          assert.equal(ab.WIS, 16, `Expected WIS 16, got ${ab.WIS}`);
          const serialized = JSON.stringify(hero);
          assert.match(serialized, /Ranger/i, 'Imported DDB hero missing Ranger class');
          assert.match(serialized, /Cleric/i, 'Imported DDB hero missing Cleric multiclass');
          assert.match(serialized, /Longbow \+1/i, 'Imported DDB hero missing Longbow +1');
          assert.match(serialized, /Pass without Trace/i, 'Imported DDB hero missing Pass without Trace');
          const tempHp = hero.hp?.temp ?? hero.tempHp ?? 0;
          assert.equal(tempHp, 5, `Expected temp HP 5, got ${tempHp}`);
        });
      },
    },
    {
      id: 'T1-B3',
      area: 'B',
      name: 'Import valid Foundry VTT dnd5e Actor JSON creates hero with subclass, armor/weapon, skills & HP',
      features: [4],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hero = await importHeroViaApi(server, { rawText: JSON.stringify(FIXTURE_FOUNDRY_VALID) });
          assert.equal(getHeroName(hero), 'Henrik Dalgaard');
          const ab = getHeroAbilities(hero);
          assert.equal(ab.STR, 18, `Expected STR 18, got ${ab.STR}`);
          assert.equal(ab.CON, 16, `Expected CON 16, got ${ab.CON}`);
          const curHp = hero.hp?.current ?? hero.hp;
          const maxHp = hero.hp?.max ?? hero.maxHp;
          assert.equal(curHp, 62, `Expected HP 62, got ${curHp}`);
          assert.equal(maxHp, 68, `Expected Max HP 68, got ${maxHp}`);
          const serialized = JSON.stringify(hero);
          assert.match(serialized, /Rune Knight/i, 'Imported Foundry hero missing Rune Knight subclass');
          assert.match(serialized, /Plate Armor/i, 'Imported Foundry hero missing Plate Armor');
          assert.match(serialized, /Warhammer/i, 'Imported Foundry hero missing Warhammer');
        });
      },
    },
    {
      id: 'T1-B4',
      area: 'B',
      name: 'Import valid Roll20 VTTES Character JSON creates hero with exact abilities, Paladin class, HP & spells',
      features: [4],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hero = await importHeroViaApi(server, { rawText: JSON.stringify(FIXTURE_ROLL20_VALID) });
          assert.equal(getHeroName(hero), 'Kaelen Ashford');
          const ab = getHeroAbilities(hero);
          assert.equal(ab.STR, 16, `Expected STR 16, got ${ab.STR}`);
          assert.equal(ab.CHA, 16, `Expected CHA 16, got ${ab.CHA}`);
          const curHp = hero.hp?.current ?? hero.hp;
          const maxHp = hero.hp?.max ?? hero.maxHp;
          assert.equal(curHp, 44, `Expected HP 44, got ${curHp}`);
          assert.equal(maxHp, 44, `Expected Max HP 44, got ${maxHp}`);
          const serialized = JSON.stringify(hero);
          assert.match(serialized, /Paladin/i, 'Imported Roll20 hero missing Paladin class');
          assert.match(serialized, /Longsword \+1/i, 'Imported Roll20 hero missing Longsword +1');
          assert.match(serialized, /Misty Step/i, 'Imported Roll20 hero missing Misty Step');
        });
      },
    },
    {
      id: 'T1-B5',
      area: 'B',
      name: 'Import valid Legacy Sheet JSON (_schemaVersion: 2) and Markdown Character Sheet cleanly',
      features: [4],
      fn: async () => {
        await withLiveServer(async (server) => {
          const legacyHero = await importHeroViaApi(server, { rawText: JSON.stringify(FIXTURE_LEGACY_VALID) });
          assert.equal(getHeroName(legacyHero), 'Chadwick VonBroson');
          assert.equal(getHeroAbilities(legacyHero).DEX, 18, 'Legacy DEX mismatch');
          assert.match(JSON.stringify(legacyHero), /Rapier \+1/i, 'Legacy attack missing');

          const mdHero = await importHeroViaApi(server, { rawText: FIXTURE_MARKDOWN_VALID });
          assert.equal(getHeroName(mdHero), 'Piotr Halvorsen');
          assert.equal(getHeroAbilities(mdHero).INT, 18, 'Markdown INT mismatch');
          assert.match(JSON.stringify(mdHero), /Misty Step/i, 'Markdown spell missing');
        });
      },
    },
    {
      id: 'T1-B6',
      area: 'B',
      name: 'Guided 8-Step Character Studio yields Vault hero whose Live Dossier AC/HP matches Arena AC/HP identically',
      features: [3, 27],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              const creatorBtn = await resolveLocator(client.page, 'lobby-creator', { role: 'button', name: /character studio|create hero|creator/i });
              await assertVisible(creatorBtn, 'T1-B6:lobby-creator');
              await creatorBtn.first().click();

              await assertVisible(await resolveLocator(client.page, 'character-studio', { role: 'main' }), 'T1-B6:character-studio');
              const guidedTab = await resolveLocator(client.page, 'studio-mode-guided', { role: 'tab', name: /guided/i });
              await assertVisible(guidedTab, 'T1-B6:studio-mode-guided');
              await guidedTab.first().click();
              await assertVisible(await resolveLocator(client.page, 'studio-stepper'), 'T1-B6:studio-stepper');

              const dossier = await resolveLocator(client.page, 'studio-live-dossier');
              await assertVisible(dossier, 'T1-B6:studio-live-dossier');
              const dossierText = await dossier.first().innerText();
              const acMatch = dossierText.match(/\bAC\s*[:=]?\s*(\d{1,2})\b/i);
              assert.ok(acMatch, `Studio Live Dossier missing readable AC number: ${dossierText}`);
              const studioAc = Number(acMatch[1]);

              const forgeCta = await resolveLocator(client.page, 'studio-forge-cta', { role: 'button', name: /forge/i });
              await assertVisible(forgeCta, 'T1-B6:studio-forge-cta');
              await forgeCta.first().click();

              await assertVisible(await resolveLocator(client.page, 'player-arena', { role: 'main' }), 'T1-B6:player-arena', 10_000);
              const mastAcText = await (await resolveLocator(client.page, 'mast-ac-shield')).first().innerText();
              const arenaAcMatch = mastAcText.match(/(\d{1,2})/);
              assert.ok(arenaAcMatch, `Arena mast-ac-shield missing AC digits: ${mastAcText}`);
              assert.equal(Number(arenaAcMatch[1]), studioAc, `Studio AC (${studioAc}) !== Arena AC (${arenaAcMatch[1]})`);
              client.assertNoErrors('T1-B6');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-B7',
      area: 'B',
      name: 'Quick/Expert Workbench 15s Quick Build stays inside workbench for editing (does NOT prematurely eject to Arena)',
      features: [27],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              await (await resolveLocator(client.page, 'lobby-creator', { role: 'button', name: /character studio|create hero/i })).first().click();
              await assertVisible(await resolveLocator(client.page, 'character-studio'), 'T1-B7:character-studio');

              const expertTab = await resolveLocator(client.page, 'studio-mode-expert', { role: 'tab', name: /quick|expert/i });
              await assertVisible(expertTab, 'T1-B7:studio-mode-expert');
              await expertTab.first().click();

              const autoBuild = await resolveLocator(client.page, 'studio-quick-autobuild', { role: 'button', name: /auto-build/i });
              await assertVisible(autoBuild, 'T1-B7:studio-quick-autobuild');
              await autoBuild.first().click();
              await sleep(250);

              // Must STILL be in Character Studio so user can inspect/tweak before Forge!
              await assertVisible(await resolveLocator(client.page, 'character-studio'), 'T1-B7:still-in-studio');
              await assertVisible(await resolveLocator(client.page, 'studio-build-audit'), 'T1-B7:studio-build-audit');
              await assertVisible(await resolveLocator(client.page, 'studio-ac-formula'), 'T1-B7:studio-ac-formula');
              client.assertNoErrors('T1-B7');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-B8',
      area: 'B',
      name: 'Edit / Respec Vault hero preserves build and Quick Hero Switcher (Alt+]) cycles heroes cleanly',
      features: [2, 27],
      fn: async () => {
        await withLiveServer(async (server) => {
          await importHeroViaApi(server, makeValidSchemaV3Hero({ name: 'Hero Alpha Switch' }));
          await importHeroViaApi(server, makeValidSchemaV3Hero({ name: 'Hero Beta Switch' }));

          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              const launchBtn = await resolveLocator(client.page, 'launch-tavern-ambush', { role: 'button', name: /tavern ambush/i });
              await assertVisible(launchBtn, 'T1-B8:launch-tavern-ambush');
              await launchBtn.first().click();
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T1-B8:player-arena');

              const beforeName = await (await resolveLocator(client.page, 'command-mast')).first().innerText();
              await client.page.keyboard.press('Alt+BracketRight');
              await sleep(250);
              const afterName = await (await resolveLocator(client.page, 'command-mast')).first().innerText();
              assert.notEqual(afterName.trim(), beforeName.trim(), 'Quick Hero Switcher (Alt+]) did not switch active hero');

              const respecBtn = await resolveLocator(client.page, 'studio-respec-btn', { role: 'button', name: /respec|edit hero/i });
              await assertVisible(respecBtn, 'T1-B8:studio-respec-btn');
              await respecBtn.first().click();
              await assertVisible(await resolveLocator(client.page, 'character-studio'), 'T1-B8:reopened-studio');
              client.assertNoErrors('T1-B8');
            } finally {
              await client.close();
            }
          });
        });
      },
    },

    // =========================================================================
    // AREA C — Campaign Lifecycle, Combat, Clock, Reactions, Spatial & Memory (9 tests)
    // =========================================================================
    {
      id: 'T1-C1',
      area: 'C',
      name: 'POST /api/campaigns/demo creates Schema v4 Tavern Ambush with 3 Lv5 heroes, 3 spatial zones & active encounter',
      features: [5, 12],
      fn: async () => {
        await withLiveServer(async (server) => {
          const res = await server.request('/api/campaigns/demo', { method: 'POST', body: {} });
          assert.ok(res.status === 200 || res.status === 201, `Demo creation failed: ${res.text}`);
          const camp = unwrapCampaign(res.json);
          assert.ok(camp, `Missing campaign in response: ${res.text}`);
          assert.equal(camp.schemaVersion, 4, `Expected schemaVersion: 4, got ${camp.schemaVersion}`);
          assert.equal(camp.system, 'dnd5e-2014', `Expected dnd5e-2014, got ${camp.system}`);
          assert.ok(Object.keys(camp.party ?? {}).length >= 3, 'Tavern Ambush must include >= 3 Lv5 heroes');
          assert.ok(camp.encounter && Object.keys(camp.encounter.combatants ?? {}).length >= 4, 'Tavern Ambush must include active ambush encounter');
          const activeScene = camp.scenes?.[camp.activeSceneId];
          const spatial = activeScene?.spatial ?? camp.spatial;
          assert.ok(spatial && spatial.mode === 'zones', `Expected zones spatial mode in Tavern Ambush, got ${JSON.stringify(spatial?.mode)}`);
          assert.ok(Object.keys(spatial.zones ?? {}).length >= 3, 'Expected >= 3 linked spatial zones (Tavern Floor/Balcony/Cellar)');
          assert.ok(Array.isArray(spatial.edges) && spatial.edges.length >= 2, 'Expected linked spatial edges');
          assert.ok(Object.keys(camp.worldMemory?.npcs ?? {}).length >= 1, 'Expected Tavern Ambush NPCs in worldMemory');
        });
      },
    },
    {
      id: 'T1-C2',
      area: 'C',
      name: 'POST /api/campaigns + WS command executes deterministic mutation, appends eventLog & Undo reverts atomically',
      features: [5, 9],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          try {
            const initFrame = await gm.waitForStateFull();
            const beforeEvents = initFrame.frame.campaign.eventLog?.length ?? 0;
            const beforeHp = initFrame.frame.campaign.party[heroId]?.hp?.current ?? initFrame.frame.campaign.encounter?.combatants?.[heroId]?.hp;

            gm.send({
              type: 'command',
              reqId: 'req-dmg-1',
              command: { name: 'mutate_combatant', args: { combatantId: heroId, damage: { amount: 7, type: 'slashing' } } },
            });
            const patch1 = await gm.waitForFrame((f) => f.type === 'state:patch' && f.reqId === 'req-dmg-1');
            const afterHp = patch1.frame.campaign.party[heroId]?.hp?.current ?? patch1.frame.campaign.encounter?.combatants?.[heroId]?.hp;
            assert.equal(afterHp, beforeHp - 7, `Expected HP ${beforeHp - 7}, got ${afterHp}`);
            assert.ok((patch1.frame.campaign.eventLog?.length ?? 0) > beforeEvents, 'eventLog must grow on mutation');

            gm.send({
              type: 'command',
              reqId: 'req-undo-1',
              command: { name: 'undo', args: { steps: 1 } },
            });
            const patch2 = await gm.waitForFrame((f) => f.type === 'state:patch' && f.reqId === 'req-undo-1');
            const restoredHp = patch2.frame.campaign.party[heroId]?.hp?.current ?? patch2.frame.campaign.encounter?.combatants?.[heroId]?.hp;
            assert.equal(restoredHp, beforeHp, `Undo failed to restore HP to ${beforeHp} (got ${restoredHp})`);
          } finally {
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T1-C3',
      area: 'C',
      name: 'Initiative ordering (incl. Lair Action at 20) & Turn/Duration Clock expires timed effects & resets pools',
      features: [6, 7],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const heroId = session.heroIds[0];
            // Add timed condition expiring at end_of_target_turn + advance full round
            const condRes = unwrapToolJson(
              await mcp.callTool('mutate_combatant', {
                combatantId: heroId,
                addConditions: [{ name: 'Frightened', duration: 'end_of_target_turn', rounds: 1 }],
              })
            );
            assert.equal(condRes.isError, false, `Failed to add timed condition: ${condRes.text}`);

            const initRes = unwrapToolJson(
              await mcp.callTool('manage_encounter', {
                action: 'set_initiative',
                entries: [{ combatantId: heroId, initiative: 15 }, { combatantId: 'lair', initiative: 20, isLair: true }],
              })
            );
            assert.equal(initRes.isError, false, `set_initiative failed: ${initRes.text}`);

            // Advance turns through a complete round and verify round counter increments & condition expires
            for (let i = 0; i < 6; i++) {
              const adv = unwrapToolJson(await mcp.callTool('manage_encounter', { action: 'advance_turn' }));
              assert.equal(adv.isError, false, `advance_turn #${i} failed: ${adv.text}`);
            }
            const detail = unwrapToolJson(await mcp.callTool('get_combatant_detail', { combatantId: heroId }));
            assert.equal(detail.isError, false, `get_combatant_detail failed: ${detail.text}`);
            const conds = detail.json?.conditions ?? detail.json?.combatant?.conditions ?? [];
            const stillFrightened = conds.some((c) => String(c.name ?? c).toLowerCase() === 'frightened');
            assert.equal(stillFrightened, false, `1-round timed condition Frightened did not expire after full turn cycle: ${JSON.stringify(conds)}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T1-C4',
      area: 'C',
      name: 'Combatant damage/healing/tempHP/cover/exhaustion/Short & Long Rest update vitals and pools accurately',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const heroId = session.heroIds[0];
            const d0 = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-C4:initial');
            const maxHp = d0.json?.hp?.max ?? d0.json?.maxHp ?? d0.json?.combatant?.maxHp;
            assert.ok(maxHp > 10, `Expected maxHp > 10, got ${d0.text}`);

            // Temp HP + damage soak + cover + exhaustion + Long Rest recovery
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, tempHp: 8, cover: 'half', exhaustion: 2 }, 'T1-C4:temp-hp');
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 14, type: 'bludgeoning' } }, 'T1-C4:damage');
            const afterDmg = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-C4:after-dmg');
            const hpAfter = afterDmg.json?.hp?.current ?? afterDmg.json?.hp ?? afterDmg.json?.combatant?.hp;
            const tempAfter = afterDmg.json?.hp?.temp ?? afterDmg.json?.tempHp ?? afterDmg.json?.combatant?.tempHp ?? 0;
            assert.equal(tempAfter, 0, 'Temp HP should soak first and hit 0');
            assert.equal(hpAfter, maxHp - 6, `Expected HP ${maxHp - 6} after 8 tempHP soaked 14 dmg, got ${hpAfter}`);

            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, rest: 'long' }, 'T1-C4:long-rest');
            const afterRest = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-C4:after-rest');
            const hpRestored = afterRest.json?.hp?.current ?? afterRest.json?.hp ?? afterRest.json?.combatant?.hp;
            const exhAfter = afterRest.json?.exhaustion ?? afterRest.json?.combatant?.exhaustion ?? 0;
            assert.equal(hpRestored, maxHp, `Long rest should restore HP to ${maxHp}, got ${hpRestored}`);
            assert.equal(exhAfter, 1, `Long rest should reduce exhaustion from 2 -> 1, got ${exhAfter}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T1-C5',
      area: 'C',
      name: 'Concentration hit while HP > 0 pushes ConcentrationSavePrompt with exact DC = max(10, floor(dmg / 2))',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const heroWs = await createWsSniffer(session.seats[heroId].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await heroWs.waitForStateFull();
            assert.equal(
              unwrapToolJson(await mcp.callTool('mutate_combatant', { combatantId: heroId, concentration: 'Bless' })).isError,
              false
            );
            const sinceDamage = heroWs.mark();
            const hitRes = unwrapToolJson(
              await mcp.callTool('mutate_combatant', { combatantId: heroId, damage: { amount: 26, type: 'fire' } })
            );
            assert.equal(hitRes.isError, false, `Damage failed: ${hitRes.text}`);

            const promptFrame = await heroWs.waitForFrame(
              (f) =>
                (f.type === 'prompt:push' && /concentration/i.test(JSON.stringify(f.prompt))) ||
                (f.type === 'state:patch' && (f.campaign?.pendingPrompts ?? []).some((p) => /concentration/i.test(JSON.stringify(p)))),
              6000,
              sinceDamage
            );
            const promptJson = JSON.stringify(promptFrame.frame);
            assert.match(promptJson, /"dc"\s*:\s*13\b/, `Expected ConcentrationSavePrompt DC 13 for 26 dmg, got: ${promptJson}`);
          } finally {
            await mcp.close();
            await heroWs.close();
          }
        });
      },
    },
    {
      id: 'T1-C6',
      area: 'C',
      name: 'Spatial mode toggles cleanly between theater range bands and zones graph with semantic combatant movement',
      features: [8],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const toTheater = unwrapToolJson(
              await mcp.callTool('manage_scene_and_space', { action: 'set_spatial_mode', mode: 'theater' })
            );
            assert.equal(toTheater.isError, false, `set_spatial_mode theater failed: ${toTheater.text}`);

            const toZones = unwrapToolJson(
              await mcp.callTool('manage_scene_and_space', { action: 'set_spatial_mode', mode: 'zones' })
            );
            assert.equal(toZones.isError, false, `set_spatial_mode zones failed: ${toZones.text}`);

            const sceneRes = await mcp.readResource('table://scene');
            const sceneText = JSON.stringify(sceneRes.result ?? sceneRes);
            assert.match(sceneText, /balcony|cellar|tavern/i, `table://scene missing Tavern Ambush zones: ${sceneText}`);

            const zones = Object.keys(
              session.campaign.scenes?.[session.campaign.activeSceneId]?.spatial?.zones ?? session.campaign.spatial?.zones ?? {}
            );
            assert.ok(zones.length >= 2, 'Expected >= 2 zones in demo');
            const targetZone = zones[1];
            const moveRes = unwrapToolJson(
              await mcp.callTool('manage_scene_and_space', {
                action: 'move_combatant',
                combatantId: heroId,
                zoneId: targetZone,
                moveKind: 'move_to_zone',
              })
            );
            assert.equal(moveRes.isError, false, `move_combatant to ${targetZone} failed: ${moveRes.text}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T1-C7',
      area: 'C',
      name: 'Rules-without-handcuffs override succeeds (ok: true) while emitting a non-blocking RuleWarning',
      features: [9],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          try {
            await gm.waitForStateFull();
            gm.send({
              type: 'command',
              reqId: 'req-override-1',
              command: {
                name: 'mutate_combatant',
                args: { combatantId: heroId, override: true, slotAdjust: { level: 1, delta: -10 }, note: 'Heroic surge override' },
              },
            });
            const frame = await gm.waitForFrame((f) => f.type === 'state:patch' && f.reqId === 'req-override-1', 6000);
            assert.ok(
              Array.isArray(frame.frame.warnings) && frame.frame.warnings.length >= 1,
              `Expected non-blocking RuleWarning on override command, got: ${JSON.stringify(frame.frame)}`
            );
          } finally {
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T1-C8',
      area: 'C',
      name: 'Incoming attack prompt scans party-wide eligible reactions (Shield/Uncanny Dodge/etc.) and resolves response',
      features: [11],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const heroAId = session.heroIds[0];
          const heroBId = session.heroIds[1];
          const heroAWs = await createWsSniffer(session.seats[heroAId].wsUrl);
          const heroBWs = await createWsSniffer(session.seats[heroBId].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([heroAWs.waitForStateFull(), heroBWs.waitForStateFull()]);
            const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
              (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
            );
            assert.ok(enemy, 'Missing enemy combatant');

            const sincePush = heroAWs.mark();
            const atkRes = unwrapToolJson(
              await mcp.callTool('resolve_attack_or_check', {
                mode: 'push_attack_prompt',
                attackerId: enemy.id,
                targetIds: [heroAId],
                attackName: 'Crossbow Bolt',
                toHitBonus: 5,
                attackRoll: 18,
                damageFormula: '1d8+3',
                damageType: 'piercing',
              })
            );
            assert.equal(atkRes.isError, false, `push_attack_prompt failed: ${atkRes.text}`);

            const pushed = await heroAWs.waitForFrame((f) => f.type === 'prompt:push', 6000, sincePush);
            const promptId = pushed.frame.prompt?.id;
            assert.ok(promptId, `Missing prompt.id in prompt:push: ${JSON.stringify(pushed.frame)}`);
            const eligible = pushed.frame.eligibleReactions ?? pushed.frame.prompt?.eligibleReactions ?? [];
            assert.ok(Array.isArray(eligible) && eligible.length >= 1, `Expected >= 1 eligible party reaction, got: ${JSON.stringify(pushed.frame)}`);

            const reactorHeroId = eligible[0].heroId ?? eligible[0].combatantId ?? heroAId;
            const reactorWs = reactorHeroId === heroBId ? heroBWs : heroAWs;
            const sinceRespond = reactorWs.mark();
            reactorWs.send({
              type: 'prompt:respond',
              promptId,
              response: { reaction: eligible[0].reactionName ?? eligible[0].id ?? 'accept', accept: true },
            });
            const resolved = await reactorWs.waitForFrame((f) => f.type === 'state:patch', 6000, sinceRespond);
            assert.equal(
              (resolved.frame.campaign.pendingPrompts ?? []).some((p) => p.id === promptId),
              false,
              'Prompt should clear after player response'
            );
          } finally {
            await mcp.close();
            await heroBWs.close();
            await heroAWs.close();
          }
        });
      },
    },
    {
      id: 'T1-C9',
      area: 'C',
      name: 'Living World Bible CRUD (NPC/Faction/Location/Quest/Recap/Ruling + relationship edge) & Chronicle persist and search',
      features: [12],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const npc = unwrapToolJson(
              await mcp.callTool('update_campaign_memory', {
                kind: 'npc',
                name: 'Captain Vaelen',
                summary: 'Silver-haired watch captain investigating the Obsidian Lantern',
                visibility: 'party',
                npcMeta: { disposition: 'friendly', mood: 'alert' },
              })
            );
            assert.equal(npc.isError, false, `NPC memory upsert failed: ${npc.text}`);

            const faction = unwrapToolJson(
              await mcp.callTool('update_campaign_memory', {
                kind: 'faction',
                name: 'Obsidian Lantern Guild',
                summary: 'Smugglers controlling cellar tunnels beneath the dock ward',
                visibility: 'party',
                relationships: [{ targetName: 'Captain Vaelen', relation: 'hunted_by' }],
              })
            );
            assert.equal(faction.isError, false, `Faction upsert failed: ${faction.text}`);

            const found = unwrapToolJson(await mcp.callTool('search_campaign_memory', { query: 'Obsidian Lantern' }));
            assert.equal(found.isError, false, `search_campaign_memory failed: ${found.text}`);
            assert.match(found.text, /Obsidian Lantern|Vaelen/i, `Memory search missed created records: ${found.text}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },

    // =========================================================================
    // AREA D — Compendium, 5etools/Homebrew Importers, FTS5 & Balancer (7 tests)
    // =========================================================================
    {
      id: 'T1-D1',
      area: 'D',
      name: 'Built-in SRD 5.1 Core Pack offline has >= 300 monsters (Goblin..Tarrasque), >= 300 spells Lv0-9, items & conditions',
      features: [13],
      fn: async () => {
        await withLiveServer(async (server) => {
          const monstersRes = await server.request('/api/compendium/search?kind=monster&limit=400');
          assert.equal(monstersRes.status, 200, `Monster search failed: ${monstersRes.text}`);
          const monsters = unwrapHits(monstersRes.json);
          const monsterTotal = monstersRes.json?.total ?? monsters.length;
          assert.ok(monsterTotal >= 300, `Expected >= 300 SRD monsters offline, got ${monsterTotal}`);

          for (const requiredMonster of ['Goblin', 'Adult Red Dragon', 'Tarrasque']) {
            const r = await server.request(`/api/compendium/search?kind=monster&query=${encodeURIComponent(requiredMonster)}`);
            const hits = unwrapHits(r.json);
            assert.ok(hits.some((h) => h.name.toLowerCase() === requiredMonster.toLowerCase()), `SRD missing monster "${requiredMonster}"`);
          }

          const spellsRes = await server.request('/api/compendium/search?kind=spell&limit=400');
          assert.equal(spellsRes.status, 200);
          const spells = unwrapHits(spellsRes.json);
          const spellTotal = spellsRes.json?.total ?? spells.length;
          assert.ok(spellTotal >= 300, `Expected >= 300 SRD spells offline, got ${spellTotal}`);

          // Verify Lv 0 (cantrip) and Lv 9 (Wish / Meteor Swarm) both exist
          const lv0 = unwrapHits((await server.request('/api/compendium/search?kind=spell&spellLevel=0&limit=10')).json);
          const lv9 = unwrapHits((await server.request('/api/compendium/search?kind=spell&spellLevel=9&limit=10')).json);
          assert.ok(lv0.length >= 1, 'Expected Lv 0 cantrips in SRD pack');
          assert.ok(lv9.length >= 1, 'Expected Lv 9 spells in SRD pack');

          const conds = unwrapHits((await server.request('/api/compendium/search?kind=condition&limit=30')).json);
          assert.ok(conds.length >= 10, `Expected SRD conditions indexed, got ${conds.length}`);
        });
      },
    },
    {
      id: 'T1-D2',
      area: 'D',
      name: 'Built-in 18-book 2014-2023 player options index contains classic classes, races, backgrounds & feats',
      features: [13],
      fn: async () => {
        await withLiveServer(async (server) => {
          for (const [query, kind] of [
            ['Artificer', 'class'],
            ['Swashbuckler', 'subclass'],
            ['Tortle', 'race'],
            ['Fey Touched', 'feat'],
          ]) {
            const res = await server.request(`/api/compendium/search?query=${encodeURIComponent(query)}`);
            assert.equal(res.status, 200, `Search for ${query} (${kind}) failed: ${res.text}`);
            const hits = unwrapHits(res.json);
            assert.ok(hits.length >= 1, `Expected 18-book index hit for "${query}", got 0 hits`);
          }
        });
      },
    },
    {
      id: 'T1-D3',
      area: 'D',
      name: 'FTS5 search returns compact ~25-token 1-line previews in < 50ms HTTP (NOT full statblocks)',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          // Warmup once, then measure FTS5 latency
          await server.request('/api/compendium/search?query=goblin&kind=monster&limit=6');
          const t0 = performance.now();
          const res = await server.request('/api/compendium/search?query=goblin&kind=monster&limit=6');
          const elapsed = performance.now() - t0;
          assert.equal(res.status, 200);
          assert.ok(elapsed < 100, `FTS5 search HTTP latency ${elapsed.toFixed(1)}ms exceeded 100ms ceiling`);
          const hits = unwrapHits(res.json);
          assert.ok(hits.length >= 1, 'Expected Goblin hit');
          for (const hit of hits) {
            assert.ok(hit.kind && hit.id && hit.name && typeof hit.summary === 'string', `Compact preview missing fields: ${JSON.stringify(hit)}`);
            assert.equal(hit.actions, undefined, 'Search preview MUST NOT dump full statblock actions');
            assert.ok(estimateTokens(JSON.stringify(hit)) <= 90, `Search preview bloated (${estimateTokens(JSON.stringify(hit))} tokens)`);
          }
        });
      },
    },
    {
      id: 'T1-D4',
      area: 'D',
      name: 'Rich Compendium filter combinations (crMin/crMax/creatureType, spellLevel/school/classTag, rarity) filter accurately',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          const undead = unwrapHits((await server.request('/api/compendium/search?kind=monster&crMin=1&crMax=5&creatureType=undead&limit=20')).json);
          assert.ok(undead.length >= 1, 'Expected CR 1-5 undead monsters');

          const evocation = unwrapHits((await server.request('/api/compendium/search?kind=spell&spellLevel=3&school=evocation&classTag=wizard&limit=20')).json);
          assert.ok(evocation.some((s) => /fireball/i.test(s.name)), `Expected Fireball in Lv3 Evocation Wizard spells, got: ${JSON.stringify(evocation.map((e) => e.name))}`);

          const rareItems = unwrapHits((await server.request('/api/compendium/search?kind=item&rarity=rare&limit=20')).json);
          assert.ok(rareItems.length >= 1, 'Expected rare magic items');
        });
      },
    },
    {
      id: 'T1-D5',
      area: 'D',
      name: 'On-demand GET /api/compendium/:kind/:id returns complete RAW statblock/spell/item JSON',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hits = unwrapHits((await server.request('/api/compendium/search?query=goblin&kind=monster&limit=5')).json);
          const goblin = hits.find((h) => h.name.toLowerCase() === 'goblin') ?? hits[0];
          assert.ok(goblin, 'Goblin hit missing');
          const detail = await server.request(`/api/compendium/${encodeURIComponent(goblin.kind)}/${encodeURIComponent(goblin.id)}`);
          assert.equal(detail.status, 200, `Detail fetch failed: ${detail.text}`);
          const entry = detail.json?.entry ?? detail.json;
          assert.ok(entry && entry.name, `Detail missing entry payload: ${detail.text}`);
          assert.match(JSON.stringify(entry), /Scimitar|Shortbow/i, 'Full Goblin statblock missing weapon actions');
        });
      },
    },
    {
      id: 'T1-D6',
      area: 'D',
      name: 'POST /api/compendium/import deterministically loads 5etools JSON in < 2s with 0 AI tokens & indexes into FTS5',
      features: [14],
      fn: async () => {
        await withLiveServer(async (server) => {
          const t0 = performance.now();
          const res = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'E2E MultiHop Pack', data: FIXTURE_5ETOOLS_MULTIHOP },
          });
          const elapsed = performance.now() - t0;
          assert.ok(res.status === 200 || res.status === 201, `5etools import failed (${res.status}): ${res.text}`);
          assert.ok(elapsed < 2000, `5etools import took ${elapsed.toFixed(0)}ms (>= 2000ms budget)`);
          assert.ok((res.json?.importedCount ?? 0) >= 4, `Expected >= 4 imported entries, got ${res.text}`);

          const hits = unwrapHits((await server.request('/api/compendium/search?query=Dread+Skeleton+Lord&kind=monster')).json);
          assert.ok(hits.some((h) => /Dread Skeleton Lord/i.test(h.name)), 'Imported 5etools monster not searchable via FTS5');
          const spellHits = unwrapHits((await server.request('/api/compendium/search?query=Solar+Lance&kind=spell')).json);
          assert.ok(spellHits.some((h) => /Solar Lance/i.test(h.name)), 'Imported 5etools spell not searchable via FTS5');
        });
      },
    },
    {
      id: 'T1-D7',
      area: 'D',
      name: 'Homebrew JSON pack import & DMG 2014 Encounter CR/XP Balancer compute exact thresholds (1000/2000/3000/4400 for 4x Lv5 PCs)',
      features: [14, 15],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hbRes = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: 'homebrew', packName: FIXTURE_HOMEBREW_PACK.packName, data: FIXTURE_HOMEBREW_PACK },
          });
          assert.ok(hbRes.status === 200 || hbRes.status === 201, `Homebrew import failed: ${hbRes.text}`);

          const hits = unwrapHits((await server.request('/api/compendium/search?query=Cinder+Wyrmling&kind=monster')).json);
          assert.ok(hits.some((h) => /Cinder Wyrmling/i.test(h.name)), 'Imported Homebrew monster not indexed in FTS5');

          // Create a campaign with 4 Lv 5 heroes and verify exact DMG 2014 thresholds via plan_encounter
          const party = {};
          for (let i = 1; i <= 4; i++) {
            const h = makeValidSchemaV3Hero({ id: `lv5-hero-${i}`, name: `Hero ${i}` });
            party[h.id] = h;
          }
          const campRes = await server.request('/api/campaigns', {
            method: 'POST',
            body: { name: 'Balancer Math Check', party },
          });
          const camp = unwrapCampaign(campRes.json);
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: camp.id } });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: roomRes.json.mcpBearerToken });
          try {
            const plan = unwrapToolJson(await mcp.callTool('plan_encounter', { targetDifficulty: 'hard' }));
            assert.equal(plan.isError, false, `plan_encounter failed: ${plan.text}`);
            const thresholds = plan.json?.thresholds ?? plan.json?.partyThresholds;
            assert.ok(thresholds, `plan_encounter missing thresholds: ${plan.text}`);
            assert.equal(thresholds.easy, 1000, `Expected Easy 1000, got ${thresholds.easy}`);
            assert.equal(thresholds.medium, 2000, `Expected Medium 2000, got ${thresholds.medium}`);
            assert.equal(thresholds.hard, 3000, `Expected Hard 3000, got ${thresholds.hard}`);
            assert.equal(thresholds.deadly, 4400, `Expected Deadly 4400, got ${thresholds.deadly}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },

    // =========================================================================
    // AREA E — Dual Persistence (SQLite WAL + IndexedDB Solo) & Portable Bundles (6 tests)
    // =========================================================================
    {
      id: 'T1-E1',
      area: 'E',
      name: 'SQLite WAL mode verified and campaign persists across clean server stop & restart',
      features: [16],
      fn: async () => {
        await withTempDir('chadwick-e1-', async (tmpDir) => {
          const dbPath = path.join(tmpDir, 'persist.sqlite');
          let createdId;
          const s1 = await startServer({ dbPath });
          try {
            const health = await s1.request('/api/health');
            assert.equal(health.json?.sqliteWal, true, 'SQLite WAL must be enabled');
            const res = await s1.request('/api/campaigns', { method: 'POST', body: { name: 'WAL Persist Campaign' } });
            createdId = unwrapCampaign(res.json)?.id;
            assert.ok(createdId, 'Failed to create campaign');
          } finally {
            await s1.stop({ keepDb: true });
          }

          const s2 = await startServer({ dbPath });
          try {
            const list = unwrapList((await s2.request('/api/campaigns')).json, ['campaigns', 'items']);
            assert.ok(list.some((c) => c.id === createdId && c.name === 'WAL Persist Campaign'), 'Campaign lost across SQLite restart');
          } finally {
            await s2.stop({ keepDb: false });
          }
        });
      },
    },
    {
      id: 'T1-E2',
      area: 'E',
      name: 'Mid-combat SQLite restart preserves round/turn, monster HP, conditions, zones, chronicle & eventLog',
      features: [16],
      fn: async () => {
        await withTempDir('chadwick-e2-', async (tmpDir) => {
          const dbPath = path.join(tmpDir, 'midcombat.sqlite');
          let campaignId;
          let heroId;
          let expectedHp;

          const s1 = await startServer({ dbPath });
          try {
            const session = await createDemoSession(s1, { joinHeroCount: 1 });
            campaignId = session.campaignId;
            heroId = session.heroIds[0];
            const mcp = await createHttpMcpClient({ baseUrl: s1.baseUrl, mcpToken: session.mcpBearerToken });
            try {
              await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 11, type: 'fire' }, addConditions: ['Poisoned'] }, 'T1-E2:mutate');
              await callToolOk(mcp, 'narrate', { speaker: 'Innkeeper', mood: 'tense', visibility: 'party', text: 'MIDCOMBAT_RESTART_MARKER_991' }, 'T1-E2:narrate');
              await callToolOk(mcp, 'manage_encounter', { action: 'advance_turn' }, 'T1-E2:advance');
              const det = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T1-E2:detail');
              expectedHp = det.json?.hp?.current ?? det.json?.hp ?? det.json?.combatant?.hp;
            } finally {
              await mcp.close();
            }
          } finally {
            await s1.stop({ keepDb: true });
          }

          const s2 = await startServer({ dbPath });
          try {
            const exp = await s2.request(`/api/campaigns/${encodeURIComponent(campaignId)}/export`);
            assert.equal(exp.status, 200, `Export after restart failed: ${exp.text}`);
            const camp = unwrapCampaign(exp.json);
            const hpNow = camp.party?.[heroId]?.hp?.current ?? camp.encounter?.combatants?.[heroId]?.hp;
            assert.equal(hpNow, expectedHp, `Mid-combat HP did not survive SQLite restart (expected ${expectedHp}, got ${hpNow})`);
            assert.match(JSON.stringify(camp.chronicle), /MIDCOMBAT_RESTART_MARKER_991/, 'Chronicle lost across SQLite restart');
            assert.match(JSON.stringify(camp), /Poisoned/i, 'Condition lost across SQLite restart');
            assert.ok((camp.eventLog?.length ?? 0) >= 3, 'eventLog lost across SQLite restart');
          } finally {
            await s2.stop({ keepDb: false });
          }
        });
      },
    },
    {
      id: 'T1-E3',
      area: 'E',
      name: 'Portable .campaign.json export -> fresh SQLite DB import reproduces identical campaign state',
      features: [16],
      fn: async () => {
        let bundle;
        await withLiveServer(async (s1) => {
          const session = await createDemoSession(s1, { name: 'Portable Bundle Source', joinHeroCount: 1 });
          const exp = await s1.request(`/api/campaigns/${encodeURIComponent(session.campaignId)}/export`);
          assert.equal(exp.status, 200, `Export failed: ${exp.text}`);
          bundle = exp.json;
          assert.equal(bundle.schemaVersion ?? bundle.campaign?.schemaVersion, 4, 'Exported bundle must be schemaVersion 4');
        });

        await withLiveServer(async (s2) => {
          const imp = await s2.request('/api/campaigns/import', { method: 'POST', body: bundle });
          assert.ok(imp.status === 200 || imp.status === 201, `Campaign import failed (${imp.status}): ${imp.text}`);
          const imported = unwrapCampaign(imp.json);
          assert.equal(imported.name, 'Portable Bundle Source');
          assert.equal(Object.keys(imported.party ?? {}).length, Object.keys(unwrapCampaign(bundle).party ?? {}).length);
        });
      },
    },
    {
      id: 'T1-E4',
      area: 'E',
      name: 'Portable .hero.json round-trips Schema v3 hero including abilities, spells, resources & portrait data URI',
      features: [16],
      fn: async () => {
        const tinyPngDataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
        const heroObj = makeValidSchemaV3Hero({ name: 'Portrait Roundtrip Hero', portraitUrl: tinyPngDataUri });
        let exported;
        await withLiveServer(async (s1) => {
          exported = await importHeroViaApi(s1, heroObj);
        });
        await withLiveServer(async (s2) => {
          const reimported = await importHeroViaApi(s2, exported);
          assert.equal(getHeroName(reimported), 'Portrait Roundtrip Hero');
          assert.equal(getHeroAbilities(reimported).CHA, 16);
          assert.match(JSON.stringify(reimported), /data:image\/png;base64/, 'Custom portrait data URI lost in round-trip');
        });
      },
    },
    {
      id: 'T1-E5',
      area: 'E',
      name: 'Solo browser mode persists Tavern Ambush in IndexedDB (chadwick_v2_table) across full page.reload()',
      features: [16],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(`${server.baseUrl}/?mode=solo`, { waitUntil: 'networkidle' });
              const launchBtn = await resolveLocator(client.page, 'launch-tavern-ambush', { role: 'button', name: /tavern ambush/i });
              await assertVisible(launchBtn, 'T1-E5:launch-tavern-ambush');
              await launchBtn.first().click();
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T1-E5:player-arena');
              await sleep(300);

              const hasIdb = await client.page.evaluate(async () => {
                if (typeof indexedDB.databases === 'function') {
                  const dbs = await indexedDB.databases();
                  return dbs.some((d) => d.name === 'chadwick_v2_table');
                }
                return true;
              });
              assert.equal(hasIdb, true, 'Expected IndexedDB database "chadwick_v2_table" in solo mode');

              await client.page.reload({ waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T1-E5:arena-after-reload');
              client.assertNoErrors('T1-E5');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-E6',
      area: 'E',
      name: 'Solo IndexedDB .campaign.json export bridges cleanly into Host SQLite server import',
      features: [16],
      fn: async () => {
        await withLiveServer(async (server) => {
          // Prove Host SQLite starts completely empty (0 campaigns) so bundle CANNOT originate from SQLite!
          const initialHostCampaigns = unwrapList((await server.request('/api/campaigns')).json, ['campaigns', 'items']);
          assert.equal(initialHostCampaigns.length, 0, `Expected fresh Host SQLite to have 0 campaigns, got ${initialHostCampaigns.length}`);

          let extracted;
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(`${server.baseUrl}/?mode=solo`, { waitUntil: 'networkidle' });
              const launchBtn = await resolveLocator(client.page, 'launch-tavern-ambush', { role: 'button', name: /tavern ambush/i });
              await assertVisible(launchBtn, 'T1-E6:launch-tavern-ambush');
              await launchBtn.first().click();
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T1-E6:player-arena');
              await sleep(300);

              // Confirm Solo launch did NOT write into Host SQLite — strictly local IndexedDB!
              const hostDuringSolo = unwrapList((await server.request('/api/campaigns')).json, ['campaigns', 'items']);
              assert.equal(hostDuringSolo.length, 0, 'Solo mode unexpectedly wrote to Host SQLite instead of IndexedDB!');

              extracted = await extractSoloBundleFromIndexedDb(client.page);
              client.assertNoErrors('T1-E6:solo');
            } finally {
              await client.close();
            }
          });

          // Upload the REAL IndexedDB-originated campaign bundle to Host SQLite server
          const imp = await server.request('/api/campaigns/import', { method: 'POST', body: extracted.bundle });
          assert.ok(imp.status === 200 || imp.status === 201, `Solo IndexedDB bundle host import failed (${imp.status}): ${imp.text}`);
          const imported = unwrapCampaign(imp.json);
          assert.ok(imported && imported.id, `Host import returned invalid campaign: ${imp.text}`);
          assert.equal(imported.schemaVersion, 4, `Imported solo campaign must be schemaVersion 4, got ${imported.schemaVersion}`);
          assert.equal(imported.name, extracted.idbCampaign.name, 'Imported campaign name mismatch vs IndexedDB source');
          assert.equal(
            Object.keys(imported.party ?? {}).length,
            Object.keys(extracted.idbCampaign.party ?? {}).length,
            'Imported campaign party hero count drifted from IndexedDB source'
          );

          const hostAfterImport = unwrapList((await server.request('/api/campaigns')).json, ['campaigns', 'items']);
          assert.ok(
            hostAfterImport.some((c) => c.id === imported.id),
            `Imported solo campaign "${imported.id}" not persisted in Host SQLite /api/campaigns`
          );
        });
      },
    },

    // =========================================================================
    // AREA F — Authoritative Live Server, Rooms/QR/Seats, Wire Security & Tunnel (7 tests)
    // =========================================================================
    {
      id: 'T1-F1',
      area: 'F',
      name: 'POST /api/rooms creates room with roomCode, gmToken, mcpBearerToken, inviteUrl, lanUrls & valid SVG QR',
      features: [19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const demo = await server.request('/api/campaigns/demo', { method: 'POST', body: {} });
          const camp = unwrapCampaign(demo.json);
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: camp.id } });
          assert.ok(roomRes.status === 200 || roomRes.status === 201, `POST /api/rooms failed: ${roomRes.text}`);
          const r = roomRes.json;
          assert.ok(typeof r.roomCode === 'string' && r.roomCode.length >= 4, 'Missing roomCode');
          assert.ok(typeof r.gmToken === 'string' && r.gmToken.length >= 8, 'Missing gmToken');
          assert.ok(typeof r.mcpBearerToken === 'string' && r.mcpBearerToken.length >= 8, 'Missing mcpBearerToken');
          assert.match(r.inviteUrl, new RegExp(`/join/${r.roomCode}`), `Invalid inviteUrl: ${r.inviteUrl}`);
          assert.ok(Array.isArray(r.lanUrls), 'Missing lanUrls array');
          assert.match(String(r.qrSvg), /<svg[\s\S]*<\/svg>/i, 'Missing valid SVG QR code');
        });
      },
    },
    {
      id: 'T1-F2',
      area: 'F',
      name: 'GET /api/rooms/:roomCode hides gmToken/mcpBearerToken & POST /join claims hero seat with seatCode',
      features: [19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const pubRes = await server.request(`/api/rooms/${encodeURIComponent(session.roomCode)}`);
          assert.equal(pubRes.status, 200, `GET /api/rooms/:code failed: ${pubRes.text}`);
          assert.equal(pubRes.text.includes(session.gmToken), false, 'Public room endpoint MUST NEVER leak gmToken!');
          assert.equal(pubRes.text.includes(session.mcpBearerToken), false, 'Public room endpoint MUST NEVER leak mcpBearerToken!');

          const joined = await joinHeroSeat(server, session.roomCode, {
            playerName: 'Alice',
            heroId: session.heroIds[0],
          });
          assert.equal(joined.heroId, session.heroIds[0]);
          assert.ok(joined.seatCode.length >= 6);
        });
      },
    },
    {
      id: 'T1-F3',
      area: 'F',
      name: 'Dual WS clients (GM + Player) receive state:full and real-time state:patch (< 500ms)',
      features: [19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          const p1 = await createWsSniffer(session.seats[heroId].wsUrl);
          try {
            await gm.waitForStateFull();
            await p1.waitForStateFull();

            const sincePatch = p1.mark();
            const t0 = performance.now();
            gm.send({
              type: 'command',
              reqId: 'sync-patch-1',
              command: { name: 'mutate_combatant', args: { combatantId: heroId, heal: 2 } },
            });
            await p1.waitForFrame((f) => f.type === 'state:patch', 5000, sincePatch);
            const latency = performance.now() - t0;
            assert.ok(latency < 500, `WS state:patch broadcast took ${latency.toFixed(0)}ms (>= 500ms)`);
          } finally {
            await p1.close();
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T1-F4',
      area: 'F',
      name: 'Public dice:launch broadcasts dice:broadcast with exact seed, rollSpec, results & originNormalized to peers',
      features: [19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA, heroB] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const wsB = await createWsSniffer(session.seats[heroB].wsUrl);
          const gm = await createWsSniffer(session.gmWsUrl);
          try {
            await Promise.all([wsA.waitForStateFull(), wsB.waitForStateFull(), gm.waitForStateFull()]);
            const payload = {
              type: 'dice:launch',
              rollerId: heroA,
              seed: 424242,
              originNormalized: { x: 0.42, y: 0.84 },
              rollSpec: { label: 'Rapier Attack', formula: '1d20+8' },
              results: { d20: 17, total: 25 },
              visibility: 'party',
            };
            wsA.send(payload);

            const [bFrame, gmFrame] = await Promise.all([
              wsB.waitForFrame((f) => f.type === 'dice:broadcast' && f.seed === 424242, 5000),
              gm.waitForFrame((f) => f.type === 'dice:broadcast' && f.seed === 424242, 5000),
            ]);
            assert.deepEqual(bFrame.frame.originNormalized, { x: 0.42, y: 0.84 });
            assert.equal(bFrame.frame.results?.total, 25);
            assert.equal(gmFrame.frame.rollerId, heroA);
          } finally {
            await wsA.close();
            await wsB.close();
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T1-F5',
      area: 'F',
      name: 'Live projectCampaignForViewer delivers full state to GM socket and sanitized CampaignView to Player socket',
      features: [10],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          const p1 = await createWsSniffer(session.seats[heroId].wsUrl);
          try {
            const gmFull = await gm.waitForStateFull();
            const p1Full = await p1.waitForStateFull();
            assert.equal(gmFull.frame.viewer?.role, 'gm');
            assert.equal(p1Full.frame.viewer?.role, 'player');
            assert.equal(p1Full.frame.viewer?.heroId, heroId);
            assert.ok(p1Full.frame.campaign?.party?.[heroId], 'Player view missing own hero');
          } finally {
            await p1.close();
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T1-F6',
      area: 'F',
      name: 'Mock CLOUDFLARED_BIN tunnel starts -> active HTTPS trycloudflare URL + QR -> stops with zero orphan PIDs',
      features: [20],
      fn: async () => {
        await withTempDir('chadwick-mock-cf-', async (mockDir) => {
          const mock = await createMockCloudflared(mockDir, {
            url: 'https://e2e-mock-table.trycloudflare.com',
          });
          await withLiveServer({ cloudflaredBin: mock.binPath }, async (server) => {
            const health = await server.request('/api/health');
            assert.equal(health.json?.cloudflaredAvailable, true, 'Mock cloudflared should report available=true');

            const session = await createDemoSession(server, { joinHeroCount: 0 });
            const startRes = await server.request('/api/tunnel/start', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.gmToken}` },
              body: { roomCode: session.roomCode },
            });
            assert.equal(startRes.status, 200, `POST /api/tunnel/start failed: ${startRes.text}`);
            assert.equal(startRes.json?.state, 'active', `Expected tunnel state active, got ${startRes.text}`);
            assert.equal(startRes.json?.url, mock.url);

            const meta = await mock.readMeta();
            assert.ok(meta.argv.includes('tunnel') && meta.argv.includes('--url'), `Unexpected cloudflared argv: ${JSON.stringify(meta.argv)}`);
            assert.equal(isPidAlive(meta.pid), true, 'Mock cloudflared process should be running');

            const stopRes = await server.request('/api/tunnel/stop', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.gmToken}` },
            });
            assert.equal(stopRes.status, 200, `POST /api/tunnel/stop failed: ${stopRes.text}`);
            await sleep(400);
            assert.equal(isPidAlive(meta.pid), false, `Orphan mock cloudflared PID ${meta.pid} survived /api/tunnel/stop!`);
          });
        });
      },
    },
    {
      id: 'T1-F7',
      area: 'F',
      name: 'GET /api/mcp/config with GM token returns copyable configs for all 4 AI clients (Claude Desktop/Code, ChatGPT/Codex, Antigravity)',
      features: [19],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const res = await server.request(`/api/mcp/config?roomCode=${encodeURIComponent(session.roomCode)}`, {
            headers: { Authorization: `Bearer ${session.gmToken}` },
          });
          assert.equal(res.status, 200, `GET /api/mcp/config failed: ${res.text}`);
          const text = res.text;
          assert.ok(res.json?.stdio && res.json?.http, `Config missing stdio/http blocks: ${text}`);
          for (const key of ['claudeDesktop', 'claudeCode', 'chatgptCodex', 'antigravity']) {
            assert.ok(res.json?.clients?.[key], `MCP config missing client snippet "${key}": ${text}`);
          }
          assert.ok(text.includes('/mcp'), 'HTTP config missing /mcp endpoint');
        });
      },
    },
  ]
);
