/**
 * Parity of the rules commands with the old sheet, on the recorded fixtures.
 *
 * 1. Transitions. For every recorded non-roll transition: the old sheet's click is turned into the
 *    matching command, run on migrateLegacyState(before.state) with the dice the old sheet drew,
 *    and the result is compared with migrateLegacyState(after.state) field by field, plus the
 *    toast, the concentration alert and the roll dock where the fixture records one.
 * 2. Cases. Each of the 161 recorded states lists the clicks that produced it from a fresh sheet.
 *    The same clicks are replayed as commands from the default state and compared the same way.
 * 3. Setups. The clicks before each transition, replayed the same way and compared with its
 *    `before` state, where they hold no dice.
 *
 * Every command goes through the registry (`runOn`), so the argument schemas are exercised too.
 *
 * Where the new model differs from the old one on purpose (docs/ARCHITECTURE.md, "Decisions"), the
 * comparison goes through the documented mapping, in `comparable` below:
 * - Timed effects (decision 8). The old flags shield / resist / absorb / deathWard / antitoxinOn
 *   are entries of `combat.effects` now, and the one old "resist" flag is three keys. Effects are
 *   compared as the set of old flags they stand for.
 * - The Ring (single sources of truth). The old Ring was a counter of levels; the new one holds
 *   named spells, and the migration can only guess which ones are left. The Ring is compared by
 *   its stored levels, and `migrationNotes` (where the migration reports that guess) is left out.
 * - `mount.summoned` has no field in the old state; the migration infers it. Left out here and
 *   checked on its own below.
 * - `combat.concentrationCheck` is new (the old alert was not part of the saved state). It is
 *   checked through the alert text.
 * - The log and `updatedAt` belong to the store, not to a command.
 */
import { describe, expect, it } from 'vitest';
import { concentrationAlertText } from '../../src/character/engine/commands';
import { rngFromValues } from '../../src/character/engine/dice';
import { TIMED_EFFECT_RULES } from '../../src/character/engine/derive/registry';
import { runOn } from '../../src/character/engine/registry';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { LegacyState } from '../../src/legacy/types';
import { SKILLS } from '../../src/character/model/catalog/rules';
import { storedSpellLevels } from '../../src/character/model/inventory';
import { LEGACY_SPELL_ROWS } from '../../src/character/model/templates';
import type { Character } from '../../src/character/model/types';
import type { CommandRoll } from '../../src/character/store/commands';
import { loadFixtures } from '../oracleLoader';
import type { OracleTransition } from '../oracleLoader';

const fixtures = loadFixtures();
const DEFAULT_STATE = fixtures.cases[0]!.state;

// --- the documented mapping -----------------------------------------------------------------------

/** The old flag a timed effect stands for. */
function legacyFlag(key: keyof typeof TIMED_EFFECT_RULES): string {
  if (TIMED_EFFECT_RULES[key].resistance === 'all') return 'resist';
  return { 'shield-spell': 'shield', 'absorb-elements': 'absorb', 'death-ward': 'deathWard', antitoxin: 'antitoxinOn' }[key as string] ?? key;
}

function comparable(character: Character): unknown {
  const c = JSON.parse(JSON.stringify(character)) as Character;
  const out = c as unknown as Record<string, unknown>;
  delete out.log;
  delete out.updatedAt;
  delete out.migrationNotes;
  const combat = c.combat as unknown as Record<string, unknown>;
  combat.effects = [...new Set(c.combat.effects.map((e) => legacyFlag(e.key)))].sort();
  delete combat.concentrationCheck;
  delete (c.mount as unknown as Record<string, unknown>).summoned;
  for (const item of c.items) {
    if (!item.storage) continue;
    (item.storage as unknown as Record<string, unknown>).stored = { levels: storedSpellLevels(item) };
  }
  return c;
}

// --- the old sheet's clicks as commands -----------------------------------------------------------

type Step = [string, ...unknown[]];
type Call = { name: string; args?: unknown };

