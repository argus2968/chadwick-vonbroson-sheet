// Oracle fixtures: drives the OLD sheet (legacy/index.html) in headless Chromium and records
// what it computes, so the new engine can be tested against it without a browser.
//
//   node scripts/oracle/generate.mjs
//
// Writes tests/oracle/fixtures.json. Nothing is shown on screen. Dice are made repeatable by
// replacing Math.random with a seeded generator and recording every value it hands out.
// See tests/oracle/README.md for the file layout and what is and is not covered.
//
// Options (all optional; with none, the run and its output are exactly as before):
//   --out <path>     where to write (default tests/oracle/fixtures.json; relative to the repo root)
//   --seed <n>       seed of the generator that draws the mixed cases and of the page's dice
//                    (default 20261206, which keeps the dice seeds 1000+i and 5000+i)
//   --suite <name>   which matrix to record: "default" (the one documented in the README) or
//                    "verify" (a second, independent matrix for checking a port: mixed cases
//                    over every level, and transitions in unusual orders; see buildVerifyCases)
//   --mix <n>        verify suite: how many mixed cases (default 165)
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const LEGACY_URL = pathToFileURL(resolve(root, 'legacy/index.html')).href;

const DEFAULT_SEED = 20261206;
function parseOptions(argv) {
  const opt = { out: 'tests/oracle/fixtures.json', seed: DEFAULT_SEED, suite: 'default', mix: 165 };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split('=');
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (flag === '--out') opt.out = value();
    else if (flag === '--seed') opt.seed = Number(value());
    else if (flag === '--suite') opt.suite = value();
    else if (flag === '--mix') opt.mix = Number(value());
    else throw new Error(`unknown option ${argv[i]} (known: --out, --seed, --suite, --mix)`);
  }
  if (!opt.out) throw new Error('--out needs a path');
  if (!Number.isInteger(opt.seed) || opt.seed < 0) throw new Error('--seed needs a whole number');
  if (!['default', 'verify'].includes(opt.suite)) throw new Error('--suite is "default" or "verify"');
  if (!Number.isInteger(opt.mix) || opt.mix < 1) throw new Error('--mix needs a whole number');
  return opt;
}
const OPT = parseOptions(process.argv.slice(2));
const VERIFY = OPT.suite === 'verify';
/** Added to the page's dice seeds. 0 with the default seed, so the default file does not change. */
const DICE_BASE = OPT.seed === DEFAULT_SEED ? 0 : OPT.seed;
const OUT = resolve(root, OPT.out);

const CONDITIONS = ['surprised', 'prone', 'frightened', 'poisoned', 'restrained', 'blinded', 'invisible', 'grappled', 'charmed', 'deafened', 'incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'];
const SELF_STATES = ['hidden', 'steady-aim', 'dodging', 'lightly-obs', 'heavy-fog', 'heavy-obsc-far', 'mounted', 'squeezing', 'silence', 'underwater', 'oil-fom'];
const TARGET_STATES = ['target-adv', 'target-prone-near', 'target-prone-far', 'ally-5ft', 'crowded-melee', 'long-range'];
const CONC = ['bless', 'guidance', 'wall-of-force', 'greater-invis', 'pass-without-trace', 'ring'];
const ROLL_MODES = ['adv2', 'adv', 'disadv'];

// --- step vocabulary ----------------------------------------------------------------------------
// ['click', selector]            element.click()
// ['select', selector, value]    set a <select> and fire change
// ['fill', selector, value]      set an <input> and fire input + change
// ['level', n]                   click the roadmap's Apply button for level n
// ['key', 'Escape']              press a key
// ['click', selector, 'visible'] the same click, but the step fails when the element is not shown
//                                (verify suite: a dock button the old sheet did not offer)
const cond = (id) => ['click', `[data-cond="${id}"]`];
const st = (id) => ['click', `[data-state-toggle="${id}"]`];
const tst = (id) => ['click', `[data-tstate-toggle="${id}"]`];
const mode = (m) => ['click', `[data-roll-mode="${m}"]`];
const conc = (v) => ['select', '#selConc', v];
const cover = (v) => ['select', '#selCover', String(v)];
const exh = (v) => ['select', '#selExhaustion', String(v)];
const level = (n) => ['level', n];
const dmg = (amount, which = '#btnDmg1') => [['fill', '#hpDelta', String(amount)], ['click', which]];
const settings = (...steps) => [['click', '#btnOpenSettings'], ...steps, ['key', 'Escape']];

async function runStep(page, step) {
  const [kind, a, b] = step;
  if (kind === 'key') return page.keyboard.press(a);
  const ok = await page.evaluate(
    ([kind, a, b]) => {
      const sel = kind === 'level' ? `[data-apply-lv="${a}"]` : a;
      const el = document.querySelector(sel);
      if (!el) return kind === 'level' ? 'already-active' : `missing:${sel}`;
      if (kind === 'click' && b === 'visible' && el.offsetParent === null) return `missing (hidden):${sel}`;
      if (kind === 'click' || kind === 'level') el.click();
      else if (kind === 'select') {
        el.value = b;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (kind === 'fill') {
        el.value = b;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return 'ok';
    },
    [kind, a, b],
  );
  if (String(ok).startsWith('missing')) throw new Error(`step failed (${ok}) in ${JSON.stringify(step)}${runStep.where ? ` of ${runStep.where}` : ''}`);
}

async function runSteps(page, steps) {
  for (const s of steps) await runStep(page, s);
}

// --- the snapshot taken inside the old sheet ----------------------------------------------------
function snapshotInPage(withTexts) {
  const app = window.__CHADWICK_APP__;
  const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const s = JSON.parse(JSON.stringify(app.getState()));
  s._updatedAt = 0; // wall-clock time; zeroed so the fixture file is identical on every run
  const d0 = app.computeDerived();
  const derived = {};
  for (const [k, v] of Object.entries(d0)) {
    if (k === 'armorItem' || k === 'shieldItem') derived[k] = v ? v.id || v.name : null;
    else if (k === 'attunedItems') derived[k] = v.map((g) => g.id || g.name);
    else derived[k] = JSON.parse(JSON.stringify(v));
  }
  const rm = (ctx) => {
    const r = app.evaluateRollMods(ctx);
    return { adv: r.finalAdv, dis: r.finalDis, canceled: r.canceled, advReasons: r.advReasons, disReasons: r.disReasons };
  };
  const live = app.getState();
  const rollMods = {
    attacks: live.attacks.map((a) => (a.stat === 'SAVE' ? { id: a.id, save: true } : { id: a.id, ...rm({ kind: 'attack', atkRef: a }) })),
    spellAttack: rm({ kind: 'attack' }),
    saves: Object.fromEntries(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].map((k) => [k, rm({ kind: 'save', saveKey: k })])),
    skills: Object.fromEntries(live.skills.map((sk) => [sk.name, rm({ kind: 'skill', skillName: sk.name, forceAdv: sk.name === 'Perception' && d0.shieldHeld })])),
    initiative: rm({ kind: 'skill', skillName: 'Initiative', forceAdv: d0.shieldHeld }),
    thievesTools: rm({ kind: 'skill', skillName: "Thieves' Tools" }),
    concentrationSave: rm({ kind: 'save', saveKey: 'CON', forceAdv: true }),
    death: rm({ kind: 'death' }),
  };

  const val = (id) => {
    const e = document.getElementById(id);
    if (!e) return null;
    return ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) ? e.value : clean(e.textContent);
  };
  const IDS = [
    'inpSpeed', 'svgAcNum', 'armorAcFormula', 'hudHp', 'hudAc', 'hudCloak', 'hudSlots', 'lblInitMode', 'btnRollInit',
    'boxPassivePerc', 'valPassIns', 'valPassInv', 'lblPassSenses', 'lblShldPerc', 'valThievesBonus', 'boxProfBonus',
    'inpMaxHp', 'inpCurHp', 'valEffHp', 'inpTempHp', 'btnDmg1', 'btnDmgHalf', 'btnDmgQtr', 'valQuickPot',
    'broomStatusBadge', 'valStrLoadTxt', 'valGearWt', 'valTotalGp', 'valCoinWt', 'detWeight', 'inpBodyWt',
    'hdrLevelBadge', 'hdrAttuneBadge', 'lblAttuneFooter', 'inpClassLevel', 'inpXp',
    'spChaMod', 'spSaveDc', 'btnRollSpellAtk', 'atkBoxDc', 'spLv1Total',
    'inpHitDiceTotal', 'inpHitDiceCur', 'btnRollHd', 'btnRollHd10', 'btnRollHd6', 'btnPadHd',
    'btnSecondWind', 'btnRavenTele', 'togSneak', 'togCloak', 'togResist', 'togAbsorb', 'btnClockwork', 'btnCritMode',
    'btnDeathWardChip', 'pegAcTxt', 'inpPegHp', 'btnArmorCloak', 'btnArmorStyle', 'togShieldHeld', 'featsCountHdr',
    'activeCondAlerts', 'rodProgressBadge', 'btnGuidanceSkill', 'btnSaveConc', 'btnSaveCharm', 'btnSavePoison',
  ];
  const dom = {
    ids: Object.fromEntries(IDS.map((id) => [id, val(id)])),
    pressed: Object.fromEntries(
      Array.from(document.querySelectorAll('[data-cond],[data-state-toggle],[data-tstate-toggle],[data-econ],[data-move-mode],[data-roll-mode]'))
        .filter((b) => b.getAttribute('aria-pressed') === 'true')
        .map((b) => [b.dataset.cond || b.dataset.stateToggle || b.dataset.tstateToggle || b.dataset.econ || b.dataset.moveMode || b.dataset.rollMode, true]),
    ),
    saves: Object.fromEntries(Array.from(document.querySelectorAll('#savingThrowsList [data-roll-save]')).map((b) => [b.dataset.rollSave, clean(b.textContent)])),
    skills: Array.from(document.querySelectorAll('#skillsList [data-roll-sk]')).map((b) => clean(b.textContent)),
    attacks: Array.from(document.querySelectorAll('#attacksTable .atk-row')).map((row, i) => ({
      id: live.attacks[i] ? live.attacks[i].id : null,
      hit: clean(row.querySelector('[data-atk-hit]').textContent),
      dmg: clean(row.querySelector('[data-atk-dmg]').textContent),
      row: clean(row.textContent),
    })),
    reactions: Array.from(document.querySelectorAll('#p1ReactionsList > div')).map((r) => clean(r.textContent)),
    trackers: Array.from(document.querySelectorAll('#resourceCheckboxes > div')).map((r) => clean(r.textContent) + ` [${r.querySelectorAll('.pip-on').length}/${r.querySelectorAll('.pip').length}]`),
    feats: Array.from(document.querySelectorAll('#featsBoxList > div')).map((r) => clean(r.textContent)),
    scrollBar: clean(document.getElementById('scrollQuickBar')?.textContent),
    bagBar: clean(document.getElementById('bagQuickSupplies')?.textContent),
  };

  document.getElementById('btnCopyStatus').click();
  const dmState = document.getElementById('inpDmReceipt').value;

  const markdown = app.buildLiveLlmMarkdown();
  const glossary = app.buildDynamicGlossary();
  return { state: s, derived, rollMods, dom, dmState, markdown, glossary, withTexts };
}

