import { describe, expect, it } from 'vitest';
import { makeLegacyDefaultState } from '../src/legacy/defaults';
import { parseBagText, parseProfText, parseRingText, parseRulings, parseScrollText, parseThing, slug, splitTopLevel } from '../src/legacy/parse';
import { DEFAULT_RULINGS } from '../src/character/model';

const def = makeLegacyDefaultState();

describe('free-text parsers for old saves', () => {
  it('splits only outside parentheses', () => {
    expect(splitTopLevel('a (b, c), d + e (f + g)', [', ', ' + '])).toEqual(['a (b, c)', 'd', 'e (f + g)']);
  });

  it('reads quantity, name and note', () => {
    expect(parseThing('15× Potion of Healing (2d4+2)')).toMatchObject({ qty: 15, name: 'Potion of Healing', note: '2d4+2' });
    expect(parseThing('20 Silvered Arrows')).toMatchObject({ qty: 20, name: 'Silvered Arrows', note: null });
    expect(parseThing("100' Silk Rope")).toMatchObject({ qty: 1, name: "100' Silk Rope" });
    expect(parseThing('2x Daggers')).toMatchObject({ qty: 2, name: 'Daggers' });
  });

  it('reads the default Bag of Holding text into 17 things, the coin line and the horse', () => {
    const bag = parseBagText(def.bagHolding);
    expect(bag.things.map((t) => `${t.qty} ${t.name}`)).toEqual([
      '15 Potion of Healing',
      '10 Antitoxin',
      '6 Holy Water',
      '1 Longbow',
      '20 Silvered Arrows',
      '40 Arrows',
      '2 Silvered Daggers',
      '1 Disguise Kit',
      '1 Forgery Kit',
      '1 Herbalism Kit',
      "1 Poisoner's Kit",
      "1 100' Silk Rope",
      '1 Grappling Hook',
      '1 Crowbar',
      '1 Steel Mirror',
      '1 Ball Bearings',
      '1 Fine Clothes',
    ]);
    expect(bag.hasCoinLine).toBe(true);
    expect(bag.elsewhere).toEqual(['Riding Horse stabled in Waterdeep']);
  });

  it('reads the scroll stock and keeps lines it does not understand', () => {
    const sc = parseScrollText(def.scrollStock + '\n• 1× Spell Scroll: Feather Fall (1st)\nsomething else');
    expect(sc.scrolls.map((s) => [s.qty, s.spell, s.level])).toEqual([
      [6, 'Shield', '1st'],
      [4, 'Absorb Elements', '1st'],
      [2, 'Bless', '1st'],
      [1, 'Feather Fall', '1st'],
    ]);
    expect(sc.unparsed).toEqual(['something else']);
  });

  it('reads the ring contents and keeps the bracketed plan as a note', () => {
    const ring = parseRingText(def.ringSpells);
    expect(ring.stored).toEqual([
      { name: 'Shield', level: 1 },
      { name: 'Shield', level: 1 },
      { name: 'Shield', level: 1 },
      { name: 'Absorb Elements', level: 1 },
      { name: 'Bless', level: 1 },
    ]);
    expect(ring.notes).toEqual(['[Waterdeep Upgrade Slot: Greater Invisibility (4th) + Shield (1st)]']);
    expect(parseRingText('• 1× Greater Invisibility (4th) · Shield (1st) · scribbles').unparsed).toEqual(['scribbles']);
  });

  it('reads the proficiencies box', () => {
    const p = parseProfText(def.profLang);
    expect(p.armor).toEqual(['Light', 'Medium', 'Shields']);
    expect(p.weapons).toEqual(['Simple', 'Martial']);
    expect(p.tools).toEqual(["Thieves' Tools", 'Disguise Kit', 'Forgery Kit', 'Gaming Set']);
    expect(p.senses).toBe('Blindsight 10 ft, Darkvision 60 ft');
    expect(p.languages).toEqual(['Common', 'Elvish', "Thieves' Cant", 'Abyssal', 'Celestial', 'Primordial (Auran)', 'Undercommon']);
    expect(p.unparsed).toEqual([]);
  });

  it('reads the DM rulings list', () => {
    expect(parseRulings(def.sessionNotes)).toEqual(DEFAULT_RULINGS);
    expect(parseRulings('plain notes')).toBeNull();
  });

  it('makes ids', () => {
    expect(slug("Poisoner's Kit")).toBe('poisoners-kit');
    expect(slug('  +1 Rapier ')).toBe('1-rapier');
    expect(slug('')).toBe('item');
  });
});
