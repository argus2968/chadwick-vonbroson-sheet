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
    if (!hero || !ceremony || ceremony.sides !== 20) return list;

    const luckyPool = hero.resources.find((r) => /lucky/i.test(r.id) || /lucky/i.test(r.name));
    const hasLucky = Boolean(luckyPool ? luckyPool.cur > 0 : hero.features.some((f) => /lucky/i.test(f.name)));
    if (hasLucky) {
      list.push({
        id: 'lucky',
        name: luckyPool ? `Lucky (${luckyPool.cur})` : 'Lucky',
        detail: '+1 d20, keep best',
        hotkey: 'U',
        tooltipKey: 'lucky-feat',
      });
    }

    const favPool = hero.resources.find((r) => /favored/i.test(r.id) || /favored/i.test(r.name));
    const hasFavored = Boolean(
      !ceremony.favoredUsed &&
        (favPool ? favPool.cur > 0 : hero.features.some((f) => /favored by the gods/i.test(f.name))),
    );
    if (hasFavored) {
      list.push({
        id: 'favored',
        name: favPool ? `Favored (${favPool.cur})` : 'Favored',
        detail: '+2d4 to Roll',
        tooltipKey: 'favored-by-gods',
      });
    }

    const cwPool = hero.resources.find((r) => /clockwork/i.test(r.id) || /clockwork/i.test(r.name));
    const hasClockwork = Boolean(
      !ceremony.clockworkUsed &&
        ceremony.isAttack &&
        (cwPool ? cwPool.cur > 0 : hero.items.some((i) => /clockwork amulet/i.test(i.name))),
    );
    if (hasClockwork) {
      list.push({
        id: 'clockwork',
        name: 'Clockwork',
        detail: 'Treat d20 as 10',
        tooltipKey: 'clockwork-amulet',
      });
    }

    if (hero.vitals.inspiration) {
      list.push({
        id: 'inspiration',
        name: 'Inspiration',
        detail: '+1 d20 Advantage',
        tooltipKey: 'inspiration-rule',
      });
    }
    return list;
  });

  function handleFateTrigger(id: FateId, el: HTMLElement): void {
    if (!ceremony) return;
    if (id === 'lucky') {
      void client.applyLuckyToRoll(el);
    } else if (id === 'favored') {
      void client.applyFavoredToRoll(el);
    } else if (id === 'clockwork') {
      void client.applyClockworkToRoll(el);
    } else {
      void client.applyInspirationToRoll(el);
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

  const keptIdx = $derived.by(() => {
    if (!ceremony) return 0;
    if (typeof ceremony.keptIndex === 'number' && ceremony.keptIndex >= 0 && ceremony.keptIndex < ceremony.d20s.length) {
      return ceremony.keptIndex;
    }
    return Math.max(0, ceremony.d20s.indexOf(ceremony.keptD20));
  });
</script>

{#if ceremony}
  <div class="rceremony" aria-live="polite">
    {#if ceremony.rollReasons && ceremony.rollReasons.length > 0}
      <div class="rceremony__straps">
        {#each ceremony.rollReasons as r (r)}
          <span>{r}</span>
        {/each}
      </div>
    {/if}

    <div class="rceremony__panel">
      <div class="rceremony__dice-col">
        <StageDie
          role="primary"
          size="lg"
          sides={ceremony.sides}
          value={ceremony.keptD20}
          natural={ceremony.sides === 20 ? (ceremony.keptD20 === 20 ? 'high' : ceremony.keptD20 === 1 ? 'low' : undefined) : undefined}
          getPrefs={() => client.graphicsPrefs}
        />

        {#if ceremony.d20s.length > 1}
          <div class="rceremony__pool" aria-label="Rolled dice pool">
            {#each ceremony.d20s as dieVal, i (i)}
              <span class="rceremony__pdie" data-kept={i === keptIdx ? 'true' : 'false'}>
                {dieVal}
              </span>
            {/each}
            {#if ceremony.rollMode && ceremony.rollMode !== 'normal'}
              <em class="rceremony__pmode">
                {ceremony.rollMode === 'elven-accuracy' ? '3d20↑' : ceremony.rollMode === 'advantage' ? '2d20↑' : ceremony.rollMode === 'disadvantage' ? '2d20↓' : 'FLAT 10'}
              </em>
            {/if}
          </div>
        {/if}
      </div>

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

        <!-- Interactive 5e Follow-Up Action Plates: Sneak Attack, Blade Riders, Unknown AC, Override -->
        <div class="rceremony__actions">
          {#if ceremony.isAttack && (ceremony.verdict === 'hit' || ceremony.verdict === 'crit') && ceremony.sneakEligible && !ceremony.sneakApplied && (ceremony.sneakDice ?? 0) > 0}
            <button
              type="button"
              class="btn rceremony__act"
              data-tone="tempo"
              onclick={(e) => void client.triggerSneakOrRider('sneak', e.currentTarget as HTMLElement)}
            >
              +{ceremony.verdict === 'crit' ? (ceremony.sneakDice ?? 3) * 2 : ceremony.sneakDice}d6 Sneak Attack
            </button>
          {/if}

          {#if ceremony.isAttack && (ceremony.verdict === 'hit' || ceremony.verdict === 'crit') && ceremony.riderLabel && !ceremony.riderApplied}
            <button
              type="button"
              class="btn rceremony__act"
              data-tone="arcane"
              onclick={(e) => void client.triggerSneakOrRider('rider', e.currentTarget as HTMLElement)}
            >
              {ceremony.riderLabel}
            </button>
          {/if}

          {#if ceremony.isAttack && ceremony.targetId && ceremony.targetAc === undefined && ceremony.verdict === 'pending'}
            <button
              type="button"
              class="btn rceremony__act"
              data-tone="heal"
              onclick={() => {
                if (ceremony.targetId) client.recordAcObservation(ceremony.targetId, ceremony.total, true);
                client.rollCeremony = { ...ceremony, verdict: 'hit', stampText: 'HIT', canRollDamageAnyway: false };
              }}
            >
              Mark Hit (AC ≤ {ceremony.total})
            </button>
            <button
              type="button"
              class="btn rceremony__act"
              data-tone="offence"
              onclick={() => {
                if (ceremony.targetId) client.recordAcObservation(ceremony.targetId, ceremony.total, false);
                client.rollCeremony = { ...ceremony, verdict: 'miss', stampText: 'MISS', canRollDamageAnyway: true };
              }}
            >
              Mark Miss (AC &gt; {ceremony.total})
            </button>
          {/if}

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
    </div>

    {#if availableFates.length > 0}
      <div class="rceremony__fates">
        <FateTriggers items={availableFates} ontrigger={handleFateTrigger} />
      </div>
    {/if}
  </div>
{/if}

{#if client.dicePadOpen}
  <div class="dpad" data-testid="dice-pad-dialog" role="dialog" aria-label="Manual Dice Pad">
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
      <button type="button" class="dpad__close" aria-label="Close Dice Pad" onclick={() => (client.dicePadOpen = false)}>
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
    left: 46%;
    top: 43%;
    transform: translate(-50%, -50%);
    z-index: 26;
    max-width: min(400px, calc(100vw - 24px));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .rceremony__straps {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 5px;
  }

  .rceremony__straps span {
    padding: 3px 8px;
    background: color-mix(in srgb, var(--slab) 94%, transparent);
    border: 1.5px solid var(--signal);
    color: var(--signal-hot, var(--cream));
    font: 800 11px/1.1 var(--font-m);
    box-shadow: var(--shadow-hard-sm);
  }

  .rceremony__panel {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    border: 2px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    pointer-events: auto;
  }

  .rceremony__dice-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .rceremony__panel :global(.sdie[data-die-role='primary']) {
    width: clamp(110px, 8.5vw, 128px) !important;
    height: clamp(110px, 8.5vw, 128px) !important;
  }

  .rceremony__pool {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px 6px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
  }

  .rceremony__pdie {
    min-width: 24px;
    padding: 2px 5px;
    text-align: center;
    font: 900 12px/1 var(--font-m);
    border: 1px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    text-decoration: line-through;
    opacity: 0.56;
  }

  .rceremony__pdie[data-kept='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
    text-decoration: none;
    opacity: 1;
  }

  .rceremony__pmode {
    font: 800 11px/1 var(--font-m);
    font-style: normal;
    color: var(--signal-hot, var(--signal));
    padding-left: 3px;
  }

  .rceremony__readout {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 170px;
    max-width: 250px;
    padding-right: 10px;
  }

  .rceremony__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .rceremony__act,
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
    cursor: pointer;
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
    cursor: pointer;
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
    cursor: pointer;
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
    .rceremony__panel {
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
