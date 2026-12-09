#!/usr/bin/env node
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertVisible,
  captureScreenshot,
  gate1UnclippedPosterCards,
  gate2SingleCommandMast,
  gate3ChromeBudgetAndPhysicalTokens,
  gate4FullBleedLivingStage,
  gate5ZeroOverflowClipping,
  gate6OversizedDiceAndModifiers,
  gate7StandeeVfxAndMissSafety,
  gate8MoodShiftsAngleAndThemes,
  gate9Ck3NestedTooltips,
  gate10HadesCinemaAndReactionSurge,
  gate11DossiersAndDmParity,
  gate12MobileAndScreenshots,
  resolveLocator,
} from './aaa-gates.mjs';
import {
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  createStdioMcpClient,
  createWsSniffer,
  ensureDir,
  launchWebGlBrowser,
  SCREENSHOT_DIR,
  sleep,
  startServer,
  unwrapToolJson,
} from './harness.mjs';

const VS_SUBDIR = 'vertical_slice';

async function switchTheme(page, theme) {
  const option = page.getByTestId(`theme-option-${theme}`);
  if ((await option.count()) === 0 || !(await option.first().isVisible())) {
    const switcher = await resolveLocator(page, 'theme-switcher', { role: 'group', name: /theme/i });
    if ((await switcher.count()) > 0 && (await switcher.first().isVisible())) {
      await switcher.first().click().catch(() => {});
      await sleep(80);
    }
  }
  await assertVisible(option, `vertical-slice:theme-${theme}`);
  await option.first().click();
  await sleep(120);
  const active = await page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(active, theme, `Theme failed to switch to "${theme}", got "${active}"`);
}

