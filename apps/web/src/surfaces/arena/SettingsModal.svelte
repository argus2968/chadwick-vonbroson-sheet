<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { getTheme, setTheme } from '../../lib/theme.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const currentTheme = $derived(getTheme());
  const maxHpRuleOn = $derived(Boolean(hero?.settings?.houseRules?.maxHpPerLevel));

  async function toggleMaxHpRule(): Promise<void> {
    if (!hero) return;
    sfx('click');
    const next = !maxHpRuleOn;
    await client.updateActiveHero({
      ...hero,
      settings: {
        ...hero.settings,
        houseRules: { ...hero.settings.houseRules, maxHpPerLevel: next },
      },
    });
  }

  async function setAcMisc(val: number): Promise<void> {
    if (!hero) return;
    const clamped = Math.max(-10, Math.min(15, Math.round(val) || 0));
    await client.updateActiveHero({
      ...hero,
      settings: {
        ...hero.settings,
        manual: { ...hero.settings.manual, acMisc: clamped },
      },
    });
  }
</script>

{#if client.settingsModalOpen}
  <div
    class="smod-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) client.settingsModalOpen = false;
    }}
  >
    <div
      class="smod"
      data-testid="settings-modal"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="Table and Character Settings"
    >
      <header class="smod__head">
        <div>
          <span class="smod__kicker">TABLE ENGINE &amp; CRAFT</span>
          <h3>Settings &amp; House Rules</h3>
        </div>
        <button
          type="button"
          class="smod__close"
          aria-label="Close settings"
          onclick={() => {
            sfx('click');
            client.settingsModalOpen = false;
          }}
        >
          ×
        </button>
      </header>

      <div class="smod__sec">
        <strong>Visual Theme</strong>
        <div class="smod__themes">
          {#each ['dark', 'grimoire', 'paper', 'vellum'] as th (th)}
            <button
              type="button"
              class="smod__pill"
              data-active={currentTheme === th ? 'true' : 'false'}
              onclick={() => {
                sfx('click');
                setTheme(th as 'dark' | 'grimoire' | 'paper' | 'vellum');
              }}
            >
              {th.toUpperCase()}
            </button>
          {/each}
        </div>
      </div>

      <div class="smod__sec">
        <strong>Dice &amp; Choreography Speed</strong>
        <div class="smod__row">
          <span>Fast Roll Mode (snappy 3D dice settle)</span>
          <button
            type="button"
            class="smod__pill"
            data-active={client.fastMode ? 'true' : 'false'}
            onclick={() => {
              sfx('click');
              client.setFastMode(!client.fastMode);
            }}
          >
            {client.fastMode ? 'FAST' : 'CINEMATIC'}
          </button>
        </div>
      </div>

      {#if hero}
        <div class="smod__sec">
          <strong>2014 5e House Rules &amp; Overrides ({hero.identity.name})</strong>
          <div class="smod__row">
            <span>Max HP per Level (fixed max hit die at each level)</span>
            <button
              type="button"
              class="smod__pill"
              data-active={maxHpRuleOn ? 'true' : 'false'}
              onclick={() => void toggleMaxHpRule()}
            >
              {maxHpRuleOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div class="smod__row">
            <span>Manual AC Misc Modifier (blessings / table buffs)</span>
            <input
              type="number"
              class="smod__num"
              min="-10"
              max="15"
              value={hero.settings?.manual?.acMisc ?? 0}
              onchange={(e) => void setAcMisc(Number((e.currentTarget as HTMLInputElement).value))}
            />
          </div>
        </div>
      {/if}

      <div class="smod__sec">
        <strong>Backup &amp; Portability</strong>
        <div class="smod__actions">
          <button
            type="button"
            class="btn"
            data-tone="tempo"
            onclick={() => {
              sfx('click');
              client.exportCampaignJson();
            }}
          >
            Export .campaign.json
          </button>
          <button
            type="button"
            class="btn"
            onclick={() => {
              sfx('click');
              client.settingsModalOpen = false;
              client.activeCodex = 'sheet';
            }}
          >
            Open Printable Sheet [C]
          </button>
          <button
            type="button"
            class="btn"
            onclick={() => {
              sfx('click');
              client.settingsModalOpen = false;
              client.openLobby();
            }}
          >
            Return to Title Lobby
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .smod-backdrop {
    position: fixed;
    inset: 0;
    z-index: 64;
    background: color-mix(in srgb, var(--ink-hard) 68%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .smod {
    width: min(560px, 95vw);
    max-height: 86dvh;
    overflow: auto;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .smod__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1.5px solid var(--slab-3);
    padding-bottom: 10px;
  }

  .smod__kicker {
    display: block;
    font: 800 11px/1 var(--font-m);
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .smod__head h3 {
    margin: 3px 0 0;
    font: 900 17px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .smod__close {
    width: 32px;
    height: 32px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 18px/1 var(--font-m);
    cursor: pointer;
  }

  .smod__sec {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
  }

  .smod__sec > strong {
    font: 900 12px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--signal-hot, var(--signal));
  }

  .smod__themes {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  .smod__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font: 600 12.5px/1.3 var(--font-b);
  }

  .smod__pill {
    padding: 6px 12px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 800 11.5px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    cursor: pointer;
  }

  .smod__pill[data-active='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .smod__num {
    width: 64px;
    padding: 4px 8px;
    border: 1.5px solid var(--frame-metal);
    background: var(--slab);
    color: var(--cream);
    font: 800 13px/1 var(--font-m);
    text-align: center;
  }

  .smod__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
