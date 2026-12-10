<script lang="ts">
  import { ui } from '../app/store.svelte';
  import { restart } from '../app/game';
  const v = $derived(ui.view!);
  const won = $derived(v.phase === 'victory');
</script>

<div class="end" style:top="{Math.max(120, ui.tableTop * 0.56)}px">
  <span class="lab k">{won ? 'The fight is over' : 'The party has fallen'}</span>
  <div class="row">
    <div><span class="a n">{v.stats.rounds}</span><span class="lab">rounds</span></div>
    <div><span class="a n">{v.stats.dealt}</span><span class="lab">damage dealt</span></div>
    <div><span class="a n">{v.stats.taken}</span><span class="lab">taken by you</span></div>
    <div><span class="a n">{v.stats.crits}</span><span class="lab">critical hits</span></div>
  </div>
  {#if v.stats.kills.length}<span class="f line">Out of the fight: {v.stats.kills.join(', ')}.</span>{/if}
  {#if v.stats.nat20Die}<span class="f line gold">Your d20 keeps a gold numeral until its next natural 1.</span>{/if}
  <button class="again" onclick={restart}><span class="lab">Play it again</span></button>
</div>

<style>
  .end { position: absolute; left: 50%; z-index: 62; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 22px 34px; background: rgba(12,7,9,.78); border-top: 1px solid rgba(208,168,92,.5); border-bottom: 1px solid rgba(208,168,92,.5); animation: in 1s 2.6s both; }
  .k { color: var(--brass); }
  .row { display: flex; gap: 34px; }
  .row div { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .n { font-size: 40px; font-weight: 700; line-height: 1; color: var(--cream); }
  .row .lab { color: var(--mute); font-size: 10px; }
  .line { font-size: 15px; font-style: italic; color: var(--mute); }
  .gold { color: var(--gold); }
  .again { margin-top: 6px; height: 44px; padding: 0 26px; border: 1px solid var(--brass); display: grid; place-items: center; transition: background .18s; }
  .again:hover { background: rgba(208,168,92,.18); }
  @keyframes in { from { opacity: 0; transform: translateX(-50%) translateY(14px); } }
</style>
