/**
 * Stage B fixes in the panels' data (Milestone 3 proof round): the campaign as data, the rules
 * review's data changes waiting for sign-off, rulings relevance, "All back to the old sheet" with
 * the house rules, a deleted feature taking its pools, the level plan as data and the mount's saves.
 */
import { describe, expect, it } from 'vitest';
import { campaignView } from '../../../src/engine/panels';
import { listDataFixes, listRulings } from '../../../src/engine/rulingsCatalog';
import { runOn } from '../../../src/engine/registry';
import { derive } from '../../../src/engine/derive';
import { rulingsOf } from '../../../src/engine/rulings';
import { levelLadder, previewLevel } from '../../../src/engine/levels';
import { makeDefaultCharacter } from '../../../src/model';
import type { Character } from '../../../src/model';
import { parseCharacter } from '../../../src/model/schema';
import { buildDmMarkdown } from '../../../src/export/markdown';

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

describe('the campaign is data', () => {
  it('renames and resizes the tracker, keeps states by position, removes it, and the exports follow', () => {
    let c = chain(seed(), ['setRodSegment', { index: 1, state: 2 }], ['setCampaignTracker', { title: 'Shards of the Crown', segments: ['North', 'South', 'East'] }]);
    const v = campaignView(c);
    expect(v.tracker!.title).toBe('Shards of the Crown');
    expect(v.tracker!.segments.map((s) => `${s.name}:${s.state}`)).toEqual(['North:0', 'South:2', 'East:0']);
    expect(parseCharacter(JSON.parse(JSON.stringify(c))).ok).toBe(true);
    expect(buildDmMarkdown(c, derive(c, rulingsOf(c)))).toContain('**Shards of the Crown:** 1/3 secured');
    c = chain(c, ['removeCampaignTracker']);
    expect(campaignView(c).tracker).toBeNull();
    expect(buildDmMarkdown(c, derive(c, rulingsOf(c)))).not.toContain('Rod of Seven Parts:');
  });
  it('renames and hides the text fields and the franchise section', () => {
    const c = chain(seed(), ['setCampaignLabel', { field: 'franchise', label: 'The Thieves Guild' }], ['setCampaignLabel', { field: 'acqRole', label: 'Rank' }], ['setCampaignFieldShown', { field: 'acqHq', shown: false }]);
    const v = campaignView(c);
    expect(v.franchiseTitle).toBe('The Thieves Guild');
    expect(v.fields.find((f) => f.field === 'acqRole')!.label).toBe('Rank');
    expect(v.fields.find((f) => f.field === 'acqHq')!.shown).toBe(false);
    // '' puts the shipped label back
    expect(campaignView(chain(c, ['setCampaignLabel', { field: 'acqRole', label: '' }])).fields[0]!.label).toBe('Acq Inc Franchise Role');
  });
});