async function runVerticalSliceAudit() {
  const screenshots = [];
  const gateResults = [];
  let server = null;
  let browser = null;
  let httpMcp = null;
  let stdioMcp = null;
  let heroASniffer = null;
  let heroBSniffer = null;
  let gmSniffer = null;
  let dmClient = null;
  let playerClient = null;
  let mobileClient = null;

  const secretRollCanary = 'VS_CANARY_SECRET_ROLL_4A9E2B';
  const whisperCanary = 'VS_CANARY_HEROB_WHISPER_7C3F1D';

  const recordShot = async (page, filename) => {
    const p = await captureScreenshot(page, VS_SUBDIR, filename);
    screenshots.push(p);
    return p;
  };

  try {
    await ensureDir(path.join(SCREENSHOT_DIR, VS_SUBDIR));
    server = await startServer();

    const health = await server.request('/api/health');
    assert.equal(health.status, 200, `Health check failed: ${health.text}`);
    assert.equal(health.json?.ok, true, `Health ok !== true: ${health.text}`);
    assert.equal(health.json?.sqliteWal, true, `Expected sqliteWal: true: ${health.text}`);

    const session = await createDemoSession(server, {
      name: 'Tavern Ambush Vertical Slice Audit',
      joinHeroCount: 2,
    });
    assert.ok(session.heroIds.length >= 2, 'Tavern Ambush demo requires >= 2 party heroes');
    const [heroAId, heroBId] = session.heroIds;

    // Connect raw WS sniffers BEFORE any secrets or narration fire
    gmSniffer = await createWsSniffer(session.gmWsUrl);
    await gmSniffer.waitForStateFull();
    heroASniffer = await createWsSniffer(session.seats[heroAId].wsUrl);
    await heroASniffer.waitForStateFull();
    heroBSniffer = await createWsSniffer(session.seats[heroBId].wsUrl);
    await heroBSniffer.waitForStateFull();

    // Connect real MCP clients (Streamable HTTP /mcp + stdio live sync)
    httpMcp = await createHttpMcpClient({
      baseUrl: server.baseUrl,
      mcpToken: session.mcpBearerToken,
    });
    const toolsList = await httpMcp.listTools();
    assert.equal(toolsList.tools.length, 17, `Expected 17 MCP tools over HTTP, got ${toolsList.tools.length}`);

    stdioMcp = await createStdioMcpClient({
      serverUrl: server.baseUrl,
      mcpToken: session.mcpBearerToken,
      dbPath: server.dbPath,
    });
    const stdioTools = await stdioMcp.listTools();
    assert.equal(stdioTools.tools.length, 17, `Expected 17 MCP tools over stdio, got ${stdioTools.tools.length}`);

    // Launch Headless Chrome 158 WebGL2 SwiftShader
    browser = await launchWebGlBrowser();

    // 1. AAA Title Screen Lobby across all 4 themes
    playerClient = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
    await playerClient.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
    await assertVisible(await resolveLocator(playerClient.page, 'lobby-screen', { role: 'main' }), 'VS:lobby-screen');
    for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
      await switchTheme(playerClient.page, theme);
      await recordShot(playerClient.page, `lobby_${theme}.png`);
    }
    await switchTheme(playerClient.page, 'dark');

    // Verify 1-Click Tavern Ambush launch button is present and launch into Living-Stage Arena
    const launchBtn = await resolveLocator(playerClient.page, 'launch-tavern-ambush', {
      role: 'button',
      name: /tavern ambush/i,
    });
    await assertVisible(launchBtn, 'VS:launch-tavern-ambush');

    // Join live synced Player A room view AND synced DM Commander's War Table
    const playerRoomUrl = `${server.baseUrl}/play/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(
      session.seats[heroAId].seatCode
    )}&heroId=${encodeURIComponent(heroAId)}`;
    const dmRoomUrl = `${server.baseUrl}/dm/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(
      session.gmToken
    )}`;

    await playerClient.page.goto(playerRoomUrl, { waitUntil: 'networkidle' });
    await assertVisible(await resolveLocator(playerClient.page, 'player-arena', { role: 'main' }), 'VS:player-arena');

    dmClient = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
    await dmClient.page.goto(dmRoomUrl, { waitUntil: 'networkidle' });
    await assertVisible(await resolveLocator(dmClient.page, 'dm-war-table', { role: 'main' }), 'VS:dm-war-table');

    // 2. Capture Player Arena & DM War Table across all 4 themes @ 1440x900
    for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
      await switchTheme(playerClient.page, theme);
      gateResults.push(await gate1UnclippedPosterCards(playerClient.page, { checkHoverLift: theme === 'dark' }));
      gateResults.push(await gate5ZeroOverflowClipping(playerClient.page));
      await recordShot(playerClient.page, `arena_${theme}_1440.png`);

      await switchTheme(dmClient.page, theme);
      gateResults.push(await gate2SingleCommandMast(dmClient.page, { surface: 'dm' }));
      gateResults.push(await gate11DossiersAndDmParity(dmClient.page, { mode: 'dm-war-table' }));
      await recordShot(dmClient.page, `dm_${theme}_1440.png`);
    }
    await switchTheme(playerClient.page, 'dark');
    await switchTheme(dmClient.page, 'dark');

    // Laptop 1280x720 stress check on Player Arena
    await playerClient.page.setViewportSize({ width: 1280, height: 720 });
    await sleep(150);
    gateResults.push(await gate1UnclippedPosterCards(playerClient.page));
    gateResults.push(await gate2SingleCommandMast(playerClient.page, { surface: 'arena' }));
    gateResults.push(await gate3ChromeBudgetAndPhysicalTokens(playerClient.page));
    gateResults.push(await gate4FullBleedLivingStage(playerClient.page));
    gateResults.push(await gate5ZeroOverflowClipping(playerClient.page));
    await recordShot(playerClient.page, 'arena_dark_1280x720.png');
    await playerClient.page.setViewportSize({ width: 1440, height: 900 });
    await sleep(150);

    // 3. Real MCP AI-GM NPC Dialogue Scene + Secret Roll + Private Whisper
    const sceneRes = unwrapToolJson(
      await httpMcp.callTool('manage_scene_and_space', {
        action: 'set_scene',
        title: 'The Soot-Stained Hearth — Ambush!',
        subtitle: 'Crossbow bolts splinter the oak beam above the bar',
        mood: 'tense',
      })
    );
    assert.equal(sceneRes.isError, false, `set_scene failed: ${sceneRes.text}`);

    const narrateRes = unwrapToolJson(
      await stdioMcp.callTool('narrate', {
        speaker: 'Marta the Innkeeper',
        mood: 'alarmed',
        visibility: 'party',
        text: 'Duck behind the oak counter! Black-cloak cutthroats just barred the cellar stair!',
      })
    );
    assert.equal(narrateRes.isError, false, `stdio narrate failed: ${narrateRes.text}`);
    await sleep(300);
    await recordShot(playerClient.page, 'arena_hades_dialogue_dark.png');

    // Secret GM check + private whisper to Hero B -> ZERO leak to Hero A!
    const secretRes = unwrapToolJson(
      await httpMcp.callTool('roll_secret_check', {
        kind: 'skill',
        skill: 'perception',
        modifier: 4,
        dc: 14,
        label: secretRollCanary,
      })
    );
    assert.equal(secretRes.isError, false, `roll_secret_check failed: ${secretRes.text}`);

    const sinceWhisper = heroBSniffer.mark();
    const whisperRes = unwrapToolJson(
      await httpMcp.callTool('narrate', {
        speaker: 'Whispering Shadow',
        mood: 'scheming',
        visibility: 'whisper',
        recipientHeroIds: [heroBId],
        text: whisperCanary,
      })
    );
    assert.equal(whisperRes.isError, false, `whisper narrate failed: ${whisperRes.text}`);
    await heroBSniffer.waitForFrame((f, raw) => raw.includes(whisperCanary), 6000, sinceWhisper);
    await sleep(250);
    heroASniffer.assertNoCanaries([secretRollCanary, whisperCanary], 'VerticalSlice:HeroA');

    // 4. Two Full Rounds of Combat via MCP run_gm_batch + Player 3D Dice + Standee VFX + Reaction Surge
    const briefing = unwrapToolJson(await httpMcp.callTool('get_table_briefing', {}));
    assert.equal(briefing.isError, false, `get_table_briefing failed: ${briefing.text}`);
    assert.ok(briefing.tokens <= 1200, `get_table_briefing exceeded 1200 tokens (${briefing.tokens})`);

    const combatants = Object.values(session.campaign.encounter?.combatants ?? {});
    const enemy =
      combatants.find(
        (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy' || c.faction === 'enemy') && !c.visibility?.hidden
      ) ?? combatants[0];
    assert.ok(enemy, 'Tavern Ambush campaign must contain at least 1 enemy combatant');

    // Round 1: MCP AI-GM batch turn pushing incoming attack -> Cooperative Reaction Surge on Player A
    const batch1 = unwrapToolJson(
      await httpMcp.callTool('run_gm_batch', {
        summaryNarration: 'Round 1: Ambush leader surges from the balcony railing!',
        actions: [
          {
            tool: 'narrate',
            args: {
              speaker: enemy.name || 'Bandit Captain',
              mood: 'menacing',
              visibility: 'party',
              text: 'Drop your steel and empty your coin purses — or bleed on the floorboards!',
            },
          },
          {
            tool: 'resolve_attack_or_check',
            args: {
              mode: 'push_attack_prompt',
              attackerId: enemy.id,
              targetIds: [heroAId],
              attackName: 'Scimitar Slash',
              toHitBonus: 5,
              attackRoll: 18,
              damageFormula: '1d6+3',
              damageType: 'slashing',
            },
          },
        ],
      })
    );
    assert.equal(batch1.isError, false, `Round 1 run_gm_batch failed: ${batch1.text}`);
    await sleep(350);

    gateResults.push(
      await gate10HadesCinemaAndReactionSurge(playerClient.page, {
        checkDialogue: true,
        checkSceneBanner: false,
        checkReactionSurge: true,
      })
    );
    await recordShot(playerClient.page, 'arena_reaction_surge_dark.png');

    // Player fires Reaction Surge card
    await playerClient.page.getByTestId('reaction-surge-card').first().click();
    await sleep(350);

    // Player attacks enemy Standee -> Gate 6 (Oversized 3D Dice & Curved-Arc Mods) + Gate 7 (Standee-to-Standee VFX)
    gateResults.push(await gate6OversizedDiceAndModifiers(playerClient.page, { triggerClick: true }));
    await recordShot(playerClient.page, 'arena_dice_vfx_dark.png');
    gateResults.push(await gate7StandeeVfxAndMissSafety(playerClient.page));

    // Round 2: DM advances turn via War Table [dm-next-turn-btn] + MCP Round 2 batch + DM Undo test
    await dmClient.page.getByTestId('dm-next-turn-btn').first().click();
    await sleep(250);
    const batch2 = unwrapToolJson(
      await httpMcp.callTool('run_gm_batch', {
        summaryNarration: 'Round 2: Flankers close in from the cellar door!',
        actions: [
          {
            tool: 'manage_encounter',
            args: { action: 'advance_turn' },
          },
          {
            tool: 'mutate_combatant',
            args: { combatantId: enemy.id, damage: { amount: 6, type: 'piercing' }, note: 'Round 2 counter-strike' },
          },
        ],
      })
    );
    assert.equal(batch2.isError, false, `Round 2 run_gm_batch failed: ${batch2.text}`);
    await sleep(250);

    // Gate 8: Mood shifts + --sys-angle + 4-theme zero-flash switch
    gateResults.push(await gate8MoodShiftsAngleAndThemes(playerClient.page));

    // Gate 9: True 280ms 4-Deep Lockable CK3 Nested Tooltips on BOTH Player Arena AND DM War Table!
    const arenaTips = await gate9Ck3NestedTooltips(playerClient.page, {
      surface: 'arena',
      screenshotSubDir: VS_SUBDIR,
      screenshotName: 'arena_tooltips_4deep.png',
    });
    gateResults.push(arenaTips);
    if (arenaTips.metrics.savedScreenshot) screenshots.push(arenaTips.metrics.savedScreenshot);

    const dmTips = await gate9Ck3NestedTooltips(dmClient.page, {
      surface: 'dm',
      screenshotSubDir: VS_SUBDIR,
      screenshotName: 'dm_codm_tooltips_4deep.png',
    });
    gateResults.push(dmTips);
    if (dmTips.metrics.savedScreenshot) screenshots.push(dmTips.metrics.savedScreenshot);

    // 5. Gate 12: Mobile 390x844 across Lobby, Player Arena, and DM War Table
    mobileClient = await createAuditedPage(browser, {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    await mobileClient.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
    gateResults.push(
      await gate12MobileAndScreenshots(mobileClient.page, {
        surface: 'lobby',
        screenshotSubDir: VS_SUBDIR,
        screenshotName: 'mobile_lobby_dark.png',
      })
    );
    screenshots.push(path.join(SCREENSHOT_DIR, VS_SUBDIR, 'mobile_lobby_dark.png'));

    await mobileClient.page.goto(playerRoomUrl, { waitUntil: 'networkidle' });
    gateResults.push(
      await gate12MobileAndScreenshots(mobileClient.page, {
        surface: 'arena',
        screenshotSubDir: VS_SUBDIR,
        screenshotName: 'mobile_arena_dark.png',
      })
    );
    screenshots.push(path.join(SCREENSHOT_DIR, VS_SUBDIR, 'mobile_arena_dark.png'));

    await mobileClient.page.goto(dmRoomUrl, { waitUntil: 'networkidle' });
    gateResults.push(
      await gate12MobileAndScreenshots(mobileClient.page, {
        surface: 'dm',
        screenshotSubDir: VS_SUBDIR,
        screenshotName: 'mobile_dm_dark.png',
      })
    );
    screenshots.push(path.join(SCREENSHOT_DIR, VS_SUBDIR, 'mobile_dm_dark.png'));

    // Final Zero-Error & Zero-Leak Assertions
    heroASniffer.assertNoCanaries([secretRollCanary, whisperCanary], 'VerticalSlice:Final');
    playerClient.assertNoErrors('VerticalSlice:PlayerDesktop');
    dmClient.assertNoErrors('VerticalSlice:DMDesktop');
    mobileClient.assertNoErrors('VerticalSlice:Mobile390x844');

    const uniqueShots = [...new Set(screenshots)];
    console.log('\n========== TAVERN AMBUSH VERTICAL SLICE AUDIT: PASS ==========');
    console.log(`Gates Executed & Passed: ${gateResults.length}`);
    console.log(`Console / Page / WebGL Errors: 0`);
    console.log(`Wire-Security Leaks: 0`);
    console.log(`Screenshots Captured (${uniqueShots.length}):`);
    for (const s of uniqueShots) {
      console.log(`  - ${s}`);
    }
    console.log('==============================================================\n');
    return 0;
  } finally {
    await mobileClient?.close().catch(() => {});
    await dmClient?.close().catch(() => {});
    await playerClient?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await httpMcp?.close().catch(() => {});
    await stdioMcp?.close().catch(() => {});
    await heroASniffer?.close().catch(() => {});
    await heroBSniffer?.close().catch(() => {});
    await gmSniffer?.close().catch(() => {});
    await server?.stop().catch(() => {});
  }
}

runVerticalSliceAudit()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('\n========== TAVERN AMBUSH VERTICAL SLICE AUDIT: FAIL ==========');
    console.error(err?.stack || err);
    console.error('==============================================================\n');
    process.exit(1);
  });
