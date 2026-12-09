<script lang="ts">
  import type { MonsterStatblock } from '@chadwick/core';
  import { xpForCr } from '@chadwick/compendium';
  import { sfx } from '@chadwick/graphics';
  import FootnoteTrigger from '../../../components/FootnoteTrigger.svelte';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
    onclose: () => void;
  }

  interface CompendiumHit {
    kind: string;
    id: string;
    packId?: string;
    name: string;
    source: string;
    summary: string;
    cr?: number;
    sourceTier?: number;
    reprintSources?: string[];
  }

  let { client, onclose }: Props = $props();

  let query = $state('');
  let tierFilter = $state<Set<number>>(new Set([0, 1, 2, 3]));
  let collapseReprints = $state(true);
  let hits = $state<CompendiumHit[]>([]);
  let loading = $state(false);
  let importStatus = $state<string | null>(null);
  let importJson = $state('');

  const LOCAL_FALLBACK_MONSTERS: CompendiumHit[] = [
    { kind: 'monster', id: 'goblin', name: 'Goblin', source: 'MM', summary: 'CR 1/4 · AC 15 · HP 7 · Nimble Escape', cr: 0.25, sourceTier: 1 },
    { kind: 'monster', id: 'bandit', name: 'Bandit', source: 'MM', summary: 'CR 1/8 · AC 12 · HP 11 · Scimitar & Light Crossbow', cr: 0.125, sourceTier: 1 },
    { kind: 'monster', id: 'bandit-captain', name: 'Bandit Captain', source: 'MM', summary: 'CR 2 · AC 15 · HP 65 · Multiattack (3)', cr: 2, sourceTier: 1 },
    { kind: 'monster', id: 'wolf', name: 'Wolf', source: 'MM', summary: 'CR 1/4 · AC 13 · HP 11 · Pack Tactics', cr: 0.25, sourceTier: 1 },
  ];

  async function runSearch(): Promise<void> {
    loading = true;
    try {
      if (typeof fetch !== 'undefined') {
        const params = new URLSearchParams({ kind: 'monster', limit: '24' });
        if (query.trim()) params.set('q', query.trim());
        if (!collapseReprints) params.set('collapseReprints', 'false');
        const res = await fetch(`/api/compendium/search?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { hits?: CompendiumHit[]; items?: CompendiumHit[] };
          const list = data.hits ?? data.items ?? [];
          hits = list.filter((h) => h.sourceTier === undefined || tierFilter.has(h.sourceTier));
          return;
        }
      }
    } catch {
      /* fallback below */
    } finally {
      loading = false;
    }

    const q = query.trim().toLowerCase();
    hits = LOCAL_FALLBACK_MONSTERS.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.summary.toLowerCase().includes(q),
    );
  }

  $effect(() => {
    void query;
    void collapseReprints;
    void tierFilter.size;
    void runSearch();
  });

  function toggleTier(tier: number): void {
    sfx('click');
    const next = new Set(tierFilter);
    if (next.has(tier) && next.size > 1) next.delete(tier);
    else next.add(tier);
    tierFilter = next;
  }

  function buildStatblockFromHit(hit: CompendiumHit, data?: Record<string, unknown>): MonsterStatblock {
    const cr = typeof data?.cr === 'number' ? data.cr : hit.cr ?? 0.25;
    const acVal = typeof data?.ac === 'number' ? data.ac : 13;
    const hpVal = typeof data?.hp === 'number' ? data.hp : 14;
    return {
      id: hit.id,
      name: hit.name,
      size: 'medium',
      creatureType: typeof data?.creatureType === 'string' ? data.creatureType : 'humanoid',
      source: hit.source,
      cr,
      xp: typeof data?.xp === 'number' ? data.xp : xpForCr(cr),
      ac: acVal,
      hp: hpVal,
      speed: { walk: 30 },
      abilities: { STR: 12, DEX: 14, CON: 12, INT: 10, WIS: 10, CHA: 10 },
      actions: [
        {
          id: 'strike',
          name: 'Weapon Strike',
          kind: 'melee',
          toHit: 4,
          reachFt: 5,
          damage: [{ formula: '1d6+2', damageType: 'slashing', doublesOnCrit: true }],
          description: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target.',
        },
      ],
    };
  }

  async function spawnMonster(hit: CompendiumHit): Promise<void> {
    sfx('card-play');
    let statblock: MonsterStatblock | null = null;
    if (typeof fetch !== 'undefined') {
      try {
        const res = await fetch(
          `/api/compendium/monster/${encodeURIComponent(hit.id)}${hit.packId ? `?packId=${encodeURIComponent(hit.packId)}` : ''}`,
        );
        if (res.ok) {
          const payload = (await res.json()) as { entry?: { data?: Record<string, unknown> } };
          const d = payload.entry?.data;
          if (d && typeof d.ac === 'number' && typeof d.hp === 'number') {
            statblock = buildStatblockFromHit(hit, d);
          }
        }
      } catch {
        /* fallback */
      }
    }
    if (!statblock) {
      statblock = buildStatblockFromHit(hit);
    }
    await client.dispatch({
      type: 'encounter:spawn',
      statblock,
      count: 1,
      rollInitiative: true,
    });
  }

  async function handleImportPayload(raw: string): Promise<void> {
    if (!raw.trim()) return;
    sfx('click');
    try {
      const parsed = JSON.parse(raw) as unknown;
      const res = await fetch('/api/compendium/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      if (res.ok) {
        const out = (await res.json()) as { importedCount?: number };
        importStatus = `Imported ${out.importedCount ?? 1} compendium entries.`;
        importJson = '';
        await runSearch();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        importStatus = err.error ?? `Import failed (${res.status}).`;
      }
    } catch (err) {
      importStatus = err instanceof Error ? err.message : 'Invalid JSON payload.';
    }
  }

  function handleFileDrop(e: DragEvent): void {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    void file.text().then((txt) => handleImportPayload(txt));
  }
</script>

<div class="dmd-backdrop">
  <button type="button" class="dmd-backdrop-btn" aria-label="Close Compendium Drawer" onclick={onclose}></button>
  <div
    class="dmd-drawer"
    data-testid="dm-compendium-drawer"
    role="dialog"
    tabindex="-1"
    aria-modal="true"
    aria-label="Compendium Quick-Spawn and 5etools Importer"
    onkeydown={(e) => e.key === 'Escape' && onclose()}
  >
    <header class="dmd-drawer__head">
      <div class="dmd-drawer__title">
        <strong>Compendium Quick-Spawn</strong>
        <FootnoteTrigger k="dm-cr-difficulty" label="Encounter CR difficulty" />
      </div>
      <button type="button" class="dmd-drawer__close" aria-label="Close Compendium Drawer" onclick={onclose}>×</button>
    </header>

    <div class="dmd-drawer__body">
      <div class="dmd-comp__bar">
        <input
          type="search"
          class="field dmd-comp__search"
          data-testid="dm-compendium-search"
          placeholder="Search 5e monsters (e.g. Goblin, Dragon)..."
          bind:value={query}
        />
        <div class="dmd-comp__tiers">
          <button type="button" class="btn" data-size="sm" data-tone={tierFilter.has(1) ? 'tempo' : undefined} onclick={() => toggleTier(1)}>Core</button>
          <button type="button" class="btn" data-size="sm" data-tone={tierFilter.has(2) ? 'arcane' : undefined} onclick={() => toggleTier(2)}>Expanded</button>
          <button type="button" class="btn" data-size="sm" data-tone={tierFilter.has(3) ? 'defence' : undefined} onclick={() => toggleTier(3)}>Settings</button>
          <button type="button" class="btn" data-size="sm" onclick={() => (collapseReprints = !collapseReprints)}>
            {collapseReprints ? 'Collapsed' : 'All Printings'}
          </button>
        </div>
      </div>

      <div class="dmd-comp__results">
        {#if loading && hits.length === 0}
          <p class="dmd-drawer__note">Searching compendium...</p>
        {:else if hits.length === 0}
          <p class="dmd-drawer__note">No matching monsters found.</p>
        {:else}
          {#each hits as hit (hit.id + '-' + hit.source)}
            <article class="dmd-comp__card">
              <div class="dmd-comp__meta">
                <strong>{hit.name}</strong>
                <span class="dmd-comp__pill">{hit.source}</span>
                {#if hit.cr !== undefined}
                  <span class="dmd-comp__pill">CR {hit.cr}</span>
                {/if}
                {#if hit.reprintSources?.length}
                  <span class="dmd-comp__reprints">+{hit.reprintSources.join(', ')}</span>
                {/if}
                <p>{hit.summary}</p>
              </div>
              <button
                type="button"
                class="btn"
                data-size="sm"
                data-tone="offence"
                data-testid="dm-compendium-spawn"
                onclick={() => spawnMonster(hit)}
              >
                Spawn
              </button>
            </article>
          {/each}
        {/if}
      </div>

      <div
        class="dmd-drop"
        data-testid="dm-5etools-dropzone"
        role="region"
        aria-label="5etools and Homebrew JSON Importer"
        ondragover={(e) => e.preventDefault()}
        ondrop={handleFileDrop}
      >
        <div class="dmd-drop__head">
          <strong>5etools / Homebrew JSON Dropzone</strong>
          {#if importStatus}
            <span>{importStatus}</span>
          {/if}
        </div>
        <textarea
          class="dmd-drop__area"
          rows={2}
          placeholder="Drop a 5etools JSON file here or paste pack JSON..."
          bind:value={importJson}
        ></textarea>
        <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={() => handleImportPayload(importJson)}>
          Import Pack
        </button>
      </div>
    </div>
  </div>
</div>

<style>
  .dmd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(5, 6, 12, 0.62);
    display: flex;
    justify-content: flex-end;
    padding: 12px;
  }

  .dmd-backdrop-btn {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: default;
  }

  .dmd-drawer {
    position: relative;
    z-index: 1;
    width: min(520px, 100%);
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
  }

  .dmd-drawer__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 14px;
    background: var(--slab-2);
    border-bottom: 2px solid var(--slab-3);
  }

  .dmd-drawer__title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .dmd-drawer__title strong {
    font: 900 14px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dmd-drawer__close {
    width: 30px;
    height: 30px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 800 18px/1 var(--font-m);
  }

  .dmd-drawer__body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .dmd-drawer__note {
    font: 600 12px/1.35 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-comp__bar {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dmd-comp__search {
    height: 30px;
    background: var(--slab-2);
    color: var(--cream);
  }

  .dmd-comp__tiers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .dmd-comp__results {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1 1 auto;
    min-height: 160px;
    overflow-y: auto;
  }

  .dmd-comp__card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
  }

  .dmd-comp__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .dmd-comp__meta strong {
    font: 900 13px/1.15 var(--font-d);
    text-transform: uppercase;
  }

  .dmd-comp__meta p {
    width: 100%;
    font: 500 11.5px/1.25 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-comp__pill {
    padding: 2px 5px;
    background: var(--slab-3);
    border: 1px solid var(--ink-hard);
    font: 700 11px/1 var(--font-m);
  }

  .dmd-comp__reprints {
    font: 600 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .dmd-drop {
    padding: 10px;
    background: var(--slab-2);
    border: 2px dashed var(--frame-metal);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .dmd-drop__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font: 800 11.5px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .dmd-drop__area {
    width: 100%;
    padding: 6px;
    background: var(--slab);
    color: var(--cream);
    border: 1px solid var(--slab-3);
    font: 600 11px/1.3 var(--font-m);
  }
</style>
