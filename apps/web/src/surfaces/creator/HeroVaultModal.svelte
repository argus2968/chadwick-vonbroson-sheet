<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import { renderClassCrestSvg } from '@chadwick/graphics';
  import type { HeroVaultRecord } from '@chadwick/storage';
  import chadwickPortrait from '../../assets/chadwick-portrait.webp';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import {
    detectImportFormatLabel,
    duplicateVaultHero,
    exportCharacterFile,
    importUniversalHero,
    loadHeroFromVault,
  } from './vaultOps';

  interface Props {
    client: TableClient;
    initialTab?: 'vault' | 'import';
    onclose: () => void;
    onrespec: (heroId: string) => void;
    onplay?: (heroId: string) => void;
  }

  let { client, initialTab = 'vault', onclose, onrespec, onplay }: Props = $props();

  let activeTab = $state<'vault' | 'import'>('vault');
  $effect(() => {
    activeTab = initialTab;
  });
  let searchQuery = $state('');
  let importText = $state('');
  let importError = $state<string | null>(null);
  let importSuccess = $state<string | null>(null);
  let busyId = $state<string | null>(null);
  let importing = $state(false);

  const filteredHeroes = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return client.heroVault;
    return client.heroVault.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.classLabel.toLowerCase().includes(q) ||
        h.character.identity.race.toLowerCase().includes(q),
    );
  });

  const detectedFormat = $derived(importText.trim() ? detectImportFormatLabel(importText) : 'Auto-detects 6 formats');

  function crestForClassLabel(classLabel: string): string {
    const primary = classLabel.replace(/^Lv\s*\d+\s*/i, '').split(/[\s/]+/)[0] ?? 'Fighter';
    return renderClassCrestSvg({ classId: primary.toLowerCase(), size: 42 });
  }

  async function handleFileUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    importText = await file.text();
    importError = null;
    importSuccess = null;
  }

  async function runImport() {
    importError = null;
    importSuccess = null;
    if (!importText.trim()) {
      importError = 'Paste D&D Beyond, Foundry VTT, Roll20, Schema v3 JSON, Portable HTML, or Markdown text.';
      return;
    }
    importing = true;
    try {
      const res = await importUniversalHero(client, importText);
      if (!res.ok) {
        importError = (res.errors ?? ['Unrecognized or malformed character format.']).join(' ');
        return;
      }
      importSuccess = `Imported "${res.summary?.name}" (${res.formatLabel}) into Hero Vault.`;
      importText = '';
      activeTab = 'vault';
      sfx('turn-bell');
    } finally {
      importing = false;
    }
  }

  async function exportOne(rec: HeroVaultRecord, fmt: 'json' | 'md' | 'html') {
    busyId = rec.id;
    try {
      const ch = await loadHeroFromVault(client, rec.id);
      if (ch) exportCharacterFile(ch, fmt);
    } finally {
      busyId = null;
    }
  }
</script>

<div
  class="vmodal-backdrop"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) onclose();
  }}
