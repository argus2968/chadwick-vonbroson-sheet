<script lang="ts">
  import { derivedOf, signed, type ProjectedCombatant } from '@chadwick/core';
  import {
    mountReactivePortrait,
    renderEnemyStandeeSvg,
    sfx,
    type ReactivePortraitHandle,
    type ReactivePortraitState,
  } from '@chadwick/graphics';
  import chadwickPortrait from '../../assets/chadwick-portrait.webp';
  import ConditionStamp from '../../components/ConditionStamp.svelte';
  import MedallionOrbs, { type MedallionOrbItem } from '../../components/MedallionOrbs.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { getTheme } from '../../lib/theme.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroCombatant = $derived(client.activeHeroCombatant);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);
  const scene = $derived(client.activeScene);
  const enemies = $derived(client.visibleEnemies);
  const mood = $derived(client.stageMoodFlags);

  const portraitSrc = $derived(hero?.identity.portrait || chadwickPortrait);
  const portraitState = $derived<ReactivePortraitState>({
    src: portraitSrc,
    alt: hero?.identity.name ?? 'Hero Standee',
    cloakOn: mood.cloak,
    unseen: mood.unseen,
    concentrating: mood.conc,
    lowHp: mood.low,
    down: heroCombatant?.hpView.mode === 'exact' ? heroCombatant.hpView.cur <= 0 : false,
  });

  let portraitHandle: ReactivePortraitHandle | null = null;
  let latestPortraitState = $derived(portraitState);

  function portraitAction(canvas: HTMLCanvasElement) {
    portraitHandle = mountReactivePortrait(
      canvas,
      () => latestPortraitState,
      () => client.graphicsPrefs,
    );
    return {
      destroy() {
        portraitHandle?.dispose();
        portraitHandle = null;
      },
    };
  }

  $effect(() => {
    void latestPortraitState;
    portraitHandle?.render();
  });

  const orbs = $derived<MedallionOrbItem[]>([
    {
      id: 'hidden',
      label: 'Hidden',
      active: mood.unseen,
      tooltipKey: 'st-hidden',
      detail: 'Unseen chiaroscuro & Advantage',
    },
    {
      id: 'displaced',
      label: 'Cloak',
      active: mood.cloak,
      tooltipKey: 'cloak-displacement',
      detail: 'Cloak of Displacement (2-plate)',
    },
    {
      id: 'steady-aim',
      label: 'Aim',
      active: mood.adv,
      tooltipKey: 'steady-aim',
      detail: 'Advantage on next attack',
    },
    {
      id: 'concentration',
      label: 'Conc',
      active: mood.conc,
      tooltipKey: 'concentration',
      detail: heroCombatant?.concentration?.spellName ?? 'Concentration slot',
    },
    {
      id: 'dodging',
      label: 'Dodge',
      active: Boolean(hero?.combat.selfStates?.includes('dodging') || heroCombatant?.dodging),
      tooltipKey: 'st-dodging',
      detail: 'Dodge action active',
    },
  ]);

  const zones = $derived.by(() => {
    const sp = scene?.spatial;
    if (sp?.mode === 'zones') {
      return Object.values(sp.zones).map((z) => ({
        id: z.id,
        name: z.name,
        terrain: z.terrain,
        elevation: z.elevation,
        cover: z.defaultCover,
      }));
    }
    return [
      { id: 'band-melee', name: 'Melee (5 ft)', terrain: 'normal', elevation: 0, cover: 'none' },
      { id: 'band-near', name: 'Near (30 ft)', terrain: 'normal', elevation: 0, cover: 'half' },
      { id: 'band-far', name: 'Far (60+ ft)', terrain: 'difficult', elevation: 0, cover: 'three-quarters' },
    ];
  });

  function enemyHpBand(c: ProjectedCombatant): 'healthy' | 'bloodied' | 'down' | 'hidden' {
    if (c.hpView.mode === 'exact') {
      if (c.hpView.cur <= 0) return 'down';
      return c.hpView.cur <= Math.floor(c.hpView.max / 2) ? 'bloodied' : 'healthy';
    }
    if (c.hpView.mode === 'bloodied') {
      return c.hpView.status;
    }
    return c.hpView.status === 'down' ? 'down' : 'hidden';
  }

  function enemyHpLabel(c: ProjectedCombatant): string {
    if (c.hpView.mode === 'exact') {
      return `${c.hpView.cur}/${c.hpView.max} HP`;
    }
    if (c.hpView.mode === 'bloodied') {
      return c.hpView.status.toUpperCase();
    }
    return c.hpView.status === 'down' ? 'DOWN' : 'UNREVEALED';
  }

  function moveHeroToZone(zoneId: string): void {
    if (!heroCombatant) return;
    sfx('click');
    if (scene?.spatial.mode === 'zones') {
      void client.dispatch({
        type: 'spatial:move_combatant',
        move: { combatantId: heroCombatant.id, kind: 'move_to_zone', zoneId },
      });
    }
  }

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
</script>

