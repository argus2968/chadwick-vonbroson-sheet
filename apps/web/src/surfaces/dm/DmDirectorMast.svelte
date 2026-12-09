<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import AudioPopover from '../../components/AudioPopover.svelte';
  import FootnoteTrigger from '../../components/FootnoteTrigger.svelte';
  import ThemeSwitcher from '../../components/ThemeSwitcher.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';
  import { computeDmEncounterStats } from './dmTooltips';

  export type DmDrawerId = 'compendium' | 'world-bible' | 'homebrew' | null;

  interface Props {
    client: TableClient;
    activeDrawer: DmDrawerId;
    ontoggledrawer: (id: Exclude<DmDrawerId, null>) => void;
  }

  let { client, activeDrawer, ontoggledrawer }: Props = $props();

  let mobileMenuOpen = $state(false);

  const view = $derived(client.campaignView);
  const scene = $derived(client.activeScene);
  const encounter = $derived(view?.encounter ?? null);
  const spatialMode = $derived(scene?.spatial.mode ?? 'zones');
  const stats = $derived(computeDmEncounterStats(view ?? client.rawCampaign));

  const activeCombatantName = $derived.by(() => {
    if (!encounter) return 'Exploration';
    const aid = encounter.activeCombatantId ?? encounter.order[encounter.turnIndex]?.combatantId;
    return (aid && encounter.combatants[aid]?.name) || 'Ready';
  });

  const canUndo = $derived((view?.undoCursor ?? 0) > 0);

  const xpRatio = $derived.by(() => {
    const cap = Math.max(100, stats.deadly * 1.15);
    return Math.max(0, Math.min(100, Math.round((stats.adjustedXp / cap) * 100)));
  });

  const difficultyTone = $derived.by(() => {
    if (stats.difficulty === 'deadly') return 'offence';
    if (stats.difficulty === 'hard') return 'tempo';
    if (stats.difficulty === 'medium') return 'arcane';
    return 'heal';
  });

  function toggleSpatialMode(): void {
    sfx('click');
    const nextMode = spatialMode === 'zones' ? 'theater' : 'zones';
    void client.dispatch({
      type: 'spatial:set_mode',
      ...(scene?.id ? { sceneId: scene.id } : {}),
      mode: nextMode,
    });
  }
</script>

<header class="dm-mast" data-testid="dm-director-mast">
  <div class="dm-mast__title">
    <div class="dm-mast__brand">
      <strong class="dm-mast__camp">{view?.name ?? 'DM War Table'}</strong>
      <span class="dm-mast__scene">
        {scene?.title ?? 'No Active Scene'} · R{encounter?.round ?? 1} · {activeCombatantName}
      </span>
    </div>

    <div class="dm-cr-wrap">
      <div
        class="dm-cr"
        data-testid="dm-cr-bar"
        data-territory={difficultyTone}
        role="status"
        aria-label={`Encounter difficulty ${stats.difficulty}, ${stats.adjustedXp} adjusted XP`}
        use:tipTrigger={{ key: 'dm-cr-difficulty', slow: true }}
      >
        <div class="dm-cr__head">
          <span class="dm-cr__diff">{stats.difficulty.toUpperCase()}</span>
          <span class="dm-cr__xp">{stats.adjustedXp.toLocaleString('en-US')} XP</span>
        </div>
        <div class="dm-cr__track" aria-hidden="true">
          <div class="dm-cr__fill" style:width={`${xpRatio}%`}></div>
        </div>
      </div>
      <FootnoteTrigger k="dm-cr-difficulty" label="Encounter CR & XP difficulty breakdown" />
    </div>
  </div>

  <div class="dm-mast__actions">
    <button
      type="button"
      class="btn dm-mast__primary"
      data-tone="tempo"
      data-testid="dm-next-turn-btn"
      aria-keyshortcuts="n"
      onclick={() => {
        sfx('turn-bell');
        void client.dispatch({ type: 'encounter:advance_turn' });
      }}
    >
      Next Turn <kbd class="key">N</kbd>
    </button>

    <button
      type="button"
      class="btn dm-mast__primary"
      data-tone="ink"
      data-testid="dm-undo-btn"
      aria-keyshortcuts="z"
      disabled={!canUndo}
      onclick={() => {
        sfx('click');
        void client.dispatch({ type: 'campaign:undo', steps: 1 });
      }}
    >
      Undo <kbd class="key">Z</kbd>
    </button>

    <button
      type="button"
      class="btn dm-mast__keep"
      data-testid="dm-spatial-mode-toggle"
      aria-pressed={spatialMode === 'zones'}
      onclick={toggleSpatialMode}
    >
      {spatialMode === 'zones' ? 'Zones' : 'Theater'}
    </button>

    <button
      type="button"
      class="btn dm-mast__keep"
      data-tone={activeDrawer === 'compendium' ? 'offence' : undefined}
      aria-expanded={activeDrawer === 'compendium'}
      onclick={() => {
        sfx('page-turn');
        mobileMenuOpen = false;
        ontoggledrawer('compendium');
      }}
    >
      Compendium
    </button>

    <ThemeSwitcher compact={true} class="dm-mast__theme" />

    <button
      type="button"
      class="btn dm-mast__mobile-btn"
      data-testid="dm-mobile-menu"
      aria-expanded={mobileMenuOpen}
      aria-label="More DM table actions"
      onclick={() => {
        sfx('click');
        mobileMenuOpen = !mobileMenuOpen;
      }}
    >
      ⋯
    </button>

    <div class="dm-mast__secondary" data-open={mobileMenuOpen}>
      <button
        type="button"
        class="btn"
        data-tone={activeDrawer === 'world-bible' ? 'arcane' : undefined}
        aria-expanded={activeDrawer === 'world-bible'}
        onclick={() => {
          sfx('page-turn');
          mobileMenuOpen = false;
          ontoggledrawer('world-bible');
        }}
      >
        World Bible
      </button>

      <button
        type="button"
        class="btn"
        data-tone={activeDrawer === 'homebrew' ? 'heal' : undefined}
        aria-expanded={activeDrawer === 'homebrew'}
        onclick={() => {
          sfx('page-turn');
          mobileMenuOpen = false;
          ontoggledrawer('homebrew');
        }}
      >
        Homebrew
      </button>

      <AudioPopover class="dm-mast__audio" />

      <button
        type="button"
        class="btn"
        aria-label="Return to Title Lobby"
        onclick={() => {
          sfx('click');
          mobileMenuOpen = false;
          client.openLobby();
        }}
      >
        Lobby
      </button>
    </div>
  </div>
