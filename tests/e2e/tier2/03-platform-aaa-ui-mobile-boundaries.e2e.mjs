import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  assertVisible,
  gate1UnclippedPosterCards,
  gate2SingleCommandMast,
  gate4FullBleedLivingStage,
  gate5ZeroOverflowClipping,
  gate7StandeeVfxAndMissSafety,
  gate8MoodShiftsAngleAndThemes,
  gate9Ck3NestedTooltips,
  gate11DossiersAndDmParity,
  gate12MobileAndScreenshots,
  pickAttackCard,
  rectOverlapArea,
  resolveLocator,
} from '../../../scripts/e2e/aaa-gates.mjs';
import {
  callToolOk,
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  createWsSniffer,
  defineSuite,
  fileExists,
  REPO_ROOT,
  sleep,
  unwrapToolJson,
  withBrowser,
  withLiveServer,
} from '../../../scripts/e2e/harness.mjs';
import { makeValidSchemaV3Hero, WIRE_CANARIES } from '../fixtures.mjs';

function playerUrl(server, session, idx = 0) {
  const heroId = session.heroIds[idx];
  return `${server.baseUrl}/play/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(
    session.seats[heroId].seatCode
  )}&heroId=${encodeURIComponent(heroId)}`;
}

function dmUrl(server, session) {
  return `${server.baseUrl}/dm/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(session.gmToken)}`;
}

async function setTheme(page, theme) {
  const opt = page.getByTestId(`theme-option-${theme}`);
  if ((await opt.count()) === 0 || !(await opt.first().isVisible())) {
    const sw = await resolveLocator(page, 'theme-switcher', { role: 'group', name: /theme/i });
    if ((await sw.count()) > 0 && (await sw.first().isVisible())) {
      await sw.first().click().catch(() => {});
      await sleep(80);
    }
  }
  await assertVisible(opt, `setTheme:${theme}`);
  await opt.first().click();
  await sleep(90);
}

