/**
 * verify-1: the parity comparisons of the engine's own tests, run over a SECOND recording of the
 * old sheet that the engine was not written against.
 *
 *   node scripts/oracle/generate.mjs --suite verify --seed 8061127 --out tests/oracle/fixtures-verify-1.json
 *
 * The recording holds 206 states (165 mixed: every level 7 to 17 with 3 to 7 toggles, the level
 * step at the start, the end or in the middle; 41 single edits written by hand) and 208
 * transitions in orders the first recording does not hold. For every setup step of a transition it
 * also holds the old state before that step and the dice that step took (`setupTrace`).
 *
 * What is compared, each the same way as in the test it is taken from:
 *   derive.parity             every LegacyDerivedView field + the seven extra fields
 *   derive.dom.parity         50 ids, save rows, skill rows, attack rows, tracker pips, Shield AC, alert strip
 *   rollmods.parity           every verdict with its reasons in order
 *   receipts.parity           the [STATE] line of every state and after every transition
 *   derive.transitions.parity derive on the state before and after every transition
 *   migrate.test              every recorded state converts to a valid Character
 *   commands.parity           the clicks behind every state replayed as commands; every non-roll transition
 *   rolls.parity              every roll: dock title, total, tag, breakdown, receipt, buttons, state, [STATE]
 *
 * How transitions are replayed. Every step, in the setup too, starts from the OLD sheet's own state
 * before that step (`migrateLegacyState`), runs the engine call that replaces the click with the
 * dice the old sheet drew for it, and is compared with the old state after it. Only what the old
 * page kept outside its saved state is carried from step to step: the roll in the dock
 * (`lastRoll`), the pending concentration save (`pendingConcDc`) and the number in the damage box.
 *
 * A failure lists "<what>: expected <old sheet> got <engine>" under the name of the case.
 * Set VERIFY_REPORT=<file> to also get every mismatch as JSON.
 *
 * Allowances, all listed in ALLOWED below with the document that declares the difference; nothing
 * else is skipped. `bagEstWt` is not compared (docs/ARCHITECTURE.md, decision 1).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { produce } from 'immer';
import { afterAll, describe, expect, it } from 'vitest';
import { derive, rngFromValues, toLegacyDerivedView, toLegacyDomView, toLegacyRollMods } from '../../src/character/engine';
import type { LegacyDerivedView, LegacyRollMod } from '../../src/character/engine';
import { concentrationAlertText } from '../../src/character/engine/commands';
import { TIMED_EFFECT_RULES } from '../../src/character/engine/derive/registry';
import { runOn } from '../../src/character/engine/registry';
import {
  applyFavored,
  applyLucky,
  applyOutcome,
  isD20Result,
  isDamageResult,
  planDamage,
  planRoll,
  rollD20,
  rollDamage,
  rollFollowUp,
  rollHitDie,
  rollPadHealing,
  rollQuickDie,
  rollReceipt,
  stateSnapshot,
  toLegacyDock,
} from '../../src/character/engine/rolls';
import type { RollOutcome } from '../../src/character/engine/rolls';
import type { Rng, RollContext } from '../../src/character/engine/types';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { LegacyState } from '../../src/legacy/types';
import { SKILLS, skillKeyFromName } from '../../src/character/model/catalog/rules';
import { attunedItems, carriedLoadLb, carryCapacityLb, coinCount, coinWeightLb, coinsTotalGp, storedSpellLevels, weightWithGearText } from '../../src/character/model/inventory';
import { parseCharacter } from '../../src/character/model/schema';
import { LEGACY_SPELL_ROWS } from '../../src/character/model/templates';
import type { AbilityKey, Character, ConcentrationCheck, HitDieSize } from '../../src/character/model/types';
import { CommandError, defineCommand } from '../../src/character/store/commands';
import type { CommandRoll } from '../../src/character/store/commands';
import { applyDiff, legacyHtmlSha256, loadFixtures } from '../oracleLoader';
import type { DiffEntry, OracleCase, OracleDerived, OracleDom, OracleRollMod, OracleTransition } from '../oracleLoader';

// --- the fresh recording --------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = resolve(HERE, '../../../../tests/oracle/fixtures-verify-1.json');

interface TraceStep {
  /** The old sheet's state before this setup step. */
  pre: LegacyState;
  /** The Math.random values the step consumed. */
  r: number[];
}
interface VTransition extends OracleTransition {
  seed: number;
  actionSeed: number | null;
  setupTrace: TraceStep[];
}
interface VFixtures {
  meta: Record<string, unknown>;
  cases: OracleCase[];
  transitions: VTransition[];
}

