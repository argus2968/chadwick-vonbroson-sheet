<script lang="ts">
  import { derivedOf, signed } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
    mode: 'explore' | 'social';
  }

  let { client, mode }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);
  const world = $derived(client.campaignView?.worldMemory);

  let marchingRank = $state<'Front' | 'Mid' | 'Rear'>('Front');
  let pace = $state<'Fast (-5 Perc)' | 'Normal' | 'Slow (Stealth)'>('Normal');

  const exploreSkills = $derived.by(() => {
    if (!heroDerived) return [];
    const want = new Set(['perception', 'investigation', 'stealth', 'acrobatics', 'athletics', 'survival']);
    return Object.values(heroDerived.skills).filter((s) => want.has(s.skill));
  });

  const socialSkills = $derived.by(() => {
    if (!heroDerived) return [];
    const want = new Set(['persuasion', 'deception', 'insight', 'intimidation', 'performance']);
    return Object.values(heroDerived.skills).filter((s) => want.has(s.skill));
  });

  const sensesText = $derived.by(() => {
    const list = heroDerived?.senses ?? [];
    if (list.length === 0) return 'Normal Sight (Bright/Dim Light)';
    return list.map((s) => `${s.sense} ${s.range} ft`).join(' · ');
  });

  const npcs = $derived(Object.values(world?.npcs ?? {}).slice(0, 4));
  const factions = $derived(Object.values(world?.factions ?? {}).slice(0, 4));
</script>

{#if mode === 'explore'}
  <section class="exsoc" data-testid="explore-mode-panel" aria-label="Exploration checks and travel watch">
    <div class="exsoc__head">
      <span class="exsoc__kicker">EXPLORATION · WATCH &amp; SENSES</span>
      <div class="exsoc__badges">
        <span>PASSIVE PERC <b>{heroDerived?.passives.perception.total ?? 10}</b></span>
        <span>INVEST <b>{heroDerived?.passives.investigation.total ?? 10}</b></span>
        <span>INSIGHT <b>{heroDerived?.passives.insight.total ?? 10}</b></span>
      </div>
    </div>

    <div class="exsoc__grid">
      <div class="exsoc__chip">
        <small>SENSES / LIGHT</small>
        <strong>{sensesText}</strong>
      </div>
      <div class="exsoc__chip">
        <small>SPEED &amp; EXHAUSTION</small>
        <strong>{heroDerived?.movement.walk ?? 30} ft{heroDerived?.movement.fly ? ` / Fly ${heroDerived.movement.fly} ft` : ''} · Exh {hero?.vitals.exhaustion ?? 0}</strong>
      </div>
      <div class="exsoc__chip">
        <small>MARCHING ORDER</small>
        <div class="exsoc__pills">
          {#each ['Front', 'Mid', 'Rear'] as rank (rank)}
            <button
              type="button"
              class="exsoc__pill"
              aria-pressed={marchingRank === rank}
              onclick={() => {
                sfx('click');
                marchingRank = rank as typeof marchingRank;
              }}
            >
              {rank}
            </button>
          {/each}
        </div>
      </div>
      <div class="exsoc__chip">
        <small>TRAVEL PACE</small>
        <div class="exsoc__pills">
          {#each ['Fast (-5 Perc)', 'Normal', 'Slow (Stealth)'] as p (p)}
            <button
              type="button"
              class="exsoc__pill"
              aria-pressed={pace === p}
              onclick={() => {
                sfx('click');
                pace = p as typeof pace;
              }}
            >
              {p}
            </button>
          {/each}
        </div>
      </div>
    </div>

    <div class="exsoc__rolls">
      {#each exploreSkills as sk (sk.skill)}
        <button
          type="button"
          class="btn"
          data-size="sm"
          onclick={(e) => client.rollManualDie(20, sk.bonus.total, sk.name, e.currentTarget as HTMLElement)}
        >
          {sk.name} {signed(sk.bonus.total)}
        </button>
      {/each}
    </div>
  </section>
{:else}
  <section class="exsoc" data-testid="social-mode-panel" aria-label="Social intrigue, bonds and reputation">
    <div class="exsoc__head">
      <span class="exsoc__kicker">SOCIAL · STANDING, BONDS &amp; TONGUES</span>
      <div class="exsoc__badges">
        <span>LANGUAGES: <b>{hero?.proficiencies.languages.join(', ') || 'Common'}</b></span>
      </div>
    </div>

    <div class="exsoc__grid">
      <div class="exsoc__chip">
        <small>BONDS &amp; IDEALS</small>
        <strong>{hero?.identity.roleplay?.bonds || hero?.identity.roleplay?.ideals || 'Party Oath & Reputation'}</strong>
      </div>

      {#if factions.length > 0}
        <div class="exsoc__chip">
          <small>FACTION STANDING</small>
          <div class="exsoc__rep">
            {#each factions as fac (fac.id)}
              <span>{fac.name}: <b>{fac.disposition}</b></span>
            {/each}
          </div>
        </div>
      {/if}

      {#if npcs.length > 0}
        <div class="exsoc__chip">
          <small>KNOWN NPC ATTITUDE</small>
          <div class="exsoc__rep">
            {#each npcs as npc (npc.id)}
              <span>{npc.name}: <b>{npc.disposition}</b></span>
            {/each}
          </div>
        </div>
      {/if}
    </div>

    <div class="exsoc__rolls">
      {#each socialSkills as sk (sk.skill)}
        <button
          type="button"
          class="btn"
          data-size="sm"
          onclick={(e) => client.rollManualDie(20, sk.bonus.total, sk.name, e.currentTarget as HTMLElement)}
        >
          {sk.name} {signed(sk.bonus.total)}
        </button>
      {/each}
    </div>
  </section>
{/if}

<style>
  .exsoc {
    pointer-events: auto;
    width: min(780px, 100%);
    padding: 8px 12px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-sm);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .exsoc__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .exsoc__kicker {
    font: 900 11px/1 var(--font-m);
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .exsoc__badges {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .exsoc__badges b {
    color: var(--cream);
  }

  .exsoc__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 6px;
  }

  .exsoc__chip {
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .exsoc__chip small {
    font: 800 11px/1 var(--font-m);
    color: var(--cream-3);
  }

  .exsoc__chip strong {
    font: 700 11.5px/1.25 var(--font-b);
    color: var(--cream);
  }

  .exsoc__pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .exsoc__pill {
    padding: 2px 6px;
    border: 1px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 700 11px/1.1 var(--font-d);
  }

  .exsoc__pill[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .exsoc__rep {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    font: 600 11px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  .exsoc__rep b {
    color: var(--signal-hot, var(--signal));
    text-transform: uppercase;
  }

  .exsoc__rolls {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
</style>
