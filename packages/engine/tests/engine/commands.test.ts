/**
 * Unit tests of the rules commands: the branches the recorded fixtures do not reach, the other
 * side of every ruling switch the commands read, refusals, and that nothing is tied to this one
 * character. The parity with the old sheet is in commands.parity.test.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMMANDS,
  RULES_COMMANDS,
  applyCommand,
  concentrationAlertText,
  makeCommands,
  pickSpellSource,
  planRingReload,
  planRingTopUp,
} from '../../src/character/engine/commands';
import { derive } from '../../src/character/engine/derive';
import { rngFromValues, valueForFace } from '../../src/character/engine/dice';
import { LEGACY_RULINGS, withRulings } from '../../src/character/engine/rulings';
import type { DamageResult, RollChanges, RollResult } from '../../src/character/engine/types';
import { carriedLoadLb, makeDefaultCharacter, parseCharacter, storedSpellLevels } from '../../src/character/model';
import type { Character, Item, Spell } from '../../src/character/model';
import { createSheetStore, memoryStorage } from '../../src/character/store';
import type { Command } from '../../src/character/store';

const C = COMMANDS;
const seed = (): Character => makeDefaultCharacter();
const ctx = (values: number[] = []) => ({ now: 0, rng: rngFromValues(values) });

/** Runs a command that must succeed. */
function run(c: Character, command: Command, dice: number[] = []) {
  const res = applyCommand(c, command, ctx(dice));
  if (!res.ok) throw new Error(`refused: ${res.error}`);
  return res;
}
/** Runs several commands in a row. */
function chain(c: Character, ...commands: Command[]): Character {
  return commands.reduce((cur, command) => run(cur, command).character, c);
}
/** Runs a command that must refuse; returns its message. */
function refusal(c: Character, command: Command): string {
  const res = applyCommand(c, command, ctx());
  expect(res.ok, 'the command should refuse').toBe(false);
  return res.ok ? '' : res.error;
}
const item = (c: Character, id: string): Item => c.items.find((i) => i.id === id)!;
const pool = (c: Character, id: string) => c.resources.find((r) => r.id === id)!;
const ring = (c: Character): Item => c.items.find((i) => i.storage)!;
const flags = (c: Character): string[] => c.combat.effects.map((e) => e.key);
const face = (n: number, sides: number): number => valueForFace(n, sides);
/** A copy that can be edited by hand (what a command returns is frozen). */
const thaw = (c: Character): Character => JSON.parse(JSON.stringify(c)) as Character;

afterEach(() => vi.restoreAllMocks());

describe('the contract', () => {
  it('implements every command of RulesCommands', () => {
    const names: (keyof typeof RULES_COMMANDS)[] = [
      'applyDamage', 'heal', 'setTempHp', 'useItem', 'castSpell', 'storeSpellInRing', 'secondWind', 'ravenQueenStep', 'spendHitDie',
      'toggleCondition', 'toggleSelfState', 'toggleTargetState', 'setCover', 'setExhaustion', 'setConcentration', 'setRollMode',
      'setMovementMode', 'toggleEconomy', 'newTurn', 'shortRest', 'longRest', 'setAbilityScore', 'setFightingStyle', 'applyLevel', 'commitRoll',
    ];
    for (const name of names) expect(typeof RULES_COMMANDS[name], name).toBe('function');
  });

  it('names each command after its factory', () => {
    expect(C.applyDamage({ amount: 1 }).name).toBe('applyDamage');
    expect(C.newTurn().name).toBe('newTurn');
    expect(C.longRest({}).name).toBe('longRest');
  });

  it('never touches Math.random or Date.now: dice and time come from the context', () => {
    const random = vi.spyOn(Math, 'random');
    const now = vi.spyOn(Date, 'now');
    let c = seed();
    c = chain(c, C.applyDamage({ amount: 40 }), C.toggleCondition({ id: 'poisoned' }), C.castSpell({ spell: 'shield', source: { kind: 'auto' } }));
    c = run(c, C.secondWind(), [0.5]).character;
    c = run(c, C.spendHitDie({ die: 'd8' }), [0.5]).character;
    c = run(c, C.useItem({ itemId: 'potion-of-healing' }), [0.1, 0.9]).character;
    c = chain(c, C.newTurn(), C.shortRest(), C.longRest({}), C.applyLevel({ level: 11 }));
    expect(random).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
    expect(parseCharacter(c).ok).toBe(true);
  });

  it('leaves the Character it was given unchanged', () => {
    const before = seed();
    const copy = JSON.stringify(before);
    run(before, C.applyDamage({ amount: 12 }));
    run(before, C.applyLevel({ level: 17 }));
    expect(JSON.stringify(before)).toBe(copy);
  });
});

describe('damage', () => {
  it('rounds down at each step: 37 is 18 at half and 9 at a quarter; 5 is 1 at a quarter', () => {
    expect(run(seed(), C.applyDamage({ amount: 37, mode: 'half' })).character.vitals.hp).toBe(52);
    expect(run(seed(), C.applyDamage({ amount: 37, mode: 'quarter' })).character.vitals.hp).toBe(61);
    expect(run(seed(), C.applyDamage({ amount: 5, mode: 'quarter' })).character.vitals.hp).toBe(69);
  });

  it('does nothing and logs nothing for 0 damage', () => {
    const res = run(seed(), C.applyDamage({ amount: 0 }));
    expect(res.text).toBeNull();
    expect(res.character).toEqual(seed());
  });

  it('Death Ward: 0 becomes 1, the ward ends, and the Cloak stays on (§7.7)', () => {
    const warded = run(seed(), C.toggleEffect({ key: 'death-ward' })).character;
    const res = run(warded, C.applyDamage({ amount: 500 }));
    expect(res.text).toBe('DEATH WARD TRIGGERED! Dropped to 1 HP instead of 0!');
    expect(res.character.vitals.hp).toBe(1);
    expect(flags(res.character)).toEqual([]);
    expect(res.character.combat.cloakOn).toBe(true);
  });

  it('Death Ward with the other ruling: the damage switches the Cloak off as any damage does', () => {
    const strict = makeCommands(withRulings({ deathWardTriggerLeavesCloakOn: false }));
    const warded = run(seed(), C.toggleEffect({ key: 'death-ward' })).character;
    expect(run(warded, strict.applyDamage({ amount: 500 })).character.combat.cloakOn).toBe(false);
  });

  it('keeps the old quirk: at 0 HP a warded click of the damage button raises him to 1 even for 0 damage (legacy 4269)', () => {
    let c = run(seed(), C.applyDamage({ amount: 500 })).character;
    c = run(c, C.toggleEffect({ key: 'death-ward' })).character;
    expect(run(c, C.applyDamage({ amount: 0 })).character.vitals.hp).toBe(1);
  });

  it('asks for a concentration save at DC max(10, half the damage); the latest hit replaces the DC', () => {
    let c = run(seed(), C.setConcentration({ on: 'bless' })).character;
    c = run(c, C.applyDamage({ amount: 9 })).character;
    expect(c.combat.concentrationCheck).toEqual({ dc: 10, damage: 9 });
    c = run(c, C.applyDamage({ amount: 50, mode: 'half' })).character;
    expect(c.combat.concentrationCheck).toEqual({ dc: 12, damage: 25 });
    expect(concentrationAlertText(c)).toBe('Maintaining BLESS — CON Save DC 12 (took 25 dmg).');
  });

  it('"kept" clears the pending save and keeps the spell; "drop" ends both', () => {
    let c = chain(seed(), C.setConcentration({ on: 'bless' }), C.applyDamage({ amount: 30 }));
    const kept = run(c, C.keepConcentration());
    expect(kept.text).toBe('Concentration maintained!');
    expect(kept.character.combat.concentration).toBe('bless');
    expect(concentrationAlertText(kept.character)).toBeNull();
    const dropped = run(c, C.dropConcentration());
    expect(dropped.text).toBe('Concentration dropped');
    expect(dropped.character.combat.concentration).toBeNull();
    expect(concentrationAlertText(dropped.character)).toBeNull();
    c = run(c, C.setConcentration({ on: null })).character;
    expect(concentrationAlertText(c)).toBeNull();
  });

  it('asks for no save when he is not concentrating', () => {
    expect(run(seed(), C.applyDamage({ amount: 30 })).character.combat.concentrationCheck ?? null).toBeNull();
  });
});

