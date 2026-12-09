<script lang="ts">
  import { derivedOf, signed } from '@chadwick/core';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const hd = $derived(hero ? derivedOf(hero) : null);

  let page = $state<1 | 2 | 3 | 4>(1);
</script>

<div class="psheet">
  <header class="psheet__bar">
    <div class="psheet__pages" role="tablist" aria-label="4-page character sheet">
      {#each [1, 2, 3, 4] as p (p)}
        <button type="button" role="tab" class="psheet__tab" aria-selected={page === p} onclick={() => (page = p as 1 | 2 | 3 | 4)}>
          Page {p}
        </button>
      {/each}
    </div>

    <div class="psheet__acts">
      <button type="button" class="btn" data-size="sm" onclick={() => window.print()}>Print / PDF</button>
      <button type="button" class="btn" data-size="sm" data-tone="tempo" onclick={() => client.exportCampaignJson()}>
        Export JSON
      </button>
    </div>
  </header>

  {#if hero && hd}
    {#if page === 1}
      <div class="psheet__grid">
        <div class="psheet__box">
          <strong>Identity &amp; Vitals</strong>
          <p>{hero.identity.name} · {hero.identity.race} · {hero.identity.classLabel}</p>
          <p>AC {hd.ac.total.total} ({hd.ac.formula}) · HP {hero.vitals.hp}/{hd.hp.effectiveMax} · Init {signed(hd.initiative.bonus.total)}</p>
          <p>Proficiency Bonus {signed(hd.proficiencyBonus)} · Passive Perc {hd.passives.perception.total}</p>
        </div>
        <div class="psheet__box">
          <strong>Abilities &amp; Saving Throws</strong>
          <div class="psheet__abs">
            {#each ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as ab (ab)}
              {@const a = hd.abilities[ab as keyof typeof hd.abilities]}
              {@const s = hd.saves[ab as keyof typeof hd.saves]}
              <span>{ab}: <b>{a.score}</b> ({signed(a.mod)} · Save {signed(s.bonus.total)})</span>
            {/each}
          </div>
        </div>
        <div class="psheet__box">
          <strong>Skills</strong>
          <div class="psheet__skills">
            {#each Object.values(hd.skills) as sk (sk.skill)}
              <span>{sk.name}: <b>{signed(sk.bonus.total)}</b></span>
            {/each}
          </div>
        </div>
      </div>
    {:else if page === 2}
      <div class="psheet__grid">
        <div class="psheet__box">
          <strong>Features &amp; Traits ({hero.features.length})</strong>
          <ul>
            {#each hero.features as feat (feat.id)}
              <li><b>{feat.name}</b> ({feat.source.label}): {feat.brief || feat.detail}</li>
            {/each}
          </ul>
        </div>
        <div class="psheet__box">
          <strong>Proficiencies &amp; Languages</strong>
          <p>Armor: {hero.proficiencies.armor.join(', ') || 'None'}</p>
          <p>Weapons: {hero.proficiencies.weapons.join(', ') || 'None'}</p>
          <p>Languages: {hero.proficiencies.languages.join(', ') || 'Common'}</p>
        </div>
      </div>
    {:else if page === 3}
      <div class="psheet__grid">
        <div class="psheet__box">
          <strong>Equipment &amp; Encumbrance ({hd.load.carried.toFixed(0)}/{hd.load.capacity} lb · {hd.load.totalGp.toFixed(0)} gp)</strong>
          <ul>
            {#each hero.items as item (item.id)}
              <li>
                <b>{item.name}</b>{item.qty > 1 ? ` ×${item.qty}` : ''}
                {' — '}{'slot' in item.loc ? `Equipped (${item.loc.slot})` : 'Carried'}
              </li>
            {/each}
          </ul>
        </div>
      </div>
    {:else}
      <div class="psheet__grid">
        <div class="psheet__box">
          <strong>Spellcasting (DC {hd.spellcasting.saveDc.total} · {signed(hd.spellcasting.attackBonus.total)})</strong>
          <ul>
            {#each hero.spells as sp (sp.id)}
              <li><b>{sp.name}</b> ({sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`}): {sp.brief || sp.meta}</li>
            {/each}
            {#if hero.spells.length === 0}
              <li>No spell list prepared.</li>
            {/if}
          </ul>
        </div>
        <div class="psheet__box">
          <strong>Background &amp; Roleplay</strong>
          <p>Alignment: {hero.identity.alignment} · Background: {hero.identity.background}</p>
          {#if hero.identity.roleplay?.personality}<p>Trait: {hero.identity.roleplay.personality}</p>{/if}
          {#if hero.identity.roleplay?.ideals}<p>Ideal: {hero.identity.roleplay.ideals}</p>{/if}
          {#if hero.identity.roleplay?.bonds}<p>Bond: {hero.identity.roleplay.bonds}</p>{/if}
          {#if hero.identity.roleplay?.flaws}<p>Flaw: {hero.identity.roleplay.flaws}</p>{/if}
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .psheet {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .psheet__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .psheet__pages,
  .psheet__acts {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .psheet__tab {
    padding: 4px 9px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .psheet__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .psheet__grid {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .psheet__box {
    padding: 10px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .psheet__box strong {
    font: 900 12.5px/1.15 var(--font-d);
    text-transform: uppercase;
    color: var(--signal-hot, var(--signal));
  }

  .psheet__box p,
  .psheet__box li {
    font: 500 12px/1.35 var(--font-b);
    color: var(--cream-2);
  }

  .psheet__abs,
  .psheet__skills {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 4px 8px;
    font: 600 11.5px/1.25 var(--font-m);
    color: var(--cream-2);
  }

  .psheet__abs b,
  .psheet__skills b {
    color: var(--cream);
  }
</style>
