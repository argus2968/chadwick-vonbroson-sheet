<script lang="ts">
  import {
    ALL_LEVELUP_CLASSES,
    CLASS_ROADMAP_FEATURES,
    FEAT_CATALOG,
    inspectLevelUp,
    resolveCharacterClasses,
    type AbilityKey,
    type LevelUpChoice,
    type LevelUpHpMode,
  } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
    onclose: () => void;
  }

  let { client, onclose }: Props = $props();

  const hero = $derived(client.activeHero);
  const currentClasses = $derived(hero ? resolveCharacterClasses(hero) : []);

  let selectedClass = $state('Fighter');
  let hpMode = $state<LevelUpHpMode>('average');
  let rolledHp = $state(6);
  let asiKind = $state<'asi' | 'feat' | 'none'>('asi');
  let asiAb1 = $state<AbilityKey>('STR');
  let asiAb2 = $state<AbilityKey>('CON');
  let selectedFeatId = $state(FEAT_CATALOG[0]?.id ?? 'alert');
  let selectedSubclass = $state('');
  let statusMsg = $state<string | null>(null);

  $effect(() => {
    if (currentClasses[0]?.name && !selectedClass) {
      selectedClass = currentClasses[0].name;
    } else if (currentClasses[0]?.name && !ALL_LEVELUP_CLASSES.includes(selectedClass)) {
      selectedClass = currentClasses[0].name;
    }
  });

  const choice = $derived<LevelUpChoice>({
    className: selectedClass,
    hpMode,
    ...(hpMode === 'rolled' ? { hpRoll: rolledHp } : {}),
    ...(selectedSubclass.trim() ? { subclass: selectedSubclass.trim() } : {}),
    asiChoice:
      asiKind === 'feat'
        ? { kind: 'feat', featId: selectedFeatId }
        : asiKind === 'asi'
          ? {
              kind: 'asi',
              bonuses:
                asiAb1 === asiAb2
                  ? { [asiAb1]: 2 }
                  : { [asiAb1]: 1, [asiAb2]: 1 },
            }
          : { kind: 'none' },
  });

  const inspection = $derived(hero ? inspectLevelUp(hero, choice) : null);

  const roadmapMilestones = $derived(
    CLASS_ROADMAP_FEATURES[selectedClass.toLowerCase()] ?? [],
  );

  async function applyLevelUp(): Promise<void> {
    const heroId = client.activeHeroKey;
    if (!hero || !heroId || !inspection?.canLevelUp) return;
    sfx('heal-chime');
    const ok = await client.dispatch({
      type: 'party:character_command',
      heroId,
      commandName: 'guidedLevelUp',
      args: choice,
    });
    if (ok) {
      statusMsg = `Advanced to Level ${inspection.toLevel} (${selectedClass} ${inspection.toClassLevel})!`;
    }
  }
</script>

