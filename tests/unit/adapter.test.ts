/**
 * The play screen's adapter on the real store and engine, driven without a browser: the view it
 * builds from the Character, every action as a registered command or an engine roll, undo and
 * redo, saving and reloading, the play events and the play state.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { COMMAND_NAMES, listCommands } from '../../src/engine/registry';
import { valueForFace } from '../../src/engine/dice';
import { makeDefaultCharacter } from '../../src/model/seed';
import { parseCharacter } from '../../src/model/schema';
import type { Character } from '../../src/model/types';
import { createSheetStore, memoryStorage, STORAGE_KEY } from '../../src/store';
import { createPlayAdapter } from '../../src/ui/view/adapter';
import type { PlayAdapter } from '../../src/ui/view/adapter';
import { getPlayState, onPlayEvent } from '../../src/ui/view/feedback';
import type { PlayEvent } from '../../src/ui/view/feedback';

/** A die source that hands out the given faces (each value for a d20 unless sides are given). */
function dice(...faces: (number | [number, number])[]) {
  const queue = [...faces];
  return () => {
    const next = queue.shift();
    if (next === undefined) return 0.5;
    return Array.isArray(next) ? valueForFace(next[0], next[1]) : valueForFace(next, 20);
  };
}

const open: PlayAdapter[] = [];
function setup(opts: { storage?: ReturnType<typeof memoryStorage>; ui?: ReturnType<typeof memoryStorage>; rng?: () => number; character?: Character } = {}) {
  const storage = opts.storage ?? memoryStorage(opts.character ? { [STORAGE_KEY]: JSON.stringify(opts.character) } : {});
  const store = createSheetStore({ storage, now: () => 1_000, rng: opts.rng ?? (() => 0.5) });
  const writes: string[] = [];
  const adapter = createPlayAdapter({
    store,
    uiStorage: opts.ui ?? memoryStorage(),
    rng: opts.rng ?? (() => 0.5),
    clipboard: { writeText: async (t) => void writes.push(t) },
    now: () => 1_000,
  });
  open.push(adapter);
  return { adapter, store, storage, writes, c: () => adapter.getController(), act: adapter.actions };
}
afterEach(() => {
  while (open.length) open.pop()!.destroy();
});

