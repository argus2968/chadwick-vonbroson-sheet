import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  computeStageMood,
  createCampaign,
  createTavernAmbushCampaign,
  dispatchAction,
  makeDefaultCharacter,
  migrateToCampaignV4,
  parseCampaign,
  projectCampaignForViewer,
  projectDomainEventForViewer,
  redoCampaign,
  replayCommands,
  replayEventLog,
  replayPatches,
  rngFromValues,
  undoCampaign,
  valueForFace,
} from '../../src';
import type { Campaign, CampaignCommand } from '../../src';

describe('Schema v4 Campaign Validation, Migration & Undo/Redo Reload Safety', () => {
  it('validates createCampaign and migrates Schema v3 Character & partial campaign to Schema v4', () => {
    const fresh = createCampaign({ name: 'Saltmarsh Rising', now: 1_700_000_000_000 });
    expect(parseCampaign(fresh).ok).toBe(true);

    // Migrate single Schema v3 Character -> valid Schema v4 Campaign
    const fromChar = migrateToCampaignV4(makeDefaultCharacter(), { now: 1_700_000_000_000 });
    expect(fromChar.ok).toBe(true);
    if (fromChar.ok) {
      expect(fromChar.campaign.schemaVersion).toBe(4);
      expect(Object.keys(fromChar.campaign.party)).toHaveLength(1);
    }

    // Migrate partial campaign object
    const fromPartial = migrateToCampaignV4({ name: 'Partial Table', party: { 'hero-1': makeDefaultCharacter() } }, { now: 1234 });
    expect(fromPartial.ok).toBe(true);
    if (fromPartial.ok) {
      expect(fromPartial.campaign.activeSceneId).toBeTruthy();
      expect(fromPartial.campaign.party['hero-1']?.identity.name).toBe('Chadwick VonBroson');
    }
  });

  it('survives JSON.parse(JSON.stringify) across multi-step Undo, Redo, branch truncation, monotonic seq, and Patch/Command replay', () => {
    const base = createTavernAmbushCampaign({ now: 1_700_000_000_000 });
    let state: Campaign = base;
    const gm = { role: 'gm' as const, name: 'DM' };

    const steps: Array<{ cmd: CampaignCommand; rng: number[]; at: number }> = [
      {
        cmd: { type: 'chronicle:narrate', speaker: 'Brenna', npcId: 'npc-brenna', text: 'Duck behind the bar!', mood: 'alarmed' },
        rng: [],
        at: 1_700_000_001_000,
      },
      {
        cmd: { type: 'combatant:mutate', combatantId: 'foe-cutthroat-1', damage: { amount: 11, damageType: 'slashing' } },
        rng: [],
        at: 1_700_000_002_000,
      },
      {
        cmd: {
          type: 'combat:resolve_attack',
          attackerId: 'hero-maren',
          targetId: 'foe-cutthroat-1',
          toHitBonus: 8,
          damageFormula: '1d8+5',
          damageType: 'piercing',
        },
        // Cutthroat is Restrained by Margo's Web -> Advantage (2d20 + 1d8 = 3 draws)
        rng: [valueForFace(11, 20), valueForFace(14, 20), valueForFace(6, 8)],
        at: 1_700_000_003_000,
      },
      {
        cmd: { type: 'party:character_command', heroId: 'hero-garrick', commandName: 'setTempHp', args: { amount: 9 } },
        rng: [],
        at: 1_700_000_004_000,
      },
    ];

    for (const s of steps) {
      const out = dispatchAction(state, gm, s.cmd, rngFromValues(s.rng), { now: s.at });
      expect(out.ok).toBe(true);
      state = out.campaign;
    }

    expect(state.eventLog).toHaveLength(4);
    expect(state.undoCursor).toBe(4);
    expect(state.lastEventSeq).toBe(4);
    // Verify party:character_command synced Temp HP onto Garrick's encounter Combatant!
    expect(state.party['hero-garrick']?.vitals.temp).toBe(9);
    expect(state.encounter?.combatants['hero-garrick']?.tempHp).toBe(9);

    // Serialize & Reload through JSON (simulating SQLite/IndexedDB persistence reload!)
    const reloaded = JSON.parse(JSON.stringify(state)) as Campaign;
    expect(parseCampaign(reloaded).ok).toBe(true);
    expect(canUndo(reloaded)).toBe(true);
    expect(canRedo(reloaded)).toBe(false);

    // Undo 2 steps -> tempHp reverts to 0 and Maren's attack damage reverts!
    const undone2 = undoCampaign(reloaded, 2);
    expect(undone2.undoCursor).toBe(2);
    expect(canRedo(undone2)).toBe(true);
    expect(undone2.party['hero-garrick']?.vitals.temp).toBe(0);
    expect(undone2.encounter?.combatants['hero-garrick']?.tempHp).toBe(0);
    expect(undone2.encounter?.combatants['foe-cutthroat-1']?.hp).toBe(21); // 32 - 11

    // Redo 2 steps restores exact state!
    const redone2 = redoCampaign(undone2, 2);
    expect(redone2.encounter?.combatants['foe-cutthroat-1']?.hp).toBe(state.encounter?.combatants['foe-cutthroat-1']?.hp);
    expect(redone2.encounter?.combatants['hero-garrick']?.tempHp).toBe(9);

    // Replay patches & Replay commands BOTH reconstruct identical domain state from `base`!
    const byPatches = replayPatches(base, reloaded.eventLog);
    const byCommands = replayCommands(base, reloaded.eventLog);
    const byAuto = replayEventLog(base, reloaded.eventLog, { mode: 'commands' });
    expect(byPatches.encounter?.combatants['foe-cutthroat-1']?.hp).toBe(state.encounter?.combatants['foe-cutthroat-1']?.hp);
    expect(byCommands.encounter?.combatants['foe-cutthroat-1']?.hp).toBe(state.encounter?.combatants['foe-cutthroat-1']?.hp);
    expect(byAuto.encounter?.combatants['hero-garrick']?.tempHp).toBe(9);

    // Post-undo branch truncation keeps monotonic `lastEventSeq` (NEVER reuses seq 3 -> SQLite UNIQUE safe!)
    const branched = dispatchAction(
      undone2,
      gm,
      { type: 'loot:grant', coins: { gp: 100 }, xp: 250 },
      rngFromValues([]),
      { now: 1_700_000_009_000 },
    );
    expect(branched.ok).toBe(true);
    expect(branched.campaign.eventLog).toHaveLength(3); // Truncated old events 3 & 4
    expect(branched.campaign.undoCursor).toBe(3);
    expect(branched.campaign.lastEventSeq).toBe(5); // Strictly > old max seq 4!
    expect(branched.campaign.eventLog[2]?.seq).toBe(5);
  });

  it('enforces strict pre-mutation actor authorization and hidden-target oracle-attack defense', () => {
    const demo = createTavernAmbushCampaign();
    const margoActor = { role: 'player' as const, heroId: 'hero-margo', playerName: 'Alice' };

    const gmOnlyCommands: CampaignCommand[] = [
      { type: 'combat:roll_secret_check', heroId: 'hero-margo', skill: 'perception', dc: 15 },
      { type: 'encounter:set_visibility', combatantId: 'foe-captain-brass', visibility: { acVisible: true } },
      { type: 'loot:grant', coins: { gp: 9999 } },
      { type: 'memory:delete', kind: 'npc', id: 'npc-brenna' },
      { type: 'campaign:undo', steps: 1 },
      { type: 'campaign:update_settings', patch: { aiAutoApprove: true } },
      { type: 'party:character_command', heroId: 'hero-garrick', commandName: 'setTempHp', args: { value: 50 } },
      { type: 'batch:execute', commands: [{ type: 'loot:grant', xp: 100 }] },
      { type: 'spatial:move_combatant', move: { kind: 'move_to_zone', combatantId: 'hero-margo', zoneId: 'zone-smugglers-cellar', override: true } },
    ];

    for (const cmd of gmOnlyCommands) {
      const res = dispatchAction(demo, margoActor, cmd);
      expect(res.ok).toBe(false);
      // MUST return exact unchanged original Campaign reference!
      expect(res.campaign).toBe(demo);
    }

    // Hidden-target oracle-attack defense: probing hidden lookout vs nonexistent ID returns IDENTICAL error!
    const probeHidden = dispatchAction(demo, margoActor, {
      type: 'combat:resolve_attack',
      attackerId: 'hero-margo',
      targetId: 'foe-hidden-lookout',
    });
    const probeFake = dispatchAction(demo, margoActor, {
      type: 'combat:resolve_attack',
      attackerId: 'hero-margo',
      targetId: 'foe-does-not-exist-xyz',
    });
    expect(probeHidden.ok).toBe(false);
    expect(probeFake.ok).toBe(false);
    if (!probeHidden.ok && !probeFake.ok) {
      expect(probeHidden.error).toBe('Target not found.');
      expect(probeFake.error).toBe('Target not found.');
      expect(probeHidden.error).toBe(probeFake.error);
    }
  });

  it('atomic batch:execute rolls back cleanly on error and reverts in 1-step Undo on success', () => {
    const demo = createTavernAmbushCampaign();
    const aiGm = { role: 'ai-gm' as const, name: 'Table Co-DM' };

    // Failing atomic batch -> zero partial mutations, exact original reference returned!
    const failBatch = dispatchAction(demo, aiGm, {
      type: 'batch:execute',
      label: 'Bad Turn',
      atomic: true,
      commands: [
        { type: 'chronicle:narrate', speaker: 'Captain Brass', text: 'Should be rolled back!' },
        { type: 'encounter:remove_combatant', combatantId: 'nonexistent-foe' },
      ],
    });
    expect(failBatch.ok).toBe(false);
    expect(failBatch.campaign).toBe(demo);

    // Succeeding atomic batch -> 1 single CampaignEvent -> 1-step Undo reverts EVERYTHING!
    const goodBatch = dispatchAction(
      demo,
      aiGm,
      {
        type: 'batch:execute',
        label: 'AI-GM Turn',
        commands: [
          { type: 'chronicle:narrate', speaker: 'Captain Harker Brass', npcId: 'npc-captain-brass', text: 'Burn the taproom!', mood: 'menacing' },
          { type: 'combatant:mutate', combatantId: 'hero-garrick', damage: { amount: 9, damageType: 'slashing' } },
          { type: 'co_dm:enqueue', toolName: 'narrate', summary: 'Follow-up taunt', args: { text: 'Next!' } },
        ],
      },
      rngFromValues([]),
      { now: 1_700_000_010_000 },
    );
    expect(goodBatch.ok).toBe(true);
    expect(goodBatch.campaign.eventLog).toHaveLength(1);
    expect(goodBatch.campaign.encounter?.combatants['hero-garrick']?.hp).toBe(
      demo.encounter!.combatants['hero-garrick']!.hp - 9,
    );
    expect(goodBatch.campaign.pendingAiActions).toHaveLength(1);

    const undone = undoCampaign(goodBatch.campaign, 1);
    expect(undone.encounter?.combatants['hero-garrick']?.hp).toBe(demo.encounter!.combatants['hero-garrick']!.hp);
    expect(undone.chronicle).toHaveLength(demo.chronicle.length);
    expect(undone.pendingAiActions).toHaveLength(0);
  });
});

