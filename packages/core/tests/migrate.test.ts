import { describe, expect, it } from 'vitest';
import { makeLegacyDefaultState, normalizeLegacyState } from '../src/legacy/defaults';
import { isLegacyState, migrateLegacyState } from '../src/legacy/migrate';
import {
  attunedItems,
  carriedLoadLb,
  carryCapacityLb,
  coinCount,
  coinWeightLb,
  coinsTotalGp,
  makeDefaultCharacter,
  parseCharacter,
  storedSpellLevels,
  upgradeCharacter,
  weightWithGearText,
} from '../src/character/model';
import type { Character } from '../src/character/model';
import { loadFixtures, oracleCase } from './oracleLoader';

const fixtures = loadFixtures();
const legacyDefault = () => JSON.parse(JSON.stringify(fixtures.cases[0]!.state));
const strip = (c: Character) => ({ ...c, updatedAt: 0 });

describe('the ported legacy defaults', () => {
  it('equal the default state recorded from the real old sheet', () => {
    expect(makeLegacyDefaultState()).toEqual(legacyDefault());
  });

  it('normalising the recorded default state changes nothing', () => {
    expect(normalizeLegacyState(legacyDefault())).toEqual(legacyDefault());
  });
});

describe('migrateLegacyState', () => {
  it('turns the old default state into exactly the seed', () => {
    const migrated = migrateLegacyState(legacyDefault());
    expect(migrated.migrationNotes).toEqual([]);
    // The seed also has the rows the one-time upgrades add at load (src/model/upgrade.ts).
    expect(strip(upgradeCharacter(migrated).character)).toEqual(strip(makeDefaultCharacter()));
  });

  it('accepts an empty or partial save the way the old sheet did (defaults fill the gaps)', () => {
    expect(strip(upgradeCharacter(migrateLegacyState({})).character)).toEqual(strip(makeDefaultCharacter()));
    const partial = migrateLegacyState({ hp: 31, charName: 'Chadwick VonBroson' });
    expect(partial.vitals.hp).toBe(31);
    expect(partial.items).toHaveLength(43);
  });

  it('tells old saves from version-3 characters', () => {
    expect(isLegacyState(legacyDefault())).toBe(true);
    expect(isLegacyState(makeDefaultCharacter())).toBe(false);
    expect(isLegacyState(null)).toBe(false);
  });

  it('repairs saves from before the personal details were set', () => {
    const old = legacyDefault();
    old.playerName = 'Solo (1 PC / 0 DMPC)';
    old.alignment = 'Lawful Neutral';
    old.bodyWt = 120;
    old.details = { age: '', height: '5\'9"', weight: '', eyes: 'Shadow-Silver', skin: 'Pale Ash', hair: 'Raven Black' };
    const c = migrateLegacyState(old);
    expect(c.identity.player).toBe('Charlie');
    expect(c.identity.alignment).toBe('Chaotic Good');
    expect(c.identity.details).toEqual(makeDefaultCharacter().identity.details);
  });

  it('converts every state the oracle recorded into a valid character that agrees with the old sheet on load, coins and attunement', () => {
    for (const oc of fixtures.cases) {
      const c = migrateLegacyState(oc.state);
      const parsed = parseCharacter(JSON.parse(JSON.stringify(c)));
      expect(parsed.ok ? [] : parsed.errors, oc.name).toEqual([]);
      expect(carriedLoadLb(c), `${oc.name} load`).toBe(oc.derived.gearWt);
      expect(carryCapacityLb(c), `${oc.name} capacity`).toBe(oc.derived.strCap);
      expect(coinsTotalGp(c), `${oc.name} gp`).toBe(oc.derived.totalGp);
      expect(coinCount(c), `${oc.name} coins`).toBe(oc.derived.coinCount);
      expect(coinWeightLb(c), `${oc.name} coin weight`).toBe(oc.derived.coinWt);
      expect(attunedItems(c).length, `${oc.name} attuned`).toBe(oc.derived.attunedCount);
      // Petrified multiplies body weight by 10 in the old sheet; that is an engine rule, not a model one.
      if (!oc.state.combat.conditions.includes('petrified')) {
        expect(weightWithGearText(c), `${oc.name} weight text`).toBe(oc.dom.ids.detWeight);
      }
      expect(c.vitals.hp, `${oc.name} hp`).toBe(oc.state.hp);
      expect(c.vitals.maxHp, `${oc.name} max hp`).toBe(oc.state.maxHp);
      expect(c.level, `${oc.name} level`).toBe(oc.derived.lv);
      expect(c.combat.conditions, `${oc.name} conditions`).toEqual(oc.state.combat.conditions);
      expect(c.combat.selfStates, `${oc.name} states`).toEqual(oc.state.combat.states);
      expect(c.combat.targetStates, `${oc.name} target states`).toEqual(oc.state.combat.targetStates);
    }
  });

  it('also converts every before/after state of the recorded transitions', () => {
    for (const t of fixtures.transitions) {
      for (const [when, snap] of [['before', t.before], ['after', t.after]] as const) {
        const c = migrateLegacyState(snap.state);
        const parsed = parseCharacter(JSON.parse(JSON.stringify(c)));
        expect(parsed.ok ? [] : parsed.errors, `${t.name} ${when}`).toEqual([]);
        expect(carriedLoadLb(c), `${t.name} ${when} load`).toBe(snap.derived.gearWt);
        const ring = c.items.find((i) => i.id === 'ring-of-spell-storing')!;
        expect(storedSpellLevels(ring), `${t.name} ${when} ring levels`).toBeLessThanOrEqual(snap.state.trackers.ring!.cur);
      }
    }
  });

  it('adds what each level adds', () => {
    const lv11 = migrateLegacyState(oracleCase('level-11').state);
    expect(lv11.level).toBe(11);
    expect(lv11.features.map((f) => f.id)).toEqual(expect.arrayContaining(['evasion', 'action-surge', 'battle-master', 'student-of-war']));
    expect(lv11.resources.map((r) => r.id)).toEqual(expect.arrayContaining(['action-surge', 'superiority-dice']));
    expect(lv11.attacks[3]!.id).toBe('atk-bm');
    expect(lv11.proficiencies.skills.deception).toBe(2);
    expect(lv11.proficiencies.tools.find((t) => t.id === 'thieves-tools')!.rank).toBe(2);
    expect(lv11.settings.manual.sneakDiceOverride).toBeNull();

    const lv17 = migrateLegacyState(oracleCase('level-17').state);
    expect(lv17.features.map((f) => f.id)).toEqual(
      expect.arrayContaining(['panache', 'alert', 'reliable-talent', 'tough', 'elegant-maneuver']),
    );
    expect(lv17.abilities.DEX).toBe(20);
    expect(lv17.vitals.maxHp).toBe(208);
    expect(lv17.vitals.hitDice).toEqual({ d8: { cur: 13, max: 13 }, d10: { cur: 3, max: 3 }, d6: { cur: 1, max: 1 } });
  });

  it('maps the live toggles', () => {
    const doffed = migrateLegacyState(oracleCase('shield-doffed').state);
    expect(doffed.items.find((i) => i.id === 'sentinel-shield')!.loc).toEqual({ carried: true });

    const style = migrateLegacyState(oracleCase('style-defense').state);
    const fs = style.features.find((f) => f.id === 'fighting-style')!;
    expect(fs.choice).toBe('defense');
    expect(fs.effects).toContainEqual({ type: 'ac.bonus', value: 1, when: ['armored'] });

    const stone = migrateLegacyState(oracleCase('luckstone-off').state);
    expect(stone.items.find((i) => i.id === 'stone-of-good-luck')!.attunement).toEqual({ required: true, attuned: false });

    const shield = migrateLegacyState(oracleCase('shield-spell-on').state);
    expect(shield.combat.effects.map((e) => e.key)).toEqual(['shield-spell']);

    const bless = migrateLegacyState(oracleCase('conc-bless').state);
    expect(bless.combat.concentration).toBe('bless');

    const peg = migrateLegacyState(oracleCase('move-pegasus').state);
    expect(peg.movement.mode).toBe('mount');
    expect(peg.mount!.summoned).toBe(true);

    const sneak = migrateLegacyState(oracleCase('sneak-dice-5').state);
    expect(sneak.settings.manual.sneakDiceOverride).toBe(5);

    const coins = migrateLegacyState(oracleCase('coins-changed').state);
    expect(coins.items.find((i) => i.id === 'coins-gp')!.qty).toBe(312);
    expect(coins.items.find((i) => i.id === 'coins-sp')!.qty).toBe(45);
  });

  it('follows the counters, not the text, for supplies and scrolls', () => {
    const s = legacyDefault();
    s.supplies.healPot = 9;
    s.supplies.holyWater = 0;
    s.scrolls.shield = 3;
    s.scrolls.bless = 0;
    const c = migrateLegacyState(s);
    expect(c.items.find((i) => i.id === 'potion-of-healing')!.qty).toBe(9);
    // A used-up supply or scroll keeps its record at qty 0 (docs/ARCHITECTURE.md, decision 5), as the
    // old sheet kept the row: its buttons then said "none left" (verify-1: holy-water-seventh-refused,
    // scroll-bless-none-left).
    expect(c.items.find((i) => i.id === 'holy-water')!.qty).toBe(0);
    expect(c.items.find((i) => i.id === 'spell-scroll-shield')!.qty).toBe(3);
    expect(c.items.find((i) => i.id === 'spell-scroll-bless')!.qty).toBe(0);
  });

  it('keeps hand-written bag lines as items and loses nothing', () => {
    const s = legacyDefault();
    s.bagHolding += "\n• 3× Caltrops (bag of 20) · Signet Ring of House Roaringhorn\n• Wagon stored at the franchise HQ";
    const c = migrateLegacyState(s);
    const caltrops = c.items.find((i) => i.name === 'Caltrops')!;
    expect(caltrops.qty).toBe(3);
    expect(caltrops.note).toBe('bag of 20');
    expect(caltrops.loc).toEqual({ container: 'bag-of-holding' });
    expect(caltrops.weight).toBeNull();
    expect(c.items.some((i) => i.name === 'Signet Ring of House Roaringhorn' && i.effects.length === 0)).toBe(true);
    expect(c.migrationNotes).toContain('Bag of Holding text: Wagon stored at the franchise HQ');
    expect(c.items).toHaveLength(45);
  });

  it('does not let a renamed or custom gear row inherit a known item by name', () => {
    const s = legacyDefault();
    s.gear.push({ id: '', qty: '1', ck: 'ring-spell-storing', name: 'Ring of Protection', wt: 0, attuned: false, equipped: true, acBase: 0, dexCap: null, acBonus: 1, note: 'Rare' });
    const c = migrateLegacyState(s);
    const rop = c.items.find((i) => i.name === 'Ring of Protection')!;
    expect(rop.id).toBe('ring-of-protection');
    expect(rop.storage).toBeUndefined();
    expect(rop.effects).toEqual([{ type: 'ac.bonus', value: 1 }]);
    expect(c.items.filter((i) => i.storage).length).toBe(1);
  });

  it('marks used consumables as spent and merges the two Death Ward rows', () => {
    const s = legacyDefault();
    s.consumables.find((x: { id: string }) => x.id === 'cs-dw1').used = true;
    s.consumables.find((x: { id: string }) => x.id === 'cs-sup').used = true;
    s.deathWard = true;
    const c = migrateLegacyState(s);
    expect(c.items.find((i) => i.id === 'tattoo-death-ward')!.qty).toBe(1);
    expect(c.items.find((i) => i.id === 'potion-of-superior-healing')!.qty).toBe(0);
    expect(c.combat.effects).toContainEqual({ id: 'fx-death-ward', key: 'death-ward', sourceId: 'tattoo-death-ward', duration: { kind: 'hours', total: 8 } });
  });

  it('reconciles the ring text with its tracker and says so', () => {
    const s = legacyDefault();
    s.trackers.ring.cur = 3;
    const c = migrateLegacyState(s);
    const ring = c.items.find((i) => i.id === 'ring-of-spell-storing')!;
    expect(storedSpellLevels(ring)).toBe(3);
    expect(c.migrationNotes.join('\n')).toMatch(/tracker showed 3\/5/);
  });

  it('keeps custom attacks, features, feats and spells', () => {
    const s = legacyDefault();
    s.attacks.push({ id: '', name: 'Flame Tongue Test', stat: 'DEX', bonus: 0, dmg: '1d8+4 + 2d6', sneak: true, elven: true, kind: 'melee', note: '' });
    s.features.push({ id: 'f-custom', name: 'Franchise Perk', src: 'Acq Inc', brief: 'Free lodging at any franchise.', raw: '' });
    s.feats.push({ id: 'ft-x', name: 'Mobile (Test)', src: 'DM gift', desc: '+10 ft speed' });
    s.cantrips.push({ id: 'c-x', name: 'Mage Hand', meta: '1 Act · 30 ft · V,S', raw: '' });
    const c = migrateLegacyState(s);
    const atk = c.attacks.find((a) => a.name === 'Flame Tongue Test')!;
    expect(atk.custom).toEqual({ stat: 'DEX', bonus: 0, damage: '1d8+4 + 2d6' });
    expect(atk.builtin).toBeNull();
    expect(c.features.find((f) => f.name === 'Franchise Perk')!.source).toEqual({ kind: 'custom', label: 'Acq Inc' });
    expect(c.features.find((f) => f.name === 'Mobile (Test)')!.source.kind).toBe('feat');
    const hand = c.spells.find((sp) => sp.name === 'Mage Hand')!;
    expect(hand.level).toBe(0);
    expect(hand.castingTime).toBeNull();
    expect(parseCharacter(JSON.parse(JSON.stringify(c))).ok).toBe(true);
  });

  it('keeps unknown proficiency lines and free session notes verbatim', () => {
    const s = legacyDefault();
    s.profLang += '\nVehicles: Water';
    s.sessionNotes = 'Met the harbormaster. Owes me a favor.';
    const c = migrateLegacyState(s);
    expect(c.migrationNotes).toContain('Proficiencies text: Vehicles: Water');
    expect(c.campaign.rulings).toEqual([]);
    expect(c.campaign.sessionNotes).toBe('Met the harbormaster. Owes me a favor.');
  });
});
