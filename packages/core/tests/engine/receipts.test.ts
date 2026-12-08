/**
 * The "[ROLL] ..." receipt and the "[STATE] ..." line beyond the recorded fixtures: each format,
 * each part of the status, and that both follow the data (another character's pools, items and
 * senses) instead of this character's names.
 */
import { describe, expect, it } from 'vitest';
import { rngFromValues, valueForFace } from '../../src/character/engine/dice';
import { DM_POOLS, rollReceipt, rollStatus, stateSnapshot } from '../../src/character/engine/receipts';
import { applyLucky, applyOutcome, planDamage, planRoll, rollD20, rollDamage, rollFollowUp, rollHitDie } from '../../src/character/engine/rolls';
import type { RollContext } from '../../src/character/engine/types';
import { makeDefaultCharacter } from '../../src/character/model/seed';
import type { Character, ResourcePool } from '../../src/character/model/types';

type Die = [sides: number, face: number];
const rig = (...dice: Die[]) => rngFromValues(dice.map(([sides, face]) => valueForFace(face, sides)));

function chadwick(edit?: (c: Character) => void): Character {
  const c = makeDefaultCharacter();
  edit?.(c);
  return c;
}

const STATUS = '[HP 70/70 · AC 21 Cloak ON · Ring 5/5 · Sorc 2/2]';
const BB: RollContext = { kind: 'attack', attackId: 'atk-bb' };
const BB_DAMAGE: Die[] = [[8, 3], [8, 8], [6, 6], [6, 3], [6, 3]];

describe('rollReceipt', () => {
  const c = chadwick();

  it('a roll: title, total, breakdown, tag, status', () => {
    const pass = rollD20(planRoll(c, { kind: 'save', ability: 'DEX', dc: 15 }), rig([20, 9]));
    expect(rollReceipt(c, pass)).toBe(`[ROLL] DEX Save: 15 (1d20 [9] +6 · PASS DC 15) ${STATUS}`);
    const plain = rollD20(planRoll(c, { kind: 'save', ability: 'DEX' }), rig([20, 10]));
    expect(rollReceipt(c, plain)).toBe(`[ROLL] DEX Save: 16 (1d20 [10] +6) ${STATUS}`);
  });

  it('damage after its attack roll: one line for both, however the pair is handed over', () => {
    const attack = rollD20(planRoll(c, BB), rig([20, 6]));
    const damage = rollDamage(planDamage(c, 'atk-bb', { afterRoll: attack }), rig(...BB_DAMAGE));
    const line = `[ROLL] +1 Rapier + Boom. Blade: 14 to hit (1d20 [6] +8) -> 28 dmg (1d8[3] P + 5 + 1d8[8] BB Th + 3d6[6+3+3] SA) ${STATUS}`;
    expect(rollReceipt(c, attack, damage)).toBe(line);
    expect(rollReceipt(c, damage)).toBe(line);
  });

  it('damage without an attack roll before it is a roll of its own', () => {
    const damage = rollDamage(planDamage(c, 'atk-bb'), rig(...BB_DAMAGE));
    expect(rollReceipt(c, damage)).toBe(`[ROLL] +1 Rapier + Boom. Blade Damage: 28 (1d8[3] P + 5 + 1d8[8] BB Th + 3d6[6+3+3] SA · DMG) ${STATUS}`);
  });

  it('the pair keeps the attack roll as it stood last: after Lucky, the Lucky line', () => {
    const attack = rollD20(planRoll(c, BB), rig([20, 5]));
    const lucky = applyLucky(attack, c, rig([20, 12]));
    const after = chadwick((ch) => applyOutcome(ch, lucky));
    const damage = rollDamage(planDamage(after, 'atk-bb', { afterRoll: lucky }), rig(...BB_DAMAGE));
    expect(rollReceipt(after, damage)).toBe(
      '[ROLL] +1 Rapier + Boom. Blade (Lucky): 20 to hit (Prev 13 vs Lucky d20[12]+8 = 20 · 2/3 LEFT) -> 28 dmg (1d8[3] P + 5 + 1d8[8] BB Th + 3d6[6+3+3] SA) ' +
        STATUS,
    );
  });

  it('follow-ups and hit dice are receipts like any other roll', () => {
    expect(rollReceipt(c, rollFollowUp(c, 'booming-blade-move', rig([8, 1], [8, 1])))).toBe(`[ROLL] Booming Blade Move Trigger: 2 (2d8[1+1] Thunder · MOVED!) ${STATUS}`);
    const hurt = chadwick((ch) => { ch.vitals.hp = 40; });
    const die = rollHitDie(hurt, 'd8', rig([8, 5]));
    const after = chadwick((ch) => {
      ch.vitals.hp = 40;
      applyOutcome(ch, die);
    });
    expect(rollReceipt(after, die)).toBe('[ROLL] Short Rest Hit Die (d8): 7 (1d8[5] +2 CON → HP 47/70 (4d8 left) · HD HEAL) [HP 47/70 · AC 21 Cloak ON · Ring 5/5 · Sorc 2/2]');
  });
});

