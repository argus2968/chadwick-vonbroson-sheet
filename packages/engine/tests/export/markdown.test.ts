import { describe, expect, test } from 'vitest';
import { buildDmMarkdown } from '../../src/export/markdown';
import { derive } from '../../src/character/engine';
import { makeDefaultCharacter } from '../../src/character/model/seed';
import type { Character } from '../../src/character/model/types';

const md = (c: Character = makeDefaultCharacter()) => buildDmMarkdown(c, derive(c));

describe('DM Markdown on the real default character', () => {
  const text = md();

  test('never names the three campaign spoilers', () => {
    for (const term of ['Spyder-Fiend', 'Vaati', '2e dungeon traps']) expect(text.toLowerCase()).not.toContain(term.toLowerCase());
  });

  test('no 2024 rules wording', () => {
    expect(text).not.toMatch(/Weapon Mastery|2024 PHB/);
  });

  test('personal details come out exactly (CLAUDE.md rule 3)', () => {
    expect(text).toContain('# Chadwick VonBroson:');
    expect(text).toContain('**Player:** Charlie');
    expect(text).toContain('**Alignment:** Chaotic Good');
    expect(text).toContain('Age 38');
    expect(text).toContain('height 5\'11"');
    expect(text).toContain('weight 190 lb (266 lb w/ gear)');
    expect(text).toContain('Green Hazel eyes');
    expect(text).toContain('Sun Kissed Bronze Tan skin');
    expect(text).toContain('Dirty Blonde hair');
    expect(text).toContain('Shadow-Step Boots');
    expect(text).toMatch(/Shadow-Step Boots \[Feet\] \(2 lb\): fly 30 ft \(hover\) while the load is within carrying capacity/);
    expect(text).toContain('House rule: maximum hit die at every level.');
    expect(text).toContain('**Hit points:** 70 / 70');
  });

  test('carries what the old exporter carried (old verification list)', () => {
    for (const s of ['Charlie', 'Chaotic Good', 'Shadow-Step Boots', 'Elven Accuracy', 'War Caster', 'Necrotic Resistance', '0 V/S/M components', 'Controlled Mount', 'Lv 17'])
      expect(text, s).toContain(s);
  });

  test('core numbers come from derive', () => {
    expect(text).toContain('**Armor Class:** 21');
    expect(text).toContain('**Initiative:** +8');
    expect(text).toContain("**Speed:** 30' · Fly 30'");
    expect(text).toContain('Perception 24');
    expect(text).toContain('save DC 14, spell attack +6');
    expect(text).toContain('**Attuned (3/3):**');
    expect(text).toContain('150 pp, 25 gp (1,525 gp in all, 3.5 lb)');
    expect(text).toMatch(/Boom\. Blade\*\*: \+8 to hit/);
  });

  test('every section is present', () => {
    for (const h of ['## Identity', '## Right now', '## Abilities and saving throws', '## Skills, tools and proficiencies', '## Defences', '## Features, traits and feats', '## Limited uses', '## Attacks', '## Spellcasting', '## Equipment', '## Roleplay', '## Campaign', '## Level plan'])
      expect(text, h).toContain(h);
  });

  test('every item, feature, spell and attack is listed', () => {
    const c = makeDefaultCharacter();
    for (const i of c.items.filter((x) => x.kind !== 'coin')) expect(text, i.name).toContain(i.name);
    for (const f of c.features) expect(text, f.name).toContain(f.name);
    for (const s of c.spells) expect(text, s.name).toContain(s.name);
    for (const a of c.attacks) expect(text, a.name).toContain(a.name);
  });
});

describe('DM Markdown follows the data, not one character', () => {
  test('changes in the model show up', () => {
    const c = makeDefaultCharacter();
    c.identity.name = 'Test Hero';
    c.vitals.hp = 12;
    c.features.push({ id: 'homebrew-x', name: 'Homebrew Trick', source: { kind: 'custom', label: 'Table' }, ck: null, brief: 'Does a trick.', detail: null, effects: [] });
    c.items.push({ id: 'hb-item', name: 'Lantern of Tests', kind: 'gear', qty: 1, weight: 2, weightSource: 'user', rarity: null, attunement: null, ck: null, note: null, source: null, loc: { carried: true }, effects: [] });
    const text = md(c);
    expect(text).toContain('# Test Hero:');
    expect(text).toContain('**Hit points:** 12 / 70');
    expect(text).toContain('**Homebrew Trick** (Table): Does a trick.');
    expect(text).toMatch(/\*\*Carried:\*\*\n(?:.*\n)*?  - Lantern of Tests \(2 lb\)/);
  });

  test('a bare character with no spells, mount or plan still builds', () => {
    const c = makeDefaultCharacter();
    c.spells = [];
    c.progression = [];
    c.features = [];
    c.attacks = [];
    const text = md(c);
    expect(text).not.toContain('## Spellcasting');
    expect(text).not.toContain('## Level plan');
    expect(text).toContain('## Attacks\n');
  });

  test('free text cannot break the list structure', () => {
    const c = makeDefaultCharacter();
    c.identity.roleplay.flaws = 'line one\n- line two';
    expect(md(c)).toContain('**Flaws:** line one / - line two');
  });
});
