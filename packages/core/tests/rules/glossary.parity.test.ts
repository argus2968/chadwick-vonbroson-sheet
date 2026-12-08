/**
 * Parity of the ported glossary with the old sheet's `buildDynamicGlossary`.
 *
 * - On the 24 recorded cases that carry the full glossary: every entry's title, tag, plain and raw
 *   equals the old text after collapsing whitespace and decoding HTML entities.
 * - On all 161 cases: the hash of the glossary equals the recorded one. The hash is the fixture
 *   generator's (scripts/oracle/generate.mjs `sha`): the first 16 hex digits of the SHA-256 of
 *   JSON.stringify(glossary), so it also pins the order of the 80 keys and of the four fields.
 *
 * One mapping, for the one intended difference (docs/ARCHITECTURE.md, decision 1): the Bag of
 * Holding's weight in the title of 'bag-of-holding' is the sum of its items now (67 lb by
 * default), where the old sheet estimated it from a typed-in lump (65.5). Before comparing, the
 * new weight in that title is replaced by the old sheet's `bagEstWt` for the same case. Nothing
 * else is mapped.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { derive } from '../../src/character/engine';
import type { Derived } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { Character } from '../../src/character/model/types';
import { GLOSSARY_KEYS, buildGlossary } from '../../src/character/rules/glossary';
import type { Glossary } from '../../src/character/rules/glossary';
import { decodeEntities } from '../../src/character/rules/richtext';
import { loadFixtures } from '../oracleLoader';
import type { OracleCase } from '../oracleLoader';

const fixtures = loadFixtures();

/** scripts/oracle/generate.mjs line 180. */
const sha = (v: unknown) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);

const normalise = (text: string) => decodeEntities(text).replace(/\s+/g, ' ').trim();

const FIELDS = ['title', 'tag', 'plain', 'raw'] as const;

/** Weight of the Bag of Holding's contents in the new model, as the title prints it. */
function bagContents(character: Character, derived: Derived): number {
  const bag = character.items.find((i) => i.ck === 'bag-of-holding' && i.container);
  return derived.load.containers.find((x) => x.id === bag?.id)?.contents ?? 0;
}

/** The new glossary for a recorded case, with the bag weight in one title mapped to the old sheet's number. */
function portedGlossary(oc: OracleCase): { glossary: Glossary; bagNew: number; bagOld: unknown } {
  const character = migrateLegacyState(oc.state);
  const derived = derive(character);
  const glossary = buildGlossary(character, derived);
  const bagNew = bagContents(character, derived);
  const bagOld = oc.derived.bagEstWt;
  const entry = glossary['bag-of-holding']!;
  const mapped = entry.title.replace(`(~${bagNew} / 500 lb)`, `(~${bagOld} / 500 lb)`);
  glossary['bag-of-holding'] = { ...entry, title: mapped };
  return { glossary, bagNew, bagOld };
}

describe('glossary: parity with the old buildDynamicGlossary', () => {
  const withTexts = fixtures.cases.filter((c) => c.glossary);

  it('has 161 recorded cases, 24 of them with the full texts, 80 entries each', () => {
    expect(fixtures.cases).toHaveLength(161);
    expect(withTexts).toHaveLength(24);
    for (const oc of withTexts) expect(Object.keys(oc.glossary!), oc.name).toHaveLength(80);
  });

  it('keeps the 80 keys in the old order', () => {
    expect([...GLOSSARY_KEYS]).toEqual(Object.keys(fixtures.cases[0]!.glossary!));
  });

  it('the bag weight differs as documented on the default case: 67 lb now, 65.5 in the old sheet', () => {
    const { bagNew, bagOld } = portedGlossary(fixtures.cases[0]!);
    expect(bagNew).toBe(67);
    expect(bagOld).toBe(65.5);
    const character = migrateLegacyState(fixtures.cases[0]!.state);
    expect(buildGlossary(character, derive(character))['bag-of-holding']!.title).toBe('Bag of Holding (~67 / 500 lb)');
  });

  it.each(withTexts.map((c) => [c.name, c] as const))('texts: %s', (_name, oc) => {
    const { glossary } = portedGlossary(oc);
    const old = oc.glossary!;
    const mismatches: string[] = [];
    for (const key of Object.keys(old)) {
      const mine = glossary[key];
      if (!mine) {
        mismatches.push(`${key}: missing`);
        continue;
      }
      for (const field of FIELDS) {
        const expected = normalise(old[key]![field]);
        const actual = normalise(mine[field]);
        if (expected !== actual) mismatches.push(`${key}.${field}:\n  expected ${expected}\n  got      ${actual}`);
      }
    }
    for (const key of Object.keys(glossary)) if (!(key in old)) mismatches.push(`${key}: not in the old glossary`);
    expect(mismatches, `case "${oc.name}"`).toEqual([]);
  });

  it.each(fixtures.cases.map((c) => [c.name, c] as const))('hash: %s', (_name, oc) => {
    const { glossary } = portedGlossary(oc);
    // When the texts were recorded too, an exact comparison gives a readable failure before the hash does.
    if (oc.glossary) expect(glossary).toEqual(oc.glossary);
    expect(sha(glossary), `case "${oc.name}"`).toBe(oc.glossaryHash);
  });
});
