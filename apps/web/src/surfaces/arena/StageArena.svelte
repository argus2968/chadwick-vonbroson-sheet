<script lang="ts">
  import { ABILITY_KEYS, derivedOf, signed, type ProjectedCombatant, type ResourcePool } from '@chadwick/core';
  import {
    CLASS_CREST_IDS,
    mountReactivePortrait,
    renderClassCrestSvg,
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
  import ExploreSocialPanel from './dossiers/ExploreSocialPanel.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);
  const heroCombatant = $derived(client.activeHeroCombatant);

  function maxOfPool(pool: ResourcePool): number {
    return pool.max === 'pb' ? (heroDerived?.proficiencyBonus ?? 3) : pool.max;
  }

  const equippedLoadout = $derived.by(() => {
    if (!hero) return [];
    return hero.items
      .filter((it) => 'slot' in it.loc)
      .slice(0, 4);
  });

  const encounterOrder = $derived.by(() => {
    const enc = client.campaignView?.encounter;
    if (!enc) return null;
    const activeId = enc.activeCombatantId ?? enc.order[enc.turnIndex]?.combatantId ?? null;
    const entries = enc.order
      .map((item) => enc.combatants[item.combatantId])
      .filter((c): c is ProjectedCombatant => Boolean(c && !c.visibility?.hidden));
    return { round: enc.round, activeId, entries };
  });

  const heroResourcePills = $derived.by(() => {
    if (!hero) return [];
    const pills: Array<{ id: string; label: string; cur: number; max: number; value: string; isPool: boolean }> = [];
    for (const r of hero.resources) {
      if (/^slots?-\d$/i.test(r.id) && r.cur === 0 && maxOfPool(r) === 0) continue;
      const mx = maxOfPool(r);
      pills.push({ id: r.id, label: r.name, cur: r.cur, max: mx, value: `${r.cur}/${mx}`, isPool: true });
    }
    if (heroDerived?.sneakAttack.dice) {
      pills.push({ id: 'sneak', label: 'Sneak', cur: heroDerived.sneakAttack.dice, max: heroDerived.sneakAttack.dice, value: `${heroDerived.sneakAttack.dice}d6`, isPool: false });
    }
    if (hero.vitals.inspiration) {
      pills.push({ id: 'insp', label: 'Heroic Insp', cur: 1, max: 1, value: 'READY', isPool: false });
    }
    return pills.slice(0, 5);
  });

  async function cyclePoolPip(poolId: string): Promise<void> {
    if (!hero) return;
    const pool = hero.resources.find((r) => r.id === poolId);
    if (!pool) return;
    sfx('click');
    const mx = maxOfPool(pool);
    const nextCur = pool.cur > 0 ? pool.cur - 1 : mx;
    const nextResources = hero.resources.map((r) => (r.id === poolId ? { ...r, cur: nextCur } : r));
    await client.updateActiveHero({ ...hero, resources: nextResources });
  }
  const scene = $derived(client.activeScene);
  const enemies = $derived(client.visibleEnemies);
  const mood = $derived(client.stageMoodFlags);

  const isChadwickHero = $derived(
    Boolean(hero && (client.activeHeroKey === 'chadwick' || /\bchadwick\b/i.test(hero.identity.name))),
  );
  const explicitPortrait = $derived.by<string | null>(() => {
    const raw = hero?.identity.portrait?.trim();
    if (raw) return raw;
    const alt = (hero as unknown as { portraitUrl?: string | null } | null)?.portraitUrl?.trim();
    return alt || null;
  });
  const portraitSrc = $derived(explicitPortrait || (isChadwickHero ? chadwickPortrait : null));
  const heroHasCloak = $derived(
    Boolean(
      mood.cloak ||
        hero?.items.some((i) => /cloak of displacement|displacement/i.test(i.name)) ||
        hero?.features.some((f) => /displacement/i.test(f.name)) ||
        heroCombatant?.displaced,
    ),
  );
  const heroClassId = $derived.by(() => {
    const first = hero?.classes?.[0];
    const candidates = [first?.id, first?.name, hero?.identity.classLabel]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    for (const c of candidates) {
      const hit = CLASS_CREST_IDS.find((id) => c.includes(id));
      if (hit) return hit;
    }
    return 'adventurer';
  });
  const heroInitials = $derived.by(() => {
    const words = (hero?.identity.name ?? 'HR').trim().split(/\s+/).filter(Boolean);
    return words.slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase() || 'HR';
  });
  const classCrestSvg = $derived(
    renderClassCrestSvg({
      classId: heroClassId,
      monogram: heroInitials,
      size: 120,
      className: 'hstand__crest-svg',
    }),
  );

  const portraitState = $derived<ReactivePortraitState>({
    src: portraitSrc ?? chadwickPortrait,
    alt: hero?.identity.name ?? 'Hero Standee',
    cloakOn: heroHasCloak,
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
      active: heroHasCloak,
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
</script>

<section class="stage-view" aria-label="Living Combat Stage">
  <div class="zones" data-testid="stage-zones" role="region" aria-label="Spatial Zones and Turn Order">
    <div class="zones__row">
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

    {#if encounterOrder && encounterOrder.entries.length > 0}
      <div class="init-strip" role="group" aria-label="Round and initiative order">
        <span class="init-strip__round">RND {encounterOrder.round}</span>
        {#each encounterOrder.entries as c (c.id)}
          {@const isActive = c.id === encounterOrder.activeId}
          {@const isHero = c.side === 'party' || c.kind === 'pc'}
          {@const isMine = isHero && (c.characterId === client.activeHeroKey || c.id === heroCombatant?.id)}
          <button
            type="button"
            class="init-strip__chip"
            data-active={isActive ? 'true' : 'false'}
            data-side={isHero ? 'party' : 'hostile'}
            data-selected={isMine ? 'true' : 'false'}
            title={isHero ? `Switch active view to ${c.name}` : `Target ${c.name}`}
            onclick={() => {
              sfx('click');
              if (isHero && c.characterId) {
                client.selectActiveHero(c.characterId);
              } else if (!isHero) {
                client.targetedEnemyId = c.id;
              }
            }}
          >
            <span class="init-strip__name">{c.name.split(' ')[0]}</span>
            {#if c.conditions.length > 0}
              <span class="init-strip__cond">({c.conditions.length})</span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>

  {#if client.arenaTab === 'explore' || client.arenaTab === 'social'}
    <ExploreSocialPanel {client} mode={client.arenaTab} />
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
        <div class="hstand__frame" data-portrait-mode={portraitSrc ? 'portrait' : 'crest'}>
          {#if portraitSrc}
            <canvas class="hstand__canvas" use:portraitAction></canvas>
          {:else}
            <div class="hstand__crest" aria-label={`${hero?.identity.name ?? 'Hero'} class crest`}>
              {@html classCrestSvg}
              <span class="hstand__crest-role">{hero?.identity.classLabel ?? heroClassId}</span>
            </div>
          {/if}
          <span class="hstand__plate">{hero?.identity.name ?? 'Hero'}</span>
        </div>

        <button
          type="button"
          class="hstand__respec"
          data-testid="studio-respec-btn"
          aria-label="Edit Hero / Respec in Character Studio"
          onclick={() => {
            sfx('click');
            client.openStudio();
          }}
        >
          Edit Hero · Respec
        </button>

        {#if hero && heroDerived}
          <div class="hstand__vitals" data-testid="hero-vitals-strip" role="region" aria-label="Hero stats, loadout and checks">
            {#if equippedLoadout.length > 0}
              <div class="hvitals__gear">
                {#each equippedLoadout as gear (gear.id)}
                  <button
                    type="button"
                    class="hvitals__gchip"
                    title={`Equipped: ${gear.name} — click to inspect Paper-Doll Inventory`}
                    onclick={() => {
                      sfx('click');
                      client.activeCodex = 'inventory';
                    }}
                  >
                    {gear.name}
                  </button>
                {/each}
              </div>
            {/if}

            <div class="hvitals__abs">
              {#each ABILITY_KEYS as ab (ab)}
                {@const row = heroDerived.abilities[ab]}
                {@const sv = heroDerived.saves[ab]}
                <div class="hvitals__ab">
                  <button
                    type="button"
                    class="hvitals__ab-chk"
                    data-ability={ab}
                    aria-label={`Roll ${ab} Check (${signed(row.mod)})`}
                    onclick={(e) => {
                      void client.rollAbilityOrSkill('ability', ab, `${ab} Check`, row.mod, e.currentTarget as HTMLElement);
                    }}
                  >
                    <span>{ab}</span>
                    <strong>{row.score} ({signed(row.mod)})</strong>
                  </button>
                  <button
                    type="button"
                    class="hvitals__ab-sv"
                    aria-label={`Roll ${ab} Save (${signed(sv.bonus.total)})`}
                    onclick={(e) => {
                      void client.rollAbilityOrSkill('save', ab, `${ab} Save`, sv.bonus.total, e.currentTarget as HTMLElement);
                    }}
                  >
                    Sv {signed(sv.bonus.total)}{sv.proficient ? '•' : ''}
                  </button>
                </div>
              {/each}
            </div>

            <div class="hvitals__passives">
              <span>PP <b>{heroDerived.passives.perception.total}</b></span>
              <span>PI <b>{heroDerived.passives.insight.total}</b></span>
              <span>PInv <b>{heroDerived.passives.investigation.total}</b></span>
              <span>SPD <b>{heroDerived.movement.walk}ft</b></span>
              <span>PB <b>{signed(heroDerived.proficiencyBonus)}</b></span>
            </div>

            {#if heroResourcePills.length > 0}
              <div class="hvitals__res">
                {#each heroResourcePills as rp (rp.id)}
                  {#if rp.isPool}
                    <button
                      type="button"
                      class="hvitals__rpill hvitals__rpill--btn"
                      title={`Click to spend/reset ${rp.label}`}
                      onclick={() => void cyclePoolPip(rp.id)}
                    >
                      <span>{rp.label}</span>
                      {#if rp.max <= 5}
                        <span class="hvitals__pips" aria-label={rp.value}>
                          {#each Array.from({ length: rp.max }, (_, idx) => idx) as idx (idx)}
                            <i class="hvitals__pip" data-on={idx < rp.cur ? 'true' : 'false'}></i>
                          {/each}
                        </span>
                      {:else}
                        <b>{rp.value}</b>
                      {/if}
                    </button>
                  {:else}
                    <span class="hvitals__rpill">
                      {rp.label} <b>{rp.value}</b>
                    </span>
                  {/if}
                {/each}
              </div>
            {/if}
          </div>
        {/if}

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
        showCloak={heroHasCloak}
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
        {@const enemyHitPopups = client.damagePopups.filter((p) => p.targetId === enemy.id && !p.isHeal)}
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
          data-impact-shake={enemyHitPopups.length > 0 ? 'true' : undefined}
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
              {#if enemy.ac != null}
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
              {pop.isCrit ? `CRIT -${pop.amount}!` : `-${pop.amount}!`}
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
    padding: 12px 24px 236px;
    gap: 12px;
    pointer-events: none;
  }

  .zones {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    max-width: min(56vw, 720px);
    pointer-events: auto;
  }

  .zones__row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .init-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 3px 8px;
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    border: 1.5px solid var(--frame-metal, var(--slab-3));
    box-shadow: var(--shadow-hard-sm);
  }

  .init-strip__round {
    padding: 2px 6px;
    background: var(--signal);
    color: var(--on-signal);
    font: 900 11px/1 var(--font-m);
    letter-spacing: 0.05em;
  }

  .init-strip__chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 7px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 700 11px/1.1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .init-strip__chip[data-side='hostile'] {
    border-color: color-mix(in srgb, var(--offence) 55%, var(--slab-3));
  }

  .init-strip__chip[data-selected='true'] {
    border-color: var(--heal-hot, var(--signal));
    color: var(--cream);
  }

  .init-strip__chip[data-active='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
    box-shadow: 0 0 8px color-mix(in srgb, var(--signal) 65%, transparent);
  }

  .init-strip__cond {
    font: 700 11px/1 var(--font-m);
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

  .standee-arena {
    width: 100%;
    max-width: 1280px;
    margin: auto 0;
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

  .hstand__respec {
    padding: 3px 10px;
    border: 1.5px solid var(--frame-metal);
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    color: var(--cream-2);
    font: 800 11px/1.15 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    box-shadow: var(--shadow-hard-sm);
    cursor: pointer;
    transition: transform 90ms var(--ease), color 90ms var(--ease);
  }

  .hstand__respec:hover {
    transform: translateY(-1px);
    color: var(--signal);
    border-color: var(--signal);
  }

  .hstand__vitals {
    width: clamp(224px, 19vw, 272px);
    padding: 5px 6px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-sm);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .hvitals__gear {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 3px;
  }

  .hvitals__gchip {
    padding: 2px 6px;
    background: var(--slab-2);
    border: 1px solid var(--frame-metal, var(--slab-3));
    color: var(--cream);
    font: 700 11px/1.1 var(--font-d);
    max-width: 120px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }

  .hvitals__gchip:hover {
    border-color: var(--signal);
    color: var(--signal-hot, var(--signal));
  }

  .hvitals__abs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 3px;
  }

  .hvitals__ab {
    padding: 2px 3px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    color: var(--cream);
    font-variant-numeric: tabular-nums;
  }

  .hvitals__ab-chk,
  .hvitals__ab-sv {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    cursor: pointer;
  }

  .hvitals__ab-chk:hover span,
  .hvitals__ab-sv:hover {
    color: var(--signal-hot, var(--signal));
  }

  .hvitals__ab-chk span {
    font: 800 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .hvitals__ab-chk strong {
    font: 800 11px/1.05 var(--font-m);
    color: var(--cream);
    white-space: nowrap;
  }

  .hvitals__ab-sv {
    border-top: 1px solid var(--slab-3);
    padding-top: 1px;
    font: 700 11px/1.05 var(--font-m);
    color: var(--cream-2);
  }

  .hvitals__passives {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 7px;
    padding-top: 2px;
    border-top: 1px solid var(--slab-3);
    font: 600 11px/1.15 var(--font-m);
    color: var(--cream-2);
    font-variant-numeric: tabular-nums;
  }

  .hvitals__passives b {
    color: var(--cream);
  }

  .hvitals__res {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 3px;
  }

  .hvitals__rpill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 5px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
    font-variant-numeric: tabular-nums;
  }

  .hvitals__rpill--btn {
    cursor: pointer;
  }

  .hvitals__rpill--btn:hover {
    border-color: var(--signal);
  }

  .hvitals__pips {
    display: inline-flex;
    gap: 2px;
  }

  .hvitals__pip {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    border: 1px solid var(--ink-hard);
    background: var(--slab-3);
  }

  .hvitals__pip[data-on='true'] {
    background: var(--heal-hot, var(--signal));
  }

  .hvitals__rpill b {
    color: var(--heal-hot, var(--signal));
  }

  .hstand__frame {
    position: relative;
    width: clamp(160px, 13.8vw, 196px);
    height: clamp(188px, 24.5vh, 226px);
    border: 3px solid var(--frame-metal-hi, var(--ink-hard));
    background: var(--slab);
    box-shadow: var(--shadow-hard-lg);
    overflow: hidden;
  }

  .hstand__canvas {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
    object-position: 50% 18%;
  }

  .hstand__crest {
    width: 100%;
    height: 100%;
    padding: 14px 10px 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    background:
      radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--signal) 18%, transparent), transparent 68%),
      linear-gradient(180deg, color-mix(in srgb, var(--slab-2) 92%, var(--ink-hard)) 0%, var(--slab) 100%);
  }

  .hstand__crest :global(.hstand__crest-svg) {
    width: clamp(92px, 8.5vw, 118px);
    height: clamp(92px, 8.5vw, 118px);
    filter: drop-shadow(0 4px 0 var(--ink-hard));
  }

  .hstand__crest-role {
    font: 700 11px/1.15 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--cream-2);
    text-align: center;
    max-width: 100%;
  }

  .hstand__plate {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 5px 8px;
    background: color-mix(in srgb, var(--slab) 94%, transparent);
    color: var(--cream);
    border-top: 2px solid var(--frame-metal);
    font: 900 11.5px/1.15 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    text-align: center;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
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
    width: clamp(148px, 12.6vw, 184px);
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

  .estand[data-impact-shake='true'] {
    animation: standee-recoil 280ms cubic-bezier(0.2, 0.9, 0.3, 1) 45ms;
  }

  @keyframes standee-recoil {
    0% {
      transform: translateX(0) rotate(0deg);
    }
    20% {
      transform: translateX(-7px) rotate(-2.5deg) scale(1.03);
    }
    45% {
      transform: translateX(6px) rotate(2deg);
    }
    70% {
      transform: translateX(-4px) rotate(-1deg);
    }
    100% {
      transform: translateX(0) rotate(0deg);
    }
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
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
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

  @media (max-height: 780px) and (min-width: 901px) {
    .stage-view {
      padding: 8px 20px 186px;
    }
    .hstand__frame {
      height: clamp(142px, 20vh, 184px);
    }
  }

  @media (max-width: 900px) and (min-width: 641px) {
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

  @media (max-width: 640px) {
    .stage-view {
      padding: 6px 8px;
      gap: 6px;
      justify-content: flex-start;
    }
    .zones {
      max-width: 100%;
      gap: 4px;
    }
    .zone-chip {
      min-height: 24px;
      padding: 3px 8px;
      font-size: 11px;
    }
    .standee-arena {
      margin: 4px 0 0;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .hero-cluster {
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
    }
    .hstand__frame {
      width: clamp(128px, 39vw, 152px);
      height: 152px;
    }
    .hstand__vitals {
      width: min(346px, calc(100vw - 24px));
    }
    :global(.hero-orbs) {
      max-width: 100%;
      gap: 6px;
      justify-content: center;
    }
    .enemy-cluster {
      justify-content: center;
      gap: 8px;
    }
    .estand {
      width: clamp(128px, 39vw, 152px);
    }
    .estand__art {
      height: 100px;
    }
  }
</style>
