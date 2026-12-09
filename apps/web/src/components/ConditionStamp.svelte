<script lang="ts">
  import type { Territory } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import { tipTrigger } from '../lib/tooltip.svelte';

  interface Props {
    label: string;
    territory?: Territory | null;
    size?: 'sm' | 'md';
    alert?: boolean;
    tooltipKey?: string;
    testId?: string;
    onclick?: (e: MouseEvent) => void;
    class?: string;
  }

  let {
    label,
    territory = 'offence',
    size = 'md',
    alert = false,
    tooltipKey,
    testId,
    onclick,
    class: className = '',
  }: Props = $props();
</script>

{#if onclick}
  <button
    type="button"
    class={['cstamp', className].filter(Boolean).join(' ')}
    data-testid={testId}
    data-territory={territory ?? undefined}
    data-size={size}
    role={alert ? 'alert' : undefined}
    use:tipTrigger={{ key: tooltipKey, slow: true }}
    onclick={(e) => {
      sfx('click');
      onclick(e);
    }}
  >
    <span>{label}</span>
  </button>
{:else}
  <span
    class={['cstamp', className].filter(Boolean).join(' ')}
    data-testid={testId}
    data-territory={territory ?? undefined}
    data-size={size}
    role={alert ? 'alert' : undefined}
    use:tipTrigger={{ key: tooltipKey, slow: false }}
  >
    <span>{label}</span>
  </span>
{/if}

<style>
  .cstamp {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 22px;
    padding: 0 8px;
    font: 900 11.5px/1 var(--font-d);
    font-stretch: 76%;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--t-hot, var(--ink));
    background: var(--paper-2);
    box-shadow: inset 0 0 0 2px var(--t, var(--ink)), 2px 2px 0 var(--ink-hard, #07080e);
    transform: rotate(-2deg);
  }

  .cstamp[data-size='sm'] {
    height: 19px;
    font-size: 11px;
    padding: 0 6px;
  }

  .cstamp[data-territory='tempo'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  button.cstamp:hover {
    background: var(--t, var(--ink));
    color: var(--on-t, var(--paper));
  }
</style>
