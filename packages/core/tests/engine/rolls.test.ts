/**
 * The roll stage with chosen dice: what the recorded fixtures do not reach (death save natural 1
 * and natural 20, Lucky and Favored on saves, skills and death saves, the Clockwork Amulet's
 * corners, custom damage formulas, hit dice) and every rulings switch this stage reads (each
 * switch off changes exactly what its comment says).
 *
 * `rig([sides, face], ...)` is a generator that makes exactly those dice come up, in that
 * order. It throws when a roll asks for more, and every test checks that none is left over.
 */
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { rngFromValues, valueForFace } from '../../src/character/engine/dice';
import {
  applyDamageRoll,
  applyFavored,
  applyHitDie,
  applyLucky,
  applyOutcome,
  applyRoll,
  damageButtonLabel,
  followUpLabel,
  isD20Result,
  isDamageResult,
  isSimpleRoll,
  planDamage,
  planRoll,
  rollBoosts,
  rollD20,
  rollDamage,
  rollEngine,
  rollFollowUp,
  rollHitDie,
  rollKind,
  rollQuickDie,
  toLegacyDock,
} from '../../src/character/engine/rolls';
import { withRulings } from '../../src/character/engine/rulings';
import type { DamageResult, RollContext, RollResult } from '../../src/character/engine/types';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { makeDefaultCharacter } from '../../src/character/model/seed';
import type { AbilityKey, AttackEntry, Character } from '../../src/character/model/types';
import { CommandError } from '../../src/character/store/commands';
import { oracleCase } from '../oracleLoader';

type Die = [sides: number, face: number];
const rig = (...dice: Die[]) => rngFromValues(dice.map(([sides, face]) => valueForFace(face, sides)));
const d20s = (...faces: number[]) => rig(...faces.map((f): Die => [20, f]));
const NO_DICE = rig();

function chadwick(edit?: (c: Character) => void): Character {
  const c = makeDefaultCharacter();
  edit?.(c);
  return c;
}
const atLevel = (level: number, edit?: (c: Character) => void): Character => {
  const c = migrateLegacyState(oracleCase(`level-${level}`).state);
  edit?.(c);
  return c;
};
/** Commits a roll as a command would: on an immer draft. */
const commit = (c: Character, ...outcomes: Parameters<typeof applyOutcome>[1][]): Character =>
  produce(c, (draft) => {
    for (const o of outcomes) applyOutcome(draft as Character, o);
  });
const pool = (c: Character, id: string) => c.resources.find((r) => r.id === id)!;

const BB: RollContext = { kind: 'attack', attackId: 'atk-bb' };
const OA: RollContext = { kind: 'attack', attackId: 'atk-oa' };
const BOW: RollContext = { kind: 'attack', attackId: 'atk-bow' };
const save = (ability: AbilityKey, more: Partial<Extract<RollContext, { kind: 'save' }>> = {}): RollContext => ({ kind: 'save', ability, ...more });
const DEATH: RollContext = { kind: 'death-save' };

/** Plans and rolls in one step; fails when the roll leaves dice unused. */
function roll(c: Character, ctx: RollContext, ...faces: number[]): RollResult {
  const rng = d20s(...faces);
  const r = rollD20(planRoll(c, ctx), rng);
  expect(rng.remaining(), 'dice left over').toBe(0);
  return r;
}

const customAttack = (custom: NonNullable<AttackEntry['custom']>, more: Partial<AttackEntry> = {}): AttackEntry => ({
  id: 'atk-custom',
  name: 'Flame Tongue',
  kind: 'melee',
  weapon: null,
  spell: null,
  cost: 'action',
  builtin: null,
  sneak: false,
  elven: false,
  ck: null,
  note: '',
  custom,
  ...more,
});

// ---------------------------------------------------------------------------------------------

describe('planRoll: titles, bonuses and what the roll will use', () => {
  const c = chadwick();

  it('names each kind of roll as the old buttons did, with the bonus derive gives', () => {
    const t = (ctx: RollContext) => {
      const p = planRoll(c, ctx);
      return [p.title, p.bonus.total];
    };
    expect(t(BB)).toEqual(['+1 Rapier + Boom. Blade', 8]);
    expect(t({ kind: 'spell-attack' })).toEqual(['CHA Spell Attack', 6]);
    expect(t(save('DEX'))).toEqual(['DEX Save', 6]);
    expect(t(save('CON', { versus: 'concentration' }))).toEqual(['CON Concentration Save (War Caster 2d20↑)', 7]);
    expect(t(save('WIS', { versus: 'charmed' }))).toEqual(['WIS Save vs. Charmed (Fey Ancestry 2d20↑)', 7]);
    expect(t(save('CON', { versus: 'poison' }))).toEqual(['CON Save vs. Poison', 7]);
    expect(t({ kind: 'skill', skill: 'stealth' })).toEqual(['Stealth (DEX)', 11]);
    expect(t({ kind: 'tool', toolId: 'thieves-tools' })).toEqual(["Thieves' Tools (DEX)", 8]);
    expect(t({ kind: 'tool', toolId: 'trance-2' })).toEqual(["Poisoner's Kit (WIS · Trance)", 6]);
    expect(t({ kind: 'ability', ability: 'STR' })).toEqual(['STR Check', 0]);
    expect(t({ kind: 'ability', ability: 'CHA' })).toEqual(['CHA Check', 4]);
    expect(t({ kind: 'initiative' })).toEqual(['Initiative (Sentinel Shield 2d20↑)', 8]);
    expect(t(DEATH)).toEqual(['Death Saving Throw (+2)', 2]);
    expect(t({ kind: 'mount-save' })).toEqual(['Pegasus DEX/WIS Save (+4)', 4]);
    expect(t({ kind: 'mount-save', ability: 'CHA' })).toEqual(['Pegasus CHA Save (+3)', 3]);
    expect(t({ kind: 'mount-save', ability: 'STR' })).toEqual(['Pegasus STR Save (+4)', 4]);
    expect(t({ kind: 'mount-attack' })).toEqual(['Pegasus Hooves (+6)', 6]);
  });

  it('titles follow the data: no feature, no name in the title', () => {
    const plain = chadwick((ch) => {
      ch.features = ch.features.filter((f) => f.id !== 'war-caster' && f.id !== 'fey-ancestry');
      ch.items.find((i) => i.id === 'sentinel-shield')!.loc = { carried: true };
      ch.combat.concentration = 'pass-without-trace';
      ch.combat.effects.push({ id: 'fx-antitoxin', key: 'antitoxin', sourceId: 'antitoxin', duration: { kind: 'hours', total: 1 } });
    });
    expect(planRoll(plain, save('CON', { versus: 'concentration' }))).toMatchObject({ title: 'CON Concentration Save', mode: 'normal', dc: 10 });
    expect(planRoll(plain, save('WIS', { versus: 'charmed' }))).toMatchObject({ title: 'WIS Save vs. Charmed', mode: 'normal' });
    expect(planRoll(plain, save('CON', { versus: 'poison' }))).toMatchObject({ title: 'CON Save vs. Poison (Antitoxin 2d20↑)', mode: 'advantage' });
    expect(planRoll(plain, { kind: 'initiative' })).toMatchObject({ title: 'Initiative', mode: 'normal' });
    const stealth = planRoll(plain, { kind: 'skill', skill: 'stealth' });
    expect([stealth.title, stealth.bonus.total]).toEqual(['Stealth (DEX +10 PwT)', 21]);
  });

  it('the concentration save has DC 10 unless the damage sets a higher one; other saves have a DC only when given', () => {
    expect(planRoll(c, save('CON', { versus: 'concentration' })).dc).toBe(10);
    expect(planRoll(c, save('CON', { versus: 'concentration', dc: 22 })).dc).toBe(22);
    // The save that damage called for (set by the damage command) carries its own DC.
    const hit = chadwick((ch) => {
      ch.combat.concentration = 'bless';
      ch.combat.concentrationCheck = { dc: 17, damage: 34 };
    });
    expect(planRoll(hit, save('CON', { versus: 'concentration' })).dc).toBe(17);
    expect(planRoll(hit, save('CON', { versus: 'concentration', dc: 12 })).dc).toBe(12);
    expect(planRoll(hit, save('CON')).dc).toBeNull();
    expect(planRoll(c, save('DEX')).dc).toBeNull();
    expect(planRoll(c, save('DEX', { dc: 15 })).dc).toBe(15);
    expect(planRoll(c, DEATH).dc).toBe(10);
  });

  it('three dice only on an Elven Accuracy attack with advantage outside 2d20 mode', () => {
    const adv = chadwick((ch) => { ch.combat.rollMode = 'adv'; });
    const adv2 = chadwick((ch) => { ch.combat.rollMode = 'adv2'; });
    expect(planRoll(adv, BB).dice).toBe(3);
    expect(planRoll(adv, { kind: 'spell-attack' }).dice).toBe(3);
    expect(planRoll(adv2, BB).dice).toBe(2);
    for (const ctx of [save('DEX'), { kind: 'skill', skill: 'stealth' }, { kind: 'initiative' }, DEATH] as RollContext[]) {
      expect(planRoll(adv, ctx).dice, ctx.kind).toBe(2);
    }
    const noFeat = chadwick((ch) => {
      ch.combat.rollMode = 'adv';
      ch.attacks.find((a) => a.id === 'atk-bb')!.elven = false;
      ch.features = ch.features.filter((f) => f.id !== 'elven-accuracy');
    });
    expect(planRoll(noFeat, BB).dice).toBe(2);
    expect(planRoll(noFeat, { kind: 'spell-attack' }).dice).toBe(2);
  });

  it('marks the Action for an attack, the Reaction for a reaction attack, nothing for the rest', () => {
    expect(planRoll(c, BB).marks).toBe('action');
    expect(planRoll(c, BOW).marks).toBe('action');
    expect(planRoll(c, { kind: 'spell-attack' }).marks).toBe('action');
    expect(planRoll(c, OA).marks).toBe('reaction');
    for (const ctx of [save('DEX'), { kind: 'skill', skill: 'stealth' }, { kind: 'initiative' }, DEATH, { kind: 'mount-save' }, { kind: 'mount-attack' }] as RollContext[]) {
      expect(planRoll(c, ctx).marks, ctx.kind).toBeNull();
    }
  });

  it('a trance slot with no tool named yet still rolls, as a proficient DEX check', () => {
    const unnamed = chadwick((ch) => { ch.proficiencies.tranceTools = ['', "Smith's Tools"]; });
    const plan = planRoll(unnamed, { kind: 'tool', toolId: 'trance-1' });
    expect([plan.title, plan.bonus.total]).toEqual(['Trance Tool 1 (DEX · Trance)', 8]); // DEX +4, proficiency +3, stone +1
    expect(planRoll(unnamed, { kind: 'tool', toolId: 'trance-2' }).title).toBe("Smith's Tools (INT · Trance)");
    expect(() => planRoll(unnamed, { kind: 'tool', toolId: 'trance-3' })).toThrow(CommandError);
    const lv15 = atLevel(15, (ch) => { ch.proficiencies.tranceTools = ['', '']; });
    expect(planRoll(lv15, { kind: 'tool', toolId: 'trance-2' }).reliableTalent).toBe(true);
  });

  it('a save-based row has no attack roll to plan', () => {
    expect(() => planRoll(c, { kind: 'attack', attackId: 'atk-ms' })).toThrow(CommandError);
    expect(() => planRoll(c, { kind: 'attack', attackId: 'nope' })).toThrow(CommandError);
    expect(() => planRoll(c, { kind: 'tool', toolId: 'nope' })).toThrow(CommandError);
  });

  it('knows which pools the roll can draw on, from the data', () => {
    expect(planRoll(c, BB).pools).toEqual({ clockwork: 'clockwork-amulet', lucky: 'lucky', favored: 'favored-by-the-gods' });
    const bare = chadwick((ch) => {
      ch.features = ch.features.filter((f) => f.id !== 'lucky' && f.id !== 'favored-by-the-gods');
      ch.items.find((i) => i.id === 'clockwork-amulet')!.loc = { container: 'bag-of-holding' };
    });
    expect(planRoll(bare, BB).pools).toEqual({ clockwork: null, lucky: null, favored: null });
  });

  it('is pure and plain data: a frozen character is only read, and the plan survives JSON', () => {
    const frozen = chadwick();
    const freeze = (v: unknown): void => {
      if (v && typeof v === 'object' && !Object.isFrozen(v)) {
        Object.freeze(v);
        Object.values(v).forEach(freeze);
      }
    };
    freeze(frozen);
    const before = JSON.stringify(frozen);
    const plan = planRoll(frozen, BB);
    const result = rollD20(plan, d20s(12));
    const damage = rollDamage(planDamage(frozen, 'atk-bb', { afterRoll: result }), rig([8, 3], [8, 4], [6, 1], [6, 2], [6, 3]));
    expect(JSON.stringify(frozen)).toBe(before);
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
    expect(JSON.parse(JSON.stringify(damage))).toStrictEqual(damage);
  });
});

