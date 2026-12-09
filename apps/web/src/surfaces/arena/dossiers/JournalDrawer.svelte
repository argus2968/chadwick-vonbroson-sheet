<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const world = $derived(client.campaignView?.worldMemory);
  const chronicle = $derived(client.campaignView?.chronicle ?? []);

  let section = $state<'all' | 'quests' | 'npcs' | 'places' | 'chronicle' | 'notes'>('all');
  let newEntryTitle = $state('');
  let newEntryText = $state('');
  let newRuling = $state('');

  const quests = $derived(Object.values(world?.quests ?? {}).filter((q) => q.visibility !== 'gm'));
  const npcs = $derived(Object.values(world?.npcs ?? {}).filter((n) => n.visibility !== 'gm'));
  const factions = $derived(Object.values(world?.factions ?? {}).filter((f) => f.visibility !== 'gm'));
  const locations = $derived(Object.values(world?.locations ?? {}).filter((l) => l.visibility !== 'gm'));

  async function addJournalEntry(): Promise<void> {
    if (!hero || (!newEntryTitle.trim() && !newEntryText.trim())) return;
    sfx('page-turn');
    const entry = {
      id: `jrn-${Date.now().toString(36)}`,
      at: Date.now(),
      title: newEntryTitle.trim() || 'Session Note',
      text: newEntryText.trim(),
    };
    await client.updateActiveHero({
      ...hero,
      campaign: {
        ...hero.campaign,
        journal: [entry, ...(hero.campaign.journal ?? [])],
      },
    });
    newEntryTitle = '';
    newEntryText = '';
  }

  async function saveSessionNotes(text: string): Promise<void> {
    if (!hero) return;
    await client.updateActiveHero({
      ...hero,
      campaign: { ...hero.campaign, sessionNotes: text },
    });
  }

  async function addRuling(): Promise<void> {
    if (!hero || !newRuling.trim()) return;
    sfx('click');
    await client.updateActiveHero({
      ...hero,
      campaign: {
        ...hero.campaign,
        rulings: [...(hero.campaign.rulings ?? []), newRuling.trim()],
      },
    });
    newRuling = '';
  }

  async function removeRuling(idx: number): Promise<void> {
    if (!hero) return;
    sfx('click');
    await client.updateActiveHero({
      ...hero,
      campaign: {
        ...hero.campaign,
        rulings: hero.campaign.rulings.filter((_, i) => i !== idx),
      },
    });
  }
</script>

