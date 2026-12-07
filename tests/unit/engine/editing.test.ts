/**
 * Milestone 3, engine part 2: every edit is a registered command, rule warnings never block,
 * rulings are stored with the character, levels can be previewed, the play guide and the campaign
 * are records, and the whole sheet can be imported, exported and reset.
 *
 * Everything runs through the registry by name with JSON arguments, as the UI and a remote caller do.
 */
import { describe, expect, it } from 'vitest';
import { derive } from '../../../src/engine/derive';
import { previewLevel, levelRoadmap } from '../../../src/engine/levels';
import { evaluateExpression, playbookValues, playbookView, renderPlaybookText, unresolvedPlaceholders } from '../../../src/engine/playbook';
import { listCommands, run, runOn } from '../../../src/engine/registry';
import { RULINGS, RULING_IDS, rulingsOf } from '../../../src/engine/rulings';
import { RULING_INFO, listHouseRules, listRulings } from '../../../src/engine/rulingsCatalog';
import { ruleWarnings } from '../../../src/engine/warnings';
import { makeDefaultCharacter } from '../../../src/model';
import type { AttackEntry, Character, Item } from '../../../src/model';
import { DEFAULT_PLAYBOOK, PLAYBOOK_CATEGORIES } from '../../../src/model/catalog/playbook';
import { parseCharacter } from '../../../src/model/schema';
import { upgradeCharacter } from '../../../src/model/upgrade';
import { buildSearchIndex, search } from '../../../src/rules/search';
import { createSheetStore, exportJson, memoryStorage } from '../../../src/store';

const ctx = () => ({ now: 1_000, rng: () => 0.5 });
const seed = () => makeDefaultCharacter();
const fresh = () => createSheetStore({ storage: memoryStorage(), now: () => 1_000, rng: () => 0.5 });

/** Runs calls in order on a plain character; every call must succeed. */
function chain(c: Character, ...calls: [string, unknown?][]): Character {
  let cur = c;
  for (const [name, args] of calls) {
    const res = runOn(cur, name, args, ctx());
    if (!res.ok) throw new Error(`${name}: ${res.error}`);
    cur = res.character;
  }
  return cur;
}

const ids = (c: Character) => ruleWarnings(c).map((w) => w.id);

const heavy: Item = { id: 'anvil', name: 'Anvil', kind: 'gear', qty: 1, weight: 200, weightSource: 'user', rarity: 'mundane', attunement: null, ck: null, note: null, source: null, loc: { carried: true }, effects: [] };
const amulet: Item = { id: 'amulet-of-health', name: 'Amulet of Health', kind: 'wondrous', qty: 1, weight: 1, weightSource: 'user', rarity: 'rare', attunement: { required: true, attuned: true }, ck: null, note: null, source: 'DMG p. 150', loc: { slot: 'neck' }, effects: [], origin: 'official' };

