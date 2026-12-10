// Sound, made in code with the browser's audio tools. Every response on the
// stage has one. Small random changes in pitch and length keep repeats from
// sounding stamped. Nothing here was tuned by ear: levels are set by measurement
// (see scripts/sound.cjs) and the character of each sound still needs a human pass.
import trims from './sound-trims.json';
type Opt = { gain?: number; pan?: number; rate?: number };
// Per-sound level trims, measured (not heard): scripts/sound.cjs renders every sound offline and levels it to its tier.
const TRIM = trims as Record<string, number>;

export class Sound {
  ctx: AudioContext | null = null;
  private master!: GainNode; private sfx!: GainNode; private amb!: GainNode; private mus!: GainNode; private duckG!: GainNode;
  private noise!: AudioBuffer; private brown!: AudioBuffer;
  vol = { master: 0.8, sfx: 0.9, amb: 0.6, music: 0.5 };
  muted = false;
  private ambOn = false; private musNodes: { stop: () => void } | null = null; private crackleTimer: any = null;
  private last: Record<string, number> = {};

  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC: typeof AudioContext = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.connect(comp); comp.connect(ctx.destination);
    this.duckG = ctx.createGain(); this.duckG.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.amb = ctx.createGain(); this.amb.connect(this.duckG);
    this.mus = ctx.createGain(); this.mus.connect(this.duckG);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate); this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.noise.getChannelData(0), b = this.brown.getChannelData(0); let acc = 0;
    for (let i = 0; i < len; i++) { const x = Math.random() * 2 - 1; w[i] = x; acc = (acc + 0.02 * x) / 1.02; b[i] = acc * 3.5; }
    this.applyVol();
  }
  applyVol(): void {
    if (!this.ctx) return;
    const m = this.muted ? 0 : this.vol.master;
    this.master.gain.value = m; this.sfx.gain.value = this.vol.sfx; this.amb.gain.value = this.vol.amb * 0.5; this.mus.gain.value = this.vol.music * 0.35;
  }
  setVol(k: keyof Sound['vol'], v: number): void { this.vol[k] = v; this.applyVol(); }
  setMuted(m: boolean): void { this.muted = m; this.applyVol(); }

  /** everything else drops for a moment (thunder, the crit, a held breath) */
  duck(amount = 0.35, ms = 700): void {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.duckG.gain.cancelScheduledValues(t); this.duckG.gain.setTargetAtTime(amount, t, 0.03); this.duckG.gain.setTargetAtTime(1, t + ms / 1000, 0.25);
  }

  // ------------------------------------------------------------ building blocks
  private out(pan = 0, dest?: AudioNode): AudioNode {
    const ctx = this.ctx!; const target = dest ?? this.sfx;
    if (!pan || !ctx.createStereoPanner) return target;
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(target); return p;
  }
  private nz(o: { dur: number; type?: BiquadFilterType; f0: number; f1?: number; q?: number; gain: number; attack?: number; pan?: number; at?: number; brown?: boolean; hold?: number }): void {
    const ctx = this.ctx!; const t = ctx.currentTime + (o.at ?? 0);
    const src = ctx.createBufferSource(); src.buffer = o.brown ? this.brown : this.noise; src.loop = true; src.loopStart = Math.random(); src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(Math.max(30, o.f0), t); if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), t + o.dur);
    const g = ctx.createGain(); const a = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + a);
    if (o.hold) g.gain.setValueAtTime(o.gain, t + a + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(this.out(o.pan));
    src.start(t, Math.random()); src.stop(t + o.dur + 0.05);
  }
  private tone(o: { type?: OscillatorType; f0: number; f1?: number; dur: number; gain: number; attack?: number; pan?: number; at?: number; dest?: AudioNode; vib?: number }): void {
    const ctx = this.ctx!; const t = ctx.currentTime + (o.at ?? 0);
    const osc = ctx.createOscillator(); osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f0, t); if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    if (o.vib) { const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f0 * 0.02; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + o.dur + 0.05); }
    const g = ctx.createGain(); const a = o.attack ?? 0.003;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(this.out(o.pan, o.dest)); osc.start(t); osc.stop(t + o.dur + 0.05);
  }
  private bell(f: number, dur: number, gain: number, at = 0, pan = 0): void {
    for (const [m, k] of [[1, 1], [2.76, 0.45], [5.4, 0.22], [8.93, 0.1]] as const) this.tone({ f0: f * m, dur: dur * (1 - 0.12 * m / 9), gain: gain * k, at, pan });
  }
  private j(n: number, pct = 0.08): number { return n * (1 + (Math.random() * 2 - 1) * pct); }

  // ------------------------------------------------------------ the library
  play(id: string, o: Opt = {}): void {
    if (!this.ctx || this.muted) return;
    const now = performance.now();
    if (this.last[id] && now - this.last[id] < 28) return;     // the same sound twice in one frame is just louder
    this.last[id] = now;
    const tr = TRIM[id] ?? 1;
    const g = (o.gain ?? 1) * tr, pan = o.pan ?? 0, j = (n: number, p?: number) => this.j(n, p);
    switch (id) {
      case 'ui.hover': this.nz({ dur: 0.03, type: 'highpass', f0: 5200, gain: 0.05 * g, pan }); break;
      case 'ui.tick': this.tone({ type: 'triangle', f0: j(820), f1: 600, dur: 0.05, gain: 0.07 * g, pan }); break;
      case 'ui.tab': this.nz({ dur: 0.05, f0: j(2400), q: 3, gain: 0.07 * g }); this.tone({ type: 'triangle', f0: j(520), dur: 0.05, gain: 0.04 * g }); break;
      case 'ui.open': this.nz({ dur: 0.22, f0: 500, f1: 2000, q: 1.2, gain: 0.1 * g }); break;
      case 'ui.close': this.nz({ dur: 0.18, f0: 1900, f1: 500, q: 1.2, gain: 0.09 * g }); break;
      case 'ui.deny': this.tone({ type: 'square', f0: 160, f1: 120, dur: 0.09, gain: 0.035 * g }); break;
      case 'card.pick': this.nz({ dur: 0.13, f0: j(700), f1: 2600, q: 1.4, gain: 0.16 * g, pan }); this.tone({ type: 'triangle', f0: j(240), f1: 330, dur: 0.07, gain: 0.05 * g, pan }); break;
      case 'card.drop': this.nz({ dur: 0.11, f0: j(2200), f1: 600, q: 1.4, gain: 0.12 * g, pan }); this.tone({ f0: j(150), f1: 90, dur: 0.07, gain: 0.07 * g, pan }); break;
      case 'card.play': this.nz({ dur: 0.2, f0: 400, f1: 3400, q: 0.9, gain: 0.2 * g, pan }); this.tone({ f0: 110, f1: 70, dur: 0.12, gain: 0.1 * g, at: 0.02 }); break;
      case 'dice.throw': this.nz({ dur: 0.16, f0: 900, f1: 2600, q: 0.8, gain: 0.1 * g }); break;
      case 'dice.bounce': {
        const s = Math.max(0.15, Math.min(1, o.gain ?? 1)) * tr;
        this.nz({ dur: 0.045, type: 'lowpass', f0: j(2600, 0.2), gain: 0.34 * s, pan }); this.tone({ type: 'triangle', f0: j(310, 0.25), f1: 130, dur: 0.05, gain: 0.2 * s, pan });
        break;
      }
      case 'dice.settle': this.tone({ type: 'triangle', f0: j(420), f1: 260, dur: 0.08, gain: 0.1 * g, pan }); this.nz({ dur: 0.03, type: 'highpass', f0: 3000, gain: 0.08 * g, pan }); break;
      case 'swing': this.nz({ dur: 0.2, f0: j(260), f1: 1700, q: 2.2, gain: 0.22 * g, pan, attack: 0.05 }); break;
      case 'swing.heavy': this.nz({ dur: 0.28, f0: j(160), f1: 1000, q: 1.8, gain: 0.28 * g, pan, attack: 0.07 }); break;
      case 'cast': this.tone({ type: 'sine', f0: j(280), f1: 840, dur: 0.32, gain: 0.07 * g, pan, attack: 0.1, vib: 9 }); this.nz({ dur: 0.3, f0: 1800, f1: 5200, q: 3, gain: 0.06 * g, pan, attack: 0.12 }); break;
      case 'miss': this.nz({ dur: 0.26, f0: j(500), f1: 2400, q: 1.6, gain: 0.2 * g, pan, attack: 0.06 }); this.nz({ dur: 0.3, type: 'highpass', f0: 4200, gain: 0.03 * g, at: 0.14, pan }); break;
      case 'hit.slashing': this.nz({ dur: 0.1, type: 'highpass', f0: j(3200), gain: 0.34 * g, pan }); this.nz({ dur: 0.22, f0: 1500, f1: 400, q: 0.8, gain: 0.2 * g, at: 0.02, pan }); this.tone({ f0: 120, f1: 55, dur: 0.14, gain: 0.26 * g, pan }); break;
      case 'hit.piercing': this.tone({ f0: j(880), f1: 180, dur: 0.07, gain: 0.2 * g, pan }); this.nz({ dur: 0.05, type: 'highpass', f0: 2600, gain: 0.26 * g, pan }); this.tone({ f0: 100, f1: 60, dur: 0.1, gain: 0.2 * g, pan }); break;
      case 'hit.bludgeoning': this.tone({ f0: j(120), f1: 44, dur: 0.2, gain: 0.42 * g, pan }); this.nz({ dur: 0.12, type: 'lowpass', f0: 700, gain: 0.26 * g, pan }); break;
      case 'hit.fire': this.nz({ dur: 0.5, type: 'lowpass', f0: 500, f1: 2600, gain: 0.26 * g, pan, attack: 0.03 }); for (let i = 0; i < 6; i++) this.nz({ dur: 0.03, type: 'highpass', f0: j(2200, 0.4), gain: 0.14 * g, at: 0.05 + Math.random() * 0.4, pan }); this.tone({ f0: 90, f1: 50, dur: 0.25, gain: 0.2 * g, pan }); break;
      case 'hit.lightning': this.nz({ dur: 0.03, type: 'highpass', f0: 5000, gain: 0.45 * g, pan }); this.tone({ type: 'sawtooth', f0: j(1400), f1: 90, dur: 0.12, gain: 0.1 * g, pan }); this.nz({ dur: 0.3, f0: 2600, f1: 500, q: 0.7, gain: 0.16 * g, at: 0.03, pan }); break;
      case 'hit.thunder': this.duck(0.3, 600); this.tone({ f0: j(74), f1: 30, dur: 0.9, gain: 0.5 * g, pan }); this.nz({ dur: 0.7, type: 'lowpass', f0: 900, f1: 120, gain: 0.32 * g, pan, brown: true }); this.nz({ dur: 0.05, type: 'highpass', f0: 1800, gain: 0.2 * g, pan }); break;
      case 'hit.psychic': this.nz({ dur: 0.5, f0: 900, f1: 3600, q: 7, gain: 0.14 * g, pan, attack: 0.3 }); this.tone({ f0: j(620), f1: 655, dur: 0.5, gain: 0.07 * g, attack: 0.25, pan }); this.tone({ f0: j(627), f1: 590, dur: 0.5, gain: 0.07 * g, attack: 0.25, pan }); this.tone({ type: 'triangle', f0: 1900, f1: 320, dur: 0.12, gain: 0.07 * g, at: 0.42, pan }); break;
      case 'hit.force': this.tone({ f0: j(62), f1: 38, dur: 0.4, gain: 0.5 * g, pan }); this.nz({ dur: 0.18, f0: 300, f1: 900, q: 0.7, gain: 0.14 * g, pan }); break;
      case 'hit.cold': this.nz({ dur: 0.4, type: 'highpass', f0: 5200, gain: 0.12 * g, pan, attack: 0.12 }); this.tone({ type: 'triangle', f0: j(2300), f1: 1500, dur: 0.07, gain: 0.12 * g, at: 0.3, pan }); break;
      case 'hit.acid': this.nz({ dur: 0.6, type: 'highpass', f0: 3600, gain: 0.14 * g, pan, attack: 0.05 }); break;
      case 'hit.poison': for (let i = 0; i < 5; i++) this.tone({ f0: j(220, 0.5), f1: 440, dur: 0.07, gain: 0.07 * g, at: i * 0.07 + Math.random() * 0.03, pan }); break;
      case 'hit.necrotic': this.nz({ dur: 0.7, f0: 700, f1: 200, q: 2, gain: 0.14 * g, pan, attack: 0.2 }); break;
      case 'hit.radiant': this.bell(j(1320), 0.9, 0.14 * g, 0, pan); this.bell(1980, 0.7, 0.06 * g, 0.05, pan); break;
      case 'crit': this.duck(0.25, 900); this.bell(j(784), 1.4, 0.2 * g); this.bell(1176, 1.2, 0.12 * g, 0.06); this.tone({ f0: 55, f1: 36, dur: 0.6, gain: 0.45 * g }); this.nz({ dur: 0.12, type: 'highpass', f0: 2600, gain: 0.3 * g }); break;
      case 'crit.hold': this.nz({ dur: 0.5, f0: 300, f1: 4200, q: 4, gain: 0.12 * g, attack: 0.4 }); this.tone({ f0: 196, f1: 392, dur: 0.5, gain: 0.05 * g, attack: 0.4 }); break;
      case 'nat1': this.tone({ type: 'triangle', f0: j(420), f1: 110, dur: 0.38, gain: 0.14 * g, vib: 11 }); this.tone({ f0: 150, f1: 60, dur: 0.12, gain: 0.2 * g, at: 0.36 }); this.nz({ dur: 0.12, type: 'lowpass', f0: 500, gain: 0.14 * g, at: 0.36 }); break;
      case 'shield': this.nz({ dur: 0.07, type: 'highpass', f0: 1800, gain: 0.34 * g, pan }); this.tone({ type: 'triangle', f0: j(520), f1: 240, dur: 0.16, gain: 0.16 * g, pan }); this.nz({ dur: 0.3, f0: 900, f1: 2600, q: 5, gain: 0.08 * g, at: 0.03, pan }); break;
      case 'parry': for (const [f, k] of [[1180, 1], [1830, 0.6], [2710, 0.4], [3940, 0.2]]) this.tone({ type: 'triangle', f0: j(f, 0.02), dur: 0.42, gain: 0.1 * k * g, pan }); this.nz({ dur: 0.03, type: 'highpass', f0: 4000, gain: 0.26 * g, pan }); break;
      case 'dodge': this.nz({ dur: 0.18, f0: 800, f1: 2800, q: 1.4, gain: 0.14 * g, pan, attack: 0.04 }); break;
      case 'heal': [523, 659, 784, 1047].forEach((f, i) => this.bell(f, 0.8, 0.07 * g, i * 0.07, pan)); break;
      case 'buff': [392, 587, 784].forEach((f, i) => this.tone({ type: 'sine', f0: f, dur: 0.6, gain: 0.06 * g, at: i * 0.06, attack: 0.05, pan })); break;
      case 'turn.you': this.nz({ dur: 0.1, type: 'highpass', f0: 1500, gain: 0.2 * g }); this.tone({ type: 'triangle', f0: 294, dur: 0.22, gain: 0.12 * g, at: 0.04 }); this.tone({ type: 'triangle', f0: 440, dur: 0.4, gain: 0.12 * g, at: 0.18 }); this.tone({ f0: 73, dur: 0.5, gain: 0.16 * g, at: 0.04 }); break;
      case 'turn.other': this.tone({ f0: j(98), f1: 82, dur: 0.22, gain: 0.14 * g }); this.nz({ dur: 0.08, f0: 1200, q: 2, gain: 0.06 * g }); break;
      case 'turn.end': this.nz({ dur: 0.14, f0: 1600, f1: 500, q: 1.5, gain: 0.08 * g }); break;
      case 'round': this.tone({ f0: 65, f1: 49, dur: 0.6, gain: 0.3 * g }); this.nz({ dur: 0.5, f0: 300, f1: 2400, q: 1, gain: 0.1 * g, attack: 0.3 }); break;
      case 'banner': this.nz({ dur: 0.12, type: 'highpass', f0: j(1300), gain: 0.14 * g, pan }); this.tone({ f0: j(180), f1: 110, dur: 0.1, gain: 0.08 * g, pan }); break;
      case 'title': this.nz({ dur: 0.7, f0: 160, f1: 2600, q: 0.8, gain: 0.22 * g, attack: 0.3 }); this.tone({ f0: 55, f1: 41, dur: 1.0, gain: 0.34 * g, at: 0.3 }); this.nz({ dur: 0.1, type: 'highpass', f0: 3500, gain: 0.22 * g, at: 0.42 }); break;
      case 'cut': this.nz({ dur: 0.09, type: 'highpass', f0: 4200, gain: 0.28 * g, pan }); this.nz({ dur: 0.25, f0: 2800, f1: 700, q: 1, gain: 0.14 * g, at: 0.02, pan }); break;
      case 'tear': for (let i = 0; i < 9; i++) this.nz({ dur: 0.07, type: 'highpass', f0: j(1700, 0.3), gain: (0.12 + Math.random() * 0.14) * g, at: i * 0.075 + Math.random() * 0.02, pan }); this.tone({ f0: 80, f1: 40, dur: 0.5, gain: 0.25 * g, at: 0.5, pan }); break;
      case 'reveal': this.nz({ dur: 0.9, type: 'highpass', f0: 3200, gain: 0.08 * g, attack: 0.3 }); this.nz({ dur: 0.5, f0: 500, f1: 1800, q: 2, gain: 0.1 * g, at: 0.2, attack: 0.2 }); this.tone({ type: 'triangle', f0: 392, f1: 523, dur: 0.5, gain: 0.05 * g, at: 0.5, attack: 0.1 }); break;
      case 'paint': this.nz({ dur: 1.6, f0: 700, f1: 2400, q: 1.2, gain: 0.1 * g, attack: 0.8 }); this.tone({ f0: 110, f1: 165, dur: 1.6, gain: 0.07 * g, attack: 0.8 }); break;
      case 'reaction.open': this.duck(0.2, 1200); this.tone({ f0: 196, f1: 98, dur: 0.5, gain: 0.2 * g }); this.nz({ dur: 0.4, f0: 3000, f1: 300, q: 2, gain: 0.16 * g }); this.tone({ type: 'triangle', f0: 587, dur: 0.5, gain: 0.08 * g, at: 0.08 }); break;
      case 'reaction.tick': this.nz({ dur: 0.025, type: 'highpass', f0: 3800, gain: 0.07 * g }); break;
      case 'reaction.take': this.nz({ dur: 0.1, type: 'highpass', f0: 2000, gain: 0.2 * g }); this.tone({ type: 'triangle', f0: 392, f1: 587, dur: 0.16, gain: 0.1 * g }); break;
      case 'step': this.tone({ f0: j(95), f1: 60, dur: 0.07, gain: 0.16 * g, pan }); this.tone({ f0: j(88), f1: 55, dur: 0.07, gain: 0.12 * g, at: 0.13, pan }); break;
      case 'fly': this.nz({ dur: 0.7, f0: 300, f1: 1400, q: 0.8, gain: 0.16 * g, attack: 0.25 }); break;
      case 'teleport': this.nz({ dur: 0.4, f0: 4000, f1: 200, q: 3, gain: 0.14 * g, attack: 0.3 }); this.tone({ f0: 70, f1: 140, dur: 0.2, gain: 0.25 * g, at: 0.38 }); for (let i = 0; i < 5; i++) this.nz({ dur: 0.05, type: 'highpass', f0: 2500, gain: 0.07 * g, at: 0.4 + i * 0.05 }); break;
      case 'lucky': this.bell(j(1568), 0.6, 0.12 * g); this.bell(2093, 0.5, 0.08 * g, 0.09); break;
      case 'learn': for (let i = 0; i < 5; i++) this.nz({ dur: 0.05, f0: j(3000, 0.2), q: 6, gain: 0.07 * g, at: i * 0.055 }); break;
      case 'undo': this.tone({ type: 'triangle', f0: 300, f1: 900, dur: 0.16, gain: 0.08 * g }); this.nz({ dur: 0.16, f0: 600, f1: 2600, q: 2, gain: 0.08 * g }); break;
      case 'down': this.tone({ f0: 196, f1: 65, dur: 0.9, gain: 0.2 * g }); this.nz({ dur: 0.2, type: 'lowpass', f0: 400, gain: 0.2 * g, at: 0.6 }); break;
      case 'gust': this.nz({ dur: 1.4, f0: 300, f1: 1200, q: 0.6, gain: 0.14 * g, attack: 0.6 }); this.nz({ dur: 1.2, type: 'highpass', f0: 4200, gain: 0.03 * g, attack: 0.5 }); break;
      case 'victory': [294, 370, 440, 587].forEach((f, i) => { this.tone({ type: 'triangle', f0: f, dur: 2.6, gain: 0.07 * g, at: i * 0.16, attack: 0.3 }); this.tone({ f0: f / 2, dur: 2.8, gain: 0.07 * g, at: i * 0.16, attack: 0.4 }); }); this.bell(1175, 2, 0.05 * g, 0.7); break;
      case 'defeat': this.tone({ f0: 147, f1: 55, dur: 3, gain: 0.2 * g, attack: 0.4 }); this.nz({ dur: 2.5, type: 'lowpass', f0: 600, f1: 100, gain: 0.14 * g, brown: true }); break;
      case 'web': this.nz({ dur: 0.3, type: 'highpass', f0: 5000, gain: 0.06 * g }); this.tone({ type: 'triangle', f0: 1400, f1: 500, dur: 0.2, gain: 0.06 * g }); break;
      case 'potion': this.tone({ f0: j(600), f1: 900, dur: 0.07, gain: 0.1 * g }); for (let i = 0; i < 3; i++) this.tone({ f0: j(300, 0.2), f1: 520, dur: 0.07, gain: 0.08 * g, at: 0.1 + i * 0.1 }); break;
      default: this.tone({ type: 'triangle', f0: 500, dur: 0.05, gain: 0.04 * g }); break;
    }
  }

  // ------------------------------------------------------------ the room
  ambience(on: boolean): void {
    if (!this.ctx || on === this.ambOn) return;
    this.ambOn = on;
    const ctx = this.ctx;
    if (!on) { clearInterval(this.crackleTimer); this.musNodes?.stop(); this.musNodes = null; return; }
    // room tone: low, warm, breathing slowly
    const src = ctx.createBufferSource(); src.buffer = this.brown; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(0.5, ctx.currentTime, 1.5);
    const lfo = ctx.createOscillator(); const lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.12; lfo.connect(lg); lg.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(this.amb); src.start(); lfo.start();
    // the harbour outside: slow wash
    const sea = ctx.createBufferSource(); sea.buffer = this.noise; sea.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.5;
    const sg = ctx.createGain(); sg.gain.value = 0.02; const sl = ctx.createOscillator(); const slg = ctx.createGain(); sl.frequency.value = 0.11; slg.gain.value = 0.016; sl.connect(slg); slg.connect(sg.gain);
    sea.connect(bp); bp.connect(sg); sg.connect(this.amb); sea.start(); sl.start();
    // a low held chord, barely there, that leans in when it is your turn
    const mg = ctx.createGain(); mg.gain.value = 0.0001; mg.gain.setTargetAtTime(0.22, ctx.currentTime, 3);
    const mf = ctx.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 520; mf.Q.value = 0.7;
    const oscs: OscillatorNode[] = [];
    for (const [f, d] of [[73.42, -6], [73.42, 7], [110, -4], [146.83, 5], [174.61, 0]] as const) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; const og = ctx.createGain(); og.gain.value = f > 150 ? 0.05 : 0.11; o.connect(og); og.connect(mf); o.start(); oscs.push(o); }
    const ml = ctx.createOscillator(); const mlg = ctx.createGain(); ml.frequency.value = 0.05; mlg.gain.value = 160; ml.connect(mlg); mlg.connect(mf.frequency); ml.start();
    mf.connect(mg); mg.connect(this.mus);
    this.musFilter = mf; this.musGain = mg;
    // the fire and the timbers
    this.crackleTimer = setInterval(() => {
      if (!this.ctx || this.muted) return;
      if (Math.random() < 0.55) this.nzTo(this.amb, { dur: 0.02 + Math.random() * 0.03, f0: 1500 + Math.random() * 3000, gain: 0.05 + Math.random() * 0.08, pan: Math.random() * 1.6 - 0.8 });
      if (Math.random() < 0.03) this.toneTo(this.amb, { f0: 140 + Math.random() * 60, f1: 110, dur: 0.5, gain: 0.03, pan: Math.random() * 1.6 - 0.8 });
    }, 180);
    this.musNodes = { stop: () => { [src, sea, lfo, sl, ml, ...oscs].forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }); } };
  }
  private musFilter: BiquadFilterNode | null = null; private musGain: GainNode | null = null;
  /** 0 = watching, 1 = your turn, 2 = a big moment */
  tension(level: number): void {
    if (!this.ctx || !this.musFilter || !this.musGain) return; const t = this.ctx.currentTime;
    this.musFilter.frequency.setTargetAtTime(440 + level * 420, t, 0.8); this.musGain.gain.setTargetAtTime(0.2 + level * 0.1, t, 0.8);
  }
  private nzTo(dest: AudioNode, o: { dur: number; f0: number; gain: number; pan: number }): void {
    const ctx = this.ctx!; const t = ctx.currentTime; const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = o.f0; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(o.gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    s.connect(f); f.connect(g); g.connect(this.out(o.pan, dest)); s.start(t, Math.random()); s.stop(t + o.dur + 0.02);
  }
  private toneTo(dest: AudioNode, o: { f0: number; f1: number; dur: number; gain: number; pan: number }): void { this.tone({ ...o, dest, attack: 0.1 }); }
}

export const sound = new Sound();
