<script lang="ts">
  import { renderEnemyStandeeSvg, sfx } from '@chadwick/graphics';
  import chadwickPortrait from '../../assets/chadwick-portrait.webp';
  import ArenaMat from '../../components/ArenaMat.svelte';
  import AudioPopover from '../../components/AudioPopover.svelte';
  import FootnoteTrigger from '../../components/FootnoteTrigger.svelte';
  import SculptedFrame from '../../components/SculptedFrame.svelte';
  import Term from '../../components/Term.svelte';
  import ThemeSwitcher from '../../components/ThemeSwitcher.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  let hostModalOpen = $state(false);
  let aiModalOpen = $state(false);
  let createModalOpen = $state(false);
  let joinModalOpen = $state(false);
  let vaultModalOpen = $state(false);

  let newCampaignName = $state('Saltmarsh Midnight Delve');
  let importBundleText = $state('');
  let joinCodeInput = $state('');
  let joinPlayerName = $state('Traveler');
  let joinHeroId = $state('');
  let joinImportText = $state('');
  let vaultImportText = $state('');
  let copiedKey = $state<string | null>(null);
  let busyAction = $state(false);

  const vaneArt = $derived(
    renderEnemyStandeeSvg({
      id: 'foe-captain-vane',
      name: 'Captain Marlowe Vane',
      creatureType: 'humanoid',
      role: 'Corsair Boss',
    }),
  );

  const matState = $derived({
    active: true,
    unseen: false,
    concentrating: false,
    danger: false,
    advantage: false,
    sceneMood: 'tense' as const,
    lightingTemp: 'warm' as const,
  });

  async function openHostModal(): Promise<void> {
    sfx('click');
    hostModalOpen = true;
    await client.ensureHostRoom();
  }

  async function openAiWizard(): Promise<void> {
    sfx('click');
    aiModalOpen = true;
    await client.loadMcpConfig();
  }

  async function handleLaunchChadwickSolo(): Promise<void> {
    if (busyAction) return;
    busyAction = true;
    sfx('card-play');
    try {
      await client.launchChadwickSolo();
    } finally {
      busyAction = false;
    }
  }

  async function handleLaunchTavernAmbush(surface: 'arena' | 'dm'): Promise<void> {
    if (busyAction) return;
    busyAction = true;
    sfx('card-play');
    try {
      await client.launchTavernAmbush({ targetSurface: surface });
    } finally {
      busyAction = false;
    }
  }

  async function handleCreateCampaign(): Promise<void> {
    sfx('click');
    if (importBundleText.trim()) {
      const ok = await client.importCampaignBundle(importBundleText);
      if (ok) createModalOpen = false;
      return;
    }
    await client.createNewCampaign(newCampaignName);
    createModalOpen = false;
  }

  async function handleLookupJoinRoom(): Promise<void> {
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    const info = await client.fetchRoomPublicInfo(code);
    if (info?.party?.length && !joinHeroId) {
      joinHeroId = info.party[0]!.id;
    }
  }

  async function handleJoinRoomSubmit(): Promise<void> {
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    sfx('click');
    const ok = await client.joinRoom({
      roomCode: code,
      playerName: joinPlayerName,
      heroId: joinHeroId || undefined,
      importRawText: joinImportText.trim() || undefined,
    });
    if (ok) joinModalOpen = false;
  }

  function copyText(key: string, value: unknown): void {
    const str = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(str);
    }
    copiedKey = key;
    sfx('click');
    setTimeout(() => {
      if (copiedKey === key) copiedKey = null;
    }, 1400);
  }

  function onGlobalKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      hostModalOpen = false;
      aiModalOpen = false;
      createModalOpen = false;
      joinModalOpen = false;
      vaultModalOpen = false;
    }
  }

  const fallbackQrSvg = $derived.by(() => {
    const url = client.hostSession?.inviteUrl || 'http://127.0.0.1:4173';
    return `<svg viewBox="0 0 120 120" width="120" height="120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Room QR preview for ${url}">
      <rect width="120" height="120" fill="#f7efdc" stroke="#141210" stroke-width="4"/>
      <rect x="10" y="10" width="28" height="28" fill="none" stroke="#141210" stroke-width="5"/>
      <rect x="18" y="18" width="12" height="12" fill="#141210"/>
      <rect x="82" y="10" width="28" height="28" fill="none" stroke="#141210" stroke-width="5"/>
      <rect x="90" y="18" width="12" height="12" fill="#141210"/>
      <rect x="10" y="82" width="28" height="28" fill="none" stroke="#141210" stroke-width="5"/>
      <rect x="18" y="90" width="12" height="12" fill="#141210"/>
      <path d="M48 16h12v12H48zm16 12h10v16H64zM46 46h28v28H46zm36 16h24v12H82zM50 86h20v18H50zm30 8h24v14H80z" fill="#141210"/>
    </svg>`;
  });
