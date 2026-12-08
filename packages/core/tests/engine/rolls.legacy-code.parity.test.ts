/**
 * Parity with the old sheet's own roll code, beyond the recorded transitions.
 *
 * The recorded fixtures hold 62 rolls. This test runs the old roll functions themselves instead:
 * it lifts their source text out of legacy/index.html (`rollD20`, `rollAttackDamage`, `showRoll`,
 * `buildRollReceipt`, `buildDmStateSnapshot`, `spendHitDie` and the click handlers of the save,
 * skill, attack, death save, Pegasus, Lucky, Favored and follow-up buttons), gives them a page
 * that is only a few stub elements and a seeded `Math.random`, and plays the same clicks on the
 * old code and on the new engine, with the same dice, on old states the fixtures never recorded.
 *
 * After every click it compares what the fixtures compare: the dock (title, total, tag,
 * breakdown, the "[ROLL]" receipt, which buttons are offered), the number of dice taken, and the
 * whole state (`migrateLegacyState` of the old state against the Character the engine committed).
 * The "[STATE]" line is compared on every state as well.
 *
 * The states are the 161 recorded ones with random changes (fixed seed): the changes of
 * derive.legacy-code.parity.test.ts plus what matters to a roll (Clockwork armed, luck points,
 * Favored, crit next, the Absorb rider, death save pips, hit dice, HP, a pending concentration DC).
 * Each state is played through its attack rows (roll, Lucky and Favored when offered, damage,
 * follow-ups), saves, the situational saves, skills, tools, ability checks, initiative, the spell
 * attack, a death save, the Pegasus and the hit dice: a random pick of about 17 short sequences
 * per state by default (about 5,200 clicks), or every sequence over two rounds of states (about
 * 34,000 clicks, under a minute) with ROLL_PARITY_FULL=1 in the environment.
 *
 * Kept out of the random changes, for the reasons given in derive.legacy-code.parity.test.ts
 * (STR above DEX, unequipped stone or boots, removed feats, a SAVE row of kind melee), and:
 * - pool maxima: the old texts hard-code "/5", "/2" and "/3 LEFT", the engine prints the real maximum;
 * - an unequipped Clockwork Amulet row (an item's effects now need the item to be worn).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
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
import type { LegacyDock, RollOutcome } from '../../src/character/engine/rolls';
import type { Rng, RollContext } from '../../src/character/engine/types';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { LegacyState } from '../../src/legacy/types';
import { skillKeyFromName } from '../../src/character/model/catalog/rules';
import type { AbilityKey, Character, HitDieSize } from '../../src/character/model/types';
import { CommandError } from '../../src/character/store/commands';
import { loadFixtures } from '../oracleLoader';

/* eslint-disable @typescript-eslint/no-explicit-any */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const show = (v: unknown) => JSON.stringify(v);
const ABILITIES: AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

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

function counted(rng: Rng): Rng & { count(): number } {
  let n = 0;
  return Object.assign(
    () => {
      n++;
      return rng();
    },
    { count: () => n },
  );
}

// --- the old page, as much of it as the roll code touches ---------------------------------------

class StubElement {
  classes = new Set<string>();
  textContent: unknown = '';
  innerHTML = '';
  value = '';
  style: Record<string, string> = {};
  click: (() => void) | null = null;
  classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (c: string) => void this.classes.delete(c),
    toggle: (c: string, force?: boolean) => {
      const on = force ?? !this.classes.has(c);
      if (on) this.classes.add(c);
      else this.classes.delete(c);
      return on;
    },
    contains: (c: string) => this.classes.has(c),
  };
  get className(): string {
    return [...this.classes].join(' ');
  }
  set className(v: string) {
    this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  addEventListener(type: string, fn: () => void): void {
    if (type === 'click') this.click = fn;
  }
  setAttribute(): void {}
}

interface OldSheet {
  state: LegacyState;
  el(id: string): StubElement;
  last(): any;
  setPendingConcDc(dc: number | null): void;
  buildRollReceipt(): string;
  buildDmStateSnapshot(): string;
  computeDerived(s: LegacyState): Record<string, any>;
  rowAbility(key: string): void;
  rowSave(key: string): void;
  rowSkill(index: number): void;
  rowHit(index: number): void;
  rowDmg(index: number): void;
}

