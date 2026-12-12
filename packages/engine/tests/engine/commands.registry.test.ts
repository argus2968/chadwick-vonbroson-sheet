/**
 * The command registry: every command is registered under its own name with a schema, and a
 * caller that only has JSON can drive the sheet through `run`, `runOn` and `runCall`.
 */
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../../src/character/engine/commands';
import { rngFromValues } from '../../src/character/engine/dice';
import { COMMAND_NAMES, REGISTRY, buildCommand, listCommands, run, runCall, runOn } from '../../src/character/engine/registry';
import { makeDefaultCharacter } from '../../src/character/model';
import type { Item } from '../../src/character/model';
import * as store from '../../src/character/store';
import { createSheetStore, memoryStorage } from '../../src/character/store';

const ctx = () => ({ now: 0, rng: rngFromValues(Array(20).fill(0.5) as number[]) });
const seed = makeDefaultCharacter();
const torch: Item = { id: 'torch', name: 'Torch', kind: 'gear', qty: 1, weight: 1, weightSource: 'phb', rarity: 'mundane', attunement: null, ck: null, note: null, source: null, loc: { carried: true }, effects: [] };

/** One valid call per command. A command without an entry here fails the first test below. */
const SAMPLE: Record<string, unknown> = {
  moveItem: { id: 'potion-of-healing', to: { slot: 'belt' }, qty: 2 },
  changeGear: { moves: [{ id: 'sentinel-shield', to: { carried: true } }, { id: 'longbow', to: { slot: 'main-hand' }, qty: 1 }], spend: 'action' },
  setItemQty: { id: 'arrows', qty: 12 },
  addItem: { item: torch },
  updateItem: { id: 'arrows', patch: { note: 'fletched in Waterdeep' } },
  removeItem: { id: 'crowbar' },
  setAttuned: { id: 'stone-of-good-luck', attuned: false },
  'add:features': { value: seed.features[0], index: 0 },
  'update:features': { id: 'lucky', patch: { brief: 'three a day' } },
  'remove:features': { id: 'rewarded' },
  'add:spells': { value: seed.spells[0] },
  'update:spells': { id: 'shield', patch: { brief: '+5 AC' } },
  'remove:spells': { id: 'guidance' },
  'add:attacks': { value: seed.attacks[0] },
  'update:attacks': { id: 'atk-bow', patch: { note: 'silvered arrows' } },
  'remove:attacks': { id: 'atk-dag' },
  spendResource: { id: 'lucky' },
  restoreResource: { id: 'lucky', amount: 1 },
  setResource: { id: 'lucky', cur: 1 },
  setField: { path: ['campaign', 'acqRole'], value: 'Decisionist' },
  applyDamage: { amount: 16, mode: 'half' },
  heal: { amount: 4 },
  setTempHp: { amount: 5 },
  setHp: { hp: 33 },
  setMaxHp: { maxHp: 72 },
  secondWind: undefined,
  spendHitDie: { die: 'd8' },
  recordDeathSave: { d20: 12, total: 14 },
  setDeathSaves: { successes: 1, failures: 1 },
  castSpell: { spell: 'shield', source: { kind: 'ring', itemId: 'ring-of-spell-storing' } },
  storeSpellInRing: { itemId: 'ring-of-spell-storing', spell: 'shield', level: 1, fromSlot: true },
  reloadRing: {},
  scribeScroll: { spell: 'Shield' },
  useItem: { itemId: 'antitoxin' },
  unuseItem: { itemId: 'silvered-arrows' },
  setShieldHeld: { held: false },
  setCoins: { denomination: 'gp', qty: 312 },
  addCoins: { denomination: 'pp', qty: -3 },
  toggleCondition: { id: 'prone' },
  toggleSelfState: { id: 'hidden' },
  toggleTargetState: { id: 'ally-5ft' },
  setCover: { cover: 2 },
  setExhaustion: { level: 2 },
  setConcentration: { on: 'bless' },
  toggleGuidance: null,
  keepConcentration: {},
  dropConcentration: undefined,
  setRollMode: { mode: 'adv' },
  setMovementMode: { mode: 'foot' },
  setBootsMode: {},
  toggleEconomy: { slot: 'bonus' },
  toggleEffect: { key: 'death-ward' },
  setInspiration: { on: true },
  setCloakOn: { on: false },
  setSneakAttackOn: {},
  setSneakAttackMode: { mode: 'hold' },
  setCritNext: {},
  setClockworkArmed: {},
  newTurn: undefined,
  shortRest: undefined,
  rechargeAt: { when: 'dawn' },
  longRest: { storeUnusedSlots: [] },
  applyLevel: { level: 9 },
  setPlanRow: { level: 18, classLabel: 'Divine Soul 1 / Fighter 3 / Swashbuckler 14', hp: 160, hitDice: { d6: 1, d10: 3, d8: 14 } },
  removePlanRow: { level: 17 },
  clearPlan: undefined,
  setAbilityScore: { ability: 'CON', score: 16 },
  setFightingStyle: { style: 'defense' },
  setSneakDice: { dice: 5 },
  setSkillRank: { skill: 'athletics', rank: 1 },
  setToolRank: { toolId: 'thieves-tools' },
  setSaveProficiency: { ability: 'DEX' },
  setTranceTools: { tools: ["Navigator's Tools", "Tinker's Tools"] },
  setBodyWeight: { lb: 185 },
  setMountHp: { hp: 40 },
  addMount: { mount: { ...seed.mount!, id: 'warhorse', name: 'Warhorse', sourceItem: null } },
  updateMount: { patch: { name: 'Pegasus (Skyfoot)' } },
  removeMount: undefined,
  addClass: { name: 'Wizard', level: 1 },
  updateClass: { id: 'rogue', patch: { subclass: 'Thief' } },
  setClassLevel: { id: 'rogue', level: 6 },
  removeClass: { id: 'fighter' },
  syncSpellSlots: undefined,
  ravenQueenStep: undefined,
  uncannyDodge: undefined,
  reactionAttack: { attackId: 'atk-oa' },
  setRollBar: { option: 'clockwork' },
  useFeature: { featureId: 'cunning-action', option: 'Hide' },
  'add:resources': { value: { id: 'ki', name: 'Ki', owner: { kind: 'feature', id: 'lucky' }, max: 3, cur: 3, recharge: 'short', legacyRest: 'manual', legacyKey: '', ck: null, origin: 'homebrew' } },
  'update:resources': { id: 'lucky', patch: { max: 4 } },
  'remove:resources': { id: 'masque-charm' },
  'add:playbook': { value: { id: 'cb-new', name: 'Doorway Hold', category: 'defense', badge: 'AC {=ac}', when: 'In a corridor.', steps: ['Stand in the door.'], payoff: 'One at a time.', raw: 'PHB p. 191.', origin: 'homebrew' } },
  'update:playbook': { id: 'cb-dive', patch: { badge: 'Dive' } },
  'remove:playbook': { id: 'cb-surge' },
  'add:journal': { value: { id: 'j1', at: 0, title: 'Session 1', text: 'Met the client.' } },
  'update:journal': { id: 'j1', patch: { text: 'x' } },
  'remove:journal': { id: 'j1' },
  'add:places': { value: { id: 'safehouse', name: 'Safehouse', note: null } },
  'update:places': { id: seed.places[0]!.id, patch: { note: 'paid to the tenday' } },
  'remove:places': { id: seed.places[0]!.id },
  setHouseRule: { id: 'maxHpPerLevel', on: false },
  resetMaxHp: undefined,
  setRuling: { id: 'sneakAttackNotLimitedPerTurn', value: false },
  resetRulings: {},
  setDataFix: { id: 'T6', on: true },
  setSpeed: { walk: 35, bonus: 10, text: '' },
  setAcModifier: { value: 1 },
  addAcModifier: { label: 'Bracers (DM ruling)', value: 1 },
  updateAcModifier: { id: 'bracers-dm-ruling', value: 2 },
  removeAcModifier: { id: 'bracers-dm-ruling' },
  addTool: { name: "Navigator's Tools" },
  removeTool: { toolId: 'forgery-kit' },
  renameTool: { toolId: 'gaming-set', name: 'Dragonchess Set' },
  addProficiency: { list: 'languages', value: 'Draconic' },
  removeProficiency: { list: 'languages', value: 'Undercommon' },
  setProficiencyList: { list: 'weapons', values: ['Simple', 'Martial'] },
  updateIdentity: { patch: { alignment: 'Chaotic Good', roleplay: { flaws: 'Talks too much.' } } },
  setItemCharges: { itemId: 'stone-of-good-luck', max: 3, recharge: 'dawn' },
  setRodSegment: { index: 0 },
  setCampaignText: { field: 'ledger', text: 'Owes the guild 10 gp.' },
  setCampaignTracker: { title: 'Seven Parts', segments: ['I', 'II', 'III'] },
  removeCampaignTracker: undefined,
  setCampaignLabel: { field: 'franchise', label: 'The Guild' },
  setCampaignFieldShown: { field: 'acqHq', shown: false },
  setDmRulings: { rulings: ['Lucky from Rewarded'] },
  importCharacter: { data: JSON.stringify(seed) },
  resetCharacter: undefined,
  recordRoll: { roll: { title: 'Quick d6', total: 4, detail: '1d6[4]', tag: 'd6' } },
  commitRoll: {
    roll: {
      title: 'Stealth (DEX)',
      total: 14,
      detail: '1d20 [3] +11',
      tag: '',
      changes: { inspiration: false, hidden: false, steadyAim: false, guidance: false, clockworkPool: null, marks: null, spend: [], deathSave: null },
    },
  },
};