describe('rule warnings: a pure list for any character', () => {
  it('the default character bends nothing', () => {
    expect(ruleWarnings(seed())).toEqual([]);
  });

  it('lists each kind of bend with a stable id, the record, the book and a severity', () => {
    const c = chain(
      seed(),
      ['setAbilityScore', { ability: 'DEX', score: 22 }],
      ['addItem', { item: amulet }],
      ['setSkillRank', { skill: 'athletics', rank: 2 }],
      ['setSaveProficiency', { ability: 'DEX', proficient: true }],
      ['setResource', { id: 'lucky', cur: 5 }],
      ['addItem', { item: heavy }],
      ['setMaxHp', { maxHp: 75 }],
      ['setField', { path: ['vitals', 'hitDice', 'd8', 'cur'], value: 9 }],
    );
    const list = ruleWarnings(c);
    const byId = Object.fromEntries(list.map((w) => [w.id, w]));
    expect(byId['ability-above-20:DEX']).toMatchObject({ code: 'ability-above-20', recordId: 'DEX', source: 'PHB p. 173', severity: 'warning' });
    expect(byId['attunement-limit:amulet-of-health']).toMatchObject({ source: 'DMG p. 138' });
    expect(byId['expertise-not-granted:skill:athletics']?.text).toBe('Expertise in Athletics: no feature or item on the sheet grants Expertise in it.');
    expect(byId['save-proficiency-not-granted:save:DEX']).toBeTruthy();
    expect(byId['pool-above-max:lucky']?.text).toBe('Lucky has 5 uses; its maximum is 3.');
    expect(byId['load-over-capacity']).toMatchObject({ source: 'PHB p. 176' });
    expect(byId['max-hp-override']).toMatchObject({ severity: 'info' });
    expect(byId['hit-dice-above-max:hit-dice:d8']).toBeTruthy();
    // Nothing was refused: every change is in the character.
    expect(c.abilities.DEX).toBe(22);
    expect(c.items.filter((i) => i.attunement?.attuned)).toHaveLength(4);
    expect(c.resources.find((r) => r.id === 'lucky')!.cur).toBe(5);
  });

  it('a spell-storing item over capacity, holding a cantrip, or a spell below its level', () => {
    const c = chain(seed(), ['storeSpellInRing', { itemId: 'ring-of-spell-storing', spell: 'guidance', level: 1, fromSlot: false }]);
    expect(ids(c)).toEqual(expect.arrayContaining(['storage-over-capacity:ring-of-spell-storing', 'storage-holds-cantrip:ring-of-spell-storing']));
  });

  it('command results return the warnings the action introduced, and only those', () => {
    const sheet = fresh();
    const first = run('setAbilityScore', { ability: 'STR', score: 21 }, sheet.getState());
    expect(first.ok).toBe(true);
    expect(first.ok && first.warnings?.map((w) => w.code)).toEqual(['ability-above-20']);
    // Bent further: the warning's text changed (22, not 21), so it is reported again with the new number.
    const second = run('setAbilityScore', { ability: 'STR', score: 22 }, sheet.getState());
    expect(second.ok && second.warnings?.map((w) => w.text)).toEqual([expect.stringContaining('Strength is 22')]);
    expect(sheet.getState().character.abilities.STR).toBe(22);
    // An edit that leaves the bend as it was reports nothing.
    const other = run('setAbilityScore', { ability: 'DEX', score: 17 }, sheet.getState());
    expect(other.ok && other.warnings).toBeUndefined();
    // A fourth attunement is applied and reported.
    const attune = run('addItem', { item: amulet }, sheet.getState());
    expect(attune.ok && attune.warnings?.[0]).toMatchObject({ code: 'attunement-limit', recordId: 'amulet-of-health', source: 'DMG p. 138' });
    // A fifth is reported too: the count in the warning moved.
    const fifth = run('addItem', { item: { ...amulet, id: 'amulet-two', name: 'Amulet Two' } }, sheet.getState());
    expect(fifth.ok && fifth.warnings?.[0]).toMatchObject({ code: 'attunement-limit', text: expect.stringContaining('5 items are attuned') });
    // A current HP above the maximum is capped, and the result says so.
    const hp = run('setHp', { hp: 500 }, sheet.getState());
    expect(hp.ok && hp.warnings?.[0]?.code).toBe('hp-capped-at-max');
  });

  it('a cast from a slot of a spell he does not know is applied with a warning', () => {
    const sheet = fresh();
    run('update:spells', { id: 'shield', patch: { known: false } }, sheet.getState());
    const res = run('castSpell', { spell: 'shield', source: { kind: 'slot' } }, sheet.getState());
    expect(res.ok && res.warnings?.[0]).toMatchObject({ code: 'spell-not-known', recordId: 'shield' });
    expect(sheet.getState().character.resources.find((r) => r.id === 'sorcerer-slots-1')!.cur).toBe(1);
  });

  it('schemas still reject malformed data', () => {
    const sheet = fresh();
    expect(run('setAbilityScore', { ability: 'DEX', score: 31 }, sheet.getState()).ok).toBe(false);
    expect(run('setResource', { id: 'lucky', cur: -1 }, sheet.getState()).ok).toBe(false);
    expect(run('add:attacks', { value: { id: 'x' } }, sheet.getState()).ok).toBe(false);
  });
});

