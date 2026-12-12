/**
 * evaluateRoll and the Sneak Attack verdict, rule by rule: the reasons and their order, the dice
 * pool, the mechanics CLAUDE.md lists as "must not regress", and every rulings switch this
 * module reads (each switch off changes exactly what its comment says).
 */
import { describe, expect, it } from 'vitest';
import { evaluateRoll, saveAutoFail, sneakAttackVerdict } from '../../src/character/engine/rollmods';
import { ruleWarnings } from '../../src/character/engine/warnings';
import { LEGACY_RULINGS, RULINGS, withRulings } from '../../src/character/engine/rulings';
import type { RollContext } from '../../src/character/engine/types';
import { LEVEL_11_ATTACK } from '../../src/character/model/catalog/roadmap';
import { SKILLS } from '../../src/character/model/catalog/rules';
import { clone, makeDefaultCharacter } from '../../src/character/model/seed';
import { FIGHTING_STYLE_DEFENSE } from '../../src/character/model/templates';
import type { AbilityKey, Character, ConditionId, SelfStateId, TargetStateId } from '../../src/character/model/types';

type Setup = {
  conditions?: ConditionId[];
  states?: SelfStateId[];
  targets?: TargetStateId[];
  mode?: Character['combat']['rollMode'];
  exhaustion?: number;
  inspiration?: boolean;
  concentration?: string;
};

function chadwick(setup: Setup = {}, edit?: (c: Character) => void): Character {
  const c = makeDefaultCharacter();
  c.combat.conditions = setup.conditions ?? [];
  c.combat.selfStates = setup.states ?? [];
  c.combat.targetStates = setup.targets ?? [];
  c.combat.rollMode = setup.mode ?? 'normal';
  c.vitals.exhaustion = setup.exhaustion ?? 0;
  c.vitals.inspiration = setup.inspiration ?? false;
  c.combat.concentration = setup.concentration ?? null;
  edit?.(c);
  return c;
}

const attack = (id: string): RollContext => ({ kind: 'attack', attackId: id });
const BB = attack('atk-bb');
const OA = attack('atk-oa');
const BOW = attack('atk-bow');
const DAGGER = attack('atk-dag');
const SPELL: RollContext = { kind: 'spell-attack' };
const save = (ability: AbilityKey): RollContext => ({ kind: 'save', ability });
const ABILITY_KEYS: AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

describe('rulings', () => {
  it('the app runs with the old sheet rulings, and every switch of those is on', () => {
    expect(RULINGS).toEqual(LEGACY_RULINGS);
    expect(Object.values(LEGACY_RULINGS).every((v) => v === true)).toBe(true);
    expect(Object.keys(LEGACY_RULINGS)).toHaveLength(38);
  });

  it('withRulings changes only what it is given', () => {
    const r = withRulings({ grappledSuppressesCloak: false });
    expect(r.grappledSuppressesCloak).toBe(false);
    expect({ ...r, grappledSuppressesCloak: true }).toEqual(LEGACY_RULINGS);
    expect(LEGACY_RULINGS.grappledSuppressesCloak).toBe(true);
  });
});

describe('evaluateRoll: the basics', () => {
  it('a plain attack is one die, no reasons', () => {
    expect(evaluateRoll(chadwick(), BB)).toEqual({ mode: 'normal', canceled: false, dice: 1, advantageReasons: [], disadvantageReasons: [] });
  });

  it('a manual roll mode is one more reason, not an override', () => {
    expect(evaluateRoll(chadwick({ mode: 'adv' }), BB).advantageReasons).toEqual(['3d20 Mode']);
    expect(evaluateRoll(chadwick({ mode: 'adv2' }), BB).advantageReasons).toEqual(['2d20 Mode']);
    expect(evaluateRoll(chadwick({ mode: 'disadv' }), BB).disadvantageReasons).toEqual(['Manual Dis']);
    const both = evaluateRoll(chadwick({ mode: 'adv', conditions: ['poisoned'] }), BB);
    expect(both).toMatchObject({ mode: 'normal', canceled: true, dice: 1, advantageReasons: ['3d20 Mode'], disadvantageReasons: ['Poisoned'] });
  });

  it('any advantage and any disadvantage cancel to one die, however many there are', () => {
    const v = evaluateRoll(chadwick({ states: ['hidden', 'steady-aim'], conditions: ['prone'], targets: ['target-adv'] }), BB);
    expect(v).toMatchObject({ mode: 'normal', canceled: true, dice: 1 });
    expect(v.advantageReasons).toEqual(['Hidden', 'Steady Aim', 'Target Adv']);
    expect(v.disadvantageReasons).toEqual(['Prone']);
  });

  it('does not change the character', () => {
    const c = chadwick({ states: ['hidden'], inspiration: true });
    const before = JSON.stringify(c);
    evaluateRoll(c, BB);
    sneakAttackVerdict(c, 'atk-bb');
    expect(JSON.stringify(c)).toBe(before);
  });
});