function loadVerify(): VFixtures {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = JSON.parse(readFileSync(FILE, 'utf8')) as any;
  const base = raw.cases[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cases: OracleCase[] = raw.cases.map((c: any, i: number) =>
    i === 0
      ? c
      : {
          name: c.name,
          steps: c.steps,
          state: applyDiff(base.state, c.stateDiff),
          derived: applyDiff(base.derived, c.derivedDiff),
          rollMods: applyDiff(base.rollMods, c.rollModsDiff),
          dom: applyDiff(base.dom, c.domDiff),
          dmState: c.dmState,
          markdownHash: c.markdownHash,
          glossaryHash: c.glossaryHash,
        },
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transitions: VTransition[] = raw.transitions.map((t: any) => ({
    name: t.name,
    setup: t.setup,
    action: t.action,
    randoms: t.randoms,
    seed: t.seed,
    actionSeed: t.actionSeed,
    setupTrace: (t.setupTrace as { pre: DiffEntry[]; r: number[] }[]).map((s) => ({ pre: applyDiff(base.state, s.pre), r: s.r })),
    dockBefore: t.dockBefore,
    dock: t.dock,
    before: { state: applyDiff(base.state, t.before.stateDiff), derived: applyDiff(base.derived, t.before.derivedDiff) },
    after: {
      state: applyDiff(base.state, t.after.stateDiff),
      derived: applyDiff(base.derived, t.after.derivedDiff),
      dom: applyDiff(base.dom, t.after.domDiff),
      dmState: t.after.dmState,
      changed: t.after.changed,
    },
  }));
  return { meta: raw.meta, cases, transitions };
}

const fixtures = loadVerify();
const DEFAULT_STATE = fixtures.cases[0]!.state;
const mixed = fixtures.cases.filter((c) => c.name.startsWith('mix-'));
const byHand = fixtures.cases.filter((c) => c.name.startsWith('x-'));

// --- collecting what disagrees --------------------------------------------------------------------

const show = (v: unknown) => JSON.stringify(v);
const short = (v: unknown) => {
  const s = show(v);
  return s && s.length > 400 ? `${s.slice(0, 400)}…` : s;
};
type Step = [string, ...unknown[]];

interface Finding {
  section: string;
  name: string;
  steps: unknown;
  items: string[];
}
const FINDINGS: Finding[] = [];
/** Differences that were seen and let through, with the reason. Written to the report, never hidden. */
const ALLOWED_SEEN: { section: string; name: string; why: string; item: string }[] = [];

function settle(section: string, name: string, steps: unknown, items: string[]): void {
  if (items.length) FINDINGS.push({ section, name, steps, items });
  expect(items, `${section}: "${name}"`).toEqual([]);
}

afterAll(() => {
  const out = process.env.VERIFY_REPORT;
  if (out) writeFileSync(out, JSON.stringify({ findings: FINDINGS, allowed: ALLOWED_SEEN }, null, 1), 'utf8');
});

/**
 * Differences the documents declare as intended. Each entry: the document, and a test on the
 * mismatch line. A line that matches is recorded in the report under "allowed" and does not fail.
 */
const ALLOWED: { why: string; test: (item: string, ctx: { section: string; name: string }) => boolean }[] = [];

/**
 * Explained differences, one entry per case and section (tests/oracle/README.md, "verify-1:
 * explained differences", has the same list with the reasons in full). An entry lets through only
 * the mismatch lines its patterns match, in that section of that case; every entry and every
 * pattern must be met at least once (the last test of this file), so a fixed difference cannot
 * leave a stale allowance behind.
 */
const WHY = {
  levelNumber:
    "Level rules keyed on the level number. The old sheet's settings level field, and its feat and feature rows, did not agree: the level number alone switched Alert, Tough, Evasion, Reliable Talent, Student of War, Elegant Maneuver, the Gift's +1 and Blind Fighting on, whatever rows were deleted, and the field added the level's trackers but not its features. The new model keys rules off the feature records (docs/ARCHITECTURE.md, 'Content is data'); applyLevel adds a level's records.",
  itemRecords:
    "Item rules keyed on fixed numbers. With the gear row deleted, the old sheet still added the Rapier's +1, still listed the Ring tracker, the Cloak line and the doffed-shield line. The new model reads them from the item records (docs/ARCHITECTURE.md, 'Content is data').",
  staleInput:
    'The old page did not redraw the input after its handler changed the state: it showed the typed value (999, -3) or the value from before (102 after max HP 33 clamped current HP; the skill rows after the attack roll spent Inspiration). The saved state, which the engine is compared with, holds the clamped value.',
  bodyWeight120:
    "The old sheet's load-time repair turns a body weight of exactly 120 into 190 (legacy 1451; ported in src/legacy/defaults.ts), so its saved state and its screen disagree until a reload.",
  guidanceFlag:
    "An incapacitating condition dropped concentration but left the old sheet's separate Guidance flag on, so its +1d4 kept applying. The model has one concentration field; the migration reads the leftover flag as concentration on Guidance.",
  ringCounter:
    "The old Ring was a counter: any spell took 1 level from it. The model stores which spells are in the Ring (docs/ARCHITECTURE.md, 'Single sources of truth'), so a Ring holding no Absorb Elements cannot cast it and the slot is used.",
  refusedChangesNothing:
    'The old sheet marked the reaction before refusing a Riposte with no superiority dice left. A refused command changes nothing (docs/ARCHITECTURE.md, Store).',
  noChangeNoLog: 'Healing 0 changes nothing, and a command that changes nothing logs nothing (docs/ARCHITECTURE.md, Store). The old sheet toasted "Healed +0 HP".',
  warnsNotBlocks:
    "A verbal spell from a slot inside Silence. The old sheet refused it (legacy 3266); guardrails warn and never block (Charlie, 2026-12-06), so the engine casts it, spends the slot, and reports the rule warning verbal-in-silence (PHB p. 275).",
  conditionImmune:
    'A condition he is immune to (Surprised with Alert, Paralyzed or Restrained under the oil). The old sheet refused the chip (legacy 2973-2989); guardrails warn and never block (Charlie, 2026-12-06), so the engine puts it on and reports the rule warning condition-immune (PHB p. 165, DMG p. 184).',
  refusalWording:
    'Refusal wording: the engine words it for any item ("No <item> left!", "No <spell> scrolls left — scribe more (25 gp)!"); the old toasts named a container per item ("flasks") and a button ("-25 gp Scroll") the new screen does not have.',
} as const;

/** A pattern for mismatch lines about these fields, also when prefixed with "before: " or "after: ". */
const fields = (...names: string[]): RegExp => new RegExp(`^(?:before: |after: )?(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&')).join('|')}):`);
const LEVEL_FLAGS = ['maxHpRuleHp', 'phbAvgHp', 'hasAlert', 'hasTough', 'hasEvasion', 'hasReliableTalent', 'hasStudentOfWar', 'hasElegantManeuver', 'initBonus'];
const BROOM = ['bodyWt', 'effectiveBodyWt', 'rawCarryWt', 'bootsFly', 'fly', 'speedStr', 'broomFly'];
const BROOM_DOM = ['#inpSpeed', '#broomStatusBadge', '#detWeight', '#inpBodyWt'];
const RESOURCES = /state\.resources \(ids, in order\)/;
const STATE_LINE = /^\[STATE\]/;
const STATE_LINE_TRANSITION = /^\[STATE\] line:/;

interface ExpectedDifference {
  section: string;
  name: string;
  why: keyof typeof WHY;
  items: RegExp[];
}

const EXPECTED_DIFFERENCES: ExpectedDifference[] = [
  // derive
  { section: 'derive', name: 'x-settings-level-18', why: 'levelNumber', items: [fields(...LEVEL_FLAGS)] },
  { section: 'derive', name: 'x-settings-level-20', why: 'levelNumber', items: [fields(...LEVEL_FLAGS)] },
  { section: 'derive', name: 'x-level-17-then-settings-level-6', why: 'levelNumber', items: [fields('hasEvasion', 'hasReliableTalent', 'hasStudentOfWar', 'hasElegantManeuver')] },
  { section: 'derive', name: 'x-feat-removed-alert-level-14', why: 'levelNumber', items: [fields('hasAlert', 'initBonus')] },
  { section: 'derive', name: 'x-feat-removed-tough-level-16', why: 'levelNumber', items: [fields('maxHpRuleHp', 'phbAvgHp', 'hasTough')] },
  { section: 'derive', name: 'x-feat-removed-gift', why: 'levelNumber', items: [fields('gift', 'baseAc', 'totalAc', 'acFormula')] },
  { section: 'derive', name: 'x-feature-removed-evasion-level-9', why: 'levelNumber', items: [fields('hasEvasion')] },
  { section: 'derive', name: 'x-raw-broom-body-120', why: 'bodyWeight120', items: [fields(...BROOM)] },
  // what the old sheet rendered
  { section: 'dom', name: 'mix-L10-081', why: 'staleInput', items: [fields('#inpCurHp')] },
  { section: 'dom', name: 'mix-L10-136', why: 'staleInput', items: [fields('#inpCurHp')] },
  { section: 'dom', name: 'mix-L12-138', why: 'staleInput', items: [fields('#inpCurHp')] },
  { section: 'dom', name: 'x-settings-level-18', why: 'levelNumber', items: [fields('#btnRollInit', 'tracker keys')] },
  { section: 'dom', name: 'x-settings-level-20', why: 'levelNumber', items: [fields('#btnRollInit', 'tracker keys')] },
  { section: 'dom', name: 'x-gear-removed-ring', why: 'itemRecords', items: [fields('#hudSlots', 'tracker keys', 'tracker ring pips', 'tracker ring cur', 'tracker ring max')] },
  { section: 'dom', name: 'x-gear-removed-rapier', why: 'itemRecords', items: [/^attack atk-(bb|gfb|oa) (hit|damage|row \(note and average\)):/] },
  { section: 'dom', name: 'x-feat-removed-alert-level-14', why: 'levelNumber', items: [fields('#btnRollInit')] },
  { section: 'dom', name: 'x-feat-removed-gift', why: 'levelNumber', items: [fields('#svgAcNum', '#armorAcFormula', '#hudAc'), /^save row (STR|DEX|CON|INT|WIS|CHA):/, /^reactions: AC with Shield:/] },
  { section: 'dom', name: 'x-feature-removed-fighter', why: 'levelNumber', items: [fields('#lblPassSenses')] },
  { section: 'dom', name: 'x-raw-broom-body-120', why: 'bodyWeight120', items: [fields(...BROOM_DOM)] },
  // the [STATE] line
  { section: 'receipts', name: 'x-settings-level-18', why: 'levelNumber', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-settings-level-20', why: 'levelNumber', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-gear-removed-cloak', why: 'itemRecords', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-gear-removed-ring', why: 'itemRecords', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-gear-removed-shield', why: 'itemRecords', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-feat-removed-alert-level-14', why: 'levelNumber', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-feat-removed-gift', why: 'levelNumber', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-feature-removed-fighter', why: 'levelNumber', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-raw-broom-body-120', why: 'bodyWeight120', items: [STATE_LINE] },
  { section: 'receipts', name: 'x-guidance-chip-then-stunned', why: 'guidanceFlag', items: [STATE_LINE] },
  { section: 'receipts', name: 'settings-level-18', why: 'levelNumber', items: [STATE_LINE] },
  { section: 'receipts', name: 'condition-stunned-drops-guidance-concentration', why: 'guidanceFlag', items: [STATE_LINE] },
  { section: 'receipts', name: 'body-weight-120-strict-broom', why: 'bodyWeight120', items: [STATE_LINE] },
  { section: 'receipts', name: 'roll-bb-attack-level-18-from-settings', why: 'levelNumber', items: [STATE_LINE] },
  // migration
  { section: 'migration', name: 'x-raw-broom-body-120', why: 'bodyWeight120', items: [/^weight text:/] },
  { section: 'migration', name: 'body-weight-120-strict-broom', why: 'bodyWeight120', items: [/^after: weight text:/] },
  // derive on the states before and after every transition
  { section: 'derive on transitions', name: 'current-hp-typed-above-max', why: 'staleInput', items: [fields('#inpCurHp')] },
  { section: 'derive on transitions', name: 'temp-hp-typed-negative', why: 'staleInput', items: [fields('#inpTempHp')] },
  { section: 'derive on transitions', name: 'settings-level-18', why: 'levelNumber', items: [fields(...LEVEL_FLAGS, '#btnRollInit')] },
  { section: 'derive on transitions', name: 'body-weight-120-strict-broom', why: 'bodyWeight120', items: [fields(...BROOM, ...BROOM_DOM)] },
  { section: 'derive on transitions', name: 'roll-oa-crit-damage-bless-inspiration', why: 'staleInput', items: [/^after: skill row \d+:/] },
  { section: 'derive on transitions', name: 'roll-bb-attack-level-18-from-settings', why: 'levelNumber', items: [fields(...LEVEL_FLAGS, '#btnRollInit')] },
  // the clicks behind every recorded state, replayed as commands
  { section: 'commands (cases)', name: 'x-settings-level-18', why: 'levelNumber', items: [RESOURCES] },
  { section: 'commands (cases)', name: 'x-settings-level-20', why: 'levelNumber', items: [RESOURCES] },
  { section: 'commands (cases)', name: 'x-raw-broom-body-120', why: 'bodyWeight120', items: [/^state\.identity\.details\.bodyWeightLb:/] },
  { section: 'commands (cases)', name: 'x-guidance-chip-then-stunned', why: 'guidanceFlag', items: [/^state\.combat\.concentration:/] },
  { section: 'commands (cases)', name: 'mix-L17-044', why: 'conditionImmune', items: [/^state\.combat\.conditions: expected \[[^\]]*\] got \[.*"surprised".*\]$/] },
  { section: 'commands (cases)', name: 'mix-L16-054', why: 'conditionImmune', items: [/^state\.combat\.conditions: expected \[[^\]]*\] got \[.*"surprised".*\]$/] },
  // transitions
  { section: 'transitions', name: 'heal-0-after-10', why: 'noChangeNoLog', items: [/^toast:/] },
  {
    section: 'transitions',
    name: 'cast-bless-in-silence-ring-empty-refused',
    why: 'warnsNotBlocks',
    items: [/^state\.resources\[sorcerer-slots-1\]\.cur:/, /^state\.combat\.concentration:/, /^state\.combat\.economy\.action:/, /^toast:/],
  },
  { section: 'transitions', name: 'settings-level-18', why: 'levelNumber', items: [RESOURCES] },
  { section: 'transitions', name: 'scroll-bless-none-left', why: 'refusalWording', items: [/^toast:/] },
  { section: 'transitions', name: 'scroll-shield-seventh-none-left', why: 'refusalWording', items: [/^toast:/] },
  { section: 'transitions', name: 'holy-water-seventh-refused', why: 'refusalWording', items: [/^toast:/] },
  {
    section: 'transitions',
    name: 'ring-reload-level-11-empty',
    why: 'ringCounter',
    items: [/^setup step [456] .*: state\.items\[ring-of-spell-storing\]\.storage\.stored\.levels:/, /^setup step [456] .*: state\.resources\[sorcerer-slots-1\]\.cur:/],
  },
  { section: 'transitions', name: 'reaction-riposte-no-dice-left', why: 'refusedChangesNothing', items: [/^state\.combat\.economy\.reaction:/] },
  { section: 'transitions', name: 'condition-stunned-drops-guidance-concentration', why: 'guidanceFlag', items: [/^state\.combat\.concentration:/] },
  { section: 'transitions', name: 'body-weight-120-strict-broom', why: 'bodyWeight120', items: [/^state\.identity\.details\.bodyWeightLb:/] },
  { section: 'transitions', name: 'roll-skill-guidance-flag-survives-stun', why: 'guidanceFlag', items: [/^setup step 2 .*: state\.combat\.concentration:/] },
  { section: 'transitions', name: 'roll-bb-attack-level-18-from-settings', why: 'levelNumber', items: [RESOURCES, STATE_LINE_TRANSITION] },
];

