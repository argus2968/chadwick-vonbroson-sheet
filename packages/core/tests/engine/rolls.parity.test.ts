/**
 * Parity of the roll stage with the old sheet, on the recorded roll transitions.
 *
 * Each transition is replayed: the Character is `migrateLegacyState(before.state)`, the click of
 * its `action` is mapped to the engine call that replaces it, the dice come from the recorded
 * `randoms` (every value must be used, none may be missing), and the result is committed through
 * a command on an immer draft, as the store does. Compared with the recording:
 * - the dock: title, total, tag, breakdown text, the "[ROLL]" receipt, and which follow-up
 *   buttons were offered (damage, Booming Blade move, Green-Flame splash, Favored, Lucky);
 * - the state: the Character after the roll equals `migrateLegacyState(after.state)`;
 * - the "[STATE]" line after the roll.
 *
 * Seven transitions roll in their `setup` (an attack roll before "Roll Damage", "Lucky" or
 * "Favored"). The old page kept that roll only in memory, so it is replayed here too: the
 * recording's generator is seeded (mulberry32, seed 5000 + the transition's index), which gives
 * the dice of the setup; the test checks that the recorded `randoms` follow them in that stream
 * and that the Character after the replayed setup equals `migrateLegacyState(before.state)`.
 */
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { derive, rngFromValues } from '../../src/character/engine';
import {
  applyFavored,
  applyLucky,
  applyOutcome,
  isD20Result,
  planDamage,
  planRoll,
  rollD20,
  rollDamage,
  rollFollowUp,
  rollHitDie,
  stateSnapshot,
  toLegacyDock,
} from '../../src/character/engine/rolls';
import type { RollOutcome } from '../../src/character/engine/rolls';
import type { Rng, RollContext } from '../../src/character/engine/types';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { LegacyState } from '../../src/legacy/types';
import { skillKeyFromName } from '../../src/character/model/catalog/rules';
import type { AbilityKey, Character, HitDieSize } from '../../src/character/model/types';
import { CommandError, defineCommand } from '../../src/character/store/commands';
import { loadFixtures } from '../oracleLoader';
import type { OracleTransition } from '../oracleLoader';

const fixtures = loadFixtures();
const show = (v: unknown) => JSON.stringify(v);
type Step = [string, string, string?];

/** The generator of scripts/oracle/generate.mjs. */
function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A roll is committed the way the store commits anything: a command on an immer draft. */
const commitRoll = defineCommand<{ outcome: RollOutcome }>('commitRoll', 'roll', (draft, { outcome }) => {
  applyOutcome(draft as Character, outcome);
  return outcome.title;
});

function commit(c: Character, outcome: RollOutcome, rng: Rng): Character {
  return produce(c, (draft) => {
    commitRoll({ outcome }).run(draft, { now: 0, rng });
  });
}

interface Session {
  c: Character;
  /** What the dock shows: the old page's `lastRoll`. */
  last: RollOutcome | null;
  /** Message of a roll that was refused (the old sheet's toast). */
  refused: string | null;
}

const attr = (selector: string, name: string): string | null => new RegExp(`\\[${name}="([^"]+)"\\]`).exec(selector)?.[1] ?? null;

const HIT_DIE_BUTTONS: Record<string, HitDieSize> = { '#btnRollHd': 'd8', '#btnRollHd10': 'd10', '#btnRollHd6': 'd6' };

/** True when the old sheet's click handler for this step rolls dice or shows the dock. */
function isRollStep(step: Step): boolean {
  const sel = step[1];
  return (
    /data-atk-(hit|dmg)|data-roll-(save|sk)/.test(sel) ||
    ['#btnDockDmg', '#btnDockBbMove', '#btnDockGfbSplash', '#btnRollLucky', '#btnRollFavored', '#btnSaveConc', '#btnSaveCharm', '#btnSavePoison'].includes(sel) ||
    ['#btnRollThieves', '#btnRollTrance1', '#btnRollTrance2', '#btnRollInit', '#btnRollSpellAtk', '#btnRollDeathSave', '#btnPegDexSave', '#btnPegHooves'].includes(sel) ||
    sel in HIT_DIE_BUTTONS
  );
}