function dockInPage() {
  const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const dock = document.getElementById('rollDock');
  const txt = (id) => clean(document.getElementById(id)?.textContent);
  const visible = (id) => {
    const e = document.getElementById(id);
    return !!e && !e.classList.contains('hidden') && e.offsetParent !== null;
  };
  return {
    open: !!dock && !dock.classList.contains('hidden'),
    title: txt('rollTitle'),
    total: txt('rollTotal'),
    tag: txt('rollTag'),
    detail: txt('rollDetail'),
    receipt: document.getElementById('inpDmReceipt')?.value ?? null,
    buttons: {
      damage: visible('btnDockDmg') ? txt('btnDockDmg') : null,
      bbMove: visible('btnDockBbMove') ? txt('btnDockBbMove') : null,
      gfbSplash: visible('btnDockGfbSplash') ? txt('btnDockGfbSplash') : null,
      favored: visible('btnRollFavored'),
      lucky: visible('btnRollLucky'),
    },
    toast: (() => {
      const t = document.getElementById('statusToast');
      return t && !t.classList.contains('hidden') ? clean(t.textContent) : null;
    })(),
    concAlert: (() => {
      const a = document.getElementById('concAlert');
      return a && !a.classList.contains('hidden') ? clean(document.getElementById('concAlertMsg')?.textContent) : null;
    })(),
  };
}

// --- helpers ------------------------------------------------------------------------------------
const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);

/** Minimal deep diff: a list of { p: path, v: value } and { p: path, del: true }. Arrays of different length are replaced whole. */
function diff(a, b, path = [], out = []) {
  if (a === b) return out;
  const isObj = (x) => x !== null && typeof x === 'object';
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ p: path, v: b });
    return out;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const key = Array.isArray(a) ? Number(k) : k;
    if (!(k in b)) out.push({ p: [...path, key], del: true });
    else if (!(k in a)) out.push({ p: [...path, key], v: b[k] });
    else diff(a[k], b[k], [...path, key], out);
  }
  return out;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- the matrix ---------------------------------------------------------------------------------