describe('rollD20: kept and discarded dice, tags', () => {
  it('a natural 20 on an attack is a critical hit, a natural 1 is tagged; neither is on a save or check', () => {
    const c = chadwick();
    const crit = roll(c, BB, 20);
    expect(crit).toMatchObject({ total: 28, natural20: true, critical: true, tag: 'NAT 20 CRIT!', tone: 'crit', detail: '1d20 [20] +8' });
    expect(damageButtonLabel(crit)).toBe('Roll CRIT 2× Dmg!');
    const miss = roll(c, BB, 1);
    expect(miss).toMatchObject({ total: 9, natural1: true, critical: false, tag: 'NAT 1', tone: 'fail' });
    expect(damageButtonLabel(miss)).toBe('Roll Damage');
    expect(roll(c, { kind: 'spell-attack' }, 20)).toMatchObject({ critical: true, tag: 'NAT 20 CRIT!' });
    expect(damageButtonLabel(roll(c, { kind: 'spell-attack' }, 20))).toBeNull();
    expect(roll(c, save('STR'), 20)).toMatchObject({ natural20: true, critical: false, tag: '', total: 21 });
    expect(roll(c, save('STR'), 1)).toMatchObject({ natural1: true, tag: '', total: 2 });
    expect(roll(c, { kind: 'skill', skill: 'athletics' }, 20)).toMatchObject({ critical: false, tag: '', total: 20, detail: '1d20 [20]' });
  });

  it('advantage keeps the highest, disadvantage the lowest; the first die that equals the kept value is the bracketed one', () => {
    const adv = chadwick((ch) => { ch.combat.rollMode = 'adv'; });
    expect(roll(adv, BB, 9, 17, 17)).toMatchObject({ d20s: [9, 17, 17], kept: 17, total: 25, tag: '3d20↑ EA', detail: '3d20↑ 9 [17] 17 +8' });
    expect(roll(adv, save('WIS'), 11, 4)).toMatchObject({ kept: 11, total: 18, tag: '2d20↑ ADV', detail: '2d20↑ [11] 4 +7' });
    const dis = chadwick((ch) => { ch.combat.rollMode = 'disadv'; });
    expect(roll(dis, BB, 18, 6)).toMatchObject({ kept: 6, total: 14, tag: 'DISADV', tone: 'fail', detail: '2d20↓ 18 [6] +8' });
    expect(roll(dis, BB, 5, 5)).toMatchObject({ kept: 5, detail: '2d20↓ [5] 5 +8' });
  });

  it('advantage and disadvantage together: one die, and the breakdown says so', () => {
    const c = chadwick((ch) => {
      ch.combat.rollMode = 'adv';
      ch.combat.conditions = ['poisoned'];
    });
    expect(roll(c, BB, 13)).toMatchObject({ d20s: [13], total: 21, tag: '', detail: '1d20 [13] (Adv+Dis Cancel) +8' });
  });

  it('a DC tags the total as passed or failed, and a natural 20 on an attack still wins the tag', () => {
    const c = chadwick();
    expect(roll(c, save('DEX', { dc: 15 }), 9)).toMatchObject({ total: 15, passed: true, tag: 'PASS DC 15', tone: 'crit' });
    expect(roll(c, save('DEX', { dc: 15 }), 8)).toMatchObject({ total: 14, passed: false, tag: 'FAIL DC 15', tone: 'fail' });
    expect(roll(c, save('CON', { versus: 'concentration' }), 2, 1)).toMatchObject({ total: 9, passed: false, tag: 'FAIL DC 10' });
    expect(roll(c, save('DEX'), 9).passed).toBeNull();
  });

  it('Bless adds 1d4 to attacks, saves and death saves, never to checks; Guidance adds 1d4 to checks and then ends', () => {
    const blessed = chadwick((ch) => { ch.combat.concentration = 'bless'; });
    const hit = rollD20(planRoll(blessed, BB), rig([20, 10], [4, 3]));
    expect(hit).toMatchObject({ total: 21, detail: '1d20 [10] +8 +3 Bless', extra: [{ label: 'Bless', rolls: [3], total: 3 }] });
    expect(rollD20(planRoll(blessed, save('INT')), rig([20, 10], [4, 4]))).toMatchObject({ total: 16, detail: '1d20 [10] +2 +4 Bless' });
    expect(roll(blessed, { kind: 'skill', skill: 'stealth' }, 10)).toMatchObject({ total: 21, extra: [] });
    expect(commit(blessed, hit).combat.concentration).toBe('bless');

    const guided = chadwick((ch) => { ch.combat.concentration = 'guidance'; });
    for (const ctx of [{ kind: 'skill', skill: 'athletics' }, { kind: 'tool', toolId: 'thieves-tools' }, { kind: 'initiative' }, { kind: 'ability', ability: 'STR' }] as RollContext[]) {
      const plan = planRoll(guided, ctx);
      expect(plan.extraDice.map((e) => e.label), ctx.kind).toEqual(['Guid']);
      expect(plan.consumes.guidance, ctx.kind).toBe(true);
    }
    const check = rollD20(planRoll(guided, { kind: 'skill', skill: 'athletics' }), rig([20, 11], [4, 2]));
    expect(check).toMatchObject({ total: 13, detail: '1d20 [11] +2 Guid' });
    expect(commit(guided, check).combat.concentration).toBeNull();
    const attack = planRoll(guided, BB);
    expect([attack.extraDice, attack.consumes.guidance]).toEqual([[], false]);
    expect(commit(guided, rollD20(attack, d20s(5))).combat.concentration).toBe('guidance');
  });

  it('Reliable Talent: a kept die below 10 counts as 10 on proficient checks only, from the level he has it', () => {
    const lv15 = atLevel(15);
    expect(roll(lv15, { kind: 'skill', skill: 'stealth' }, 3)).toMatchObject({ kept: 3, used: 10, total: 26, tag: 'RELIABLE 10', detail: '1d20 [3] →10 RT +16' });
    expect(roll(lv15, { kind: 'skill', skill: 'stealth' }, 10)).toMatchObject({ used: 10, total: 26, tag: '' });
    expect(roll(lv15, { kind: 'tool', toolId: 'thieves-tools' }, 2).used).toBe(10);
    expect(roll(lv15, { kind: 'tool', toolId: 'trance-1' }, 2).used).toBe(10);
    expect(roll(lv15, { kind: 'skill', skill: 'athletics' }, 3).used).toBe(3); // not proficient
    expect(roll(lv15, { kind: 'initiative' }, 3, 2).used).toBe(3);
    expect(roll(lv15, { kind: 'ability', ability: 'DEX' }, 3).used).toBe(3);
    expect(roll(lv15, save('DEX'), 3).used).toBe(3);
    expect(roll(chadwick(), { kind: 'skill', skill: 'stealth' }, 3)).toMatchObject({ used: 3, total: 14, tag: '' });
  });

  it('an attack roll ends Hidden and marks the turn economy; a save or check changes nothing', () => {
    const hidden = chadwick((ch) => { ch.combat.selfStates = ['hidden', 'dodging']; });
    const after = commit(hidden, roll(hidden, BB, 4, 5, 6));
    expect(after.combat.selfStates).toEqual(['dodging']);
    expect(after.combat.economy).toEqual({ action: true, bonus: false, reaction: false, sneakAttack: false });
    expect(commit(hidden, roll(hidden, OA, 4, 5, 6)).combat.economy.reaction).toBe(true);
    const saved = commit(hidden, roll(hidden, save('DEX'), 4, 5));
    expect(saved).toEqual(hidden);
    expect(commit(hidden, roll(hidden, { kind: 'skill', skill: 'stealth' }, 4))).toEqual(hidden);
  });
});