describe('rollStatus', () => {
  it('temp HP, cover, the Cloak, exhaustion, spell levels in the ring and slots left', () => {
    const c = chadwick((ch) => {
      ch.vitals.hp = 31;
      ch.vitals.temp = 5;
      ch.combat.cover = 5;
      ch.combat.cloakOn = false;
      ch.vitals.exhaustion = 2;
      ch.items.find((i) => i.storage)!.storage!.stored.pop();
      ch.resources.find((r) => r.legacyKey === 'sorc')!.cur = 0;
    });
    expect(rollStatus(c)).toBe('[HP 31/70+5thp · AC 26 (+5 cov) Cloak OFF · Exh 2 · Ring 4/5 · Sorc 0/2]');
    expect(rollStatus(chadwick((ch) => { ch.combat.conditions = ['grappled']; }))).toBe('[HP 70/70 · AC 21 Cloak OFF · Ring 5/5 · Sorc 2/2]');
    expect(rollStatus(chadwick((ch) => { ch.vitals.exhaustion = 4; }))).toBe('[HP 70/35 · AC 21 Cloak ON · Exh 4 · Ring 5/5 · Sorc 2/2]');
    expect(rollStatus(chadwick((ch) => { ch.combat.effects.push({ id: 'fx', key: 'shield-spell', sourceId: 'shield', duration: { kind: 'until-next-turn' } }); }))).toBe(
      '[HP 70/70 · AC 26 Cloak ON · Ring 5/5 · Sorc 2/2]',
    );
  });

  it('the maxima come from the data, and what he does not own is not named', () => {
    const bigger = chadwick((ch) => {
      ch.items.find((i) => i.storage)!.storage!.capacityLevels = 7;
      ch.resources.find((r) => r.legacyKey === 'sorc')!.max = 4;
    });
    expect(rollStatus(bigger)).toBe('[HP 70/70 · AC 21 Cloak ON · Ring 5/7 · Sorc 2/4]');
    const plain = chadwick((ch) => {
      ch.items = ch.items.filter((i) => i.id !== 'cloak-of-displacement' && !i.storage);
      ch.resources = ch.resources.filter((r) => r.legacyKey !== 'sorc');
    });
    expect(rollStatus(plain)).toBe('[HP 70/70 · AC 21]');
  });
});

