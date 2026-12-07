import { useSyncExternalStore } from 'react';
import { isSoundOn, playCue, setSoundOn, subscribeSound, type Cue } from './synth';

export { CUES, isSoundOn, playCue, setMasterCutoff, setSoundOn, type Cue } from './synth';
export { connectAudio, cuesFor, cutoffFor } from './bridge';

/**
 * One global sound switch (off by default, remembered in localStorage) and the cue player.
 *   const sound = useSound();  sound.play('click');  sound.toggle();
 */
export function useSound(): { on: boolean; toggle(): void; set(on: boolean): void; play(cue: Cue, delayMs?: number, level?: number): void } {
  const on = useSyncExternalStore(subscribeSound, isSoundOn, () => false);
  return { on, toggle: () => setSoundOn(!isSoundOn()), set: setSoundOn, play: playCue };
}

/** The names the sheet's sound seam uses: `export { sfx, setSound, type Cue } from '../audio'`. */
export const sfx = playCue;
export const setSound = setSoundOn;