describe('rulings and house rules, stored with the character', () => {
  it('one list of every switch with title, the books with page, the old sheet, and the value now', () => {
    const list = listRulings(seed());
    expect(list).toHaveLength(38);
    expect(list.map((r) => r.id)).toEqual(RULING_IDS);
    for (const r of list) {
      expect(r.title.length, r.id).toBeGreaterThan(5);
      expect(r.books.length, r.id).toBeGreaterThan(10);
      expect(r.oldSheet.length, r.id).toBeGreaterThan(10);
      expect(r.source, r.id).toMatch(/(PHB|DMG|XGtE|TCoE|MPMM|SCC) p\. \d+/);
      expect(r.value, r.id).toBe(true);
      expect(r.defaultValue, r.id).toBe(RULINGS[r.id]);
    }
    expect(RULING_INFO.sneakAttackNotLimitedPerTurn).toMatchObject({ source: 'PHB p. 96', review: '8', verdict: 'FIX' });
  });

  it('house rules are shown as house rules: max hit die per level and the Shadow-Step Boots', () => {
    const list = listHouseRules(seed());
    expect(list.map((h) => h.id)).toEqual(['maxHpPerLevel', 'shadowStepBoots']);
    expect(list[0]).toMatchObject({ kind: 'house-rule', value: true, review: '1' });
    expect(list[1]).toMatchObject({ kind: 'house-rule', value: 'standard', review: 'H', title: 'Shadow-Step Boots' });
    expect(list[1]!.text).toContain('2 lb');
  });

  it('setRuling stores the switch, the next command follows it, and the default is not stored', () => {
    const sheet = fresh();
    run('setRuling', { id: 'longRestKeepsTempHpAndEffects', value: false }, sheet.getState());
    expect(sheet.getState().character.settings.rulings).toEqual({ longRestKeepsTempHpAndEffects: false });
    expect(rulingsOf(sheet.getState().character).longRestKeepsTempHpAndEffects).toBe(false);
    run('setTempHp', { amount: 5 }, sheet.getState());
    run('longRest', undefined, sheet.getState());
    expect(sheet.getState().character.vitals.temp).toBe(0);
    // Back to the default: nothing stored.
    run('setRuling', { id: 'longRestKeepsTempHpAndEffects', value: true }, sheet.getState());
    expect(sheet.getState().character.settings.rulings).toBeUndefined();
    run('setTempHp', { amount: 5 }, sheet.getState());
    run('longRest', undefined, sheet.getState());
    expect(sheet.getState().character.vitals.temp).toBe(5);
  });

  it('derive follows the character\'s rulings (Incapacitated and speed)', () => {
    const c = chain(seed(), ['toggleCondition', { id: 'incapacitated' }]);
    expect(derive(c).movement.walk).toBe(0);
    const books = chain(c, ['setRuling', { id: 'incapacitatedSetsSpeedZero', value: false }]);
    expect(derive(books).movement.walk).toBe(30);
    expect(listRulings(books).find((r) => r.id === 'incapacitatedSetsSpeedZero')).toMatchObject({ value: false, followsBooks: true });
    expect(chain(books, ['resetRulings']).settings.rulings).toBeUndefined();
  });

  it('the max-HP house rule: off gives the PHB average, on gives it back; a hand-set max HP is kept', () => {
    const off = chain(seed(), ['setHouseRule', { id: 'maxHpPerLevel', on: false }]);
    expect(off.vitals.maxHp).toBe(51);
    expect(off.vitals.hp).toBe(51);
    expect(chain(off, ['setHouseRule', { id: 'maxHpPerLevel', on: true }]).vitals.maxHp).toBe(70);
    const typed = chain(seed(), ['setMaxHp', { maxHp: 80 }], ['setHouseRule', { id: 'maxHpPerLevel', on: false }]);
    expect(typed.vitals.maxHp).toBe(80);
    expect(chain(typed, ['resetMaxHp']).vitals.maxHp).toBe(51);
  });
});

