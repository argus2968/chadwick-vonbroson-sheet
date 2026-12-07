/**
 * The data behind panels J and L: previewCommand runs a command on a copy and never changes the
 * character; numberChanges names what a switch would change on the sheet; the level preview and
 * the Apply press agree, up and down.
 */
import { describe, expect, it } from 'vitest';
import { levelRoadmap, listRulings, previewCommand, previewLevel } from '../../src/engine';
import { makeDefaultCharacter } from '../../src/model/seed';
import { numberChanges, sheetNumbers } from '../../src/ui/panels/sheetNumbers';

describe('previewCommand', () => {
  it('returns the changed copy and leaves the character as it was', () => {
    const c = makeDefaultCharacter();
    const before = JSON.stringify(c);
    const p = previewCommand(c, 'setHouseRule', { id: 'maxHpPerLevel', on: false });
    expect(p.ok).toBe(true);
    expect(JSON.stringify(c)).toBe(before);
    if (p.ok) expect(p.character.vitals.maxHp).not.toBe(c.vitals.maxHp);
  });
  it('reports a refusal instead of throwing', () => {
    const p = previewCommand(makeDefaultCharacter(), 'setRodSegment', { index: 99 } as never);
    expect(p.ok).toBe(false);
  });
});

describe('what a switch changes on the sheet', () => {
  it('the max-HP house rule changes the hit point maximum', () => {
    const c = makeDefaultCharacter();
    const p = previewCommand(c, 'setHouseRule', { id: 'maxHpPerLevel', on: false });
    const ch = p.ok ? numberChanges(c, p.character) : [];
    expect(ch.map((x) => x.key)).toContain('hp-max');
    expect(ch.find((x) => x.key === 'hp-max')).toMatchObject({ from: '70' });
  });
  it('a situational ruling changes nothing at rest and the speed while incapacitated', () => {
    const c = makeDefaultCharacter();
    const rest = previewCommand(c, 'setRuling', { id: 'incapacitatedSetsSpeedZero', value: false });
    expect(rest.ok && numberChanges(c, rest.character)).toEqual([]);
    const inc = previewCommand(c, 'toggleCondition', { id: 'incapacitated' } as never);
    expect(inc.ok).toBe(true);
    if (!inc.ok) return;
    const flip = previewCommand(inc.character, 'setRuling', { id: 'incapacitatedSetsSpeedZero', value: false });
    const ch = flip.ok ? numberChanges(inc.character, flip.character) : [];
    expect(ch.find((x) => x.key === 'walk')).toMatchObject({ from: '0 ft', value: '30 ft' });
  });
  it('lists the numbers by label for any character', () => {
    const n = sheetNumbers(makeDefaultCharacter());
    expect(n.find((x) => x.key === 'ac')?.value).toBe('21');
    expect(new Set(n.map((x) => x.key)).size).toBe(n.length);
  });
  it('every ruling has its books text, page and the old sheet text', () => {
    for (const r of listRulings(makeDefaultCharacter())) {
      expect(r.title).toBeTruthy();
      expect(r.books).toBeTruthy();
      expect(r.source).toBeTruthy();
      expect(r.oldSheet).toBeTruthy();
      expect(r.value).toBe(r.defaultValue);
    }
  });
});

describe('levels: preview and apply agree, up and down', () => {
  it('the level 8 preview matches what applyLevel does, and going back to 7 restores it', () => {
    const c = makeDefaultCharacter();
    const rows = levelRoadmap(c);
    expect(rows.find((r) => r.current)?.level).toBe(c.level);
    const p = previewLevel(c, c.level + 1);
    expect(p.maxHp.to).toBeGreaterThan(p.maxHp.from);
    const up = previewCommand(c, 'applyLevel', { level: c.level + 1 });
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(up.character.level).toBe(c.level + 1);
    expect(up.character.vitals.maxHp).toBe(p.maxHp.to);
    expect(previewLevel(up.character, c.level).maxHp.to).toBe(c.vitals.maxHp);
    const down = previewCommand(up.character, 'applyLevel', { level: c.level });
    expect(down.ok && down.character.vitals.maxHp).toBe(c.vitals.maxHp);
  });
});
