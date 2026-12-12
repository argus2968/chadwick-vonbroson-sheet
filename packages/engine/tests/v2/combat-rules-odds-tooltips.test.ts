import { describe, expect, it } from 'vitest';
import {
  applyDamageToCombatant,
  applyDeathSaveRoll,
  applyHealingToCombatant,
  applyLongRestToCombatant,
  applyShortRestToCombatant,
  auditableToTipEntry,
  combatantFromCharacter,
  combatantFromStatblock,
  combatantHealthTier,
  createTavernAmbushCampaign,
  effectiveAc,
  effectiveMaxHp,
  effectiveSave,
  effectiveSpeed,
  estimateHitOdds,
  forgeCharacter,
  makeAuditableValue,
  makeCampaignTermSource,
  parseDiceFormula,
  parseRich,
  projectCampaignForViewer,
  resolveContestedCheck,
  rngFromValues,
  rollDiceFormula,
  setCombatantCover,
  setCombatantExhaustion,
  setCombatantTempHp,
  valueForFace,
} from '../../src';
import type { MonsterStatblock } from '../../src';

const GOLEM_STATBLOCK: MonsterStatblock = {
  id: 'iron-sentinel',
  name: 'Iron Sentinel',
  size: 'large',
  creatureType: 'construct',
  cr: 5,
  xp: 1800,
  ac: 18,
  acNote: 'natural armor',
  hp: 80,
  hitDice: '10d10+25',
  speed: { walk: 30 },
  abilities: { STR: 20, DEX: 8, CON: 18, INT: 3, WIS: 10, CHA: 1 },
  damageImmunities: [
    { type: 'poison' },
    { type: 'slashing', qualifier: 'nonmagical' },
  ],
  damageResistances: [
    { type: 'piercing', qualifier: 'non-silvered' },
    { type: 'fire' },
  ],
  damageVulnerabilities: [{ type: 'cold' }],
  conditionImmunities: ['grappled', 'prone', 'poisoned'],
  traits: [{ id: 'immutable-form', name: 'Immutable Form', text: 'Immune to any spell or effect that would alter its form.' }],
  actions: [
    { id: 'slam', name: 'Slam', kind: 'melee', toHit: 8, reachFt: 5, damage: [{ formula: '2d8+5', damageType: 'bludgeoning' }] },
  ],
};