describe('evaluateRoll: attacks', () => {
  it('lists advantage reasons in the old order', () => {
    const c = chadwick({ mode: 'adv', inspiration: true, states: ['steady-aim', 'hidden', 'heavy-fog'], conditions: ['invisible'], targets: ['target-prone-near', 'target-adv'] });
    expect(evaluateRoll(c, BB).advantageReasons).toEqual(['3d20 Mode', 'Inspiration', 'Hidden', 'Steady Aim', 'Invisible', 'Target Adv', "Target Prone ≤5'", "10' Blindsight"]);
  });

  it('lists disadvantage reasons in the old order', () => {
    const c = chadwick({
      mode: 'disadv',
      exhaustion: 3,
      states: ['underwater', 'squeezing', 'heavy-obsc-far'],
      conditions: ['blinded', 'restrained', 'poisoned', 'frightened', 'prone'],
      targets: ['long-range', 'target-prone-far', 'target-prone-near'],
    });
    expect(evaluateRoll(c, BOW).disadvantageReasons).toEqual([
      'Manual Dis', 'Target Prone', "Target Prone >5'", 'Long Range', "Heavy Obsc >10'", 'Squeezing', 'Prone', 'Frightened', 'Poisoned', 'Restrained', 'Blinded', 'Underwater', 'Exh 3',
    ]);
  });

  it('range states only touch the attacks they are about', () => {
    const c = chadwick({ targets: ['target-prone-near', 'target-prone-far', 'long-range'] });
    expect(evaluateRoll(c, BB)).toMatchObject({ mode: 'advantage', advantageReasons: ["Target Prone ≤5'"], disadvantageReasons: [] });
    expect(evaluateRoll(c, BOW)).toMatchObject({ mode: 'disadvantage', disadvantageReasons: ['Target Prone', "Target Prone >5'", 'Long Range'] });
    // The plain spell attack counts as melee, as in the old sheet.
    expect(evaluateRoll(c, SPELL)).toMatchObject({ mode: 'advantage', advantageReasons: ["Target Prone ≤5'"] });
  });

  it('Greater Invisibility counts as Invisible, once', () => {
    expect(evaluateRoll(chadwick({ concentration: 'greater-invis' }), BB).advantageReasons).toEqual(['Invisible']);
    expect(evaluateRoll(chadwick({ concentration: 'greater-invis', conditions: ['invisible'] }), BB).advantageReasons).toEqual(['Invisible']);
    expect(evaluateRoll(chadwick({ concentration: 'bless' }), BB).advantageReasons).toEqual([]);
  });

  it('heavy fog within 10 ft: Blind Fighting gives melee advantage, otherwise unseen and blind cancel', () => {
    const fog = chadwick({ states: ['heavy-fog'] });
    expect(evaluateRoll(fog, BB)).toMatchObject({ mode: 'advantage', advantageReasons: ["10' Blindsight"] });
    expect(evaluateRoll(fog, BOW)).toMatchObject({ mode: 'normal', canceled: true, advantageReasons: ['Unseen'], disadvantageReasons: ['Heavy Fog'] });
    const defense = chadwick({ states: ['heavy-fog'] }, (c) => Object.assign(c.features.find((f) => f.id === 'fighting-style')!, clone(FIGHTING_STYLE_DEFENSE)));
    expect(evaluateRoll(defense, BB)).toMatchObject({ mode: 'normal', canceled: true, advantageReasons: ['Unseen'], disadvantageReasons: ['Heavy Fog'] });
    expect(evaluateRoll(chadwick({ states: ['heavy-obsc-far'] }), BB)).toMatchObject({ canceled: true, advantageReasons: ['Unseen'], disadvantageReasons: ["Heavy Obsc >10'"] });
  });

  it('Blinded: no penalty on melee with Blind Fighting, disadvantage at range and without the style', () => {
    const blind = chadwick({ conditions: ['blinded'] });
    expect(evaluateRoll(blind, BB).mode).toBe('normal');
    expect(evaluateRoll(blind, BOW).disadvantageReasons).toEqual(['Blinded']);
    const defense = chadwick({ conditions: ['blinded'] }, (c) => Object.assign(c.features.find((f) => f.id === 'fighting-style')!, clone(FIGHTING_STYLE_DEFENSE)));
    expect(evaluateRoll(defense, BB).disadvantageReasons).toEqual(['Blinded']);
  });

  it('underwater: every attack but the dagger; the oil removes it', () => {
    const wet = chadwick({ states: ['underwater'] });
    for (const ctx of [BB, attack('atk-gfb'), OA, BOW, SPELL]) expect(evaluateRoll(wet, ctx).disadvantageReasons).toEqual(['Underwater']);
    expect(evaluateRoll(wet, DAGGER).mode).toBe('normal');
    const oiled = chadwick({ states: ['underwater', 'oil-fom'] });
    for (const ctx of [BB, BOW, SPELL]) expect(evaluateRoll(oiled, ctx).mode).toBe('normal');
  });

  it('the dagger exemption belongs to the "dagger" behaviour, not to the row id', () => {
    const c = chadwick({ states: ['underwater'] }, (ch) => {
      ch.attacks.find((a) => a.id === 'atk-dag')!.id = 'my-knife';
      ch.attacks.find((a) => a.id === 'atk-bow')!.id = 'atk-dag';
    });
    expect(evaluateRoll(c, attack('my-knife')).mode).toBe('normal');
    expect(evaluateRoll(c, attack('atk-dag')).disadvantageReasons).toEqual(['Underwater']);
  });

  it('Restrained: disadvantage unless the oil is on', () => {
    expect(evaluateRoll(chadwick({ conditions: ['restrained'] }), BB).disadvantageReasons).toEqual(['Restrained']);
    expect(evaluateRoll(chadwick({ conditions: ['restrained'], states: ['oil-fom'] }), BB).mode).toBe('normal');
  });

  it('exhaustion 3 and up gives disadvantage on attacks, with the level in the reason', () => {
    expect(evaluateRoll(chadwick({ exhaustion: 2 }), BB).mode).toBe('normal');
    expect(evaluateRoll(chadwick({ exhaustion: 3 }), BB).disadvantageReasons).toEqual(['Exh 3']);
    expect(evaluateRoll(chadwick({ exhaustion: 5 }), BB).disadvantageReasons).toEqual(['Exh 5']);
  });

  it('an unknown attack id is read like the plain spell attack, without Elven Accuracy', () => {
    expect(evaluateRoll(chadwick({ mode: 'adv' }), attack('nope'))).toMatchObject({ mode: 'advantage', dice: 2 });
  });
});