describe('healing, hit dice, death saves', () => {
  const dying = (): Character => chain(seed(), C.applyDamage({ amount: 500 }), C.setDeathSaves({ successes: 1, failures: 2 }));

  it('heals up to the effective maximum, which exhaustion 4 halves', () => {
    const c = chain(seed(), C.setExhaustion({ level: 4 }), C.applyDamage({ amount: 20 }));
    expect(c.vitals.hp).toBe(15);
    expect(run(c, C.heal({ amount: 100 })).character.vitals.hp).toBe(35);
  });

  it('leaves the death save pips when he is healed (the old sheet), and clears them under the PHB ruling', () => {
    expect(run(dying(), C.heal({ amount: 5 })).character.vitals.deathSaves).toEqual({ successes: 1, failures: 2 });
    const phb = makeCommands(withRulings({ healingKeepsDeathSavePips: false }));
    expect(run(dying(), phb.heal({ amount: 5 })).character.vitals.deathSaves).toEqual({ successes: 0, failures: 0 });
    expect(run(dying(), phb.useItem({ itemId: 'potion-of-healing' }), [0, 0]).character.vitals.deathSaves).toEqual({ successes: 0, failures: 0 });
  });

  it('death saves: natural 20, natural 1, 10 or more, less than 10 (legacy 4330-4343)', () => {
    const nat20 = run(dying(), C.recordDeathSave({ d20: 20, total: 22 }));
    expect(nat20.text).toBe('NATURAL 20! You regain 1 HP immediately!');
    expect(nat20.character.vitals).toMatchObject({ hp: 1, deathSaves: { successes: 0, failures: 0 } });

    const fresh = chain(seed(), C.applyDamage({ amount: 500 }));
    expect(run(fresh, C.recordDeathSave({ d20: 1, total: 3 })).character.vitals.deathSaves).toEqual({ successes: 0, failures: 2 });
    // Two failures already: a natural 1 fills the third, never more than three.
    expect(run(dying(), C.recordDeathSave({ d20: 1, total: 3 })).character.vitals.deathSaves).toEqual({ successes: 1, failures: 3 });
    // The total decides, not the die: 8 + 2 is a success.
    expect(run(fresh, C.recordDeathSave({ d20: 8, total: 10 })).character.vitals.deathSaves).toEqual({ successes: 1, failures: 0 });
    expect(run(fresh, C.recordDeathSave({ d20: 7, total: 9 })).character.vitals.deathSaves).toEqual({ successes: 0, failures: 1 });
    expect(run(fresh, C.recordDeathSave({ d20: 7, total: 9 })).character.vitals.hp).toBe(0);
  });

  it('a hit die heals at least 1 in the old sheet, and at least 0 under the PHB ruling', () => {
    const frail = chain(seed(), C.setAbilityScore({ ability: 'CON', score: 1 }), C.applyDamage({ amount: 20 }));
    const hp = frail.vitals.hp;
    const old = run(frail, C.spendHitDie({ die: 'd8' }), [face(1, 8)]);
    expect(old.character.vitals.hp).toBe(hp + 1);
    expect(old.roll).toMatchObject({ kind: 'hit-die', total: 1, tag: 'HD HEAL' });
    const phb = makeCommands(withRulings({ hitDieHealsAtLeastOne: false }));
    expect(run(frail, phb.spendHitDie({ die: 'd8' }), [face(1, 8)]).character.vitals.hp).toBe(hp);
  });

  it('refuses a size that is spent, unless told to fall back to the next size that has dice', () => {
    let c = chain(seed(), C.applyDamage({ amount: 60 }));
    c = run(c, C.spendHitDie({ die: 'd10' }), [face(4, 10)]).character;
    expect(refusal(c, C.spendHitDie({ die: 'd10' }))).toBe('No d10 Hit Dice left!');
    const fell = run(c, C.spendHitDie({ die: 'd10', fallback: true }), [face(3, 8)]);
    expect(fell.roll?.title).toBe('Short Rest Hit Die (d8)');
    expect(fell.character.vitals.hitDice.d8.cur).toBe(4);
    let empty = c;
    for (const die of ['d8', 'd8', 'd8', 'd8', 'd8', 'd6'] as const) empty = run(empty, C.spendHitDie({ die }), [0]).character;
    expect(refusal(empty, C.spendHitDie({ die: 'd8', fallback: true }))).toBe('All Hit Dice spent (4-hr Trance restores half total HD)!');
  });

  it('takes a die that was thrown elsewhere instead of rolling', () => {
    const c = chain(seed(), C.applyDamage({ amount: 30 }));
    const res = run(c, C.spendHitDie({ die: 'd8', rolled: 7 }));
    expect(res.roll).toMatchObject({ total: 9, detail: '1d8[7] +2 CON → HP 49/70 (4d8 left)' });
  });

  it('Second Wind adds the Fighter level of the plan: +3 at level 11', () => {
    const c = chain(seed(), C.applyLevel({ level: 11 }), C.applyDamage({ amount: 50 }));
    const res = run(c, C.secondWind(), [face(6, 10)]);
    expect(res.roll).toMatchObject({ title: 'Second Wind (BA)', total: 9, detail: '1d10[6] + 3 → HP 73/114', tag: 'HEAL' });
    expect(res.character.combat.economy.bonus).toBe(true);
    expect(refusal(res.character, C.secondWind())).toBe('Second Wind spent (Short Rest to recharge)');
  });

  it('keeps typed hit points inside 0 and the effective maximum, and max HP at 1 or more', () => {
    expect(run(seed(), C.setHp({ hp: 999 })).text).toBeNull();
    expect(run(seed(), C.setHp({ hp: -4 })).character.vitals.hp).toBe(0);
    const c = run(seed(), C.setMaxHp({ maxHp: 40 })).character;
    expect(c.vitals).toMatchObject({ maxHp: 40, hp: 40 });
    expect(run(seed(), C.setTempHp({ amount: -3 })).text).toBeNull();
  });
});

