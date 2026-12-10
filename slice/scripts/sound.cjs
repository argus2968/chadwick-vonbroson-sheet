// Exact check of the sound library. Each sound is rendered offline (no speakers, no timing luck) through the same
// chain the page uses, then measured: peak, loudness, length, rough pitch centre. Prints a table and the trims that
// would put every sound on its loudness tier.
const { chromium } = require('playwright');
const fs = require('fs');
const TIERS = [
  [0.10, ['ui.hover', 'ui.tick', 'ui.tab', 'reaction.tick']],
  [0.20, ['ui.open', 'ui.close', 'ui.deny', 'card.pick', 'card.drop', 'dice.throw', 'banner', 'learn', 'undo', 'turn.other', 'turn.end', 'step']],
  [0.28, ['card.play', 'dice.bounce', 'dice.settle', 'round', 'potion', 'web', 'fly', 'gust']],
  [0.36, ['swing', 'swing.heavy', 'cast', 'miss', 'dodge', 'parry', 'shield', 'teleport', 'reveal', 'paint', 'buff', 'heal', 'lucky', 'turn.you', 'reaction.open', 'reaction.take', 'nat1']],
  [0.52, ['hit.slashing', 'hit.piercing', 'hit.bludgeoning', 'hit.fire', 'hit.lightning', 'hit.thunder', 'hit.psychic', 'hit.force', 'hit.cold', 'hit.acid', 'hit.poison', 'hit.necrotic', 'hit.radiant', 'crit.hold']],
  [0.66, ['crit', 'title', 'cut', 'tear', 'down', 'victory', 'defeat']],
];
(async () => {
  const src = fs.readFileSync('src/app/audio.ts', 'utf8');
  const ids = [...new Set([...src.matchAll(/case '([a-z0-9._-]+)'/g)].map((m) => m[1]))];
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 800, height: 500 } });
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });
  const res = await p.evaluate(async (ids) => {
    const S = window.__slice.sound.constructor; const Real = window.AudioContext; const out = {};
    for (const id of ids) {
      const runs = [];
      for (let k = 0; k < 3; k++) {
        const off = new OfflineAudioContext(2, 44100 * 3.5, 44100); off.resume = () => Promise.resolve();
        window.AudioContext = function () { return off; };
        const s = new S(); s.start(); window.AudioContext = Real;
        s.play(id);
        const buf = await off.startRendering(); const l = buf.getChannelData(0), r = buf.getChannelData(1);
        let peak = 0, last = 0, first = -1, zc = 0, prev = 0;
        for (let i = 0; i < l.length; i++) { const x = (l[i] + r[i]) * 0.5, a = Math.abs(x); if (a > peak) peak = a; if (a > 0.004) { last = i; if (first < 0) first = i; } }
        let sum = 0; for (let i = Math.max(0, first); i <= last; i++) { const x = (l[i] + r[i]) * 0.5; sum += x * x; if ((x >= 0) !== (prev >= 0)) zc++; prev = x; }
        const n = Math.max(1, last - Math.max(0, first));
        runs.push({ peak, ms: (n / 44100) * 1000, rms: Math.sqrt(sum / n), hz: zc / 2 / (n / 44100), onset: Math.max(0, first) / 44.1 });
      }
      const avg = (f) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
      out[id] = { peak: avg((r) => r.peak), ms: avg((r) => r.ms), rms: avg((r) => r.rms), hz: avg((r) => r.hz), onset: avg((r) => r.onset) };
    }
    return out;
  }, ids);
  const tierOf = (id) => { for (const [t, list] of TIERS) if (list.includes(id)) return t; return 0.3; };
  const check = process.argv.includes('--check');
  const old = JSON.parse(fs.readFileSync('src/app/sound-trims.json', 'utf8')); const first = !Object.keys(old).length;
  const trims = {}; let worst = 0;
  for (const [id, r] of Object.entries(res)) {
    const want = tierOf(id);
    // level by peak and by loudness together, so a click with a faint tail is not left inaudible
    const kPeak = r.peak > 0.0005 ? want / r.peak : 1, kRms = r.rms > 0.0002 ? (want * 0.2) / r.rms : 1;
    let k = Math.min(Math.sqrt(kPeak * kRms), kPeak * 1.5);          // never push a peak more than 1.5x over its tier
    if (!first) k = Math.max(0.6, Math.min(1.7, k));
    trims[id] = +Math.min(60, (old[id] ?? 1) * k).toFixed(2);
    worst = Math.max(worst, Math.abs(Math.log2(k)));
    console.log(id.padEnd(16), 'peak', r.peak.toFixed(3), 'rms', r.rms.toFixed(3), 'len', String(Math.round(r.ms)).padStart(5) + 'ms', '~' + String(Math.round(r.hz)).padStart(5) + 'Hz', ' tier', want.toFixed(2), ' correction x' + k.toFixed(2), r.peak < 0.004 ? '  <-- SILENT' : r.peak > 0.97 ? '  <-- CLIPS' : '');
  }
  console.log('largest correction still wanted: x' + Math.pow(2, worst).toFixed(2));
  if (!check) fs.writeFileSync('src/app/sound-trims.json', JSON.stringify(trims, null, 0));
  await b.close();
})();
