/**
 * derive(), beyond parity: where every number comes from (the parts), that it is pure and plain
 * data, that nothing in it is tied to this one character, the mechanics CLAUDE.md lists as "must
 * not regress", and every rulings switch derive reads.
 */
import { describe, expect, it } from 'vitest';
import { UNLIMITED, derive, slotLevelOfPool } from '../../src/character/engine/derive';
import { ATTACK_BEHAVIOURS, CONDITION_RULES, TIMED_EFFECT_RULES } from '../../src/character/engine/derive/registry';
import { toLegacyDerivedView } from '../../src/character/engine/legacyView';
import { withRulings } from '../../src/character/engine/rulings';
import type { Derived, Total } from '../../src/character/engine/types';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { LEVEL_11_ATTACK, LEVEL_FEATURES, LEVEL_RESOURCES } from '../../src/character/model/catalog/roadmap';
import { CONDITION_IDS } from '../../src/character/model/catalog/rules';
import { parseCharacter } from '../../src/character/model/schema';
import { clone, makeDefaultCharacter } from '../../src/character/model/seed';
import { upgradeCharacter } from '../../src/character/model/upgrade';
import type { AttackEntry, Character, Item } from '../../src/character/model/types';
import { loadFixtures } from '../oracleLoader';

const fixtures = loadFixtures();