/** The engine call that replaces one click of the old sheet. */
function roll(session: Session, step: Step, rng: Rng, legacy: LegacyState): void {
  const sel = step[1];
  const c = session.c;
  const lastD20 = session.last && isD20Result(session.last) ? session.last : undefined;
  const d20 = (ctx: RollContext) => rollD20(planRoll(c, ctx), rng);
  const damage = (attackId: string, crit: boolean) => rollDamage(planDamage(c, attackId, { crit, afterRoll: lastD20 }), rng);

  let outcome: RollOutcome;
  try {
    if (attr(sel, 'data-atk-hit') != null) {
      const row = derive(c).attacks[Number(attr(sel, 'data-atk-hit'))]!;
      // A save-based row has no attack roll: its hit button rolls the damage (legacy 3130).
      outcome = row.toHit ? d20({ kind: 'attack', attackId: row.id }) : damage(row.id, false);
    } else if (attr(sel, 'data-atk-dmg') != null) {
      outcome = damage(c.attacks[Number(attr(sel, 'data-atk-dmg'))]!.id, false);
    } else if (sel === '#btnDockDmg') {
      if (!lastD20 || lastD20.plan.context.kind !== 'attack') throw new Error('no attack roll in the dock');
      outcome = damage(lastD20.plan.context.attackId, lastD20.critical);
    } else if (sel === '#btnDockBbMove') outcome = rollFollowUp(c, 'booming-blade-move', rng);
    else if (sel === '#btnDockGfbSplash') outcome = rollFollowUp(c, 'green-flame-splash', rng);
    else if (sel === '#btnRollLucky') outcome = applyLucky(lastD20!, c, rng);
    else if (sel === '#btnRollFavored') outcome = applyFavored(lastD20!, rng);
    else if (attr(sel, 'data-roll-save') != null) outcome = d20({ kind: 'save', ability: attr(sel, 'data-roll-save') as AbilityKey });
    else if (sel === '#btnSaveConc') outcome = d20({ kind: 'save', ability: 'CON', versus: 'concentration' });
    else if (sel === '#btnSaveCharm') outcome = d20({ kind: 'save', ability: 'WIS', versus: 'charmed' });
    else if (sel === '#btnSavePoison') outcome = d20({ kind: 'save', ability: 'CON', versus: 'poison' });
    else if (attr(sel, 'data-roll-sk') != null) {
      outcome = d20({ kind: 'skill', skill: skillKeyFromName(legacy.skills[Number(attr(sel, 'data-roll-sk'))]!.name) });
    } else if (sel === '#btnRollThieves') outcome = d20({ kind: 'tool', toolId: 'thieves-tools' });
    else if (sel === '#btnRollTrance1') outcome = d20({ kind: 'tool', toolId: 'trance-1' });
    else if (sel === '#btnRollTrance2') outcome = d20({ kind: 'tool', toolId: 'trance-2' });
    else if (sel === '#btnRollInit') outcome = d20({ kind: 'initiative' });
    else if (sel === '#btnRollSpellAtk') outcome = d20({ kind: 'spell-attack' });
    else if (sel === '#btnRollDeathSave') outcome = d20({ kind: 'death-save' });
    else if (sel === '#btnPegDexSave') outcome = d20({ kind: 'mount-save' });
    else if (sel === '#btnPegHooves') outcome = d20({ kind: 'mount-attack' });
    else if (sel in HIT_DIE_BUTTONS) outcome = rollHitDie(c, HIT_DIE_BUTTONS[sel]!, rng);
    else throw new Error(`no engine call mapped for ${show(step)}`);
  } catch (e) {
    if (!(e instanceof CommandError)) throw e;
    session.refused = e.message;
    return;
  }
  session.c = commit(c, outcome, rng);
  session.last = outcome;
}

