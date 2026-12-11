<script lang="ts">
  // The place is the screen. The world is paint; everything that belongs to the game is paper laid over it.
  import { onMount } from 'svelte';
  import { LivingPainting, type Phase } from '../poc4/LivingPainting';
  import { WindSound } from '../poc4/wind';
  import { Referee } from '../game/referee';
  import type { CardView, Tab } from '../game/types';
  import { HERO } from '../game/setup';
  import { dash } from '../poc/state.svelte';
  import { sound } from '../app/audio';
  import { elementOf } from '../poc/elements';
  import { PaintingDirector } from './director';
  import { Figures } from './Figures';
  import { Dice } from './Dice';
  import { HandGL } from './HandGL';
  import Paper from './Paper.svelte';
  import Hand from './Hand.svelte';
  import Fight from './Fight.svelte';

  let canvas: HTMLCanvasElement;
  let lp: LivingPainting | null = null; let figs = $state.raw<Figures | null>(null); let dice = $state.raw<Dice | null>(null); let hand = $state.raw<HandGL | null>(null); let tab = $state<Tab>('ready');
  const wind = new WindSound();
  let phase = $state<Phase>('ink'); let ready = $state(false); let touched = $state(false); let line = $state(''); let err = $state('');
  let seated = $state(false); let sheetOpen = $state(false); let tick = $state(0);
  let overCard = $state(false);
  let winH = $state(typeof window === 'undefined' ? 720 : window.innerHeight);
  // the words over your hand sit just above the tops of your cards, at any size of window (the same measure HandGL lays the cards out by)
  const pileLift = $derived(230*Math.max(0.72, Math.min(1.45, winH/720)) + 8);
  let here = $state(false);          // you are in the room where the fight is, and it is painted
  let toldBack = $state(false);
  const waiting: (() => void)[] = []; const sleepers: { at: number; go: () => void }[] = [];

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
  /** the card leaves your hand, crosses the room, is destroyed by its own kind of damage, and then the rules resolve it */
  function play(targetId: string | null, option: string | null = null) {
    const c = picked; if (!c || !c.enabled || dash.flying) return;
    if (c.needsTarget && (!targetId || !c.targets[targetId]?.legal)) { sound.play('ui.deny'); return; }
    const { el } = elementOf(c); director.el = el; sound.play('card.play');
    const id = c.id; dash.flying = true; dash.hint = ''; dash.picked = null; lp?.blow(0.5);
    const go = () => { dash.flying = false; void referee.playCard(id, targetId, option); };
    const type = c.tags.find((t) => ['slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'lightning', 'thunder', 'acid', 'poison', 'necrotic', 'radiant', 'psychic', 'force'].includes(t));
    if (hand) void hand.play(id, targetId && figs ? figs.sceneOf(targetId) : null, type).then(go); else go();
  }
  function endTurn() { if (!myTurn) return; drop(); sound.play('turn.end'); void referee.endTurn(); }
  function undo() { if (!view?.canUndo) return; drop(); void referee.undo(); }

  // ---- the picture
  // the wheel is your hand on the picture, always: you can scroll back out of the room and the fight waits for you
  function wheel(e: WheelEvent) { if (!lp || sheetOpen || dash.reaction || dash.choice) return; touched = true; if (seated && here && e.deltaY > 0) lp.blow(Math.min(0.6, Math.abs(e.deltaY)/400)); else lp.scrub(e.deltaY); }
  function move(e: PointerEvent) {
    if (!lp) return; lp.pointer(e.clientX, e.clientY);
    const mine = seated && here && hand ? hand.at(e.clientX, e.clientY) : null; if (hand && mine !== hand.hover) { hand.hover = mine; if (mine) sound.play('ui.hover', { gain: 0.5 }); } overCard = !!mine;
    if (seated && here && figs) { const id = mine ? null : figs.at(e.clientX, e.clientY); if (id !== dash.hoverTarget) { dash.hoverTarget = id; figs.hover = id; if (id && picked?.targets[id]?.legal) sound.play('ui.hover'); } }
  }
  function click(e: MouseEvent) {
    if (!lp) return; wind.start(); sound.start(); touched = true;
    if (sheetOpen) { toggleSheet(); return; }
    if (seated && here && hand) { const mine = hand.at(e.clientX, e.clientY); if (mine) { pick(mine); return; } }
    if (seated && here && figs) { const id = figs.at(e.clientX, e.clientY); if (id && picked?.needsTarget) { aim(id); return; } if (picked) { drop(); return; } lp.blow(0.9); return; }
    if (lp.phase === 'ink') lp.arrive(); else lp.blow(0.9);
  }
  function key(e: KeyboardEvent) {
    if (!lp || (e.target as HTMLElement)?.tagName === 'INPUT') return; const n = lp.places.length; const k = e.key.toLowerCase();
    if (k === 'escape') { if (sheetOpen) toggleSheet(); drop(); }
    if (k === 'arrowright') { wind.start(); touched = true; lp.travel(Math.min(n - 1, lp.cur + 1)); }
    if (k === 'arrowleft') { wind.start(); touched = true; lp.travel(Math.max(0, lp.cur - 1)); }
    if (!seated || !here) { if (k === 'arrowdown') { touched = true; lp.arrive(); } if (k === 'arrowup') { touched = true; lp.leave(); } return; }
    if (k === 'c') toggleSheet();
    if (k === 'n') endTurn();
    if (k === 'z') undo();
    if (k === 'enter' && picked && !picked.needsTarget && !picked.options) play(null);
    const hot = view?.cards.find((c) => c.hotkey?.toLowerCase() === k && c.tabs.includes('ready')); if (hot) pick(hot.id);
  }
  function toggleSheet() { sheetOpen = !sheetOpen; if (sheetOpen) drop(); }
  /** you take your seat: the fight is laid out in the room and begins */
  function sit() { if (seated) return; touched = true; referee.boot(); seated = true; setTimeout(() => void referee.begin(), 1500); }

  $effect(() => { const v = view, p = picked; if (figs && seated) figs.sync(v, p && p.enabled ? p : null); });
  // your hand shows the pile you are looking at, and is up only when it is your turn and you are in the room
  const handUp = $derived(!!view && seated && here && !sheetOpen && view.phase === 'player');
  $effect(() => { const v = view, t = tab, p = dash.picked, u = handUp; if (hand && v) hand.sync(u || dash.flying ? v.cards.filter((c) => c.tabs.includes(t)) : [], p, u); });
  // while you read your sheet, or are being asked something, the room goes back to its drawing
  const drawnNow = $derived(sheetOpen || !!dash.reaction || !!dash.choice);
  $effect(() => { lp?.setQuiet(drawnNow); void ready; });

  onMount(() => {
    const p = new LivingPainting(canvas); let alive = true;
    p.resize(window.innerWidth, window.innerHeight);
    p.load(['./places/watch-hill', './places/gilded-anchor']).then(async () => {
      if (!alive) return; lp = p; line = p.place.line;
      const f = new Figures(p), d = new Dice(p), hd = new HandGL(p); await Promise.all([f.load(), d.load(), hd.load()]); figs = f; dice = d; hand = hd; director.figs = f; director.dice = d; director.gust = (s) => p.blow(s);
      director.hush = (on) => p.setHush(on);
      director.clock = (ms) => new Promise((go) => sleepers.push({ at: p.time + ms/1000, go }));
      director.gate = () => (here ? Promise.resolve() : new Promise((go) => waiting.push(go)));
      p.onFrame = (dt, t) => {
        f.hush = p.hush; hd.hush = p.hush; f.frame(dt, t); hd.frame(dt, t); d.frame(dt);
        const h = p.cur === p.places.length - 1 && p.T > p.maxT - 0.012; if (h !== here) { here = h; if (h) while (waiting.length) waiting.shift()!(); else drop(); }
        for (let i = sleepers.length - 1; i >= 0; i--) if (t >= sleepers[i].at) sleepers.splice(i, 1)[0].go();
      };
      p.onPhase = (ph) => { phase = ph; line = p.place.line; };
      p.onRest = () => { if (p.cur === p.places.length - 1) sit(); };
      p.resize(window.innerWidth, window.innerHeight); ready = true; (window as any).__vista = p; (window as any).__play = { referee, director, sit, dash, figs: f, dice: d, hand: hd, pick, aim, play, endTurn };
      if (!/[?&]step/.test(location.search)) { p.start(); const tk = () => { if (!alive) return; wind.update(p.wind); setTimeout(tk, 120); }; tk(); }
      if (/[?&]tavern/.test(location.search)) { touched = true; p.travel(1); }
    }).catch((e) => { err = 'This picture is drawn with WebGL and this browser would not start it.'; console.error(e); });
    const loop = () => { if (!alive) return; tick++; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    const rs = () => { p.resize(window.innerWidth, window.innerHeight); winH = window.innerHeight; }; window.addEventListener('resize', rs);
    return () => { alive = false; window.removeEventListener('resize', rs); p.dispose(); };
  });
</script>

<svelte:window onkeydown={key} />
<div class="root" class:reading={sheetOpen} class:aiming={!!picked?.needsTarget} class:reaching={overCard}>
  <canvas bind:this={canvas} onwheel={wheel} onclick={click} onpointermove={move}></canvas>
  {#if err}<p class="hint">{err}</p>{/if}
  {#if ready && !touched}<p class="hint">Scroll down slowly.</p>{/if}
  {#if ready && touched && phase === 'painted' && !(seated && here)}<p class="line"><span class="cap">{line.slice(0, 1)}</span>{line.slice(1)}</p>{#if lp && lp.cur < lp.places.length - 1}<p class="hint low">Keep scrolling to travel on. Scroll back and the paint leaves.</p>{/if}{/if}
  {#if view && seated && figs && dice}
    {#key dash.struck[HERO]}{#if dash.struck[HERO]}<div class="hurt"></div>{/if}{/key}
    {#if !sheetOpen && here}<Fight v={view} {figs} {dice} {tick} {picked} drawn={drawnNow} onend={endTurn} onundo={undo} onplay={() => play(null)} onoption={(o) => play(null, o)} onsay={(t) => void referee.sayWhatYouDo(t)} />{/if}
    <Hand cards={view.cards} {tab} up={handUp} quiet={!!dash.picked || overCard} lift={pileLift} ontab={(t) => { tab = t; drop(); }} />
    {#if here || sheetOpen}<Paper hero={view.hero} open={sheetOpen} ontoggle={toggleSheet} hit={dash.struck[HERO] ?? 0} />{/if}
    {#if here && !sheetOpen && view.phase === 'player' && !toldBack}<p class="back" onanimationend={() => (toldBack = true)}>Scroll up to step back out. The fight waits.</p>{/if}
  {/if}
</div>

<style>
  .root { position: fixed; inset: 0; overflow: hidden; background: #e9dfc6; user-select: none; -webkit-user-select: none; }
  .root.aiming canvas { cursor: crosshair; }
  .root.reaching canvas { cursor: pointer; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .hint { position: absolute; left: 0; right: 0; bottom: 7%; margin: 0; text-align: center; font-family: var(--serif); font-style: italic; font-weight: 500; font-size: 24px; color: #2b1d17; pointer-events: none; animation: in 1.2s .6s both; }
  .hint.low { bottom: 3.2%; font-size: 19px; color: #f6efdc; text-shadow: 0 1px 0 rgba(0,0,0,.5), 0 0 18px rgba(0,0,0,.6); animation: in 1.6s 2.2s both; }
  .line { position: absolute; right: 5%; bottom: 8.5%; margin: 0; max-width: 46%; text-align: right; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 2.5vw, 44px); line-height: 1.1; letter-spacing: -.01em; color: #f6efdc; text-shadow: 0 2px 0 rgba(20,10,20,.45), 0 0 30px rgba(20,10,30,.55); pointer-events: none; animation: in 1.6s .3s both; }
  .back { position: absolute; right: 22px; top: 18px; margin: 0; font-family: var(--serif); font-style: italic; font-size: 17px; color: #f6efdc; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 14px #000; pointer-events: none; animation: back 9s both; }
  @keyframes back { 0% { opacity: 0; } 8% { opacity: .9; } 85% { opacity: .9; } 100% { opacity: 0; } }
  .cap { font-style: italic; font-size: 1.7em; line-height: .6; margin-right: .02em; }
  @keyframes in { from { opacity: 0; translate: 0 10px; } to { opacity: 1; translate: 0 0; } }
  /* you were hit: red comes in from the edges of the room for a moment */
  .hurt { position: absolute; inset: 0; pointer-events: none; box-shadow: inset 0 0 180px 40px rgba(210,20,40,.75); animation: hurt .8s ease-out both; z-index: 3; }
  @keyframes hurt { from { opacity: 1; } to { opacity: 0; } }
</style>
