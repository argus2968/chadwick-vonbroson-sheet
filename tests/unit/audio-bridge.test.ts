import { describe, expect, it } from 'vitest';
import { cuesFor, cutoffFor } from '../../src/ui/audio/bridge';
import { EMPTY_PLAY_STATE, type PlayEvent } from '../../src/ui/view/feedback';

const ev = (kind: PlayEvent['kind'], tags: PlayEvent['tags'] = {}): PlayEvent => ({ kind, at: 0, tags });

describe('audio bridge', () => {
  it('leaves events whose effect sequence already sounds silent here', () => {
    for (const k of ['critical-hit', 'attack-hit', 'attack-miss', 'damage-taken', 'dropped-to-zero', 'rest', 'condition-gained', 'healing'] as const) expect(cuesFor(ev(k))).toEqual([]);
  });
  it('gives the other events cues by meaning', () => {
    expect(cuesFor(ev('spell-cast')).length).toBeGreaterThan(0);
    expect(cuesFor(ev('death-save', { deathSave: 'success' }))[0]?.[0]).toBe('flap');
    expect(cuesFor(ev('death-save', { deathSave: 'two-failures' }))[0]?.[0]).toBe('thud');
  });
  it('closes the master low-pass by play state', () => {
    expect(cutoffFor(EMPTY_PLAY_STATE)).toBe(20000);
    expect(cutoffFor({ ...EMPTY_PLAY_STATE, hidden: true })).toBeLessThan(20000);
    expect(cutoffFor({ ...EMPTY_PLAY_STATE, hidden: true, atZero: true })).toBeLessThan(cutoffFor({ ...EMPTY_PLAY_STATE, hidden: true }));
  });
});