describe('Inspiration', () => {
  const inspired = () => chadwick((ch) => { ch.vitals.inspiration = true; });

  it('gives advantage on the next attack, check or save and is spent by it, even when the roll had advantage already', () => {
    for (const ctx of [BB, save('DEX'), { kind: 'skill', skill: 'stealth' }, { kind: 'initiative' }, { kind: 'tool', toolId: 'thieves-tools' }] as RollContext[]) {
      const c = inspired();
      const plan = planRoll(c, ctx);
      expect(plan.advantageReasons, ctx.kind).toContain('Inspiration');
      expect(plan.consumes.inspiration, ctx.kind).toBe(true);
      const r = rollD20(plan, d20s(...Array(plan.dice).fill(10)));
      expect(r.detail.endsWith('(Insp spent)'), ctx.kind).toBe(true);
      expect(commit(c, r).vitals.inspiration, ctx.kind).toBe(false);
    }
  });

  it('is not used and not spent by a death save, the mount, or a save that fails automatically', () => {
    const c = inspired();
    for (const ctx of [DEATH, { kind: 'mount-save' }, { kind: 'mount-attack' }] as RollContext[]) {
      const plan = planRoll(c, ctx);
      expect(plan.advantageReasons, ctx.kind).toEqual([]);
      expect(plan.consumes.inspiration, ctx.kind).toBe(false);
    }
    const paralyzed = chadwick((ch) => {
      ch.vitals.inspiration = true;
      ch.combat.conditions = ['paralyzed'];
    });
    const fail = rollD20(planRoll(paralyzed, save('DEX')), NO_DICE);
    expect(commit(paralyzed, fail).vitals.inspiration).toBe(true);
  });

  it('ruling off (inspirationAppliesAutomatically): it is only used when he chooses to', () => {
    const r = withRulings({ inspirationAppliesAutomatically: false });
    const c = inspired();
    const plain = planRoll(c, BB, {}, r);
    expect([plain.mode, plain.dice, plain.consumes.inspiration]).toEqual(['normal', 1, false]);
    const chosen = planRoll(c, BB, { useInspiration: true }, r);
    expect([chosen.mode, chosen.dice, chosen.consumes.inspiration, chosen.advantageReasons]).toEqual(['advantage', 3, true, ['Inspiration']]);
    expect(commit(c, rollD20(chosen, d20s(1, 2, 3))).vitals.inspiration).toBe(false);
    const poisoned = chadwick((ch) => {
      ch.vitals.inspiration = true;
      ch.combat.conditions = ['poisoned'];
    });
    expect(planRoll(poisoned, BB, { useInspiration: true }, r)).toMatchObject({ mode: 'normal', canceled: true, dice: 1 });
    expect(planRoll(chadwick(), BB, { useInspiration: true }, r).consumes.inspiration).toBe(false); // none to spend
  });

  it('ruling off (inspirationSkipsDeathSaves): a death save uses and spends it too', () => {
    const r = withRulings({ inspirationSkipsDeathSaves: false });
    const plan = planRoll(inspired(), DEATH, {}, r);
    expect([plan.mode, plan.consumes.inspiration]).toEqual(['advantage', true]);
    expect(rollD20(plan, d20s(4, 12)).detail).toBe('2d20↑ [4, 12]→[12] +2 (Insp spent)');
  });
});

describe('saves that fail without a roll', () => {
  it('STR and DEX saves while paralyzed, stunned, petrified or unconscious: total 0, nothing rolled, nothing offered', () => {
    const c = chadwick((ch) => { ch.combat.conditions = ['stunned', 'unconscious']; });
    const r = rollD20(planRoll(c, save('STR')), NO_DICE);
    expect(r).toMatchObject({ total: 0, d20s: [], passed: false, tag: 'AUTO-FAIL', tone: 'fail', detail: 'Auto-Fail STR Save (stunned, unconscious)', canLucky: false, canFavored: false });
    expect(rollBoosts(c, r)).toEqual({ favored: false, lucky: false });
    expect(() => applyLucky(r, c, d20s(20))).toThrow(CommandError);
    expect(() => applyFavored(r, rig([4, 4], [4, 4]))).toThrow(CommandError);
    expect(commit(c, r)).toEqual(c);
    expect(roll(c, save('CON'), 10).tag).toBe(''); // other saves are rolled
  });

  it('the oil cancels Paralyzed, so that save is rolled', () => {
    const c = chadwick((ch) => {
      ch.combat.conditions = ['paralyzed'];
      ch.combat.selfStates = ['oil-fom'];
    });
    expect(roll(c, save('DEX'), 10).total).toBe(16);
    expect(rollD20(planRoll(c, save('DEX'), {}, withRulings({ oilNegatesParalyzedAndRestrained: false })), NO_DICE).tag).toBe('AUTO-FAIL');
  });
});

describe('death saves', () => {
  const dying = (edit?: (c: Character) => void) =>
    chadwick((ch) => {
      ch.vitals.hp = 0;
      edit?.(ch);
    });

  it('natural 1: two failures (never more than three), no Favored, Lucky still offered', () => {
    const c = dying();
    const r = roll(c, DEATH, 1);
    expect(r).toMatchObject({ total: 3, natural1: true, tag: 'NAT 1 (2 FAILS)', tone: 'fail', detail: '1d20 [1] +2', canFavored: false, canLucky: true });
    expect(commit(c, r).vitals.deathSaves).toEqual({ successes: 0, failures: 2 });
    const two = dying((ch) => { ch.vitals.deathSaves = { successes: 1, failures: 2 }; });
    expect(commit(two, roll(two, DEATH, 1)).vitals.deathSaves).toEqual({ successes: 1, failures: 3 });
    expect(rollBoosts(c, r)).toEqual({ favored: false, lucky: true });
  });

  it('natural 20: 1 HP and every pip cleared', () => {
    const c = dying((ch) => { ch.vitals.deathSaves = { successes: 2, failures: 2 }; });
    const r = roll(c, DEATH, 20);
    expect(r).toMatchObject({ total: 22, natural20: true, critical: false, tag: 'NAT 20 -> 1 HP!', tone: 'crit', canFavored: false });
    const after = commit(c, r);
    expect(after.vitals.hp).toBe(1);
    expect(after.vitals.deathSaves).toEqual({ successes: 0, failures: 0 });
    // The old sheet never lowers HP here: rolled while standing, HP stays.
    const up = chadwick((ch) => { ch.vitals.hp = 30; });
    expect(commit(up, roll(up, DEATH, 20)).vitals.hp).toBe(30);
  });

  it('10 or more with the bonus is a success, less is a failure; the bonus is always written', () => {
    const c = dying();
    const pass = roll(c, DEATH, 8);
    expect(pass).toMatchObject({ total: 10, passed: true, tag: 'PASS DC 10', canFavored: false, canLucky: true });
    expect(commit(c, pass).vitals.deathSaves).toEqual({ successes: 1, failures: 0 });
    const fail = roll(c, DEATH, 7);
    expect(fail).toMatchObject({ total: 9, passed: false, tag: 'FAIL DC 10', canFavored: true });
    expect(commit(c, fail).vitals.deathSaves).toEqual({ successes: 0, failures: 1 });
    const full = dying((ch) => { ch.vitals.deathSaves = { successes: 3, failures: 0 }; });
    expect(commit(full, roll(full, DEATH, 15)).vitals.deathSaves).toEqual({ successes: 3, failures: 0 });
    const noBonus = dying((ch) => {
      ch.features = ch.features.filter((f) => f.id !== 'blessing-of-protection');
      ch.items = ch.items.filter((i) => i.id !== 'stone-of-good-luck');
    });
    expect(roll(noBonus, DEATH, 9)).toMatchObject({ total: 9, detail: '1d20 [9] +0', tag: 'FAIL DC 10' });
    expect(planRoll(noBonus, DEATH).title).toBe('Death Saving Throw (+0)');
  });

  it('never more than two dice, Bless is added, exhaustion 3 gives disadvantage', () => {
    const adv = dying((ch) => {
      ch.combat.rollMode = 'adv';
      ch.combat.concentration = 'bless';
    });
    const r = rollD20(planRoll(adv, DEATH), rig([20, 4], [20, 15], [4, 2]));
    expect(r).toMatchObject({ d20s: [4, 15], kept: 15, total: 19, detail: '2d20↑ [4, 15]→[15] +2 +2 Bless', tag: 'PASS DC 10' });
    const tired = dying((ch) => { ch.vitals.exhaustion = 3; });
    expect(roll(tired, DEATH, 16, 3)).toMatchObject({ kept: 3, total: 5, detail: '2d20↓ [16, 3]→[3] +2', tag: 'FAIL DC 10' });
  });

  it('Lucky and Favored change the total but leave the pips (the old sheet); the ruling off re-marks them', () => {
    const c = dying();
    const fail = roll(c, DEATH, 7);
    const marked = commit(c, fail);
    expect(marked.vitals.deathSaves).toEqual({ successes: 0, failures: 1 });

    const lucky = applyLucky(fail, marked, d20s(14));
    expect(lucky).toMatchObject({ title: 'Death Saving Throw (+2) (Lucky)', total: 16, tag: 'PASS DC 10', detail: 'Prev 9 vs Lucky d20[14]+2 = 16', canFavored: true, canLucky: false });
    const afterLucky = commit(marked, lucky);
    expect(afterLucky.vitals.deathSaves).toEqual({ successes: 0, failures: 1 });
    expect(pool(afterLucky, 'lucky').cur).toBe(2);

    const favored = applyFavored(fail, rig([4, 1], [4, 2]));
    expect(favored).toMatchObject({ title: 'Death Saving Throw (+2) + Favored', total: 12, tag: 'PASS DC 10', detail: '9 + 2d4[1+2]' });
    expect(commit(marked, favored).vitals.deathSaves).toEqual({ successes: 0, failures: 1 });
    // Still short of 10 after the 2d4: the tag names the feature instead.
    expect(applyFavored(roll(c, DEATH, 3), rig([4, 1], [4, 1]))).toMatchObject({ total: 7, passed: false, tag: '+2d4 SR' });
  });

  it('ruling off (luckyFavoredLeaveDeathSavePips): the pips follow the new total', () => {
    const r = withRulings({ luckyFavoredLeaveDeathSavePips: false });
    const c = dying((ch) => { ch.vitals.deathSaves = { successes: 1, failures: 0 }; });

    const fail = roll(c, DEATH, 7);
    const marked = commit(c, fail);
    expect(commit(marked, applyLucky(fail, marked, d20s(14), r)).vitals.deathSaves).toEqual({ successes: 2, failures: 0 });
    expect(commit(marked, applyLucky(fail, marked, d20s(3), r)).vitals.deathSaves).toEqual({ successes: 1, failures: 1 }); // still a failure
    expect(commit(marked, applyFavored(fail, rig([4, 1], [4, 2]), r)).vitals.deathSaves).toEqual({ successes: 2, failures: 0 });

    const nat1 = roll(c, DEATH, 1);
    const twoFails = commit(c, nat1);
    expect(twoFails.vitals.deathSaves).toEqual({ successes: 1, failures: 2 });
    expect(commit(twoFails, applyLucky(nat1, twoFails, d20s(12), r)).vitals.deathSaves).toEqual({ successes: 2, failures: 0 });
    const revived = commit(twoFails, applyLucky(nat1, twoFails, d20s(20), r));
    expect([revived.vitals.hp, revived.vitals.deathSaves]).toEqual([1, { successes: 0, failures: 0 }]);
  });
});

