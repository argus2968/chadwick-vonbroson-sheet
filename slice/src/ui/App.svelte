<script lang="ts">
  import { onMount } from 'svelte';
  import { ui } from '../app/store.svelte';
  import { init, stage, drop, endTurn, undo, pick, playPicked, cardById } from '../app/game';
  import { sound } from '../app/audio';
  import TopBar from './TopBar.svelte';
  import StageOverlay from './StageOverlay.svelte';
  import Table from './Table.svelte';
  import Prompts from './Prompts.svelte';
  import Panels from './Panels.svelte';
  import Titles from './Titles.svelte';
  import CardFly from './CardFly.svelte';
  import TitleScreen from './TitleScreen.svelte';
  import EndCard from './EndCard.svelte';

  let canvas: HTMLCanvasElement;
  let w = $state(window.innerWidth), h = $state(window.innerHeight);
  const view = $derived(ui.view);
  const mode = $derived(!view || !ui.started || view.phase === 'title' ? 'title' : ui.sheetOpen ? 'sheet' : view.isPlayerTurn || view.phase === 'deathsave' ? 'turn' : 'low');
  const tableH = $derived(mode === 'sheet' ? Math.min(650, Math.round(h * 0.71)) : mode === 'turn' ? 338 : mode === 'title' ? 0 : 178);

  $effect(() => {
    const top = h - tableH;
    ui.tableTop = top;
    if (ui.loaded) stage.setTableTop(top);
  });

  function onResize() { w = window.innerWidth; h = window.innerHeight; if (ui.loaded) stage.resize(w, h, h - tableH); }
  function onPointer(e: PointerEvent) { if (ui.loaded) stage.pointer((e.clientX / w) * 2 - 1, (e.clientY / Math.max(1, h - tableH)) * 2 - 1); }
  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (ui.picked) drop(); else if (ui.panel) ui.panel = null; else if (ui.sheetOpen) ui.sheetOpen = false; return; }
    if (!view || !ui.started) return;
    if (k === 'c') { ui.sheetOpen = !ui.sheetOpen; sound.play(ui.sheetOpen ? 'ui.open' : 'ui.close'); return; }
    if (k === 'l') { ui.panel = ui.panel === 'log' ? null : 'log'; sound.play('ui.tab'); return; }
    if (k === 'p') { ui.panel = ui.panel === 'party' ? null : 'party'; sound.play('ui.tab'); return; }
    if (k === 'n') { endTurn(); return; }
    if (k === 'z') { undo(); return; }
    if (k === 'enter' && ui.picked) { const c = cardById(ui.picked); if (c && !c.needsTarget && !c.options) playPicked(); return; }
    const hot = view.cards.find((c) => c.hotkey?.toLowerCase() === k && c.tabs.includes('ready'));
    if (hot) { ui.tab = 'ready'; pick(hot.id); }
  }

  onMount(() => {
    void init(canvas).then(() => onResize());
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', onPointer);
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey); window.removeEventListener('pointermove', onPointer); };
  });
</script>

<div class="root" class:hold={!!ui.reaction}>
  <canvas bind:this={canvas}></canvas>
  {#if view && ui.started && view.phase !== 'title'}
    <StageOverlay {w} {h} />
    <TopBar />
    <Table {tableH} {mode} {w} />
    <Panels />
    <Prompts />
  {/if}
  <CardFly />
  <Titles />
  {#if view && (view.phase === 'victory' || view.phase === 'defeat')}<EndCard />{/if}
  {#if !ui.started}<TitleScreen />{/if}
  <div class="grain"></div>
</div>

<style>
  .root { position: fixed; inset: 0; overflow: hidden; background: #0c0709; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .grain { position: absolute; inset: 0; pointer-events: none; background-image: url('../../public/art/tooth.png'); background-size: 256px 256px; mix-blend-mode: soft-light; opacity: .5; z-index: 90; }
</style>