<section class="stage-view" aria-label="Living Combat Stage">
  <div class="zones" data-testid="stage-zones" role="region" aria-label="Spatial Zones">
    {#each zones as z (z.id)}
      <div class="zone-wrap" data-zone-id={z.id} role="region" aria-label={`Zone: ${z.name}`}>
        <button
          type="button"
          class="zone-chip"
          onclick={() => moveHeroToZone(z.id)}
        >
          <strong>{z.name}</strong>
          {#if z.elevation !== 0}
            <span>{z.elevation > 0 ? `+${z.elevation}ft` : `${z.elevation}ft`}</span>
          {/if}
        </button>
      </div>
    {/each}
  </div>

  {#if client.arenaTab === 'explore'}
    <div class="mode-strip" role="region" aria-label="Exploration checks">
      <div class="mode-strip__title">EXPLORE · PASSIVE PERC {heroDerived?.passives.perception.total ?? 10}</div>
      <div class="mode-strip__btns">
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
    </div>
  {:else if client.arenaTab === 'social'}
    <div class="mode-strip" role="region" aria-label="Social intrigue checks">
      <div class="mode-strip__title">SOCIAL · PARTY STANDING &amp; CHECKS</div>
      <div class="mode-strip__btns">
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
    </div>
  {/if}

  <div class="standee-arena">
    <!-- Hero Standee + Medallion Orbs -->
    <div class="hero-cluster">
      <div
        class="hstand"
        data-testid="hero-standee"
        data-standee-id={heroCombatant?.id ?? client.activeHeroKey ?? 'hero-1'}
        data-standee-role="hero"
        data-combatant-name={hero?.identity.name ?? 'Hero'}
        data-targeted="false"
        data-hp-band={mood.low ? 'bloodied' : 'healthy'}
        role="group"
        aria-label={`${hero?.identity.name ?? 'Hero'} standee`}
      >
        <div class="hstand__frame">
          <canvas class="hstand__canvas" use:portraitAction></canvas>
          <span class="hstand__plate">{hero?.identity.name ?? 'Chadwick'}</span>
        </div>

        {#if heroCombatant?.conditions.length}
          <div class="standee-conds">
            {#each heroCombatant.conditions as cond (cond)}
              <ConditionStamp label={cond} size="sm" tooltipKey={`cond-${cond}`} />
            {/each}
          </div>
        {/if}

        {#each client.damagePopups.filter((p) => p.targetId === heroCombatant?.id) as pop (pop.id)}
          <div
            class="dmg-pop"
            data-testid="damage-popup"
            data-target-standee-id={pop.targetId}
            data-damage-amount={pop.amount}
            data-heal={pop.isHeal ? 'true' : undefined}
            role="status"
          >
            {pop.amount}
          </div>
        {/each}
      </div>

      <MedallionOrbs
        {orbs}
        class="hero-orbs"
        ontoggle={(id) => {
          void client.toggleConditionOrState(id as never);
        }}
      />
    </div>

    <!-- Enemy / NPC Standees -->
    <div class="enemy-cluster" role="group" aria-label="Hostile and NPC Standees">
      {#each enemies as enemy (enemy.id)}
        {@const band = enemyHpBand(enemy)}
        {@const isTargeted = client.targetedEnemyId === enemy.id}
        {@const artSvg = renderEnemyStandeeSvg({
          id: enemy.id,
          name: enemy.name,
          bloodied: band === 'bloodied',
          down: band === 'down',
          theme: getTheme(),
        })}
        <button
          type="button"
          class="estand"
          data-testid="enemy-standee"
          data-standee-id={enemy.id}
          data-standee-role={enemy.side === 'hostile' ? 'enemy' : 'npc'}
          data-combatant-name={enemy.name}
          data-targeted={isTargeted ? 'true' : 'false'}
          data-hp-band={band}
          aria-pressed={isTargeted}
          use:tipTrigger={{ key: `combatant:${enemy.id}:ac`, slow: true }}
          onclick={() => {
            sfx('click');
            client.targetedEnemyId = enemy.id;
          }}
        >
          {#if isTargeted}
            <span class="estand__reticle" aria-hidden="true">TARGET</span>
          {/if}

          <div class="estand__art">
            {@html artSvg}
          </div>

          <div class="estand__meta">
            <strong class="estand__name">{enemy.name}</strong>
            <div class="estand__badges">
              <span class="estand__hp" data-band={band}>{enemyHpLabel(enemy)}</span>
              {#if enemy.ac !== null}
                <span class="estand__ac">AC {enemy.ac.total}</span>
              {/if}
            </div>
          </div>

          {#if enemy.conditions.length}
            <div class="standee-conds">
              {#each enemy.conditions as cond (cond)}
                <ConditionStamp label={cond} size="sm" tooltipKey={`cond-${cond}`} />
              {/each}
            </div>
          {/if}

          {#each client.damagePopups.filter((p) => p.targetId === enemy.id) as pop (pop.id)}
            <div
              class="dmg-pop"
              data-testid="damage-popup"
              data-target-standee-id={pop.targetId}
              data-damage-amount={pop.amount}
              data-crit={pop.isCrit ? 'true' : undefined}
              role="status"
            >
              -{pop.amount}{pop.isCrit ? '!' : ''}
            </div>
          {/each}
        </button>
      {/each}
    </div>
  </div>
</section>

<style>
  .stage-view {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    padding: 14px 20px 180px;
    gap: 12px;
    pointer-events: none;
  }

  .zones {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    pointer-events: auto;
  }

  .zone-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 28px;
    padding: 4px 12px;
    border: 2px solid var(--frame-metal, var(--ink-hard));
    background: color-mix(in srgb, var(--slab) 88%, transparent);
    color: var(--cream);
    box-shadow: var(--shadow-hard-sm);
    font: 800 11.5px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    transition: transform 80ms var(--ease);
  }

  .zone-chip:hover {
    transform: translateY(-2px);
    border-color: var(--signal);
  }

  .zone-chip span {
    font: 700 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .mode-strip {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    color: var(--cream);
    border: 2px solid var(--frame-metal);
    box-shadow: var(--shadow-hard-sm);
  }

  .mode-strip__title {
    font: 900 11px/1 var(--font-m);
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .mode-strip__btns {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }

  .standee-arena {
    width: 100%;
    max-width: 1280px;
    margin-top: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 32px;
    pointer-events: none;
  }

  .hero-cluster {
    display: flex;
    align-items: center;
    gap: 12px;
    pointer-events: auto;
  }

  .hstand {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .hstand__frame {
    position: relative;
    width: clamp(148px, 13vw, 188px);
    height: clamp(176px, 23vh, 214px);
    border: 3px solid var(--frame-metal-hi, var(--ink-hard));
    background: var(--slab);
    box-shadow: var(--shadow-hard-lg);
    overflow: hidden;
  }

  .hstand__canvas,
  :global(.hstand__img--fallback) {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
    object-position: 50% 18%;
  }

  .hstand__plate {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 4px 8px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    color: var(--cream);
    border-top: 2px solid var(--frame-metal);
    font: 900 12px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :global(.hero-orbs) {
    max-width: 150px;
  }

  .enemy-cluster {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 16px;
    pointer-events: auto;
  }

  .estand {
    position: relative;
    width: clamp(134px, 11.5vw, 166px);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    border: 2.5px solid var(--ink-hard);
    background: var(--slab);
    color: var(--cream);
    box-shadow: var(--shadow-hard-md);
    transition: transform 90ms var(--ease), box-shadow 90ms var(--ease);
  }

  .estand:hover {
    transform: translateY(-4px);
  }

  .estand[data-targeted='true'] {
    border-color: var(--offence-hot, var(--signal));
    box-shadow: 0 0 0 2px var(--signal), var(--shadow-hard-lg);
  }

  .estand__reticle {
    position: absolute;
    top: -11px;
    left: 50%;
    transform: translateX(-50%) rotate(-3deg);
    padding: 2px 7px;
    background: var(--offence);
    color: var(--on-offence);
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.08em;
    z-index: 4;
  }

  .estand__art {
    width: 100%;
    height: clamp(118px, 15vh, 148px);
    overflow: hidden;
    border-bottom: 2px solid var(--ink-hard);
  }

  .estand__art :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }

  .estand__meta {
    padding: 6px 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: left;
  }

  .estand__name {
    font: 900 11.5px/1.15 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--cream);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .estand__badges {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }

  .estand__hp {
    padding: 2px 6px;
    font: 800 11px/1 var(--font-m);
    background: var(--heal);
    color: var(--on-heal);
    border: 1px solid var(--ink-hard);
  }

  .estand__hp[data-band='bloodied'] {
    background: var(--offence);
    color: var(--on-offence);
  }

  .estand__hp[data-band='hidden'] {
    background: var(--slab-3);
    color: var(--cream-2);
  }

  .estand__hp[data-band='down'] {
    background: var(--ink-hard);
    color: var(--cream-3);
  }

  .estand__ac {
    font: 800 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .standee-conds {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    margin-top: 4px;
  }

  .dmg-pop {
    position: absolute;
    top: -16px;
    left: 50%;
    transform: translateX(-50%) rotate(-8deg);
    z-index: 28;
    padding: 4px 10px;
    background: var(--offence);
    color: var(--cream);
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    font: 900 22px/1 var(--font-d);
    pointer-events: none;
    animation: pop-burst 240ms var(--ease);
  }

  .dmg-pop[data-crit='true'] {
    background: var(--signal);
    color: var(--on-signal);
    font-size: 28px;
  }

  .dmg-pop[data-heal='true'] {
    background: var(--heal);
    color: var(--on-heal);
  }

  @keyframes pop-burst {
    0% {
      transform: translateX(-50%) translateY(14px) scale(0.5);
      opacity: 0;
    }
    100% {
      transform: translateX(-50%) translateY(0) scale(1);
      opacity: 1;
    }
  }

  @media (max-width: 900px) {
    .stage-view {
      padding: 8px 10px 150px;
    }
    .standee-arena {
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }
    .hero-cluster {
      flex-direction: column;
    }
    :global(.hero-orbs) {
      max-width: 100%;
      justify-content: center;
    }
    .enemy-cluster {
      justify-content: center;
    }
    .hstand__frame {
      width: 128px;
      height: 152px;
    }
    .estand {
      width: 128px;
    }
  }
</style>
