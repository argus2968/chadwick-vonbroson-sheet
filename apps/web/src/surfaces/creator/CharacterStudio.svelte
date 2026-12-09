<script lang="ts">
  import {
    ICONIC_PRESETS,
    autoOptimizeDraft,
    buildRandomHeroDraft,
    clearSavedDraft,
    createInitialDraft,
    draftToForgeSpec,
    forgeCharacter,
    loadSavedDraft,
    presetToBuilderDraft,
    saveDraft,
    type BuilderDraft,
    type IconicPreset,
  } from '@chadwick/core';
  import { defaultPortraitForClass, renderClassCrestSvg, sfx } from '@chadwick/graphics';
  import ThemeSwitcher from '../../components/ThemeSwitcher.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import HeroVaultModal from './HeroVaultModal.svelte';
  import LiveDossier from './LiveDossier.svelte';
  import StudioSections from './StudioSections.svelte';
  import {
    ensurePortraitResolver,
    forgeAndLaunchHero,
    loadHeroDraftForRespec,
    loadHeroFromVault,
    saveHeroToVault,
  } from './vaultOps';
  import { createCampaign } from '@chadwick/core';
  import { IndexedDbCampaignRepository } from '@chadwick/storage/indexeddb';

  interface Props {
    client: TableClient;
    initialHeroId?: string | null;
  }

  let { client, initialHeroId = null }: Props = $props();

  ensurePortraitResolver();

  const STEPS = [
    { num: 1, label: 'Lineage' },
    { num: 2, label: 'Class' },
    { num: 3, label: 'Background' },
    { num: 4, label: 'Abilities' },
    { num: 5, label: 'Spells' },
    { num: 6, label: 'Gear' },
    { num: 7, label: 'Identity' },
    { num: 8, label: 'Review' },
  ] as const;

  let mode = $state<'guided' | 'expert'>('guided');
  let activeStep = $state(1);
  let draft = $state<BuilderDraft>(
    loadSavedDraft() ?? createInitialDraft((cls) => defaultPortraitForClass(cls)),
  );
  let vaultOpen = $state(false);
  let vaultTab = $state<'vault' | 'import'>('vault');
  let forging = $state(false);
  let statusBanner = $state<string | null>(null);

  $effect(() => {
    saveDraft(draft);
  });

  $effect(() => {
    if (initialHeroId) {
      void loadHeroDraftForRespec(client, initialHeroId).then((loaded) => {
        if (loaded) {
          draft = loaded;
          mode = 'expert';
        }
      });
    }
  });

  const forged = $derived(forgeCharacter(draftToForgeSpec(draft)));

  function applyQuickAutoBuild(): void {
    sfx('flap');
    draft = autoOptimizeDraft(draft, (cls) => defaultPortraitForClass(cls));
    statusBanner = 'Auto-optimized abilities, skills, gear & spells in the workbench — inspect or customize before Forging!';
  }

  function applyRandomize(): void {
    sfx('flap');
    draft = buildRandomHeroDraft(undefined, (cls) => defaultPortraitForClass(cls));
    statusBanner = `Rolled random hero: ${draft.name} (${draft.classes[0]?.className} Lv ${draft.classes[0]?.level}).`;
  }

  function loadPreset(preset: IconicPreset): void {
    sfx('page-turn');
    draft = presetToBuilderDraft(preset, (cls) => defaultPortraitForClass(cls));
    statusBanner = `Loaded starter build "${preset.spec.name}" into workbench.`;
  }

  async function handleRespecOrReset(): Promise<void> {
    sfx('click');
    if (draft.editingHeroId) {
      const reloaded = await loadHeroDraftForRespec(client, draft.editingHeroId);
      if (reloaded) {
        draft = reloaded;
        statusBanner = `Reloaded saved build for ${reloaded.name}.`;
        return;
      }
    }
    if (client.activeHero) {
      const heroId = client.activeHeroKey ?? 'active-hero';
      const { characterToBuilderDraft } = await import('@chadwick/core');
      draft = characterToBuilderDraft(client.activeHero, heroId, (cls) => defaultPortraitForClass(cls));
      mode = 'expert';
      statusBanner = `Loaded "${client.activeHero.identity.name}" into Respec workbench.`;
      return;
    }
    clearSavedDraft();
    draft = createInitialDraft((cls) => defaultPortraitForClass(cls));
    activeStep = 1;
    statusBanner = 'Reset Character Studio to a fresh Lv 1 adventurer.';
  }

  async function handleForgeAndLaunch(): Promise<void> {
    if (forging) return;
    forging = true;
    try {
      await forgeAndLaunchHero(client, draft);
      clearSavedDraft();
    } finally {
      forging = false;
    }
  }

  async function handleSaveOnly(): Promise<void> {
    const saved = await saveHeroToVault(client, forged, draft.editingHeroId);
    draft = { ...draft, editingHeroId: saved.id };
    statusBanner = `Saved "${forged.identity.name}" to Hero Vault.`;
    sfx('turn-bell');
  }

  async function handleRespecFromVault(heroId: string): Promise<void> {
    const loaded = await loadHeroDraftForRespec(client, heroId);
    if (loaded) {
      draft = loaded;
      mode = 'expert';
      vaultOpen = false;
      statusBanner = `Editing "${loaded.name}" from Hero Vault.`;
    }
  }

  async function handlePlayFromVault(heroId: string): Promise<void> {
    const hero = await loadHeroFromVault(client, heroId);
    if (!hero) return;
    const camp = createCampaign({
      id: `camp-${Date.now().toString(36)}`,
      name: `${hero.identity.name}'s Chronicle`,
      party: { [heroId]: hero },
    });
    const repo = typeof indexedDB !== 'undefined' ? new IndexedDbCampaignRepository() : null;
    if (repo) await repo.saveCampaign(camp);
    await client.loadSoloCampaignById(camp.id);
    client.activeHeroId = heroId;
    client.surface = 'arena';
  }
