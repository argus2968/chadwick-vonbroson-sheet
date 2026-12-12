/**
 * High-Signal Solo Engine Contracts (B1–B12), Zero-Leak Security, and Combat Mechanics Tests.
 */

import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import {
  createEmptyCombatTracker,
  createTavernAmbushCampaign,
  executeSoloPlayerCommand,
  finishPendingHit,
  projectGameView,
  recordObservedAc,
  startCompoundMonsterTurn,
} from '../src';

const fixedRng = (values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
};

describe('Zero-Leak Player View Security & B1–B12 Contract (`projectGameView`)', () => {
  it('hides raw hostile HP, unknown AC, unseen hostiles, and GM-only chronicle entries', () => {
    const base = createTavernAmbushCampaign();
    const withSecret = produce(base, (draft) => {
      draft.chronicle.push({
        id: 'gm-only-trap',
        at: Date.now(),
        kind: 'secret_roll',
        visibility: 'gm',
        speaker: 'DM',
        text: 'SECRET_PLOT_TOKEN_991: The harbormaster planted explosives under the dock.',
      });
    });

    const view = projectGameView(withSecret, { heroId: 'hero-maren' });
    const serialized = JSON.stringify(view);

    expect(serialized).not.toContain('SECRET_PLOT_TOKEN_991');
    expect(serialized).not.toContain('explosives under the dock');

    // Hidden sniper (`reveal === 0`) is excluded completely
    const hiddenCombatants = Object.values(withSecret.encounter!.combatants).filter((c) => c.visibility.hidden);
    expect(hiddenCombatants.length).toBeGreaterThan(0);
    for (const hid of hiddenCombatants) {
      expect(view.figures[hid.id]).toBeUndefined();
      expect(view.order).not.toContain(hid.id);
    }

    // Visible hostiles expose `hp: null`, `tier`, valid `creatureType`, and `ac: null` when unrevealed
    const visibleHostiles = Object.values(view.figures).filter((f) => f.side === 'hostile');
    expect(visibleHostiles.length).toBeGreaterThan(0);
    let hiddenAcCount = 0;
    for (const foe of visibleHostiles) {
      expect(foe.hp).toBeNull();
      expect(foe.creatureType).toBeTruthy();
      expect(foe.marks).toEqual([]);
      const rawComb = withSecret.encounter!.combatants[foe.id]!;
      if (!rawComb.visibility.acVisible) {
        expect(foe.ac).toBeNull();
        hiddenAcCount += 1;
      }
      expect(['unhurt', 'bruised', 'bloodied', 'critical', 'down', 'dead', 'unknown']).toContain(foe.tier);
    }
    expect(hiddenAcCount).toBeGreaterThan(0);

    // B4: Suspected figure (`reveal === 1`) reports `tier: 'unknown'`
    const suspected = produce(base, (draft) => {
      const hid = hiddenCombatants[0]!.id;
      draft.encounter!.tracker = createEmptyCombatTracker(1);
      draft.encounter!.tracker.revealTier[hid] = 1;
    });
    const suspectedView = projectGameView(suspected, { heroId: 'hero-maren' });
    expect(suspectedView.figures[hiddenCombatants[0]!.id]?.tier).toBe('unknown');

    // B6: Generic cards always carry data-driven `face`, `damageTypes`, and `source`
    expect(view.cards.length).toBeGreaterThan(3);
    for (const card of view.cards) {
      expect(card.face).toBeTruthy();
      expect(Array.isArray(card.damageTypes)).toBe(true);
      expect(['weapon', 'spell', 'feature', 'item', 'action', 'move']).toContain(card.source);
    }

    // B9: Closed Vibe union
    expect(['plain', 'dawn', 'day', 'dusk', 'night', 'storm', 'fog', 'firelit', 'eerie']).toContain(view.vibe);
  });
});

