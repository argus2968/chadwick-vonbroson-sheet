<script lang="ts">
  import { ABILITY_KEYS, signed } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const mount = $derived(hero?.mount ?? null);
  let hpDelta = $state(10);

  const hpCur = $derived(mount ? Math.min(mount.maxHp, mount.hp) : 0);
  const riding = $derived(client.mountRidingLocal || hero?.movement.mode === 'mount');
  const atkDamageText = $derived.by(() => {
    if (!mount?.attack) return '2d6+4';
    const dice = mount.attack.damage.map((d) => `${d.count}d${d.sides}`).join('+');
    return `${dice}${mount.attack.flat ? signed(mount.attack.flat) : ''}`;
  });
</script>

{#if mount}
  <section class="mcard" data-open={client.mountCardOpen ? 'true' : 'false'} aria-label={`${mount.name} mount card`}>
    <button
      type="button"
      class="mcard__bar"
      aria-expanded={client.mountCardOpen}
      onclick={() => {
        sfx('click');
        client.mountCardOpen = !client.mountCardOpen;
      }}
    >
      <span class="mcard__wing" aria-hidden="true">✦</span>
      <span class="mcard__id">
        <strong>{mount.name}</strong>
        <small>{hpCur <= 0 ? 'Down' : riding ? 'Mounted · 90 ft fly' : 'At your side'}</small>
      </span>
      <span class="mcard__stat">HP <b>{hpCur}/{mount.maxHp}</b></span>
      <span class="mcard__stat">AC <b>{mount.ac}</b></span>
      <span class="mcard__chev">{client.mountCardOpen ? '▲' : '▼'}</span>
    </button>

    {#if client.mountCardOpen}
      <div class="mcard__body">
        <div class="mcard__hp-row">
          <input
            type="number"
            class="mcard__num"
            min="1"
            max="200"
            aria-label="Mount HP delta"
            bind:value={hpDelta}
          />
          <button
            type="button"
            class="mcard__btn mcard__btn--dmg"
            onclick={() => void client.mutateMount({ hp: hpCur - (Number(hpDelta) || 1) })}
          >
            DMG
          </button>
          <button
            type="button"
            class="mcard__btn mcard__btn--heal"
            onclick={() => void client.mutateMount({ hp: hpCur + (Number(hpDelta) || 1) })}
          >
            HEAL
          </button>
          <button
            type="button"
            class="mcard__btn"
            data-active={riding ? 'true' : 'false'}
            onclick={() => void client.mutateMount({ riding: !riding })}
          >
            {riding ? 'Dismount' : 'Mount'}
          </button>
        </div>

        <button
          type="button"
          class="mcard__atk"
          onclick={(e) => client.rollMountAttack(e.currentTarget as HTMLElement)}
        >
          <strong>{mount.attack?.name ?? 'Hooves'}</strong>
          <span>{signed(mount.attack?.toHit ?? 6)} to hit · {atkDamageText}</span>
        </button>

        {#if mount.saves}
          <div class="mcard__saves">
            {#each ABILITY_KEYS as ab (ab)}
              {@const sv = mount.saves[ab] ?? 0}
              <button
                type="button"
                class="mcard__save"
                onclick={(e) => client.rollMountSave(ab, e.currentTarget as HTMLElement)}
              >
                <span>{ab}</span>
                <b>{signed(sv)}</b>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .mcard {
    width: 100%;
    background: color-mix(in srgb, var(--slab) 94%, transparent);
    border: 1.5px solid color-mix(in srgb, var(--arcane-hot, var(--arcane)) 75%, var(--ink-hard));
    box-shadow: var(--shadow-hard-sm);
    color: var(--cream);
  }

  .mcard__bar {
    width: 100%;
    padding: 5px 8px;
    display: flex;
    align-items: center;
    gap: 6px;
    text-align: left;
    cursor: pointer;
    color: var(--cream);
  }

  .mcard__wing {
    color: var(--arcane-hot, var(--signal));
    font-size: 13px;
  }

  .mcard__id {
    display: flex;
    flex-direction: column;
    margin-right: auto;
    min-width: 0;
  }

  .mcard__id strong {
    font: 900 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .mcard__id small {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .mcard__stat {
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .mcard__stat b {
    color: var(--cream);
  }

  .mcard__chev {
    font: 700 11px/1 var(--font-m);
    color: var(--arcane-hot, var(--signal));
  }

  .mcard__body {
    padding: 6px 8px 8px;
    border-top: 1px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mcard__hp-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .mcard__num {
    width: 44px;
    padding: 3px 4px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11.5px/1 var(--font-m);
    text-align: center;
  }

  .mcard__btn {
    padding: 4px 6px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .mcard__btn--dmg {
    border-color: var(--offence);
    color: var(--verm-hot, var(--cream));
  }

  .mcard__btn--heal {
    border-color: var(--heal);
    color: var(--heal-hot, var(--cream));
  }

  .mcard__btn[data-active='true'] {
    background: var(--arcane);
    color: var(--on-arcane);
  }

  .mcard__atk {
    width: 100%;
    padding: 5px 8px;
    border: 1.5px solid var(--arcane);
    background: color-mix(in srgb, var(--arcane) 22%, var(--slab-2));
    color: var(--cream);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font: 700 11px/1.1 var(--font-m);
    cursor: pointer;
  }

  .mcard__atk strong {
    font: 900 11.5px/1 var(--font-d);
    text-transform: uppercase;
  }

  .mcard__saves {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 3px;
  }

  .mcard__save {
    padding: 3px 2px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    display: flex;
    flex-direction: column;
    align-items: center;
    font: 700 11px/1.05 var(--font-m);
    cursor: pointer;
  }

  .mcard__save span {
    color: var(--cream-2);
  }
</style>
