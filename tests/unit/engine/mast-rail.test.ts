/**
 * Engine additions made for the mast and the reference rail (Milestone 3, stage B):
 * the rest preview, and named armor class modifiers.
 */
import { describe, expect, it } from 'vitest';
import { derive } from '../../../src/engine/derive';
import { run, runOn } from '../../../src/engine/registry';
import { previewRest } from '../../../src/engine/restPreview';
import { makeDefaultCharacter } from '../../../src/model';
import type { Character } from '../../../src/model';
import { parseCharacter } from '../../../src/model/schema';
import { createSheetStore, memoryStorage } from '../../../src/store';

const ctx = () => ({ now: 1_000, rng: () => 0.5 });
const seed = () => makeDefaultCharacter();

function chain(c: Character, ...calls: [string, unknown?][]): Character {
  let cur = c;
  for (const [name, args] of calls) {
    const res = runOn(cur, name, args, ctx());
    if (!res.ok) throw new Error(`${name}: ${res.error}`);
    cur = res.character;
  }
  return cur;
}

describe('previewRest: what a rest would change, from the real command', () => {
  it('a fresh character: a short rest and both triggers change nothing', () => {
    for (const kind of ['short', 'dawn', 'dusk'] as const) {
      const p = previewRest(seed(), kind);
      expect(p.nothing, kind).toBe(true);
      expect(p.pools, kind).toEqual([]);
      expect(p.hp.from).toBe(p.hp.to);
    }
  });

  it('matches the command for every kind, and does not change the character it is given', () => {
    const hurt = chain(
      seed(),
      ['applyDamage', { amount: 30 }],
      ['secondWind'],
      ['setResource', { id: seed().resources.find((r) => r.recharge === 'dawn')!.id, cur: 0 }],
      ['setResource', { id: seed().resources.find((r) => r.recharge === 'long')!.id, cur: 0 }],
      ['setField', { path: ['vitals', 'hitDice', 'd8', 'cur'], value: 1 }],
      ['setExhaustion', { level: 2 }],
      ['toggleSelfState', { id: 'dodging' }],
    );
    const frozen = JSON.stringify(hurt);
    for (const kind of ['short', 'long', 'dawn', 'dusk'] as const) {
      const p = previewRest(hurt, kind);
      const res = runOn(hurt, p.call.name, p.call.args, ctx());
      if (!res.ok) throw new Error(res.error);
      const after = res.character;
      expect(p.hp.to, kind).toBe(after.vitals.hp);
      expect(p.exhaustion.to, kind).toBe(after.vitals.exhaustion);
      for (const h of p.hitDice) expect(h.to, `${kind} ${h.die}`).toBe(after.vitals.hitDice[h.die]?.cur);
      for (const pool of hurt.resources) {
        const then = after.resources.find((r) => r.id === pool.id)!;
        const listed = p.pools.find((x) => x.id === pool.id);
        if (then.cur === pool.cur) expect(listed, `${kind} ${pool.id}`).toBeUndefined();
        else expect(listed, `${kind} ${pool.id}`).toMatchObject({ from: pool.cur, to: then.cur });
      }
      expect(p.text, kind).toBe(res.text);
    }
    expect(JSON.stringify(hurt)).toBe(frozen);
  });

  it('a long rest lists full hit points, hit dice back, exhaustion down and the state that ends', () => {
    const hurt = chain(seed(), ['applyDamage', { amount: 30 }], ['setField', { path: ['vitals', 'hitDice', 'd8', 'cur'], value: 1 }], ['setExhaustion', { level: 2 }], ['toggleSelfState', { id: 'dodging' }]);
    const p = previewRest(hurt, 'long');
    expect(p.nothing).toBe(false);
    expect(p.hp).toMatchObject({ from: 40, to: 70 });
    expect(p.exhaustion).toEqual({ from: 2, to: 1 });
    expect(p.hitDice.find((h) => h.die === 'd8')).toMatchObject({ from: 1, to: 4 });
    expect(p.ends).toContain('Dodging');
  });

  it('dawn refills only the pools that recharge at dawn', () => {
    const dawnPool = seed().resources.find((r) => r.recharge === 'dawn')!;
    const duskPool = seed().resources.find((r) => r.recharge === 'dusk')!;
    const spent = chain(seed(), ['setResource', { id: dawnPool.id, cur: 0 }], ['setResource', { id: duskPool.id, cur: 0 }]);
    expect(previewRest(spent, 'dawn').pools.map((p) => p.id)).toEqual([dawnPool.id]);
    expect(previewRest(spent, 'dusk').pools.map((p) => p.id)).toEqual([duskPool.id]);
  });
});