describe('Lucky', () => {
  it('on a save: one more d20, the better total stands, a point is spent', () => {
    const c = chadwick();
    const first = roll(c, save('WIS'), 4);
    expect(first).toMatchObject({ total: 11, canLucky: true, canFavored: true });
    const better = applyLucky(first, c, d20s(15));
    expect(better).toMatchObject({
      title: 'WIS Save (Lucky)',
      d20s: [4, 15],
      kept: 15,
      total: 22,
      tag: '2/3 LEFT',
      tone: 'crit',
      detail: 'Prev 11 vs Lucky d20[15]+7 = 22',
      canLucky: false,
      canFavored: true,
      boosts: [{ kind: 'lucky', sides: 20, rolls: [15] }],
    });
    expect(better.changes).toMatchObject({ spend: [{ pool: 'lucky', amount: 1 }], marks: null, inspiration: false, hidden: false });
    const worse = applyLucky(first, c, d20s(2));
    expect(worse).toMatchObject({ kept: 4, total: 11, detail: 'Prev 11 vs Lucky d20[2]+7 = 11' });
    expect(pool(commit(c, first, better), 'lucky').cur).toBe(2);
  });

  it('on a save with a DC: the tag says whether the better total passes', () => {
    const c = chadwick();
    const first = roll(c, save('CON', { versus: 'concentration', dc: 15 }), 3, 5);
    expect(first).toMatchObject({ total: 12, tag: 'FAIL DC 15' });
    expect(applyLucky(first, c, d20s(9))).toMatchObject({ total: 16, passed: true, tag: 'PASS DC 15', detail: 'Prev 12 vs Lucky d20[9]+7 = 16' });
    expect(applyLucky(first, c, d20s(6))).toMatchObject({ total: 13, passed: false, tag: '2/3 LEFT' });
  });

  it('on a roll with disadvantage: the best of all three dice counts (PHB p. 167)', () => {
    const c = chadwick((ch) => { ch.vitals.exhaustion = 3; });
    const first = roll(c, save('DEX'), 14, 6);
    expect(first).toMatchObject({ kept: 6, total: 12, tag: 'DISADV' });
    expect(applyLucky(first, c, d20s(9))).toMatchObject({ d20s: [14, 6, 9], kept: 14, total: 20, detail: '3-Die Lucky Choice [14, 6, 9] → [14]+6 = 20' });
    expect(applyLucky(first, c, d20s(19))).toMatchObject({ kept: 19, total: 25, detail: '3-Die Lucky Choice [14, 6, 19] → [19]+6 = 25' });
  });

  it('on a skill: Reliable Talent still applies to the die that is kept', () => {
    const c = atLevel(15);
    const first = roll(c, { kind: 'skill', skill: 'stealth' }, 3);
    expect(first).toMatchObject({ total: 26, canFavored: false, canLucky: true });
    expect(applyLucky(first, c, d20s(5))).toMatchObject({ kept: 5, used: 10, total: 26, detail: 'Prev 26 vs Lucky d20[5]→10 RT+16 = 26', tag: '2/3 LEFT' });
    expect(applyLucky(first, c, d20s(17))).toMatchObject({ kept: 17, used: 17, total: 33, detail: 'Prev 26 vs Lucky d20[17]+16 = 33' });
    const plain = chadwick();
    const low = roll(plain, { kind: 'skill', skill: 'stealth' }, 3);
    expect(applyLucky(low, plain, d20s(5))).toMatchObject({ used: 5, total: 16, detail: 'Prev 14 vs Lucky d20[5]+11 = 16' });
  });

  it('on an attack: a 20 is a critical hit, and Bless stays in the total', () => {
    const c = chadwick((ch) => { ch.combat.concentration = 'bless'; });
    const first = rollD20(planRoll(c, BB), rig([20, 7], [4, 3]));
    expect(first.total).toBe(18);
    expect(applyLucky(first, c, d20s(12))).toMatchObject({ total: 23, detail: 'Prev 18 vs Lucky d20[12]+11 = 23', critical: false });
    const crit = applyLucky(first, c, d20s(20));
    expect(crit).toMatchObject({ total: 31, critical: true, natural20: true, tag: 'LUCKY NAT 20!' });
    expect(damageButtonLabel(crit)).toBe('Roll CRIT 2× Dmg!');
    expect(planDamage(c, 'atk-bb', { afterRoll: crit }).crit).toBe(true);
    const miss = roll(chadwick(), BB, 1);
    expect(applyLucky(miss, chadwick(), d20s(9))).toMatchObject({ natural1: false, total: 17, tag: '2/3 LEFT' });
  });

  it('is refused without a point, on the mount, and a second time on the same roll', () => {
    const c = chadwick();
    const first = roll(c, save('WIS'), 4);
    const spent = chadwick((ch) => { pool(ch, 'lucky').cur = 0; });
    expect(() => applyLucky(first, spent, d20s(20))).toThrow('No luck points left.');
    expect(rollBoosts(spent, first).lucky).toBe(false);
    const once = applyLucky(first, c, d20s(15));
    expect(() => applyLucky(once, c, d20s(20))).toThrow(CommandError);
    const mountSave = roll(c, { kind: 'mount-save' }, 5);
    const mountAttack = rollD20(planRoll(c, { kind: 'mount-attack' }), rig([20, 5], [6, 1], [6, 1]));
    for (const mount of [mountSave, mountAttack]) {
      expect([mount.canLucky, mount.canFavored], mount.title).toEqual([false, false]);
      expect(() => applyLucky(mount, c, d20s(20)), mount.title).toThrow(CommandError);
    }
    const noFeat = chadwick((ch) => { ch.features = ch.features.filter((f) => f.id !== 'lucky'); });
    expect(() => applyLucky(roll(noFeat, save('WIS'), 4), noFeat, d20s(20))).toThrow(CommandError);
  });

  it('committing the roll and then its Lucky version changes nothing twice', () => {
    const c = chadwick((ch) => {
      ch.vitals.inspiration = true;
      ch.combat.selfStates = ['hidden'];
    });
    const first = roll(c, BB, 5, 6, 7);
    const afterFirst = commit(c, first);
    const lucky = applyLucky(first, afterFirst, d20s(18));
    const after = commit(afterFirst, lucky);
    expect(after.combat.economy.action).toBe(true);
    expect(after.vitals.inspiration).toBe(false);
    expect(pool(after, 'lucky').cur).toBe(2);
    expect({ ...after, resources: afterFirst.resources }).toEqual(afterFirst);
  });
});

