<script lang="ts">
  import { derivedOf, playbookView, type Feature, type ResourcePool } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import RichText from '../../../components/RichText.svelte';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  let tab = $state<'features' | 'pools' | 'playbook'>('features');
  let kindFilter = $state<string>('all');
  let featSearch = $state('');
  let playCatFilter = $state<string>('all');
  let addingFeature = $state(false);
  let newFeatName = $state('');
  let newFeatSource = $state('Homebrew');
  let newFeatDetail = $state('');

  const nonSlotPools = $derived((hero?.resources ?? []).filter((r) => !/^slots?-\d$/i.test(r.id)));
  const pbView = $derived(hero && heroDerived ? playbookView(hero, heroDerived) : null);
  const playbookCards = $derived(pbView?.cards ?? []);
  const playbookCats = $derived(pbView?.categories ?? []);

  const groupedFeatures = $derived.by(() => {
    const list = hero?.features ?? [];
    const q = featSearch.trim().toLowerCase();
    return list.filter((f) => {
      if (kindFilter !== 'all' && f.source.kind !== kindFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !(f.detail || f.brief || '').toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const filteredPlaybook = $derived(
    playbookCards.filter((c) => playCatFilter === 'all' || c.category === playCatFilter),
  );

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

  async function addCustomFeature(): Promise<void> {
    if (!hero || !newFeatName.trim()) return;
    sfx('coin');
    const feat: Feature = {
      id: `feat-custom-${Date.now().toString(36)}`,
      name: newFeatName.trim(),
      source: { kind: 'feat', label: newFeatSource.trim() || 'Custom' },
      brief: newFeatDetail.trim().slice(0, 120),
      detail: newFeatDetail.trim() || newFeatName.trim(),
      ck: null,
      effects: [],
      origin: 'homebrew',
    };
    await client.updateActiveHero({ ...hero, features: [...hero.features, feat] });
    newFeatName = '';
    newFeatDetail = '';
    addingFeature = false;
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
      Tactical Playbook ({playbookCards.length})
    </button>
  </div>

  {#if tab === 'features'}
    <div class="fdraw__toolbar">
      <div class="fdraw__filters">
        {#each KIND_FILTERS as f (f.id)}
          <button type="button" class="fdraw__pill" aria-pressed={kindFilter === f.id} onclick={() => (kindFilter = f.id)}>
            {f.label}
          </button>
        {/each}
      </div>
      <input type="search" class="field fdraw__search" bind:value={featSearch} placeholder="Search features..." aria-label="Search features" />
      <button type="button" class="btn" data-size="sm" data-tone="tempo" onclick={() => (addingFeature = !addingFeature)}>
        {addingFeature ? 'Cancel' : '+ Custom Trait'}
      </button>
    </div>

    {#if addingFeature}
      <div class="fdraw__add">
        <input class="field" bind:value={newFeatName} placeholder="Feature / Trait name..." aria-label="New feature name" />
        <input class="field" bind:value={newFeatSource} placeholder="Source (e.g. Boon / Feat)" aria-label="New feature source" />
        <textarea class="field" rows="2" bind:value={newFeatDetail} placeholder="Mechanical rules & usage..." aria-label="New feature rules"></textarea>
        <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={() => void addCustomFeature()}>
          Save Feature
        </button>
      </div>
    {/if}

    <div class="fdraw__grid">
      {#each groupedFeatures as feat (feat.id)}
        <article class="fdraw__card">
          <header>
            <strong>{feat.name}</strong>
            <span>{feat.source.label}</span>
          </header>
          <p>{feat.detail || feat.brief || feat.name}</p>
        </article>
      {/each}
    </div>
  {:else if tab === 'pools'}
    <div class="fdraw__pools">
      {#each nonSlotPools as pool (pool.id)}
        {@const mx = maxOfPool(pool)}
        <div class="fdraw__pool">
          <div class="fdraw__pool-info">
            <strong>{pool.name}</strong>
            <small>{pool.recharge} rest · {pool.cur}/{mx}</small>
            {#if mx <= 10}
              <div class="fdraw__pips">
                {#each Array.from({ length: mx }, (_, i) => i) as i (i)}
                  <i class="fdraw__pip" data-on={i < pool.cur ? 'true' : 'false'}></i>
                {/each}
              </div>
            {/if}
          </div>
          <div class="fdraw__pool-acts">
            <button type="button" class="btn" data-size="sm" onclick={() => adjustPool(pool, -1)}>−1</button>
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
      {#if playbookCards.length > 0}
        <div class="fdraw__filters">
          {#each playbookCats as cat (cat.id)}
            <button type="button" class="fdraw__pill" aria-pressed={playCatFilter === cat.id} onclick={() => (playCatFilter = cat.id)}>
              {cat.label} ({cat.count})
            </button>
          {/each}
        </div>
        <div class="pbook__grid">
          {#each filteredPlaybook as card (card.id)}
            <article class="pbook__card">
              <header class="pbook__head">
                <span class="pbook__badge"><RichText text={card.badge || card.categoryLabel} /></span>
                <strong>{card.name}</strong>
              </header>
              <p class="pbook__when"><b>When:</b> <RichText text={card.when} /></p>
              <ol class="pbook__steps">
                {#each card.steps as step, idx (idx)}
                  <li><RichText text={step} /></li>
                {/each}
              </ol>
              <p class="pbook__payoff"><b>Payoff:</b> <RichText text={card.payoff} /></p>
            </article>
          {/each}
        </div>
      {/if}

      {#if hero?.campaign.combatNotes}
        <div class="fdraw__note-card">
          <strong>Combat Notes</strong>
          <p>{hero.campaign.combatNotes}</p>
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
  .fdraw__filters,
  .fdraw__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .fdraw__search {
    max-width: 190px;
    margin-left: auto;
  }

  .fdraw__tab,
  .fdraw__pill {
    padding: 5px 10px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .fdraw__tab[aria-selected='true'],
  .fdraw__pill[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .fdraw__add {
    padding: 10px;
    background: var(--paper-2);
    border: 2px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .fdraw__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 8px;
  }

  .fdraw__pools,
  .fdraw__playbook {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .fdraw__card,
  .fdraw__pool,
  .fdraw__note-card {
    padding: 9px 11px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3.5px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 4px;
    box-shadow: var(--shadow-hard-sm);
  }

  .fdraw__card header {
    display: flex;
    justify-content: space-between;
    align-items: center;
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
  .fdraw__note {
    margin: 0;
    font: 500 12px/1.4 var(--font-b);
    color: var(--ink-2);
  }

  .fdraw__pool {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .fdraw__pool-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .fdraw__pips {
    display: flex;
    gap: 4px;
  }

  .fdraw__pip {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1.5px solid var(--ink-hard);
    background: var(--paper-3);
  }

  .fdraw__pip[data-on='true'] {
    background: var(--signal);
  }

  .fdraw__pool-acts {
    display: flex;
    gap: 6px;
  }

  /* 12-Card Tactical Playbook */
  .pbook__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
    gap: 9px;
  }

  .pbook__card {
    padding: 10px 12px;
    background: var(--card);
    border: 2px solid var(--frame-metal, var(--paper-3));
    box-shadow: var(--shadow-hard-sm);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pbook__head {
    display: flex;
    flex-direction: column;
    gap: 3px;
    border-bottom: 1px solid var(--paper-3);
    padding-bottom: 5px;
  }

  .pbook__badge {
    align-self: flex-start;
    padding: 2px 6px;
    background: var(--arcane);
    color: var(--on-arcane);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
  }

  .pbook__head strong {
    font: 900 13px/1.15 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .pbook__when,
  .pbook__payoff {
    margin: 0;
    font: 500 11.5px/1.35 var(--font-b);
    color: var(--ink-2);
  }

  .pbook__payoff {
    color: var(--heal-ink);
  }

  .pbook__steps {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    font: 500 11.5px/1.35 var(--font-b);
    color: var(--ink);
  }
</style>