describe('the registry lists every command', () => {
  it('has a sample call for each registered name, and nothing else', () => {
    expect(Object.keys(SAMPLE).sort()).toEqual([...COMMAND_NAMES].sort());
  });

  it('registers every rules command', () => {
    for (const name of Object.keys(COMMANDS)) expect(COMMAND_NAMES, name).toContain(name);
  });

  it('registers every generic command the store exports', () => {
    const factories = ['moveItem', 'setItemQty', 'addItem', 'updateItem', 'removeItem', 'setAttuned', 'addFeature', 'updateFeature', 'removeFeature', 'addSpell', 'updateSpell', 'removeSpell', 'addAttack', 'updateAttack', 'removeAttack', 'spendResource', 'restoreResource', 'setResource', 'setField'] as const;
    for (const factory of factories) {
      const command = (store[factory] as (args: unknown) => store.Command)({});
      expect(COMMAND_NAMES, `${factory} (${command.name})`).toContain(command.name);
    }
  });

  it.each(COMMAND_NAMES)('%s: its sample call builds a command of that name', (name) => {
    expect(REGISTRY[name]!.name).toBe(name);
    expect(REGISTRY[name]!.summary.length).toBeGreaterThan(10);
    const built = buildCommand(name, SAMPLE[name]);
    expect(built.ok ? built.command.name : built.error).toBe(name);
  });

  it.each(COMMAND_NAMES)('%s: its sample call runs on the default character', (name) => {
    const res = runOn(seed, name, SAMPLE[name], ctx());
    // Refusals are a legitimate answer to some samples on a fresh sheet (nothing to keep or drop); a throw is not.
    if (!res.ok) expect(['update:journal', 'remove:journal', 'updateAcModifier', 'removeAcModifier']).toContain(name);
    else expect(res.character.schemaVersion).toBe(3);
  });
});

