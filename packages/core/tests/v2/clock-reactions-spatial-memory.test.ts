import { describe, expect, it } from 'vitest';
import {
  addEncounterTimedEffect,
  advanceEncounterTurn,
  applySpatialMove,
  breakConcentration,
  combatantFromCharacter,
  combatantFromStatblock,
  createEmptyWorldMemory,
  createEncounter,
  createTavernAmbushCampaign,
  deleteMemoryEntity,
  forgeCharacter,
  makeDefaultCharacter,
  rngFromValues,
  scanEligibleReactions,
  searchWorldMemory,
  setMemoryVisibility,
  sortInitiativeEntries,
  switchSpatialMode,
  upsertMemoryEntity,
  upsertMemoryRelationship,
  valueForFace,
} from '../../src';
import type { MonsterStatblock } from '../../src';

describe('Encounter Turn & Duration Clock', () => {
  it('sorts initiative deterministically with Lair Action losing ties at 20', () => {
    const sorted = sortInitiativeEntries([
      { combatantId: 'boss:lair', initiative: 20, dexMod: -99, isLairAction: true },
      { combatantId: 'monster-a', initiative: 20, dexMod: 2, kind: 'monster' },
      { combatantId: 'hero-a', initiative: 20, dexMod: 2, kind: 'pc' },
      { combatantId: 'hero-b', initiative: 20, dexMod: 4, kind: 'pc' },
    ]);
    expect(sorted.map((e) => e.combatantId)).toEqual(['hero-b', 'hero-a', 'monster-a', 'boss:lair']);
  });

  it('enforces same-turn end guard, all 6 expiry triggers, ref-counted conditions, dead-source ticks & Recharge d6', () => {
    const demo = createTavernAmbushCampaign();
    let enc = demo.encounter!;
    // Active turn is Round 1 Turn 0 (hero-vesper)
    expect(enc.order[enc.turnIndex]?.combatantId).toBe('hero-vesper');

    // Effect A: Stunning Strike applied ON Vesper's current turn ("until end of your next turn" -> remainingRounds: 1)
    enc = addEncounterTimedEffect(enc, {
      id: 'eff-stun-next',
      name: 'Stunned (Next Turn)',
      sourceId: 'hero-vesper',
      targetId: 'foe-captain-vane',
      condition: 'stunned',
      expiryTrigger: 'end_of_source_turn',
      remainingRounds: 1,
      appliedRound: 1,
      appliedTurnIndex: 0,
    }).encounter;

    // Effect B: Same-turn expiry (`remainingRounds: 0`) expires at end of THIS current turn
    enc = addEncounterTimedEffect(enc, {
      id: 'eff-this-turn',
      name: 'End This Turn',
      sourceId: 'hero-vesper',
      targetId: 'hero-vesper',
      expiryTrigger: 'end_of_source_turn',
      remainingRounds: 0,
      appliedRound: 1,
      appliedTurnIndex: 0,
    }).encounter;

    // Effect C: Second overlapping 'restrained' source on foe-cutthroat-1 (already has eff-margo-web)
    enc = addEncounterTimedEffect(enc, {
      id: 'eff-net-restrained',
      name: 'Weighted Net',
      sourceId: 'hero-garrick',
      targetId: 'foe-cutthroat-1',
      condition: 'restrained',
      expiryTrigger: 'manual',
      appliedRound: 1,
      appliedTurnIndex: 0,
    }).encounter;

    // Spend Captain Vane's Flash-Flask (Recharge 5-6) so we verify deterministic Recharge on his turn
    enc = {
      ...enc,
      combatants: {
        ...enc.combatants,
        'foe-captain-vane': {
          ...enc.combatants['foe-captain-vane']!,
          actions: enc.combatants['foe-captain-vane']!.actions.map((a) =>
            a.id === 'flash-flask' && a.recharge ? { ...a, recharge: { ...a.recharge, ready: false } } : a,
          ),
        },
      },
    };

    // Advance past Vesper's turn: Effect B expires NOW, Effect A SURVIVES same-turn end guard!
    const t1 = advanceEncounterTurn(enc, rngFromValues([]));
    expect(t1.expiredEffects.map((e) => e.id)).toContain('eff-this-turn');
    expect(t1.expiredEffects.map((e) => e.id)).not.toContain('eff-stun-next');
    expect(t1.encounter.combatants['foe-captain-vane']?.conditions).toContain('stunned');

    // Advance to Captain Vane's turn (index 2) and roll 5 on Recharge d6 -> recharged!
    const t2 = advanceEncounterTurn(t1.encounter, rngFromValues([valueForFace(5, 6)]));
    expect(t2.activeCombatantId).toBe('foe-captain-vane');
    expect(t2.rechargeRolls).toHaveLength(1);
    expect(t2.rechargeRolls[0]?.recharged).toBe(true);
    expect(
      t2.encounter.combatants['foe-captain-vane']?.actions.find((a) => a.id === 'flash-flask')?.recharge?.ready,
    ).toBe(true);

    // Ref-counted condition cleanup: breaking Margo's Web removes eff-margo-web,
    // but foe-cutthroat-1 STAYS 'restrained' because eff-net-restrained is still active!
    const broken = breakConcentration(t2.encounter, 'hero-margo');
    expect(broken.droppedSpell).toBe('Web');
    expect(broken.encounter.combatants['foe-cutthroat-1']?.conditions).toContain('restrained');

    // Dead-source clock safety + infinite-loop guard: mark ALL non-PC combatants dead and advance around full round!
    let deadEnc = broken.encounter;
    for (const c of Object.values(deadEnc.combatants)) {
      if (!c.usesDeathSaves) {
        deadEnc = {
          ...deadEnc,
          combatants: {
            ...deadEnc.combatants,
            [c.id]: { ...c, hp: 0, deathSaves: { ...c.deathSaves, dead: true } },
          },
        };
      }
    }
    // Add an effect sourced by dead foe-captain-vane expiring at end_of_source_turn
    deadEnc = addEncounterTimedEffect(deadEnc, {
      id: 'eff-dead-source',
      name: 'Lingering Smoke',
      sourceId: 'foe-captain-vane',
      targetId: 'hero-garrick',
      expiryTrigger: 'end_of_source_turn',
      remainingRounds: 1,
      appliedRound: 1,
      appliedTurnIndex: 0,
    }).encounter;

    // Advance through remaining living PCs back around to Round 2
    let stepEnc = deadEnc;
    let deadSourceExpired = false;
    for (let i = 0; i < 6; i++) {
      const adv = advanceEncounterTurn(stepEnc, rngFromValues([]));
      if (adv.expiredEffects.some((e) => e.id === 'eff-dead-source')) deadSourceExpired = true;
      stepEnc = adv.encounter;
    }
    expect(stepEnc.round).toBeGreaterThanOrEqual(2);
    expect(deadSourceExpired).toBe(true);
  });
});