<div class="lvlwiz">
  {#if hero && inspection}
    <div class="lvlwiz__summary">
      <strong>
        {hero.identity.name} · Level {inspection.fromLevel} → {inspection.toLevel}
      </strong>
      <span>
        Proficiency +{inspection.pbFrom} → +{inspection.pbTo} · Hit Die d{inspection.hitDie}
      </span>
    </div>

    <div class="lvlwiz__grid">
      <label class="lvlwiz__field">
        <span>Advance Class (or Multiclass)</span>
        <select class="field" bind:value={selectedClass}>
          {#each ALL_LEVELUP_CLASSES as cls (cls)}
            <option value={cls}>{cls}</option>
          {/each}
        </select>
      </label>

      <label class="lvlwiz__field">
        <span>HP Gain Mode</span>
        <select class="field" bind:value={hpMode}>
          <option value="average">PHB Fixed Average</option>
          <option value="max">Max Hit Die (House Rule)</option>
          <option value="rolled">Manual Rolled Die</option>
        </select>
      </label>

      {#if hpMode === 'rolled'}
        <label class="lvlwiz__field">
          <span>Die Roll (1–{inspection.hitDie})</span>
          <input class="field" type="number" min="1" max={inspection.hitDie} bind:value={rolledHp} />
        </label>
      {/if}

      {#if inspection.needsSubclass}
        <label class="lvlwiz__field">
          <span>{inspection.subclassTitle || 'Subclass Unlock'}</span>
          <select class="field" bind:value={selectedSubclass}>
            <option value="">Choose subclass...</option>
            {#each inspection.subclassOptions as sub (sub.name)}
              <option value={sub.name}>{sub.name}</option>
            {/each}
          </select>
        </label>
      {/if}

      {#if inspection.hasAsi}
        <div class="lvlwiz__field">
          <span>ASI or Feat Milestone</span>
          <div class="lvlwiz__row">
            <button type="button" class="lvlwiz__pill" aria-pressed={asiKind === 'asi'} onclick={() => (asiKind = 'asi')}>
              +2 / +1,+1 ASI
            </button>
            <button type="button" class="lvlwiz__pill" aria-pressed={asiKind === 'feat'} onclick={() => (asiKind = 'feat')}>
              Feat
            </button>
          </div>
          {#if asiKind === 'asi'}
            <div class="lvlwiz__row">
              <select class="field" bind:value={asiAb1}>
                {#each ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
              <select class="field" bind:value={asiAb2}>
                {#each ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
            </div>
          {:else if asiKind === 'feat'}
            <select class="field" bind:value={selectedFeatId}>
              {#each FEAT_CATALOG as ft (ft.id)}
                <option value={ft.id}>{ft.name}</option>
              {/each}
            </select>
          {/if}
        </div>
      {/if}
    </div>

    {#if roadmapMilestones.length > 0}
      <div class="lvlwiz__road">
        <span class="lvlwiz__road-title">{selectedClass.toUpperCase()} LV 1–20 ROADMAP</span>
        <div class="lvlwiz__road-list">
          {#each roadmapMilestones as m (m.level + m.name)}
            <div class="lvlwiz__mile" data-active={m.level <= inspection.toClassLevel ? 'true' : 'false'}>
              <b>Lv {m.level}</b>
              <span>{m.name}</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if statusMsg}
      <p class="lvlwiz__status" role="status">{statusMsg}</p>
    {/if}

    <div class="lvlwiz__acts">
      <button
        type="button"
        class="btn"
        data-tone="heal"
        disabled={!inspection.canLevelUp}
        onclick={applyLevelUp}
      >
        Commit Level {inspection.toLevel}
      </button>
      <button type="button" class="btn" onclick={onclose}>Close</button>
    </div>
  {/if}
</div>

<style>
  .lvlwiz {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .lvlwiz__summary {
    padding: 8px 10px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .lvlwiz__summary strong {
    font: 900 13.5px/1.15 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .lvlwiz__summary span {
    font: 700 11.5px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .lvlwiz__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 8px;
  }

  .lvlwiz__field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 700 11px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .lvlwiz__row {
    display: flex;
    gap: 6px;
  }

  .lvlwiz__pill {
    padding: 4px 8px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
  }

  .lvlwiz__pill[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .lvlwiz__road {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
  }

  .lvlwiz__road-title {
    font: 900 11px/1 var(--font-m);
    color: var(--signal-ink);
  }

  .lvlwiz__road-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 4px;
    max-height: 150px;
    overflow-y: auto;
  }

  .lvlwiz__mile {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px;
    background: var(--paper-2);
    border: 1px solid var(--paper-3);
    font: 600 11px/1.2 var(--font-b);
    color: var(--ink-2);
  }

  .lvlwiz__mile[data-active='true'] {
    border-color: var(--heal);
    color: var(--ink);
  }

  .lvlwiz__mile b {
    font-family: var(--font-m);
    color: var(--signal-ink);
  }

  .lvlwiz__status {
    font: 700 12px/1.3 var(--font-m);
    color: var(--heal-ink);
  }

  .lvlwiz__acts {
    display: flex;
    gap: 8px;
  }
</style>
