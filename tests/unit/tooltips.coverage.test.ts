/**
 * Every rule card key the play screen can hand out resolves to a card, and every link inside a
 * card leads to a card. Runs on the real character (makeDefaultCharacter through the real store and
 * adapter), then again with records he made himself (a custom attack, feature, pool, spell, item),
 * whose cards are generated from their fields.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { termKeysIn } from '../../src/rules';
import { createSheetStore, memoryStorage } from '../../src/store';
import { createPlayAdapter } from '../../src/ui/view/adapter';
import type { PlayAdapter } from '../../src/ui/view/adapter';
import { makeDynamicTerms } from '../../src/ui/tooltips/dynamic';
import { RULE_KEYS, rulesTerms, setTermsCharacter } from '../../src/ui/tooltips/rules';
import { configureTerms, lookupTerm, type TipEntry } from '../../src/ui/tooltips/source';

const open: PlayAdapter[] = [];
afterEach(() => {
  while (open.length) open.pop()!.destroy();
});

function setup() {
  const store = createSheetStore({ storage: memoryStorage(), now: () => 1_000, rng: () => 0.5 });
  const adapter = createPlayAdapter({ store, uiStorage: memoryStorage(), rng: () => 0.5, clipboard: { writeText: async () => {} }, now: () => 1_000 });
  open.push(adapter);
  setTermsCharacter(() => store.getState().character);
  configureTerms({ base: rulesTerms, listed: RULE_KEYS, dynamic: makeDynamicTerms(() => adapter.getController()) });
  return { store, adapter, c: () => adapter.getController() };
}

/** Every `term` string anywhere in the view and the live state, and every value of view.terms. */
function emitted(root: unknown): Set<string> {
  const out = new Set<string>();
  const seen = new Set<unknown>();
  const walk = (v: unknown, key: string) => {
    if (v == null) return;
    if (typeof v === 'string') {
      if ((key === 'term' || key === '#terms') && v) out.add(v);
      return;
    }
    if (typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) return v.forEach((x) => walk(x, key === 'terms' ? '' : ''));
    for (const [k, x] of Object.entries(v)) {
      if (k === 'terms' && x && typeof x === 'object' && !Array.isArray(x)) {
        for (const t of Object.values(x)) if (typeof t === 'string' && t) out.add(t);
        continue;
      }
      walk(x, k);
    }
  };
  walk(root, '');
  return out;
}

/** The keys a card links to: {{key|label}} in its text and the terms of its parts. */
const linksOf = (e: TipEntry): string[] => [...termKeysIn(e.body ?? ''), ...termKeysIn(e.note ?? ''), ...(e.parts ?? []).flatMap((p) => (p.term ? [p.term] : []))];

/** Walks every card reachable from the start keys; returns the keys without a card and the links that lead nowhere. */
function audit(start: Iterable<string>) {
  const missing: string[] = [];
  const dead: string[] = [];
  const done = new Set<string>();
  const queue = [...start].map((k) => ({ k, from: '(screen)' }));
  while (queue.length) {
    const { k, from } = queue.shift()!;
    if (done.has(k)) continue;
    done.add(k);
    const e = lookupTerm(k);
    if (!e) {
      (from === '(screen)' ? missing : dead).push(from === '(screen)' ? k : `${from} -> ${k}`);
      continue;
    }
    expect(e.title, `card ${k} has a title`).toBeTruthy();
    for (const l of linksOf(e)) queue.push({ k: l, from: k });
  }
  return { missing, dead, reached: done.size };
}