function oldSheetFactory(): (state: LegacyState, rng: Rng) => OldSheet {
  const lines = readFileSync(resolve(root, 'legacy/index.html'), 'utf8').split(/\r?\n/);
  const at = (needle: string, from = 0) => {
    const i = lines.findIndex((l, n) => n >= from && l.includes(needle));
    if (i < 0) throw new Error(`legacy/index.html: cannot find "${needle}"`);
    return i;
  };
  /** Lines from the one with `start` up to, not including, the next one with `end`. */
  const block = (start: string, end: string) => lines.slice(at(start), at(end, at(start) + 1)).join('\n');
  /** `count` lines starting at the one with `needle`: the body of a click handler of a rendered row. */
  const body = (needle: string, count: number) => lines.slice(at(needle), at(needle) + count).join('\n');

  const source = [
    'let lastRoll = null, pendingConcDc = null; const rollLog = [];',
    lines[at('const mod = s =>')],
    lines[at('const fmt = n =>')],
    lines[at('const esc = s =>')],
    lines[at('const d = sides =>')],
    // The renderers only redraw; the roll code calls them after changing the state.
    'const save = () => {}, syncInputs = save, renderTrackers = save, renderVitals = save, renderAttacks = save, renderConditions = save, renderDeathSaves = save, renderSkills = save, renderSaves = save, renderSpellPage = save;',
    block('function inferGearCk(name) {', 'function migrateAndMergeState(raw) {'),
    // Modules 2 and 4A, then 4B (toast, the dock, rollD20, rollAttackDamage), each up to the comment that opens the next module.
    block('function formatHdPool(pool) {', 'MODULE 3: DYNAMIC LIVE GLOSSARY'),
    '*/',
    block('function toast(msg, tone) {', 'MODULE 5: RENDERERS'),
    '*/',
    // The click handlers that roll.
    block("document.getElementById('btnSaveConc').addEventListener", "document.querySelectorAll('.hp-dmg-btn')"),
    block('function spendHitDie(sides, allowFallback) {', "document.getElementById('btnRavenTele').addEventListener"),
    block('function buildDmStateSnapshot() {', 'let dmStateBtnTimer = null;'),
    block("document.getElementById('btnRollInit').addEventListener", "document.getElementById('btnInspiration').addEventListener"),
    block("document.getElementById('btnRollThieves').addEventListener", "document.getElementById('btnGuidanceSkill').addEventListener"),
    block('const rollTranceTool = idx => {', 'function switchPage(pg) {'),
    block("document.getElementById('btnPegHooves').addEventListener", '// Roll Dock Controls & AI DM Receipt'),
    lines[at("document.getElementById('btnDockDmg').addEventListener")],
    block("document.getElementById('btnDockBbMove').addEventListener", "document.getElementById('btnOpenDice').addEventListener"),
    lines[at("document.getElementById('btnRollSpellAtk').addEventListener")],
    // The handlers of the rendered rows (legacy 3017-3018, 3061-3063, 3086-3089, 3129-3132), given the button they read.
    `const rowAbility = key => { const b = { dataset: { rollAb: key } };\n${body('const k = b.dataset.rollAb', 2)}\n};`,
    `const rowSave = key => { const b = { dataset: { rollSave: key } };\n${body('const k = b.dataset.rollSave', 3)}\n};`,
    `const rowSkill = index => { const b = { dataset: { rollSk: String(index) } };\n${body('const s = state.skills[parseInt(b.dataset.rollSk, 10)]', 4)}\n};`,
    `const rowHit = index => { const b = { dataset: { atkHit: String(index) } };\n${body('const a = state.attacks[parseInt(b.dataset.atkHit, 10)]', 4)}\n};`,
    'const rowDmg = index => rollAttackDamage(state.attacks[index], false);',
    'return { last: () => lastRoll, setPendingConcDc: v => { pendingConcDc = v; }, buildRollReceipt, buildDmStateSnapshot, computeDerived, rowAbility, rowSave, rowSkill, rowHit, rowDmg };',
  ].join('\n');
  const make = new Function('state', 'document', 'Math', 'setTimeout', 'clearTimeout', source) as (...args: unknown[]) => Omit<OldSheet, 'state' | 'el'>;

  return (state, rng) => {
    const els = new Map<string, StubElement>();
    const el = (id: string) => {
      if (!els.has(id)) els.set(id, new StubElement());
      return els.get(id)!;
    };
    const seededMath = Object.create(Math) as Math;
    seededMath.random = rng;
    const api = make(state, { getElementById: el, querySelectorAll: () => [] }, seededMath, () => 0, () => {});
    return { ...api, state, el };
  };
}

