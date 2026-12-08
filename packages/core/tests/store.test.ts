import { describe, expect, it } from 'vitest';
import { LEGACY_STORAGE_KEY } from '../src/legacy/types';
import { BAG_ID, carriedLoadLb, containerContentsLb, makeDefaultCharacter, parseCharacter } from '../src/character/model';
import type { Item } from '../src/character/model';
import {
  LOG_CAP,
  REJECTED_KEY,
  STORAGE_KEY,
  addAttack,
  addFeature,
  addItem,
  createSheetStore,
  defineCommand,
  exportJson,
  importJson,
  loadCharacter,
  memoryStorage,
  moveItem,
  removeFeature,
  removeItem,
  restoreResource,
  setAttuned,
  setField,
  setItemQty,
  setResource,
  spendResource,
  updateItem,
} from '../src/character/store';
import { loadFixtures } from './oracleLoader';

function fresh(initial: Record<string, string> = {}) {
  const storage = memoryStorage(initial);
  let t = 1_000;
  const store = createSheetStore({ storage, now: () => (t += 1_000), rng: () => 0.5 });
  const get = () => store.getState();
  const item = (id: string) => get().character.items.find((i) => i.id === id);
  return { storage, store, get, item };
}

describe('loading', () => {
  it('starts from the seed when nothing is saved', () => {
    const { get } = fresh();
    expect(get().origin).toBe('default');
    expect(get().character.identity.name).toBe('Chadwick VonBroson');
    expect(get().problems).toEqual([]);
  });

  it('migrates the old sheet save, and never writes or removes it', () => {
    const legacy = JSON.parse(JSON.stringify(loadFixtures().cases.find((c) => c.name === 'level-11')!.state));
    legacy.hp = 42;
    const text = JSON.stringify(legacy);
    const { get, storage } = fresh({ [LEGACY_STORAGE_KEY]: text });
    expect(get().origin).toBe('legacy');
    expect(get().character.level).toBe(11);
    expect(get().character.vitals.hp).toBe(42);
    get().dispatch(setItemQty({ id: 'potion-of-healing', qty: 14 }));
    expect(storage.data[LEGACY_STORAGE_KEY]).toBe(text);
    expect(JSON.parse(storage.data[STORAGE_KEY]!).schemaVersion).toBe(3);
  });

  it('prefers its own save over the old one', () => {
    const mine = makeDefaultCharacter();
    mine.vitals.hp = 12;
    const { get } = fresh({
      [STORAGE_KEY]: JSON.stringify(mine),
      [LEGACY_STORAGE_KEY]: JSON.stringify(loadFixtures().cases[0]!.state),
    });
    expect(get().origin).toBe('saved');
    expect(get().character.vitals.hp).toBe(12);
  });

  it('mends a save with one bad field: keeps the game, resets the field, says which', () => {
    const mine = makeDefaultCharacter();
    mine.vitals.hp = 12;
    const raw = JSON.parse(JSON.stringify(mine)) as Record<string, unknown> & { abilities: Record<string, unknown> };
    raw.abilities.STR = 'banana';
    const text = JSON.stringify(raw);
    const storage = memoryStorage({ [STORAGE_KEY]: text });
    const res = loadCharacter(storage);
    expect(res.origin).toBe('saved');
    expect(res.character.vitals.hp).toBe(12);
    expect(res.character.abilities.STR).toBe(makeDefaultCharacter().abilities.STR);
    expect(res.problems[0]).toMatch(/abilities\.STR was "banana"/);
    expect(storage.data[REJECTED_KEY]).toBe(text);
  });

  it('keeps a copy of a save it cannot read and says so', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{"schemaVersion":3,"items":"nope"}' });
    const res = loadCharacter(storage);
    expect(res.origin).toBe('default');
    expect(res.problems[0]).toMatch(/could not be read/);
    expect(storage.data[REJECTED_KEY]).toBe('{"schemaVersion":3,"items":"nope"}');
  });
});

