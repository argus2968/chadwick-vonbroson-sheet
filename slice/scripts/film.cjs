// Films the real page frame by frame on a virtual clock, so motion can be judged at true speed even though
// the test machine draws slowly. Each scene writes frames, an mp4 and a contact sheet.
//   node scripts/film.cjs <scene> [fps]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const W = 1280, H = 800;
const scene = process.argv[2] || 'strike';
const FPS = Number(process.argv[3] || 30);
const ANIM = process.env.FILM_ANIM || 'slow';
const out = path.join('shots', 'film', scene);
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 300)));
  p.on('crash', () => console.log('PAGE CRASHED at frame', n)); b.on('disconnected', () => console.log('BROWSER GONE at frame', n));
  const cdp = await p.context().newCDPSession(p);
  await p.goto('http://127.0.0.1:4188/');
  await p.waitForFunction(() => window.__slice && window.__slice.ui.loaded, null, { timeout: 60000 });

  let virtual = false, n = 0;
  const S = (fn, arg) => p.evaluate(fn, arg);
  const phase = () => S(() => window.__slice.ui.view?.phase);
  /** run the fight in real time, fast, until it is the hero's turn */
  const toPlayer = async () => {
    await S(() => { window.__slice.ui.settings.speed = 3; });
    for (let i = 0; i < 600; i++) {
      const ph = await phase();
      if (ph === 'reaction') { await p.waitForTimeout(300); await S(() => document.querySelector('.opt')?.click()); }
      if (ph === 'choice') { await p.waitForTimeout(300); await S(() => document.querySelector('.copt')?.click()); }
      if (ph === 'player') break;
      await p.waitForTimeout(300);
    }
    await p.waitForTimeout(1500);
    await S(() => { window.__slice.ui.settings.speed = 1; });
  };
  // Style-driven motion (transitions, keyframes) runs on its own clock, which the virtual clock does not hold. So freeze
  // that clock, and move every animation by hand to where the virtual clock says it should be.
  const goVirtual = async () => {
    if (ANIM !== 'off') { await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: ANIM === 'zero' ? 0 : 0.0005 }); }
    await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pause' }); virtual = true;
  };
  const seek = () => S(() => {
    const m = (window.__anim ??= new Map()); const now = performance.now();
    for (const a of document.getAnimations()) {
      let s = m.get(a); if (s === undefined) { s = now - (Number(a.currentTime) || 0); m.set(a, s); }
      try { a.currentTime = Math.max(0, now - s); } catch (e) {}
    }
    if (m.size > 400) { for (const k of m.keys()) { if (k.playState === 'finished' || k.playState === 'idle') m.delete(k); } }
  });
  /** advance the page clock by one frame and photograph it */
  const frames = async (count, every = 1) => {
    for (let i = 0; i < count; i++) {
      const done = new Promise((r) => cdp.once('Emulation.virtualTimeBudgetExpired', r));
      await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: 1000 / FPS });
      await done;
      if (ANIM !== 'off') await seek();
      if (i % every) continue;
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      fs.writeFileSync(path.join(out, `f${String(n++).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    }
  };
  const box = (sel, i = 0) => S(([sel, i]) => { const e = document.querySelectorAll(sel)[i]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, [sel, i]);
  const cardIndex = (id) => S((id) => window.__slice.ui.view.cards.filter((c) => c.tabs.includes('ready')).findIndex((c) => c.id === id), id);
  const click = async (x, y) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.up(); };

  const scenes = {
    // title screen, the place painting in, banners, initiative
    intro: async () => {
      await goVirtual(); await frames(20);
      const g = await box('button.go'); await click(g.x, g.y);
      await frames(FPS * 9);
    },
    // pick a card, aim, strike, dice, damage, settle
    strike: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await goVirtual(); await frames(12);
      const i = await cardIndex(process.argv[4] || 'atk:atk-bb'); const c = await box('.hand .card', i);
      await p.mouse.move(c.x, c.y + 40); await frames(8);
      await click(c.x, c.y); await frames(14);
      const t = await box('.hit.legal'); await p.mouse.move(t.x, t.y, { steps: 3 }); await frames(14);
      await click(t.x, t.y); await frames(FPS * 5);
    },
    // end the turn and watch the others
    turns: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await goVirtual(); await frames(10);
      await p.keyboard.press('n'); await frames(FPS * 7);
    },
    // the hero's turn arriving (table rises, camera pushes in, hand comes up)
    myturn: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await p.keyboard.press('n');
      await S(() => { window.__slice.ui.settings.speed = 3; });
      for (let i = 0; i < 400; i++) {
        const ph = await phase();
        if (ph === 'reaction') { await p.waitForTimeout(300); await S(() => document.querySelector('.opt')?.click()); }
        const a = await S(() => { const v = window.__slice.ui.view; const o = v.order ?? []; return v.activeId; });
        const order = await S(() => window.__slice.referee.enc.order.map((o) => o.combatantId));
        const idx = order.indexOf(a), me = order.indexOf('chadwick');
        if (ph !== 'player' && (idx + 1) % order.length === me) break;
        await p.waitForTimeout(250);
      }
      await S(() => { window.__slice.ui.settings.speed = 1; });
      await goVirtual(); await frames(FPS * 7);
    },
    // fly up to the balcony
    zone: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await goVirtual(); await frames(6);
      await S(() => { window.__slice.referee.playCard('move:zone:zone-upper-balcony', null, null); }); await frames(FPS * 5);
    },
    // a reaction window opening and being answered
    reaction: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await p.keyboard.press('n');
      await S(() => { window.__slice.ui.settings.speed = 3; });
      for (let i = 0; i < 900; i++) { const ph = await phase(); if (ph === 'reaction') break; if (ph === 'player') { await p.keyboard.press('n'); } await p.waitForTimeout(120); }
      await S(() => { window.__slice.ui.settings.speed = 1; });
      await goVirtual(); await frames(FPS * 2);
      const o = await box('.opt'); if (o) { await click(o.x, o.y); } await frames(FPS * 3);
    },
    // a killing blow
    kill: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await goVirtual(); await frames(6);
      await S(() => { const r = window.__slice.referee; r.applyDamage('foe-cutthroat-1', 'chadwick', [{ type: 'slashing', amount: 90, dice: [], label: 'x' }], { damageType: 'slashing', delivery: 'melee' }, 'Test', { melee: true, crit: true }); });
      await frames(FPS * 4);
    },
    // hover across the hand, lift a card, put it back
    hand: async () => {
      await S(() => document.querySelector('button.go').click()); await toPlayer();
      await goVirtual(); await frames(6);
      for (let i = 0; i < 5; i++) { const c = await box('.hand .card', i); if (!c) break; await p.mouse.move(c.x, c.y + 30, { steps: 2 }); await frames(7); }
      const c = await box('.hand .card', 2); await click(c.x, c.y); await frames(20);
      await p.keyboard.press('Escape'); await frames(16);
    },
  };
  if (!scenes[scene]) { console.log('scenes:', Object.keys(scenes).join(' ')); await b.close(); return; }
  const t0 = Date.now();
  await scenes[scene]();
  await b.close();
  console.log(scene, n, 'frames in', Math.round((Date.now() - t0) / 1000) + 's', errs.length ? 'ERRORS ' + errs.join(' | ') : '');
  try { execSync(`ffmpeg -y -loglevel error -framerate ${FPS} -i ${out}/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart shots/film/${scene}.mp4`); } catch (e) { console.log('ffmpeg failed', String(e.message).slice(0, 200)); }
})();
