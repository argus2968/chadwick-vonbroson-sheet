/**
 * Generic-Engine Protection Suite for Charlie's Real Hero (Chadwick VonBroson).
 *
 * Ensures Chadwick's authentic 2014 5e mechanics and house rules remain 100% intact
 * inside the generic `@table/engine` with ZERO `legacy/index.html` coupling:
 * - Identity, max-HP-per-level house rule, Shadow-Step Boots fly speed, Cloak of Displacement
 * - 3d20 Elven Accuracy only on DEX/INT/WIS/CHA attacks (never STR)
 * - Ring of Spell Storing, Cloak suppression when grappled, Longbow vs Melee Sneak Attack rules
 */

import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { derive, evaluateRoll, makeDefaultCharacter, sneakAttackVerdict } from '../src';

describe('Chadwick VonBroson real-hero 5e invariants (generic engine)', () => {
  it('preserves canonical details, max-HP house rule, and derived stats cleanly', () => {
    const ch = makeDefaultCharacter();
    const d = derive(ch);

    expect(ch.identity.name).toBe('Chadwick VonBroson');
    expect(ch.identity.alignment).toBe('Chaotic Good');
    expect(ch.identity.details.age).toBe('38');
    expect(ch.identity.details.bodyWeightLb).toBe(190);
    expect(ch.settings.houseRules.maxHpPerLevel).toBe(true);

    expect(d.level).toBe(7);
    expect(d.proficiencyBonus).toBe(3);
    expect(d.movement.walk).toBe(30);
    expect(d.movement.fly).toBe(30); // Shadow-Step Boots within carry capacity
    expect(d.cloak.present).toBe(true);
    expect(d.cloak.on).toBe(true);
    expect(d.ring).not.toBeNull();
    expect(d.ring!.capacity).toBe(5);
  });

  it('applies 3d20 Elven Accuracy on DEX attacks when Hidden and 2d20 on STR attacks', () => {
    const ch = produce(makeDefaultCharacter(), (draft) => {
      draft.combat.selfStates = ['hidden'];
      draft.attacks.push({
        id: 'test-str-club',
        name: 'Greatclub',
        kind: 'melee',
        weapon: null,
        spell: null,
        cost: 'action',
        builtin: null,
        sneak: false,
        elven: false,
        ck: null,
        note: '',
        custom: { stat: 'STR', bonus: 0, damage: '1d8', damageTypes: ['bludgeoning'] },
      });
    });

    const dexAttack = ch.attacks.find((a) => a.builtin === 'booming-blade')!;
    const dexRoll = evaluateRoll(ch, { kind: 'attack', attackId: dexAttack.id });
    expect(dexRoll.mode).toBe('advantage');
    expect(dexRoll.dice).toBe(3);

    const strRoll = evaluateRoll(ch, { kind: 'attack', attackId: 'test-str-club' });
    expect(strRoll.mode).toBe('advantage');
    expect(strRoll.dice).toBe(2);
  });

  it('suppresses Cloak of Displacement when grappled or incapacitated', () => {
    const grappled = produce(makeDefaultCharacter(), (draft) => {
      draft.combat.conditions = ['grappled'];
    });
    const d = derive(grappled);
    expect(d.cloak.present).toBe(true);
    expect(d.cloak.on).toBe(false);
    expect(d.cloak.suppressed).toBe(true);
  });

  it('enforces 2014 Swashbuckler Rakish Audacity melee Sneak Attack vs Longbow ranged requirement', () => {
    const ch = makeDefaultCharacter();
    const meleeId = ch.attacks.find((a) => a.builtin === 'booming-blade')!.id;
    const longbowId = ch.attacks.find((a) => a.builtin === 'longbow')!.id;

    // Melee finesse in 1v1 qualifies via Rakish Audacity without an ally
    const meleeSneak = sneakAttackVerdict(ch, meleeId);
    expect(meleeSneak.eligible).toBe(true);
    expect(meleeSneak.dice).toBe(3); // Rogue 5 -> 3d6

    // Longbow ranged without advantage or ally within 5 ft does NOT qualify via Rakish Audacity
    const rangedSolo = sneakAttackVerdict(ch, longbowId);
    expect(rangedSolo.eligible).toBe(false);

    // Longbow ranged WITH ally within 5 ft qualifies!
    const withAlly = produce(ch, (draft) => {
      draft.combat.targetStates = ['ally-5ft'];
    });
    const rangedWithAlly = sneakAttackVerdict(withAlly, longbowId);
    expect(rangedWithAlly.eligible).toBe(true);
  });
});