<div class="jdraw">
  <div class="jdraw__tabs" role="tablist" aria-label="World Bible and Session Journal sections">
    <button type="button" role="tab" class="jdraw__tab" aria-selected={section === 'all'} onclick={() => (section = 'all')}>
      All ({quests.length + npcs.length + factions.length + locations.length})
    </button>
    <button type="button" role="tab" class="jdraw__tab" aria-selected={section === 'quests'} onclick={() => (section = 'quests')}>
      Quests ({quests.length})
    </button>
    <button type="button" role="tab" class="jdraw__tab" aria-selected={section === 'npcs'} onclick={() => (section = 'npcs')}>
      NPCs &amp; Factions ({npcs.length + factions.length})
    </button>
    <button type="button" role="tab" class="jdraw__tab" aria-selected={section === 'places'} onclick={() => (section = 'places')}>
      Places ({locations.length})
    </button>
    <button type="button" role="tab" class="jdraw__tab" aria-selected={section === 'notes'} onclick={() => (section = 'notes')}>
      Notes &amp; Rulings ({(hero?.campaign.journal?.length ?? 0) + (hero?.campaign.rulings?.length ?? 0)})
    </button>
    <button type="button" role="tab" class="jdraw__tab" aria-selected={section === 'chronicle'} onclick={() => (section = 'chronicle')}>
      Chronicle ({chronicle.length})
    </button>
  </div>

  {#if section === 'all'}
    <div class="jdraw__sections">
      {#if npcs.length > 0 || factions.length > 0}
        <h4 class="jdraw__sec-title">NPCs &amp; Factions</h4>
        <ul class="jdraw__list">
          {#each npcs as n (n.id)}
            <li class="jdraw__card">
              <header>
                <strong>{n.name}{n.title ? ` · ${n.title}` : ''}</strong>
                <span class="jdraw__tag">{n.disposition}</span>
              </header>
              <p>{n.publicBio || (n as unknown as { summary?: string }).summary || ''}</p>
            </li>
          {/each}
          {#each factions as f (f.id)}
            <li class="jdraw__card">
              <header>
                <strong>{f.name} (Faction)</strong>
                <span class="jdraw__tag">{f.disposition}</span>
              </header>
              <p>{f.summary}</p>
            </li>
          {/each}
        </ul>
      {/if}

      <h4 class="jdraw__sec-title">Active Quests</h4>
      <ul class="jdraw__list">
        {#each quests as q (q.id)}
          <li class="jdraw__card">
            <header>
              <strong>{q.title}</strong>
              <span class="jdraw__tag">{q.status}</span>
            </header>
            <p>{q.summary}</p>
          </li>
        {/each}
        {#if quests.length === 0}
          <p class="jdraw__empty">No active party quests recorded yet.</p>
        {/if}
      </ul>

      {#if locations.length > 0}
        <h4 class="jdraw__sec-title">Places</h4>
        <ul class="jdraw__list">
          {#each locations as loc (loc.id)}
            <li class="jdraw__card">
              <header>
                <strong>{loc.name}</strong>
                {#if loc.region}<span class="jdraw__tag">{loc.region}</span>{/if}
              </header>
              <p>{loc.description}</p>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {:else if section === 'quests'}
    <ul class="jdraw__list">
      {#each quests as q (q.id)}
        <li class="jdraw__card">
          <header>
            <strong>{q.title}</strong>
            <span class="jdraw__tag">{q.status}</span>
          </header>
          <p>{q.summary}</p>
          {#if q.objectives?.length}
            <ul class="jdraw__objs">
              {#each q.objectives as obj (obj.id)}
                <li data-done={obj.done ? 'true' : 'false'}>
                  {obj.done ? '✓' : '○'} {obj.text}
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
      {#if quests.length === 0}
        <p class="jdraw__empty">No active party quests recorded yet.</p>
      {/if}
    </ul>
  {:else if section === 'npcs'}
    <ul class="jdraw__list">
      {#each npcs as n (n.id)}
        <li class="jdraw__card">
          <header>
            <strong>{n.name}{n.title ? ` · ${n.title}` : ''}</strong>
            <span class="jdraw__tag">{n.disposition}</span>
          </header>
          <p>{n.publicBio || (n as unknown as { summary?: string }).summary || ''}</p>
        </li>
      {/each}
      {#each factions as f (f.id)}
        <li class="jdraw__card">
          <header>
            <strong>{f.name} (Faction)</strong>
            <span class="jdraw__tag">{f.disposition}</span>
          </header>
          <p>{f.summary}</p>
        </li>
      {/each}
    </ul>
  {:else if section === 'places'}
    <ul class="jdraw__list">
      {#each locations as loc (loc.id)}
        <li class="jdraw__card">
          <header>
            <strong>{loc.name}</strong>
            {#if loc.region}<span class="jdraw__tag">{loc.region}</span>{/if}
          </header>
          <p>{loc.description}</p>
        </li>
      {/each}
    </ul>
  {:else if section === 'notes' && hero}
    <div class="jdraw__notes">
      <div class="jdraw__card">
        <strong>Session Notes (Auto-Saved)</strong>
        <textarea
          class="field"
          rows="4"
          value={hero.campaign.sessionNotes ?? ''}
          placeholder="Track clues, NPC deals, debts, and campaign hooks..."
          onchange={(e) => void saveSessionNotes((e.currentTarget as HTMLTextAreaElement).value)}
        ></textarea>
      </div>

      <div class="jdraw__card">
        <strong>Add Journal Entry</strong>
        <input class="field" bind:value={newEntryTitle} placeholder="Entry headline (e.g. Ambush at The Gilded Anchor)" />
        <textarea class="field" rows="2" bind:value={newEntryText} placeholder="What happened..."></textarea>
        <button type="button" class="btn" data-size="sm" data-tone="tempo" onclick={() => void addJournalEntry()}>
          Log Entry
        </button>
      </div>

      {#if hero.campaign.journal?.length}
        <ul class="jdraw__list">
          {#each hero.campaign.journal as j (j.id)}
            <li class="jdraw__card">
              <header>
                <strong>{j.title}</strong>
                <span class="jdraw__tag">{new Date(j.at).toLocaleDateString()}</span>
              </header>
              <p>{j.text}</p>
            </li>
          {/each}
        </ul>
      {/if}

      <div class="jdraw__card">
        <strong>Active DM Rulings ({hero.campaign.rulings?.length ?? 0})</strong>
        <ul class="jdraw__rlist">
          {#each hero.campaign.rulings ?? [] as r, idx (idx)}
            <li>
              <span>{r}</span>
              <button type="button" class="jdraw__x" aria-label="Remove ruling" onclick={() => void removeRuling(idx)}>×</button>
            </li>
          {/each}
        </ul>
        <div class="jdraw__addrow">
          <input class="field" bind:value={newRuling} placeholder="Add table ruling..." />
          <button type="button" class="btn" data-size="sm" onclick={() => void addRuling()}>+ Add</button>
        </div>
      </div>
    </div>
  {:else}
    <ul class="jdraw__list">
      {#each [...chronicle].reverse() as beat (beat.id)}
        <li class="jdraw__card">
          <header>
            <strong>{beat.speaker ?? beat.kind}</strong>
            <span class="jdraw__tag">{beat.kind}</span>
          </header>
          <p>{beat.text}</p>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .jdraw {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .jdraw__tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .jdraw__tab {
    padding: 5px 9px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .jdraw__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .jdraw__sections,
  .jdraw__notes {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .jdraw__sec-title {
    margin: 4px 0 0;
    font: 900 11px/1 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--signal-ink);
  }

  .jdraw__list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .jdraw__card {
    padding: 9px 11px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3.5px solid var(--arcane);
    display: flex;
    flex-direction: column;
    gap: 5px;
    box-shadow: var(--shadow-hard-sm);
  }

  .jdraw__card header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .jdraw__card strong {
    font: 900 12.5px/1.2 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .jdraw__tag {
    padding: 2px 6px;
    background: var(--paper-2);
    border: 1px solid var(--paper-3);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--signal-ink);
  }

  .jdraw__card p,
  .jdraw__empty {
    margin: 0;
    font: 500 12px/1.4 var(--font-b);
    color: var(--ink-2);
  }

  .jdraw__objs {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-left: 4px;
    font: 600 11.5px/1.3 var(--font-m);
    color: var(--ink);
  }

  .jdraw__objs li[data-done='true'] {
    color: var(--heal-ink);
    text-decoration: line-through;
  }

  .jdraw__rlist {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 500 12px/1.35 var(--font-b);
    color: var(--ink);
  }

  .jdraw__rlist li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 6px;
    background: var(--paper-2);
  }

  .jdraw__x {
    width: 22px;
    height: 22px;
    border: 1px solid var(--paper-3);
    background: var(--card);
    color: var(--ink);
    font: 700 13px/1 var(--font-m);
    cursor: pointer;
  }

  .jdraw__addrow {
    display: flex;
    gap: 6px;
  }

  .jdraw__addrow input {
    flex: 1 1 auto;
  }
</style>
