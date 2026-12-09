<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import FateTriggers, { type FateId, type FateTriggerItem } from '../../components/FateTriggers.svelte';
  import ModifierChips from '../../components/ModifierChips.svelte';
  import StageDie from '../../components/StageDie.svelte';
  import VerdictSeal from '../../components/VerdictSeal.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const ceremony = $derived(client.rollCeremony);
  const hero = $derived(client.activeHero);

  const availableFates = $derived.by<FateTriggerItem[]>(() => {
    const list: FateTriggerItem[] = [];
    if (!hero) return list;
    const hasLucky = hero.features.some((f) => /lucky/i.test(f.name)) || hero.resources.some((r) => /lucky/i.test(r.name));
    if (hasLucky) {
      list.push({
        id: 'lucky',
        name: 'Lucky',
        detail: 'Reroll d20',
        hotkey: 'L',
        tooltipKey: 'lucky-feat',
      });
    }
    if (hero.vitals.inspiration) {
      list.push({
        id: 'inspiration',
        name: 'Inspiration',
        detail: 'Grant Advantage',
        tooltipKey: 'inspiration-rule',
      });
    }
    const hasFavored = hero.features.some((f) => /favored by the gods/i.test(f.name));
    if (hasFavored) {
      list.push({
        id: 'favored',
        name: 'Favored',
        detail: '+2d4 to Roll',
        tooltipKey: 'favored-by-gods',
      });
    }
    return list;
  });

  function handleFateTrigger(id: FateId, el: HTMLElement): void {
    if (!ceremony) return;
    sfx('coin');
    if (id === 'lucky') {
      client.rollManualDie(20, ceremony.bonus, `${ceremony.label} (Lucky)`, el);
    } else if (id === 'favored') {
      const b = Math.floor(Math.random() * 4) + 1 + Math.floor(Math.random() * 4) + 1;
      client.rollCeremony = {
        ...ceremony,
        total: ceremony.total + b,
        chips: [...ceremony.chips, { id: 'favored-2d4', label: 'Favored', value: b, tone: 'add' }],
        verdict: 'hit',
        stampText: `FAVORED +${b}`,
        canRollDamageAnyway: false,
      };
    } else {
      client.localAdvActive = true;
      client.rollManualDie(20, ceremony.bonus, `${ceremony.label} (Insp)`, el);
    }
  }

  const sealTone = $derived<'good' | 'bad' | 'plain'>(
    !ceremony
      ? 'plain'
      : ceremony.verdict === 'hit' || ceremony.verdict === 'crit' || ceremony.verdict === 'save-pass'
        ? 'good'
        : ceremony.verdict === 'miss' || ceremony.verdict === 'nat1' || ceremony.verdict === 'save-fail'
          ? 'bad'
          : 'plain',
  );
</script>

