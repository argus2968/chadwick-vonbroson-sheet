<script lang="ts">
  import { CLASS_CRESTS, FALLBACK_CLASS_CREST, sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
    selectedCombatantId: string | null;
    onselect: (combatantId: string) => void;
  }

  let { client, selectedCombatantId, onselect }: Props = $props();

  const view = $derived(client.campaignView);
  const encounter = $derived(view?.encounter ?? null);
  const order = $derived(encounter?.order ?? []);

  const activeId = $derived(
    encounter?.activeCombatantId ?? order[encounter?.turnIndex ?? 0]?.combatantId ?? null,
  );

  function crestFor(_combatantId: string, characterId?: string) {
    const hero = characterId ? view?.party?.[characterId] : undefined;
    const cls = hero?.classes?.[0]?.id?.toLowerCase() ?? '';
    return hero ? (CLASS_CRESTS[cls] ?? FALLBACK_CLASS_CREST) : null;
  }

  function adjustInitiative(combatantId: string, delta: number, currentInit: number, e: MouseEvent): void {
    e.stopPropagation();
    sfx('click');
    void client.dispatch({
      type: 'encounter:set_initiative',
      combatantId,
      initiative: Math.round(currentInit + delta),
    });
  }
</script>

<section class="dm-init" data-testid="dm-initiative-track" aria-label="Sculpted Initiative Track">
  <div class="dm-init__meta">
    <span class="dm-init__round">R{encounter?.round ?? 1}</span>
    <button
      type="button"
      class="dm-init__rollall"
      title="Roll Initiative for all combatants"
      onclick={() => {
        sfx('flap');
        void client.dispatch({ type: 'encounter:roll_initiative', rerollAll: true });
      }}
    >
      Roll Init
    </button>
  </div>

  <div class="dm-init__cards" role="list">
    {#if order.length === 0}
      <div class="dm-init__empty">No active initiative order — spawn foes or start encounter.</div>
    {:else}
      {#each order as entry, idx (entry.combatantId + '-' + idx)}
        {@const c = encounter?.combatants[entry.combatantId]}
        {@const isActive = activeId === entry.combatantId}
        {@const isSelected = selectedCombatantId === entry.combatantId}
        {@const crest = crestFor(entry.combatantId, c?.characterId)}
        {@const isHostile = c?.side === 'hostile'}
        <div
          class="dm-init__card"
          role="listitem"
          data-active={isActive ? 'true' : 'false'}
          data-selected={isSelected ? 'true' : 'false'}
          data-territory={isHostile ? 'offence' : 'defence'}
          data-hidden={c?.visibility.hidden ? 'true' : 'false'}
        >
          <button
            type="button"
            class="dm-init__card-btn"
            onclick={() => {
              sfx('click');
              onselect(entry.combatantId);
            }}
          >
            <span class="dm-init__crest" style:color={crest?.accent ?? (isHostile ? 'var(--offence-hot)' : 'var(--signal)')}>
              {#if crest}
                <svg viewBox="0 0 96 96" width="22" height="22" aria-hidden="true">
                  {@html crest.svgInner}
                </svg>
              {:else}
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <polygon points="8,1 14,5 12,14 4,14 2,5" fill="currentColor" stroke="#07080d" stroke-width="1.4" />
                </svg>
              {/if}
            </span>

            <span class="dm-init__info">
              <strong class="dm-init__name">{c?.name ?? entry.combatantId}</strong>
              {#if c?.visibility.hidden}
                <span class="dm-init__tag">HIDDEN</span>
              {:else if isActive}
                <span class="dm-init__tag dm-init__tag--active">TURN</span>
              {/if}
            </span>
          </button>

          <div class="dm-init__score-wrap">
            <button
              type="button"
              class="dm-init__nudge"
              aria-label={`Decrease ${c?.name ?? 'combatant'} initiative`}
              onclick={(e) => adjustInitiative(entry.combatantId, -1, entry.initiative, e)}
            >
              -
            </button>
            <span
              class="dm-init__score"
              use:tipTrigger={{ key: `combatant:${entry.combatantId}:init`, slow: true }}
            >
              {entry.initiative}
            </span>
            <button
              type="button"
              class="dm-init__nudge"
              aria-label={`Increase ${c?.name ?? 'combatant'} initiative`}
              onclick={(e) => adjustInitiative(entry.combatantId, 1, entry.initiative, e)}
            >
              +
            </button>
          </div>
        </div>
      {/each}
    {/if}
  </div>
</section>

<style>
  .dm-init {
    position: relative;
    z-index: 25;
    width: 100%;
    padding: 6px 12px;
    display: flex;
    align-items: center;
    gap: 10px;
    background: color-mix(in srgb, var(--slab) 82%, transparent);
    border-bottom: 1.5px solid var(--slab-3);
    flex: none;
  }

  .dm-init__meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .dm-init__round {
    padding: 4px 8px;
    background: var(--signal);
    color: var(--on-signal);
    border: 2px solid var(--ink-hard);
    box-shadow: 2px 2px 0 var(--ink-hard);
    font: 900 12px/1 var(--font-m);
    transform: skewX(-8deg);
  }

  .dm-init__rollall {
    padding: 4px 8px;
    background: var(--slab-2);
    color: var(--cream);
    border: 1.5px solid var(--frame-metal);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .dm-init__rollall:hover {
    border-color: var(--signal-hot);
  }

  .dm-init__cards {
    display: flex;
    align-items: center;
    gap: 8px;
    overflow-x: auto;
    overflow-y: visible;
    padding: 2px 4px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .dm-init__empty {
    font: 600 12px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  .dm-init__card {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 7px;
    background: var(--slab-2);
    color: var(--cream);
    border: 2px solid var(--ink-hard);
    box-shadow: 2px 2px 0 var(--ink-hard);
    flex: none;
    transform: skewX(-6deg);
  }

  .dm-init__card[data-active='true'] {
    border-color: var(--signal);
    background: color-mix(in srgb, var(--signal) 18%, var(--slab));
    box-shadow: 0 0 0 1px var(--signal), 3px 3px 0 var(--ink-hard);
  }

  .dm-init__card[data-selected='true']:not([data-active='true']) {
    border-color: var(--frame-metal-hi);
  }

  .dm-init__card[data-hidden='true'] {
    opacity: 0.78;
    border-style: dashed;
  }

  .dm-init__card-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    transform: skewX(6deg);
    text-align: left;
  }

  .dm-init__crest {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    flex: none;
  }

  .dm-init__info {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .dm-init__name {
    max-width: 118px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font: 800 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .dm-init__tag {
    padding: 1px 4px;
    font: 800 11px/1 var(--font-m);
    background: var(--slab-3);
    color: var(--cream-2);
    border: 1px solid var(--ink-hard);
  }

  .dm-init__tag--active {
    background: var(--signal);
    color: var(--on-signal);
  }

  .dm-init__score-wrap {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    transform: skewX(6deg);
  }

  .dm-init__score {
    min-width: 22px;
    text-align: center;
    font: 900 12px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
    font-variant-numeric: tabular-nums;
    cursor: help;
  }

  .dm-init__nudge {
    width: 18px;
    height: 18px;
    display: inline-grid;
    place-items: center;
    background: var(--slab-3);
    color: var(--cream);
    border: 1px solid var(--ink-hard);
    font: 800 11px/1 var(--font-m);
  }

  .dm-init__nudge:hover {
    background: var(--signal);
    color: var(--on-signal);
  }
</style>