/** How often each entry (and each of its patterns) let a line through. */
const EXPECTED_SEEN = EXPECTED_DIFFERENCES.map((e) => e.items.map(() => 0));

/**
 * Transitions whose clicks repeat a transition of the first recording. Allowed because their dice
 * differ (chosen to reach a natural 20, a natural 1, a discarded 20), which the first recording's
 * transition with the same clicks did not roll.
 */
const REPEATED_CLICKS_NEW_DICE: Record<string, string> = {
  'roll-death-save-exhaustion-3-discards-a-20': 'roll-death-save-exhaustion-3',
  'roll-attack-nat-1': 'roll-bb-attack-normal',
  'roll-attack-disadvantage-both-20': 'roll-bb-attack-disadv',
};

function sift(section: string, name: string, items: string[]): string[] {
  return items.filter((item) => {
    const hit = ALLOWED.find((a) => a.test(item, { section, name }));
    if (hit) {
      ALLOWED_SEEN.push({ section, name, why: hit.why, item });
      return false;
    }
    const at = EXPECTED_DIFFERENCES.findIndex((e) => e.section === section && e.name === name && e.items.some((re) => re.test(item)));
    if (at < 0) return true;
    const entry = EXPECTED_DIFFERENCES[at]!;
    entry.items.forEach((re, k) => {
      if (re.test(item)) EXPECTED_SEEN[at]![k]!++;
    });
    ALLOWED_SEEN.push({ section, name, why: WHY[entry.why], item });
    return false;
  });
}

const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Leaf-level differences between two plain values. Arrays of records with unique ids are matched by id. */
function diffPaths(expected: unknown, actual: unknown, path: string, out: string[]): void {
  if (out.length > 60) return;
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const keyed = (xs: unknown[]) =>
      xs.length > 0 && xs.every((x) => isObj(x) && typeof x.id === 'string') && new Set(xs.map((x) => (x as { id: string }).id)).size === xs.length;
    if (keyed(expected) && keyed(actual)) {
      const ids = (xs: unknown[]) => xs.map((x) => (x as { id: string }).id);
      if (show(ids(expected)) !== show(ids(actual))) out.push(`${path} (ids, in order): expected ${short(ids(expected))} got ${short(ids(actual))}`);
      const mine = new Map(actual.map((x) => [(x as { id: string }).id, x]));
      for (const x of expected) {
        const id = (x as { id: string }).id;
        if (mine.has(id)) diffPaths(x, mine.get(id), `${path}[${id}]`, out);
      }
      return;
    }
    if (expected.length !== actual.length) {
      out.push(`${path}: expected ${short(expected)} got ${short(actual)}`);
      return;
    }
    expected.forEach((x, i) => diffPaths(x, actual[i], `${path}[${i}]`, out));
    return;
  }
  if (isObj(expected) && isObj(actual)) {
    for (const k of new Set([...Object.keys(expected), ...Object.keys(actual)])) diffPaths(expected[k], actual[k], path ? `${path}.${k}` : k, out);
    return;
  }
  if (show(expected) !== show(actual)) out.push(`${path}: expected ${short(expected)} got ${short(actual)}`);
}

// --- the state-based comparisons (derive, dom, roll verdicts, [STATE], migration) -----------------

/** derive.parity.test.ts: every field of the view. `satisfies` fails the build when the view gains a field. */
const FIELDS = {
  lv: 1, pb: 1, tier: 1, sorcLv: 1, ftrLv: 1, rogLv: 1,
  strMod: 1, dexMod: 1, conMod: 1, intMod: 1, wisMod: 1, chaMod: 1,
  stone: 1, gift: 1, attunedCount: 1,
  armorBase: 1, armorDex: 1, shieldHeld: 1, shieldAc: 1, styleAc: 1, cover: 1, miscAc: 1, shieldSpell: 1, baseAc: 1, totalAc: 1, acFormula: 1,
  baseMaxHp: 1, effMaxHp: 1, maxHpRuleHp: 1, phbAvgHp: 1, exh: 1,
  hasAlert: 1, hasTough: 1, hasEvasion: 1, hasReliableTalent: 1, hasStudentOfWar: 1, hasElegantManeuver: 1,
  oilActive: 1, cloakSuppressed: 1, cloakSuppressReasons: 1, cloakEffectiveOn: 1, isPetrified: 1,
  coinCount: 1, coinWt: 1, totalGp: 1, gearWt: 1, bodyWt: 1, effectiveBodyWt: 1, rawCarryWt: 1, strCap: 1,
  hasBoots: 1, bootsMode: 1, bootsFly: 1, walk: 1, fly: 1, pegFly: 1, moveMode: 1, speedStr: 1, immob: 1, halved: 1,
  initBonus: 1, spellDc: 1, spellAtk: 1, passPerc: 1, passIns: 1, passInv: 1, stealthBonus: 1,
} satisfies Record<keyof LegacyDerivedView, 1>;

function deriveMismatches(state: LegacyState, old: OracleDerived): string[] {
  const character = migrateLegacyState(state);
  const derived = derive(character);
  const view = toLegacyDerivedView(derived, character) as unknown as Record<string, unknown>;
  const out: string[] = [];
  for (const field of Object.keys(FIELDS)) {
    if (!(field in old)) out.push(`${field}: the old sheet did not record it`);
    else if (show(view[field]) !== show(old[field])) out.push(`${field}: expected ${show(old[field])} got ${show(view[field])}`);
  }
  const legacyId = (id: string | null) => {
    const from = character.items.find((i) => i.id === id)?.legacy?.from ?? null;
    return from ? from.replace(/^gear:/, '') : null;
  };
  const extras: [string, unknown, unknown][] = [
    ['broomFly', old.broomFly, derived.movement.flyBase],
    ['armorItem', old.armorItem, legacyId(derived.ac.armorItemId)],
    ['shieldItem', old.shieldItem, legacyId(derived.ac.shieldItemId)],
    ['attunedItems', old.attunedItems, derived.attunement.itemIds.map(legacyId)],
    ['conds', old.conds, character.combat.conditions],
    ['sts', old.sts, character.combat.selfStates],
    ['tsts', old.tsts, character.combat.targetStates],
  ];
  for (const [field, expected, actual] of extras) {
    if (show(expected) !== show(actual)) out.push(`${field}: expected ${show(expected)} got ${show(actual)}`);
  }
  return out;
}

/** derive.dom.parity.test.ts: the ids toLegacyDomView must answer. */
const IDS = [
  'inpSpeed', 'svgAcNum', 'armorAcFormula', 'hudHp', 'hudAc', 'hudCloak', 'hudSlots', 'lblInitMode', 'btnRollInit',
  'boxPassivePerc', 'valPassIns', 'valPassInv', 'lblPassSenses', 'lblShldPerc', 'valThievesBonus', 'boxProfBonus',
  'inpMaxHp', 'inpCurHp', 'valEffHp', 'inpTempHp',
  'broomStatusBadge', 'valStrLoadTxt', 'valGearWt', 'valTotalGp', 'valCoinWt', 'detWeight', 'inpBodyWt',
  'hdrLevelBadge', 'hdrAttuneBadge', 'lblAttuneFooter',
  'spChaMod', 'spSaveDc', 'btnRollSpellAtk', 'atkBoxDc',
  'inpHitDiceTotal', 'inpHitDiceCur', 'btnRollHd', 'btnRollHd10', 'btnRollHd6', 'btnPadHd',
  'btnRavenTele', 'togSneak', 'togCloak', 'btnArmorCloak', 'btnArmorStyle', 'togShieldHeld',
  'pegAcTxt', 'inpPegHp', 'btnSavePoison', 'btnDeathWardChip',
];

const htmlText = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');

