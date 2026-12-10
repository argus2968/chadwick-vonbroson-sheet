<script lang="ts">
  // The place is the screen. The world is paint; everything that belongs to the game is paper laid over it.
  import { onMount } from 'svelte';
  import { LivingPainting, type Phase } from '../poc4/LivingPainting';
  import { WindSound } from '../poc4/wind';
  import { Referee } from '../game/referee';
  import type { CardView } from '../game/types';
  import { HERO } from '../game/setup';
  import { dash } from '../poc/state.svelte';
  import { sound } from '../app/audio';
  import { elementOf } from '../poc/elements';
  import { PAINT, EMBLEM } from './emblems';
  import { PaintingDirector } from './director';
  import { Figures } from './Figures';
  import { Dice } from './Dice';
  import Paper from './Paper.svelte';
  import Hand from './Hand.svelte';
  import Fight from './Fight.svelte';

  let canvas: HTMLCanvasElement;
  let lp: LivingPainting | null = null; let figs = $state.raw<Figures | null>(null); let dice = $state.raw<Dice | null>(null);
  const wind = new WindSound();
  let phase = $state<Phase>('ink'); let ready = $state(false); let touched = $state(false); let line = $state(''); let err = $state('');
  let seated = $state(false); let sheetOpen = $state(false); let tick = $state(0);
  let flight = $state.raw<{ id: string; card: CardView; x0: number; y0: number; x1: number; y1: number; paint: string; mark: string } | null>(null);

  // the rules engine: it decides what is true, and the director shows it
  const director = new PaintingDirector();
  const referee = new Referee(director);
  const view = $derived(dash.view);
  const picked = $derived<CardView | null>(dash.picked && view ? view.cards.find((c) => c.id === dash.picked) ?? null : null);
  const myTurn = $derived(!!view && view.phase === 'player' && !dash.flying);

  // ---- your hand
  function pick(id: string) {
    const c = view?.cards.find((x) => x.id === id); if (!c || dash.flying || view?.phase !== 'player') return;
    if (dash.picked === id) { if (c.enabled && !c.needsTarget && !c.options) play(null); else drop(); return; }
    if (!c.enabled) { sound.play('ui.deny'); dash.hint = c.disabledReason; dash.picked = id; return; }
    sound.play('card.pick'); dash.picked = id; dash.hint = '';
  }
  function drop() { if (dash.picked) sound.play('card.drop'); dash.picked = null; dash.hint = ''; }
  function aim(id: string) {
    const c = picked; if (!c || !c.needsTarget) return; const t = c.targets[id];
    if (!t?.legal) { sound.play('ui.deny'); dash.hint = t?.reason ?? 'Not a target for this'; return; }
    play(id);
  }
  /** the card leaves your hand, crosses the room, and then the rules resolve it */
  function play(targetId: string | null, option: string | null = null) {
    const c = picked; if (!c || !c.enabled || dash.flying) return;
    if (c.needsTarget && (!targetId || !c.targets[targetId]?.legal)) { sound.play('ui.deny'); return; }
    const { el } = elementOf(c); director.el = el; sound.play('card.play');
    const from = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(c.id)}"]`)?.getBoundingClientRect();
    const to = targetId && figs ? figs.screenOf(targetId) : null;
    const id = c.id; dash.flying = true; dash.hint = '';
    flight = { id, card: c, x0: from ? from.left + from.width/2 : window.innerWidth*0.6, y0: from ? from.top + from.height/2 : window.innerHeight*0.7, x1: to ? to.x : window.innerWidth*0.5, y1: to ? to.y : window.innerHeight*0.4, paint: PAINT[el], mark: EMBLEM[el] };
    lp?.blow(0.5);
    setTimeout(() => { flight = null; dash.picked = null; dash.flying = false; void referee.playCard(id, targetId, option); }, 430);
  }
  function endTurn() { if (!myTurn) return; drop(); sound.play('turn.end'); void referee.endTurn(); }
  function undo() { if (!view?.canUndo) return; drop(); void referee.undo(); }

  // ---- the picture
  function wheel(e: WheelEvent) { if (!lp || sheetOpen) return; touched = true; if (seated) lp.blow(Math.min(0.6, Math.abs(e.deltaY)/400)); else lp.scrub(e.deltaY); }
  function move(e: PointerEvent) { if (!lp) return; lp.pointer(e.clientX, e.clientY); if (seated && figs) { const id = figs.at(e.clientX, e.clientY); if (id !== dash.hoverTarget) { dash.hoverTarget = id; figs.hover = id; if (id && picked?.targets[id]?.legal) sound.play('ui.hover'); } } }
  function click(e: MouseEvent) {
    if (!lp) return; wind.start(); sound.start(); touched = true;
    if (sheetOpen) { toggleSheet(); return; }
    if (seated && figs) { const id = figs.at(e.clientX, e.clientY); if (id && picked?.needsTarget) { aim(id); return; } if (picked) { drop(); return; } lp.blow(0.9); return; }
    if (lp.phase === 'ink') lp.arrive(); else lp.blow(0.9);
  }
  function key(e: KeyboardEvent) {
    if (!lp || (e.target as HTMLElement)?.tagName === 'INPUT') return; const n = lp.places.length; const k = e.key.toLowerCase();
    if (k === 'escape') { if (sheetOpen) toggleSheet(); drop(); }
    if (!seated) {
      if (k === 'arrowright') { wind.start(); touched = true; lp.travel(Math.min(n - 1, lp.cur + 1)); }
      if (k === 'arrowleft') { wind.start(); touched = true; lp.travel(Math.max(0, lp.cur - 1)); }
      if (k === 'arrowdown') { touched = true; lp.arrive(); } if (k === 'arrowup') { touched = true; lp.leave(); }
      return;
    }
    if (k === 'c') toggleSheet();
    if (k === 'n') endTurn();
    if (k === 'z') undo();
    if (k === 'enter' && picked && !picked.needsTarget && !picked.options) play(null);
    const hot = view?.cards.find((c) => c.hotkey?.toLowerCase() === k && c.tabs.includes('ready')); if (hot) pick(hot.id);
  }
  function toggleSheet() { sheetOpen = !sheetOpen; lp?.setQuiet(sheetOpen); if (sheetOpen) drop(); }
  /** you take your seat: the fight is laid out in the room and begins */
  function sit() { if (seated) return; touched = true; referee.boot(); seated = true; setTimeout(() => void referee.begin(), 1500); }

  $effect(() => { const v = view, p = picked; if (figs && seated) figs.sync(v, p && p.enabled ? p : null); });

  onMount(() => {
    const p = new LivingPainting(canvas); let alive = true;
    p.resize(window.innerWidth, window.innerHeight);
    p.load(['./places/watch-hill', './places/gilded-anchor']).then(async () => {
      if (!alive) return; lp = p; line = p.place.line;
      const f = new Figures(p), d = new Dice(p); await Promise.all([f.load(), d.load()]); figs = f; dice = d; director.figs = f; director.dice = d; director.gust = (s) => p.blow(s);
      p.onFrame = (dt, t) => { f.frame(dt, t); d.frame(dt); };
      p.onPhase = (ph) => { phase = ph; line = p.place.line; if (ph === 'painted' && p.cur === p.places.length - 1) p.minT = p.maxT; };
      p.onRest = () => { if (p.cur === p.places.length - 1) sit(); };
      p.resize(window.innerWidth, window.innerHeight); ready = true; (window as any).__vista = p; (window as any).__play = { referee, sit, dash, figs: f, dice: d, pick, aim, play, endTurn };
      if (!/[?&]step/.test(location.search)) { p.start(); const tk = () => { if (!alive) return; wind.update(p.wind); setTimeout(tk, 120); }; tk(); }
      if (/[?&]tavern/.test(location.search)) { touched = true; p.travel(1); }
    }).catch((e) => { err = 'This picture is drawn with WebGL and this browser would not start it.'; console.error(e); });
    const loop = () => { if (!alive) return; tick++; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    const rs = () => p.resize(window.innerWidth, window.innerHeight); window.addEventListener('resize', rs);
    return () => { alive = false; window.removeEventListener('resize', rs); p.dispose(); };
  });
</script>

<svelte:window onkeydown={key} />
<div class="root" class:reading={sheetOpen} class:aiming={!!picked?.needsTarget}>
  <canvas bind:this={canvas} onwheel={wheel} onclick={click} onpointermove={move}></canvas>
  {#if err}<p class="hint">{err}</p>{/if}
  {#if ready && !touched}<p class="hint">Scroll down slowly.</p>{/if}
  {#if ready && touched && phase === 'painted' && !seated}<p class="line"><span class="cap">{line.slice(0, 1)}</span>{line.slice(1)}</p>{#if lp && lp.cur < lp.places.length - 1}<p class="hint low">Keep scrolling to travel on. Scroll back and the paint leaves.</p>{/if}{/if}
  {#if view && seated && figs && dice}
    {#key dash.struck[HERO]}{#if dash.struck[HERO]}<div class="hurt"></div>{/if}{/key}
    {#if !sheetOpen}<Fight v={view} {figs} {dice} {tick} {picked} onend={endTurn} onundo={undo} onplay={() => play(null)} onoption={(o) => play(null, o)} onsay={(t) => void referee.sayWhatYouDo(t)} />{/if}
    <Hand cards={view.cards} picked={dash.picked} away={flight?.id ?? null} up={!sheetOpen && phase === 'painted' && view.phase === 'player'} onpick={pick} />
    <Paper hero={view.hero} open={sheetOpen} ontoggle={toggleSheet} hit={dash.struck[HERO] ?? 0} />
    {#if flight}
      <div class="fly" style:--x0="{flight.x0}px" style:--y0="{flight.y0}px" style:--x1="{flight.x1}px" style:--y1="{flight.y1}px" style:--paint={flight.paint}>
        <svg viewBox="0 0 100 100"><path d={flight.mark} fill-rule="evenodd" /></svg>
      </div>
    {/if}
  {/if}
</div>

<style>
  .root { position: fixed; inset: 0; overflow: hidden; background: #e9dfc6; user-select: none; -webkit-user-select: none; }
  .root.aiming canvas { cursor: crosshair; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .hint { position: absolute; left: 0; right: 0; bottom: 7%; margin: 0; text-align: center; font-family: var(--serif); font-style: italic; font-weight: 500; font-size: 24px; color: #2b1d17; pointer-events: none; animation: in 1.2s .6s both; }
  .hint.low { bottom: 3.2%; font-size: 19px; color: #f6efdc; text-shadow: 0 1px 0 rgba(0,0,0,.5), 0 0 18px rgba(0,0,0,.6); animation: in 1.6s 2.2s both; }
  .line { position: absolute; right: 5%; bottom: 8.5%; margin: 0; max-width: 46%; text-align: right; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 2.5vw, 44px); line-height: 1.1; letter-spacing: -.01em; color: #f6efdc; text-shadow: 0 2px 0 rgba(20,10,20,.45), 0 0 30px rgba(20,10,30,.55); pointer-events: none; animation: in 1.6s .3s both; }
  .cap { font-style: italic; font-size: 1.7em; line-height: .6; margin-right: .02em; }
  @keyframes in { from { opacity: 0; translate: 0 10px; } to { opacity: 1; translate: 0 0; } }
  /* you were hit: red comes in from the edges of the room for a moment */
  .hurt { position: absolute; inset: 0; pointer-events: none; box-shadow: inset 0 0 180px 40px rgba(210,20,40,.75); animation: hurt .8s ease-out both; z-index: 3; }
  @keyframes hurt { from { opacity: 1; } to { opacity: 0; } }
  /* the card you played, crossing the room: paper that turns to its own colour as it lands */
  .fly { position: absolute; left: 0; top: 0; width: 160px; height: 240px; margin: -120px 0 0 -80px; border-radius: 5px 9px 6px 8px; background: radial-gradient(120% 90% at 30% 10%, #f6eedb, #e9dec6 70%, #ddd0b4); box-shadow: 0 30px 50px rgba(10,4,8,.6); display: grid; place-items: center; pointer-events: none; z-index: 30; animation: fly .43s cubic-bezier(.5,0,.75,.4) both; }
  .fly svg { width: 110px; height: 110px; fill: #1b1114; animation: flymark .43s both; }
  @keyframes fly { 0% { transform: translate(var(--x0), var(--y0)) scale(1.16) rotate(-2deg); } 70% { opacity: 1; filter: none; } 100% { transform: translate(var(--x1), var(--y1)) scale(.34) rotate(22deg); opacity: 0; background: var(--paint); filter: brightness(1.8) blur(2px); } }
  @keyframes flymark { 60% { fill: #1b1114; } 100% { fill: var(--paint); } }
</style>