describe('editing the character', () => {
  it('speed: base walk, bonus, shown text', () => {
    let c = chain(seed(), ['setMovementMode', { mode: 'foot' }], ['setSpeed', { walk: 35 }]);
    expect(derive(c).movement.walk).toBe(35);
    c = chain(c, ['setSpeed', { bonus: 10 }]);
    expect(derive(c).movement.walk).toBe(45);
    c = chain(c, ['setSpeed', { walk: null, text: '40 ft (Longstrider)' }]);
    expect(derive(c).movement.walk).toBe(40);
    expect(c.movement.speedOverride).toBe('40 ft (Longstrider)');
    expect(c.settings.manual.walkSpeed).toBeUndefined();
  });

  it('AC correction', () => {
    const c = chain(seed(), ['setAcModifier', { value: 1 }]);
    expect(derive(c).ac.total.total).toBe(derive(seed()).ac.total.total + 1);
  });

  it('tools, languages, armor and weapon lists', () => {
    const c = chain(
      seed(),
      ['addTool', { name: "Navigator's Tools", rank: 2 }],
      ['renameTool', { toolId: 'gaming-set', name: 'Dragonchess Set' }],
      ['removeTool', { toolId: 'forgery-kit' }],
      ['addProficiency', { list: 'languages', value: 'Draconic' }],
      ['removeProficiency', { list: 'languages', value: 'undercommon' }],
      ['setProficiencyList', { list: 'armor', values: ['Light', 'Medium', 'Shields', 'Light'] }],
    );
    expect(c.proficiencies.tools.map((t) => `${t.id}:${t.rank}`)).toEqual(['thieves-tools:1', 'disguise-kit:1', 'gaming-set:1', 'navigators-tools:2']);
    expect(c.proficiencies.tools.find((t) => t.id === 'gaming-set')!.name).toBe('Dragonchess Set');
    expect(c.proficiencies.languages).toContain('Draconic');
    expect(c.proficiencies.languages).not.toContain('Undercommon');
    expect(c.proficiencies.armor).toEqual(['Light', 'Medium', 'Shields']);
    // Expertise with a tool nothing grants is kept, with a warning.
    expect(ids(c)).toContain('expertise-not-granted:tool:navigators-tools');
  });

  it('identity, details and roleplay: only the fields given change', () => {
    const c = chain(seed(), ['updateIdentity', { patch: { background: 'Rewarded', details: { hair: 'Ash Blonde' }, roleplay: { bonds: 'B' } } }]);
    expect(c.identity.background).toBe('Rewarded');
    expect(c.identity.details).toEqual({ ...seed().identity.details, hair: 'Ash Blonde' });
    expect(c.identity.roleplay).toEqual({ ...seed().identity.roleplay, bonds: 'B' });
    expect(c.identity.name).toBe('Chadwick VonBroson');
  });

  it('items: a homebrew item with an image and charges; charges are a pool the item owns', () => {
    const wand: Item = { ...amulet, id: 'wand', name: 'Wand of Sparks', kind: 'wondrous', attunement: null, loc: { slot: 'belt' }, image: 'data:image/png;base64,AAAA', origin: 'homebrew' };
    let c = chain(seed(), ['addItem', { item: wand }], ['setItemCharges', { itemId: 'wand', max: 7, recharge: 'dawn' }]);
    const pool = c.resources.find((r) => r.owner.id === 'wand')!;
    expect(pool).toMatchObject({ id: 'wand-charges', max: 7, cur: 7, recharge: 'dawn', owner: { kind: 'item', id: 'wand' } });
    expect(c.items.find((i) => i.id === 'wand')!.effects).toContainEqual({ type: 'resource', pool: 'wand-charges' });
    c = chain(c, ['setItemCharges', { itemId: 'wand', max: 7, cur: 2 }], ['rechargeAt', { when: 'dawn' }]);
    expect(c.resources.find((r) => r.id === 'wand-charges')!.cur).toBe(7);
    c = chain(c, ['setItemCharges', { itemId: 'wand', max: null }]);
    expect(c.resources.some((r) => r.id === 'wand-charges')).toBe(false);
    expect(c.items.find((i) => i.id === 'wand')!.effects).toEqual([]);
    expect(parseCharacter(JSON.parse(JSON.stringify(c))).ok).toBe(true);
  });

  it('custom attacks are data: no ability, flat bonus, damage types, range, properties, riders', () => {
    const claw: AttackEntry = {
      id: 'atk-claw',
      name: 'Claw',
      kind: 'melee',
      weapon: null,
      spell: null,
      cost: 'action',
      builtin: null,
      sneak: false,
      elven: false,
      ck: null,
      note: '',
      origin: 'homebrew',
      custom: {
        stat: 'none',
        bonus: 5,
        damage: '1d6 + 1d4',
        damageTypes: ['slashing', 'poison'],
        range: '5 ft',
        properties: ['light'],
        riders: [{ id: 'venom', name: 'Venom', dice: '2d4', damageType: 'poison', note: 'if the target fails a DC 12 CON save' }],
      },
    };
    const c = chain(seed(), ['add:attacks', { value: claw }]);
    const d = derive(c).attacks.find((a) => a.id === 'atk-claw')!;
    expect(d.toHit!.total).toBe(3 + 5);
    expect(d.damage.terms.map((t) => t.damageType)).toEqual(['slashing', 'poison']);
    const noProf = chain(c, ['update:attacks', { id: 'atk-claw', patch: { custom: { ...claw.custom!, proficient: false } } }]);
    expect(derive(noProf).attacks.find((a) => a.id === 'atk-claw')!.toHit!.total).toBe(5);
    const dexRow = chain(c, ['update:attacks', { id: 'atk-claw', patch: { custom: { ...claw.custom!, stat: 'DEX', bonus: 1 } } }]);
    expect(derive(dexRow).attacks.find((a) => a.id === 'atk-claw')!.toHit!.total).toBe(4 + 3 + 1);
    expect(chain(c, ['remove:attacks', { id: 'atk-claw' }]).attacks.some((a) => a.id === 'atk-claw')).toBe(false);
  });

  it('pools: add, edit, remove (removing drops the links to it)', () => {
    let c = chain(
      seed(),
      ['add:resources', { value: { id: 'ki', name: 'Ki', owner: { kind: 'feature', id: 'lucky' }, max: 3, cur: 3, recharge: 'short', legacyRest: 'manual', legacyKey: '', ck: null } }],
      ['update:resources', { id: 'ki', patch: { max: 5, cur: 5 } }],
    );
    expect(c.resources.find((r) => r.id === 'ki')).toMatchObject({ max: 5, cur: 5 });
    c = chain(c, ['remove:resources', { id: 'clockwork-amulet' }]);
    expect(c.resources.some((r) => r.id === 'clockwork-amulet')).toBe(false);
    expect(c.items.find((i) => i.id === 'clockwork-amulet')!.effects.some((e) => e.type === 'resource')).toBe(false);
  });

  it('features, feats, the gift and spells: add, edit, remove', () => {
    const c = chain(
      seed(),
      ['add:features', { value: { id: 'skilled', name: 'Skilled', source: { kind: 'feat', label: 'Downtime' }, ck: null, brief: 'Three proficiencies.', detail: null, effects: [], origin: 'official' } }],
      ['update:features', { id: 'blessing-of-protection', patch: { brief: '+1 AC and saves.' } }],
      ['remove:features', { id: 'keen-senses' }],
    );
    expect(c.features.find((f) => f.id === 'skilled')!.source.kind).toBe('feat');
    expect(c.features.find((f) => f.source.kind === 'gift')!.brief).toBe('+1 AC and saves.');
    expect(c.features.some((f) => f.id === 'keen-senses')).toBe(false);
  });

  it('places: add, rename, remove (what was left there becomes unplaced)', () => {
    const place = seed().places[0]!;
    const stashed = chain(seed(), ['moveItem', { id: 'crowbar', to: { stash: place.id } }], ['update:places', { id: place.id, patch: { name: 'Stable' } }]);
    expect(stashed.places[0]!.name).toBe('Stable');
    const gone = chain(stashed, ['remove:places', { id: place.id }]);
    expect(gone.items.find((i) => i.id === 'crowbar')!.loc).toEqual({ unplaced: true });
  });
});