describe('Favored by the Gods', () => {
  it('on a save: +2d4, one use; with a DC the tag says whether it now passes', () => {
    const c = chadwick();
    const first = roll(c, save('INT'), 5);
    const favored = applyFavored(first, rig([4, 3], [4, 4]));
    expect(favored).toMatchObject({
      title: 'INT Save + Favored',
      total: 14,
      tag: '+2d4 SR',
      tone: 'crit',
      detail: '7 + 2d4[3+4]',
      canFavored: false,
      extra: [{ label: 'Favored', rolls: [3, 4], total: 7 }],
      boosts: [{ kind: 'favored', sides: 4, rolls: [3, 4] }],
    });
    expect(pool(commit(c, first, favored), 'favored-by-the-gods').cur).toBe(0);
    const dc12 = roll(c, save('INT', { dc: 12 }), 5);
    expect(dc12.tag).toBe('FAIL DC 12');
    expect(applyFavored(dc12, rig([4, 3], [4, 4]))).toMatchObject({ total: 14, passed: true, tag: 'PASS DC 12' });
    expect(applyFavored(dc12, rig([4, 1], [4, 1]))).toMatchObject({ total: 9, passed: false, tag: '+2d4 SR' });
  });

  it('is offered on attacks, saves and failed death saves, never on checks or the mount', () => {
    const c = chadwick();
    expect(roll(c, BB, 5).canFavored).toBe(true);
    expect(roll(c, { kind: 'spell-attack' }, 5).canFavored).toBe(true);
    expect(roll(c, save('STR'), 5).canFavored).toBe(true);
    for (const ctx of [{ kind: 'skill', skill: 'stealth' }, { kind: 'tool', toolId: 'thieves-tools' }, { kind: 'initiative' }, { kind: 'ability', ability: 'CHA' }, { kind: 'mount-save' }] as RollContext[]) {
      const plan = planRoll(c, ctx);
      const r = rollD20(plan, d20s(...Array(plan.dice).fill(5)));
      expect(r.canFavored, ctx.kind).toBe(false);
      expect(() => applyFavored(r, rig([4, 1], [4, 1])), ctx.kind).toThrow(CommandError);
    }
  });

  it('is refused when he has no such feature, and committing it is refused when the use is gone', () => {
    const none = chadwick((ch) => { ch.features = ch.features.filter((f) => f.id !== 'favored-by-the-gods'); });
    const r = roll(none, save('INT'), 5);
    expect(rollBoosts(none, r).favored).toBe(false);
    expect(() => applyFavored(r, rig([4, 1], [4, 1]))).toThrow(CommandError);

    const c = chadwick((ch) => { pool(ch, 'favored-by-the-gods').cur = 0; });
    const first = roll(c, save('INT'), 5);
    expect(rollBoosts(c, first).favored).toBe(false);
    expect(() => commit(c, applyFavored(first, rig([4, 1], [4, 1])))).toThrow(CommandError);
  });

  it('then Lucky: the luck die is added to a total that keeps the 2d4', () => {
    const c = chadwick();
    const first = roll(c, save('INT'), 5);
    const favored = applyFavored(first, rig([4, 3], [4, 4]));
    expect(favored.canLucky).toBe(true);
    const both = applyLucky(favored, c, d20s(10));
    expect(both).toMatchObject({ title: 'INT Save + Favored (Lucky)', total: 19, detail: 'Prev 14 vs Lucky d20[10]+9 = 19', canLucky: false, canFavored: false });
    const after = commit(c, first, favored, both);
    expect([pool(after, 'lucky').cur, pool(after, 'favored-by-the-gods').cur]).toEqual([2, 0]);
  });

  it('brings the Lucky offer back even after Lucky was used (the old sheet); ruling off: it stays as it was', () => {
    const c = chadwick();
    const first = roll(c, save('INT'), 5);
    const lucky = applyLucky(first, c, d20s(8));
    expect(lucky.canLucky).toBe(false);
    expect(applyFavored(lucky, rig([4, 1], [4, 1])).canLucky).toBe(true);
    expect(applyFavored(lucky, rig([4, 1], [4, 1]), withRulings({ favoredAlwaysReoffersLucky: false })).canLucky).toBe(false);
    expect(applyFavored(first, rig([4, 1], [4, 1]), withRulings({ favoredAlwaysReoffersLucky: false })).canLucky).toBe(true);
  });
});

describe('Clockwork Amulet', () => {
  const armed = (edit?: (c: Character) => void) =>
    chadwick((ch) => {
      ch.combat.clockworkArmed = true;
      edit?.(ch);
    });

  it('armed and charged: the attack is a flat 10 with no die; the charge is spent and the amulet disarmed', () => {
    const c = armed();
    const plan = planRoll(c, BB);
    expect(plan).toMatchObject({ flat10: true, consumes: { clockworkCharge: true }, marks: 'action' });
    const r = rollD20(plan, NO_DICE);
    expect(r).toMatchObject({ d20s: [], kept: 10, used: 10, total: 18, tag: 'FLAT 10', tone: 'info', detail: 'Clockwork [10] +8', critical: false, canLucky: false, canFavored: true });
    const after = commit(c, r);
    expect([after.combat.clockworkArmed, pool(after, 'clockwork-amulet').cur, after.combat.economy.action]).toEqual([false, 0, true]);
    expect(damageButtonLabel(r)).toBe('Roll Damage');
  });

  it('only attack rolls use it, and only with a charge and the amulet worn', () => {
    for (const ctx of [save('DEX'), { kind: 'skill', skill: 'stealth' }, { kind: 'initiative' }, DEATH, { kind: 'mount-attack' }] as RollContext[]) {
      expect(planRoll(armed(), ctx).flat10, ctx.kind).toBe(false);
    }
    expect(planRoll(armed(), { kind: 'spell-attack' }).flat10).toBe(true);
    const empty = armed((ch) => { pool(ch, 'clockwork-amulet').cur = 0; });
    const plan = planRoll(empty, BB);
    expect(plan.flat10).toBe(false);
    expect(commit(empty, rollD20(plan, d20s(9))).combat.clockworkArmed).toBe(true);
    const bagged = armed((ch) => { ch.items.find((i) => i.id === 'clockwork-amulet')!.loc = { container: 'bag-of-holding' }; });
    expect(planRoll(bagged, BB).flat10).toBe(false);
    expect(planRoll(chadwick(), BB).flat10).toBe(false);
  });

  it('Bless is still added, and disadvantage is remembered: the damage after it gets no Sneak Attack', () => {
    const blessed = armed((ch) => { ch.combat.concentration = 'bless'; });
    expect(rollD20(planRoll(blessed, BB), rig([4, 2]))).toMatchObject({ total: 20, detail: 'Clockwork [10] +8 +2 Bless' });

    const poisoned = armed((ch) => { ch.combat.conditions = ['poisoned']; });
    const r = rollD20(planRoll(poisoned, BB), NO_DICE);
    expect(r).toMatchObject({ detail: 'Clockwork [10] +8 (Disadv: SA blocked)', pairedMode: 'disadvantage' });
    const cured = chadwick();
    expect(planDamage(cured, 'atk-bb', { afterRoll: r }).sneakAttack).toMatchObject({ eligible: false, reason: 'Disadvantage' });
    expect(planDamage(cured, 'atk-bb').sneakAttack.eligible).toBe(true);
  });

  it('the old sheet returns early: Hidden stays, Inspiration is not spent, a reaction attack and a spell attack mark nothing', () => {
    const c = armed((ch) => {
      ch.combat.selfStates = ['hidden'];
      ch.vitals.inspiration = true;
    });
    const r = rollD20(planRoll(c, BB), NO_DICE);
    expect(r.detail).toBe('Clockwork [10] +8');
    const after = commit(c, r);
    expect([after.combat.selfStates, after.vitals.inspiration, after.combat.economy.action]).toEqual([['hidden'], true, true]);
    expect(planRoll(c, OA).marks).toBeNull();
    expect(planRoll(c, { kind: 'spell-attack' }).marks).toBeNull();
    expect(r.pairedMode).toBe('advantage');
  });

  it('ruling off (clockworkAttackKeepsHiddenAndInspiration): it behaves like any other attack roll', () => {
    const rl = withRulings({ clockworkAttackKeepsHiddenAndInspiration: false });
    const c = armed((ch) => {
      ch.combat.selfStates = ['hidden'];
      ch.vitals.inspiration = true;
    });
    const r = rollD20(planRoll(c, BB, {}, rl), NO_DICE);
    expect(r.detail).toBe('Clockwork [10] +8 (Insp spent)');
    const after = commit(c, r);
    expect([after.combat.selfStates, after.vitals.inspiration]).toEqual([[], false]);
    expect(planRoll(c, OA, {}, rl).marks).toBe('reaction');
    expect(planRoll(c, { kind: 'spell-attack' }, {}, rl).marks).toBe('action');
  });

  it('no Lucky on a flat 10, until Favored is used on it (the old sheet); ruling off: never', () => {
    const c = armed();
    const r = rollD20(planRoll(c, BB), NO_DICE);
    expect(() => applyLucky(r, c, d20s(20))).toThrow(CommandError);
    const favored = applyFavored(r, rig([4, 2], [4, 2]));
    expect(favored).toMatchObject({ total: 22, canLucky: true });
    // The 10 stands in for the die: Lucky replaces it only when it is higher.
    expect(applyLucky(favored, c, d20s(15))).toMatchObject({ kept: 15, total: 27, detail: 'Prev 22 vs Lucky d20[15]+12 = 27' });
    expect(applyLucky(favored, c, d20s(4))).toMatchObject({ kept: 10, total: 22 });
    const strict = applyFavored(r, rig([4, 2], [4, 2]), withRulings({ favoredAlwaysReoffersLucky: false }));
    expect(strict.canLucky).toBe(false);
  });
});

