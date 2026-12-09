<script lang="ts">
  import {
    derive,
    makeCampaignTermSource,
    makeDefaultCharacter,
    resolveTerm,
  } from '@chadwick/core';
  import TooltipHost from './components/TooltipHost.svelte';
  import { tableClient } from './lib/tableClient.svelte';
  import { configureTooltipSource } from './lib/tooltip.svelte';
  import PlayerArena from './surfaces/arena/PlayerArena.svelte';
  import DmWarTable from './surfaces/dm/DmWarTable.svelte';
  import LobbyScreen from './surfaces/lobby/LobbyScreen.svelte';

  const fallbackHero = makeDefaultCharacter();
  const fallbackDerived = derive(fallbackHero);
  const campaignTerms = makeCampaignTermSource(
    () => tableClient.campaignView ?? tableClient.rawCampaign,
    { activeHeroId: () => tableClient.activeHeroKey },
  );

  configureTooltipSource((key) => {
    const hit = campaignTerms(key);
    if (hit) return hit;
    const fb = resolveTerm(key, fallbackHero, fallbackDerived);
    if (fb) {
      return {
        title: fb.title,
        tag: fb.tag,
        body: fb.plain,
        ...(fb.raw ? { note: fb.raw } : {}),
      };
    }
    return undefined;
  });

  $effect(() => {
    void tableClient.init();
  });

  let joinName = $state('Traveler');
  let joinHero = $state('');
  let joinImport = $state('');
</script>

{#if tableClient.surface === 'arena'}
  <PlayerArena client={tableClient} />
{:else if tableClient.surface === 'dm'}
  <DmWarTable client={tableClient} />
{:else if tableClient.surface === 'studio'}
  <main class="placeholder-surface" data-testid="character-studio">
    <header class="placeholder-mast">
      <strong>Character Studio</strong>
      <button type="button" class="btn" onclick={() => tableClient.openLobby()}>Back to Lobby</button>
    </header>
    <div class="placeholder-body">
      <p>Dual-Mode 5e Character Studio ready for M6 expansion.</p>
      <button
        type="button"
        class="btn"
        data-tone="offence"
        data-testid="studio-forge-cta"
        onclick={() => tableClient.launchTavernAmbush()}
      >
        Forge &amp; Enter Arena
      </button>
    </div>
    <footer class="placeholder-statbar" data-testid="studio-mobile-statbar">
      <span>AC 18 · HP 44 · INIT +4</span>
    </footer>
  </main>
{:else if tableClient.surface === 'join'}
  <main class="placeholder-surface" data-testid="join-room-screen">
    <header class="placeholder-mast">
      <strong>Join Room {tableClient.roomCode ?? ''}</strong>
      <button type="button" class="btn" onclick={() => tableClient.openLobby()}>Back to Lobby</button>
    </header>
    <section class="join-card">
      {#if tableClient.joinRoomInfo}
        <h2>{tableClient.joinRoomInfo.campaignName ?? `Room ${tableClient.roomCode}`}</h2>
        <label class="join-field">
          <span>Your Name</span>
          <input class="field" bind:value={joinName} />
        </label>
        {#if tableClient.joinRoomInfo.party?.length}
          <label class="join-field">
            <span>Select Hero</span>
            <select class="field" bind:value={joinHero}>
              {#each tableClient.joinRoomInfo.party as p (p.id)}
                <option value={p.id}>{p.name} ({p.classLabel})</option>
              {/each}
            </select>
          </label>
        {/if}
        <label class="join-field">
          <span>Or Import Hero JSON</span>
          <textarea class="join-textarea" rows="3" bind:value={joinImport}></textarea>
        </label>
        <button
          type="button"
          class="btn"
          data-tone="offence"
          onclick={() =>
            tableClient.joinRoom({
              roomCode: tableClient.roomCode ?? '',
              playerName: joinName,
              heroId: joinHero || tableClient.joinRoomInfo?.party?.[0]?.id,
              importRawText: joinImport.trim() || undefined,
            })
          }
        >
          Join Table
        </button>
      {:else}
        <h2>Room Not Found</h2>
        <p>Room "{tableClient.roomCode}" could not be located on this host.</p>
        <button type="button" class="btn" onclick={() => tableClient.openLobby()}>Return to Title Lobby</button>
      {/if}
    </section>
  </main>
{:else}
  <LobbyScreen client={tableClient} />
{/if}

<TooltipHost />

<style>
  .placeholder-surface {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    background: var(--paper);
    color: var(--ink);
  }

  .placeholder-mast {
    height: 56px;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--slab);
    color: var(--cream);
    border-bottom: 2px solid var(--frame-metal, var(--ink-hard));
  }

  .placeholder-body {
    flex: 1 1 auto;
    display: grid;
    place-content: center;
    gap: 12px;
    padding: 24px;
    text-align: center;
  }

  .placeholder-statbar {
    padding: 10px 16px;
    background: var(--slab);
    color: var(--cream);
    border-top: 2px solid var(--frame-metal, var(--ink-hard));
    font: 800 12px/1.2 var(--font-m);
    text-align: center;
  }

  .join-card {
    margin: auto;
    width: min(460px, calc(100vw - 32px));
    padding: 20px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .join-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 700 11.5px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .join-textarea {
    width: 100%;
    padding: 6px 8px;
    background: var(--paper);
    color: var(--ink);
    border: 1.5px solid var(--ink-hard);
    font: 600 12px/1.3 var(--font-m);
  }
</style>
