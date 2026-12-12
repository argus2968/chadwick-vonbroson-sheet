<script lang="ts">
  // The place is the screen. The world is paint; everything that belongs to the game is paper laid over it.
  // This file only listens to your hands and to the game, and passes each to the other. It decides nothing about the rules.
  import { onMount, tick as settled } from 'svelte';
  import { Stage, type CardView, type PaintPhase, type Perf, type PlayerCommand, type SessionHost, type Tab } from '@table/stage';
  import { Table } from '../state/table.svelte';
  import { FixtureHost } from '../host/FixtureHost';
  import Sheet from './Sheet.svelte';
  import Piles from './Piles.svelte';
  import Fight from './Fight.svelte';
  import PerfLine from './Perf.svelte';

  let { host }: { host: SessionHost } = $props();
  const table = new Table();
  const q = new URLSearchParams(location.search);
  const recording = $derived(host instanceof FixtureHost ? host : null);

  let canvas: HTMLCanvasElement;
  let stage = $state.raw<Stage | null>(null);
  let wanted = $state<Tab>('ready'); let paint = $state<PaintPhase>('ink'); let touched = $state(false); let err = $state('');
  let sheetOpen = $state(false); let tick = $state(0); let overCard = $state(false); let toldBack = $state(false); let said = $state('');
  let here = $state(false);          // you are in the place where the game is, and it is painted
  let busy = $state(false);          // something that happened is still being played
  let perf = $state.raw<Perf | null>(null); let nextWords = $state('');
  let lift = $state(240);

  const view = $derived(table.view);
  const picked = $derived<CardView | null>(table.picked && view ? view.cards.find((c) => c.id === table.picked) ?? null : null);
  const asked = $derived(!!view && (!!view.reaction || !!view.choice || !!view.pendingRoll));
  const myTurn = $derived(!!view && view.phase === 'player' && here && !table.flying);
  const inScene = $derived(!!view && view.phase === 'scene');

  async function send(c: PlayerCommand): Promise<boolean> { const r = await host.command(c); if (!r.ok) table.tell(r.error); return r.ok; }

  // ---- your hand
  function pick(id: string) {
    const c = view?.cards.find((x) => x.id === id); if (!c || table.flying || view?.phase !== 'player') return;
    if (table.picked === id) { if (c.enabled && !c.needsTarget && !c.options) play(null); else drop(); return; }
    table.picked = id; table.tell(c.enabled ? '' : c.disabledReason, 0);
  }
  function drop() { table.picked = null; table.tell(''); }
  function aim(id: string) {
    const c = picked; if (!c || !c.needsTarget) return; const t = c.targets[id];
    if (!t?.legal) { table.tell(t?.reason ?? 'Not a target for this'); return; }
    play(id);
  }
  /** the card leaves your hand, crosses the place, is destroyed by its own kind of damage, and then the game is told */
  function play(targetId: string | null, option: string | null = null) {
    const c = picked, s = stage; if (!c || !c.enabled || table.flying || !s) return;
    if (c.needsTarget && (!targetId || !c.targets[targetId]?.legal)) return;
    const cmd: PlayerCommand = { t: 'play_card', cardId: c.id, ...(targetId ? { targetId } : {}), ...(option ? { option } : {}) };
    const no = recording?.refuses(cmd); if (no) { table.tell(no); return; }
    table.flying = true; table.picked = null; table.tell(''); s.lp.blow(0.5);
    void s.hand.play(c.id, targetId ? s.figures.sceneOf(targetId) : null).then(() => { table.flying = false; void send(cmd); });
  }
  function endTurn() { if (!myTurn) return; drop(); void send({ t: 'end_turn' }); }
  function undo() { if (!view?.canUndo) return; drop(); void send({ t: 'undo' }); }
  function answer(kind: 'reaction' | 'choice' | 'roll', promptId: string, optionId: string) {
    void send(kind === 'reaction' ? { t: 'respond_reaction', promptId, optionId } : kind === 'choice' ? { t: 'respond_choice', promptId, optionId } : { t: 'respond_roll', promptId });
  }
  function sayIt(e: SubmitEvent) { e.preventDefault(); const t = said.trim(); if (!t) return; said = ''; void send({ t: 'say_action', text: t }); }

  /** a recorded game can play its own next move, through the same hands you would use */
  async function doRecorded() {
    const c = recording?.next(), s = stage; if (!c || !s || !view || busy || table.flying) return;
    if (c.t !== 'play_card') { drop(); void send(c.t === 'say_action' ? { t: 'say_action', text: 'I head down to the docks.' } : c); return; }
    const card = view.cards.find((x) => x.id === c.cardId); if (!card) return;
    if (!card.tabs.includes(tab)) wanted = card.tabs[0] ?? 'ready';
    table.picked = c.cardId; await settled(); await new Promise((r) => setTimeout(r, 620));
    if (table.picked === c.cardId) play(c.targetId ?? null, c.option ?? null);
  }

  // ---- the picture
  // the wheel is your hand on the picture, always: you can scroll back out of a place and the game waits for you
  function wheel(e: WheelEvent) { const s = stage; if (!s || sheetOpen || asked) return; touched = true; if (here && e.deltaY > 0) s.lp.blow(Math.min(0.6, Math.abs(e.deltaY)/400)); else s.lp.scrub(e.deltaY); }
  function move(e: PointerEvent) {
    const s = stage; if (!s) return; s.lp.pointer(e.clientX, e.clientY);
    const mine = here ? s.hand.at(e.clientX, e.clientY) : null; s.hand.hover = mine; overCard = !!mine;
    const id = here && !mine ? s.figures.at(e.clientX, e.clientY) : null; if (id !== table.hover) { table.hover = id; s.figures.hover = id; }
  }
  function click(e: MouseEvent) {
    const s = stage; if (!s) return; touched = true;
    if (sheetOpen) { sheetOpen = false; return; }
    if (here) {
      const mine = s.hand.at(e.clientX, e.clientY); if (mine) { pick(mine); return; }
      const id = s.figures.at(e.clientX, e.clientY); if (id && picked?.needsTarget) { aim(id); return; }
      if (picked) { drop(); return; }
      s.director.hurry(); s.lp.blow(0.9); return;
    }
    if (s.lp.phase === 'ink') s.lp.arrive(); else s.lp.blow(0.9);
  }
  function key(e: KeyboardEvent) {
    const s = stage; if (!s || (e.target as HTMLElement)?.tagName === 'INPUT') return; const k = e.key.toLowerCase();
    if (k === 'escape') { sheetOpen = false; drop(); }
    if (k === 'arrowright') { touched = true; s.lp.step(1); }
    if (k === 'arrowleft') { touched = true; s.lp.step(-1); }
    if (!here) { if (k === 'arrowdown') { touched = true; s.lp.arrive(); } if (k === 'arrowup') { touched = true; s.lp.leave(); } return; }
    if (k === 'c') { sheetOpen = !sheetOpen; if (sheetOpen) drop(); }
    if (k === 'n') endTurn();
    if (k === 'z') undo();
    if (k === 'enter' && picked && !picked.needsTarget && !picked.options) play(null);
    const hot = view?.cards.find((c) => c.hotkey?.toLowerCase() === k && c.tabs.includes('ready')); if (hot) pick(hot.id);
  }

  // your hand shows the pile you are looking at, and is up only when it is yours to play and you are in the place
  const handUp = $derived(!!view && here && !sheetOpen && view.phase === 'player');
  $effect(() => { const s = stage, v = view, t = tab, p = table.picked, u = handUp, f = table.flying; if (s && v) s.setHand(u || f ? v.cards.filter((c) => c.tabs.includes(t)) : [], p, u); });
  // while you read your sheet, or are being asked something, the place goes back to its drawing
  const drawnNow = $derived(sheetOpen || asked);
  $effect(() => { stage?.lp.setQuiet(drawnNow); });
  $effect(() => { if (view && picked === null && table.picked) table.picked = null; });
  // the pile you are looking at is the one you chose, for as long as there is anything in it; otherwise the first that has something
  const PILES: Tab[] = ['ready', 'attacks', 'spells', 'bonus', 'reactions', 'items', 'moves'];
  const tab = $derived<Tab>(!view || view.cards.some((c) => c.tabs.includes(wanted)) ? wanted : PILES.find((t) => view.cards.some((c) => c.tabs.includes(t))) ?? wanted);

  onMount(() => {
    let alive = true; let off = () => {};
    const s = new Stage(canvas, { assetBase: host.assetBase, lettering: table, onView: (v) => { table.view = v; } });
    const size = () => { s.resize(window.innerWidth, window.innerHeight); s.left = Math.min(500, window.innerWidth*0.42); lift = s.hand.lift; };
    size(); window.addEventListener('resize', size);
    s.lp.onPhase = (p) => { paint = p; };
    s.lp.onError = (id) => { err = `The place called "${id}" could not be opened.`; };
    s.load().then(async () => {
      if (!alive) return; stage = s; lift = s.hand.lift;
      off = host.subscribe((m) => {
        if (m.type === 'snapshot') s.director.snapshot(m.view); else if (m.type === 'frames') s.director.push(m.frames, m.view);
        else if (m.type === 'ai_status' && table.view) table.view = { ...table.view, aiStatus: { state: m.state, label: m.label } };
      });
      const v = await host.state(); if (alive && !s.view) s.director.snapshot(v);
      (window as unknown as Record<string, unknown>).__table = { stage: s, table, host, send, pick, aim, play, endTurn, doRecorded };
      if (!q.has('step')) s.start();
    }).catch((e) => { err = 'This picture is drawn with WebGL, and this browser would not start it.'; console.error(e); });
    const loop = () => {
      if (!alive) return; tick++;
      const h = s.lp.atHome; if (h !== here) { here = h; if (!h) drop(); }
      const b = s.director.busy; if (b !== busy) busy = b;
      if (recording && tick % 12 === 0) { const w = recording.nextInWords(); if (w !== nextWords) nextWords = w; }
      if (q.has('perf') && tick % 15 === 0) perf = s.perf();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return () => { alive = false; off(); window.removeEventListener('resize', size); s.dispose(); };
  });
</script>

<svelte:window onkeydown={key} />
<div class="root" class:aiming={!!picked?.needsTarget} class:reaching={overCard}>
  <canvas bind:this={canvas} onwheel={wheel} onclick={click} onpointermove={move}></canvas>
  {#if err}<p class="hint">{err}</p>{/if}
  {#if stage && !touched && paint === 'ink'}<p class="hint">Scroll down slowly.</p>{/if}
  {#if view && stage}
    {#key table.struck}{#if table.struck}<div class="hurt"></div>{/if}{/key}
    <!-- what is being said: the narrator's words, or whoever is speaking -->
    {#if here && !sheetOpen && !asked && inScene}
      <p class="line">{#if view.speaker}<b>{view.speaker.name}</b>{view.speaker.text}{:else if view.narration}<span class="cap">{view.narration.slice(0, 1)}</span>{view.narration.slice(1)}{/if}</p>
      {#if !busy}<form class="say" onsubmit={sayIt}><input bind:value={said} placeholder="Say what you do…" autocomplete="off" spellcheck="false" /></form>{/if}
    {/if}
    {#if view.aiStatus.state === 'thinking' || view.aiStatus.state === 'acting'}<p class="thinking">{view.aiStatus.label ?? 'The table is thinking.'}</p>{/if}
    {#if here && !sheetOpen}<Fight v={view} {table} {stage} {tick} {picked} drawn={drawnNow} onend={endTurn} onundo={undo} onplay={() => play(null)} onoption={(o) => play(null, o)} onsay={(t) => void send({ t: 'say_action', text: t })} onanswer={answer} />{/if}
    <Piles cards={view.cards} {tab} up={handUp} quiet={!!table.picked || overCard} {lift} ontab={(t) => { wanted = t; drop(); }} />
    {#if here || sheetOpen}<Sheet hero={view.hero} open={sheetOpen} ontoggle={() => { sheetOpen = !sheetOpen; if (sheetOpen) drop(); }} hit={table.struck} assets={host.assetBase} />{/if}
    {#if here && !sheetOpen && view.phase === 'player' && !toldBack}<p class="back" onanimationend={() => (toldBack = true)}>Scroll up to step back out. The game waits.</p>{/if}
    {#if recording && here && !sheetOpen && !busy && !table.flying && view.phase !== 'victory' && view.phase !== 'defeat'}
      <div class="rec"><i>A recorded game. Next in it: {nextWords}.</i><button onclick={() => void doRecorded()}>Do that</button></div>
    {/if}
  {/if}
  {#if perf}<PerfLine p={perf} />{/if}
</div>

<style>
  .root { position: fixed; inset: 0; overflow: hidden; background: #e9dfc6; user-select: none; -webkit-user-select: none; }
  .root.aiming canvas { cursor: crosshair; }
  .root.reaching canvas { cursor: pointer; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  /* written on the drawing: the paper is rubbed bare round the words, the way it is round the lettering on a card */
  .hint { position: absolute; left: 0; right: 0; bottom: 7%; margin: 0; text-align: center; font-family: var(--serif); font-style: italic; font-weight: 600; font-size: 26px; color: #1b1114; text-shadow: 0 0 5px #efe6d2, 0 0 12px #efe6d2, 0 0 22px #efe6d2, 0 0 34px #efe6d2; pointer-events: none; animation: in 1.2s .6s both; }
  /* the narrator's words stand where the name of the place stood, once it has gone */
  .line { position: absolute; left: 34%; right: 8%; top: 9%; margin: 0; text-align: center; font-family: var(--serif); font-weight: 500; font-size: clamp(22px, 2.1vw, 36px); line-height: 1.16; letter-spacing: -.01em; color: #fbf5e6; text-shadow: 0 2px 0 rgba(20,10,20,.75), 0 0 14px rgba(20,10,30,.85), 0 0 38px rgba(20,10,30,.7); pointer-events: none; animation: in 1.6s .3s both; z-index: 4; }
  .line b { display: block; font-size: .62em; font-style: italic; font-weight: 700; letter-spacing: .01em; margin-bottom: 4px; }
  .cap { font-style: italic; font-size: 1.7em; line-height: .6; margin-right: .02em; }
  .say { position: absolute; right: 5%; bottom: 9%; width: min(480px, 44%); z-index: 5; animation: in 1s 1.2s both; }
  .say input { width: 100%; padding: 4px 6px 7px; font: italic 500 22px var(--serif); color: #f6efdc; background: transparent; border: 0; border-bottom: 2px dashed rgba(246,239,220,.6); outline: none; text-align: right; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 14px rgba(0,0,0,.6); }
  .say input::placeholder { color: rgba(246,239,220,.78); } .say input:focus { border-bottom-style: solid; border-bottom-color: #f6efdc; }
  .thinking { position: absolute; left: 0; right: 0; top: 14px; margin: 0; text-align: center; font-style: italic; font-size: 18px; color: #f6efdc; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 14px #000; pointer-events: none; z-index: 7; animation: breathe 2.4s ease-in-out infinite; }
  .back { position: absolute; right: 22px; top: 18px; margin: 0; font-family: var(--serif); font-style: italic; font-size: 17px; color: #f6efdc; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 14px #000; pointer-events: none; animation: back 9s both; z-index: 5; }
  .rec { position: absolute; left: 0; top: 14px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 8px 18px 10px 16px; max-width: 290px; color: #1b1114; background: linear-gradient(#f8f0dd, #e6dabf); border-radius: 0 4px 6px 0; box-shadow: 0 8px 20px rgba(10,4,8,.5); z-index: 7; }
  .rec i { font-size: 15px; line-height: 1.25; } .rec button { padding: 4px 14px 5px; font: italic 700 17px var(--serif); color: #f6efdc; background: #1b1114; border-radius: 3px; }
  @keyframes back { 0% { opacity: 0; } 8% { opacity: .9; } 85% { opacity: .9; } 100% { opacity: 0; } }
  @keyframes breathe { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
  @keyframes in { from { opacity: 0; translate: 0 10px; } to { opacity: 1; translate: 0 0; } }
  /* you were hit: red comes in from the edges of the place for a moment */
  .hurt { position: absolute; inset: 0; pointer-events: none; box-shadow: inset 0 0 180px 40px rgba(210,20,40,.75); animation: hurt .8s ease-out both; z-index: 3; }
  @keyframes hurt { from { opacity: 1; } to { opacity: 0; } }
</style>
