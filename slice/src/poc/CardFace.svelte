<script lang="ts">
  // One card, drawn from labels: a painted face for its element, and live text on top. No card has its own picture.
  import type { El } from './elements';
  let { el, hue = 0, name, big = '', small = '', note = '', cost = 'action' }: { el: El; hue?: number; name: string; big?: string; small?: string; note?: string; cost?: string } = $props();
  const tok = $derived(cost === 'bonus' ? 'tri' : cost === 'reaction' ? 'gem' : cost === 'action' ? 'seal' : '');
</script>

<span class="cf">
  <span class="face" style="background-image:url(./kit/card_{el}.webp);filter:hue-rotate({hue}deg) saturate({hue ? 1.15 : 1})"></span>
  <span class="shade"></span>
  <span class="line"></span>
  <span class="top">{#if big}<b class="a big">{big}</b>{/if}{#if small}<i class="lab sm2">{small}</i>{/if}</span>
  <span class="f nm">{name}</span>
  {#if note}<span class="lab nt">{note}</span>{/if}
  {#if tok}<img class="tok" alt="" src="./kit/tok_{tok}.webp" draggable="false" />{/if}
</span>

<style>
  .cf { position: absolute; inset: 0; display: block; border-radius: 7px; overflow: hidden; background: #150d10; box-shadow: inset 0 0 0 1px rgba(0,0,0,.6); }
  .face { position: absolute; inset: 0; background-size: cover; background-position: 50% 50%; }
  .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(10,6,8,.72) 0%, rgba(10,6,8,.38) 26%, rgba(10,6,8,0) 48%, rgba(10,6,8,0) 70%, rgba(10,6,8,.62) 100%); }
  .line { position: absolute; inset: 6px; border: 1px solid rgba(239,230,210,.42); border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.25); }
  .top { position: absolute; left: 14px; right: 12px; top: 13px; display: flex; align-items: baseline; gap: 7px; color: #f6eedb; text-shadow: 0 2px 10px rgba(0,0,0,.9); }
  .big { font-size: 34px; font-weight: 700; line-height: .9; font-style: normal; }
  .sm2 { font-size: 9.5px !important; font-style: normal; opacity: .92; }
  .nm { position: absolute; left: 14px; right: 12px; top: 52px; font-size: 17px; font-weight: 600; line-height: 1.12; color: #f6eedb; text-shadow: 0 2px 10px rgba(0,0,0,.95); }
  .top:empty + .nm { top: 16px; font-size: 19px; }
  .nt { position: absolute; left: 14px; right: 44px; bottom: 13px; font-size: 8.5px !important; line-height: 1.35; color: rgba(246,238,219,.92); text-shadow: 0 1px 6px rgba(0,0,0,.95); letter-spacing: .12em !important; }
  .tok { position: absolute; right: 9px; bottom: 9px; width: 28px; height: 28px; object-fit: contain; filter: drop-shadow(0 2px 3px rgba(0,0,0,.7)); }
</style>
