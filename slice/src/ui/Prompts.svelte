<script lang="ts">
  import { ui } from '../app/store.svelte';
  import { sound } from '../app/audio';
  let now = $state(performance.now());
  $effect(() => {
    if (!ui.reaction) return;
    let raf = 0;
    const tick = () => { now = performance.now(); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
  const left = $derived(ui.reaction ? Math.max(0, (ui.reactionEnds - now) / ui.reactionTotal) : 0);
</script>

{#if ui.reaction}
  {@const r = ui.reaction}
  <div class="veil"></div>
  <div class="strip" style:top="{Math.max(150, ui.tableTop * 0.5)}px">
    <div class="paper">
      <div class="head">
        <span class="lab k">Reaction · time holds</span>
        <span class="f title">{r.title}</span>
        <span class="sm line">{r.line}</span>
      </div>
      <div class="opts">
        {#each r.options as o (o.id)}
          <button class="opt" onmouseenter={() => sound.play('ui.hover')} onclick={() => ui.answerReaction(o.id)}>
            <span class="art" style:background-image="url(./art/card/{o.art === 'opportunity' ? 'booming' : o.art}.webp)"></span>
            <span class="body">
              {#if o.big}<span class="a big">{o.big}</span>{/if}
              <span class="f nm">{o.name}</span>
              <span class="sm note">{o.note}</span>
              <span class="lab cost">{o.cost}</span>
            </span>
          </button>
        {/each}
        <button class="opt pass" onclick={() => ui.answerReaction('pass')}>
          <span class="body"><span class="f nm">Take the hit</span><span class="sm note">Keep your reaction for later</span></span>
        </button>
      </div>
      <!-- the ink line burns down -->
      <div class="fuse"><span style:width="{left * 100}%"></span><i style:left="{left * 100}%"></i></div>
    </div>
  </div>
{/if}

{#if ui.choice}
  {@const c = ui.choice}
  <div class="choice" style:top="{Math.max(130, ui.tableTop * 0.56 + 96)}px">
    <span class="f ctitle shadow">{c.title}</span>
    <span class="sm cline shadow">{c.line}</span>
    <div class="copts">
      {#each c.options as o (o.id)}
        <button class="copt" class:good={o.tone === 'good'} onmouseenter={() => sound.play('ui.hover')} onclick={() => ui.answerChoice(o.id)}>
          <span class="f nm">{o.label}</span><span class="sm note">{o.note}</span>
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .veil { position: absolute; inset: 0; z-index: 64; background: rgba(8,4,6,.34); animation: fin .25s both; }
  .strip { position: absolute; left: 0; right: 0; z-index: 66; transform: translateY(-50%) rotate(-1.2deg); animation: tear .42s cubic-bezier(.2,1.2,.3,1) both; }
  .paper { margin: 0 -20px; padding: 22px 60px 26px; background: #ece1c9; color: #1b1416; display: flex; flex-direction: column; align-items: center; gap: 14px; box-shadow: 0 22px 60px rgba(0,0,0,.6);
    clip-path: polygon(0 3%, 3% 0, 8% 4%, 14% 1%, 21% 3%, 29% 0, 36% 4%, 44% 1%, 52% 3%, 60% 0, 68% 4%, 76% 1%, 84% 3%, 92% 0, 100% 4%, 100% 96%, 95% 100%, 88% 96%, 80% 99%, 72% 96%, 64% 100%, 55% 97%, 47% 100%, 38% 96%, 30% 99%, 22% 96%, 14% 100%, 6% 97%, 0 100%); }
  .head { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
  .k { color: #a81e2b; } .title { font-size: 26px; font-weight: 600; font-style: italic; } .line { color: #5a4a44; font-size: 14px; }
  .opts { display: flex; gap: 14px; flex-wrap: wrap; justify-content: center; }
  .opt { display: flex; width: 250px; min-height: 104px; background: #1b1416; color: var(--cream); border-radius: 5px; overflow: hidden; transition: transform .16s cubic-bezier(.2,.9,.2,1), box-shadow .16s; box-shadow: 0 6px 16px rgba(0,0,0,.4); }
  .opt:hover { transform: translateY(-7px) rotate(-1deg); box-shadow: 0 16px 30px rgba(0,0,0,.5); }
  .opt:active { transform: translateY(-2px) scale(.98); }
  .art { width: 74px; flex: none; background-size: cover; background-position: 50% 60%; border-right: 3px solid var(--teal); }
  .body { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; }
  .big { font-size: 26px; font-weight: 700; line-height: 1; } .nm { font-size: 16px; font-weight: 600; } .note { font-size: 12px; color: var(--mute); line-height: 1.3; } .cost { font-size: 9px !important; color: var(--teal); margin-top: auto; }
  .pass { width: 190px; background: transparent; color: #1b1416; border: 1px dashed rgba(27,20,22,.55); box-shadow: none; } .pass .note { color: #5a4a44; }
  .fuse { position: relative; width: min(640px, 80%); height: 3px; background: rgba(27,20,22,.16); }
  .fuse span { display: block; height: 3px; background: #1b1416; } .fuse i { position: absolute; top: -4px; width: 11px; height: 11px; margin-left: -5px; border-radius: 50%; background: radial-gradient(#ffd27a, #e2471c 60%, rgba(226,71,28,0)); box-shadow: 0 0 14px 4px rgba(255,140,60,.7); }
  .choice { position: absolute; left: 52%; z-index: 58; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; animation: up .3s cubic-bezier(.2,1.2,.3,1) both; }
  .choice::before { content: ''; position: absolute; inset: -30px -80px -22px; background: radial-gradient(closest-side, rgba(10,6,8,.78), rgba(10,6,8,0)); z-index: -1; pointer-events: none; }
  .ctitle { font-size: 24px; font-weight: 600; font-style: italic; color: var(--cream); } .cline { color: var(--mute); font-size: 14px; }
  .copts { display: flex; gap: 10px; margin-top: 6px; }
  .copt { display: flex; flex-direction: column; gap: 3px; padding: 11px 16px; max-width: 230px; background: rgba(18,11,14,.92); border: 1px solid rgba(239,230,210,.3); transition: transform .15s, border-color .15s, background .15s; }
  .copt.good { border-color: var(--brass); } .copt:hover { transform: translateY(-4px); background: rgba(40,24,22,.95); border-color: var(--gold); }
  .copt .nm { font-size: 16px; font-weight: 600; } .copt .note { font-size: 12px; color: var(--mute); line-height: 1.3; }
  @keyframes tear { from { opacity: 0; transform: translateY(-50%) rotate(-1.2deg) scaleY(.05); } }
  @keyframes fin { from { opacity: 0; } }
  @keyframes up { from { opacity: 0; transform: translateX(-50%) translateY(14px); } }
</style>