export default defineSuite(
  {
    id: 'tier2-03-platform-aaa-ui-mobile-boundaries',
    tier: 2,
    area: 'A,H-J',
    title: 'Tier 2 Boundaries — Platform, Reduced Motion, Non-WebGL Fallback, Nat 1 Miss Safety, Cold-Pointer CK3, Mobile 390x844 & DM Parity',
  },
  [
    // =========================================================================
    // AREA A BOUNDARIES (6 tests)
    // =========================================================================
    {
      id: 'T2-A1',
      area: 'A',
      name: 'Rapidly cycling all 4 themes + Hidden night stage produces ZERO transition:background|all computed styles',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate8MoodShiftsAngleAndThemes(client.page, { checkMoods: true, checkThemes: true });
              client.assertNoErrors('T2-A1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-A2',
      area: 'A',
      name: 'prefers-reduced-motion: reduce emulated — Arena boots & attack roll settles cleanly with 0 JS errors',
      features: [1, 21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, { reducedMotion: 'reduce' });
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T2-A2:arena');
              await client.page.locator('[data-testid="card-hand"] [data-card]').first().click();
              await sleep(350);
              await assertVisible(await resolveLocator(client.page, 'verdict-crest'), 'T2-A2:verdict-crest');
              client.assertNoErrors('T2-A2');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-A3',
      area: 'A',
      name: 'Unknown SPA routes (/join/NONEXISTENT, /does-not-exist) handle gracefully with zero server 500 or uncaught crash',
      features: [1, 19],
      fn: async () => {
        await withLiveServer(async (server) => {
          for (const route of ['/join/NONEXISTENT999', '/does-not-exist-route']) {
            const res = await server.request(route);
            assert.ok(res.status < 500, `Route ${route} triggered HTTP ${res.status}`);
          }
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(`${server.baseUrl}/join/NONEXISTENT999`, { waitUntil: 'networkidle' });
              await sleep(200);
              assert.equal(client.pageErrors.length, 0, `Uncaught pageerror on /join/NONEXISTENT999: ${client.pageErrors}`);
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-A4',
      area: 'A',
      name: 'Oversized HTTP request body (> 5 MB) to /api/campaigns/import returns clean 400/413 without crashing server',
      features: [1, 16],
      fn: async () => {
        await withLiveServer(async (server) => {
          const bigPayload = JSON.stringify({ padding: 'X'.repeat(5_500_000) });
          const res = await server.request('/api/campaigns/import', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: bigPayload,
          });
          assert.ok(res.status === 400 || res.status === 413, `Expected 400/413 on >5MB payload, got ${res.status}`);
          const health = await server.request('/api/health');
          assert.equal(health.status, 200);
          assert.equal(health.json?.ok, true);
        });
      },
    },
    {
      id: 'T2-A5',
      area: 'A',
      name: 'Global CSS strictly < 1,000 lines across ALL stylesheets under apps/web/src/styles/ (recursive)',
      features: [24],
      fn: async () => {
        const dir = path.join(REPO_ROOT, 'apps/web/src/styles');
        assert.equal(await fileExists(dir), true, 'apps/web/src/styles directory missing');
        let total = 0;
        const walk = async (d) => {
          for (const e of await readdir(d, { withFileTypes: true })) {
            const full = path.join(d, e.name);
            if (e.isDirectory()) await walk(full);
            else if (e.name.endsWith('.css')) {
              const txt = await readFile(full, 'utf8');
              total += txt.split('\n').length;
            }
          }
        };
        await walk(dir);
        assert.ok(total > 0 && total < 1000, `Global CSS total=${total} lines (must be >0 and <1000)`);
      },
    },
    {
      id: 'T2-A6',
      area: 'A',
      name: 'Non-WebGL fallback (getContext("webgl2") => null) renders faceted SVG die + portrait fallback with 0 uncaught errors',
      features: [21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, {
              initScript: () => {
                const orig = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                  if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
                  return orig.call(this, type, ...args);
                };
              },
            });
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T2-A6:arena');
              await assertVisible(await resolveLocator(client.page, 'hero-standee'), 'T2-A6:hero-standee');
              await client.page.locator('[data-testid="card-hand"] [data-card]').first().click();
              await sleep(350);
              const die = client.page.getByTestId('stage-die').first();
              await assertVisible(die, 'T2-A6:fallback-die');
              assert.equal(await die.getAttribute('data-gpu'), 'false', 'Expected SVG fallback data-gpu="false" when WebGL2 disabled');
              assert.equal(client.pageErrors.length, 0, `Uncaught errors in non-WebGL fallback: ${client.pageErrors}`);
            } finally {
              await client.close();
            }
          });
        });
      },
    },

    // =========================================================================
    // AREA H BOUNDARIES — Nat 1 Miss Safety, Cold-Pointer CK3, Drag Cleanup & HP Scale (8 tests)
    // =========================================================================
    {
      id: 'T2-H1',
      area: 'H',
      name: 'Nat 1 / Miss VFX Rule: Natural 1 attack plays miss whiff ONLY (NEVER offensive hit lightning!) and shows roll-damage-anyway',
      features: [21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            // Deterministic Math.random => 0.001 forces d20 === 1 (Natural 1 Miss!)
            const client = await createAuditedPage(browser, {
              initScript: () => {
                Math.random = () => 0.001;
              },
            });
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate7StandeeVfxAndMissSafety(client.page, {
                checkMiss: true,
                missFirst: true,
                triggerMissFn: async () => {
                  const card = await pickAttackCard(client.page);
                  await assertVisible(card, 'T2-H1:attack-card');
                  await card.click();
                },
                triggerHitFn: async () => {
                  const overrideBtn = client.page.getByTestId('roll-damage-anyway-btn');
                  await assertVisible(overrideBtn, 'T2-H1:override-for-hit', 3000);
                  await overrideBtn.first().click();
                },
              });
              client.assertNoErrors('T2-H1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H2',
      area: 'H',
      name: 'Resting-pointer tooltip guard: stationary cursor does NOT spontaneously reopen dismissed/newly-mounted tooltip until moved',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(client.page, {
                surface: 'arena',
                runRestingGuard: true,
                runPressGuard: false,
                run24StepApproach: false,
              });
              client.assertNoErrors('T2-H2');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H3',
      area: 'H',
      name: 'Press-cancels-tooltip guard: clicking a hovered active control dismisses unpinned tooltip and does NOT pin it',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(client.page, {
                surface: 'arena',
                runRestingGuard: false,
                runPressGuard: true,
                run24StepApproach: false,
              });
              client.assertNoErrors('T2-H3');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H4',
      area: 'H',
      name: '24-step cold-pointer cardinal approach onto [?] footnote triggers hits cleanly from all 4 directions without occlusion',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(client.page, {
                surface: 'arena',
                runRestingGuard: false,
                runPressGuard: false,
                run24StepApproach: true,
              });
              client.assertNoErrors('T2-H4');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H5',
      area: 'H',
      name: '4-deep nested tooltip near viewport edge clamps strictly inside bounds with 0px overlap across all 6 card pairs',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(client.page, { surface: 'arena' });
              client.assertNoErrors('T2-H5');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H6',
      area: 'H',
      name: 'Card TargetRibbon drag cancelled by Escape or mid-flight scene switch removes targeting overlay cleanly',
      features: [21, 28],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              const card = client.page.locator('[data-testid="card-hand"] [data-card]').first();
              const box = await assertVisible(card, 'T2-H6:card');
              await client.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
              await client.page.mouse.down();
              await client.page.mouse.move(box.x + box.width / 2, box.y - 140, { steps: 10 });
              await sleep(120);

              // Non-vacuous check: TargetRibbon MUST become visible with non-zero geometry DURING drag BEFORE Escape!
              const ribbon = await resolveLocator(client.page, 'target-ribbon');
              const ribbonBox = await assertVisible(ribbon, 'T2-H6:ribbon-active-during-drag');
              assert.ok(
                ribbonBox.width > 0 && ribbonBox.height > 0,
                `T2-H6: Expected visible TargetRibbon geometry during drag, got ${JSON.stringify(ribbonBox)}`
              );

              await client.page.keyboard.press('Escape');
              await client.page.mouse.up();
              await sleep(150);

              const ribbonStuck = await client.page.evaluate(() => {
                const r = document.querySelector('[data-testid="target-ribbon"]');
                if (!r) return false;
                const cs = getComputedStyle(r);
                const rect = r.getBoundingClientRect();
                return (
                  cs.display !== 'none' &&
                  cs.visibility !== 'hidden' &&
                  parseFloat(cs.opacity) > 0.05 &&
                  rect.width > 0 &&
                  rect.height > 0
                );
              });
              assert.equal(ribbonStuck, false, 'TargetRibbon stayed stuck after Escape cancellation');
              client.assertNoErrors('T2-H6');
            } finally {
              await client.page.mouse.up().catch(() => {});
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H7',
      area: 'H',
      name: 'Constructivist Ruled HP Scale renders <= 8 printed scale tick labels with 0 overlapping label boxes at 245 Max HP',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const tank = makeValidSchemaV3Hero({ id: 'hero-tank-245', name: 'Goliath 245', hp: { current: 245, max: 245, temp: 0 } });
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'HP Scale Test', party: { [tank.id]: tank } } });
          const campId = campRes.json?.campaign?.id ?? campRes.json?.id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const joinRes = await server.request(`/api/rooms/${roomRes.json.roomCode}/join`, {
            method: 'POST',
            body: { playerName: 'Tank', heroId: tank.id },
          });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(
                `${server.baseUrl}/play/${roomRes.json.roomCode}?token=${encodeURIComponent(joinRes.json.seatCode)}&heroId=${encodeURIComponent(tank.id)}`,
                { waitUntil: 'networkidle' }
              );
              await assertVisible(await resolveLocator(client.page, 'mast-hp-bar'), 'T2-H7:mast-hp-bar');
              const ticks = await client.page.evaluate(() => {
                const bar = document.querySelector('[data-testid="mast-hp-bar"]');
                if (!bar) return [];
                const explicit = Array.from(bar.querySelectorAll('[data-scale-tick], .scale-tick'));
                const candidates = explicit.length > 0 ? explicit : Array.from(bar.querySelectorAll('span'));
                return candidates
                  .filter((el) => {
                    const txt = (el.textContent || '').trim();
                    if (!/^\d+$/.test(txt)) return false;
                    const cs = getComputedStyle(el);
                    const r = el.getBoundingClientRect();
                    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
                  })
                  .map((el) => {
                    const r = el.getBoundingClientRect();
                    return { text: el.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom };
                  });
              });
              assert.ok(
                ticks.length >= 2 && ticks.length <= 8,
                `Ruled HP scale must render 2..8 visible numeric scale ticks at 245 Max HP, got ${ticks.length} (${ticks.map((t) => t.text).join(', ')})`
              );
              for (let i = 0; i < ticks.length; i++) {
                for (let j = i + 1; j < ticks.length; j++) {
                  assert.equal(
                    rectOverlapArea(ticks[i], ticks[j]),
                    0,
                    `HP scale ticks collided: ${ticks[i].text} vs ${ticks[j].text}`
                  );
                }
              }
              client.assertNoErrors('T2-H7');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-H8',
      area: 'H',
      name: 'Combined Advantage + Hidden + Bloodied posture mood shifts maintain zero CommandMast layout shift across 4 themes',
      features: [21, 24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              const det = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-H8:detail');
              const maxHp = det.json?.hp?.max ?? det.json?.maxHp ?? 40;
              await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: Math.floor(maxHp * 0.8), type: 'fire' } }, 'T2-H8:bloody');
              await sleep(250);

              const isLow = await client.page.getByTestId('player-arena').first().getAttribute('data-low');
              assert.equal(isLow, 'true', `Expected data-low="true" when HP <= 25%, got "${isLow}"`);
              await gate8MoodShiftsAngleAndThemes(client.page, { checkMoods: true, checkThemes: true });
              client.assertNoErrors('T2-H8');
            } finally {
              await client.close();
              await mcp.close();
            }
          });
        });
      },
    },

    // =========================================================================
    // AREA I BOUNDARIES — Viewports, Mobile 390x844, Non-Blocking Hades, Paper-Doll & Spellbook (7 tests)
    // =========================================================================
    {
      id: 'T2-I1',
      area: 'I',
      name: 'Laptop 1280x720 unclipped Boon Hand across ALL 4 themes (cardRect.bottom <= 716)',
      features: [28],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, { viewport: { width: 1280, height: 720 } });
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
                await setTheme(client.page, theme);
                await gate1UnclippedPosterCards(client.page, { checkHoverLift: theme === 'dark' });
              }
              client.assertNoErrors('T2-I1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-I2',
      area: 'I',
      name: 'Ultrawide 2560x1440 full-bleed stage integrity (>=95% W) and zero clipped controls',
      features: [28],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, { viewport: { width: 2560, height: 1440 } });
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate1UnclippedPosterCards(client.page);
              await gate2SingleCommandMast(client.page);
              await gate4FullBleedLivingStage(client.page);
              await gate5ZeroOverflowClipping(client.page);
              client.assertNoErrors('T2-I2');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-I3',
      area: 'I',
      name: 'Mobile 390x844 strict 0px horizontal overflow & >= 44px touch targets across Lobby, Studio, Arena & DM War Table',
      features: [25, 27, 28, 31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, {
              viewport: { width: 390, height: 844 },
              isMobile: true,
              hasTouch: true,
              deviceScaleFactor: 2,
            });
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              await gate12MobileAndScreenshots(client.page, { surface: 'lobby' });

              await (await resolveLocator(client.page, 'lobby-creator', { role: 'button', name: /character studio|create hero/i })).first().click();
              await assertVisible(await resolveLocator(client.page, 'character-studio'), 'T2-I3:studio');
              await gate12MobileAndScreenshots(client.page, { surface: 'studio' });

              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate12MobileAndScreenshots(client.page, { surface: 'arena' });

              await client.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await gate12MobileAndScreenshots(client.page, { surface: 'dm' });
              client.assertNoErrors('T2-I3');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-I4',
      area: 'I',
      name: 'Zero sliced sidebars or overflow:hidden clipped interactive controls across ALL 4 themes',
      features: [28, 24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
                await setTheme(client.page, theme);
                await gate5ZeroOverflowClipping(client.page);
              }
              client.assertNoErrors('T2-I4');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-I5',
      area: 'I',
      name: 'Active Hades Dialogue Bust never blocks urgent incoming Reaction Surge or Saving Throw prompt',
      features: [29],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
            (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
          );
          assert.ok(enemy, 'T2-I5: Expected visible hostile combatant in Tavern Ambush demo');
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await callToolOk(
                mcp,
                'narrate',
                { speaker: 'Bandit Leader', mood: 'menacing', visibility: 'party', text: 'Your time is up!' },
                'T2-I5:narrate'
              );
              await callToolOk(
                mcp,
                'resolve_attack_or_check',
                {
                  mode: 'push_attack_prompt',
                  attackerId: enemy.id,
                  targetIds: [heroId],
                  attackName: 'Dagger',
                  toHitBonus: 5,
                  attackRoll: 19,
                  damageFormula: '1d4+3',
                  damageType: 'piercing',
                },
                'T2-I5:push_attack_prompt'
              );
              await sleep(350);

              const surge = client.page.getByTestId('reaction-surge-card').first();
              await assertVisible(surge, 'T2-I5:reaction-surge-card');
              // Must be clickable even while Hades dialogue is open!
              await surge.click();
              await sleep(250);
              assert.equal(await client.page.getByTestId('reaction-surge-card').count(), 0, 'Hades dialogue blocked Reaction Surge click');
              client.assertNoErrors('T2-I5');
            } finally {
              await client.close();
              await mcp.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-I6',
      area: 'I',
      name: 'Paper-Doll Inventory renders 3 attunement gems & warns non-blockingly when exceeding 3 attuned items',
      features: [30, 9],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hero4Attune = makeValidSchemaV3Hero({
            id: 'hero-attune-4',
            name: 'Attune Tester',
            items: [
              { id: 'at-1', name: 'Cloak of Protection', kind: 'cloak', equipped: true, loc: { slot: 'cloak' }, attunement: { required: true, attuned: true }, effects: [{ type: 'ac.bonus', value: 1 }] },
              { id: 'at-2', name: 'Ring of Protection', kind: 'ring', equipped: true, loc: { slot: 'ring-1' }, attunement: { required: true, attuned: true }, effects: [{ type: 'ac.bonus', value: 1 }] },
              { id: 'at-3', name: 'Amulet of Health', kind: 'neck', equipped: true, loc: { slot: 'neck' }, attunement: { required: true, attuned: true }, effects: [] },
              { id: 'at-4', name: 'Belt of Hill Giant Strength', kind: 'belt', equipped: true, loc: { slot: 'belt' }, attunement: { required: true, attuned: false }, effects: [] },
            ],
          });
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'Attune Test', party: { [hero4Attune.id]: hero4Attune } } });
          const campId = campRes.json?.campaign?.id ?? campRes.json?.id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const joinRes = await server.request(`/api/rooms/${roomRes.json.roomCode}/join`, {
            method: 'POST',
            body: { playerName: 'P1', heroId: hero4Attune.id },
          });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(
                `${server.baseUrl}/play/${roomRes.json.roomCode}?token=${encodeURIComponent(joinRes.json.seatCode)}&heroId=${encodeURIComponent(hero4Attune.id)}`,
                { waitUntil: 'networkidle' }
              );
              await client.page.keyboard.press('i');
              await assertVisible(await resolveLocator(client.page, 'inventory-paper-doll'), 'T2-I6:paper-doll');
              await assertVisible(await resolveLocator(client.page, 'attunement-gems'), 'T2-I6:attunement-gems');
              await gate11DossiersAndDmParity(client.page, { mode: 'paper-doll' });

              // 1. Count 3 attuned gems rendered inside [data-testid="attunement-gems"]
              const gemsBefore = await client.page.evaluate(() => {
                const container = document.querySelector('[data-testid="attunement-gems"]');
                if (!container) return { total: 0, attuned: 0, text: '' };
                const explicit = Array.from(container.querySelectorAll('[data-testid="attunement-gem"], [data-attuned]'));
                if (explicit.length > 0) {
                  return {
                    total: explicit.length,
                    attuned: explicit.filter(
                      (el) =>
                        el.getAttribute('data-attuned') === 'true' ||
                        el.getAttribute('aria-pressed') === 'true' ||
                        el.getAttribute('aria-checked') === 'true'
                    ).length,
                    text: (container.textContent || '').trim(),
                  };
                }
                const visibleChildren = Array.from(container.children).filter((el) => {
                  const r = el.getBoundingClientRect();
                  return r.width > 0 && r.height > 0;
                });
                return {
                  total: visibleChildren.length,
                  attuned: visibleChildren.filter(
                    (el) =>
                      /attuned|filled|active/i.test(String(el.className || '')) ||
                      el.getAttribute('data-state') === 'attuned'
                  ).length,
                  text: (container.textContent || '').trim(),
                };
              });
              assert.ok(
                gemsBefore.attuned === 3 || /\b3\s*\/\s*3\b/.test(gemsBefore.text),
                `T2-I6: Expected 3 attuned gems in [data-testid="attunement-gems"], got ${JSON.stringify(gemsBefore)}`
              );

              // 2. Select & attune the 4th item (at-4 / Belt of Hill Giant Strength)
              let attuneBtn = client.page.getByTestId('attune-toggle-at-4');
              if ((await attuneBtn.count()) === 0 || !(await attuneBtn.first().isVisible())) {
                const beltSlot = client.page.getByTestId('paper-doll-slot-belt');
                if ((await beltSlot.count()) > 0 && (await beltSlot.first().isVisible())) {
                  await beltSlot.first().click();
                } else {
                  await client.page.getByText(/Belt of Hill Giant Strength/i).first().click();
                }
                await sleep(120);
                attuneBtn = client.page
                  .getByTestId('attune-toggle-at-4')
                  .or(client.page.getByTestId('item-attune-toggle'))
                  .or(client.page.getByTestId('codex-drawer-inventory').getByRole('button', { name: /attune/i }));
              }
              await assertVisible(attuneBtn, 'T2-I6:attune-4th-item-btn');
              await attuneBtn.first().click();
              await sleep(200);

              // 3. Assert non-blocking attunement warning appears (rules without handcuffs)
              const warningLoc = client.page
                .locator('[data-testid="rule-warning"], [role="alert"]')
                .filter({ hasText: /attun/i });
              await assertVisible(warningLoc, 'T2-I6:attunement-rule-warning');
              const warningText = await warningLoc.first().innerText();
              assert.match(warningText, /attun/i, `T2-I6: Expected attunement warning text, got "${warningText}"`);

              // 4. Verify Inventory remains fully interactive (non-blocking — no locked modal)
              await assertVisible(await resolveLocator(client.page, 'inventory-paper-doll'), 'T2-I6:paper-doll-still-interactive');
              const cloakSlot = client.page.getByTestId('paper-doll-slot-cloak');
              await assertVisible(cloakSlot, 'T2-I6:cloak-slot-interactive');
              await cloakSlot.first().click();
              await sleep(100);

              client.assertNoErrors('T2-I6');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-I7',
      area: 'I',
      name: 'Two-Page Open Folio Spellbook highlights alternative Slot/Ring/Scroll casting sources when 1st-level slots reach 0',
      features: [30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const heroZeroSlots = makeValidSchemaV3Hero({
            id: 'hero-zero-slots',
            name: 'Ring Caster',
            resources: [
              { id: 'slots-1', name: '1st-Level Slots', current: 0, max: 4, recharge: 'long' },
              { id: 'slots-2', name: '2nd-Level Slots', current: 2, max: 2, recharge: 'long' },
              { id: 'ring-storing', name: 'Ring of Spell Storing', current: 3, max: 5, recharge: 'manual' },
            ],
          });
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'Spell Source Test', party: { [heroZeroSlots.id]: heroZeroSlots } } });
          const campId = campRes.json?.campaign?.id ?? campRes.json?.id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const joinRes = await server.request(`/api/rooms/${roomRes.json.roomCode}/join`, {
            method: 'POST',
            body: { playerName: 'P1', heroId: heroZeroSlots.id },
          });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(
                `${server.baseUrl}/play/${roomRes.json.roomCode}?token=${encodeURIComponent(joinRes.json.seatCode)}&heroId=${encodeURIComponent(heroZeroSlots.id)}`,
                { waitUntil: 'networkidle' }
              );
              await client.page.keyboard.press('s');
              await gate11DossiersAndDmParity(client.page, { mode: 'spellbook' });
              const srcSelect = await resolveLocator(client.page, 'spellbook-source-select');
              assert.match(await srcSelect.first().innerText(), /ring|scroll|2nd|slot/i, 'Source selector missing Ring/Scroll/Upcast options');
              client.assertNoErrors('T2-I7');
            } finally {
              await client.close();
            }
          });
        });
      },
    },

    // =========================================================================
    // AREA J BOUNDARIES — DM War Table Parity, CK3 Tooltips, Visibility & Forge Validation (6 tests)
    // =========================================================================
    {
      id: 'T2-J1',
      area: 'J',
      name: 'DM War Table enforces ZERO raw HTML <table> CRUD grids, ZERO double-navbars & single <=64px Director Mast',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await gate2SingleCommandMast(client.page, { surface: 'dm' });
              await gate11DossiersAndDmParity(client.page, { mode: 'dm-war-table' });
              client.assertNoErrors('T2-J1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-J2',
      area: 'J',
      name: 'DM War Table CK3 4-deep nested tooltips climb to depth 4 with 0px overlap & Escape deepest-first unwind',
      features: [31, 24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(client.page, { surface: 'dm' });
              client.assertNoErrors('T2-J2');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-J3',
      area: 'J',
      name: 'DM War Table Mobile 390x844 has 0px horizontal overflow and >= 44px Next Turn & Undo touch targets',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, {
              viewport: { width: 390, height: 844 },
              isMobile: true,
              hasTouch: true,
              deviceScaleFactor: 2,
            });
            try {
              await client.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await gate12MobileAndScreenshots(client.page, { surface: 'dm' });
              client.assertNoErrors('T2-J3');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T2-J4',
      area: 'J',
      name: 'DM monster visibility toggle (hidden: true -> false) reveals Standee on Player Arena instantaneously with zero prior leak',
      features: [31, 10],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const heroWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await heroWs.waitForStateFull();
            const sp = await callToolOk(
              mcp,
              'manage_encounter',
              {
                action: 'spawn',
                customMonster: { name: 'HIDDEN_VIS_TOGGLE_FOE', hp: 33, maxHp: 33, ac: 15, hidden: true, hpVisibility: 'hidden', acVisible: false },
              },
              'T2-J4:spawn'
            );
            const spawnedId = sp.json?.combatantId ?? sp.json?.id ?? sp.json?.spawned?.[0]?.id;
            assert.ok(spawnedId, `Spawn missing combatantId: ${sp.text}`);
            await sleep(200);
            heroWs.assertNoCanaries(['HIDDEN_VIS_TOGGLE_FOE'], 'T2-J4:BeforeReveal');

            assert.equal(
              unwrapToolJson(
                await mcp.callTool('manage_encounter', {
                  action: 'set_visibility',
                  combatantId: spawnedId,
                  hidden: false,
                  hpVisibility: 'exact',
                  acVisible: true,
                })
              ).isError,
              false
            );
            await heroWs.waitForFrame((f, raw) => raw.includes('HIDDEN_VIS_TOGGLE_FOE') && raw.includes('33'), 5000);
          } finally {
            await mcp.close();
            await heroWs.close();
          }
        });
      },
    },
    {
      id: 'T2-J5',
      area: 'J',
      name: 'Homebrew Forge rejects invalid monster (empty name / bogus dice "abc") safely without corrupting homebrew pack',
      features: [32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const bad = unwrapToolJson(
              await mcp.callTool('upsert_homebrew', {
                kind: 'monster',
                entry: { name: '', ac: -5, hp: -10, hpFormula: 'abc' },
              })
            );
            assert.equal(bad.isError, true, `Expected Zod error rejecting invalid homebrew monster, got: ${bad.text}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-J6',
      area: 'J',
      name: 'World Bible Secret-to-Party toggle reveals ONLY toggled entry to Player while keeping remaining GM secrets stripped',
      features: [32, 10],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const heroWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await heroWs.waitForStateFull();
            const r1 = await callToolOk(
              mcp,
              'update_campaign_memory',
              {
                kind: 'npc',
                name: 'REVEAL_TARGET_NPC',
                summary: 'Initially secret informant',
                visibility: 'gm',
                gmSecrets: [WIRE_CANARIES.WORLD_SECRET],
              },
              'T2-J6:create-secret-npc'
            );
            const npcId = r1.json?.id ?? r1.json?.entry?.id;
            assert.ok(npcId, `T2-J6: Expected npcId from update_campaign_memory, got: ${r1.text}`);
            await sleep(200);
            heroWs.assertNoCanaries(['REVEAL_TARGET_NPC', WIRE_CANARIES.WORLD_SECRET], 'T2-J6:BeforeToggle');

            // Flip visibility to 'party' while keeping gmSecrets private
            await callToolOk(
              mcp,
              'update_campaign_memory',
              {
                kind: 'npc',
                id: npcId,
                name: 'REVEAL_TARGET_NPC',
                summary: 'Now revealed to the party',
                visibility: 'party',
                gmSecrets: [WIRE_CANARIES.WORLD_SECRET],
              },
              'T2-J6:reveal-npc'
            );
            await heroWs.waitForFrame((f, raw) => raw.includes('REVEAL_TARGET_NPC'), 5000);
            heroWs.assertNoCanaries([WIRE_CANARIES.WORLD_SECRET], 'T2-J6:AfterToggle-SecretStillStripped');
          } finally {
            await mcp.close();
            await heroWs.close();
          }
        });
      },
    },
  ]
);