describe('casting from a chosen source', () => {
  const inSilence = (c: Character = seed()): Character => run(c, C.toggleSelfState({ id: 'silence' })).character;

  it('a slot casting in Silence: Shield is cast with a rule warning (never blocked), Absorb Elements (no verbal component) is cast plainly', () => {
    const c = inSilence();
    // The old sheet refused (legacy 3266); guardrails warn and never block (tests/oracle/README.md).
    const shield = run(c, C.castSpell({ spell: 'shield', source: { kind: 'slot' } }));
    expect(shield.text).toBe('Cast Shield (Sorcerer Slots (1st): 1/2 left)');
    expect(shield.warnings?.map((w) => w.code)).toEqual(['verbal-in-silence']);
    expect(shield.warnings?.[0]?.source).toBe('PHB p. 275');
    const res = run(c, C.castSpell({ spell: 'absorb-elements', source: { kind: 'slot' } }));
    expect(res.text).toBe('Cast Absorb Elements (Sorcerer Slots (1st): 1/2 left)');
    expect(flags(res.character)).toEqual(['absorb-elements']);
    expect(res.character.combat.economy.reaction).toBe(true);
  });

  it('the Ring needs no components: Shield from the Ring works in Silence', () => {
    const res = run(inSilence(), C.castSpell({ spell: 'shield', source: { kind: 'ring', itemId: 'ring-of-spell-storing' } }));
    expect(res.text).toBe('Cast Shield from Ring (0 components! 4/5 left)');
    expect(ring(res.character).storage!.stored.map((s) => s.spell)).toEqual(['shield', 'shield', 'absorb-elements', 'bless']);
  });

  it('a spell whose components nobody wrote down counts as verbal, as in the old sheet (legacy 3266)', () => {
    const custom: Spell = { id: 'sleep', name: 'Sleep', level: 1, known: true, knownVia: null, castingTime: null, concentration: false, components: null, meta: null, ck: null, brief: null, detail: null };
    const c = inSilence({ ...seed(), spells: [...seed().spells, custom] });
    expect(run(c, C.castSpell({ spell: 'sleep', source: { kind: 'slot' } })).warnings?.map((w) => w.code)).toEqual(['verbal-in-silence']);
    // Out of Silence it is an action, like every list spell that is not a reaction (legacy 3553).
    const cast = run({ ...seed(), spells: [...seed().spells, custom] }, C.castSpell({ spell: 'sleep', source: { kind: 'slot' } }));
    expect(cast.character.combat.economy).toMatchObject({ action: true, reaction: false });
  });

  it('scrolls ignore Silence in the old sheet; under the other ruling a verbal scroll warns (never blocks)', () => {
    const source = { kind: 'scroll', itemId: 'spell-scroll-shield' } as const;
    expect(run(inSilence(), C.castSpell({ spell: 'shield', source })).character.combat.effects[0]?.key).toBe('shield-spell');
    const strict = makeCommands(withRulings({ scrollsIgnoreSilence: false }));
    const strictShield = applyCommand(inSilence(), strict.castSpell({ spell: 'shield', source }), ctx());
    expect(strictShield.ok && strictShield.warnings?.map((w) => w.code)).toEqual(['verbal-in-silence']);
    const absorb = { kind: 'scroll', itemId: 'spell-scroll-absorb-elements' } as const;
    expect(run(inSilence(), strict.castSpell({ spell: 'absorb-elements', source: absorb })).character.combat.effects[0]?.key).toBe('absorb-elements');
  });

  it('refuses a source that does not hold the spell or has none left', () => {
    const c = seed();
    expect(refusal(c, C.castSpell({ spell: 'guidance', source: { kind: 'slot' } }))).toBe('Guidance is not a spell cast with a slot (a cantrip, or not on the sheet).');
    expect(refusal(c, C.castSpell({ spell: 'death-ward', source: { kind: 'ring', itemId: 'ring-of-spell-storing' } }))).toBe('Ring of Spell Storing holds no Death Ward.');
    expect(refusal(c, C.castSpell({ spell: 'bless', source: { kind: 'scroll', itemId: 'spell-scroll-shield' } }))).toBe('Spell Scroll: Shield does not cast Bless.');
    const noSlots = chain(c, C.castSpell({ spell: 'shield', source: { kind: 'slot' } }), C.castSpell({ spell: 'shield', source: { kind: 'slot' } }));
    expect(refusal(noSlots, C.castSpell({ spell: 'shield', source: { kind: 'slot' } }))).toBe('No Sorcerer Slots (1st) left.');
    let scrolls = c;
    for (let i = 0; i < 2; i++) scrolls = run(scrolls, C.castSpell({ spell: 'bless', source: { kind: 'scroll', itemId: 'spell-scroll-bless' } })).character;
    expect(refusal(scrolls, C.castSpell({ spell: 'bless', source: { kind: 'scroll', itemId: 'spell-scroll-bless' } }))).toBe('No Bless scrolls left — scribe more (25 gp)!');
  });

  it('auto: the Ring while it holds the spell, then a slot, then the old "out of" message', () => {
    let c = seed();
    expect(pickSpellSource(c, 'shield')).toEqual({ kind: 'ring', itemId: 'ring-of-spell-storing' });
    const texts: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = run(c, C.castSpell({ spell: 'shield', source: { kind: 'auto' } }));
      texts.push(res.text!);
      c = res.character;
    }
    expect(texts).toEqual([
      'Cast Shield from Ring (0 components! 4/5 left)',
      'Cast Shield from Ring (0 components! 3/5 left)',
      'Cast Shield from Ring (0 components! 2/5 left)',
      'Cast Shield (Sorcerer Slots (1st): 1/2 left)',
      'Cast Shield (Sorcerer Slots (1st): 0/2 left)',
    ]);
    // The Ring still holds Absorb Elements and Bless: they are not Shield.
    expect(ring(c).storage!.stored.map((s) => s.spell)).toEqual(['absorb-elements', 'bless']);
    expect(pickSpellSource(c, 'shield')).toBeNull();
    expect(refusal(c, C.castSpell({ spell: 'shield', source: { kind: 'auto' } }))).toBe('Out of Ring & Sorcerer Slots (1st) — check Scribed Scrolls!');
  });

  it('casting a concentration spell starts concentration on it and drops a save pending for the old one', () => {
    let c = chain(seed(), C.setConcentration({ on: 'guidance' }), C.applyDamage({ amount: 30 }));
    expect(c.combat.concentrationCheck).toBeTruthy();
    c = run(c, C.castSpell({ spell: 'bless', source: { kind: 'auto' } })).character;
    expect(c.combat.concentration).toBe('bless');
    // The alert closes; the old page kept the DC for the next concentration save (pendingConcDc, legacy 4252).
    expect(concentrationAlertText(c)).toBeNull();
    expect(c.combat.concentrationCheck).toEqual({ dc: 15, damage: 30, dismissed: true });
    expect(c.combat.economy.action).toBe(true);
  });

  it('a tattoo cast as a spell takes its action and concentration; ticked off with useItem it only is used up', () => {
    const cast = run(seed(), C.castSpell({ spell: 'wall-of-force', source: { kind: 'item', itemId: 'tattoo-wall-of-force' } }));
    expect(cast.text).toBe('Cast Wall of Force from Spellwrought Tattoo: Wall of Force (0 left)');
    expect(cast.character.combat).toMatchObject({ concentration: 'wall-of-force', economy: { action: true } });
    expect(item(cast.character, 'tattoo-wall-of-force').qty).toBe(0);
    const ticked = run(seed(), C.useItem({ itemId: 'tattoo-wall-of-force' }));
    expect(ticked.character.combat).toMatchObject({ concentration: null, economy: { action: false } });
    expect(item(ticked.character, 'tattoo-wall-of-force').qty).toBe(0);
    expect(refusal(ticked.character, C.useItem({ itemId: 'tattoo-wall-of-force' }))).toBe('No Spellwrought Tattoo: Wall of Force left!');
  });

  it('Death Ward from its tattoo, either way, starts the 8-hour ward', () => {
    const viaCast = run(seed(), C.castSpell({ spell: 'death-ward', source: { kind: 'item', itemId: 'tattoo-death-ward' } })).character;
    expect(viaCast.combat.effects).toEqual([{ id: 'fx-death-ward', key: 'death-ward', sourceId: 'tattoo-death-ward', duration: { kind: 'hours', total: 8 } }]);
    const viaUse = run(seed(), C.useItem({ itemId: 'tattoo-death-ward' }));
    expect(viaUse.text).toBe('Death Ward Tattoo ACTIVE (8 hrs, drop to 1 HP instead of 0)!');
    expect(viaUse.character.combat.effects).toEqual(viaCast.combat.effects);
    expect(item(viaUse.character, 'tattoo-death-ward').qty).toBe(1);
  });

  it('an item that casts from its own charge spends the charge (Masque Charm)', () => {
    const res = run(seed(), C.castSpell({ spell: 'disguise-self', source: { kind: 'item', itemId: 'masque-charm' } }));
    expect(res.text).toBe('Cast Disguise Self from Masque Charm (0/1 left)');
    expect(pool(res.character, 'masque-charm').cur).toBe(0);
    expect(refusal(res.character, C.castSpell({ spell: 'disguise-self', source: { kind: 'item', itemId: 'masque-charm' } }))).toBe('Masque Charm: no uses left.');
  });

  describe('the Ring holding a 4th-level spell (§7.14)', () => {
    const upgraded = (): Character => {
      const c = seed();
      ring(c).storage!.stored = [
        { spell: 'greater-invisibility', name: 'Greater Invisibility', level: 4 },
        { spell: 'shield', name: 'Shield', level: 1 },
      ];
      return c;
    };
    const source = { kind: 'ring', itemId: 'ring-of-spell-storing' } as const;

    it('old sheet: every casting takes 1 level, so the 4th-level spell stays at 3', () => {
      const res = run(upgraded(), C.castSpell({ spell: 'greater-invisibility', source }));
      expect(res.text).toBe('Cast Greater Invisibility from Ring (0 components! 4/5 left)');
      expect(ring(res.character).storage!.stored).toEqual([
        { spell: 'greater-invisibility', name: 'Greater Invisibility', level: 3 },
        { spell: 'shield', name: 'Shield', level: 1 },
      ]);
    });

    it('other ruling: the stored spell leaves the Ring at its own level', () => {
      const strict = makeCommands(withRulings({ ringCastCostsOneLevel: false }));
      const res = run(upgraded(), strict.castSpell({ spell: 'greater-invisibility', source }));
      expect(res.text).toBe('Cast Greater Invisibility from Ring (0 components! 1/5 left)');
      expect(ring(res.character).storage!.stored).toEqual([{ spell: 'shield', name: 'Shield', level: 1 }]);
    });
  });
});

