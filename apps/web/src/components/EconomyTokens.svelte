<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import { tipTrigger } from '../lib/tooltip.svelte';

  export type EconomyTokenKind = 'action' | 'bonus' | 'reaction' | 'spell-crystal' | 'fate-coin';
  export type EconomyTokenShape = 'sphere' | 'pyramid' | 'diamond' | 'crystal' | 'coin';

  export interface EconomyTokenItem {
    kind: EconomyTokenKind;
    shape?: EconomyTokenShape;
    state: 'ready' | 'spent';
    label: string;
    count?: number;
    max?: number;
    tooltipKey?: string;
  }

  interface Props {
    tokens: readonly EconomyTokenItem[];
    onpress?: (kind: EconomyTokenKind) => void;
    class?: string;
  }

  let { tokens, onpress, class: className = '' }: Props = $props();

  const DEFAULT_SHAPE: Record<EconomyTokenKind, EconomyTokenShape> = {
    action: 'sphere',
    bonus: 'pyramid',
    reaction: 'diamond',
    'spell-crystal': 'crystal',
    'fate-coin': 'coin',
  };

  const KIND_TERRITORY: Record<EconomyTokenKind, string> = {
    action: 'heal',
    bonus: 'tempo',
    reaction: 'defence',
    'spell-crystal': 'arcane',
    'fate-coin': 'tempo',
  };
</script>

<div class={['etokens', className].filter(Boolean).join(' ')} role="group" aria-label="Action economy tokens">
  {#each tokens as tok (tok.kind)}
    {@const shape = tok.shape ?? DEFAULT_SHAPE[tok.kind]}
    {@const territory = KIND_TERRITORY[tok.kind]}
    {@const ariaText = `${tok.label}: ${tok.state}${tok.count !== undefined ? ` (${tok.count}${tok.max !== undefined ? ` of ${tok.max}` : ''})` : ''}`}
    {#if onpress}
      <button
        type="button"
        class="etok"
        data-economy-token={tok.kind}
        data-token-shape={shape}
        data-token-state={tok.state}
        data-territory={territory}
        aria-label={ariaText}
        use:tipTrigger={{ key: tok.tooltipKey, slow: true }}
        onclick={() => {
          sfx('click');
          onpress(tok.kind);
        }}
      >
        <svg class="etok__svg" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
          {#if shape === 'sphere'}
            <circle class="etok__body" cx="14" cy="14" r="10.5" />
            <path d="M10 10a5 5 0 0 1 6-2" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.65" />
          {:else if shape === 'pyramid'}
            <polygon class="etok__body" points="14,3 25,23 3,23" />
            <line x1="14" y1="3" x2="14" y2="23" stroke="currentColor" stroke-width="1.2" opacity="0.55" />
          {:else if shape === 'diamond'}
            <polygon class="etok__body" points="14,2 26,14 14,26 2,14" />
            <polygon points="14,7 21,14 14,21 7,14" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.6" />
          {:else if shape === 'crystal'}
            <polygon class="etok__body" points="14,2 22,8 22,20 14,26 6,20 6,8" />
            <path d="M14 2v24M6 8l16 12M22 8L6 20" fill="none" stroke="currentColor" stroke-width="1" opacity="0.5" />
          {:else}
            <circle class="etok__body" cx="14" cy="14" r="10.5" />
            <circle cx="14" cy="14" r="7" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.7" />
            <polygon points="14,9 16.5,14 14,19 11.5,14" fill="currentColor" />
          {/if}
        </svg>
        <span class="etok__txt">
          <b>{tok.label}</b>
          {#if tok.count !== undefined}
            <small>{tok.count}{tok.max !== undefined ? `/${tok.max}` : ''}</small>
          {:else}
            <small>{tok.state === 'ready' ? 'Ready' : 'Spent'}</small>
          {/if}
        </span>
      </button>
    {:else}
      <div
        class="etok"
        role="status"
        data-economy-token={tok.kind}
        data-token-shape={shape}
        data-token-state={tok.state}
        data-territory={territory}
        aria-label={ariaText}
        use:tipTrigger={{ key: tok.tooltipKey, slow: true }}
      >
        <svg class="etok__svg" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
          {#if shape === 'sphere'}
            <circle class="etok__body" cx="14" cy="14" r="10.5" />
            <path d="M10 10a5 5 0 0 1 6-2" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.65" />
          {:else if shape === 'pyramid'}
            <polygon class="etok__body" points="14,3 25,23 3,23" />
            <line x1="14" y1="3" x2="14" y2="23" stroke="currentColor" stroke-width="1.2" opacity="0.55" />
          {:else if shape === 'diamond'}
            <polygon class="etok__body" points="14,2 26,14 14,26 2,14" />
            <polygon points="14,7 21,14 14,21 7,14" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.6" />
          {:else if shape === 'crystal'}
            <polygon class="etok__body" points="14,2 22,8 22,20 14,26 6,20 6,8" />
            <path d="M14 2v24M6 8l16 12M22 8L6 20" fill="none" stroke="currentColor" stroke-width="1" opacity="0.5" />
          {:else}
            <circle class="etok__body" cx="14" cy="14" r="10.5" />
            <circle cx="14" cy="14" r="7" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.7" />
            <polygon points="14,9 16.5,14 14,19 11.5,14" fill="currentColor" />
          {/if}
        </svg>
        <span class="etok__txt">
          <b>{tok.label}</b>
          {#if tok.count !== undefined}
            <small>{tok.count}{tok.max !== undefined ? `/${tok.max}` : ''}</small>
          {:else}
            <small>{tok.state === 'ready' ? 'Ready' : 'Spent'}</small>
          {/if}
        </span>
      </div>
    {/if}
  {/each}
</div>

<style>
  .etokens {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .etok {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 28px;
    min-height: 28px;
    padding: 4px 9px 4px 6px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--slab);
    color: var(--cream);
    box-shadow: 2.5px 2.5px 0 var(--ink-hard, #07080e);
    transition: transform 80ms var(--ease);
  }

  button.etok:hover {
    transform: translate(-1px, -2px);
  }

  .etok__svg {
    width: 22px;
    height: 22px;
    flex: none;
    color: var(--t-hot, var(--signal-hot));
  }

  .etok__body {
    fill: var(--t, var(--signal));
    stroke: var(--ink-hard, #07080e);
    stroke-width: 1.8;
  }

  .etok[data-token-state='spent'] {
    opacity: 0.52;
    box-shadow: none;
  }

  .etok[data-token-state='spent'] .etok__body {
    fill: none;
    stroke: var(--cream-3);
  }

  .etok__txt {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1;
  }

  .etok__txt b {
    font: 900 11px/1.05 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .etok__txt small {
    font: 600 11px/1 var(--font-m);
    color: var(--cream-2);
  }
</style>
