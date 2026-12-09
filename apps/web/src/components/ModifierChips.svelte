<script lang="ts">
  import { signedUnicode } from '@chadwick/core';
  import { tipTrigger } from '../lib/tooltip.svelte';

  export interface ModifierChipItem {
    id: string;
    label: string;
    value: number;
    state?: 'flying' | 'slammed';
    tone?: 'flat' | 'add';
    tooltipKey?: string;
  }

  interface Props {
    chips: readonly ModifierChipItem[];
    class?: string;
  }

  let { chips, class: className = '' }: Props = $props();
</script>

<div class={['mchips', className].filter(Boolean).join(' ')} role="group" aria-label="Roll modifiers">
  {#each chips as chip, i (chip.id)}
    <span
      class="mchip"
      data-testid="modifier-chip"
      data-mod-state={chip.state ?? 'slammed'}
      data-tone={chip.tone ?? 'flat'}
      style:--chip-idx={i}
      use:tipTrigger={{ key: chip.tooltipKey, slow: true }}
    >
      <b>{signedUnicode(chip.value)}</b>
      <small>{chip.label}</small>
    </span>
  {/each}
</div>

<style>
  .mchips {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  .mchip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border: 1.5px solid var(--ink-hard, var(--ink));
    background: var(--slab-2);
    color: var(--cream);
    box-shadow: 2px 2px 0 var(--ink-hard, #07080e);
    font: 700 11.5px/1 var(--font-m);
    transform: translateY(calc(var(--chip-idx, 0) * -1px));
    animation: chip-fly-slam 260ms cubic-bezier(0.2, 0.95, 0.3, 1.12) both;
    animation-delay: calc(var(--chip-idx, 0) * 55ms);
  }

  @keyframes chip-fly-slam {
    0% {
      opacity: 0;
      transform: translate(-26px, -18px) rotate(-10deg) scale(1.22);
    }
    70% {
      opacity: 1;
      transform: translate(3px, 2px) rotate(2deg) scale(0.95);
    }
    100% {
      opacity: 1;
      transform: translateY(calc(var(--chip-idx, 0) * -1px)) rotate(0deg) scale(1);
    }
  }

  .mchip[data-mod-state='flying'] {
    border-color: var(--signal);
    transform: translateY(-4px) rotate(-2deg);
  }

  .mchip[data-tone='add'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  .mchip b {
    font-weight: 900;
  }

  .mchip small {
    font: 700 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    opacity: 0.88;
  }
</style>
