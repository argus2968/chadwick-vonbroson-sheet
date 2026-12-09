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
  let hpPopoverOpen = $state(false);
  let mobileMenuOpen = $state(false);
  let hpAmount = $state(10);
  let tempInput = $state(0);

  const hero = $derived(client.activeHero);
  const combatant = $derived(client.activeHeroCombatant);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);
  const partyEntries = $derived(Object.entries(client.campaignView?.party ?? {}));

  const hpCur = $derived(
    combatant?.hpView.mode === 'exact' ? combatant.hpView.cur : hero?.vitals.hp ?? 10,
  );
  const hpMax = $derived(
    combatant?.hpView.mode === 'exact' ? Math.max(1, combatant.hpView.max) : Math.max(1, hero?.vitals.maxHp ?? 10),
  );
  const tempHp = $derived(
    combatant?.hpView.mode === 'exact' ? combatant.hpView.temp : hero?.vitals.temp ?? 0,
  );

  const coverBonus = $derived((hero?.combat.cover ?? 0) as 0 | 2 | 5);
  const acTotal = $derived(combatant?.ac?.total ?? heroDerived?.ac.total.total ?? 10);
  const initBonus = $derived(combatant?.initiativeBonus?.total ?? heroDerived?.initiative.bonus.total ?? 0);
  const concSpell = $derived(combatant?.concentration?.spellName ?? hero?.combat.concentration ?? null);
  const heroAcTipKey = $derived(combatant ? `combatant:${combatant.id}:ac` : 'ac-shield');
  const heroInitTipKey = $derived(combatant ? `combatant:${combatant.id}:init` : 'initiative-breakdown');

  const concOptions = $derived.by(() => {
    const names = new Set<string>(['Bless', 'Shield of Faith', 'Haste', 'Web', 'Spirit Guardians', 'Greater Invisibility']);
    for (const sp of hero?.spells ?? []) {
      if (sp.concentration || /conc/i.test(sp.meta ?? '')) names.add(sp.name);
    }
    return [...names];
  });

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
    void client.applyQuickHp(Math.abs(diff), diff < 0 ? 'damage' : 'heal');
  }

  function rollInitiative(e: MouseEvent): void {
    sfx('flap');
    client.rollManualDie(20, initBonus, 'Initiative', e.currentTarget as HTMLElement);
  }
</script>

