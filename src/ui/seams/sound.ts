/**
 * SEAM: the sheet's sounds. It is the audio library (src/ui/audio, built separately): a small Web
 * Audio synth, off by default and silent before the first gesture. `sfx(cue, delayMs)` plays one
 * cue; `setSound(on)` is the switch (the sheet keeps its own copy of it in prefs.ts). Effect
 * sequences fired through seams/fx.ts play their own cues, so those call sites do not call sfx.
 */
export { sfx, setSound, type Cue } from '../audio';