describe('commands, log and undo', () => {
  it('logs one readable line per change and saves', () => {
    const { get, storage } = fresh();
    const res = get().dispatch(spendResource({ id: 'lucky' }));
    expect(res).toEqual({ ok: true, text: 'Lucky: spent 1 (2/3 left).' });
    const log = get().character.log;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ kind: 'spend', command: 'spendResource', text: 'Lucky: spent 1 (2/3 left).' });
    expect(JSON.parse(storage.data[STORAGE_KEY]!).resources.find((r: { id: string }) => r.id === 'lucky').cur).toBe(2);
  });

  it('refuses without touching anything', () => {
    const { get } = fresh();
    get().dispatch(setResource({ id: 'second-wind', cur: 0 }));
    const before = get().character;
    const res = get().dispatch(spendResource({ id: 'second-wind' }));
    expect(res.ok).toBe(false);
    expect(get().character).toBe(before);
  });

  it('undoes and redoes, including the log line', () => {
    const { get } = fresh();
    get().dispatch(spendResource({ id: 'lucky' }));
    get().dispatch(spendResource({ id: 'lucky' }));
    expect(get().undo()).toBe('Lucky: spent 1 (1/3 left).');
    expect(get().character.resources.find((r) => r.id === 'lucky')!.cur).toBe(2);
    expect(get().character.log).toHaveLength(1);
    expect(get().redo()).toBe('Lucky: spent 1 (1/3 left).');
    expect(get().character.resources.find((r) => r.id === 'lucky')!.cur).toBe(1);
    get().undo();
    get().dispatch(restoreResource({ id: 'lucky' }));
    expect(get().future).toEqual([]);
    expect(get().redo()).toBeNull();
  });

  it('does nothing and logs nothing for a no-op', () => {
    const { get } = fresh();
    const before = get().character;
    expect(get().dispatch(restoreResource({ id: 'lucky' }))).toEqual({ ok: true, text: null });
    expect(get().character).toBe(before);
    expect(get().past).toEqual([]);
  });

  it('uses the proficiency bonus for the Raven Queen pool', () => {
    const { get } = fresh();
    get().dispatch(setField({ path: ['level'], value: 9 }));
    get().dispatch(restoreResource({ id: 'raven-queen' }));
    expect(get().character.resources.find((r) => r.id === 'raven-queen')!.cur).toBe(4);
  });

  it('caps the log', () => {
    const { get } = fresh();
    for (let i = 0; i < LOG_CAP + 25; i++) get().dispatch(setField({ path: ['campaign', 'ledger'], value: `entry ${i}` }));
    expect(get().character.log).toHaveLength(LOG_CAP);
    expect(get().character.campaign.ledger).toBe(`entry ${LOG_CAP + 24}`);
  });

  it('gives commands the clock and the dice', () => {
    const { get } = fresh();
    const roll = defineCommand<{ sides: number }>('testRoll', 'roll', (c, { sides }, ctx) => {
      const die = Math.floor(ctx.rng() * sides) + 1;
      c.vitals.temp = die;
      return `Rolled ${die} at ${ctx.now}.`;
    });
    expect(get().dispatch(roll({ sides: 20 }))).toEqual({ ok: true, text: 'Rolled 11 at 2000.' });
    expect(get().character.updatedAt).toBe(2000);
  });

  it('skips a listener unsubscribed mid-notification during dispatch', () => {
    const { store, get } = fresh();
    let aCalls = 0;
    let bCalls = 0;
    let unsubB: () => void = () => {};
    const unsubA = store.subscribe(() => {
      aCalls += 1;
      unsubB();
    });
    unsubB = store.subscribe(() => {
      bCalls += 1;
    });

    get().dispatch(spendResource({ id: 'lucky' }));
    expect(aCalls).toBe(1);
    expect(bCalls).toBe(0);

    unsubA();
    get().dispatch(spendResource({ id: 'lucky' }));
    expect(aCalls).toBe(1);
    expect(bCalls).toBe(0);
  });

  it('persists final state and delivers causal transitions on re-entrant dispatch, self-unsubscribe, and mid-batch subscribe', () => {
    const luckyOf = (c: { resources: Array<{ id: string; cur: number }> }) =>
      c.resources.find((r) => r.id === 'lucky')!.cur;

    const { store, get, storage } = fresh();
    const bTransitions: Array<{ next: number; prev: number }> = [];
    const cTransitions: Array<{ next: number; prev: number }> = [];
    let aCalls = 0;

    let unsubA: () => void = () => {};
    unsubA = store.subscribe(() => {
      aCalls += 1;
      unsubA();
      store.subscribe((next, prev) => {
        cTransitions.push({ next: luckyOf(next.character), prev: luckyOf(prev.character) });
      });
      get().dispatch(spendResource({ id: 'lucky' }));
    });
    store.subscribe((next, prev) => {
      bTransitions.push({ next: luckyOf(next.character), prev: luckyOf(prev.character) });
    });

    get().dispatch(spendResource({ id: 'lucky' }));

    expect(aCalls).toBe(1);
    expect(luckyOf(get().character)).toBe(1);
    expect(luckyOf(JSON.parse(storage.data[STORAGE_KEY]!))).toBe(1);
    expect(bTransitions).toEqual([
      { next: 2, prev: 3 },
      { next: 1, prev: 2 },
    ]);
    expect(cTransitions).toEqual([{ next: 1, prev: 2 }]);

    const second = fresh();
    let lateCalls = 0;
    let unsubD: () => void = () => {};
    unsubD = second.store.subscribe(() => {
      unsubD();
      second.store.subscribe(() => {
        lateCalls += 1;
      });
    });
    second.get().dispatch(spendResource({ id: 'lucky' }));
    expect(lateCalls).toBe(0);
    second.get().dispatch(spendResource({ id: 'lucky' }));
    expect(lateCalls).toBe(1);
  });

  it('persists committed state and recovers notification flow when a listener throws', () => {
    const luckyOf = (c: { resources: Array<{ id: string; cur: number }> }) =>
      c.resources.find((r) => r.id === 'lucky')!.cur;

    const { store, get, storage } = fresh();
    let shouldThrow = true;
    const healthyEvents: Array<{ next: number; prev: number }> = [];

    store.subscribe(() => {
      if (shouldThrow) {
        shouldThrow = false;
        throw new Error('subscriber failure');
      }
    });
    store.subscribe((next, prev) => {
      healthyEvents.push({ next: luckyOf(next.character), prev: luckyOf(prev.character) });
    });

    expect(() => get().dispatch(spendResource({ id: 'lucky' }))).toThrow('subscriber failure');
    expect(luckyOf(get().character)).toBe(2);
    expect(luckyOf(JSON.parse(storage.data[STORAGE_KEY]!))).toBe(2);

    get().dispatch(spendResource({ id: 'lucky' }));
    expect(luckyOf(get().character)).toBe(1);
    expect(luckyOf(JSON.parse(storage.data[STORAGE_KEY]!))).toBe(1);
    expect(healthyEvents).toEqual([{ next: 1, prev: 2 }]);
  });
});