const CONSUMABLE_ITEM: Record<string, string> = {
  'cs-peg': 'tattoo-find-greater-steed',
  'cs-wof': 'tattoo-wall-of-force',
  'cs-dw1': 'tattoo-death-ward',
  'cs-dw2': 'tattoo-death-ward',
  'cs-gr': 'tattoo-greater-restoration',
  'cs-inv': 'potion-of-invulnerability',
  'cs-sup': 'potion-of-superior-healing',
  'cs-oil': 'oil-of-slipperiness',
};
const SCROLL_ITEM: Record<string, [string, string]> = {
  shield: ['shield', 'spell-scroll-shield'],
  absorb: ['absorb-elements', 'spell-scroll-absorb-elements'],
  bless: ['bless', 'spell-scroll-bless'],
};
const REACTION: Record<string, Call> = {
  shield: { name: 'castSpell', args: { spell: 'shield', source: { kind: 'auto' } } },
  absorb: { name: 'castSpell', args: { spell: 'absorb-elements', source: { kind: 'auto' } } },
  ud: { name: 'uncannyDodge' },
  oa: { name: 'reactionAttack', args: { attackId: 'atk-oa' } },
  bm: { name: 'reactionAttack', args: { attackId: 'atk-bm' } },
};
const ECON: Record<string, string> = { action: 'action', ba: 'bonus', reaction: 'reaction', sneak: 'sneakAttack' };
const int = (v: unknown, fallback = 0): number => parseInt(String(v), 10) || fallback;
const attr = (selector: string): string => /="([^"]*)"/.exec(selector)?.[1] ?? '';

/** Clicks that throw dice the roll stage owns, or that the fixtures give no dice for in a setup. */
const ROLL_STEP = /data-atk-hit|data-atk-dmg|btnDock|btnRollLucky|btnRollFavored|data-roll-save|btnSave(Conc|Charm|Poison)|data-roll-sk|btnRollThieves|btnRollTrance|btnRollInit|btnRollSpellAtk|btnRollDeathSave|btnPeg/;
const DICE_STEP = /btnQuickPot|data-drink-sup|btnSecondWind|btnRollHd|btnBagHoly/;

class Replay {
  character: Character;
  hpDelta = '';
  /** Which rows of the old consumables list are ticked. */
  used: boolean[];
  texts: string[] = [];
  refusals: string[] = [];
  rolls: CommandRoll[] = [];
  private readonly start: LegacyState;
  private readonly rng: () => number;
  constructor(start: LegacyState, rng: () => number) {
    this.start = start;
    this.rng = rng;
    this.character = migrateLegacyState(start);
    this.used = start.consumables.map((c) => !!c.used);
  }

