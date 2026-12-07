/**
 * A tiny Web Audio synth: six cues made from noise and one oscillator, no assets, no network.
 * Sound is off by default; the choice is kept in localStorage. The AudioContext is only created
 * after a real user gesture, so nothing can play before one.
 */
export type Cue = 'click' | 'clack' | 'thud' | 'flap' | 'tear' | 'slash';
export const CUES: readonly Cue[] = ['click', 'clack', 'thud', 'flap', 'tear', 'slash'];

const KEY = 'fx.sound.v1';
let enabled = false;
try {
  enabled = typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1';
} catch {
  enabled = false;
}
let gestured = false;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** Low-pass on the master bus: open in normal play, closed down by play state (Hidden, at 0 HP). */
let tone_: BiquadFilterNode | null = null;
let toneHz = 20000;
let noiseBuf: AudioBuffer | null = null;
const subs = new Set<() => void>();

function unlock(): void {
  gestured = true;
  if (enabled) ensure();
}
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) window.addEventListener(ev, unlock, { capture: true, passive: true });
}

function ensure(): AudioContext | null {
  if (!gestured || !enabled) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.55;
      tone_ = ctx.createBiquadFilter();
      tone_.type = 'lowpass';
      tone_.Q.value = 0.7;
      tone_.frequency.value = toneHz;
      master.connect(tone_).connect(ctx.destination);
      // two seconds of white noise, shared by every cue
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export const isSoundOn = (): boolean => enabled;
export function setSoundOn(on: boolean): void {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* not saved */
  }
  if (on) ensure();
  subs.forEach((f) => f());
}
/**
 * State input: the master bus's low-pass cutoff in Hz (20000 = open). Glides over `glideMs` so a
 * change of play state never clicks. Kept when the AudioContext does not exist yet.
 */
export function setMasterCutoff(hz: number, glideMs = 240): void {
  toneHz = Math.max(200, Math.min(20000, hz));
  if (!ctx || !tone_) return;
  const t = ctx.currentTime;
  tone_.frequency.cancelScheduledValues(t);
  tone_.frequency.setValueAtTime(tone_.frequency.value, t);
  tone_.frequency.exponentialRampToValueAtTime(toneHz, t + glideMs / 1000);
}
export function subscribeSound(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

interface Burst {
  /** seconds after the cue starts */
  at?: number;
  dur: number;
  gain: number;
  type: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
  /** stepped amplitude flutter, per second (paper fibres letting go) */
  crackle?: number;
}
function burst(c: AudioContext, out: AudioNode, t0: number, b: Burst): void {
  if (!noiseBuf) return;
  const t = t0 + (b.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const filt = c.createBiquadFilter();
  filt.type = b.type;
  filt.Q.value = b.q ?? 0.9;
  filt.frequency.setValueAtTime(b.f0, t);
  if (b.f1) filt.frequency.exponentialRampToValueAtTime(b.f1, t + b.dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(b.gain, t + Math.min(0.004, b.dur / 4));
  if (b.crackle) {
    const n = Math.floor(b.dur * b.crackle);
    for (let i = 1; i < n; i++) g.gain.setValueAtTime(b.gain * (0.25 + Math.random() * 0.75) * (1 - i / n) ** 0.6, t + (i * b.dur) / n);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + b.dur);
  src.connect(filt).connect(g).connect(out);
  src.start(t, Math.random() * 1.5, b.dur + 0.02);
}
function tone(c: AudioContext, out: AudioNode, t0: number, o: { at?: number; dur: number; gain: number; f0: number; f1: number; type?: OscillatorType }): void {
  const t = t0 + (o.at ?? 0);
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f0, t);
  osc.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  const g = c.createGain();
  g.gain.setValueAtTime(o.gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

/** Play a cue, `delayMs` from now. Does nothing while sound is off or before the first user gesture. */
export function playCue(cue: Cue, delayMs = 0, level = 1): void {
  const c = ensure();
  if (!c || !master) return;
  const out = c.createGain();
  out.gain.value = level;
  out.connect(master);
  const t = c.currentTime + Math.max(0, delayMs) / 1000 + 0.004;
  const v = 0.94 + Math.random() * 0.12; // no two presses sound the same
  switch (cue) {
    case 'click': // a switch: the contact, then the body
      burst(c, out, t, { dur: 0.012, gain: 0.5, type: 'highpass', f0: 3200 * v });
      tone(c, out, t, { dur: 0.03, gain: 0.16, f0: 1500 * v, f1: 700, type: 'square' });
      break;
    case 'clack': // a key bottoming out
      burst(c, out, t, { dur: 0.03, gain: 0.55, type: 'bandpass', f0: 1700 * v, q: 1.4 });
      tone(c, out, t, { dur: 0.05, gain: 0.3, f0: 210 * v, f1: 110 });
      break;
    case 'thud': // a rubber stamp: the block, then the slap of the paper
      tone(c, out, t, { dur: 0.17, gain: 0.85, f0: 138 * v, f1: 42 });
      burst(c, out, t, { dur: 0.05, gain: 0.4, type: 'lowpass', f0: 900 });
      burst(c, out, t, { at: 0.012, dur: 0.02, gain: 0.22, type: 'highpass', f0: 2400 });
      break;
    case 'flap': // a split-flap leaf: two ticks and a knock
      burst(c, out, t, { dur: 0.01, gain: 0.42, type: 'bandpass', f0: 3300 * v, q: 2 });
      burst(c, out, t, { at: 0.026, dur: 0.012, gain: 0.5, type: 'bandpass', f0: 2500 * v, q: 2 });
      tone(c, out, t, { at: 0.026, dur: 0.035, gain: 0.14, f0: 420 * v, f1: 260, type: 'triangle' });
      break;
    case 'tear': // paper tearing: a rising, crackling rip
      burst(c, out, t, { dur: 0.26, gain: 0.5, type: 'bandpass', f0: 900 * v, f1: 4200, q: 0.8, crackle: 190 });
      burst(c, out, t, { dur: 0.24, gain: 0.2, type: 'highpass', f0: 5200, crackle: 260 });
      break;
    case 'slash': // a blade through air: a fast falling hiss with a hard front
      burst(c, out, t, { dur: 0.14, gain: 0.6, type: 'bandpass', f0: 6200 * v, f1: 620, q: 1.1 });
      burst(c, out, t, { dur: 0.016, gain: 0.35, type: 'highpass', f0: 4200 });
      break;
  }
}