</script>

<svelte:window onkeydown={onGlobalKey} />

<main class="lobby" data-testid="lobby-screen">
  <ArenaMat state={matState} getPrefs={() => client.graphicsPrefs} />

  <header class="lobby__mast">
    <div class="lobby__brand">
      <span class="lobby__kicker">2014 5e · Living-Stage Tabletop</span>
      <h1 class="lobby__logo">CHADWICK VONBROSON</h1>
    </div>

    <div class="lobby__utils">
      <button
        type="button"
        class="lobby__util-btn"
        data-testid="host-tunnel-open-btn"
        onclick={openHostModal}
      >
        Host &amp; Tunnel QR
      </button>
      <button
        type="button"
        class="lobby__util-btn"
        data-testid="connect-ai-open-btn"
        onclick={openAiWizard}
      >
        Connect AI (MCP)
      </button>
      <ThemeSwitcher class="lobby__theme" />
      <AudioPopover class="lobby__audio" />
    </div>
  </header>

  <section class="lobby__stage" aria-label="Campaign Title Showcase">
    <div class="lobby__hero-card">
      <SculptedFrame size={48} showCrest={true} />
      <div class="lobby__portrait-wrap">
        <img
          src={chadwickPortrait}
          alt="Chadwick VonBroson — Shadar-kai Swashbuckler Sorcerer Fighter"
          class="lobby__portrait"
        />
        <div class="lobby__portrait-ribbon" data-angled="true">
          <span>2014 RAW · ZERO LEAKS</span>
        </div>
      </div>

      <div class="lobby__hero-copy">
        <span class="lobby__eyebrow">
          Flagship Living-Stage Campaign
          <FootnoteTrigger k="ac-shield" label="Rules cards preview" />
        </span>
        <h2 class="lobby__headline">THE GILDED ANCHOR AMBUSH</h2>
        <p class="lobby__lead">
          Storm-lashed Saltmarsh timber, <Term k="cloak-displacement">Cloak of Displacement</Term> shaders,
          <Term k="shield-spell">Cooperative Reactions</Term>, and a real 17-tool AI-GM co-pilot.
        </p>

        <div class="lobby__primary-actions">
          <button
            type="button"
            class="lobby__cta"
            data-testid="launch-tavern-ambush"
            disabled={busyAction}
            onclick={() => handleLaunchTavernAmbush('arena')}
          >
            <span class="lobby__cta-sub">1-CLICK LIVE DEMO</span>
            <strong>{busyAction ? 'Staging Tavern…' : 'Launch Tavern Ambush'}</strong>
          </button>

          <button
            type="button"
            class="lobby__btn lobby__btn--chadwick"
            data-testid="launch-chadwick-solo"
            disabled={busyAction}
            onclick={handleLaunchChadwickSolo}
          >
            <img src={chadwickPortrait} alt="" class="lobby__chadwick-thumb" />
            <span class="lobby__chadwick-txt">
              <small>SOLO LV 7</small>
              <strong>Play Chadwick</strong>
            </span>
          </button>

          <button
            type="button"
            class="lobby__btn lobby__btn--dm"
            data-testid="lobby-dm-table"
            onclick={() => handleLaunchTavernAmbush('dm')}
          >
            DM War Table
          </button>

          <button
            type="button"
            class="lobby__btn"
            data-testid="lobby-continue"
            onclick={() => client.continueLastCampaign()}
          >
            Continue {client.savedCampaigns.length > 0 ? `(${client.savedCampaigns.length})` : ''}
          </button>
        </div>

        <nav class="lobby__secondary-actions" aria-label="Campaign & Hero Management">
          <button
            type="button"
            class="lobby__sec-btn"
            data-testid="lobby-create-campaign"
            onclick={() => {
              sfx('click');
              createModalOpen = true;
            }}
          >
            Create Campaign
          </button>
          <button
            type="button"
            class="lobby__sec-btn"
            data-testid="lobby-join-room"
            onclick={() => {
              sfx('click');
              joinModalOpen = true;
            }}
          >
            Join Room
          </button>
          <button
            type="button"
            class="lobby__sec-btn"
            data-testid="lobby-hero-vault"
            onclick={() => {
              sfx('click');
              vaultModalOpen = true;
            }}
          >
            Hero Vault ({client.heroVault.length})
          </button>
          <button
            type="button"
            class="lobby__sec-btn"
            data-testid="lobby-creator"
            onclick={() => {
              sfx('click');
              client.openStudio();
            }}
          >
            Character Studio
          </button>
        </nav>
      </div>
    </div>

    <aside class="lobby__diorama" aria-label="Tavern Ambush Encounter Preview">
      <div class="lobby__diorama-head">
        <span>SALT MARSH · ROUND 1</span>
        <b>3 HEROES VS CAPTAIN VANE</b>
      </div>
      <div class="lobby__diorama-standee">
        {@html vaneArt}
      </div>
      <ul class="lobby__diorama-roster">
        <li><b>Garrick</b><span>Lv 5 Battle Master</span></li>
        <li><b>Margo</b><span>Lv 5 Bladesinger</span></li>
        <li><b>Vesper</b><span>Lv 5 Swashbuckler</span></li>
      </ul>
    </aside>
  </section>

  {#if hostModalOpen}
    <div
      class="lmodal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) hostModalOpen = false;
      }}
    >
      <div
        class="lmodal"
        data-testid="host-tunnel-modal"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label="Host Table & Tunnel QR"
      >
        <header class="lmodal__head">
          <h3>Host Live Table &amp; Free Tunnel</h3>
          <button type="button" class="lmodal__close" aria-label="Close modal" onclick={() => (hostModalOpen = false)}>×</button>
        </header>

        <div class="lmodal__body lmodal__split">
          <div class="lmodal__col">
            <div
              class="tunnel-badge"
              data-testid="tunnel-status"
              data-tunnel-state={client.tunnelStatus.state}
            >
              <span>TUNNEL: {client.tunnelStatus.state.toUpperCase()}</span>
              {#if client.tunnelStatus.url}
                <code>{client.tunnelStatus.url}</code>
              {/if}
            </div>

            {#if client.hostSession}
              <p class="lmodal__meta">
                Room Code: <strong>{client.hostSession.roomCode}</strong>
              </p>
              <div class="lmodal__copy-row">
                <input class="field" readonly value={client.hostSession.inviteUrl} aria-label="Invite URL" />
                <button type="button" class="btn" onclick={() => copyText('invite', client.hostSession?.inviteUrl)}>
                  {copiedKey === 'invite' ? 'Copied' : 'Copy'}
                </button>
              </div>
            {/if}

            {#if client.tunnelStatus.installHint}
              <p class="lmodal__hint">{client.tunnelStatus.installHint}</p>
            {/if}

            <div class="lmodal__actions">
              <button
                type="button"
                class="btn"
                data-tone="offence"
                data-testid="tunnel-start-btn"
                onclick={() => client.startTunnel()}
              >
                Start Free Tunnel
              </button>
              <button
                type="button"
                class="btn"
                data-testid="tunnel-stop-btn"
                onclick={() => client.stopTunnel()}
              >
                Stop Tunnel
              </button>
            </div>
          </div>

          <div class="lmodal__qr-box" data-testid="room-qr-svg">
            {#if client.hostSession?.qrSvg}
              {@html client.hostSession.qrSvg}
            {:else}
              {@html fallbackQrSvg}
            {/if}
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if aiModalOpen}
    <div
      class="lmodal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) aiModalOpen = false;
      }}
    >
      <div
        class="lmodal lmodal--wide"
        data-testid="connect-ai-wizard"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label="Connect Your AI (MCP) Wizard"
      >
        <header class="lmodal__head">
          <h3>Connect Your AI Co-DM (17 MCP Tools · stdio &amp; /mcp)</h3>
          <button type="button" class="lmodal__close" aria-label="Close wizard" onclick={() => (aiModalOpen = false)}>×</button>
        </header>

        <div class="lmodal__body ai-grid">
          <article class="ai-card">
            <header>
              <h4>Claude Desktop</h4>
              <button type="button" class="btn" data-size="sm" onclick={() => copyText('cd', client.mcpConfig?.clients?.claudeDesktop ?? client.mcpConfig?.stdio)}>
                {copiedKey === 'cd' ? 'Copied' : 'Copy JSON'}
              </button>
            </header>
            <pre>{JSON.stringify(client.mcpConfig?.clients?.claudeDesktop ?? client.mcpConfig?.stdio ?? {}, null, 2)}</pre>
          </article>

          <article class="ai-card">
            <header>
              <h4>Claude Code</h4>
              <button type="button" class="btn" data-size="sm" onclick={() => copyText('cc', client.mcpConfig?.clients?.claudeCode ?? client.mcpConfig?.http)}>
                {copiedKey === 'cc' ? 'Copied' : 'Copy CLI'}
              </button>
            </header>
            <pre>{typeof client.mcpConfig?.clients?.claudeCode === 'string'
              ? client.mcpConfig.clients.claudeCode
              : JSON.stringify(client.mcpConfig?.clients?.claudeCode ?? client.mcpConfig?.http ?? {}, null, 2)}</pre>
          </article>

          <article class="ai-card">
            <header>
              <h4>ChatGPT / Codex</h4>
              <button type="button" class="btn" data-size="sm" onclick={() => copyText('cg', client.mcpConfig?.clients?.chatgptCodex ?? client.mcpConfig?.http)}>
                {copiedKey === 'cg' ? 'Copied' : 'Copy JSON'}
              </button>
            </header>
            <pre>{JSON.stringify(client.mcpConfig?.clients?.chatgptCodex ?? client.mcpConfig?.http ?? {}, null, 2)}</pre>
          </article>

          <article class="ai-card">
            <header>
              <h4>Antigravity</h4>
              <button type="button" class="btn" data-size="sm" onclick={() => copyText('ag', client.mcpConfig?.clients?.antigravity ?? client.mcpConfig?.http)}>
                {copiedKey === 'ag' ? 'Copied' : 'Copy JSON'}
              </button>
            </header>
            <pre>{JSON.stringify(client.mcpConfig?.clients?.antigravity ?? client.mcpConfig?.http ?? {}, null, 2)}</pre>
          </article>
        </div>
      </div>
    </div>
  {/if}

  {#if createModalOpen}
    <div
      class="lmodal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) createModalOpen = false;
      }}
    >
      <div class="lmodal" role="dialog" tabindex="-1" aria-modal="true" aria-label="Create or Import Campaign">
        <header class="lmodal__head">
          <h3>Create or Import Campaign</h3>
          <button type="button" class="lmodal__close" aria-label="Close" onclick={() => (createModalOpen = false)}>×</button>
        </header>
        <div class="lmodal__body">
          <label class="lmodal__field">
            <span>Campaign Name</span>
            <input class="field" bind:value={newCampaignName} placeholder="Saltmarsh Midnight Delve" />
          </label>
          <label class="lmodal__field">
            <span>Or Paste .campaign.json Bundle (optional)</span>
            <textarea class="lmodal__textarea" rows="4" bind:value={importBundleText} placeholder="Paste exported Schema v4 campaign JSON..."></textarea>
          </label>
          <div class="lmodal__actions">
            <button type="button" class="btn" data-tone="offence" onclick={handleCreateCampaign}>
              {importBundleText.trim() ? 'Import & Enter Arena' : 'Create & Enter Arena'}
            </button>
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if joinModalOpen}
    <div
      class="lmodal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) joinModalOpen = false;
      }}
    >
      <div class="lmodal" role="dialog" tabindex="-1" aria-modal="true" aria-label="Join Live Room">
        <header class="lmodal__head">
          <h3>Join Multiplayer Table</h3>
          <button type="button" class="lmodal__close" aria-label="Close" onclick={() => (joinModalOpen = false)}>×</button>
        </header>
        <div class="lmodal__body">
          <div class="lmodal__copy-row">
            <input class="field" bind:value={joinCodeInput} placeholder="Room Code (e.g. X7K2P9)" aria-label="Room code" />
            <button type="button" class="btn" onclick={handleLookupJoinRoom}>Find</button>
          </div>
          <label class="lmodal__field">
            <span>Your Name</span>
            <input class="field" bind:value={joinPlayerName} />
          </label>
          {#if client.joinRoomInfo?.party?.length}
            <label class="lmodal__field">
              <span>Claim Party Hero</span>
              <select class="field" bind:value={joinHeroId}>
                {#each client.joinRoomInfo.party as seat (seat.id)}
                  <option value={seat.id}>{seat.name} ({seat.classLabel})</option>
                {/each}
              </select>
            </label>
          {/if}
          <label class="lmodal__field">
            <span>Or Paste Hero JSON / Roll20 / D&amp;D Beyond</span>
            <textarea class="lmodal__textarea" rows="3" bind:value={joinImportText} placeholder="Optional character JSON..."></textarea>
          </label>
          <div class="lmodal__actions">
            <button type="button" class="btn" data-tone="offence" onclick={handleJoinRoomSubmit}>Join Table</button>
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if vaultModalOpen}
    <div
      class="lmodal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) vaultModalOpen = false;
      }}
    >
      <div class="lmodal" role="dialog" tabindex="-1" aria-modal="true" aria-label="Hero Vault">
        <header class="lmodal__head">
          <h3>Hero Vault ({client.heroVault.length})</h3>
          <button type="button" class="lmodal__close" aria-label="Close" onclick={() => (vaultModalOpen = false)}>×</button>
        </header>
        <div class="lmodal__body">
          {#if client.heroVault.length === 0}
            <p class="lmodal__meta">No heroes saved locally yet. Paste Schema v3 JSON or open Character Studio.</p>
          {:else}
            <ul class="vault-list">
              {#each client.heroVault as hero (hero.id)}
                <li>
                  <div>
                    <strong>{hero.name}</strong>
                    <span>Lv {hero.level} {hero.classLabel}</span>
                  </div>
                  <button type="button" class="btn" data-size="sm" onclick={() => client.deleteHeroFromVault(hero.id)}>Delete</button>
                </li>
              {/each}
            </ul>
          {/if}
          <label class="lmodal__field">
            <span>Import Hero JSON</span>
            <textarea class="lmodal__textarea" rows="3" bind:value={vaultImportText} placeholder="Paste character JSON..."></textarea>
          </label>
          <div class="lmodal__actions">
            <button type="button" class="btn" data-tone="tempo" onclick={() => client.importHeroToVault(vaultImportText)}>Save to Vault</button>
            <button type="button" class="btn" onclick={() => { vaultModalOpen = false; client.openStudio(); }}>Open Studio</button>
          </div>
        </div>
      </div>
    </div>
  {/if}
</main>

<style>
  .lobby {
    position: relative;
    min-height: 100dvh;
    width: 100%;
    overflow-x: hidden;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 14px 20px 24px;
    color: var(--ink);
  }

  .lobby__mast {
    position: relative;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding: 8px 14px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
  }

  .lobby__brand {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .lobby__kicker {
    font: 700 11px/1 var(--font-m);
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--signal-hot, var(--signal));
  }

  .lobby__logo {
    font: 900 clamp(16px, 2vw, 22px)/1 var(--font-d);
    letter-spacing: 0.06em;
    color: var(--cream);
  }

  .lobby__utils {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .lobby__util-btn {
    min-height: 32px;
    padding: 4px 10px;
    border: 1.5px solid var(--frame-metal, var(--cream-3));
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    transition: transform 80ms var(--ease);
  }

  .lobby__util-btn:hover {
    transform: translateY(-2px);
    border-color: var(--signal-hot, var(--signal));
  }

  :global(.lobby__theme .theme-sw__trigger),
  :global(.lobby__theme .theme-sw__pill),
  :global(.lobby__audio .apop__btn) {
    font-size: 11px;
  }

  .lobby__stage {
    position: relative;
    z-index: 10;
    margin: auto 0;
    padding: 20px 0;
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(240px, 0.72fr);
    gap: 22px;
    align-items: center;
    max-width: 1240px;
    width: 100%;
    align-self: center;
  }

  .lobby__hero-card {
    position: relative;
    display: grid;
    grid-template-columns: minmax(180px, 248px) minmax(0, 1fr);
    gap: 22px;
    padding: 22px;
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
  }

  .lobby__portrait-wrap {
    position: relative;
    align-self: stretch;
    min-height: 240px;
    border: 2.5px solid var(--ink-hard);
    background: var(--slab-2);
    box-shadow: var(--shadow-hard-md);
  }

  .lobby__portrait {
    width: 100%;
    height: 100%;
    min-height: 240px;
    max-height: 340px;
    object-fit: cover;
    object-position: 50% 18%;
  }

  .lobby__portrait-ribbon {
    position: absolute;
    left: -10px;
    bottom: 14px;
    padding: 4px 12px;
    background: var(--offence);
    color: var(--on-offence);
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    transform: rotate(var(--sys-angle, -12deg));
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.08em;
  }

  .lobby__hero-copy {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    min-width: 0;
  }

  .lobby__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font: 700 11.5px/1.2 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .lobby__headline {
    font: 900 clamp(24px, 3vw, 38px)/1.02 var(--font-d);
    letter-spacing: 0.03em;
    color: var(--cream);
    text-shadow: 3px 3px 0 var(--ink-hard);
  }

  .lobby__lead {
    font: 500 14px/1.45 var(--font-b);
    color: var(--cream-2);
    max-width: 54ch;
  }

  .lobby__primary-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    gap: 10px;
    margin-top: 4px;
  }

  .lobby__cta {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    min-height: 48px;
    padding: 8px 18px;
    background: var(--offence);
    color: var(--on-offence);
    border: 2.5px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-md);
    transform: skewX(var(--sys-angle, -12deg));
    transition: transform 90ms var(--ease), box-shadow 90ms var(--ease);
  }

  .lobby__cta > * {
    transform: skewX(12deg);
  }

  .lobby__cta:hover {
    transform: skewX(var(--sys-angle, -12deg)) translateY(-3px);
    box-shadow: var(--shadow-hard-lg);
  }

  .lobby__cta-sub {
    font: 800 11px/1 var(--font-m);
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .lobby__cta strong {
    font: 900 15px/1.1 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .lobby__btn {
    min-height: 46px;
    padding: 8px 14px;
    border: 2px solid var(--frame-metal, var(--ink-hard));
    background: var(--slab-2);
    color: var(--cream);
    box-shadow: var(--shadow-hard-sm);
    font: 800 12px/1 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    transition: transform 80ms var(--ease);
  }

  .lobby__btn--dm {
    background: var(--defence);
    color: var(--on-defence);
  }

  .lobby__btn--chadwick {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 12px 4px 5px;
    background: var(--arcane);
    color: var(--on-arcane);
    text-align: left;
  }

  .lobby__chadwick-thumb {
    width: 34px;
    height: 36px;
    object-fit: cover;
    object-position: 50% 15%;
    border: 1.5px solid var(--frame-metal-hi, var(--ink-hard));
    flex: none;
  }

  .lobby__chadwick-txt {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .lobby__chadwick-txt small {
    font: 800 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .lobby__chadwick-txt strong {
    font: 900 12.5px/1.05 var(--font-d);
    letter-spacing: 0.04em;
  }

  .lobby__btn:hover {
    transform: translateY(-2px);
  }

  .lobby__secondary-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 4px;
  }

  .lobby__sec-btn {
    min-height: 44px;
    padding: 8px 12px;
    border: 1.5px solid var(--slab-3);
    background: color-mix(in srgb, var(--slab-2) 85%, transparent);
    color: var(--cream);
    font: 700 11.5px/1 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    transition: transform 80ms var(--ease);
  }

  .lobby__sec-btn:hover {
    transform: translateY(-2px);
    border-color: var(--signal);
  }

  .lobby__diorama {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 16px;
    background: color-mix(in srgb, var(--slab) 88%, transparent);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
  }

  .lobby__diorama-head {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font: 800 11px/1.2 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .lobby__diorama-standee {
    width: 160px;
    height: 160px;
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    overflow: hidden;
  }

  .lobby__diorama-standee :global(svg) {
    width: 100%;
    height: 100%;
  }

  .lobby__diorama-roster {
    width: 100%;
    display: grid;
    gap: 6px;
  }

  .lobby__diorama-roster li {
    display: flex;
    justify-content: space-between;
    padding: 5px 8px;
    background: var(--slab-2);
    border-left: 3px solid var(--signal);
    font: 700 11.5px/1.2 var(--font-d);
  }

  .lobby__diorama-roster span {
    font: 600 11px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  /* Modals */
  .lmodal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: var(--veil-1);
    display: grid;
    place-items: center;
    padding: 16px;
  }

  .lmodal {
    width: min(580px, 100%);
    max-height: 90dvh;
    overflow-y: auto;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .lmodal--wide {
    width: min(920px, 100%);
  }

  .lmodal__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1.5px solid var(--slab-3);
    padding-bottom: 8px;
  }

  .lmodal__head h3 {
    font: 900 16px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .lmodal__close {
    width: 32px;
    height: 32px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 18px/1 var(--font-m);
  }

  .lmodal__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .lmodal__split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 14px;
    align-items: start;
  }

  .lmodal__col {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .lmodal__qr-box {
    width: 132px;
    height: 132px;
    padding: 6px;
    background: var(--cream);
    border: 2px solid var(--ink-hard);
    display: grid;
    place-items: center;
  }

  .lmodal__qr-box :global(svg) {
    width: 100%;
    height: 100%;
  }

  .tunnel-badge {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    background: var(--slab-2);
    border-left: 4px solid var(--signal);
    font: 700 12px/1.3 var(--font-m);
  }

  .tunnel-badge[data-tunnel-state='active'] {
    border-left-color: var(--emerald-hot);
  }

  .lmodal__copy-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .lmodal__field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 700 11.5px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .lmodal__textarea {
    width: 100%;
    padding: 6px 8px;
    background: var(--paper);
    color: var(--ink);
    border: 1.5px solid var(--ink-hard);
    font: 600 12px/1.3 var(--font-m);
  }

  .lmodal__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .lmodal__meta,
  .lmodal__hint {
    font: 500 12.5px/1.35 var(--font-b);
    color: var(--cream-2);
  }

  .ai-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .ai-card {
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .ai-card header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .ai-card h4 {
    font: 900 13px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--signal-hot, var(--signal));
  }

  .ai-card pre {
    margin: 0;
    padding: 8px;
    background: var(--ink-hard);
    color: var(--cream);
    font: 500 11px/1.35 var(--font-m);
    overflow-x: auto;
    max-height: 140px;
  }

  .vault-list {
    display: grid;
    gap: 6px;
  }

  .vault-list li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
  }

  .vault-list li div {
    display: flex;
    flex-direction: column;
    font: 700 12px/1.2 var(--font-d);
  }

  .vault-list li span {
    font: 600 11px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  @media (max-width: 920px) {
    .lobby__stage {
      grid-template-columns: 1fr;
    }
    .lobby__hero-card {
      grid-template-columns: 1fr;
    }
    .ai-grid,
    .lmodal__split {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 600px) {
    .lobby {
      padding: 10px 12px 20px;
    }
    .lobby__mast {
      padding: 8px 10px;
    }
    .lobby__hero-card {
      padding: 14px;
      gap: 14px;
    }
    .lobby__cta {
      width: 100%;
    }
    .lobby__btn,
    .lobby__sec-btn,
    .lobby__util-btn {
      min-height: 44px;
    }
  }
</style>
