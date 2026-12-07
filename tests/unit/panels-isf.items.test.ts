/**
 * The item form of panel I (src/ui/panels/isf/items.ts): where an item can be, the form draft of a
 * record, the record a new-item draft adds, and the commands a saved edit turns into. Run through
 * the registered commands on the default character, so the calls are the ones the panel makes.
 */
import { describe, expect, it } from 'vitest';
import { makeDefaultCharacter } from '../../src/model/seed';
import { run } from '../../src/engine/registry';
import { createSheetStore, memoryStorage } from '../../src/store';
import { blankItemDraft, callsOfEdit, coinTotals, draftOfItem, gpValue, itemOfDraft, locKey, locOfKey, locationOptions } from '../../src/ui/panels/isf/items';

describe('item locations as select keys', () => {
  it('round-trips every kind of place', () => {
    for (const loc of [{ slot: 'feet' as const }, { carried: true as const }, { container: 'bag-of-holding' }, { stash: 'stable' }, { unplaced: true as const }]) expect(locOfKey(locKey(loc))).toEqual(loc);
  });
  it('offers every container but the item itself, every slot and every place', () => {
    const c = makeDefaultCharacter();
    const keys = locationOptions(c, 'bag-of-holding').map((o) => o.value);
    expect(keys).toContain('carried');
    expect(keys).not.toContain('container:bag-of-holding');
    expect(keys).toContain('slot:feet');
    expect(keys).toContain(`stash:${c.places[0]!.id}`);
    expect(keys.at(-1)).toBe('unplaced');
  });
});

describe('the item form', () => {
  it('a new item is a homebrew record at the chosen place, with no weight when none is typed', () => {
    const item = itemOfDraft({ ...blankItemDraft('container:bag-of-holding'), name: '  Brass Lantern ', qty: 2 }, 'brass-lantern');
    expect(item).toMatchObject({ id: 'brass-lantern', name: 'Brass Lantern', qty: 2, weight: null, weightSource: 'none', loc: { container: 'bag-of-holding' }, attunement: null, origin: 'homebrew', effects: [] });
    const attuned = itemOfDraft({ ...blankItemDraft(), name: 'Amulet', weight: 1, attunement: { required: true, attuned: true } }, 'amulet');
    expect(attuned).toMatchObject({ weight: 1, weightSource: 'user', attunement: { required: true, attuned: true } });
  });

  it('a saved edit becomes updateItem, moveItem and setItemCharges, and the registered commands accept them', () => {
    const c = makeDefaultCharacter();
    const rope = c.items.find((i) => i.id === 'silk-rope')!;
    const d = draftOfItem(c, rope);
    expect(callsOfEdit(c, rope, d)).toEqual([]);
    const calls = callsOfEdit(c, rope, { ...d, weight: 12, loc: 'carried', charges: { max: 3, recharge: 'dawn' } });
    expect(calls.map((x) => x.name)).toEqual(['updateItem', 'moveItem', 'setItemCharges']);
    expect(calls[0]!.args).toEqual({ id: 'silk-rope', patch: { weight: 12, weightSource: 'user' } });

    const store = createSheetStore({ storage: memoryStorage({}), now: () => 1, rng: () => 0.5 });
    for (const call of calls) expect(run(call.name, call.args, store.getState()).ok).toBe(true);
    const after = store.getState().character;
    const saved = after.items.find((i) => i.id === 'silk-rope')!;
    expect(saved).toMatchObject({ weight: 12, loc: { carried: true } });
    expect(after.resources.find((r) => r.owner.kind === 'item' && r.owner.id === 'silk-rope')).toMatchObject({ max: 3, cur: 3, recharge: 'dawn' });
  });

  it('coins are summed per denomination over every stack', () => {
    const c = makeDefaultCharacter();
    const t = coinTotals(c);
    expect(t.pp).toBe(150);
    expect(t.gp).toBe(25);
    expect(gpValue(t)).toBe(1525);
  });
});
