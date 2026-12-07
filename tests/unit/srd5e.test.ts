import { describe, expect, it } from 'vitest';
import { computeSpellSlots, createBlankCharacter } from '../../src/model/catalog/srd5e';
import { parseCharacter } from '../../src/model/schema';
import { derive } from '../../src/engine/derive';

describe('Universal 5e SRD catalog & character factory (Pass 3)', () => {
  it('computes PHB multiclass & Pact Magic spell slots across Lv 1–20', () => {
    expect(computeSpellSlots([{ id: 'wizard', level: 5 }])).toEqual({
      slots: { 1: 4, 2: 3, 3: 2 },
      pact: null,
    });
    expect(computeSpellSlots([{ id: 'paladin', level: 1 }]).slots).toEqual({});
    expect(computeSpellSlots([{ id: 'paladin', level: 5 }]).slots).toEqual({ 1: 4, 2: 2 });
    expect(computeSpellSlots([{ id: 'warlock', level: 11 }])).toEqual({
      slots: {},
      pact: { slots: 3, level: 5 },
    });
    // Multiclass Sorcerer 5 / Paladin 4 -> 5 + floor(4/2) = 7th-level caster slots
    expect(computeSpellSlots([{ id: 'sorcerer', level: 5 }, { id: 'paladin', level: 4 }]).slots).toEqual({
      1: 4,
      2: 3,
      3: 3,
      4: 1,
    });
    // Level 20 full caster gets 9th-level slot
    expect(computeSpellSlots([{ id: 'cleric', level: 20 }]).slots[9]).toBe(1);
  });

  it('creates Zod-valid, derivable characters for any PHB class with zero Chadwick luggage', () => {
    for (const [name, cls, lv, stat, val] of [
      ['Elara', 'Wizard', 9, 'INT', 18],
      ['Thane', 'Paladin', 6, 'CHA', 16],
      ['Krag', 'Barbarian', 5, 'STR', 18],
      ['Vex', 'Warlock', 11, 'CHA', 20],
    ] as const) {
      const c = createBlankCharacter({ name, className: cls, level: lv, abilities: { [stat]: val, CON: 14 } });
      expect(() => parseCharacter(c)).not.toThrow();
      const d = derive(c);
      expect(d.proficiencyBonus).toBe(Math.floor((lv - 1) / 4) + 2);
      expect(c.identity.name).toBe(name);
      expect(c.items).toEqual([]);
      expect(c.mount).toBeNull();
    }
  });
});