<header class="mast" data-testid="command-mast">
  <div class="mast__identity">
    <div class="mast__name-block">
      <strong class="mast__hero" title={hero?.identity.name ?? 'Chadwick VonBroson'}>
        {hero?.identity.name ?? 'Chadwick VonBroson'}
      </strong>
      <span class="mast__class" title={hero?.identity.classLabel ?? 'Lv 7 Hero'}>
        {hero?.identity.classLabel ?? 'Lv 7 Hero'}
      </span>
    </div>

    <div class="mast__hp-wrap">
      <div class="mast__hp-head">
        <button
          type="button"
          class="mast__hp-trigger"
          data-testid="mast-hp-adjust-btn"
          aria-expanded={hpPopoverOpen}
          title="Click to apply Damage, Healing, Temp HP, Cover or Concentration"
          onclick={() => {
            sfx('click');
            tempInput = tempHp;
            hpPopoverOpen = !hpPopoverOpen;
            codexMenuOpen = false;
          }}
        >
          <span class="mast__hp-num" data-low={hpCur <= Math.floor(hpMax / 4) ? 'true' : undefined}>
            HP {hpCur}/{hpMax}{tempHp > 0 ? ` +${tempHp}` : ''}
          </span>
          {#if concSpell}
            <span class="mast__conc-dot" title={`Concentrating: ${concSpell}`}>CONC</span>
          {/if}
          {#if coverBonus > 0}
            <span class="mast__cov-dot">+{coverBonus}</span>
          {/if}
        </button>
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

      {#if hpPopoverOpen}
        <div class="mast__hp-pop" data-testid="hp-adjust-popover" role="dialog" aria-label="Vitals, Cover and Concentration">
          <div class="hppop__row">
            <label class="hppop__lab">
              <span>Amt</span>
              <input type="number" class="hppop__num" min="1" max="300" bind:value={hpAmount} />
            </label>
            <button
              type="button"
              class="hppop__btn hppop__btn--dmg"
              onclick={() => void client.applyQuickHp(Number(hpAmount) || 1, 'damage')}
            >
              DMG
            </button>
            <button
              type="button"
              class="hppop__btn hppop__btn--heal"
              onclick={() => void client.applyQuickHp(Number(hpAmount) || 1, 'heal')}
            >
              HEAL
            </button>
          </div>

          <div class="hppop__row">
            <label class="hppop__lab">
              <span>Temp</span>
              <input
                type="number"
                class="hppop__num"
                min="0"
                max="200"
                bind:value={tempInput}
                onchange={() => void client.setHeroTempHp(Number(tempInput) || 0)}
              />
            </label>
            <div class="hppop__cover" role="group" aria-label="Armor Cover Bonus">
              <span class="hppop__kicker">Cover</span>
              {#each [0, 2, 5] as cov (cov)}
                <button
                  type="button"
                  class="hppop__cov-btn"
                  data-active={coverBonus === cov ? 'true' : 'false'}
                  onclick={() => void client.setHeroCover(cov as 0 | 2 | 5)}
                >
                  {cov === 0 ? '0' : `+${cov}`}
                </button>
              {/each}
            </div>
          </div>

          <div class="hppop__row">
            <label class="hppop__conc-wrap">
              <span class="hppop__kicker">Concentration</span>
              <select
                class="hppop__sel"
                value={concSpell ?? ''}
                onchange={(e) => {
                  const val = (e.currentTarget as HTMLSelectElement).value;
                  void client.setHeroConcentration(val || null);
                }}
              >
                <option value="">No Concentration</option>
                {#each concOptions as spName (spName)}
                  <option value={spName}>{spName}</option>
                {/each}
              </select>
            </label>
          </div>
        </div>
      {/if}
    </div>
  </div>

  <!-- Center Monumental Crests: Breaking-the-Frame AC Shield + INIT Sunburst + Speed -->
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
            stroke-width="1.5"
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

  <!-- Sculpted Game Command Controls (strictly <= 16 resting outer HUD controls) -->
  <div class="mast__controls">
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
        class="mast__btn mast__btn--heal mast__ord-6"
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
      class="mast__btn mast__btn--primary mast__ord-4"
      data-testid="end-turn-btn"
      onclick={() => {
        sfx('turn-bell');
        void client.dispatch({ type: 'encounter:advance_turn' });
      }}
    >
      End Turn
    </button>

    <div class="mast__codex-wrap mast__ord-8">
      <button
        type="button"
        class="mast__btn mast__btn--codex"
        aria-expanded={codexMenuOpen}
        aria-haspopup="menu"
        onclick={() => {
          sfx('click');
          hpPopoverOpen = false;
          codexMenuOpen = !codexMenuOpen;
        }}
      >
        Character ▾
      </button>
      {#if codexMenuOpen}
        <div class="mast__codex-menu" role="menu">
          <div class="cmenu__sec">Character Dossiers</div>
          <button type="button" role="menuitem" onclick={() => openCodex('inventory')}>
            <span>Inventory Paper-Doll</span><kbd>I</kbd>
          </button>
          <button type="button" role="menuitem" onclick={() => openCodex('spellbook')}>
            <span>Spellbook Folio</span><kbd>S</kbd>
          </button>
          <button type="button" role="menuitem" onclick={() => openCodex('features')}>
            <span>Features &amp; Playbook</span><kbd>F</kbd>
          </button>
          <button type="button" role="menuitem" onclick={() => openCodex('journal')}>
            <span>Journal &amp; Rulings</span><kbd>J</kbd>
          </button>
          <button type="button" role="menuitem" onclick={() => openCodex('levels')}>
            <span>Levels &amp; Roadmap</span><kbd>L</kbd>
          </button>
          <button type="button" role="menuitem" onclick={() => openCodex('sheet')}>
            <span>4-Page Printable Sheet</span><kbd>C</kbd>
          </button>

          <div class="cmenu__sec">Table Tools</div>
          <button
            type="button"
            role="menuitem"
            data-testid="open-conditions-menu-btn"
            onclick={() => {
              codexMenuOpen = false;
              client.conditionsModalOpen = true;
            }}
          >
            <span>Conditions &amp; Exhaustion</span><kbd>K</kbd>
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
            <span>Level-Up Wizard</span><kbd>↑</kbd>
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
            <span>Compendium Search</span><kbd>/</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="open-settings-btn"
            onclick={() => {
              codexMenuOpen = false;
              client.settingsModalOpen = true;
            }}
          >
            <span>Settings &amp; House Rules</span><kbd>⚙</kbd>
          </button>

          {#if partyEntries.length > 1}
            <div class="cmenu__sec">Switch Active Hero</div>
            {#each partyEntries as [hid, ph] (hid)}
              <button
                type="button"
                role="menuitem"
                data-active={hid === client.activeHeroKey ? 'true' : undefined}
                onclick={() => {
                  codexMenuOpen = false;
                  client.selectActiveHero(hid);
                }}
              >
                <span>{ph.identity.name}</span><kbd>Lv {ph.level}</kbd>
              </button>
            {/each}
          {/if}

          <button
            type="button"
            role="menuitem"
            class="cmenu__lobby"
            onclick={() => {
              codexMenuOpen = false;
              client.openLobby();
            }}
          >
            <span>← Return to Title Lobby</span>
          </button>
        </div>
      {/if}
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
    z-index: 32;
    height: 60px;
    width: 100%;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--slab-2) 96%, var(--ink-hard)) 0%,
      color-mix(in srgb, var(--slab) 98%, transparent) 100%
    );
    color: var(--cream);
    border-bottom: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: 0 4px 0 var(--ink-hard), inset 0 1px 0 color-mix(in srgb, var(--frame-metal-hi) 26%, transparent);
    overflow: visible;
  }

  .mast__identity {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .mast__name-block {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    max-width: 220px;
    flex: 0 1 220px;
  }

  .mast__hero {
    font: 900 14.5px/1.05 var(--font-d);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--cream);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mast__class {
    font: 600 11px/1.12 var(--font-m);
    color: var(--cream-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mast__hp-wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 146px;
    flex: none;
  }

  .mast__hp-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .mast__hp-trigger {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0;
    cursor: pointer;
    color: var(--cream);
  }

  .mast__hp-num {
    font: 900 12px/1 var(--font-m);
    color: var(--heal-hot, var(--cream));
    font-variant-numeric: tabular-nums;
  }

  .mast__hp-num[data-low='true'] {
    color: var(--verm-hot, var(--offence));
  }

  .mast__conc-dot,
  .mast__cov-dot {
    padding: 1px 4px;
    font: 800 11px/1 var(--font-m);
    background: var(--arcane);
    color: var(--on-arcane);
    border: 1px solid var(--ink-hard);
  }

  .mast__cov-dot {
    background: var(--defence);
    color: var(--on-defence);
  }

  .mast__hp-head :global(.fn) {
    margin: -2px;
  }

  .mast :global(.rscale.mast__hp-scale) {
    min-width: 138px;
    padding-bottom: 0;
  }

  .mast__hp-pop {
    position: absolute;
    left: 0;
    top: calc(100% + 10px);
    z-index: 60;
    width: 268px;
    padding: 10px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hppop__row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .hppop__lab {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: 800 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .hppop__num {
    width: 54px;
    padding: 4px 5px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 12px/1 var(--font-m);
    text-align: center;
  }

  .hppop__btn {
    flex: 1 1 auto;
    min-height: 28px;
    border: 1.5px solid var(--ink-hard);
    font: 900 11.5px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .hppop__btn--dmg {
    background: var(--offence);
    color: var(--on-offence);
  }

  .hppop__btn--heal {
    background: var(--heal);
    color: var(--on-heal);
  }

  .hppop__cover {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    margin-left: auto;
  }

  .hppop__kicker {
    font: 800 11px/1 var(--font-m);
    color: var(--cream-2);
    text-transform: uppercase;
  }

  .hppop__cov-btn {
    padding: 4px 6px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1 var(--font-m);
    cursor: pointer;
  }

  .hppop__cov-btn[data-active='true'] {
    background: var(--defence);
    color: var(--on-defence);
    border-color: var(--ink-hard);
  }

  .hppop__conc-wrap {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .hppop__sel {
    flex: 1 1 auto;
    padding: 4px 6px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 11.5px/1.1 var(--font-b);
  }

  /* Breaking-the-frame monumental AC Shield & INIT Sunburst */
  .mast__crests {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: none;
  }

  .mast__crest-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .mast__ac,
  .mast__init {
    position: relative;
    width: 48px;
    height: 54px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    transform: translateY(4px);
    filter: drop-shadow(0 4px 0 var(--ink-hard));
  }

  .mast__init {
    width: 54px;
    height: 54px;
    cursor: pointer;
    transition: transform 90ms var(--ease);
  }

  .mast__init:hover {
    transform: translateY(1px) scale(1.06);
  }

  .mast__ac-svg,
  .mast__init-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .mast__ac-val,
  .mast__init-val {
    position: relative;
    z-index: 1;
    font: 900 16px/1 var(--font-d);
    font-variant-numeric: tabular-nums;
    color: #fff8eb;
    margin-top: -2px;
  }

  .mast__init-val {
    color: var(--on-signal);
    font-size: 14.5px;
  }

  .mast__crest-lab {
    position: relative;
    z-index: 1;
    font: 900 11px/1 var(--font-m);
    color: #dce9ff;
    letter-spacing: 0.04em;
    transform: translateY(1px);
  }

  .mast__crest-lab--dark {
    color: var(--on-signal);
  }

  .mast__controls {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .mast__secondary {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .mast__tabs {
    display: inline-flex;
    border: 1.5px solid var(--frame-metal, var(--slab-3));
    background: var(--slab);
    box-shadow: var(--shadow-hard-sm);
  }

  .mast__tab {
    padding: 5px 7px;
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--cream-2);
    cursor: pointer;
  }

  .mast__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  .mast__btn {
    padding: 5px 7px;
    border: 1.5px solid var(--frame-metal, var(--slab-3));
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    box-shadow: var(--shadow-hard-sm);
    white-space: nowrap;
    cursor: pointer;
    transition: transform 80ms var(--ease);
  }

  .mast__btn:hover {
    transform: translateY(-1px);
    border-color: var(--signal);
  }

  .mast__btn--primary {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .mast__btn--warn {
    background: var(--offence);
    color: var(--on-offence);
    border-color: var(--ink-hard);
  }

  .mast__btn--heal {
    border-color: color-mix(in srgb, var(--heal-hot, var(--heal)) 70%, var(--slab-3));
    color: var(--heal-hot, var(--cream));
  }

  .mast__btn--codex {
    border-color: var(--frame-metal-hi, var(--frame-metal));
  }

  .mast__codex-wrap {
    position: relative;
  }

  .mast__codex-menu {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    z-index: 65;
    width: 242px;
    padding: 6px;
    background: var(--slab);
    border: 2px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .cmenu__sec {
    padding: 5px 8px 2px;
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--signal-hot, var(--signal));
  }

  .mast__codex-menu button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 9px;
    background: var(--slab-2);
    border: 1px solid transparent;
    color: var(--cream);
    font: 700 12px/1.15 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    cursor: pointer;
    text-align: left;
  }

  .mast__codex-menu button:hover,
  .mast__codex-menu button[data-active='true'] {
    border-color: var(--signal);
    color: var(--signal-hot, var(--signal));
  }

  .mast__codex-menu kbd {
    padding: 1px 5px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .cmenu__lobby {
    margin-top: 4px;
    border-top: 1px solid var(--slab-3) !important;
  }

  .mast__mobile-btn {
    display: none;
  }

  @media (max-width: 1420px) {
    .mast {
      gap: 6px;
      padding: 0 8px;
    }
    .mast__identity {
      gap: 6px;
    }
    .mast__name-block {
      max-width: 140px;
      flex-basis: 140px;
    }
    .mast__hp-wrap {
      width: 112px;
    }
    .mast :global(.rscale.mast__hp-scale) {
      min-width: 106px;
    }
    .mast__crests {
      gap: 4px;
    }
    .mast__ac {
      width: 42px;
      height: 48px;
    }
    .mast__init {
      width: 46px;
      height: 46px;
    }
    .mast__controls {
      gap: 3px;
    }
    .mast__secondary {
      gap: 3px;
    }
    .mast__btn,
    .mast__tab {
      padding: 5px 5px;
    }
    .mast__crest-group :global(.fn) {
      display: none;
    }
  }

  @media (max-width: 960px) {
    .mast {
      height: auto;
      min-height: 54px;
      padding: 6px 8px;
      gap: 6px;
      justify-content: space-between;
    }
    .mast__identity {
      gap: 6px;
      flex: 0 1 auto;
    }
    .mast__name-block {
      display: none;
    }
    .mast__hp-wrap {
      width: 96px;
    }
    .mast :global(.rscale.mast__hp-scale) {
      min-width: 90px;
    }
    .mast__crests {
      gap: 3px;
    }
    .mast__crest-group :global(.fn) {
      display: none;
    }
    .mast__ac,
    .mast__init {
      width: 36px;
      height: 40px;
      transform: none;
    }
    .mast__secondary {
      display: none;
      position: fixed;
      right: 8px;
      top: 58px;
      z-index: 62;
      flex-direction: column;
      align-items: stretch;
      padding: 10px;
      background: var(--slab);
      border: 2px solid var(--frame-metal);
      box-shadow: var(--shadow-hard-lg);
      gap: 6px;
    }
    .mast__secondary[data-open='true'] {
      display: flex;
    }
    .mast__mobile-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 44px;
      min-height: 44px;
    }
    .mast__btn {
      min-height: 44px;
      padding: 6px 6px;
    }
    .mast__controls :global(.mast__theme .theme-sw__trigger) {
      min-width: 44px;
      min-height: 44px;
      justify-content: center;
      padding: 0 8px;
    }
    .mast__controls :global(.mast__theme .theme-sw__tlab) {
      display: none;
    }
    .mast__ord-2,
    .mast__ord-3,
    .mast__ord-8 {
      display: none;
    }
  }
</style>