describe('the Ring of Spell Storing', () => {
  const emptied = (n: number): Character => {
    const c = seed();
    ring(c).storage!.stored = ring(c).storage!.stored.slice(0, 5 - n);
    return c;
  };

  it('stores a spell from one of his slots; what does not fit is stored anyway (the registry warns)', () => {
    const res = run(emptied(2), C.storeSpellInRing({ itemId: 'ring-of-spell-storing', spell: 'bless', level: 1, fromSlot: true }));
    expect(res.text).toBe('Stored Bless (level 1) in Ring of Spell Storing: 4/5 levels · Sorcerer Slots (1st): 1/2 left.');
    // Guardrails warn, they never block: a sixth level, a spell below its level and a cantrip go in.
    expect(storedSpellLevels(ring(run(seed(), C.storeSpellInRing({ itemId: 'ring-of-spell-storing', spell: 'shield', level: 1, fromSlot: false })).character))).toBe(6);
    expect(ring(run(emptied(1), C.storeSpellInRing({ itemId: 'ring-of-spell-storing', spell: 'wall-of-force', level: 1, fromSlot: false })).character).storage!.stored.at(-1)).toMatchObject({ spell: 'wall-of-force', level: 1 });
    expect(ring(run(emptied(1), C.storeSpellInRing({ itemId: 'ring-of-spell-storing', spell: 'guidance', level: 1, fromSlot: false })).character).storage!.stored.at(-1)).toMatchObject({ spell: 'guidance' });
    expect(refusal(emptied(3), C.storeSpellInRing({ itemId: 'ring-of-spell-storing', spell: 'shield', level: 2, fromSlot: true }))).toBe('No spell slot of level 2 or higher left.');
    // Someone else can cast a higher spell into it: no slot of his is spent.
    const gift = run(emptied(5), C.storeSpellInRing({ itemId: 'ring-of-spell-storing', spell: 'greater-invisibility', level: 4, fromSlot: false })).character;
    expect(ring(gift).storage!.stored).toEqual([{ spell: 'greater-invisibility', name: 'Greater Invisibility', level: 4 }]);
    expect(pool(gift, 'sorcerer-slots-1').cur).toBe(2);
  });

  it('reload: fills the free levels with the first leveled spell of his list, or with what is named', () => {
    expect(planRingReload(emptied(3))).toEqual([
      { spell: 'shield', level: 1 },
      { spell: 'shield', level: 1 },
      { spell: 'shield', level: 1 },
    ]);
    const auto = run(emptied(3), C.reloadRing({}));
    expect(auto.text).toBe('Ring of Spell Storing reloaded (5/5)!');
    expect(storedSpellLevels(ring(auto.character))).toBe(5);
    const named = run(emptied(3), C.reloadRing({ spells: [{ spell: 'bless', level: 1 }, { spell: 'absorb-elements', level: 1 }] })).character;
    expect(ring(named).storage!.stored.map((s) => s.spell)).toEqual(['shield', 'shield', 'bless', 'absorb-elements']);
    expect(run(seed(), C.reloadRing({})).text).toBeNull();
    expect(storedSpellLevels(ring(run(emptied(1), C.reloadRing({ spells: [{ spell: 'shield', level: 1 }, { spell: 'shield', level: 1 }] })).character))).toBe(6);
  });

  it('Long Rest: unused slots go into the Ring while there is room, then the slots come back', () => {
    expect(planRingTopUp(emptied(1))).toEqual([{ spell: 'shield', level: 1 }]);
    expect(planRingTopUp(seed())).toEqual([]);
    const c = run(emptied(3), C.longRest({})).character;
    expect(storedSpellLevels(ring(c))).toBe(4);
    expect(pool(c, 'sorcerer-slots-1').cur).toBe(2);
    // A slot he used is not there to store.
    const oneLeft = chain(emptied(3), C.castSpell({ spell: 'shield', source: { kind: 'slot' } }), C.longRest({}));
    expect(storedSpellLevels(ring(oneLeft))).toBe(3);
  });

  it('Long Rest with the spells named: those go in; an empty list stores nothing; too many is refused', () => {
    const named = run(emptied(3), C.longRest({ storeUnusedSlots: [{ spell: 'bless', level: 1 }, { spell: 'absorb-elements', level: 1 }] })).character;
    expect(ring(named).storage!.stored.map((s) => s.spell)).toEqual(['shield', 'shield', 'bless', 'absorb-elements']);
    expect(storedSpellLevels(ring(run(emptied(3), C.longRest({ storeUnusedSlots: [] })).character))).toBe(2);
    const three = [1, 2, 3].map(() => ({ spell: 'shield', level: 1 }));
    expect(refusal(emptied(3), C.longRest({ storeUnusedSlots: three }))).toBe('No spell slot of level 1 or higher left.');
  });
});

describe('items', () => {
  it('says what taking a thing out of the Bag costs; a thing with no place says nothing', () => {
    const hurt = run(seed(), C.applyDamage({ amount: 30 })).character;
    const bag = run(hurt, C.useItem({ itemId: 'potion-of-healing' }), [face(4, 4), face(4, 4)]);
    expect(bag.text).toBe('Potion of Healing: 10 (2d4[4+4] + 2 → HP 50/70 · 14 LEFT) · Bag of Holding (Campaign): 1 action to take out');
    const loose = run(hurt, C.useItem({ itemId: 'potion-of-superior-healing' }), Array(8).fill(face(2, 4)) as number[]);
    expect(loose.text).toBe('Potion of Superior Healing: 24 (8d4[2+2+2+2+2+2+2+2] + 8 → HP 64/70 · 0 LEFT)');
    expect(refusal(loose.character, C.useItem({ itemId: 'potion-of-superior-healing' }))).toBe('No Potion of Superior Healing left!');
  });

  it('a thing kept at a stash says so', () => {
    const c = seed();
    item(c, 'potion-of-healing').loc = { stash: 'waterdeep-stable' };
    expect(run(c, C.useItem({ itemId: 'potion-of-healing' }), [0, 0]).text).toMatch(/ · kept at Waterdeep stable, not on him$/);
  });

  it('the potion of invulnerability and the oil start their effect', () => {
    const potion = run(seed(), C.useItem({ itemId: 'potion-of-invulnerability' }));
    expect(potion.text).toBe('Potion of Invulnerability ACTIVE: Resist ALL damage for 1 min (10 rounds)!');
    expect(potion.character.combat.effects).toEqual([
      { id: 'fx-potion-of-invulnerability', key: 'potion-of-invulnerability', sourceId: 'potion-of-invulnerability', duration: { kind: 'rounds', total: 10, left: 10 } },
    ]);
    const oil = run(seed(), C.useItem({ itemId: 'oil-of-slipperiness' }));
    expect(oil.text).toBe('Oil of Slipperiness ACTIVE (8 hrs): Immune to Paralyzed, Restrained & Underwater penalties!');
    expect(oil.character.combat.selfStates).toEqual(['oil-fom']);
    const back = run(oil.character, C.unuseItem({ itemId: 'oil-of-slipperiness' }));
    expect(back.character.combat.selfStates).toEqual([]);
    expect(item(back.character, 'oil-of-slipperiness').qty).toBe(1);
  });

  it('a scroll used as an item is cast', () => {
    const res = run(seed(), C.useItem({ itemId: 'spell-scroll-bless' }));
    expect(res.text).toBe('Cast Bless from Spell Scroll! (1 left) · Bag of Holding (Campaign): 1 action to take out');
    expect(res.character.combat.concentration).toBe('bless');
  });

  it('anything else just loses one, and refuses at none', () => {
    const res = run(seed(), C.useItem({ itemId: 'arrows' }));
    expect(res.text).toBe('Used 1 Arrows (39 left) · Bag of Holding (Campaign): 1 action to take out');
    const c = seed();
    item(c, 'arrows').qty = 0;
    expect(refusal(c, C.useItem({ itemId: 'arrows' }))).toBe('No Arrows left!');
    expect(refusal(c, C.useItem({ itemId: 'nope' }))).toBe('No item with id "nope".');
  });

  it('shield doffed and held again is an item move, with the old toasts', () => {
    const doffed = run(seed(), C.setShieldHeld({}));
    expect(doffed.text).toBe('Sentinel Shield Doffed (-2 AC · 2H Longbow ready)');
    expect(item(doffed.character, 'sentinel-shield').loc).toEqual({ carried: true });
    expect(derive(doffed.character).ac.total.total).toBe(19);
    // Still on him: the load does not change.
    expect(carriedLoadLb(doffed.character)).toBe(carriedLoadLb(seed()));
    const held = run(doffed.character, C.setShieldHeld({}));
    expect(held.text).toBe('Sentinel Shield Equipped (+2 AC, 2d20↑ Init & Perc!)');
    expect(held.character).toEqual(seed());
    expect(run(seed(), C.setShieldHeld({ held: true })).text).toBeNull();
  });

  it('whatever is in the off hand makes room for the shield', () => {
    const c = thaw(run(seed(), C.setShieldHeld({ held: false })).character);
    item(c, 'silvered-dagger').loc = { slot: 'off-hand' };
    const held = run(c, C.setShieldHeld({ held: true })).character;
    expect(item(held, 'silvered-dagger').loc).toEqual({ carried: true });
    expect(item(held, 'sentinel-shield').loc).toEqual({ slot: 'off-hand' });
  });

  it('coins: a total per denomination; a new stack joins the others; none left means no stack', () => {
    const c = run(seed(), C.setCoins({ denomination: 'sp', qty: 45 })).character;
    const coins = c.items.filter((i) => i.coin).map((i) => [i.id, i.qty, i.loc]);
    expect(coins).toEqual([
      ['coins-pp', 150, { container: 'bag-of-holding' }],
      ['coins-gp', 25, { container: 'bag-of-holding' }],
      ['coins-sp', 45, { container: 'bag-of-holding' }],
    ]);
    expect(derive(c).load.totalGp).toBe(1529.5);
    const none = run(c, C.setCoins({ denomination: 'gp', qty: 0 })).character;
    expect(none.items.some((i) => i.id === 'coins-gp')).toBe(false);
    expect(run(c, C.addCoins({ denomination: 'gp', qty: -5 })).text).toBe('GP: 25 → 20.');
    expect(refusal(c, C.addCoins({ denomination: 'gp', qty: -26 }))).toBe('Only 25 gp left.');
  });

  it('scribing a scroll costs 25 gp, or 3 pp with 5 gp change (legacy 4551-4553)', () => {
    const one = run(seed(), C.scribeScroll({ spell: 'shield' }));
    expect(one.text).toBe('Scribed Shield scroll (-25 gp)');
    expect(item(one.character, 'spell-scroll-shield').qty).toBe(7);
    expect(one.character.items.some((i) => i.id === 'coins-gp')).toBe(false);
    const two = run(one.character, C.scribeScroll({ spell: 'Absorb' })).character;
    expect(item(two, 'spell-scroll-absorb-elements').qty).toBe(5);
    expect(item(two, 'coins-pp').qty).toBe(147);
    expect(item(two, 'coins-gp').qty).toBe(5);
    // Short of coin it still scribes, takes nothing and warns (the old sheet refused: tests/oracle/README.md).
    const broke = chain(seed(), C.setCoins({ denomination: 'gp', qty: 24 }), C.setCoins({ denomination: 'pp', qty: 2 }));
    const unpaid = applyCommand(broke, C.scribeScroll({ spell: 'Shield' }), ctx());
    if (!unpaid.ok) throw new Error(unpaid.error);
    expect(unpaid.warnings?.[0]).toMatchObject({ code: 'scroll-cost-not-paid', source: 'XGtE p. 133' });
    expect(item(unpaid.character, 'coins-gp').qty).toBe(24);
    expect(item(unpaid.character, 'spell-scroll-shield').qty).toBe(7);
  });

  it('scrolls of every level cost what the XGtE p. 133 table says (the old sheet scribed 1st level only)', () => {
    const rich = run(seed(), C.setCoins({ denomination: 'pp', qty: 600 })).character;
    const wall = run(rich, C.scribeScroll({ spell: 'wall-of-force' }));
    expect(wall.text).toBe('Scribed Wall of Force scroll (level 5, 4 workweeks, -500 pp)');
    expect(item(wall.character, 'coins-pp').qty).toBe(100);
    const fresh = wall.character.items.find((i) => i.name === 'Spell Scroll: Wall of Force');
    expect(fresh).toMatchObject({ rarity: 'rare', note: '5th level' });
  });

  it('a scroll of a spell he has no scroll of yet is a new item beside the other scrolls', () => {
    const c = run(seed(), C.scribeScroll({ spell: 'Feather Fall' })).character;
    const at = c.items.findIndex((i) => i.id === 'spell-scroll-feather-fall');
    expect(c.items[at - 1]!.id).toBe('spell-scroll-bless');
    expect(c.items[at]).toMatchObject({ name: 'Spell Scroll: Feather Fall', kind: 'scroll', qty: 1, loc: { container: 'bag-of-holding' }, effects: [] });
    expect(parseCharacter(c).ok).toBe(true);
  });
});