/** The few clicks that come before a roll in a setup, applied to the old state (legacy 4433, 2976-2990, 4452). */
function legacySetupStep(s: LegacyState, step: Step): void {
  const sel = step[1];
  if (attr(sel, 'data-roll-mode') != null) s.combat.rollMode = attr(sel, 'data-roll-mode')!;
  else if (attr(sel, 'data-cond') === 'poisoned') s.combat.conditions.push('poisoned');
  else if (sel === '#btnClockwork') s.combat.clockwork = !s.combat.clockwork;
  else throw new Error(`setup step before a roll is not modelled here: ${show(step)}`);
}

/** The Character without the two fields no roll decides. */
function comparable(c: Character): unknown {
  return { ...c, updatedAt: 0, log: [] };
}

interface Replay {
  session: Session;
  mismatches: string[];
  /** Dice the action took from the recorded values. */
  used: number;
}

function replay(t: OracleTransition, index: number): Replay {
  const mismatches: string[] = [];
  const setup = t.setup as Step[];
  const action = t.action as Step[];
  let session: Session;

  if (setup.some(isRollStep)) {
    // Rebuild the moment before the setup's roll, replay that roll with the seeded dice, and
    // check that this lands exactly on the recorded "before".
    const state = JSON.parse(JSON.stringify(fixtures.cases[0]!.state)) as LegacyState;
    const stream = mulberry32(5000 + index);
    const firstRoll = setup.findIndex(isRollStep);
    setup.slice(0, firstRoll).forEach((s) => legacySetupStep(state, s));
    session = { c: migrateLegacyState(state), last: null, refused: null };
    for (const s of setup.slice(firstRoll)) {
      if (!isRollStep(s)) throw new Error(`setup step after a roll is not modelled here: ${show(s)}`);
      roll(session, s, stream, state);
    }
    const next = t.randoms.map(() => stream());
    if (show(next) !== show(t.randoms)) mismatches.push('setup: the recorded dice do not follow the replayed setup dice in the seeded stream');
    if (show(comparable(session.c)) !== show(comparable(migrateLegacyState(t.before.state)))) {
      mismatches.push('setup: the Character after the replayed setup differs from the recorded "before" state');
    }
    if (session.last && session.last.title !== t.dockBefore.title) mismatches.push(`setup dock title: expected ${show(t.dockBefore.title)} got ${show(session.last.title)}`);
    if (session.last && String(session.last.total) !== t.dockBefore.total) mismatches.push(`setup dock total: expected ${show(t.dockBefore.total)} got ${show(session.last.total)}`);
    session.refused = null;
  } else {
    session = { c: migrateLegacyState(t.before.state), last: null, refused: null };
  }

  const rng = rngFromValues(t.randoms);
  for (const s of action) roll(session, s, rng, t.before.state);
  if (rng.remaining() !== 0) mismatches.push(`dice: the old sheet rolled ${t.randoms.length}, the engine took ${rng.used()}`);
  return { session, mismatches, used: rng.used() };
}

function compareWithRecording(t: OracleTransition, r: Replay): string[] {
  const out = r.mismatches;
  const { session } = r;
  const check = (what: string, expected: unknown, actual: unknown) => {
    if (show(expected) !== show(actual)) out.push(`${what}: expected ${show(expected)} got ${show(actual)}`);
  };

  if (!t.dock.open) {
    // The roll was refused: nothing in the dock, a toast with the reason.
    check('dock', null, session.last ? session.last.title : null);
    check('toast', t.dock.toast, session.refused);
  } else {
    if (!session.last) out.push(`dock: expected ${show(t.dock.title)}, the engine refused: ${show(session.refused)}`);
    else {
      const dock = toLegacyDock(session.c, session.last);
      check('title', t.dock.title, dock.title);
      check('total', t.dock.total, dock.total);
      check('tag', t.dock.tag, dock.tag);
      check('breakdown', t.dock.detail, dock.detail);
      check('receipt', t.dock.receipt, dock.receipt);
      check('buttons', t.dock.buttons, dock.buttons);
    }
  }

  const expected = comparable(migrateLegacyState(t.after.state)) as Record<string, unknown>;
  const actual = comparable(session.c) as Record<string, unknown>;
  for (const key of Object.keys(expected)) check(`state.${key}`, expected[key], actual[key]);
  check('[STATE] line', t.after.dmState, stateSnapshot(session.c));
  return out;
}