describe('the view comes from the Character in the store', () => {
  it('has every attack Charlie asked for, with the weapon modes named', () => {
    const { c } = setup();
    const atk = c().view.attacks;
    const names = atk.map((a) => `${a.name}${a.modeLabel ? ` [${a.modeLabel}]` : ''}`);
    expect(names).toEqual([
      '+1 Rapier',
      'Booming Blade',
      'Green-Flame Blade',
      'Opportunity attack: Booming Blade',
      'Mind Sliver',
      'Longbow',
      'Silvered Dagger [Melee]',
      'Silvered Dagger [Thrown]',
    ]);
    const rapier = atk[0]!;
    expect(rapier.toHit?.bonus).toBe(8);
    expect(rapier.school).toBeUndefined();
    expect(rapier.damage.terms.map((t) => `${t.count}d${t.sides} ${t.type}`)).toEqual(['1d8 piercing']);
    expect(rapier.damage.flat).toBe(5);
    expect(atk.find((a) => a.name === 'Mind Sliver')!.save).toEqual({ ability: 'INT', dc: 14, effect: expect.any(String) });
    const melee = atk.find((a) => a.modeLabel === 'Melee')!;
    const thrown = atk.find((a) => a.modeLabel === 'Thrown')!;
    expect([melee.delivery, thrown.delivery]).toEqual(['melee', 'thrown']);
    expect([melee.range, thrown.range]).toEqual(['Melee, 5 ft', 'Thrown, 20 / 60 ft']);
    expect(melee.ready).toBe(false);
  });

  it('reads the numbers from derive, not from hand-written data', () => {
    const { c, act } = setup();
    expect(c().view.vitals.ac).toBe(21);
    expect(c().ac).toBe(21);
    act.setCover(2);
    expect(c().ac).toBe(23);
    expect(c().view.vitals.ac).toBe(21);
    expect(c().view.vitals.passives[0]).toEqual({ label: 'Perception', value: 24 });
    expect(c().view.skills.find((s) => s.name === 'Stealth')!.roll.bonus).toBe(11);
    expect(c().view.saves.find((s) => s.key === 'CHA')!.roll.bonus).toBe(8);
    expect(c().view.vitals.initiative.bonus).toBe(8);
    expect(c().load.carried).toBe(76);
  });

  it('gives every entity a stable tooltip key', () => {
    const { c } = setup();
    const v = c().view;
    for (const a of v.attacks) expect(a.term, a.id).toBeTruthy();
    for (const s of v.skills) expect(s.term, s.name).toMatch(/^card:skill-/);
    for (const s of v.saves) expect(s.term).toMatch(/^card:save-/);
    for (const t of v.tools) expect(t.term).toMatch(/^card:tool-/);
    for (const f of v.features) expect(f.term, f.name).toBeTruthy();
    for (const i of v.inventory.items) expect(i.term, i.id).toBeTruthy();
    for (const s of [...v.states.conditions, ...v.states.self, ...v.states.target]) expect(s.term).toBe(`state:${s.id}`);
    for (const p of v.pools) expect(p.term, p.id).toBeTruthy();
    expect(Object.values(v.terms!).every(Boolean)).toBe(true);
    expect(v.terms!.ac).toBe('card:ac');
  });

  it('lists spells with every source they can come from', () => {
    const { c } = setup();
    const shield = c().view.spells!.find((s) => s.id === 'shield')!;
    expect(shield.school).toBe('abjuration');
    expect(shield.sources.map((s) => s.kind)).toEqual(['slot', 'ring', 'scroll']);
    expect(shield.sources.find((s) => s.kind === 'ring')!.count).toBe(3);
    expect(shield.sources.find((s) => s.kind === 'scroll')!.caveat).toMatch(/1 action/);
    expect(c().view.ring!.capacity).toBe(5);
    expect(c().live.ringSpells.map((s) => s.name)).toEqual(['Shield', 'Shield', 'Shield', 'Absorb Elements', 'Bless']);
  });

  it('describes the Pegasus from the mount record', () => {
    const { c } = setup();
    const m = c().view.mount!;
    expect([m.name, m.hpMax, m.ac, m.acWithShield]).toEqual(['Pegasus Steed', 59, 12, 17]);
    expect(m.attack.toHit.bonus).toBe(6);
    // all six: the stated saves, the rest from the MM p. 250 scores
    expect(m.saves.map((s) => s.ability)).toEqual(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
  });

  it('renders any character: other level, no features, no mount items, a custom attack', () => {
    const other = makeDefaultCharacter();
    other.identity.name = 'Tester';
    other.features = [];
    other.items = other.items.filter((i) => i.kind !== 'tattoo' && i.kind !== 'ring');
    other.attacks.push({ id: 'atk-club', name: 'Club', kind: 'melee', weapon: null, spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: '', custom: { stat: 'STR', bonus: 0, damage: '1d4' } });
    const { c } = setup({ character: other });
    expect(c().view.identity.name).toBe('Tester');
    expect(c().view.bonusActions).toEqual([]);
    expect(c().view.ring).toBeNull();
    expect(c().view.attacks.at(-1)!.name).toBe('Club');
  });
});

describe('actions are commands and engine rolls', () => {
  it('rolls an attack and its damage; the DM line comes from the engine receipts', () => {
    const { c, act, writes } = setup({ rng: dice(15, 3, [4, 8], [6, 8], [2, 6], [3, 6], [5, 6]) });
    const rapier = c().view.attacks[0]!;
    act.roll(rapier.toHit!);
    const r = c().live.lastRoll!;
    expect(r.kind).toBe('d20');
    expect(c().live.dmLines[0]).toMatch(/^\[ROLL\] \+1 Rapier/);
    expect(c().live.economy.action).toBe(true);
    act.rollDamage(rapier.id);
    const dmg = c().live.lastRoll!;
    expect(dmg.kind).toBe('damage');
    expect(c().live.dmLines[0]).toMatch(/to hit .* -> \d+ dmg/);
    expect(c().dmText).toBe(c().live.dmLines.join('\n'));
    // the store logged both, through commitRoll
    expect(c().live.log[0]!.text).toMatch(/dmg/);
    return Promise.resolve().then(() => expect(writes.length).toBeGreaterThan(0));
  });

  it('takes damage, undoes it with the outcome strip, redoes it, and a reload finds the same state', () => {
    const storage = memoryStorage();
    const ui = memoryStorage();
    const first = setup({ storage, ui, rng: dice(12) });
    first.act.roll(first.c().view.skills[0]!.roll);
    const rolled = first.c().live.lastRoll;
    first.act.damage(9);
    expect(first.c().live.hp).toBe(61);
    expect(first.c().live.dmLines[0]).toMatch(/^\[ACTION\] Took 9 dmg/);
    first.act.undo();
    expect(first.c().live.hp).toBe(70);
    expect(first.c().live.lastRoll).toEqual(rolled);
    first.act.redo();
    expect(first.c().live.hp).toBe(61);
    expect(first.c().live.redoDepth).toBe(0);
    first.act.setTheme('grimoire');
    return Promise.resolve().then(() => {
      const again = setup({ storage, ui });
      expect(again.c().live.hp).toBe(61);
      expect(again.c().live.theme).toBe('grimoire');
      expect(again.c().live.lastRoll?.title).toBe(first.c().live.lastRoll?.title);
      expect(again.c().live.dmLines).toEqual(first.c().live.dmLines);
    });
  });

  it('drives the roll mode bar: each option says if it can be used now', () => {
    const { c, act } = setup({ rng: dice(20) });
    const bar = () => c().live.rollBar;
    expect(bar().value).toBe('normal');
    expect(bar().options.map((o) => [o.id, o.available])).toEqual([
      ['dis', true],
      ['normal', true],
      ['adv', true],
      ['clockwork', true],
      ['inspiration', false],
    ]);
    expect(bar().options.find((o) => o.id === 'inspiration')!.reason).toBe('No Inspiration');
    act.setRollBar('adv');
    expect(c().outlook(c().view.attacks[0]!.toHit!).pool).toBe(3); // Elven Accuracy
    act.setRollBar('clockwork');
    expect(bar().value).toBe('clockwork');
    expect(c().outlook(c().view.attacks[0]!.toHit!).flat10).toBe(true);
    act.roll(c().view.attacks[0]!.toHit!);
    expect((c().live.lastRoll as { kept: number }).kept).toBe(10);
    expect(c().live.pools['clockwork-amulet']).toBe(0);
    expect(bar().options.find((o) => o.id === 'clockwork')!.reason).toMatch(/dawn/);
    // choosing it without a charge still sets it, with a rule warning
    act.setRollBar('clockwork');
    expect(c().live.warnings.map((w) => w.code)).toEqual(['clockwork-no-charge']);
    act.rechargeAt('dawn');
    expect(c().live.pools['clockwork-amulet']).toBe(1);
    act.setRollBar('inspiration');
    expect(c().live.inspiration).toBe(true);
    expect(c().live.warnings.map((w) => w.code)).toEqual(['inspiration-granted-by-hand']);
  });

  it('has a three-way Sneak Attack control; "apply" bends the rules with a warning', () => {
    const { c, act, store } = setup({ rng: dice(15) });
    const bow = c().view.attacks.find((a) => a.name === 'Longbow')!;
    expect(c().sneak(bow)!.applies).toBe(false);
    act.setSneakMode('hold');
    expect(c().live.sneakMode).toBe('hold');
    expect(c().sneak(c().view.attacks[0]!)!.applies).toBe(false);
    act.setSneakMode('apply');
    expect(c().sneak(bow)!.applies).toBe(true);
    act.rollDamage(bow.id);
    const dmg = c().live.lastRoll as { groups: { kind: string }[] };
    expect(dmg.groups.some((g) => g.kind === 'sneak')).toBe(true);
    expect(c().live.warnings.map((w) => w.code)).toEqual(['sneak-attack-not-eligible']);
    expect(c().live.sneakMode).toBe('auto'); // used up by that roll
    expect(store.getState().character.combat.sneakAttackForce).toBeUndefined();
  });

  it('rolls the quick dice pad into the outcome and the DM line', () => {
    const { c, act } = setup({ rng: dice([2, 6], [5, 6], [6, 6]) });
    expect(c().view.dicePad).toEqual([4, 6, 8, 10, 12, 20, 100]);
    act.rollDice(6, 3);
    expect(c().live.lastRoll).toMatchObject({ kind: 'damage', total: 13, title: 'Quick 3d6' });
    expect(c().live.dmLines[0]).toMatch(/^\[ROLL\] Quick 3d6: 13 \(3d6\[2\+5\+6\]/);
  });

  it('spends Lucky and Favored by the Gods on the last roll', () => {
    const { c, act } = setup({ rng: dice(2, 18, [3, 4], [4, 4]) });
    act.roll(c().view.attacks[0]!.toHit!);
    act.boostRoll('lucky');
    expect(c().live.pools.lucky).toBe(2);
    expect((c().live.lastRoll as { kept: number }).kept).toBe(18);
    act.boostRoll('favored');
    expect(c().live.pools['favored-by-the-gods']).toBe(0);
  });

  it('handles 0 hit points: death saves with their bonuses, a natural 1 counts twice', () => {
    const { c, act } = setup({ rng: dice(8, 1) });
    act.damage(70);
    expect(c().live.atZero).toBe(true);
    expect(getPlayState().atZero).toBe(true);
    expect(c().view.deathSave!.bonus).toBe(2); // Stone of Good Luck + Blessing of Protection
    act.rollDeathSave(); // 8 + 2 = 10: a success only because of the bonuses
    expect(c().live.deathSaves).toEqual({ successes: 1, failures: 0 });
    act.rollDeathSave(); // a natural 1: two failures
    expect(c().live.deathSaves).toEqual({ successes: 1, failures: 2 });
  });

  it('Lucky can be spent on a death save', () => {
    const { c, act } = setup({ rng: dice(3, 19) });
    act.damage(70);
    act.rollDeathSave(); // 3 + 2: a failure
    expect(c().live.deathSaves.failures).toBe(1);
    act.boostRoll('lucky');
    expect(c().live.pools.lucky).toBe(2);
    expect((c().live.lastRoll as { total: number }).total).toBe(21);
  });

  it('death save outcomes come from the engine', () => {
    const { c, act } = setup({ rng: dice(20) });
    act.damage(70);
    act.rollDeathSave();
    expect(c().live.hp).toBe(1);
    expect(c().live.deathSaves).toEqual({ successes: 0, failures: 0 });
    act.setDeathSaves(2, 1);
    expect(c().live.deathSaves).toEqual({ successes: 2, failures: 1 });
  });

  it("isolates the mount's rolls from his roll mode", () => {
    const { c, act } = setup({ rng: dice(11, [3, 6], [4, 6]) });
    act.setRollBar('adv');
    act.rollMount('attack');
    const r = c().live.lastRoll as { outlook: { pool: number; mode: string } };
    expect(r.outlook).toMatchObject({ pool: 1, mode: 'normal' });
    expect(c().live.dmLines[0]).toMatch(/Hooves/);
    act.setMountHp(40);
    expect(c().live.mountHp).toBe(40);
  });

  it('rests: hit dice one at a time, short and long rest, dawn and sunset', () => {
    const { c, act } = setup({ rng: dice([6, 8]) });
    act.damage(30);
    act.rollHitDie('d8');
    expect(c().live.hp).toBe(48); // 6 + CON 2
    expect(c().live.hitDice.d8).toBe(4);
    expect(c().live.lastRoll?.kind).toBe('healing');
    act.rest('long');
    expect(c().live.hp).toBe(70);
    act.useBonusAction('second-wind');
    act.rest('short');
    expect(c().live.pools['second-wind']).toBe(1);
    act.command('spendResource', { id: 'masque-charm' });
    act.rechargeAt('dusk');
    expect(c().live.pools['masque-charm']).toBe(1);
  });

  it('casts spells from the source chosen, and loads the Ring', () => {
    const { c, act } = setup();
    act.castSpell('shield', 'ring:ring-of-spell-storing');
    expect(c().live.shieldUp).toBe(true);
    expect(c().live.pools['ring-of-spell-storing']).toBe(4);
    act.castSpell('bless', 'scroll:spell-scroll-bless');
    expect(c().live.items.find((i) => i.id === 'spell-scroll-bless')!.qty).toBe(1);
    expect(c().live.concentration).toBe('bless');
    act.storeSpellInRing('shield', 1, true);
    expect(c().live.pools['ring-of-spell-storing']).toBe(5);
    expect(c().live.pools['sorcerer-slots-1']).toBe(1);
    act.scribeScroll('Shield');
    expect(c().live.items.find((i) => i.id === 'spell-scroll-shield')!.qty).toBe(7);
  });

  it('toggles conditions through the engine and lists the active ones', () => {
    const { c, act } = setup();
    act.toggleState('conditions', 'grappled');
    act.toggleState('states', 'hidden');
    expect(c().live.active.map((a) => `${a.group}:${a.id}`)).toEqual(['conditions:grappled', 'states:hidden']);
    expect(c().live.cloakOn).toBe(false);
    expect(c().cloakSuppressedBy).toBe('Grappled');
    expect(c().speed.zero).toBe(true);
  });

  it('previews a change by running the command on a copy', () => {
    const { c, act } = setup();
    act.setPreview({ kind: 'state', group: 'conditions', id: 'poisoned' });
    expect(c().preview.outlook(c().view.attacks[0]!.toHit!)?.mode).toBe('dis');
    act.setPreview({ kind: 'hp', value: 60 });
    expect(c().preview.hp).toMatchObject({ hp: 60, delta: -10 });
    expect(c().live.hp).toBe(70);
    act.setPreview(null);
  });

  it('moves items with the view locations', () => {
    const { c, act } = setup();
    act.moveItem('silvered-dagger', { at: 'carried' });
    expect(c().live.items.find((i) => i.id === 'silvered-dagger')!.where).toEqual({ at: 'carried' });
    expect(c().load.carried).toBe(78);
    act.moveItem('silvered-dagger', { at: 'container', id: 'bag-of-holding' });
    expect(c().load.carried).toBe(76);
  });

  it('reports a refusal instead of throwing', () => {
    const { c, act } = setup();
    act.useBonusAction('second-wind');
    act.useBonusAction('second-wind');
    expect(c().live.refusal).toMatch(/Second Wind/);
    act.dismissWarnings();
    expect(c().live.refusal).toBeNull();
  });
});

describe('the command surface is public', () => {
  it('every command the adapter dispatches is registered with a summary and an argument schema', () => {
    const used = ['commitRoll', 'recordRoll', 'applyDamage', 'heal', 'setTempHp', 'toggleCondition', 'toggleSelfState', 'toggleTargetState', 'setResource', 'reloadRing', 'setField', 'spendHitDie', 'toggleEconomy', 'newTurn', 'shortRest', 'longRest', 'toggleEffect', 'secondWind', 'ravenQueenStep', 'useFeature', 'castSpell', 'uncannyDodge', 'keepConcentration', 'dropConcentration', 'setMovementMode', 'setConcentration', 'setInspiration', 'setCover', 'setExhaustion', 'moveItem', 'useItem', 'setRollBar', 'setSneakAttackMode', 'setDeathSaves', 'setMountHp', 'rechargeAt', 'storeSpellInRing', 'scribeScroll'];
    const listing = listCommands();
    for (const name of used) {
      expect(COMMAND_NAMES, name).toContain(name);
      const entry = listing.find((l) => l.name === name)!;
      expect(entry.summary.length, name).toBeGreaterThan(10);
      expect(entry.args, name).not.toBeNull();
    }
  });

  it('a log line names a registered command for every action taken', () => {
    const { store, act, c } = setup({ rng: dice(10, [3, 8], [3, 6], [3, 6], [3, 6]) });
    act.roll(c().view.attacks[0]!.toHit!);
    act.rollDamage('atk-rapier');
    act.damage(5);
    act.toggleState('conditions', 'prone');
    act.rollDice(20);
    for (const line of store.getState().character.log) expect(COMMAND_NAMES).toContain(line.command);
  });
});

describe('play events and play state', () => {
  it('publishes semantic events with 5e tags for rolls and changes', () => {
    const events: PlayEvent[] = [];
    const off = onPlayEvent((e) => events.push(e));
    const { c, act } = setup({ rng: dice(20, [5, 8], [5, 8], [4, 8], [4, 8], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6]) });
    act.roll(c().view.attacks[1]!.toHit!); // Booming Blade, natural 20
    act.rollDamage('atk-bb');
    act.damage(10);
    act.toggleState('conditions', 'prone');
    off();
    const kinds = events.map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(['roll', 'critical-hit', 'attack-hit', 'damage-dealt', 'damage-taken', 'condition-gained']));
    const hit = events.find((e) => e.kind === 'attack-hit')!;
    expect(hit.tags.damageTypes).toEqual(expect.arrayContaining(['piercing', 'thunder']));
    expect(hit.tags.school).toBe('evocation');
    expect(events.find((e) => e.kind === 'condition-gained')!.tags.condition).toBe('prone');
  });

  it('publishes the play state', () => {
    const { act } = setup();
    act.toggleState('states', 'hidden');
    expect(getPlayState().hidden).toBe(true);
    act.damage(55);
    expect(getPlayState().lowHp).toBe(true);
  });
});

