/**
 * 3-Bus Reactive Web Audio Engine:
 *   - Master Bus (with state-reactive low-pass cutoff for Hidden / Low HP / 0 HP)
 *   - SFX & Foley Bus (zero-latency sample buffer playback OR crisp procedural foley fallback)
 *   - Ambient / Stems Bus (opt-in warm tabletop/room texture or user-dropped stems, sidechain-ducked on crits)
 *
 * Supports custom ElevenLabs / WAV / MP3 sample overrides per cue slot with +-4% micro-pitch
 * variation and ascending pentatonic pitch climbs for turn combos and BG3-style modifier additions.
 */
export type Cue =
  | 'click'
  | 'clack'
  | 'thud'
  | 'flap'
  | 'tear'
  | 'slash'
  | 'card-lift'
  | 'card-play'
  | 'mod-tick'
  | 'deflect'
  | 'crit-boom'
  | 'turn-bell'
  | 'die-bounce'
  | 'blade-steel'
  | 'thunder-crack'
  | 'flame-whoosh'
  | 'psychic-warp'
  | 'heal-chime'
  | 'page-turn'
  | 'coin'
  | 'scroll';

export const CUES: readonly Cue[] = [
  'click',
  'clack',
  'thud',
  'flap',
  'tear',
  'slash',
  'card-lift',
  'card-play',
  'mod-tick',
  'deflect',
  'crit-boom',
  'turn-bell',
  'die-bounce',
  'blade-steel',
  'thunder-crack',
  'flame-whoosh',
  'psychic-warp',
  'heal-chime',
  'page-turn',
  'coin',
  'scroll',
];

export const SAMPLE_SLOTS: readonly { cue: Cue; label: string; hint: string }[] = [
  { cue: 'card-lift', label: 'Card Lift', hint: 'Soft cardstock flick' },
  { cue: 'card-play', label: 'Card Play', hint: 'Weighted card snap onto mat' },
  { cue: 'click', label: 'Switch Click', hint: 'Tactile toggle snap' },
  { cue: 'flap', label: 'Dice / Flap', hint: 'Split-flap / die rattle' },
  { cue: 'mod-tick', label: 'Modifier Chime', hint: 'Ascending +bonus tick' },
  { cue: 'thud', label: 'Stamp Hit', hint: 'Heavy rubber ink stamp' },
  { cue: 'crit-boom', label: 'Critical Impact', hint: 'Finishing splash hit' },
  { cue: 'slash', label: 'Damage Slash', hint: 'Blade / elemental cut' },
  { cue: 'deflect', label: 'Shield Deflect', hint: 'Ward / block ring' },
  { cue: 'turn-bell', label: 'Turn Chime', hint: 'Turn handoff tone' },
];

/** Pentatonic scale ratios for musical modifier ticks & combo climbs (D minor / Dorian feel). */
const PENTATONIC = [1, 1.122, 1.189, 1.335, 1.498, 1.682, 1.782, 2.0];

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
let sfxBus: GainNode | null = null;
let reverbSend: GainNode | null = null;
let ambientBus: GainNode | null = null;
let ambientDuck: GainNode | null = null;
let tone_: BiquadFilterNode | null = null;
let toneHz = 20000;
let noiseBuf: AudioBuffer | null = null;
let ambientRunning = false;
let ambientSource: AudioBufferSourceNode | null = null;

let masterLevel = 0.75;
let sfxLevel = 0.9;
let ambientLevel = 0;

/** Combo escalation counter (resets on idle > 5s or New Turn). */
let comboStep = 0;
let comboTimer: number | null = null;

/** User-loaded custom samples (e.g. ElevenLabs MP3/WAV packs). */
const customSamples = new Map<Cue, { name: string; buffer: AudioBuffer }>();
let cachedSamples: Partial<Record<Cue, string>> = {};
const subs = new Set<() => void>();

function rebuildSampleSnapshot(): void {
  const next: Partial<Record<Cue, string>> = {};
  for (const [k, v] of customSamples) next[k] = v.name;
  cachedSamples = next;
}

function notify(): void {
  subs.forEach((f) => f());
}

function unlock(): void {
  gestured = true;
  if (enabled) ensure();
}
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }
}

/** Synthesize a crisp 0.42s warm wood/stone room impulse response (zero external audio files). */
function createRoomIR(c: AudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 0.42);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 3.1);
      d[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
  }
  return buf;
}