describe('Steady Aim (ruling off: steadyAimLastsUntilNewTurn)', () => {
  it('the old sheet keeps Steady Aim after the attack; with the ruling off the attack roll ends it', () => {
    const c = chadwick((ch) => { ch.combat.selfStates = ['steady-aim']; });
    const legacy = planRoll(c, BB);
    expect(legacy.consumes.steadyAim).toBe(false);
    expect(commit(c, rollD20(legacy, d20s(1, 2, 3))).combat.selfStates).toEqual(['steady-aim']);
    const strict = planRoll(c, BB, {}, withRulings({ steadyAimLastsUntilNewTurn: false }));
    expect(strict.consumes.steadyAim).toBe(true);
    expect(commit(c, rollD20(strict, d20s(1, 2, 3))).combat.selfStates).toEqual([]);
  });
});

describe('the mount: rolls on its own', () => {
  const busy = () =>
    chadwick((ch) => {
      ch.combat.rollMode = 'disadv';
      ch.combat.conditions = ['poisoned'];
      ch.combat.concentration = 'bless';
      ch.vitals.inspiration = true;
      ch.vitals.exhaustion = 3;
      ch.combat.clockworkArmed = true;
    });

  it("its save ignores his modes, conditions, Bless, Inspiration and exhaustion, and changes nothing", () => {
    const c = busy();
    const r = roll(c, { kind: 'mount-save' }, 17);
    expect(r).toMatchObject({ d20s: [17], total: 21, tag: '', detail: '1d20 [17] +4', extra: [], canLucky: false, canFavored: false });
    expect(commit(c, r)).toEqual(c);
    expect(roll(c, { kind: 'mount-save', ability: 'CHA' }, 10).total).toBe(13);
  });

  it('its attack rolls the d20 and the damage together; a natural 20 is only tagged (the old sheet)', () => {
    const c = busy();
    const hit = rollD20(planRoll(c, { kind: 'mount-attack' }), rig([20, 12], [6, 6], [6, 5]));
    expect(hit).toMatchObject({ total: 18, tag: 'MOUNT', detail: '1d20[12]+6 → Hit deals 15 (6+5+4 B)', mountDamage: { rolls: [6, 5], flat: 4, total: 15, damageType: 'bludgeoning' } });
    expect(commit(c, hit)).toEqual(c);
    const crit = rollD20(planRoll(c, { kind: 'mount-attack' }), rig([20, 20], [6, 1], [6, 2]));
    expect(crit).toMatchObject({ total: 26, critical: true, tag: 'CRIT!', tone: 'crit', detail: '1d20[20]+6 → Hit deals 7 (1+2+4 B)' });
    expect(damageButtonLabel(crit)).toBeNull();
  });

  it('ruling off (mountCritKeepsNormalDice): a natural 20 doubles its dice', () => {
    const plan = planRoll(chadwick(), { kind: 'mount-attack' }, {}, withRulings({ mountCritKeepsNormalDice: false }));
    expect(rollD20(plan, rig([20, 20], [6, 1], [6, 2], [6, 3], [6, 4]))).toMatchObject({ detail: '1d20[20]+6 → Hit deals 14 (1+2+3+4+4 B)', mountDamage: { total: 14 } });
    expect(rollD20(plan, rig([20, 19], [6, 1], [6, 2])).mountDamage!.total).toBe(7);
  });

  it('ruling off (mountRollsIgnoreBless): Bless is added to its rolls', () => {
    const rl = withRulings({ mountRollsIgnoreBless: false });
    const c = chadwick((ch) => { ch.combat.concentration = 'bless'; });
    expect(rollD20(planRoll(c, { kind: 'mount-save' }, {}, rl), rig([20, 10], [4, 3]))).toMatchObject({ total: 17, detail: '1d20 [10] +4 +3 Bless' });
    expect(rollD20(planRoll(c, { kind: 'mount-attack' }, {}, rl), rig([20, 10], [4, 3], [6, 1], [6, 1])).total).toBe(19);
    expect(planRoll(c, { kind: 'mount-save' }).extraDice).toEqual([]);
  });
});