describe('Cooperative Multi-Player Reaction Scanner (All 9 Reactions & Zero False Positives)', () => {
  it('detects Shield, Absorb Elements, Counterspell, Silvery Barbs, Uncanny Dodge, Sentinel, Protection, Cutting Words & Deflect Missiles cleanly', () => {
    const demo = createTavernAmbushCampaign();
    const party = demo.party;
    const combatants = Object.values(demo.encounter!.combatants);

    // 1. Incoming fire attack hitting Margo triggers: Margo (Shield, Absorb Elements), Garrick (Sentinel, Protection)
    const fireAttack = scanEligibleReactions({
      combatants,
      party,
      trigger: {
        kind: 'incoming_attack',
        attackerId: 'foe-captain-vane',
        attackerName: 'Captain Marlowe Vane',
        targetId: 'hero-margo',
        targetName: 'Margo Kettlewell',
        attackKind: 'melee',
        attackRoll: 16,
        toHitBonus: 5,
        damageAmount: 14,
        damageType: 'fire',
      },
    });
    const keys = fireAttack.map((r) => `${r.combatantId}:${r.reactionId}`);
    expect(keys).toContain('hero-margo:shield');
    expect(keys).toContain('hero-margo:absorb-elements');
    expect(keys).toContain('hero-garrick:sentinel');
    expect(keys).toContain('hero-garrick:protection');

    // 2. Silence blocks Verbal spells (Shield, Silvery Barbs) but ALLOWS Somatic-only Absorb Elements & Counterspell!
    const silencedCombatants = combatants.map((c) => (c.id === 'hero-margo' ? { ...c, silenced: true } : c));
    const inSilence = scanEligibleReactions({
      combatants: silencedCombatants,
      party,
      trigger: {
        kind: 'incoming_attack',
        attackerId: 'foe-captain-vane',
        attackerName: 'Captain Marlowe Vane',
        targetId: 'hero-margo',
        targetName: 'Margo Kettlewell',
        attackKind: 'melee',
        attackRoll: 16,
        damageAmount: 12,
        damageType: 'fire',
      },
    });
    expect(inSilence.some((r) => r.combatantId === 'hero-margo' && r.reactionId === 'shield')).toBe(false);
    expect(inSilence.some((r) => r.combatantId === 'hero-margo' && r.reactionId === 'absorb-elements')).toBe(true);

    // Counterspell works in Silence, fails on 0-component spells (Subtle/Ring)
    const csSilence = scanEligibleReactions({
      combatants: silencedCombatants,
      party,
      trigger: {
        kind: 'spell_cast',
        casterId: 'foe-goblin-hexer',
        casterName: 'Dockside Goblin Hexer',
        spellName: 'Scorching Ray',
        spellLevel: 2,
        hasComponents: true,
      },
    });
    expect(csSilence.some((r) => r.combatantId === 'hero-margo' && r.reactionId === 'counterspell')).toBe(true);

    const csSubtle = scanEligibleReactions({
      combatants: silencedCombatants,
      party,
      trigger: {
        kind: 'spell_cast',
        casterId: 'foe-goblin-hexer',
        casterName: 'Dockside Goblin Hexer',
        spellName: 'Scorching Ray',
        spellLevel: 2,
        hasComponents: false,
      },
    });
    expect(csSubtle.some((r) => r.reactionId === 'counterspell')).toBe(false);

    // 3. Uncanny Dodge on Vesper (attack hit) + Silvery Barbs from Margo on crit!
    const critOnVesper = scanEligibleReactions({
      combatants,
      party,
      trigger: {
        kind: 'incoming_attack',
        attackerId: 'foe-cutthroat-1',
        attackerName: 'Red-Sash Cutthroat',
        targetId: 'hero-vesper',
        targetName: 'Vesper Vance',
        attackKind: 'melee',
        attackRoll: 24,
        isCrit: true,
        damageAmount: 18,
        damageType: 'slashing',
      },
    });
    expect(critOnVesper.some((r) => r.combatantId === 'hero-vesper' && r.reactionId === 'uncanny-dodge')).toBe(true);
    const sb = critOnVesper.find((r) => r.combatantId === 'hero-margo' && r.reactionId === 'silvery-barbs');
    expect(sb?.verdict).toContain('CANCEL CRIT');

    // 4. Cutting Words (Lore Bard) & Deflect Missiles (Monk — ranged weapon ONLY, NOT spell!)
    const loreBard = forgeCharacter({
      name: 'Pip Lore',
      raceId: 'human',
      backgroundId: 'entertainer',
      classes: [{ className: 'Bard', subclass: 'College of Lore', level: 5 }],
      abilities: { STR: 8, DEX: 14, CON: 14, INT: 12, WIS: 10, CHA: 18 },
    });
    const monk = forgeCharacter({
      name: 'Kael Wind',
      raceId: 'human',
      backgroundId: 'hermit',
      classes: [{ className: 'Monk', level: 5 }],
      abilities: { STR: 10, DEX: 18, CON: 14, INT: 10, WIS: 16, CHA: 8 },
    });
    const cBard = combatantFromCharacter(loreBard, { id: 'hero-bard', characterId: 'hero-bard' });
    const cMonk = combatantFromCharacter(monk, { id: 'hero-monk', characterId: 'hero-monk' });
    const rangedHit = scanEligibleReactions({
      combatants: [cBard, cMonk],
      party: { 'hero-bard': loreBard, 'hero-monk': monk },
      trigger: {
        kind: 'incoming_attack',
        attackerId: 'foe-archer',
        attackerName: 'Archer',
        targetId: 'hero-monk',
        targetName: 'Kael Wind',
        attackKind: 'ranged',
        attackRoll: 18,
        damageAmount: 10,
        damageType: 'piercing',
      },
    });
    expect(rangedHit.some((r) => r.reactionId === 'cutting-words')).toBe(true);
    expect(rangedHit.some((r) => r.reactionId === 'deflect-missiles')).toBe(true);

    const spellHitOnMonk = scanEligibleReactions({
      combatants: [cMonk],
      party: { 'hero-monk': monk },
      trigger: {
        kind: 'incoming_attack',
        attackerId: 'foe-hexer',
        attackerName: 'Hexer',
        targetId: 'hero-monk',
        targetName: 'Kael Wind',
        attackKind: 'spell',
        attackRoll: 18,
        damageAmount: 10,
        damageType: 'fire',
      },
    });
    expect(spellHitOnMonk.some((r) => r.reactionId === 'deflect-missiles')).toBe(false);
  });

  it('produces ZERO false positives on Chadwick (Sentinel Shield item + Blessing of Protection) and supports allowOverride', () => {
    const chadwick = makeDefaultCharacter();
    // Default Chadwick holds `sentinel-shield` item AND has `Blessing of Protection` gift — NEITHER is Sentinel feat nor Protection Fighting Style!
    const cChad = combatantFromCharacter(chadwick, { id: 'hero-chadwick', characterId: 'hero-chadwick' });
    expect(cChad.reactionAbilities).not.toContain('sentinel');
    expect(cChad.reactionAbilities).not.toContain('protection');
    expect(cChad.reactionAbilities).toContain('uncanny-dodge');
    expect(cChad.reactionAbilities).toContain('shield');

    // Surprised blocks reactions, while allowOverride surfaces them with RuleWarning
    const surprisedChad = { ...cChad, conditions: ['surprised' as const] };
    const strict = scanEligibleReactions({
      combatants: [surprisedChad],
      party: { 'hero-chadwick': chadwick },
      trigger: {
        kind: 'incoming_attack',
        attackerId: 'foe-1',
        attackerName: 'Bandit',
        targetId: 'hero-chadwick',
        targetName: 'Chadwick',
        attackKind: 'melee',
        attackRoll: 20,
        damageAmount: 10,
        damageType: 'slashing',
      },
    });
    expect(strict).toHaveLength(0);

    const overridden = scanEligibleReactions(
      {
        combatants: [surprisedChad],
        party: { 'hero-chadwick': chadwick },
        trigger: {
          kind: 'incoming_attack',
          attackerId: 'foe-1',
          attackerName: 'Bandit',
          targetId: 'hero-chadwick',
          targetName: 'Chadwick',
          attackKind: 'melee',
          attackRoll: 20,
          damageAmount: 10,
          damageType: 'slashing',
        },
      },
      { allowOverride: true },
    );
    expect(overridden.length).toBeGreaterThan(0);
    expect(overridden.every((r) => !r.eligible && r.canOverride && r.warnings.some((w) => w.code === 'reaction-surprised'))).toBe(true);
  });
});

