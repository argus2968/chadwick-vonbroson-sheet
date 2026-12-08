/**
 * Any character, through commands only: classes as data, a removable mount, schema-checked
 * setField, a store that never throws, and level changes that keep what the player made.
 */
import { describe, expect, it } from 'vitest';
import { derive, ruleWarnings } from '../src/character/engine';
import { run } from '../src/character/engine/registry';
import { makeDefaultCharacter } from '../src/character/model';
import { createSheetStore, loadCharacter, memoryStorage, STORAGE_KEY } from '../src/character/store';
import type { Character } from '../src/character/model/types';

function setup(character?: Character) {
  const storage = memoryStorage(character ? { [STORAGE_KEY]: JSON.stringify(character) } : {});
  const store = createSheetStore({ storage, now: () => 1_000, rng: () => 0.5 });
  const call = (name: string, args?: unknown) => run(name, args, store.getState());
  const c = () => store.getState().character;
  return { store, storage, call, c };
}

describe('classes are records', () => {
  it('a level 3 wizard built with commands derives as a wizard', () => {
    const { call, c } = setup();
    for (const id of ['sorcerer', 'fighter', 'rogue']) expect(call('removeClass', { id }).ok).toBe(true);
    expect(call('addClass', { name: 'Wizard', level: 3, subclass: 'School of Evocation' }).ok).toBe(true);
    for (const [ability, score] of Object.entries({ STR: 8, DEX: 14, CON: 13, INT: 16, WIS: 12, CHA: 10 })) call('setAbilityScore', { ability, score });
    call('setSaveProficiency', { ability: 'CON', proficient: false });
    call('setSaveProficiency', { ability: 'CHA', proficient: false });
    call('setSaveProficiency', { ability: 'INT', proficient: true });
    call('setSaveProficiency', { ability: 'WIS', proficient: true });
    const d = derive(c());
    expect(c().level).toBe(3);
    expect(d.classes).toEqual({ wizard: 3 });
    expect(d.spellcasting.ability).toBe('INT');
    expect(d.spellcasting.saveDc.total).toBe(13);
    expect(d.spellcasting.attackBonus.total).toBe(5);
    // PHB p. 15: 6 + 1 at 1st level, then 2 x (4 + 1)
    expect(d.hp.phbAverage.total).toBe(17);
    expect(d.hp.phbAverage.parts.map((p) => p.label).join(' | ')).toMatch(/^Wizard 1st level/);
    // the class gives INT and WIS saves: no rule warning for them
    expect(ruleWarnings(c()).filter((w) => w.code === 'save-proficiency-not-granted')).toEqual([]);
  });

  it('a class label of known classes is read without a class list (an older save)', () => {
    const old = makeDefaultCharacter();
    delete old.classes;
    old.identity.classLabel = 'Wizard 3';
    old.level = 3;
    old.abilities.INT = 16;
    const d = derive(old);
    expect(d.classes).toEqual({ wizard: 3 });
    expect(d.spellcasting.ability).toBe('INT');
  });

  it('editing the class label moves the list and the level; free text changes nothing', () => {
    const { call, c } = setup();
    call('updateIdentity', { patch: { classLabel: 'Wizard 3 (School of Evocation)' } });
    expect(c().classes!.map((k) => [k.id, k.level, k.subclass])).toEqual([['wizard', 3, 'School of Evocation']]);
    expect(c().level).toBe(3);
    call('updateIdentity', { patch: { classLabel: 'a wandering mage' } });
    expect(c().classes!.map((k) => k.id)).toEqual(['wizard']);
  });

  it("Chadwick's plan levels keep the list in step, and a level outside the plan levels the last class", () => {
    const { call, c } = setup();
    call('applyLevel', { level: 11 });
    expect(c().classes!.map((k) => [k.id, k.level])).toEqual([
      ['sorcerer', 1],
      ['fighter', 3],
      ['rogue', 7],
    ]);
    call('applyLevel', { level: 7 });
    expect(c().classes!.map((k) => k.level)).toEqual([1, 1, 5]);
    expect(ruleWarnings(c()).some((w) => w.code === 'class-levels-mismatch')).toBe(false);
    call('applyLevel', { level: 20 });
    expect(c().classes!.map((k) => k.level)).toEqual([1, 1, 18]);
    expect(ruleWarnings(c()).some((w) => w.code === 'class-levels-mismatch')).toBe(false);
  });

  it('an older save gets its list once at load, the same classes the engine read', () => {
    const old = makeDefaultCharacter();
    delete old.classes;
    old.settings.upgrades = (old.settings.upgrades ?? []).filter((u) => u !== 'm3-class-list');
    const { c } = setup(old);
    expect(c().classes).toEqual(makeDefaultCharacter().classes);
  });
});