describe('validation', () => {
  it('refuses an unknown name, also one that is a property of every object', () => {
    expect(buildCommand('fireball', {})).toEqual({ ok: false, error: 'Unknown command "fireball".' });
    expect(buildCommand('toString', {}).ok).toBe(false);
    expect(buildCommand('constructor', {}).ok).toBe(false);
  });

  it('says which argument is wrong', () => {
    const cases: [string, unknown, RegExp][] = [
      ['applyDamage', { amount: 'lots' }, /^applyDamage: amount: /],
      ['applyDamage', { amount: 5, mode: 'double' }, /^applyDamage: mode: /],
      ['applyDamage', undefined, /^applyDamage: args: /],
      ['toggleCondition', { id: 'sleepy' }, /^toggleCondition: id: /],
      ['castSpell', { spell: 'shield', source: { kind: 'ring' } }, /^castSpell: source\.itemId: /],
      ['castSpell', { spell: 'shield', source: { kind: 'wand' } }, /^castSpell: source/],
      ['setCover', { cover: 3 }, /^setCover: cover: /],
      ['moveItem', { id: 'arrows', to: { slot: 'ear' } }, /^moveItem: to/],
      ['moveItem', { id: 'arrows', to: { slot: 'belt', carried: true } }, /^moveItem: to/],
      ['applyLevel', { level: 21 }, /^applyLevel: level: /],
      ['setAbilityScore', { ability: 'LUK', score: 12 }, /^setAbilityScore: ability: /],
      ['spendHitDie', { die: 'd12' }, /^spendHitDie: die: /],
    ];
    for (const [name, args, message] of cases) {
      const built = buildCommand(name, args);
      expect(built.ok ? 'built' : built.error, `${name} ${JSON.stringify(args)}`).toMatch(message);
    }
  });

  it('commands without arguments take nothing, null or an empty object', () => {
    for (const args of [undefined, null, {}, { extra: [1] }]) expect(buildCommand('newTurn', args).ok).toBe(true);
    expect(buildCommand('longRest', undefined).ok).toBe(true);
    expect(buildCommand('newTurn', 'now').ok).toBe(false);
  });

  it('never passes on what the schema does not know', () => {
    const res = runOn(seed, 'heal', { amount: 3, hp: 9999, __proto__: { amount: 1 } }, ctx());
    expect(res.ok && res.character.vitals.hp).toBe(70);
  });
});