function buildCases() {
  const cases = [{ name: 'default', steps: [], texts: true }];
  for (let lv = 8; lv <= 17; lv++) cases.push({ name: `level-${lv}`, steps: [level(lv)], texts: true });
  for (const id of CONDITIONS) cases.push({ name: `cond-${id}`, steps: [cond(id)] });
  for (const id of SELF_STATES) cases.push({ name: `state-${id}`, steps: [st(id)] });
  for (const id of TARGET_STATES) cases.push({ name: `target-${id}`, steps: [tst(id)] });
  cases.push({ name: 'shield-doffed', steps: [['click', '#togShieldHeld']], texts: true });
  for (const m of ROLL_MODES) cases.push({ name: `rollmode-${m}`, steps: [mode(m)] });
  for (const c of [2, 5]) cases.push({ name: `cover-${c}`, steps: [cover(c)], texts: c === 5 });
  for (let e = 1; e <= 6; e++) cases.push({ name: `exhaustion-${e}`, steps: [exh(e)], texts: e === 4 });
  for (const c of CONC) cases.push({ name: `conc-${c}`, steps: [conc(c)], texts: c === 'bless' || c === 'pass-without-trace' });
  for (const m of ['foot', 'pegasus']) cases.push({ name: `move-${m}`, steps: [['click', `[data-move-mode="${m}"]`]], texts: m === 'pegasus' });
  cases.push({ name: 'con-16', steps: [['fill', '[data-inp-ab="CON"]', '16']], texts: true });
  cases.push({ name: 'dex-20', steps: [['fill', '[data-inp-ab="DEX"]', '20']] });
  cases.push({ name: 'str-4-overloaded', steps: [['fill', '[data-inp-ab="STR"]', '4']] });
  cases.push({ name: 'str-10', steps: [['fill', '[data-inp-ab="STR"]', '10']] });
  cases.push({ name: 'wis-8', steps: [['fill', '[data-inp-ab="WIS"]', '8']] });
  cases.push({ name: 'inspiration', steps: [['click', '#btnInspiration']] });
  cases.push({ name: 'guidance-chip', steps: [['click', '#btnGuidanceSkill']] });
  cases.push({ name: 'cloak-off', steps: [['click', '#togCloak']] });
  cases.push({ name: 'sneak-off', steps: [['click', '#togSneak']] });
  cases.push({ name: 'crit-next', steps: [['click', '#btnCritMode']] });
  cases.push({ name: 'clockwork-armed', steps: [['click', '#btnClockwork']] });
  cases.push({ name: 'resist-on', steps: [['click', '#togResist']] });
  cases.push({ name: 'absorb-on', steps: [['click', '#togAbsorb']] });
  cases.push({ name: 'shield-spell-on', steps: [['click', '#btnAcShield']], texts: true });
  cases.push({ name: 'death-ward-on', steps: [['click', '#btnDeathWardChip']] });
  cases.push({ name: 'style-defense', steps: settings(['click', '#btnToggleStyle']), texts: true });
  cases.push({ name: 'luckstone-off', steps: settings(['click', '#chkLuckstone']), texts: true });
  cases.push({ name: 'boots-mode-2', steps: settings(['click', '#btnToggleBroomCap']) });
  cases.push({ name: 'boots-mode-3', steps: settings(['click', '#btnToggleBroomCap'], ['click', '#btnToggleBroomCap']) });
  cases.push({ name: 'ac-misc-2', steps: settings(['fill', '#setAcMisc', '2']) });
  cases.push({ name: 'sneak-dice-5', steps: settings(['fill', '#setSneak', '5']) });
  cases.push({ name: 'thieves-expertise', steps: [['click', '#btnThievesBubble']] });
  cases.push({ name: 'save-prof-dex', steps: [['click', '[data-save-prof="DEX"]']] });
  cases.push({ name: 'skill-rank-athletics', steps: [['click', '[data-sk-rank="3"]']] });
  cases.push({ name: 'antitoxin-on', steps: [['click', '#btnBagAnti']] });
  cases.push({ name: 'trance-delve', steps: [['click', '[data-trance-pre="Navigator\'s Tools|Tinker\'s Tools"]']] });
  cases.push({ name: 'temp-hp-7', steps: [['fill', '#inpTempHp', '7']] });
  cases.push({ name: 'coins-changed', steps: [['fill', '#coinGP', '312'], ['fill', '#coinSP', '45']] });
  cases.push({ name: 'damaged-16', steps: dmg(16) });
  cases.push({ name: 'oil-then-restrained', steps: [st('oil-fom'), cond('restrained'), cond('paralyzed')] });
  cases.push({ name: 'underwater-oil', steps: [st('underwater'), st('oil-fom')] });
  cases.push({ name: 'level-14-surprised', steps: [level(14), cond('surprised')] });
  cases.push({ name: 'level-11-shield-doffed-adv', steps: [level(11), ['click', '#togShieldHeld'], mode('adv')], texts: true });
  cases.push({ name: 'level-17-exh-4-bless', steps: [level(17), exh(4), conc('bless')], texts: true });
  cases.push({ name: 'level-12-con-16', steps: [level(12), ['fill', '[data-inp-ab="CON"]', '16']] });
  cases.push({ name: 'level-16-con-12', steps: [level(16), ['fill', '[data-inp-ab="CON"]', '12']] });
  cases.push({ name: 'level-15-pass-without-trace', steps: [level(15), conc('pass-without-trace')], texts: true });
  cases.push({ name: 'pegasus-shield-spell', steps: [['click', '[data-move-mode="pegasus"]'], ['click', '#btnAcShield']] });

  // Mixed combinations, chosen by a fixed seed so the file is the same on every run.
  const rnd = mulberry32(OPT.seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const pool = [
    ...CONDITIONS.map((id) => () => cond(id)),
    ...SELF_STATES.map((id) => () => st(id)),
    ...TARGET_STATES.map((id) => () => tst(id)),
    ...ROLL_MODES.map((m) => () => mode(m)),
    () => cover(pick([2, 5])),
    () => exh(pick([1, 2, 3, 4, 5])),
    () => conc(pick(CONC)),
    () => ['click', '#togShieldHeld'],
    () => ['click', '#btnInspiration'],
    () => ['click', '#togSneak'],
    () => ['click', '#btnAcShield'],
    () => ['click', `[data-move-mode="${pick(['foot', 'pegasus'])}"]`],
  ];
  for (let i = 1; i <= 60; i++) {
    const steps = [];
    if (rnd() < 0.45) steps.push(level(8 + Math.floor(rnd() * 10)));
    const n = 2 + Math.floor(rnd() * 4);
    const seen = new Set();
    while (steps.filter((s) => s[0] !== 'level').length < n) {
      const s = pick(pool)();
      const key = JSON.stringify(s);
      if (seen.has(key)) continue;
      seen.add(key);
      steps.push(s);
    }
    cases.push({ name: `mix-${String(i).padStart(2, '0')}`, steps });
  }
  return cases;
}

// Each transition: `setup` steps, then `action` steps. The old sheet's state is recorded before
// and after, with the dice it rolled (Math.random values, in order) and what the roll dock showed.
function buildTransitions() {
  const t = [];
  const add = (name, setup, action) => t.push({ name, setup: setup.flat ? setup : [setup], action });
  const flat = (...xs) => xs.flatMap((x) => (Array.isArray(x[0]) ? x : [x]));

  add('damage-16', [], dmg(16));
  add('damage-37-half', [], dmg(37, '#btnDmgHalf'));
  add('damage-37-quarter', [], dmg(37, '#btnDmgQtr'));
  add('damage-16-with-temp-5', [['fill', '#inpTempHp', '5']], dmg(16));
  add('damage-3-with-temp-5', [['fill', '#inpTempHp', '5']], dmg(3));
  add('damage-200-death-ward', [['click', '#btnDeathWardChip']], dmg(200));
  add('damage-200-no-ward', [], dmg(200));
  add('damage-16-concentrating-bless', [conc('bless')], dmg(16));
  add('damage-44-concentrating-bless', [conc('bless')], dmg(44));
  add('heal-10-after-30', flat(dmg(30)), [['fill', '#hpDelta', '10'], ['click', '#btnHeal']]);
  add('heal-50-after-30-caps', flat(dmg(30)), [['fill', '#hpDelta', '50'], ['click', '#btnHeal']]);
  add('potion-after-30', flat(dmg(30)), [['click', '#btnQuickPot']]);
  add('superior-potion-after-50', flat(dmg(50)), [['click', '[data-drink-sup]']]);
  add('second-wind-after-30', flat(dmg(30)), [['click', '#btnSecondWind']]);
  add('second-wind-twice', flat(dmg(30), ['click', '#btnSecondWind']), [['click', '#btnSecondWind']]);
  add('hit-die-d8-after-30', flat(dmg(30)), [['click', '#btnRollHd']]);
  add('hit-die-d10-after-30', flat(dmg(30)), [['click', '#btnRollHd10']]);
  add('hit-die-d6-after-30', flat(dmg(30)), [['click', '#btnRollHd6']]);
  add('reaction-shield', [], [['click', '#p1ReactionsList [data-rx="shield"]']]);
  add('reaction-shield-x6-then-one-more', [...Array(6)].map(() => ['click', '#p1ReactionsList [data-rx="shield"]']), [['click', '#p1ReactionsList [data-rx="shield"]']]);
  add('reaction-shield-x7-out-of-slots', [...Array(7)].map(() => ['click', '#p1ReactionsList [data-rx="shield"]']), [['click', '#p1ReactionsList [data-rx="shield"]']]);
  add('reaction-shield-in-silence-ring-empty', [st('silence'), ...[...Array(5)].map(() => ['click', '#p1ReactionsList [data-rx="absorb"]'])], [['click', '#p1ReactionsList [data-rx="shield"]']]);
  add('reaction-absorb', [], [['click', '#p1ReactionsList [data-rx="absorb"]']]);
  add('reaction-uncanny-dodge', [], [['click', '#p1ReactionsList [data-rx="ud"]']]);
  add('reaction-war-caster-oa', [], [['click', '#p1ReactionsList [data-rx="oa"]']]);
  add('reaction-riposte-level-11', [level(11)], [['click', '#p1ReactionsList [data-rx="bm"]']]);
  add('cast-shield-from-spell-list', [], [['click', '#lv1SpellsList [data-cast="0"]']]);
  add('cast-absorb-from-spell-list', [], [['click', '#lv1SpellsList [data-cast="1"]']]);
  add('cast-bless-from-spell-list', [], [['click', '#lv1SpellsList [data-cast="2"]']]);
  add('scroll-shield', [], [['click', '[data-cast-scroll="shield"]']]);
  add('scroll-absorb', [], [['click', '[data-cast-scroll="absorb"]']]);
  add('scroll-bless', [], [['click', '[data-cast-scroll="bless"]']]);
  add('ring-reload-after-3', [...Array(3)].map(() => ['click', '#p1ReactionsList [data-rx="shield"]']), [['click', '#btnRefillRing']]);
  add('raven-queen', [], [['click', '#btnRavenTele']]);
  add('raven-queen-x3-then-one-more', [...Array(3)].map(() => ['click', '#btnRavenTele']), [['click', '#btnRavenTele']]);
  add('antitoxin', [], [['click', '#btnBagAnti']]);
  add('holy-water', [], [['click', '#btnBagHoly']]);
  add('silvered-arrow-minus', [], [['click', '#btnSilvDec']]);
  add('silvered-arrow-plus', [], [['click', '#btnSilvInc']]);
  add('new-turn-clears', flat(['click', '#btnAcShield'], ['click', '#togResist'], st('steady-aim'), st('dodging'), st('hidden'), dmg(5), ['click', '[data-econ="action"]'], ['click', '[data-econ="ba"]'], ['click', '[data-econ="reaction"]'], ['click', '[data-econ="sneak"]']), [['click', '#btnNewTurn']]);
  add('new-turn-cloak-stays-off-grappled', flat(cond('grappled')), [['click', '#btnNewTurn']]);
  add('short-rest', flat(['click', '[data-trk="favored-0"]'], ['click', '[data-trk="wind-0"]'], ['click', '[data-trk="lucky-1"]'], ['click', '[data-trk="sorc-0"]'], ['click', '#btnAcShield'], st('steady-aim'), dmg(20)), [['click', '#btnShortRest']]);
  add('short-rest-level-11', flat(level(11), ['click', '[data-trk="bm-1"]'], ['click', '[data-trk="surge-0"]']), [['click', '#btnShortRest']]);
  add('long-rest', flat(dmg(40), ['click', '#btnRollHd'], ['click', '#btnRollHd'], ['click', '#btnRollHd10'], ['click', '[data-trk="sorc-1"]'], ['click', '[data-trk="lucky-0"]'], ['click', '[data-trk="raven-1"]'], ['click', '[data-trk="clockwork-0"]'], ['click', '[data-trk="masque-0"]'], ['click', '#p1ReactionsList [data-rx="shield"]'], exh(2), st('hidden'), st('oil-fom'), tst('ally-5ft'), conc('bless'), ['fill', '#inpTempHp', '6'], ['click', '#btnDeathWardChip'], ['click', '[data-ds="Failure-0"]'], ['click', '[data-ds="Success-0"]']), [['click', '#btnLongRest']]);
  add('long-rest-ring-topped-up-by-unused-slots', [...Array(4)].map(() => ['click', '#p1ReactionsList [data-rx="shield"]']), [['click', '#btnLongRest']]);
  for (let i = 0; i < 8; i++) add(`consumable-${i}-ticked`, [], [['click', `[data-cons="${i}"]`]]);
  add('consumable-oil-unticked', [['click', '[data-cons="7"]']], [['click', '[data-cons="7"]']]);
  add('condition-restrained-suppresses-cloak', [], [cond('restrained')]);
  add('condition-incapacitated-drops-concentration', [conc('bless')], [cond('incapacitated')]);
  add('condition-surprised-refused-level-14', [level(14)], [cond('surprised')]);
  add('condition-paralyzed-refused-with-oil', [st('oil-fom')], [cond('paralyzed')]);
  add('move-pegasus-sets-mounted', [], [['click', '[data-move-mode="pegasus"]']]);
  add('move-foot-clears-mounted', [['click', '[data-move-mode="pegasus"]']], [['click', '[data-move-mode="foot"]']]);
  add('exhaustion-4-caps-hp', [], [exh(4)]);
  add('con-16-raises-max-hp', [], [['fill', '[data-inp-ab="CON"]', '16']]);
  for (let lv = 8; lv <= 17; lv++) add(`apply-level-${lv}`, [], [level(lv)]);
  add('apply-level-17-then-back-to-7', [level(17)], [level(7)]);
  add('apply-level-12-when-damaged', flat(dmg(25)), [level(12)]);

  // Rolls: the dice come from the seeded generator, so totals and breakdown texts are repeatable.
  const roll = (name, setup, action) => add(`roll-${name}`, setup, action);
  const hit = (i) => ['click', `[data-atk-hit="${i}"]`];
  const dmgRoll = (i) => ['click', `[data-atk-dmg="${i}"]`];
  roll('bb-attack-normal', [], [hit(0)]);
  roll('bb-attack-then-damage', [hit(0)], [['click', '#btnDockDmg']]);
  roll('bb-attack-adv-3d20', [mode('adv')], [hit(0)]);
  roll('bb-attack-adv2-2d20', [mode('adv2')], [hit(0)]);
  roll('bb-attack-disadv', [mode('disadv')], [hit(0)]);
  roll('bb-attack-hidden-clears-hidden', [st('hidden')], [hit(0)]);
  roll('bb-attack-adv-and-poisoned-cancel', [mode('adv'), cond('poisoned')], [hit(0)]);
  roll('bb-attack-bless', [conc('bless')], [hit(0)]);
  roll('bb-attack-inspiration-spent', [['click', '#btnInspiration']], [hit(0)]);
  roll('bb-damage', [], [dmgRoll(0)]);
  roll('bb-damage-crit', [['click', '#btnCritMode']], [dmgRoll(0)]);
  roll('bb-damage-crowded-no-sneak', [tst('crowded-melee')], [dmgRoll(0)]);
  roll('bb-damage-absorb-rider', [['click', '#togAbsorb']], [dmgRoll(0)]);
  roll('bb-move-trigger', [dmgRoll(0)], [['click', '#btnDockBbMove']]);
  roll('gfb-damage', [], [dmgRoll(1)]);
  roll('gfb-splash', [dmgRoll(1)], [['click', '#btnDockGfbSplash']]);
  roll('oa-attack', [], [hit(2)]);
  roll('oa-damage', [], [dmgRoll(2)]);
  roll('oa-damage-crit', [['click', '#btnCritMode']], [dmgRoll(2)]);
  roll('mind-sliver', [], [hit(3)]);
  roll('mind-sliver-in-silence', [st('silence')], [hit(3)]);
  roll('longbow-attack-shield-held', [], [hit(4)]);
  roll('longbow-damage-no-sneak', [], [dmgRoll(4)]);
  roll('longbow-damage-ally-sneak', [tst('ally-5ft')], [dmgRoll(4)]);
  roll('longbow-attack-long-range', [tst('long-range')], [hit(4)]);
  roll('dagger-attack-underwater', [st('underwater')], [hit(5)]);
  roll('dagger-damage', [], [dmgRoll(5)]);
  roll('clockwork-attack', [['click', '#btnClockwork']], [hit(0)]);
  roll('clockwork-attack-poisoned-then-damage', [cond('poisoned'), ['click', '#btnClockwork'], hit(0)], [['click', '#btnDockDmg']]);
  roll('lucky-after-attack', [hit(0)], [['click', '#btnRollLucky']]);
  roll('lucky-after-disadv-attack', [mode('disadv'), hit(0)], [['click', '#btnRollLucky']]);
  roll('favored-after-attack', [hit(0)], [['click', '#btnRollFavored']]);
  roll('level-11-bb-damage', [level(11)], [dmgRoll(0)]);
  roll('level-17-bb-damage-crit', [level(17), ['click', '#btnCritMode']], [dmgRoll(0)]);
  roll('level-11-riposte-damage', [level(11)], [dmgRoll(3)]);
  for (const k of ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']) roll(`save-${k}`, [], [['click', `[data-roll-save="${k}"]`]]);
  roll('save-DEX-paralyzed-auto-fail', [cond('paralyzed')], [['click', '[data-roll-save="DEX"]']]);
  roll('save-DEX-dodging-cover-5', [st('dodging'), cover(5)], [['click', '[data-roll-save="DEX"]']]);
  roll('save-concentration', [], [['click', '#btnSaveConc']]);
  roll('save-charm', [], [['click', '#btnSaveCharm']]);
  roll('save-poison', [], [['click', '#btnSavePoison']]);
  roll('save-poison-antitoxin', [['click', '#btnBagAnti']], [['click', '#btnSavePoison']]);
  roll('skill-stealth', [], [['click', '[data-roll-sk="16"]']]);
  roll('skill-perception-shield-adv', [], [['click', '[data-roll-sk="11"]']]);
  roll('skill-perception-shield-adv-light-obscured-cancels', [st('lightly-obs')], [['click', '[data-roll-sk="11"]']]);
  roll('skill-athletics-guidance', [['click', '#btnGuidanceSkill']], [['click', '[data-roll-sk="3"]']]);
  roll('skill-stealth-level-15-reliable', [level(15)], [['click', '[data-roll-sk="16"]']]);
  roll('skill-stealth-poisoned', [cond('poisoned')], [['click', '[data-roll-sk="16"]']]);
  roll('thieves-tools', [], [['click', '#btnRollThieves']]);
  roll('trance-tool-1', [], [['click', '#btnRollTrance1']]);
  roll('initiative', [], [['click', '#btnRollInit']]);
  roll('initiative-shield-doffed', [['click', '#togShieldHeld']], [['click', '#btnRollInit']]);
  roll('spell-attack', [], [['click', '#btnRollSpellAtk']]);
  roll('death-save', flat(dmg(200)), [['click', '#btnRollDeathSave']]);
  roll('death-save-exhaustion-3', flat(exh(3), dmg(200)), [['click', '#btnRollDeathSave']]);
  roll('pegasus-save-isolated', [mode('adv'), cond('poisoned')], [['click', '#btnPegDexSave']]);
  roll('pegasus-hooves', [], [['click', '#btnPegHooves']]);
  return t.filter((x) => x.action.length);
}

// --- the verify suite (--suite verify) ----------------------------------------------------------
// A second matrix, recorded the same way, for checking a port against states and orders the
// default matrix does not hold. The default suite above is not touched by anything below.

/** The smallest dice seed whose first values give these faces, in the order the old sheet rolls them: seedWhere([20, 20], [4, 3]) is a d20 showing 20, then a d4 showing 3. A face may be a list of accepted values. */
function seedWhere(...faces) {
  for (let seed = 1; seed < 50_000_000; seed++) {
    const r = mulberry32(seed);
    let ok = true;
    for (const [sides, want] of faces) {
      const v = Math.floor(r() * sides) + 1;
      if (Array.isArray(want) ? !want.includes(v) : v !== want) {
        ok = false;
        break;
      }
    }
    if (ok) return seed;
  }
  throw new Error(`no dice seed gives ${JSON.stringify(faces)}`);
}

const ABILITY_KEYS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const TRANCE_PRESETS = ["Herbalism Kit|Poisoner's Kit", "Navigator's Tools|Tinker's Tools", "Calligrapher's Supplies|Cartographer's Tools", "Carpenter's Tools|Smith's Tools"];

/**
 * `default`, then OPT.mix mixed cases: the levels 7 to 17 in turn (level 7 is either untouched or
 * reached by going up and back down), each with 3 to 7 different toggles drawn by OPT.seed, the
 * level step at the start, at the end or in the middle; then a few single edits written by hand.
 */
function buildVerifyCases() {
  const cases = [{ name: 'default', steps: [], texts: true }];
  const rnd = mulberry32(OPT.seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const one = (key, steps) => ({ key, steps: Array.isArray(steps[0]) ? steps : [steps] });
  const AB = { STR: [4, 5, 9, 13, 20], DEX: [8, 14, 17, 20, 22], CON: [3, 8, 10, 12, 16, 20], INT: [6, 14, 18], WIS: [8, 12, 20], CHA: [8, 14, 20] };
  const COINS = { CP: [7, 1234], SP: [45, 999], EP: [3, 50], GP: [0, 37, 312, 2500], PP: [0, 12, 400] };
  // [weight, maker]. A maker returns { key, steps }: no two toggles of one case share a key.
  const toggles = [
    [8, () => { const id = pick(CONDITIONS); return one(`cond:${id}`, cond(id)); }],
    [6, () => { const id = pick(SELF_STATES); return one(`st:${id}`, st(id)); }],
    [4, () => { const id = pick(TARGET_STATES); return one(`tst:${id}`, tst(id)); }],
    [3, () => one('cover', cover(pick([2, 5])))],
    [4, () => one('exh', exh(pick([1, 2, 3, 4, 5, 6])))],
    [4, () => one('conc', conc(pick(CONC)))],
    [3, () => one('mode', mode(pick(ROLL_MODES)))],
    [3, () => one('shield-held', ['click', '#togShieldHeld'])],
    [3, () => one('move', ['click', `[data-move-mode="${pick(['foot', 'pegasus', 'boots'])}"]`])],
    [3, () => one('style', settings(['click', '#btnToggleStyle']))],
    [6, () => { const k = pick(ABILITY_KEYS); return one(`ab:${k}`, ['fill', `[data-inp-ab="${k}"]`, String(pick(AB[k]))]); }],
    [4, () => { const k = pick(Object.keys(COINS)); return one(`coin:${k}`, ['fill', `#coin${k}`, String(pick(COINS[k]))]); }],
    [4, () => { const i = pick([0, 1, 2, 3, 4, 5, 6, 7]); return one(`cons:${i}`, ['click', `[data-cons="${i}"]`]); }],
    [1, () => one('shield-spell', ['click', '#btnAcShield'])],
    [1, () => one('inspiration', ['click', '#btnInspiration'])],
    [1, () => one('guidance', ['click', '#btnGuidanceSkill'])],
    [1, () => one('sneak', ['click', '#togSneak'])],
    [1, () => one('cloak', ['click', '#togCloak'])],
    [1, () => one('crit', ['click', '#btnCritMode'])],
    [1, () => one('clockwork', ['click', '#btnClockwork'])],
    [1, () => one('resist', ['click', '#togResist'])],
    [1, () => one('absorb', ['click', '#togAbsorb'])],
    [1, () => one('ward', ['click', '#btnDeathWardChip'])],
    [1, () => one('luckstone', settings(['click', '#chkLuckstone']))],
    [1, () => one('boots', settings(...Array(pick([1, 2])).fill(['click', '#btnToggleBroomCap'])))],
    [1, () => one('ac-misc', settings(['fill', '#setAcMisc', String(pick([-1, 1, 3]))]))],
    [1, () => one('sneak-dice', settings(['fill', '#setSneak', String(pick([1, 5, 9]))]))],
    [1, () => one('thieves', ['click', '#btnThievesBubble'])],
    [1, () => { const k = pick(ABILITY_KEYS); return one(`save-prof:${k}`, ['click', `[data-save-prof="${k}"]`]); }],
    [1, () => { const i = pick([0, 3, 4, 11, 13, 16, 17]); return one(`rank:${i}`, ['click', `[data-sk-rank="${i}"]`]); }],
    [1, () => one('trance', ['click', `[data-trance-pre="${pick(TRANCE_PRESETS.slice(1))}"]`])],
    [1, () => one('antitoxin', ['click', '#btnBagAnti'])],
    [1, () => one('temp', ['fill', '#inpTempHp', String(pick([4, 11, 30]))])],
    [2, () => one('damage', dmg(pick([1, 9, 26, 61, 400]), pick(['#btnDmg1', '#btnDmgHalf', '#btnDmgQtr'])))],
    [1, () => one('body', ['fill', '#inpBodyWt', String(pick([110, 126, 240, 330]))])],
    [1, () => { const k = pick(['action', 'ba', 'reaction', 'sneak']); return one(`econ:${k}`, ['click', `[data-econ="${k}"]`]); }],
    [2, () => { const k = pick(['sorc-0', 'ring-2', 'ring-0', 'lucky-1', 'raven-0', 'favored-0', 'wind-0', 'clockwork-0', 'masque-0']); return one(`trk:${k.split('-')[0]}`, ['click', `[data-trk="${k}"]`]); }],
    [1, () => { const k = pick(['Failure-0', 'Failure-2', 'Success-1']); return one(`ds:${k}`, ['click', `[data-ds="${k}"]`]); }],
    [1, () => one('max-hp', ['fill', '#inpMaxHp', String(pick([33, 101]))])],
    [1, () => one('peg-hp', ['fill', '#inpPegHp', String(pick([0, 17]))])],
  ];
  const totalWeight = toggles.reduce((n, [w]) => n + w, 0);
  const draw = () => {
    let x = rnd() * totalWeight;
    for (const [w, make] of toggles) {
      x -= w;
      if (x < 0) return make();
    }
    return toggles[toggles.length - 1][1]();
  };
  for (let i = 0; i < OPT.mix; i++) {
    const lv = 7 + (i % 11);
    const n = 3 + Math.floor(rnd() * 5);
    const chosen = [];
    const seen = new Set();
    while (chosen.length < n) {
      const t = draw();
      if (seen.has(t.key)) continue;
      seen.add(t.key);
      chosen.push(t.steps);
    }
    const levelSteps = lv === 7 ? (rnd() < 0.5 ? [] : [level(8 + Math.floor(rnd() * 10)), level(7)]) : [level(lv)];
    const where = rnd();
    const at = where < 0.5 ? 0 : where < 0.8 ? n : 1 + Math.floor(rnd() * (n - 1));
    cases.push({
      name: `mix-L${String(lv).padStart(2, '0')}-${String(i + 1).padStart(3, '0')}`,
      steps: [...chosen.slice(0, at).flat(), ...levelSteps, ...chosen.slice(at).flat()],
    });
  }

  // Single edits a click away in the old sheet that the mix cannot reach.
  const setLevel = (n) => settings(['fill', '#setLevel', String(n)]);
  for (const n of [1, 3, 4, 5, 18, 20]) cases.push({ name: `x-settings-level-${n}`, steps: setLevel(n) });
  cases.push({ name: 'x-settings-level-19-then-apply-13', steps: [...setLevel(19), level(13)] });
  cases.push({ name: 'x-level-17-then-settings-level-6', steps: [level(17), ...setLevel(6)] });
  const GEAR = ['cloak', 'ring', 'stone', 'armor', 'shield', 'rapier', 'boots', 'bag', 'comm', 'pouch'];
  GEAR.forEach((g, i) => cases.push({ name: `x-gear-removed-${g}`, steps: [['click', `[data-gdel="${i}"]`]] }));
  cases.push({ name: 'x-gear-removed-armor-style-defense', steps: [['click', '[data-gdel="3"]'], ...settings(['click', '#btnToggleStyle'])] });
  cases.push({ name: 'x-attack-removed-oa', steps: [['click', '[data-del-atk="2"]']] });
  cases.push({ name: 'x-attack-removed-bb-level-11', steps: [level(11), ['click', '[data-del-atk="0"]']] });
  cases.push({ name: 'x-feat-removed-elven-accuracy-adv', steps: [['click', '[data-del-feat="0"]'], mode('adv')] });
  cases.push({ name: 'x-feat-removed-alert-level-14', steps: [level(14), ['click', '[data-del-feat="4"]']] });
  cases.push({ name: 'x-feat-removed-tough-level-16', steps: [level(16), ['click', '[data-del-feat="5"]']] });
  cases.push({ name: 'x-feat-removed-gift', steps: [['click', '[data-del-feat="4"]']] });
  cases.push({ name: 'x-feature-removed-fighter', steps: [['click', '[data-del-ft="1"]']] });
  cases.push({ name: 'x-feature-removed-evasion-level-9', steps: [level(9), ['click', '[data-del-ft="4"]']] });
  cases.push({ name: 'x-spell-removed-shield', steps: [['click', '[data-del-sp1="0"]']] });
  cases.push({ name: 'x-consumable-removed-first-then-tick-0', steps: [['click', '[data-del-cons="0"]'], ['click', '[data-cons="0"]']] });
  cases.push({ name: 'x-str-5-over-capacity-boots', steps: [['fill', '[data-inp-ab="STR"]', '5']] });
  cases.push({ name: 'x-raw-broom-body-120', steps: [...settings(['click', '#btnToggleBroomCap'], ['click', '#btnToggleBroomCap']), ['fill', '#inpBodyWt', '120']] });
  cases.push({ name: 'x-raw-broom-body-340', steps: [...settings(['click', '#btnToggleBroomCap'], ['click', '#btnToggleBroomCap']), ['fill', '#inpBodyWt', '340']] });
  cases.push({ name: 'x-raw-broom-petrified', steps: [...settings(['click', '#btnToggleBroomCap'], ['click', '#btnToggleBroomCap']), cond('petrified')] });
  cases.push({ name: 'x-paralyzed-then-oil', steps: [cond('paralyzed'), st('oil-fom')] });
  cases.push({ name: 'x-restrained-then-oil-then-new-turn', steps: [cond('restrained'), st('oil-fom'), ['click', '#btnNewTurn']] });
  cases.push({ name: 'x-mounted-then-foot-then-mounted-off', steps: [st('mounted'), ['click', '[data-move-mode="foot"]'], st('mounted'), st('mounted')] });
  cases.push({ name: 'x-guidance-chip-then-stunned', steps: [['click', '#btnGuidanceSkill'], cond('stunned')] });
  cases.push({ name: 'x-all-three-roll-modes-in-turn', steps: [mode('adv'), mode('disadv'), mode('adv2'), ['click', '[data-roll-mode="normal"]']] });
  cases.push({ name: 'x-every-condition', steps: CONDITIONS.map(cond) });
  cases.push({ name: 'x-every-self-state-level-17', steps: [level(17), ...SELF_STATES.map(st)] });
  cases.push({ name: 'x-every-target-state-level-11', steps: [level(11), ...TARGET_STATES.map(tst)] });
  const speed = ['fill', '#inpSpeed', "45' (Haste)"];
  cases.push({ name: 'x-speed-typed', steps: [speed] });
  cases.push({ name: 'x-speed-typed-then-ally-and-cover', steps: [speed, tst('ally-5ft'), cover(2)] });
  cases.push({ name: 'x-speed-typed-then-level-9', steps: [speed, level(9)] });
  cases.push({ name: 'x-speed-typed-then-shield-doffed', steps: [speed, ['click', '#togShieldHeld']] });
  cases.push({ name: 'x-speed-typed-then-str-5', steps: [speed, ['fill', '[data-inp-ab="STR"]', '5']] });
  cases.push({ name: 'x-speed-typed-then-grappled', steps: [speed, cond('grappled')] });
  cases.push({ name: 'x-name-typed', steps: [['fill', '#inpCharName', 'Chadwick "Chad" VonBroson III']] });
  cases.push({ name: 'x-rod-segments', steps: [['click', '[data-rod="0"]'], ['click', '[data-rod="0"]'], ['click', '[data-rod="3"]']] });
  cases.push({ name: 'x-trance-tools-typed', steps: [['fill', '#inpTrance1', "Brewer's Supplies"], ['fill', '#inpTrance2', 'Pan Flute']] });
  cases.push({ name: 'x-body-weight-121-strict-broom', steps: [...settings(['click', '#btnToggleBroomCap'], ['click', '#btnToggleBroomCap']), ['fill', '#inpBodyWt', '121']] });
  return cases;
}

/** Transitions in orders the default suite does not hold. `seed` fixes the dice of the setup, `actionSeed` those of the action. */
function buildVerifyTransitions() {
  const t = [];
  const flat = (...xs) => xs.flatMap((x) => (Array.isArray(x[0]) ? x : [x]));
  const add = (name, setup, action, dice = {}) => t.push({ name, setup: flat(...setup), action: flat(...action), ...dice });
  const times = (n, step) => [...Array(n)].map(() => step);
  const hit = (i) => ['click', `[data-atk-hit="${i}"]`];
  const dmgRoll = (i) => ['click', `[data-atk-dmg="${i}"]`];
  const shown = (sel) => ['click', sel, 'visible'];
  const rx = (a) => ['click', `#p1ReactionsList [data-rx="${a}"]`];
  const trk = (k) => ['click', `[data-trk="${k}"]`];
  const cons = (i) => ['click', `[data-cons="${i}"]`];
  const ds = (k) => ['click', `[data-ds="${k}"]`];
  const ab = (k, v) => ['fill', `[data-inp-ab="${k}"]`, String(v)];
  const save = (k) => ['click', `[data-roll-save="${k}"]`];
  const skill = (i) => ['click', `[data-roll-sk="${i}"]`];
  const heal = (n) => [['fill', '#hpDelta', String(n)], ['click', '#btnHeal']];
  const temp = (n) => ['fill', '#inpTempHp', String(n)];
  const move = (m) => ['click', `[data-move-mode="${m}"]`];
  const scroll = (k) => ['click', `[data-cast-scroll="${k}"]`];
  const cast = (i) => ['click', `#lv1SpellsList [data-cast="${i}"]`];
  const econ = (k) => ['click', `[data-econ="${k}"]`];
  const insp = ['click', '#btnInspiration'];
  const guidance = ['click', '#btnGuidanceSkill'];
  const crit = ['click', '#btnCritMode'];
  const clockwork = ['click', '#btnClockwork'];
  const ward = ['click', '#btnDeathWardChip'];
  const shieldHeld = ['click', '#togShieldHeld'];
  const newTurn = ['click', '#btnNewTurn'];
  const shortRest = ['click', '#btnShortRest'];
  const longRest = ['click', '#btnLongRest'];
  const lucky = shown('#btnRollLucky');
  const favored = shown('#btnRollFavored');
  const dockDmg = shown('#btnDockDmg');
  const deathSave = ['click', '#btnRollDeathSave'];
  const concSave = ['click', '#btnSaveConc'];
  const openPad = ['click', '#btnOpenDice'];
  const openSettings = ['click', '#btnOpenSettings'];
  const setLevel = (n) => ['fill', '#setLevel', String(n)];
  const styleDefense = settings(['click', '#btnToggleStyle']);
  const rawBroom = settings(['click', '#btnToggleBroomCap'], ['click', '#btnToggleBroomCap']);
  const d20 = (...faces) => faces.map((f) => [20, f]);

  // Damage, healing, the concentration prompt.
  add('damage-20-petrified-concentrating', [cond('petrified'), conc('bless')], [dmg(20)]);
  add('damage-half-33-temp-absorbs-all-guidance', [temp(20), guidance], [dmg(33, '#btnDmgHalf')]);
  add('damage-0-concentrating-nothing-happens', [conc('bless')], [dmg(0)]);
  add('damage-quarter-of-3-is-zero', [], [dmg(3, '#btnDmgQtr')]);
  add('damage-500-death-ward-concentrating-wall', [ward, conc('wall-of-force')], [dmg(500)]);
  add('damage-35-exhaustion-4-to-zero', [exh(4)], [dmg(35)]);
  add('damage-12-temp-30-death-ward-on', [temp(30), ward], [dmg(12)]);
  add('damage-half-21-shield-and-resist-on', [['click', '#btnAcShield'], ['click', '#togResist']], [dmg(21, '#btnDmgHalf')]);
  add('damage-23-concentrating-ring-spell', [conc('ring')], [dmg(23)]);
  add('damage-9-after-47-lowers-the-dc', [conc('greater-invis'), dmg(47)], [dmg(9)]);
  add('damage-10-at-zero-unconscious', [dmg(200), cond('unconscious')], [dmg(10)]);
  add('damage-quarter-61-grappled-level-12', [level(12), cond('grappled'), conc('pass-without-trace')], [dmg(61, '#btnDmgQtr')]);
  add('concentration-kept-after-damage', [conc('bless'), dmg(30)], [shown('#btnConcKept')]);
  add('concentration-dropped-after-damage-guidance', [guidance, dmg(30)], [shown('#btnConcDrop')]);
  add('concentration-set-to-none-hides-the-prompt', [conc('bless'), dmg(20)], [conc('none')]);
  add('concentration-select-guidance-sets-the-chip', [], [conc('guidance')]);
  add('concentration-chip-off-clears-guidance', [conc('guidance')], [guidance]);
  add('heal-999-at-exhaustion-4', [exh(4), dmg(20)], [heal(999)]);
  add('heal-0-after-10', [dmg(10)], [heal(0)]);
  add('heal-5-from-zero-with-death-save-pips', [dmg(200), ds('Failure-0'), ds('Success-1')], [heal(5)]);
  add('current-hp-typed-above-max', [dmg(30)], [['fill', '#inpCurHp', '999']]);
  add('max-hp-typed-below-current', [], [['fill', '#inpMaxHp', '40']]);
  add('max-hp-typed-at-exhaustion-4', [exh(4)], [['fill', '#inpMaxHp', '91']]);
  add('temp-hp-typed-negative', [temp(8)], [temp(-3)]);

  // Rests and the turn.
  add('long-rest-level-11-ring-partly-spent', [level(11), times(3, rx('shield')), dmg(60), times(2, ['click', '#btnRollHd']), times(2, ['click', '#btnRollHd10']), trk('bm-1'), trk('surge-0')], [longRest]);
  add('long-rest-level-17-exhaustion-5-grappled', [level(17), exh(5), cond('grappled'), dmg(90), ['click', '#btnRollHd6'], times(3, ['click', '#btnRollHd10'])], [longRest]);
  add('long-rest-exhaustion-4-to-3-full-hp', [exh(4)], [longRest]);
  add('long-rest-mounted-hidden-oil-ally', [move('pegasus'), st('hidden'), cons(7), tst('ally-5ft')], [longRest]);
  add('long-rest-guidance-antitoxin-ward-invulnerability', [guidance, ['click', '#btnBagAnti'], cons(2), cons(5), temp(9), insp], [longRest]);
  add('long-rest-ring-and-slots-empty', [times(7, rx('shield'))], [longRest]);
  add('long-rest-ring-4-slots-2-caps-at-5', [rx('absorb')], [longRest]);
  add('long-rest-level-8-hit-dice-budget-4', [level(8), dmg(70), times(6, ['click', '#btnRollHd']), ['click', '#btnRollHd10'], ['click', '#btnRollHd6']], [longRest]);
  add('long-rest-conditions-stay-cloak-off-stunned', [cond('stunned'), cond('poisoned'), exh(1)], [longRest]);
  add('short-rest-level-11-grappled-after-riposte', [level(11), cond('grappled'), rx('bm'), trk('favored-0'), trk('wind-0'), trk('surge-0')], [shortRest]);
  add('short-rest-keeps-concentration-temp-invulnerability', [conc('bless'), temp(5), st('steady-aim'), st('dodging'), cons(5), ['click', '#togAbsorb']], [shortRest]);
  add('new-turn-exhaustion-5-cloak-stays-off', [exh(5), dmg(5)], [newTurn]);
  add('new-turn-restrained-with-oil-cloak-returns', [cond('restrained'), st('oil-fom'), dmg(4)], [newTurn]);
  add('new-turn-ends-potion-of-invulnerability', [cons(5)], [newTurn]);
  add('new-turn-keeps-absorb-hidden-crit-clockwork', [['click', '#togAbsorb'], st('hidden'), conc('bless'), crit, clockwork], [newTurn]);
  add('new-turn-after-attack-and-sneak-damage', [hit(0), dockDmg], [newTurn]);
  add('new-turn-cloak-switched-off-by-hand-comes-back', [['click', '#togCloak']], [newTurn]);

  // Levels.
  add('level-17-to-9-while-damaged', [level(17), dmg(108)], [level(9)]);
  add('level-7-to-17-with-con-16', [ab('CON', 16)], [level(17)]);
  add('level-12-to-11-dex-back-to-18', [level(12)], [level(11)]);
  add('level-9-with-dex-typed-20', [ab('DEX', 20)], [level(9)]);
  add('level-9-with-dex-typed-22', [ab('DEX', 22)], [level(9)]);
  add('level-13-at-exhaustion-4-damaged', [exh(4), dmg(10)], [level(13)]);
  add('level-16-to-15-drops-tough', [level(16)], [level(15)]);
  add('level-14-to-13-surprised-stays', [cond('surprised'), level(14)], [level(13)]);
  add('level-11-after-surge-spent-at-10', [level(10), trk('surge-0')], [level(11)]);
  add('level-10-again-after-9-new-surge', [level(10), trk('surge-0'), level(9)], [level(10)]);
  add('level-11-to-10-removes-riposte', [level(11), trk('bm-0')], [level(10)]);
  add('level-15-raven-spent-refills', [times(2, ['click', '#btnRavenTele'])], [level(15)]);
  add('level-8-thieves-rank-0-becomes-expertise', [times(2, ['click', '#btnThievesBubble'])], [level(8)]);
  add('level-17-sneak-dice-typed-9', [settings(['fill', '#setSneak', '9'])], [level(17)]);
  add('level-12-hit-dice-partly-spent-refill', [dmg(40), times(3, ['click', '#btnRollHd'])], [level(12)]);
  add('settings-level-18', [openSettings], [setLevel(18)]);
  add('settings-level-5', [openSettings], [setLevel(5)]);
  add('settings-level-3-raven-spent', [times(3, ['click', '#btnRavenTele']), openSettings], [setLevel(3)]);
  add('settings-level-20-from-17', [level(17), openSettings], [setLevel(20)]);
  add('settings-level-12-is-the-roadmap', [openSettings], [setLevel(12)]);
  add('settings-level-blank-is-7', [level(9), openSettings], [setLevel('')]);

  // Casting and reactions.
  add('scroll-shield-in-silence', [st('silence')], [scroll('shield')]);
  add('reaction-shield-in-silence-ring-charged', [st('silence')], [rx('shield')]);
  add('reaction-absorb-in-silence-ring-empty', [st('silence'), times(5, rx('shield'))], [rx('absorb')]);
  add('cast-bless-in-silence-ring-empty-refused', [st('silence'), times(5, rx('shield'))], [cast(2)]);
  add('cast-bless-replaces-pass-without-trace', [conc('pass-without-trace')], [cast(2)]);
  add('scroll-bless-none-left', [times(2, scroll('bless'))], [scroll('bless')]);
  add('scroll-absorb-reaction-already-used', [['click', '#togAbsorb'], econ('reaction')], [scroll('absorb')]);
  add('scroll-shield-seventh-none-left', [times(6, scroll('shield'))], [scroll('shield')]);
  add('cast-shield-out-of-everything', [times(7, rx('shield'))], [cast(0)]);
  add('cast-absorb-ring-empty-uses-a-slot', [times(5, rx('shield'))], [cast(1)]);
  add('ring-reload-level-11-empty', [level(11), times(5, rx('absorb'))], [['click', '#btnRefillRing']]);
  add('reaction-uncanny-dodge-reaction-already-used', [econ('reaction')], [rx('ud')]);
  add('reaction-riposte-no-dice-left', [level(11), trk('bm-0')], [rx('bm')]);
  add('raven-queen-level-13-resist-already-on', [level(13), ['click', '#togResist']], [['click', '#btnRavenTele']]);
  add('shield-spell-from-the-hud', [], [['click', '#hudAc']]);
  add('shield-spell-off-from-the-hud-after-scroll', [scroll('shield')], [['click', '#hudAc']]);

  // Items.
  add('potion-at-full-hp', [], [['click', '#btnQuickPot']]);
  add('potion-bag-button-exhaustion-4', [exh(4), dmg(30)], [['click', '#btnBagPot']]);
  add('superior-potion-exhaustion-4-caps', [exh(4), dmg(30)], [['click', '[data-drink-sup]']]);
  add('holy-water-seventh-refused', [times(6, ['click', '#btnBagHoly'])], [['click', '#btnBagHoly']]);
  add('antitoxin-switched-off', [['click', '#btnBagAnti']], [['click', '#btnBagAnti']]);
  add('antitoxin-second-vial-after-switch-off', [times(2, ['click', '#btnBagAnti'])], [['click', '#btnBagAnti']]);
  add('consumable-death-ward-unticked-ward-stays', [cons(2)], [cons(2)]);
  add('consumable-second-death-ward', [cons(2)], [cons(3)]);
  add('consumable-pegasus-unticked', [cons(0)], [cons(0)]);
  add('consumable-superior-ticked-then-unticked', [cons(6)], [cons(6)]);
  add('consumable-oil-ticked-while-paralyzed', [cond('paralyzed')], [cons(7)]);
  add('second-wind-level-11-exhaustion-4', [level(11), exh(4), dmg(40)], [['click', '#btnSecondWind']]);
  add('hit-die-pad-d8-empty-falls-back', [dmg(60), times(5, ['click', '#btnRollHd']), openPad], [shown('#btnPadHd')]);
  add('hit-die-pad-only-d6-left', [dmg(60), times(5, ['click', '#btnRollHd']), ['click', '#btnRollHd10'], openPad], [shown('#btnPadHd')]);
  add('hit-die-pad-all-spent', [dmg(60), times(5, ['click', '#btnRollHd']), ['click', '#btnRollHd10'], ['click', '#btnRollHd6'], openPad], [shown('#btnPadHd')]);
  add('hit-die-d10-none-left', [dmg(30), ['click', '#btnRollHd10']], [['click', '#btnRollHd10']]);
  add('hit-die-d6-con-3-heals-at-least-1', [ab('CON', 3), dmg(20)], [['click', '#btnRollHd6']], { actionSeed: seedWhere([6, 1]) });
  add('hit-die-d8-level-12-con-20-caps', [level(12), ab('CON', 20), dmg(3)], [['click', '#btnRollHd']]);

  // Conditions, states, ability scores.
  add('condition-stunned-drops-guidance-concentration', [guidance], [cond('stunned')]);
  add('condition-incapacitated-drops-ring-spell-after-damage', [conc('ring'), dmg(30)], [cond('incapacitated')]);
  add('state-oil-after-paralyzed', [cond('paralyzed')], [st('oil-fom')]);
  add('condition-restrained-removed-cloak-stays-off', [cond('restrained')], [cond('restrained')]);
  add('state-mounted-off-goes-to-boots', [st('mounted')], [st('mounted')]);
  add('state-mounted-after-walking', [st('mounted'), move('foot')], [st('mounted')]);
  add('state-steady-aim-off-keeps-bonus-action-spent', [st('steady-aim')], [st('steady-aim')]);
  add('exhaustion-6', [], [exh(6)]);
  add('exhaustion-4-to-0-hp-stays-halved', [exh(4)], [exh(0)]);
  add('con-8-at-exhaustion-4-damaged', [exh(4), dmg(30)], [ab('CON', 8)]);
  add('con-1-level-17-damaged-to-zero', [level(17), dmg(150)], [ab('CON', 1)]);
  add('str-5-over-capacity', [], [ab('STR', 5)]);
  add('body-weight-120-strict-broom', [rawBroom], [['fill', '#inpBodyWt', '120']]);
  add('petrified-strict-broom-body-45', [rawBroom, ['fill', '#inpBodyWt', '45']], [cond('petrified')]);
  add('fighting-style-defense-from-armor-row', [], [['click', '#btnArmorStyle']]);
  add('cloak-off-from-armor-row-while-restrained', [cond('restrained')], [['click', '#btnArmorCloak']]);
  add('luckstone-off-at-level-13', [level(13), openSettings], [['click', '#chkLuckstone']]);

  // Rolls. Dice the story needs are fixed by seed.
  add('roll-oa-nat-20-bless-inspiration', [conc('bless'), insp], [hit(2)], { actionSeed: seedWhere(...d20(20, 7, 3), [4, 3]) });
  add('roll-oa-crit-damage-bless-inspiration', [conc('bless'), insp, hit(2)], [dockDmg], { seed: seedWhere(...d20(20, 7, 3), [4, 3]) });
  add('roll-oa-from-reactions-clockwork-flat-10', [clockwork], [rx('oa')]);
  add('roll-oa-from-reactions-steady-aim-hidden', [st('steady-aim'), st('hidden')], [rx('oa')]);
  add('roll-riposte-nat-20-then-crit-damage', [level(11), rx('bm')], [dockDmg], { seed: seedWhere(...d20(20)) });
  add('roll-riposte-row-button-keeps-the-die', [level(11)], [hit(3)]);
  add('roll-lucky-after-cancelled-roll', [mode('adv'), cond('poisoned'), hit(0)], [lucky]);
  add('roll-lucky-nat-20-after-miss', [hit(0)], [lucky], { seed: seedWhere(...d20(3)), actionSeed: seedWhere(...d20(20)) });
  add('roll-crit-damage-after-lucky-nat-20', [hit(0), lucky], [dockDmg], { seed: seedWhere(...d20(3, 20)) });
  add('roll-lucky-disadvantage-new-die-lowest', [mode('disadv'), hit(0)], [lucky], { seed: seedWhere(...d20(14, 9)), actionSeed: seedWhere(...d20(2)) });
  add('roll-lucky-disadvantage-new-die-highest', [cond('prone'), hit(0)], [lucky], { seed: seedWhere(...d20(6, 11)), actionSeed: seedWhere(...d20(17)) });
  add('roll-lucky-on-stealth-reliable-talent-level-15', [level(15), skill(16)], [lucky], { seed: seedWhere(...d20(4)), actionSeed: seedWhere(...d20(7)) });
  add('roll-lucky-on-wis-save', [save('WIS')], [lucky]);
  add('roll-lucky-on-death-save-pips-stay', [dmg(200), deathSave], [lucky], { seed: seedWhere(...d20(5)), actionSeed: seedWhere(...d20(15)) });
  add('roll-lucky-on-initiative-with-guidance', [guidance, ['click', '#btnRollInit']], [lucky]);
  add('roll-lucky-last-use', [trk('lucky-1'), hit(0)], [lucky]);
  add('roll-favored-on-concentration-save-dc-22', [conc('bless'), dmg(44), concSave], [favored], { seed: seedWhere(...d20(4, 3), [4, 1]) });
  add('roll-favored-on-death-save-stays-below-10', [dmg(200), deathSave], [favored], { seed: seedWhere(...d20(4)), actionSeed: seedWhere([4, 1], [4, 1]) });
  add('roll-favored-on-death-save-reaches-10', [dmg(200), deathSave], [favored], { seed: seedWhere(...d20(6)), actionSeed: seedWhere([4, 3], [4, 4]) });
  add('roll-favored-then-lucky', [hit(0), favored], [lucky]);
  add('roll-lucky-then-favored', [hit(0), lucky], [favored]);
  add('roll-favored-after-clockwork', [clockwork, hit(0)], [favored]);
  add('roll-death-save-nat-20', [dmg(200), ds('Failure-0'), ds('Success-0')], [deathSave], { actionSeed: seedWhere(...d20(20)) });
  add('roll-death-save-nat-1', [dmg(200), ds('Failure-0')], [deathSave], { actionSeed: seedWhere(...d20(1)) });
  add('roll-death-save-nat-1-two-failures-already', [dmg(200), ds('Failure-0'), ds('Failure-2')], [deathSave], { actionSeed: seedWhere(...d20(1)) });
  add('roll-death-save-third-success', [dmg(200), ds('Success-0'), ds('Success-1')], [deathSave], { actionSeed: seedWhere(...d20(12)) });
  add('roll-death-save-third-failure', [dmg(200), ds('Failure-0'), ds('Failure-1')], [deathSave], { actionSeed: seedWhere(...d20(4)) });
  add('roll-death-save-fourth-failure', [dmg(200), ds('Failure-0'), ds('Failure-1'), ds('Failure-2')], [deathSave], { actionSeed: seedWhere(...d20(3)) });
  add('roll-death-save-bless-lifts-9-to-10', [conc('bless'), dmg(200)], [deathSave], { actionSeed: seedWhere(...d20(7), [4, 1]) });
  add('roll-death-save-exhaustion-3-discards-a-20', [exh(3), dmg(200)], [deathSave], { actionSeed: seedWhere(...d20(20, 5)) });
  add('roll-death-save-inspiration-not-spent', [insp, dmg(200)], [deathSave]);
  add('roll-death-save-at-full-hp', [], [deathSave], { actionSeed: seedWhere(...d20(20)) });
  add('roll-save-STR-stunned-auto-fail', [cond('stunned')], [save('STR')]);
  add('roll-save-DEX-paralyzed-then-oil-rolls', [cond('paralyzed'), st('oil-fom')], [save('DEX')]);
  add('roll-save-DEX-restrained-dodging-squeezing-cover-2', [cond('restrained'), st('dodging'), st('squeezing'), cover(2)], [save('DEX')]);
  add('roll-save-CON-exhaustion-3-bless-inspiration', [exh(3), conc('bless'), insp], [save('CON')]);
  add('roll-save-INT-unconscious-rolls', [cond('unconscious')], [save('INT')]);
  add('roll-save-concentration-pending-dc-22', [conc('bless'), dmg(44)], [concSave]);
  add('roll-save-concentration-after-kept', [conc('bless'), dmg(44), shown('#btnConcKept')], [concSave]);
  add('roll-save-concentration-after-drop-and-new-spell', [conc('bless'), dmg(60), shown('#btnConcDrop'), conc('guidance')], [concSave]);
  add('roll-save-charm-exhaustion-3-cancels', [exh(3)], [['click', '#btnSaveCharm']]);
  add('roll-save-poison-antitoxin-poisoned-inspiration', [['click', '#btnBagAnti'], cond('poisoned'), insp], [['click', '#btnSavePoison']]);
  add('roll-ability-check-STR-guidance', [guidance], [['click', '[data-roll-ab="STR"]']]);
  add('roll-ability-check-DEX-exhaustion-1-inspiration', [exh(1), insp], [['click', '[data-roll-ab="DEX"]']]);
  add('roll-ability-check-CHA-level-15-no-reliable-talent', [level(15)], [['click', '[data-roll-ab="CHA"]']], { actionSeed: seedWhere(...d20(4)) });
  add('roll-initiative-level-14-guidance-inspiration', [level(14), guidance, insp], [['click', '#btnRollInit']]);
  add('roll-initiative-exhaustion-1-cancels-shield', [exh(1)], [['click', '#btnRollInit']]);
  add('roll-thieves-tools-level-15-reliable', [level(15)], [['click', '#btnRollThieves']], { actionSeed: seedWhere(...d20(2)) });
  add('roll-thieves-tools-level-15-rank-0', [level(15), ['click', '#btnThievesBubble']], [['click', '#btnRollThieves']], { actionSeed: seedWhere(...d20(2)) });
  add('roll-trance-tool-2-smiths-tools', [['click', `[data-trance-pre="${TRANCE_PRESETS[3]}"]`]], [['click', '#btnRollTrance2']]);
  add('roll-trance-tool-1-level-15-reliable-frightened', [level(15), cond('frightened')], [['click', '#btnRollTrance1']], { actionSeed: seedWhere(...d20(12, 3)) });
  add('roll-skill-perception-blinded-defense-style', [styleDefense, cond('blinded')], [skill(11)]);
  add('roll-skill-guidance-flag-survives-stun', [guidance, cond('stunned'), cond('stunned')], [skill(3)]);
  add('roll-skill-stealth-pass-without-trace-level-15-reliable', [level(15), conc('pass-without-trace')], [skill(16)], { actionSeed: seedWhere(...d20(5)) });
  add('roll-skill-athletics-level-17-not-proficient', [level(17)], [skill(3)], { actionSeed: seedWhere(...d20(3)) });
  add('roll-spell-attack-underwater-target-adv', [st('underwater'), tst('target-adv')], [['click', '#btnRollSpellAtk']]);
  add('roll-spell-attack-dark-10ft-blind-fighting', [st('heavy-fog')], [['click', '#btnRollSpellAtk']]);
  add('roll-spell-attack-blinded-defense-style', [styleDefense, cond('blinded')], [['click', '#btnRollSpellAtk']]);
  add('roll-spell-attack-adv2-inspiration', [mode('adv2'), insp], [['click', '#btnRollSpellAtk']]);
  add('roll-mind-sliver-crit-next-stays-on', [crit], [hit(3)]);
  add('roll-mind-sliver-level-17', [level(17), ['click', '#togAbsorb']], [hit(4)]);
  add('roll-damage-paired-after-poisoned-added', [hit(0), cond('poisoned')], [dmgRoll(0)]);
  add('roll-damage-hidden-crowded-sneak-from-the-roll', [st('hidden'), tst('crowded-melee'), hit(0)], [dockDmg]);
  add('roll-damage-other-row-not-paired', [st('hidden'), tst('crowded-melee'), hit(0)], [dmgRoll(1)]);
  add('roll-damage-second-time-not-paired', [cond('poisoned'), hit(0), cond('poisoned'), dockDmg], [dmgRoll(0)]);
  add('roll-longbow-steady-aim-hidden-shield-doffed', [shieldHeld, st('steady-aim'), st('hidden')], [hit(4)]);
  add('roll-longbow-damage-after-advantage-roll', [shieldHeld, st('steady-aim'), hit(4)], [dockDmg]);
  add('roll-longbow-prone-target-within-5ft', [tst('target-prone-near')], [hit(4)]);
  add('roll-longbow-damage-crit-next-level-13-ally', [level(13), tst('ally-5ft'), crit], [dmgRoll(5)]);
  add('roll-dagger-damage-crit-ally-sneak', [tst('ally-5ft'), crit], [dmgRoll(5)]);
  add('roll-dagger-underwater-restrained-oil', [st('underwater'), cond('restrained'), st('oil-fom')], [hit(5)]);
  add('roll-clockwork-keeps-hidden-and-inspiration', [clockwork, st('hidden'), insp], [hit(0)]);
  add('roll-clockwork-no-charge-rolls-normally', [trk('clockwork-0'), clockwork], [hit(0)]);
  add('roll-clockwork-bless-disadvantage-then-damage', [clockwork, conc('bless'), cond('frightened'), hit(1)], [dockDmg]);
  add('roll-gfb-damage-crit-level-17', [level(17), crit], [dmgRoll(1)]);
  add('roll-gfb-splash-level-17', [level(17), dmgRoll(1)], [shown('#btnDockGfbSplash')]);
  add('roll-bb-move-level-11-after-crit', [level(11), crit, dmgRoll(0)], [shown('#btnDockBbMove')]);
  add('roll-oa-damage-absorb-crit-level-11', [level(11), ['click', '#togAbsorb'], crit], [dmgRoll(2)]);
  add('roll-bb-damage-level-4-tier-1', [settings(setLevel(4))], [dmgRoll(0)]);
  add('roll-oa-damage-level-4-tier-1', [settings(setLevel(4))], [dmgRoll(2)]);
  add('roll-gfb-splash-level-4-tier-1', [settings(setLevel(4)), dmgRoll(1)], [shown('#btnDockGfbSplash')]);
  add('roll-bb-attack-level-18-from-settings', [settings(setLevel(18))], [hit(0)]);
  add('roll-attack-nat-1', [], [hit(0)], { actionSeed: seedWhere(...d20(1)) });
  add('roll-attack-disadvantage-both-20', [mode('disadv')], [hit(0)], { actionSeed: seedWhere(...d20(20, 20)) });
  add('roll-attack-adv2-inspiration-greater-invisibility', [mode('adv2'), insp, conc('greater-invis')], [hit(0)]);
  add('roll-attack-exhaustion-3-steady-aim-squeezing', [exh(3), st('steady-aim'), st('squeezing')], [hit(0)]);
  add('roll-attack-receipt-temp-cover-exhaustion', [temp(7), cover(2), exh(1), times(2, rx('shield'))], [hit(0)]);
  add('roll-attack-str-20-rapier-still-dex', [ab('STR', 20), ab('DEX', 12)], [hit(0)]);
  add('roll-damage-str-20-rapier-still-dex', [ab('STR', 20), ab('DEX', 12)], [dmgRoll(0)]);
  add('roll-pegasus-hooves-nat-20', [['click', '#btnTogglePegasus']], [shown('#btnPegHooves')], { actionSeed: seedWhere(...d20(20)) });
  add('roll-pegasus-save-ignores-bless-inspiration-clockwork', [['click', '#btnTogglePegasus'], conc('bless'), insp, clockwork, mode('disadv')], [shown('#btnPegDexSave')]);
  add('roll-quick-d100', [openPad], [shown('[data-qdie="100"]')]);
  add('roll-quick-d12-then-nothing-offered', [hit(0), openPad], [shown('[data-qdie="12"]')]);
  add('roll-pad-potion-no-state-change', [dmg(30), openPad], [shown('#btnRollPotion')]);
  add('roll-pad-superior-potion', [openPad], [shown('#btnRollSupPot')]);

  // A speed typed over the computed one: what clears it and what leaves it.
  const speed = ['fill', '#inpSpeed', "45' (Haste)"];
  const afterSpeed = {
    'new-turn': [newTurn],
    'short-rest': [shortRest],
    'long-rest': [longRest],
    'condition-prone': [cond('prone')],
    'exhaustion-2': [exh(2)],
    'state-hidden': [st('hidden')],
    'target-state-ally': [tst('ally-5ft')],
    'move-foot': [move('foot')],
    'move-boots-again': [move('boots')],
    'boots-ruling': [['click', '#btnToggleBroomCap']],
    'body-weight-200': [['fill', '#inpBodyWt', '200']],
    'damage-5': [dmg(5)],
    'level-9': [level(9)],
    'con-16': [ab('CON', 16)],
    'shield-doffed': [shieldHeld],
  };
  for (const [what, action] of Object.entries(afterSpeed)) add(`speed-typed-then-${what}`, [speed], action);
  add('speed-typed-then-surprised-refused-level-14', [level(14), speed], [cond('surprised')]);
  add('speed-typed-then-roll', [speed], [hit(0)]);

  // What a Lucky or Favored roll remembers of the attack roll it changed.
  add('roll-damage-after-lucky-advantage-forgotten', [st('hidden'), tst('crowded-melee'), hit(0), lucky], [dockDmg]);
  add('roll-damage-after-favored-advantage-forgotten', [st('hidden'), tst('crowded-melee'), hit(0), favored], [dockDmg]);
  add('roll-damage-after-lucky-disadvantage-remembered', [cond('poisoned'), hit(0), lucky, cond('poisoned')], [dockDmg]);
  add('roll-damage-after-favored-crit-remembered', [hit(0), favored], [dockDmg], { seed: seedWhere(...d20(20)) });
  add('roll-damage-after-favored-receipt', [hit(0), favored], [dockDmg], { seed: seedWhere(...d20(11)) });
  add('roll-lucky-with-bless', [conc('bless'), hit(0)], [lucky]);
  add('roll-lucky-passes-concentration-dc-22', [conc('bless'), dmg(44), concSave], [lucky], { seed: seedWhere(...d20(4, 3), [4, 1]), actionSeed: seedWhere(...d20(19)) });
  add('roll-lucky-disadvantage-reliable-talent-level-15', [level(15), cond('poisoned'), skill(16)], [lucky], { seed: seedWhere(...d20(4, 6)), actionSeed: seedWhere(...d20(7)) });
  add('roll-lucky-after-favored-disadvantage', [mode('disadv'), hit(0), favored], [lucky]);
  add('roll-favored-none-left-not-offered', [trk('favored-0')], [hit(0)]);
  add('roll-attack-lucky-none-left-not-offered', [trk('lucky-0')], [hit(0)]);
  add('roll-death-save-advantage-mode', [mode('adv'), dmg(200)], [deathSave]);
  add('roll-death-save-advantage-mode-exhaustion-3-cancels', [mode('adv2'), exh(3), dmg(200)], [deathSave]);
  add('roll-death-save-disadvantage-mode', [mode('disadv'), dmg(200)], [deathSave]);
  add('roll-mind-sliver-in-silence-dock-keeps-last-roll', [hit(0), st('silence')], [hit(3)]);
  add('roll-riposte-clockwork-flat-10', [level(11), clockwork], [rx('bm')]);
  add('roll-longbow-damage-absorb-stays', [['click', '#togAbsorb']], [dmgRoll(4)]);
  add('roll-bb-damage-sneak-switched-off', [['click', '#togSneak']], [dmgRoll(0)]);
  add('roll-bb-damage-sneak-dice-typed-9', [settings(['fill', '#setSneak', '9'])], [dmgRoll(0)]);
  add('roll-bb-damage-sneak-already-used-this-turn', [econ('sneak')], [dmgRoll(0)]);
  add('roll-bb-damage-poisoned-no-sneak', [cond('poisoned')], [dmgRoll(0)]);
  add('roll-bb-damage-cancelled-crowded-ally', [cond('poisoned'), st('hidden'), tst('crowded-melee'), tst('ally-5ft')], [dmgRoll(0)]);
  add('roll-bb-damage-cancelled-crowded-no-ally', [cond('poisoned'), st('hidden'), tst('crowded-melee')], [dmgRoll(0)]);
  add('roll-gfb-damage-level-4-tier-1', [settings(setLevel(4))], [dmgRoll(1)]);
  add('roll-bb-attack-level-20-from-settings', [settings(setLevel(20))], [hit(0)]);
  add('roll-save-DEX-auto-fail-keeps-inspiration-no-bless', [cond('paralyzed'), conc('bless'), insp], [save('DEX')]);
  add('roll-save-poison-antitoxin-exhaustion-3-cancels', [['click', '#btnBagAnti'], exh(3)], [['click', '#btnSavePoison']]);
  add('roll-attack-guidance-not-used', [guidance], [hit(0)]);
  add('roll-skill-bless-not-used', [conc('bless')], [skill(16)]);
  add('roll-initiative-bless-not-used-level-17', [level(17), conc('bless')], [['click', '#btnRollInit']]);
  const tranceNames = { 'brewers-supplies': "Brewer's Supplies", 'pan-flute': 'Pan Flute', 'playing-card-set': 'Playing Card Set', 'masons-tools': "Mason's Tools", 'woodcarvers-tools': "Woodcarver's Tools", 'disguise-kit': 'Disguise Kit' };
  for (const [slug, name] of Object.entries(tranceNames)) add(`roll-trance-tool-typed-${slug}`, [['fill', '#inpTrance1', name]], [['click', '#btnRollTrance1']]);
  add('roll-trance-tool-blank-name', [['fill', '#inpTrance2', '']], [['click', '#btnRollTrance2']]);

  // More of the non-roll kind.
  add('potion-sixteenth-none-left', [times(15, ['click', '#btnQuickPot'])], [['click', '#btnQuickPot']]);
  add('long-rest-at-zero-with-death-save-pips', [dmg(200), ds('Failure-0'), ds('Failure-1'), ds('Success-2')], [longRest]);
  add('long-rest-exhaustion-6-to-5', [exh(6)], [longRest]);
  add('level-9-with-deception-rank-0', [times(2, ['click', '[data-sk-rank="4"]'])], [level(9)]);
  const scribe = (name) => [['click', '#btnScribeScroll'], ['fill', '#editForm input[name="sp"]', name], ['click', '#editForm button[type="submit"]']];
  add('scribe-shield-25-gp', [], [scribe('Shield')]);
  add('scribe-bless-uppercase-pays-platinum', [['fill', '#coinGP', '24']], [scribe('BLESS')]);
  add('scribe-absorb-short-name', [], [scribe('absorb')]);
  add('scribe-no-money', [['fill', '#coinGP', '24'], ['fill', '#coinPP', '2']], [scribe('Shield')]);
  add('scribe-shield-of-faith-counts-as-shield', [], [scribe('Shield of Faith')]);
  add('scribe-unknown-spell-feather-fall', [], [scribe('Feather Fall')]);
  add('scribe-wall-of-force', [], [scribe('Wall of Force')]);
  add('scribe-second-unknown-spell', [scribe('Feather Fall')], [scribe('Feather Fall')]);
  return t.filter((x) => x.action.length);
}

/** runSteps that also records, for every step, the state before it and the dice it took (verify suite). */
async function runStepsTraced(page, steps, baseState) {
  const trace = [];
  for (const s of steps) {
    const pre = await page.evaluate(() => {
      const st = JSON.parse(JSON.stringify(window.__CHADWICK_APP__.getState()));
      st._updatedAt = 0;
      window.__mark = window.__rand.length;
      return st;
    });
    await runStep(page, s);
    const r = await page.evaluate(() => window.__rand.slice(window.__mark));
    trace.push({ pre: diff(baseState, pre), r });
  }
  return trace;
}

// --- run ----------------------------------------------------------------------------------------
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
const pageErrors = [];
await context.addInitScript(() => {
  // Seeded, recorded Math.random (mulberry32). window.__seed(n) restarts it.
  let a = 1;
  window.__rand = [];
  window.__seed = (n) => {
    a = n >>> 0;
    window.__rand = [];
  };
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const v = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    window.__rand.push(v);
    return v;
  };
});
const page = await context.newPage();
page.on('pageerror', (e) => pageErrors.push(String(e)));

async function fresh(seed) {
  await page.goto(LEGACY_URL, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.evaluate((s) => {
    window.__seed(s);
    document.querySelector('[data-page="all"]').click();
  }, seed);
}

// Everything but the default case is stored as a diff against the default case, to keep the file small.
// tests/oracle/load.ts rebuilds the full objects.
function pack(snap, base) {
  if (!base) {
    return {
      state: snap.state,
      derived: snap.derived,
      rollMods: snap.rollMods,
      dom: snap.dom,
      dmState: snap.dmState,
      markdownHash: sha(snap.markdown),
      glossaryHash: sha(snap.glossary),
      markdown: snap.markdown,
      glossary: snap.glossary,
    };
  }
  const out = {
    stateDiff: diff(base.state, snap.state),
    derivedDiff: diff(base.derived, snap.derived),
    rollModsDiff: diff(base.rollMods, snap.rollMods),
    domDiff: diff(base.dom, snap.dom),
    dmState: snap.dmState,
    markdownHash: sha(snap.markdown),
    glossaryHash: sha(snap.glossary),
  };
  if (snap.withTexts) {
    out.markdown = snap.markdown;
    out.glossaryDiff = diff(base.glossary, snap.glossary);
  }
  return out;
}

const started = Date.now();
await fresh(1);
const baseSnap = await page.evaluate(snapshotInPage, true);

const cases = [];
const caseDefs = VERIFY ? buildVerifyCases() : buildCases();
for (let i = 0; i < caseDefs.length; i++) {
  const def = caseDefs[i];
  runStep.where = `case "${def.name}"`;
  await fresh(DICE_BASE + 1000 + i);
  await runSteps(page, def.steps);
  const snap = await page.evaluate(snapshotInPage, !!def.texts);
  cases.push({ name: def.name, steps: def.steps, ...pack(snap, def.name === 'default' ? null : baseSnap) });
}

const transitions = [];
const transDefs = VERIFY ? buildVerifyTransitions() : buildTransitions();
for (let i = 0; i < transDefs.length; i++) {
  const def = transDefs[i];
  runStep.where = `transition "${def.name}"`;
  await fresh(def.seed ?? DICE_BASE + 5000 + i);
  // Verify suite: also the state before each setup step and the dice each one took, so a replay can be checked step by step.
  const setupTrace = VERIFY ? await runStepsTraced(page, def.setup, baseSnap.state) : null;
  if (!VERIFY) await runSteps(page, def.setup);
  const before = await page.evaluate(snapshotInPage, false);
  await page.evaluate((actionSeed) => {
    if (actionSeed != null) window.__seed(actionSeed);
    window.__rand.length = 0;
    document.getElementById('statusToast')?.classList.add('hidden');
  }, def.actionSeed ?? null);
  const dockBefore = await page.evaluate(dockInPage);
  await runSteps(page, def.action);
  const randoms = await page.evaluate(() => window.__rand.slice());
  const dock = await page.evaluate(dockInPage);
  const after = await page.evaluate(snapshotInPage, false);
  transitions.push({
    name: def.name,
    setup: def.setup,
    action: def.action,
    randoms,
    ...(VERIFY ? { seed: def.seed ?? DICE_BASE + 5000 + i, actionSeed: def.actionSeed ?? null, setupTrace } : {}),
    dockBefore: { open: dockBefore.open, title: dockBefore.title, total: dockBefore.total },
    dock,
    before: { stateDiff: diff(baseSnap.state, before.state), derivedDiff: diff(baseSnap.derived, before.derived) },
    after: {
      stateDiff: diff(baseSnap.state, after.state),
      changed: diff(before.state, after.state),
      derivedDiff: diff(baseSnap.derived, after.derived),
      domDiff: diff(baseSnap.dom, after.dom),
      dmState: after.dmState,
    },
  });
}

await browser.close();
if (pageErrors.length) throw new Error(`the old sheet threw: ${pageErrors.slice(0, 3).join(' | ')}`);

const fixtures = {
  meta: {
    what: 'Outputs of the old sheet (legacy/index.html), recorded by scripts/oracle/generate.mjs',
    legacySha256: createHash('sha256').update(readFileSync(resolve(root, 'legacy/index.html'))).digest('hex'),
    cases: cases.length,
    transitions: transitions.length,
    rng:
      VERIFY || DICE_BASE
        ? `mulberry32; cases seed ${DICE_BASE}+1000+i, transitions seed ${DICE_BASE}+5000+i, or the transition's own seed (setup) and actionSeed (action); die = floor(value * sides) + 1`
        : 'mulberry32; cases seed 1000+i, transitions seed 5000+i; die = floor(value * sides) + 1',
    diff: '*Diff fields are lists of { p: path, v: value } or { p: path, del: true } against the same field of cases[0] (the default state); use tests/oracle/load.ts',
    ...(VERIFY || DICE_BASE ? { suite: OPT.suite, seed: OPT.seed } : {}),
  },
  cases,
  transitions,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(fixtures) + '\n', 'utf8');
console.log(`wrote ${OUT}: ${cases.length} cases, ${transitions.length} transitions, ${(JSON.stringify(fixtures).length / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(1)} s`);