{#if ceremony}
  <div class="rceremony" aria-live="polite">
    <div class="rceremony__row">
      <StageDie
        role="primary"
        size="lg"
        sides={ceremony.sides}
        value={ceremony.keptD20}
        natural={ceremony.keptD20 === 20 ? 'high' : ceremony.keptD20 === 1 ? 'low' : undefined}
        getPrefs={() => client.graphicsPrefs}
      />

      <div class="rceremony__readout">
        <button
          type="button"
          class="rceremony__close"
          aria-label="Clear roll stage"
          onclick={() => {
            sfx('click');
            client.rollCeremony = null;
          }}
        >
          ×
        </button>

        <ModifierChips chips={ceremony.chips} />
        <VerdictSeal
          total={ceremony.total}
          label={ceremony.label}
          verdict={ceremony.verdict}
          stampText={ceremony.stampText}
          sub={ceremony.subText}
          tone={sealTone}
        />

        {#if ceremony.canRollDamageAnyway}
          <button
            type="button"
            class="btn rceremony__override"
            data-tone="offence"
            data-testid="roll-damage-anyway-btn"
            onclick={(e) => {
              sfx('slash');
              void client.rollDamageAnyway(e.currentTarget as HTMLElement);
            }}
          >
            Roll Damage Anyway
          </button>
        {/if}
      </div>
    </div>

    {#if availableFates.length > 0}
      <div class="rceremony__fates">
        <FateTriggers items={availableFates} ontrigger={handleFateTrigger} />
      </div>
    {/if}
  </div>
{/if}

{#if client.dicePadOpen}
  <div
    class="dpad"
    data-testid="dice-pad-dialog"
    role="dialog"
    aria-label="Manual Dice Pad"
  >
    <header class="dpad__head">
      <strong>Dice Pad [P]</strong>
      <button
        type="button"
        class="dpad__fast"
        role="switch"
        aria-checked={client.fastMode}
        data-testid="fast-mode-toggle"
        onclick={() => {
          sfx('click');
          client.setFastMode(!client.fastMode);
        }}
      >
        Fast Mode: {client.fastMode ? 'ON' : 'OFF'}
      </button>
      <button
        type="button"
        class="dpad__close"
        aria-label="Close Dice Pad"
        onclick={() => (client.dicePadOpen = false)}
      >
        ×
      </button>
    </header>

    <div class="dpad__grid">
      {#each [4, 6, 8, 10, 12, 20, 100] as sides (sides)}
        <button
          type="button"
          class="btn"
          data-tone={sides === 20 ? 'tempo' : 'ink'}
          onclick={(e) => client.rollManualDie(sides, 0, `d${sides}`, e.currentTarget as HTMLElement)}
        >
          d{sides}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .rceremony {
    position: fixed;
    left: 43.7%;
    top: 41%;
    transform: translate(-50%, -50%);
    z-index: 24;
    max-width: min(278px, calc(100vw - 24px));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .rceremony__row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    pointer-events: none;
  }

  .rceremony__row :global(.sdie),
  .rceremony__row :global(.mchip),
  .rceremony__readout :global([data-testid='verdict-crest']) {
    pointer-events: auto;
  }

  .rceremony__row :global(.sdie[data-die-role='primary']) {
    width: clamp(108px, 8vw, 124px) !important;
    height: clamp(108px, 8vw, 124px) !important;
  }

  .rceremony__readout {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    flex: 0 1 148px;
    min-width: 0;
    gap: 6px;
    max-width: 150px;
    padding-right: 8px;
    pointer-events: none;
  }

  .rceremony__override {
    pointer-events: auto;
  }

  .rceremony__fates {
    pointer-events: auto;
  }

  .rceremony__fates :global([data-testid='fate-trigger']) {
    box-shadow: 0 0 10px color-mix(in srgb, var(--signal) 48%, transparent), var(--shadow-hard-sm);
    animation: fate-halo 1.6s ease-in-out infinite alternate;
  }

  @keyframes fate-halo {
    from {
      box-shadow: 0 0 6px color-mix(in srgb, var(--signal) 36%, transparent), var(--shadow-hard-sm);
      transform: translateY(0);
    }
    to {
      box-shadow: 0 0 14px color-mix(in srgb, var(--signal-hot, var(--signal)) 72%, transparent), var(--shadow-hard-md);
      transform: translateY(-2px);
    }
  }

  .rceremony__close {
    position: absolute;
    top: -6px;
    right: -6px;
    z-index: 3;
    width: 24px;
    height: 24px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 700 15px/1 var(--font-m);
    pointer-events: auto;
  }

  :global(.sdie .sdie__kind) {
    font-size: 11px !important;
  }

  .dpad {
    position: fixed;
    right: 16px;
    top: 72px;
    z-index: 52;
    width: 268px;
    padding: 12px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .dpad__head {
    display: flex;
    align-items: center;
    gap: 6px;
    border-bottom: 1.5px solid var(--slab-3);
    padding-bottom: 6px;
  }

  .dpad__head strong {
    font: 900 12.5px/1 var(--font-d);
    text-transform: uppercase;
    margin-right: auto;
  }

  .dpad__fast {
    padding: 3px 7px;
    border: 1.5px solid var(--signal);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 11px/1 var(--font-m);
  }

  .dpad__fast[aria-checked='true'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  .dpad__close {
    width: 26px;
    height: 26px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 15px/1 var(--font-m);
  }

  .dpad__grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  @media (max-width: 640px) {
    .rceremony {
      left: 50%;
      top: 44%;
    }
    .rceremony__row {
      flex-direction: column;
      gap: 8px;
    }
    .dpad {
      right: 10px;
      left: 10px;
      width: auto;
    }
  }
</style>
