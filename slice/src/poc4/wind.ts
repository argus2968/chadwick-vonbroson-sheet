// The sound of the air in the place: made here, no sound files.
export class WindSound {
  private ctx: AudioContext | null = null; private low: GainNode | null = null; private high: GainNode | null = null; private f1: BiquadFilterNode | null = null; private f2: BiquadFilterNode | null = null;
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = (window.AudioContext || (window as any).webkitAudioContext); if (!AC) return;
    const ctx = new AC(); this.ctx = ctx;
    const len = ctx.sampleRate*4; const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random()*2 - 1; b = b*0.985 + w*0.12; d[i] = b*2.2 + w*0.08; } }
    const mk = (type: BiquadFilterType, f: number, q: number) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.8 + Math.random()*0.3; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(ctx.destination); s.start(); return { fl, g }; };
    const a = mk('bandpass', 320, 0.5), b = mk('bandpass', 2600, 0.9); this.f1 = a.fl; this.low = a.g; this.f2 = b.fl; this.high = b.g;
  }
  /** follow the wind: 1 is a breeze, 3 is a gust */
  update(wind: number): void {
    if (!this.ctx || !this.low || !this.high || !this.f1 || !this.f2) return; const t = this.ctx.currentTime; const k = Math.max(0, wind - 0.7);
    this.low.gain.setTargetAtTime(0.10 + k*0.16, t, 0.25); this.high.gain.setTargetAtTime(0.012 + k*k*0.03, t, 0.2);
    this.f1.frequency.setTargetAtTime(260 + k*240, t, 0.3); this.f2.frequency.setTargetAtTime(2200 + k*900, t, 0.3);
  }
}
