/**
 * End-to-End Verification of the 9-Tool Compound Solo AI-DM MCP Server (`@table/ai-dm`).
 * Covers B1–B12: places discovery, closed Vibe, B8 speak, B12 mark_out, live Shield Reaction
 * pause/resume, secret-DC roll requests, and full SQLite restart reload.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SessionHost } from '@table/host';
import { AI_DM_TOOL_COUNT, AI_DM_TOOL_NAMES, createAiDmMcpServer, executeAiDmTool } from '../src';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const fixedRng = (values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
};

describe('@table/ai-dm 9-tool compound MCP server E2E', () => {
  it('registers strictly 9 compound tools and keeps get_table_state under 1,100 estimated tokens', async () => {
    expect(AI_DM_TOOL_NAMES).toHaveLength(AI_DM_TOOL_COUNT);
    expect(AI_DM_TOOL_COUNT).toBe(9);

    const host = new SessionHost({ dbPath: ':memory:', seedSrd: false });
    const server = createAiDmMcpServer(host);
    expect(server).toBeDefined();

    const stateRes = await executeAiDmTool(host, 'get_table_state', {});
    expect(stateRes.isError).toBeUndefined();
    const rawText = stateRes.content[0]!.text;
    expect(rawText.length).toBeLessThan(4400);
    expect(stateRes.structuredContent.ok).toBe(true);
    host.close();
  });

  it('executes full social + combat + live Reaction pause/resume + roll request + B12 yield + SQLite reload', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'solo-aidm-e2e-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'campaign.sqlite');

    const rng = fixedRng([(12 - 1) / 20, (16 - 1) / 20]);
    const host = new SessionHost({ dbPath, rng, seedSrd: true, autopilotWhenAbsent: false });
    await host.ready();

    expect(host.activateHero('hero-margo').ok).toBe(true);
    const margoStartHp = host.getPlayerView().hero.hp;

    // 1. lookup_rules
    const lookupRes = await executeAiDmTool(host, 'lookup_rules', { query: 'Goblin', kind: 'monster', limit: 5 });
    expect(lookupRes.isError).toBeUndefined();
    expect(Number(lookupRes.structuredContent.count)).toBeGreaterThan(0);

    // 2. memory (GM secret strictly hidden from player search)
    const memSecret = await executeAiDmTool(host, 'memory', {
      op: 'upsert',
      kind: 'secret',
      title: 'Sunken Ledger Cipher',
      visibility: 'gm',
      body: 'CIPHER_ALPHA_77 reveals the dockyard payoff list.',
    });
    expect(memSecret.structuredContent.ok).toBe(true);
    expect(host.searchMemory({ query: 'CIPHER_ALPHA_77', includeGmSecrets: false })).toHaveLength(0);

    // 3. set_scene (B7 stand + B9 closed Vibe)
    const sceneRes = await executeAiDmTool(host, 'set_scene', {
      placeId: 'gilded-anchor',
      title: 'The Gilded Anchor',
      vibe: 'firelit',
      narration: 'Lantern light sways above the wet planks as blades clear leather.',
      zones: [
        { id: 'tavern-floor', name: 'Tavern Floor', stand: 'floor' },
        { id: 'rafters', name: 'Overhead Rafters', elevation: 15, stand: 'balcony' },
      ],
    });
    expect(sceneRes.structuredContent.placeId).toBe('gilded-anchor');
    expect(sceneRes.structuredContent.vibe).toBe('firelit');

    // 4. speak (B8 speakerId/name/kind)
    const speakRes = await executeAiDmTool(host, 'speak', {
      speakerId: null,
      name: 'Captain Harker Brass',
      kind: 'humanoid',
      mood: 'menacing',
      text: 'Drop the ledger, wizard, and you walk out breathing.',
    });
    expect(speakRes.structuredContent.ok).toBe(true);
    expect(host.getPlayerView().speaker?.name).toBe('Captain Harker Brass');

    // 5. manage_encounter (spawn hidden -> reveal -> B12 mark_out yielded)
    const spawnRes = await executeAiDmTool(host, 'manage_encounter', {
      action: 'spawn',
      combatantId: 'dock-raider-1',
      name: 'Dock Raider',
      zoneId: 'tavern-floor',
      hidden: true,
    });
    expect(spawnRes.structuredContent.ok).toBe(true);
    expect(host.getPlayerView().figures['dock-raider-1']).toBeUndefined();

    await executeAiDmTool(host, 'manage_encounter', { action: 'reveal', combatantId: 'dock-raider-1' });
    expect(host.getPlayerView().figures['dock-raider-1']).toBeDefined();

    await executeAiDmTool(host, 'manage_encounter', { action: 'mark_out', combatantId: 'dock-raider-1', outWhy: 'yielded' });
    expect(host.getPlayerView().figures['dock-raider-1']?.out).toBe('yielded');

    // 6. run_turn — live async Reaction pause & resume!
    const brassId = Object.keys(host.getCampaign().encounter!.combatants).find((id) => id.includes('brass') || id.includes('captain'))!;
    const turnPromise = executeAiDmTool(host, 'run_turn', {
      actorId: brassId,
      targetId: 'hero-margo',
      actionId: 'corsair-sabre',
      narration: 'Captain Brass lunges through the lantern smoke.',
      waitForReactionMs: 5_000,
    });

    await new Promise((r) => setTimeout(r, 15));
    const viewDuringReaction = host.getPlayerView();
    expect(viewDuringReaction.phase).toBe('reaction');
    expect(viewDuringReaction.reaction?.msLeft).not.toBeNull();
    expect(viewDuringReaction.reaction!.options.some((o) => o.id === 'shield')).toBe(true);

    const reactReply = host.dispatchPlayerCommand({
      t: 'respond_reaction',
      promptId: viewDuringReaction.reaction!.promptId,
      optionId: 'shield',
    });
    expect(reactReply.ok).toBe(true);

    const turnOut = await turnPromise;
    expect(turnOut.structuredContent.ok).toBe(true);
    expect(turnOut.structuredContent.reactionUsed).toBe('shield');
    expect(host.getPlayerView().hero.hp).toBe(margoStartHp);

    // 7. request_roll — hides DC from player, resolves cleanly when player rolls
    const rollPromise = executeAiDmTool(host, 'request_roll', {
      purpose: 'check',
      skill: 'perception',
      dc: 15,
      revealDc: false,
      label: 'Perception Check',
      reason: 'Spot the hidden exit behind the wine rack.',
      waitForRollMs: 5_000,
    });
    await new Promise((r) => setTimeout(r, 15));
    const viewDuringRoll = host.getPlayerView();
    expect(viewDuringRoll.phase).toBe('roll');
    expect(viewDuringRoll.pendingRoll?.dc).toBeNull();

    const rollReply = host.dispatchPlayerCommand({
      t: 'respond_roll',
      promptId: viewDuringRoll.pendingRoll!.promptId,
    });
    expect(rollReply.ok).toBe(true);
    const rollOut = await rollPromise;
    const rollResult = rollOut.structuredContent.result as { d20: number; passed: boolean };
    expect(rollResult.d20).toBe(16);
    expect(rollResult.passed).toBe(true);

    // 8. modify_table + SQLite reload survival
    const modRes = await executeAiDmTool(host, 'modify_table', { grantGoldGp: 75, note: 'Recovered the Red-Sash coin purse.' });
    expect(modRes.structuredContent.ok).toBe(true);

    host.close();
    const reloaded = new SessionHost({ dbPath, seedSrd: false });
    expect(reloaded.getPlayerView().placeId).toBe('gilded-anchor');
    expect(reloaded.getPlayerView().figures['dock-raider-1']?.out).toBe('yielded');
    expect(reloaded.getCampaign().partyStash.coins.gp).toBeGreaterThanOrEqual(75);
    expect(reloaded.searchMemory({ query: 'CIPHER_ALPHA_77', includeGmSecrets: true })).toHaveLength(1);
    reloaded.close();
  });
});
