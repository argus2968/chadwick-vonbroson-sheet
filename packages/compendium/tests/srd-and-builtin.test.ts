import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { combatantFromStatblock } from '@chadwick/core';
import type { MonsterStatblock } from '@chadwick/core';
import {
  BUILTIN_PLAYER_OPTIONS_PACK_ID,
  MAX_SUMMARY_CHARS,
  buildBuiltinPlayerOptionsPack,
  compendiumEntrySchema,
} from '@chadwick/compendium';
import { SRD51_PACK_ID, loadSrd51CorePack } from '@chadwick/compendium/srd-data';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..');

describe('SRD 5.1 Core Pack & 18-Book Built-In Player Options', () => {
  it('loads the complete offline SRD 5.1 Core Pack via @chadwick/compendium/srd-data', async () => {
    const bundle = await loadSrd51CorePack();
    expect(bundle.pack.id).toBe(SRD51_PACK_ID);
    expect(bundle.pack.sourceFormat).toBe('srd51');
    expect(bundle.pack.entryCount).toBe(bundle.entries.length);

    const byKind = new Map<string, typeof bundle.entries>();
    for (const entry of bundle.entries) {
      const parsed = compendiumEntrySchema.safeParse(entry);
      expect(parsed.success, `Invalid entry ${entry.kind}:${entry.id}`).toBe(true);
      expect(entry.summary.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
      const list = byKind.get(entry.kind) ?? [];
      list.push(entry);
      byKind.set(entry.kind, list);
    }

    const monsters = byKind.get('monster') ?? [];
    const spells = byKind.get('spell') ?? [];
    const items = byKind.get('item') ?? [];
    const conditions = byKind.get('condition') ?? [];
    const rules = byKind.get('rule') ?? [];

    expect(monsters.length).toBeGreaterThanOrEqual(320);
    expect(spells.length).toBeGreaterThanOrEqual(319);
    expect(items.length).toBeGreaterThanOrEqual(500);
    expect(conditions.length).toBeGreaterThanOrEqual(15);
    expect(rules.length).toBeGreaterThanOrEqual(35);

    // Verify Goblin -> Tarrasque CR range and key statblock integrity
    const goblin = monsters.find((m) => m.id === 'goblin');
    const tarrasque = monsters.find((m) => m.id === 'tarrasque');
    const dragon = monsters.find((m) => m.id === 'adult-red-dragon');
    const mage = monsters.find((m) => m.id === 'mage');

    expect(goblin?.cr).toBe(0.25);
    expect(tarrasque?.cr).toBe(30);
    expect(dragon?.cr).toBe(17);
    expect((dragon?.data as unknown as MonsterStatblock).legendaryActions?.actions.length).toBeGreaterThanOrEqual(3);
    expect((mage?.data as unknown as MonsterStatblock).spellcasting?.saveDc).toBe(14);

    // Every single SRD monster must instantiate cleanly into @chadwick/core Combatant
    for (const m of monsters) {
      const combatant = combatantFromStatblock(m.data as unknown as MonsterStatblock);
      expect(combatant.name).toBe(m.name);
      expect(combatant.maxHp).toBeGreaterThanOrEqual(1);
      expect(combatant.ac.total).toBeGreaterThanOrEqual(1);
    }

    // Verify spells span full Levels 0 through 9
    const levels = new Set(spells.map((s) => s.spellLevel));
    for (let lv = 0; lv <= 9; lv++) {
      expect(levels.has(lv), `Missing SRD spell level ${lv}`).toBe(true);
    }
    const fireball = spells.find((s) => s.id === 'fireball');
    expect(fireball?.spellLevel).toBe(3);
    expect(fireball?.school).toBe('evocation');
    expect(fireball?.classTags).toContain('wizard');
    expect(fireball?.classTags).toContain('sorcerer');
  });

  it('programmatically indexes the 18-book built-in player options from @chadwick/core', () => {
    const bundle = buildBuiltinPlayerOptionsPack();
    expect(bundle.pack.id).toBe(BUILTIN_PLAYER_OPTIONS_PACK_ID);
    expect(bundle.pack.sourceFormat).toBe('builtin');
    expect(bundle.pack.entryCount).toBe(bundle.entries.length);

    const countKind = (kind: string) => bundle.entries.filter((e) => e.kind === kind).length;

    expect(countKind('class')).toBe(13);
    expect(countKind('subclass')).toBeGreaterThanOrEqual(100);
    expect(countKind('race')).toBeGreaterThanOrEqual(50);
    expect(countKind('background')).toBeGreaterThanOrEqual(34);
    expect(countKind('feat')).toBeGreaterThanOrEqual(48);
    expect(countKind('spell')).toBeGreaterThanOrEqual(110);
    expect(countKind('fighting_style')).toBeGreaterThanOrEqual(12);
    expect(countKind('invocation')).toBeGreaterThanOrEqual(15);
    expect(countKind('metamagic')).toBeGreaterThanOrEqual(10);
    expect(countKind('infusion')).toBeGreaterThanOrEqual(9);
    expect(countKind('condition')).toBeGreaterThanOrEqual(14);
    expect(countKind('rule')).toBeGreaterThanOrEqual(20);

    // Verify class roadmaps were indexed (using cls.id key)
    const rogue = bundle.entries.find((e) => e.kind === 'class' && e.id === 'rogue');
    expect(rogue).toBeDefined();
    expect((rogue?.data.features as unknown[])?.length).toBeGreaterThan(5);
  });

  it('enforces the critical bundle-size guardrail: root @chadwick/compendium never imports SRD JSON or src/srd/data', () => {
    const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8')) as {
      exports: Record<string, unknown>;
    };
    expect(pkgJson.exports['./srd-data']).toBeDefined();

    // Recursively walk all relative imports reachable from packages/compendium/src/index.ts
    const visited = new Set<string>();
    const queue = [resolve(pkgRoot, 'src/index.ts')];
    const importRe = /(?:from|import\s*\()\s*['"]([^'"]+)['"]/g;

    while (queue.length > 0) {
      const file = queue.pop()!;
      if (visited.has(file)) continue;
      visited.add(file);
      const src = readFileSync(file, 'utf8');

      expect(src, `${file} must NOT reference packages/compendium/data JSON`).not.toMatch(/data\/srd51-.*\.json/);
      expect(src, `${file} must NOT import ./srd/data`).not.toMatch(/['"][./]*srd\/data(?:\.ts|\.js)?['"]/);

      let m: RegExpExecArray | null;
      while ((m = importRe.exec(src)) !== null) {
        const spec = m[1]!;
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(file), spec);
        const candidates = [base, `${base}.ts`, resolve(base, 'index.ts')];
        for (const c of candidates) {
          try {
            readFileSync(c, 'utf8');
            queue.push(c);
            break;
          } catch {
            // Try next candidate
          }
        }
      }
    }

    expect(visited.size).toBeGreaterThanOrEqual(6);
  });
});
