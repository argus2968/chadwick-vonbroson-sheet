/**
 * Parity of derive() with the old sheet's computeDerived(): for every recorded case, every field
 * of LegacyDerivedView is compared with what the old sheet computed. A failure lists
 * "<field>: expected <old> got <new>" under the name of the case.
 *
 * Not compared: bagEstWt (docs/ARCHITECTURE.md, intended difference 1).
 */
import { describe, expect, it } from 'vitest';
import { derive, toLegacyDerivedView } from '../../src/character/engine';
import type { LegacyDerivedView } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { loadFixtures } from '../oracleLoader';

const fixtures = loadFixtures();

/** Every field of the view; `satisfies` makes the compiler complain if the view gains a field that is missing here. */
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

const show = (v: unknown) => JSON.stringify(v);

describe('derive: parity with the old computeDerived', () => {
  it('has all 161 recorded cases to check', () => {
    expect(fixtures.cases).toHaveLength(161);
  });

  it.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_name, oc) => {
    const character = migrateLegacyState(oc.state);
    const derived = derive(character);
    const view = toLegacyDerivedView(derived, character) as unknown as Record<string, unknown>;
    const old = oc.derived;
    const mismatches: string[] = [];
    for (const field of Object.keys(FIELDS)) {
      if (!(field in old)) mismatches.push(`${field}: the old sheet did not record it`);
      else if (show(view[field]) !== show(old[field])) mismatches.push(`${field}: expected ${show(old[field])} got ${show(view[field])}`);
    }

    // Old fields that are not in the view but that derive also answers.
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
      if (show(expected) !== show(actual)) mismatches.push(`${field}: expected ${show(expected)} got ${show(actual)}`);
    }

    expect(mismatches, `case "${oc.name}"`).toEqual([]);
  });
});
