<script lang="ts">
  import type { MonsterStatblock } from '@chadwick/core';
  import { xpForCr } from '@chadwick/compendium';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
    onclose: () => void;
  }

  let { client, onclose }: Props = $props();

  let monsterName = $state('Harbor Ash-Wraith');
  let ac = $state(14);
  let hp = $state(45);
  let attackBonus = $state(5);
  let dpr = $state(16);
  let damageFormula = $state('2d8+4');
  let errorMsg = $state<string | null>(null);

  const estimatedCr = $derived.by(() => {
    const defCr = hp <= 6 ? 0.125 : hp <= 35 ? 0.5 : hp <= 70 ? 1 : hp <= 100 ? 2 : hp <= 130 ? 4 : Math.round(hp / 22);
    const offCr = dpr <= 6 ? 0.25 : dpr <= 14 ? 1 : dpr <= 20 ? 2 : dpr <= 32 ? 4 : Math.round(dpr / 7);
    const avg = (defCr + offCr) / 2;
    const acAdj = Math.round((ac - (13 + Math.floor(avg / 3))) / 2);
    const atkAdj = Math.round((attackBonus - (3 + Math.floor(avg / 2))) / 2);
    const final = Math.max(0.125, Math.round((avg + (acAdj + atkAdj) / 2) * 4) / 4);
    if (final >= 1) return Math.round(final);
    if (final >= 0.5) return 0.5;
    if (final >= 0.25) return 0.25;
    return 0.125;
  });

  const estimatedXp = $derived(xpForCr(estimatedCr));

  async function forgeAndSpawn(): Promise<void> {
    if (!monsterName.trim() || ac < 1 || hp < 1) {
      errorMsg = 'Monster requires a valid name, AC >= 1, and HP >= 1.';
      return;
    }
    errorMsg = null;
    sfx('card-play');
    const slug = monsterName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'homebrew-foe';
    const statblock: MonsterStatblock = {
      id: `hb-${slug}`,
      name: monsterName.trim(),
      size: 'medium',
      creatureType: 'monstrosity',
      source: 'Homebrew Forge',
      cr: estimatedCr,
      xp: estimatedXp,
      ac,
      hp,
      speed: { walk: 30 },
      abilities: { STR: 14, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 10 },
      actions: [
        {
          id: 'hb-strike',
          name: 'Forged Strike',
          kind: 'melee',
          toHit: attackBonus,
          reachFt: 5,
          damage: [{ formula: damageFormula.trim() || '1d8+3', damageType: 'slashing', doublesOnCrit: true }],
          description: `Melee Attack: +${attackBonus} to hit, reach 5 ft.`,
        },
      ],
    };

    await client.dispatch({
      type: 'homebrew:record_upsert',
      packId: client.campaignView?.homebrewPackId ?? 'hb-campaign',
      entryKind: 'monster',
      entryId: statblock.id,
      entryName: statblock.name,
    });
    await client.dispatch({
      type: 'encounter:spawn',
      statblock,
      count: 1,
      rollInitiative: true,
    });
    onclose();
  }
</script>

<div class="dmd-backdrop">
  <button type="button" class="dmd-backdrop-btn" aria-label="Close Homebrew Forge Drawer" onclick={onclose}></button>
  <div
    class="dmd-drawer"
    data-testid="dm-homebrew-forge-drawer"
    role="dialog"
    tabindex="-1"
    aria-modal="true"
    aria-label="Visual Homebrew Forge"
    onkeydown={(e) => e.key === 'Escape' && onclose()}
  >
    <header class="dmd-drawer__head">
      <strong>Visual Homebrew Forge</strong>
      <button type="button" class="dmd-drawer__close" aria-label="Close Homebrew Forge Drawer" onclick={onclose}>×</button>
    </header>

    <div class="dmd-drawer__body">
      <div class="hb-meter" data-testid="dm-homebrew-cr-meter" role="status">
        <div>
          <span class="hb-meter__kicker">LIVE DMG CR METER</span>
          <strong>CR {estimatedCr} · {estimatedXp.toLocaleString('en-US')} XP</strong>
        </div>
        <div class="hb-meter__bar">
          <div class="hb-meter__fill" style:width={`${Math.min(100, Math.max(8, estimatedCr * 8))}%`}></div>
        </div>
      </div>

      <label class="hb-field">
        <span>Creature Name</span>
        <input type="text" class="field" bind:value={monsterName} />
      </label>

      <div class="hb-grid">
        <label class="hb-field">
          <span>Armor Class</span>
          <input type="number" min={1} max={30} class="field" bind:value={ac} />
        </label>
        <label class="hb-field">
          <span>Hit Points</span>
          <input type="number" min={1} max={999} class="field" bind:value={hp} />
        </label>
        <label class="hb-field">
          <span>To-Hit Bonus</span>
          <input type="number" min={-5} max={20} class="field" bind:value={attackBonus} />
        </label>
        <label class="hb-field">
          <span>Est. DPR</span>
          <input type="number" min={1} max={300} class="field" bind:value={dpr} />
        </label>
      </div>

      <label class="hb-field">
        <span>Primary Damage Formula</span>
        <input type="text" class="field" bind:value={damageFormula} placeholder="2d8+4" />
      </label>

      {#if errorMsg}
        <p class="hb-err" role="alert">{errorMsg}</p>
      {/if}

      <button type="button" class="btn" data-tone="heal" onclick={forgeAndSpawn}>
        Forge &amp; Spawn to War Table
      </button>
    </div>
  </div>
</div>

<style>
  .dmd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(5, 6, 12, 0.62);
    display: flex;
    justify-content: flex-end;
    padding: 12px;
  }

  .dmd-backdrop-btn {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: default;
  }

  .dmd-drawer {
    position: relative;
    z-index: 1;
    width: min(460px, 100%);
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
  }

  .dmd-drawer__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: var(--slab-2);
    border-bottom: 2px solid var(--slab-3);
  }

  .dmd-drawer__head strong {
    font: 900 14px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dmd-drawer__close {
    width: 30px;
    height: 30px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 800 18px/1 var(--font-m);
  }

  .dmd-drawer__body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .hb-meter {
    padding: 10px 12px;
    background: var(--slab-2);
    border: 2px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hb-meter__kicker {
    display: block;
    font: 800 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .hb-meter strong {
    font: 900 15px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .hb-meter__bar {
    height: 8px;
    background: var(--slab-3);
    border: 1px solid var(--ink-hard);
  }

  .hb-meter__fill {
    height: 100%;
    background: var(--heal);
  }

  .hb-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }

  .hb-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 700 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--cream-2);
  }

  .hb-field .field {
    height: 30px;
    background: var(--slab-2);
    color: var(--cream);
  }

  .hb-err {
    padding: 6px 8px;
    background: var(--offence);
    color: var(--on-offence);
    font: 700 11.5px/1.2 var(--font-m);
  }
</style>
