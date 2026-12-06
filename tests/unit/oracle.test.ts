import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { makeDefaultCharacter, parseCharacter } from '../../src/model';
import { dieFrom, loadFixtures, oracleCase, oracleTransition } from '../oracle/load';

const f = loadFixtures();
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('oracle fixtures (recorded from the old sheet)', () => {
  it('were recorded from the legacy/index.html that is in the repo', () => {
    const sha = createHash('sha256').update(readFileSync(resolve(root, 'legacy/index.html'))).digest('hex');
    expect(f.meta.legacySha256, 'legacy/index.html changed: run node scripts/oracle/generate.mjs').toBe(sha);
  });

  it('cover the matrix', () => {
    expect(f.cases.length).toBeGreaterThanOrEqual(160);
    expect(f.transitions.length).toBeGreaterThanOrEqual(130);
    const names = new Set(f.cases.map((c) => c.name));
    for (let lv = 8; lv <= 17; lv++) expect(names.has(`level-${lv}`)).toBe(true);
    expect(f.cases.filter((c) => c.name.startsWith('cond-'))).toHaveLength(15);
    expect(f.cases.filter((c) => c.name.startsWith('state-'))).toHaveLength(11);
    expect(f.cases.filter((c) => c.name.startsWith('target-'))).toHaveLength(6);
    expect(f.cases.filter((c) => c.name.startsWith('mix-'))).toHaveLength(60);
    expect(f.cases.filter((c) => c.markdown).length).toBeGreaterThanOrEqual(20);
  });

  it('hold the known default numbers', () => {
    const d = oracleCase('default');
    expect(d.derived).toMatchObject({ totalAc: 21, baseAc: 21, passPerc: 24, passIns: 16, passInv: 14, initBonus: 8, spellDc: 14, gearWt: 76, strCap: 120, totalGp: 1525, coinWt: 3.5, bagEstWt: 65.5, speedStr: "30' · Fly 30'" });
    expect(d.dom.ids.detWeight).toBe('190 lb (266 lb w/ gear)');
    expect(d.dom.ids.hdrAttuneBadge).toMatch(/3\/3/);
    expect(d.dom.saves).toMatchObject({ STR: '+1 Strength', DEX: '+6 Dexterity', CON: '+7 Constitution', WIS: '+7 Wisdom', CHA: '+8 Charisma' });
    expect(d.dom.attacks.map((a) => a.id)).toEqual(['atk-bb', 'atk-gfb', 'atk-oa', 'atk-ms', 'atk-bow', 'atk-dag']);
    expect(d.dom.attacks[0]).toMatchObject({ hit: '+8', dmg: '1d8+5 + 1d8 Th +3d6' });
    expect(d.dom.attacks[4]!.dmg).toBe('1d8+4 Piercing'); // ranged, alone: no Sneak Attack
    expect(d.rollMods.initiative).toMatchObject({ adv: true, advReasons: ['Sentinel Shld'] });
    expect(Object.keys(d.glossary!)).toHaveLength(80);
    expect(d.markdown).toContain('Shadow-Step Boots');
  });

  it('rebuild the non-default cases from their diffs', () => {
    expect(oracleCase('shield-doffed').derived).toMatchObject({ totalAc: 19, passPerc: 19, shieldHeld: false });
    expect(oracleCase('level-17').state.maxHp).toBe(208);
    expect(oracleCase('level-13').derived.passPerc).toBe(28);
    expect(oracleCase('conc-pass-without-trace').derived.stealthBonus).toBe(21);
    expect(oracleCase('cond-petrified').derived).toMatchObject({ isPetrified: true, fly: 0 });
    expect(oracleCase('level-15').glossary!['reliable-talent']!.raw).toContain('24 Deception');
  });

  it('record transitions with the dice the old sheet rolled', () => {
    const adv = oracleTransition('roll-bb-attack-adv-3d20');
    expect(adv.randoms).toHaveLength(3);
    const dice = adv.randoms.map((r) => dieFrom(r, 20));
    expect(adv.dock.total).toBe(String(Math.max(...dice) + 8));
    expect(adv.dock.tag).toBe('3d20↑ EA');

    const dmg = oracleTransition('damage-16');
    expect(dmg.after.state.hp).toBe(54);
    expect(dmg.after.state.combat.cloakOn).toBe(false);

    const ward = oracleTransition('damage-200-death-ward');
    expect(ward.after.state.hp).toBe(1);
    expect(ward.after.state.deathWard).toBe(false);

    const crit = oracleTransition('roll-oa-damage-crit');
    expect(crit.dock.detail).toContain('BB Move (no crit)');
    expect(crit.dock.detail).toMatch(/^2d8\[/);
  });

  it('the seed stays a valid character (guards the schema against the recorded data set)', () => {
    expect(parseCharacter(JSON.parse(JSON.stringify(makeDefaultCharacter()))).ok).toBe(true);
  });
});
