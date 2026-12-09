<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import { tipTrigger } from '../lib/tooltip.svelte';

  export type FateId = 'lucky' | 'inspiration' | 'favored' | 'clockwork';

  export interface FateTriggerItem {
    id: FateId;
    name: string;
    detail: string;
    remaining?: number;
    hotkey?: string;
    tooltipKey?: string;
  }

  interface Props {
    items: readonly FateTriggerItem[];
    ontrigger?: (id: FateId, el: HTMLElement) => void;
    class?: string;
  }

  let { items, ontrigger, class: className = '' }: Props = $props();
</script>

{#if items.length > 0}
  <div class={['fates', className].filter(Boolean).join(' ')} role="group" aria-label="Fate triggers">
    {#each items as item (item.id)}
      <button
        type="button"
        class="fate"
        data-testid="fate-trigger"
        data-fate-id={item.id}
        data-territory="tempo"
        aria-keyshortcuts={item.hotkey}
        aria-label={`${item.name}: ${item.detail}${item.remaining !== undefined ? ` (${item.remaining} left)` : ''}`}
        use:tipTrigger={{ key: item.tooltipKey, slow: true }}
        onclick={(e) => {
          sfx('coin');
          ontrigger?.(item.id, e.currentTarget);
        }}
      >
        <svg class="fate__coin" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="10" fill="var(--signal)" stroke="var(--ink-hard, #07080e)" stroke-width="2" />
          <polygon points="12,6 16,12 12,18 8,12" fill="var(--on-signal)" />
        </svg>
        <span class="fate__words">
          <b>{item.name}</b>
          <small>{item.detail}</small>
        </span>
        {#if item.hotkey}
          <kbd class="key">{item.hotkey}</kbd>
        {/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .fates {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .fate {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 32px;
    padding: 4px 10px 4px 7px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--slab);
    color: var(--cream);
    box-shadow: var(--shadow-hard-sm);
    transition: transform 80ms var(--ease);
  }

  .fate:hover {
    transform: translate(-1px, -2px);
    border-color: var(--signal);
  }

  .fate__coin {
    width: 22px;
    height: 22px;
    flex: none;
  }

  .fate__words {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1.05;
  }

  .fate__words b {
    font: 900 11.5px/1.05 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--signal-hot, var(--signal));
  }

  .fate__words small {
    font: 600 11px/1.05 var(--font-m);
    color: var(--cream-2);
  }
</style>