describe('conditions, states, switches', () => {
  it('Surprised with Alert is applied with a rule warning (the old sheet refused it; guardrails never block)', () => {
    const c = run(seed(), C.applyLevel({ level: 14 })).character;
    const res = applyCommand(c, C.toggleCondition({ id: 'surprised' }), ctx());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.character.combat.conditions).toEqual(['surprised']);
    expect(res.warnings?.map((w) => [w.code, w.source])).toEqual([['condition-immune', 'PHB p. 165']]);
    const plain = run(seed(), C.toggleCondition({ id: 'surprised' }));
    expect(plain.character.combat.conditions).toEqual(['surprised']);
    expect(plain.warnings ?? []).toEqual([]);
  });

  it('Paralyzed or Restrained under the oil is applied with a rule warning; under the other ruling with none (§7.4)', () => {
    const oiled = run(seed(), C.toggleSelfState({ id: 'oil-fom' })).character;
    const res = applyCommand(oiled, C.toggleCondition({ id: 'restrained' }), ctx());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.character.combat.conditions).toEqual(['restrained']);
    expect(res.warnings?.map((w) => [w.code, w.source])).toEqual([['condition-immune', 'DMG p. 184']]);
    expect(run(oiled, C.toggleCondition({ id: 'stunned' })).warnings ?? []).toEqual([]);
    const strict = makeCommands(withRulings({ oilNegatesParalyzedAndRestrained: false }));
    const loose = run(oiled, strict.toggleCondition({ id: 'paralyzed' }));
    expect(loose.character.combat.conditions).toEqual(['paralyzed']);
    expect(loose.warnings ?? []).toEqual([]);
  });

  it('a condition that suppresses the Cloak switches it off; Grappled only under the old ruling (§7.7)', () => {
    expect(run(seed(), C.toggleCondition({ id: 'grappled' })).character.combat.cloakOn).toBe(false);
    expect(run(seed(), C.toggleCondition({ id: 'prone' })).character.combat.cloakOn).toBe(true);
    const strict = makeCommands(withRulings({ grappledSuppressesCloak: false }));
    expect(run(seed(), strict.toggleCondition({ id: 'grappled' })).character.combat.cloakOn).toBe(true);
    // Taking the condition off does not switch the Cloak back on: New Turn does.
    const off = chain(seed(), C.toggleCondition({ id: 'grappled' }), C.toggleCondition({ id: 'grappled' }));
    expect(off.combat).toMatchObject({ conditions: [], cloakOn: false });
    expect(run(off, C.newTurn()).character.combat.cloakOn).toBe(true);
  });

  it('every incapacitating condition ends concentration and a pending save', () => {
    for (const id of ['incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'] as const) {
      const c = chain(seed(), C.setConcentration({ on: 'bless' }), C.applyDamage({ amount: 30 }));
      const res = run(c, C.toggleCondition({ id }));
      expect(res.text).toBe(`${id.toUpperCase()}: Concentration automatically dropped (PHB p. 203)!`);
      expect(res.character.combat.concentration).toBeNull();
      expect(concentrationAlertText(res.character)).toBeNull();
    }
    const calm = chain(seed(), C.setConcentration({ on: 'bless' }), C.toggleCondition({ id: 'frightened' }));
    expect(calm.combat.concentration).toBe('bless');
  });

  it('Steady Aim takes the bonus action, Dodging the action; a typed speed is cleared', () => {
    const c = seed();
    c.movement.speedOverride = "40'";
    const aimed = run(c, C.toggleSelfState({ id: 'steady-aim' })).character;
    expect(aimed.combat.economy).toMatchObject({ bonus: true, action: false });
    expect(aimed.movement.speedOverride).toBe('');
    expect(run(seed(), C.toggleSelfState({ id: 'dodging' })).character.combat.economy.action).toBe(true);
  });

  it('Mounted and the mount movement mode go together, both ways', () => {
    const viaState = run(seed(), C.toggleSelfState({ id: 'mounted' })).character;
    expect(viaState.movement.mode).toBe('mount');
    expect(run(viaState, C.toggleSelfState({ id: 'mounted' })).character.movement.mode).toBe('boots');
    const viaMode = run(seed(), C.setMovementMode({ mode: 'mount' })).character;
    expect(viaMode.combat.selfStates).toEqual(['mounted']);
    expect(run(viaMode, C.setMovementMode({ mode: 'foot' })).character.combat.selfStates).toEqual([]);
    expect(run(seed(), C.setMovementMode({ mode: 'boots' })).text).toBeNull();
  });

  it('the hand switches: Shield with its AC, "Resist ALL" as one switch for all three resistances', () => {
    const on = run(seed(), C.toggleEffect({ key: 'shield-spell' }));
    expect(on.text).toBe('Shield ON (+5 AC → 26)');
    expect(run(on.character, C.toggleEffect({ key: 'shield-spell' })).text).toBe('Shield OFF');
    const potion = run(seed(), C.useItem({ itemId: 'potion-of-invulnerability' })).character;
    expect(flags(run(potion, C.toggleEffect({ key: 'resistance-all-unknown' })).character)).toEqual([]);
    expect(flags(run(seed(), C.toggleEffect({ key: 'raven-queen-resistance' })).character)).toEqual(['resistance-all-unknown']);
    const anti = run(seed(), C.useItem({ itemId: 'antitoxin' })).character;
    expect(run(anti, C.toggleEffect({ key: 'antitoxin' })).text).toBe('Antitoxin 1-hr timer cleared');
  });

  it('Guidance is concentration on Guidance', () => {
    const on = run(seed(), C.toggleGuidance()).character;
    expect(on.combat.concentration).toBe('guidance');
    expect(run(on, C.toggleGuidance()).character.combat.concentration).toBeNull();
    // Picking another spell in the select ends it (legacy 4437).
    expect(run(on, C.setConcentration({ on: 'bless' })).character.combat.concentration).toBe('bless');
  });

  it('a command that changes nothing returns no text', () => {
    const c = seed();
    for (const command of [C.setCover({ cover: 0 }), C.setRollMode({ mode: 'normal' }), C.setExhaustion({ level: 0 }), C.setConcentration({ on: null }), C.setInspiration({ on: false }), C.setCloakOn({ on: true }), C.keepConcentration(), C.dropConcentration()]) {
      expect(run(c, command).text, command.name).toBeNull();
    }
  });

  it('the boots ruling cycles through its three values with the old toast', () => {
    const one = run(seed(), C.setBootsMode({}));
    expect(one.text).toBe("Shadow-Step Boots → Upgraded 50' Hover (50')");
    const two = run(one.character, C.setBootsMode({}));
    expect(two.text).toBe("Shadow-Step Boots → Strict DMG Reflavor (30')");
    expect(run(two.character, C.setBootsMode({})).character.movement.bootsMode).toBe('standard');
  });
});

