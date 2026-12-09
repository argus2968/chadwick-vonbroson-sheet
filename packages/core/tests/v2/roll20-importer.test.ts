import { describe, expect, it } from 'vitest';
import {
  buildPortableHtml,
  detectFormat,
  makeDefaultCharacter,
  parseCharacterText,
  parseRoll20Character,
} from '../../src';

function makeVttesRoll20Fixture() {
  return {
    schema_version: 2,
    type: 'character',
    character: {
      name: 'Lyra Thorne',
      avatar: 'https://example.invalid/lyra.png',
      bio: encodeURIComponent('<p>Harbor scout &amp; arcane duelist.</p>'),
      gmnotes: '',
      attribs: [
        { name: 'class', current: 'Rogue', max: '' },
        { name: 'subclass', current: 'Arcane Trickster', max: '' },
        { name: 'base_level', current: '5', max: '' },
        { name: 'level', current: '7', max: '' },
        { name: 'multiclass1_flag', current: '1', max: '' },
        { name: 'multiclass1', current: 'Fighter', max: '' },
        { name: 'multiclass1_lvl', current: '2', max: '' },
        { name: 'multiclass1_subclass', current: '', max: '' },
        { name: 'race', current: 'Elf', max: '' },
        { name: 'subrace', current: 'High', max: '' },
        { name: 'background', current: 'Criminal', max: '' },
        { name: 'alignment', current: 'Chaotic Good', max: '' },
        { name: 'strength', current: '10', max: '' },
        { name: 'dexterity', current: '18', max: '' },
        { name: 'constitution', current: '14', max: '' },
        { name: 'intelligence', current: '16', max: '' },
        { name: 'wisdom', current: '12', max: '' },
        { name: 'charisma', current: '10', max: '' },
        { name: 'hp', current: '44', max: '52' },
        { name: 'hp_temp', current: '6', max: '' },
        { name: 'ac', current: '16', max: '' },
        { name: 'speed', current: '35', max: '' },
        { name: 'pb', current: '3', max: '' },
        { name: 'dexterity_save_prof', current: '(@{pb})', max: '' },
        { name: 'intelligence_save_prof', current: '(@{pb})', max: '' },
        { name: 'stealth_prof', current: '(@{pb})', max: '' },
        { name: 'stealth_type', current: '2', max: '' },
        { name: 'sleight_of_hand_prof', current: '(@{pb})', max: '' },
        { name: 'animal_handling_prof', current: '1', max: '' },
        { name: 'perception_prof', current: 'on', max: '' },
        { name: 'perception_expertise', current: '1', max: '' },
        { name: 'hit_dice', current: '4', max: '5' },
        { name: 'lvl1_slots_total', current: '3', max: '' },
        { name: 'lvl1_slots_expended', current: '2', max: '' },
        { name: 'class_resource_name', current: 'Action Surge', max: '' },
        { name: 'class_resource', current: '1', max: '1' },
        { name: 'gp', current: '145', max: '' },
        { name: 'sp', current: '30', max: '' },
        // Repeating attack with underscores INSIDE Firebase push row ID!
        { name: 'repeating_attack_-M9a_2bC4d_eFg_atkname', current: 'Moonblade Rapier', max: '' },
        { name: 'repeating_attack_-M9a_2bC4d_eFg_atkattr_base', current: '@{dexterity_mod}', max: '' },
        { name: 'repeating_attack_-M9a_2bC4d_eFg_atkbonus', current: '1', max: '' },
        { name: 'repeating_attack_-M9a_2bC4d_eFg_dmgbase', current: '1d8+1', max: '' },
        { name: 'repeating_attack_-M9a_2bC4d_eFg_dmgtype', current: 'piercing', max: '' },
        { name: 'repeating_attack_-M9a_2bC4d_eFg_atkrange', current: '5 ft', max: '' },
        // Repeating spells (cantrip + level 1) with underscores in row IDs
        { name: 'repeating_spell-cantrip_-N1_xY_z_spellname', current: 'Booming Blade', max: '' },
        { name: 'repeating_spell-cantrip_-N1_xY_z_spellschool', current: 'evocation', max: '' },
        { name: 'repeating_spell-cantrip_-N1_xY_z_spellcastingtime', current: '1 action', max: '' },
        { name: 'repeating_spell-1_-N2_a_b_c_spellname', current: 'Shield', max: '' },
        { name: 'repeating_spell-1_-N2_a_b_c_spellschool', current: 'abjuration', max: '' },
        { name: 'repeating_spell-1_-N2_a_b_c_spellcastingtime', current: '1 reaction', max: '' },
        { name: 'repeating_spell-1_-N2_a_b_c_spellcomp_v', current: '1', max: '' },
        { name: 'repeating_spell-1_-N2_a_b_c_spellcomp_s', current: '1', max: '' },
        // Repeating inventory with underscores in row IDs
        { name: 'repeating_inventory_-I1_row_id_itemname', current: 'Studded Leather Armor', max: '' },
        { name: 'repeating_inventory_-I1_row_id_itemcount', current: '1', max: '' },
        { name: 'repeating_inventory_-I1_row_id_itemweight', current: '13', max: '' },
        { name: 'repeating_inventory_-I1_row_id_equipped', current: '1', max: '' },
        { name: 'repeating_inventory_-I1_row_id_itemmodifiers', current: 'Item Type: Light Armor, AC: 12', max: '' },
        { name: 'repeating_inventory_-I2_row_id_itemname', current: 'Potion of Healing', max: '' },
        { name: 'repeating_inventory_-I2_row_id_itemcount', current: '3', max: '' },
        { name: 'repeating_inventory_-I2_row_id_itemweight', current: '0.5', max: '' },
        // Repeating traits with underscores in row ID
        { name: 'repeating_traits_-T1_abc_def_name', current: 'Uncanny Dodge', max: '' },
        { name: 'repeating_traits_-T1_abc_def_source', current: 'Class', max: '' },
        { name: 'repeating_traits_-T1_abc_def_description', current: 'Halve damage from an attack you can see.', max: '' },
      ],
    },
  };
}

