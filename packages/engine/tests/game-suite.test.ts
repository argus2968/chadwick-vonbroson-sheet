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
  rollStartingGoldForClass,
  xpForLevel,
} from '../src/character/model/catalog/builder5e';
import {
  EXPANDED_SPELLS,
  ICONIC_PRESETS,
  forgeCharacter,
} from '../src/character/model/catalog/expanded5e';
import {
  maxLearnableSpellLevelFor,
  spellListClassesFor,
  warlockArcanumLevels,
} from '../src/character/model/catalog/classRoadmap5e';
import { parseCharacter } from '../src/character/model/schema';
import { derivedOf } from '../src/export/derived';
import {
  autoOptimizeDraft,
  buildRandomHeroDraft,
  characterToBuilderDraft,
  clearSavedDraft,
  computeFinalAbilities,
  computeOriginBonuses,
  computeSkillState,
  createInitialDraft,
  draftToForgeSpec,
  loadSavedDraft,
  pointBuySpent,
  presetToBuilderDraft,
  pruneDraftForClasses,
  saveDraft,
  validateBuilderDraft,
} from '../src/builder/builderTypes';
import { guidedLevelUp, inspectLevelUp } from '../src/character/engine/levelUp';
import { memoryStorage } from '../src/character/store/persistence';
import { createSheetStore } from '../src/character/store/store';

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
    draft.backgroundId = 'charlatan'; // 15 gp PHB starting gold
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

    const pruned = pruneDraftForClasses(draft);
    // P0 check: switching from initial Fighter to Warlock/Sorcerer MUST prune Fighter's default Defense style!
    expect(pruned.fightingStyleIds).toEqual([]);

    const forged = forgeCharacter(draftToForgeSpec(pruned));
    const parsed = parseCharacter(forged);
    expect(parsed.ok).toBe(true);
    expect(forged.level).toBe(5);
    expect(forged.identity.name).toBe('Seraphina Voss');
    expect(forged.identity.roleplay.ideals).toBe('Freedom above gilded chains.');
    expect(forged.campaign.ledger).toContain('Raven Queen');
    expect(forged.features.some((f) => f.id === 'boon-pact-blade')).toBe(true);
    expect(forged.features.some((f) => f.id === 'inv-agonizing-blast')).toBe(true);
    expect(forged.features.some((f) => f.id === 'style-defense')).toBe(false);
    expect(forged.items.some((i) => i.kind === 'coin' && i.qty === 15)).toBe(true);
    expect(resolvePackItemIds('Warlock', pruned.packChoices).length).toBeGreaterThan(2);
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

  it('derives exact Unarmored Defense, Natural Armor, Medium Armor Master & Barbarian d12 Hit Dice', () => {
    // 1. Tortle Wizard in explicit pack mode (unarmored!) -> Natural AC 17!
    const tortleDraft = createInitialDraft();
    tortleDraft.name = 'Oogway';
    tortleDraft.raceId = 'tortle';
    tortleDraft.classes = [{ className: 'Wizard', subclass: '', level: 1 }];
    tortleDraft.baseAbilities = { STR: 10, DEX: 10, CON: 14, INT: 15, WIS: 12, CHA: 8 };
    const tortleChar = forgeCharacter(draftToForgeSpec(pruneDraftForClasses(tortleDraft)));
    expect(derivedOf(tortleChar).ac.total.total).toBe(17);

    // 2. Barbarian Lv 1 (DEX 14 +2, CON 16 +3, unarmored) -> AC 15 & real d12 hit die!
    const barbDraft = createInitialDraft();
    barbDraft.name = 'Grog';
    barbDraft.classes = [{ className: 'Barbarian', subclass: '', level: 1 }];
    barbDraft.originPlus2 = 'STR';
    barbDraft.originPlus1A = 'CON';
    barbDraft.baseAbilities = { STR: 15, DEX: 14, CON: 15, INT: 8, WIS: 10, CHA: 8 };
    barbDraft.equipmentMode = 'packs';
    barbDraft.packChoices = defaultPackChoicesFor('Barbarian');
    const barbChar = forgeCharacter(draftToForgeSpec(pruneDraftForClasses(barbDraft)));
    expect(barbChar.vitals.hitDice.d12?.max).toBe(1);
    expect(derivedOf(barbChar).ac.total.total).toBe(15);
    expect(parseCharacter(barbChar).ok).toBe(true);

    // 3. Monk Lv 1 (DEX 16 +3, WIS 16 +3, unarmored) -> AC 16!
    const monkDraft = createInitialDraft();
    monkDraft.name = 'Shen';
    monkDraft.classes = [{ className: 'Monk', subclass: '', level: 1 }];
    monkDraft.originPlus2 = 'DEX';
    monkDraft.originPlus1A = 'WIS';
    monkDraft.baseAbilities = { STR: 8, DEX: 14, CON: 14, INT: 10, WIS: 15, CHA: 8 };
    monkDraft.equipmentMode = 'packs';
    monkDraft.packChoices = defaultPackChoicesFor('Monk');
    const monkChar = forgeCharacter(draftToForgeSpec(pruneDraftForClasses(monkDraft)));
    expect(derivedOf(monkChar).ac.total.total).toBe(16);

    // 4. Draconic Bloodline Sorcerer Lv 1 (DEX 16 +3, unarmored) -> AC 16 (13 + DEX)!
    const sorcChar = forgeCharacter({
      name: 'Ignis',
      raceId: 'human',
      classes: [{ className: 'Sorcerer', subclass: 'Draconic Bloodline', level: 1 }],
      abilities: { STR: 8, DEX: 16, CON: 14, INT: 10, WIS: 10, CHA: 16 },
    });
    expect(derivedOf(sorcChar).ac.total.total).toBe(16);

    // 5. Medium Armor Master raises Half Plate (15) DEX cap from +2 to +3 -> AC 18 with DEX 16!
    const mamChar = forgeCharacter({
      name: 'Valkyrie',
      raceId: 'human',
      classes: [{ className: 'Fighter', level: 4 }],
      abilities: { STR: 10, DEX: 16, CON: 14, INT: 10, WIS: 10, CHA: 10 },
      featIds: ['medium-armor-master'],
      startingGearIds: ['shop-half-plate'],
    });
    expect(derivedOf(mamChar).ac.total.total).toBe(18);
  });

  it('wires Archery (+2 hit), Dueling (+2 dmg), Agonizing Blast (+CHA dmg), Observant (+5 passives), Half-Feats & Freeform Feats', () => {
    // Variant Human Lv 1 Bonus Feat: Fey Touched (+1 CHA + Silvery Barbs) + Observant (+1 WIS) in bonusFeatPicks (NEVER truncated!)
    const draft = createInitialDraft();
    draft.name = 'Bramwell Holt';
    draft.raceId = 'variant-human';
    draft.classes = [{ className: 'Warlock', subclass: 'The Fiend', level: 2 }];
    draft.originPlus2 = 'CHA';
    draft.originPlus1A = 'CON';
    draft.baseAbilities = { STR: 8, DEX: 14, CON: 13, INT: 10, WIS: 13, CHA: 15 };
    draft.invocationIds = ['agonizing-blast', 'devils-sight'];
    draft.spellIds = ['eldritch-blast', 'hex'];
    draft.bonusFeatPicks = [
      { kind: 'feat', bonuses: {}, featId: 'fey-touched', halfFeatAbility: 'CHA', subChoiceId: 'silvery-barbs' },
      { kind: 'feat', bonuses: {}, featId: 'observant', halfFeatAbility: 'WIS' },
    ];
    const pruned = pruneDraftForClasses(draft);
    const finals = computeFinalAbilities(pruned);
    expect(finals.CHA).toBe(18); // 15 + 2 origin + 1 Fey Touched!
    expect(finals.WIS).toBe(14); // 13 + 1 Observant!
    const char = forgeCharacter(draftToForgeSpec(pruned));
    expect(char.features.some((f) => f.id === 'feat-fey-touched')).toBe(true);
    expect(char.features.some((f) => f.id === 'feat-observant')).toBe(true);
    expect(char.spells.some((s) => s.id === 'misty-step')).toBe(true);
    expect(char.spells.some((s) => s.id === 'silvery-barbs')).toBe(true);

    const d = derivedOf(char);
    // Observant adds +5 to Passive Perception (10 + 2 WIS + 5 = 17, plus PB if proficient)
    const percProf = char.proficiencies.skills.perception * d.proficiencyBonus;
    expect(d.passives.perception.total).toBe(10 + 2 + percProf + 5);
    // Agonizing Blast adds +4 CHA to Eldritch Blast damage!
    const eb = d.attacks.find((a) => a.name === 'Eldritch Blast');
    expect(eb?.damage.flat.total).toBe(4);

    // Archery (+2 ranged hit) vs baseline
    const archer = forgeCharacter({
      name: 'Robin',
      classes: [{ className: 'Fighter', level: 1 }],
      abilities: { STR: 10, DEX: 16, CON: 14, INT: 10, WIS: 12, CHA: 10 },
      fightingStyleIds: ['archery'],
      startingGearIds: ['shop-longbow'],
    });
    const bow = derivedOf(archer).attacks.find((a) => a.name === 'Longbow');
    expect(bow?.toHit?.total).toBe(3 + 2 + 2); // DEX +3, PB +2, Archery +2 = +7

    // Dueling (+2 melee 1H damage with shield in off-hand)
    const duelist = forgeCharacter({
      name: 'Inigo',
      classes: [{ className: 'Fighter', level: 1 }],
      abilities: { STR: 16, DEX: 12, CON: 14, INT: 10, WIS: 10, CHA: 10 },
      fightingStyleIds: ['dueling'],
      startingGearIds: ['shop-longsword', 'shop-shield'],
    });
    const sword = derivedOf(duelist).attacks.find((a) => a.name === 'Longsword');
    expect(sword?.damage.flat.total).toBe(3 + 2); // STR +3 + Dueling +2 = +5
  });

  it('honors Classic 2014 PHB racial ASIs when Tasha Custom Origin is OFF & PHB p.125 skill overlap swaps', () => {
    const elf = createInitialDraft();
    elf.useTashaOrigin = false;
    elf.raceId = 'high-elf';
    expect(computeOriginBonuses(elf)).toEqual({ STR: 0, DEX: 2, CON: 0, INT: 1, WIS: 0, CHA: 0 });

    const human = createInitialDraft();
    human.useTashaOrigin = false;
    human.raceId = 'human';
    expect(computeOriginBonuses(human)).toEqual({ STR: 1, DEX: 1, CON: 1, INT: 1, WIS: 1, CHA: 1 });

    const halfElf = createInitialDraft();
    halfElf.useTashaOrigin = false;
    halfElf.raceId = 'half-elf';
    halfElf.classicOriginPicks = ['DEX', 'CON'];
    expect(computeOriginBonuses(halfElf)).toEqual({ STR: 0, DEX: 1, CON: 1, INT: 0, WIS: 0, CHA: 2 });

    // Skill overlap swap (High Elf Perception + Sailor Perception -> 1 PHB p.125 Bonus Swap!)
    elf.backgroundId = 'sailor';
    const sk = computeSkillState(elf);
    expect(sk.overlapCount).toBe(1);
    expect(sk.bonusQuota).toBeGreaterThanOrEqual(1);

    // Background skills NEVER wiped by 0 in spec.skillRanks
    const soldier = forgeCharacter({
      name: 'Marcus',
      backgroundId: 'soldier',
      classes: [{ className: 'Fighter', level: 1 }],
      abilities: { STR: 16, DEX: 12, CON: 14, INT: 10, WIS: 10, CHA: 10 },
      skillRanks: { athletics: 0, intimidation: 0 },
    });
    expect(soldier.proficiencies.skills.athletics).toBe(1);
    expect(soldier.proficiencies.skills.intimidation).toBe(1);
  });

  it('enforces PHB p.164 multiclass proficiencies, per-class spell levels, EK/AT lists, Lv 6-9 spells & exact starting gold dice', () => {
    // Wizard 1 / Fighter 1 gets Medium Armor + Shields + Martial Weapons, NOT Heavy Armor
    const wizFig = forgeCharacter({
      name: 'Aldous',
      classes: [
        { className: 'Wizard', level: 1 },
        { className: 'Fighter', level: 1 },
      ],
      abilities: { STR: 13, DEX: 12, CON: 14, INT: 16, WIS: 10, CHA: 10 },
    });
    expect(wizFig.proficiencies.armor).toContain('Medium armor');
    expect(wizFig.proficiencies.armor).toContain('Shields');
    expect(wizFig.proficiencies.armor).not.toContain('Heavy armor');

    // Eldritch Knight & Arcane Trickster gain Wizard spell list up to Lv 1 at Lv 3
    expect(spellListClassesFor('Fighter', 'Eldritch Knight')).toEqual(['Wizard']);
    expect(maxLearnableSpellLevelFor('Fighter', 3, 'Eldritch Knight')).toBe(1);
    expect(spellListClassesFor('Rogue', 'Arcane Trickster')).toEqual(['Wizard']);
    expect(maxLearnableSpellLevelFor('Cleric', 1)).toBe(1);
    expect(maxLearnableSpellLevelFor('Wizard', 4)).toBe(2);

    // Warlock Lv 17 Mystic Arcanum 6th-9th + Lv 6-9 spells in EXPANDED_SPELLS
    expect(warlockArcanumLevels(17)).toEqual([6, 7, 8, 9]);
    expect(EXPANDED_SPELLS.some((s) => s.id === 'wish' && s.level === 9)).toBe(true);
    expect(EXPANDED_SPELLS.some((s) => s.id === 'forcecage' && s.level === 7)).toBe(true);

    // Exact Starting Gold dice formula (Monk 5d4 × 1, Fighter 5d4 × 10)
    const monkGold = rollStartingGoldForClass('Monk', () => 0.75); // each d4 rolls 4 -> 20 gp
    expect(monkGold.dice).toEqual([4, 4, 4, 4, 4]);
    expect(monkGold.total).toBe(20);
    const fighterGold = rollStartingGoldForClass('Fighter', () => 0.5); // each d4 rolls 3 -> 150 gp
    expect(fighterGold.total).toBe(150);
  });

  it('supports 15-Second Quick Auto-Build, Preset-to-Editor, and Hero Edit/Respec round-trip hydration', () => {
    const q = createInitialDraft();
    q.name = 'Dorian Storm';
    q.raceId = 'tiefling';
    q.classes = [{ className: 'Warlock', subclass: 'The Hexblade', level: 5 }];
    const optimized = autoOptimizeDraft(q);
    const missing = validateBuilderDraft(optimized).filter((i) => i.severity === 'missing');
    expect(missing).toHaveLength(0);

    // Preset loads cleanly into editable draft
    const margoDraft = presetToBuilderDraft(ICONIC_PRESETS[0]!);
    expect(margoDraft.name).toBe('Margo Kettlewell');
    expect(margoDraft.classes[0]?.subclass).toBe('Bladesinging');
    expect(margoDraft.asiPicks.some((p) => p.featId === 'war-caster')).toBe(true);

    // Edit / Respec reverse-hydration round-trips intact
    const forged = forgeCharacter(draftToForgeSpec(optimized));
    const rehydrated = characterToBuilderDraft(forged, 'slot-dorian');
    expect(rehydrated.editingHeroId).toBe('slot-dorian');
    expect(rehydrated.name).toBe('Dorian Storm');
    expect(rehydrated.classes[0]?.className).toBe('Warlock');
    expect(rehydrated.classes[0]?.subclass).toBe('The Hexblade');
    expect(computeFinalAbilities(rehydrated)).toEqual(forged.abilities);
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

  it('saves, loads, and clears drafts with injected storage and survives hostile localStorage getters', () => {
    const storage = memoryStorage();
    const draft = createInitialDraft();
    draft.name = 'Tamsin Mercer';
    draft.classes = [{ className: 'Wizard', subclass: 'Bladesinging', level: 3 }];

    saveDraft(draft, storage);
    const loaded = loadSavedDraft(storage);
    expect(loaded?.name).toBe('Tamsin Mercer');
    expect(loaded?.classes[0]?.className).toBe('Wizard');

    clearSavedDraft(storage);
    expect(loadSavedDraft(storage)).toBeNull();

    const hadOwn = Object.prototype.hasOwnProperty.call(globalThis, 'localStorage');
    const originalDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    try {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
          const err = new Error('The operation is insecure.');
          err.name = 'SecurityError';
          throw err;
        },
      });
      expect(() => saveDraft(draft)).not.toThrow();
      expect(() => loadSavedDraft()).not.toThrow();
      expect(loadSavedDraft()).toBeNull();
      expect(() => clearSavedDraft()).not.toThrow();
    } finally {
      if (hadOwn && originalDesc) {
        Object.defineProperty(globalThis, 'localStorage', originalDesc);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });
});
