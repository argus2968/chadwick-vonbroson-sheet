<script lang="ts">
  import type { CompendiumEntry, CompendiumKind } from '@chadwick/compendium';
  import { sfx } from '@chadwick/graphics';
  import RichText from './RichText.svelte';

  interface Props {
    open: boolean;
    onclose: () => void;
  }

  let { open, onclose }: Props = $props();

  type SourceBucket = 'all' | 'core' | 'expanded' | 'settings' | 'homebrew';

  let query = $state('');
  let selectedKind = $state<CompendiumKind | 'all'>('all');
  let sourceBucket = $state<SourceBucket>('all');
  let collapseReprints = $state(true);
  let results = $state<CompendiumEntry[]>([]);
  let selectedIndex = $state(0);
  let loading = $state(false);
  let searchSeq = 0;
  let inputEl = $state<HTMLInputElement | null>(null);
  let offlineEntriesCache: CompendiumEntry[] | null = null;

  const KIND_FILTERS: Array<{ id: CompendiumKind | 'all'; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'spell', label: 'Spells' },
    { id: 'item', label: 'Items' },
    { id: 'monster', label: 'Monsters' },
    { id: 'feat', label: 'Feats' },
    { id: 'class', label: 'Classes' },
    { id: 'condition', label: 'Conditions' },
    { id: 'rule', label: 'Rules' },
  ];

  const SOURCE_BUCKETS: Array<{ id: SourceBucket; label: string }> = [
    { id: 'all', label: 'All Books' },
    { id: 'core', label: 'Core' },
    { id: 'expanded', label: 'Expanded' },
    { id: 'settings', label: 'Settings' },
    { id: 'homebrew', label: 'Homebrew' },
  ];

  const selectedEntry = $derived(results[selectedIndex] ?? results[0] ?? null);

  function is2024OrExcludedSource(entry: CompendiumEntry): boolean {
    const src = (entry.source ?? '').trim().toUpperCase();
    const edition = (entry as unknown as { edition?: string }).edition;
    if (edition && /2024|one/i.test(edition)) return true;
    return /^(XPHB|XDMG|XMM)$/i.test(src) || /\b2024\b/i.test(src);
  }

  async function loadOfflinePack(): Promise<CompendiumEntry[]> {
    if (offlineEntriesCache) return offlineEntriesCache;
    try {
      const mod = await import('@chadwick/compendium/srd-data');
      const entries: CompendiumEntry[] = [];
      for (const list of Object.values(mod)) {
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item && typeof item === 'object' && 'kind' in item && 'name' in item) {
              const entry = item as CompendiumEntry;
              if (!is2024OrExcludedSource(entry)) {
                entries.push(entry);
              }
            }
          }
        }
      }
      offlineEntriesCache = entries;
      return entries;
    } catch {
      return [];
    }
  }

  function matchesBucket(entry: CompendiumEntry, bucket: SourceBucket): boolean {
    if (is2024OrExcludedSource(entry)) return false;
    const src = (entry.source ?? '').trim().toUpperCase();
    const tier = entry.sourceTier ?? 0;
    if (bucket === 'all') return true;
    if (bucket === 'homebrew') {
      return tier === 3 || /^(HB|HOMEBREW)$/i.test(src) || /homebrew/i.test(src);
    }
    if (bucket === 'settings') {
      return (
        tier === 2 ||
        /^(ERLW|VRGR|SCC|GGR|MOT|EGW|AI|BGG|AAG|TDCSR|FTD_SET|DSOTDQ|BAM|SJA)$/i.test(src)
      );
    }
    if (bucket === 'expanded') {
      return tier === 1 || /^(XGE|TCE|FTD|MPMM|VGM|MTF|SCAG)$/i.test(src);
    }
    // 'core': PHB, MM, DMG, SRD (and fallback tier 0 non-expanded/non-setting official)
    return (
      /^(PHB|MM|DMG|SRD|BR)$/i.test(src) ||
      (tier === 0 && !/^(XGE|TCE|FTD|MPMM|VGM|MTF|SCAG|ERLW|VRGR|SCC|GGR|MOT|EGW|AI|BGG|AAG)$/i.test(src))
    );
  }

  function filterOfflineEntries(pack: CompendiumEntry[]): CompendiumEntry[] {
    const q = query.trim().toLowerCase();
    const out: CompendiumEntry[] = [];
    const seen = new Set<string>();
    for (const entry of pack) {
      if (selectedKind !== 'all' && entry.kind !== selectedKind) continue;
      if (q && !entry.name.toLowerCase().includes(q) && !entry.summary.toLowerCase().includes(q)) continue;
      if (collapseReprints) {
        const key = `${entry.kind}:${entry.name.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
      }
      out.push(entry);
      if (out.length >= 36) break;
    }
    return out;
  }

  async function runSearch(): Promise<void> {
    const seq = ++searchSeq;
    loading = true;
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (selectedKind !== 'all') params.set('kind', selectedKind);
      if (!collapseReprints) params.set('collapseReprints', 'false');
      params.set('limit', '36');

      let hits: CompendiumEntry[] | null = null;
      if (typeof fetch !== 'undefined') {
        try {
          const res = await fetch(`/api/compendium/search?${params.toString()}`);
          if (res.ok) {
            const json = (await res.json()) as { items?: CompendiumEntry[]; hits?: CompendiumEntry[] };
            hits = json.items ?? json.hits ?? [];
          }
        } catch {
          hits = null;
        }
      }

      if (!hits) {
        const pack = await loadOfflinePack();
        hits = filterOfflineEntries(pack);
      }

      if (seq !== searchSeq) return;
      results = hits.filter((e) => matchesBucket(e, sourceBucket));
      selectedIndex = 0;
    } finally {
      if (seq === searchSeq) loading = false;
    }
  }

  $effect(() => {
    if (!open) return;
    void query;
    void selectedKind;
    void sourceBucket;
    void collapseReprints;
    const t = setTimeout(() => {
      void runSearch();
    }, 80);
    return () => clearTimeout(t);
  });

  $effect(() => {
    if (open && inputEl) {
      queueMicrotask(() => inputEl?.focus());
    }
  });

  function onDialogKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        selectedIndex = (selectedIndex + 1) % results.length;
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        selectedIndex = (selectedIndex - 1 + results.length) % results.length;
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onclose();
    }
  }

  function entryBodyText(entry: CompendiumEntry): string {
    const d = entry.data as Record<string, unknown>;
    if (typeof d.description === 'string' && d.description) return d.description;
    if (typeof d.text === 'string' && d.text) return d.text;
    if (Array.isArray(d.entries)) return d.entries.filter((x) => typeof x === 'string').join('\n\n');
    return entry.summary || entry.name;
  }
</script>

{#if open}
  <div
    class="spot-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onclose();
    }}
  >
    <div
      class="spot"
      data-testid="spotlight-search"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="5e Compendium Spotlight Search"
      onkeydown={onDialogKey}
    >
      <header class="spot__bar">
        <span class="spot__kbd" aria-hidden="true">⌘K</span>
        <input
          bind:this={inputEl}
          type="search"
          class="spot__input"
          data-testid="spotlight-search-input"
          bind:value={query}
          placeholder="Search spells, items, monsters, conditions, rules..."
          aria-label="Search compendium"
        />
        <button type="button" class="spot__close" aria-label="Close spotlight search" onclick={onclose}>×</button>
      </header>

      <div class="spot__filters">
        <div class="spot__pills" role="group" aria-label="Book source bucket">
          {#each SOURCE_BUCKETS as b (b.id)}
            <button
              type="button"
              class="spot__pill"
              aria-pressed={sourceBucket === b.id}
              onclick={() => {
                sfx('click');
                sourceBucket = b.id;
              }}
            >
              {b.label}
            </button>
          {/each}
        </div>

        <button
          type="button"
          class="spot__pill"
          aria-pressed={collapseReprints}
          onclick={() => {
            sfx('click');
            collapseReprints = !collapseReprints;
          }}
        >
          {collapseReprints ? 'Collapsed Reprints' : 'All Printings'}
        </button>
      </div>

      <div class="spot__kinds" role="group" aria-label="Entry type filter">
        {#each KIND_FILTERS as kf (kf.id)}
          <button
            type="button"
            class="spot__kind"
            aria-pressed={selectedKind === kf.id}
            onclick={() => {
              sfx('click');
              selectedKind = kf.id;
            }}
          >
            {kf.label}
          </button>
        {/each}
      </div>

      <div class="spot__split">
        <div class="spot__list" role="listbox" aria-label="Compendium matches">
          {#if loading && results.length === 0}
            <p class="spot__empty">Searching compendium…</p>
          {:else if results.length === 0}
            <p class="spot__empty">No matches in this filter bucket.</p>
          {:else}
            {#each results as item, i (item.id + '-' + item.source)}
              <button
                type="button"
                role="option"
                class="spot__row"
                aria-selected={selectedIndex === i}
                onclick={() => {
                  sfx('click');
                  selectedIndex = i;
                }}
              >
                <span class="spot__row-kind">{item.kind}</span>
                <div class="spot__row-main">
                  <strong>{item.name}</strong>
                  <small>{item.summary}</small>
                </div>
                <span class="spot__row-src">{item.source}</span>
              </button>
            {/each}
          {/if}
        </div>

        <aside class="spot__preview" aria-label="Compendium entry dossier">
          {#if selectedEntry}
            <header class="spot__prev-head">
              <span class="spot__prev-badge">{selectedEntry.kind} · {selectedEntry.source}</span>
              <h3>{selectedEntry.name}</h3>
              <p class="spot__prev-sum">{selectedEntry.summary}</p>
            </header>
            <div class="spot__prev-body">
              <RichText text={entryBodyText(selectedEntry)} />
            </div>
          {:else}
            <p class="spot__empty">Select a rule, spell, item, or creature to inspect.</p>
          {/if}
        </aside>
      </div>
    </div>
  </div>
{/if}

<style>
  .spot-backdrop {
    position: fixed;
    inset: 0;
    z-index: 64;
    background: var(--veil-1);
    display: grid;
    place-items: start center;
    padding: 72px 16px 20px;
  }

  .spot {
    width: min(880px, 100%);
    max-height: calc(100dvh - 96px);
    display: flex;
    flex-direction: column;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    overflow: hidden;
  }

  .spot__bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 2px solid var(--slab-3);
    background: var(--slab-2);
  }

  .spot__kbd {
    padding: 3px 7px;
    border: 1.5px solid var(--signal);
    background: var(--slab);
    color: var(--signal-hot, var(--signal));
    font: 800 11px/1 var(--font-m);
  }

  .spot__input {
    flex: 1 1 auto;
    min-width: 0;
    background: transparent;
    border: 0;
    color: var(--cream);
    font: 600 14px/1.3 var(--font-b);
  }

  .spot__input::placeholder {
    color: var(--cream-3);
  }

  .spot__close {
    width: 30px;
    height: 30px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 700 17px/1 var(--font-m);
  }

  .spot__filters,
  .spot__kinds {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--slab-3);
  }

  .spot__kinds {
    justify-content: flex-start;
  }

  .spot__pills {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .spot__pill,
  .spot__kind {
    padding: 4px 8px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 700 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .spot__pill[aria-pressed='true'],
  .spot__kind[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .spot__split {
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: 1.05fr 1fr;
  }

  .spot__list {
    overflow-y: auto;
    border-right: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
  }

  .spot__row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--slab-3);
    text-align: left;
  }

  .spot__row[aria-selected='true'] {
    background: color-mix(in srgb, var(--signal) 18%, var(--slab-2));
    border-left: 3px solid var(--signal);
  }

  .spot__row-kind {
    padding: 2px 5px;
    background: var(--slab-3);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    flex: none;
  }

  .spot__row-main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .spot__row-main strong {
    font: 800 12.5px/1.15 var(--font-d);
    color: var(--cream);
  }

  .spot__row-main small {
    font: 500 11px/1.2 var(--font-b);
    color: var(--cream-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .spot__row-src {
    font: 700 11px/1 var(--font-m);
    color: var(--cream-3);
    flex: none;
  }

  .spot__preview {
    padding: 12px 14px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .spot__prev-badge {
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--signal-hot, var(--signal));
  }

  .spot__prev-head h3 {
    margin-top: 4px;
    font: 900 18px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .spot__prev-sum {
    margin-top: 4px;
    font: 600 12px/1.35 var(--font-m);
    color: var(--cream-2);
  }

  .spot__prev-body {
    font: 500 12.5px/1.5 var(--font-b);
    color: var(--cream);
    white-space: pre-wrap;
  }

  .spot__empty {
    padding: 18px;
    font: 600 12px/1.4 var(--font-b);
    color: var(--cream-3);
  }

  @media (max-width: 720px) {
    .spot-backdrop {
      padding: 60px 8px 12px;
    }
    .spot__split {
      grid-template-columns: 1fr;
    }
    .spot__list {
      max-height: 220px;
      border-right: 0;
      border-bottom: 1.5px solid var(--slab-3);
    }
  }
</style>