function chadwick(edit?: (c: Character) => void): Character {
  const c = makeDefaultCharacter();
  edit?.(c);
  return c;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** Every { total, parts } anywhere inside a value, with its path. */
function totalsIn(value: unknown, path = 'derived', out: [string, Total][] = []): [string, Total][] {
  if (!value || typeof value !== 'object') return out;
  const v = value as Record<string, unknown>;
  if (typeof v.total === 'number' && Array.isArray(v.parts)) out.push([path, v as unknown as Total]);
  for (const [k, child] of Object.entries(v)) totalsIn(child, `${path}.${k}`, out);
  return out;
}

const parts = (t: Total) => t.parts.map((p) => [p.label, p.value]);
const attackOf = (d: Derived, id: string) => d.attacks.find((a) => a.id === id)!;

describe('derive: shape', () => {
  it('every total equals the sum of its parts, in every recorded case', () => {
    let checked = 0;
    for (const oc of fixtures.cases) {
      for (const [path, t] of totalsIn(derive(migrateLegacyState(oc.state)))) {
        expect(t.parts.reduce((n, p) => n + p.value, 0), `${oc.name}: ${path}`).toBe(t.total);
        checked++;
      }
    }
    // 6 saves, 18 skills, 6 tools, AC x2, HP x2, 3 passives, initiative, death, concentration, spell DC and attack, attacks...
    expect(checked).toBeGreaterThan(161 * 50);
  });

  it('is pure: a frozen character is read without a write', () => {
    const c = deepFreeze(chadwick());
    const before = JSON.stringify(c);
    expect(() => derive(c)).not.toThrow();
    expect(JSON.stringify(c)).toBe(before);
  });

  it('is deterministic and plain JSON (no undefined, no Infinity, no class instances)', () => {
    for (const name of ['default', 'level-17-exh-4-bless', 'mix-07']) {
      const c = migrateLegacyState(fixtures.cases.find((x) => x.name === name)!.state);
      const d = derive(c);
      expect(derive(c)).toStrictEqual(d);
      expect(JSON.parse(JSON.stringify(d))).toStrictEqual(d);
    }
  });

  it('the seed, the migrated default save and a character that went through the schema all derive the same', () => {
    const seed = derive(makeDefaultCharacter());
    // The migrated save gets the one-time upgrades at load (src/model/upgrade.ts), as the store does.
    expect(derive(upgradeCharacter(migrateLegacyState(fixtures.cases[0]!.state)).character)).toStrictEqual(seed);
    // The schema lists hit dice as d6, d8, d10; the texts must not depend on key order.
    const parsed = parseCharacter(JSON.parse(JSON.stringify(makeDefaultCharacter())));
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    expect(Object.keys(parsed.character.vitals.hitDice)).toEqual(['d6', 'd8', 'd10']);
    expect(derive(parsed.character)).toStrictEqual(seed);
    expect(seed.hitDice.totalText).toBe('5d8+1d10+1d6');
  });

  it('has a registered rule for every key the tables are indexed by', () => {
    for (const id of CONDITION_IDS) expect(CONDITION_RULES[id], id).toBeDefined();
    // Rows without a builtin key are plain weapon attacks (attackBehaviour); every key that is used is registered.
    for (const a of [...makeDefaultCharacter().attacks, LEVEL_11_ATTACK]) if (a.builtin != null) expect(ATTACK_BEHAVIOURS[a.builtin], a.id).toBeDefined();
    expect(Object.keys(TIMED_EFFECT_RULES)).toHaveLength(7);
  });
});

describe('derive: where the default numbers come from', () => {
  const d = derive(chadwick());

  it('armor class 21', () => {
    expect(parts(d.ac.base)).toEqual([
      ['Serpent Scale Armor', 14],
      ['Dexterity', 4],
      ['Sentinel Shield', 2],
      ['Blessing of Protection', 1],
    ]);
    expect(d.ac.base.parts.map((p) => p.sourceId)).toEqual(['serpent-scale-armor', undefined, 'sentinel-shield', 'blessing-of-protection']);
    expect(d.ac.base.parts.map((p) => p.key)).toEqual(['armor', 'ability', 'shield', 'gift']);
    expect(d.ac).toMatchObject({ formula: '14+4 +2 Shld +1 Gift = 21', withShieldSpell: 26, armorItemId: 'serpent-scale-armor', shieldItemId: 'sentinel-shield', shieldHeld: true, cover: 0 });
    expect(d.ac.total.total).toBe(21);
  });

  it('saves: ability, proficiency, the stone and the gift', () => {
    expect(parts(d.saves.CON.bonus)).toEqual([
      ['Constitution', 2],
      ['Proficiency', 3],
      ['Blessing of Protection', 1],
      ['Stone of Good Luck', 1],
    ]);
    expect(parts(d.saves.STR.bonus)).toEqual([
      ['Strength', -1],
      ['Blessing of Protection', 1],
      ['Stone of Good Luck', 1],
    ]);
    expect(d.saves.DEX).toMatchObject({ proficient: false, autoFail: [] });
    expect(d.saves.WIS.proficient).toBe(true);
    expect(parts(d.deathSave.bonus)).toEqual([
      ['Blessing of Protection', 1],
      ['Stone of Good Luck', 1],
    ]);
    expect(d.concentrationSave.bonus.total).toBe(7);
    expect(d.concentrationSave.roll.mode).toBe('advantage');
  });

  it('skills and passives', () => {
    expect(parts(d.skills.stealth.bonus)).toEqual([
      ['Dexterity', 4],
      ['Expertise', 6],
      ['Stone of Good Luck', 1],
    ]);
    expect(d.skills.stealth).toMatchObject({ name: 'Stealth', ability: 'DEX', rank: 2, reliableFloor: null });
    expect(parts(d.skills.athletics.bonus)).toEqual([
      ['Strength', -1],
      ['Stone of Good Luck', 1],
    ]);
    expect(parts(d.passives.perception)).toEqual([
      ['Base', 10],
      ['Wisdom', 2],
      ['Expertise', 6],
      ['Stone of Good Luck', 1],
      ['Advantage', 5],
    ]);
    expect(d.passives.insight.total).toBe(16);
    expect(d.passives.investigation.total).toBe(14);
  });

  it('initiative: DEX, Rakish Audacity (CHA) and the stone, with the shield advantage', () => {
    expect(parts(d.initiative.bonus)).toEqual([
      ['Dexterity', 4],
      ['Rakish Audacity', 3],
      ['Stone of Good Luck', 1],
    ]);
    expect(d.initiative.roll).toMatchObject({ mode: 'advantage', dice: 2, advantageReasons: ['Sentinel Shld'] });
  });

  it('tools: the four permanent ones and the two trance tools', () => {
    expect(d.tools.map((t) => [t.id, t.ability, t.rank, t.bonus.total, t.origin])).toEqual([
      ['thieves-tools', 'DEX', 1, 8, 'permanent'],
      ['disguise-kit', 'CHA', 1, 7, 'permanent'],
      ['forgery-kit', 'DEX', 1, 8, 'permanent'],
      ['gaming-set', 'CHA', 1, 7, 'permanent'],
      ['trance-1', 'WIS', 1, 6, 'trance'],
      ['trance-2', 'WIS', 1, 6, 'trance'],
    ]);
  });

  it('spellcasting, classes, levels', () => {
    expect(d).toMatchObject({ level: 7, proficiencyBonus: 3, cantripTier: 2, classes: { sorcerer: 1, fighter: 1, rogue: 5 } });
    expect(d.spellcasting.ability).toBe('CHA');
    expect(parts(d.spellcasting.saveDc)).toEqual([
      ['Base', 8],
      ['Proficiency bonus', 3],
      ['Charisma', 3],
    ]);
    expect(d.spellcasting.attackBonus.total).toBe(6);
    expect(d.sneakAttack).toEqual({ dice: 3, average: 10.5 });
    expect(d.has).toEqual({ alert: false, tough: false, evasion: false, reliableTalent: false, studentOfWar: false, elegantManeuver: false, blindFighting: true, defenseStyle: false });
  });

  it('hit points: the house rule and the PHB average', () => {
    expect(d.hp.max).toBe(70);
    expect(d.hp.effectiveMax).toBe(70);
    expect(d.hp.maxHpRule.total).toBe(70);
    expect(d.hp.maxHpRule.parts.map((p) => p.value)).toEqual([8, 12, 50]);
    expect(d.hp.phbAverage.total).toBe(51);
    expect(d.hp.phbAverage.parts.map((p) => p.value)).toEqual([8, 8, 35]);
    expect(d.hitDice).toEqual({
      pools: [
        { die: 'd8', sides: 8, cur: 5, max: 5 },
        { die: 'd10', sides: 10, cur: 1, max: 1 },
        { die: 'd6', sides: 6, cur: 1, max: 1 },
      ],
      totalText: '5d8+1d10+1d6',
      currentText: '5d8+1d10+1d6',
    });
  });

  it('load, coins, attunement', () => {
    expect(d.load).toMatchObject({ carried: 76, capacity: 120, withinCapacity: true, bodyWeight: 190, effectiveBodyWeight: 190, weightText: '190 lb (266 lb w/ gear)', coinCount: 175, coinWeight: 3.5, totalGp: 1525, unknownWeightIds: [] });
    expect(d.load.containers).toEqual([{ id: 'bag-of-holding', name: 'Bag of Holding (Campaign)', contents: 67, capacity: 500 }]);
    expect(d.attunement).toEqual({ count: 3, limit: 3, itemIds: ['cloak-of-displacement', 'ring-of-spell-storing', 'stone-of-good-luck'] });
  });

  it('movement, senses, cloak, mount', () => {
    expect(d.movement).toEqual({ mode: 'boots', walk: 30, fly: 30, flyBase: 30, hover: true, mountFly: 90, immobilized: false, halved: false, text: "30' · Fly 30'" });
    expect(d.senses).toEqual([
      { sense: 'blindsight', range: 10, sourceId: 'fighting-style' },
      { sense: 'darkvision', range: 60, sourceId: 'darkvision' },
    ]);
    expect(d.cloak).toEqual({ present: true, on: true, suppressed: false, reasons: [] });
    expect(d.mount).toEqual({ ac: 12, shieldShared: false, hp: 59, maxHp: 59 });
    expect(d.resistances).toEqual([{ damage: 'necrotic', sourceId: 'necrotic-resistance', label: 'Necrotic Resistance', temporary: false }]);
    expect(d.active).toEqual([]);
  });

  it('resources: every pool with its maximum, and the ring as a derived pool', () => {
    expect(d.resources.map((r) => [r.id, r.cur, r.max])).toEqual([
      ['sorcerer-slots-1', 2, 2],
      ['lucky', 3, 3],
      ['raven-queen', 3, 3],
      ['favored-by-the-gods', 1, 1],
      ['second-wind', 1, 1],
      ['clockwork-amulet', 1, 1],
      ['masque-charm', 1, 1],
      ['ring-levels', 5, 5],
    ]);
    expect(d.resources.find((r) => r.id === 'ring-levels')).toMatchObject({ ownerId: 'ring-of-spell-storing', recharge: 'manual', ck: 'ring-spell-storing' });
    expect(d.ring).toEqual({
      itemId: 'ring-of-spell-storing',
      levelsStored: 5,
      capacity: 5,
      spells: [
        { spell: 'shield', name: 'Shield', level: 1, count: 3 },
        { spell: 'absorb-elements', name: 'Absorb Elements', level: 1, count: 1 },
        { spell: 'bless', name: 'Bless', level: 1, count: 1 },
      ],
    });
  });

  it('a pool whose maximum is the proficiency bonus follows the level', () => {
    const lv13 = derive(chadwick((c) => { c.level = 13; }));
    expect(lv13.resources.find((r) => r.id === 'raven-queen')!.max).toBe(5);
  });
});

describe('derive: attacks', () => {
  const d = derive(chadwick());

  it('Booming Blade with the +1 rapier', () => {
    const a = attackOf(d, 'atk-bb');
    expect(parts(a.toHit!)).toEqual([
      ['Dexterity', 4],
      ['Proficiency bonus', 3],
      ['+1 Rapier', 1],
    ]);
    expect(a).toMatchObject({ kind: 'melee', cost: 'action', saveDc: null, hitLabel: '+8', damageLabel: '1d8+5 + 1d8 Th', average: 24.5, note: '+2d8 Th if target moves 5+ ft · Fancy Footwork (no OA)' });
    expect(a.damage.terms).toEqual([
      { dice: { count: 1, sides: 8 }, label: 'P', damageType: 'piercing', doublesOnCrit: true, sourceId: 'rapier-plus-1' },
      { dice: { count: 1, sides: 8 }, label: 'BB Th', damageType: 'thunder', doublesOnCrit: true, sourceId: 'booming-blade' },
    ]);
    expect(parts(a.damage.flat)).toEqual([
      ['Dexterity', 4],
      ['+1 Rapier', 1],
    ]);
    expect(a.sneakAttack).toEqual({ eligible: true, dice: 3, reason: 'Rakish Audacity' });
    expect(a.readiness).toEqual({ ready: true, locationLabel: 'Main hand', cost: null, note: null });
  });

  it('the War Caster opportunity attack: movement dice are in, and never double (must not regress)', () => {
    const a = attackOf(d, 'atk-oa');
    expect(a.cost).toBe('reaction');
    expect(a.damage.terms.map((t) => [t.dice.count, t.dice.sides, t.label, t.doublesOnCrit])).toEqual([
      [1, 8, 'P', true],
      [1, 8, 'BB Hit', true],
      [2, 8, 'BB Move (no crit)', false],
    ]);
    expect(a.damageLabel).toBe('1d8+5 + 1d8 Hit (+2d8 Move)');
    expect(a.average).toBe(33.5);
    const lv17 = attackOf(derive(chadwick((c) => { c.level = 17; })), 'atk-oa');
    expect(lv17.damage.terms.map((t) => [t.dice.count, t.label, t.doublesOnCrit])).toEqual([
      [1, 'P', true],
      [3, 'BB Hit', true],
      [4, 'BB Move (no crit)', false],
    ]);
  });

  it('Mind Sliver: a save against the spell DC, no attack roll, dice that never double', () => {
    const a = attackOf(d, 'atk-ms');
    expect(a).toMatchObject({ kind: 'save', toHit: null, roll: null, saveDc: 14, hitLabel: 'DC 14', damageLabel: '2d6 Psychic', average: 7, note: 'INT Save DC 14 · -1d4 next save · Ignores ½ & ¾ cover' });
    expect(a.damage.terms).toEqual([{ dice: { count: 2, sides: 6 }, label: 'Psychic (-1d4 next save)', damageType: 'psychic', doublesOnCrit: false, sourceId: 'mind-sliver' }]);
    expect(a.damage.flat).toEqual({ total: 0, parts: [] });
    expect(a.sneakAttack.eligible).toBe(false);
  });

  it('the longbow and the dagger read their weapon: dice, range, silvered, where it is', () => {
    const bow = attackOf(d, 'atk-bow');
    expect(bow).toMatchObject({ hitLabel: '+7', damageLabel: '1d8+4 Piercing', average: 8.5, note: "150/600' · ⚠ Doff Shield (1 Act) for 2H! Needs Adv/Ally for SA" });
    expect(bow.sneakAttack).toEqual({ eligible: false, dice: 3, reason: 'Ranged: needs advantage or an ally' });
    expect(bow.readiness).toMatchObject({ ready: false, locationLabel: 'Bag of Holding (Campaign)', cost: 'action' });
    expect(bow.readiness.note).toContain('1 action to take out');
    expect(bow.readiness.note).toContain('doff the shield');
    const dagger = attackOf(d, 'atk-dag');
    expect(dagger).toMatchObject({ hitLabel: '+7', damageLabel: '1d4+4 Piercing', average: 6.5, note: "20/60' · Keep Shield ON · Underwater-safe · Silvered" });
    expect(dagger.damage.terms[0]).toMatchObject({ dice: { count: 1, sides: 4 }, label: 'P', sourceId: 'silvered-dagger' });
    expect(dagger.readiness).toMatchObject({ ready: false, cost: 'action' });

    const doffed = attackOf(derive(chadwick((c) => { c.items.find((i) => i.id === 'sentinel-shield')!.loc = { carried: true }; })), 'atk-bow');
    expect(doffed.note).toBe("150/600' · Shield doffed · Steady Aim/Hidden → 3d20↑ + SA");
  });

  it('a weapon that changes changes the row: the numbers are not written into the engine', () => {
    const c = chadwick((ch) => {
      const rapier = ch.items.find((i) => i.id === 'rapier-plus-1')!;
      rapier.name = 'Flame Tongue Rapier';
      const profile = rapier.effects.find((e) => e.type === 'attack');
      if (profile?.type === 'attack') Object.assign(profile.profile, { magicBonus: 2, damage: [{ count: 2, sides: 6 }], damageType: 'slashing' });
    });
    const a = attackOf(derive(c), 'atk-bb');
    expect(a.toHit!.total).toBe(9);
    expect(a.damageLabel).toBe('2d6+6 + 1d8 Th');
    expect(a.damage.terms[0]).toMatchObject({ dice: { count: 2, sides: 6 }, label: 'S', damageType: 'slashing' });
    expect(a.average).toBe(7 + 6 + 4.5 + 10.5);
  });

  it('hit labels: 3d20, 2d20 in 2d20 mode, disadvantage', () => {
    const label = (edit: (c: Character) => void) => attackOf(derive(chadwick(edit)), 'atk-bb').hitLabel;
    expect(label((c) => { c.combat.rollMode = 'adv'; })).toBe('+8 3d20↑');
    expect(label((c) => { c.combat.rollMode = 'adv2'; })).toBe('+8 2d20↑');
    expect(label((c) => { c.combat.rollMode = 'disadv'; })).toBe('+8 ▼');
    expect(label((c) => { c.combat.rollMode = 'adv'; c.combat.conditions = ['poisoned']; })).toBe('+8');
  });

  it('the Riposte row uses the superiority die of the Battle Master pool', () => {
    const c = chadwick((ch) => {
      ch.level = 11;
      ch.attacks.splice(3, 0, clone(LEVEL_11_ATTACK));
      for (const l of LEVEL_FEATURES) if (l.minLevel <= 11) ch.features.push(clone(l.feature));
      for (const l of LEVEL_RESOURCES) if (l.minLevel <= 11) ch.resources.push(clone(l.pool));
    });
    const a = attackOf(derive(c), 'atk-bm');
    expect(a).toMatchObject({ cost: 'reaction', damageLabel: '1d8+5 + 1d8 Sup', note: 'Reaction on melee miss/approach · +1d8 Sup + 2nd 4d6 SA!', average: 4.5 + 5 + 4.5 + 14 });
    c.resources.find((r) => r.id === 'superiority-dice')!.die = 10;
    expect(attackOf(derive(c), 'atk-bm').damageLabel).toBe('1d8+5 + 1d10 Sup');
  });

  it('a row written by hand: ability, bonus and formula', () => {
    const custom = (over: Partial<AttackEntry> & { custom: NonNullable<AttackEntry['custom']> }): AttackEntry => ({
      id: 'atk-x', name: 'Custom', kind: 'melee', weapon: null, spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: '', ...over,
    });
    const withRow = (row: AttackEntry) => attackOf(derive(chadwick((c) => { c.attacks.push(row); })), 'atk-x');

    const sword = withRow(custom({ custom: { stat: 'STR', bonus: 1, damage: '1d8+3 + 2d6 Fire' } }));
    expect(parts(sword.toHit!)).toEqual([['Strength', -1], ['Proficiency bonus', 3], ['Bonus', 1]]);
    expect(sword).toMatchObject({ hitLabel: '+3', damageLabel: '1d8+3 + 2d6 Fire', note: '', average: 4.5 + 7 + 3 });
    expect(sword.damage.terms.map((t) => [t.dice.count, t.dice.sides, t.label, t.doublesOnCrit])).toEqual([[1, 8, '', true], [2, 6, '', true]]);
    expect(sword.damage.flat.total).toBe(3);

    // No dice and no signed number in the formula: 1d8 plus ability modifier and bonus.
    const bare = withRow(custom({ custom: { stat: 'CHA', bonus: 2, damage: 'Radiant' }, note: 'mine' }));
    expect(bare).toMatchObject({ hitLabel: '+8', damageLabel: 'Radiant', note: 'mine', average: 4.5 + 5 });

    const spell = withRow(custom({ kind: 'save', custom: { stat: 'SAVE', bonus: 0, damage: '3d6' } }));
    expect(spell).toMatchObject({ toHit: null, roll: null, saveDc: 14, hitLabel: 'DC 14', average: 10.5 });

    const sneaky = withRow(custom({ kind: 'ranged', sneak: true, elven: true, custom: { stat: 'DEX', bonus: 0, damage: '1d6+4' } }));
    expect(sneaky.sneakAttack).toMatchObject({ eligible: false, reason: 'Ranged: needs advantage or an ally' });
  });

  it('a row that only names a weapon is a plain weapon attack', () => {
    const c = chadwick((ch) => {
      ch.attacks.push({ id: 'atk-stab', name: 'Dagger stab', kind: 'melee', weapon: 'silvered-dagger', spell: null, cost: 'action', builtin: null, sneak: true, elven: true, ck: null, note: '', custom: null });
    });
    const a = attackOf(derive(c), 'atk-stab');
    expect(a).toMatchObject({ hitLabel: '+7', damageLabel: '1d4+4 Piercing', note: '', average: 2.5 + 4 + 10.5 });
    expect(a.sneakAttack.reason).toBe('Rakish Audacity');
  });

  it('a finesse weapon attacks with DEX as the old rows did (legacy 1860), and with the better of STR and DEX once Rulings.weaponRowsAlwaysUseDex is off', () => {
    const strongChar = chadwick((c) => { c.abilities.STR = 20; c.abilities.DEX = 12; });
    expect(parts(attackOf(derive(strongChar), 'atk-bb').toHit!)[0]).toEqual(['Dexterity', 1]);
    const strong = attackOf(derive(strongChar, withRulings({ weaponRowsAlwaysUseDex: false })), 'atk-bb');
    expect(parts(strong.toHit!)[0]).toEqual(['Strength', 5]);
    const bow = attackOf(derive(chadwick((c) => { c.abilities.STR = 20; c.abilities.DEX = 12; })), 'atk-bow');
    expect(parts(bow.toHit!)[0]).toEqual(['Dexterity', 1]);
  });
});

describe('derive: states and conditions', () => {
  it('Cloak of Displacement: suppressed by each of the seven conditions and at exhaustion 5 (must not regress)', () => {
    for (const id of ['grappled', 'restrained', 'incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'] as const) {
      const d = derive(chadwick((c) => { c.combat.conditions = [id]; }));
      expect(d.cloak, id).toEqual({ present: true, on: false, suppressed: true, reasons: [id] });
    }
    for (const id of ['prone', 'poisoned', 'blinded', 'frightened', 'charmed', 'deafened', 'invisible', 'surprised'] as const) {
      expect(derive(chadwick((c) => { c.combat.conditions = [id]; })).cloak.suppressed, id).toBe(false);
    }
    expect(derive(chadwick((c) => { c.vitals.exhaustion = 4; })).cloak.suppressed).toBe(false);
    expect(derive(chadwick((c) => { c.vitals.exhaustion = 5; })).cloak).toMatchObject({ on: false, suppressed: true, reasons: ['Exh 5 (Speed 0)'] });
    const both = derive(chadwick((c) => { c.combat.conditions = ['stunned', 'prone', 'grappled']; c.vitals.exhaustion = 5; }));
    expect(both.cloak.reasons).toEqual(['stunned/grappled', 'Exh 5 (Speed 0)']);
  });

  it('Cloak: switched off by damage is "off", not "suppressed"; without the cloak it is not present', () => {
    expect(derive(chadwick((c) => { c.combat.cloakOn = false; })).cloak).toEqual({ present: true, on: false, suppressed: false, reasons: [] });
    const unattuned = derive(chadwick((c) => { c.items.find((i) => i.id === 'cloak-of-displacement')!.attunement!.attuned = false; }));
    expect(unattuned.cloak).toMatchObject({ present: false, on: false });
    expect(unattuned.attunement.count).toBe(2);
  });

  it('the oil cancels Paralyzed and Restrained for the cloak, movement and saves', () => {
    const d = derive(chadwick((c) => { c.combat.conditions = ['paralyzed', 'restrained']; c.combat.selfStates = ['oil-fom']; }));
    expect(d.cloak.suppressed).toBe(false);
    expect(d.movement.immobilized).toBe(false);
    expect(d.saves.DEX.autoFail).toEqual([]);
    expect(d.saves.DEX.roll.mode).toBe('normal');
  });

  it('exhaustion: half speed at 2, half max HP at 4, speed 0 at 5', () => {
    const at = (n: number) => derive(chadwick((c) => { c.vitals.exhaustion = n; }));
    expect(at(1).movement).toMatchObject({ walk: 30, fly: 30, halved: false });
    expect(at(2).movement).toMatchObject({ walk: 15, fly: 15, flyBase: 30, halved: true, text: "15' · Fly 15'" });
    expect(at(3).hp.effectiveMax).toBe(70);
    expect(at(4).hp.effectiveMax).toBe(35);
    expect(at(5).movement).toMatchObject({ walk: 0, fly: 0, mountFly: 0, immobilized: true, halved: false, text: "0' (Immobilized)" });
    expect(at(4).active[0]).toEqual({ id: 'exhaustion', label: 'Exhaustion 4', kind: 'condition', text: 'Disadv Checks · ½ Speed · Disadv Attacks/Saves/Death · ½ Max HP' });
  });

  it('speed texts', () => {
    const text = (edit: (c: Character) => void) => derive(chadwick(edit)).movement.text;
    expect(text((c) => { c.movement.mode = 'foot'; })).toBe("30' (On Foot)");
    expect(text((c) => { c.movement.mode = 'mount'; })).toBe("Pegasus Fly 90'");
    expect(text((c) => { c.combat.selfStates = ['steady-aim']; })).toBe("0' (Steady Aim)");
    expect(text((c) => { c.combat.selfStates = ['steady-aim']; c.combat.conditions = ['grappled']; })).toBe("0' (Steady Aim)");
    expect(text((c) => { c.combat.conditions = ['grappled']; })).toBe("0' (Immobilized)");
  });

  it('the boots: over capacity, the two other rulings, petrified, taken off', () => {
    const move = (edit: (c: Character) => void) => derive(chadwick(edit)).movement;
    expect(move((c) => { c.abilities.STR = 4; })).toMatchObject({ fly: 0, flyBase: 0, hover: false, text: "30' (On Foot)" });
    expect(move((c) => { c.movement.bootsMode = 'sprint50'; })).toMatchObject({ fly: 50, text: "30' · Fly 50'" });
    // Broom of Flying numbers: 266 lb with gear is above 200, so 30 ft; capacity does not matter.
    expect(move((c) => { c.movement.bootsMode = 'raw-broom'; c.abilities.STR = 4; })).toMatchObject({ fly: 30 });
    expect(move((c) => { c.movement.bootsMode = 'raw-broom'; c.identity.details.bodyWeightLb = 100; })).toMatchObject({ fly: 50 });
    expect(move((c) => { c.movement.bootsMode = 'raw-broom'; c.identity.details.bodyWeightLb = 330; })).toMatchObject({ fly: 0 });
    expect(move((c) => { c.combat.conditions = ['petrified']; })).toMatchObject({ fly: 0, flyBase: 0, immobilized: true });
    expect(move((c) => { c.items.find((i) => i.id === 'shadow-step-boots')!.loc = { carried: true }; })).toMatchObject({ fly: 0, text: "30' (On Foot)" });
  });

  it('petrified: body weight x10', () => {
    const d = derive(chadwick((c) => { c.combat.conditions = ['petrified']; }));
    expect(d.load).toMatchObject({ bodyWeight: 190, effectiveBodyWeight: 1900, weightText: '190 lb (1976 lb w/ gear)' });
    expect(d.saves.STR.autoFail).toEqual(['petrified']);
  });

  it('cover: AC and DEX saves', () => {
    const d = derive(chadwick((c) => { c.combat.cover = 5; }));
    expect(d.ac).toMatchObject({ cover: 5, formula: '14+4 +2 Shld +1 Gift +5 Cov = 26' });
    expect(d.ac.base.total).toBe(26);
    expect(parts(d.saves.DEX.bonus).at(-1)).toEqual(['Cover', 5]);
    expect(d.saves.DEX.bonus.total).toBe(11);
    expect(d.saves.CON.bonus.total).toBe(7);
    expect(d.concentrationSave.bonus.total).toBe(7);
  });

  it('the Shield spell: +5 on the total, not on the base; shared with the mount', () => {
    const d = derive(chadwick((c) => { c.combat.effects.push({ id: 'fx', key: 'shield-spell', sourceId: 'shield', duration: { kind: 'until-next-turn' } }); }));
    expect(d.ac.base.total).toBe(21);
    expect(d.ac.total.total).toBe(26);
    expect(d.ac.total.parts.at(-1)).toMatchObject({ label: 'Shield +5 AC', value: 5, key: 'shield-spell', sourceId: 'shield' });
    expect(d.ac.formula).toBe('14+4 +2 Shld +1 Gift = 21');
    expect(d.mount).toMatchObject({ ac: 17, shieldShared: true });
    expect(d.active).toEqual([{ id: 'fx', label: 'Shield +5 AC', kind: 'effect', text: null }]);
  });

  it('Defense style, manual AC, shield doffed, armor off', () => {
    const defense = derive(migrateLegacyState({ ...fixtures.cases[0]!.state, styleMode: 'defense' }));
    expect(defense.ac.formula).toBe('14+4 +2 Shld +1 Gift +1 Def = 22');
    expect(defense.has).toMatchObject({ blindFighting: false, defenseStyle: true });
    expect(defense.senses.map((s) => s.sense)).toEqual(['darkvision']);
    expect(derive(chadwick((c) => { c.settings.manual.acMisc = -1; })).ac.formula).toBe('14+4 +2 Shld +1 Gift -1 = 20');
    const doffed = derive(chadwick((c) => { c.items.find((i) => i.id === 'sentinel-shield')!.loc = { carried: true }; }));
    expect(doffed.ac).toMatchObject({ formula: '14+4 +1 Gift = 19', shieldHeld: false, shieldItemId: 'sentinel-shield' });
    expect(doffed.passives.perception.total).toBe(19);
    const bare = derive(chadwick((c) => { c.items.find((i) => i.id === 'serpent-scale-armor')!.loc = { carried: true }; }));
    expect(bare.ac).toMatchObject({ formula: '10+4 +2 Shld +1 Gift = 17', armorItemId: null });
    expect(bare.ac.base.parts[0]).toMatchObject({ label: 'Unarmored', value: 10, key: 'armor' });
  });

  it('armor with a DEX cap', () => {
    const d = derive(chadwick((c) => {
      const armor = c.items.find((i) => i.id === 'serpent-scale-armor')!;
      armor.effects = [{ type: 'ac.base', base: 15, dexCap: 2 }];
    }));
    expect(d.ac.formula).toBe('15+2 +2 Shld +1 Gift = 20');
  });

  it('Pass without Trace: +10 Stealth, named in the parts', () => {
    const d = derive(chadwick((c) => { c.combat.concentration = 'pass-without-trace'; }));
    expect(parts(d.skills.stealth.bonus).at(-1)).toEqual(['Pass without Trace', 10]);
    expect(d.skills.stealth.bonus.total).toBe(21);
    expect(d.skills.perception.bonus.total).toBe(9);
    expect(d.active).toEqual([{ id: 'pass-without-trace', label: 'Pass w/o Trace (+10)', kind: 'concentration', text: null }]);
  });

  it('Reliable Talent: a floor of 10 + bonus on proficient skills only', () => {
    const c = chadwick((ch) => { ch.features.push(clone(LEVEL_FEATURES.find((l) => l.feature.id === 'reliable-talent')!.feature)); });
    const d = derive(c);
    expect(d.has.reliableTalent).toBe(true);
    expect(d.skills.stealth.reliableFloor).toBe(21);
    expect(d.skills.athletics.reliableFloor).toBeNull();
  });

  it('Alert and Tough come from the features: +5 initiative, +2 HP per level in the HP rule', () => {
    const c = chadwick((ch) => {
      for (const id of ['alert', 'tough']) ch.features.push(clone(LEVEL_FEATURES.find((l) => l.feature.id === id)!.feature));
    });
    const d = derive(c);
    expect(d.has).toMatchObject({ alert: true, tough: true });
    expect(d.initiative.bonus.total).toBe(13);
    expect(d.hp.maxHpRule.total).toBe(84);
    expect(d.hp.maxHpRule.parts.at(-1)).toMatchObject({ value: 14, key: 'tough' });
    expect(d.hp.phbAverage.total).toBe(65);
  });

  it('temporary resistances are listed with their source', () => {
    const d = derive(chadwick((c) => { c.combat.effects.push({ id: 'fx', key: 'raven-queen-resistance', sourceId: 'blessing-of-the-raven-queen', duration: { kind: 'until-next-turn' } }); }));
    expect(d.resistances.at(-1)).toEqual({ damage: 'all', sourceId: 'blessing-of-the-raven-queen', label: 'Resist ALL', temporary: true });
  });

  it('hit dice texts drop empty pools and say "0 HD" when nothing is left', () => {
    const d = derive(chadwick((c) => { c.vitals.hitDice.d8.cur = 2; c.vitals.hitDice.d10.cur = 0; }));
    expect(d.hitDice.currentText).toBe('2d8+1d6');
    expect(d.hitDice.totalText).toBe('5d8+1d10+1d6');
    const none = derive(chadwick((c) => { for (const k of ['d6', 'd8', 'd10'] as const) c.vitals.hitDice[k].cur = 0; }));
    expect(none.hitDice.currentText).toBe('0 HD');
  });

  it('an item with no known weight on his person is flagged', () => {
    const d = derive(chadwick((c) => { c.items.find((i) => i.id === 'oil-of-slipperiness')!.loc = { slot: 'belt' }; }));
    expect(d.load.unknownWeightIds).toEqual(['oil-of-slipperiness']);
    expect(d.load.carried).toBe(76);
  });
});

describe('derive: casting sources', () => {
  const sources = (d: Derived, spell: string) => d.casting.find((x) => x.spell === spell)?.sources ?? [];

  it('Shield: a slot, the ring, a scroll', () => {
    const d = derive(chadwick());
    expect(sources(d, 'shield')).toEqual([
      { kind: 'slot', id: 'sorcerer-slots-1', label: 'Sorcerer Slots (1st)', available: 2, components: 'normal', blockedBy: null },
      { kind: 'ring', id: 'ring-of-spell-storing', label: 'Ring of Spell Storing', available: 3, components: 'none', blockedBy: null },
      { kind: 'scroll', id: 'spell-scroll-shield', label: 'Spell Scroll: Shield', available: 6, components: 'normal', blockedBy: null },
    ]);
    expect(sources(d, 'booming-blade')).toEqual([{ kind: 'at-will', id: null, label: 'Cantrip', available: UNLIMITED, components: 'normal', blockedBy: null }]);
    expect(sources(d, 'death-ward')).toEqual([{ kind: 'item', id: 'tattoo-death-ward', label: 'Spellwrought Tattoo: Death Ward', available: 2, components: 'none', blockedBy: null }]);
    expect(sources(d, 'disguise-self')).toEqual([{ kind: 'item', id: 'masque-charm', label: 'Masque Charm', available: 1, components: 'none', blockedBy: null }]);
    expect(d.casting.map((x) => x.spell)).toEqual(['booming-blade', 'green-flame-blade', 'guidance', 'mind-sliver', 'shield', 'absorb-elements', 'bless', 'find-greater-steed', 'wall-of-force', 'death-ward', 'greater-restoration', 'disguise-self']);
  });

  it('Silence blocks verbal spells from slots; the ring needs no components; Absorb Elements has no verbal part', () => {
    const d = derive(chadwick((c) => { c.combat.selfStates = ['silence']; }));
    expect(sources(d, 'shield').map((s) => [s.kind, s.blockedBy])).toEqual([
      ['slot', 'Silence: verbal component'],
      ['ring', null],
      ['scroll', null],
    ]);
    expect(sources(d, 'absorb-elements').map((s) => s.blockedBy)).toEqual([null, null, null]);
    expect(sources(d, 'mind-sliver')[0]!.blockedBy).toBe('Silence: verbal component');
    expect(sources(d, 'booming-blade')[0]!.blockedBy).toBeNull();
    expect(sources(d, 'bless')[0]!.blockedBy).toBe('Silence: verbal component');
  });

  it('spent pools and used-up items show as 0, and an unattuned ring is blocked', () => {
    const d = derive(chadwick((c) => {
      c.resources.find((r) => r.id === 'sorcerer-slots-1')!.cur = 0;
      c.resources.find((r) => r.id === 'masque-charm')!.cur = 0;
      c.items.find((i) => i.id === 'tattoo-death-ward')!.qty = 0;
      c.items.find((i) => i.id === 'ring-of-spell-storing')!.attunement!.attuned = false;
    }));
    expect(sources(d, 'shield')[0]!.available).toBe(0);
    expect(sources(d, 'shield')[1]).toMatchObject({ kind: 'ring', available: 3, blockedBy: 'Not worn and attuned' });
    expect(sources(d, 'disguise-self')[0]!.available).toBe(0);
    expect(sources(d, 'death-ward')[0]!.available).toBe(0);
  });

  it('a slot pool is recognised by its id', () => {
    expect(slotLevelOfPool('sorcerer-slots-1')).toBe(1);
    expect(slotLevelOfPool('wizard-slots-3')).toBe(3);
    expect(slotLevelOfPool('lucky')).toBeNull();
  });
});

describe('derive: another character', () => {
  /** A level 5 character with none of Chadwick's things: no items, features, attacks, pools or spells. */
  function stranger(edit?: (c: Character) => void): Character {
    const c = makeDefaultCharacter();
    c.identity.name = 'Someone Else';
    c.level = 5;
    // a save from before the class list: the classes come from the old split of the level
    delete c.classes;
    c.abilities = { STR: 16, DEX: 12, CON: 15, INT: 10, WIS: 9, CHA: 8 };
    c.proficiencies.saves = ['STR', 'CON'];
    for (const k of Object.keys(c.proficiencies.skills) as (keyof typeof c.proficiencies.skills)[]) c.proficiencies.skills[k] = 0;
    c.proficiencies.skills.athletics = 1;
    c.proficiencies.tools = [];
    c.proficiencies.tranceTools = ['', ''];
    c.items = [];
    c.features = [];
    c.attacks = [];
    c.resources = [];
    c.spells = [];
    c.vitals.maxHp = 40;
    c.vitals.hp = 40;
    c.movement.mode = 'foot';
    edit?.(c);
    return c;
  }

  it('gets no bonus, advantage, flight or cloak that it does not own', () => {
    const c = stranger();
    const d = derive(c);
    expect(d.ac).toMatchObject({ formula: '10+1 = 11', armorItemId: null, shieldItemId: null, shieldHeld: false });
    expect(parts(d.ac.base)).toEqual([['Unarmored', 10], ['Dexterity', 1]]);
    expect(parts(d.initiative.bonus)).toEqual([['Dexterity', 1]]);
    expect(d.initiative.roll).toMatchObject({ mode: 'normal', advantageReasons: [] });
    expect(d.skills.perception.roll.mode).toBe('normal');
    expect(d.passives.perception.total).toBe(9);
    expect(parts(d.saves.STR.bonus)).toEqual([['Strength', 3], ['Proficiency', 3]]);
    expect(d.saves.WIS.bonus.total).toBe(-1);
    expect(d.deathSave.bonus).toEqual({ total: 0, parts: [] });
    expect(d.concentrationSave.roll.mode).toBe('normal');
    expect(d.skills.athletics.bonus.total).toBe(6);
    expect(d.tools).toEqual([]);
    expect(d.movement).toMatchObject({ walk: 30, fly: 0, flyBase: 0, hover: false, text: "30' (On Foot)" });
    expect(d.cloak).toEqual({ present: false, on: false, suppressed: false, reasons: [] });
    expect(d.attunement).toEqual({ count: 0, limit: 3, itemIds: [] });
    expect(d.resources).toEqual([]);
    expect(d.ring).toBeNull();
    expect(d.casting).toEqual([]);
    expect(d.attacks).toEqual([]);
    expect(d.senses).toEqual([]);
    expect(d.resistances).toEqual([]);
    expect(d.load).toMatchObject({ carried: 0, capacity: 240, coinCount: 0, totalGp: 0, containers: [] });
    expect(d.has).toEqual({ alert: false, tough: false, evasion: false, reliableTalent: false, studentOfWar: false, elegantManeuver: false, blindFighting: false, defenseStyle: false });
    expect(toLegacyDerivedView(d, c)).toMatchObject({ stone: 0, gift: 0, hasBoots: false, shieldAc: 0, initBonus: 1 });
  });

  it('uses its own gear through the same effects', () => {
    const plate: Item = {
      id: 'plate', name: 'Plate Armor', kind: 'armor', qty: 1, weight: 65, weightSource: 'phb', rarity: 'mundane', attunement: null, ck: null, note: null, source: null,
      loc: { slot: 'armor' }, effects: [{ type: 'ac.base', base: 18, dexCap: 0 }],
    };
    const shield: Item = {
      id: 'shield', name: 'Shield', kind: 'shield', qty: 1, weight: 6, weightSource: 'phb', rarity: 'mundane', attunement: null, ck: null, note: null, source: null,
      loc: { slot: 'off-hand' }, effects: [{ type: 'ac.bonus', value: 2, when: ['held'] }],
    };
    const ringOfProtection: Item = {
      id: 'ring-of-protection', name: 'Ring of Protection', kind: 'ring', qty: 1, weight: 0, weightSource: 'none', rarity: 'rare', attunement: { required: true, attuned: true }, ck: null, note: null, source: null,
      loc: { slot: 'finger' }, effects: [{ type: 'ac.bonus', value: 1 }, { type: 'save.bonus', value: 1, deathSaves: true }],
    };
    const longsword: Item = {
      id: 'longsword', name: 'Longsword', kind: 'weapon', qty: 1, weight: 3, weightSource: 'phb', rarity: 'mundane', attunement: null, ck: null, note: null, source: null,
      loc: { slot: 'main-hand' },
      effects: [{ type: 'attack', profile: { ability: 'STR', magicBonus: 0, damage: [{ count: 1, sides: 8 }], damageType: 'slashing', range: { kind: 'melee', reach: 5 }, properties: ['versatile'], silvered: false, ammunition: null } }],
    };
    const c = stranger((ch) => {
      ch.items = [plate, shield, ringOfProtection, longsword];
      ch.attacks = [{ id: 'atk-sword', name: 'Longsword', kind: 'melee', weapon: 'longsword', spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: 'Versatile', custom: null }];
    });
    const d = derive(c);
    expect(d.ac.formula).toBe('18+0 +2 Shld +1 = 21');
    expect(d.ac.shieldHeld).toBe(true);
    expect(d.saves.DEX.bonus.total).toBe(2);
    expect(d.deathSave.bonus.total).toBe(1);
    expect(d.attunement).toMatchObject({ count: 1, itemIds: ['ring-of-protection'] });
    expect(d.load.carried).toBe(74);
    const sword = attackOf(d, 'atk-sword');
    expect(sword).toMatchObject({ hitLabel: '+6', damageLabel: '1d8+3 Slashing', note: 'Versatile', average: 7.5 });
    expect(sword.damage.terms[0]).toMatchObject({ label: 'S', damageType: 'slashing', sourceId: 'longsword' });
    expect(sword.sneakAttack).toMatchObject({ eligible: false, reason: 'Not a finesse or ranged weapon' });
    expect(sword.readiness.ready).toBe(true);
    // Under old-sheet names: nothing here is "the stone" (no check bonus) or "the gift".
    expect(toLegacyDerivedView(d, c)).toMatchObject({ stone: 0, gift: 0, armorBase: 18, armorDex: 0, shieldAc: 2, baseAc: 21 });
  });

  it('a level outside the roadmap falls back to the class split and the Rogue table', () => {
    const d = derive(stranger());
    expect(d.classes).toEqual({ sorcerer: 1, fighter: 1, rogue: 3 });
    expect(d.proficiencyBonus).toBe(3);
    expect(d.cantripTier).toBe(2);
    expect(d.sneakAttack.dice).toBe(2);
  });
});

describe('rulings switches read by derive', () => {
  it('incapacitatedSetsSpeedZero off: Incapacitated alone leaves speed, and still suppresses the Cloak', () => {
    const c = chadwick((ch) => { ch.combat.conditions = ['incapacitated']; });
    expect(derive(c).movement.immobilized).toBe(true);
    const d = derive(c, withRulings({ incapacitatedSetsSpeedZero: false }));
    expect(d.movement).toMatchObject({ immobilized: false, walk: 30, fly: 30 });
    expect(d.cloak).toMatchObject({ suppressed: true, reasons: ['incapacitated'] });
    const stunned = derive(chadwick((ch) => { ch.combat.conditions = ['stunned']; }), withRulings({ incapacitatedSetsSpeedZero: false }));
    expect(stunned.movement.immobilized).toBe(true);
  });

  it('oilNegatesParalyzedAndRestrained off: the oil cancels nothing by itself', () => {
    const c = chadwick((ch) => { ch.combat.conditions = ['paralyzed']; ch.combat.selfStates = ['oil-fom']; });
    const d = derive(c, withRulings({ oilNegatesParalyzedAndRestrained: false }));
    expect(d.cloak.suppressed).toBe(true);
    expect(d.movement.immobilized).toBe(true);
    expect(d.saves.DEX.autoFail).toEqual(['paralyzed']);
  });

  it('grappledSuppressesCloak off: Grappled stops movement but not the Cloak', () => {
    const c = chadwick((ch) => { ch.combat.conditions = ['grappled']; });
    expect(derive(c).cloak.suppressed).toBe(true);
    const d = derive(c, withRulings({ grappledSuppressesCloak: false }));
    expect(d.cloak).toMatchObject({ on: true, suppressed: false, reasons: [] });
    expect(d.movement.immobilized).toBe(true);
  });

  it('steadyAimLeavesCloakOn off: Steady Aim suppresses the Cloak', () => {
    const c = chadwick((ch) => { ch.combat.selfStates = ['steady-aim']; });
    expect(derive(c).cloak.suppressed).toBe(false);
    expect(derive(c, withRulings({ steadyAimLeavesCloakOn: false })).cloak).toMatchObject({ on: false, suppressed: true, reasons: ['Steady Aim (Speed 0)'] });
  });

  it('opportunityAttackAlwaysAddsMoveDice off: the movement dice leave the damage and the average', () => {
    const a = attackOf(derive(chadwick(), withRulings({ opportunityAttackAlwaysAddsMoveDice: false })), 'atk-oa');
    expect(a.damage.terms.map((t) => t.label)).toEqual(['P', 'BB Hit']);
    expect(a.average).toBe(24.5);
    expect(attackOf(derive(chadwick(), withRulings({ opportunityAttackAlwaysAddsMoveDice: false })), 'atk-bb').average).toBe(24.5);
  });

  it('mountSharesShieldUnmounted off: the mount gets the Shield spell only while he rides it', () => {
    const shield = (ch: Character) => { ch.combat.effects.push({ id: 'fx', key: 'shield-spell', sourceId: 'shield', duration: { kind: 'until-next-turn' } }); };
    const r = withRulings({ mountSharesShieldUnmounted: false });
    expect(derive(chadwick(shield), r).mount).toMatchObject({ ac: 12, shieldShared: false });
    expect(derive(chadwick((ch) => { shield(ch); ch.combat.selfStates = ['mounted']; }), r).mount).toMatchObject({ ac: 17, shieldShared: true });
  });

  it('sneakAttackNotLimitedPerTurn and rakishAudacityIgnoresMount off reach the attack rows', () => {
    const used = chadwick((ch) => { ch.combat.economy.sneakAttack = true; });
    const limited = derive(used, withRulings({ sneakAttackNotLimitedPerTurn: false }));
    expect(attackOf(limited, 'atk-bb').sneakAttack).toMatchObject({ eligible: false, reason: 'Already used this turn' });
    expect(attackOf(limited, 'atk-bb').average).toBe(14);
    expect(attackOf(limited, 'atk-oa').sneakAttack.eligible).toBe(true);
    const mounted = derive(chadwick((ch) => { ch.combat.selfStates = ['mounted']; }), withRulings({ rakishAudacityIgnoresMount: false }));
    expect(attackOf(mounted, 'atk-bb').sneakAttack.eligible).toBe(false);
  });

  it('scrollsIgnoreSilence off: a scroll of a verbal spell is blocked in Silence', () => {
    const c = chadwick((ch) => { ch.combat.selfStates = ['silence']; });
    const d = derive(c, withRulings({ scrollsIgnoreSilence: false }));
    const of = (spell: string) => d.casting.find((x) => x.spell === spell)!.sources.find((s) => s.kind === 'scroll')!;
    expect(of('shield').blockedBy).toBe('Silence: verbal component');
    expect(of('absorb-elements').blockedBy).toBeNull();
  });
});