describe('damage: what doubles on a critical hit and what never does', () => {
  const dmg = (c: Character, id: string, opts: Parameters<typeof planDamage>[2], ...dice: Die[]): DamageResult => {
    const rng = rig(...dice);
    const r = rollDamage(planDamage(c, id, opts), rng);
    expect(rng.remaining(), 'dice left over').toBe(0);
    return r;
  };
  const d = (sides: number, ...faces: number[]): Die[] => faces.map((f): Die => [sides, f]);

  it('Booming Blade: weapon die, flat modifier, thunder rider, Sneak Attack', () => {
    const c = chadwick();
    const hit = dmg(c, 'atk-bb', {}, ...d(8, 3, 8), ...d(6, 6, 3, 3));
    expect(hit).toMatchObject({ title: '+1 Rapier + Boom. Blade Damage', total: 28, tag: 'DMG', tone: 'info', detail: '1d8[3] P + 5 + 1d8[8] BB Th + 3d6[6+3+3] SA' });
    const crit = dmg(c, 'atk-bb', { crit: true }, ...d(8, 1, 4, 4, 6), ...d(6, 3, 5, 4, 2, 1, 4));
    expect(crit).toMatchObject({ total: 39, tag: 'CRIT 2× DICE', tone: 'crit', detail: '2d8[1+4] P + 5 + 2d8[4+6] BB Th + 6d6[3+5+4+2+1+4] SA' });
    expect(crit.rolls.map((r) => r.rolls.length)).toEqual([2, 2, 6]);
  });

  it('War Caster attack: the movement dice never double; ruling off, they are a follow-up instead', () => {
    const c = chadwick();
    const crit = dmg(c, 'atk-oa', { crit: true }, ...d(8, 3, 7, 1, 8, 5, 8), ...d(6, 2, 5, 6, 5, 6, 5));
    expect(crit.detail).toBe('2d8[3+7] P + 5 + 2d8[1+8] BB Hit + 2d8[5+8] BB Move (no crit) + 6d6[2+5+6+5+6+5] SA');
    expect(crit.plan.followUps).toEqual([]);
    const strict = planDamage(c, 'atk-oa', { crit: true }, withRulings({ opportunityAttackAlwaysAddsMoveDice: false }));
    expect(strict.terms.map((t) => t.label)).toEqual(['P', 'BB Hit', 'SA']);
    expect(strict.followUps).toEqual(['booming-blade-move']);
  });

  it('Riposte: the superiority die doubles; Absorb Elements doubles and is used up by a melee hit only', () => {
    const lv11 = atLevel(11);
    const crit = dmg(lv11, 'atk-bm', { crit: true }, ...d(8, 1, 2, 3, 4), ...d(6, 1, 1, 1, 1, 1, 1, 1, 1));
    expect(crit.detail).toBe('2d8[1+2] P + 5 + 2d8[3+4] Sup + 8d6[1+1+1+1+1+1+1+1] SA');

    const absorbing = chadwick((ch) => {
      ch.combat.effects.push({ id: 'fx-absorb-elements', key: 'absorb-elements', sourceId: 'absorb-elements', duration: { kind: 'until-triggered' } });
      ch.combat.effects.push({ id: 'fx-death-ward', key: 'death-ward', sourceId: 'tattoo-death-ward', duration: { kind: 'hours', total: 8 } });
    });
    const melee = dmg(absorbing, 'atk-bb', { crit: true }, ...d(8, 1, 1, 1, 1), ...d(6, 1, 1, 1, 1, 1, 1), ...d(6, 4, 5));
    expect(melee.detail.endsWith(' + 2d6[4+5] Absorb')).toBe(true);
    expect(melee.plan.absorbRider).toBe(true);
    expect(commit(absorbing, melee).combat.effects.map((e) => e.key)).toEqual(['death-ward']);
    const ranged = dmg(absorbing, 'atk-dag', {}, ...d(4, 2));
    expect(ranged.detail).toBe('1d4[2] P + 4');
    expect(commit(absorbing, ranged).combat.effects).toHaveLength(2);
  });

  it('Mind Sliver: a save, never a crit, no riders, marks the Action; scales with the cantrip tier', () => {
    const c = chadwick((ch) => {
      ch.combat.critNext = true;
      ch.combat.targetStates = ['ally-5ft'];
      ch.attacks.find((a) => a.id === 'atk-ms')!.sneak = true;
      ch.combat.effects.push({ id: 'fx-absorb-elements', key: 'absorb-elements', sourceId: 'absorb-elements', duration: { kind: 'until-triggered' } });
    });
    const r = dmg(c, 'atk-ms', { crit: true }, ...d(6, 5, 3));
    expect(r).toMatchObject({ title: 'Mind Sliver (INT Save DC 14)', total: 8, tag: 'DC 14 INT', tone: 'info', detail: '2d6[5+3] Psychic (-1d4 next save)' });
    expect(r.plan).toMatchObject({ crit: false, save: { ability: 'INT', dc: 14 }, sneakAttack: { eligible: false }, absorbRider: false, paired: null });
    const after = commit(c, r);
    expect([after.combat.economy.action, after.combat.economy.sneakAttack, after.combat.critNext, after.combat.effects.length]).toEqual([true, false, true, 1]);
    expect(rollDamage(planDamage(atLevel(17), 'atk-ms'), rig(...d(6, 1, 2, 3, 4))).detail).toBe('4d6[1+2+3+4] Psychic (-1d4 next save)');
    expect(planDamage(atLevel(17), 'atk-ms').title).toBe('Mind Sliver (INT Save DC 17)');
  });

  it('Mind Sliver has a verbal component: refused inside Silence, nothing rolled, nothing changed', () => {
    const c = chadwick((ch) => { ch.combat.selfStates = ['silence']; });
    const plan = planDamage(c, 'atk-ms');
    expect(plan.blockedBy).toBe('Mind Sliver is Verbal-only — blocked inside Silence!');
    expect(() => rollDamage(plan, NO_DICE)).toThrow(plan.blockedBy!);
    expect(planDamage(c, 'atk-bb').blockedBy).toBeNull(); // Booming Blade is S, M
  });

  it('a critical hit comes from the paired natural 20, the dock button, or "crit next" (which is then used up)', () => {
    const c = chadwick();
    const nat20 = roll(c, BB, 20);
    expect(planDamage(c, 'atk-bb', { afterRoll: nat20 })).toMatchObject({ crit: true, paired: { title: '+1 Rapier + Boom. Blade' } });
    expect(planDamage(c, 'atk-bb', { afterRoll: roll(c, BB, 19) }).crit).toBe(false);
    expect(planDamage(c, 'atk-gfb', { afterRoll: nat20 })).toMatchObject({ crit: false, paired: null }); // another row's roll
    expect(planDamage(c, 'atk-bb', { afterRoll: roll(c, save('DEX'), 20) }).paired).toBeNull();
    expect(planDamage(c, 'atk-bb', { crit: true }).crit).toBe(true);
    const next = chadwick((ch) => { ch.combat.critNext = true; });
    const r = dmg(next, 'atk-dag', {}, ...d(4, 1, 2));
    expect(r).toMatchObject({ tag: 'CRIT 2× DICE', detail: '2d4[1+2] P + 4' });
    expect(commit(next, r).combat.critNext).toBe(false);
  });

  it('Sneak Attack goes by the attack roll that was made, else by how the roll would be made now', () => {
    const poisoned = chadwick((ch) => { ch.combat.conditions = ['poisoned']; });
    const withDis = roll(poisoned, BB, 9, 12);
    const cured = chadwick();
    expect(planDamage(cured, 'atk-bb', { afterRoll: withDis }).sneakAttack).toMatchObject({ eligible: false, reason: 'Disadvantage' });
    expect(planDamage(poisoned, 'atk-bb').sneakAttack.eligible).toBe(false);
    expect(planDamage(cured, 'atk-bb').sneakAttack).toMatchObject({ eligible: true, reason: 'Rakish Audacity' });

    const hidden = chadwick((ch) => { ch.combat.selfStates = ['hidden']; });
    const bowHit = roll(hidden, BOW, 4, 9, 15);
    const revealed = commit(hidden, bowHit);
    expect(revealed.combat.selfStates).toEqual([]);
    expect(planDamage(revealed, 'atk-bow', { afterRoll: bowHit }).sneakAttack).toMatchObject({ eligible: true, reason: 'Advantage' });
    expect(planDamage(revealed, 'atk-bow').sneakAttack.eligible).toBe(false); // no roll to go by: he is no longer hidden
    const sneak = dmg(revealed, 'atk-bow', { afterRoll: bowHit }, ...d(8, 7), ...d(6, 1, 4, 1));
    expect(sneak.detail).toBe('1d8[7] P + 4 + 3d6[1+4+1] SA');
    expect(commit(revealed, sneak).combat.economy.sneakAttack).toBe(true);
    expect(commit(revealed, dmg(revealed, 'atk-bow', {}, ...d(8, 7))).combat.economy.sneakAttack).toBe(false);
  });

  it('after Lucky or Favored the old dock forgot the advantage: no Sneak Attack from it; ruling off, it counts', () => {
    const hidden = chadwick((ch) => { ch.combat.selfStates = ['hidden']; });
    const bowHit = roll(hidden, BOW, 4, 9, 15);
    const c = commit(hidden, bowHit);
    const lucky = applyLucky(bowHit, c, d20s(16));
    const favored = applyFavored(bowHit, rig([4, 1], [4, 1]));
    expect([lucky.pairedMode, favored.pairedMode]).toEqual(['normal', 'normal']);
    expect(planDamage(c, 'atk-bow', { afterRoll: lucky }).sneakAttack.eligible).toBe(false);
    expect(planDamage(c, 'atk-bow', { afterRoll: favored }).sneakAttack.eligible).toBe(false);
    const keep = withRulings({ luckyFavoredForgetAdvantage: false });
    expect(planDamage(c, 'atk-bow', { afterRoll: applyLucky(bowHit, c, d20s(16), keep) }).sneakAttack).toMatchObject({ eligible: true, reason: 'Advantage' });
    expect(planDamage(c, 'atk-bow', { afterRoll: applyFavored(bowHit, rig([4, 1], [4, 1]), keep) }).sneakAttack.eligible).toBe(true);
    // Disadvantage is never forgotten.
    const dis = chadwick((ch) => { ch.combat.rollMode = 'disadv'; });
    expect(applyLucky(roll(dis, BB, 3, 4), dis, d20s(18)).pairedMode).toBe('disadvantage');
  });

  it('ruling off (sneakAttackNotLimitedPerTurn): no second Sneak Attack once it is marked used', () => {
    const used = chadwick((ch) => { ch.combat.economy.sneakAttack = true; });
    expect(planDamage(used, 'atk-bb').sneakAttack.eligible).toBe(true);
    expect(planDamage(used, 'atk-bb', {}, withRulings({ sneakAttackNotLimitedPerTurn: false })).sneakAttack.eligible).toBe(false);
  });

  it('custom rows: the formula is parsed, every die doubles, the flat part keeps the old wording', () => {
    const withRow = (custom: NonNullable<AttackEntry['custom']>, more: Partial<AttackEntry> = {}) => chadwick((ch) => { ch.attacks.push(customAttack(custom, more)); });

    // Dice in the formula: only what is written counts (no ability modifier is added), and no term has a label.
    const fire = withRow({ stat: 'STR', bonus: 0, damage: '1d8 + 2d6 Fire' });
    expect(dmg(fire, 'atk-custom', {}, ...d(8, 4), ...d(6, 3, 3))).toMatchObject({ title: 'Flame Tongue Damage', total: 10, detail: '1d8[4] + 2d6[3+3]' });
    expect(dmg(fire, 'atk-custom', { crit: true }, ...d(8, 4, 4), ...d(6, 3, 3, 3, 3)).detail).toBe('2d8[4+4] + 4d6[3+3+3+3]');
    // A signed number is the whole flat part; a negative one reads "- 1".
    expect(dmg(withRow({ stat: 'STR', bonus: 2, damage: '2d6+3' }), 'atk-custom', {}, ...d(6, 1, 2)).detail).toBe('2d6[1+2] + 3');
    expect(dmg(withRow({ stat: 'DEX', bonus: 0, damage: '1d8 - 1' }), 'atk-custom', {}, ...d(8, 4))).toMatchObject({ total: 3, detail: '1d8[4] - 1' });
    // Neither dice nor a signed number: 1d8 plus the ability modifier and the bonus.
    expect(dmg(withRow({ stat: 'DEX', bonus: 1, damage: 'slashing' }), 'atk-custom', {}, ...d(8, 4))).toMatchObject({ total: 9, detail: '1d8[4] + 5' });
    expect(dmg(withRow({ stat: 'STR', bonus: 0, damage: 'club' }), 'atk-custom', {}, ...d(8, 4))).toMatchObject({ total: 3, detail: '1d8[4] - 1' });
    // Subtracted dice roll nothing.
    expect(dmg(withRow({ stat: 'DEX', bonus: 0, damage: '1d8 - 1d4 + 2' }), 'atk-custom', {}, ...d(8, 5)).detail).toBe('1d8[5] + 2');
    // A flat of zero is not written.
    expect(dmg(withRow({ stat: 'INT', bonus: 0, damage: '1d10' }), 'atk-custom', {}, ...d(10, 7))).toMatchObject({ total: 7, detail: '1d10[7]' });

    // Sneak Attack on a custom melee row: Rakish Audacity, as on the built-in rows.
    const sneaky = withRow({ stat: 'DEX', bonus: 0, damage: '1d6' }, { sneak: true });
    expect(dmg(sneaky, 'atk-custom', {}, ...d(6, 2), ...d(6, 1, 1, 1)).detail).toBe('1d6[2] + 3d6[1+1+1] SA');
    const sneakyFlat = withRow({ stat: 'DEX', bonus: 0, damage: '1d6+4' }, { sneak: true });
    expect(dmg(sneakyFlat, 'atk-custom', {}, ...d(6, 2), ...d(6, 1, 1, 1)).detail).toBe('1d6[2] + 4 + 3d6[1+1+1] SA');

    // A custom save row: no attack roll, no ability modifier, but it is an ordinary damage roll.
    const saveRow = withRow({ stat: 'SAVE', bonus: 0, damage: '3d6' }, { kind: 'save' });
    expect(() => planRoll(saveRow, { kind: 'attack', attackId: 'atk-custom' })).toThrow(CommandError);
    expect(dmg(saveRow, 'atk-custom', {}, ...d(6, 1, 2, 3))).toMatchObject({ total: 6, tag: 'DMG', detail: '3d6[1+2+3]' });
    expect(planDamage(saveRow, 'atk-custom').save).toBeNull();
  });

  it('follow-ups: Booming Blade movement dice and Green-Flame splash, by cantrip tier, never doubled', () => {
    const c = chadwick();
    expect(planDamage(c, 'atk-bb', { crit: true }).followUps).toEqual(['booming-blade-move']);
    expect(planDamage(c, 'atk-gfb').followUps).toEqual(['green-flame-splash']);
    expect(planDamage(c, 'atk-bow').followUps).toEqual([]);
    expect([followUpLabel(c, 'booming-blade-move'), followUpLabel(c, 'green-flame-splash')]).toEqual(['+2d8 Moved!', '+1d8+3 Splash']);

    const move = rollFollowUp(c, 'booming-blade-move', rig(...d(8, 1, 7)));
    expect(move).toMatchObject({ kind: 'follow-up', title: 'Booming Blade Move Trigger', total: 8, tag: 'MOVED!', detail: '2d8[1+7] Thunder' });
    const splash = rollFollowUp(c, 'green-flame-splash', rig(...d(8, 2)));
    expect(splash).toMatchObject({ title: 'Green-Flame Secondary Splash', total: 5, tag: 'SPLASH', detail: '1d8[2] + 3 Fire (2nd foe in 5 ft)', flat: 3 });
    expect(commit(c, move, splash)).toEqual(c);

    const lv17 = atLevel(17);
    expect([followUpLabel(lv17, 'booming-blade-move'), followUpLabel(lv17, 'green-flame-splash')]).toEqual(['+4d8 Moved!', '+3d8+3 Splash']);
    // Below level 5 the splash is the modifier alone. The old button text then reads "++3" (legacy 2546); kept as it was.
    const lv4 = chadwick((ch) => { ch.level = 4; });
    expect(followUpLabel(lv4, 'green-flame-splash')).toBe('++3 Splash');
    expect(rollFollowUp(lv4, 'green-flame-splash', NO_DICE)).toMatchObject({ total: 3, detail: '3 Fire (2nd foe in 5 ft)' });
    expect(rollFollowUp(lv4, 'booming-blade-move', rig(...d(8, 6))).detail).toBe('1d8[6] Thunder');
  });
});

