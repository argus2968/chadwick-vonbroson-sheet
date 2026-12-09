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
    showCloak?: boolean;
    ontoggle?: (id: MedallionOrbId) => void;
    class?: string;
  }

  let { orbs, showCloak = false, ontoggle, class: className = '' }: Props = $props();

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
    {@const displayLabel = orb.id === 'displaced' ? (showCloak ? 'Cloak' : 'Blur') : orb.label}
    {@const displayDetail =
      orb.id === 'displaced' && !showCloak
        ? 'Blurry / Shifted — incoming attacks suffer disadvantage'
        : orb.detail}
    <button
      type="button"
      class="morb"
      data-medallion-orb={orb.id}
      data-active={orb.active ? 'true' : 'false'}
      data-territory={territory}
      aria-pressed={orb.active}
      aria-label={`${displayLabel}: ${orb.active ? 'active' : 'off'}${displayDetail ? `. ${displayDetail}` : ''}`}
      title={displayDetail ? `${displayLabel} — ${displayDetail}` : displayLabel}
      use:tipTrigger={{ key: orb.tooltipKey, slow: true }}
      onclick={() => {
        sfx('click');
        ontoggle?.(orb.id);
      }}
    >
      <svg class="morb__svg" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
        <circle class="morb__outer-ring" cx="22" cy="22" r="19.5" />
        <circle class="morb__milled" cx="22" cy="22" r="17" />
        <polygon
          class="morb__socket"
          points="22,6.5 33,11 37.5,22 33,33 22,37.5 11,33 6.5,22 11,11"
        />
        <path class="morb__glint" d="M12.5 12.5 A13.5 13.5 0 0 1 28.5 10.5" />
        <g transform="translate(0 -1.5)">
          {#if orb.id === 'displaced'}
            <path
              class="morb__emblem-ink"
              d="M14 14c4.5-3.4 11-2.2 13.5 4.2-2.2 5.4-8.8 7.5-13.5 4.2"
            />
            <path
              class="morb__emblem-stroke"
              d="M14 14c4.5-3.4 11-2.2 13.5 4.2-2.2 5.4-8.8 7.5-13.5 4.2"
            />
            <path
              class="morb__emblem-stroke morb__emblem-ghost"
              d="M11.5 20.5c4.5-3.4 11-2.2 13.5 4.2-2.2 5.4-8.8 7.5-13.5 4.2"
            />
          {:else if orb.id === 'fly'}
            <path
              class="morb__emblem-fill"
              d="M11 27c4.5-9.5 12-13 22-11.8-3.4 4.2-6.6 5.4-10 6 2.2.5 4.4.8 6.5.5-3.2 4.2-9.8 6.8-18.5 5.3Z"
            />
          {:else if orb.id === 'bless'}
            <path
              class="morb__emblem-fill"
              d="M22 9.5l3 7.5L32.5 20l-7.5 3-3 7.5-3-7.5L11.5 20l7.5-3Z"
            />
          {:else if orb.id === 'hidden'}
            <path
              class="morb__emblem-fill"
              d="M26.5 10.5a10 10 0 1 0 0 20 7.6 7.6 0 1 1 0-20Z"
            />
            <circle class="morb__emblem-fill" cx="27.5" cy="17.5" r="1.6" />
          {:else if orb.id === 'concentration'}
            <polygon
              class="morb__emblem-ink"
              points="22,10.5 31,15.8 31,26.2 22,31.5 13,26.2 13,15.8"
            />
            <polygon
              class="morb__emblem-stroke"
              points="22,10.5 31,15.8 31,26.2 22,31.5 13,26.2 13,15.8"
            />
            <circle class="morb__emblem-fill" cx="22" cy="21" r="3.8" />
          {:else if orb.id === 'dodging'}
            <path
              class="morb__emblem-ink"
              d="M22 10.5l9.5 4v6.6c0 5.2-3.9 8.8-9.5 10.4-5.6-1.6-9.5-5.2-9.5-10.4v-6.6Z"
            />
            <path
              class="morb__emblem-stroke"
              d="M22 10.5l9.5 4v6.6c0 5.2-3.9 8.8-9.5 10.4-5.6-1.6-9.5-5.2-9.5-10.4v-6.6Z"
            />
            <path class="morb__emblem-stroke" d="M22 13.5v14.5M16 20h12" />
          {:else}
            <circle class="morb__emblem-ink" cx="22" cy="21" r="7.5" />
            <circle class="morb__emblem-stroke" cx="22" cy="21" r="7.5" />
            <circle class="morb__emblem-fill" cx="22" cy="21" r="2.2" />
            <path class="morb__emblem-stroke" d="M22 10v5M22 27v5M11 21h5M28 21h5" />
          {/if}
        </g>
      </svg>
      <span class="morb__lab">{displayLabel}</span>
    </button>
  {/each}
</div>

<style>
  .morbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px 12px;
    padding-bottom: 10px;
  }

  .morb {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 56px;
    height: 56px;
    padding: 0;
    border-radius: 50%;
    border: 2.5px solid var(--ink-hard, var(--ink));
    background: radial-gradient(
      circle at 32% 24%,
      color-mix(in srgb, var(--slab-3, var(--slab-2)) 84%, #ffffff 16%) 0%,
      var(--slab-2) 56%,
      var(--slab) 100%
    );
    color: var(--cream-2);
    box-shadow:
      inset 0 0 0 2px color-mix(in srgb, var(--frame-metal-hi, var(--cream-2)) 24%, transparent),
      inset 0 -4px 6px rgba(0, 0, 0, 0.55),
      2.5px 3px 0 var(--ink-hard, #07080e);
    cursor: pointer;
    transition: transform 90ms var(--ease), box-shadow 90ms var(--ease);
  }

  .morb:hover {
    transform: translate(-1px, -2px) scale(1.04);
    border-color: var(--t-hot, var(--signal-hot));
    color: var(--cream);
    box-shadow:
      inset 0 0 0 2px color-mix(in srgb, var(--t-hot, var(--signal-hot)) 42%, transparent),
      inset 0 -4px 6px rgba(0, 0, 0, 0.45),
      3.5px 4px 0 var(--ink-hard, #07080e);
  }

  .morb[data-active='true'] {
    background: radial-gradient(
      circle at 30% 24%,
      color-mix(in srgb, var(--t-hot, var(--signal-hot)) 72%, #ffffff 28%) 0%,
      var(--t, var(--signal)) 58%,
      color-mix(in srgb, var(--t, var(--signal)) 64%, #000000 36%) 100%
    );
    color: var(--on-t, var(--on-signal));
    border-color: var(--ink-hard, #07080e);
    box-shadow:
      inset 0 0 0 2.2px color-mix(in srgb, var(--on-t, #ffffff) 44%, transparent),
      inset 0 -4px 6px rgba(0, 0, 0, 0.35),
      2.5px 3px 0 var(--ink-hard, #07080e),
      0 0 11px color-mix(in srgb, var(--t-hot, var(--t, var(--signal))) 65%, transparent);
  }

  .morb__svg {
    width: 46px;
    height: 46px;
    display: block;
    pointer-events: none;
  }

  .morb__outer-ring {
    fill: none;
    stroke: color-mix(in srgb, var(--frame-metal-hi, var(--cream-2)) 35%, transparent);
    stroke-width: 1.1;
  }

  .morb[data-active='true'] .morb__outer-ring {
    stroke: color-mix(in srgb, var(--on-t, #ffffff) 58%, transparent);
  }

  .morb__milled {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.25;
    stroke-dasharray: 1.6 2.8;
    opacity: 0.42;
  }

  .morb[data-active='true'] .morb__milled {
    opacity: 0.65;
  }

  .morb__socket {
    fill: color-mix(in srgb, var(--ink-hard, #07080e) 38%, transparent);
    stroke: color-mix(in srgb, currentColor 32%, transparent);
    stroke-width: 1;
  }

  .morb[data-active='true'] .morb__socket {
    fill: color-mix(in srgb, var(--t, var(--signal)) 45%, var(--ink-hard, #07080e) 22%);
    stroke: color-mix(in srgb, var(--on-t, #ffffff) 50%, transparent);
  }

  .morb__glint {
    fill: none;
    stroke: #ffffff;
    stroke-width: 1.6;
    stroke-linecap: round;
    opacity: 0.34;
  }

  .morb[data-active='true'] .morb__glint {
    opacity: 0.68;
  }

  .morb__emblem-ink {
    fill: none;
    stroke: var(--ink-hard, #07080e);
    stroke-width: 3.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.72;
  }

  .morb__emblem-stroke {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .morb__emblem-ghost {
    opacity: 0.58;
  }

  .morb__emblem-fill {
    fill: currentColor;
    stroke: var(--ink-hard, #07080e);
    stroke-width: 1.25;
    stroke-linejoin: round;
    paint-order: stroke fill;
  }

  .morb__lab {
    position: absolute;
    left: 50%;
    bottom: -7px;
    transform: translateX(-50%);
    min-width: 100%;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1.5px solid var(--ink-hard, #07080e);
    background: var(--slab);
    color: var(--cream);
    font: 900 11px/1.05 var(--font-d);
    letter-spacing: 0.04em;
    text-align: center;
    text-transform: uppercase;
    white-space: nowrap;
    box-shadow: 1.5px 1.5px 0 var(--ink-hard, #07080e);
    pointer-events: none;
  }

  .morb[data-active='true'] .morb__lab {
    background: var(--ink-hard, #07080e);
    color: var(--t-hot, var(--signal-hot, var(--cream)));
    border-color: var(--t-hot, var(--on-t, var(--cream)));
  }
</style>
