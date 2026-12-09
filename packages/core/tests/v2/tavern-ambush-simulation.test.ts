import { describe, expect, it } from 'vitest';
import {
  createTavernAmbushCampaign,
  dispatchAction,
  effectiveAc,
  estimateHitOdds,
  makeCampaignTermSource,
  parseCampaign,
  parseCharacter,
  projectCampaignForViewer,
  redoCampaign,
  rngFromValues,
  undoCampaign,
  valueForFace,
} from '../../src';

describe('Tavern Ambush Demo — Full 2-Round Live Combat Simulation', () => {
  it('forges a 100% deterministic, Zod-valid Schema v4 Tavern Ambush campaign with 3 authentic Lv 5 heroes', () => {
    const a = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
    const b = createTavernAmbushCampaign({ now: 1_700_000_000_000 });

    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(parseCampaign(a).ok).toBe(true);

    for (const hero of Object.values(a.party)) {
      expect(parseCharacter(hero).ok).toBe(true);
      expect(hero.level).toBe(5);
    }

    // Verify key hero traits
    const garrickC = a.encounter!.combatants['hero-garrick']!;
    const margoC = a.encounter!.combatants['hero-margo']!;
    const vesperC = a.encounter!.combatants['hero-vesper']!;

    expect(garrickC.shieldHeld).toBe(true);
    expect(garrickC.reactionAbilities).toContain('protection');
    expect(garrickC.reactionAbilities).toContain('sentinel');

    expect(margoC.concentration?.spellId).toBe('web');
    expect(margoC.reactionAbilities).toEqual(
      expect.arrayContaining(['shield', 'absorb-elements', 'counterspell', 'silvery-barbs']),
    );

    expect(vesperC.reactionAbilities).toContain('uncanny-dodge');
    expect(vesperC.hasFancyFootwork).toBe(true);
  });

  it('plays 2 full rounds: NPC narration, hover hit-%, Nat 1 miss VFX, Standee hits/crits, Cooperative Reaction Surge, Concentration auto-DC, zone moves & Recharge', () => {
    let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
    const gm = { role: 'gm' as const, name: 'DM' };
    const aiGm = { role: 'ai-gm' as const, name: 'AI-GM' };
    const vesper = { role: 'player' as const, heroId: 'hero-vesper' };
    const margo = { role: 'player' as const, heroId: 'hero-margo' };
    const garrick = { role: 'player' as const, heroId: 'hero-garrick' };

    // 1. Live NPC Hades Dialogue broadcast
    const narrateRes = dispatchAction(camp, aiGm, {
      type: 'chronicle:narrate',
      npcId: 'npc-brenna',
      text: 'Watch the rafters — there is a hexer up on the balcony!',
      mood: 'alarmed',
    });
    expect(narrateRes.ok).toBe(true);
    expect(narrateRes.events[0]?.kind).toBe('cinema:dialogue');
    camp = narrateRes.campaign;

    // 2. Hover live hit-% preview: Vesper (+1 Rapier) vs revealed Red-Sash Cutthroat (AC 12)
    const vesperView = projectCampaignForViewer(camp, { role: 'player', heroId: 'hero-vesper' });
    const cutthroatAc = vesperView.encounter!.combatants['foe-cutthroat-1']!.ac!.total;
    expect(cutthroatAc).toBe(12);
    const odds = estimateHitOdds({ toHitBonus: 8, targetAc: cutthroatAc, mode: 'advantage' }); // Cutthroat is Restrained by Web!
    expect(odds.neededRoll).toBe(4);
    expect(odds.hitPercent).toBe(97.8);

    // 3. Round 1 — Vesper strikes Cutthroat (Standee-to-Standee HIT receipt) & steps onto Upper Balcony with Fancy Footwork (0 OA!)
    const vesperAtk = dispatchAction(
      camp,
      vesper,
      {
        type: 'combat:resolve_attack',
        attackerId: 'hero-vesper',
        targetId: 'foe-cutthroat-1',
        attackName: '+1 Rapier',
        toHitBonus: 8,
        damageFormula: '1d8+5',
        damageType: 'piercing',
        isMagical: true,
      },
      // Restrained grants Advantage -> rolls 2d20 (11, 16 -> kept 16 + 8 = 24 >= 12) + 1d8 (7 + 5 = 12 piercing)
      rngFromValues([valueForFace(11, 20), valueForFace(16, 20), valueForFace(7, 8)]),
    );
    expect(vesperAtk.ok).toBe(true);
    const vReceipt = vesperAtk.events.find((e) => e.kind === 'combat:attack');
    expect(vReceipt && vReceipt.kind === 'combat:attack').toBe(true);
    if (vReceipt && vReceipt.kind === 'combat:attack') {
      expect(vReceipt.attackerId).toBe('hero-vesper');
      expect(vReceipt.targetId).toBe('foe-cutthroat-1');
      expect(vReceipt.isHit).toBe(true);
      expect(vReceipt.damagePopped).toBe(12);
      expect(vReceipt.vfxSignature).toBe('melee');
    }
    camp = vesperAtk.campaign;

    const vesperMove = dispatchAction(camp, vesper, {
      type: 'spatial:move_combatant',
      move: { kind: 'move_to_zone', combatantId: 'hero-vesper', zoneId: 'zone-upper-balcony' },
    });
    expect(vesperMove.ok).toBe(true);
    const moveEv = vesperMove.events.find((e) => e.kind === 'spatial:moved');
    expect(moveEv && moveEv.kind === 'spatial:moved' ? moveEv.opportunityAttackProvokers : null).toEqual([]);
    camp = vesperMove.campaign;

    // 4. Nat 1 Miss MUST emit vfxSignature === 'miss' (NEVER hit lightning!)
    const nat1Out = dispatchAction(
      camp,
      gm,
      {
        type: 'combat:resolve_attack',
        attackerId: 'foe-goblin-hexer',
        targetId: 'hero-garrick',
        actionId: 'fire-bolt',
      },
      rngFromValues([valueForFace(1, 20)]),
    );
    expect(nat1Out.ok).toBe(true);
    const missEv = nat1Out.events.find((e) => e.kind === 'combat:attack');
    expect(missEv && missEv.kind === 'combat:attack').toBe(true);
    if (missEv && missEv.kind === 'combat:attack') {
      expect(missEv.isMiss).toBe(true);
      expect(missEv.isNat1).toBe(true);
      expect(missEv.damagePopped).toBe(0);
      expect(missEv.vfxSignature).toBe('miss');
    }
    camp = nat1Out.campaign;

    // 5. Captain Vane attacks Margo with `pauseForReactions: true` -> Cooperative Reaction Surge!
    const margoBaseAc = effectiveAc(camp.encounter!.combatants['hero-margo']!).total; // includes half cover (+2)
    // Roll exact hit that Shield (+5) will turn into a MISS: attackTotal = margoBaseAc + 2
    const targetD20 = Math.max(2, Math.min(19, margoBaseAc + 2 - 5));
    const vaneStrike = dispatchAction(
      camp,
      aiGm,
      {
        type: 'combat:resolve_attack',
        attackerId: 'foe-captain-vane',
        targetId: 'hero-margo',
        actionId: 'corsair-sabre',
        pauseForReactions: true,
      },
      rngFromValues([valueForFace(targetD20, 20), valueForFace(5, 6)]),
    );
    expect(vaneStrike.ok).toBe(true);
    const surgeReceipt = vaneStrike.events.find((e) => e.kind === 'combat:attack');
    expect(surgeReceipt && surgeReceipt.kind === 'combat:attack' && surgeReceipt.promptId).toBeTruthy();
    const promptId = surgeReceipt && surgeReceipt.kind === 'combat:attack' ? surgeReceipt.promptId! : '';
    camp = vaneStrike.campaign;

    // Margo triggers Shield reaction -> AC jumps +5 -> turns hit into MISS (0 HP lost!)
    const margoHpBefore = camp.encounter!.combatants['hero-margo']!.hp;
    const shieldRes = dispatchAction(camp, margo, {
      type: 'prompt:respond',
      promptId,
      responderHeroId: 'hero-margo',
      action: 'reaction',
      reactionId: 'shield',
    });
    expect(shieldRes.ok).toBe(true);
    expect(shieldRes.summary).toContain('MISS!');
    expect(shieldRes.campaign.encounter!.combatants['hero-margo']!.hp).toBe(margoHpBefore);
    expect(shieldRes.campaign.encounter!.combatants['hero-margo']!.economy.reactionUsed).toBe(true);
    camp = shieldRes.campaign;

    // Verify CK3 tooltip reflects Margo's Shield +5 AC live!
    const margoTip = makeCampaignTermSource(() => camp)('combatant:hero-margo:ac');
    expect(margoTip?.total).toBe(String(margoBaseAc + 5));

    // 6. Goblin Hexer hits Margo with a big Scorching Ray (24 fire dmg) -> Concentration Auto-DC = 12!
    const dmgMargo = dispatchAction(camp, gm, {
      type: 'combatant:mutate',
      combatantId: 'hero-margo',
      damage: { amount: 24, damageType: 'fire' },
    });
    expect(dmgMargo.ok).toBe(true);
    const concPrompt = dmgMargo.campaign.pendingPrompts.find(
      (p) => p.kind === 'concentration_save' && p.status === 'open',
    );
    expect(concPrompt && concPrompt.kind === 'concentration_save' ? concPrompt.dc : 0).toBe(12);
    camp = dmgMargo.campaign;

    // Margo fails Concentration save (rolls 2, 3 with War Caster Advantage + 2 CON = 5 < DC 12) -> Web drops & Cutthroat freed!
    const concFail = dispatchAction(
      camp,
      margo,
      {
        type: 'prompt:respond',
        promptId: concPrompt!.id,
        responderHeroId: 'hero-margo',
        action: 'roll',
      },
      rngFromValues([valueForFace(2, 20), valueForFace(3, 20)]),
    );
    expect(concFail.ok).toBe(true);
    expect(concFail.campaign.encounter!.combatants['hero-margo']!.concentration).toBeNull();
    expect(concFail.campaign.party['hero-margo']!.combat.concentration).toBeNull();
    expect(concFail.campaign.encounter!.combatants['foe-cutthroat-1']!.conditions).not.toContain('restrained');
    camp = concFail.campaign;

    // 7. Spend Captain Vane's Flash-Flask & advance through the rest of Round 1 into Round 2 -> Recharge 5-6 triggers!
    camp = dispatchAction(camp, gm, {
      type: 'combatant:mutate',
      combatantId: 'foe-captain-vane',
      spendRecharge: 'flash-flask',
    }).campaign;

    // Advance all 7 slots of Round 1 -> Round 2 (when Captain Vane's turn arrives in Round 2, feed die roll 6 to recharge!)
    let rechargedInRound2 = false;
    for (let i = 0; i < 10; i++) {
      const adv = dispatchAction(camp, gm, { type: 'encounter:advance_turn' }, rngFromValues([valueForFace(6, 6)]));
      expect(adv.ok).toBe(true);
      camp = adv.campaign;
      const turnEv = adv.events.find((e) => e.kind === 'combat:turn_advanced');
      if (turnEv && turnEv.kind === 'combat:turn_advanced' && turnEv.rechargeRolls.some((r) => r.recharged)) {
        rechargedInRound2 = true;
      }
      if (camp.encounter!.round >= 2 && camp.encounter!.order[camp.encounter!.turnIndex]?.combatantId === 'hero-margo') {
        break;
      }
    }
    expect(camp.encounter!.round).toBe(2);
    expect(rechargedInRound2).toBe(true);
    // Shield timed effect expired automatically at start of Margo's Round 2 turn!
    expect(camp.encounter!.timedEffects.some((e) => e.name.includes('Shield'))).toBe(false);

    // 8. Round 2 — Garrick lands a Critical Hit on Captain Vane (hitStop === true, vfxSignature === 'crit')
    // Then 1-step Undo reverts the crit and Redo restores it!
    const beforeCritHp = camp.encounter!.combatants['foe-captain-vane']!.hp;
    const critOut = dispatchAction(
      camp,
      garrick,
      {
        type: 'combat:resolve_attack',
        attackerId: 'hero-garrick',
        targetId: 'foe-captain-vane',
        attackName: 'Longsword',
        toHitBonus: 7,
        damageFormula: '1d8+4',
        damageType: 'slashing',
      },
      rngFromValues([valueForFace(20, 20), valueForFace(6, 8), valueForFace(7, 8)]),
    );
    expect(critOut.ok).toBe(true);
    const critEv = critOut.events.find((e) => e.kind === 'combat:attack');
    expect(critEv && critEv.kind === 'combat:attack').toBe(true);
    if (critEv && critEv.kind === 'combat:attack') {
      expect(critEv.isCrit).toBe(true);
      expect(critEv.vfxSignature).toBe('crit');
      expect(critEv.hitStop).toBe(true);
      expect(critEv.damagePopped).toBe(17); // 6 + 7 + 4
    }
    expect(critOut.campaign.encounter!.combatants['foe-captain-vane']!.hp).toBe(beforeCritHp - 17);

    // 1-step Undo & Redo
    const reverted = undoCampaign(critOut.campaign, 1);
    expect(reverted.encounter!.combatants['foe-captain-vane']!.hp).toBe(beforeCritHp);
    const restored = redoCampaign(reverted, 1);
    expect(restored.encounter!.combatants['foe-captain-vane']!.hp).toBe(beforeCritHp - 17);
  });

  it('handles auto-numbered spawns, total-cover miss VFX, loot grant/transfer auth, scene shifts, and Uncanny Dodge / Absorb Elements reactions', () => {
    let camp = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
    const gm = { role: 'gm' as const };
    const vesper = { role: 'player' as const, heroId: 'hero-vesper' };
    const margo = { role: 'player' as const, heroId: 'hero-margo' };

    // 1. Auto-numbered encounter spawn (count: 2 -> "Corsair Deckhand 1", "Corsair Deckhand 2")
    const spawnRes = dispatchAction(
      camp,
      gm,
      {
        type: 'encounter:spawn',
        namePrefix: 'Corsair Deckhand',
        count: 2,
        zoneId: 'zone-tavern-floor',
        statblock: {
          id: 'deckhand',
          name: 'Deckhand',
          size: 'medium',
          creatureType: 'humanoid',
          cr: 0.125,
          xp: 25,
          ac: 12,
          hp: 11,
          speed: { walk: 30 },
          abilities: { STR: 11, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 },
        },
        rollInitiative: true,
      },
      rngFromValues([valueForFace(10, 20), valueForFace(14, 20)]),
    );
    expect(spawnRes.ok).toBe(true);
    if (!spawnRes.ok) return;
    const spawnedIds = (spawnRes.data?.spawnedIds as string[]) ?? [];
    expect(spawnedIds).toHaveLength(2);
    expect(spawnRes.campaign.encounter!.combatants[spawnedIds[0]!]?.name).toBe('Corsair Deckhand 1');
    expect(spawnRes.campaign.encounter!.combatants[spawnedIds[1]!]?.name).toBe('Corsair Deckhand 2');
    camp = spawnRes.campaign;

    // 2. Total Cover forces auto-miss even on a Natural 20 with vfxSignature === 'miss'
    camp = dispatchAction(camp, gm, {
      type: 'spatial:move_combatant',
      move: { kind: 'set_cover', combatantId: 'hero-margo', cover: 'total' },
    }).campaign;
    const blockedAtk = dispatchAction(
      camp,
      gm,
      { type: 'combat:resolve_attack', attackerId: 'foe-goblin-hexer', targetId: 'hero-margo', actionId: 'fire-bolt' },
      rngFromValues([valueForFace(20, 20)]),
    );
    expect(blockedAtk.ok).toBe(true);
    const blockedEv = blockedAtk.events.find((e) => e.kind === 'combat:attack');
    expect(blockedEv && blockedEv.kind === 'combat:attack' && blockedEv.isMiss).toBe(true);
    expect(blockedEv && blockedEv.kind === 'combat:attack' && blockedEv.vfxSignature).toBe('miss');
    camp = dispatchAction(camp, gm, {
      type: 'spatial:move_combatant',
      move: { kind: 'set_cover', combatantId: 'hero-margo', cover: 'none' },
    }).campaign;

    // 3. Uncanny Dodge halves incoming melee attack damage on Vesper via prompt:respond
    const hitVesper = dispatchAction(
      camp,
      gm,
      {
        type: 'combat:resolve_attack',
        attackerId: 'foe-captain-vane',
        targetId: 'hero-vesper',
        actionId: 'corsair-sabre',
        toHitBonus: 15,
        damageFormula: '16',
        damageType: 'slashing',
        pauseForReactions: true,
      },
      rngFromValues([valueForFace(12, 20)]),
    );
    expect(hitVesper.ok).toBe(true);
    if (!hitVesper.ok) return;
    const udPromptId = (hitVesper.data?.promptIds as string[])?.[0]!;
    const vHpBefore = hitVesper.campaign.encounter!.combatants['hero-vesper']!.hp;
    const udRes = dispatchAction(hitVesper.campaign, vesper, {
      type: 'prompt:respond',
      promptId: udPromptId,
      responderHeroId: 'hero-vesper',
      action: 'reaction',
      reactionId: 'uncanny-dodge',
    });
    expect(udRes.ok).toBe(true);
    expect(udRes.campaign.encounter!.combatants['hero-vesper']!.hp).toBe(vHpBefore - 8); // 16 halved to 8!
    camp = udRes.campaign;

    // 4. Absorb Elements halves incoming fire damage on Margo via prompt:respond
    const fireMargo = dispatchAction(
      camp,
      gm,
      {
        type: 'combat:resolve_attack',
        attackerId: 'foe-goblin-hexer',
        targetId: 'hero-margo',
        actionId: 'scorching-ray',
        toHitBonus: 15,
        damageFormula: '14',
        damageType: 'fire',
        pauseForReactions: true,
      },
      rngFromValues([valueForFace(12, 20)]),
    );
    expect(fireMargo.ok).toBe(true);
    if (!fireMargo.ok) return;
    const aePromptId = (fireMargo.data?.promptIds as string[])?.[0]!;
    const mHpBefore = fireMargo.campaign.encounter!.combatants['hero-margo']!.hp;
    const aeRes = dispatchAction(fireMargo.campaign, margo, {
      type: 'prompt:respond',
      promptId: aePromptId,
      responderHeroId: 'hero-margo',
      action: 'reaction',
      reactionId: 'absorb-elements',
    });
    expect(aeRes.ok).toBe(true);
    expect(aeRes.campaign.encounter!.combatants['hero-margo']!.hp).toBe(mHpBefore - 7); // 14 resisted to 7!
    camp = aeRes.campaign;

    // 5. Loot Grant + Player Transfer (allowed from party_stash to self; forbidden from another hero!)
    camp = dispatchAction(camp, gm, { type: 'loot:grant', coins: { gp: 50 }, xp: 300 }).campaign;
    const claimGold = dispatchAction(camp, vesper, {
      type: 'loot:transfer',
      from: 'party_stash',
      to: 'hero-vesper',
      coins: { gp: 25 },
    });
    expect(claimGold.ok).toBe(true);
    expect(claimGold.campaign.partyStash.coins.gp).toBe(75); // 50 initial + 50 granted - 25 claimed

    const stealGold = dispatchAction(claimGold.campaign, vesper, {
      type: 'loot:transfer',
      from: 'hero-margo',
      to: 'hero-vesper',
      coins: { gp: 10 },
    });
    expect(stealGold.ok).toBe(false);
    expect(stealGold.campaign).toBe(claimGold.campaign);

    // 6. Scene Shift emits `cinema:scene` banner
    const newScene = dispatchAction(claimGold.campaign, gm, {
      type: 'scene:create',
      setActive: true,
      scene: {
        id: 'scene-pier-7',
        title: 'Pier 7 — Midnight Docks',
        description: 'Fog rolls across the blackened pilings as the smuggler barge slips its moorings.',
        mood: 'dread',
        lightingTemp: 'cool',
        ambientHint: 'harbor-fog',
        visibility: 'party',
        spatial: { mode: 'theater', bands: {}, positions: {} },
      },
    });
    expect(newScene.ok).toBe(true);
    expect(newScene.events.some((e) => e.kind === 'cinema:scene' && e.sceneId === 'scene-pier-7')).toBe(true);
  });
});
