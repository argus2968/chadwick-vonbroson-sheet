import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_AUDIO_PREFS,
  getAudioPrefs,
  getAudioState,
  initAudio,
  isSoundOn,
  resetAudioFacadeForTests,
  setAudioPrefs,
  setSceneMoodStem,
  setSoundOn,
  sfx,
  subscribeSound,
} from '../src/index';

describe('minimal deferred audio facade', () => {
  beforeEach(() => {
    resetAudioFacadeForTests();
  });

  it('defaults ambient to 0 and never instantiates AudioContext', () => {
    const prefs = getAudioPrefs();
    expect(prefs).toEqual(DEFAULT_AUDIO_PREFS);
    expect(prefs.ambient).toBe(0);
    expect(prefs.master).toBe(70);
    expect(prefs.sfx).toBe(80);
    expect(prefs.muted).toBe(false);

    const snap = initAudio();
    expect(snap.initialized).toBe(true);
    expect(snap.prefs.ambient).toBe(0);
  });

  it('clamps bus preferences, updates mood stems, and notifies subscribers', () => {
    const updates: Array<{ master: number; ambient: number; mood: string }> = [];
    const unsub = subscribeSound((st) => {
      updates.push({ master: st.prefs.master, ambient: st.prefs.ambient, mood: st.activeMoodStem });
    });

    setAudioPrefs({ master: 120, sfx: -10, ambient: 35 });
    expect(getAudioPrefs()).toEqual({ master: 100, sfx: 0, ambient: 35, muted: false });

    setSceneMoodStem('combat');
    sfx('crit-boom', { level: 0.9 });
    expect(getAudioState().lastCue).toBe('crit-boom');
    expect(getAudioState().activeMoodStem).toBe('combat');

    setSoundOn(false);
    expect(isSoundOn()).toBe(false);
    setSoundOn(true);
    expect(isSoundOn()).toBe(true);

    unsub();
    setAudioPrefs({ ambient: 0 });
    expect(updates.length).toBe(4);
  });
});