describe('named armor class modifiers', () => {
  it('each is added to AC, listed in the breakdown, and can be changed and removed', () => {
    const base = derive(seed()).ac.base.total;
    let c = chain(seed(), ['addAcModifier', { label: 'Bracers (DM ruling)', value: 1 }], ['addAcModifier', { label: 'Cursed', value: -2 }]);
    const mods = c.settings.manual.acModifiers!;
    expect(mods.map((m) => m.label)).toEqual(['Bracers (DM ruling)', 'Cursed']);
    expect(new Set(mods.map((m) => m.id)).size).toBe(2);
    let d = derive(c);
    expect(d.ac.base.total).toBe(base - 1);
    expect(d.ac.base.parts.filter((p) => p.key === 'manual').map((p) => [p.label, p.value])).toEqual([
      ['Bracers (DM ruling)', 1],
      ['Cursed', -2],
    ]);
    expect(d.ac.base.parts.reduce((n, p) => n + p.value, 0)).toBe(d.ac.base.total);

    c = chain(c, ['updateAcModifier', { id: mods[0]!.id, value: 3, label: 'Bracers' }], ['removeAcModifier', { id: mods[1]!.id }]);
    d = derive(c);
    expect(d.ac.base.total).toBe(base + 3);
    expect(c.settings.manual.acModifiers).toEqual([{ id: mods[0]!.id, label: 'Bracers', value: 3 }]);
    expect(parseCharacter(JSON.parse(JSON.stringify(c))).ok).toBe(true);

    c = chain(c, ['removeAcModifier', { id: mods[0]!.id }]);
    expect(c.settings.manual.acModifiers).toBeUndefined();
    expect(derive(c).ac.base.total).toBe(base);
  });

  it('two modifiers with the same name get their own ids; an unknown id is refused', () => {
    const c = chain(seed(), ['addAcModifier', { label: 'Boon', value: 1 }], ['addAcModifier', { label: 'Boon', value: 1 }]);
    expect(c.settings.manual.acModifiers!.map((m) => m.id)).toEqual(['boon', 'boon-2']);
    expect(runOn(c, 'removeAcModifier', { id: 'nope' }, ctx()).ok).toBe(false);
    expect(runOn(c, 'updateAcModifier', { id: 'nope', value: 1 }, ctx()).ok).toBe(false);
  });

  it('undo takes each step back in the store', () => {
    const store = createSheetStore({ storage: memoryStorage(), now: () => 1_000, rng: () => 0.5 });
    const base = derive(store.getState().character).ac.base.total;
    expect(run('addAcModifier', { label: 'Boon', value: 2 }, store.getState()).ok).toBe(true);
    expect(derive(store.getState().character).ac.base.total).toBe(base + 2);
    store.getState().undo();
    expect(derive(store.getState().character).ac.base.total).toBe(base);
    expect(store.getState().character.settings.manual.acModifiers).toBeUndefined();
  });
});

describe('the name plate carries tooltip keys (identity.terms)', () => {
  it('names the class breakdown, the race feature, alignment and level, from the character', async () => {
    const { buildView } = await import('../../../src/ui/view/adapter/buildView');
    const { rulingsOf } = await import('../../../src/engine/rulings');
    const c = seed();
    const v = buildView(c, derive(c, rulingsOf(c)), rulingsOf(c));
    const race = c.features.find((f) => f.source.kind === 'race')!;
    // the class line and alignment have cards built from the live character, not the old glossary's Chadwick text
    expect(v.identity.terms).toEqual({ classes: 'identity:classes', race: race.ck ?? `feature:${race.id}`, alignment: 'identity:alignment', level: 'hp-breakdown' });
    // a character with no race feature gets no race key, not a key that leads nowhere
    const bare = { ...c, features: c.features.filter((f) => f.source.kind !== 'race') };
    expect(buildView(bare, derive(bare, rulingsOf(bare)), rulingsOf(bare)).identity.terms?.race).toBeUndefined();
  });
});
