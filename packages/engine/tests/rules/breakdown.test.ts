/**
 * Breakdown cards: every number the screens show, explained part by part, on the default character.
 */
import { describe, expect, it } from 'vitest';
import { derive } from '../../src/character/engine';
import { makeDefaultCharacter } from '../../src/character/model';
import { breakdownCard, breakdownCards, breakdownIds, cardLine, resolveTerm } from '../../src/character/rules';

const c = makeDefaultCharacter();
const d = derive(c);
const card = (id: string) => breakdownCard(id, c, d)!;
const rows = (id: string) => card(id).parts.map((p) => [p.label, p.value, p.sourceId, p.termKey]);

describe('breakdown cards: the owner\'s examples on the default character', () => {
  it('the Strength save: base -1, Stone of Good Luck +1, Blessing of Protection +1 = +1', () => {
    const s = card('save-STR');
    expect(s.total).toBe(1);
    expect(rows('save-STR')).toEqual([
      ['Base', -1, null, 'ab-STR'],
      ['Stone of Good Luck', 1, 'stone-of-good-luck', 'stone-good-luck'],
      ['Blessing of Protection', 1, 'blessing-of-protection', 'blessing-protection'],
    ]);
    expect(cardLine(s)).toBe('Base -1 · Stone of Good Luck +1 · Blessing of Protection +1 = +1');
  });

  it('armor class: 14 + 4 + 2 + 1 = 21, each source named', () => {
    const ac = card('ac');
    expect(ac.total).toBe(21);
    expect(ac.parts.map((p) => p.value)).toEqual([14, 4, 2, 1]);
    expect(ac.parts.map((p) => [p.label, p.sourceId, p.sourceKind])).toEqual([
      ['Serpent Scale Armor', 'serpent-scale-armor', 'item'],
      ['Dexterity', null, 'ability'],
      ['Sentinel Shield', 'sentinel-shield', 'item'],
      ['Blessing of Protection', 'blessing-of-protection', 'feature'],
    ]);
    expect(ac.parts.map((p) => p.termKey)).toEqual(['serpent-scale', 'ab-DEX', 'sentinel-shield', 'blessing-protection']);
    expect(cardLine(ac)).toBe('Serpent Scale Armor 14 · Dexterity +4 · Sentinel Shield +2 · Blessing of Protection +1 = 21');
  });
});

describe('breakdown cards: every number', () => {
  const all = breakdownCards(c, d);

  it('there is a card for every check, save, skill, tool, attack and the rest, and each adds up', () => {
    const ids = breakdownIds(d);
    for (const id of ['check-STR', 'check-CHA', 'save-DEX', 'skill-stealth', 'tool-thieves-tools', 'initiative', 'ac', 'passive-perception', 'spell-dc', 'spell-attack', 'attack-hit-atk-bb', 'attack-damage-atk-bb', 'speed', 'fly', 'load']) {
      expect(ids, id).toContain(id);
      expect(all[id], id).toBeTruthy();
    }
    for (const [id, k] of Object.entries(all)) {
      if (id === 'load') continue;
      expect(k.parts.reduce((n, p) => n + p.value, 0), id).toBe(k.total);
    }
    expect(Object.keys(all)).toEqual(ids.filter((id) => all[id]));
  });

  it('the totals are the numbers derive gives the sheet', () => {
    expect(all['initiative']!.total).toBe(d.initiative.bonus.total);
    expect(all['skill-stealth']!.total).toBe(d.skills.stealth.bonus.total);
    expect(all['spell-dc']!.total).toBe(d.spellcasting.saveDc.total);
    expect(all['attack-hit-atk-bb']!.total).toBe(d.attacks.find((a) => a.id === 'atk-bb')!.toHit!.total);
    expect(all['speed']!.total).toBe(d.movement.walk);
    expect(all['fly']!.total).toBe(d.movement.fly);
    expect(all['load']!.total).toBe(d.load.carried);
    expect(all['load']!.limit).toBe(d.load.capacity);
    expect(Math.round(all['load']!.parts.reduce((n, p) => n + p.value, 0) * 10) / 10).toBe(d.load.carried);
  });

  it('an ability check is the modifier plus what adds to every check', () => {
    expect(cardLine(card('check-STR'))).toBe('Base -1 · Stone of Good Luck +1 = +0');
  });

  it('an attack\'s damage card lists its dice, Sneak Attack included when it applies', () => {
    const dmg = card('attack-damage-atk-bb');
    expect(dmg.dice!.map((x) => x.dice)).toContain('1d8');
    expect(dmg.parts.some((p) => p.sourceId === 'rapier-plus-1')).toBe(true);
  });

  it('the flying speed names the boots', () => {
    expect(card('fly').parts[0]).toMatchObject({ label: 'Shadow-Step Boots', value: 30, sourceId: 'shadow-step-boots', termKey: 'shadow-step-boots' });
  });

  it('every termKey on every card opens a rules text', () => {
    for (const k of Object.values(all)) {
      for (const key of [k.termKey, ...k.parts.map((p) => p.termKey), ...(k.dice ?? []).map((x) => x.termKey)]) {
        if (key) expect(resolveTerm(key, c, d), `${k.id}: ${key}`).not.toBeNull();
      }
    }
  });

  it('answers null for an id that is not there', () => {
    expect(breakdownCard('save-XYZ', c, d)).toBeNull();
    expect(breakdownCard('attack-hit-nope', c, d)).toBeNull();
    expect(breakdownCard('nonsense', c, d)).toBeNull();
  });
});