describe('rule cards cover everything the screen hands out', () => {
  it('the real character: every term has a card and every link inside a card leads to one', () => {
    const { c } = setup();
    const keys = emitted({ view: c().view, live: c().live });
    expect(keys.size).toBeGreaterThan(120);
    const { missing, dead, reached } = audit(keys);
    expect(missing).toEqual([]);
    expect(dead).toEqual([]);
    expect(reached).toBeGreaterThan(keys.size);
  });

  it('the kinds named in the brief each have a card', () => {
    const { c } = setup();
    const v = c().view;
    for (const a of v.attacks) expect(lookupTerm(a.term ?? ''), `attack ${a.name}`).toBeTruthy();
    for (const k of Object.values(v.terms ?? {}) as string[]) expect(lookupTerm(k), `derived ${k}`).toBeTruthy();
    for (const f of v.features) expect(lookupTerm(f.term ?? `feature:${f.id}`), `feature ${f.name}`).toBeTruthy();
    for (const s of v.spells ?? []) expect(lookupTerm(s.term), `spell ${s.name}`).toBeTruthy();
    for (const p of v.pools) expect(lookupTerm(p.term ?? `pool:${p.id}`), `pool ${p.name}`).toBeTruthy();
    for (const it of c().live.items) expect(lookupTerm(it.term ?? `item:${it.id}`), `item ${it.name}`).toBeTruthy();
    for (const d of [...v.states.conditions, ...v.states.self, ...v.states.target]) expect(lookupTerm(d.term ?? `state:${d.id}`), `state ${d.name}`).toBeTruthy();
    // every feature and pool by id too, whether or not it has a glossary entry
    for (const f of v.features) if (f.id) expect(lookupTerm(`feature:${f.id}`), `feature:${f.id}`).toBeTruthy();
    for (const p of v.pools) expect(lookupTerm(`pool:${p.id}`), `pool:${p.id}`).toBeTruthy();
    for (const s of v.spells ?? []) expect(lookupTerm(`spell:${s.id}`), `spell:${s.id}`).toBeTruthy();
  });

  it('cards follow the live character, not the default one', () => {
    const { c, adapter } = setup();
    const before = lookupTerm(c().view.terms!.initiative)!;
    adapter.actions.command('setAbilityScore', { ability: 'DEX', score: 10 });
    const after = lookupTerm(c().view.terms!.initiative)!;
    expect(after.total).not.toEqual(before.total);
    expect(after.total).toBe(c().view.vitals.initiative.bonus >= 0 ? `+${c().view.vitals.initiative.bonus}` : String(c().view.vitals.initiative.bonus));
  });

  it('records he makes himself get a card generated from their fields', () => {
    const { c, adapter } = setup();
    const act = adapter.actions;
    expect(act.command('add:features', { value: { id: 'feat-test', name: 'Test Knack', source: { kind: 'custom', label: 'Homebrew' }, ck: null, brief: 'Once per short rest, reroll a 1.', detail: null, effects: [], origin: 'homebrew' } }).ok).toBe(true);
    expect(act.command('add:resources', { value: { id: 'pool-test', name: 'Test Charges', owner: { kind: 'feature', id: 'feat-test' }, max: 3, cur: 2, recharge: 'short', legacyRest: 'short', legacyKey: 'test', ck: null, origin: 'homebrew' } }).ok).toBe(true);
    expect(act.command('add:spells', { value: { id: 'sp-test', name: 'Test Bolt', level: 1, school: 'evocation', known: true, knownVia: 'Homebrew', castingTime: 'action', concentration: false, components: { v: true, s: true, m: false, material: null }, meta: null, ck: null, brief: 'A bolt of light.', detail: null, origin: 'homebrew' } }).ok).toBe(true);
    expect(act.command('add:attacks', { value: { id: 'atk-test', name: 'Test Hammer', kind: 'melee', weapon: null, spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: 'A homebrew hammer.', custom: { stat: 'STR', bonus: 0, damage: '1d8', damageTypes: ['bludgeoning'] }, origin: 'homebrew' } }).ok).toBe(true);
    expect(lookupTerm('feature:feat-test')?.title).toBe('Test Knack');
    expect(lookupTerm('pool:pool-test')?.title).toContain('Test Charges');
    expect(lookupTerm('spell:sp-test')?.title).toBe('Test Bolt');
    const atk = c().view.attacks.find((a) => a.id === 'atk-test');
    expect(atk, 'custom attack row').toBeTruthy();
    expect(lookupTerm(atk!.term ?? '')).toBeTruthy();
    const { missing, dead } = audit(emitted({ view: c().view, live: c().live }));
    expect(missing).toEqual([]);
    expect(dead).toEqual([]);
  });
});
