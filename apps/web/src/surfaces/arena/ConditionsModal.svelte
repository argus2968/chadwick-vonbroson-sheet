<script lang="ts">
  import type { ConditionId } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const activeConditions = $derived(new Set<ConditionId>(hero?.combat.conditions ?? []));
  const exhaustion = $derived(hero?.vitals.exhaustion ?? 0);

  const CONDITION_LIST: Array<{ id: ConditionId; label: string; effect: string }> = [
    { id: 'blinded', label: 'Blinded', effect: 'Auto-fail sight checks; your attacks have Disadv, attacks vs you have Adv.' },
    { id: 'charmed', label: 'Charmed', effect: "Can't attack charmer; charmer has Adv on social checks vs you." },
    { id: 'deafened', label: 'Deafened', effect: 'Auto-fail checks requiring hearing.' },
    { id: 'frightened', label: 'Frightened', effect: 'Disadv on checks & attacks while source is visible; cannot willingly move closer.' },
    { id: 'grappled', label: 'Grappled', effect: 'Speed becomes 0; ends if grappler is incapacitated.' },
    { id: 'incapacitated', label: 'Incapacitated', effect: 'Cannot take Actions or Reactions.' },
    { id: 'invisible', label: 'Invisible', effect: 'Unseen; your attacks have Adv, attacks vs you have Disadv.' },
    { id: 'paralyzed', label: 'Paralyzed', effect: 'Incapacitated, auto-fail STR/DEX saves, hits within 5 ft auto-Crit.' },
    { id: 'petrified', label: 'Petrified', effect: 'Turned to stone; resistance to all damage, immune to poison/disease.' },
    { id: 'poisoned', label: 'Poisoned', effect: 'Disadvantage on attack rolls and ability checks.' },
    { id: 'prone', label: 'Prone', effect: 'Disadv on attacks; melee vs you has Adv, ranged vs you has Disadv.' },
    { id: 'restrained', label: 'Restrained', effect: 'Speed 0, Disadv on attacks & DEX saves, attacks vs you have Adv.' },
    { id: 'stunned', label: 'Stunned', effect: 'Incapacitated, cannot move, auto-fail STR & DEX saves, attacks vs you have Adv.' },
    { id: 'unconscious', label: 'Unconscious', effect: 'Incapacitated, prone, drops held items, auto-fail STR/DEX, melee hits auto-Crit.' },
  ];

  const EXHAUSTION_LEVELS = [
    'None',
    '1 · Disadv on ability checks',
    '2 · Speed halved',
    '3 · Disadv on attacks & saves',
    '4 · HP max halved',
    '5 · Speed reduced to 0',
    '6 · Death',
  ] as const;
</script>

{#if client.conditionsModalOpen && hero}
  <div
    class="cmod-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) client.conditionsModalOpen = false;
    }}
  >
    <div
      class="cmod"
      data-testid="conditions-modal"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="Active Conditions and Exhaustion"
    >
      <header class="cmod__head">
        <div>
          <span class="cmod__kicker">2014 5E PHB APPENDIX A</span>
          <h3>Conditions &amp; Exhaustion · {hero.identity.name}</h3>
        </div>
        <button
          type="button"
          class="cmod__close"
          aria-label="Close conditions picker"
          onclick={() => {
            sfx('click');
            client.conditionsModalOpen = false;
          }}
        >
          ×
        </button>
      </header>

      <div class="cmod__exhaustion">
        <div class="cmod__ex-head">
          <strong>Exhaustion Level ({exhaustion}/6)</strong>
          <span>{EXHAUSTION_LEVELS[exhaustion] ?? 'None'}</span>
        </div>
        <div class="cmod__ex-steps">
          {#each [0, 1, 2, 3, 4, 5, 6] as lvl (lvl)}
            <button
              type="button"
              class="cmod__ex-btn"
              data-active={exhaustion === lvl ? 'true' : 'false'}
              data-danger={lvl >= 4 ? 'true' : undefined}
              onclick={() => void client.setHeroExhaustion(lvl)}
            >
              {lvl === 0 ? '0' : `Lv ${lvl}`}
            </button>
          {/each}
        </div>
      </div>

      <div class="cmod__grid">
        {#each CONDITION_LIST as c (c.id)}
          {@const on = activeConditions.has(c.id)}
          <button
            type="button"
            class="cmod__card"
            data-active={on ? 'true' : 'false'}
            aria-pressed={on}
            onclick={() => void client.toggleHeroCondition(c.id)}
          >
            <div class="cmod__card-top">
              <strong>{c.label}</strong>
              <span class="cmod__badge">{on ? 'ACTIVE' : 'OFF'}</span>
            </div>
            <p>{c.effect}</p>
          </button>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .cmod-backdrop {
    position: fixed;
    inset: 0;
    z-index: 64;
    background: color-mix(in srgb, var(--ink-hard) 68%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .cmod {
    width: min(760px, 96vw);
    max-height: 86dvh;
    overflow: auto;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .cmod__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1.5px solid var(--slab-3);
    padding-bottom: 10px;
  }

  .cmod__kicker {
    display: block;
    font: 800 11px/1 var(--font-m);
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .cmod__head h3 {
    margin: 3px 0 0;
    font: 900 17px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .cmod__close {
    width: 32px;
    height: 32px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 18px/1 var(--font-m);
    cursor: pointer;
  }

  .cmod__exhaustion {
    padding: 10px 12px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .cmod__ex-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font: 700 12px/1.2 var(--font-m);
  }

  .cmod__ex-head span {
    color: var(--signal-hot, var(--signal));
  }

  .cmod__ex-steps {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 6px;
  }

  .cmod__ex-btn {
    min-height: 32px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 800 11.5px/1 var(--font-m);
    cursor: pointer;
  }

  .cmod__ex-btn[data-active='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .cmod__ex-btn[data-active='true'][data-danger='true'] {
    background: var(--offence);
    color: var(--on-offence);
  }

  .cmod__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 8px;
  }

  .cmod__card {
    padding: 9px 10px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 4px;
    cursor: pointer;
    box-shadow: var(--shadow-hard-sm);
  }

  .cmod__card[data-active='true'] {
    border-color: var(--offence);
    background: color-mix(in srgb, var(--offence) 24%, var(--slab-2));
  }

  .cmod__card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .cmod__card-top strong {
    font: 900 12.5px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .cmod__badge {
    padding: 2px 6px;
    font: 800 11px/1 var(--font-m);
    background: var(--slab);
    color: var(--cream-2);
    border: 1px solid var(--slab-3);
  }

  .cmod__card[data-active='true'] .cmod__badge {
    background: var(--offence);
    color: var(--on-offence);
    border-color: var(--ink-hard);
  }

  .cmod__card p {
    margin: 0;
    font: 500 11.5px/1.3 var(--font-b);
    color: var(--cream-2);
  }
</style>