describe('driving the sheet with JSON', () => {
  const fresh = () => createSheetStore({ storage: memoryStorage(), now: () => 1_000, rng: () => 0.5 });

  it('run: validates, dispatches on the store given, and reports refusals', () => {
    const sheet = fresh();
    const target = sheet.getState();
    expect(run('applyDamage', { amount: 30 }, target)).toEqual({ ok: true, text: 'Took 30 dmg (Cloak suppressed until ↻ New Turn)' });
    expect(sheet.getState().character.vitals.hp).toBe(40);
    expect(run('applyDamage', { amount: -1 }, target).ok).toBe(false);
    expect(run('castSpell', { spell: 'shield', source: { kind: 'scroll', itemId: 'spell-scroll-bless' } }, target)).toEqual({ ok: false, error: 'Spell Scroll: Bless does not cast Shield.' });
    expect(sheet.getState().character.vitals.hp).toBe(40);
    expect(sheet.getState().character.log).toHaveLength(1);
  });

  it('runCall: one JSON object, as it would arrive over the wire', () => {
    const sheet = fresh();
    const wire = JSON.parse('[{"name":"setConcentration","args":{"on":"bless"}},{"name":"applyDamage","args":{"amount":44}},{"name":"secondWind"},{"name":"newTurn","args":null}]') as unknown[];
    const results = wire.map((call) => runCall(call, sheet.getState()));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, true]);
    expect(results[2]).toMatchObject({ roll: { title: 'Second Wind (BA)', total: 7 } });
    const c = sheet.getState().character;
    expect(c.vitals.hp).toBe(33);
    expect(c.combat.concentrationCheck).toEqual({ dc: 22, damage: 44 });
    expect(runCall({ args: {} }, sheet.getState())).toEqual({ ok: false, error: 'A call is { "name": string, "args"?: object }.' });
    expect(runCall('newTurn', sheet.getState()).ok).toBe(false);
  });

  it('a log line names its command: every name the store logs is a key of the registry', () => {
    const sheet = fresh();
    for (const [name, args] of [
      ['toggleSelfState', { id: 'steady-aim' }],
      ['moveItem', { id: 'longbow', to: { slot: 'main-hand' } }],
      ['add:attacks', { value: { ...seed.attacks[0]!, id: 'atk-copy' } }],
      ['useItem', { itemId: 'holy-water' }],
      ['longRest', {}],
    ] as const) {
      expect(run(name, args, sheet.getState()).ok, name).toBe(true);
    }
    const logged = sheet.getState().character.log.map((l) => l.command);
    expect(logged).toEqual(['toggleSelfState', 'moveItem', 'add:attacks', 'useItem', 'longRest']);
    for (const name of logged) expect(REGISTRY[name]).toBeDefined();
  });

  it('changeGear: several moves are one step, and the step can spend the action it costs', () => {
    const sheet = fresh();
    const args = SAMPLE.changeGear;
    expect(run('changeGear', args, sheet.getState()).ok).toBe(true);
    const c = sheet.getState().character;
    expect(c.items.find((i) => i.id === 'longbow')?.loc).toEqual({ slot: 'main-hand' });
    expect(c.items.find((i) => i.id === 'sentinel-shield')?.loc).toEqual({ carried: true });
    expect(c.combat.economy.action).toBe(true);
    expect(c.log.map((l) => l.command)).toEqual(['changeGear']);
    // one undo puts all of it back
    sheet.getState().undo();
    const back = sheet.getState().character;
    expect(back.items.find((i) => i.id === 'sentinel-shield')?.loc).toEqual(seed.items.find((i) => i.id === 'sentinel-shield')?.loc);
    expect(back.combat.economy.action).toBe(false);
    // no move, or a move of nothing he owns, is refused whole
    expect(run('changeGear', { moves: [] }, sheet.getState()).ok).toBe(false);
    expect(run('changeGear', { moves: [{ id: 'no-such-thing', to: { carried: true } }] }, sheet.getState()).ok).toBe(false);
  });

  it('runOn: the same on a plain Character, which it leaves unchanged', () => {
    const before = JSON.stringify(seed);
    const res = runOn(seed, 'applyLevel', { level: 11 }, ctx());
    expect(res.ok && res.character.level).toBe(11);
    expect(res.ok && res.text).toBe('Applied Level 11: Divine Soul 1 / Battle Master 3 / Swash 7 (114 HP, 4d6 SA, PB +4)!');
    expect(JSON.stringify(seed)).toBe(before);
    expect(runOn(seed, 'applyLevel', { level: 'eleven' }, ctx()).ok).toBe(false);
  });

  it('listCommands: a name, a summary and a JSON Schema for each, all plain JSON', () => {
    const list = listCommands();
    expect(list.map((c) => c.name)).toEqual(COMMAND_NAMES);
    for (const entry of list) expect(entry.args, entry.name).not.toBeNull();
    expect(JSON.parse(JSON.stringify(list))).toEqual(list);
    const damage = list.find((c) => c.name === 'applyDamage')!.args as { type: string; properties: Record<string, unknown>; required: string[] };
    expect(damage.type).toBe('object');
    expect(Object.keys(damage.properties)).toEqual(['amount', 'mode']);
    expect(damage.required).toEqual(['amount']);
  });
});
