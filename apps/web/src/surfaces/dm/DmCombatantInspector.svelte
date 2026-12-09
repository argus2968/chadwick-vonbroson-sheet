<script lang="ts">
  import { signed, type ConditionId, type CoverLevel, type ProjectedCombatant, type RangeBand } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import ConditionStamp from '../../components/ConditionStamp.svelte';
  import FootnoteTrigger from '../../components/FootnoteTrigger.svelte';
  import Term from '../../components/Term.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
    combatant: ProjectedCombatant;
    onclose: () => void;
  }

  let { client, combatant, onclose }: Props = $props();

  let customAmount = $state(5);
  let attackTargetId = $state('');
  let secretResultText = $state<string | null>(null);

  const view = $derived(client.campaignView);
  const scene = $derived(client.activeScene);
  const partyCombatants = $derived(client.visiblePartyCombatants);

  const defaultHeroTarget = $derived(
    attackTargetId && view?.encounter?.combatants[attackTargetId]
      ? attackTargetId
      : partyCombatants[0]?.id ?? '',
  );

  const hpCur = $derived(combatant.hpView.mode === 'exact' ? combatant.hpView.cur : 0);
  const hpMax = $derived(combatant.hpView.mode === 'exact' ? combatant.hpView.max : 1);
  const tempHp = $derived(combatant.hpView.mode === 'exact' ? combatant.hpView.temp : 0);

  const QUICK_CONDITIONS: readonly { id: ConditionId; label: string }[] = [
    { id: 'prone', label: 'Prone' },
    { id: 'poisoned', label: 'Poisoned' },
    { id: 'restrained', label: 'Restrained' },
    { id: 'blinded', label: 'Blinded' },
    { id: 'frightened', label: 'Frightened' },
    { id: 'stunned', label: 'Stunned' },
    { id: 'incapacitated', label: 'Incapacitated' },
    { id: 'unconscious', label: 'Unconscious' },
  ];

  const COVER_OPTIONS: readonly { id: CoverLevel; label: string }[] = [
    { id: 'none', label: 'None' },
    { id: 'half', label: '1/2 (+2)' },
    { id: 'three-quarters', label: '3/4 (+5)' },
    { id: 'total', label: 'Total' },
  ];

  const RANGE_BANDS: readonly RangeBand[] = ['engaged', 'near', 'far', 'distant'];

  function applyHpDelta(delta: number): void {
    const amt = Math.max(1, Math.round(Math.abs(delta)));
    if (delta < 0) {
      sfx('slash');
      void client.dispatch({
        type: 'combatant:mutate',
        combatantId: combatant.id,
        damage: { amount: amt },
      });
    } else {
      sfx('heal-chime');
      void client.dispatch({
        type: 'combatant:mutate',
        combatantId: combatant.id,
        heal: amt,
      });
    }
  }

  function addTempHp(): void {
    const amt = Math.max(1, Math.round(customAmount || 5));
    sfx('click');
    void client.dispatch({
      type: 'combatant:mutate',
      combatantId: combatant.id,
      tempHp: amt,
      replaceTempHp: true,
    });
  }

  function toggleCondition(cond: ConditionId): void {
    sfx('click');
    const has = combatant.conditions.includes(cond);
    void client.dispatch({
      type: 'combatant:mutate',
      combatantId: combatant.id,
      ...(has ? { removeConditions: [cond] } : { addConditions: [cond] }),
    });
  }

  function toggleConcentration(): void {
    sfx('click');
    const next = combatant.concentration ? null : { spellId: 'concentration', spellName: 'Active Spell' };
    void client.dispatch({
      type: 'combatant:mutate',
      combatantId: combatant.id,
      concentration: next,
    });
  }

  function toggleHidden(): void {
    sfx('click');
    void client.dispatch({
      type: 'encounter:set_visibility',
      combatantId: combatant.id,
      visibility: { hidden: !combatant.visibility.hidden },
    });
  }

  function setHpVisibility(hpVisibility: 'exact' | 'bloodied' | 'hidden'): void {
    sfx('click');
    void client.dispatch({
      type: 'encounter:set_visibility',
      combatantId: combatant.id,
      visibility: { hpVisibility },
    });
  }

  function toggleAcVisible(): void {
    sfx('click');
    void client.dispatch({
      type: 'encounter:set_visibility',
      combatantId: combatant.id,
      visibility: { acVisible: !combatant.visibility.acVisible },
    });
  }

  async function fireSecretRoll(skill: 'stealth' | 'perception' | 'insight'): Promise<void> {
    sfx('flap');
    const bonus = combatant.skills?.[skill]?.total ?? 0;
    const d20 = Math.floor(Math.random() * 20) + 1;
    secretResultText = `Secret ${skill.toUpperCase()}: ${d20 + bonus} (d20=${d20} ${signed(bonus)}) · GM-only`;
    await client.dispatch({
      type: 'combat:roll_secret_check',
      combatantId: combatant.id,
      skill,
      bonus,
      label: `${combatant.name} Secret ${skill}`,
    });
  }

  function fireAction(actionId: string, actionName: string, pauseForReactions: boolean): void {
    if (!defaultHeroTarget) return;
    sfx('slash');
    const act = combatant.actions.find((a) => a.id === actionId);
    void client.dispatch({
      type: 'combat:resolve_attack',
      attackerId: combatant.id,
      targetId: defaultHeroTarget,
      actionId,
      attackName: actionName,
      attackKind: act?.kind === 'ranged' ? 'ranged' : act?.kind === 'spell' ? 'spell' : 'melee',
      toHitBonus: act?.toHit?.total ?? 5,
      damageFormula: act?.damage?.[0]?.formula ?? '1d6+3',
      damageType: act?.damage?.[0]?.damageType ?? 'slashing',
      pauseForReactions,
    });
  }

  function toggleRecharge(actionId: string, ready: boolean): void {
    sfx('click');
    void client.dispatch({
      type: 'combatant:mutate',
      combatantId: combatant.id,
      ...(ready ? { spendRecharge: actionId } : { restoreRecharge: actionId }),
    });
  }
