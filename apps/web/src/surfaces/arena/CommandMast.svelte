<script lang="ts">
  import { derivedOf, signed } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import AudioPopover from '../../components/AudioPopover.svelte';
  import FootnoteTrigger from '../../components/FootnoteTrigger.svelte';
  import RuledScale from '../../components/RuledScale.svelte';
  import ThemeSwitcher from '../../components/ThemeSwitcher.svelte';
  import type { ArenaModeTab, CodexDrawerId, TableClient } from '../../lib/tableClient.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();
  let codexMenuOpen = $state(false);
  let mobileMenuOpen = $state(false);

  const hero = $derived(client.activeHero);
  const combatant = $derived(client.activeHeroCombatant);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  const hpCur = $derived(
    combatant?.hpView.mode === 'exact' ? combatant.hpView.cur : hero?.vitals.hp ?? 10,
  );
  const hpMax = $derived(
    combatant?.hpView.mode === 'exact' ? Math.max(1, combatant.hpView.max) : Math.max(1, hero?.vitals.maxHp ?? 10),
  );
  const tempHp = $derived(
    combatant?.hpView.mode === 'exact' ? combatant.hpView.temp : hero?.vitals.temp ?? 0,
  );

  const acTotal = $derived(combatant?.ac?.total ?? heroDerived?.ac.total.total ?? 10);
  const initBonus = $derived(combatant?.initiativeBonus?.total ?? heroDerived?.initiative.bonus.total ?? 0);
  const heroAcTipKey = $derived(combatant ? `combatant:${combatant.id}:ac` : 'ac-shield');
  const heroInitTipKey = $derived(combatant ? `combatant:${combatant.id}:init` : 'initiative-breakdown');

  function setTab(tab: ArenaModeTab): void {
    sfx('click');
    client.arenaTab = tab;
  }

  function openCodex(id: CodexDrawerId): void {
    sfx('page-turn');
    codexMenuOpen = false;
    client.activeCodex = client.activeCodex === id ? null : id;
  }

  function commitHpDrag(nextTotal: number): void {
    if (!combatant) return;
    const diff = nextTotal - (hpCur + tempHp);
    if (diff === 0) return;
    if (diff < 0) {
      void client.dispatch({
        type: 'combatant:mutate',
        combatantId: combatant.id,
        damage: { amount: Math.abs(diff) },
      });
    } else {
      void client.dispatch({
        type: 'combatant:mutate',
        combatantId: combatant.id,
        heal: diff,
      });
    }
  }

  function rollInitiative(e: MouseEvent): void {
    sfx('flap');
    client.rollManualDie(20, initBonus, 'Initiative', e.currentTarget as HTMLElement);
  }
</script>

