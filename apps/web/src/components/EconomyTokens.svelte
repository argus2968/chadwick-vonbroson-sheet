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

{#snippet tokenInner(tok: EconomyTokenItem, shape: EconomyTokenShape)}
  <span class="etok__gem">
    <svg class="etok__svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {#if shape === 'sphere'}
        <!-- Beveled Emerald Sphere -->
        <circle class="etok__shell" cx="16" cy="16" r="12.5" />
        <circle class="etok__facet-mid" cx="15.4" cy="15.2" r="10.2" />
        <ellipse class="etok__facet-hi" cx="12.8" cy="11.6" rx="6" ry="4" transform="rotate(-24 12.8 11.6)" />
        <circle class="etok__bevel-ring" cx="16" cy="16" r="10.5" />
        <circle class="etok__glint" cx="11.5" cy="10.2" r="2.1" />
      {:else if shape === 'pyramid'}
        <!-- Faceted Gold Pyramid -->
        <polygon class="etok__shell" points="16,2.5 29.5,27.5 2.5,27.5" />
        <polygon class="etok__facet-hi" points="16,4 16,21.5 4.2,26.5" />
        <polygon class="etok__facet-mid" points="16,4 27.8,26.5 16,21.5" />
        <polygon class="etok__facet-lo" points="4.2,26.5 16,21.5 27.8,26.5" />
        <path class="etok__ridge" d="M16 4V21.5M4.5 26.5L16 21.5L27.5 26.5" />
        <circle class="etok__glint" cx="13.5" cy="13.5" r="1.7" />
      {:else if shape === 'diamond'}
        <!-- Beveled Cobalt Kite / Diamond -->
        <polygon class="etok__shell" points="16,2 29.5,16 16,30 2.5,16" />
        <polygon class="etok__facet-hi" points="16,3.5 16,16 4,16" />
        <polygon class="etok__facet-mid" points="16,3.5 28,16 16,16" />
        <polygon class="etok__facet-mid" points="4,16 16,16 16,28.5" />
        <polygon class="etok__facet-lo" points="16,16 28,16 16,28.5" />
        <polygon class="etok__table" points="16,8.8 22.8,16 16,23.2 9.2,16" />
        <path class="etok__ridge" d="M9.5 15.8L16 9.2L22.2 15.4" />
        <circle class="etok__glint" cx="13.8" cy="12.2" r="1.6" />
      {:else if shape === 'crystal'}
        <!-- Faceted Amethyst Crystal Shard -->
        <polygon class="etok__shell" points="16,2 25.5,8.5 25.5,23.5 16,30 6.5,23.5 6.5,8.5" />
        <polygon class="etok__facet-hi" points="16,3.5 16,16 7.8,9.2" />
        <polygon class="etok__facet-mid" points="16,3.5 24.2,9.2 16,16" />
        <polygon class="etok__facet-mid" points="7.8,9.2 16,16 7.8,22.8" />
        <polygon class="etok__facet-lo" points="16,16 24.2,9.2 24.2,22.8 16,28.5 7.8,22.8" />
        <polygon class="etok__table" points="16,9.5 20.5,13.2 20.5,18.8 16,22.5 11.5,18.8 11.5,13.2" />
        <path class="etok__ridge" d="M16 3.5V9.5M8 9.2L11.5 13.2M16 22.5V28.5" />
        <circle class="etok__glint" cx="13.6" cy="11.4" r="1.6" />
      {:else}
        <!-- Burnished Gold Fate Coin -->
        <circle class="etok__shell" cx="16" cy="16" r="12.5" />
        <circle class="etok__facet-mid" cx="16" cy="16" r="10.4" />
        <circle class="etok__bevel-ring" cx="16" cy="16" r="8.2" />
        <polygon class="etok__facet-hi" points="16,9 18.6,13.4 23,16 18.6,18.6 16,23 13.4,18.6 9,16 13.4,13.4" />
        <circle class="etok__glint" cx="12" cy="10.8" r="1.7" />
      {/if}
      {#if tok.state === 'spent'}
        <line class="etok__spent-slash" x1="6" y1="26" x2="26" y2="6" />
      {/if}
    </svg>
  </span>
  <span class="etok__txt">
    <b>{tok.label}</b>
    {#if tok.count !== undefined}
      <small>{tok.count}{tok.max !== undefined ? `/${tok.max}` : ''}</small>
    {:else}
      <small>{tok.state === 'ready' ? 'Ready' : 'Spent'}</small>
    {/if}
  </span>
{/snippet}

<div
  class={['etokens', className].filter(Boolean).join(' ')}
  data-testid="economy-tokens"
  role="group"
  aria-label="Action economy tokens"
>
  {#each tokens as tok (tok.kind)}
    {@const shape = tok.shape ?? DEFAULT_SHAPE[tok.kind]}
    {@const territory = KIND_TERRITORY[tok.kind]}
    {@const ariaText = `${tok.label}: ${tok.state}${tok.count !== undefined ? ` (${tok.count}${tok.max !== undefined ? ` of ${tok.max}` : ''})` : ''}`}
    {#if onpress}
      <button
        type="button"
        class="etok"
        data-testid={`econ-${tok.kind}`}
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
        {@render tokenInner(tok, shape)}
      </button>
    {:else}
      <div
        class="etok"
        role="status"
        data-testid={`econ-${tok.kind}`}
        data-economy-token={tok.kind}
        data-token-shape={shape}
        data-token-state={tok.state}
        data-territory={territory}
        aria-label={ariaText}
        use:tipTrigger={{ key: tok.tooltipKey, slow: true }}
      >
        {@render tokenInner(tok, shape)}
      </div>
    {/if}
  {/each}
</div>

<style>
  .etokens {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .etok {
    --tok-base: var(--t, var(--signal));
    --tok-hi: var(--t-hot, var(--signal-hot));
    --tok-deep: color-mix(in srgb, var(--tok-base) 56%, #000000 44%);
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 28px;
    min-height: 32px;
    padding: 3px 10px 3px 5px;
    border-radius: 6px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--slab-3, var(--slab-2)) 62%, var(--tok-base) 14%) 0%,
      var(--slab) 100%
    );
    color: var(--cream);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.14),
      2.5px 2.5px 0 var(--ink-hard, #07080e);
    transition: transform 80ms var(--ease), box-shadow 80ms var(--ease);
  }

  .etok[data-economy-token='action'] {
    --tok-base: var(--emerald);
    --tok-hi: var(--emerald-hot);
    --tok-deep: color-mix(in srgb, var(--emerald) 52%, #041f14 48%);
  }

  .etok[data-economy-token='bonus'] {
    --tok-base: var(--ochre);
    --tok-hi: var(--ochre-hot);
    --tok-deep: color-mix(in srgb, var(--ochre) 52%, #2b1800 48%);
  }

  .etok[data-economy-token='reaction'] {
    --tok-base: var(--cobalt);
    --tok-hi: var(--cobalt-hot);
    --tok-deep: color-mix(in srgb, var(--cobalt) 52%, #040c24 48%);
  }

  .etok[data-economy-token='spell-crystal'] {
    --tok-base: var(--amethyst);
    --tok-hi: var(--amethyst-hot);
    --tok-deep: color-mix(in srgb, var(--amethyst) 52%, #180629 48%);
  }

  .etok[data-economy-token='fate-coin'] {
    --tok-base: var(--ochre);
    --tok-hi: var(--ochre-hot);
    --tok-deep: color-mix(in srgb, var(--ochre) 54%, #301b00 46%);
  }

  button.etok {
    cursor: pointer;
  }

  button.etok:hover {
    transform: translate(-1px, -2px);
    border-color: var(--tok-hi);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      3.5px 3.5px 0 var(--ink-hard, #07080e);
  }

  .etok__gem {
    position: relative;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    filter: drop-shadow(1.5px 2px 0 var(--ink-hard, #07080e))
      drop-shadow(0 0 6px color-mix(in srgb, var(--tok-hi) 42%, transparent));
  }

  .etok__svg {
    width: 28px;
    height: 28px;
    display: block;
    overflow: visible;
  }

  .etok__shell {
    fill: var(--tok-deep);
    stroke: var(--ink-hard, #07080e);
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .etok__facet-hi {
    fill: color-mix(in srgb, var(--tok-hi) 76%, #ffffff 24%);
  }

  .etok__facet-mid {
    fill: var(--tok-base);
  }

  .etok__facet-lo {
    fill: var(--tok-deep);
  }

  .etok__table {
    fill: color-mix(in srgb, var(--tok-hi) 78%, #ffffff 22%);
    opacity: 0.72;
  }

  .etok__bevel-ring {
    fill: none;
    stroke: color-mix(in srgb, var(--tok-hi) 75%, #ffffff 25%);
    stroke-width: 1.1;
    opacity: 0.75;
  }

  .etok__ridge {
    fill: none;
    stroke: color-mix(in srgb, #ffffff 68%, var(--tok-hi) 32%);
    stroke-width: 1.15;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.75;
  }

  .etok__glint {
    fill: #ffffff;
    opacity: 0.92;
  }

  .etok__spent-slash {
    stroke: var(--cream-3);
    stroke-width: 2.4;
    stroke-linecap: round;
    opacity: 0.85;
  }

  /* Spent: hollowed dark carved socket — unmistakably distinct from Ready */
  .etok[data-token-state='spent'] {
    opacity: 0.56;
    background: var(--slab);
    box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.55);
  }

  .etok[data-token-state='spent'] .etok__gem {
    filter: none;
  }

  .etok[data-token-state='spent'] .etok__shell {
    fill: color-mix(in srgb, var(--slab-2) 65%, #000000 35%);
    stroke: var(--cream-3);
    stroke-dasharray: 3 2;
  }

  .etok[data-token-state='spent'] .etok__facet-hi,
  .etok[data-token-state='spent'] .etok__facet-mid,
  .etok[data-token-state='spent'] .etok__facet-lo,
  .etok[data-token-state='spent'] .etok__table,
  .etok[data-token-state='spent'] .etok__glint {
    opacity: 0.1;
  }

  .etok[data-token-state='spent'] .etok__bevel-ring,
  .etok[data-token-state='spent'] .etok__ridge {
    opacity: 0.28;
  }

  .etok__txt {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1;
    gap: 1px;
  }

  .etok__txt b {
    font: 900 11.5px/1.05 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--cream);
  }

  .etok__txt small {
    font: 700 11px/1.05 var(--font-m);
    color: var(--tok-hi);
  }

  .etok[data-token-state='spent'] .etok__txt b {
    color: var(--cream-3);
  }

  .etok[data-token-state='spent'] .etok__txt small {
    color: var(--cream-4, var(--cream-3));
  }
</style>