</script>

<aside
  class="dm-insp"
  data-testid="dm-combatant-inspector"
  role="region"
  aria-label={`Tactical inspector: ${combatant.name}`}
>
  <header class="dm-insp__head">
    <div class="dm-insp__title">
      <strong>{combatant.name}</strong>
      <span>
        {combatant.side.toUpperCase()} ·
        <Term k={`combatant:${combatant.id}:ac`}>AC {combatant.ac?.total ?? '?'}</Term>
        · HP {hpCur}/{hpMax}{tempHp > 0 ? ` +${tempHp}` : ''}
      </span>
    </div>
    <button type="button" class="dm-insp__close" aria-label="Close inspector" onclick={onclose}>×</button>
  </header>

  <div class="dm-insp__body">
    <!-- HP & Temp HP Controls -->
    <section class="dm-insp__sec">
      <div class="dm-insp__label">Hit Points &amp; Ward</div>
      <div class="dm-insp__row">
        <button type="button" class="btn" data-size="sm" data-tone="offence" onclick={() => applyHpDelta(-10)}>-10</button>
        <button type="button" class="btn" data-size="sm" data-tone="offence" onclick={() => applyHpDelta(-5)}>-5</button>
        <button type="button" class="btn" data-size="sm" data-tone="offence" onclick={() => applyHpDelta(-1)}>-1</button>
        <input
          type="number"
          min={1}
          max={999}
          class="field dm-insp__num"
          aria-label="Custom HP delta"
          bind:value={customAmount}
        />
        <button type="button" class="btn" data-size="sm" data-tone="offence" onclick={() => applyHpDelta(-customAmount)}>Dmg</button>
        <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={() => applyHpDelta(customAmount)}>Heal</button>
        <button type="button" class="btn" data-size="sm" data-tone="defence" onclick={addTempHp}>+Temp</button>
      </div>
    </section>

    <!-- Wire Visibility & Stealth -->
    <section class="dm-insp__sec">
      <div class="dm-insp__label">
        <span>Wire Projection &amp; Stealth</span>
        <FootnoteTrigger k="dm-wire-visibility" label="Wire security visibility rules" />
      </div>
      <div class="dm-insp__row">
        <button
          type="button"
          class="btn"
          data-size="sm"
          data-tone={combatant.visibility.hidden ? 'arcane' : undefined}
          aria-pressed={combatant.visibility.hidden}
          onclick={toggleHidden}
        >
          {combatant.visibility.hidden ? 'Hidden: ON' : 'Hidden: OFF'}
        </button>
        <button
          type="button"
          class="btn"
          data-size="sm"
          data-tone={combatant.visibility.acVisible ? 'heal' : undefined}
          aria-pressed={combatant.visibility.acVisible}
          onclick={toggleAcVisible}
        >
          AC: {combatant.visibility.acVisible ? 'Shown' : 'Hidden'}
        </button>
        {#each ['exact', 'bloodied', 'hidden'] as mode (mode)}
          <button
            type="button"
            class="btn"
            data-size="sm"
            data-tone={combatant.visibility.hpVisibility === mode ? 'tempo' : undefined}
            aria-pressed={combatant.visibility.hpVisibility === mode}
            onclick={() => setHpVisibility(mode as 'exact' | 'bloodied' | 'hidden')}
          >
            HP:{mode}
          </button>
        {/each}
      </div>
    </section>

    <!-- Conditions & Cover -->
    <section class="dm-insp__sec">
      <div class="dm-insp__label">
        <span>Conditions &amp; Cover</span>
        <FootnoteTrigger k="cover-rules" label="Cover rules" />
      </div>
      <div class="dm-insp__chips">
        <button
          type="button"
          class="dm-chip"
          data-active={combatant.concentration ? 'true' : 'false'}
          use:tipTrigger={{ key: 'concentration', slow: false }}
          onclick={toggleConcentration}
        >
          Concentrating
        </button>
        {#each QUICK_CONDITIONS as cond (cond.id)}
          {@const active = combatant.conditions.includes(cond.id)}
          <button
            type="button"
            class="dm-chip"
            data-active={active ? 'true' : 'false'}
            use:tipTrigger={{ key: `cond-${cond.id}`, slow: false }}
            onclick={() => toggleCondition(cond.id)}
          >
            {cond.label}
          </button>
        {/each}
      </div>

      {#if combatant.conditions.length > 0}
        <div class="dm-insp__active-conds">
          {#each combatant.conditions as cnd (cnd)}
            <ConditionStamp
              label={cnd}
              size="sm"
              tooltipKey={`cond-${cnd}`}
              onclick={() => toggleCondition(cnd)}
            />
          {/each}
        </div>
      {/if}

      <div class="dm-insp__row">
        {#each COVER_OPTIONS as cov (cov.id)}
          <button
            type="button"
            class="btn"
            data-size="sm"
            data-tone={combatant.cover === cov.id ? 'defence' : undefined}
            onclick={() => {
              sfx('click');
              void client.dispatch({ type: 'combatant:mutate', combatantId: combatant.id, cover: cov.id });
            }}
          >
            {cov.label}
          </button>
        {/each}
      </div>
    </section>

    <!-- Actions, Recharge 5-6, Traits & Legendary -->
    {#if combatant.actions.length > 0 || combatant.traits.length > 0}
      <section class="dm-insp__sec">
        <div class="dm-insp__label">
          <span>Actions &amp; Traits</span>
          {#if partyCombatants.length > 0}
            <select
              class="dm-insp__select"
              aria-label="Target Hero"
              value={defaultHeroTarget}
              onchange={(e) => (attackTargetId = (e.currentTarget as HTMLSelectElement).value)}
            >
              {#each partyCombatants as heroC (heroC.id)}
                <option value={heroC.id}>Target: {heroC.name}</option>
              {/each}
            </select>
          {/if}
        </div>

        <div class="dm-insp__acts">
          {#each combatant.actions as act (act.id)}
            <div class="dm-insp__act">
              <div class="dm-insp__act-name">
                <Term k={`combatant:${combatant.id}:action:${act.id}`}>{act.name}</Term>
                <FootnoteTrigger k={`combatant:${combatant.id}:action:${act.id}`} label={act.name} />
              </div>
              <div class="dm-insp__act-btns">
                {#if act.recharge}
                  <button
                    type="button"
                    class="btn"
                    data-size="sm"
                    data-tone={act.recharge.ready ? 'tempo' : undefined}
                    use:tipTrigger={{ key: 'dm-recharge-56', slow: false }}
                    onclick={() => toggleRecharge(act.id, act.recharge!.ready)}
                  >
                    {act.recharge.ready ? `R${act.recharge.min}-${act.recharge.max} READY` : 'Spent'}
                  </button>
                {/if}
                {#if act.kind === 'melee' || act.kind === 'ranged' || act.kind === 'spell' || act.kind === 'multiattack'}
                  <button
                    type="button"
                    class="btn"
                    data-size="sm"
                    data-tone="offence"
                    disabled={!defaultHeroTarget}
                    onclick={() => fireAction(act.id, act.name, true)}
                  >
                    Surge Atk
                  </button>
                  <button
                    type="button"
                    class="btn"
                    data-size="sm"
                    disabled={!defaultHeroTarget}
                    onclick={() => fireAction(act.id, act.name, false)}
                  >
                    Resolve
                  </button>
                {/if}
              </div>
            </div>
          {/each}

          {#if combatant.legendaryActions && combatant.legendaryPool}
            <div class="dm-insp__act">
              <div class="dm-insp__act-name">
                <Term k="dm-legendary-pool">Legendary ({combatant.legendaryPool.cur}/{combatant.legendaryPool.max})</Term>
                <FootnoteTrigger k="dm-legendary-pool" label="Legendary Action Pool" />
              </div>
              <div class="dm-insp__act-btns">
                {#each combatant.legendaryActions as leg (leg.id)}
                  <button
                    type="button"
                    class="btn"
                    data-size="sm"
                    data-tone="arcane"
                    disabled={combatant.legendaryPool.cur < (leg.legendaryCost ?? 1)}
                    onclick={() => {
                      sfx('card-play');
                      void client.dispatch({
                        type: 'combatant:mutate',
                        combatantId: combatant.id,
                        spendLegendary: leg.id,
                      });
                    }}
                  >
                    {leg.name} ({leg.legendaryCost ?? 1})
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          {#if combatant.traits.length > 0}
            <div class="dm-insp__traits">
              {#each combatant.traits as tr (tr.id)}
                <span class="dm-insp__trait">
                  <Term k={`combatant:${combatant.id}:trait:${tr.id}`}>{tr.name}</Term>
                  <FootnoteTrigger k={`combatant:${combatant.id}:trait:${tr.id}`} label={tr.name} />
                </span>
              {/each}
            </div>
          {/if}
        </div>
      </section>
    {/if}

    <!-- Secret GM Check & Move-to-Zone -->
    <section class="dm-insp__sec">
      <div class="dm-insp__label">
        <span>Secret GM Roll &amp; Reposition</span>
        <FootnoteTrigger k="dm-secret-roll" label="Behind-the-screen secret roll" />
      </div>
      <div class="dm-insp__row">
        <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={() => fireSecretRoll('stealth')}>
          Secret Stealth
        </button>
        <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={() => fireSecretRoll('perception')}>
          Secret Perc
        </button>
        <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={() => fireSecretRoll('insight')}>
          Secret Insight
        </button>
      </div>
      {#if secretResultText}
        <div class="dm-insp__secret">{secretResultText}</div>
      {/if}

      <div class="dm-insp__row">
        {#if scene?.spatial.mode === 'zones'}
          {#each Object.values(scene.spatial.zones) as z (z.id)}
            <button
              type="button"
              class="btn"
              data-size="sm"
              onclick={() => {
                sfx('click');
                void client.dispatch({
                  type: 'spatial:move_combatant',
                  sceneId: scene.id,
                  move: { combatantId: combatant.id, kind: 'move_to_zone', zoneId: z.id, override: true },
                });
              }}
            >
              Move: {z.name}
            </button>
          {/each}
        {:else if scene?.spatial.mode === 'theater'}
          {#each RANGE_BANDS as band (band)}
            <button
              type="button"
              class="btn"
              data-size="sm"
              onclick={() => {
                sfx('click');
                void client.dispatch({
                  type: 'spatial:move_combatant',
                  sceneId: scene.id,
                  move: { combatantId: combatant.id, kind: 'set_band', band },
                });
              }}
            >
              Band: {band}
            </button>
          {/each}
        {/if}
      </div>
    </section>
  </div>
</aside>

<style>
  .dm-insp {
    position: fixed;
    top: 112px;
    right: 12px;
    z-index: 36;
    width: min(372px, calc(100vw - 24px));
    max-height: calc(100dvh - 295px);
    display: flex;
    flex-direction: column;
    background: color-mix(in srgb, var(--slab) 96%, transparent);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
    pointer-events: auto;
  }

  .dm-insp__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 2px solid var(--slab-3);
    background: var(--slab-2);
  }

  .dm-insp__title {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .dm-insp__title strong {
    font: 900 13px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dm-insp__title span {
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .dm-insp__close {
    width: 28px;
    height: 28px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 800 16px/1 var(--font-m);
    flex: none;
  }

  .dm-insp__body {
    padding: 10px 12px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .dm-insp__sec {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--slab-3);
  }

  .dm-insp__sec:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }

  .dm-insp__label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font: 800 11px/1.1 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--signal-hot, var(--signal));
  }

  .dm-insp__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  .dm-insp__num {
    width: 58px;
    height: 24px;
    text-align: center;
  }

  .dm-insp__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .dm-chip {
    padding: 3px 7px;
    font: 700 11px/1 var(--font-d);
    text-transform: uppercase;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
  }

  .dm-chip[data-active='true'] {
    background: var(--offence);
    color: var(--on-offence);
    border-color: var(--ink-hard);
  }

  .dm-insp__active-conds {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .dm-insp__select {
    background: var(--slab-2);
    color: var(--cream);
    border: 1.5px solid var(--frame-metal);
    font: 700 11px/1.2 var(--font-m);
    padding: 2px 6px;
  }

  .dm-insp__acts {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .dm-insp__act {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 5px 7px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
  }

  .dm-insp__act-name {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: 700 11.5px/1.1 var(--font-d);
  }

  .dm-insp__act-btns {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .dm-insp__traits {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font: 600 11.5px/1.2 var(--font-b);
  }

  .dm-insp__trait {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .dm-insp__secret {
    padding: 5px 8px;
    background: color-mix(in srgb, var(--arcane) 22%, var(--slab));
    border: 1.5px solid var(--arcane-hot, var(--arcane));
    font: 700 11px/1.25 var(--font-m);
    color: var(--cream);
  }

  @media (max-width: 960px) {
    .dm-insp {
      position: static;
      width: 100%;
      max-height: none;
    }
  }
</style>
