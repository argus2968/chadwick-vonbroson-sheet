<script lang="ts">
  // What it is costing to draw, for whoever is checking. Shown only when the address ends in ?perf.
  import type { Perf } from '@table/stage';
  let { p }: { p: Perf } = $props();
</script>

<pre class="perf">{p.fps.toFixed(0)} frames a second
{p.ms.toFixed(2)} ms of our own work a frame
{p.calls} draws, {p.textures} pictures, {p.geometries} shapes
{p.places} of 2 places held, {p.motes} things in the air</pre>

<style>
  .perf { position: absolute; right: 10px; bottom: 10px; margin: 0; padding: 6px 10px; font: 12px/1.35 ui-monospace, Menlo, Consolas, monospace; color: #f6efdc; background: rgba(20, 10, 14, .72); border-radius: 3px; pointer-events: none; z-index: 20; }
</style>