// --- clicks ---------------------------------------------------------------------------------------

type Click =
  | { t: 'hit' | 'dmg' | 'skill'; i: number }
  | { t: 'save' | 'ability'; k: AbilityKey }
  | { t: 'hd'; die: HitDieSize }
  | { t: 'trance'; n: 1 | 2 }
  | { t: 'conc'; dc: number | null }
  | { t: 'dockDmg' | 'bbMove' | 'gfbSplash' | 'lucky' | 'favored' | 'charm' | 'poison' | 'thieves' | 'init' | 'spell' | 'death' | 'pegSave' | 'pegHooves' };

const HD_BUTTON: Record<HitDieSize, string> = { d8: 'btnRollHd', d10: 'btnRollHd10', d6: 'btnRollHd6', d12: 'btnRollHd12' };
const BUTTON: Partial<Record<Click['t'], string>> = {
  dockDmg: 'btnDockDmg',
  bbMove: 'btnDockBbMove',
  gfbSplash: 'btnDockGfbSplash',
  lucky: 'btnRollLucky',
  favored: 'btnRollFavored',
  charm: 'btnSaveCharm',
  poison: 'btnSavePoison',
  thieves: 'btnRollThieves',
  init: 'btnRollInit',
  spell: 'btnRollSpellAtk',
  death: 'btnRollDeathSave',
  pegSave: 'btnPegDexSave',
  pegHooves: 'btnPegHooves',
  conc: 'btnSaveConc',
};

/** One click on the old code. Returns false when the old sheet refused it (a toast, the dock untouched). */
function clickOld(old: OldSheet, c: Click): boolean {
  const before = old.last();
  const press = (id: string) => {
    const fn = old.el(id).click;
    if (!fn) throw new Error(`the lifted old code registered no click handler for #${id}`);
    fn();
  };
  if (c.t === 'hit') old.rowHit(c.i);
  else if (c.t === 'dmg') old.rowDmg(c.i);
  else if (c.t === 'skill') old.rowSkill(c.i);
  else if (c.t === 'save') old.rowSave(c.k);
  else if (c.t === 'ability') old.rowAbility(c.k);
  else if (c.t === 'hd') press(HD_BUTTON[c.die]);
  else if (c.t === 'trance') press(`btnRollTrance${c.n}`);
  else {
    if (c.t === 'conc') old.setPendingConcDc(c.dc);
    press(BUTTON[c.t]!);
  }
  return old.last() !== before;
}

interface NewSheet {
  c: Character;
  last: RollOutcome | null;
}

/** The same click on the engine. Returns false when the engine refused it (CommandError). */
function clickNew(sheet: NewSheet, c: Click, rng: Rng, legacy: LegacyState): boolean {
  const ch = sheet.c;
  const lastD20 = sheet.last && isD20Result(sheet.last) ? sheet.last : undefined;
  const d20 = (ctx: RollContext) => rollD20(planRoll(ch, ctx), rng);
  const damage = (attackId: string, crit: boolean) => rollDamage(planDamage(ch, attackId, { crit, afterRoll: lastD20 }), rng);
  let outcome: RollOutcome;
  try {
    switch (c.t) {
      case 'hit': {
        // A save-based row has no attack roll: its hit button rolls the damage (legacy 3130).
        const id = ch.attacks[c.i]!.id;
        outcome = legacy.attacks[c.i]!.stat === 'SAVE' ? damage(id, false) : d20({ kind: 'attack', attackId: id });
        break;
      }
      case 'dmg':
        outcome = damage(ch.attacks[c.i]!.id, false);
        break;
      case 'dockDmg':
        if (!lastD20 || lastD20.plan.context.kind !== 'attack') throw new Error('no attack roll in the dock');
        outcome = damage(lastD20.plan.context.attackId, lastD20.critical);
        break;
      case 'bbMove':
        outcome = rollFollowUp(ch, 'booming-blade-move', rng);
        break;
      case 'gfbSplash':
        outcome = rollFollowUp(ch, 'green-flame-splash', rng);
        break;
      case 'lucky':
        outcome = applyLucky(lastD20!, ch, rng);
        break;
      case 'favored':
        outcome = applyFavored(lastD20!, rng);
        break;
      case 'save':
        outcome = d20({ kind: 'save', ability: c.k });
        break;
      case 'conc':
        outcome = d20({ kind: 'save', ability: 'CON', versus: 'concentration', ...(c.dc != null ? { dc: c.dc } : {}) });
        break;
      case 'charm':
        outcome = d20({ kind: 'save', ability: 'WIS', versus: 'charmed' });
        break;
      case 'poison':
        outcome = d20({ kind: 'save', ability: 'CON', versus: 'poison' });
        break;
      case 'skill':
        outcome = d20({ kind: 'skill', skill: skillKeyFromName(legacy.skills[c.i]!.name) });
        break;
      case 'ability':
        outcome = d20({ kind: 'ability', ability: c.k });
        break;
      case 'thieves':
        outcome = d20({ kind: 'tool', toolId: 'thieves-tools' });
        break;
      case 'trance':
        outcome = d20({ kind: 'tool', toolId: `trance-${c.n}` });
        break;
      case 'init':
        outcome = d20({ kind: 'initiative' });
        break;
      case 'spell':
        outcome = d20({ kind: 'spell-attack' });
        break;
      case 'death':
        outcome = d20({ kind: 'death-save' });
        break;
      case 'pegSave':
        outcome = d20({ kind: 'mount-save' });
        break;
      case 'pegHooves':
        outcome = d20({ kind: 'mount-attack' });
        break;
      case 'hd':
        outcome = rollHitDie(ch, c.die, rng);
        break;
    }
  } catch (e) {
    if (e instanceof CommandError) return false;
    throw e;
  }
  sheet.c = produce(ch, (draft) => applyOutcome(draft as Character, outcome));
  sheet.last = outcome;
  return true;
}

