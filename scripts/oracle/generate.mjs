// Oracle fixtures: drives the OLD sheet (legacy/index.html) in headless Chromium and records
// what it computes, so the new engine can be tested against it without a browser.
//
//   node scripts/oracle/generate.mjs
//
// Writes tests/oracle/fixtures.json. Nothing is shown on screen. Dice are made repeatable by
// replacing Math.random with a seeded generator and recording every value it hands out.
// See tests/oracle/README.md for the file layout and what is and is not covered.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const LEGACY_URL = pathToFileURL(resolve(root, 'legacy/index.html')).href;
const OUT = resolve(root, 'tests/oracle/fixtures.json');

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
  if (String(ok).startsWith('missing')) throw new Error(`step failed (${ok}) in ${JSON.stringify(step)}`);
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
  const rnd = mulberry32(20261206);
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
const caseDefs = buildCases();
for (let i = 0; i < caseDefs.length; i++) {
  const def = caseDefs[i];
  await fresh(1000 + i);
  await runSteps(page, def.steps);
  const snap = await page.evaluate(snapshotInPage, !!def.texts);
  cases.push({ name: def.name, steps: def.steps, ...pack(snap, def.name === 'default' ? null : baseSnap) });
}

const transitions = [];
const transDefs = buildTransitions();
for (let i = 0; i < transDefs.length; i++) {
  const def = transDefs[i];
  await fresh(5000 + i);
  await runSteps(page, def.setup);
  const before = await page.evaluate(snapshotInPage, false);
  await page.evaluate(() => {
    window.__rand.length = 0;
    document.getElementById('statusToast')?.classList.add('hidden');
  });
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
    rng: 'mulberry32; cases seed 1000+i, transitions seed 5000+i; die = floor(value * sides) + 1',
    diff: '*Diff fields are lists of { p: path, v: value } or { p: path, del: true } against the same field of cases[0] (the default state); use tests/oracle/load.ts',
  },
  cases,
  transitions,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(fixtures) + '\n', 'utf8');
console.log(`wrote ${OUT}: ${cases.length} cases, ${transitions.length} transitions, ${(JSON.stringify(fixtures).length / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(1)} s`);