describe('evaluateRoll: the dice pool (must not regress)', () => {
  it('three dice only for advantage on an attack that Elven Accuracy covers', () => {
    const adv = chadwick({ mode: 'adv' });
    for (const id of ['atk-bb', 'atk-gfb', 'atk-oa', 'atk-bow', 'atk-dag']) expect(evaluateRoll(adv, attack(id)).dice).toBe(3);
    expect(evaluateRoll(adv, SPELL).dice).toBe(3);
    const hidden = chadwick({ states: ['hidden'] });
    expect(evaluateRoll(hidden, BB).dice).toBe(3);
  });

  it('Elven Accuracy comes from the feat and the ability of the row, not from its switch', () => {
    // A DEX row without the switch still gets three dice: he has the feat (XGtE p. 74).
    const c = chadwick({ mode: 'adv' }, (ch) => {
      ch.attacks.find((a) => a.id === 'atk-bb')!.elven = false;
    });
    expect(evaluateRoll(c, BB).dice).toBe(3);
    expect(evaluateRoll(c, OA).dice).toBe(3);
    // A STR row (a custom quarterstaff) gets two; switched on by hand it gets three, with a warning.
    const staff = { id: 'atk-staff', name: 'Quarterstaff', kind: 'melee' as const, weapon: null, spell: null, cost: 'action' as const, builtin: null, sneak: false, elven: false, ck: null, note: '', custom: { stat: 'STR' as const, bonus: 0, damage: '1d6' } };
    const str = chadwick({ mode: 'adv' }, (ch) => {
      ch.attacks.push(staff);
    });
    expect(evaluateRoll(str, attack('atk-staff')).dice).toBe(2);
    const forced = chadwick({ mode: 'adv' }, (ch) => {
      ch.attacks.push({ ...staff, elven: true });
    });
    expect(evaluateRoll(forced, attack('atk-staff')).dice).toBe(3);
    expect(ruleWarnings(forced).some((w) => w.code === 'elven-accuracy-override' && w.recordId === 'atk-staff')).toBe(true);
    expect(ruleWarnings(c).some((w) => w.code === 'elven-accuracy-override')).toBe(false);
    // Without the feat a DEX row rolls two.
    const noFeat = chadwick({ mode: 'adv' }, (ch) => {
      ch.features = ch.features.filter((f) => !f.effects.some((e) => e.type === 'special' && e.key === 'elven-accuracy'));
      for (const a of ch.attacks) a.elven = false;
    });
    expect(evaluateRoll(noFeat, BB).dice).toBe(2);
  });

  it('the plain spell attack gets three dice only with the Elven Accuracy feat', () => {
    const c = chadwick({ mode: 'adv' }, (ch) => {
      ch.features = ch.features.filter((f) => f.id !== 'elven-accuracy');
    });
    expect(evaluateRoll(c, SPELL).dice).toBe(2);
  });

  it('2d20 mode never rolls three dice, even with another source of advantage', () => {
    expect(evaluateRoll(chadwick({ mode: 'adv2' }), BB).dice).toBe(2);
    expect(evaluateRoll(chadwick({ mode: 'adv2', states: ['hidden'] }), BB).dice).toBe(2);
    expect(evaluateRoll(chadwick({ mode: 'adv2' }), SPELL).dice).toBe(2);
  });

  it('skills, tools, saves, initiative and death saves roll two dice at most', () => {
    const c = chadwick({ mode: 'adv' });
    const contexts: RollContext[] = [
      ...SKILLS.map((s): RollContext => ({ kind: 'skill', skill: s.key })),
      ...ABILITY_KEYS.map(save),
      { kind: 'tool', toolId: 'thieves-tools' },
      { kind: 'tool', toolId: 'trance-1' },
      { kind: 'initiative' },
      { kind: 'death-save' },
      { kind: 'save', ability: 'CON', versus: 'concentration' },
    ];
    for (const ctx of contexts) expect(evaluateRoll(c, ctx), JSON.stringify(ctx)).toMatchObject({ mode: 'advantage', dice: 2 });
  });

  it('disadvantage is two dice, cancelled is one', () => {
    expect(evaluateRoll(chadwick({ mode: 'disadv' }), BB).dice).toBe(2);
    expect(evaluateRoll(chadwick({ mode: 'disadv', states: ['hidden'] }), BB).dice).toBe(1);
  });
});

