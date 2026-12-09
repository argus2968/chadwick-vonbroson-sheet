import { describe, expect, it } from 'vitest';
import {
  allMarks,
  CARD_ARTWORK_MOTIFS,
  CLASS_CREST_IDS,
  crestMotifOf,
  CURATED_PORTRAITS,
  defaultPortraitForClass,
  generateNpcBustSvg,
  ICON_NAMES,
  itemIcon,
  markFor,
  renderCardArtworkSvg,
  renderClassCrestSvg,
  renderEnemyStandeeSvg,
  renderIconSvg,
  renderMarkSvg,
  renderShapeSvg,
  spellSignatureOf,
  type NpcBustMood,
} from '../src/index';

function countMatches(str: string, re: RegExp): number {
  return (str.match(re) ?? []).length;
}

function countDistinctFills(svg: string): number {
  const matches = svg.matchAll(/\bfill="([^"]+)"/g);
  const fills = new Set<string>();
  for (const m of matches) {
    const val = m[1];
    if (val && val !== 'none' && val !== 'transparent') fills.add(val);
  }
  return fills.size;
}

describe('art library: CardArtwork, Icons, Marks, ClassCrests, Portraits, Standees & NPC Busts', () => {
  it('renders all 25 CardArtwork motifs as bold multi-layered poster SVGs', () => {
    expect(CARD_ARTWORK_MOTIFS).toHaveLength(25);
    const seenGradIds = new Set<string>();

    for (const motif of CARD_ARTWORK_MOTIFS) {
      const svg = renderCardArtworkSvg(motif);
      const bodyWithoutDefs = svg.replace(/<defs>[\s\S]*?<\/defs>/, '');
      expect(svg).toContain('data-testid="card-artwork"');
      expect(svg).toContain(`data-motif="${motif}"`);
      expect(svg).toContain('patternTransform="rotate(45)"');
      expect(svg).toContain('skewX(-12)');
      expect(svg).toContain('#06070c');
      // Zero plain circle/ellipse clipart outside Ben-Day halftone <defs>
      expect(bodyWithoutDefs).not.toMatch(/<(circle|ellipse)\b/);

      const primCount = countMatches(svg, /<(path|circle|ellipse|rect|polygon|polyline)\b/g);
      const groupCount = countMatches(svg, /<g\b/g);
      const fillCount = countDistinctFills(svg);
      const hasGradientOrPattern = /<(linearGradient|radialGradient|pattern)\b/.test(svg);

      expect(primCount, `motif ${motif} primitives`).toBeGreaterThanOrEqual(6);
      expect(groupCount, `motif ${motif} <g> layers`).toBeGreaterThanOrEqual(2);
      expect(fillCount, `motif ${motif} distinct fills`).toBeGreaterThanOrEqual(3);
      expect(hasGradientOrPattern, `motif ${motif} gradient/pattern`).toBe(true);

      const gradMatch = svg.match(/id="(ca-g-[^"]+)"/);
      expect(gradMatch).not.toBeNull();
      expect(seenGradIds.has(gradMatch![1]!)).toBe(false);
      seenGradIds.add(gradMatch![1]!);
    }
  });

  it('routes 5e card inputs to expected motifs and VFX signatures', () => {
    expect(crestMotifOf({ name: 'Booming Blade', attack: true })).toBe('thunder');
    expect(spellSignatureOf({ name: 'Booming Blade', attack: true })).toBe('thunder');
    expect(crestMotifOf({ name: 'Green-Flame Blade', attack: true })).toBe('fire');
    expect(crestMotifOf({ name: 'Mind Sliver', attack: true })).toBe('psychic');
    expect(crestMotifOf({ name: 'Shield', lane: 'reaction', territory: 'defence' })).toBe('ward');
    expect(crestMotifOf({ name: 'Stealth', group: 'check' })).toBe('skill-stealth');
    // Tactical Step / tempo cards must never fall back to skill-knowledge book
    expect(
      crestMotifOf({
        name: 'Tactical Step',
        kicker: 'Stealth / Check',
        group: 'check',
        territory: 'tempo',
        lane: 'bonus',
      }),
    ).toBe('tempo');
  });

  it('exposes all 49 UI icons, shapes, and universal 5e marks', () => {
    expect(ICON_NAMES.length).toBe(49);
    for (const name of ICON_NAMES) {
      const svg = renderIconSvg(name);
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 16 16"');
    }
    expect(renderShapeSvg('action')).toContain('<path');
    expect(renderShapeSvg('reaction', true)).toContain('fill="none"');
    expect(itemIcon('Cloak of Displacement', 'wondrous')).toBe('cloak');

    const marks = allMarks();
    expect(marks.length).toBeGreaterThan(50);
    expect(markFor('damage', 'fire').known).toBe(true);
    expect(renderMarkSvg('damage', 'thunder')).toContain('data-mark-kind="damage"');
  });

  it('exposes all 13 D&D 5e ClassCrests and 13 curated portraits', () => {
    expect(CLASS_CREST_IDS).toHaveLength(13);
    for (const cls of CLASS_CREST_IDS) {
      const svg = renderClassCrestSvg({ classId: cls, monogram: cls.slice(0, 3) });
      expect(svg).toContain(`data-class-crest="${cls}"`);
      expect(countMatches(svg, /<(path|circle|polygon)\b/g)).toBeGreaterThanOrEqual(4);
    }

    expect(CURATED_PORTRAITS).toHaveLength(13);
    for (const p of CURATED_PORTRAITS) {
      expect(p.dataUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    }
    expect(defaultPortraitForClass('Wizard')).toBe(CURATED_PORTRAITS.find((p) => p.id === 'arcanist')!.dataUrl);
  });

  it('renders layered Mignola/Hades Enemy Standees for Tavern Ambush foes and generic types', () => {
    const foes = [
      { id: 'foe-captain-vane', name: 'Captain Marlowe Vane', creatureType: 'humanoid' },
      { id: 'foe-cutthroat-1', name: 'Red-Sash Cutthroat', creatureType: 'humanoid', bloodied: true },
      { id: 'foe-goblin-hexer', name: 'Dockside Goblin Hexer', creatureType: 'humanoid' },
      { id: 'foe-hidden-lookout', name: 'Shadowed Balcony Lookout', creatureType: 'humanoid' },
      { id: 'foe-dragon', name: 'Young Red Dragon', creatureType: 'dragon', down: true },
    ];
    for (const f of foes) {
      const svg = renderEnemyStandeeSvg(f);
      const bodyWithoutDefs = svg.replace(/<defs>[\s\S]*?<\/defs>/, '');
      expect(svg).toContain('data-testid="enemy-standee-art"');
      expect(svg).toContain('patternTransform="rotate(45)"');
      expect(svg).toContain('skewX(-12)');
      expect(svg).toContain('#06070c');
      expect(svg).toContain('stroke-width="2.5"');
      // Zero cartoon <circle> or <ellipse> dot-eyes/blobs outside halftone <defs>
      expect(bodyWithoutDefs).not.toMatch(/<(circle|ellipse)\b/);
      expect(countMatches(svg, /<(path|circle|ellipse|rect|polygon)\b/g)).toBeGreaterThanOrEqual(6);
      expect(countMatches(svg, /<g\b/g)).toBeGreaterThanOrEqual(2);
      expect(countDistinctFills(svg)).toBeGreaterThanOrEqual(3);
    }
  });

  it('generates breaking-the-frame Hades NPC Bust SVGs across all 6 moods and species', () => {
    const moods: NpcBustMood[] = ['calm', 'tense', 'hostile', 'amused', 'wounded', 'arcane'];
    const outputs = new Map<string, string>();

    for (const mood of moods) {
      const svg = generateNpcBustSvg({
        id: 'npc-brenna',
        name: 'Brenna Copperkettle',
        species: 'Hill Dwarf',
        role: 'Innkeeper',
        mood,
      });
      const bodyWithoutDefs = svg.replace(/<defs>[\s\S]*?<\/defs>/, '');
      expect(svg).toContain('class="hades-bust"');
      expect(svg).toContain('data-testid="hades-dialogue-bust"');
      expect(svg).toContain(`data-speaker-mood="${mood}"`);
      expect(svg).toContain('viewBox="0 0 260 300"');
      expect(svg).toContain('patternTransform="rotate(45)"');
      expect(svg).toContain('skewX(-12)');
      expect(svg).toContain('#06070c');
      expect(svg).toContain('stroke-width="2.5"');
      // Zero cartoon <circle> or <ellipse> dot-eyes/blobs outside halftone <defs>
      expect(bodyWithoutDefs).not.toMatch(/<(circle|ellipse)\b/);
      expect(countMatches(svg, /<(path|circle|ellipse|rect|polygon)\b/g)).toBeGreaterThanOrEqual(10);
      expect(countMatches(svg, /<g\b/g)).toBeGreaterThanOrEqual(3);
      expect(countDistinctFills(svg)).toBeGreaterThanOrEqual(4);
      outputs.set(mood, svg);
    }

    // Moods produce visibly distinct rim/aura geometry
    expect(outputs.get('hostile')).not.toBe(outputs.get('calm'));
    expect(outputs.get('arcane')).not.toBe(outputs.get('wounded'));

    // DialogueMood aliases map cleanly & species/roles differentiate silhouettes
    const alarmed = generateNpcBustSvg({
      id: 'npc-vane',
      name: 'Captain Marlowe Vane',
      species: 'Human',
      role: 'Corsair Captain',
      mood: 'alarmed',
    });
    expect(alarmed).toContain('data-speaker-mood="tense"');
    expect(alarmed.replace(/<defs>[\s\S]*?<\/defs>/, '')).not.toMatch(/<(circle|ellipse)\b/);

    const tiefling = generateNpcBustSvg({
      id: 'npc-corvus',
      name: 'Magistrate Corvus',
      species: 'Tiefling',
      role: 'Secret Patron',
      mood: 'mysterious',
    });
    expect(tiefling).toContain('data-speaker-mood="arcane"');
    expect(tiefling.replace(/<defs>[\s\S]*?<\/defs>/, '')).not.toMatch(/<(circle|ellipse)\b/);
  });
});