describe('the campaign', () => {
  it('the seven-segment tracker cycles through three states, or takes one', () => {
    let c = chain(seed(), ['setRodSegment', { index: 2 }], ['setRodSegment', { index: 2 }]);
    expect(c.campaign.rodSegments).toEqual([0, 0, 2, 0, 0, 0, 0]);
    c = chain(c, ['setRodSegment', { index: 2 }], ['setRodSegment', { index: 6, state: 1 }]);
    expect(c.campaign.rodSegments).toEqual([0, 0, 0, 0, 0, 0, 1]);
    expect(runOn(c, 'setRodSegment', { index: 7 }, ctx()).ok).toBe(false);
  });

  it('role, headquarters, ledger, notes, DM rulings and journal', () => {
    const c = chain(
      seed(),
      ['setCampaignText', { field: 'acqRole', text: 'Decisionist' }],
      ['setCampaignText', { field: 'sessionNotes', text: 'Session 4.' }],
      ['setDmRulings', { rulings: ['A', ' ', 'B'] }],
      ['add:journal', { value: { id: 'j1', at: 5, title: 'Day 1', text: 'Arrived.' } }],
      ['update:journal', { id: 'j1', patch: { text: 'Arrived late.' } }],
    );
    expect(c.campaign.acqRole).toBe('Decisionist');
    expect(c.campaign.sessionNotes).toBe('Session 4.');
    expect(c.campaign.rulings).toEqual(['A', 'B']);
    expect(c.campaign.journal).toEqual([{ id: 'j1', at: 5, title: 'Day 1', text: 'Arrived late.' }]);
  });
});