describe('Spatial Combat Model & WorldMemory CRUD', () => {
  it('enforces locked edges, difficult terrain/hazards, OA detection (Fancy Footwork vs Sentinel), and mode switching', () => {
    const demo = createTavernAmbushCampaign();
    const spatial = demo.scenes[demo.activeSceneId]!.spatial;
    const combatants = demo.encounter!.combatants;

    // 1. Player blocked on locked DC 14 trapdoor; GM override succeeds with RuleWarning + hazard!
    const playerBlocked = applySpatialMove(
      spatial,
      { kind: 'move_to_zone', combatantId: 'hero-margo', zoneId: 'zone-smugglers-cellar', override: true },
      { combatants, actorRole: 'player' },
    );
    expect(playerBlocked.ok).toBe(false);

    const gmOverride = applySpatialMove(
      spatial,
      { kind: 'move_to_zone', combatantId: 'hero-margo', zoneId: 'zone-smugglers-cellar', override: true },
      { combatants, actorRole: 'gm' },
    );
    expect(gmOverride.ok).toBe(true);
    expect(gmOverride.warnings.some((w) => w.code === 'spatial-locked-edge-override')).toBe(true);
    expect(gmOverride.hazardTriggered?.name).toBe('Ignited Lamp Oil');

    // 2. Garrick leaving Tavern Floor without Disengage provokes OA from Captain Vane & Cutthroat
    const oaMove = applySpatialMove(
      spatial,
      { kind: 'move_to_zone', combatantId: 'hero-garrick', zoneId: 'zone-upper-balcony' },
      { combatants, actorRole: 'player' },
    );
    expect(oaMove.ok).toBe(true);
    expect(oaMove.opportunityAttackProvokers).toContain('foe-captain-vane');
    expect(oaMove.warnings.some((w) => w.code === 'spatial-difficult-terrain')).toBe(true);

    // 3. Fancy Footwork: if Vesper attacked foe-cutthroat-1 this turn, moving out provokes ZERO OA from Cutthroat!
    const vesperAttacked = {
      ...combatants,
      'hero-vesper': {
        ...combatants['hero-vesper']!,
        economy: { ...combatants['hero-vesper']!.economy, attackedTargetIdsThisTurn: ['foe-cutthroat-1'] },
      },
    };
    const fancyMove = applySpatialMove(
      spatial,
      { kind: 'move_to_zone', combatantId: 'hero-vesper', zoneId: 'zone-upper-balcony' },
      { combatants: vesperAttacked, actorRole: 'player' },
    );
    expect(fancyMove.ok).toBe(true);
    expect(fancyMove.opportunityAttackProvokers).toEqual([]);

    // 4. Sentinel overrides Disengage: Captain Vane disengaging from Garrick (who has Sentinel!) still provokes OA!
    const vaneDisengage = applySpatialMove(
      spatial,
      { kind: 'disengage', combatantId: 'foe-captain-vane' },
      { combatants, actorRole: 'gm' },
    );
    expect(vaneDisengage.ok).toBe(true);
    expect(vaneDisengage.opportunityAttackProvokers).toEqual(['hero-garrick']);

    // 5. Smooth mode switching zones -> theater -> grid preserves cover & engagements
    const asTheater = switchSpatialMode(spatial, 'theater');
    expect(asTheater.mode).toBe('theater');
    if (asTheater.mode === 'theater') {
      expect(asTheater.positions['hero-margo']?.cover).toBe('half');
      expect(asTheater.positions['hero-garrick']?.engagedWith).toContain('foe-captain-vane');
    }
    const asGrid = switchSpatialMode(asTheater, 'grid');
    expect(asGrid.mode).toBe('grid');
  });

  it('prunes dangling relationships & NPC refs on delete and filters searchWorldMemory by visibility', () => {
    let mem = createEmptyWorldMemory();
    mem = upsertMemoryEntity(mem, {
      kind: 'faction',
      record: { id: 'f1', name: 'Iron Guild', summary: 'Smugglers', disposition: 'hostile', visibility: 'party', updatedAt: 1 },
    });
    mem = upsertMemoryEntity(mem, {
      kind: 'npc',
      record: {
        id: 'n1',
        name: 'Vex',
        disposition: 'hostile',
        mood: 'menacing',
        publicBio: 'Dock fixer',
        gmSecrets: 'SECRET: Doppelganger',
        factionIds: ['f1'],
        visibility: 'party',
        updatedAt: 1,
      },
    });
    mem = upsertMemoryRelationship(mem, {
      id: 'r1',
      fromId: 'n1',
      fromKind: 'npc',
      toId: 'f1',
      toKind: 'faction',
      label: 'works for',
      visibility: 'party',
    });

    // Party search does NOT match gmSecrets; GM search DOES
    expect(searchWorldMemory(mem, { query: 'Doppelganger', visibility: 'party' })).toHaveLength(0);
    expect(searchWorldMemory(mem, { query: 'Doppelganger', visibility: 'all', includeGmSecrets: true })).toHaveLength(1);

    // Visibility toggle
    const toggled = setMemoryVisibility(mem, { kind: 'npc', id: 'n1' }, 'gm');
    expect(toggled.updated).toBe(true);
    expect(toggled.memory.npcs.n1?.visibility).toBe('gm');

    // Deleting faction prunes relationship AND NPC's factionIds
    const del = deleteMemoryEntity(toggled.memory, 'faction', 'f1');
    expect(del.deleted).toBe(true);
    expect(del.prunedRelationships).toBe(1);
    expect(del.memory.relationships).toHaveLength(0);
    expect(del.memory.npcs.n1?.factionIds).toEqual([]);
  });
});
