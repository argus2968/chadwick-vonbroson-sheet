import { describe, expect, it } from 'vitest';
import {
  activeEffectResistances,
  addCombatantToEncounter,
  applyDamageToCombatant,
  combatantFromStatblock,
  createTavernAmbushCampaign,
  derive,
  dispatchAction,
  effectiveAc,
  makeCampaignTermSource,
  parseCampaign,
  parseCharacter,
  parseRoll20Character,
  projectCampaignForViewer,
  projectDomainEventForViewer,
  redoCampaign,
  removeCombatantFromEncounter,
  replayCommands,
  rngFromValues,
  undoCampaign,
  valueForFace,
} from '../../src';
import type { MonsterStatblock } from '../../src';

describe('M1B P0 Remediation Regressions', () => {
  const gm = { role: 'gm' as const, name: 'DM' };
  const margoActor = { role: 'player' as const, heroId: 'hero-margo' };
  const vesperActor = { role: 'player' as const, heroId: 'hero-vesper' };
  const garrickActor = { role: 'player' as const, heroId: 'hero-garrick' };

  // =========================================================================
  // P0 Group 1 — Live Dispatch & Event Wire-Security Leaks
  // =========================================================================
  describe('P0 Group 1 — Live Dispatch & Event Wire-Security', () => {
    it('redacts hidden attacker identity across IncomingAttackPrompt.title, prompt:pushed, reactionTriggers & Sentinel verdict', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      // Hidden Balcony Lookout snipes Margo with pauseForReactions: true (triggers Shield, Silvery Barbs, Sentinel, Protection)
      const atk = dispatchAction(
        camp,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-hidden-lookout',
          targetId: 'hero-margo',
          actionId: 'heavy-crossbow',
          attackKind: 'melee', // ensures Sentinel also evaluates attackerName in verdict/summary
          toHitBonus: 20,
          damageFormula: '10',
          damageType: 'piercing',
          pauseForReactions: true,
        },
        rngFromValues([valueForFace(12, 20), valueForFace(15, 20)]),
      );
      expect(atk.ok).toBe(true);
      expect(atk.events.some((e) => e.kind === 'prompt:pushed')).toBe(true);

      // Live CampaignView for every non-GM viewer must contain ZERO occurrences of hidden attacker name/id
      for (const viewer of [
        { role: 'player' as const, heroId: 'hero-margo' },
        { role: 'player' as const, heroId: 'hero-vesper' },
        { role: 'player' as const, heroId: 'hero-garrick' },
        { role: 'player' as const },
      ]) {
        const view = projectCampaignForViewer(atk.campaign, viewer);
        const serialized = JSON.stringify(view);
        expect(serialized).not.toContain('Shadowed Balcony Lookout');
        expect(serialized).not.toContain('foe-hidden-lookout');

        const prompt = view.pendingPrompts.find((p) => p.kind === 'incoming_attack');
        expect(prompt).toBeDefined();
        if (prompt && prompt.kind === 'incoming_attack') {
          expect(prompt.attackerId).toBeNull();
          expect(prompt.attackerName).toBe('Unseen Attacker');
          expect(prompt.title).toContain('Unseen Attacker');
          for (const r of prompt.eligibleReactions) {
            expect(r.verdict).not.toContain('Shadowed Balcony Lookout');
            expect(r.summary).not.toContain('Shadowed Balcony Lookout');
          }
        }

        // Standalone live WS event projection must also redact hidden attacker everywhere
        for (const ev of atk.events) {
          const projected = projectDomainEventForViewer(ev, viewer, atk.campaign);
          if (projected) {
            const evJson = JSON.stringify(projected);
            expect(evJson).not.toContain('Shadowed Balcony Lookout');
            expect(evJson).not.toContain('foe-hidden-lookout');
          }
        }
      }

      // GM still sees the real attacker name on prompt and event
      const gmView = projectCampaignForViewer(atk.campaign, { role: 'gm' });
      const gmPrompt = gmView.pendingPrompts.find((p) => p.kind === 'incoming_attack');
      expect(gmPrompt?.title).toContain('Shadowed Balcony Lookout');

      // Garrick reacts with Sentinel against hidden attacker: player view must not leak attacker name
      const promptId = gmPrompt!.id;
      const sentinelRes = dispatchAction(
        atk.campaign,
        garrickActor,
        {
          type: 'prompt:respond',
          promptId,
          responderHeroId: 'hero-garrick',
          action: 'reaction',
          reactionId: 'sentinel',
        },
        rngFromValues([valueForFace(14, 20), valueForFace(6, 8)]),
      );
      expect(sentinelRes.ok).toBe(true);
      const margoAfter = projectCampaignForViewer(sentinelRes.campaign, { role: 'player', heroId: 'hero-margo' });
      expect(JSON.stringify(margoAfter)).not.toContain('Shadowed Balcony Lookout');
      expect(JSON.stringify(margoAfter)).not.toContain('foe-hidden-lookout');
      for (const ev of sentinelRes.events) {
        const pe = projectDomainEventForViewer(ev, { role: 'player', heroId: 'hero-margo' }, sentinelRes.campaign);
        if (pe) {
          expect(JSON.stringify(pe)).not.toContain('Shadowed Balcony Lookout');
          expect(JSON.stringify(pe)).not.toContain('foe-hidden-lookout');
        }
      }
    });

    it('isolates privateToTargets prompts & verdicts across eventLog, WS events, and mixed batch:execute', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      const canaryTitle = 'CANARY_PRIVATE_VESPER_PROMPT_9f3a';
      const canaryOption = 'CANARY_SECRET_PACT_OPTION_7c1d';

      // Push a private prompt for Vesper inside a mixed batch with a party narration
      const batch = dispatchAction(camp, gm, {
        type: 'batch:execute',
        commands: [
          { type: 'chronicle:narrate', text: 'Rain drums on the tavern roof.', visibility: 'party' },
          {
            type: 'prompt:push',
            prompt: {
              kind: 'choice',
              visibility: 'party',
              privateToTargets: true,
              title: canaryTitle,
              targetHeroIds: ['hero-vesper'],
              targetCombatantIds: ['hero-vesper'],
              eligibleReactions: [],
              options: [{ id: 'opt-accept', label: canaryOption }],
            },
          },
        ],
      });
      expect(batch.ok).toBe(true);
      const promptId = batch.campaign.pendingPrompts.find((p) => p.title === canaryTitle)!.id;

      // Non-target player (Margo) and spectator see ZERO trace in CampaignView OR live WS events
      for (const viewer of [{ role: 'player' as const, heroId: 'hero-margo' }, { role: 'player' as const }]) {
        expect(JSON.stringify(projectCampaignForViewer(batch.campaign, viewer))).not.toContain(canaryTitle);
        for (const ev of batch.events) {
          const pe = projectDomainEventForViewer(ev, viewer, batch.campaign);
          if (pe) expect(JSON.stringify(pe)).not.toContain(canaryTitle);
        }
      }

      // Target player (Vesper) DOES see the prompt and prompt:pushed event
      const vesperView = projectCampaignForViewer(batch.campaign, { role: 'player', heroId: 'hero-vesper' });
      expect(vesperView.pendingPrompts.some((p) => p.id === promptId && p.title === canaryTitle)).toBe(true);

      // Vesper responds -> non-target player still sees ZERO trace of option label or verdict!
      const resp = dispatchAction(batch.campaign, vesperActor, {
        type: 'prompt:respond',
        promptId,
        responderHeroId: 'hero-vesper',
        action: 'choose',
        choiceId: 'opt-accept',
      });
      expect(resp.ok).toBe(true);
      const margoAfter = projectCampaignForViewer(resp.campaign, { role: 'player', heroId: 'hero-margo' });
      expect(JSON.stringify(margoAfter)).not.toContain(canaryTitle);
      expect(JSON.stringify(margoAfter)).not.toContain(canaryOption);
      for (const ev of resp.events) {
        const pe = projectDomainEventForViewer(ev, { role: 'player', heroId: 'hero-margo' }, resp.campaign);
        expect(pe).toBeNull();
      }
    });

    it('unions whisper recipientHeroIds when multiple whispers run in one batch:execute', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      const res = dispatchAction(camp, gm, {
        type: 'batch:execute',
        commands: [
          { type: 'chronicle:narrate', text: 'Whisper for Margo', visibility: 'whisper', recipientHeroIds: ['hero-margo'] },
          { type: 'chronicle:narrate', text: 'Whisper for Vesper', visibility: 'whisper', recipientHeroIds: ['hero-vesper'] },
        ],
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.event?.visibility).toBe('whisper');
      expect(res.event?.recipientHeroIds).toEqual(expect.arrayContaining(['hero-margo', 'hero-vesper']));
    });

    it('never leaks hidden DC on saving_throw or skill_check resolution when dcVisible is false', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      const pushed = dispatchAction(camp, gm, {
        type: 'prompt:push',
        prompt: {
          kind: 'skill_check',
          visibility: 'party',
          title: 'Notice the Loose Floorboard',
          targetHeroIds: ['hero-margo'],
          targetCombatantIds: ['hero-margo'],
          eligibleReactions: [],
          skill: 'perception',
          ability: 'WIS',
          dc: 277,
          dcVisible: false,
        },
      });
      expect(pushed.ok).toBe(true);
      if (!pushed.ok) return;
      const promptId = pushed.data!.promptId as string;

      const resolved = dispatchAction(
        pushed.campaign,
        margoActor,
        {
          type: 'prompt:respond',
          promptId,
          responderHeroId: 'hero-margo',
          action: 'roll',
        },
        rngFromValues([valueForFace(10, 20)]),
      );
      expect(resolved.ok).toBe(true);
      // GM summary retains exact DC
      expect(resolved.summary).toContain('vs DC 277');

      // Player view and projected WS event must contain ZERO '277'
      const playerView = projectCampaignForViewer(resolved.campaign, { role: 'player', heroId: 'hero-margo' });
      expect(JSON.stringify(playerView)).not.toContain('277');
      for (const ev of resolved.events) {
        const pe = projectDomainEventForViewer(ev, { role: 'player', heroId: 'hero-margo' }, resolved.campaign);
        if (pe) expect(JSON.stringify(pe)).not.toContain('277');
      }
    });

    it('hides hidden-target attacks, hidden concentrating prompts, GM expired timed effects, hidden grapple/shove & mixed batch GM entries', () => {
      let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      // Give hidden lookout concentration + a GM-only timed effect expiring on Vesper's start of turn
      const setConc = dispatchAction(camp, gm, {
        type: 'combatant:mutate',
        combatantId: 'foe-hidden-lookout',
        concentration: { spellId: 'hunters-mark', spellName: 'CANARY_HIDDEN_SPELL_44a1' },
      });
      expect(setConc.ok).toBe(true);
      camp = setConc.campaign;

      // Mixed batch: party narration + GM effect + GM scene + hidden target damage + hidden grapple
      const mixed = dispatchAction(
        camp,
        gm,
        {
          type: 'batch:execute',
          commands: [
            { type: 'chronicle:narrate', text: 'The lanterns sway.', visibility: 'party' },
            {
              type: 'encounter:add_timed_effect',
              effect: {
                id: 'eff-gm-secret-curse',
                name: 'CANARY_GM_TIMED_EFFECT_8b2c',
                sourceId: 'foe-hidden-lookout',
                targetId: 'hero-vesper',
                visibility: 'gm',
                expiryTrigger: 'end_of_target_turn',
                remainingRounds: 0,
              },
            },
            {
              type: 'scene:create',
              scene: {
                id: 'scene-gm-vault',
                title: 'CANARY_GM_SCENE_TITLE_3d9e',
                description: 'Secret smugglers vault',
                mood: 'stealth',
                lightingTemp: 'cool',
                visibility: 'gm',
                spatial: { mode: 'theater', bands: {}, positions: {} },
              },
            },
            {
              type: 'scene:update',
              sceneId: 'scene-gm-vault',
              patch: { subtitle: 'Updated secret subtitle' },
            },
            {
              type: 'combat:resolve_attack',
              attackerId: 'foe-captain-vane',
              targetId: 'foe-hidden-lookout',
              toHitBonus: 20,
              damageFormula: '6',
              damageType: 'slashing',
            },
            {
              type: 'combat:resolve_check',
              combatantId: 'foe-captain-vane',
              checkKind: 'grapple',
              targetId: 'foe-hidden-lookout',
            },
          ],
        },
        rngFromValues([valueForFace(15, 20), valueForFace(12, 20), valueForFace(8, 20)]),
      );
      expect(mixed.ok).toBe(true);
      camp = mixed.campaign;

      // Advance turn so the GM timed effect expires on Vesper's turn end
      const adv = dispatchAction(camp, gm, { type: 'encounter:advance_turn' }, rngFromValues([0.5]));
      expect(adv.ok).toBe(true);
      const gmTurnEv = adv.events.find((e) => e.kind === 'combat:turn_advanced');
      expect(gmTurnEv && gmTurnEv.kind === 'combat:turn_advanced' ? gmTurnEv.expiredEffectNames : []).toContain(
        'CANARY_GM_TIMED_EFFECT_8b2c',
      );
      camp = adv.campaign;

      // Inspect projected view & projected events for Margo: ZERO canaries!
      const playerView = projectCampaignForViewer(camp, { role: 'player', heroId: 'hero-margo' });
      const blob = JSON.stringify(playerView);
      expect(blob).not.toContain('Shadowed Balcony Lookout');
      expect(blob).not.toContain('foe-hidden-lookout');
      expect(blob).not.toContain('CANARY_HIDDEN_SPELL_44a1');
      expect(blob).not.toContain('CANARY_GM_TIMED_EFFECT_8b2c');
      expect(blob).not.toContain('CANARY_GM_SCENE_TITLE_3d9e');

      for (const ev of [...mixed.events, ...adv.events]) {
        const pe = projectDomainEventForViewer(ev, { role: 'player', heroId: 'hero-margo' }, camp);
        if (pe) {
          const evBlob = JSON.stringify(pe);
          expect(evBlob).not.toContain('Shadowed Balcony Lookout');
          expect(evBlob).not.toContain('foe-hidden-lookout');
          expect(evBlob).not.toContain('CANARY_HIDDEN_SPELL_44a1');
          expect(evBlob).not.toContain('CANARY_GM_TIMED_EFFECT_8b2c');
        }
      }
    });
  });

  // =========================================================================
  // P0 Group 2 — Player Authorization, Reaction Eligibility & Spatial Guards
  // =========================================================================
  describe('P0 Group 2 — Auth, Reaction Eligibility & Spatial Guards', () => {
    it('rejects unauthorized prompt:respond on GM-only & other-hero private prompts with oracle-free error', () => {
      let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      camp = dispatchAction(camp, gm, {
        type: 'prompt:push',
        prompt: {
          id: 'prm-gm-only',
          kind: 'choice',
          visibility: 'gm',
          title: 'GM Secret Decision',
          targetHeroIds: [],
          targetCombatantIds: [],
          eligibleReactions: [],
          options: [{ id: 'a', label: 'A' }],
        },
      }).campaign;
      camp = dispatchAction(camp, gm, {
        type: 'prompt:push',
        prompt: {
          id: 'prm-margo-priv',
          kind: 'choice',
          visibility: 'party',
          privateToTargets: true,
          title: 'Margo Secret Choice',
          targetHeroIds: ['hero-margo'],
          targetCombatantIds: ['hero-margo'],
          eligibleReactions: [],
          options: [{ id: 'a', label: 'A' }],
        },
      }).campaign;

      const rGm = dispatchAction(camp, vesperActor, {
        type: 'prompt:respond',
        promptId: 'prm-gm-only',
        responderHeroId: 'hero-vesper',
        action: 'choose',
        choiceId: 'a',
      });
      const rPriv = dispatchAction(camp, vesperActor, {
        type: 'prompt:respond',
        promptId: 'prm-margo-priv',
        responderHeroId: 'hero-vesper',
        action: 'choose',
        choiceId: 'a',
      });
      const rMissing = dispatchAction(camp, vesperActor, {
        type: 'prompt:respond',
        promptId: 'prm-does-not-exist',
        responderHeroId: 'hero-vesper',
        action: 'choose',
        choiceId: 'a',
      });

      expect(rGm.ok).toBe(false);
      expect(rPriv.ok).toBe(false);
      expect(rMissing.ok).toBe(false);
      expect(rGm.campaign).toBe(camp);
      expect(rPriv.campaign).toBe(camp);
      if (!rGm.ok && !rPriv.ok && !rMissing.ok) {
        expect(rGm.error).toBe('Prompt not found.');
        expect(rPriv.error).toBe('Prompt not found.');
        expect(rMissing.error).toBe('Prompt not found.');
      }
    });

    it('blocks unearned reactions, cross-hero self reactions, and 0-slot spell reactions in prompt:respond', () => {
      let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      // Captain Vane hits Margo with melee slashing attack (pauseForReactions: true)
      const atk = dispatchAction(
        camp,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-captain-vane',
          targetId: 'hero-margo',
          actionId: 'corsair-sabre',
          toHitBonus: 12,
          damageFormula: '10',
          damageType: 'slashing',
          pauseForReactions: true,
        },
        rngFromValues([valueForFace(10, 20)]),
      );
      expect(atk.ok).toBe(true);
      camp = atk.campaign;
      const promptId = camp.pendingPrompts.find((p) => p.kind === 'incoming_attack')!.id;

      // 1. Fighter Garrick cannot invent Counterspell on a melee attack (even with allowOverride: true!)
      const garrickCheat = dispatchAction(camp, garrickActor, {
        type: 'prompt:respond',
        promptId,
        responderHeroId: 'hero-garrick',
        action: 'reaction',
        reactionId: 'counterspell',
        allowOverride: true,
      });
      expect(garrickCheat.ok).toBe(false);
      expect(garrickCheat.campaign).toBe(camp);

      // 2. Vesper cannot cast self-only Shield on an attack targeting Margo
      const vesperCheat = dispatchAction(camp, vesperActor, {
        type: 'prompt:respond',
        promptId,
        responderHeroId: 'hero-vesper',
        action: 'reaction',
        reactionId: 'shield',
      });
      expect(vesperCheat.ok).toBe(false);

      // 3. Margo cannot use Absorb Elements on slashing damage
      const aeCheat = dispatchAction(camp, margoActor, {
        type: 'prompt:respond',
        promptId,
        responderHeroId: 'hero-margo',
        action: 'reaction',
        reactionId: 'absorb-elements',
      });
      expect(aeCheat.ok).toBe(false);

      // 4. Drain all of Margo's spell slots -> Margo cannot cast free 0-slot Shield!
      let zeroSlotCamp = camp;
      for (const lv of [1, 2, 3]) {
        const cur = zeroSlotCamp.encounter!.combatants['hero-margo']!.spellcasting!.slots[String(lv)]?.cur ?? 0;
        if (cur > 0) {
          zeroSlotCamp = dispatchAction(zeroSlotCamp, gm, {
            type: 'combatant:mutate',
            combatantId: 'hero-margo',
            slotAdjust: { level: lv, delta: -cur },
          }).campaign;
        }
      }
      const freeShield = dispatchAction(zeroSlotCamp, margoActor, {
        type: 'prompt:respond',
        promptId,
        responderHeroId: 'hero-margo',
        action: 'reaction',
        reactionId: 'shield',
      });
      expect(freeShield.ok).toBe(false);
      expect(freeShield.campaign).toBe(zeroSlotCamp);

      // GM override on 0-slot Shield succeeds and emits a RuleWarning
      const gmOverrideShield = dispatchAction(zeroSlotCamp, gm, {
        type: 'prompt:respond',
        promptId,
        responderHeroId: 'hero-margo',
        action: 'reaction',
        reactionId: 'shield',
        allowOverride: true,
      });
      expect(gmOverrideShield.ok).toBe(true);
      expect(gmOverrideShield.warnings.some((w) => w.code === 'reaction-no-spell-slot')).toBe(true);
    });

    it('blocks player traversal across hidden edges & GM-only zones with zero zone-name or scene oracle', () => {
      let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      // Add a GM-only zone linked via a hidden edge, an unlinked GM-only zone, a party zone linked only by hidden edge, and a GM-only scene
      camp = dispatchAction(camp, gm, {
        type: 'batch:execute',
        commands: [
          {
            type: 'spatial:upsert_zone',
            zone: {
              id: 'zone-secret-tunnel',
              name: 'CANARY_SECRET_TUNNEL',
              elevation: -10,
              terrain: 'normal',
              light: 'darkness',
              pos: { x: 0.1, y: 0.1 },
              visibility: 'gm',
            },
          },
          {
            type: 'spatial:link_zones',
            edge: {
              id: 'edge-hidden-door',
              fromZoneId: 'zone-tavern-floor',
              toZoneId: 'zone-secret-tunnel',
              kind: 'open',
              bidirectional: true,
              hidden: true,
            },
          },
          {
            type: 'spatial:upsert_zone',
            zone: {
              id: 'zone-secret-vault',
              name: 'CANARY_SECRET_VAULT_NAME',
              elevation: -20,
              terrain: 'normal',
              light: 'darkness',
              pos: { x: 0.9, y: 0.9 },
              visibility: 'gm',
            },
          },
          {
            type: 'spatial:upsert_zone',
            zone: {
              id: 'zone-party-alcove',
              name: 'Hidden Alcove',
              elevation: 0,
              terrain: 'normal',
              light: 'dim',
              pos: { x: 0.8, y: 0.2 },
              visibility: 'party',
            },
          },
          {
            type: 'spatial:link_zones',
            edge: {
              id: 'edge-hidden-alcove',
              fromZoneId: 'zone-tavern-floor',
              toZoneId: 'zone-party-alcove',
              kind: 'open',
              bidirectional: true,
              hidden: true,
            },
          },
          {
            type: 'scene:create',
            scene: {
              id: 'scene-gm-only',
              title: 'CANARY_GM_SCENE',
              description: 'Secret',
              mood: 'stealth',
              lightingTemp: 'cool',
              visibility: 'gm',
              spatial: { mode: 'theater', bands: {}, positions: {} },
            },
          },
        ],
      }).campaign;

      // 1. Player cannot enter linked GM zone across hidden edge
      const enterGm = dispatchAction(camp, vesperActor, {
        type: 'spatial:move_combatant',
        move: { kind: 'move_to_zone', combatantId: 'hero-vesper', zoneId: 'zone-secret-tunnel' },
      });
      expect(enterGm.ok).toBe(false);
      if (!enterGm.ok) {
        expect(enterGm.error).not.toContain('CANARY_SECRET_TUNNEL');
        expect(enterGm.error).toBe('Zone "zone-secret-tunnel" does not exist.');
      }

      // 2. Unlinked GM zone produces identical error shape as nonexistent zone (zero zone-name oracle!)
      const probeVault = dispatchAction(camp, vesperActor, {
        type: 'spatial:move_combatant',
        move: { kind: 'move_to_zone', combatantId: 'hero-vesper', zoneId: 'zone-secret-vault' },
      });
      const probeFake = dispatchAction(camp, vesperActor, {
        type: 'spatial:move_combatant',
        move: { kind: 'move_to_zone', combatantId: 'hero-vesper', zoneId: 'zone-does-not-exist' },
      });
      expect(probeVault.ok).toBe(false);
      expect(probeFake.ok).toBe(false);
      if (!probeVault.ok && !probeFake.ok) {
        expect(probeVault.error).not.toContain('CANARY_SECRET_VAULT_NAME');
        expect(probeVault.error).toBe('Zone "zone-secret-vault" does not exist.');
        expect(probeFake.error).toBe('Zone "zone-does-not-exist" does not exist.');
      }

      // 3. Player cannot traverse a hidden edge even to a party-visible zone
      const viaHiddenEdge = dispatchAction(camp, vesperActor, {
        type: 'spatial:move_combatant',
        move: { kind: 'move_to_zone', combatantId: 'hero-vesper', zoneId: 'zone-party-alcove' },
      });
      expect(viaHiddenEdge.ok).toBe(false);

      // 4. Player cannot target a non-active GM scene (indistinguishable from missing scene)
      const gmSceneMove = dispatchAction(camp, vesperActor, {
        type: 'spatial:move_combatant',
        sceneId: 'scene-gm-only',
        move: { kind: 'set_band', combatantId: 'hero-vesper', band: 'far' },
      });
      const fakeSceneMove = dispatchAction(camp, vesperActor, {
        type: 'spatial:move_combatant',
        sceneId: 'scene-nonexistent',
        move: { kind: 'set_band', combatantId: 'hero-vesper', band: 'far' },
      });
      expect(gmSceneMove.ok).toBe(false);
      expect(fakeSceneMove.ok).toBe(false);
      if (!gmSceneMove.ok && !fakeSceneMove.ok) {
        expect(gmSceneMove.error).toBe('Scene not found.');
        expect(fakeSceneMove.error).toBe('Scene not found.');
      }
    });
  });

  // =========================================================================
  // P0 Group 3 — Post-Branch replayCommands() Seq / ID Parity
  // =========================================================================
  describe('P0 Group 3 — Post-Branch replayCommands() Parity', () => {
    it('preserves seq and generated prompt IDs across undo + branch so replayCommands achieves 100% deep equality', () => {
      const base = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      let c = base;

      // 4 initial steps (seq 1..4)
      for (let i = 1; i <= 4; i++) {
        c = dispatchAction(
          c,
          gm,
          { type: 'chronicle:narrate', text: `Beat ${i}` },
          undefined,
          { now: 1_700_000_000_000 + i * 1000 },
        ).campaign;
      }

      // JSON round-trip, undo 2 steps (cursor 2, lastEventSeq 4), redo 1 step (cursor 3)
      c = JSON.parse(JSON.stringify(c));
      c = undoCampaign(c, 2);
      c = redoCampaign(c, 1);
      expect(c.undoCursor).toBe(3);
      expect(c.lastEventSeq).toBe(4);

      // Branch: push prompt (seq = 5 -> id 'prm-5-1') then respond to 'prm-5-1' (seq = 6)
      const pushed = dispatchAction(
        c,
        gm,
        {
          type: 'prompt:push',
          prompt: {
            kind: 'choice',
            visibility: 'party',
            title: 'Branch Choice',
            targetHeroIds: ['hero-vesper'],
            targetCombatantIds: ['hero-vesper'],
            eligibleReactions: [],
            options: [{ id: 'left', label: 'Take Left Passage' }],
          },
        },
        undefined,
        { now: 1_700_000_010_000 },
      );
      expect(pushed.ok).toBe(true);
      if (!pushed.ok) return;
      const branchedPromptId = pushed.data!.promptId as string;
      expect(branchedPromptId).toBe('prm-5-1');

      const responded = dispatchAction(
        pushed.campaign,
        vesperActor,
        {
          type: 'prompt:respond',
          promptId: branchedPromptId,
          responderHeroId: 'hero-vesper',
          action: 'choose',
          choiceId: 'left',
        },
        undefined,
        { now: 1_700_000_011_000 },
      );
      expect(responded.ok).toBe(true);
      const finalCampaign = responded.campaign;
      expect(parseCampaign(finalCampaign).ok).toBe(true);

      const replayed = replayCommands(base, finalCampaign.eventLog);
      expect(replayed).toEqual(finalCampaign);
      expect(replayed.pendingPrompts.find((p) => p.id === branchedPromptId)?.status).toBe('resolved');
    });
  });

  // =========================================================================
  // P0 Group 4 — GM CampaignView Tooltip AC Access
  // =========================================================================
  describe('P0 Group 4 — GM CampaignView Tooltip AC Access', () => {
    it('exposes full auditable monster AC breakdown on GM CampaignView while keeping player views locked out', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      // Captain Vane has acVisible: false
      expect(camp.encounter!.combatants['foe-captain-vane']!.visibility.acVisible).toBe(false);

      const gmView = projectCampaignForViewer(camp, { role: 'gm' });
      const gmTerm = makeCampaignTermSource(() => gmView);
      const gmTip = gmTerm('combatant:foe-captain-vane:ac');
      expect(gmTip?.total).toBe('15');
      expect(gmTip?.tag).not.toBe('Unrevealed Defense');

      const playerView = projectCampaignForViewer(camp, { role: 'player', heroId: 'hero-margo' });
      const playerTerm = makeCampaignTermSource(() => playerView);
      const playerTip = playerTerm('combatant:foe-captain-vane:ac');
      expect(playerTip?.tag).toBe('Unrevealed Defense');
      expect(playerTip?.total).toBeUndefined();
      expect(JSON.stringify(playerTip)).not.toContain('15');
    });
  });

  // =========================================================================
  // P0 Group 5 — Roll20 attrNum Multi-Number String Fix
  // =========================================================================
  describe('P0 Group 5 — Roll20 Multi-Number String Parsing', () => {
    it('extracts first numeric token instead of concatenating digits in multi-number Roll20 attributes', () => {
      const rawRoll20 = {
        schema_version: 2,
        type: 'character',
        character: {
          name: 'Dorian Crest',
          attribs: [
            { name: 'class', current: 'Fighter', max: '' },
            { name: 'level', current: '5', max: '' },
            { name: 'strength', current: '16', max: '' },
            { name: 'dexterity', current: '14', max: '' },
            { name: 'constitution', current: '14', max: '' },
            { name: 'intelligence', current: '10', max: '' },
            { name: 'wisdom', current: '12', max: '' },
            { name: 'charisma', current: '10', max: '' },
            { name: 'hp', current: '44', max: '44' },
            { name: 'speed', current: '30 ft, climb 30 ft', max: '' },
            { name: 'ac', current: '16 (18 with shield)', max: '' },
            { name: 'weight', current: '175 lbs (79 kg)', max: '' },
            { name: 'gp', current: '1,250 gp', max: '' },
          ],
        },
      };

      const res = parseRoll20Character(rawRoll20);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(parseCharacter(res.character).ok).toBe(true);
      expect(res.character.identity.details.bodyWeightLb).toBe(175);
      const d = derive(res.character);
      expect(d.movement.walk).toBe(30);
      expect(d.ac.total.total).toBe(16);
      expect(d.load.bodyWeight).toBe(175);
      expect(d.load.totalGp).toBe(1250);
    });
  });

  // =========================================================================
  // P0 Group 6 — Core 5e Combat Rules, Encounter Turn-Index & State Sync
  // =========================================================================
  describe('P0 Group 6 — 5e Combat Rules, Turn-Index & Sync', () => {
    it('pushes ConcentrationSavePrompt, applies Absorb Elements resistance to subsequent hits, and breaks concentration at 0 HP on reaction paths', () => {
      let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      const margoStartHp = camp.encounter!.combatants['hero-margo']!.hp;

      // 1. Scorching Ray #1 (14 fire, pauseForReactions: true) -> Margo uses Absorb Elements -> 7 dmg + ConcentrationSavePrompt!
      const ray1 = dispatchAction(
        camp,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-goblin-hexer',
          targetId: 'hero-margo',
          actionId: 'scorching-ray',
          toHitBonus: 18,
          damageFormula: '14',
          damageType: 'fire',
          pauseForReactions: true,
        },
        rngFromValues([valueForFace(15, 20)]),
      );
      expect(ray1.ok).toBe(true);
      if (!ray1.ok) return;
      const ray1PromptId = ray1.data?.promptIds ? (ray1.data.promptIds as string[])[0]! : '';

      const ae = dispatchAction(ray1.campaign, margoActor, {
        type: 'prompt:respond',
        promptId: ray1PromptId,
        responderHeroId: 'hero-margo',
        action: 'reaction',
        reactionId: 'absorb-elements',
      });
      expect(ae.ok).toBe(true);
      expect(ae.campaign.encounter!.combatants['hero-margo']!.hp).toBe(margoStartHp - 7);
      // Permanent damageResistances NOT polluted; temporary resistance lives in timedEffects
      expect(ae.campaign.encounter!.combatants['hero-margo']!.damageResistances).toEqual([]);
      expect(activeEffectResistances(ae.campaign.encounter!.timedEffects, 'hero-margo').some((r) => r.type === 'fire')).toBe(true);
      // ConcentrationSavePrompt WAS pushed AND prompt:pushed event emitted!
      const concPrompt = ae.campaign.pendingPrompts.find(
        (p) => p.kind === 'concentration_save' && p.status === 'open',
      );
      expect(concPrompt).toBeDefined();
      expect(ae.events.some((e) => e.kind === 'prompt:pushed' && e.promptKind === 'concentration_save')).toBe(true);

      // 2. Scorching Ray #2 (10 fire) before Margo's next turn -> STILL resisted to 5 dmg!
      const ray2 = dispatchAction(
        ae.campaign,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-goblin-hexer',
          targetId: 'hero-margo',
          actionId: 'scorching-ray',
          toHitBonus: 18,
          damageFormula: '10',
          damageType: 'fire',
        },
        rngFromValues([valueForFace(15, 20)]),
      );
      expect(ray2.ok).toBe(true);
      expect(ray2.campaign.encounter!.combatants['hero-margo']!.hp).toBe(margoStartHp - 7 - 5);

      // 3. Lethal Absorb Elements hit drops Margo to 0 HP -> breakConcentration drops Web & frees Cutthroat!
      const lethalRay = dispatchAction(
        camp,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-goblin-hexer',
          targetId: 'hero-margo',
          actionId: 'scorching-ray',
          toHitBonus: 18,
          damageFormula: '100',
          damageType: 'fire',
          pauseForReactions: true,
        },
        rngFromValues([valueForFace(15, 20)]),
      );
      expect(lethalRay.ok).toBe(true);
      if (!lethalRay.ok) return;
      const lethalPromptId = (lethalRay.data!.promptIds as string[])[0]!;
      const lethalAe = dispatchAction(lethalRay.campaign, margoActor, {
        type: 'prompt:respond',
        promptId: lethalPromptId,
        responderHeroId: 'hero-margo',
        action: 'reaction',
        reactionId: 'absorb-elements',
      });
      expect(lethalAe.ok).toBe(true);
      expect(lethalAe.campaign.encounter!.combatants['hero-margo']!.hp).toBe(0);
      expect(lethalAe.campaign.encounter!.combatants['hero-margo']!.concentration).toBeNull();
      expect(lethalAe.campaign.encounter!.timedEffects.some((e) => e.id === 'eff-margo-web')).toBe(false);
      expect(lethalAe.campaign.encounter!.combatants['foe-cutthroat-1']!.conditions).not.toContain('restrained');
    });

    it('preserves isMagical weapon qualifiers in Sentinel reaction damage path', () => {
      let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      // Grant Margo nonmagical slashing immunity
      camp = {
        ...camp,
        encounter: {
          ...camp.encounter!,
          combatants: {
            ...camp.encounter!.combatants,
            'hero-margo': {
              ...camp.encounter!.combatants['hero-margo']!,
              damageImmunities: [{ type: 'slashing', qualifier: 'nonmagical', label: 'Nonmagical Slashing Immunity' }],
            },
          },
        },
      };
      const margoHpBefore = camp.encounter!.combatants['hero-margo']!.hp;

      const hit = dispatchAction(
        camp,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-captain-vane',
          targetId: 'hero-margo',
          attackName: '+1 Sabre',
          attackKind: 'melee',
          toHitBonus: 15,
          damageFormula: '10',
          damageType: 'slashing',
          isMagical: true,
          pauseForReactions: true,
        },
        rngFromValues([valueForFace(12, 20)]),
      );
      expect(hit.ok).toBe(true);
      if (!hit.ok) return;
      const promptId = (hit.data!.promptIds as string[])[0]!;

      const sent = dispatchAction(
        hit.campaign,
        garrickActor,
        {
          type: 'prompt:respond',
          promptId,
          responderHeroId: 'hero-garrick',
          action: 'reaction',
          reactionId: 'sentinel',
        },
        rngFromValues([valueForFace(10, 20), valueForFace(5, 8)]),
      );
      expect(sent.ok).toBe(true);
      // Magical slashing MUST bypass nonmagical slashing immunity and deal 10 damage!
      expect(sent.campaign.encounter!.combatants['hero-margo']!.hp).toBe(margoHpBefore - 10);
    });

    it('uses IncomingAttackPrompt.toHitBonus and lower-of-two roll in Silvery Barbs', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      const garrickAc = effectiveAc(camp.encounter!.combatants['hero-garrick']!).total; // 19
      const garrickHp = camp.encounter!.combatants['hero-garrick']!.hp;

      // Custom attack with toHitBonus: +12; d20=8 -> total 20 (>= AC 19, HIT)
      const atk = dispatchAction(
        camp,
        gm,
        {
          type: 'combat:resolve_attack',
          attackerId: 'foe-captain-vane',
          targetId: 'hero-garrick',
          attackName: 'Custom Heavy Strike',
          attackKind: 'melee',
          toHitBonus: 12,
          damageFormula: '10',
          damageType: 'slashing',
          pauseForReactions: true,
        },
        rngFromValues([valueForFace(8, 20)]),
      );
      expect(atk.ok).toBe(true);
      const prompt = atk.campaign.pendingPrompts.find((p) => p.kind === 'incoming_attack')!;
      expect(prompt.kind === 'incoming_attack' ? prompt.toHitBonus : undefined).toBe(12);

      // Silvery Barbs reroll d20=10 -> 10 + 12 = 22, lower of (20, 22) = 20 >= AC 19 -> STILL HITS!
      const sbStillHits = dispatchAction(
        atk.campaign,
        margoActor,
        {
          type: 'prompt:respond',
          promptId: prompt.id,
          responderHeroId: 'hero-margo',
          action: 'reaction',
          reactionId: 'silvery-barbs',
        },
        rngFromValues([valueForFace(10, 20)]),
      );
      expect(sbStillHits.ok).toBe(true);
      expect(sbStillHits.summary).toContain('20 still hits');
      expect(sbStillHits.campaign.encounter!.combatants['hero-garrick']!.hp).toBe(garrickHp - 10);

      // If reroll is lower (d20=5 -> 5 + 12 = 17 < AC 19), Silvery Barbs flips to MISS!
      const sbMiss = dispatchAction(
        atk.campaign,
        margoActor,
        {
          type: 'prompt:respond',
          promptId: prompt.id,
          responderHeroId: 'hero-margo',
          action: 'reaction',
          reactionId: 'silvery-barbs',
        },
        rngFromValues([valueForFace(5, 20)]),
      );
      expect(sbMiss.ok).toBe(true);
      expect(sbMiss.summary).toContain(`17 vs AC ${garrickAc} -> MISS!`);
      expect(sbMiss.campaign.encounter!.combatants['hero-garrick']!.hp).toBe(garrickHp);
    });

    it('absorbs Temp HP before 0-HP death saves and stabilizes PCs knocked out non-lethally (2014 PHB p. 198)', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      const baseGarrick = camp.encounter!.combatants['hero-garrick']!;

      // 1. PC at 0 HP with 10 Temp HP takes 6 damage -> Temp HP absorbs all 6, 0 death save failures!
      const downedWithTemp = {
        ...baseGarrick,
        hp: 0,
        tempHp: 10,
        conditions: ['unconscious' as const],
        deathSaves: { successes: 0, failures: 0, stable: false, dead: false },
      };
      const soaked = applyDamageToCombatant(downedWithTemp, { amount: 6, damageType: 'slashing' });
      expect(soaked.tempAbsorbed).toBe(6);
      expect(soaked.combatant.tempHp).toBe(4);
      expect(soaked.deathSaveFailuresAdded).toBe(0);
      expect(soaked.combatant.deathSaves.failures).toBe(0);

      // 2. Partial Temp HP soak (4 Temp HP vs 6 dmg -> 2 remaining -> 1 death save failure)
      const partial = applyDamageToCombatant(
        { ...downedWithTemp, tempHp: 4 },
        { amount: 6, damageType: 'slashing' },
      );
      expect(partial.tempAbsorbed).toBe(4);
      expect(partial.combatant.tempHp).toBe(0);
      expect(partial.deathSaveFailuresAdded).toBe(1);
      expect(partial.combatant.deathSaves.failures).toBe(1);

      // 3. Non-lethal knockout on a PC stabilizes them immediately (PHB p. 198)
      const nonLethal = applyDamageToCombatant(baseGarrick, {
        amount: 200,
        damageType: 'bludgeoning',
        nonLethal: true,
      });
      expect(nonLethal.combatant.hp).toBe(0);
      expect(nonLethal.instantDeath).toBe(false);
      expect(nonLethal.combatant.deathSaves.dead).toBe(false);
      expect(nonLethal.combatant.deathSaves.stable).toBe(true);
      expect(nonLethal.combatant.conditions).toContain('unconscious');
    });

    it('preserves active turnIndex on addCombatantToEncounter and prunes orphaned conditions on removeCombatantFromEncounter', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
      let enc = camp.encounter!;
      // Active combatant starts as Vesper (init 20, turnIndex 0)
      expect(enc.order[enc.turnIndex]?.combatantId).toBe('hero-vesper');

      // Spawn a fast reinforcement at initiative 25 -> Vesper must STILL be the active turn!
      const fastReinforcementStatblock: MonsterStatblock = {
        id: 'harbor-assassin',
        name: 'Harbor Assassin',
        size: 'medium',
        creatureType: 'humanoid',
        cr: 2,
        xp: 450,
        ac: 15,
        hp: 25,
        speed: { walk: 30 },
        abilities: { STR: 10, DEX: 18, CON: 12, INT: 12, WIS: 12, CHA: 10 },
        actions: [],
      };
      const reinforcement = combatantFromStatblock(fastReinforcementStatblock, { id: 'foe-fast-1', side: 'hostile' });
      enc = addCombatantToEncounter(enc, reinforcement, { initiative: 25 });
      expect(enc.order[0]?.combatantId).toBe('foe-fast-1');
      expect(enc.order[enc.turnIndex]?.combatantId).toBe('hero-vesper');
      expect(enc.turnIndex).toBe(1);

      // Removing Margo removes eff-margo-web AND prunes 'restrained' off foe-cutthroat-1!
      expect(enc.combatants['foe-cutthroat-1']!.conditions).toContain('restrained');
      enc = removeCombatantFromEncounter(enc, 'hero-margo');
      expect(enc.timedEffects.some((e) => e.id === 'eff-margo-web')).toBe(false);
      expect(enc.combatants['foe-cutthroat-1']!.conditions).not.toContain('restrained');
    });

    it('syncs maxHp increases to hero.vitals.hp and preserves Margo half cover & total cover across party:character_command', () => {
      const camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });

      // 1. Tavern Ambush Margo starts with hero.combat.cover === 2 matching combatant cover === 'half'
      expect(camp.party['hero-margo']!.combat.cover).toBe(2);
      expect(camp.encounter!.combatants['hero-margo']!.cover).toBe('half');
      const margoAcBefore = effectiveAc(camp.encounter!.combatants['hero-margo']!).total;

      // Dispatching unrelated character command preserves Margo's half cover & effective AC
      const insp = dispatchAction(camp, margoActor, {
        type: 'party:character_command',
        heroId: 'hero-margo',
        commandName: 'setInspiration',
        args: { on: true },
      });
      expect(insp.ok).toBe(true);
      expect(insp.campaign.encounter!.combatants['hero-margo']!.cover).toBe('half');
      expect(effectiveAc(insp.campaign.encounter!.combatants['hero-margo']!).total).toBe(margoAcBefore);

      // 2. Total cover is preserved across syncHeroToCombatant
      const setTotal = dispatchAction(insp.campaign, gm, {
        type: 'combatant:mutate',
        combatantId: 'hero-margo',
        cover: 'total',
      });
      expect(setTotal.ok).toBe(true);
      expect(setTotal.campaign.encounter!.combatants['hero-margo']!.cover).toBe('total');
      const afterCmd = dispatchAction(setTotal.campaign, margoActor, {
        type: 'party:character_command',
        heroId: 'hero-margo',
        commandName: 'setInspiration',
        args: { on: false },
      });
      expect(afterCmd.ok).toBe(true);
      expect(afterCmd.campaign.encounter!.combatants['hero-margo']!.cover).toBe('total');

      // 3. Raising maxHp & hp via combatant:mutate (e.g. Aid) updates hero.vitals.maxHp BEFORE clamping hp
      const aid = dispatchAction(camp, gm, {
        type: 'combatant:mutate',
        combatantId: 'hero-margo',
        setMaxHp: 45,
        setHp: 45,
      });
      expect(aid.ok).toBe(true);
      expect(aid.campaign.encounter!.combatants['hero-margo']!.maxHp).toBe(45);
      expect(aid.campaign.encounter!.combatants['hero-margo']!.hp).toBe(45);
      expect(aid.campaign.party['hero-margo']!.vitals.maxHp).toBe(45);
      expect(aid.campaign.party['hero-margo']!.vitals.hp).toBe(45);
    });
  });
});