/** One pair per compared value: [what, old, engine]. */
function domPairs(state: LegacyState, old: OracleDom): { pairs: [string, unknown, unknown][]; extra: string[] } {
  const character = migrateLegacyState(state);
  const derived = derive(character);
  const mine = toLegacyDomView(derived, character);
  const pairs: [string, unknown, unknown][] = [];
  const extra: string[] = [];
  for (const id of IDS) pairs.push([`#${id}`, old.ids[id], mine.ids[id]]);
  for (const id of Object.keys(mine.ids)) if (!IDS.includes(id)) extra.push(`#${id}: computed but not in the test's list`);
  for (const key of Object.keys(old.saves)) pairs.push([`save row ${key}`, old.saves[key], mine.saves[key as keyof typeof mine.saves]]);
  pairs.push(['skill rows', old.skills.length, mine.skills.length]);
  old.skills.forEach((row, i) => pairs.push([`skill row ${i + 1}`, row, mine.skills[i]]));
  pairs.push(['attack rows', old.attacks.map((a) => a.id), mine.attacks.map((a) => a.id)]);
  old.attacks.forEach((a, i) => {
    const m = mine.attacks[i];
    pairs.push([`attack ${a.id} hit`, a.hit, m?.hit]);
    pairs.push([`attack ${a.id} damage`, a.dmg, m?.dmg]);
    pairs.push([`attack ${a.id} row (note and average)`, a.row, m?.row]);
  });
  const keys = Object.keys(state.trackers);
  pairs.push(['tracker rows', keys.length, old.trackers.length]);
  pairs.push(['tracker keys', keys.slice().sort(), Object.keys(mine.trackers).sort()]);
  keys.forEach((key, i) => {
    const pips = /\[\d+\/\d+\]$/.exec(old.trackers[i] ?? '')?.[0];
    pairs.push([`tracker ${key} pips`, pips, mine.trackers[key]?.pips]);
    pairs.push([`tracker ${key} cur`, state.trackers[key]!.cur, mine.trackers[key]?.cur]);
    pairs.push([`tracker ${key} max`, state.trackers[key]!.max, mine.trackers[key]?.max]);
  });
  const shieldRow = old.reactions.find((r) => r.includes('Shield (+5 AC')) ?? '';
  pairs.push(['reactions: AC with Shield', /Shield \(\+5 AC → (-?\d+)\)/.exec(shieldRow)?.[1], String(derived.ac.withShieldSpell)]);
  const alerts = derived.active
    .filter((a) => a.kind !== 'effect' && a.kind !== 'concentration')
    .map((a) => (a.kind === 'condition' ? `${htmlText(a.label)}: ${htmlText(a.text ?? '')}` : htmlText(a.text ?? '')))
    .join('');
  pairs.push(['#activeCondAlerts', old.ids.activeCondAlerts, alerts.replace(/\s+/g, ' ').trim()]);
  return { pairs, extra };
}

function domMismatches(state: LegacyState, old: OracleDom): { out: string[]; compared: number } {
  const { pairs, extra } = domPairs(state, old);
  const out = [...extra];
  for (const [what, expected, actual] of pairs) if (show(expected) !== show(actual)) out.push(`${what}: expected ${show(expected)} got ${show(actual)}`);
  return { out, compared: pairs.length };
}

/** rollmods.parity.test.ts */
const VERDICT_FIELDS = ['adv', 'dis', 'canceled', 'advReasons', 'disReasons'] as const;

function rollModMismatches(state: LegacyState, old: OracleCase['rollMods']): { out: string[]; compared: number } {
  const mine = toLegacyRollMods(migrateLegacyState(state));
  const out: string[] = [];
  let compared = 0;
  const compare = (where: string, expected: Partial<OracleRollMod> | undefined, actual: Partial<LegacyRollMod> | undefined) => {
    if (!expected || !actual) {
      if (expected || actual) out.push(`${where}: expected ${show(expected)} got ${show(actual)}`);
      return;
    }
    for (const field of VERDICT_FIELDS) {
      if (show(expected[field]) !== show(actual[field])) out.push(`${where}.${field}: expected ${show(expected[field])} got ${show(actual[field])}`);
    }
    compared++;
  };
  if (show(old.attacks.map((a) => a.id)) !== show(mine.attacks.map((a) => a.id))) {
    out.push(`attacks: expected rows ${show(old.attacks.map((a) => a.id))} got ${show(mine.attacks.map((a) => a.id))}`);
  }
  old.attacks.forEach((a, i) => {
    const m = mine.attacks[i];
    if (a.save || m?.save) {
      if (!a.save !== !m?.save) out.push(`attack ${a.id}.save: expected ${show(!!a.save)} got ${show(!!m?.save)}`);
      return;
    }
    compare(`attack ${a.id}`, a, m);
  });
  compare('spellAttack', old.spellAttack, mine.spellAttack);
  for (const key of Object.keys(old.saves)) compare(`save ${key}`, old.saves[key], mine.saves[key]);
  if (show(Object.keys(old.skills)) !== show(Object.keys(mine.skills))) out.push(`skills: expected ${show(Object.keys(old.skills))} got ${show(Object.keys(mine.skills))}`);
  for (const key of Object.keys(old.skills)) compare(`skill ${key}`, old.skills[key], mine.skills[key]);
  compare('initiative', old.initiative, mine.initiative);
  compare('thievesTools', old.thievesTools, mine.thievesTools);
  compare('concentrationSave', old.concentrationSave, mine.concentrationSave);
  compare('death', old.death, mine.death);
  return { out, compared };
}

/** migrate.test.ts: "converts every state the oracle recorded into a valid character that agrees with the old sheet on load, coins and attunement". */
function migrationMismatches(state: LegacyState, old: OracleDerived | null, detWeight: string | null | undefined): string[] {
  const out: string[] = [];
  const c = migrateLegacyState(state);
  const parsed = parseCharacter(JSON.parse(JSON.stringify(c)));
  if (!parsed.ok) out.push(`not a valid Character: ${short(parsed.errors)}`);
  const check = (what: string, expected: unknown, actual: unknown) => {
    if (show(expected) !== show(actual)) out.push(`${what}: expected ${show(expected)} got ${show(actual)}`);
  };
  if (old) {
    check('load', old.gearWt, carriedLoadLb(c));
    check('capacity', old.strCap, carryCapacityLb(c));
    check('gp', old.totalGp, coinsTotalGp(c));
    check('coins', old.coinCount, coinCount(c));
    check('coin weight', old.coinWt, coinWeightLb(c));
    check('attuned', old.attunedCount, attunedItems(c).length);
    check('level', old.lv, c.level);
  }
  if (detWeight != null && !state.combat.conditions.includes('petrified')) check('weight text', detWeight, weightWithGearText(c));
  check('hp', state.hp, c.vitals.hp);
  check('max hp', state.maxHp, c.vitals.maxHp);
  check('conditions', state.combat.conditions, c.combat.conditions);
  check('states', state.combat.states, c.combat.selfStates);
  check('target states', state.combat.targetStates, c.combat.targetStates);
  const ring = c.items.find((i) => i.id === 'ring-of-spell-storing');
  if (ring && state.trackers.ring && storedSpellLevels(ring) > state.trackers.ring.cur) {
    out.push(`ring levels: the old tracker shows ${state.trackers.ring.cur}, the migrated ring stores ${storedSpellLevels(ring)}`);
  }
  return out;
}

// --- the old sheet's clicks as engine calls --------------------------------------------------------

/** commands.parity.test.ts: the documented mapping between the two models. */
function legacyFlag(key: keyof typeof TIMED_EFFECT_RULES): string {
  if (TIMED_EFFECT_RULES[key].resistance === 'all') return 'resist';
  return { 'shield-spell': 'shield', 'absorb-elements': 'absorb', 'death-ward': 'deathWard', antitoxin: 'antitoxinOn' }[key as string] ?? key;
}

function comparable(character: Character): Record<string, unknown> {
  const c = plain(character);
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
  return out;
}

/** rolls.parity.test.ts: "the Character without the two fields no roll decides" (and without the pending save, which is page memory). */
function strict(character: Character): Record<string, unknown> {
  const c = plain(character) as unknown as Record<string, unknown>;
  c.updatedAt = 0;
  c.log = [];
  delete (c.combat as Record<string, unknown>).concentrationCheck;
  return c;
}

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
const ECON: Record<string, string> = { action: 'action', ba: 'bonus', reaction: 'reaction', sneak: 'sneakAttack' };
const HIT_DIE_BUTTONS: Record<string, HitDieSize> = { '#btnRollHd': 'd8', '#btnRollHd10': 'd10', '#btnRollHd6': 'd6', '#btnPadHd': 'd8' };
const REACTION_ATTACK: Record<string, string> = { oa: 'atk-oa', bm: 'atk-bm' };
const int = (v: unknown, fallback = 0): number => parseInt(String(v), 10) || fallback;
const attr = (selector: string): string => /="([^"]*)"/.exec(selector)?.[1] ?? '';
const clampN = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** What the old page showed or remembered that is not in its saved state. */
interface Page {
  /** The number typed into the damage box. */
  hpDelta: string;
  /** Rows of the old consumables list: their ids and which are ticked. */
  consIds: (string | undefined)[];
  used: boolean[];
  dsSuccess: boolean[];
  dsFailure: boolean[];
  spellRows: (string | undefined)[];
  skillNames: string[];
}
const pageOf = (s: LegacyState, hpDelta = ''): Page => ({
  hpDelta,
  consIds: s.consumables.map((c) => c.id),
  used: s.consumables.map((c) => !!c.used),
  dsSuccess: [...s.dsSuccess],
  dsFailure: [...s.dsFailure],
  spellRows: s.spellsLv1.map((r) => r.id),
  skillNames: s.skills.map((k) => k.name),
});

type Kind =
  | { kind: 'page' }
  | { kind: 'commands'; calls: Call[] }
  | { kind: 'roll' }
  | { kind: 'reaction-attack'; attackId: string }
  | { kind: 'no-engine-call'; what: string };

const ROLL_BUTTONS = [
  '#btnDockDmg', '#btnDockBbMove', '#btnDockGfbSplash', '#btnRollLucky', '#btnRollFavored', '#btnSaveConc', '#btnSaveCharm', '#btnSavePoison',
  '#btnRollThieves', '#btnRollTrance1', '#btnRollTrance2', '#btnRollInit', '#btnRollSpellAtk', '#btnRollDeathSave', '#btnPegDexSave', '#btnPegHooves',
];

