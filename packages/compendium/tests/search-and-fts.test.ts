import { describe, expect, it } from 'vitest';
import {
  buildBuiltinPlayerOptionsPack,
  filterCompendiumEntries,
  restrictFts5QueryToColumns,
  sanitizeFts5Query,
} from '@chadwick/compendium';
import { loadSrd51CorePack } from '@chadwick/compendium/srd-data';

describe('FTS5 Hostile Query Sanitizer & In-Memory Filter Parity', () => {
  it('sanitizes hostile D&D queries safely without producing invalid FTS5 syntax', () => {
    const hostileInputs = [
      '+1 Longsword',
      "Tasha's Hideous Laughter",
      '5-ft',
      'dragon\'s breath +1 (fire) -cold',
      '"unclosed quote',
      '((()))',
      'AND OR NOT NEAR',
      'gm_secrets:CANARY_SECRET',
      '{gm_secrets} : secret',
      '***:::^^^',
      '   ',
      '',
    ];

    for (const raw of hostileInputs) {
      const sanitized = sanitizeFts5Query(raw);
      // Must NEVER contain raw column colons or braces or unbalanced double quotes
      expect(sanitized).not.toContain(':');
      expect(sanitized).not.toContain('{');
      expect(sanitized).not.toContain('}');
      const quoteCount = (sanitized.match(/"/g) ?? []).length;
      expect(quoteCount % 2).toBe(0);
    }

    expect(sanitizeFts5Query('+1 Longsword')).toContain('"1"');
    expect(sanitizeFts5Query('+1 Longsword')).toContain('"longsword"');
    expect(sanitizeFts5Query("Tasha's")).toContain('"tasha"');
    expect(sanitizeFts5Query('5-ft')).toContain('"5"');
    expect(sanitizeFts5Query('5-ft')).toContain('"ft"');
    expect(sanitizeFts5Query('***:::^^^')).toBe('');
    expect(sanitizeFts5Query('   ')).toBe('');

    const restricted = restrictFts5QueryToColumns(sanitizeFts5Query('fireball'), ['name', 'summary', 'tags', 'body_text']);
    expect(restricted).toMatch(/^\{name summary tags body_text\} : \(.+\)$/);
  });

  it('filters entries in memory with exact CompendiumSearchQuery parity', async () => {
    const srd = await loadSrd51CorePack();
    const builtin = buildBuiltinPlayerOptionsPack();
    const all = [...srd.entries, ...builtin.entries];

    const dragons = filterCompendiumEntries(all, {
      kind: 'monster',
      creatureType: 'dragon',
      crMin: 15,
      crMax: 20,
      limit: 10,
    });
    expect(dragons.length).toBeGreaterThan(0);
    expect(dragons.some((d) => d.id === 'adult-red-dragon')).toBe(true);

    const wizEvoc3 = filterCompendiumEntries(all, {
      kind: 'spell',
      spellLevel: 3,
      school: 'evocation',
      classTag: 'wizard',
      query: 'fireball',
      limit: 6,
    });
    expect(wizEvoc3.length).toBeGreaterThan(0);
    expect(wizEvoc3[0]?.id).toBe('fireball');

    const uncommonItems = filterCompendiumEntries(all, {
      kind: 'item',
      rarity: 'uncommon',
      query: 'Cloak of Protection',
      limit: 5,
    });
    expect(uncommonItems.some((i) => i.id === 'cloak-of-protection')).toBe(true);

    const tashaFeats = filterCompendiumEntries(all, {
      kind: 'feat',
      source: 'TCoE',
      query: 'Fey Touched',
      limit: 5,
    });
    expect(tashaFeats[0]?.id).toBe('fey-touched');
  });
});
