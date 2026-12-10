<script lang="ts">
  // One place, alive. The screen is the painting. A few words sit over it and nothing else.
  import { onMount } from 'svelte';
  import { LivingPainting, type Phase } from './LivingPainting';
  import { WindSound } from './wind';

  let canvas: HTMLCanvasElement;
  let lp: LivingPainting | null = null;
  const sound = new WindSound();
  let phase = $state<Phase>('ink'); let ready = $state(false); let touched = $state(false); let line = $state(''); let err = $state('');

  let push = 0; let paintedAt = 0;
  // scrolling is the wind. Down: the paint comes; keep going and you travel on. Up: the paint leaves; keep going and you go back.
  function wheel(e: WheelEvent) {
    if (!lp) return; touched = true;
    const s = Math.min(1.2, Math.abs(e.deltaY)/260); const n = lp.places.length;
    if (e.deltaY > 0) {
      if (lp.phase === 'ink' || lp.phase === 'lifting') { lp.arrive(); push = 0; }
      else { lp.blow(s*0.5); if (lp.phase === 'painted' && performance.now() - paintedAt > 900) { push += e.deltaY; if (push > 700 && n > 1) { push = 0; lp.travel((lp.cur + 1) % n); } } }
    } else if (e.deltaY < 0) {
      if (lp.phase === 'painted' || lp.phase === 'painting') { lp.leave(); push = 0; }
      else { lp.blow(s*0.4); if (lp.phase === 'ink') { push += e.deltaY; if (push < -700 && n > 1) { push = 0; lp.travel((lp.cur + n - 1) % n); } } }
    }
  }
  function click() { if (!lp) return; sound.start(); touched = true; if (lp.phase === 'ink') lp.arrive(); else lp.blow(1.1); }
  function key(e: KeyboardEvent) { if (!lp) return; if (e.key === ' ' || e.key === 'Enter') { sound.start(); touched = true; lp.toggle(); } if (e.key === 'ArrowDown') { touched = true; lp.arrive(); } if (e.key === 'ArrowUp') { touched = true; lp.leave(); } if (e.key === 'ArrowRight') { sound.start(); touched = true; lp.travel((lp.cur + 1) % lp.places.length); } if (e.key === 'ArrowLeft') { sound.start(); touched = true; lp.travel((lp.cur + lp.places.length - 1) % lp.places.length); } }

  onMount(() => {
    const p = new LivingPainting(canvas); let alive = true;
    p.resize(window.innerWidth, window.innerHeight);
    p.load(['./places/watch-hill', './places/gilded-anchor']).then(() => {
      if (!alive) return; lp = p; line = p.place.line; p.onPhase = (ph) => { phase = ph; line = p.place.line; if (ph === 'painted') paintedAt = performance.now(); }; p.resize(window.innerWidth, window.innerHeight); ready = true; (window as any).__vista = p;
      if (!/[?&]step/.test(location.search)) { p.start(); const tick = () => { if (!alive) return; sound.update(p.wind); setTimeout(tick, 120); }; tick(); }
    }).catch((e) => { err = 'This picture is drawn with WebGL and this browser would not start it.'; console.error(e); });
    const rs = () => p.resize(window.innerWidth, window.innerHeight); window.addEventListener('resize', rs);
    return () => { alive = false; window.removeEventListener('resize', rs); p.dispose(); };
  });
</script>

<svelte:window onkeydown={key} />
<div class="root">
  <canvas bind:this={canvas} onwheel={wheel} onclick={click} onpointermove={(e) => lp?.pointer(e.clientX, e.clientY)}></canvas>
  {#if err}<p class="hint">{err}</p>{/if}
  {#if ready && !touched}<p class="hint">Scroll down, or click, to let the wind in.</p>{/if}
  {#if ready && touched && phase === 'painted'}<p class="line"><span class="cap">{line.slice(0, 1)}</span>{line.slice(1)}</p>{/if}
  {#if ready && touched && phase === 'painted'}<p class="hint low">Keep scrolling down to travel on. Scroll up and the paint leaves.</p>{/if}
</div>

<style>
  .root { position: fixed; inset: 0; overflow: hidden; background: #e9dfc6; user-select: none; -webkit-user-select: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: default; }
  .hint { position: absolute; left: 0; right: 0; bottom: 7%; margin: 0; text-align: center; font-family: var(--serif); font-style: italic; font-weight: 500; font-size: 24px; color: #2b1d17; pointer-events: none; animation: in 1.2s .6s both; }
  .hint.low { bottom: 3.2%; font-size: 19px; color: #f6efdc; text-shadow: 0 1px 0 rgba(0,0,0,.5), 0 0 18px rgba(0,0,0,.6); animation: in 1.6s 2.2s both; }
  .line { position: absolute; right: 5%; bottom: 8.5%; margin: 0; max-width: 46%; text-align: right; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 2.5vw, 44px); line-height: 1.1; letter-spacing: -.01em; color: #f6efdc; text-shadow: 0 2px 0 rgba(20,10,20,.45), 0 0 30px rgba(20,10,30,.55); pointer-events: none; animation: in 1.6s .3s both; }
  .cap { font-style: italic; font-size: 1.7em; line-height: .6; margin-right: .02em; }
  @keyframes in { from { opacity: 0; translate: 0 10px; } to { opacity: 1; translate: 0 0; } }
</style>
