import { describe, expect, it } from 'vitest';
import {
  SHOP_CATALOG,
  XP_THRESHOLDS,
  buildItemFromShop,
  checkMulticlassPrereqs,
  classRuleFor,
  countAsiMilestones,
  defaultPackChoicesFor,
  nextLevelXp,
  parseXpFromLabel,
  resolvePackItemIds,
  roll4d6Pool,
  xpForLevel,
} from '../../src/model/catalog/builder5e';
import { forgeCharacter } from '../../src/model/catalog/expanded5e';
import { parseCharacter } from '../../src/model/schema';
import {
  buildRandomHeroDraft,
  computeFinalAbilities,
  createInitialDraft,
  draftToForgeSpec,
  pointBuySpent,
} from '../../src/ui/builder/builderTypes';
import { guidedLevelUp, inspectLevelUp } from '../../src/engine/levelUp';
import { createSheetStore } from '../../src/store/store';

describe('Full Game Suite: 5e Builder, Shop, XP & Universal Level-Up Engine', () => {
  it('computes authentic 5e XP thresholds and parses experience labels', () => {
    expect(XP_THRESHOLDS).toHaveLength(20);
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(5)).toBe(6500);
    expect(xpForLevel(20)).toBe(355000);
    expect(nextLevelXp(7)).toBe(34000);
    expect(nextLevelXp(20)).toBeNull();
    expect(parseXpFromLabel('23,500 XP · Lv 7', 7)).toBe(23500);
    expect(parseXpFromLabel('Milestone · Lv 5', 5)).toBe(6500);
  });

  it('enforces PHB p.165 multiclass prerequisites and counts Fighter/Rogue bonus ASIs', () => {
    const ok = checkMulticlassPrereqs(
      [
        { className: 'Fighter', level: 5 },
        { className: 'Rogue', level: 3 },
      ],
      { STR: 10, DEX: 16, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    );
    expect(ok.ok).toBe(true);

    const bad = checkMulticlassPrereqs(
      [
        { className: 'Paladin', level: 2 },
        { className: 'Wizard', level: 1 },
      ],
      { STR: 16, DEX: 10, CON: 14, INT: 9, WIS: 10, CHA: 16 },
    );
    expect(bad.ok).toBe(false);
    expect(bad.unmet[0]).toMatch(/Wizard requires INT 13\+/);

    expect(countAsiMilestones([{ className: 'Fighter', level: 8 }])).toBe(3); // Lv 4, 6, 8
    expect(countAsiMilestones([{ className: 'Rogue', level: 10 }])).toBe(3); // Lv 4, 8, 10
    expect(countAsiMilestones([{ className: 'Wizard', level: 8 }])).toBe(2); // Lv 4, 8
  });

  it('rolls 4d6 drop lowest with exact die breakdown and builds real shop items + attacks', () => {
    let idx = 0;
    const seq = [0.0, 0.99, 0.5, 0.99]; // rolls 1, 6, 4, 6 -> drops 1, sum = 16
    const pool = roll4d6Pool('test', () => seq[idx++]!);
    expect(pool.dice).toEqual([1, 6, 4, 6]);
    expect(pool.droppedIndex).toBe(0);
    expect(pool.total).toBe(16);

    const flameTongue = SHOP_CATALOG.find((x) => x.id === 'shop-flame-tongue')!;
    const { item, attack } = buildItemFromShop(flameTongue, { hasRogue: false });
    expect(item.attunement?.required).toBe(true);
    expect(attack).not.toBeNull();
    expect(attack?.weapon).toBe(item.id);
  });

  it('forges a 100% Zod-valid Character from a Guided Builder draft with packs, class choices, bio & gold', () => {
    const draft = createInitialDraft();
    draft.name = 'Seraphina Voss';
    draft.raceId = 'shadar-kai';
    draft.classes = [
      { className: 'Warlock', subclass: 'The Hexblade', level: 3 },
      { className: 'Sorcerer', subclass: 'Divine Soul', level: 2 },
    ];
    draft.originPlus2 = 'CHA';
    draft.originPlus1A = 'CON';
    draft.abilityMethod = 'pointbuy';
    draft.baseAbilities = { STR: 8, DEX: 14, CON: 14, INT: 10, WIS: 10, CHA: 15 };
    expect(pointBuySpent(draft.baseAbilities)).toBe(27);

    draft.pactBoonId = 'pact-blade';
    draft.invocationIds = ['agonizing-blast', 'eldritch-mind'];
    draft.equipmentMode = 'packs';
    draft.packChoices = defaultPackChoicesFor('Warlock');
    draft.roleplay = {
      personality: 'Calm in storm and steel.',
      ideals: 'Freedom above gilded chains.',
      bonds: 'My blade remembers my mentor.',
      flaws: 'Never backs down from a duel.',
    };
    draft.backstory = 'Born under a shattered moon in Waterdeep.';
    draft.faith = 'The Raven Queen';

    const finals = computeFinalAbilities(draft);
    expect(finals.CHA).toBe(17);
    expect(finals.CON).toBe(15);

    const forged = forgeCharacter(draftToForgeSpec(draft));
    const parsed = parseCharacter(forged);
    expect(parsed.ok).toBe(true);
    expect(forged.level).toBe(5);
    expect(forged.identity.name).toBe('Seraphina Voss');
    expect(forged.identity.roleplay.ideals).toBe('Freedom above gilded chains.');
    expect(forged.campaign.ledger).toContain('Raven Queen');
    expect(forged.features.some((f) => f.id === 'boon-pact-blade')).toBe(true);
    expect(forged.features.some((f) => f.id === 'inv-agonizing-blast')).toBe(true);
    expect(forged.items.some((i) => i.kind === 'coin' && i.qty === 15)).toBe(true);
    expect(resolvePackItemIds('Warlock', draft.packChoices).length).toBeGreaterThan(2);
    expect(classRuleFor('Warlock')?.subclassLevel).toBe(1);
  });

  it('produces valid random heroes via buildRandomHeroDraft', () => {
    const rnd = buildRandomHeroDraft(5);
    const char = forgeCharacter(draftToForgeSpec(rnd));
    expect(parseCharacter(char).ok).toBe(true);
    expect(char.level).toBe(5);
    expect(char.identity.name.length).toBeGreaterThan(2);
    expect(char.identity.roleplay.personality.length).toBeGreaterThan(5);
  });

  it('universally levels up ANY character (including Chadwick) with HP, Subclass, ASI/Feat, Spells, and 100% Undo', () => {
    const store = createSheetStore({ storage: { getItem: () => null, setItem: () => {} }, persistent: false });
    const chad = store.getState().character;
    // Start with a fresh Lv 3 Fighter
    const lv3Draft = createInitialDraft();
    lv3Draft.name = 'Garrick Stonehelm';
    lv3Draft.classes = [{ className: 'Fighter', subclass: 'Battle Master', level: 3 }];
    lv3Draft.baseAbilities = { STR: 15, DEX: 12, CON: 14, INT: 10, WIS: 12, CHA: 8 };
    const lv3Hero = forgeCharacter(draftToForgeSpec(lv3Draft));
    store.getState().replace(lv3Hero, 'Test hero loaded');

    const beforeHp = store.getState().character.vitals.maxHp;
    const beforeStr = store.getState().character.abilities.STR;

    // Inspect Level 3 -> 4 Fighter (ASI level!)
    const inspect = inspectLevelUp(store.getState().character, {
      className: 'Fighter',
      hpMode: 'average',
      asiChoice: { kind: 'asi', bonuses: { STR: 2 } },
    });
    expect(inspect.toLevel).toBe(4);
    expect(inspect.hasAsi).toBe(true);
    expect(inspect.hpGainAverage).toBe(6 + Math.floor((store.getState().character.abilities.CON - 10) / 2));

    const res = store.getState().dispatch(
      guidedLevelUp({
        className: 'Fighter',
        hpMode: 'average',
        asiChoice: { kind: 'asi', bonuses: { STR: 2 } },
      }),
    );
    expect(res.ok).toBe(true);
    expect(store.getState().character.level).toBe(4);
    expect(store.getState().character.abilities.STR).toBe(Math.min(20, beforeStr + 2));
    expect(store.getState().character.vitals.maxHp).toBe(beforeHp + inspect.hpGainAverage);
    expect(parseCharacter(store.getState().character).ok).toBe(true);

    // Multiclass into Warlock Lv 1 -> unlocks Patron + Pact Magic slot + Spell!
    const resMc = store.getState().dispatch(
      guidedLevelUp({
        className: 'Warlock',
        subclass: 'The Hexblade',
        hpMode: 'rolled',
        hpRoll: 8,
        newSpellIds: ['eldritch-blast', 'hex'],
      }),
    );
    expect(resMc.ok).toBe(true);
    expect(store.getState().character.level).toBe(5);
    expect(store.getState().character.classes).toHaveLength(2);
    expect(store.getState().character.resources.some((r) => r.id === 'pact-slots')).toBe(true);
    expect(store.getState().character.spells.some((s) => s.id === 'eldritch-blast')).toBe(true);

    // Undo cleanly reverts Level 5 -> Level 4!
    store.getState().undo();
    expect(store.getState().character.level).toBe(4);
    expect(store.getState().character.classes).toHaveLength(1);

    // Also verify Chadwick (default Lv 7 multiclass) levels smoothly to Lv 8 without duplicating legacy spell slot pools!
    const chadStore = createSheetStore({ storage: { getItem: () => null, setItem: () => {} }, persistent: false });
    const chadInspect = inspectLevelUp(chad, { className: 'Rogue', hpMode: 'max' });
    expect(chadInspect.fromLevel).toBe(7);
    expect(chadInspect.toLevel).toBe(8);
    expect(chadInspect.grantsExpertise).toBe(true); // Rogue 6 Expertise!
    const chadRes = chadStore.getState().dispatch(guidedLevelUp({ className: 'Rogue', hpMode: 'max' }));
    expect(chadRes.ok).toBe(true);
    const slot1Pools = chadStore
      .getState()
      .character.resources.filter((r) => r.slotLevel === 1 || /-slots-1$/i.test(r.id));
    expect(slot1Pools).toHaveLength(1);
  });
});