describe('moving items', () => {
  it('takes the longbow out of the Bag: load goes up, bag weight goes down', () => {
    const { get, item } = fresh();
    const res = get().dispatch(moveItem({ id: 'longbow', to: { carried: true } }));
    expect(res).toEqual({ ok: true, text: 'Moved Longbow: Bag of Holding (Campaign) → Carried.' });
    expect(item('longbow')!.loc).toEqual({ carried: true });
    expect(carriedLoadLb(get().character)).toBe(78);
    expect(containerContentsLb(get().character, BAG_ID)).toBe(65);
  });

  it('splits a stack and merges it back', () => {
    const { get, item } = fresh();
    get().dispatch(moveItem({ id: 'potion-of-healing', to: { slot: 'belt' }, qty: 2 }));
    expect(item('potion-of-healing')!.qty).toBe(13);
    const part = get().character.items.find((i) => i.id === 'potion-of-healing~2')!;
    expect(part).toMatchObject({ qty: 2, loc: { slot: 'belt' }, name: 'Potion of Healing' });
    expect(carriedLoadLb(get().character)).toBe(77);
    get().dispatch(moveItem({ id: 'potion-of-healing', to: { slot: 'belt' }, qty: 1 }));
    expect(get().character.items.find((i) => i.id === 'potion-of-healing~2')!.qty).toBe(3);
    get().dispatch(moveItem({ id: 'potion-of-healing~2', to: { container: BAG_ID } }));
    expect(item('potion-of-healing')!.qty).toBe(15);
    expect(get().character.items.some((i) => i.id === 'potion-of-healing~2')).toBe(false);
    expect(get().character.items).toHaveLength(43);
  });

  it('puts one dagger in the off hand and moves the shield to carried', () => {
    const { get, item } = fresh();
    const res = get().dispatch(moveItem({ id: 'silvered-dagger', to: { slot: 'off-hand' } }));
    expect(res.ok && res.text).toBe('Moved Silvered Dagger: Bag of Holding (Campaign) → Off hand. Sentinel Shield moved to Carried.');
    expect(item('sentinel-shield')!.loc).toEqual({ carried: true });
    expect(item('silvered-dagger')!.qty).toBe(1);
    expect(get().character.items.find((i) => i.id === 'silvered-dagger~2')).toMatchObject({ qty: 1, loc: { slot: 'off-hand' } });
  });

  it('refuses impossible moves', () => {
    const { get } = fresh();
    expect(get().dispatch(moveItem({ id: BAG_ID, to: { container: BAG_ID } })).ok).toBe(false);
    expect(get().dispatch(moveItem({ id: 'crowbar', to: { container: 'crowbar' } })).ok).toBe(false);
    expect(get().dispatch(moveItem({ id: 'crowbar', to: { stash: 'nowhere' } })).ok).toBe(false);
    expect(get().dispatch(moveItem({ id: 'arrows', to: { carried: true }, qty: 41 })).ok).toBe(false);
    expect(get().dispatch(moveItem({ id: 'no-such-item', to: { carried: true } })).ok).toBe(false);
  });

  it('places the unplaced potions', () => {
    const { get, item } = fresh();
    get().dispatch(moveItem({ id: 'potion-of-superior-healing', to: { slot: 'belt' } }));
    expect(item('potion-of-superior-healing')!.loc).toEqual({ slot: 'belt' });
    expect(carriedLoadLb(get().character)).toBe(76); // weight unknown, so nothing is added
    get().dispatch(updateItem({ id: 'potion-of-superior-healing', patch: { weight: 0.5, weightSource: 'user' } }));
    expect(carriedLoadLb(get().character)).toBe(76.5);
  });
});

