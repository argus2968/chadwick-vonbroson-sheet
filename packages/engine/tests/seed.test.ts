import { describe, expect, it } from 'vitest';
import {
  BAG_ID,
  attunedItems,
  carriedLoadLb,
  carryCapacityLb,
  coinCount,
  coinWeightLb,
  coinsTotalGp,
  containerContentsLb,
  isInContainer,
  isOnPerson,
  isUnplaced,
  itemsInContainer,
  locationLabel,
  makeDefaultCharacter,
  parseCharacter,
  storedSpellLevels,
  unplacedItems,
  weightWithGearText,
} from '../src/character/model';

const c = makeDefaultCharacter();
const item = (id: string) => {
  const found = c.items.find((i) => i.id === id);
  if (!found) throw new Error(`missing item ${id}`);
  return found;
};

describe("Charlie's personal details (never change these)", () => {
  it('match the old sheet character for character', () => {
    expect(c.identity.name).toBe('Chadwick VonBroson');
    expect(c.identity.player).toBe('Charlie');
    expect(c.identity.alignment).toBe('Chaotic Good');
    expect(c.identity.details).toEqual({
      age: '38',
      height: '5\'11"',
      eyes: 'Green Hazel',
      skin: 'Sun Kissed Bronze Tan',
      hair: 'Dirty Blonde',
      bodyWeightLb: 190,
    });
    expect(weightWithGearText(c)).toBe('190 lb (266 lb w/ gear)');
  });

  it('keeps the Shadow-Step Boots as ruled: 2 lb, uncommon, no attunement, fly 30 hover within STR capacity', () => {
    const boots = item('shadow-step-boots');
    expect(boots.name).toBe('Shadow-Step Boots');
    expect(boots.weight).toBe(2);
    expect(boots.rarity).toBe('uncommon');
    expect(boots.attunement).toBeNull();
    expect(boots.loc).toEqual({ slot: 'feet' });
    expect(boots.effects).toContainEqual({ type: 'speed', mode: 'fly', value: 30, hover: true, when: ['load-within-capacity'] });
  });
});