describe('hit dice', () => {
  const hurt = (edit?: (c: Character) => void) =>
    chadwick((ch) => {
      ch.vitals.hp = 40;
      edit?.(ch);
    });

  it('heals the die plus CON, never above the maximum, and takes the die', () => {
    const c = hurt();
    const r = rollHitDie(c, 'd8', rig([8, 5]));
    expect(r).toMatchObject({ kind: 'hit-die', die: 'd8', title: 'Short Rest Hit Die (d8)', total: 7, heal: 7, hpAfter: 47, left: 4, tag: 'HD HEAL', detail: '1d8[5] +2 CON → HP 47/70 (4d8 left)' });
    const after = commit(c, r);
    expect([after.vitals.hp, after.vitals.hitDice.d8.cur]).toEqual([47, 4]);
    const nearlyFull = hurt((ch) => { ch.vitals.hp = 68; });
    const capped = rollHitDie(nearlyFull, 'd10', rig([10, 9]));
    expect(capped).toMatchObject({ total: 11, hpAfter: 70, left: 0, detail: '1d10[9] +2 CON → HP 70/70 (0d10 left)' });
    expect(commit(nearlyFull, capped).vitals.hp).toBe(70);
    // Half maximum at exhaustion 4.
    const tired = hurt((ch) => {
      ch.vitals.exhaustion = 4;
      ch.vitals.hp = 33;
    });
    expect(rollHitDie(tired, 'd6', rig([6, 6])).detail).toBe('1d6[6] +2 CON → HP 35/35 (0d6 left)');
  });

  it('heals at least 1 (the old sheet); ruling off (hitDieHealsAtLeastOne): at least 0', () => {
    const frail = hurt((ch) => { ch.abilities.CON = 1; });
    expect(rollHitDie(frail, 'd8', rig([8, 3]))).toMatchObject({ total: 1, hpAfter: 41, detail: '1d8[3] -5 CON → HP 41/70 (4d8 left)' });
    expect(rollHitDie(frail, 'd8', rig([8, 3]), {}, withRulings({ hitDieHealsAtLeastOne: false }))).toMatchObject({ total: 0, hpAfter: 40 });
    expect(rollHitDie(frail, 'd8', rig([8, 8]))).toMatchObject({ total: 3 });
  });

  it('is refused when no die of that size is left; the fallback takes the first size that has one', () => {
    const c = hurt((ch) => { ch.vitals.hitDice.d10.cur = 0; });
    expect(() => rollHitDie(c, 'd10', NO_DICE)).toThrow('No d10 Hit Dice left!');
    expect(rollHitDie(c, 'd10', rig([8, 4]), { fallback: true })).toMatchObject({ die: 'd8', title: 'Short Rest Hit Die (d8)' });
    const none = hurt((ch) => {
      for (const die of ['d6', 'd8', 'd10'] as const) ch.vitals.hitDice[die].cur = 0;
    });
    expect(() => rollHitDie(none, 'd8', NO_DICE, { fallback: true })).toThrow(CommandError);
    const r = rollHitDie(hurt(), 'd6', rig([6, 1]));
    const spentSince = hurt((ch) => { ch.vitals.hitDice.d6.cur = 0; });
    expect(() => applyHitDie(spentSince, r)).toThrow(CommandError);
  });

  it('leaves death save pips alone (the old sheet); ruling off (healingKeepsDeathSavePips): healing clears them', () => {
    const c = hurt((ch) => { ch.vitals.deathSaves = { successes: 1, failures: 2 }; });
    const r = rollHitDie(c, 'd8', rig([8, 5]));
    expect(commit(c, r).vitals.deathSaves).toEqual({ successes: 1, failures: 2 });
    const cleared = produce(c, (draft) => applyHitDie(draft as Character, r, withRulings({ healingKeepsDeathSavePips: false })));
    expect(cleared.vitals.deathSaves).toEqual({ successes: 0, failures: 0 });
  });
});

describe('the pieces fit together', () => {
  it('rollEngine is the contract: nine functions', () => {
    expect(Object.keys(rollEngine).sort()).toEqual(
      ['applyFavored', 'applyLucky', 'evaluateRoll', 'planDamage', 'planRoll', 'rollD20', 'rollDamage', 'rollReceipt', 'stateSnapshot'].sort(),
    );
    const c = chadwick();
    const result = rollEngine.rollD20(rollEngine.planRoll(c, BB), d20s(11));
    expect(result.total).toBe(19);
    expect(rollEngine.evaluateRoll(c, BB).mode).toBe('normal');
  });

  it('results can be told apart, and each kind commits through the same door', () => {
    const c = chadwick((ch) => { ch.vitals.hp = 40; });
    const attack = roll(c, BB, 11);
    const damage = rollDamage(planDamage(c, 'atk-bb', { afterRoll: attack }), rig([8, 3], [8, 8], [6, 6], [6, 3], [6, 3]));
    const die = rollHitDie(c, 'd8', rig([8, 5]));
    const move = rollFollowUp(c, 'booming-blade-move', rig([8, 1], [8, 1]));
    expect([attack, damage, die, move].map((o) => [isD20Result(o), isDamageResult(o), isSimpleRoll(o)])).toEqual([
      [true, false, false],
      [false, true, false],
      [false, false, true],
      [false, false, true],
    ]);
    const after = commit(c, attack, damage, die, move);
    expect(after.combat.economy).toEqual({ action: true, bonus: false, reaction: false, sneakAttack: true });
    expect([after.vitals.hp, after.vitals.hitDice.d8.cur]).toEqual([47, 4]);
    // The same through the three direct functions.
    const direct = produce(c, (draft) => {
      applyRoll(draft as Character, attack);
      applyDamageRoll(draft as Character, damage);
      applyHitDie(draft as Character, die);
    });
    expect(direct).toEqual(after);
  });

  it('the dice pad rolls one loose die that changes nothing', () => {
    const c = chadwick();
    const r = rollQuickDie(100, rig([100, 73]));
    expect(r).toMatchObject({ kind: 'dice', title: 'Quick d100', total: 73, detail: '1d100[73]', tag: 'd100', tone: 'info' });
    expect(commit(c, r)).toEqual(c);
    expect(toLegacyDock(c, r)).toMatchObject({ receipt: '[ROLL] Quick d100: 73 (1d100[73] · d100) [HP 70/70 · AC 21 Cloak ON · Ring 5/5 · Sorc 2/2]', buttons: { damage: null, favored: false, lucky: false } });
  });

  it('rollKind sorts every context into the five kinds the old sheet told apart', () => {
    const kinds: [RollContext, string][] = [
      [BB, 'attack'],
      [{ kind: 'spell-attack' }, 'attack'],
      [save('DEX'), 'save'],
      [{ kind: 'skill', skill: 'stealth' }, 'check'],
      [{ kind: 'tool', toolId: 'thieves-tools' }, 'check'],
      [{ kind: 'ability', ability: 'STR' }, 'check'],
      [{ kind: 'initiative' }, 'check'],
      [DEATH, 'death-save'],
      [{ kind: 'mount-save' }, 'mount'],
      [{ kind: 'mount-attack' }, 'mount'],
    ];
    for (const [ctx, kind] of kinds) expect(rollKind(ctx), ctx.kind).toBe(kind);
  });

  it('the dock offers what the old one offered', () => {
    const c = chadwick();
    const attack = roll(c, BB, 11);
    const afterAttack = commit(c, attack);
    expect(toLegacyDock(afterAttack, attack).buttons).toEqual({ damage: 'Roll Damage', bbMove: null, gfbSplash: null, favored: true, lucky: true });
    const damage = rollDamage(planDamage(afterAttack, 'atk-bb', { afterRoll: attack }), rig([8, 3], [8, 8], [6, 6], [6, 3], [6, 3]));
    expect(toLegacyDock(afterAttack, damage).buttons).toEqual({ damage: null, bbMove: '+2d8 Moved!', gfbSplash: null, favored: false, lucky: false });
    const gfb = rollDamage(planDamage(afterAttack, 'atk-gfb'), rig([8, 3], [8, 8], [6, 6], [6, 3], [6, 3]));
    expect(toLegacyDock(afterAttack, gfb).buttons).toMatchObject({ bbMove: null, gfbSplash: '+1d8+3 Splash' });
  });
});