describe('new turn and rests', () => {
  it('New Turn ends the one-minute potion too in the old sheet; under the other ruling it counts ten turns (§7.11)', () => {
    const drunk = chain(seed(), C.useItem({ itemId: 'potion-of-invulnerability' }), C.ravenQueenStep());
    expect(flags(drunk)).toEqual(['potion-of-invulnerability', 'raven-queen-resistance']);
    expect(flags(run(drunk, C.newTurn()).character)).toEqual([]);

    const strict = makeCommands(withRulings({ newTurnEndsAllResistance: false }));
    let c = run(drunk, strict.newTurn()).character;
    expect(c.combat.effects).toEqual([
      { id: 'fx-potion-of-invulnerability', key: 'potion-of-invulnerability', sourceId: 'potion-of-invulnerability', duration: { kind: 'rounds', total: 10, left: 9 } },
    ]);
    for (let i = 0; i < 8; i++) c = run(c, strict.newTurn()).character;
    expect(flags(c)).toEqual(['potion-of-invulnerability']);
    expect(flags(run(c, strict.newTurn()).character)).toEqual([]);
  });

  it('New Turn leaves the Absorb Elements rider, Death Ward and antitoxin', () => {
    const c = chain(seed(), C.toggleEffect({ key: 'absorb-elements' }), C.toggleEffect({ key: 'death-ward' }), C.toggleEffect({ key: 'antitoxin' }), C.toggleEffect({ key: 'shield-spell' }));
    expect(flags(run(c, C.newTurn()).character)).toEqual(['absorb-elements', 'death-ward', 'antitoxin']);
    expect(flags(run(c, C.shortRest()).character)).toEqual(['absorb-elements', 'death-ward', 'antitoxin']);
    expect(flags(run(c, C.longRest({})).character)).toEqual(['death-ward', 'antitoxin']);
  });

  it('the dawn and dusk items refill on a Long Rest in the old sheet, and wait for dawn and dusk otherwise (§7.14)', () => {
    const spent = thaw(chain(seed(), C.castSpell({ spell: 'disguise-self', source: { kind: 'item', itemId: 'masque-charm' } })));
    spent.resources.find((r) => r.id === 'clockwork-amulet')!.cur = 0;
    const old = run(spent, C.longRest({})).character;
    expect([pool(old, 'clockwork-amulet').cur, pool(old, 'masque-charm').cur]).toEqual([1, 1]);
    const strict = makeCommands(withRulings({ dawnDuskItemsRefillOnLongRest: false }));
    const dawn = run(spent, strict.longRest({})).character;
    expect([pool(dawn, 'clockwork-amulet').cur, pool(dawn, 'masque-charm').cur]).toEqual([0, 0]);
    expect(pool(dawn, 'lucky').cur).toBe(3);
  });

  it('a Long Rest keeps temp HP, Death Ward, antitoxin and conditions in the old sheet (§7.16)', () => {
    const c = chain(seed(), C.setTempHp({ amount: 6 }), C.toggleEffect({ key: 'death-ward' }), C.toggleEffect({ key: 'antitoxin' }), C.toggleCondition({ id: 'poisoned' }));
    const old = run(c, C.longRest({})).character;
    expect(old.vitals.temp).toBe(6);
    expect(flags(old)).toEqual(['death-ward', 'antitoxin']);
    expect(old.combat.conditions).toEqual(['poisoned']);
    // PHB p. 198: temp HP end; so does the one-hour antitoxin. The 8-hour ward outlasts his 4-hour trance.
    const phb = run(c, makeCommands(withRulings({ longRestKeepsTempHpAndEffects: false })).longRest({})).character;
    expect(phb.vitals.temp).toBe(0);
    expect(flags(phb)).toEqual(['death-ward']);
    expect(phb.combat.conditions).toEqual(['poisoned']);
  });

  it('a Long Rest gives back half his level in hit dice, the largest die first, and one level of exhaustion', () => {
    const c = seed();
    c.vitals.hitDice = { d8: { cur: 1, max: 5 }, d10: { cur: 0, max: 1 }, d6: { cur: 0, max: 1 } };
    c.vitals.exhaustion = 4;
    c.vitals.hp = 10;
    const rested = run(c, C.longRest({})).character;
    expect(rested.vitals.hitDice).toEqual({ d8: { cur: 3, max: 5 }, d10: { cur: 1, max: 1 }, d6: { cur: 0, max: 1 } });
    // Exhaustion 3 no longer halves max HP.
    expect(rested.vitals).toMatchObject({ exhaustion: 3, hp: 70 });
  });

  it('a Long Rest ends states but keeps the oil; it leaves the movement mode alone, as the old sheet did', () => {
    const c = chain(seed(), C.toggleSelfState({ id: 'oil-fom' }), C.setMovementMode({ mode: 'mount' }), C.toggleSelfState({ id: 'hidden' }), C.toggleTargetState({ id: 'ally-5ft' }));
    const rested = run(c, C.longRest({})).character;
    expect(rested.combat.selfStates).toEqual(['oil-fom']);
    expect(rested.combat.targetStates).toEqual([]);
    expect(rested.movement.mode).toBe('mount');
  });

  it('a Short Rest refills short-rest pools only', () => {
    const c = seed();
    for (const r of c.resources) r.cur = 0;
    const rested = run(c, C.shortRest()).character;
    expect(Object.fromEntries(rested.resources.map((r) => [r.id, r.cur]))).toEqual({
      'sorcerer-slots-1': 0, lucky: 0, 'raven-queen': 0, 'favored-by-the-gods': 1, 'second-wind': 1, 'clockwork-amulet': 0, 'masque-charm': 0,
    });
  });
});

