<script lang="ts">
  import { mountGpuFxStage, type GpuFxStageHandle, type GraphicsPrefs } from '@chadwick/graphics';

  interface Props {
    getPrefs?: () => GraphicsPrefs;
  }

  let { getPrefs }: Props = $props();
  let handle: GpuFxStageHandle | null = null;

  function fxStageAction(canvas: HTMLCanvasElement) {
    handle = mountGpuFxStage(canvas, getPrefs);
    return {
      destroy() {
        handle?.dispose();
        handle = null;
      },
    };
  }
</script>

<canvas
  class="gpu-fx-stage"
  data-testid="gpu-fx-canvas"
  aria-hidden="true"
  use:fxStageAction
></canvas>

<style>
  .gpu-fx-stage {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    display: block;
    pointer-events: none;
    z-index: 20;
  }
</style>
