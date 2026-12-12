/**
 * Seeded Deterministic Host Autopilot (`autopilot.ts`).
 *
 * When no external MCP AI DM is attached (`aiStatus.state === 'absent'`), drives hostile and
 * allied NPC turns using the exact same `SessionHost.runMonsterTurn()` path that the AI DM calls.
 * Pauses cleanly if a monster triggers a live player Reaction window (Shield / Uncanny Dodge)
 * and resumes automatically once the player answers.
 */

import type { Campaign } from '@table/engine';
import type { SessionHost } from './sessionHost';

function pickTargetForNpc(campaign: Campaign, actorId: string): string | null {
  const enc = campaign.encounter;
  if (!enc || !enc.active) return null;
  const actor = enc.combatants[actorId];
  if (!actor) return null;
  const tracker = enc.tracker;
  const wantSide = actor.side === 'hostile' ? 'party' : 'hostile';
  const candidates = Object.values(enc.combatants).filter((c) => {
    if (c.side !== wantSide || c.hp <= 0) return false;
    if (tracker?.outByCombatant?.[c.id]) return false;
    if (wantSide === 'hostile' && c.visibility.hidden) return false;
    return true;
  });
  return candidates[0]?.id ?? null;
}

/**
 * Advances non-hero turns in the active encounter until it is either the player's turn again,
 * the encounter ends, or a live player Reaction prompt pauses execution.
 */
export async function stepAutopilotTurns(host: SessionHost, opts: { maxSteps?: number } = {}): Promise<number> {
  const maxSteps = opts.maxSteps ?? 12;
  let steps = 0;

  while (steps < maxSteps) {
    const campaign = host.getCampaign();
    const enc = campaign.encounter;
    if (!enc || !enc.active) break;

    const activeId = enc.order[enc.turnIndex]?.combatantId;
    if (!activeId || activeId === host.getActiveHeroId()) break;

    const actor = enc.combatants[activeId];
    const isOut = !actor || actor.hp <= 0 || Boolean(enc.tracker?.outByCombatant?.[activeId]);
    if (isOut) {
      host.manageEncounter({ action: 'next_turn' });
      steps += 1;
      continue;
    }

    const targetId = pickTargetForNpc(campaign, activeId);
    if (!targetId) {
      host.manageEncounter({ action: 'next_turn' });
      steps += 1;
      continue;
    }

    // Move to target's zone if needed for melee
    const scene = campaign.scenes[campaign.activeSceneId];
    let moveToZone: string | undefined;
    if (scene?.spatial.mode === 'zones') {
      const actorZone = scene.spatial.placements[activeId]?.zoneId;
      const targetZone = scene.spatial.placements[targetId]?.zoneId;
      if (actorZone && targetZone && actorZone !== targetZone) {
        const hasRanged = actor.actions.some((a) => a.kind === 'ranged');
        if (!hasRanged) moveToZone = targetZone;
      }
    }

    // Use waitForReactionMs = 0 so if a Reaction triggers, autopilot yields cleanly and resumes on respond_reaction!
    const turn = await host.runMonsterTurn(
      {
        actorId: activeId,
        targetId,
        moveToZone,
        narration: `${actor.name} presses the attack.`,
      },
      { waitForReactionMs: 0 },
    );
    steps += 1;

    if (turn.awaitingReaction) {
      // Stop loop — SessionHost will automatically finish advancing turn & resume autopilot after player responds!
      return steps;
    }

    host.manageEncounter({ action: 'next_turn' });
  }

  return steps;
}
