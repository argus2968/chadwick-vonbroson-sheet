<script lang="ts">
  import type { ArenaMatState } from '@chadwick/graphics';
  import ArenaMat from '../../components/ArenaMat.svelte';
  import FxLayer from '../../components/FxLayer.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { configureTooltipSource } from '../../lib/tooltip.svelte';
  import DmDirectorDocks from './DmDirectorDocks.svelte';
  import DmDirectorMast, { type DmDrawerId } from './DmDirectorMast.svelte';
  import DmInitiativeTrack from './DmInitiativeTrack.svelte';
  import DmTacticalStage from './DmTacticalStage.svelte';
  import { makeDmWarTableTermSource } from './dmTooltips';
  import DmCompendiumDrawer from './drawers/DmCompendiumDrawer.svelte';
  import DmHomebrewDrawer from './drawers/DmHomebrewDrawer.svelte';
  import DmWorldBibleDrawer from './drawers/DmWorldBibleDrawer.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  let selectedCombatantId = $state<string | null>(null);
  let inspectorOpen = $state(false);
  let activeDrawer = $state<DmDrawerId>(null);

  $effect(() => {
    configureTooltipSource(makeDmWarTableTermSource(() => client.campaignView ?? client.rawCampaign));
  });

  const mood = $derived(client.stageMoodFlags);
  const matState = $derived<ArenaMatState>({
    active: true,
    unseen: false,
    concentrating: mood.conc,
    danger: false,
    advantage: false,
    sceneMood: mood.sceneMood,
    lightingTemp: mood.lightingTemp,
  });

  function isEditableTarget(el: EventTarget | null): boolean {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function handleSelectCombatant(cid: string): void {
    if (selectedCombatantId === cid && inspectorOpen) {
      inspectorOpen = false;
    } else {
      selectedCombatantId = cid;
      inspectorOpen = true;
    }
  }

  function toggleDrawer(id: Exclude<DmDrawerId, null>): void {
    activeDrawer = activeDrawer === id ? null : id;
  }

  function onDmKey(e: KeyboardEvent): void {
    if (isEditableTarget(e.target)) return;
    if (e.key === 'Escape') {
      if (activeDrawer) {
        activeDrawer = null;
        return;
      }
      if (inspectorOpen) {
        inspectorOpen = false;
        return;
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'n') {
      e.preventDefault();
      void client.dispatch({ type: 'encounter:advance_turn' });
    } else if (k === 'z') {
      e.preventDefault();
      void client.dispatch({ type: 'campaign:undo', steps: 1 });
    }
  }
</script>

<svelte:window onkeydown={onDmKey} />

<main class="sheet dm-root" data-testid="dm-war-table">
  <!-- Layer 0: Full-bleed WebGL2 ArenaMat -->
  <ArenaMat state={matState} getPrefs={() => client.graphicsPrefs} />

  <!-- Layer 3 Top: Single Sculpted Director Mast -->
  <DmDirectorMast
    {client}
    {activeDrawer}
    ontoggledrawer={toggleDrawer}
  />

  <!-- Sculpted Initiative Track -->
  <DmInitiativeTrack
    {client}
    {selectedCombatantId}
    onselect={handleSelectCombatant}
  />

  <!-- Layer 1: Full-Bleed Living Tactical Stage & Standees -->
  <DmTacticalStage
    {client}
    {selectedCombatantId}
    {inspectorOpen}
    onselect={handleSelectCombatant}
    oncloseinspector={() => (inspectorOpen = false)}
  />

  <!-- Layer 2: Transparent 2D-over-3D VFX Canvas -->
  <FxLayer getPrefs={() => client.graphicsPrefs} />

  <!-- Layer 3/4: Compact Director Docks (Prompt Pusher, Dialogue/Whisper, Co-DM Queue) -->
  <DmDirectorDocks {client} />

  {#if client.ruleWarnings.length > 0}
    <div class="dm-warns">
      {#each client.ruleWarnings as w (w.id)}
        <div class="dm-warn" data-testid="rule-warning" role="alert">
          <span>{w.text}</span>
          <button type="button" aria-label="Dismiss warning" onclick={() => client.dismissWarning(w.id)}>×</button>
        </div>
      {/each}
    </div>
  {/if}

  <!-- Layer 5: M6-Ready Secondary Drawers -->
  {#if activeDrawer === 'compendium'}
    <DmCompendiumDrawer {client} onclose={() => (activeDrawer = null)} />
  {:else if activeDrawer === 'world-bible'}
    <DmWorldBibleDrawer {client} onclose={() => (activeDrawer = null)} />
  {:else if activeDrawer === 'homebrew'}
    <DmHomebrewDrawer {client} onclose={() => (activeDrawer = null)} />
  {/if}
</main>

<style>
  .dm-root {
    position: relative;
    width: 100%;
    height: 100dvh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .dm-warns {
    position: fixed;
    top: 112px;
    left: 14px;
    z-index: 45;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: min(360px, calc(100vw - 28px));
  }

  .dm-warn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--signal);
    box-shadow: var(--shadow-hard-sm);
    font: 700 11.5px/1.25 var(--font-m);
  }

  .dm-warn button {
    width: 22px;
    height: 22px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    flex: none;
  }

  @media (max-width: 960px) {
    .dm-root {
      height: auto;
      min-height: 100dvh;
      overflow-x: hidden;
      overflow-y: auto;
    }
  }
</style>
