import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_CATALOG,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  ICONIC_PRESETS,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  forgeCharacter,
} from '../src/character/model/catalog/expanded5e';
import { parseCharacter } from '../src/character/model/schema';
import { derivedOf } from '../src/export/derived';
import { exportJson } from '../src/character/store/persistence';
import { parseCharacterText } from '../src/importers/importers';

describe('Multi-Book 2014–2023 Catalog & Multiclass Character Forge', () => {
  it('covers all 13 official classes and 110+ multi-book subclasses, 50+ races, 30+ backgrounds, 45+ feats, 50+ spells', () => {
    const classes = Object.keys(SUBCLASS_CATALOG);
    expect(classes.length).toBe(13);
    const totalSubclasses = Object.values(SUBCLASS_CATALOG).reduce((sum, list) => sum + list.length, 0);
    expect(totalSubclasses).toBeGreaterThanOrEqual(110);
    expect(RACE_CATALOG.length).toBeGreaterThanOrEqual(50);
    expect(BACKGROUND_CATALOG.length).toBeGreaterThanOrEqual(30);
    expect(FEAT_CATALOG.length).toBeGreaterThanOrEqual(45);
    expect(EXPANDED_SPELLS.length).toBeGreaterThanOrEqual(50);
  });

  it('forges all 6 multi-book starter builds cleanly and passes Zod v3 + derived engine', () => {
    for (const preset of ICONIC_PRESETS) {
      const ch = forgeCharacter(preset.spec);
      const parsed = parseCharacter(ch);
      expect(parsed.ok, `${preset.id} failed Zod`).toBe(true);
      const d = derivedOf(ch);
      expect(d.hp.max).toBeGreaterThan(10);
      expect(d.ac.total.total).toBeGreaterThanOrEqual(10);
    }
  });

  it('forges a 3-class multiclass build with exact Hit Dice, spell slots, pools, and wired feat effects', () => {
    const hero = forgeCharacter({
      name: 'Tomasz Krol',
      raceId: 'shadar-kai',
      backgroundId: 'haunted-one',
      classes: [
        { className: 'Sorcerer', subclass: 'Divine Soul', level: 1 },
        { className: 'Fighter', subclass: 'Battle Master', level: 3 },
        { className: 'Rogue', subclass: 'Swashbuckler', level: 5 },
      ],
      abilities: { STR: 10, DEX: 18, CON: 14, INT: 12, WIS: 12, CHA: 16 },
      skillRanks: { stealth: 2, persuasion: 2, perception: 1 },
      featIds: ['alert', 'tough', 'lucky', 'elven-accuracy', 'resilient-wis'],
      spellIds: ['booming-blade', 'shield', 'silvery-barbs'],
    });

    const check = parseCharacter(hero);
    expect(check.ok).toBe(true);
    expect(hero.level).toBe(9);
    expect(hero.vitals.hitDice.d6.max).toBe(1);
    expect(hero.vitals.hitDice.d8.max).toBe(5);
    expect(hero.vitals.hitDice.d10.max).toBe(3);
    expect(hero.resources.some((r) => r.id === 'slots-1' && r.max === 2)).toBe(true);
    expect(hero.resources.some((r) => r.id === 'superiority-dice' && r.max === 4)).toBe(true);
    expect(hero.resources.some((r) => r.id === 'lucky' && r.max === 3)).toBe(true);
    expect(hero.resources.some((r) => r.id === 'action-surge')).toBe(true);
    expect(hero.proficiencies.saves).toContain('WIS');

    const d = derivedOf(hero);
    // DEX +4, CHA +3 (Swashbuckler), Alert +5 = +12 initiative
    expect(d.initiative.bonus.total).toBe(12);
    expect(hero.vitals.maxHp).toBeGreaterThan(75);
  });

  it('forges a 100% custom/homebrew character cleanly and passes Zod v3', () => {
    const hb = forgeCharacter({
      name: 'Bess Finch',
      customRace: 'Half-Ogre',
      customBackground: 'Canal Bargeman',
      classes: [{ className: 'Blood Hunter', subclass: 'Order of the Ghostslayer', level: 6 }],
      abilities: { STR: 12, DEX: 18, CON: 14, INT: 16, WIS: 12, CHA: 10 },
      customFeats: ['River Tough'],
      customSpells: [{ name: 'Lantern Flare', level: 2, brief: '2d10 radiant flash.' }],
      customWeapon: { name: 'Boarding Cutlass', damage: '1d8', damageType: 'slashing', ability: 'finesse' },
    });

    const check = parseCharacter(hb);
    expect(check.ok).toBe(true);
    expect(hb.identity.race).toBe('Half-Ogre');
    expect(hb.identity.background).toBe('Canal Bargeman');
    expect(hb.features.some((f) => f.name === 'River Tough' && f.origin === 'homebrew')).toBe(true);
    expect(hb.spells.some((s) => s.name === 'Lantern Flare' && s.origin === 'homebrew')).toBe(true);
    expect(hb.items.some((i) => i.name === 'Boarding Cutlass' && i.origin === 'homebrew')).toBe(true);
  });
});