describe('the mount is optional', () => {
  it('removeMount takes it away everywhere; addMount gives one back', () => {
    const { call, c } = setup();
    call('setMovementMode', { mode: 'mount' });
    expect(c().combat.selfStates).toContain('mounted');
    expect(call('removeMount').ok).toBe(true);
    expect(c().mount).toBeNull();
    expect(c().movement.mode).toBe('foot');
    expect(c().combat.selfStates).not.toContain('mounted');
    expect(derive(c()).mount).toBeNull();
    expect(call('setMovementMode', { mode: 'mount' }).ok).toBe(false);
    const horse = { ...makeDefaultCharacter().mount!, id: 'warhorse', name: 'Warhorse', sourceItem: null };
    expect(call('addMount', { mount: horse }).ok).toBe(true);
    expect(c().mount!.name).toBe('Warhorse');
  });

  it("an old save's 'pegasus' movement mode still loads, as riding the mount", () => {
    const raw = JSON.parse(JSON.stringify(makeDefaultCharacter())) as { movement: { mode: string } };
    raw.movement.mode = 'pegasus';
    const res = loadCharacter(memoryStorage({ [STORAGE_KEY]: JSON.stringify(raw) }));
    expect(res.origin).toBe('saved');
    expect(res.character.movement.mode).toBe('mount');
  });
});

describe('setField and the store refuse what would break the save', () => {
  it('a value of the wrong type is refused and nothing changes', () => {
    const { call, c, storage } = setup();
    call('setHp', { hp: 50 });
    const before = c();
    const res = call('setField', { path: ['abilities', 'STR'], value: 'banana' });
    expect(res.ok).toBe(false);
    expect(c()).toBe(before);
    const back = loadCharacter(storage);
    expect(back.origin).toBe('saved');
    expect(back.character.vitals.hp).toBe(50);
  });

  it('the mount, the classes and the plan have their own commands', () => {
    const { call } = setup();
    for (const path of [['mount'], ['classes'], ['progression']]) expect(call('setField', { path, value: null }).ok).toBe(false);
  });

  it('a failure inside a command is a refusal, never a throw', () => {
    const { store } = setup();
    const res = store.getState().dispatch({
      name: 'broken',
      kind: 'edit',
      run: () => {
        throw new TypeError('boom');
      },
    });
    expect(res).toEqual({ ok: false, error: 'broken failed: boom. Nothing changed.' });
  });
});

describe('applying a level keeps what the player made', () => {
  it('a pool, a feature and an attack he added survive every level of the plan', () => {
    const { call, c } = setup();
    const pool = { id: 'action-surge', name: 'Action Surge', owner: { kind: 'feature', id: '' }, max: 1, cur: 1, recharge: 'short', legacyRest: 'short', legacyKey: '', ck: null, origin: 'homebrew' };
    expect(call('add:resources', { value: pool }).ok).toBe(true);
    const feature = { id: 'evasion', name: 'Evasion (homebrew)', source: { kind: 'custom', label: 'Mine' }, ck: null, brief: 'Mine.', detail: null, effects: [], origin: 'homebrew' };
    expect(call('add:features', { value: feature }).ok).toBe(true);
    for (let lv = 7; lv <= 17; lv++) {
      expect(call('applyLevel', { level: lv }).ok).toBe(true);
      expect(c().resources.filter((r) => r.id === 'action-surge' && r.origin === 'homebrew'), `level ${lv}`).toHaveLength(1);
      expect(c().features.filter((f) => f.id === 'evasion' && f.origin === 'homebrew'), `level ${lv}`).toHaveLength(1);
    }
    call('applyLevel', { level: 7 });
    expect(c().resources.some((r) => r.id === 'action-surge')).toBe(true);
  });

  it('level 8 sets Expertise in Deception and Thieves’ Tools without a rule warning', () => {
    const { call, c } = setup();
    for (const lv of [8, 10, 17]) {
      call('applyLevel', { level: lv });
      expect(ruleWarnings(c()).filter((w) => w.code === 'expertise-not-granted'), `level ${lv}`).toEqual([]);
    }
    call('applyLevel', { level: 7 });
    call('setSkillRank', { skill: 'deception', rank: 2 });
    expect(ruleWarnings(c()).some((w) => w.code === 'expertise-not-granted' && w.recordId === 'skill:deception')).toBe(true);
  });
});

describe('features are used from their own records', () => {
  it('useFeature spends the pool the feature provides, and warns instead of refusing at 0', () => {
    const { call, c } = setup();
    const pool = { id: 'arcane-recovery', name: 'Arcane Recovery', owner: { kind: 'feature', id: 'arcane-recovery' }, max: 1, cur: 1, recharge: 'long', legacyRest: 'long', legacyKey: '', ck: null, origin: 'homebrew' };
    call('add:resources', { value: pool });
    const feature = { id: 'arcane-recovery', name: 'Arcane Recovery', source: { kind: 'class', label: 'Wizard 1' }, ck: null, brief: 'Recover spell slots on a short rest.', detail: null, effects: [{ type: 'resource', pool: 'arcane-recovery' }], activation: { cost: 'none' }, origin: 'homebrew' };
    call('add:features', { value: feature });
    const first = call('useFeature', { featureId: 'arcane-recovery' });
    expect(first.ok && first.text).toBe('Arcane Recovery used. (Arcane Recovery 0/1)');
    expect(c().resources.find((r) => r.id === 'arcane-recovery')!.cur).toBe(0);
    expect(c().combat.economy.bonus).toBe(false);
    const again = call('useFeature', { featureId: 'arcane-recovery' });
    expect(again.ok && again.warnings?.[0]?.code).toBe('pool-empty');
  });

  it('a homebrew bonus action with a heal shows as a card and heals when used', () => {
    const { call, c, store } = setup();
    call('setHp', { hp: 40 });
    const feature = { id: 'second-breath', name: 'Second Breath', source: { kind: 'custom', label: 'Boon' }, ck: null, brief: 'Heal 1d8 + 2.', detail: null, effects: [], activation: { cost: 'bonus', heal: '1d8+2' }, origin: 'homebrew' };
    call('add:features', { value: feature });
    const res = call('useFeature', { featureId: 'second-breath' });
    expect(res.ok).toBe(true);
    expect(c().vitals.hp).toBeGreaterThan(40);
    expect(c().combat.economy.bonus).toBe(true);
    expect(res.ok && res.roll?.kind).toBe('healing');
    void store;
  });
});