describe('seed invariants', () => {
  it('is a valid version-3 character', () => {
    const res = parseCharacter(JSON.parse(JSON.stringify(c)));
    expect(res.ok ? [] : res.errors).toEqual([]);
  });

  it('has 43 item records with unique ids, one record per thing', () => {
    expect(c.items).toHaveLength(43);
    expect(new Set(c.items.map((i) => i.id)).size).toBe(43);
    for (const i of c.items) expect(i.name, i.id).not.toMatch(/ \+ /);
  });

  it('carries 76 lb of 120 lb', () => {
    expect(carriedLoadLb(c)).toBe(76);
    expect(carryCapacityLb(c)).toBe(120);
  });

  it('has 13 things on his person and three attuned items', () => {
    // 13 worn or carried things plus the 4 tattoo records on his skin
    expect(c.items.filter(isOnPerson)).toHaveLength(17);
    expect(c.items.filter((i) => isOnPerson(i) && i.kind !== 'tattoo')).toHaveLength(13);
    expect(attunedItems(c).map((i) => i.id).sort()).toEqual(['cloak-of-displacement', 'ring-of-spell-storing', 'stone-of-good-luck']);
  });

  it('counts 1,525 gp in 175 coins weighing 3.5 lb, inside the Bag', () => {
    expect(coinsTotalGp(c)).toBe(1525);
    expect(coinCount(c)).toBe(175);
    expect(coinWeightLb(c)).toBe(3.5);
    for (const coin of c.items.filter((i) => i.kind === 'coin')) expect(coin.loc).toEqual({ container: BAG_ID });
  });

  it('puts the bag contents inside the Bag of Holding and none of it on the load', () => {
    const inside = itemsInContainer(c, BAG_ID);
    expect(inside).toHaveLength(22);
    expect(inside.map((i) => i.id)).toEqual(
      expect.arrayContaining(['longbow', 'silvered-arrows', 'arrows', 'silvered-dagger', 'silk-rope', 'spell-scroll-shield', 'coins-pp']),
    );
    // Sum of real item weights (the old sheet showed an estimate of 65.5 with a typed-in 45 lb lump).
    expect(containerContentsLb(c, BAG_ID)).toBe(67);
    expect(item(BAG_ID).container).toEqual({ capacityLb: 500, contentsCountTowardLoad: false, retrieveCost: 'action' });
    expect(item(BAG_ID).weight).toBe(15);
  });

  it('leaves the three loose consumables unplaced, with no invented weight', () => {
    const loose = unplacedItems(c);
    expect(loose.map((i) => i.id)).toEqual(['potion-of-invulnerability', 'potion-of-superior-healing', 'oil-of-slipperiness']);
    for (const i of loose) {
      expect(i.weight).toBeNull();
      expect(isUnplaced(i.loc)).toBe(true);
    }
  });

  it('keeps tattoos on skin and the horse in the Waterdeep stable', () => {
    const tattoos = c.items.filter((i) => i.kind === 'tattoo');
    expect(tattoos).toHaveLength(4);
    expect(tattoos.reduce((n, t) => n + t.qty, 0)).toBe(5);
    for (const t of tattoos) expect(t.loc).toEqual({ slot: 'skin' });
    expect(locationLabel(c, item('riding-horse').loc)).toBe('Waterdeep stable');
  });

  it('splits the two bundled rows by equal shares that add up to the row weight', () => {
    for (const id of ['clockwork-amulet', 'masque-charm', 'shiftweave', 'component-pouch', 'thieves-tools']) {
      expect(item(id).weight).toBe(1);
      expect(item(id).weightSource).toBe('split');
      expect(item(id).legacy?.rowName).toMatch(/\+/);
    }
  });

  it('stores five spell levels in the Ring: 3 Shield, 1 Absorb Elements, 1 Bless', () => {
    const ring = item('ring-of-spell-storing');
    expect(storedSpellLevels(ring)).toBe(5);
    expect(ring.storage?.stored.map((s) => s.spell)).toEqual(['shield', 'shield', 'shield', 'absorb-elements', 'bless']);
    expect(ring.storage?.note).toBe('[Waterdeep Upgrade Slot: Greater Invisibility (4th) + Shield (1st)]');
    expect(c.resources.some((r) => r.legacyKey === 'ring')).toBe(false);
  });

  it('has 25 features, one per record, covering what the four bundled rows held', () => {
    expect(c.features).toHaveLength(25);
    expect(new Set(c.features.map((f) => f.id)).size).toBe(25);
    for (const f of c.features) expect(f.name, f.id).not.toMatch(/ & /);
    for (const id of ['expertise', 'thieves-cant', 'darkvision', 'keen-senses', 'cunning-action', 'rakish-audacity']) {
      expect(c.features.some((f) => f.id === id), id).toBe(true);
    }
  });

  it('links every resource, cast effect, attack and container to a record that exists', () => {
    const itemIds = new Set(c.items.map((i) => i.id));
    const featureIds = new Set(c.features.map((f) => f.id));
    const spellIds = new Set(c.spells.map((s) => s.id));
    const poolIds = new Set(c.resources.map((r) => r.id));
    for (const r of c.resources) expect((r.owner.kind === 'item' ? itemIds : featureIds).has(r.owner.id), r.id).toBe(true);
    for (const owner of [...c.items, ...c.features]) {
      for (const e of owner.effects) {
        if (e.type === 'cast') expect(spellIds.has(e.spell), `${owner.id} casts ${e.spell}`).toBe(true);
        if (e.type === 'resource') expect(poolIds.has(e.pool), `${owner.id} pool ${e.pool}`).toBe(true);
        if (e.type === 'attack' && e.profile.ammunition) expect(itemIds.has(e.profile.ammunition)).toBe(true);
      }
    }
    for (const a of c.attacks) {
      if (a.weapon) expect(itemIds.has(a.weapon), a.id).toBe(true);
      if (a.spell) expect(spellIds.has(a.spell), a.id).toBe(true);
    }
    for (const i of c.items) if (isInContainer(i.loc)) expect(itemIds.has(i.loc.container), i.id).toBe(true);
    for (const s of c.items.flatMap((i) => i.storage?.stored ?? [])) expect(spellIds.has(s.spell)).toBe(true);
  });

  it('gives a fresh copy each time', () => {
    const a = makeDefaultCharacter();
    a.items[0]!.name = 'changed';
    expect(makeDefaultCharacter().items[0]!.name).toBe('Cloak of Displacement');
  });
});