describe('evaluateRoll: checks, saves, death saves', () => {
  const skill = (key: (typeof SKILLS)[number]['key']): RollContext => ({ kind: 'skill', skill: key });

  it('Sentinel Shield: advantage on Perception and initiative while held, named as the old sheet names it', () => {
    const c = chadwick();
    expect(evaluateRoll(c, skill('perception'))).toMatchObject({ mode: 'advantage', dice: 2, advantageReasons: ['Sentinel Shld'] });
    expect(evaluateRoll(c, { kind: 'initiative' }).advantageReasons).toEqual(['Sentinel Shld']);
    expect(evaluateRoll(c, skill('stealth')).advantageReasons).toEqual([]);
    const doffed = chadwick({}, (ch) => {
      ch.items.find((i) => i.id === 'sentinel-shield')!.loc = { carried: true };
    });
    expect(evaluateRoll(doffed, skill('perception')).mode).toBe('normal');
    expect(evaluateRoll(doffed, { kind: 'initiative' }).mode).toBe('normal');
  });

  it('the shield advantage follows the effect, not the item id', () => {
    const c = chadwick({}, (ch) => {
      const shield = ch.items.find((i) => i.id === 'sentinel-shield')!;
      shield.id = 'my-shield';
      shield.name = 'Watchful Buckler';
    });
    expect(evaluateRoll(c, { kind: 'initiative' }).advantageReasons).toEqual(['Sentinel Shld']);
  });

  it('Perception: light obscurement cancels the shield; Blinded does nothing with Blind Fighting', () => {
    expect(evaluateRoll(chadwick({ states: ['lightly-obs'] }), skill('perception'))).toMatchObject({ canceled: true, advantageReasons: ['Sentinel Shld'], disadvantageReasons: ['Light Obsc.'] });
    expect(evaluateRoll(chadwick({ conditions: ['blinded'] }), skill('perception')).mode).toBe('advantage');
    expect(evaluateRoll(chadwick({ states: ['lightly-obs'] }), skill('insight')).mode).toBe('normal');
  });

  it('checks: Poisoned, Frightened and any exhaustion, in the old order (initiative and tools included)', () => {
    const c = chadwick({ conditions: ['frightened', 'poisoned'], exhaustion: 1 });
    for (const ctx of [skill('stealth'), { kind: 'tool', toolId: 'thieves-tools' } as RollContext]) {
      expect(evaluateRoll(c, ctx).disadvantageReasons).toEqual(['Poisoned', 'Frightened', 'Exh 1']);
    }
    expect(evaluateRoll(c, { kind: 'initiative' })).toMatchObject({ canceled: true, disadvantageReasons: ['Poisoned', 'Frightened', 'Exh 1'] });
  });

  it('attack-only states do not touch checks', () => {
    const c = chadwick({ states: ['hidden', 'steady-aim', 'underwater', 'squeezing'], conditions: ['prone', 'restrained', 'invisible'], targets: ['target-adv'] });
    expect(evaluateRoll(c, skill('stealth')).mode).toBe('normal');
  });

  it('saves: Dodging, Squeezing and Restrained touch DEX only; exhaustion 3 touches all', () => {
    const c = chadwick({ states: ['dodging'] });
    expect(evaluateRoll(c, save('DEX'))).toMatchObject({ mode: 'advantage', dice: 2, advantageReasons: ['Dodging'] });
    expect(evaluateRoll(c, save('CON')).mode).toBe('normal');
    const bad = chadwick({ states: ['squeezing'], conditions: ['restrained'], exhaustion: 3 });
    expect(evaluateRoll(bad, save('DEX')).disadvantageReasons).toEqual(['Squeezing', 'Restrained', 'Exh 3']);
    expect(evaluateRoll(bad, save('WIS')).disadvantageReasons).toEqual(['Exh 3']);
    expect(evaluateRoll(chadwick({ exhaustion: 2 }), save('WIS')).mode).toBe('normal');
    expect(evaluateRoll(chadwick({ conditions: ['restrained'], states: ['oil-fom'] }), save('DEX')).mode).toBe('normal');
    expect(evaluateRoll(chadwick({ conditions: ['poisoned', 'frightened'] }), save('DEX')).mode).toBe('normal');
  });

  it('the three situational saves take their advantage from data', () => {
    const c = chadwick();
    expect(evaluateRoll(c, { kind: 'save', ability: 'CON', versus: 'concentration' })).toMatchObject({ mode: 'advantage', advantageReasons: ['Advantage'] });
    expect(evaluateRoll(c, { kind: 'save', ability: 'WIS', versus: 'charmed' }).advantageReasons).toEqual(['Advantage']);
    expect(evaluateRoll(c, { kind: 'save', ability: 'CON', versus: 'poison' }).advantageReasons).toEqual([]);
    expect(evaluateRoll(c, save('CON')).advantageReasons).toEqual([]);
    expect(evaluateRoll(c, save('WIS')).advantageReasons).toEqual([]);

    const antitoxin = chadwick({}, (ch) => {
      ch.combat.effects.push({ id: 'fx-antitoxin', key: 'antitoxin', sourceId: 'antitoxin', duration: { kind: 'hours', total: 1 } });
    });
    expect(evaluateRoll(antitoxin, { kind: 'save', ability: 'CON', versus: 'poison' }).advantageReasons).toEqual(['Advantage']);
    expect(evaluateRoll(antitoxin, save('CON')).advantageReasons).toEqual([]);

    const noFeats = chadwick({}, (ch) => {
      ch.features = ch.features.filter((f) => f.id !== 'war-caster' && f.id !== 'fey-ancestry');
    });
    expect(evaluateRoll(noFeats, { kind: 'save', ability: 'CON', versus: 'concentration' }).mode).toBe('normal');
    expect(evaluateRoll(noFeats, { kind: 'save', ability: 'WIS', versus: 'charmed' }).mode).toBe('normal');
  });

  it('death saves: only the roll mode and exhaustion 3; Inspiration does not apply', () => {
    expect(evaluateRoll(chadwick({ inspiration: true, conditions: ['poisoned'], states: ['dodging'] }), { kind: 'death-save' })).toMatchObject({ mode: 'normal', advantageReasons: [], disadvantageReasons: [] });
    expect(evaluateRoll(chadwick({ exhaustion: 3 }), { kind: 'death-save' }).disadvantageReasons).toEqual(['Exh 3']);
    expect(evaluateRoll(chadwick({ mode: 'adv' }), { kind: 'death-save' }).advantageReasons).toEqual(['3d20 Mode']);
  });

  it('Inspiration: advantage on attacks, checks and saves', () => {
    const c = chadwick({ inspiration: true });
    for (const ctx of [BB, SPELL, skill('arcana'), save('INT'), { kind: 'tool', toolId: 'thieves-tools' } as RollContext]) {
      expect(evaluateRoll(c, ctx).advantageReasons).toEqual(['Inspiration']);
    }
    expect(evaluateRoll(c, { kind: 'initiative' }).advantageReasons).toEqual(['Inspiration', 'Sentinel Shld']);
  });

  it("the mount's rolls are isolated from his modes, conditions and states (must not regress)", () => {
    const c = chadwick({ mode: 'adv', inspiration: true, conditions: ['poisoned', 'restrained'], states: ['hidden', 'underwater'], exhaustion: 4, concentration: 'bless' });
    for (const kind of ['mount-save', 'mount-attack'] as const) {
      expect(evaluateRoll(c, { kind })).toEqual({ mode: 'normal', canceled: false, dice: 1, advantageReasons: [], disadvantageReasons: [] });
    }
  });
});

