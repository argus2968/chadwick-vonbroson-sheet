<script lang="ts">
  // A played card leaves your hand: it flies to your character's hand on the stage and burns up there.
  import { ui } from '../app/store.svelte';
</script>

{#each ui.flies as f (f.id)}
  <div class="fly" style="left:{f.x}px;top:{f.y}px;width:{f.w}px;height:{f.h}px;--dx:{f.dx}px;--dy:{f.dy}px;--ms:{f.ms}ms;--bar:{f.bar}">
    <span class="in"><img alt="" src="./art/card/{f.art}.webp" draggable="false" /><i></i></span>
  </div>
{/each}

<style>
  .fly { position: absolute; z-index: 80; pointer-events: none; padding: 4px; border-radius: 6px; background: var(--paper); box-shadow: 0 18px 30px rgba(0,0,0,.6); transform-origin: 50% 50%; animation: fly var(--ms) cubic-bezier(.6,0,.9,.4) both; will-change: transform, opacity, filter; }
  .in { position: relative; display: block; width: 100%; height: 100%; overflow: hidden; border-radius: 3px; background: #150d10; }
  img { width: 100%; height: 100%; object-fit: cover; }
  i { position: absolute; left: 0; right: 0; top: 0; height: 4px; background: var(--bar); }
  @keyframes fly {
    0% { transform: translate(0, 0) scale(1) rotate(-2deg); filter: brightness(1); opacity: 1; }
    18% { transform: translate(calc(var(--dx) * -.04), calc(var(--dy) * -.04 + 10px)) scale(1.05) rotate(-6deg); }
    78% { opacity: 1; filter: brightness(1.5); }
    100% { transform: translate(var(--dx), var(--dy)) scale(.1) rotate(40deg); filter: brightness(5); opacity: 0; }
  }
</style>