describe('rulings panel data', () => {
  it('lists the review items 5b, 5c, N1, N3, N4, N5, N6 as switches, all on the old sheet by default', () => {
    const reviews = new Set(listRulings(seed()).map((r) => r.review));
    for (const id of ['5b', '5c', 'N1', 'N3', 'N4', 'N5', 'N6']) expect(reviews.has(id)).toBe(true);
    expect(listRulings(seed()).every((r) => r.value === r.defaultValue)).toBe(true);
  });
  it('marks which rulings touch the character: none of the item rulings for a character without the items', () => {
    let c = seed();
    for (const i of [...c.items]) c = chain(c, ['removeItem', { id: i.id }]);
    const r = listRulings(c);
    expect(r.find((x) => x.id === 'clockworkAttackKeepsHiddenAndInspiration')!.relevant).toBe(false);
    expect(r.find((x) => x.id === 'grappledSuppressesCloak')!.relevant).toBe(false);
    expect(r.find((x) => x.id === 'healingKeepsDeathSavePips')!.relevant).toBe(true);
    expect(listRulings(seed()).find((x) => x.id === 'clockworkAttackKeepsHiddenAndInspiration')!.relevant).toBe(true);
  });
  it('offers T4, T6, T12 and N2 for sign-off, applies nothing by default, and takes each back', () => {
    const fixes = listDataFixes(seed());
    expect(fixes.map((f) => f.id)).toEqual(['T4', 'T6', 'T12', 'N2']);
    expect(fixes.every((f) => !f.applied)).toBe(true);
    const on = chain(seed(), ['setDataFix', { id: 'T6', on: true }]);
    expect(on.items.find((i) => i.id === 'component-pouch')!.weight).toBe(2);
    expect(on.items.find((i) => i.id === 'thieves-tools')!.weight).toBe(1);
    const back = chain(on, ['setDataFix', { id: 'T6', on: false }]);
    expect(back.items.find((i) => i.id === 'component-pouch')).toEqual(seed().items.find((i) => i.id === 'component-pouch'));
    const t4 = chain(seed(), ['setDataFix', { id: 'T4', on: true }]);
    expect(t4.attacks.find((a) => a.builtin === 'longbow')!.name).toBe('Longbow (silvered arrows)');
  });
  it('"All back to the old sheet" also puts the house rules back, in one step', () => {
    const off = chain(seed(), ['setHouseRule', { id: 'maxHpPerLevel', on: false }], ['setRuling', { id: 'sneakAttackNotLimitedPerTurn', value: false }], ['setBootsMode', { mode: 'raw-broom' }]);
    expect(off.vitals.maxHp).toBe(51);
    const back = chain(off, ['resetRulings']);
    expect(back.settings.rulings).toBeUndefined();
    expect(back.settings.houseRules.maxHpPerLevel).toBe(true);
    expect(back.vitals.maxHp).toBe(70);
    expect(back.movement.bootsMode).toBe('standard');
  });
});

describe('records', () => {
  it('deleting a feature takes the pools it owns with it', () => {
    const c = chain(seed(), ['remove:features', { id: 'lucky' }]);
    expect(c.resources.some((r) => r.owner.kind === 'feature' && r.owner.id === 'lucky')).toBe(false);
  });
  it('the mount rolls all six saves: stated ones, else the ability modifier', async () => {
    const { buildView } = await import('../../../src/ui/view/adapter/buildView');
    const c = seed();
    const v = buildView(c, derive(c, rulingsOf(c)), rulingsOf(c));
    expect(v.mount!.saves.map((s) => `${s.label.split(': ')[1]} ${s.bonus}${s.proficient ? '*' : ''}`)).toEqual([
      'Strength save 4',
      'Dexterity save 4*',
      'Constitution save 3',
      'Intelligence save 0',
      'Wisdom save 4*',
      'Charisma save 3*',
    ]);
  });
  it('the mount card reads its armor class from derive: Shield up and not riding gives 17 by the default ruling', async () => {
    const { buildView } = await import('../../../src/ui/view/adapter/buildView');
    const c = chain(seed(), ['toggleEffect', { key: 'shield-spell' }]);
    const v = buildView(c, derive(c, rulingsOf(c)), rulingsOf(c));
    expect(v.mount!.acNow).toBe(17);
  });
  it('a renamed built-in attack shows its new name', async () => {
    const { buildView } = await import('../../../src/ui/view/adapter/buildView');
    const c = chain(seed(), ['update:attacks', { id: 'atk-rapier', patch: { name: 'Needle' } }]);
    const v = buildView(c, derive(c, rulingsOf(c)), rulingsOf(c));
    expect(v.attacks.find((a) => a.id === 'atk-rapier')!.name).toBe('Needle');
    const plain = buildView(seed(), derive(seed(), rulingsOf(seed())), rulingsOf(seed()));
    expect(plain.attacks.find((a) => a.id === 'atk-bb')!.name).toBe('Booming Blade');
  });
});

describe('the level plan is data', () => {
  it('clears, plans a level, and applies a level outside the plan from the one hit die in use', () => {
    let c = chain(seed(), ['clearPlan']);
    expect(levelLadder(c)).toHaveLength(20);
    expect(levelLadder(c).every((r) => r.row === null)).toBe(true);
    c = chain(c, ['setPlanRow', { level: 8, classLabel: 'Test 8', hp: 80, hitDice: { d8: 8 } }]);
    expect(levelLadder(c)[7]!.row!.classLabel).toBe('Test 8');
    const p = previewLevel(c, 8);
    expect(p.inPlan).toBe(true);
    expect(p.classLabel.to).toBe('Test 8');
    expect(p.maxHp.to).toBe(80);
    expect(p.features.added).toEqual([]);
  });
});