function ensureContext(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = masterLevel * 0.72;
      tone_ = ctx.createBiquadFilter();
      tone_.type = 'lowpass';
      tone_.Q.value = 0.7;
      tone_.frequency.value = toneHz;

      sfxBus = ctx.createGain();
      sfxBus.gain.value = sfxLevel;

      // Subtle parallel algorithmic chamber reverb for physical weight on Grimoire / Vellum / Dark
      try {
        const conv = ctx.createConvolver();
        conv.buffer = createRoomIR(ctx);
        const revLp = ctx.createBiquadFilter();
        revLp.type = 'lowpass';
        revLp.frequency.value = 2800;
        reverbSend = ctx.createGain();
        reverbSend.gain.value = 0.22;
        sfxBus.connect(reverbSend).connect(conv).connect(revLp).connect(master);
      } catch {
        reverbSend = null;
      }

      ambientDuck = ctx.createGain();
      ambientDuck.gain.value = 1;
      ambientBus = ctx.createGain();
      ambientBus.gain.value = ambientLevel * 0.25;

      sfxBus.connect(master);
      ambientBus.connect(ambientDuck).connect(master);
      master.connect(tone_).connect(ctx.destination);

      // Shared 2s white noise buffer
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

function ensure(): AudioContext | null {
  if (!gestured || !enabled) return null;
  const c = ensureContext();
  if (c) syncAmbient();
  return c;
}

function syncAmbient(): void {
  if (!ctx || !ambientBus || !noiseBuf) return;
  if (enabled && ambientLevel > 0.01 && !ambientRunning) {
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 55;
      src.connect(lp).connect(hp).connect(ambientBus);
      src.start();
      ambientSource = src;
      ambientRunning = true;
    } catch {
      ambientRunning = false;
    }
  } else if ((!enabled || ambientLevel <= 0.01) && ambientRunning) {
    try {
      ambientSource?.stop();
      ambientSource?.disconnect();
    } catch {
      /* already stopped */
    }
    ambientSource = null;
    ambientRunning = false;
  }
}

export const isSoundOn = (): boolean => enabled;

export function setSoundOn(on: boolean): void {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) ensure();
  else syncAmbient();
  notify();
}

export function setBusLevels(m: number, sfx: number, amb: number): void {
  masterLevel = Math.max(0, Math.min(1, m));
  sfxLevel = Math.max(0, Math.min(1, sfx));
  ambientLevel = Math.max(0, Math.min(1, amb));
  if (ctx && master && sfxBus && ambientBus) {
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(masterLevel * 0.72, t, 0.03);
    sfxBus.gain.setTargetAtTime(sfxLevel, t, 0.03);
    ambientBus.gain.setTargetAtTime(ambientLevel * 0.25, t, 0.08);
    syncAmbient();
  }
}

/** Sidechain duck ambient bus briefly so big impacts (crits, shield blocks) cut through clean. */
export function duckAmbient(durationMs = 220, dropDb = 0.35): void {
  if (!ctx || !ambientDuck) return;
  const t = ctx.currentTime;
  ambientDuck.gain.cancelScheduledValues(t);
  ambientDuck.gain.setValueAtTime(ambientDuck.gain.value, t);
  ambientDuck.gain.linearRampToValueAtTime(dropDb, t + 0.015);
  ambientDuck.gain.exponentialRampToValueAtTime(1, t + durationMs / 1000);
}

export function resetCombo(): void {
  comboStep = 0;
  if (comboTimer !== null) {
    window.clearTimeout(comboTimer);
    comboTimer = null;
  }
}

export function bumpCombo(): number {
  const step = Math.min(comboStep, PENTATONIC.length - 1);
  comboStep = Math.min(comboStep + 1, PENTATONIC.length - 1);
  if (typeof window !== 'undefined') {
    if (comboTimer !== null) window.clearTimeout(comboTimer);
    comboTimer = window.setTimeout(() => {
      comboStep = 0;
      comboTimer = null;
    }, 6500);
  }
  return step;
}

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

/** Decode and register a user-uploaded ElevenLabs / WAV / MP3 sample for a cue slot. */
export async function loadCustomSample(cue: Cue, file: File): Promise<boolean> {
  gestured = true;
  const c = ensureContext();
  if (!c) return false;
  try {
    const arr = await file.arrayBuffer();
    const buf = await c.decodeAudioData(arr);
    customSamples.set(cue, { name: file.name, buffer: buf });
    rebuildSampleSnapshot();
    notify();
    return true;
  } catch {
    return false;
  }
}