describe('saveAutoFail', () => {
  it('STR and DEX saves fail while paralyzed, stunned, petrified or unconscious, in the order the conditions were set', () => {
    const c = chadwick({ conditions: ['unconscious', 'poisoned', 'stunned'] });
    expect(saveAutoFail(c, 'DEX')).toEqual(['unconscious', 'stunned']);
    expect(saveAutoFail(c, 'STR')).toEqual(['unconscious', 'stunned']);
    expect(saveAutoFail(c, 'CON')).toEqual([]);
    expect(saveAutoFail(chadwick({ conditions: ['restrained', 'incapacitated', 'grappled'] }), 'DEX')).toEqual([]);
  });

  it('the oil cancels Paralyzed only', () => {
    expect(saveAutoFail(chadwick({ conditions: ['paralyzed'], states: ['oil-fom'] }), 'DEX')).toEqual([]);
    expect(saveAutoFail(chadwick({ conditions: ['paralyzed', 'petrified'], states: ['oil-fom'] }), 'DEX')).toEqual(['petrified']);
    expect(saveAutoFail(chadwick({ conditions: ['paralyzed'], states: ['oil-fom'] }), 'DEX', withRulings({ oilNegatesParalyzedAndRestrained: false }))).toEqual(['paralyzed']);
  });
});