describe('saved characters gain the new default attacks once', () => {
  it('adds the plain Rapier and melee dagger rows to an older save, and does not bring back a deleted one', () => {
    const old = makeDefaultCharacter();
    old.attacks = old.attacks.filter((a) => a.id !== 'atk-rapier' && a.id !== 'atk-dag-melee');
    delete old.settings.upgrades;
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(old) });
    const first = setup({ storage });
    expect(first.c().view.attacks.map((a) => a.id)).toContain('atk-rapier');
    expect(first.c().view.attacks.map((a) => a.id)).toContain('atk-dag-melee');
    first.act.command('remove:attacks', { id: 'atk-rapier' });
    const again = setup({ storage });
    expect(again.c().view.attacks.map((a) => a.id)).not.toContain('atk-rapier');
    expect(parseCharacter(again.store.getState().character).ok).toBe(true);
  });
});

describe('nothing blocks (integration, stage B)', () => {
  it('rolls a verbal save cantrip inside Silence and warns instead of refusing', () => {
    const { act, c } = setup();
    act.command('toggleSelfState', { id: 'silence' });
    act.rollDamage('atk-ms');
    const live = c().live;
    expect(live.refusal).toBeNull();
    expect(live.warnings.map((w) => w.code)).toContain('verbal-in-silence');
    expect(c().live.lastRoll).toBeTruthy();
  });
});
