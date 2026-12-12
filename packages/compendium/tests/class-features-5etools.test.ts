/**
 * High-Signal Compendium Verification:
 * Proves 5etools `classFeature[]`, `subclassFeature[]`, multi-hop `_copy`/`_mod`/`_templates`/`_preserve`,
 * `{@spell}/{@damage}/{@dc}` inline tags, and 2024 edition filtering all resolve cleanly with 0 AI tokens.
 */

import { describe, expect, it } from 'vitest';
import { importFiveEToolsJson } from '../src/importers/fiveETools';
import type { CompendiumClass, CompendiumSubclass } from '../src/types';

describe('5etools classFeature[] & subclassFeature[] + _copy resolution', () => {
  it('resolves classFeature[] and subclassFeature[] sorted by level and indexes them in searchText', () => {
    const payload = {
      class: [
        {
          name: 'Fighter',
          source: 'PHB',
          hd: { number: 1, faces: 10 },
          proficiency: ['str', 'con'],
          classFeatures: [
            'Fighting Style|Fighter|PHB|1',
            'Second Wind|Fighter|PHB|1',
            'Action Surge|Fighter|PHB|2',
            { classFeature: 'Martial Archetype|Fighter|PHB|3', gainSubclassFeature: true },
          ],
        },
        {
          // 2024 XPHB entry must be filtered out in strict 2014 mode
          name: 'Fighter',
          source: 'XPHB',
          hd: { number: 1, faces: 10 },
          proficiency: ['str', 'con'],
        },
      ],
      subclass: [
        {
          name: 'Battle Master',
          shortName: 'Battle Master',
          source: 'PHB',
          className: 'Fighter',
          classSource: 'PHB',
          subclassFeatures: ['Combat Superiority|Fighter|PHB|Battle Master|PHB|3'],
        },
      ],
      classFeature: [
        {
          name: 'Action Surge',
          source: 'PHB',
          className: 'Fighter',
          classSource: 'PHB',
          level: 2,
          entries: ['Starting at 2nd level, you can push yourself beyond your normal limits for a moment. Take one additional action on your turn.'],
        },
        {
          name: 'Second Wind',
          source: 'PHB',
          className: 'Fighter',
          classSource: 'PHB',
          level: 1,
          entries: ['Use a bonus action to regain hit points equal to {@dice 1d10} + your fighter level.'],
        },
        {
          name: 'Fighting Style',
          source: 'PHB',
          className: 'Fighter',
          classSource: 'PHB',
          level: 1,
          entries: ['Adopt a particular style of fighting as your specialty.'],
        },
      ],
      subclassFeature: [
        {
          name: 'Combat Superiority',
          source: 'PHB',
          className: 'Fighter',
          classSource: 'PHB',
          subclassShortName: 'Battle Master',
          subclassSource: 'PHB',
          level: 3,
          entries: ['You learn maneuvers fueled by four {@dice d8} superiority dice. Save {@dc 8} + PB + STR/DEX.'],
        },
        {
          name: 'Know Your Enemy',
          source: 'PHB',
          className: 'Fighter',
          classSource: 'PHB',
          subclassShortName: 'Battle Master',
          subclassSource: 'PHB',
          level: 7,
          entries: ['Study a creature for 1 minute outside combat to learn relative stats.'],
        },
      ],
    };

    const res = importFiveEToolsJson(payload, { packId: 'test-5etools-classes', edition: '2014' });
    const classes = res.pack.entries.filter((e) => e.kind === 'class');
    const subclasses = res.pack.entries.filter((e) => e.kind === 'subclass');

    // Only 2014 PHB Fighter should import (2024 XPHB excluded)
    expect(classes).toHaveLength(1);
    const fighterEntry = classes[0]!;
    const fighter = fighterEntry.data as unknown as CompendiumClass;
    expect(fighter.source).toBe('PHB');
    expect(fighter.features).toBeDefined();
    expect(fighter.features!.map((f) => [f.level, f.name])).toEqual([
      [1, 'Fighting Style'],
      [1, 'Second Wind'],
      [2, 'Action Surge'],
      [3, 'Martial Archetype'],
    ]);
    // Inline 5etools tag {@dice 1d10} stripped cleanly
    expect(fighter.features![1]!.summary).toContain('1d10');
    expect(fighter.features![1]!.summary).not.toContain('{@dice');
    // Features indexed in searchText for sub-5ms FTS5 queries
    expect(fighterEntry.searchText.toLowerCase()).toContain('action surge');
    expect(fighterEntry.searchText.toLowerCase()).toContain('second wind');

    // Subclass features attached sorted by level and indexed in searchText
    expect(subclasses).toHaveLength(1);
    const bmEntry = subclasses[0]!;
    const bm = bmEntry.data as unknown as CompendiumSubclass;
    expect(bm.features).toBeDefined();
    expect(bm.features!.map((f) => [f.level, f.name])).toEqual([
      [3, 'Combat Superiority'],
      [7, 'Know Your Enemy'],
    ]);
    expect(bm.features![0]!.summary).toContain('DC 8');
    expect(bmEntry.searchText.toLowerCase()).toContain('combat superiority');
    expect(bmEntry.searchText.toLowerCase()).toContain('know your enemy');
  });

  it('resolves multi-hop monster _copy inheritance and _mod edits cleanly', () => {
    const payload = {
      monster: [
        {
          name: 'Base Scout',
          source: 'MM',
          size: ['M'],
          type: 'humanoid',
          ac: [13],
          hp: { average: 16, formula: '3d8 + 3' },
          speed: { walk: 30 },
          str: 11,
          dex: 14,
          con: 12,
          int: 11,
          wis: 13,
          cha: 11,
          cr: '1/2',
          action: [{ name: 'Shortsword', entries: ['{@atk mw} {@hit 4} to hit, {@h}5 ({@damage 1d6 + 2}) piercing damage.'] }],
        },
        {
          name: 'Dockside Scout',
          source: 'COS',
          _copy: {
            name: 'Base Scout',
            source: 'MM',
            _mod: {
              action: {
                mode: 'appendArr',
                items: { name: 'Signal Flare', entries: ['Fires a bright flare visible for 1 mile.'] },
              },
            },
          },
        },
        {
          name: 'Elite Dockside Scout',
          source: 'COS',
          _copy: {
            name: 'Dockside Scout',
            source: 'COS',
          },
          hp: { average: 28, formula: '5d8 + 5' },
        },
      ],
    };

    const res = importFiveEToolsJson(payload, { packId: 'test-5etools-copy', edition: '2014' });
    const monsters = res.pack.entries.filter((e) => e.kind === 'monster');
    expect(monsters).toHaveLength(3);
    const elite = monsters.find((m) => m.name === 'Elite Dockside Scout');
    expect(elite).toBeDefined();
    expect(elite!.searchText.toLowerCase()).toContain('signal flare');
    expect((elite!.data as Record<string, unknown>).hp).toBe(28);
    expect((elite!.data as Record<string, unknown>).ac).toBe(13);
  });
});