describe('levels: preview any level without applying it, then apply in one command', () => {
  it('the preview changes nothing and matches what applyLevel does', () => {
    const c = seed();
    const before = JSON.stringify(c);
    const p = previewLevel(c, 11);
    expect(JSON.stringify(c)).toBe(before);
    const applied = chain(c, ['applyLevel', { level: 11 }]);
    expect(p.maxHp.to).toBe(applied.vitals.maxHp);
    expect(p.classLabel.to).toBe(applied.identity.classLabel);
    expect(p.sneakDice.to).toBe(derive(applied).sneakAttack.dice);
    expect(p.features.added.map((f) => f.id).sort()).toEqual(applied.features.filter((f) => !c.features.some((g) => g.id === f.id)).map((f) => f.id).sort());
    expect(p.attacks.added.map((a) => a.id)).toEqual(applied.attacks.filter((a) => !c.attacks.some((b) => b.id === a.id)).map((a) => a.id));
    expect(p.inPlan).toBe(true);
    expect(p.description).toBeTruthy();
    expect(p.maxHp.from).toBe(70);
    expect(p.maxHp.to).toBeGreaterThan(70);
  });

  it('every level from 7 to 17 can be previewed; level 7 changes nothing', () => {
    const c = seed();
    for (let lv = 7; lv <= 17; lv++) {
      const p = previewLevel(c, lv);
      expect(p.error, `level ${lv}`).toBeUndefined();
      expect(p.inPlan, `level ${lv}`).toBe(true);
    }
    const same = previewLevel(c, 7);
    expect(same.features).toEqual({ added: [], removed: [] });
    expect(same.maxHp).toEqual({ from: 70, to: 70 });
    const rows = levelRoadmap(c);
    expect(rows.map((r) => r.level)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(rows.filter((r) => r.current).map((r) => r.level)).toEqual([7]);
    expect(rows[0]!.command).toEqual({ name: 'applyLevel', args: { level: 7 } });
  });

  it('a level down previews removals', () => {
    const at11 = chain(seed(), ['applyLevel', { level: 11 }]);
    const p = previewLevel(at11, 7);
    expect(p.maxHp.to).toBe(70);
    expect(p.features.removed.length + p.attacks.removed.length).toBeGreaterThan(0);
  });
});

describe('the play guide', () => {
  it('the 12 cards of the old sheet, with their categories', () => {
    const view = playbookView(seed());
    expect(view.cards).toHaveLength(12);
    expect(view.categories).toEqual([
      { id: 'all', label: 'All', count: 12 },
      { id: 'offense', label: 'Offense', count: 4 },
      { id: 'defense', label: 'Defense', count: 4 },
      { id: 'solo', label: 'Solo & Waterdeep', count: 4 },
    ]);
    expect(PLAYBOOK_CATEGORIES.map((c) => c.id)).toEqual(['offense', 'defense', 'solo']);
  });

  it('live numbers come out as the old sheet printed them for his default state', () => {
    const cards = Object.fromEntries(playbookView(seed()).cards.map((c) => [c.id, c]));
    expect(cards['cb-dive']!.badge).toBe("0 Slots · 30' Hover Hit-and-Run");
    expect(cards['cb-dive']!.steps[1]).toContain('(+8; solo {{fancy-footwork|Rakish Audacity}} 3d6 SA');
    expect(cards['cb-dive']!.steps[2]).toContain('Step 15 ft back up');
    expect(cards['cb-dive']!.payoff).toBe('<strong>24.5 avg dmg</strong> (<strong>33.5</strong> if target moves), safely airborne for 0 slots.');
    expect(cards['cb-dive']!.raw).toBe("Worn gear: 76/120 lb STR cap → 30' Hover (0 hands, 0 attunement).");
    expect(cards['cb-trap']!.badge).toBe('0 Slots · 58.0 Avg Round!');
    expect(cards['cb-trap']!.steps[1]).toContain('AC 21–26');
    expect(cards['cb-hover']!.steps[2]).toContain('(+7, 1d8+4 + 3d6 SA)');
    expect(cards['cb-cloak']!.badge).toBe('Uncounterable · AC 21/26');
    expect(cards['cb-saves']!.badge).toBe('+7/+7/+8 · 4 Safety Nets');
    expect(cards['cb-wof']!.steps[0]).toContain('+8 2d20↑');
    const values = playbookValues(seed());
    for (const card of DEFAULT_PLAYBOOK) {
      for (const text of [card.badge, card.when, ...card.steps, card.payoff, card.raw]) expect(unresolvedPlaceholders(text, values), card.id).toEqual([]);
    }
  });

  it('the expression reader: arithmetic, max/min, names with dashes, unknown names', () => {
    const v = { a: 2, 'attack.atk-bb.average': 24.5, tier: 2 };
    expect(evaluateExpression('a + 3 * 2', v)).toBe(8);
    expect(evaluateExpression('(a + 3) * 2', v)).toBe(10);
    expect(evaluateExpression('max(15, a - 15)', v)).toBe(15);
    expect(evaluateExpression('attack.atk-bb.average + tier * 4.5', v)).toBe(33.5);
    expect(evaluateExpression('nope + 1', v)).toBeNull();
    expect(renderPlaybookText('x {=nope} y {=a|signed}', v)).toBe('x ? y +2');
  });

  it('cards are records: add, edit, remove; numbers follow the character', () => {
    const c = chain(
      seed(),
      ['add:playbook', { value: { id: 'cb-door', name: 'Doorway Hold', category: 'tactics', badge: 'AC {=ac}', when: 'In a corridor.', steps: ['Stand in the door.'], payoff: 'One at a time.', raw: 'PHB p. 191.', origin: 'homebrew' } }],
      ['update:playbook', { id: 'cb-dive', patch: { name: 'Dive' } }],
      ['remove:playbook', { id: 'cb-surge' }],
      ['setAcModifier', { value: 2 }],
    );
    const view = playbookView(c);
    expect(view.cards.find((x) => x.id === 'cb-door')).toMatchObject({ badge: 'AC 23', homebrew: true, categoryLabel: 'tactics' });
    expect(view.categories.find((x) => x.id === 'tactics')).toEqual({ id: 'tactics', label: 'tactics', count: 1 });
    expect(view.cards.find((x) => x.id === 'cb-dive')!.name).toBe('Dive');
    expect(view.cards).toHaveLength(12);
  });

  it('an older save gains the cards once; deleted cards stay deleted', () => {
    const old = seed();
    delete old.playbook;
    old.settings.upgrades = old.settings.upgrades!.filter((u) => u !== 'm3-playbook');
    const up = upgradeCharacter(old).character;
    expect(up.playbook).toHaveLength(12);
    const emptied = { ...up, playbook: [] };
    expect(upgradeCharacter(emptied).character.playbook).toEqual([]);
  });
});

describe('the whole sheet: import, export, reset', () => {
  it('a bad file changes nothing and says why', () => {
    const sheet = fresh();
    const before = sheet.getState().character;
    const res = run('importCharacter', { data: '{"name": "not a character"}' }, sheet.getState());
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toMatch(/^Import failed, nothing changed: schemaVersion/);
    expect(sheet.getState().character).toBe(before);
    expect(run('importCharacter', { data: 'not json' }, sheet.getState())).toMatchObject({ ok: false, error: expect.stringMatching(/Not valid JSON/) });
  });

  it('export then import brings back the same character; undo returns to the one before', () => {
    const sheet = fresh();
    run('setAbilityScore', { ability: 'CHA', score: 18 }, sheet.getState());
    const exported = exportJson(sheet.getState().character);
    run('resetCharacter', undefined, sheet.getState());
    expect(sheet.getState().character.abilities.CHA).toBe(16);
    expect(run('importCharacter', { data: exported }, sheet.getState()).ok).toBe(true);
    expect(sheet.getState().character.abilities.CHA).toBe(18);
    // Object form works too.
    expect(run('importCharacter', { data: JSON.parse(exported) }, sheet.getState()).ok).toBe(true);
    sheet.getState().undo();
    sheet.getState().undo();
    expect(sheet.getState().character.abilities.CHA).toBe(16);
    sheet.getState().undo();
    expect(sheet.getState().character.abilities.CHA).toBe(18);
  });

  it('reset gives the defaults (his personal details unchanged)', () => {
    const c = chain(seed(), ['updateIdentity', { patch: { name: 'Someone Else' } }], ['resetCharacter']);
    const def = seed();
    expect(c.identity).toEqual(def.identity);
    expect({ ...c, log: [], updatedAt: 0 }).toEqual({ ...def, log: [], updatedAt: 0 });
  });
});

describe('the catalogue and the search index', () => {
  it('every new command is listed with a summary and a JSON Schema of its arguments', () => {
    const names = listCommands().map((c) => c.name);
    for (const name of [
      'setHouseRule', 'resetMaxHp', 'setRuling', 'resetRulings', 'setSpeed', 'setAcModifier', 'addTool', 'removeTool', 'renameTool',
      'addProficiency', 'removeProficiency', 'setProficiencyList', 'updateIdentity', 'setItemCharges', 'setRodSegment', 'setCampaignText',
      'setDmRulings', 'importCharacter', 'resetCharacter', 'add:resources', 'update:resources', 'remove:resources', 'add:playbook',
      'update:playbook', 'remove:playbook', 'add:journal', 'update:journal', 'remove:journal', 'add:places', 'update:places', 'remove:places',
    ]) {
      expect(names, name).toContain(name);
    }
    const setRuling = listCommands().find((c) => c.name === 'setRuling')!;
    expect(JSON.stringify(setRuling.args)).toContain('sneakAttackNotLimitedPerTurn');
  });

  it('search finds play guide cards, rulings, house rules, attacks and pools', () => {
    const c = seed();
    const index = buildSearchIndex(c, derive(c));
    expect(search(index, 'dive-bomb')[0]).toMatchObject({ kind: 'playbook', id: 'cb-dive' });
    expect(search(index, 'once per turn').some((r) => r.kind === 'ruling' && r.id === 'sneakAttackNotLimitedPerTurn')).toBe(true);
    expect(search(index, 'maximum hit die').some((r) => r.kind === 'house-rule')).toBe(true);
    expect(search(index, 'superiority', { kinds: ['pool'] }).length + search(index, 'lucky', { kinds: ['pool'] }).length).toBeGreaterThan(0);
  });
});

describe('through the play adapter', () => {
  it('a custom row\'s rider shows on the attack and rolls with rollRider; rulings switched in the store reach the view', async () => {
    const { createPlayAdapter } = await import('../../../src/ui/view/adapter');
    const store = fresh();
    const adapter = createPlayAdapter({ store, uiStorage: null, rng: () => 0.5, clipboard: null, now: () => 1_000 });
    try {
      adapter.actions.command('add:attacks', {
        value: {
          id: 'atk-claw', name: 'Claw', kind: 'melee', weapon: null, spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: '',
          custom: { stat: 'none', bonus: 5, damage: '1d6', riders: [{ id: 'venom', name: 'Venom', dice: '2d4+1', damageType: 'poison' }] },
        },
      });
      const row = adapter.getController().view.attacks.find((a) => a.id === 'atk-claw')!;
      expect(row.riders?.map((r) => r.id)).toEqual(['custom:venom']);
      adapter.actions.rollRider('atk-claw', 'custom:venom');
      const strip = adapter.getController().live;
      expect(store.getState().character.log.at(-1)!.text).toMatch(/Claw: Venom/);
      expect(strip.refusal).toBeNull();

      // A ruling flipped through the store is what the screen reads next.
      adapter.actions.command('toggleCondition', { id: 'incapacitated' });
      adapter.actions.command('setMovementMode', { mode: 'foot' });
      expect(adapter.getController().speed.value).toBe(0);
      adapter.actions.command('setRuling', { id: 'incapacitatedSetsSpeedZero', value: false });
      expect(adapter.getController().speed.value).toBe(30);

      // A bend reported by a command reaches live.warnings.
      adapter.actions.command('setAbilityScore', { ability: 'STR', score: 24 });
      expect(adapter.getController().live.warnings.map((w) => w.code)).toEqual(['ability-above-20']);
    } finally {
      adapter.destroy();
    }
  });
});

describe('panel views', () => {
  it('campaign: tracker badge and segments, fields with the old labels', async () => {
    const { campaignView, featureGroups, poolViews } = await import('../../../src/engine/panels');
    const c = chain(seed(), ['setRodSegment', { index: 0, state: 2 }], ['setRodSegment', { index: 1, state: 1 }]);
    const v = campaignView(c);
    expect(v.tracker!.badge).toBe('1 / 7 Secured (1 Located)');
    expect(v.tracker!.segments.slice(0, 3).map((s) => `${s.symbol} ${s.name} ${s.label}`)).toEqual(['● I Secured', '◐ II Located', '○ III Unfound']);
    expect(v.fields.map((f) => f.label)).toEqual(['Acq Inc Franchise Role', 'Waterdeep HQ & Standing', 'Waterdeep, Acq Inc & Rod of Seven Parts Ledger', 'DM Rulings & Session Notes', 'Combat Notes']);
    expect(v.fields[0]!.value).toBe('Field Operative / Decisionist');
    const groups = featureGroups(seed());
    expect(groups.map((g) => g.kind)).toEqual(['class', 'subclass', 'race', 'feat', 'background', 'gift']);
    expect(groups.reduce((n, g) => n + g.features.length, 0)).toBe(seed().features.length);
    const pools = poolViews(chain(seed(), ['setResource', { id: 'lucky', cur: 4 }]));
    expect(pools.find((p) => p.id === 'lucky')).toMatchObject({ cur: 4, max: 3, over: true });
    expect(pools.find((p) => p.id === 'raven-queen')).toMatchObject({ max: 3, maxRule: 'pb' });
  });
});
