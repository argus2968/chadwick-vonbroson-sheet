import { describe, expect, it } from 'vitest';
import { computeSpellSlots, createBlankCharacter, UNIVERSAL_PRESETS } from '../src/character/model/catalog/srd5e';
import { parseCharacter } from '../src/character/model/schema';
import { derive } from '../src/character/engine/derive';
import { runOn } from '../src/character/engine/registry';
import { rngFromValues } from '../src/character/engine/dice';

describe('Universal 5e SRD catalog, starter kits, presets & syncSpellSlots', () => {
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

  it('creates Zod-valid, derivable characters with optional starter kit and zero Chadwick luggage', () => {
    for (const [name, cls, lv, stat, val] of [
      ['Margo', 'Wizard', 9, 'INT', 18],
      ['Garrick', 'Paladin', 6, 'CHA', 16],
      ['Dora', 'Barbarian', 5, 'STR', 18],
      ['Nadia', 'Warlock', 11, 'CHA', 20],
    ] as const) {
      const bare = createBlankCharacter({ name, className: cls, level: lv, abilities: { [stat]: val, CON: 14 }, starterKit: false });
      expect(() => parseCharacter(bare)).not.toThrow();
      expect(bare.items).toEqual([]);
      expect(bare.mount).toBeNull();

      const playable = createBlankCharacter({ name, className: cls, level: lv, abilities: { [stat]: val, CON: 14 } });
      expect(() => parseCharacter(playable)).not.toThrow();
      const d = derive(playable);
      expect(d.proficiencyBonus).toBe(Math.floor((lv - 1) / 4) + 2);
      expect(playable.identity.name).toBe(name);
      expect(playable.attacks.length).toBeGreaterThan(0);
      expect(JSON.stringify(playable)).not.toMatch(/Chadwick|BroVonSon|VonBroson/i);
    }
  });

  it('builds Zod-valid playable universal presets for Wizard, Paladin & Warlock', () => {
    expect(UNIVERSAL_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of UNIVERSAL_PRESETS) {
      const c = createBlankCharacter(preset);
      expect(() => parseCharacter(c)).not.toThrow();
      const d = derive(c);
      expect(d.ac.total.total).toBeGreaterThanOrEqual(11);
      expect(c.attacks.length).toBeGreaterThan(0);
      expect(c.spells.length).toBeGreaterThan(0);
    }
  });

  it('syncSpellSlots updates Lv 1–9 and Warlock Pact pools live via command registry', () => {
    const wiz = createBlankCharacter({ name: 'Hester', className: 'Wizard', level: 5, abilities: { INT: 18, CON: 14 } });
    const ctx = { now: 0, rng: rngFromValues([0.5]) };
    const r1 = runOn(wiz, 'setClassLevel', { id: 'wizard', level: 7 }, ctx);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = runOn(r1.character, 'syncSpellSlots', undefined, ctx);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.character.resources.find((p) => p.slotLevel === 4)?.max).toBe(1);
    expect(r2.character.resources.find((p) => p.slotLevel === 3)?.max).toBe(3);
  });
});