describe('Sneak Attack verdict (the old canSneakAttack, with the reason)', () => {
  it('melee alone: Rakish Audacity', () => {
    expect(sneakAttackVerdict(chadwick(), 'atk-bb')).toEqual({ eligible: true, dice: 3, reason: 'Rakish Audacity' });
    expect(sneakAttackVerdict(chadwick(), 'atk-oa')).toMatchObject({ eligible: true, reason: 'Rakish Audacity' });
  });

  it('the longbow needs advantage or an ally: no Rakish Audacity at range (must not regress)', () => {
    expect(sneakAttackVerdict(chadwick(), 'atk-bow')).toEqual({ eligible: false, dice: 3, reason: 'Ranged: needs advantage or an ally' });
    expect(sneakAttackVerdict(chadwick(), 'atk-dag')).toMatchObject({ eligible: false, reason: 'Ranged: needs advantage or an ally' });
    expect(sneakAttackVerdict(chadwick({ targets: ['ally-5ft'] }), 'atk-bow')).toMatchObject({ eligible: true, reason: 'Ally within 5 ft' });
    expect(sneakAttackVerdict(chadwick({ states: ['steady-aim'] }), 'atk-bow')).toMatchObject({ eligible: true, reason: 'Advantage' });
  });

  it('crowded melee needs advantage or an ally', () => {
    expect(sneakAttackVerdict(chadwick({ targets: ['crowded-melee'] }), 'atk-bb')).toMatchObject({ eligible: false, reason: 'Crowded: 2+ foes within 5 ft' });
    expect(sneakAttackVerdict(chadwick({ targets: ['crowded-melee', 'ally-5ft'] }), 'atk-bb')).toMatchObject({ eligible: true, reason: 'Ally within 5 ft' });
    expect(sneakAttackVerdict(chadwick({ targets: ['crowded-melee'], states: ['hidden'] }), 'atk-bb')).toMatchObject({ eligible: true, reason: 'Advantage' });
  });

  it('disadvantage always blocks it; cancelled advantage does not', () => {
    expect(sneakAttackVerdict(chadwick({ conditions: ['poisoned'] }), 'atk-bb')).toMatchObject({ eligible: false, reason: 'Disadvantage' });
    expect(sneakAttackVerdict(chadwick({ conditions: ['poisoned'], targets: ['ally-5ft'] }), 'atk-bb')).toMatchObject({ eligible: false, reason: 'Disadvantage' });
    expect(sneakAttackVerdict(chadwick({ conditions: ['poisoned'], states: ['hidden'] }), 'atk-bb')).toMatchObject({ eligible: true, reason: 'Rakish Audacity' });
  });

  it('a Clockwork Amulet attack keeps its disadvantage, which still blocks Sneak Attack (must not regress)', () => {
    // The flat 10 replaces the dice, not the verdict: the damage roll is given the verdict the attack roll had.
    expect(sneakAttackVerdict(chadwick(), 'atk-bb', { mode: 'disadvantage' })).toMatchObject({ eligible: false, reason: 'Disadvantage' });
    expect(sneakAttackVerdict(chadwick({ conditions: ['poisoned'] }), 'atk-bb', { mode: 'advantage' })).toMatchObject({ eligible: true, reason: 'Advantage' });
  });

  it('the switch and the row flag', () => {
    const off = chadwick({}, (c) => {
      c.combat.sneakAttackOn = false;
    });
    expect(sneakAttackVerdict(off, 'atk-bb')).toMatchObject({ eligible: false, reason: 'Switched off' });
    expect(sneakAttackVerdict(chadwick(), 'atk-ms')).toMatchObject({ eligible: false, reason: 'Not a finesse or ranged weapon' });
    expect(sneakAttackVerdict(chadwick(), 'no-such-row')).toMatchObject({ eligible: false, reason: 'Not a finesse or ranged weapon' });
  });

  it('the dice follow the roadmap, or the manual override', () => {
    const lv13 = chadwick({}, (c) => {
      c.level = 13;
    });
    expect(sneakAttackVerdict(lv13, 'atk-bb').dice).toBe(5);
    const override = chadwick({}, (c) => {
      c.settings.manual.sneakDiceOverride = 6;
    });
    expect(sneakAttackVerdict(override, 'atk-bb').dice).toBe(6);
    const offRoadmap = chadwick({}, (c) => {
      c.level = 5; // no roadmap row and no class list (an older save): Rogue 3 by the class split, 2d6
      delete c.classes;
    });
    expect(sneakAttackVerdict(offRoadmap, 'atk-bb').dice).toBe(2);
  });

  it('Rakish Audacity comes from the feature, not from being this character', () => {
    const plainRogue = chadwick({}, (c) => {
      c.features = c.features.filter((f) => f.id !== 'rakish-audacity');
    });
    expect(sneakAttackVerdict(plainRogue, 'atk-bb')).toMatchObject({ eligible: false, reason: 'Needs advantage or an ally' });
    expect(sneakAttackVerdict(plainRogue, 'atk-bb', { mode: 'advantage' })).toMatchObject({ eligible: true, reason: 'Advantage' });
  });

  it('the economy chip does not block it (the old sheet only marks it)', () => {
    const used = chadwick({}, (c) => {
      c.combat.economy.sneakAttack = true;
    });
    expect(sneakAttackVerdict(used, 'atk-bb').eligible).toBe(true);
  });
});

