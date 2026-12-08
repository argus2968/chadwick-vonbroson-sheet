/**
 * Parity of derive() with what the old sheet rendered: for every recorded case, the texts the old
 * renderers wrote for values that derive now owns are compared with `case.dom`:
 * save rows, skill rows, thieves' tools, each attack's hit button, damage button, note and
 * average (the whole row text), speed, AC and its formula, the HUD, initiative, passives, HP,
 * load, coins, hit dice, level and attunement badges, spell DC and attack, the Cloak, Sneak
 * Attack and shield toggles, the mount's AC, every tracker's pips, the AC with Shield printed in
 * the reactions list, and the alert strip of active exhaustion, states and conditions
 * (Derived.active, in order).
 * A failure lists "<what>: expected <old> got <new>" under the name of the case.
 *
 * Not compared, because other stages own them or they echo an input box: btnDmg1/Half/Qtr
 * (the damage box), valQuickPot and the bag and scroll bars (inventory), class and XP labels,
 * the wording of the reactions and feats lists, tracker labels, and buttons whose text never
 * changes.
 */
import { describe, expect, it } from 'vitest';
import { derive, toLegacyDomView } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { loadFixtures } from '../oracleLoader';

const fixtures = loadFixtures();
const show = (v: unknown) => JSON.stringify(v);

/** The ids toLegacyDomView must answer; a missing one is a failure, so the list cannot shrink unnoticed. */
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

describe('derive: parity with what the old sheet rendered', () => {
  let compared = 0;

  it.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_name, oc) => {
    const character = migrateLegacyState(oc.state);
    const mine = toLegacyDomView(derive(character), character);
    const old = oc.dom;
    const mismatches: string[] = [];
    const check = (what: string, expected: unknown, actual: unknown) => {
      compared++;
      if (show(expected) !== show(actual)) mismatches.push(`${what}: expected ${show(expected)} got ${show(actual)}`);
    };

    for (const id of IDS) check(`#${id}`, old.ids[id], mine.ids[id]);
    for (const id of Object.keys(mine.ids)) if (!IDS.includes(id)) mismatches.push(`#${id}: computed but not in the test's list`);

    for (const key of Object.keys(old.saves)) check(`save row ${key}`, old.saves[key], mine.saves[key as keyof typeof mine.saves]);
    check('skill rows', old.skills.length, mine.skills.length);
    old.skills.forEach((row, i) => check(`skill row ${i + 1}`, row, mine.skills[i]));

    check('attack rows', old.attacks.map((a) => a.id), mine.attacks.map((a) => a.id));
    old.attacks.forEach((a, i) => {
      const m = mine.attacks[i];
      check(`attack ${a.id} hit`, a.hit, m?.hit);
      check(`attack ${a.id} damage`, a.dmg, m?.dmg);
      // The row text holds the name, both buttons, the note and "Avg n.n".
      check(`attack ${a.id} row (note and average)`, a.row, m?.row);
    });

    // Trackers: the old list is in the order of the old `trackers` object; each row ends in "[filled/total]" pips.
    const keys = Object.keys(oc.state.trackers);
    check('tracker rows', keys.length, old.trackers.length);
    check('tracker keys', keys.slice().sort(), Object.keys(mine.trackers).sort());
    keys.forEach((key, i) => {
      const pips = /\[\d+\/\d+\]$/.exec(old.trackers[i] ?? '')?.[0];
      check(`tracker ${key} pips`, pips, mine.trackers[key]?.pips);
      check(`tracker ${key} cur`, oc.state.trackers[key]!.cur, mine.trackers[key]?.cur);
      check(`tracker ${key} max`, oc.state.trackers[key]!.max, mine.trackers[key]?.max);
    });

    // Reactions list (legacy 3238-3246): the AC with the Shield spell. The same list also prints the
    // opportunity attack's Sneak Attack dice and average, but the old sheet redraws the list only on
    // some changes (not when a condition, a state or the Sneak Attack toggle changes), so those two
    // numbers are stale in 35 of the recorded pages and are not compared; the attack row itself is.
    const derived = derive(character);
    const shieldRow = old.reactions.find((r) => r.includes('Shield (+5 AC')) ?? '';
    check('reactions: AC with Shield', /Shield \(\+5 AC → (-?\d+)\)/.exec(shieldRow)?.[1], String(derived.ac.withShieldSpell));

    // Alert strip: exhaustion, self states, target states, conditions, each with its text (legacy 2991-3001).
    const text = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
    const alerts = derived.active
      .filter((a) => a.kind !== 'effect' && a.kind !== 'concentration')
      .map((a) => (a.kind === 'condition' ? `${text(a.label)}: ${text(a.text ?? '')}` : text(a.text ?? '')))
      .join('');
    check('#activeCondAlerts', old.ids.activeCondAlerts, alerts.replace(/\s+/g, ' ').trim());

    expect(mismatches, `case "${oc.name}"`).toEqual([]);
  });

  it('compared a full set of values in every case', () => {
    // 50 ids + 6 saves + 19 skill checks + at least 1 + 6 x 3 attack checks + at least 2 + 8 x 3 tracker checks.
    expect(compared).toBeGreaterThanOrEqual(161 * (50 + 6 + 19 + 19 + 26));
  });
});
