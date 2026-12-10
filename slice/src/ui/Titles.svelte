<script lang="ts">
  import { ui } from '../app/store.svelte';
</script>

{#each ui.titles as t (t.id)}
  <div class="t {t.kind}" style:--top="{t.kind === 'round' || t.kind === 'turn' ? Math.max(84, ui.tableTop * 0.2) : ui.tableTop * 0.42}px">
    <div class="slab"></div>
    <div class="words">
      <span class="f big">{t.text}</span>
      {#if t.sub}<span class="lab sub">{t.sub}</span>{/if}
    </div>
  </div>
{/each}

<style>
  .t { position: absolute; left: 0; right: 0; top: var(--top); z-index: 60; pointer-events: none; display: grid; place-items: center; transform: translateY(-50%); }
  .words { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; }
  .big { font-style: italic; font-weight: 600; letter-spacing: -.02em; line-height: .9; color: var(--cream); white-space: nowrap; text-shadow: 0 4px 50px rgba(8,4,6,.9), 0 2px 8px rgba(8,4,6,.9); }
  .sub { color: var(--gold); text-shadow: 0 1px 8px rgba(8,4,6,.95); }
  .slab { position: absolute; left: -10%; right: -10%; top: 50%; height: 0; background: rgba(12,7,9,.72); transform: translateY(-50%) rotate(-3deg); }

  /* giant words slide through the scene, cut on the diagonal */
  .place .big { font-size: clamp(60px, 9.5vw, 150px); animation: slide 2.4s cubic-bezier(.16,.84,.3,1) both; }
  .place .sub { animation: fade 2.4s both; }
  .cut .big, .crit .big { font-size: clamp(90px, 15vw, 240px); color: #fff3df; animation: cutin 1.7s cubic-bezier(.12,.9,.2,1) both; clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%); }
  .cut .slab, .crit .slab { height: clamp(120px, 20vw, 300px); animation: slab 1.7s cubic-bezier(.12,.9,.2,1) both; background: linear-gradient(90deg, rgba(168,30,43,0), rgba(168,30,43,.88) 20%, rgba(168,30,43,.88) 80%, rgba(168,30,43,0)); }
  .crit .big { animation-duration: 1.3s; } .crit .slab { animation-duration: 1.3s; }
  .cut .sub { animation: fade 1.7s both; }
  .round .big { font-size: clamp(34px, 4.4vw, 68px); animation: sweep 1.3s cubic-bezier(.2,.8,.2,1) both; }
  .turn .big { font-size: clamp(40px, 5.4vw, 84px); color: var(--gold); animation: snap 1.2s cubic-bezier(.2,.9,.2,1) both; }
  .zone .big { font-size: clamp(54px, 8vw, 128px); animation: slide 1.9s cubic-bezier(.16,.84,.3,1) both; }
  .zone .sub { animation: fade 1.9s both; }
  .victory .big { font-size: clamp(56px, 8.5vw, 136px); color: var(--gold); animation: settle 3.2s cubic-bezier(.16,.84,.3,1) both; }
  .victory .sub { animation: fade 3.2s both; }
  .defeat .big { font-size: clamp(50px, 7vw, 110px); color: var(--mute); animation: settle 3.6s both; }

  @keyframes slide { 0% { opacity: 0; transform: translateX(9vw) skewX(-6deg); filter: blur(6px); } 18% { opacity: 1; transform: translateX(1.5vw) skewX(0); filter: blur(0); } 78% { opacity: 1; transform: translateX(-1.5vw); } 100% { opacity: 0; transform: translateX(-7vw) skewX(4deg); filter: blur(5px); } }
  @keyframes cutin { 0% { opacity: 0; transform: translateX(-40vw) skewX(-14deg) scale(1.15); } 14% { opacity: 1; transform: translateX(-1vw) skewX(-8deg) scale(1); } 70% { opacity: 1; transform: translateX(1.5vw) skewX(-8deg); } 100% { opacity: 0; transform: translateX(44vw) skewX(-14deg) scale(1.1); } }
  @keyframes slab { 0% { transform: translateY(-50%) rotate(-3deg) scaleX(0); } 12% { transform: translateY(-50%) rotate(-3deg) scaleX(1); } 72% { transform: translateY(-50%) rotate(-3deg) scaleX(1); opacity: 1; } 100% { transform: translateY(-50%) rotate(-3deg) scaleX(1); opacity: 0; } }
  @keyframes sweep { 0% { opacity: 0; transform: translateX(-12vw); letter-spacing: .3em; } 25% { opacity: 1; transform: translateX(0); letter-spacing: 0; } 75% { opacity: 1; } 100% { opacity: 0; transform: translateX(8vw); } }
  @keyframes snap { 0% { opacity: 0; transform: translateY(-26px) scaleY(.2); } 16% { opacity: 1; transform: translateY(4px) scaleY(1.06); } 26% { transform: translateY(0) scaleY(1); } 76% { opacity: 1; } 100% { opacity: 0; transform: translateY(-8px); } }
  @keyframes settle { 0% { opacity: 0; transform: translateY(16px); letter-spacing: .08em; } 22% { opacity: 1; transform: translateY(0); letter-spacing: -.02em; } 84% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes fade { 0%, 12% { opacity: 0; } 26%, 76% { opacity: 1; } 100% { opacity: 0; } }
</style>
