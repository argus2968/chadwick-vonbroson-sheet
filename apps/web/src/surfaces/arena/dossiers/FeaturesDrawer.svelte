<script lang="ts">
  import { derivedOf, type ResourcePool } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  let tab = $state<'features' | 'pools' | 'playbook'>('features');
  let kindFilter = $state<string>('all');

  const nonSlotPools = $derived(
    (hero?.resources ?? []).filter((r) => !/^slots?-\d$/i.test(r.id)),
  );

  const groupedFeatures = $derived.by(() => {
    const list = hero?.features ?? [];
    return list.filter((f) => kindFilter === 'all' || f.source.kind === kindFilter);
  });

  function maxOfPool(pool: ResourcePool): number {
    return pool.max === 'pb' ? (heroDerived?.proficiencyBonus ?? 3) : pool.max;
  }

  async function adjustPool(pool: ResourcePool, delta: number): Promise<void> {
    if (!hero) return;
    sfx('click');
    const maxVal = maxOfPool(pool);
    const nextResources = hero.resources.map((r) =>
      r.id === pool.id ? { ...r, cur: Math.max(0, Math.min(maxVal, r.cur + delta)) } : r,
    );
    await client.updateActiveHero({ ...hero, resources: nextResources });
  }

  const KIND_FILTERS: ReadonlyArray<{ id: string; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'class', label: 'Class' },
    { id: 'race', label: 'Species' },
    { id: 'feat', label: 'Feats' },
    { id: 'background', label: 'Background' },
  ];
</script>

<div class="fdraw">
  <div class="fdraw__tabs" role="tablist" aria-label="Features and playbook sections">
    <button type="button" role="tab" class="fdraw__tab" aria-selected={tab === 'features'} onclick={() => (tab = 'features')}>
      Features ({hero?.features.length ?? 0})
    </button>
    <button type="button" role="tab" class="fdraw__tab" aria-selected={tab === 'pools'} onclick={() => (tab = 'pools')}>
      Pools &amp; Resources ({nonSlotPools.length})
    </button>
    <button type="button" role="tab" class="fdraw__tab" aria-selected={tab === 'playbook'} onclick={() => (tab = 'playbook')}>
      Tactical Playbook
    </button>
  </div>

  {#if tab === 'features'}
    <div class="fdraw__filters">
      {#each KIND_FILTERS as f (f.id)}
        <button type="button" class="fdraw__pill" aria-pressed={kindFilter === f.id} onclick={() => (kindFilter = f.id)}>
          {f.label}
        </button>
      {/each}
    </div>

    <ul class="fdraw__list">
      {#each groupedFeatures as feat (feat.id)}
        <li class="fdraw__card">
          <header>
            <strong>{feat.name}</strong>
            <span>{feat.source.label}</span>
          </header>
          <p>{feat.detail || feat.brief || feat.name}</p>
        </li>
      {/each}
    </ul>
  {:else if tab === 'pools'}
    <div class="fdraw__pools">
      {#each nonSlotPools as pool (pool.id)}
        <div class="fdraw__pool">
          <div>
            <strong>{pool.name}</strong>
            <small>{pool.recharge} rest · {pool.cur}/{maxOfPool(pool)}</small>
          </div>
          <div class="fdraw__pool-acts">
            <button type="button" class="btn" data-size="sm" onclick={() => adjustPool(pool, -1)}>-1</button>
            <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={() => adjustPool(pool, 1)}>+1</button>
          </div>
        </div>
      {/each}
      {#if nonSlotPools.length === 0}
        <p class="fdraw__note">No custom class/feature resource pools tracked.</p>
      {/if}
    </div>
  {:else}
    <div class="fdraw__playbook">
      {#if hero?.campaign.combatNotes}
        <div class="fdraw__note-card">
          <strong>Combat Notes</strong>
          <p>{hero.campaign.combatNotes}</p>
        </div>
      {/if}
      {#if hero?.campaign.rulings?.length}
        <div class="fdraw__note-card">
          <strong>Table Rulings</strong>
          <ul>
            {#each hero.campaign.rulings as r (r)}
              <li>{r}</li>
            {/each}
          </ul>
        </div>
      {/if}
      {#if hero && heroDerived}
        <div class="fdraw__note-card">
          <strong>Active Proficiencies</strong>
          <p>
            Armor: {hero.proficiencies.armor.join(', ') || 'None'} · Weapons: {hero.proficiencies.weapons.join(', ') || 'None'} · Tools: {heroDerived.tools.map((t) => t.name).join(', ') || 'None'}
          </p>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .fdraw {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .fdraw__tabs,
  .fdraw__filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .fdraw__tab,
  .fdraw__pill {
    padding: 4px 9px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .fdraw__tab[aria-selected='true'],
  .fdraw__pill[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .fdraw__list,
  .fdraw__pools,
  .fdraw__playbook {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .fdraw__card,
  .fdraw__pool,
  .fdraw__note-card {
    padding: 8px 10px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .fdraw__card header {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }

  .fdraw__card strong,
  .fdraw__pool strong,
  .fdraw__note-card strong {
    font: 900 12.5px/1.2 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .fdraw__card span,
  .fdraw__pool small {
    font: 700 11px/1.2 var(--font-m);
    color: var(--signal-ink);
  }

  .fdraw__card p,
  .fdraw__note-card p,
  .fdraw__note-card li,
  .fdraw__note {
    font: 500 12px/1.4 var(--font-b);
    color: var(--ink-2);
  }

  .fdraw__pool {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .fdraw__pool-acts {
    display: flex;
    gap: 6px;
  }
</style>