const clean = (t: unknown) => String(t ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** The old dock as scripts/oracle/generate.mjs reads it off the page. */
function oldDock(old: OldSheet): LegacyDock {
  const last = old.last();
  const shown = (id: string) => (old.el(id).classes.has('hidden') ? null : clean(old.el(id).textContent));
  return {
    title: clean(old.el('rollTitle').textContent),
    total: clean(old.el('rollTotal').textContent),
    tag: clean(last.tag),
    detail: clean(old.el('rollDetail').innerHTML),
    receipt: old.buildRollReceipt(),
    buttons: {
      damage: shown('btnDockDmg'),
      bbMove: shown('btnDockBbMove'),
      gfbSplash: shown('btnDockGfbSplash'),
      favored: shown('btnRollFavored') != null,
      lucky: shown('btnRollLucky') != null,
    },
  };
}

const comparable = (c: Character): unknown => ({ ...c, updatedAt: 0, log: [] });

// --- random states --------------------------------------------------------------------------------

const CONDITIONS = ['surprised', 'prone', 'frightened', 'poisoned', 'restrained', 'blinded', 'invisible', 'grappled', 'charmed', 'deafened', 'incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'];
const SELF_STATES = ['hidden', 'steady-aim', 'dodging', 'lightly-obs', 'heavy-fog', 'heavy-obsc-far', 'mounted', 'squeezing', 'silence', 'underwater', 'oil-fom'];
const TARGET_STATES = ['target-adv', 'target-prone-near', 'target-prone-far', 'ally-5ft', 'crowded-melee', 'long-range'];
const FORMULAS = ['1d8+5', '2d6', '1d10 + 3 Fire', '1d8+5 + 2d6', '3d6 - 1', '1d4', '', 'Fire', '+2', '7', '2d8+1d4+2 Cold', '1d6 −1', '1D12 + 4', '1d8 +1d6 - 1d4', '1d6 - 3'];
const mod = (n: number) => Math.floor((n - 10) / 2);

function mutate(s: LegacyState, rnd: Rng): string[] {
  const done: string[] = [];
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)]!;
  const toggle = (arr: string[], id: string) => {
    const i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1);
    else arr.push(id);
  };
  const changes: (() => string)[] = [
    () => { const id = pick(CONDITIONS); toggle(s.combat.conditions, id); return `cond ${id}`; },
    () => { const id = pick(['poisoned', 'prone', 'frightened', 'blinded', 'invisible']); toggle(s.combat.conditions, id); return `cond ${id}`; },
    () => { const id = pick(SELF_STATES); toggle(s.combat.states, id); return `state ${id}`; },
    () => { const id = pick(['hidden', 'steady-aim', 'dodging', 'silence']); toggle(s.combat.states, id); return `state ${id}`; },
    () => { const id = pick(TARGET_STATES); toggle(s.combat.targetStates, id); return `target ${id}`; },
    () => { const id = pick(['ally-5ft', 'crowded-melee', 'target-adv']); toggle(s.combat.targetStates, id); return `target ${id}`; },
    () => { s.combat.rollMode = pick(['normal', 'adv2', 'adv', 'disadv']); return `mode ${s.combat.rollMode}`; },
    () => { s.combat.rollMode = pick(['adv2', 'adv', 'disadv']); return `mode ${s.combat.rollMode}`; },
    () => { s.combat.cover = pick([0, 2, 5]); return `cover ${s.combat.cover}`; },
    () => { s.combat.exhaustion = int(0, 6); return `exh ${s.combat.exhaustion}`; },
    () => { s.combat.conc = pick(['none', 'bless', 'guidance', 'wall-of-force', 'greater-invis', 'pass-without-trace', 'ring']); s.combat.guidance = s.combat.conc === 'guidance'; return `conc ${s.combat.conc}`; },
    () => { s.combat.conc = pick(['bless', 'guidance']); s.combat.guidance = s.combat.conc === 'guidance'; return `conc ${s.combat.conc}`; },
    () => { s.inspiration = !s.inspiration; return `inspiration ${s.inspiration}`; },
    () => { s.combat.sneak = !s.combat.sneak; return `sneak toggle ${s.combat.sneak}`; },
    () => { s.combat.cloakOn = !s.combat.cloakOn; return `cloak ${s.combat.cloakOn}`; },
    () => { s.combat.shield = !s.combat.shield; return `shield spell ${s.combat.shield}`; },
    () => { s.shieldHeld = !s.shieldHeld; return `shield held ${s.shieldHeld}`; },
    () => { s.styleMode = s.styleMode === 'defense' ? 'blind' : 'defense'; return `style ${s.styleMode}`; },
    () => { s.luckstone = !s.luckstone; return `luckstone ${s.luckstone}`; },
    () => { s.moveMode = pick(['boots', 'foot', 'pegasus']); return `move ${s.moveMode}`; },
    () => {
      const k = pick(ABILITIES);
      s.abilities[k] = int(1, 24);
      if (mod(s.abilities.STR!) > mod(s.abilities.DEX!)) s.abilities.STR = s.abilities.DEX!;
      return `${k} ${s.abilities[k]}`;
    },
    () => { s.sneakDice = int(1, 8); return `sneakDice ${s.sneakDice}`; },
    () => { s.thievesRank = int(0, 2); return `thievesRank ${s.thievesRank}`; },
    () => { const k = pick(ABILITIES); s.saveProf[k] = !s.saveProf[k]; return `saveProf ${k}`; },
    () => { const sk = pick(s.skills); sk.rank = int(0, 2); return `skill ${sk.name} rank ${sk.rank}`; },
    () => { s.maxHp = int(1, 260); s.hp = Math.min(s.hp, s.maxHp); return `maxHp ${s.maxHp}`; },
    () => { s.temp = int(0, 20); return `temp ${s.temp}`; },
    () => { s.trance1 = pick(['Herbalism Kit', "Navigator's Tools", "Smith's Tools", 'Lute', "Carpenter's Tools", '']); return `trance1 ${s.trance1}`; },
    () => { s.trance2 = pick(["Poisoner's Kit", 'Disguise Kit', '']); return `trance2 ${s.trance2}`; },
    () => {
      const stat = pick(['DEX', 'CHA', 'STR', 'INT', 'WIS', 'SAVE']);
      const kind = stat === 'SAVE' ? pick(['save', 'ranged']) : pick(['melee', 'ranged', 'save']);
      const a = { id: `atk-${1700000000000 + s.attacks.length}`, name: `Custom ${s.attacks.length}`, stat, kind, bonus: int(-1, 3), dmg: pick(FORMULAS), note: pick(['', 'my note']), sneak: rnd() < 0.5, elven: stat !== 'STR' && stat !== 'SAVE' };
      s.attacks.push(a);
      return `attack ${JSON.stringify(a)}`;
    },
    () => { const g = s.gear.find((x) => x.id === 'g-shield'); if (g) g.equipped = !g.equipped; return `shield equipped ${g?.equipped}`; },
    () => { s.bootsMode = pick(['standard', 'sprint50', 'raw-broom']); return `boots ${s.bootsMode}`; },
    () => { s.acMisc = int(-2, 3); return `acMisc ${s.acMisc}`; },
    () => { s.bodyWt = int(90, 320); return `bodyWt ${s.bodyWt}`; },
    () => { const k = pick(['CP', 'SP', 'EP', 'GP', 'PP']); s.coins[k] = int(0, 900); return `coins ${k} ${s.coins[k]}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-armor'); if (g) g.equipped = !g.equipped; return `armor equipped ${g?.equipped}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-armor'); if (g) g.dexCap = pick([null, 0, 2]); return `armor dexCap ${g?.dexCap}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-shield'); if (g) g.acBonus = pick([0, 1, 2, 3]); return `shield acBonus ${g?.acBonus}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-stone'); if (g) g.attuned = !g.attuned; return `stone attuned ${g?.attuned}`; },
    () => {
      const g = { id: `g-x${s.gear.length}`, qty: '1', ck: '', name: pick(['Bracers of Armor', 'Lead Ingot', 'Lantern']), wt: pick([0, 1, 12.5, 40]), attuned: rnd() < 0.3, equipped: rnd() < 0.7, acBase: 0, dexCap: null, acBonus: pick([0, 0, 1, 2]), note: '' };
      s.gear.push(g);
      return `gear ${JSON.stringify(g)}`;
    },
    // What matters to a roll and is not in the derive test's list:
    () => { s.combat.clockwork = !s.combat.clockwork; return `clockwork armed ${s.combat.clockwork}`; },
    () => { s.combat.clockwork = true; s.trackers.clockwork!.cur = int(0, 1); return `clockwork armed, ${s.trackers.clockwork!.cur} charge`; },
    () => { s.trackers.lucky!.cur = int(0, 3); return `lucky ${s.trackers.lucky!.cur}`; },
    () => { s.trackers.favored!.cur = int(0, 1); return `favored ${s.trackers.favored!.cur}`; },
    () => { s.combat.critNext = !s.combat.critNext; return `critNext ${s.combat.critNext}`; },
    () => { s.combat.absorb = !s.combat.absorb; return `absorb ${s.combat.absorb}`; },
    () => { s.combat.resist = !s.combat.resist; return `resist ${s.combat.resist}`; },
    () => { s.deathWard = !s.deathWard; return `death ward ${s.deathWard}`; },
    () => { s.hp = pick([0, 0, 1, Math.floor(s.maxHp / 2), s.maxHp - 1]); return `hp ${s.hp}`; },
    () => { s.dsSuccess = [0, 1, 2].map(() => rnd() < 0.4); s.dsFailure = [0, 1, 2].map(() => rnd() < 0.4); return `pips ${show(s.dsSuccess)} ${show(s.dsFailure)}`; },
    () => { const k = pick(['d8', 'd10', 'd6']); s.hdCur[k] = int(0, s.hdMax[k] ?? 1); return `hd ${k} ${s.hdCur[k]}`; },
    () => { for (const k of ['sorc', 'ring']) s.trackers[k]!.cur = int(0, s.trackers[k]!.max); return `slots ${s.trackers.sorc!.cur}, ring ${s.trackers.ring!.cur}`; },
    () => { s.supplies.antitoxinOn = !s.supplies.antitoxinOn; return `antitoxin ${s.supplies.antitoxinOn}`; },
  ];
  const n = int(2, 8);
  for (let i = 0; i < n; i++) done.push(pick(changes)());
  return done;
}

// --- the comparison ---------------------------------------------------------------------------------

describe('rolls: parity with the old roll code on states that were never recorded', () => {
  const fixtures = loadFixtures();
  const makeOld = oldSheetFactory();
  const FULL = process.env.ROLL_PARITY_FULL === '1';
  const ROUNDS = FULL ? 2 : 1;

  it('the lifted old code reproduces a recorded roll (the lift itself works)', () => {
    const t = fixtures.transitions.find((x) => x.name === 'roll-bb-attack-then-damage')!;
    // The recording's own generator: the attack roll of the setup, then the recorded dice of the action.
    const old = makeOld(JSON.parse(JSON.stringify(fixtures.cases[0]!.state)), mulberry32(5000 + fixtures.transitions.indexOf(t)));
    expect(clickOld(old, { t: 'hit', i: 0 })).toBe(true);
    expect(clean(old.el('rollTitle').textContent)).toBe(t.dockBefore.title);
    expect(clean(old.el('rollTotal').textContent)).toBe(t.dockBefore.total);
    expect(clickOld(old, { t: 'dockDmg' })).toBe(true);
    const dock = oldDock(old);
    expect([dock.title, dock.total, dock.tag, dock.detail, dock.receipt, dock.buttons]).toEqual([t.dock.title, t.dock.total, t.dock.tag, t.dock.detail, t.dock.receipt, t.dock.buttons]);
    expect(JSON.stringify(migrateLegacyState(old.state).combat)).toBe(JSON.stringify(migrateLegacyState(t.after.state).combat));
  });

  it.each(Array.from({ length: ROUNDS }, (_, r) => r + 1))(
    'round %i: every recorded state with random changes, played through its rolls',
    (round) => {
      const rnd = mulberry32(8191 * round + 20261206);
      const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
      const mismatches: string[] = [];
      let clicks = 0;
      let refusals = 0;
      const seen = new Set<string>();

      for (const oc of fixtures.cases) {
        const base: LegacyState = JSON.parse(JSON.stringify(oc.state));
        const changes = mutate(base, rnd);
        const stateTag = `${oc.name} + [${changes.join('; ')}]`;
        const baseJson = JSON.stringify(base);
        const baseCharacter = migrateLegacyState(JSON.parse(baseJson));
        const baseComparable = show(comparable(baseCharacter));

        // The [STATE] line. The old line reads `state.speed`, which the old page refreshes when it draws (legacy 2794-2795).
        {
          const s: LegacyState = JSON.parse(baseJson);
          const old = makeOld(s, rnd);
          s.speed = s.speedOverride || old.computeDerived(s).speedStr;
          const mine = stateSnapshot(baseCharacter);
          if (old.buildDmStateSnapshot() !== mine) mismatches.push(`${stateTag}\n      [STATE]: expected ${show(old.buildDmStateSnapshot())} got ${show(mine)}`);
        }

        type Buttons = LegacyDock['buttons'] | null;
        type ClickFn = (c: Click) => Buttons;

        /** Plays one sequence of clicks on both sides, from the same state, with the same dice. */
        const play = (script: (click: ClickFn) => void) => {
          const seed = int(1, 2 ** 31 - 1);
          const oldRng = counted(mulberry32(seed));
          const newRng = counted(mulberry32(seed));
          const old = makeOld(JSON.parse(baseJson), oldRng);
          const sheet: NewSheet = { c: baseCharacter, last: null };
          const trail: string[] = [];
          let broken = false;
          const fail = (what: string, expected: unknown, actual: unknown) => {
            if (show(expected) === show(actual)) return;
            mismatches.push(`${stateTag}\n      clicks ${trail.join(' → ')}\n      ${what}: expected ${show(expected)} got ${show(actual)}`);
            broken = true;
          };
          script((c) => {
            if (broken) return null;
            trail.push(show(c));
            clicks++;
            const oldRolled = clickOld(old, c);
            const newRolled = clickNew(sheet, c, newRng, old.state);
            fail('rolled (not refused)', oldRolled, newRolled);
            fail('dice taken', oldRng.count(), newRng.count());
            if (!oldRolled || !newRolled) {
              refusals++;
              return null;
            }
            const dock = oldDock(old);
            const mine = toLegacyDock(sheet.c, sheet.last!);
            for (const key of ['title', 'total', 'tag', 'detail', 'receipt', 'buttons'] as const) fail(`dock ${key}`, dock[key], mine[key]);
            seen.add(dock.tag.replace(/\d+/g, 'N'));
            return broken ? null : dock.buttons;
          });
          if (broken) return;
          // The whole state after the sequence: the old state, migrated, against the Character the engine committed.
          const oldJson = JSON.stringify(old.state);
          const expected = oldJson === baseJson ? baseComparable : show(comparable(migrateLegacyState(JSON.parse(oldJson))));
          if (expected === show(comparable(sheet.c))) return;
          const e = JSON.parse(expected) as Record<string, unknown>;
          const a = comparable(sheet.c) as Record<string, unknown>;
          for (const key of Object.keys(e)) fail(`state.${key}`, e[key], a[key]);
        };

        /** Lucky and Favored in a random order while the old dock offers them (at most three uses). */
        const boosts = (click: ClickFn, buttons: Buttons, eagerness = 0.5): Buttons => {
          let b = buttons;
          for (let n = 0; n < 3 && b; n++) {
            const offered = [...(b.lucky ? (['lucky'] as const) : []), ...(b.favored ? (['favored'] as const) : [])];
            if (!offered.length || rnd() > eagerness) break;
            b = click({ t: offered[int(0, offered.length - 1)]! });
          }
          return b;
        };
        const followUps = (click: ClickFn, b: Buttons) => {
          if (b?.bbMove) click({ t: 'bbMove' });
          if (b?.gfbSplash) click({ t: 'gfbSplash' });
        };
        const anyRow = () => int(0, base.attacks.length - 1);
        const anySkill = () => int(0, base.skills.length - 1);
        const anyAbility = () => ABILITIES[int(0, 5)]!;

        const attackPlays: ((i: number) => void)[] = [
          // The attack roll, Lucky and Favored, then the dock's damage button and what follows it.
          (i) =>
            play((click) => {
              let b = click({ t: 'hit', i });
              b = boosts(click, b, 0.7);
              if (b?.damage) b = click({ t: 'dockDmg' });
              followUps(click, b);
            }),
          // The row's own damage button: alone, after its attack roll, and after another row's attack roll.
          (i) => play((click) => followUps(click, click({ t: 'dmg', i }))),
          (i) =>
            play((click) => {
              if (click({ t: 'hit', i })) followUps(click, click({ t: 'dmg', i }));
            }),
          (i) =>
            play((click) => {
              if (click({ t: 'hit', i: anyRow() })) click({ t: 'dmg', i });
            }),
        ];
        const otherPlays: (() => void)[] = [
          ...ABILITIES.map((k) => () => play((click) => void boosts(click, click({ t: 'save', k })))),
          () => play((click) => void boosts(click, click({ t: 'conc', dc: rnd() < 0.5 ? null : int(10, 24) }))),
          () => play((click) => void boosts(click, click({ t: 'charm' }))),
          () => play((click) => void boosts(click, click({ t: 'poison' }))),
          ...Array.from({ length: 5 }, () => () => play((click) => void boosts(click, click({ t: 'skill', i: anySkill() })))),
          ...Array.from({ length: 2 }, () => () => play((click) => void boosts(click, click({ t: 'ability', k: anyAbility() })))),
          () => play((click) => void boosts(click, click({ t: 'thieves' }))),
          () => play((click) => void boosts(click, click({ t: 'trance', n: 1 }))),
          () => play((click) => void boosts(click, click({ t: 'trance', n: 2 }))),
          () => play((click) => void boosts(click, click({ t: 'init' }))),
          () => play((click) => void boosts(click, click({ t: 'spell' }), 0.7)),
          ...Array.from({ length: 3 }, () => () => play((click) => void boosts(click, click({ t: 'death' }), 0.8))),
          () => play((click) => void click({ t: 'pegSave' })),
          () => play((click) => void click({ t: 'pegHooves' })),
          ...(['d8', 'd10', 'd6'] as const).map((die) => () => play((click) => void click({ t: 'hd', die }))),
          // Rolls in a row from one state: the later ones see what the earlier ones used up (Guidance, Inspiration, Hidden).
          () =>
            play((click) => {
              click({ t: 'skill', i: anySkill() });
              click({ t: 'hit', i: 0 });
              click({ t: 'save', k: 'DEX' });
              click({ t: 'hit', i: 0 });
            }),
        ];

        if (FULL) {
          base.attacks.forEach((_a, i) => attackPlays.forEach((p) => p(i)));
          otherPlays.forEach((p) => p());
        } else {
          // One kind of sequence per attack row, and ten of the others.
          base.attacks.forEach((_a, i) => attackPlays[rnd() < 0.5 ? 0 : int(1, 3)]!(i));
          for (let n = 0; n < 10; n++) otherPlays[int(0, otherPlays.length - 1)]!();
        }
      }

      expect(mismatches.slice(0, 25), `${mismatches.length} mismatches in ${clicks} clicks`).toEqual([]);
      expect(clicks).toBeGreaterThan(FULL ? 161 * 100 : 161 * 25);
      expect(refusals).toBeGreaterThan(0);
      // The random states reached every kind of result the old dock can tag.
      const tags = ['NAT N CRIT!', 'NAT N', 'PASS DC N', 'FAIL DC N', 'RELIABLE N', 'DISADV', 'NdN↑ EA', 'NdN↑ ADV', 'FLAT N', 'AUTO-FAIL', 'DMG', 'CRIT N× DICE', 'DC N INT', 'MOVED!', 'SPLASH', '+NdN SR', 'N/N LEFT', 'LUCKY NAT N!', 'NAT N (N FAILS)', 'MOUNT', 'HD HEAL', ''];
      if (FULL) tags.push('NAT N -> N HP!', 'CRIT!');
      for (const tag of tags) expect(seen.has(tag), `no roll tagged "${tag}"`).toBe(true);
    },
    FULL ? 600_000 : 60_000,
  );
});