describe('levels and the character', () => {
  it('up to 17 and back to 7 is the character he started as', () => {
    const up = run(seed(), C.applyLevel({ level: 17 })).character;
    expect(up).toMatchObject({ level: 17, abilities: { DEX: 20 }, vitals: { hp: 208, maxHp: 208 } });
    expect(up.resources.map((r) => r.id).slice(-2)).toEqual(['action-surge', 'superiority-dice']);
    // The Riposte row goes after the War Caster row, counting only the old sheet's rows (the plain Rapier and melee dagger rows are new).
    expect(up.attacks.map((a) => a.id)).toEqual(['atk-rapier', 'atk-bb', 'atk-gfb', 'atk-oa', 'atk-bm', 'atk-ms', 'atk-bow', 'atk-dag-melee', 'atk-dag']);
    expect(parseCharacter(up).ok).toBe(true);
    expect(run(up, C.applyLevel({ level: 7 })).character).toEqual(seed());
  });

  it('puts the features of a level where the old two lists had them: class features before the feats, feats before the gift', () => {
    const c = seed();
    c.features.splice(5, 0, { id: 'homebrew', name: 'Homebrew', source: { kind: 'custom', label: 'DM' }, ck: null, brief: '', detail: null, effects: [] });
    const ids = run(c, C.applyLevel({ level: 16 })).character.features.map((f) => f.id);
    expect(ids.slice(ids.indexOf('keen-senses'))).toEqual([
      'keen-senses', 'evasion', 'action-surge', 'battle-master', 'student-of-war', 'panache', 'reliable-talent',
      'elven-accuracy', 'resilient-wisdom', 'lucky', 'war-caster', 'alert', 'tough', 'blessing-of-protection', 'rewarded',
    ]);
    expect(ids).toContain('homebrew');
  });

  it('keeps a pool that already exists as it is, and refills the proficiency-bonus pool', () => {
    let c = run(seed(), C.applyLevel({ level: 11 })).character;
    c = chain(c, C.reactionAttack({ attackId: 'atk-bm' }), C.ravenQueenStep(), C.newTurn());
    expect([pool(c, 'superiority-dice').cur, pool(c, 'raven-queen').cur]).toEqual([3, 3]);
    c = run(c, C.applyLevel({ level: 13 })).character;
    expect([pool(c, 'superiority-dice').cur, pool(c, 'raven-queen').cur]).toEqual([3, 5]);
  });

  it('adjusts the row for his CON, keeps damage taken, and caps at the effective maximum', () => {
    const tough = chain(seed(), C.setAbilityScore({ ability: 'CON', score: 16 }), C.applyDamage({ amount: 10 }));
    expect(tough.vitals).toMatchObject({ maxHp: 77, hp: 67 });
    // Row 8 says 80 at CON 14; CON 16 adds 1 per level.
    expect(run(tough, C.applyLevel({ level: 8 })).character.vitals).toMatchObject({ maxHp: 88, hp: 78 });
    const worn = chain(seed(), C.setExhaustion({ level: 4 }));
    expect(run(worn, C.applyLevel({ level: 8 })).character.vitals).toMatchObject({ maxHp: 80, hp: 40 });
  });

  it('leaves a header line he wrote himself alone, and a DEX above 20', () => {
    const c = seed();
    c.identity.experienceLabel = 'Milestone';
    c.abilities.DEX = 22;
    const up = run(c, C.applyLevel({ level: 9 })).character;
    expect(up.identity.experienceLabel).toBe('Milestone');
    expect(up.abilities.DEX).toBe(22);
    expect(run(seed(), C.applyLevel({ level: 9 })).character.identity.experienceLabel).toBe('Lv 9 · Blessing of Protection');
  });

  it('clears a manual Sneak Attack number, as the old preset did', () => {
    const c = run(seed(), C.setSneakDice({ dice: 5 })).character;
    expect(c.settings.manual.sneakDiceOverride).toBe(5);
    expect(derive(c).sneakAttack.dice).toBe(5);
    expect(run(c, C.applyLevel({ level: 9 })).character.settings.manual.sneakDiceOverride).toBeNull();
    expect(run(c, C.setSneakDice({ dice: 3 })).character.settings.manual.sneakDiceOverride).toBeNull();
    expect(run(seed(), C.setSneakDice({ dice: 3 })).text).toBeNull();
  });

  it('a level that is not in the plan only sets the level and trims the proficiency-bonus pool (legacy 4616)', () => {
    const res = run(seed(), C.applyLevel({ level: 4 }));
    expect(res.text).toBe('Level 4: not in the plan, so only the level and proficiency bonus (+2) changed.');
    expect(res.character.level).toBe(4);
    expect(pool(res.character, 'raven-queen').cur).toBe(2);
    expect(res.character.vitals).toEqual(seed().vitals);
    expect(res.character.features).toEqual(seed().features);
  });

  it('a lower CON takes max HP and current HP down by the difference times his level', () => {
    const res = run(seed(), C.setAbilityScore({ ability: 'CON', score: 10 }));
    expect(res.text).toBe('CON 14 → 10 · Max HP 56');
    expect(res.character.vitals).toMatchObject({ maxHp: 56, hp: 56 });
    // An odd step that leaves the modifier where it was changes no hit points.
    expect(run(seed(), C.setAbilityScore({ ability: 'CON', score: 15 })).character.vitals.maxHp).toBe(70);
    expect(run(seed(), C.setAbilityScore({ ability: 'STR', score: 99 })).character.abilities.STR).toBe(30);
  });

  it('fighting style: Defense and back', () => {
    const def = run(seed(), C.setFightingStyle({ style: 'defense' }));
    expect(def.text).toBe('Fighting Style: Defense (+1 AC)');
    expect(derive(def.character).ac.total.total).toBe(22);
    expect(derive(def.character).senses.map((s) => s.sense)).toEqual(['darkvision']);
    const back = run(def.character, C.setFightingStyle({ style: 'blind-fighting' }));
    expect(back.text).toBe("Fighting Style: Blind Fighting (10' Blindsight)");
    expect(back.character).toEqual(seed());
  });

  it('proficiency switches cycle like the old bubbles', () => {
    let c = run(seed(), C.setSkillRank({ skill: 'athletics' })).character;
    expect(c.proficiencies.skills.athletics).toBe(1);
    c = chain(c, C.setSkillRank({ skill: 'athletics' }), C.setSkillRank({ skill: 'athletics' }));
    expect(c.proficiencies.skills.athletics).toBe(0);
    expect(run(seed(), C.setToolRank({ toolId: 'thieves-tools' })).character.proficiencies.tools[0]).toMatchObject({ id: 'thieves-tools', rank: 2 });
    expect(run(seed(), C.setSaveProficiency({ ability: 'DEX' })).character.proficiencies.saves).toEqual(['DEX', 'CON', 'WIS', 'CHA']);
    expect(run(seed(), C.setTranceTools({ tools: ["Navigator's Tools", "Tinker's Tools"] })).text).toBe("Swapped Trance Tools → Navigator's Tools & Tinker's Tools");
  });
});

describe('named actions and finished rolls', () => {
  it('Raven Queen: a use, the bonus action and resistance until his next turn', () => {
    const res = run(seed(), C.ravenQueenStep());
    expect(res.character.combat.effects).toEqual([
      { id: 'fx-raven-queen-resistance', key: 'raven-queen-resistance', sourceId: 'blessing-of-the-raven-queen', duration: { kind: 'until-next-turn' } },
    ]);
    expect(derive(res.character).resistances.some((r) => r.damage === 'all' && r.temporary)).toBe(true);
  });

  it('Riposte spends a superiority die and refuses when none is left', () => {
    let c = run(seed(), C.applyLevel({ level: 11 })).character;
    for (let i = 0; i < 4; i++) c = run(c, C.reactionAttack({ attackId: 'atk-bm' })).character;
    expect(pool(c, 'superiority-dice').cur).toBe(0);
    expect(refusal(c, C.reactionAttack({ attackId: 'atk-bm' }))).toBe('All 4d8 Superiority Dice spent (Short Rest to recharge)');
    // The War Caster attack costs only the reaction.
    expect(run(c, C.reactionAttack({ attackId: 'atk-oa' })).character.resources).toEqual(c.resources);
  });

  const noChanges: RollChanges = { inspiration: false, hidden: false, steadyAim: false, guidance: false, clockworkPool: null, marks: null, spend: [], deathSave: null };
  const roll = (changes: Partial<RollChanges>, extra: Partial<RollResult> = {}): RollResult =>
    ({ title: '+1 Rapier + Boom. Blade', total: 23, detail: '3d20↑ 2 [15] 5 +8', tag: '3d20↑ EA', changes: { ...noChanges, ...changes }, ...extra }) as RollResult;

  it('commitRoll applies what an attack roll used up: Inspiration, Hidden, the action', () => {
    const c = chain(seed(), C.setInspiration({ on: true }), C.toggleSelfState({ id: 'hidden' }));
    const res = run(c, C.commitRoll({ roll: roll({ inspiration: true, hidden: true, marks: 'action' }) }));
    expect(res.text).toBe('+1 Rapier + Boom. Blade: 23 (3d20↑ 2 [15] 5 +8 · 3d20↑ EA)');
    expect(res.kind).toBe('roll');
    expect(res.character.vitals.inspiration).toBe(false);
    expect(res.character.combat).toMatchObject({ selfStates: [], economy: { action: true, reaction: false } });
  });

  it('commitRoll: Guidance ends with the check it was used on; the Clockwork Amulet loses its charge', () => {
    const guided = run(seed(), C.toggleGuidance()).character;
    expect(run(guided, C.commitRoll({ roll: roll({ guidance: true }) })).character.combat.concentration).toBeNull();
    const armed = run(seed(), C.setClockworkArmed({ on: true })).character;
    const after = run(armed, C.commitRoll({ roll: roll({ clockworkPool: 'clockwork-amulet', marks: 'action' }) })).character;
    expect(after.combat.clockworkArmed).toBe(false);
    expect(pool(after, 'clockwork-amulet').cur).toBe(0);
  });

  it('commitRoll: Lucky and Favored spend their pool; a death save marks its pips or revives', () => {
    const spent = run(seed(), C.commitRoll({ roll: roll({ spend: [{ pool: 'lucky', amount: 1 }, { pool: 'favored-by-the-gods', amount: 1 }] }) })).character;
    expect([pool(spent, 'lucky').cur, pool(spent, 'favored-by-the-gods').cur]).toEqual([2, 0]);
    const down = chain(seed(), C.applyDamage({ amount: 500 }), C.setDeathSaves({ successes: 0, failures: 2 }));
    expect(run(down, C.commitRoll({ roll: roll({ deathSave: { successes: 1, failures: 0, revive: false } }) })).character.vitals.deathSaves).toEqual({ successes: 1, failures: 2 });
    expect(run(down, C.commitRoll({ roll: roll({ deathSave: { successes: 0, failures: 2, revive: false } }) })).character.vitals.deathSaves).toEqual({ successes: 0, failures: 3 });
    expect(run(down, C.commitRoll({ roll: roll({ deathSave: { successes: 0, failures: 0, revive: true } }) })).character.vitals).toMatchObject({ hp: 1, deathSaves: { successes: 0, failures: 0 } });
  });

  it('commitRoll with damage: Sneak Attack is marked, the Absorb rider and "crit next" are used up', () => {
    const c = chain(seed(), C.toggleEffect({ key: 'absorb-elements' }), C.setCritNext({ on: true }));
    const damage = { title: '+1 Rapier + Boom. Blade Damage', total: 31, detail: '1d8[7] P + 5', changes: { sneakAttack: true, absorb: true, critNext: true, marks: null } } as DamageResult;
    const paired = run(c, C.commitRoll({ roll: roll({ marks: 'action' }), damage }));
    expect(paired.text).toBe('+1 Rapier + Boom. Blade: 23 (3d20↑ 2 [15] 5 +8 · 3d20↑ EA) -> 31 dmg (1d8[7] P + 5)');
    expect(paired.character.combat).toMatchObject({ effects: [], critNext: false, economy: { sneakAttack: true, action: true } });
    expect(run(c, C.commitRoll({ damage })).text).toBe('+1 Rapier + Boom. Blade Damage: 31 dmg (1d8[7] P + 5)');
    expect(run(c, C.commitRoll({})).text).toBeNull();
  });
});