describe('Hostile Wire-Security Audit (`projectCampaignForViewer` & `projectDomainEventForViewer`)', () => {
  it('guarantees ZERO secret substrings, hidden IDs, unrevealed HP/AC, other-hero whispers, or raw patches on player projection', () => {
    let demo = createTavernAmbushCampaign();
    const gm = { role: 'gm' as const };

    // Add a queued AI action, a secret GM roll, a hidden-attacker prompt, and a hidden-DC skill check
    demo = dispatchAction(demo, gm, {
      type: 'co_dm:enqueue',
      toolName: 'roll_secret_check',
      summary: 'SECRET_AI_QUEUE_PAYLOAD',
      args: { secretKey: 'NEVER_LEAK_ME' },
    }).campaign;

    demo = dispatchAction(
      demo,
      gm,
      {
        type: 'combat:roll_secret_check',
        heroId: 'hero-margo',
        passiveKind: 'perception',
        skill: 'stealth',
        bonus: 7,
        label: 'SECRET_LOOKOUT_STEALTH',
      },
      rngFromValues([valueForFace(15, 20)]),
    ).campaign;

    demo = dispatchAction(demo, gm, {
      type: 'prompt:push',
      prompt: {
        kind: 'skill_check',
        visibility: 'party',
        title: 'Listen at the Trapdoor',
        ability: 'WIS',
        skill: 'perception',
        dc: 17,
        dcVisible: false,
        targetHeroIds: ['hero-margo'],
        targetCombatantIds: ['hero-margo'],
        eligibleReactions: [],
        gmNotes: 'SECRET_PROMPT_NOTE',
      },
    }).campaign;

    // Advance turn so the active initiative slot IS `foe-hidden-lookout` (tests turn-index oracle defense!)
    demo = dispatchAction(demo, gm, { type: 'encounter:advance_turn' }).campaign;
    expect(demo.encounter?.order[demo.encounter.turnIndex]?.combatantId).toBe('foe-hidden-lookout');

    // Project for Margo
    const margoView = projectCampaignForViewer(demo, { role: 'player', heroId: 'hero-margo' });
    const serializedMargo = JSON.stringify(margoView);

    const forbiddenStrings = [
      'Shadowed Balcony Lookout',
      'foe-hidden-lookout',
      'Harbormaster Aldous Kell',
      'npc-whisper-broker',
      'loc-vault-seven',
      'quest-kell-betrayal',
      'SECRET:',
      'SECRET_AI_QUEUE_PAYLOAD',
      'NEVER_LEAK_ME',
      'SECRET_LOOKOUT_STEALTH',
      'SECRET_PROMPT_NOTE',
      'brass key glinting', // Maren's private whisper!
      'forwardPatches',
      'inversePatches',
      'rel-4', // Party-visibility trap edge pointing to GM-only npc-whisper-broker!
      'obj-3', // GM-only quest objective
    ];

    for (const secret of forbiddenStrings) {
      expect(serializedMargo, `LEAKED FORBIDDEN STRING: ${secret}`).not.toContain(secret);
    }

    // Active hidden turn MUST NOT leak slot offset or combatant ID
    expect(margoView.encounter?.activeCombatantId).toBeNull();
    expect(margoView.encounter?.turnIndex).toBe(-1);

    // Captain Brass: bloodied status ONLY, ZERO numeric HP (65) or AC (15)
    const brass = margoView.encounter?.combatants['foe-captain-brass'];
    expect(brass?.hpView).toEqual({ mode: 'bloodied', status: 'healthy' });
    expect(brass?.ac).toBeNull();
    expect(brass?.gmNotes).toBeUndefined();
    expect(JSON.stringify(brass)).not.toContain('65');

    // Goblin Hexer: hidden HP, hidden AC
    const hexer = margoView.encounter?.combatants['foe-goblin-hexer'];
    expect(hexer?.hpView).toEqual({ mode: 'hidden', status: 'unknown' });
    expect(hexer?.ac).toBeNull();
    expect(JSON.stringify(hexer)).not.toContain('22');

    // Hidden-DC SkillCheckPrompt must NOT expose DC 17
    const skillPrompt = margoView.pendingPrompts.find((p) => p.kind === 'skill_check');
    expect(skillPrompt && skillPrompt.kind === 'skill_check' ? skillPrompt.dc : 'missing').toBeUndefined();

    // Pending AI Actions MUST be empty for players
    expect(margoView.pendingAiActions).toEqual([]);
    expect(margoView.undoCursor).toBe(0);

    // Maren DOES receive her private whisper, while spectator `{ role: 'player' }` sees ZERO whispers!
    const vesperView = projectCampaignForViewer(demo, { role: 'player', heroId: 'hero-maren' });
    expect(JSON.stringify(vesperView.chronicle)).toContain('brass key glinting');

    const spectatorView = projectCampaignForViewer(demo, { role: 'player' });
    expect(JSON.stringify(spectatorView.chronicle)).not.toContain('brass key glinting');

    // Live WS event filter strips targetAc when acVisible === false and drops secret_check!
    const attackOut = dispatchAction(
      demo,
      gm,
      { type: 'combat:resolve_attack', attackerId: 'hero-garrick', targetId: 'foe-captain-brass' },
      rngFromValues([valueForFace(14, 20), valueForFace(5, 8)]),
    );
    expect(attackOut.ok).toBe(true);
    const atkEvent = attackOut.events.find((e) => e.kind === 'combat:attack')!;
    expect(atkEvent.kind === 'combat:attack' ? atkEvent.targetAc : undefined).toBe(15); // GM sees 15
    const filteredAtk = projectDomainEventForViewer(atkEvent, { role: 'player', heroId: 'hero-garrick' }, attackOut.campaign);
    expect(filteredAtk && filteredAtk.kind === 'combat:attack' ? filteredAtk.targetAc : 'err').toBeUndefined(); // Player does NOT!

    // Stage mood computed purely from projected view reflects Margo's active Web concentration!
    const mood = computeStageMood(margoView, 'hero-margo');
    expect(mood.sceneMood).toBe('combat');
    expect(mood.concentrating).toBe(true);
  });
});
