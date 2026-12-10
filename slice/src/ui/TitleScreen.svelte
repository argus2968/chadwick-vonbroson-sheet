<script lang="ts">
  import { ui } from '../app/store.svelte';
  import { begin } from '../app/game';
  const pct = $derived(Math.round(ui.loadProgress * 100));
</script>

<div class="wrap">
  <div class="card">
    <span class="lab kicker">A fight in three zones · one player's seat</span>
    <h1 class="f">The Gilded Anchor</h1>
    <p class="f sub">Red dusk on the docks. Captain Brass and his corsairs have picked the wrong tavern.</p>
    {#if ui.loaded}
      <button class="go" onclick={begin}><span class="lab">Take your seat</span></button>
      <span class="sm note">Sound starts when you click. Best in a wide window.</span>
    {:else if ui.loadError}
      <span class="sm note" style="color:var(--cream);max-width:440px;text-align:center;line-height:1.45">{ui.loadError}</span>
    {:else}
      <div class="bar"><span style:width="{pct}%"></span></div>
      <span class="sm note">Laying out the table… {pct}%</span>
    {/if}
  </div>
</div>

<style>
  .wrap { position: absolute; inset: 0; z-index: 80; display: grid; place-items: center; background: radial-gradient(ellipse at 50% 40%, rgba(18,11,14,.2), rgba(12,7,9,.86) 70%); }
  .card { display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; padding: 20px; animation: rise .9s cubic-bezier(.2,.8,.2,1) both; }
  .kicker { color: var(--brass); }
  h1 { margin: 0; font-size: clamp(54px, 8.4vw, 132px); font-weight: 600; font-style: italic; letter-spacing: -.02em; line-height: .92; color: var(--cream); text-shadow: 0 4px 40px rgba(8,4,6,.9); }
  .sub { margin: 0; max-width: 520px; font-size: 18px; line-height: 1.4; color: var(--mute); font-style: italic; }
  .go { margin-top: 14px; height: 52px; padding: 0 34px; border: 1px solid var(--brass); display: grid; place-items: center; color: var(--cream); background: rgba(208,168,92,.06); transition: background .18s, transform .18s, letter-spacing .18s; }
  .go:hover { background: rgba(208,168,92,.2); transform: translateY(-2px); letter-spacing: .02em; }
  .go:active { transform: translateY(0) scale(.98); }
  .note { color: var(--mute); opacity: .8; }
  .bar { width: 260px; height: 2px; background: rgba(239,230,210,.18); margin-top: 18px; }
  .bar span { display: block; height: 2px; background: var(--brass); transition: width .2s; }
  @keyframes rise { from { opacity: 0; transform: translateY(18px); } }
</style>