describe('Solo Combat Mechanics, Persisted Marks (B5), and Reactions', () => {
  it('learns exact monster AC cleanly from observed miss + hit bounds', () => {
    const tracker = createEmptyCombatTracker(1);
    expect(recordObservedAc(tracker, 'foe-1', 14, false)).toBeNull();
    expect(recordObservedAc(tracker, 'foe-1', 17, true)).toBeNull();
    expect(recordObservedAc(tracker, 'foe-1', 15, true)).toBe('AC 15');
    expect(tracker.inferredAc['foe-1']?.known).toBe(true);
  });

  it('triggers Booming Blade 2d8 thunder damage and persists wound Mark (B5) on move', () => {
    const base = createTavernAmbushCampaign();
    const boomed = produce(base, (draft) => {
      draft.encounter!.tracker = createEmptyCombatTracker(1);
      draft.encounter!.tracker.boomingTargetOf['hero-maren'] = 'captain-brass';
    });
    const hpBefore = boomed.party['hero-maren']!.vitals.hp;

    const res = executeSoloPlayerCommand(
      boomed,
      'hero-maren',
      { t: 'move_zone', zoneId: 'zone-upper-balcony' },
      { rng: fixedRng([0.5, 0.5]) },
    );

    expect(res.ok).toBe(true);
    expect(res.beats.some((b) => b.k === 'move')).toBe(true);
    const thunderBeat = res.beats.find((b) => b.k === 'damage');
    expect(thunderBeat && thunderBeat.k === 'damage' ? thunderBeat.total : 0).toBe(10);
    expect(res.campaign.party['hero-maren']!.vitals.hp).toBe(hpBefore - 10);

    // B5: wound mark persists into projected FigureView.marks!
    const afterView = projectGameView(res.campaign, { heroId: 'hero-maren' });
    expect(afterView.figures['hero-maren']!.marks).toHaveLength(1);
    expect(afterView.figures['hero-maren']!.marks[0]!.type).toBe('thunder');
  });

  it('pauses compound monster turn with msLeft ReactionPrompt (Shield blocks, Uncanny Dodge halves)', () => {
    const base = createTavernAmbushCampaign();
    const attackerId = Object.values(base.encounter!.combatants).find((c) => c.side === 'hostile' && !c.visibility.hidden)!.id;

    const margoCombatant = base.encounter!.combatants['hero-margo']!;
    const turnShield = startCompoundMonsterTurn(
      base,
      'hero-margo',
      { actorId: attackerId, targetId: 'hero-margo', actionId: 'corsair-sabre', narration: 'Brass lunges.' },
      { rng: fixedRng([(12 - 1) / 20]), reactionTimerMs: 14_000 },
    );

    expect(turnShield.ok).toBe(true);
    expect(turnShield.reactionPrompt).not.toBeNull();
    expect(turnShield.reactionPrompt!.msLeft).toBe(14_000);
    expect(turnShield.reactionPrompt!.options.some((o) => o.id === 'shield')).toBe(true);

    const blocked = finishPendingHit(turnShield.campaign, 'hero-margo', turnShield.pendingHit!, 'shield', turnShield.beats);
    expect(blocked.ok).toBe(true);
    expect(blocked.beats.some((b) => b.k === 'miss' && b.why === 'shield')).toBe(true);
    expect(blocked.campaign.encounter!.combatants['hero-margo']!.hp).toBe(margoCombatant.hp);

    // Uncanny Dodge halves damage and persists wound mark
    const marenHpBefore = base.encounter!.combatants['hero-maren']!.hp;
    const turnDodge = startCompoundMonsterTurn(
      base,
      'hero-maren',
      { actorId: attackerId, targetId: 'hero-maren', actionId: 'corsair-sabre' },
      { rng: fixedRng([(15 - 1) / 20]) },
    );
    expect(turnDodge.reactionPrompt!.options.some((o) => o.id === 'uncanny-dodge')).toBe(true);

    const halved = finishPendingHit(turnDodge.campaign, 'hero-maren', turnDodge.pendingHit!, 'uncanny-dodge', turnDodge.beats, {
      rng: fixedRng([0.9]),
    });
    expect(halved.ok).toBe(true);
    expect(halved.campaign.encounter!.combatants['hero-maren']!.hp).toBe(marenHpBefore - 4);
    expect(projectGameView(halved.campaign, { heroId: 'hero-maren' }).figures['hero-maren']!.marks).toHaveLength(1);
  });
});