</script>

<main class="studio" data-testid="character-studio">
  <header class="studio__mast">
    <div class="studio__mast-left">
      <button
        type="button"
        class="sbtn"
        data-testid="studio-back-lobby"
        onclick={() => {
          sfx('click');
          client.openLobby();
        }}
      >
        ← Lobby
      </button>
      <div class="studio__title">
        <strong>Character Studio</strong>
        <span>2014 5e Dual-Mode Forge</span>
      </div>
    </div>

    <div class="studio__modes" role="tablist" aria-label="Studio creation mode">
      <button
        type="button"
        role="tab"
        class="stab"
        data-testid="studio-mode-guided"
        aria-selected={mode === 'guided'}
        onclick={() => {
          sfx('click');
          mode = 'guided';
        }}
      >
        Guided 8-Step
      </button>
      <button
        type="button"
        role="tab"
        class="stab"
        data-testid="studio-mode-expert"
        aria-selected={mode === 'expert'}
        onclick={() => {
          sfx('click');
          mode = 'expert';
        }}
      >
        Quick / Expert
      </button>
    </div>

    <div class="studio__mast-right">
      <button
        type="button"
        class="sbtn sbtn--gold"
        data-testid="studio-quick-autobuild"
        onclick={applyQuickAutoBuild}
      >
        Auto-Build (15s)
      </button>
      <button type="button" class="sbtn" onclick={applyRandomize}>Random</button>
      <button
        type="button"
        class="sbtn"
        data-testid="studio-import-btn"
        onclick={() => {
          sfx('click');
          vaultTab = 'import';
          vaultOpen = true;
        }}
      >
        Import
      </button>
      <button
        type="button"
        class="sbtn"
        data-testid="studio-respec-btn"
        onclick={handleRespecOrReset}
      >
        Respec
      </button>
      <button
        type="button"
        class="sbtn"
        onclick={() => {
          sfx('click');
          vaultTab = 'vault';
          vaultOpen = true;
        }}
      >
        Vault ({client.heroVault.length})
      </button>
      <button type="button" class="sbtn" onclick={handleSaveOnly}>Save Draft</button>
      <ThemeSwitcher />
    </div>
  </header>

  <section class="studio__presets" aria-label="Curated Starter Builds">
    <div class="presets-head">
      <strong>6 Starter Builds</strong>
      <span>Load directly into the workbench for instant play or customization</span>
    </div>
    <div class="presets-grid">
      {#each ICONIC_PRESETS as preset (preset.id)}
        {@const cls = preset.spec.classes[0]?.className ?? 'Fighter'}
        {@const lvl = preset.spec.classes.reduce((s, c) => s + c.level, 0)}
        <button type="button" class="preset-card" onclick={() => loadPreset(preset)}>
          <span class="preset-card__crest" aria-hidden="true">
            {@html renderClassCrestSvg({ classId: cls.toLowerCase(), size: 38 })}
          </span>
          <span class="preset-card__txt">
            <b>{preset.spec.name}</b>
            <small>Lv {lvl} {cls} · {preset.books}</small>
          </span>
        </button>
      {/each}
    </div>
  </section>

  {#if statusBanner}
    <div class="studio__notice" role="status">
      <span>{statusBanner}</span>
      <button type="button" class="studio__notice-x" aria-label="Dismiss notice" onclick={() => (statusBanner = null)}>×</button>
    </div>
  {/if}

  {#if mode === 'guided'}
    <nav class="stepper" data-testid="studio-stepper" aria-label="8-Step Guided Builder">
      {#each STEPS as st (st.num)}
        <button
          type="button"
          class="step-chip"
          data-active={activeStep === st.num ? 'true' : 'false'}
          aria-current={activeStep === st.num ? 'step' : undefined}
          onclick={() => {
            sfx('click');
            activeStep = st.num;
          }}
        >
          <b>{st.num}</b>
          <span>{st.label}</span>
        </button>
      {/each}
    </nav>
  {/if}

  <div class="studio__grid">
    <div class="studio__workbench">
      <StudioSections
        {draft}
        {mode}
        {activeStep}
        onchange={(next) => (draft = next)}
        onstepchange={(step) => (activeStep = step)}
      />
    </div>

    <div class="studio__sidebar">
      <LiveDossier
        {draft}
        {forged}
        {forging}
        onforge={handleForgeAndLaunch}
        onjumpstep={(step) => {
          mode = 'guided';
          activeStep = Math.max(1, Math.min(8, step));
        }}
      />
    </div>
  </div>

  {#if vaultOpen}
    <HeroVaultModal
      {client}
      initialTab={vaultTab}
      onclose={() => (vaultOpen = false)}
      onrespec={handleRespecFromVault}
      onplay={handlePlayFromVault}
    />
  {/if}
</main>

<style>
  .studio {
    min-height: 100dvh;
    width: 100%;
    max-width: 100%;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 18px 28px;
    background:
      radial-gradient(circle at 12% 10%, color-mix(in srgb, var(--ochre) 14%, transparent), transparent 44%),
      radial-gradient(circle at 88% 18%, color-mix(in srgb, var(--cobalt) 14%, transparent), transparent 46%),
      var(--paper);
    color: var(--ink);
  }

  .studio__mast {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    padding: 10px 14px;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--ink-hard, #07080e);
    box-shadow: var(--shadow-hard-md);
  }

  .studio__mast-left,
  .studio__mast-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
  }

  .studio__title {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .studio__title strong {
    font: 900 15px/1.05 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .studio__title span {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .studio__modes {
    display: inline-flex;
    gap: 4px;
    padding: 3px;
    background: var(--slab-2);
    border: 1.5px solid var(--ink-hard, #07080e);
  }

  .stab {
    min-height: 36px;
    padding: 6px 12px;
    border: 1.5px solid transparent;
    background: transparent;
    color: var(--cream-2);
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .stab[aria-selected='true'] {
    background: var(--vermilion);
    color: var(--cream);
    border-color: var(--ink-hard, #07080e);
  }

  .sbtn {
    min-height: 36px;
    padding: 6px 10px;
    border: 2px solid var(--ink-hard, #07080e);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11.5px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .sbtn--gold {
    background: var(--ochre);
    color: var(--on-ochre, #191715);
  }

  .studio__presets {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: var(--paper-2);
    border: 2px solid var(--ink-hard, var(--ink));
  }

  .presets-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
  }

  .presets-head strong {
    font: 900 13px/1 var(--font-d);
    text-transform: uppercase;
  }

  .presets-head span {
    font: 600 12px/1.2 var(--font-b);
    color: var(--ink-2);
  }

  .presets-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
    gap: 8px;
  }

  .preset-card {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 6px 9px;
    text-align: left;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--paper);
    color: var(--ink);
    box-shadow: 2px 2px 0 var(--ink-hard, #07080e);
    cursor: pointer;
  }

  .preset-card__crest {
    flex: none;
    display: grid;
    place-items: center;
  }

  .preset-card__txt {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .preset-card__txt b {
    font: 900 12.5px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .preset-card__txt small {
    font: 700 11px/1.15 var(--font-m);
    color: var(--ink-2);
  }

  .studio__notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--emerald-hot, var(--emerald));
    font: 700 12px/1.25 var(--font-b);
  }

  .studio__notice-x {
    width: 28px;
    height: 28px;
    border: 1px solid var(--cream-2);
    background: transparent;
    color: var(--cream);
    font: 900 15px/1 var(--font-d);
    cursor: pointer;
  }

  .stepper {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .step-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 5px 10px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--paper-2);
    color: var(--ink);
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .step-chip b {
    display: inline-grid;
    place-items: center;
    width: 20px;
    height: 20px;
    background: var(--slab);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
  }

  .step-chip[data-active='true'] {
    background: var(--slab);
    color: var(--cream);
    box-shadow: 3px 3px 0 var(--ink-hard, #07080e);
  }

  .step-chip[data-active='true'] b {
    background: var(--vermilion);
  }

  .studio__grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    gap: 16px;
    align-items: start;
  }

  .studio__workbench,
  .studio__sidebar {
    min-width: 0;
  }

  @media (max-width: 960px) {
    .studio {
      padding: 10px 10px 84px;
    }

    .studio__grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .sbtn,
    .stab,
    .step-chip {
      min-height: 44px;
    }
  }
</style>