const all = fixtures.transitions.map((t, i) => ({ t, i }));
const rolls = all.filter(({ t }) => t.name.startsWith('roll-'));

describe('rolls: parity on the 62 recorded roll transitions', () => {
  it('has the 62 recorded roll transitions', () => {
    expect(rolls).toHaveLength(62);
  });

  it.each(rolls.map(({ t, i }) => [t.name, t, i] as const))('%s', (_name, t, i) => {
    expect(compareWithRecording(t, replay(t, i)), `transition "${t.name}"`).toEqual([]);
  });

  it('used every recorded die of the 62 transitions', () => {
    const recorded = rolls.reduce((n, { t }) => n + t.randoms.length, 0);
    const used = rolls.reduce((n, { t, i }) => n + replay(t, i).used, 0);
    expect(used).toBe(recorded);
    expect(recorded).toBeGreaterThan(150);
  });

  it('replays a roll in the setup of exactly these seven', () => {
    expect(rolls.filter(({ t }) => (t.setup as Step[]).some(isRollStep)).map(({ t }) => t.name)).toEqual([
      'roll-bb-attack-then-damage',
      'roll-bb-move-trigger',
      'roll-gfb-splash',
      'roll-clockwork-attack-poisoned-then-damage',
      'roll-lucky-after-attack',
      'roll-lucky-after-disadv-attack',
      'roll-favored-after-attack',
    ]);
  });
});

describe('rolls: parity on the other recorded transitions that are a roll of this stage', () => {
  // Hit dice (legacy 4298-4313) and the War Caster attack started from the reactions list (legacy 3281).
  const names = ['hit-die-d8-after-30', 'hit-die-d10-after-30', 'hit-die-d6-after-30'];
  it.each(all.filter(({ t }) => names.includes(t.name)).map(({ t, i }) => [t.name, t, i] as const))('%s', (_name, t, i) => {
    expect(compareWithRecording(t, replay(t, i)), `transition "${t.name}"`).toEqual([]);
  });

  it('reaction-war-caster-oa: the reactions list rolls the same attack roll', () => {
    const t = fixtures.transitions.find((x) => x.name === 'reaction-war-caster-oa')!;
    const before = migrateLegacyState(t.before.state);
    const rng = rngFromValues(t.randoms);
    const result = rollD20(planRoll(before, { kind: 'attack', attackId: 'atk-oa' }), rng);
    const after = commit(before, result, rng);
    const dock = toLegacyDock(after, result);
    expect(rng.remaining()).toBe(0);
    expect({ title: dock.title, total: dock.total, tag: dock.tag, detail: dock.detail, receipt: dock.receipt, buttons: dock.buttons }).toEqual({
      title: t.dock.title,
      total: t.dock.total,
      tag: t.dock.tag,
      detail: t.dock.detail,
      receipt: t.dock.receipt,
      buttons: t.dock.buttons,
    });
    expect(comparable(after)).toEqual(comparable(migrateLegacyState(t.after.state)));
  });

  it('reaction-riposte-level-11: the attack roll, once the reaction command has spent the superiority die', () => {
    const t = fixtures.transitions.find((x) => x.name === 'reaction-riposte-level-11')!;
    // The reaction command (next stage) spends the die and marks the reaction (legacy 3277, 3284); the roll is this stage's.
    const before = produce(migrateLegacyState(t.before.state), (draft) => {
      draft.resources.find((r) => r.legacyKey === 'bm')!.cur -= 1;
      draft.combat.economy.reaction = true;
    });
    const rng = rngFromValues(t.randoms);
    const result = rollD20(planRoll(before, { kind: 'attack', attackId: 'atk-bm' }), rng);
    const after = commit(before, result, rng);
    const dock = toLegacyDock(after, result);
    expect(rng.remaining()).toBe(0);
    expect([dock.title, dock.total, dock.tag, dock.detail, dock.receipt]).toEqual([t.dock.title, t.dock.total, t.dock.tag, t.dock.detail, t.dock.receipt]);
    expect(dock.buttons).toEqual(t.dock.buttons);
    expect(comparable(after)).toEqual(comparable(migrateLegacyState(t.after.state)));
  });
});
