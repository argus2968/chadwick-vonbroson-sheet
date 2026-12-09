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
  let shiftweaveOutfit = $state<number>(0);

  const OUTFITS = ['Waterdeep Noble', 'Harbor Dockhand', 'Guild Factor', 'Midnight Courier', 'Temple Acolyte'] as const;

  const hasShiftweave = $derived(Boolean(hero?.items.some((i) => /shiftweave/i.test(i.name))));
  const hasMasque = $derived(Boolean(hero?.items.some((i) => /masque/i.test(i.name))));

  const exploreSkills = $derived.by(() => {
    if (!heroDerived) return [];
    const want = new Set(['perception', 'investigation', 'stealth', 'acrobatics', 'athletics', 'survival', 'sleight-of-hand']);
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

  const npcs = $derived(Object.values(world?.npcs ?? {}).filter((n) => n.visibility !== 'gm').slice(0, 4));
  const factions = $derived(Object.values(world?.factions ?? {}).filter((f) => f.visibility !== 'gm').slice(0, 4));
</script>

{#if mode === 'explore'}
  <section class="exsoc" data-testid="explore-mode-panel" aria-label="Exploration checks and travel watch">
    <div class="exsoc__head">
      <span class="exsoc__kicker">EXPLORATION · WATCH, SENSES &amp; TOOLS</span>
      <div class="exsoc__badges">
        <span>PP <b>{heroDerived?.passives.perception.total ?? 10}</b></span>
        <span>PInv <b>{heroDerived?.passives.investigation.total ?? 10}</b></span>
        <span>PI <b>{heroDerived?.passives.insight.total ?? 10}</b></span>
      </div>
    </div>

    <div class="exsoc__grid">
      <div class="exsoc__chip">
        <small>SENSES &amp; DARKVISION</small>
        <strong>{sensesText}</strong>
      </div>
      <div class="exsoc__chip">
        <small>MOVEMENT &amp; EXHAUSTION</small>
        <strong>
          {heroDerived?.movement.walk ?? 30} ft
          {#if heroDerived?.movement.fly} · Fly {heroDerived.movement.fly} ft{/if}
          {#if hero?.mount} · {hero.mount.name} ({hero.mount.speed.fly} ft){/if}
          · Exh {hero?.vitals.exhaustion ?? 0}
        </strong>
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
          class="exsoc__skill-card"
          data-rank={sk.rank}
          onclick={(e) => void client.rollAbilityOrSkill('skill', sk.skill, sk.name, sk.bonus.total, e.currentTarget as HTMLElement)}
        >
          <span>{sk.name}{sk.rank === 2 ? ' ◆' : sk.rank === 1 ? ' ●' : ''}</span>
          <strong>{signed(sk.bonus.total)}</strong>
        </button>
      {/each}
      {#each (heroDerived?.tools ?? []).slice(0, 3) as tl (tl.id)}
        <button
          type="button"
          class="exsoc__skill-card exsoc__skill-card--tool"
          onclick={(e) => client.rollManualDie(20, tl.bonus.total, tl.name, e.currentTarget as HTMLElement)}
        >
          <span>⚒ {tl.name}</span>
          <strong>{signed(tl.bonus.total)}</strong>
        </button>
      {/each}
    </div>
  </section>
{:else}
  <section class="exsoc" data-testid="social-mode-panel" aria-label="Social intrigue, bonds and reputation">
    <div class="exsoc__head">
      <span class="exsoc__kicker">SOCIAL · INTRIGUE, DISGUISE &amp; STANDING</span>
      <div class="exsoc__badges">
        <span>TONGUES: <b>{hero?.proficiencies.languages.join(', ') || 'Common'}</b></span>
      </div>
    </div>

    <div class="exsoc__grid">
      <div class="exsoc__chip">
        <small>BONDS &amp; IDEALS</small>
        <strong>{hero?.identity.roleplay?.bonds || hero?.identity.roleplay?.ideals || 'Party Oath & Reputation'}</strong>
      </div>

      {#if hasShiftweave || hasMasque}
        <div class="exsoc__chip">
          <small>SHIFTWEAVE / MASQUE CHARM</small>
          <div class="exsoc__pills">
            {#each OUTFITS as outfit, idx (outfit)}
              <button
                type="button"
                class="exsoc__pill"
                aria-pressed={shiftweaveOutfit === idx}
                onclick={() => {
                  sfx('click');
                  shiftweaveOutfit = idx;
                }}
              >
                {outfit}
              </button>
            {/each}
          </div>
        </div>
      {/if}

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
          class="exsoc__skill-card"
          data-rank={sk.rank}
          onclick={(e) => void client.rollAbilityOrSkill('skill', sk.skill, sk.name, sk.bonus.total, e.currentTarget as HTMLElement)}
        >
          <span>{sk.name}{sk.rank === 2 ? ' ◆' : sk.rank === 1 ? ' ●' : ''}</span>
          <strong>{signed(sk.bonus.total)}</strong>
        </button>
      {/each}
    </div>
  </section>
{/if}

<style>
  .exsoc {
    pointer-events: auto;
    width: min(860px, 100%);
    padding: 10px 14px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--slab-2) 95%, transparent), color-mix(in srgb, var(--slab) 97%, transparent));
    color: var(--cream);
    border: 2px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .exsoc__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    border-bottom: 1px solid var(--slab-3);
    padding-bottom: 6px;
  }

  .exsoc__kicker {
    font: 900 11.5px/1 var(--font-m);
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
    grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
    gap: 7px;
  }

  .exsoc__chip {
    padding: 7px 9px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .exsoc__chip small {
    font: 800 11px/1 var(--font-m);
    color: var(--cream-3);
  }

  .exsoc__chip strong {
    font: 700 12px/1.25 var(--font-b);
    color: var(--cream);
  }

  .exsoc__pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .exsoc__pill {
    padding: 3px 7px;
    border: 1px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 700 11px/1.1 var(--font-d);
    cursor: pointer;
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
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
    gap: 6px;
  }

  .exsoc__skill-card {
    padding: 6px 9px;
    background: var(--slab-2);
    border: 1.5px solid var(--frame-metal, var(--slab-3));
    color: var(--cream);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    cursor: pointer;
    box-shadow: var(--shadow-hard-sm);
    transition: transform 80ms var(--ease);
  }

  .exsoc__skill-card:hover {
    transform: translateY(-2px);
    border-color: var(--signal);
  }

  .exsoc__skill-card[data-rank='2'] {
    border-color: var(--signal);
  }

  .exsoc__skill-card--tool {
    border-color: var(--arcane);
  }

  .exsoc__skill-card span {
    font: 800 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .exsoc__skill-card strong {
    font: 900 13px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }
</style>
