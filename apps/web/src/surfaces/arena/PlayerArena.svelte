<script lang="ts">
  import { derivedOf, signed } from '@chadwick/core';
  import { sfx, type ArenaMatState } from '@chadwick/graphics';
  import ArenaMat from '../../components/ArenaMat.svelte';
  import CritSplash from '../../components/CritSplash.svelte';
  import FxLayer from '../../components/FxLayer.svelte';
  import type { CodexDrawerId, TableClient } from '../../lib/tableClient.svelte';
  import BoonHand from './BoonHand.svelte';
  import CommandMast from './CommandMast.svelte';
  import HadesCinema from './HadesCinema.svelte';
  import RollCeremony from './RollCeremony.svelte';
  import StageArena from './StageArena.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const mood = $derived(client.stageMoodFlags);
  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  const matState = $derived<ArenaMatState>({
    active: true,
    unseen: mood.unseen,
    concentrating: mood.conc,
    danger: mood.low,
    advantage: mood.adv,
    sceneMood: mood.sceneMood,
    lightingTemp: mood.lightingTemp,
  });

  function isEditableTarget(el: EventTarget | null): boolean {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function toggleCodex(id: CodexDrawerId): void {
    client.activeCodex = client.activeCodex === id ? null : id;
  }

  function onArenaKey(e: KeyboardEvent): void {
    if (isEditableTarget(e.target)) return;
    if (e.key === 'Escape') {
      if (client.levelUpOpen) {
        client.levelUpOpen = false;
        return;
      }
      if (client.restOpen) {
        client.restOpen = false;
        return;
      }
      if (client.activeCodex) {
        client.activeCodex = null;
        return;
      }
      if (client.dicePadOpen) {
        client.dicePadOpen = false;
        return;
      }
      if (client.splitSheetOpen) {
        client.splitSheetOpen = false;
        return;
      }
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'p') {
      e.preventDefault();
      client.dicePadOpen = !client.dicePadOpen;
    } else if (k === 'd') {
      e.preventDefault();
      void client.simulateIncomingAttack();
    } else if (k === 'i') {
      e.preventDefault();
      toggleCodex('inventory');
    } else if (k === 's') {
      e.preventDefault();
      toggleCodex('spellbook');
    } else if (k === 'f') {
      e.preventDefault();
      toggleCodex('features');
    } else if (k === 'j') {
      e.preventDefault();
      toggleCodex('journal');
    } else if (k === 'l') {
      e.preventDefault();
      toggleCodex('levels');
    } else if (k === 'c') {
      e.preventDefault();
      toggleCodex('sheet');
    } else if (e.key === '1') {
      client.arenaTab = 'combat';
    } else if (e.key === '2') {
      client.arenaTab = 'explore';
    } else if (e.key === '3') {
      client.arenaTab = 'social';
    } else if (e.key === 'Tab') {
      // Allow toggle via "'" or explicit button; keep Tab accessible for keyboard users unless handled
    } else if (e.key === "'") {
      e.preventDefault();
      client.splitSheetOpen = !client.splitSheetOpen;
    }
  }

  async function takeRest(kind: 'short' | 'long'): Promise<void> {
    const cid = client.activeHeroCombatant?.id;
    if (!cid) return;
    sfx('heal-chime');
    await client.dispatch({
      type: 'combatant:mutate',
      combatantId: cid,
      rest: kind,
    });
    client.restOpen = false;
  }
</script>

<svelte:window onkeydown={onArenaKey} />

<main
  class="sheet arena-root"
  data-testid="player-arena"
  data-unseen={mood.unseen ? 'true' : 'false'}
  data-low={mood.low ? 'true' : 'false'}
  data-adv={mood.adv ? 'true' : 'false'}
  data-cloak={mood.cloak ? 'true' : 'false'}
>
  <!-- Layer 0: Full-bleed WebGL2 ArenaMat -->
  <ArenaMat state={matState} getPrefs={() => client.graphicsPrefs} />

  <!-- Layer 3 Top: Single Sculpted Command Mast -->
  <CommandMast {client} />

  <!-- Layer 1: Living Stage & Standees -->
  <div class="stage">
    <StageArena {client} />
  </div>

  <!-- Layer 2: Transparent WebGL2 / 2D-over-3D FX + Oversized 3D Dice -->
  <FxLayer getPrefs={() => client.graphicsPrefs} />
  <RollCeremony {client} />

  <!-- Layer 3 Bottom: Physical Economy Tokens & Hearthstone Poster Hand -->
  <BoonHand {client} />

  <!-- Layer 4: Hades Cinema, Scene Banners, Whispers & Cooperative Reaction Surge -->
  <HadesCinema {client} />
  <CritSplash
    active={client.critSplash.active}
    title={client.critSplash.title}
    subtitle={client.critSplash.subtitle}
  />

  <!-- Layer 5: Split Sheet, Codex Drawers, Rest & Level-Up Hooks (M6 expands Inventory/Spellbook dossiers) -->
  {#if client.splitSheetOpen && hero && heroDerived}
    <div class="cdrawer cdrawer--split" role="dialog" tabindex="-1" aria-label="Quick Character Sheet">
      <header class="cdrawer__head">
        <h3>{hero.identity.name} · Quick Sheet</h3>
        <button type="button" class="cdrawer__close" onclick={() => (client.splitSheetOpen = false)}>×</button>
      </header>
      <div class="cdrawer__body">
        <div class="stat-pills">
          {#each ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as ab (ab)}
            {@const row = heroDerived.abilities[ab as keyof typeof heroDerived.abilities]}
            <div class="stat-pill">
              <span>{ab}</span>
              <strong>{row.score} ({signed(row.mod)})</strong>
            </div>
          {/each}
        </div>
        <p class="cdrawer__note">Proficiency Bonus: {signed(heroDerived.proficiencyBonus)} · Speed: {heroDerived.movement.walk} ft</p>
      </div>
    </div>
  {/if}

  {#if client.activeCodex}
    <div
      class="cdrawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) client.activeCodex = null;
      }}
    >
      <div
        class="cdrawer"
        data-testid={`codex-drawer-${client.activeCodex}`}
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label={`${client.activeCodex} codex drawer`}
      >
        <header class="cdrawer__head">
          <h3>{client.activeCodex.toUpperCase()} CODEX</h3>
          <button type="button" class="cdrawer__close" onclick={() => (client.activeCodex = null)}>×</button>
        </header>
        <div class="cdrawer__body">
          {#if client.activeCodex === 'levels'}
            <p class="cdrawer__note">{hero?.identity.classLabel ?? 'Hero'} · Milestone / XP Progression</p>
            <button
              type="button"
              class="btn"
              data-tone="tempo"
              data-testid="open-level-up-btn"
              onclick={() => {
                client.activeCodex = null;
                client.levelUpOpen = true;
              }}
            >
              Open Level-Up Wizard
            </button>
          {:else if client.activeCodex === 'features' && hero}
            <ul class="codex-list">
              {#each hero.features as feat (feat.id)}
                <li>
                  <strong>{feat.name}</strong>
                  <span>{feat.brief || feat.source.label}</span>
                </li>
              {/each}
            </ul>
          {:else if client.activeCodex === 'journal'}
            <ul class="codex-list">
              {#each Object.values(client.campaignView?.worldMemory.quests ?? {}) as q (q.id)}
                <li>
                  <strong>{q.title}</strong>
                  <span>{q.summary}</span>
                </li>
              {/each}
            </ul>
          {:else if client.activeCodex === 'sheet' && hero}
            <p class="cdrawer__note">{hero.identity.name} · {hero.identity.race} · {hero.identity.alignment}</p>
            <button type="button" class="btn" onclick={() => client.exportCampaignJson()}>
              Export .campaign.json
            </button>
          {:else}
            <p class="cdrawer__note">Full {client.activeCodex} dossier ready for M6 expansion.</p>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if client.restOpen}
    <div
      class="cdrawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) client.restOpen = false;
      }}
    >
      <div
        class="cdrawer"
        data-testid="rest-ceremony"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label="Short and Long Rest Ceremony"
      >
        <header class="cdrawer__head">
          <h3>Rest Ceremony</h3>
          <button type="button" class="cdrawer__close" onclick={() => (client.restOpen = false)}>×</button>
        </header>
        <div class="cdrawer__body">
          <p class="cdrawer__note">Recover Hit Points, Hit Dice, and Short/Long Rest pools.</p>
          <div class="cdrawer__actions">
            <button type="button" class="btn" data-tone="heal" onclick={() => takeRest('short')}>Short Rest (1 hr)</button>
            <button type="button" class="btn" data-tone="arcane" onclick={() => takeRest('long')}>Long Rest (8 hr)</button>
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if client.levelUpOpen}
    <div
      class="cdrawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) client.levelUpOpen = false;
      }}
    >
      <div
        class="cdrawer"
        data-testid="level-up-wizard"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label="Level-Up Wizard"
      >
        <header class="cdrawer__head">
          <h3>Level-Up Wizard</h3>
          <button type="button" class="cdrawer__close" onclick={() => (client.levelUpOpen = false)}>×</button>
        </header>
        <div class="cdrawer__body">
          <p class="cdrawer__note">
            Current Build: <strong>{hero?.identity.classLabel ?? 'Lv 5 Hero'}</strong>.
            Advance class level, ASI/Feat, or spells when milestone granted.
          </p>
          <button type="button" class="btn" onclick={() => (client.levelUpOpen = false)}>Done</button>
        </div>
      </div>
    </div>
  {/if}