describe('Universal Multi-Format Character Importer', () => {
  it('imports native Schema v3 JSON and portable HTML cleanly', () => {
    const forged = forgeCharacter(ICONIC_PRESETS[0]!.spec);
    const json = exportJson(forged);
    const rJson = parseCharacterText(json);
    expect(rJson.ok).toBe(true);
    if (rJson.ok) {
      expect(rJson.format).toBe('native');
      expect(rJson.summary.name).toBe('Margo Kettlewell');
    }

    const html = `<!doctype html><html><body><script type="application/json" id="embedded-character">${json}</script></body></html>`;
    const rHtml = parseCharacterText(html);
    expect(rHtml.ok).toBe(true);
    if (rHtml.ok) {
      expect(rHtml.format).toBe('portable-html');
      expect(rHtml.summary.name).toBe('Margo Kettlewell');
    }
  });

  it('imports a multiclass D&D Beyond JSON payload accurately', () => {
    const ddbMock = {
      data: {
        name: 'Maren Lind',
        alignmentId: 3,
        baseHitPoints: 52,
        bonusHitPoints: 0,
        removedHitPoints: 7,
        temporaryHitPoints: 5,
        race: { fullName: 'Shadar-kai', weightSpeeds: { normal: { walk: 30 } } },
        background: { definition: { name: 'Feylost' } },
        stats: [
          { id: 1, value: 10 },
          { id: 2, value: 16 },
          { id: 3, value: 14 },
          { id: 4, value: 12 },
          { id: 5, value: 16 },
          { id: 6, value: 8 },
        ],
        bonusStats: [{ id: 2, value: 2 }],
        overrideStats: [],
        modifiers: {
          race: [{ type: 'set-base', subType: 'darkvision', value: 60 }, { type: 'resistance', subType: 'necrotic' }],
          class: [
            { type: 'proficiency', subType: 'stealth' },
            { type: 'expertise', subType: 'perception' },
          ],
        },
        classes: [
          { isStartingClass: true, level: 5, definition: { name: 'Ranger', hitDice: 10 }, subclassDefinition: { name: 'Gloom Stalker' }, classFeatures: [] },
          { isStartingClass: false, level: 3, definition: { name: 'Cleric', hitDice: 8 }, subclassDefinition: { name: 'Twilight Domain' }, classFeatures: [] },
        ],
        inventory: [
          {
            quantity: 1,
            equipped: true,
            isAttuned: false,
            definition: {
              name: 'Longbow +1',
              filterType: 'Weapon',
              attackType: 2,
              range: 150,
              longRange: 600,
              magicBonus: 1,
              damage: { diceString: '1d8' },
              damageType: 'Piercing',
              properties: [{ name: 'Ammunition' }, { name: 'Heavy' }],
            },
          },
          {
            quantity: 1,
            equipped: true,
            isAttuned: false,
            definition: { name: 'Half Plate', filterType: 'Armor', armorTypeId: 2, armorClass: 15, weight: 40 },
          },
        ],
        classSpells: [
          {
            spells: [
              { definition: { name: 'Pass without Trace', level: 2, school: 'Abjuration', concentration: true, activation: { activationType: 1 }, snippet: '+10 Stealth aura.' } },
              { definition: { name: 'Healing Word', level: 1, school: 'Evocation', concentration: false, activation: { activationType: 3 }, snippet: 'Bonus heal.' } },
            ],
          },
        ],
        feats: [{ definition: { name: 'Sharpshooter', snippet: 'Ignore cover and long range.' } }],
      },
    };

    const res = parseCharacterText(JSON.stringify(ddbMock));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.format).toBe('dndbeyond');
      expect(res.summary.name).toBe('Maren Lind');
      expect(res.summary.level).toBe(8);
      expect(res.summary.abilities.DEX).toBe(18);
      expect(res.character.proficiencies.skills.perception).toBe(2);
      expect(res.character.spells.some((s) => s.name === 'Pass without Trace')).toBe(true);
      expect(res.character.items.some((i) => i.name === 'Longbow +1')).toBe(true);
      expect(res.character.vitals.temp).toBe(5);
    }
  });

  it('imports a Foundry VTT dnd5e Actor JSON accurately', () => {
    const foundryMock = {
      name: 'Henrik Dalgaard',
      type: 'character',
      system: {
        abilities: {
          str: { value: 18, proficient: 1 },
          dex: { value: 12, proficient: 0 },
          con: { value: 16, proficient: 1 },
          int: { value: 10, proficient: 0 },
          wis: { value: 14, proficient: 0 },
          cha: { value: 8, proficient: 0 },
        },
        attributes: { hp: { value: 62, max: 68, temp: 0 }, movement: { walk: 25 }, inspiration: true },
        details: { alignment: 'Lawful Good', race: 'Hill Dwarf', background: 'Soldier' },
        skills: { ath: { value: 1 }, prc: { value: 2 } },
      },
      items: [
        { name: 'Fighter', type: 'class', system: { identifier: 'fighter', levels: 6 } },
        { name: 'Rune Knight', type: 'subclass', system: { classIdentifier: 'fighter' } },
        { name: 'Warhammer', type: 'weapon', system: { equipped: true, actionType: 'mwak', damage: { parts: [['1d8', 'bludgeoning']] } } },
        { name: 'Plate Armor', type: 'equipment', system: { equipped: true, armor: { type: 'heavy', value: 18 } } },
        { name: 'Giant’s Might', type: 'feat', system: { description: { value: '<p>Grow Large.</p>' } } },
      ],
    };

    const res = parseCharacterText(JSON.stringify(foundryMock));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.format).toBe('foundry');
      expect(res.summary.name).toBe('Henrik Dalgaard');
      expect(res.summary.level).toBe(6);
      expect(res.character.classes?.[0]?.subclass).toBe('Rune Knight');
      expect(res.character.vitals.hp).toBe(62);
      expect(res.character.vitals.maxHp).toBe(68);
      expect(res.character.proficiencies.skills.perception).toBe(2);
      expect(res.character.attacks.some((a) => a.name === 'Warhammer')).toBe(true);
    }
  });

  it('imports a Markdown / AI-DM / ChatGPT character sheet cleanly', () => {
    const md = `# Piotr Halvorsen
Race: Warforged | Background: Guild Artisan | Alignment: Lawful Neutral
Artificer (Battle Smith) 5 / Wizard (War Magic) 2

| STR | DEX | CON | INT | WIS | CHA |
| --- | --- | --- | --- | --- | --- |
| 10  | 14  | 16  | 18  | 12  | 8   |

HP: 58/58 | Speed: 30 ft
Proficient: Arcana, Investigation, Perception (E)

## Attacks
- Infused Warhammer (+1): +8 to hit, 1d8+5 bludgeoning

## Spells
Cantrips: Fire Bolt, Guidance, Booming Blade
1st-level: Shield, Absorb Elements, Faerie Fire
2nd-level: Web, Vortex Warp`;

    const res = parseCharacterText(md);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.format).toBe('markdown');
      expect(res.summary.name).toBe('Piotr Halvorsen');
      expect(res.summary.level).toBe(7);
      expect(res.summary.abilities.INT).toBe(18);
      expect(res.summary.hpMax).toBe(58);
      expect(res.character.proficiencies.skills.perception).toBe(2);
      expect(res.character.attacks.length).toBeGreaterThanOrEqual(1);
      expect(res.character.spells.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('rejects empty or invalid JSON safely without throwing', () => {
    expect(parseCharacterText('').ok).toBe(false);
    expect(parseCharacterText('{bad json').ok).toBe(false);
    expect(parseCharacterText('{"hello":"world"}').ok).toBe(false);
  });
});