describe('rulings switches read by evaluateRoll and the Sneak Attack verdict', () => {
  it('steadyAimLastsUntilNewTurn off: no Steady Aim advantage on reaction attacks', () => {
    const c = chadwick({ states: ['steady-aim'] }, (ch) => ch.attacks.splice(3, 0, clone(LEVEL_11_ATTACK)));
    const r = withRulings({ steadyAimLastsUntilNewTurn: false });
    expect(evaluateRoll(c, OA).advantageReasons).toEqual(['Steady Aim']);
    expect(evaluateRoll(c, OA, r).advantageReasons).toEqual([]);
    expect(evaluateRoll(c, attack('atk-bm'), r).advantageReasons).toEqual([]);
    expect(evaluateRoll(c, BB, r).advantageReasons).toEqual(['Steady Aim']);
    expect(evaluateRoll(c, SPELL, r).advantageReasons).toEqual(['Steady Aim']);
  });

  it('oilNegatesParalyzedAndRestrained off: Restrained applies in full under the oil; underwater is still free', () => {
    const c = chadwick({ conditions: ['restrained'], states: ['oil-fom', 'underwater'] });
    const r = withRulings({ oilNegatesParalyzedAndRestrained: false });
    expect(evaluateRoll(c, BB).mode).toBe('normal');
    expect(evaluateRoll(c, BB, r).disadvantageReasons).toEqual(['Restrained']);
    expect(evaluateRoll(c, save('DEX'), r).disadvantageReasons).toEqual(['Restrained']);
  });

  it('underwaterDisadvantageOnSpellAttacks off: weapon attacks only', () => {
    const c = chadwick({ states: ['underwater'] });
    const r = withRulings({ underwaterDisadvantageOnSpellAttacks: false });
    expect(evaluateRoll(c, SPELL).disadvantageReasons).toEqual(['Underwater']);
    expect(evaluateRoll(c, SPELL, r).mode).toBe('normal');
    expect(evaluateRoll(c, BB, r).disadvantageReasons).toEqual(['Underwater']);
  });

  it('rangedAtProneWithin5ftIsDisadvantage off: advantage and disadvantage cancel', () => {
    const c = chadwick({ targets: ['target-prone-near'] });
    const r = withRulings({ rangedAtProneWithin5ftIsDisadvantage: false });
    expect(evaluateRoll(c, BOW)).toMatchObject({ mode: 'disadvantage', disadvantageReasons: ['Target Prone'] });
    expect(evaluateRoll(c, BOW, r)).toMatchObject({ mode: 'normal', canceled: true, advantageReasons: ["Target Prone ≤5'"], disadvantageReasons: ['Ranged in melee'] });
    expect(evaluateRoll(c, BB, r)).toMatchObject({ mode: 'advantage', advantageReasons: ["Target Prone ≤5'"] });
  });

  it('inspirationAppliesAutomatically off: Inspiration is never added by the engine', () => {
    const c = chadwick({ inspiration: true });
    const r = withRulings({ inspirationAppliesAutomatically: false });
    expect(evaluateRoll(c, BB, r).advantageReasons).toEqual([]);
    expect(evaluateRoll(c, save('WIS'), r).advantageReasons).toEqual([]);
  });

  it('inspirationSkipsDeathSaves off: death saves get it too', () => {
    const c = chadwick({ inspiration: true });
    expect(evaluateRoll(c, { kind: 'death-save' }, withRulings({ inspirationSkipsDeathSaves: false })).advantageReasons).toEqual(['Inspiration']);
    expect(evaluateRoll(c, BB, withRulings({ inspirationSkipsDeathSaves: false })).advantageReasons).toEqual(['Inspiration']);
  });

  it('blindFightingIgnoresBlindedOnPerception off: Blinded gives Perception disadvantage', () => {
    const c = chadwick({ conditions: ['blinded'] });
    const r = withRulings({ blindFightingIgnoresBlindedOnPerception: false });
    expect(evaluateRoll(c, { kind: 'skill', skill: 'perception' }, r)).toMatchObject({ canceled: true, disadvantageReasons: ['Blinded'] });
    expect(evaluateRoll(c, { kind: 'skill', skill: 'insight' }, r).mode).toBe('normal');
  });

  it('sneakAttackNotLimitedPerTurn off: refused on his own turn once used, still allowed on a reaction', () => {
    const c = chadwick({}, (ch) => {
      ch.combat.economy.sneakAttack = true;
    });
    const r = withRulings({ sneakAttackNotLimitedPerTurn: false });
    expect(sneakAttackVerdict(c, 'atk-bb', undefined, r)).toMatchObject({ eligible: false, reason: 'Already used this turn' });
    expect(sneakAttackVerdict(c, 'atk-oa', undefined, r)).toMatchObject({ eligible: true, reason: 'Rakish Audacity' });
    expect(sneakAttackVerdict(chadwick(), 'atk-bb', undefined, r).eligible).toBe(true);
  });

  it('rakishAudacityIgnoresMount off: no Rakish Audacity while mounted', () => {
    const c = chadwick({ states: ['mounted'] });
    const r = withRulings({ rakishAudacityIgnoresMount: false });
    expect(sneakAttackVerdict(c, 'atk-bb').eligible).toBe(true);
    expect(sneakAttackVerdict(c, 'atk-bb', undefined, r)).toMatchObject({ eligible: false, reason: 'Mounted: the mount is within 5 ft' });
    expect(sneakAttackVerdict(chadwick({ states: ['mounted'], targets: ['ally-5ft'] }), 'atk-bb', undefined, r).eligible).toBe(true);
  });
});