<header class="mast" data-testid="command-mast">
  <div class="mast__identity">
    <div class="mast__name-block">
      <strong class="mast__hero">{hero?.identity.name ?? 'Chadwick VonBroson'}</strong>
      <span class="mast__class">{hero?.identity.classLabel ?? 'Lv 5 Hero'}</span>
    </div>

    <div class="mast__hp-wrap">
      <div class="mast__hp-head">
        <span class="mast__hp-num">HP {hpCur}/{hpMax}{tempHp > 0 ? ` +${tempHp}` : ''}</span>
        <FootnoteTrigger k="hp-breakdown" label="Hit Points breakdown" />
      </div>
      <RuledScale
        testId="mast-hp-bar"
        value={hpCur}
        max={hpMax}
        {tempHp}
        tooltipKey="hp-breakdown"
        slowTooltip={true}
        onCommit={commitHpDrag}
        class="mast__hp-scale"
      />
    </div>
  </div>

  <div class="mast__crests">
    <div class="mast__crest-group">
      <div
        class="mast__ac"
        data-testid="mast-ac-shield"
        role="status"
        aria-label={`Armor Class ${acTotal}`}
        use:tipTrigger={{ key: heroAcTipKey, slow: true }}
      >
        <svg class="mast__ac-svg" viewBox="0 0 48 56" aria-hidden="true">
          <path
            d="M24 3 L44 10 V27 C44 40 35 49 24 53 C13 49 4 40 4 27 V10 Z"
            fill="var(--defence)"
            stroke="var(--ink-hard)"
            stroke-width="3"
          />
          <path
            d="M24 8 L39 13.5 V26.5 C39 36.5 32 44 24 47.5 C16 44 9 36.5 9 26.5 V13.5 Z"
            fill="none"
            stroke="var(--frame-metal-hi)"
            stroke-width="1.4"
          />
        </svg>
        <span class="mast__ac-val">{acTotal}</span>
        <span class="mast__crest-lab">AC</span>
      </div>
      <FootnoteTrigger k="ac-shield" label="Armor Class rules" />
    </div>

    <div class="mast__crest-group">
      <button
        type="button"
        class="mast__init"
        data-testid="mast-init-sunburst"
        aria-label={`Roll Initiative ${signed(initBonus)}`}
        use:tipTrigger={{ key: heroInitTipKey, slow: true }}
        onclick={rollInitiative}
      >
        <svg class="mast__init-svg" viewBox="0 0 56 56" aria-hidden="true">
          <polygon
            points="28,2 34,12 45,7 42,19 54,24 44,31 50,42 38,41 35,53 28,44 21,53 18,41 6,42 12,31 2,24 14,19 11,7 22,12"
            fill="var(--signal)"
            stroke="var(--ink-hard)"
            stroke-width="2.6"
          />
          <circle cx="28" cy="28" r="17" fill="var(--signal)" stroke="var(--ink-hard)" stroke-width="1.4" opacity="0.96" />
        </svg>
        <span class="mast__init-val">{signed(initBonus)}</span>
        <span class="mast__crest-lab mast__crest-lab--dark">INIT</span>
      </button>
      <FootnoteTrigger k="initiative-breakdown" label="Initiative rules" />
    </div>
  </div>

  <div class="mast__controls">
    <button
      type="button"
      class="mast__btn mast__btn--primary mast__ord-4"
      data-testid="end-turn-btn"
      onclick={() => {
        sfx('turn-bell');
        void client.dispatch({ type: 'encounter:advance_turn' });
      }}
    >
      End Turn
    </button>

    <button
      type="button"
      class="mast__btn mast__btn--warn mast__ord-3"
      data-testid="strike-me-btn"
      aria-keyshortcuts="d"
      onclick={() => {
        sfx('slash');
        void client.simulateIncomingAttack();
      }}
    >
      Strike Me
    </button>

    <button
      type="button"
      class="mast__btn mast__ord-2"
      data-testid="dice-pad-btn"
      aria-keyshortcuts="p"
      aria-pressed={client.dicePadOpen}
      onclick={() => {
        sfx('click');
        client.dicePadOpen = !client.dicePadOpen;
      }}
    >
      Dice
    </button>

    <div class="mast__codex-wrap mast__ord-8">
      <button
        type="button"
        class="mast__btn"
        aria-expanded={codexMenuOpen}
        aria-haspopup="menu"
        onclick={() => {
          sfx('click');
          codexMenuOpen = !codexMenuOpen;
        }}
      >
        Codex
      </button>
      {#if codexMenuOpen}
        <div class="mast__codex-menu" role="menu">
          <button type="button" role="menuitem" data-testid="codex-open-inventory" onclick={() => openCodex('inventory')}>
            Inventory [I]
          </button>
          <button type="button" role="menuitem" data-testid="codex-open-spellbook" onclick={() => openCodex('spellbook')}>
            Spellbook [S]
          </button>
          <button type="button" role="menuitem" data-testid="codex-open-features" onclick={() => openCodex('features')}>
            Features [F]
          </button>
          <button type="button" role="menuitem" data-testid="codex-open-journal" onclick={() => openCodex('journal')}>
            Journal [J]
          </button>
          <button type="button" role="menuitem" data-testid="codex-open-levels" onclick={() => openCodex('levels')}>
            Levels [L]
          </button>
          <button type="button" role="menuitem" data-testid="codex-open-sheet" onclick={() => openCodex('sheet')}>
            Print Sheet [C]
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="open-level-up-btn"
            onclick={() => {
              codexMenuOpen = false;
              client.levelUpOpen = true;
            }}
          >
            Level-Up Wizard
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="spotlight-open-btn"
            onclick={() => {
              codexMenuOpen = false;
              client.spotlightOpen = true;
            }}
          >
            Compendium Search [⌘K]
          </button>
          <button
            type="button"
            role="menuitem"
            onclick={() => {
              codexMenuOpen = false;
              client.openLobby();
            }}
          >
            Title Lobby
          </button>
        </div>
      {/if}
    </div>

    <div class="mast__secondary" data-open={mobileMenuOpen ? 'true' : 'false'}>
      <div class="mast__tabs mast__ord-1" role="tablist" aria-label="Arena mode">
        <button
          type="button"
          role="tab"
          class="mast__tab"
          data-testid="combat-tab"
          aria-selected={client.arenaTab === 'combat'}
          onclick={() => {
            mobileMenuOpen = false;
            setTab('combat');
          }}
        >
          Combat
        </button>
        <button
          type="button"
          role="tab"
          class="mast__tab"
          data-testid="explore-tab"
          aria-selected={client.arenaTab === 'explore'}
          onclick={() => {
            mobileMenuOpen = false;
            setTab('explore');
          }}
        >
          Explore
        </button>
        <button
          type="button"
          role="tab"
          class="mast__tab"
          data-testid="social-tab"
          aria-selected={client.arenaTab === 'social'}
          onclick={() => {
            mobileMenuOpen = false;
            setTab('social');
          }}
        >
          Social
        </button>
      </div>

      <button
        type="button"
        class="mast__btn mast__ord-5"
        data-testid="split-sheet-toggle"
        aria-pressed={client.splitSheetOpen}
        onclick={() => {
          sfx('click');
          mobileMenuOpen = false;
          client.splitSheetOpen = !client.splitSheetOpen;
        }}
      >
        Sheet
      </button>

      <button
        type="button"
        class="mast__btn mast__ord-6"
        data-testid="open-rest-btn"
        onclick={() => {
          sfx('click');
          mobileMenuOpen = false;
          client.restOpen = !client.restOpen;
        }}
      >
        Rest
      </button>

      <button
        type="button"
        class="mast__btn mast__ord-7"
        data-testid="export-campaign-btn"
        onclick={() => {
          sfx('click');
          mobileMenuOpen = false;
          client.exportCampaignJson();
        }}
      >
        Export
      </button>

      <AudioPopover class="mast__audio mast__ord-10" />
    </div>

    <ThemeSwitcher compact={true} class="mast__theme mast__ord-9" />

    <button
      type="button"
      class="mast__btn mast__mobile-btn"
      data-testid="mast-mobile-menu"
      aria-expanded={mobileMenuOpen}
      aria-label="More arena controls"
      onclick={() => {
        sfx('click');
        mobileMenuOpen = !mobileMenuOpen;
      }}
    >
      ⋯
    </button>
  </div>
</header>

<style>
  .mast {
    position: relative;
    z-index: 30;
    height: 60px;
    width: 100%;
    padding: 0 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: color-mix(in srgb, var(--slab) 94%, transparent);
    color: var(--cream);
    border-bottom: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: 0 4px 0 var(--ink-hard);
    overflow: visible;
  }

  .mast__identity {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .mast__name-block {
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-width: 210px;
  }

  .mast__hero {
    font: 900 13.5px/1.05 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--cream);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mast__class {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mast__hp-wrap {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 148px;
  }

  .mast__hp-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .mast__hp-num {
    font: 800 11px/1 var(--font-m);
    color: var(--heal-hot, var(--cream));
    font-variant-numeric: tabular-nums;
  }

  .mast__hp-head :global(.fn) {
    margin: -2px;
  }

  .mast :global(.rscale.mast__hp-scale) {
    min-width: 140px;
    padding-bottom: 0;
  }

  /* Breaking-the-frame monumental AC Shield & INIT Sunburst */
  .mast__crests {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
  }

  .mast__crest-group {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .mast__ac,
  .mast__init {
    position: relative;
    width: 56px;
    height: 64px;
    margin-bottom: -16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    padding-bottom: 4px;
    flex: none;
    filter: drop-shadow(3px 3px 0 var(--ink-hard));
    cursor: help;
    transition: transform 80ms var(--ease);
  }

  .mast__init {
    width: 56px;
    height: 56px;
    margin-bottom: -12px;
    padding-bottom: 0;
    gap: 0;
    cursor: pointer;
  }

  .mast__init:hover {
    transform: translateY(-2px) scale(1.04);
  }

  .mast__ac-svg,
  .mast__init-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .mast__ac-val,
  .mast__init-val {
    position: relative;
    z-index: 2;
    font: 900 19px/0.95 var(--font-d);
    color: var(--cream);
    font-variant-numeric: tabular-nums;
  }

  .mast__init-val {
    color: var(--on-ochre, #141210);
    font-size: 14.5px;
    line-height: 0.92;
  }

  .mast__crest-lab {
    position: relative;
    z-index: 2;
    font: 900 11px/0.92 var(--font-m);
    letter-spacing: 0.03em;
    color: var(--cream);
  }

  .mast__crest-lab--dark {
    color: var(--on-ochre, #141210);
  }

  .mast__controls {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .mast__secondary {
    display: contents;
  }

  .mast__mobile-btn {
    display: none;
  }

  .mast__ord-1 { order: 1; }
  .mast__ord-2 { order: 2; }
  .mast__ord-3 { order: 3; }
  .mast__ord-4 { order: 4; }
  .mast__ord-5 { order: 5; }
  .mast__ord-6 { order: 6; }
  .mast__ord-7 { order: 7; }
  .mast__ord-8 { order: 8; }
  :global(.mast__ord-9) { order: 9; }
  :global(.mast__ord-10) { order: 10; }

  .mast__tabs {
    display: inline-flex;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
  }

  .mast__tab {
    height: 26px;
    padding: 0 7px;
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--cream-2);
  }

  .mast__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  .mast__btn {
    height: 26px;
    padding: 0 6px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
    transition: transform 80ms var(--ease);
  }

  .mast__btn:hover {
    transform: translateY(-1px);
    border-color: var(--signal);
  }

  .mast__btn--primary {
    background: var(--heal);
    color: var(--on-heal);
    border-color: var(--ink-hard);
  }

  .mast__btn--warn {
    background: var(--offence);
    color: var(--on-offence);
    border-color: var(--ink-hard);
  }

  .mast__codex-wrap {
    position: relative;
  }

  .mast__codex-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 90;
    min-width: 170px;
    padding: 6px;
    background: var(--slab);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
    display: grid;
    gap: 4px;
  }

  .mast__codex-menu button {
    min-height: 28px;
    padding: 4px 8px;
    text-align: left;
    background: var(--slab-2);
    color: var(--cream);
    font: 700 11.5px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .mast__codex-menu button:hover {
    background: var(--signal);
    color: var(--on-signal);
  }

  :global(.mast__theme .theme-sw__trigger),
  :global(.mast__theme .theme-sw__pill),
  :global(.mast__audio .apop__btn) {
    font-size: 11px;
  }

  @media (max-width: 1360px) {
    .mast {
      padding: 0 8px;
      gap: 5px;
    }
    .mast__identity {
      gap: 8px;
    }
    .mast__name-block {
      max-width: 168px;
    }
    .mast__hero {
      font-size: 13px;
    }
    .mast__hp-wrap {
      width: 122px;
    }
    .mast :global(.rscale.mast__hp-scale) {
      min-width: 114px;
    }
    .mast__crests {
      gap: 5px;
    }
    .mast__controls {
      gap: 3px;
    }
    .mast__tab {
      padding: 0 5px;
    }
    .mast__btn {
      padding: 0 5px;
    }
  }

  @media (max-width: 1023px) {
    .mast {
      height: auto;
      min-height: 54px;
      padding: 6px 8px;
      flex-wrap: wrap;
      gap: 6px;
    }
    .mast__hp-wrap {
      width: 132px;
    }
    .mast__ac,
    .mast__init {
      margin-bottom: 0;
      height: 44px;
      width: 44px;
    }
    .mast__controls {
      width: 100%;
      flex-wrap: wrap;
      justify-content: flex-start;
    }
    .mast__tab,
    .mast__btn {
      min-width: 44px;
      min-height: 44px;
      padding: 0 10px;
    }
  }

  @media (max-width: 640px) {
    .mast {
      flex: 0 0 auto;
      padding: 4px 12px 6px 10px;
      gap: 5px 6px;
      max-height: none;
    }
    .mast__identity {
      gap: 6px;
      flex: 1 1 auto;
      min-width: 0;
    }
    .mast__name-block {
      max-width: 102px;
    }
    .mast__hero {
      font-size: 12px;
    }
    .mast__class {
      font-size: 11px;
    }
    .mast__hp-wrap {
      width: 88px;
    }
    .mast :global(.rscale.mast__hp-scale) {
      min-width: 82px;
    }
    .mast__crests {
      gap: 3px;
      flex-shrink: 0;
      padding-right: 4px;
    }
    .mast__crest-group :global(.fn) {
      display: none;
    }
    .mast__ac,
    .mast__init {
      width: 34px;
      height: 34px;
      margin-bottom: 0;
      padding-bottom: 0;
    }
    .mast__ac-val {
      font-size: 12.5px;
    }
    .mast__init-val {
      font-size: 11px;
      line-height: 0.9;
    }
    .mast__crest-lab {
      font-size: 11px;
      line-height: 0.9;
    }
    .mast__controls {
      width: 100%;
      flex-wrap: wrap;
      justify-content: flex-start;
      gap: 5px;
    }
    .mast__ord-1,
    .mast__ord-2,
    .mast__ord-3,
    .mast__ord-4,
    .mast__ord-5,
    .mast__ord-6,
    .mast__ord-7,
    .mast__ord-8,
    :global(.mast__ord-9),
    :global(.mast__ord-10) {
      order: initial;
    }
    .mast__controls > .mast__btn,
    .mast__codex-wrap {
      flex: 0 0 auto;
    }
    .mast__codex-wrap .mast__btn {
      width: auto;
    }
    .mast__controls > .mast__btn,
    .mast__codex-wrap .mast__btn {
      min-width: 44px;
      min-height: 44px;
      padding: 0 8px;
      font-size: 11px;
      white-space: nowrap;
    }
    :global(.mast__theme) {
      flex: 0 0 auto;
    }
    :global(.mast__theme .theme-sw__trigger) {
      min-height: 44px;
      padding: 0 8px;
      font-size: 11px;
      white-space: nowrap;
    }
    .mast__mobile-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      min-width: 44px;
      min-height: 44px;
      padding: 0 8px;
      font-size: 16px;
    }
    .mast__secondary {
      display: none;
    }
    .mast__secondary[data-open='true'] {
      position: absolute;
      top: calc(100% + 4px);
      left: 8px;
      right: 8px;
      z-index: 90;
      padding: 8px;
      background: var(--slab);
      border: 2px solid var(--frame-metal, var(--ink-hard));
      box-shadow: var(--shadow-hard-md);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .mast__secondary[data-open='true'] .mast__tab,
    .mast__secondary[data-open='true'] .mast__btn {
      min-width: 44px;
      min-height: 44px;
      padding: 0 10px;
    }
  }
</style>