function makeFoundryFixture() {
  return {
    name: 'Torin Ironfoot',
    type: 'character',
    system: {
      abilities: {
        str: { value: 16, proficient: 1 },
        dex: { value: 12, proficient: 0 },
        con: { value: 16, proficient: 1 },
        int: { value: 10, proficient: 0 },
        wis: { value: 12, proficient: 0 },
        cha: { value: 8, proficient: 0 },
      },
      attributes: {
        hp: { value: 40, max: 40, temp: 0 },
        movement: { walk: 25 },
      },
      details: { race: 'Hill Dwarf', background: 'Soldier', alignment: 'Lawful Good' },
      skills: { ath: { value: 1 } },
    },
    items: [
      { name: 'Fighter', type: 'class', system: { identifier: 'fighter', levels: 4 } },
    ],
  };
}

describe('Roll20 / VTTES JSON Importer & Format Detection', () => {
  it('parses VTTES envelope with multiclass base_level, (@{pb}) saves/skills, expertise, underscore rowIds, slots, and coins', () => {
    const raw = makeVttesRoll20Fixture();
    const json = JSON.stringify(raw);

    expect(detectFormat(json)).toBe('roll20');

    const res = parseCharacterText(json);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.format).toBe('roll20');
    const c = res.character;
    expect(c.identity.name).toBe('Lyra Thorne');
    expect(c.identity.race).toBe('High Elf');
    expect(c.identity.background).toBe('Criminal');
    expect(c.identity.portrait).toBe('https://example.invalid/lyra.png');
    expect(c.campaign.sessionNotes).toContain('Harbor scout & arcane duelist.');

    // Multiclass: Rogue 5 (base_level) + Fighter 2 = Total 7 (NOT 7 + 2 = 9!)
    expect(c.level).toBe(7);
    expect(c.classes).toHaveLength(2);
    expect(c.classes?.[0]?.id).toBe('rogue');
    expect(c.classes?.[0]?.level).toBe(5);
    expect(c.classes?.[0]?.subclass).toBe('Arcane Trickster');
    expect(c.classes?.[1]?.id).toBe('fighter');
    expect(c.classes?.[1]?.level).toBe(2);

    // Abilities, Vitals, Speed
    expect(c.abilities).toEqual({ STR: 10, DEX: 18, CON: 14, INT: 16, WIS: 12, CHA: 10 });
    expect(c.vitals.hp).toBe(44);
    expect(c.vitals.maxHp).toBe(52);
    expect(c.vitals.temp).toBe(6);
    expect(c.settings.manual.walkSpeed).toBe(35);

    // Saves (`(@{pb})`) & Skills + Expertise
    expect(c.proficiencies.saves).toContain('DEX');
    expect(c.proficiencies.saves).toContain('INT');
    expect(c.proficiencies.skills.stealth).toBe(2);
    expect(c.proficiencies.skills.perception).toBe(2);
    expect(c.proficiencies.skills['sleight-of-hand']).toBe(1);
    expect(c.proficiencies.skills['animal-handling']).toBe(1);

    // Explicit Spell Slots + Class Resource
    const lv1Slots = c.resources.find((r) => r.slotLevel === 1);
    expect(lv1Slots).toBeDefined();
    expect(lv1Slots?.max).toBe(3);
    expect(lv1Slots?.cur).toBe(2);
    expect(c.resources.some((r) => r.name === 'Action Surge' && r.max === 1)).toBe(true);

    // Repeating sections with underscores inside Firebase push row IDs
    expect(c.attacks.some((a) => a.name === 'Moonblade Rapier')).toBe(true);
    expect(c.spells.some((s) => s.name === 'Booming Blade' && s.level === 0)).toBe(true);
    expect(c.spells.some((s) => s.name === 'Shield' && s.level === 1 && s.castingTime === 'reaction')).toBe(true);
    expect(c.items.some((i) => i.name === 'Studded Leather Armor' && 'slot' in i.loc && i.loc.slot === 'armor')).toBe(true);
    expect(c.items.some((i) => i.name === 'Potion of Healing' && i.qty === 3)).toBe(true);
    expect(c.items.some((i) => i.coin?.denomination === 'gp' && i.qty === 145)).toBe(true);
    expect(c.items.some((i) => i.coin?.denomination === 'sp' && i.qty === 30)).toBe(true);
    expect(c.features.some((f) => f.name === 'Uncanny Dodge')).toBe(true);
  });

  it('parses flat unwrapped Roll20 exports and class_display fallback', () => {
    const flat = {
      type: 'character',
      name: 'Bram Ironbark',
      attribs: [
        { name: 'class_display', current: 'Ranger 5 (Gloom Stalker)', max: '' },
        { name: 'strength', current: 12, max: '' },
        { name: 'dexterity', current: 18, max: '' },
        { name: 'constitution', current: 14, max: '' },
        { name: 'intelligence', current: 10, max: '' },
        { name: 'wisdom', current: 16, max: '' },
        { name: 'charisma', current: 8, max: '' },
        { name: 'hp', current: '44', max: '44' },
        { name: 'ac', current: '17', max: '' },
      ],
    };

    const direct = parseRoll20Character(flat);
    expect(direct.ok).toBe(true);
    if (!direct.ok) return;
    expect(direct.character.identity.name).toBe('Bram Ironbark');
    expect(direct.character.level).toBe(5);
    expect(direct.character.classes?.[0]?.id).toBe('ranger');
    expect(direct.character.classes?.[0]?.subclass).toBe('Gloom Stalker');
    expect(direct.character.settings.manual.acMisc).toBe(3); // 17 - (10 + 4 DEX)
  });

  it('disambiguates Roll20 vs Foundry VTT JSON cleanly when both have type: "character"', () => {
    const roll20Json = JSON.stringify(makeVttesRoll20Fixture());
    const foundryJson = JSON.stringify(makeFoundryFixture());

    expect(detectFormat(roll20Json)).toBe('roll20');
    expect(detectFormat(foundryJson)).toBe('foundry');

    const r20 = parseCharacterText(roll20Json);
    const fnd = parseCharacterText(foundryJson);
    expect(r20.ok && r20.format === 'roll20').toBe(true);
    expect(fnd.ok && fnd.format === 'foundry').toBe(true);
  });

  it('detectFormat recognizes native, portable-html, markdown, and rejects unrecognized JSON mentioning Roll20 JSON', () => {
    const native = JSON.stringify(makeDefaultCharacter());
    expect(detectFormat(native)).toBe('native');

    const html = buildPortableHtml(
      '<!doctype html><html><body><div id="root"></div></body></html>',
      makeDefaultCharacter(),
    );
    expect(detectFormat(html)).toBe('portable-html');

    expect(detectFormat('# Elara Moonwhisper\nLevel 5 Wizard\nHP 32/32\nAC 15')).toBe('markdown');
    expect(detectFormat('')).toBeNull();
    expect(detectFormat('{"hello":"world"}')).toBeNull();

    const bad = parseCharacterText('{"hello":"world"}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors[0]).toContain('Roll20 JSON');
    }
  });
});