</header>

<style>
  .dm-mast {
    position: relative;
    z-index: 30;
    height: 58px;
    width: 100%;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    background: color-mix(in srgb, var(--slab) 95%, transparent);
    color: var(--cream);
    border-bottom: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: 0 4px 0 var(--ink-hard);
    overflow: visible;
    flex: none;
  }

  .dm-mast__title {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .dm-mast__brand {
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-width: 220px;
  }

  .dm-mast__camp {
    font: 900 13.5px/1.1 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--frame-metal-hi, var(--cream));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dm-mast__scene {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dm-cr-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dm-cr {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 136px;
    padding: 4px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--t, var(--frame-metal));
    box-shadow: 2px 2px 0 var(--ink-hard);
    cursor: help;
  }

  .dm-cr__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font: 800 11px/1 var(--font-m);
  }

  .dm-cr__diff {
    color: var(--t-hot, var(--signal-hot));
    letter-spacing: 0.06em;
  }

  .dm-cr__xp {
    color: var(--cream-2);
    font-variant-numeric: tabular-nums;
  }

  .dm-cr__track {
    position: relative;
    height: 6px;
    background: var(--slab-3);
    border: 1px solid var(--ink-hard);
    background-image: repeating-linear-gradient(
      90deg,
      transparent 0 24%,
      rgba(255, 255, 255, 0.16) 24% calc(24% + 1px)
    );
  }

  .dm-cr__fill {
    height: 100%;
    background: var(--t, var(--signal));
  }

  .dm-mast__actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
  }

  .dm-mast__actions :global(.btn) {
    height: 30px;
    font-size: 11px;
    padding: 0 9px;
  }

  .dm-mast__mobile-btn {
    display: none;
  }

  .dm-mast__secondary {
    display: contents;
  }

  @media (max-width: 1180px) {
    .dm-mast__brand {
      max-width: 150px;
    }
    .dm-cr {
      min-width: 112px;
    }
  }

  @media (max-width: 960px) {
    .dm-mast {
      height: auto;
      min-height: 58px;
      padding: 8px 10px;
      flex-wrap: wrap;
      gap: 8px;
    }

    .dm-mast__title {
      width: 100%;
      justify-content: space-between;
    }

    .dm-mast__actions {
      width: 100%;
      flex-wrap: wrap;
      gap: 6px;
    }

    .dm-mast__primary,
    .dm-mast__keep {
      min-width: 44px;
      min-height: 44px !important;
      padding: 0 11px !important;
    }
  }

  @media (max-width: 640px) {
    .dm-mast {
      padding: 6px 8px;
      gap: 6px;
    }

    .dm-mast__brand {
      max-width: 145px;
    }

    .dm-cr {
      min-width: 102px;
      padding: 3px 6px;
    }

    .dm-mast__actions {
      flex-wrap: wrap;
      justify-content: flex-start;
      gap: 5px;
    }

    .dm-mast__actions :global(.btn) {
      height: 44px;
      min-height: 44px;
      padding: 0 8px;
      font-size: 11px;
    }

    .dm-mast__actions :global(.dm-mast__theme .theme-sw__trigger) {
      min-height: 44px;
      min-width: 44px;
      padding: 0 8px;
    }

    .dm-mast__primary .key {
      display: none;
    }

    .dm-mast__mobile-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 44px;
      height: 44px;
      flex: none;
      margin-left: auto;
      font-size: 16px;
      font-weight: 900;
    }

    .dm-mast__secondary {
      display: none;
    }

    .dm-mast__secondary[data-open='true'] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      position: fixed;
      top: 108px;
      right: 8px;
      left: 8px;
      z-index: 55;
      padding: 10px;
      background: var(--slab);
      border: 2.5px solid var(--frame-metal, var(--ink-hard));
      box-shadow: var(--shadow-hard);
    }

    .dm-mast__secondary[data-open='true'] :global(.btn) {
      min-height: 44px;
      min-width: 44px;
    }
  }
</style>