</main>

<style>
  .arena-root {
    position: relative;
    width: 100%;
    height: 100dvh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .stage {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  @media (max-width: 640px) {
    .stage {
      overflow-y: auto;
      overflow-x: hidden;
      padding-bottom: 6px;
    }
  }

  .cdrawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 54;
    background: var(--veil-1);
    display: grid;
    place-items: center;
    padding: 16px;
  }

  .cdrawer {
    width: min(560px, 100%);
    max-height: 82dvh;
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

  .cdrawer--split {
    position: fixed;
    top: 72px;
    left: 16px;
    z-index: 53;
    width: min(360px, calc(100vw - 32px));
  }

  .cdrawer__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1.5px solid var(--slab-3);
    padding-bottom: 8px;
  }

  .cdrawer__head h3 {
    font: 900 15px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .cdrawer__close {
    width: 28px;
    height: 28px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 16px/1 var(--font-m);
  }

  .cdrawer__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .cdrawer__note {
    font: 500 13px/1.4 var(--font-b);
    color: var(--cream-2);
  }

  .cdrawer__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .stat-pills {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .stat-pill {
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 2px;
    font: 700 12px/1.2 var(--font-m);
  }

  .stat-pill span {
    font-size: 11px;
    color: var(--signal-hot, var(--signal));
  }

  .codex-list {
    display: grid;
    gap: 6px;
  }

  .codex-list li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px;
    background: var(--slab-2);
    border-left: 3px solid var(--signal);
  }

  .codex-list strong {
    font: 800 12.5px/1.2 var(--font-d);
  }

  .codex-list span {
    font: 500 12px/1.3 var(--font-b);
    color: var(--cream-2);
  }
</style>