>
  <div class="vmodal" role="dialog" tabindex="-1" aria-modal="true" aria-label="Hero Vault and Universal Importer">
    <header class="vmodal__head">
      <div class="vmodal__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="vtab"
          aria-selected={activeTab === 'vault'}
          onclick={() => {
            sfx('click');
            activeTab = 'vault';
          }}
        >
          Hero Vault ({client.heroVault.length})
        </button>
        <button
          type="button"
          role="tab"
          class="vtab"
          aria-selected={activeTab === 'import'}
          onclick={() => {
            sfx('click');
            activeTab = 'import';
          }}
        >
          Import 5+ Formats
        </button>
      </div>
      <button type="button" class="vmodal__close" aria-label="Close Hero Vault" onclick={onclose}>×</button>
    </header>

    {#if activeTab === 'vault'}
      <div class="vmodal__body">
        <div class="vsearch-row">
          <input
            type="search"
            class="vinput"
            bind:value={searchQuery}
            placeholder="Filter heroes by name, class, or lineage…"
            aria-label="Filter heroes"
          />
          {#if importSuccess}
            <span class="vnotice vnotice--ok" role="status">{importSuccess}</span>
          {/if}
        </div>

        {#if filteredHeroes.length === 0}
          <p class="vempty">No heroes match your filter. Forge a new hero or import a sheet.</p>
        {:else}
          <ul class="vlist">
            {#each filteredHeroes as rec (rec.id)}
              <li class="vcard">
                <div class="vcard__art">
                  {#if rec.id === 'chadwick'}
                    <img class="vcard__img" src={chadwickPortrait} alt={rec.name} />
                  {:else}
                    {@html crestForClassLabel(rec.classLabel)}
                  {/if}
                </div>
                <div class="vcard__meta">
                  <strong>{rec.name}</strong>
                  <span>Lv {rec.level} {rec.classLabel}{rec.character.identity.race ? ` · ${rec.character.identity.race}` : ''}</span>
                </div>
                <div class="vcard__actions">
                  <button
                    type="button"
                    class="vbtn vbtn--primary"
                    onclick={() => {
                      sfx('click');
                      onrespec(rec.id);
                    }}
                  >
                    Edit / Respec
                  </button>
                  {#if onplay}
                    <button
                      type="button"
                      class="vbtn"
                      onclick={() => {
                        sfx('turn-bell');
                        onplay(rec.id);
                      }}
                    >
                      Play
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="vbtn"
                    onclick={() => {
                      sfx('click');
                      void duplicateVaultHero(client, rec);
                    }}
                  >
                    Clone
                  </button>
                  <button
                    type="button"
                    class="vbtn"
                    disabled={busyId === rec.id}
                    onclick={() => void exportOne(rec, 'json')}
                  >
                    .json
                  </button>
                  <button
                    type="button"
                    class="vbtn"
                    disabled={busyId === rec.id}
                    onclick={() => void exportOne(rec, 'md')}
                  >
                    .md
                  </button>
                  <button
                    type="button"
                    class="vbtn vbtn--danger"
                    onclick={() => {
                      sfx('click');
                      void client.deleteHeroFromVault(rec.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {:else}
      <div class="vmodal__body">
        <p class="vmeta">
          Supports <strong>D&amp;D Beyond JSON</strong>, <strong>Foundry VTT Actor JSON</strong>,
          <strong>Roll20 JSON</strong>, <strong>Schema v3 / Legacy JSON</strong>, <strong>Portable HTML</strong>,
          and <strong>Plaintext / Markdown sheets</strong>. Malformed payloads are strictly rejected.
        </p>

        <div class="vimport-bar">
          <label class="vfile-btn">
            <span>Upload File (.json, .html, .md, .txt)</span>
            <input type="file" accept=".json,.html,.md,.txt,application/json,text/plain,text/html" onchange={handleFileUpload} />
          </label>
          <span class="vformat-pill">{detectedFormat}</span>
        </div>

        <textarea
          class="vtextarea"
          rows="9"
          bind:value={importText}
          placeholder="Paste D&D Beyond, Foundry VTT, Roll20, Schema v3 JSON, or Markdown character sheet…"
          aria-label="Character import payload"
        ></textarea>

        {#if importError}
          <div class="vnotice vnotice--err" role="alert">{importError}</div>
        {/if}

        <div class="vmodal__foot">
          <button type="button" class="vbtn vbtn--primary" disabled={importing} onclick={runImport}>
            {importing ? 'Validating & Importing…' : 'Validate & Import to Vault'}
          </button>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .vmodal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    padding: 16px;
    background: var(--veil-1, rgba(6, 8, 16, 0.72));
  }

  .vmodal {
    width: min(760px, 100%);
    max-height: min(86dvh, 760px);
    display: flex;
    flex-direction: column;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal-hi, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
  }

  .vmodal__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 2px solid var(--ink-hard, #07080e);
    background: var(--slab-2);
  }

  .vmodal__tabs {
    display: flex;
    gap: 6px;
  }

  .vtab {
    min-height: 36px;
    padding: 6px 12px;
    border: 2px solid var(--ink-hard, #07080e);
    background: var(--slab);
    color: var(--cream-2);
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .vtab[aria-selected='true'] {
    background: var(--ochre);
    color: var(--on-ochre, #191715);
  }

  .vmodal__close {
    width: 36px;
    height: 36px;
    border: 2px solid var(--ink-hard, #07080e);
    background: var(--slab);
    color: var(--cream);
    font: 900 18px/1 var(--font-d);
    cursor: pointer;
  }

  .vmodal__body {
    padding: 14px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .vsearch-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .vinput {
    flex: 1 1 240px;
    min-height: 38px;
    padding: 6px 10px;
    border: 2px solid var(--ink-hard, #07080e);
    background: var(--paper);
    color: var(--ink);
    font: 600 13px/1.2 var(--font-b);
  }

  .vlist {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .vcard {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 9px 11px;
    background: var(--slab-2);
    border: 2px solid var(--ink-hard, #07080e);
    box-shadow: 3px 3px 0 var(--ink-hard, #07080e);
  }

  .vcard__art {
    width: 44px;
    height: 44px;
    flex: none;
    display: grid;
    place-items: center;
  }

  .vcard__img {
    width: 44px;
    height: 44px;
    object-fit: cover;
    object-position: center top;
    border: 1.5px solid var(--frame-metal-hi, var(--cream));
  }

  .vcard__meta {
    flex: 1 1 180px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .vcard__meta strong {
    font: 900 14px/1.15 var(--font-d);
    text-transform: uppercase;
  }

  .vcard__meta span {
    font: 600 12px/1.2 var(--font-b);
    color: var(--cream-2);
  }

  .vcard__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .vbtn {
    min-height: 34px;
    padding: 5px 10px;
    border: 1.5px solid var(--ink-hard, #07080e);
    background: var(--slab);
    color: var(--cream);
    font: 800 11.5px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .vbtn--primary {
    background: var(--vermilion);
    color: var(--cream);
  }

  .vbtn--danger {
    border-color: var(--verm-hot, var(--vermilion));
    color: var(--verm-hot, var(--cream));
  }

  .vmeta,
  .vempty {
    margin: 0;
    font: 600 12.5px/1.4 var(--font-b);
    color: var(--cream-2);
  }

  .vimport-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .vfile-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    padding: 6px 11px;
    border: 1.5px solid var(--ink-hard, #07080e);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11.5px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .vfile-btn input[type='file'] {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .vformat-pill {
    padding: 4px 8px;
    border: 1px solid var(--ochre-hot, var(--ochre));
    color: var(--ochre-hot, var(--ochre));
    font: 700 11px/1 var(--font-m);
  }

  .vtextarea {
    width: 100%;
    padding: 8px 10px;
    border: 2px solid var(--ink-hard, #07080e);
    background: var(--paper);
    color: var(--ink);
    font: 600 12px/1.35 var(--font-m);
  }

  .vnotice {
    padding: 8px 10px;
    font: 700 12px/1.3 var(--font-b);
    border: 1.5px solid var(--ink-hard, #07080e);
  }

  .vnotice--err {
    background: color-mix(in srgb, var(--vermilion) 28%, var(--slab));
    border-color: var(--verm-hot, var(--vermilion));
    color: var(--cream);
  }

  .vnotice--ok {
    background: color-mix(in srgb, var(--emerald) 30%, var(--slab));
    border-color: var(--emerald-hot, var(--emerald));
    color: var(--cream);
  }

  .vmodal__foot {
    display: flex;
    justify-content: flex-end;
  }
</style>