  calls(step: Step): Call[] {
    const [verb, target, value] = step as [string, unknown, unknown];
    const c = this.character;
    if (verb === 'level') return [{ name: 'applyLevel', args: { level: target } }];
    if (verb === 'key') return [];
    const sel = String(target);
    if (verb === 'fill') {
      if (sel === '#hpDelta') {
        this.hpDelta = String(value);
        return [];
      }
      if (sel === '#inpTempHp') return [{ name: 'setTempHp', args: { amount: Math.max(0, int(value)) } }];
      if (sel.startsWith('[data-inp-ab')) return [{ name: 'setAbilityScore', args: { ability: attr(sel), score: Math.max(1, Math.min(30, int(value, 10))) } }];
      if (sel === '#setAcMisc') return [{ name: 'setField', args: { path: ['settings', 'manual', 'acMisc'], value: int(value) } }];
      if (sel === '#setSneak') return [{ name: 'setSneakDice', args: { dice: Math.max(1, int(value, 3)) } }];
      if (/^#coin(CP|SP|EP|GP|PP)$/.test(sel)) return [{ name: 'setCoins', args: { denomination: sel.slice(5).toLowerCase(), qty: Math.max(0, int(value)) } }];
    }
    if (verb === 'select') {
      if (sel === '#selConc') return [{ name: 'setConcentration', args: { on: value === 'none' ? null : value } }];
      if (sel === '#selCover') return [{ name: 'setCover', args: { cover: int(value) } }];
      if (sel === '#selExhaustion') return [{ name: 'setExhaustion', args: { level: int(value) } }];
    }
    if (verb === 'click') {
      const amount = Math.max(0, int(this.hpDelta));
      switch (sel) {
        case '#btnDmg1':
          return [{ name: 'applyDamage', args: { amount } }];
        case '#btnDmgHalf':
          return [{ name: 'applyDamage', args: { amount, mode: 'half' } }];
        case '#btnDmgQtr':
          return [{ name: 'applyDamage', args: { amount, mode: 'quarter' } }];
        case '#btnHeal':
          return [{ name: 'heal', args: { amount } }];
        case '#btnDeathWardChip':
          return [{ name: 'toggleEffect', args: { key: 'death-ward' } }];
        case '#togResist':
          return [{ name: 'toggleEffect', args: { key: 'resistance-all-unknown' } }];
        case '#togAbsorb':
          return [{ name: 'toggleEffect', args: { key: 'absorb-elements' } }];
        case '#btnAcShield':
          return [{ name: 'toggleEffect', args: { key: 'shield-spell' } }];
        case '#btnQuickPot':
          return [{ name: 'useItem', args: { itemId: 'potion-of-healing' } }];
        case '[data-drink-sup]':
          return [{ name: 'useItem', args: { itemId: 'potion-of-superior-healing' } }];
        case '#btnSecondWind':
          return [{ name: 'secondWind' }];
        case '#btnRollHd':
          return [{ name: 'spendHitDie', args: { die: 'd8' } }];
        case '#btnRollHd10':
          return [{ name: 'spendHitDie', args: { die: 'd10' } }];
        case '#btnRollHd6':
          return [{ name: 'spendHitDie', args: { die: 'd6' } }];
        case '#btnRefillRing':
          return [{ name: 'reloadRing', args: {} }];
        case '#btnRavenTele':
          return [{ name: 'ravenQueenStep' }];
        case '#btnBagAnti':
          // The old button is a switch: with the timer running it clears the timer, else he drinks one.
          return c.combat.effects.some((e) => e.key === 'antitoxin')
            ? [{ name: 'toggleEffect', args: { key: 'antitoxin' } }]
            : [{ name: 'useItem', args: { itemId: 'antitoxin' } }];
        case '#btnBagHoly':
          return [{ name: 'useItem', args: { itemId: 'holy-water' } }];
        case '#btnSilvDec':
          return [{ name: 'useItem', args: { itemId: 'silvered-arrows' } }];
        case '#btnSilvInc':
          return [{ name: 'unuseItem', args: { itemId: 'silvered-arrows' } }];
        case '#btnNewTurn':
          return [{ name: 'newTurn' }];
        case '#btnShortRest':
          return [{ name: 'shortRest' }];
        case '#btnLongRest':
          return [{ name: 'longRest' }];
        case '#togShieldHeld':
          return [{ name: 'setShieldHeld', args: {} }];
        case '#btnInspiration':
          return [{ name: 'setInspiration', args: {} }];
        case '#btnGuidanceSkill':
          return [{ name: 'toggleGuidance' }];
        case '#togCloak':
          return [{ name: 'setCloakOn', args: {} }];
        case '#togSneak':
          return [{ name: 'setSneakAttackOn', args: {} }];
        case '#btnCritMode':
          return [{ name: 'setCritNext', args: {} }];
        case '#btnClockwork':
          return [{ name: 'setClockworkArmed', args: {} }];
        case '#btnOpenSettings':
          return [];
        case '#btnToggleStyle': {
          const style = c.features.find((f) => f.id === 'fighting-style')?.choice === 'defense' ? 'blind-fighting' : 'defense';
          return [{ name: 'setFightingStyle', args: { style } }];
        }
        case '#chkLuckstone': {
          const stone = c.items.find((i) => i.id === 'stone-of-good-luck')!;
          return [{ name: 'setAttuned', args: { id: stone.id, attuned: !stone.attunement?.attuned } }];
        }
        case '#btnToggleBroomCap':
          return [{ name: 'setBootsMode', args: {} }];
        case '#btnThievesBubble':
          return [{ name: 'setToolRank', args: { toolId: 'thieves-tools' } }];
      }
      const a = attr(sel);
      if (sel.includes('data-rx=')) return [REACTION[a]!];
      if (sel.includes('data-cast=')) {
        const row = this.start.spellsLv1[int(a)]!;
        return [{ name: 'castSpell', args: { spell: LEGACY_SPELL_ROWS[row.id!]!, source: { kind: 'auto' } } }];
      }
      if (sel.includes('data-cast-scroll=')) {
        const [spell, itemId] = SCROLL_ITEM[a]!;
        return [{ name: 'castSpell', args: { spell, source: { kind: 'scroll', itemId } } }];
      }
      if (sel.includes('data-cons=')) {
        const i = int(a);
        const itemId = CONSUMABLE_ITEM[this.start.consumables[i]!.id!]!;
        this.used[i] = !this.used[i];
        // The old tick box only crossed a healing potion off; drinking it was the row's own Drink
        // button (legacy 3812, 3830). Crossing off without using is the store's `setItemQty`.
        const item = c.items.find((x) => x.id === itemId)!;
        if (item.effects.some((e) => e.type === 'consumable' && e.use.kind === 'heal')) {
          return [{ name: 'setItemQty', args: { id: itemId, qty: item.qty + (this.used[i] ? -1 : 1) } }];
        }
        return [{ name: this.used[i] ? 'useItem' : 'unuseItem', args: { itemId } }];
      }
      if (sel.includes('data-cond=')) return [{ name: 'toggleCondition', args: { id: a } }];
      if (sel.includes('data-state-toggle=')) return [{ name: 'toggleSelfState', args: { id: a } }];
      if (sel.includes('data-tstate-toggle=')) return [{ name: 'toggleTargetState', args: { id: a } }];
      if (sel.includes('data-move-mode=')) return [{ name: 'setMovementMode', args: { mode: a } }];
      if (sel.includes('data-roll-mode=')) return [{ name: 'setRollMode', args: { mode: a } }];
      if (sel.includes('data-econ=')) return [{ name: 'toggleEconomy', args: { slot: ECON[a] } }];
      if (sel.includes('data-save-prof=')) return [{ name: 'setSaveProficiency', args: { ability: a } }];
      if (sel.includes('data-sk-rank=')) return [{ name: 'setSkillRank', args: { skill: SKILLS[int(a)]!.key } }];
      if (sel.includes('data-trance-pre=')) return [{ name: 'setTranceTools', args: { tools: a.split('|') } }];
      if (sel.includes('data-trk=')) {
        // legacy 3172-3173: clicking pip p sets the count to p when it was lit, else to p + 1
        const [key, p] = [a.slice(0, a.lastIndexOf('-')), int(a.slice(a.lastIndexOf('-') + 1))];
        const pool = c.resources.find((r) => r.legacyKey === key)!;
        return [{ name: 'setResource', args: { id: pool.id, cur: p < pool.cur ? p : p + 1 } }];
      }
      if (sel.includes('data-ds=')) {
        const ds = c.vitals.deathSaves;
        return [{ name: 'setDeathSaves', args: a.startsWith('Failure') ? { ...ds, failures: ds.failures + 1 } : { ...ds, successes: ds.successes + 1 } }];
      }
    }
    throw new Error(`no command for the old sheet's step ${JSON.stringify(step)}`);
  }

  play(steps: unknown[]): this {
    for (const step of steps as Step[]) {
      for (const call of this.calls(step)) {
        const res = runOn(this.character, call.name, call.args, { now: 0, rng: this.rng });
        if (!res.ok) {
          this.refusals.push(res.error);
          continue;
        }
        this.character = res.character;
        if (res.text != null) this.texts.push(res.text);
        if (res.roll) this.rolls.push(res.roll);
      }
    }
    return this;
  }
}

const hasStep = (steps: unknown[], re: RegExp): boolean => (steps as Step[]).some((s) => re.test(String(s[1])));

// --- 1. transitions -------------------------------------------------------------------------------

const BAG = ' · Bag of Holding (Campaign): 1 action to take out';

/**
 * The message a command gives where the old toast named something the new model names
 * differently. Everything not listed here must equal the old toast character for character.
 */
function expectedText(t: OracleTransition): string | null {
  const toast = t.dock.toast;
  if (toast == null) return null;
  switch (t.name) {
    // Pools carry their own names; the old toast listed four features by hand.
    case 'short-rest':
      return 'Short Rest: Favored by the Gods, Second Wind restored!';
    case 'short-rest-level-11':
      return 'Short Rest: Favored by the Gods, Second Wind, Action Surge, Superiority Dice restored!';
    // The antitoxin is an item in the Bag now, and the message says what taking it out costs.
    case 'antitoxin':
      return toast + BAG;
    // So are the scrolls (old header "Scribed Scrolls (Bag of Holding)").
    case 'scroll-shield':
    case 'scroll-bless':
      return toast + BAG;
    // The scroll button's short label was "Absorb"; the message uses the spell's name.
    case 'scroll-absorb':
      return toast.replace('Cast Absorb from', 'Cast Absorb Elements from') + BAG;
  }
  return (
    toast
      // The spell record is "Bless"; the old list row was "Bless (Law Free)" (kept in Spell.legacy.name).
      .replace('Bless (Law Free)', 'Bless')
      // A slot pool is named by its record ("Sorcerer Slots (1st)"), not by the old sheet's "Sorc slot".
      .replace(/\(Sorc slot (\d+\/\d+) left\)/, '(Sorcerer Slots (1st): $1 left)')
      .replace('from Sorc slot has', 'from Sorcerer Slots (1st) has')
      .replace('Ring & Sorc slots', 'Ring & Sorcerer Slots (1st)')
      // Opening a panel was the old page's business, not a state change.
      .replace(' Opened Pegasus panel.', '')
  );
}

/** Roll dock fields that differ by design. */
const DOCK_DIFFERENCE: Record<string, Partial<Pick<CommandRoll, 'title' | 'tag'>>> = {
  // The old title said "(Bag)"; where the potion is kept is the item's location now, in the log line.
  'potion-after-30': { title: 'Potion of Healing' },
  // Every healing consumable is tagged with how many are left; the old sheet tagged this one "SUP HEAL".
  'superior-potion-after-50': { tag: '0 LEFT' },
};

/** Reactions whose attack roll (and its dock) belongs to the roll stage: only the state is compared here. */
const ATTACK_ROLL_FOLLOWS = ['reaction-war-caster-oa', 'reaction-riposte-level-11'];

const nonRoll = fixtures.transitions.filter((t) => !t.name.startsWith('roll-'));

/**
 * Refusals of the old sheet that the engine now carries out with a rule warning (guardrails warn,
 * they never block; tests/oracle/README.md, explained differences): the casting is made and the
 * slot spent instead of the old state staying as it was.
 */
const WARNS_NOW: Record<string, string> = {
  'reaction-shield-in-silence-ring-empty': 'verbal-in-silence',
  'condition-surprised-refused-level-14': 'condition-immune',
  'condition-paralyzed-refused-with-oil': 'condition-immune',
};
/** What each of those carries out instead of the old refusal. */
const CARRIED_OUT: Record<string, (before: ReturnType<typeof migrateLegacyState>, after: ReturnType<typeof migrateLegacyState>) => void> = {
  'reaction-shield-in-silence-ring-empty': (before, after) => {
    const slots = (c: typeof before) => c.resources.find((r) => r.id === 'sorcerer-slots-1')!.cur;
    expect(slots(after)).toBe(slots(before) - 1);
  },
  'condition-surprised-refused-level-14': (before, after) => expect(after.combat.conditions).toEqual([...before.combat.conditions, 'surprised']),
  'condition-paralyzed-refused-with-oil': (before, after) => expect(after.combat.conditions).toEqual([...before.combat.conditions, 'paralyzed']),
};

describe('rules commands: parity on every recorded non-roll transition', () => {
  it('covers the 74 non-roll transitions of the 136 recorded', () => {
    expect(fixtures.transitions).toHaveLength(136);
    expect(nonRoll).toHaveLength(74);
  });

  it.each(Object.keys(WARNS_NOW).map((n) => [n] as const))('%s: carried out with a rule warning', (name) => {
    const t = nonRoll.find((x) => x.name === name)!;
    const run = new Replay(t.before.state, rngFromValues(t.randoms)).play(t.action);
    const before = migrateLegacyState(t.before.state);
    expect(run.refusals).toEqual([]);
    CARRIED_OUT[name]!(before, run.character);
  });

  it.each(nonRoll.filter((t) => !(t.name in WARNS_NOW)).map((t) => [t.name, t] as const))('%s', (_name, t) => {
    const rollFollows = ATTACK_ROLL_FOLLOWS.includes(t.name);
    const rng = rngFromValues(rollFollows ? [] : t.randoms);
    const run = new Replay(t.before.state, rng).play(t.action);

    // The state, field by field.
    expect(comparable(run.character)).toEqual(comparable(migrateLegacyState(t.after.state)));
    // The same dice, no more and no fewer.
    expect(rng.remaining()).toBe(0);

    // A refusal leaves the state as it was, as in the old sheet.
    const refused = t.after.changed.length === 0 && run.refusals.length > 0;
    if (refused) expect(run.character).toEqual(migrateLegacyState(t.before.state));

    // The toast.
    const text = expectedText(t);
    if (text != null && !rollFollows) expect(run.refusals[0] ?? run.texts[0]).toBe(text);

    // The concentration alert.
    expect(concentrationAlertText(run.character)).toBe(t.dock.concAlert);

    // The roll dock, for the commands that throw dice.
    const dockChanged = t.dock.open && (t.dock.title !== t.dockBefore.title || t.dock.total !== t.dockBefore.total || t.randoms.length > 0);
    if (dockChanged && !rollFollows) {
      const roll = run.rolls[0];
      expect(roll, 'a command that rolled dice returns them').toBeDefined();
      const diff = DOCK_DIFFERENCE[t.name] ?? {};
      expect({ title: roll!.title, total: String(roll!.total), detail: roll!.detail, tag: roll!.tag }).toEqual({
        title: diff.title ?? t.dock.title,
        total: t.dock.total,
        detail: t.dock.detail,
        tag: diff.tag ?? t.dock.tag,
      });
      expect(run.texts[0]!.startsWith(`${roll!.title}: ${roll!.total} (${roll!.detail} · ${roll!.tag})`)).toBe(true);
    } else if (!rollFollows) expect(run.rolls).toEqual([]);
  });

  it('summons the mount when the Find Greater Steed tattoo is used, and when he gets on it', () => {
    const t = fixtures.transitions.find((x) => x.name === 'consumable-0-ticked')!;
    expect(migrateLegacyState(t.before.state).mount!.summoned).toBe(false);
    expect(new Replay(t.before.state, rngFromValues([])).play(t.action).character.mount!.summoned).toBe(true);
    const ride = fixtures.transitions.find((x) => x.name === 'move-pegasus-sets-mounted')!;
    expect(new Replay(ride.before.state, rngFromValues([])).play(ride.action).character.mount!.summoned).toBe(true);
    // Getting off does not send the mount away.
    const off = fixtures.transitions.find((x) => x.name === 'move-foot-clears-mounted')!;
    expect(new Replay(off.before.state, rngFromValues([])).play(off.action).character.mount!.summoned).toBe(true);
  });

  it('marks the two recorded death saves from their rolled numbers', () => {
    // The roll itself is the roll stage's; the pips are this stage's (`recordDeathSave`).
    for (const [name, d20, total] of [
      ['roll-death-save', 6, 8],
      ['roll-death-save-exhaustion-3', 7, 9],
    ] as const) {
      const t = fixtures.transitions.find((x) => x.name === name)!;
      const res = runOn(migrateLegacyState(t.before.state), 'recordDeathSave', { d20, total }, { now: 0, rng: rngFromValues([]) });
      expect(res.ok && comparable(res.character)).toEqual(comparable(migrateLegacyState(t.after.state)));
    }
  });
});

// --- 2. the 161 recorded states, replayed from a fresh sheet --------------------------------------

/**
 * Recorded states whose clicks include a condition chip the old sheet refused because he was immune
 * (Alert, the oil). The engine puts the condition on with the rule warning condition-immune
 * (tests/oracle/README.md, explained differences): the state differs by exactly these conditions,
 * and by the Cloak, which a restraining condition switches off.
 */
const IMMUNE_APPLIED: Record<string, string[]> = {
  'oil-then-restrained': ['restrained', 'paralyzed'],
  'level-14-surprised': ['surprised'],
  'mix-10': ['surprised'],
  'mix-24': ['surprised'],
  'mix-54': ['surprised'],
};

describe('rules commands: the clicks behind every recorded state, replayed as commands', () => {
  it('has the 161 recorded states', () => {
    expect(fixtures.cases).toHaveLength(161);
  });

  it.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (name, c) => {
    const run = new Replay(DEFAULT_STATE, rngFromValues([])).play(c.steps);
    const expected = migrateLegacyState(c.state);
    let got = run.character;
    if (name in IMMUNE_APPLIED) {
      // explained difference (tests/oracle/README.md): the old sheet refused these chips, the engine puts them on with a warning
      const extra = got.combat.conditions.filter((x) => !expected.combat.conditions.includes(x));
      expect(extra).toEqual(IMMUNE_APPLIED[name]);
      const cloak = IMMUNE_APPLIED[name]!.some((x) => x === 'restrained' || x === 'paralyzed') ? expected.combat.cloakOn : got.combat.cloakOn;
      got = { ...got, combat: { ...got.combat, cloakOn: cloak, conditions: got.combat.conditions.filter((x) => !extra.includes(x)) } };
    }
    expect(comparable(got)).toEqual(comparable(expected));
  });
});

