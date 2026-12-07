/**
 * Search finds and acts on what exists now, and the top row for a plain query is the thing he
 * means. Milestone 1 fired the wrong row for 11 of 19 queries; this table is the guard. It runs on
 * the real character through the real store and adapter, so the rows are what the screen lists.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createSheetStore, memoryStorage } from '../../src/store';
import { createPlayAdapter } from '../../src/ui/view/adapter';
import type { PlayAdapter } from '../../src/ui/view/adapter';
import { buildEntries, diceQuery, queryEntries, rankEntries } from '../../src/ui/search/entries';
import { useCampaignUi } from '../../src/ui/panels/campaignUi';
import { useLevelsUi } from '../../src/ui/panels/levelsUi';
import { RULE_KEYS, rulesTerms, setTermsCharacter } from '../../src/ui/tooltips/rules';
import { configureTerms } from '../../src/ui/tooltips/source';

const open: PlayAdapter[] = [];
afterEach(() => {
  while (open.length) open.pop()!.destroy();
});
function setup() {
  const store = createSheetStore({ storage: memoryStorage(), now: () => 1_000, rng: () => 0.5 });
  const adapter = createPlayAdapter({ store, uiStorage: memoryStorage(), rng: () => 0.5, clipboard: { writeText: async () => {} }, now: () => 1_000 });
  open.push(adapter);
  setTermsCharacter(() => store.getState().character);
  configureTerms({ base: rulesTerms, listed: RULE_KEYS });
  const entries = () => buildEntries(adapter.getController(), store.getState().character);
  return { store, adapter, entries, top: (q: string) => rankEntries([...queryEntries(adapter.getController(), q), ...entries()], q)[0]?.entry };
}

/** Query, then the id of the row Enter should act on. */
const TABLE: [string, string][] = [
  ['rapier', 'attack:atk-rapier'],
  ['+1 rapier', 'attack:atk-rapier'],
  ['booming', 'attack:atk-bb'],
  ['booming blade', 'attack:atk-bb'],
  ['green flame', 'attack:atk-gfb'],
  ['green', 'attack:atk-gfb'],
  ['mind sliver', 'attack:atk-ms'],
  ['longbow', 'attack:atk-bow'],
  ['bow', 'attack:atk-bow'],
  ['dagger', 'attack:atk-dag-melee'],
  ['thrown dagger', 'attack:atk-dag'],
  ['stealth', 'skill:Stealth'],
  ['perc', 'skill:Perception'],
  ['perception', 'skill:Perception'],
  ['athletics', 'skill:Athletics'],
  ['sleight', 'skill:Sleight of Hand'],
  ['init', 'initiative'],
  ['initiative', 'initiative'],
  ['dex save', 'save:DEX'],
  ['wis save', 'save:WIS'],
  ['con save', 'save:CON'],
  ['concentration', 'save:concentration'],
  ['thieves tools', 'tool:thieves-tools'],
  ['short rest', 'rest:short'],
  ['long rest', 'rest:long'],
  ['rest', 'rest:short'],
  ['new turn', 'turn'],
  ['undo', 'undo'],
  ['second wind', 'bonus:second-wind'],
  ['hide', 'bonus:cunning-action:Hide'],
  ['dash', 'bonus:cunning-action:Dash'],
  ['steady aim', 'bonus:steady-aim'],
  ['shield', 'react:shield:slot:sorcerer-slots-1'],
  ['absorb', 'react:absorb-elements:slot:sorcerer-slots-1'],
  ['uncanny dodge', 'react:uncanny-dodge'],
  ['potion', 'use:potion-of-healing'],
  ['healing potion', 'use:potion-of-healing'],
  ['prone', 'state:conditions:prone'],
  ['grappled', 'state:conditions:grappled'],
  ['hidden', 'state:states:hidden'],
  ['advantage', 'rollbar:adv'],
  ['disadvantage', 'rollbar:dis'],
  ['war caster', 'feature:war-caster'],
  ['fey ancestry', 'feature:fey-ancestry'],
  ['inventory', 'panel:inventory'],
  ['spells', 'panel:spells'],
  ['levels', 'panel:levels'],
  ['rulings', 'rulings'],
  ['dark', 'theme:dark'],
  ['grimoire', 'theme:grimoire'],
  ['paper', 'theme:paper'],
  ['d20', 'dice:d20'],
  ['dawn', 'recharge:dawn'],
  ['bless', 'cast:bless:slot:sorcerer-slots-1'],
  ['level 8', 'level:8'],
];

describe('search: the top row is the thing he means', () => {
  it('every query in the table', () => {
    const { top, entries } = setup();
    const ids = new Set(entries().map((e) => e.id));
    const wrong: string[] = [];
    for (const [q, want] of TABLE) {
      if (!ids.has(want)) wrong.push(`no row ${want}`);
      const got = top(q);
      if (got?.id !== want) wrong.push(`"${q}" -> ${got?.id ?? 'nothing'} (${got?.title ?? ''}), want ${want}`);
    }
    expect(wrong).toEqual([]);
  });

  it('finds the new kinds of record', () => {
    const { entries } = setup();
    const groups = new Set(entries().map((e) => e.group));
    for (const g of ['Attacks', 'Checks', 'Saves', 'Actions', 'Spells', 'Items', 'Conditions', 'Pools', 'Features', 'Playbook', 'Rulings', 'Levels', 'Sheet', 'Rules']) expect(groups.has(g as never), g).toBe(true);
  });

  it('letters scattered through a title never match', () => {
    const { entries } = setup();
    expect(rankEntries(entries(), 'rpr').length).toBe(0);
    expect(rankEntries(entries(), 'zzzz').length).toBe(0);
  });

  it('acts: Enter on a row runs the action on the store', () => {
    const { top, adapter, store } = setup();
    top('prone')!.run!();
    expect(adapter.getController().live.conditions).toContain('prone');
    top('dark')!.run!();
    expect(adapter.getController().live.theme).toBe('dark');
    top('grimoire')!.run!();
    expect(adapter.getController().live.theme).toBe('grimoire');
    const lucky = store.getState().character.resources.find((r) => r.id === 'lucky')!.cur;
    rankEntries(buildEntries(adapter.getController(), store.getState().character), 'lucky').find((r) => r.entry.id === 'pool:lucky')!.entry.run!();
    expect(store.getState().character.resources.find((r) => r.id === 'lucky')!.cur).toBe(lucky - 1);
    top('level 9')!.run!();
    expect(useLevelsUi.getState().focus).toBe(9);
    expect(adapter.getController().live.panel).toBe('levels');
    rankEntries(buildEntries(adapter.getController(), store.getState().character), 'steady aim lasts')[0]!.entry.run!();
    expect(useCampaignUi.getState().focus).toBe('steadyAimLastsUntilNewTurn');
    expect(adapter.getController().live.panel).toBe('campaign');
  });

  it('a dice formula rolls from the dice pad', () => {
    const { top, adapter } = setup();
    expect(top('2d6')?.title).toBe('Roll 2d6');
    top('2d6')!.run!();
    expect(adapter.getController().live.lastRoll?.kind).not.toBe('d20');
  });

  it('reads dice formulas', () => {
    expect(diceQuery('d20')).toEqual({ count: 1, sides: 20, mod: 0 });
    expect(diceQuery('2d6+3')).toEqual({ count: 2, sides: 6, mod: 3 });
    expect(diceQuery('3d8 - 1')).toEqual({ count: 3, sides: 8, mod: -1 });
    expect(diceQuery('d7')).toBeNull();
    expect(diceQuery('rapier')).toBeNull();
  });
});
