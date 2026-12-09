<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import { tipTrigger } from '../lib/tooltip.svelte';

  export type MedallionOrbId =
    | 'displaced'
    | 'fly'
    | 'bless'
    | 'hidden'
    | 'concentration'
    | 'dodging'
    | 'steady-aim';

  export interface MedallionOrbItem {
    id: MedallionOrbId;
    label: string;
    active: boolean;
    tooltipKey?: string;
    detail?: string;
  }

  interface Props {
    orbs: readonly MedallionOrbItem[];
    ontoggle?: (id: MedallionOrbId) => void;
    class?: string;
  }

  let { orbs, ontoggle, class: className = '' }: Props = $props();

  const ORB_TERRITORY: Record<MedallionOrbId, string> = {
    displaced: 'defence',
    fly: 'tempo',
    bless: 'heal',
    hidden: 'tempo',
    concentration: 'arcane',
    dodging: 'defence',
    'steady-aim': 'offence',
  };
</script>

<div class={['morbs', className].filter(Boolean).join(' ')} role="group" aria-label="Hero state medallions">
  {#each orbs as orb (orb.id)}
    {@const territory = ORB_TERRITORY[orb.id]}
    <button
      type="button"
      class="morb"
      data-medallion-orb={orb.id}
      data-active={orb.active ? 'true' : 'false'}
      data-territory={territory}
      aria-pressed={orb.active}
      aria-label={`${orb.label}: ${orb.active ? 'active' : 'off'}${orb.detail ? `. ${orb.detail}` : ''}`}
      title={orb.detail ? `${orb.label} â€” ${orb.detail}` : orb.label}
      use:tipTrigger={{ key: orb.tooltipKey, slow: true }}
      onclick={() => {
        sfx('click');
        ontoggle?.(orb.id);
      }}
    >
      <svg class="morb__svg" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
        <circle class="morb__ring" cx="18" cy="18" r="15.5" />
        <polygon class="morb__bevel" points="18,4 30,11 30,25 18,32 6,25 6,11" />
        {#if orb.id === 'displaced'}
          <path d="M12 12c4-3 10-2 12 4-2 5-8 7-12 4" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M10 18c4-3 10-2 12 4-2 5-8 7-12 4" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.65" />
        {:else if orb.id === 'fly'}
          <path d="M8 23c4-9 11-12 20-11-3 4-6 5-9 5.5 2 .5 4 .8 6 .5-3 4-9 6.5-17 5Z" fill="currentColor" />
        {:else if orb.id === 'bless'}
          <path d="M18 8l2.6 6.8L27 18l-6.4 3.2L18 28l-2.6-6.8L9 18l6.4-3.2Z" fill="currentColor" />
        {:else if orb.id === 'hidden'}
          <path d="M22 9a9 9 0 1 0 0 18 7 7 0 1 1 0-18Z" fill="currentColor" />
        {:else if orb.id === 'concentration'}
          <polygon points="18,9 26,14 26,22 18,27 10,22 10,14" fill="none" stroke="currentColor" stroke-width="2" />
          <circle cx="18" cy="18" r="3.2" fill="currentColor" />
        {:else if orb.id === 'dodging'}
          <path d="M18 9l8 3.5v6c0 4.5-3.3 7.5-8 9-4.7-1.5-8-4.5-8-9v-6Z" fill="none" stroke="currentColor" stroke-width="2" />
        {:else}
          <circle cx="18" cy="18" r="7" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="M18 8v5M18 23v5M8 18h5M23 18h5" stroke="currentColor" stroke-width="2" />
        {/if}
      </svg>
      <span class="morb__lab">{orb.label}</span>
    </button>
  {/each}
</div>

<style>
  .morbs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .morb {
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 36px;
    min-height: 36px;
    padding: 3px 5px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--slab-2);
    color: var(--cream-2);
    box-shadow: 2.5px 2.5px 0 var(--ink-hard, #07080e);
    transition: transform 80ms var(--ease), box-shadow 80ms var(--ease);
  }

  .morb:hover {
    transform: translate(-1px, -2px);
    border-color: var(--t-hot, var(--signal-hot));
    box-shadow: 3.5px 3.5px 0 var(--ink-hard, #07080e);
  }

  .morb[data-active='true'] {
    background: var(--t, var(--signal));
    color: var(--on-t, var(--on-signal));
    border-color: var(--frame-metal-hi, var(--ink-hard));
    box-shadow: 3px 3px 0 var(--ink-hard, #07080e), 0 0 0 1px var(--rim-acid, var(--t-hot));
  }

  .morb__svg {
    width: 24px;
    height: 24px;
    flex: none;
  }

  .morb__ring {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    opacity: 0.45;
  }

  .morb__bevel {
    fill: none;
    stroke: currentColor;
    stroke-width: 1;
    opacity: 0.3;
  }

  .morb__lab {
    font: 800 11px/1 var(--font-d);
    letter-spacing: 0.03em;
    text-transform: uppercase;
    white-space: nowrap;
  }
</style>