describe('dropping to 0 hit points and concentration (ruling zeroHpKeepsConcentration)', () => {
  it('the old sheet keeps it; by the book it ends', () => {
    const { call, c } = setup();
    call('setConcentration', { on: 'bless' });
    call('applyDamage', { amount: 200 });
    expect(c().vitals.hp).toBe(0);
    expect(c().combat.concentration).toBe('bless');
    const book = setup();
    book.call('setRuling', { id: 'zeroHpKeepsConcentration', value: false });
    book.call('setConcentration', { on: 'bless' });
    const res = book.call('applyDamage', { amount: 200 });
    expect(book.c().combat.concentration).toBeNull();
    expect(res.ok && res.text).toMatch(/concentration on bless ends/);
  });
});

describe('an imported older-save wizard without a classes array', () => {
  it('derives as a level 3 wizard: INT casting, DC 13, +5, no Pegasus once removed', () => {
    const raw = makeDefaultCharacter();
    delete raw.classes;
    raw.settings.upgrades = (raw.settings.upgrades ?? []).filter((u) => u !== 'm3-class-list');
    raw.level = 3;
    raw.features = [];
    raw.identity.name = 'Ysolde Varn';
    raw.identity.classLabel = 'Wizard 3 (School of Evocation)';
    raw.abilities = { STR: 8, DEX: 14, CON: 13, INT: 16, WIS: 12, CHA: 10 };
    const data = JSON.stringify(raw);
    const { call, c } = setup();
    const res = call('importCharacter', { data });
    expect(res.ok).toBe(true);
    const d = derive(c());
    expect(d.classes).toEqual({ wizard: 3 });
    expect(d.spellcasting.ability).toBe('INT');
    expect(d.spellcasting.saveDc.total).toBe(13);
    expect(d.spellcasting.attackBonus.total).toBe(5);
    expect(ruleWarnings(c()).filter((w) => w.code === 'save-proficiency-not-granted').map((w) => w.recordId)).toEqual(
      c().proficiencies.saves.filter((s) => s !== 'INT' && s !== 'WIS').map((s) => `save:${s}`),
    );
    expect(call('removeMount').ok).toBe(true);
    expect(derive(c()).movement.text).not.toMatch(/Pegasus/);
  });
});

describe('features and custom slot pools work from records, not from Chadwick', () => {
  it('a homebrew bonus action and reaction use economy via useFeature; a pool with its own slot level casts', () => {
    const { store, call } = setup();
    call('add:features', { value: { id: 'misty-step-boon', name: 'Misty Step (boon)', source: { kind: 'custom', label: 'Boon' }, ck: null, brief: 'Teleport 30 ft.', detail: null, effects: [], activation: { cost: 'bonus' }, origin: 'homebrew' } });
    call('add:features', { value: { id: 'parry', name: 'Parry', source: { kind: 'custom', label: 'Boon' }, ck: null, brief: '+2 AC against one hit.', detail: null, effects: [], activation: { cost: 'reaction' }, origin: 'homebrew' } });
    expect(call('useFeature', { featureId: 'misty-step-boon' }).ok).toBe(true);
    expect(store.getState().character.combat.economy.bonus).toBe(true);
    expect(call('useFeature', { featureId: 'parry' }).ok).toBe(true);
    expect(store.getState().character.combat.economy.reaction).toBe(true);
    // a slot pool named its own way
    const pool = { id: 'wizard-1st', name: 'Wizard 1st-level slots', owner: { kind: 'feature', id: '' }, max: 2, cur: 2, recharge: 'long', legacyRest: 'long', legacyKey: '', ck: null, slotLevel: 1, origin: 'homebrew' };
    for (const p of store.getState().character.resources.filter((r) => /-slots-/.test(r.id))) call('remove:resources', { id: p.id });
    expect(call('add:resources', { value: pool }).ok).toBe(true);
    expect(call('castSpell', { spell: 'shield', source: { kind: 'slot' } }).ok).toBe(true);
    expect(store.getState().character.resources.find((r) => r.id === 'wizard-1st')!.cur).toBe(1);
  });
});