describe('stateSnapshot', () => {
  it('the default character', () => {
    expect(stateSnapshot(chadwick())).toBe(
      "[STATE] Chadwick VonBroson (Lv 7) | HP 70/70 | AC 21 (Base 21/26 Shld) | Speed 30' · Fly 30' | Init +8 2d20↑ | PassPerc 24, Blindsight 10', Darkvision 60' | Ring 5/5, Sorc 2/2, Lucky 3/3, Raven 3/3, Favored 1/1 | Cloak ON (Disadv vs me)",
    );
  });

  it('lists the pools the old line listed, in its order, and leaves the others out', () => {
    expect(DM_POOLS.map((p) => p.legacyKey)).toEqual(['sorc', 'lucky', 'raven', 'favored', 'surge', 'bm']);
    const c = chadwick((ch) => {
      for (const r of ch.resources) r.cur = 0;
      ch.resources.reverse();
    });
    const line = stateSnapshot(c);
    expect(line).toContain('| Ring 5/5, Sorc 0/2, Lucky 0/3, Raven 0/3, Favored 0/1 |');
    for (const name of ['Second Wind', 'Clockwork', 'Masque']) expect(line).not.toContain(name);
  });

  it('follows the data: another slot pool is listed, a typed speed is shown, effects are named once', () => {
    const second: ResourcePool = {
      id: 'wizard-slots-2',
      name: 'Wizard Slots (2nd)',
      owner: { kind: 'feature', id: 'spellcasting-sorcerer' },
      max: 3,
      cur: 1,
      recharge: 'long',
      legacyRest: 'long',
      legacyKey: 'wiz2',
      ck: null,
    };
    const c = chadwick((ch) => {
      ch.resources.push(second);
      ch.movement.speedOverride = "40' (Haste)";
      ch.combat.effects.push(
        { id: 'fx-1', key: 'raven-queen-resistance', sourceId: null, duration: { kind: 'until-next-turn' } },
        { id: 'fx-2', key: 'potion-of-invulnerability', sourceId: null, duration: { kind: 'minutes', total: 1 } },
        { id: 'fx-3', key: 'shield-spell', sourceId: 'shield', duration: { kind: 'until-next-turn' } },
      );
      ch.combat.concentration = 'greater-invis';
      ch.combat.selfStates = ['dodging', 'hidden'];
      ch.combat.targetStates = ['ally-5ft'];
      ch.combat.conditions = ['prone', 'poisoned'];
      ch.vitals.exhaustion = 1;
      ch.vitals.temp = 9;
    });
    const line = stateSnapshot(c);
    expect(line).toContain("| Speed 40' (Haste) |");
    expect(line).toContain('| HP 70/70 (+9 THP) | AC 26 (Base 21/26 Shld) |');
    expect(line).toContain('Favored 1/1, Wizard Slots (2nd) 1/3 |');
    expect(line.endsWith('| Cloak ON (Disadv vs me) · Shield +5 AC · Resist ALL · Conc: greater-invis · Env: dodging,hidden · Target: ally-5ft · Cond: prone,poisoned · Exh 1')).toBe(true);
    expect(rollStatus(c)).toBe('[HP 70/70+9thp · AC 26 Cloak ON · Exh 1 · Ring 5/5 · Sorc 2/2 · Wizard Slots (2nd) 1/3]');
  });

  it('a shield that is not in hand is named by its own short name', () => {
    const doffed = chadwick((ch) => { ch.items.find((i) => i.id === 'sentinel-shield')!.loc = { carried: true }; });
    expect(stateSnapshot(doffed)).toContain('Cloak ON (Disadv vs me) · Sentinel Shld Doffed');
    const tower = chadwick((ch) => {
      const shield = ch.items.find((i) => i.id === 'sentinel-shield')!;
      shield.name = 'Tower Shield';
      shield.effects = shield.effects.filter((e) => e.type !== 'special');
      shield.loc = { container: 'bag-of-holding' };
    });
    expect(stateSnapshot(tower)).toContain(' · Tower Shld Doffed');
  });

  it('a character without the cloak, the shield, the ring, the pools or the senses: none of them is named', () => {
    const c = chadwick((ch) => {
      ch.identity.name = 'Someone Else';
      ch.items = ch.items.filter((i) => !['cloak-of-displacement', 'sentinel-shield'].includes(i.id) && !i.storage);
      ch.resources = [];
      ch.features = ch.features.filter((f) => !f.effects.some((e) => e.type === 'sense'));
    });
    const line = stateSnapshot(c);
    expect(line.startsWith('[STATE] Someone Else (Lv 7) | HP 70/70 | AC 19 (Base 19/24 Shld) | Speed ')).toBe(true);
    expect(line).toMatch(/\| Init \+8 \| PassPerc 19$/);
    for (const word of ['Cloak', 'Doffed', 'Ring', 'Sorc', 'Lucky', 'Blindsight', 'Darkvision']) expect(line).not.toContain(word);
  });

  it('senses are listed once each, alphabetically, at their longest range', () => {
    const c = chadwick((ch) => {
      ch.features.find((f) => f.id === 'darkvision')!.effects.push({ type: 'sense', sense: 'darkvision', range: 120 }, { type: 'sense', sense: 'truesight', range: 30 });
    });
    expect(stateSnapshot(c)).toContain("PassPerc 24, Blindsight 10', Darkvision 120', Truesight 30' |");
  });
});