describe('AuditableValue, General Dice Parser & Closed-Form estimateHitOdds', () => {
  it('parses flat constants, bare d20, multi-term formulas, Unicode minus, and rolls crits/crunchy crits accurately', () => {
    expect(parseDiceFormula('1')).toEqual({ dice: [], flat: 1, normalized: '1' });
    expect(parseDiceFormula('5')).toEqual({ dice: [], flat: 5, normalized: '5' });
    expect(parseDiceFormula('d20')).toEqual({ dice: [{ sign: 1, count: 1, sides: 20 }], flat: 0, normalized: '1d20' });
    expect(parseDiceFormula('2d6 + 1d4 − 2')).toEqual({
      dice: [
        { sign: 1, count: 2, sides: 6 },
        { sign: 1, count: 1, sides: 4 },
      ],
      flat: -2,
      normalized: '2d6 + 1d4 - 2',
    });

    const flatRoll = rollDiceFormula('5', rngFromValues([]));
    expect(flatRoll.total).toBe(5);
    expect(flatRoll.rolls).toEqual([]);

    // Standard crit doubles dice count (2d8+3 -> rolls 4 dice + 3)
    const stdCrit = rollDiceFormula(
      '2d8+3',
      rngFromValues([valueForFace(3, 8), valueForFace(4, 8), valueForFace(5, 8), valueForFace(6, 8)]),
      { doubleDice: true },
    );
    expect(stdCrit.rolls).toEqual([3, 4, 5, 6]);
    expect(stdCrit.total).toBe(21);

    // Crunchy crit: full max base dice (16) + rolled 2d8 (3+4=7) + flat (3) = 26
    const crunchy = rollDiceFormula(
      '2d8+3',
      rngFromValues([valueForFace(3, 8), valueForFace(4, 8)]),
      { doubleDice: true, crunchyCrit: true },
    );
    expect(crunchy.total).toBe(26);
  });

  it('computes exact closed-form 5e hit and crit odds across normal/adv/disadv/elven-accuracy, cover, critOn, autoCritOnHit, and Bless/Bane', () => {
    // +5 vs AC 15 -> needs 10+ -> 11/20 = 0.55 normal, 1 - 0.45^2 = 0.7975 adv, 0.55^2 = 0.3025 disadv, 1 - 0.45^3 = 0.908875 elven
    const normal = estimateHitOdds({ toHitBonus: 5, targetAc: 15, mode: 'normal' });
    expect(normal.neededRoll).toBe(10);
    expect(normal.hitChance).toBe(0.55);
    expect(normal.critChance).toBe(0.05);
    expect(normal.hitPercent).toBe(55);

    const adv = estimateHitOdds({ toHitBonus: 5, targetAc: 15, mode: 'advantage' });
    expect(adv.hitChance).toBe(0.7975);
    expect(adv.critChance).toBe(0.0975);

    const disadv = estimateHitOdds({ toHitBonus: 5, targetAc: 15, mode: 'disadvantage' });
    expect(disadv.hitChance).toBe(0.3025);
    expect(disadv.critChance).toBe(0.0025);

    const elven = estimateHitOdds({ toHitBonus: 5, targetAc: 15, mode: 'elven-accuracy' });
    expect(elven.hitChance).toBe(0.908875);
    expect(elven.critChance).toBe(0.142625);

    // Nat 20 always hits (even vs AC 40), Nat 1 always misses (even +20 vs AC 5)
    expect(estimateHitOdds({ toHitBonus: 0, targetAc: 40 }).hitChance).toBe(0.05);
    expect(estimateHitOdds({ toHitBonus: 20, targetAc: 5 }).hitChance).toBe(0.95);

    // Champion expanded crit (19-20) auto-hits even vs AC 40
    const champ = estimateHitOdds({ toHitBonus: 0, targetAc: 40, critOn: 19 });
    expect(champ.hitChance).toBe(0.1);
    expect(champ.critChance).toBe(0.1);

    // Cover bonuses & Total Cover -> 0%/0%
    expect(estimateHitOdds({ toHitBonus: 5, targetAc: 15, cover: 'half' }).effectiveAc).toBe(17);
    expect(estimateHitOdds({ toHitBonus: 5, targetAc: 15, cover: 'three-quarters' }).effectiveAc).toBe(20);
    const totalCover = estimateHitOdds({ toHitBonus: 15, targetAc: 10, cover: 'total' });
    expect(totalCover.blockedByTotalCover).toBe(true);
    expect(totalCover.hitChance).toBe(0);
    expect(totalCover.critChance).toBe(0);

    // Paralyzed autoCritOnHit
    const para = estimateHitOdds({ toHitBonus: 5, targetAc: 15, mode: 'advantage', autoCritOnHit: true });
    expect(para.critChance).toBe(para.hitChance);

    // Exact Bless (+1d4) convolution vs brute-force 20 * 4 = 80 outcomes (+5 vs AC 15: d4 in 1..4 -> needed 9,8,7,6 -> hits 12,13,14,15 / 20 -> avg 13.5/20 = 0.675)
    const blessed = estimateHitOdds({
      toHitBonus: 5,
      targetAc: 15,
      extraDice: [{ count: 1, sides: 4, sign: 1 }],
    });
    expect(blessed.hitChance).toBe(0.675);
    expect(blessed.critChance).toBe(0.05); // Crit remains purely natural d20!

    // Exact Bane (-1d4): needed 11,12,13,14 -> hits 10,9,8,7 / 20 -> avg 8.5/20 = 0.425
    const baned = estimateHitOdds({
      toHitBonus: 5,
      targetAc: 15,
      extraDice: [{ count: 1, sides: 4, sign: -1 }],
    });
    expect(baned.hitChance).toBe(0.425);
  });

  it('never double-counts cover between Character derive() and Combatant effectiveAc/effectiveSave', () => {
    const hero = forgeCharacter({
      name: 'Cover Tester',
      raceId: 'human',
      backgroundId: 'soldier',
      classes: [{ className: 'Fighter', level: 5 }],
      abilities: { STR: 16, DEX: 14, CON: 14, INT: 10, WIS: 10, CHA: 10 },
      startingGearIds: ['shop-splint-armor', 'shop-shield'],
    });
    // Base AC = 17 (splint) + 2 (shield) = 19. Set half cover (+2) on Character.
    hero.combat.cover = 2;

    const c = combatantFromCharacter(hero, { id: 'hero-cover' });
    expect(c.cover).toBe('half');
    // Uncovered base stored on Combatant must be 19 (NOT 21!)
    expect(c.ac.total).toBe(19);
    // Effective AC with half cover must be 21 (NOT 23!)
    expect(effectiveAc(c).total).toBe(21);
    // Effective DEX save with half cover must be +2 (DEX) + 2 (cover) = +4 (NOT +6!)
    expect(c.saves.DEX.total).toBe(2);
    expect(effectiveSave(c, 'DEX').total).toBe(4);

    // Changing cover to three-quarters (+5) produces 24 AC and +7 DEX save
    const c3q = setCombatantCover(c, 'three-quarters');
    expect(effectiveAc(c3q).total).toBe(24);
    expect(effectiveSave(c3q, 'DEX').total).toBe(7);

    // Auditable -> TipEntry conversion
    const tip = auditableToTipEntry(makeAuditableValue([{ label: 'Base', value: 19 }], { formula: '17+2' }), {
      title: 'AC',
      tag: 'Defense',
      style: 'score',
    });
    expect(tip.total).toBe('19');
    expect(tip.plainFirst).toBe(true);
  });

  it('enforces exact 5e damage qualifiers, resistance+vulnerability+Uncanny Dodge stacking, tempHP, Death Ward, massive death, death saves, exhaustion & rests', () => {
    const golem = combatantFromStatblock(GOLEM_STATBLOCK, { id: 'golem-1' });

    // Nonmagical slashing -> immune!
    const nonmag = applyDamageToCombatant(golem, { amount: 20, damageType: 'slashing', isMagical: false });
    expect(nonmag.immune).toBe(true);
    expect(nonmag.finalDamage).toBe(0);
    expect(nonmag.combatant.hp).toBe(80);

    // Magical slashing -> bypasses nonmagical immunity!
    const mag = applyDamageToCombatant(golem, { amount: 20, damageType: 'slashing', isMagical: true });
    expect(mag.immune).toBe(false);
    expect(mag.finalDamage).toBe(20);
    expect(mag.combatant.hp).toBe(60);

    // Non-silvered piercing -> resisted; silvered piercing -> full!
    expect(applyDamageToCombatant(golem, { amount: 15, damageType: 'piercing' }).finalDamage).toBe(7);
    expect(applyDamageToCombatant(golem, { amount: 15, damageType: 'piercing', isSilvered: true }).finalDamage).toBe(15);

    // Fire resistance + Uncanny Dodge halves twice (40 -> 20 -> 10)
    const quarter = applyDamageToCombatant(golem, { amount: 40, damageType: 'fire', uncannyDodgeHalve: true });
    expect(quarter.finalDamage).toBe(10);

    // Cold vulnerability doubles (10 -> 20)
    expect(applyDamageToCombatant(golem, { amount: 10, damageType: 'cold' }).finalDamage).toBe(20);

    // PC Temp HP non-stacking, Cloak suppression, Concentration auto-DC, 0 HP drops concentration (2014 RAW)
    const demo = createTavernAmbushCampaign();
    let margo = demo.encounter!.combatants['hero-margo']!;
    margo = { ...margo, hasCloakOfDisplacement: true, displaced: true };
    margo = setCombatantTempHp(margo, 10);
    margo = setCombatantTempHp(margo, 6); // Non-stacking -> stays 10
    expect(margo.tempHp).toBe(10);

    // Hit for 26 -> 10 temp absorbed, 16 HP lost, Cloak snaps OFF, Conc DC = max(10, floor(26/2)) = 13!
    const hitMargo = applyDamageToCombatant(margo, { amount: 26, damageType: 'fire' });
    expect(hitMargo.tempAbsorbed).toBe(10);
    expect(hitMargo.hpLost).toBe(16);
    expect(hitMargo.cloakSnapped).toBe(true);
    expect(hitMargo.combatant.displaced).toBe(false);
    expect(hitMargo.concentrationSaveDc).toBe(13);

    // Dropping to 0 HP breaks concentration under strict 2014 RAW (default false), keeps under explicit override
    const dropRaw = applyDamageToCombatant(margo, { amount: margo.hp + margo.tempHp, damageType: 'fire' });
    expect(dropRaw.droppedToZero).toBe(true);
    expect(dropRaw.concentrationDropped).toBe(true);
    expect(dropRaw.combatant.concentration).toBeNull();

    const dropLegacy = applyDamageToCombatant(
      margo,
      { amount: margo.hp + margo.tempHp, damageType: 'fire' },
      { zeroHpKeepsConcentration: true },
    );
    expect(dropLegacy.concentrationDropped).toBe(false);
    expect(dropLegacy.combatant.concentration).not.toBeNull();

    // Death Ward saves at 1 HP
    const warded = applyDamageToCombatant({ ...margo, deathWardActive: true }, { amount: 999, damageType: 'necrotic' });
    expect(warded.deathWardTriggered).toBe(true);
    expect(warded.combatant.hp).toBe(1);
    expect(warded.instantDeath).toBe(false);

    // Massive Damage Instant Death (leftover >= effectiveMaxHp)
    const massive = applyDamageToCombatant(margo, { amount: margo.hp + margo.tempHp + effectiveMaxHp(margo), damageType: 'force' });
    expect(massive.instantDeath).toBe(true);
    expect(massive.combatant.deathSaves.dead).toBe(true);
    // Healing dead combatant refused without override
    expect(applyHealingToCombatant(massive.combatant, 10).healed).toBe(0);

    // Death Saves: damage at 0 HP -> 1 fail (melee crit -> 2 fails); Nat 20 -> 1 HP & clears pips & unconscious
    const downed = dropRaw.combatant;
    const hitAtZero = applyDamageToCombatant(downed, { amount: 5, damageType: 'slashing', isMeleeWithin5ft: true });
    expect(hitAtZero.deathSaveFailuresAdded).toBe(2); // unconscious + melee within 5ft = auto-crit!
    const nat20Save = applyDeathSaveRoll(hitAtZero.combatant, rngFromValues([valueForFace(20, 20)]));
    expect(nat20Save.verdict).toBe('nat20-revived');
    expect(nat20Save.combatant.hp).toBe(1);
    expect(nat20Save.combatant.deathSaves.failures).toBe(0);
    expect(nat20Save.combatant.conditions).not.toContain('unconscious');

    // Health tier distinguishes Bloodied (50%) vs Critical (25%)
    expect(combatantHealthTier(50, 100)).toBe('bloodied');
    expect(combatantHealthTier(25, 100)).toBe('critical');
    expect(combatantHealthTier(0, 100)).toBe('down');

    // Exhaustion Lv4 halves maxHP, Lv5 sets speed 0, Lv6 kills
    const exh4 = setCombatantExhaustion(margo, 4);
    expect(effectiveMaxHp(exh4)).toBe(Math.floor(margo.maxHp / 2));
    expect(exh4.hp).toBeLessThanOrEqual(effectiveMaxHp(exh4));
    expect(effectiveSpeed(setCombatantExhaustion(margo, 5)).walk).toBe(0);
    expect(setCombatantExhaustion(margo, 6).deathSaves.dead).toBe(true);

    // Short & Long rest
    const restedShort = applyShortRestToCombatant(hitMargo.combatant, { hitDieHeal: 8 });
    expect(restedShort.hp).toBe(hitMargo.combatant.hp + 8);
    const restedLong = applyLongRestToCombatant(exh4);
    expect(restedLong.exhaustion).toBe(3);
    expect(restedLong.hp).toBe(margo.maxHp);
    expect(restedLong.tempHp).toBe(0);
  });

  it('resolves contested Grapple & Shove with size limit, strict-exceed tie rule, and condition immunity warnings', () => {
    const demo = createTavernAmbushCampaign();
    const garrick = demo.encounter!.combatants['hero-garrick']!; // Medium, STR Athletics +7
    const cutthroat = demo.encounter!.combatants['foe-cutthroat-1']!; // Medium, STR Athletics +2

    // Tie rule: Garrick rolls 5 (+7 = 12), Cutthroat rolls 10 (+2 = 12) -> TIE FAILS (must strictly exceed!)
    const tie = resolveContestedCheck(
      garrick,
      cutthroat,
      'grapple',
      rngFromValues([valueForFace(5, 20), valueForFace(10, 20)]),
    );
    expect(tie.ok).toBe(true);
    expect(tie.attackerTotal).toBe(12);
    expect(tie.defenderTotal).toBe(12);
    expect(tie.succeeded).toBe(false);
    expect(tie.defender.conditions).not.toContain('grappled');

    // Strict exceed: Garrick rolls 6 (+7 = 13) vs Cutthroat 10 (+2 = 12) -> SUCCEEDS!
    const win = resolveContestedCheck(
      garrick,
      cutthroat,
      'grapple',
      rngFromValues([valueForFace(6, 20), valueForFace(10, 20)]),
    );
    expect(win.succeeded).toBe(true);
    expect(win.defender.conditions).toContain('grappled');
    expect(win.defender.grappledBy).toBe(garrick.id);

    // Size limit: Medium vs Huge fails without override, warns with override
    const hugeFoe = { ...combatantFromStatblock(GOLEM_STATBLOCK, { id: 'huge-1' }), size: 'huge' as const };
    const blocked = resolveContestedCheck(garrick, hugeFoe, 'shove', rngFromValues([0.9, 0.1]));
    expect(blocked.ok).toBe(false);
    const overridden = resolveContestedCheck(garrick, hugeFoe, 'shove', rngFromValues([0.9, 0.1]), {
      allowOverride: true,
    });
    expect(overridden.ok).toBe(true);
    expect(overridden.warnings.some((w) => w.code === 'grapple-size-limit')).toBe(true);
  });

  it('makeCampaignTermSource resolves DM Console and Player Arena tooltips in both colon & hyphen forms without leaking hidden AC', () => {
    const demo = createTavernAmbushCampaign();
    const dmSource = makeCampaignTermSource(() => demo);
    const playerView = projectCampaignForViewer(demo, { role: 'player', heroId: 'hero-margo' });
    const playerSource = makeCampaignTermSource(() => playerView);

    // DM sees Captain Brass's exact AC (15) via BOTH colon and hyphen keys
    const dmVaneAcColon = dmSource('combatant:foe-captain-brass:ac');
    const dmVaneAcHyphen = dmSource('combatant-foe-captain-brass-ac');
    expect(dmVaneAcColon?.total).toBe('15');
    expect(dmVaneAcHyphen?.total).toBe('15');

    // Player NEVER sees Captain Brass's hidden AC (acVisible: false)
    const playerVaneAc = playerSource('combatant:foe-captain-brass:ac');
    expect(playerVaneAc?.total).toBeUndefined();
    expect(playerVaneAc?.parts).toBeUndefined();
    expect(playerVaneAc?.body).toContain('not been revealed');

    // Player DOES see Red-Sash Cutthroat's revealed AC (12)
    expect(playerSource('combatant:foe-cutthroat-1:ac')?.total).toBe('12');

    // Reaction cards & nested hyphenated {{cond-incapacitated|Incapacitated}} parse cleanly via parseRich!
    const csTip = dmSource('reaction:counterspell');
    expect(csTip?.title).toBe('Counterspell');
    const parsedNote = parseRich(csTip?.note);
    expect(parsedNote.some((n) => n.type === 'term' && n.key === 'cond-incapacitated')).toBe(true);
    expect(dmSource('cond-incapacitated')?.title).toContain('Incapacitated');

    // DM CampaignView resolves monster traits, Multiattack, and Recharge actions cleanly!
    const gmView = projectCampaignForViewer(demo, { role: 'gm' });
    const gmViewSource = makeCampaignTermSource(() => gmView);
    expect(gmViewSource('combatant:foe-captain-brass:trait:sea-legs')?.title).toBe('Sea Legs');
    expect(gmViewSource('combatant:foe-captain-brass:action:flash-flask')?.lines?.some((l) => l.includes('Recharge 5–6'))).toBe(true);
    expect(gmViewSource('combatant:foe-captain-brass:action:multiattack')?.title).toBe('Multiattack');

    // Character-independent fallback (empty campaign) still resolves SRD cards & conditions for DM Console!
    const emptySource = makeCampaignTermSource(() => null);
    expect(emptySource('cover-rules')?.title).toBe('Cover');
    expect(emptySource('condition:prone')?.title).toContain('Prone');
    expect(emptySource('reaction-silvery-barbs')?.title).toBe('Silvery Barbs');
  });
});