describe('editing records', () => {
  const dagger: Item = {
    id: 'flame-tongue',
    name: 'Flame Tongue',
    kind: 'weapon',
    qty: 1,
    weight: 3,
    weightSource: 'user',
    rarity: 'rare',
    attunement: { required: true, attuned: false },
    ck: null,
    note: null,
    source: 'DMG p. 170',
    loc: { carried: true },
    effects: [],
  };

  it('adds, edits, attunes and removes an item', () => {
    const { get, item } = fresh();
    get().dispatch(addItem({ item: dagger }));
    expect(carriedLoadLb(get().character)).toBe(79);
    get().dispatch(setAttuned({ id: 'flame-tongue', attuned: true }));
    expect(item('flame-tongue')!.attunement).toEqual({ required: true, attuned: true });
    get().dispatch(updateItem({ id: 'flame-tongue', patch: { note: 'From the vault' } }));
    expect(item('flame-tongue')!.note).toBe('From the vault');
    get().dispatch(removeItem({ id: 'flame-tongue' }));
    expect(item('flame-tongue')).toBeUndefined();
  });

  it('leaves the contents unplaced when a container is removed', () => {
    const { get } = fresh();
    get().dispatch(removeItem({ id: BAG_ID }));
    expect(get().character.items.filter((i) => 'unplaced' in i.loc)).toHaveLength(25);
    expect(parseCharacter(JSON.parse(JSON.stringify(get().character))).ok).toBe(true);
  });

  it('adds and removes features and attacks with unique ids', () => {
    const { get } = fresh();
    const f = get().character.features[0]!;
    get().dispatch(addFeature({ value: { ...f } }));
    const ids = get().character.features.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    get().dispatch(removeFeature({ id: ids[ids.length - 1]! }));
    expect(get().character.features).toHaveLength(25);
    get().dispatch(
      addAttack({
        index: 3,
        value: { id: 'atk-test', name: 'Test', kind: 'melee', weapon: null, spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: '', custom: { stat: 'STR', bonus: 0, damage: '1d6' } },
      }),
    );
    expect(get().character.attacks[3]!.id).toBe('atk-test');
  });

  it('sets plain fields by path and refuses to replace record lists', () => {
    const { get } = fresh();
    get().dispatch(setField({ path: ['campaign', 'rodSegments', 2], value: 1, text: 'Rod segment III: located.' }));
    expect(get().character.campaign.rodSegments).toEqual([0, 0, 1, 0, 0, 0, 0]);
    expect(get().character.log.at(-1)!.text).toBe('Rod segment III: located.');
    expect(get().dispatch(setField({ path: ['items'], value: [] })).ok).toBe(false);
    expect(get().dispatch(setField({ path: ['nope', 'deeper'], value: 1 })).ok).toBe(false);
  });
});

describe('import and export', () => {
  it('round-trips its own export', () => {
    const { get } = fresh();
    get().dispatch(spendResource({ id: 'lucky' }));
    const res = importJson(exportJson(get().character));
    expect(res.ok && res.from).toBe('v3');
    expect(res.ok && res.character).toEqual(get().character);
  });

  it('reads an old sheet export, with or without code fences', () => {
    const legacy = JSON.stringify(loadFixtures().cases[0]!.state);
    const res = importJson('```json\n' + legacy + '\n```');
    expect(res.ok && res.from).toBe('legacy');
    expect(res.ok && res.character.items).toHaveLength(43);
  });

  it('explains what is wrong with bad input', () => {
    expect(importJson('not json').ok).toBe(false);
    const bad = importJson(JSON.stringify({ ...makeDefaultCharacter(), level: 99 }));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors[0]).toMatch(/^level:/);
  });

  it('replace() swaps the character and clears undo', () => {
    const { get } = fresh();
    get().dispatch(spendResource({ id: 'lucky' }));
    const other = makeDefaultCharacter();
    other.vitals.hp = 5;
    get().replace(other, 'Imported a saved game.');
    expect(get().character.vitals.hp).toBe(5);
    expect(get().past).toEqual([]);
    expect(get().character.log.at(-1)!.text).toBe('Imported a saved game.');
  });
});