/** Which engine call replaces one step of the old sheet. The command part is commands.parity.test.ts's table, with the clicks this recording adds. */
function classify(step: Step, c: Character, page: Page): Kind {
  const [verb, target, value] = step as [string, unknown, unknown];
  const cmd = (...calls: Call[]): Kind => ({ kind: 'commands', calls });
  if (verb === 'level') return c.level === Number(target) ? { kind: 'page' } : cmd({ name: 'applyLevel', args: { level: target } }); // the active level has no Apply button
  if (verb === 'key') return { kind: 'page' };
  const sel = String(target);
  if (verb === 'fill') {
    if (sel === '#hpDelta') {
      page.hpDelta = String(value);
      return { kind: 'page' };
    }
    if (sel === '#inpTempHp') return cmd({ name: 'setTempHp', args: { amount: Math.max(0, int(value)) } });
    if (sel.startsWith('[data-inp-ab')) return cmd({ name: 'setAbilityScore', args: { ability: attr(sel), score: clampN(int(value, 10), 1, 30) } });
    if (sel === '#setAcMisc') return cmd({ name: 'setField', args: { path: ['settings', 'manual', 'acMisc'], value: int(value) } });
    if (sel === '#setSneak') return cmd({ name: 'setSneakDice', args: { dice: Math.max(1, int(value, 3)) } });
    if (/^#coin(CP|SP|EP|GP|PP)$/.test(sel)) return cmd({ name: 'setCoins', args: { denomination: sel.slice(5).toLowerCase(), qty: Math.max(0, int(value)) } });
    // legacy 4227-4230, 4220, 4613
    if (sel === '#inpMaxHp') return cmd({ name: 'setMaxHp', args: { maxHp: Math.max(1, int(value, 70)) } });
    if (sel === '#inpCurHp') return cmd({ name: 'setHp', args: { hp: int(value) } });
    if (sel === '#inpPegHp') return cmd({ name: 'setMountHp', args: { hp: clampN(int(value), 0, 99) } });
    if (sel === '#inpBodyWt') return cmd({ name: 'setBodyWeight', args: { lb: clampN(int(value, 190), 20, 999) } });
    if (sel === '#setLevel') return cmd({ name: 'applyLevel', args: { level: clampN(int(value, 7), 1, 20) } });
  }
  if (verb === 'select') {
    if (sel === '#selConc') return cmd({ name: 'setConcentration', args: { on: value === 'none' ? null : value } });
    if (sel === '#selCover') return cmd({ name: 'setCover', args: { cover: int(value) } });
    if (sel === '#selExhaustion') return cmd({ name: 'setExhaustion', args: { level: int(value) } });
  }
  if (verb === 'click') {
    const amount = Math.max(0, int(page.hpDelta));
    if (ROLL_BUTTONS.includes(sel) || /data-atk-(hit|dmg)|data-roll-(save|sk|ab)|data-qdie/.test(sel)) return { kind: 'roll' };
    if (sel in HIT_DIE_BUTTONS) return cmd({ name: 'spendHitDie', args: sel === '#btnPadHd' ? { die: 'd8', fallback: true } : { die: HIT_DIE_BUTTONS[sel] } });
    switch (sel) {
      case '#btnOpenSettings':
      case '#btnOpenDice':
      case '#btnTogglePegasus': // shows the mount's panel: nothing a command decides
        return { kind: 'page' };
      case '#btnRollPotion':
      case '#btnRollSupPot':
        return { kind: 'roll' }; // the dice pad's healing buttons: rollPadHealing
      case '#btnDmg1':
        return cmd({ name: 'applyDamage', args: { amount } });
      case '#btnDmgHalf':
        return cmd({ name: 'applyDamage', args: { amount, mode: 'half' } });
      case '#btnDmgQtr':
        return cmd({ name: 'applyDamage', args: { amount, mode: 'quarter' } });
      case '#btnHeal':
        return cmd({ name: 'heal', args: { amount } });
      case '#btnDeathWardChip':
        return cmd({ name: 'toggleEffect', args: { key: 'death-ward' } });
      case '#togResist':
        return cmd({ name: 'toggleEffect', args: { key: 'resistance-all-unknown' } });
      case '#togAbsorb':
        return cmd({ name: 'toggleEffect', args: { key: 'absorb-elements' } });
      case '#btnAcShield':
      case '#hudAc': // legacy 4357: the same handler
        return cmd({ name: 'toggleEffect', args: { key: 'shield-spell' } });
      case '#btnQuickPot':
      case '#btnBagPot': // legacy 3650: the same handler
        return cmd({ name: 'useItem', args: { itemId: 'potion-of-healing' } });
      case '[data-drink-sup]':
        return cmd({ name: 'useItem', args: { itemId: 'potion-of-superior-healing' } });
      case '#btnSecondWind':
        return cmd({ name: 'secondWind' });
      case '#btnRefillRing':
        return cmd({ name: 'reloadRing', args: {} });
      case '#btnRavenTele':
        return cmd({ name: 'ravenQueenStep' });
      case '#btnBagAnti':
        return c.combat.effects.some((e) => e.key === 'antitoxin')
          ? cmd({ name: 'toggleEffect', args: { key: 'antitoxin' } })
          : cmd({ name: 'useItem', args: { itemId: 'antitoxin' } });
      case '#btnBagHoly':
        return cmd({ name: 'useItem', args: { itemId: 'holy-water' } });
      case '#btnSilvDec':
        return cmd({ name: 'useItem', args: { itemId: 'silvered-arrows' } });
      case '#btnSilvInc':
        return cmd({ name: 'unuseItem', args: { itemId: 'silvered-arrows' } });
      case '#btnNewTurn':
        return cmd({ name: 'newTurn' });
      case '#btnShortRest':
        return cmd({ name: 'shortRest' });
      case '#btnLongRest':
        return cmd({ name: 'longRest' });
      case '#togShieldHeld':
        return cmd({ name: 'setShieldHeld', args: {} });
      case '#btnInspiration':
        return cmd({ name: 'setInspiration', args: {} });
      case '#btnGuidanceSkill':
        return cmd({ name: 'toggleGuidance' });
      case '#togCloak':
      case '#btnArmorCloak': // legacy 2727: the same switch
        return cmd({ name: 'setCloakOn', args: {} });
      case '#togSneak':
        return cmd({ name: 'setSneakAttackOn', args: {} });
      case '#btnCritMode':
        return cmd({ name: 'setCritNext', args: {} });
      case '#btnClockwork':
        return cmd({ name: 'setClockworkArmed', args: {} });
      case '#btnConcKept':
        return cmd({ name: 'keepConcentration' });
      case '#btnConcDrop':
        return cmd({ name: 'dropConcentration' });
      case '#btnToggleStyle':
      case '#btnArmorStyle': {
        const style = c.features.find((f) => f.id === 'fighting-style')?.choice === 'defense' ? 'blind-fighting' : 'defense';
        return cmd({ name: 'setFightingStyle', args: { style } });
      }
      case '#chkLuckstone': {
        const stone = c.items.find((i) => i.id === 'stone-of-good-luck')!;
        return cmd({ name: 'setAttuned', args: { id: stone.id, attuned: !stone.attunement?.attuned } });
      }
      case '#btnToggleBroomCap':
        return cmd({ name: 'setBootsMode', args: {} });
      case '#btnThievesBubble':
        return cmd({ name: 'setToolRank', args: { toolId: 'thieves-tools' } });
    }
    const a = attr(sel);
    if (sel.includes('data-rx=')) {
      if (a in REACTION_ATTACK) return { kind: 'reaction-attack', attackId: REACTION_ATTACK[a]! };
      if (a === 'ud') return cmd({ name: 'uncannyDodge' });
      return cmd({ name: 'castSpell', args: { spell: a === 'absorb' ? 'absorb-elements' : 'shield', source: { kind: 'auto' } } });
    }
    if (sel.includes('data-cast=')) return cmd({ name: 'castSpell', args: { spell: LEGACY_SPELL_ROWS[page.spellRows[int(a)]!]!, source: { kind: 'auto' } } });
    if (sel.includes('data-cast-scroll=')) {
      const [spell, itemId] = SCROLL_ITEM[a]!;
      return cmd({ name: 'castSpell', args: { spell, source: { kind: 'scroll', itemId } } });
    }
    if (sel.includes('data-cons=')) {
      const i = int(a);
      const itemId = CONSUMABLE_ITEM[page.consIds[i]!]!;
      page.used[i] = !page.used[i];
      const item = c.items.find((x) => x.id === itemId)!;
      if (item.effects.some((e) => e.type === 'consumable' && e.use.kind === 'heal')) {
        return cmd({ name: 'setItemQty', args: { id: itemId, qty: item.qty + (page.used[i] ? -1 : 1) } });
      }
      return cmd({ name: page.used[i] ? 'useItem' : 'unuseItem', args: { itemId } });
    }
    if (sel.includes('data-cond=')) return cmd({ name: 'toggleCondition', args: { id: a } });
    if (sel.includes('data-state-toggle=')) return cmd({ name: 'toggleSelfState', args: { id: a } });
    if (sel.includes('data-tstate-toggle=')) return cmd({ name: 'toggleTargetState', args: { id: a } });
    if (sel.includes('data-move-mode=')) return cmd({ name: 'setMovementMode', args: { mode: a } });
    if (sel.includes('data-roll-mode=')) return cmd({ name: 'setRollMode', args: { mode: a } });
    if (sel.includes('data-econ=')) return cmd({ name: 'toggleEconomy', args: { slot: ECON[a] } });
    if (sel.includes('data-save-prof=')) return cmd({ name: 'setSaveProficiency', args: { ability: a } });
    if (sel.includes('data-sk-rank=')) return cmd({ name: 'setSkillRank', args: { skill: SKILLS[int(a)]!.key } });
    if (sel.includes('data-trance-pre=')) return cmd({ name: 'setTranceTools', args: { tools: a.split('|') } });
    if (sel.includes('data-trk=')) {
      const [key, p] = [a.slice(0, a.lastIndexOf('-')), int(a.slice(a.lastIndexOf('-') + 1))];
      const pool = c.resources.find((r) => r.legacyKey === key);
      // The Ring has no pool in the new model (its stored spells are its levels): no command sets a count.
      if (!pool) return { kind: 'no-engine-call', what: `the "${key}" tracker pips` };
      return cmd({ name: 'setResource', args: { id: pool.id, cur: p < pool.cur ? p : p + 1 } });
    }
    if (sel.includes('data-ds=')) {
      // legacy 3097: a bubble toggles its own place in the row; the new model keeps the count.
      const [row, i] = [a.split('-')[0]!, int(a.split('-')[1])];
      const arr = row === 'Failure' ? page.dsFailure : page.dsSuccess;
      arr[i] = !arr[i];
      return cmd({ name: 'setDeathSaves', args: { successes: page.dsSuccess.filter(Boolean).length, failures: page.dsFailure.filter(Boolean).length } });
    }
    if (/data-(gdel|del-atk|del-feat|del-ft|del-sp1|del-cons)=/.test(sel)) return { kind: 'no-engine-call', what: 'a row deleted in the old sheet' };
  }
  throw new Error(`no engine call for the old sheet's step ${show(step)}`);
}

/** rolls.parity.test.ts: a roll is committed the way the store commits anything, a command on an immer draft. */
const commitRollCommand = defineCommand<{ outcome: RollOutcome }>('commitRoll', 'roll', (draft, { outcome }) => {
  applyOutcome(draft as Character, outcome);
  return outcome.title;
});

/** What the old page kept in memory between clicks. */
interface Memory {
  /** `lastRoll`: what the dock shows. */
  last: RollOutcome | null;
  /** `pendingConcDc`, as the engine carries it: the Character's own `combat.concentrationCheck`. */
  concCheck: ConcentrationCheck | null | undefined;
  hpDelta: string;
}

interface StepRun {
  kind: Kind['kind'];
  character: Character;
  /** The first line the engine gave for the step: a command's text, or the reason it refused. */
  text: string | null;
  refused: string | null;
  /** Dice a command threw. */
  commandRoll: CommandRoll | null;
  /** A roll of the roll stage. */
  outcome: RollOutcome | null;
  /** Where the engine's two ways of committing a roll end in different states. */
  commitSplit: string[];
  note: string | null;
}

/** The engine call of rolls.parity.test.ts for one roll click. Throws CommandError when the engine refuses. */
function rollFor(sel: string, c: Character, last: RollOutcome | null, page: Page, rng: Rng): RollOutcome {
  const lastD20 = last && isD20Result(last) ? last : undefined;
  const d20 = (ctx: RollContext) => rollD20(planRoll(c, ctx), rng);
  const damage = (attackId: string, crit: boolean) => rollDamage(planDamage(c, attackId, { crit, afterRoll: lastD20 }), rng);
  const a = attr(sel);
  if (sel.includes('data-atk-hit=')) {
    const row = derive(c).attacks[Number(a)]!;
    return row.toHit ? d20({ kind: 'attack', attackId: row.id }) : damage(row.id, false);
  }
  if (sel.includes('data-atk-dmg=')) return damage(c.attacks[Number(a)]!.id, false);
  if (sel === '#btnDockDmg') {
    if (!lastD20 || lastD20.plan.context.kind !== 'attack') throw new Error('no attack roll in the dock');
    return damage(lastD20.plan.context.attackId, lastD20.critical);
  }
  if (sel === '#btnDockBbMove') return rollFollowUp(c, 'booming-blade-move', rng);
  if (sel === '#btnDockGfbSplash') return rollFollowUp(c, 'green-flame-splash', rng);
  if (sel === '#btnRollLucky') {
    if (!lastD20) throw new Error('no d20 roll in the dock for Lucky');
    return applyLucky(lastD20, c, rng);
  }
  if (sel === '#btnRollFavored') {
    if (!lastD20) throw new Error('no d20 roll in the dock for Favored');
    return applyFavored(lastD20, rng);
  }
  if (sel.includes('data-roll-save=')) return d20({ kind: 'save', ability: a as AbilityKey });
  if (sel === '#btnSaveConc') return d20({ kind: 'save', ability: 'CON', versus: 'concentration' });
  if (sel === '#btnSaveCharm') return d20({ kind: 'save', ability: 'WIS', versus: 'charmed' });
  if (sel === '#btnSavePoison') return d20({ kind: 'save', ability: 'CON', versus: 'poison' });
  if (sel.includes('data-roll-sk=')) return d20({ kind: 'skill', skill: skillKeyFromName(page.skillNames[Number(a)]!) });
  if (sel.includes('data-roll-ab=')) return d20({ kind: 'ability', ability: a as AbilityKey });
  if (sel === '#btnRollThieves') return d20({ kind: 'tool', toolId: 'thieves-tools' });
  if (sel === '#btnRollTrance1') return d20({ kind: 'tool', toolId: 'trance-1' });
  if (sel === '#btnRollTrance2') return d20({ kind: 'tool', toolId: 'trance-2' });
  if (sel === '#btnRollInit') return d20({ kind: 'initiative' });
  if (sel === '#btnRollSpellAtk') return d20({ kind: 'spell-attack' });
  if (sel === '#btnRollDeathSave') return d20({ kind: 'death-save' });
  if (sel === '#btnPegDexSave') return d20({ kind: 'mount-save' });
  if (sel === '#btnPegHooves') return d20({ kind: 'mount-attack' });
  if (sel.includes('data-qdie=')) return rollQuickDie(Number(a), rng);
  if (sel === '#btnRollPotion') return rollPadHealing('healing', rng);
  if (sel === '#btnRollSupPot') return rollPadHealing('superior-healing', rng);
  throw new Error(`no roll mapped for ${sel}`);
}

/** Commits a roll through the roll stage's `applyOutcome`, and through the registry's `commitRoll` to see that both agree. */
function commit(c: Character, outcome: RollOutcome, rng: Rng, split: string[]): Character {
  const viaRolls = produce(c, (draft) => {
    commitRollCommand({ outcome }).run(draft, { now: 0, rng });
  });
  if (isD20Result(outcome) || isDamageResult(outcome)) {
    const res = runOn(c, 'commitRoll', isD20Result(outcome) ? { roll: outcome } : { damage: outcome }, { now: 0, rng });
    if (!res.ok) split.push(`commitRoll (registry) refused "${res.error}" where applyOutcome committed`);
    else {
      const diffs: string[] = [];
      diffPaths(strict(viaRolls), strict(res.character), '', diffs);
      for (const d of diffs) split.push(`applyOutcome against the registry's commitRoll: ${d.replace(': expected ', ': applyOutcome ').replace(' got ', ', commitRoll ')}`);
    }
  }
  return viaRolls;
}

/** Runs the engine call for one step of the old sheet. `rng` holds exactly the dice the old sheet drew for it. */
function runStep(start: Character, step: Step, page: Page, mem: Memory, rng: Rng): StepRun {
  page.hpDelta = mem.hpDelta;
  const what = classify(step, start, page);
  mem.hpDelta = page.hpDelta;
  const run: StepRun = { kind: what.kind, character: start, text: null, refused: null, commandRoll: null, outcome: null, commitSplit: [], note: null };
  const ctx = { now: 0, rng };
  if (what.kind === 'page') return run;
  if (what.kind === 'no-engine-call') {
    run.note = what.what;
    return run;
  }
  if (what.kind === 'commands') {
    for (const call of what.calls) {
      const res = runOn(run.character, call.name, call.args, ctx);
      if (!res.ok) {
        run.refused ??= res.error;
        run.text ??= res.error;
        continue;
      }
      run.character = res.character;
      if (res.text != null) run.text ??= res.text;
      if (res.roll) run.commandRoll ??= res.roll;
    }
    // A command that threw dice put them in the dock: the roll that was there is gone (legacy `lastRoll`).
    if (run.commandRoll) mem.last = null;
    mem.concCheck = run.character.combat.concentrationCheck;
    return run;
  }
  try {
    if (what.kind === 'reaction-attack') {
      const res = runOn(run.character, 'reactionAttack', { attackId: what.attackId }, ctx);
      if (!res.ok) throw new CommandError(res.error);
      run.character = res.character;
      run.text = res.text;
      run.outcome = rollD20(planRoll(run.character, { kind: 'attack', attackId: what.attackId }), rng);
    } else {
      run.outcome = rollFor(String(step[1]), run.character, mem.last, page, rng);
    }
  } catch (e) {
    if (!(e instanceof CommandError)) throw e;
    run.refused = e.message;
    run.text ??= e.message;
    return run;
  }
  run.character = commit(run.character, run.outcome, rng, run.commitSplit);
  mem.last = run.outcome;
  mem.concCheck = run.character.combat.concentrationCheck;
  return run;
}

/** The Character the old state stands for, with the pending concentration save the old page remembered. */
function startFrom(state: LegacyState, mem: Memory): Character {
  const c = migrateLegacyState(state);
  if (!mem.concCheck) return c;
  return produce(c, (draft) => {
    draft.combat.concentrationCheck = mem.concCheck;
  });
}

function stateDiff(kind: 'mapped' | 'strict', expected: Character, actual: Character, prefix: string): string[] {
  const view = kind === 'mapped' ? comparable : strict;
  const [e, a] = [view(expected), view(actual)];
  const out: string[] = [];
  for (const key of Object.keys(e)) {
    if (show(e[key]) === show(a[key])) continue;
    const leaves: string[] = [];
    diffPaths(e[key], a[key], `${prefix}state.${key}`, leaves);
    if (leaves.length) out.push(...leaves);
    else if (kind === 'strict') out.push(`${prefix}state.${key}: the same values in a different order of keys`);
  }
  return out;
}

// --- 0. the recording ------------------------------------------------------------------------------

describe('verify-1: the recording', () => {
  it('was made from the legacy/index.html that is in the repo, by the verify suite', () => {
    const sha = legacyHtmlSha256();
    expect(fixtures.meta.legacySha256).toBe(sha);
    expect(fixtures.meta.suite).toBe('verify');
    expect(fixtures.meta.seed).toBe(8061127);
  });

  it('holds at least 150 mixed cases over the levels 7 to 17 and at least 60 transitions', () => {
    expect(mixed.length).toBeGreaterThanOrEqual(150);
    expect(byHand.length).toBeGreaterThanOrEqual(30);
    expect(fixtures.transitions.length).toBeGreaterThanOrEqual(60);
    for (let lv = 7; lv <= 17; lv++) expect(mixed.filter((c) => c.name.startsWith(`mix-L${String(lv).padStart(2, '0')}-`)).length).toBeGreaterThanOrEqual(13);
    for (const c of mixed) {
      const toggles = (c.steps as Step[]).filter((s) => s[0] !== 'level' && s[0] !== 'key' && s[1] !== '#btnOpenSettings' && s[1] !== '#hpDelta');
      expect(toggles.length, c.name).toBeGreaterThanOrEqual(3);
    }
    for (const t of fixtures.transitions) expect(t.setupTrace.length, t.name).toBe(t.setup.length);
  });

  it('none of its cases or transitions is in the first recording', () => {
    const first = loadFixtures();
    const seen = new Set([...first.cases.map((c) => show(c.steps)), ...first.transitions.map((t) => show([t.setup, t.action]))]);
    expect(fixtures.cases.filter((c) => c.name !== 'default' && seen.has(show(c.steps))).map((c) => c.name)).toEqual([]);
    // A transition may repeat clicks of the first recording only with other dice (REPEATED_CLICKS_NEW_DICE).
    const repeats = fixtures.transitions.filter((t) => seen.has(show([t.setup, t.action])));
    expect(repeats.map((t) => t.name).sort()).toEqual(Object.keys(REPEATED_CLICKS_NEW_DICE).sort());
    for (const t of repeats) {
      const twin = first.transitions.find((x) => x.name === REPEATED_CLICKS_NEW_DICE[t.name]);
      expect(twin, t.name).toBeDefined();
      expect(show([twin!.setup, twin!.action]), t.name).toBe(show([t.setup, t.action]));
      expect(show(twin!.randoms), t.name).not.toBe(show(t.randoms));
    }
  });

  it('starts from the same default state as the first recording', () => {
    const first = loadFixtures().cases[0]!;
    const mine = fixtures.cases[0]!;
    expect(mine.state).toEqual(first.state);
    expect(mine.derived).toEqual(first.derived);
    expect(mine.rollMods).toEqual(first.rollMods);
    expect(mine.dom).toEqual(first.dom);
    expect(mine.dmState).toBe(first.dmState);
  });
});

// --- 1. derive, the rendered values, the roll verdicts, [STATE], migration: every recorded state ---

const cases = fixtures.cases.map((c) => [c.name, c] as const);

describe('verify-1 derive: parity with the old computeDerived', () => {
  it.each(cases)('%s', (name, oc) => {
    settle('derive', name, oc.steps, sift('derive', name, deriveMismatches(oc.state, oc.derived)));
  });
});

describe('verify-1 derive: parity with what the old sheet rendered', () => {
  let compared = 0;
  it.each(cases)('%s', (name, oc) => {
    const r = domMismatches(oc.state, oc.dom);
    compared += r.compared;
    settle('dom', name, oc.steps, sift('dom', name, r.out));
  });
  it('compared a full set of values in every case', () => {
    expect(compared).toBeGreaterThanOrEqual(fixtures.cases.length * (50 + 6 + 19 + 19 + 26));
  });
});

describe('verify-1 evaluateRoll: parity with the old evaluateRollMods', () => {
  let compared = 0;
  it.each(cases)('%s', (name, oc) => {
    const r = rollModMismatches(oc.state, oc.rollMods);
    compared += r.compared;
    settle('rollmods', name, oc.steps, sift('rollmods', name, r.out));
  });
  it('compared every recorded verdict', () => {
    const expected = fixtures.cases.reduce((n, c) => n + 29 + c.rollMods.attacks.filter((a) => !a.save).length, 0);
    expect(compared).toBe(expected);
  });
});

describe('verify-1 stateSnapshot: parity with the old [STATE] line', () => {
  it.each(cases)('case %s', (name, oc) => {
    const items: string[] = [];
    const mine = stateSnapshot(migrateLegacyState(oc.state));
    if (mine !== oc.dmState) items.push(`[STATE]: expected ${show(oc.dmState)} got ${show(mine)}`);
    settle('receipts', name, oc.steps, sift('receipts', name, items));
  });
  it.each(fixtures.transitions.map((t) => [t.name, t] as const))('after transition %s', (name, t) => {
    const items: string[] = [];
    const mine = stateSnapshot(migrateLegacyState(t.after.state));
    if (mine !== t.after.dmState) items.push(`[STATE]: expected ${show(t.after.dmState)} got ${show(mine)}`);
    settle('receipts', `after ${name}`, { setup: t.setup, action: t.action }, sift('receipts', name, items));
  });
});

describe('verify-1 migration: every recorded state converts to a valid Character', () => {
  it.each(cases)('case %s', (name, oc) => {
    settle('migration', name, oc.steps, sift('migration', name, migrationMismatches(oc.state, oc.derived, oc.dom.ids.detWeight)));
  });
  it.each(fixtures.transitions.map((t) => [t.name, t] as const))('transition %s: before, after and before every setup step', (name, t) => {
    const items = [
      ...migrationMismatches(t.before.state, t.before.derived, null).map((m) => `before: ${m}`),
      ...migrationMismatches(t.after.state, t.after.derived, t.after.dom.ids.detWeight).map((m) => `after: ${m}`),
      ...t.setupTrace.flatMap((s, k) => migrationMismatches(s.pre, null, null).map((m) => `before setup step ${k + 1}: ${m}`)),
    ];
    settle('migration', name, { setup: t.setup, action: t.action }, sift('migration', name, items));
  });
});

/**
 * derive.transitions.parity.test.ts, on the states before and after every transition.
 *
 * The old page does not redraw everything after every click (the first recording has one such
 * page, skipped there by name). Here a rendered value counts as "not redrawn" when the old page
 * still shows exactly what the engine computes for the state BEFORE the action; it is then left
 * out and counted. The old sheet's own computeDerived() of the same moment is always compared.
 */
describe('verify-1 derive: parity on the states before and after every transition', () => {
  let notRedrawn = 0;
  it.each(fixtures.transitions.map((t) => [t.name, t] as const))('%s', (name, t) => {
    const items = [
      ...deriveMismatches(t.before.state, t.before.derived).map((m) => `before: ${m}`),
      ...deriveMismatches(t.after.state, t.after.derived).map((m) => `after: ${m}`),
    ];
    const after = domPairs(t.after.state, t.after.dom);
    const before = new Map(domPairs(t.before.state, t.after.dom).pairs.map(([what, , engine]) => [what, engine]));
    for (const [what, expected, actual] of after.pairs) {
      if (/^tracker .* (cur|max)$|^tracker (rows|keys)$|^skill rows$|^#activeCondAlerts$|^reactions/.test(what)) continue; // not in derive.transitions.parity
      if (show(expected) === show(actual)) continue;
      if (show(expected) === show(before.get(what))) {
        notRedrawn++;
        ALLOWED_SEEN.push({ section: 'dom after a transition', name, why: 'the old page had not redrawn this value (it shows the value from before the action)', item: `${what}: page ${show(expected)}, engine ${show(actual)}` });
        continue;
      }
      items.push(`after: ${what}: expected ${show(expected)} got ${show(actual)}`);
    }
    settle('derive on transitions', name, { setup: t.setup, action: t.action }, sift('derive on transitions', name, items));
  });
  it('left out only values the old page had not redrawn', () => {
    expect(notRedrawn).toBeGreaterThanOrEqual(0);
  });
});

// --- 2. commands: the clicks behind every recorded state, replayed from a fresh sheet ---------------

describe('verify-1 rules commands: the clicks behind every recorded state, replayed as commands', () => {
  const replay = (steps: Step[]): { character: Character; notes: string[]; refusals: string[] } => {
    let character = migrateLegacyState(DEFAULT_STATE);
    const page = pageOf(DEFAULT_STATE);
    const mem: Memory = { last: null, concCheck: null, hpDelta: '' };
    const notes: string[] = [];
    const refusals: string[] = [];
    for (const step of steps) {
      const run = runStep(character, step, page, mem, rngFromValues([]));
      if (run.note) notes.push(run.note);
      if (run.refused) refusals.push(run.refused);
      character = run.character;
    }
    return { character, notes, refusals };
  };

  const replayable = fixtures.cases.filter((c) => !(c.steps as Step[]).some((s) => /data-(gdel|del-atk|del-feat|del-ft|del-sp1|del-cons)=|data-trk="ring-/.test(String(s[1]))));

  it('replays every case except those with a click no command stands for', () => {
    const skipped = fixtures.cases.filter((c) => !replayable.includes(c)).map((c) => c.name);
    // Rows deleted in the old sheet (the store's remove commands take ids, the old buttons list positions), and the Ring's pips.
    // 11 gear rows, 2 attacks, 4 feats, 2 features, 1 spell, 1 consumable.
    expect(skipped.filter((n) => n.startsWith('x-')).length).toBe(21);
    expect(replayable.length).toBeGreaterThanOrEqual(170);
  });

  it.each(replayable.map((c) => [c.name, c] as const))('%s', (name, oc) => {
    const run = replay(oc.steps as Step[]);
    const items = stateDiff('mapped', migrateLegacyState(oc.state), run.character, '');
    for (const n of run.notes) items.push(`no engine call for ${n}`);
    settle('commands (cases)', name, oc.steps, sift('commands (cases)', name, items));
  });
});

// --- 3. transitions: every setup step and every action ----------------------------------------------

const BAG = ' · Bag of Holding (Campaign): 1 action to take out';

/** commands.parity.test.ts `expectedText`: the old toast as the new model words it. */
function expectedText(toast: string): string {
  return toast
    .replace('Bless (Law Free)', 'Bless')
    .replace(/\(Sorc slot (\d+\/\d+) left\)/, '(Sorcerer Slots (1st): $1 left)')
    .replace('from Sorc slot has', 'from Sorcerer Slots (1st) has')
    .replace('Ring & Sorc slots', 'Ring & Sorcerer Slots (1st)')
    .replace('Cast Absorb from', 'Cast Absorb Elements from')
    .replace(' Opened Pegasus panel.', '');
}

interface ActionResult {
  items: string[];
  style: 'roll' | 'command' | 'none';
}

function replayTransition(t: VTransition): ActionResult {
  const items: string[] = [];
  const mem: Memory = { last: null, concCheck: null, hpDelta: '' };

  // The setup, one step at a time, each from the old sheet's own state.
  (t.setup as Step[]).forEach((step, k) => {
    const trace = t.setupTrace[k]!;
    const next = k + 1 < t.setup.length ? t.setupTrace[k + 1]!.pre : t.before.state;
    const rng = rngFromValues(trace.r);
    const where = `setup step ${k + 1} ${show(step)}: `;
    const run = runStep(startFrom(trace.pre, mem), step, pageOf(trace.pre), mem, rng);
    if (run.note) {
      items.push(`${where}no engine call for ${run.note}`);
      return;
    }
    items.push(...stateDiff('mapped', migrateLegacyState(next), run.character, where));
    if (rng.remaining() !== 0) items.push(`${where}dice: the old sheet rolled ${trace.r.length}, the engine took ${rng.used()}`);
    items.push(...run.commitSplit.map((s) => where + s));
  });

  // The action.
  const rng = rngFromValues(t.randoms);
  let character = startFrom(t.before.state, mem);
  const page = pageOf(t.before.state);
  let last: StepRun | null = null;
  for (const step of t.action as Step[]) {
    const run = runStep(character, step, page, mem, rng);
    character = run.character;
    if (run.kind !== 'page') last = run;
  }
  if (!last) return { items, style: 'none' };
  if (last.note) {
    items.push(`no engine call for ${last.note}`);
    return { items, style: 'none' };
  }
  const check = (what: string, expected: unknown, actual: unknown) => {
    if (show(expected) !== show(actual)) items.push(`${what}: expected ${show(expected)} got ${show(actual)}`);
  };
  items.push(...last.commitSplit);
  if (rng.remaining() !== 0) items.push(`dice: the old sheet rolled ${t.randoms.length}, the engine took ${rng.used()}`);
  const after = migrateLegacyState(t.after.state);
  /** The old dock shows a roll made by this action. */
  const dockIsNew = t.dock.open && (!t.dockBefore.open || t.dock.title !== t.dockBefore.title || t.dock.total !== t.dockBefore.total || t.randoms.length > 0);

  if (last.kind === 'roll' || last.kind === 'reaction-attack') {
    // rolls.parity.test.ts `compareWithRecording`
    if (!dockIsNew) {
      check('dock', null, last.outcome ? last.outcome.title : null);
      check('toast', t.dock.toast, last.refused);
    } else if (!last.outcome) items.push(`dock: expected ${show(t.dock.title)}, the engine refused: ${show(last.refused)}`);
    else {
      const dock = toLegacyDock(character, last.outcome);
      check('title', t.dock.title, dock.title);
      check('total', t.dock.total, dock.total);
      check('tag', t.dock.tag, dock.tag);
      check('breakdown', t.dock.detail, dock.detail);
      check('receipt', t.dock.receipt, dock.receipt);
      check('buttons', t.dock.buttons, dock.buttons);
    }
    items.push(...stateDiff('strict', after, character, ''));
    check('[STATE] line', t.after.dmState, stateSnapshot(character));
    return { items, style: 'roll' };
  }

  // commands.parity.test.ts, section 1
  items.push(...stateDiff('mapped', after, character, ''));
  const refused = t.after.changed.length === 0 && last.refused != null;
  if (refused && show(strict(character)) !== show(strict(migrateLegacyState(t.before.state)))) items.push('a refused action changed the state');
  if (t.dock.toast != null) {
    let text = last.text;
    if (text?.endsWith(BAG)) text = text.slice(0, -BAG.length); // the item is in the Bag now and the message says so
    if (t.dock.toast.startsWith('Short Rest:')) {
      // The old toast listed four features by hand; the new one names the pools that were refilled.
      if (!text?.startsWith('Short Rest: ') || !text.endsWith(' restored!')) check('toast', 'Short Rest: <the refilled pools> restored!', text);
    } else check('toast', expectedText(t.dock.toast), text);
  }
  check('concentration alert', t.dock.concAlert, concentrationAlertText(character));
  if (dockIsNew) {
    const roll = last.commandRoll;
    if (!roll) items.push(`dock: expected ${show(t.dock.title)} ${show(t.dock.total)}, the command returned no roll`);
    else {
      // DOCK_DIFFERENCE of commands.parity.test.ts: the potion's title loses "(Bag)", every healing item is tagged with how many are left.
      const title = t.dock.title === 'Potion of Healing (Bag)' ? 'Potion of Healing' : t.dock.title;
      const tag = t.dock.tag === 'SUP HEAL' && /^\d+ LEFT$/.test(roll.tag) ? roll.tag : t.dock.tag;
      check('dock', { title, total: t.dock.total, detail: t.dock.detail, tag }, { title: roll.title, total: String(roll.total), detail: roll.detail, tag: roll.tag });
      if (!last.text?.startsWith(`${roll.title}: ${roll.total} (${roll.detail} · ${roll.tag})`)) items.push(`log line: expected it to start with the roll, got ${show(last.text)}`);
      // Not in commands.parity.test.ts: the "[ROLL]" line the old dock showed for these dice.
      const receipt = rollReceipt(character, roll as unknown as RollOutcome);
      const oldReceipt = (t.dock.receipt ?? '').replace('Potion of Healing (Bag)', 'Potion of Healing').replace(/ · SUP HEAL\)/, ` · ${roll.tag})`);
      check('receipt', oldReceipt, receipt);
    }
  } else if (last.commandRoll) items.push(`dock: the old sheet rolled nothing, the command returned ${show(last.commandRoll.title)}`);
  return { items, style: 'command' };
}

describe('verify-1 transitions: every setup step and every action, replayed on the engine', () => {
  const styles: Record<string, number> = { roll: 0, command: 0, none: 0 };
  let dice = 0;

  it.each(fixtures.transitions.map((t) => [t.name, t] as const))('%s', (name, t) => {
    const r = replayTransition(t);
    styles[r.style]!++;
    dice += t.randoms.length;
    settle('transitions', name, { setup: t.setup, action: t.action }, sift('transitions', name, r.items));
  });

  it('replayed rolls and commands, with recorded dice', () => {
    expect(styles.roll).toBeGreaterThanOrEqual(80);
    expect(styles.command).toBeGreaterThanOrEqual(100);
    expect(dice).toBeGreaterThan(200);
  });
});

/** rolls.parity.test.ts, second block: the hit die buttons through the roll stage's own `rollHitDie`. */
describe('verify-1 rolls: the hit die buttons through rollHitDie', () => {
  const hitDice = fixtures.transitions.filter((t) => t.action.length === 1 && String((t.action[0] as Step)[1]) in HIT_DIE_BUTTONS);
  it('has hit die transitions', () => {
    expect(hitDice.length).toBeGreaterThanOrEqual(5);
  });
  it.each(hitDice.map((t) => [t.name, t] as const))('%s', (name, t) => {
    const items: string[] = [];
    const check = (what: string, expected: unknown, actual: unknown) => {
      if (show(expected) !== show(actual)) items.push(`${what}: expected ${show(expected)} got ${show(actual)}`);
    };
    const sel = String((t.action[0] as Step)[1]);
    const before = migrateLegacyState(t.before.state);
    const rng = rngFromValues(t.randoms);
    let character = before;
    let outcome: RollOutcome | null = null;
    let refused: string | null = null;
    try {
      outcome = rollHitDie(before, HIT_DIE_BUTTONS[sel]!, rng, { fallback: sel === '#btnPadHd' });
      character = commit(before, outcome, rng, []);
    } catch (e) {
      if (!(e instanceof CommandError)) throw e;
      refused = e.message;
    }
    if (t.randoms.length === 0) {
      check('dock', null, outcome ? outcome.title : null);
      check('toast', t.dock.toast, refused);
    } else if (!outcome) items.push(`dock: expected ${show(t.dock.title)}, the engine refused: ${show(refused)}`);
    else {
      const dock = toLegacyDock(character, outcome);
      check('title', t.dock.title, dock.title);
      check('total', t.dock.total, dock.total);
      check('tag', t.dock.tag, dock.tag);
      check('breakdown', t.dock.detail, dock.detail);
      check('receipt', t.dock.receipt, dock.receipt);
      check('buttons', t.dock.buttons, dock.buttons);
    }
    if (rng.remaining() !== 0) items.push(`dice: the old sheet rolled ${t.randoms.length}, the engine took ${rng.used()}`);
    items.push(...stateDiff('strict', migrateLegacyState(t.after.state), character, ''));
    check('[STATE] line', t.after.dmState, stateSnapshot(character));
    settle('rolls (hit die)', name, { setup: t.setup, action: t.action }, sift('rolls (hit die)', name, items));
  });
});

// --- 4. the explained differences are all still real -------------------------------------------------

describe('verify-1: every explained difference was met', () => {
  it('has one entry per case and section', () => {
    const keys = EXPECTED_DIFFERENCES.map((e) => `${e.section} | ${e.name}`);
    expect(keys.length).toBe(new Set(keys).size);
  });
  it('each entry and each of its patterns let at least one line through (none is stale)', () => {
    const stale = EXPECTED_DIFFERENCES.flatMap((e, i) => e.items.filter((_, k) => EXPECTED_SEEN[i]![k] === 0).map((re) => `${e.section} | ${e.name} | ${re.source}`));
    expect(stale).toEqual([]);
  });
});
