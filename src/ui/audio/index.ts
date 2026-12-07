import { useSyncExternalStore } from 'react';
import {
  clearCustomSample,
  getLoadedSamples,
  isSoundOn,
  loadCustomSample,
  playCue,
  setSoundOn,
  subscribeSound,
  type Cue,
} from './synth';

export {
  CUES,
  SAMPLE_SLOTS,
  bumpCombo,
  clearCustomSample,
  duckAmbient,
  getLoadedSamples,
  isSoundOn,
  loadCustomSample,
  playCue,
  resetCombo,
  setBusLevels,
  setMasterCutoff,
  setSoundOn,
  subscribeSound,
  type Cue,
} from './synth';
export { connectAudio, cuesFor, cutoffFor } from './bridge';

const EMPTY_SAMPLES: Partial<Record<Cue, string>> = {};

/**
 * One global sound hook backed by the 3-bus audio engine.
 */
export function useSound(): {
  on: boolean;
  toggle(): void;
  set(on: boolean): void;
  play(cue: Cue, delayMs?: number, level?: number, pitchStep?: number): void;
  samples: Partial<Record<Cue, string>>;
  loadSample(cue: Cue, file: File): Promise<boolean>;
  clearSample(cue: Cue): void;
} {
  const on = useSyncExternalStore(subscribeSound, isSoundOn, () => false);
  const samples = useSyncExternalStore(subscribeSound, getLoadedSamples, () => EMPTY_SAMPLES);
  return {
    on,
    toggle: () => setSoundOn(!isSoundOn()),
    set: setSoundOn,
    play: playCue,
    samples,
    loadSample: loadCustomSample,
    clearSample: clearCustomSample,
  };
}

export const sfx = playCue;
export const setSound = setSoundOn;
