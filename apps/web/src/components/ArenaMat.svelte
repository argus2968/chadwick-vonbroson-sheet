<script lang="ts">
  import { mountArenaMat, type ArenaMatHandle, type ArenaMatState, type GraphicsPrefs } from '@chadwick/graphics';

  interface Props {
    state: ArenaMatState;
    getPrefs?: () => GraphicsPrefs;
  }

  let { state: matState, getPrefs }: Props = $props();
  let handle: ArenaMatHandle | null = null;
  let latestState = $derived(matState);

  function arenaMatAction(canvas: HTMLCanvasElement) {
    handle = mountArenaMat(canvas, () => latestState, getPrefs);
    return {
      destroy() {
        handle?.dispose();
        handle = null;
      },
    };
  }

  $effect(() => {
    void latestState;
    handle?.render();
  });
</script>

<canvas
  class="arena-mat"
  data-testid="arena-mat-canvas"
  aria-hidden="true"
  use:arenaMatAction
></canvas>

<style>
  .arena-mat {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    pointer-events: none;
    z-index: 0;
  }
</style>