describe('through the store', () => {
  const fresh = () => createSheetStore({ storage: memoryStorage(), now: () => 5_000, rng: () => face(3, 4) });

  it('a dice command hands its dice back, logs one line, and undo takes both back', () => {
    const store = fresh();
    store.getState().dispatch(C.applyDamage({ amount: 30 }));
    const res = store.getState().dispatch(C.useItem({ itemId: 'potion-of-healing' }));
    expect(res).toMatchObject({ ok: true, roll: { kind: 'healing', total: 8, detail: '2d4[3+3] + 2 → HP 48/70' } });
    const log = store.getState().character.log;
    expect(log.map((l) => [l.command, l.kind])).toEqual([
      ['applyDamage', 'hp'],
      ['useItem', 'hp'],
    ]);
    expect(log[1]!.text).toMatch(/^Potion of Healing: 8 \(/);
    store.getState().undo();
    expect(store.getState().character.vitals.hp).toBe(40);
    expect(store.getState().character.items.find((i) => i.id === 'potion-of-healing')!.qty).toBe(15);
    expect(store.getState().character.log).toHaveLength(1);
  });

  it('a refusal changes nothing and logs nothing', () => {
    const store = fresh();
    const before = store.getState().character;
    const res = store.getState().dispatch(C.castSpell({ spell: 'death-ward', source: { kind: 'slot' } }));
    expect(res).toEqual({ ok: false, error: 'No spell slots for Death Ward.' });
    expect(store.getState().character).toBe(before);
    expect(store.getState().past).toHaveLength(0);
  });

  it('what a command leaves behind is a valid saved game', () => {
    const store = fresh();
    for (const command of [C.setConcentration({ on: 'bless' }), C.applyDamage({ amount: 20 }), C.applyLevel({ level: 12 }), C.scribeScroll({ spell: 'bless' }), C.longRest({})]) {
      expect(store.getState().dispatch(command).ok).toBe(true);
    }
    const saved = JSON.parse(JSON.stringify(store.getState().character)) as unknown;
    const parsed = parseCharacter(saved);
    expect(parsed.ok).toBe(true);
    // The pending concentration save survives a reload.
    store.getState().dispatch(C.setConcentration({ on: 'bless' }));
    store.getState().dispatch(C.applyDamage({ amount: 20 }));
    const again = parseCharacter(JSON.parse(JSON.stringify(store.getState().character)));
    expect(again.ok && again.character.combat.concentrationCheck).toEqual({ dc: 10, damage: 20 });
  });
});

describe('nothing is tied to this one character', () => {
  /** Someone else: no cloak, no ring, no trance, no Raven Queen, no fighter levels, other names. */
  const other = (): Character => {
    const c = seed();
    c.identity.name = 'Somebody Else';
    c.items = c.items.filter((i) => !['cloak-of-displacement', 'ring-of-spell-storing', 'sentinel-shield'].includes(i.id));
    c.features = c.features.filter((f) => !['trance', 'blessing-of-the-raven-queen', 'second-wind', 'uncanny-dodge'].includes(f.id));
    c.resources = c.resources.filter((r) => !['raven-queen', 'second-wind'].includes(r.id));
    c.resources.find((r) => r.id === 'sorcerer-slots-1')!.name = 'Wizard Slots (1st)';
    return c;
  };

  it('messages name what the character has', () => {
    const c = other();
    expect(run(c, C.applyDamage({ amount: 5 })).text).toBe('Took 5 dmg');
    expect(run(c, C.newTurn()).text).toBe('New Turn: tokens reset, 1-turn Aim/Dodge/Shield/Resist cleared');
    expect(run(c, C.longRest({})).text).toBe('Long Rest Complete: Full HP, slots/HD restored, -1 Exhaustion!');
    expect(run(c, C.shortRest()).text).toBe('Short Rest: Favored by the Gods restored!');
    expect(run(c, C.castSpell({ spell: 'shield', source: { kind: 'auto' } })).text).toBe('Cast Shield (Wizard Slots (1st): 1/2 left)');
    const silent = run(c, C.toggleSelfState({ id: 'silence' })).character;
    expect(run(silent, C.castSpell({ spell: 'shield', source: { kind: 'slot' } })).warnings?.[0]?.text).toBe(
      'Shield from Wizard Slots (1st) has a verbal component; inside Silence a spell with a verbal component cannot be cast.',
    );
    const dry = chain(c, C.castSpell({ spell: 'shield', source: { kind: 'auto' } }), C.castSpell({ spell: 'shield', source: { kind: 'auto' } }));
    expect(refusal(dry, C.castSpell({ spell: 'shield', source: { kind: 'auto' } }))).toBe('Out of Wizard Slots (1st) — check Scribed Scrolls!');
  });

  it('features he does not have are refused, not assumed', () => {
    const c = other();
    expect(refusal(c, C.secondWind())).toBe('No Second Wind feature.');
    expect(refusal(c, C.ravenQueenStep())).toBe('No Blessing of the Raven Queen.');
    expect(refusal(c, C.uncannyDodge())).toBe('No Uncanny Dodge.');
    expect(refusal(c, C.setShieldHeld({}))).toBe('No shield.');
    expect(refusal(c, C.reloadRing({}))).toBe('No spell-storing item.');
    expect(refusal(c, C.longRest({ storeUnusedSlots: [{ spell: 'shield', level: 1 }] }))).toBe('No spell-storing item to put the unused slots into.');
  });

  it('a level plan is data: another plan gives other features at other levels', () => {
    const plan = {
      features: [{ minLevel: 8, feature: { id: 'homebrew-8', name: 'Homebrew', source: { kind: 'class' as const, label: 'Any 8' }, ck: null, brief: '', detail: null, effects: [] } }],
      resources: [],
      attacks: [],
      expertise: null,
      baseConMod: 2,
    };
    const mine = makeCommands(LEGACY_RULINGS, plan);
    const up = run(seed(), mine.applyLevel({ level: 17 })).character;
    expect(up.features.some((f) => f.id === 'homebrew-8')).toBe(true);
    expect(up.features.some((f) => f.id === 'evasion')).toBe(false);
    expect(up.attacks.map((a) => a.id)).toEqual(seed().attacks.map((a) => a.id));
    expect(up.proficiencies.skills.deception).toBe(1);
    expect(run(up, mine.applyLevel({ level: 7 })).character.features.some((f) => f.id === 'homebrew-8')).toBe(false);
  });
});