export function clearCustomSample(cue: Cue): void {
  customSamples.delete(cue);
  rebuildSampleSnapshot();
  notify();
}

export function getLoadedSamples(): Partial<Record<Cue, string>> {
  return cachedSamples;
}

interface Burst {
  at?: number;
  dur: number;
  gain: number;
  type: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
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
    for (let i = 1; i < n; i++) {
      g.gain.setValueAtTime(b.gain * (0.25 + Math.random() * 0.75) * (1 - i / n) ** 0.6, t + (i * b.dur) / n);
    }
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + b.dur);
  src.connect(filt).connect(g).connect(out);
  src.start(t, Math.random() * 1.5, b.dur + 0.02);
}

function tone(
  c: AudioContext,
  out: AudioNode,
  t0: number,
  o: { at?: number; dur: number; gain: number; f0: number; f1: number; type?: OscillatorType },
): void {
  const t = t0 + (o.at ?? 0);
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f0, t);
  osc.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.gain, t + Math.min(0.005, o.dur / 5));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

/** Play a cue (`delayMs` from now). Supports optional musical `pitchStep` (0..7) for combo climbs & modifier ticks. */
export function playCue(cue: Cue, delayMs = 0, level = 1, pitchStep?: number): void {
  const c = ensure();
  if (!c || !sfxBus) return;
  const out = c.createGain();
  out.gain.value = level;
  out.connect(sfxBus);
  const t = c.currentTime + Math.max(0, delayMs) / 1000 + 0.004;
  const jitter = 0.96 + Math.random() * 0.08; // +-4% natural variance
  const scale = pitchStep !== undefined ? PENTATONIC[Math.max(0, Math.min(PENTATONIC.length - 1, pitchStep))]! : 1;

  // Prefer user-dropped ElevenLabs / custom sample if loaded for this cue
  const sample = customSamples.get(cue);
  if (sample) {
    const src = c.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.value = jitter * scale;
    src.connect(out);
    src.start(t);
    if (cue === 'crit-boom' || cue === 'deflect') duckAmbient(260);
    return;
  }

  // Tune chamber wetness subtly to skin acoustics (reverberant stone on Grimoire/Vellum, crisp dry studio on Paper)
  if (reverbSend && typeof document !== 'undefined') {
    const th = document.documentElement.dataset.theme;
    reverbSend.gain.setTargetAtTime(th === 'grimoire' || th === 'vellum' ? 0.26 : th === 'dark' ? 0.16 : 0.08, t, 0.02);
  }

  const v = jitter * scale;
  switch (cue) {
    case 'click':
      burst(c, out, t, { dur: 0.012, gain: 0.45, type: 'highpass', f0: 3200 * v });
      tone(c, out, t, { dur: 0.028, gain: 0.14, f0: 1480 * v, f1: 720 * scale, type: 'triangle' });
      break;
    case 'clack':
      burst(c, out, t, { dur: 0.028, gain: 0.5, type: 'bandpass', f0: 1700 * v, q: 1.4 });
      tone(c, out, t, { dur: 0.045, gain: 0.28, f0: 220 * v, f1: 115 * scale });
      break;
    case 'die-bounce': {
      // Physical-modeled polyhedral die impact on leather/wood mat (skin-aware material resonance!)
      const th = typeof document !== 'undefined' ? document.documentElement.dataset.theme : 'paper';
      const metal = th === 'grimoire' || th === 'dark';
      burst(c, out, t, { dur: 0.014, gain: 0.48, type: 'bandpass', f0: (metal ? 2900 : 1950) * v, q: 2.2 });
      tone(c, out, t, { dur: 0.032, gain: 0.3, f0: (metal ? 320 : 210) * v, f1: 95, type: 'triangle' });
      if (metal) {
        // Subtle brass/obsidian clink overtone
        tone(c, out, t, { dur: 0.055, gain: 0.11, f0: 2420 * jitter, f1: 2380 * jitter, type: 'sine' });
        tone(c, out, t, { dur: 0.04, gain: 0.07, f0: 3860 * jitter, f1: 3810 * jitter, type: 'sine' });
      }
      break;
    }
    case 'blade-steel':
      // Metallic rapier draw + crisp steel harmonic shimmer
      burst(c, out, t, { dur: 0.12, gain: 0.48, type: 'bandpass', f0: 5400 * v, f1: 1100, q: 1.6 });
      tone(c, out, t, { dur: 0.18, gain: 0.16, f0: 2180 * v, f1: 2340 * v, type: 'sine' });
      tone(c, out, t, { dur: 0.14, gain: 0.1, f0: 3420 * v, f1: 3180 * v, type: 'triangle' });
      break;
    case 'thunder-crack':
      // Booming Blade: sub-bass compression + sharp electric crackle burst
      duckAmbient(240, 0.35);
      tone(c, out, t, { dur: 0.34, gain: 0.72, f0: 142 * jitter, f1: 38, type: 'sine' });
      burst(c, out, t, { dur: 0.22, gain: 0.56, type: 'bandpass', f0: 3400 * v, f1: 420, q: 0.9, crackle: 160 });
      burst(c, out, t, { at: 0.015, dur: 0.07, gain: 0.42, type: 'highpass', f0: 4200, crackle: 220 });
      break;
    case 'flame-whoosh':
      // Green-Flame Blade: rushing fire bloom + rising ember crackle
      burst(c, out, t, { dur: 0.28, gain: 0.52, type: 'bandpass', f0: 420 * v, f1: 1850 * v, q: 0.8 });
      burst(c, out, t, { at: 0.06, dur: 0.24, gain: 0.28, type: 'highpass', f0: 2800, crackle: 150 });
      tone(c, out, t, { dur: 0.18, gain: 0.22, f0: 190 * jitter, f1: 92, type: 'triangle' });
      break;
    case 'psychic-warp':
      // Mind Sliver: detuned glassy harmonic pulse + inward vacuum sweep
      tone(c, out, t, { dur: 0.28, gain: 0.22, f0: 740 * v, f1: 520 * v, type: 'sine' });
      tone(c, out, t, { dur: 0.28, gain: 0.18, f0: 758 * v, f1: 504 * v, type: 'sine' });
      burst(c, out, t, { dur: 0.16, gain: 0.26, type: 'bandpass', f0: 1800, f1: 4600, q: 2.4 });
      break;
    case 'heal-chime':
      // Warm radiant major-9th bell arpeggio
      tone(c, out, t, { dur: 0.34, gain: 0.22, f0: 523.25 * jitter, f1: 523.25 * jitter, type: 'triangle' });
      tone(c, out, t, { at: 0.045, dur: 0.32, gain: 0.18, f0: 659.25 * jitter, f1: 659.25 * jitter, type: 'sine' });
      tone(c, out, t, { at: 0.09, dur: 0.34, gain: 0.16, f0: 783.99 * jitter, f1: 783.99 * jitter, type: 'sine' });
      tone(c, out, t, { at: 0.135, dur: 0.38, gain: 0.12, f0: 1174.66 * jitter, f1: 1174.66 * jitter, type: 'sine' });
      break;
    case 'page-turn':
      // Crisp vellum / folio page turn for Codex navigation
      burst(c, out, t, { dur: 0.095, gain: 0.24, type: 'bandpass', f0: 1600 * v, f1: 3800 * v, q: 1.0 });
      burst(c, out, t, { at: 0.04, dur: 0.045, gain: 0.16, type: 'highpass', f0: 3200 });
      break;
    case 'coin':
      // Minted metallic gold/silver coin clink with shimmering inharmonic ring
      tone(c, out, t, { dur: 0.16, gain: 0.18, f0: 3120 * v, f1: 3110 * v, type: 'sine' });
      tone(c, out, t, { at: 0.008, dur: 0.14, gain: 0.13, f0: 4780 * jitter, f1: 4740 * jitter, type: 'sine' });
      tone(c, out, t, { at: 0.022, dur: 0.11, gain: 0.08, f0: 6820 * jitter, f1: 6780 * jitter, type: 'triangle' });
      burst(c, out, t, { dur: 0.01, gain: 0.28, type: 'highpass', f0: 5400 });
      break;
    case 'scroll':
      // Soft calfskin/parchment codex unfurl
      burst(c, out, t, { dur: 0.14, gain: 0.22, type: 'bandpass', f0: 980 * v, f1: 2600 * v, q: 0.9 });
      burst(c, out, t, { at: 0.055, dur: 0.08, gain: 0.14, type: 'bandpass', f0: 2100 * v, f1: 3600 * v, q: 1.1 });
      break;
    case 'thud':
      tone(c, out, t, { dur: 0.17, gain: 0.82, f0: 138 * v, f1: 42 });
      burst(c, out, t, { dur: 0.05, gain: 0.4, type: 'lowpass', f0: 900 });
      burst(c, out, t, { at: 0.012, dur: 0.02, gain: 0.22, type: 'highpass', f0: 2400 });
      break;
    case 'flap':
      burst(c, out, t, { dur: 0.01, gain: 0.4, type: 'bandpass', f0: 3300 * v, q: 2 });
      burst(c, out, t, { at: 0.026, dur: 0.012, gain: 0.48, type: 'bandpass', f0: 2500 * v, q: 2 });
      tone(c, out, t, { at: 0.026, dur: 0.035, gain: 0.14, f0: 440 * v, f1: 280 * scale, type: 'triangle' });
      break;
    case 'tear':
      burst(c, out, t, { dur: 0.24, gain: 0.46, type: 'bandpass', f0: 900 * v, f1: 4200, q: 0.8, crackle: 185 });
      burst(c, out, t, { dur: 0.22, gain: 0.18, type: 'highpass', f0: 5200, crackle: 240 });
      break;
    case 'slash':
      burst(c, out, t, { dur: 0.14, gain: 0.58, type: 'bandpass', f0: 6000 * v, f1: 580, q: 1.1 });
      burst(c, out, t, { dur: 0.018, gain: 0.36, type: 'highpass', f0: 4200 });
      tone(c, out, t, { dur: 0.09, gain: 0.22, f0: 290 * v, f1: 92, type: 'sawtooth' });
      break;
    case 'card-lift':
      burst(c, out, t, { dur: 0.024, gain: 0.16, type: 'bandpass', f0: 2400 * v, f1: 4400 * v, q: 1.3 });
      break;
    case 'card-play':
      burst(c, out, t, { dur: 0.048, gain: 0.36, type: 'bandpass', f0: 1400 * v, f1: 3600 * v, q: 1.1 });
      tone(c, out, t, { at: 0.02, dur: 0.085, gain: 0.38, f0: 196 * v, f1: 82, type: 'triangle' });
      break;
    case 'mod-tick': {
      // Crisp BG3-style ascending harmonic chime on D-pentatonic
      const root = 587.33 * v; // D5 base
      tone(c, out, t, { dur: 0.12, gain: 0.24, f0: root, f1: root * 1.005, type: 'triangle' });
      tone(c, out, t, { dur: 0.07, gain: 0.11, f0: root * 2, f1: root * 2, type: 'sine' });
      burst(c, out, t, { dur: 0.008, gain: 0.18, type: 'highpass', f0: 4600 });
      break;
    }
    case 'deflect':
      duckAmbient(240);
      // Resonant crystalline Abjuration ward ring + bronze overtone
      tone(c, out, t, { dur: 0.36, gain: 0.32, f0: 659.25 * v, f1: 654 * v, type: 'triangle' });
      tone(c, out, t, { dur: 0.3, gain: 0.22, f0: 987.77 * v, f1: 984 * v, type: 'sine' });
      tone(c, out, t, { at: 0.02, dur: 0.26, gain: 0.14, f0: 1975.5 * v, f1: 1968 * v, type: 'sine' });
      burst(c, out, t, { dur: 0.038, gain: 0.42, type: 'bandpass', f0: 3400 * v, q: 2.6 });
      break;
    case 'crit-boom':
      duckAmbient(380, 0.18);
      // Deep sub-drop + resonant power-fifth brass chord + metallic shear
      tone(c, out, t, { dur: 0.38, gain: 0.84, f0: 146.83 * jitter, f1: 40, type: 'sine' });
      tone(c, out, t, { at: 0.015, dur: 0.32, gain: 0.28, f0: 293.66 * jitter, f1: 293.66 * jitter, type: 'triangle' });
      tone(c, out, t, { at: 0.03, dur: 0.3, gain: 0.24, f0: 587.33 * jitter, f1: 587.33 * jitter, type: 'triangle' });
      tone(c, out, t, { at: 0.055, dur: 0.32, gain: 0.22, f0: 880 * jitter, f1: 880 * jitter, type: 'sine' });
      burst(c, out, t, { dur: 0.14, gain: 0.48, type: 'bandpass', f0: 4600 * jitter, f1: 620, q: 0.9 });
      break;
    case 'turn-bell':
      resetCombo();
      tone(c, out, t, { dur: 0.3, gain: 0.24, f0: 440 * jitter, f1: 438 * jitter, type: 'triangle' });
      tone(c, out, t, { at: 0.045, dur: 0.34, gain: 0.2, f0: 659.25 * jitter, f1: 658 * jitter, type: 'sine' });
      break;
  }
}