// --- 3. the setups of the transitions -------------------------------------------------------------

/**
 * Setups that cannot give the old state, with the reason:
 * the old Ring was a counter that any casting drew on; the new Ring holds named spells, so after
 * its three stored Shields the fourth Shield comes out of a slot (and after its one stored Absorb
 * Elements the second one does).
 */
const RING_HOLDS_NAMED_SPELLS = [
  'reaction-shield-x6-then-one-more',
  'reaction-shield-x7-out-of-slots',
  'reaction-shield-in-silence-ring-empty',
  'long-rest-ring-topped-up-by-unused-slots',
];

describe('rules commands: the setup of each transition, replayed as commands', () => {
  const replayable = fixtures.transitions.filter((t) => t.setup.length > 0 && !hasStep(t.setup, ROLL_STEP) && !hasStep(t.setup, DICE_STEP));

  it('replays every setup that holds no dice', () => {
    const skipped = fixtures.transitions.filter((t) => t.setup.length > 0 && !replayable.includes(t)).map((t) => t.name);
    // Setups with a roll or a healing die cannot be replayed: the fixtures record dice for the action only.
    expect(skipped).toEqual([
      'second-wind-twice',
      'long-rest',
      'roll-bb-attack-then-damage',
      'roll-bb-move-trigger',
      'roll-gfb-splash',
      'roll-clockwork-attack-poisoned-then-damage',
      'roll-lucky-after-attack',
      'roll-lucky-after-disadv-attack',
      'roll-favored-after-attack',
    ]);
    expect(replayable).toHaveLength(61);
  });

  it.each(replayable.filter((t) => !RING_HOLDS_NAMED_SPELLS.includes(t.name)).map((t) => [t.name, t] as const))('%s', (_name, t) => {
    const run = new Replay(DEFAULT_STATE, rngFromValues([])).play(t.setup);
    expect(comparable(run.character)).toEqual(comparable(migrateLegacyState(t.before.state)));
  });

  it.each(RING_HOLDS_NAMED_SPELLS)('%s: differs only in where the castings came from', (name) => {
    const t = fixtures.transitions.find((x) => x.name === name)!;
    const mine = new Replay(DEFAULT_STATE, rngFromValues([])).play(t.setup).character;
    const old = migrateLegacyState(t.before.state);
    const spent = (c: Character) => {
      const ring = c.items.find((i) => i.storage)!;
      const slots = c.resources.find((r) => r.id === 'sorcerer-slots-1')!;
      return ring.storage!.capacityLevels - storedSpellLevels(ring) + (2 - slots.cur);
    };
    // The old sheet cast every time (7 levels is all there is); the new one stops when the named spell runs out.
    expect(spent(mine)).toBeLessThanOrEqual(spent(old));
    const strip = (c: Character) => {
      const x = comparable(c) as Character;
      x.resources = x.resources.filter((r) => r.id !== 'sorcerer-slots-1');
      x.items = x.items.filter((i) => !i.storage);
      return x;
    };
    expect(strip(mine)).toEqual(strip(old));
  });
});
