<script lang="ts">
  import {
    RANGE_BAND_ORDER,
    type ProjectedCombatant,
    type RangeBand,
    type SpatialZone,
  } from '@chadwick/core';
  import { CLASS_CRESTS, FALLBACK_CLASS_CREST, renderEnemyStandeeSvg, sfx } from '@chadwick/graphics';
  import chadwickPortrait from '../../assets/chadwick-portrait.webp';
  import ConditionStamp from '../../components/ConditionStamp.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';
  import { getTheme } from '../../lib/theme.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';
  import DmCombatantInspector from './DmCombatantInspector.svelte';

  interface Props {
    client: TableClient;
    selectedCombatantId: string | null;
    inspectorOpen: boolean;
    onselect: (combatantId: string) => void;
    oncloseinspector: () => void;
  }

  let {
    client,
    selectedCombatantId,
    inspectorOpen,
    onselect,
    oncloseinspector,
  }: Props = $props();

  const view = $derived(client.campaignView);
  const scene = $derived(client.activeScene);
  const encounter = $derived(view?.encounter ?? null);
  const spatial = $derived(scene?.spatial);

  const allCombatants = $derived<ProjectedCombatant[]>(
    encounter ? Object.values(encounter.combatants) : [],
  );

  const activeTurnId = $derived(
    encounter?.activeCombatantId ??
      encounter?.order[encounter?.turnIndex ?? 0]?.combatantId ??
      null,
  );

  const selectedCombatant = $derived(
    selectedCombatantId && encounter?.combatants[selectedCombatantId]
      ? encounter.combatants[selectedCombatantId]!
      : null,
  );

  const zoneColumns = $derived.by<Array<{ id: string; name: string; subtitle: string; hazard?: string; occupants: ProjectedCombatant[] }>>(() => {
    if (!spatial) {
      return [
        {
          id: 'band-near',
          name: 'Staging Table',
          subtitle: 'Active Combatants',
          occupants: allCombatants,
        },
      ];
    }

    if (spatial.mode === 'zones') {
      const zones: SpatialZone[] = Object.values(spatial.zones);
      const fallbackZoneId = zones[0]?.id ?? 'zone-default';
      return zones.map((z) => {
        const occ = allCombatants.filter((c) => {
          const pl = spatial.placements[c.id];
          return pl ? pl.zoneId === z.id : z.id === fallbackZoneId;
        });
        const bits: string[] = [];
        if (z.elevation !== 0) bits.push(`${z.elevation > 0 ? '+' : ''}${z.elevation}ft`);
        if (z.terrain !== 'normal') bits.push(z.terrain);
        if (z.light !== 'bright') bits.push(z.light);
        return {
          id: z.id,
          name: z.name,
          subtitle: bits.join(' · ') || 'Clear Floor',
          hazard: z.hazard?.name,
          occupants: occ,
        };
      });
    }

    if (spatial.mode === 'theater') {
      return RANGE_BAND_ORDER.map((band: RangeBand) => {
        const occ = allCombatants.filter((c) => {
          const b = spatial.bands[c.id] ?? spatial.positions[c.id]?.band ?? 'near';
          return b === band;
        });
        const dist =
          band === 'engaged'
            ? '5 ft'
            : band === 'near'
              ? '10–30 ft'
              : band === 'far'
                ? '35–80 ft'
                : '90+ ft';
        return {
          id: `band-${band}`,
          name: band.toUpperCase(),
          subtitle: dist,
          occupants: occ,
        };
      });
    }

    return [
      {
        id: 'grid-stage',
        name: 'Tactical Grid',
        subtitle: `${spatial.gridMeta.width}×${spatial.gridMeta.height}`,
        occupants: allCombatants,
      },
    ];
  });

  function hpBand(c: ProjectedCombatant): 'healthy' | 'bloodied' | 'down' {
    if (c.hpView.mode !== 'exact') return 'healthy';
    if (c.hpView.cur <= 0) return 'down';
    return c.hpView.cur <= Math.floor(c.hpView.max / 2) ? 'bloodied' : 'healthy';
  }

  function hpLabel(c: ProjectedCombatant): string {
    if (c.hpView.mode === 'exact') {
      return `${c.hpView.cur}/${c.hpView.max}${c.hpView.temp > 0 ? `+${c.hpView.temp}` : ''}`;
    }
    return c.hpView.mode.toUpperCase();
  }

  function hpPct(c: ProjectedCombatant): number {
    if (c.hpView.mode !== 'exact') return 100;
    return Math.max(0, Math.min(100, Math.round((c.hpView.cur / Math.max(1, c.hpView.max)) * 100)));
  }

  function heroPortrait(c: ProjectedCombatant): string | null {
    if (c.portrait) return c.portrait;
    if (c.characterId && view?.party[c.characterId]?.identity.portrait) {
      return view.party[c.characterId]!.identity.portrait ?? null;
    }
    if (c.characterId === 'hero-chadwick' || /chadwick/i.test(c.name)) {
      return chadwickPortrait;
    }
    return null;
  }

  function heroCrest(c: ProjectedCombatant) {
    const hero = c.characterId ? view?.party?.[c.characterId] : undefined;
    const cls = hero?.classes?.[0]?.id?.toLowerCase() ?? '';
    return CLASS_CRESTS[cls] ?? FALLBACK_CLASS_CREST;
  }

  function moveSelectedToColumn(colId: string): void {
    if (!selectedCombatantId || !scene) return;
    if (scene.spatial.mode === 'zones' && scene.spatial.zones[colId]) {
      sfx('click');
      void client.dispatch({
        type: 'spatial:move_combatant',
        sceneId: scene.id,
        move: { combatantId: selectedCombatantId, kind: 'move_to_zone', zoneId: colId, override: true },
      });
    } else if (scene.spatial.mode === 'theater' && colId.startsWith('band-')) {
      const band = colId.slice(5) as RangeBand;
      sfx('click');
      void client.dispatch({
        type: 'spatial:move_combatant',
        sceneId: scene.id,
        move: { combatantId: selectedCombatantId, kind: 'set_band', band },
      });
    }
  }
</script>

<section class="dm-stage" data-testid="dm-tactical-stage" aria-label="DM Tactical War Stage">
  <div class="dm-stage__board" data-mode={spatial?.mode ?? 'zones'}>
    {#each zoneColumns as col (col.id)}
      <div
        class="dm-zone"
        data-zone-id={col.id}
        role="region"
        aria-label={`Zone ${col.name}`}
      >
        <header class="dm-zone__head">
          <div class="dm-zone__meta">
            <strong class="dm-zone__name">{col.name}</strong>
            <span class="dm-zone__sub">{col.subtitle}</span>
          </div>
          {#if col.hazard}
            <span class="dm-zone__hazard">{col.hazard}</span>
          {/if}
          {#if selectedCombatant}
            <button
              type="button"
              class="dm-zone__move"
              onclick={() => moveSelectedToColumn(col.id)}
            >
              Move {selectedCombatant.name.split(' ')[0]}
            </button>
          {/if}
        </header>

        <div class="dm-zone__grid">
          {#each col.occupants as c (c.id)}
            {@const role = c.side === 'party' ? 'hero' : c.kind === 'npc' ? 'npc' : 'enemy'}
            {@const band = hpBand(c)}
            {@const isSelected = selectedCombatantId === c.id}
            {@const isTurn = activeTurnId === c.id}
            {@const portrait = role === 'hero' ? heroPortrait(c) : null}
            {@const crest = role === 'hero' ? heroCrest(c) : null}
            {@const enemySvg =
              role !== 'hero'
                ? renderEnemyStandeeSvg({
                    id: c.id,
                    name: c.name,
                    bloodied: band === 'bloodied',
                    down: band === 'down',
                    theme: getTheme(),
                  })
                : ''}
            <button
              type="button"
              class="dm-standee"
              data-standee-id={c.id}
              data-standee-role={role}
              data-combatant-name={c.name}
              data-hp-band={band}
              data-targeted={isSelected ? 'true' : 'false'}
              data-active-turn={isTurn ? 'true' : 'false'}
              data-hidden-foe={c.visibility.hidden ? 'true' : 'false'}
              aria-pressed={isSelected}
              use:tipTrigger={{ key: `combatant:${c.id}:ac`, slow: true }}
              onclick={() => {
                sfx('click');
                onselect(c.id);
              }}
            >
              {#if isTurn}
                <span class="dm-standee__turn">ACTIVE</span>
              {/if}
              {#if c.visibility.hidden}
                <span class="dm-standee__stealth">HIDDEN</span>
              {/if}

              <div class="dm-standee__art">
                {#if role === 'hero'}
                  {#if portrait}
                    <img src={portrait} alt={c.name} class="dm-standee__img" />
                  {:else if crest}
                    <div class="dm-standee__crest" style:color={crest.accent}>
                      <svg viewBox="0 0 96 96" width="64" height="64" aria-hidden="true">
                        {@html crest.svgInner}
                      </svg>
                    </div>
                  {/if}
                {:else}
                  {@html enemySvg}
                {/if}
              </div>

              <div class="dm-standee__plate">
                <div class="dm-standee__top">
                  <strong class="dm-standee__name">{c.name}</strong>
                  <span class="dm-standee__ac">AC {c.ac?.total ?? '?'}</span>
                </div>

                <div class="dm-standee__bar" aria-hidden="true">
                  <div class="dm-standee__fill" data-band={band} style:width={`${hpPct(c)}%`}></div>
                </div>

                <div class="dm-standee__stats">
                  <span class="dm-standee__hp" data-band={band}>{hpLabel(c)} HP</span>
                  {#if role !== 'hero'}
                    <span class="dm-standee__vis">
                      {c.visibility.hpVisibility === 'exact' ? 'EXACT' : c.visibility.hpVisibility === 'bloodied' ? 'BLOOD' : 'NO-HP'}
                      {c.visibility.acVisible ? '' : '·AC?'}
                    </span>
                  {/if}
                </div>

                {#if c.conditions.length > 0 || c.concentration}
                  <div class="dm-standee__conds">
                    {#if c.concentration}
                      <ConditionStamp label="CONC" territory="arcane" size="sm" tooltipKey="concentration" />
                    {/if}
                    {#each c.conditions.slice(0, 3) as cond (cond)}
                      <ConditionStamp label={cond} size="sm" tooltipKey={`cond-${cond}`} />
                    {/each}
                  </div>
                {/if}
              </div>

              {#each client.damagePopups.filter((p) => p.targetId === c.id) as pop (pop.id)}
                <span
                  class="dm-standee__pop"
                  data-testid="damage-popup"
                  data-target-standee-id={pop.targetId}
                  data-damage-amount={pop.amount}
                  role="status"
                >
                  {pop.isHeal ? `+${pop.amount}` : `-${pop.amount}`}
                </span>
              {/each}
            </button>
          {/each}
        </div>
      </div>
    {/each}
  </div>

  {#if inspectorOpen && selectedCombatant}
    <DmCombatantInspector
      {client}
      combatant={selectedCombatant}
      onclose={oncloseinspector}
    />
  {/if}
</section>

<style>
  .dm-stage {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
    overflow-y: auto;
    padding: 8px 8px 168px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    pointer-events: auto;
  }

  .dm-stage__board {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
    gap: 8px;
    align-items: start;
  }

  .dm-zone {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 7px;
    background: color-mix(in srgb, var(--slab) 76%, transparent);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
  }

  .dm-zone__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding-bottom: 6px;
    border-bottom: 1.5px solid var(--slab-3);
  }

  .dm-zone__meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .dm-zone__name {
    font: 900 13px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dm-zone__sub {
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .dm-zone__hazard {
    padding: 2px 6px;
    background: var(--offence);
    color: var(--on-offence);
    border: 1px solid var(--ink-hard);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
  }

  .dm-zone__move {
    padding: 3px 8px;
    background: var(--signal);
    color: var(--on-signal);
    border: 1.5px solid var(--ink-hard);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .dm-zone__grid {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: stretch;
  }

  .dm-standee {
    position: relative;
    width: 146px;
    display: flex;
    flex-direction: column;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    text-align: left;
    transition: transform 90ms var(--ease), box-shadow 90ms var(--ease);
  }

  .dm-standee:hover {
    transform: translateY(-3px);
  }

  .dm-standee[data-standee-role='hero'] {
    border-color: var(--defence-hot, var(--defence));
  }

  .dm-standee[data-targeted='true'] {
    border-color: var(--signal);
    box-shadow: 0 0 0 2px var(--signal), var(--shadow-hard-md);
  }

  .dm-standee[data-active-turn='true'] {
    box-shadow: 0 0 0 2px var(--heal-hot), var(--shadow-hard-md);
  }

  .dm-standee[data-hidden-foe='true'] {
    border-style: dashed;
    opacity: 0.85;
  }

  .dm-standee__turn,
  .dm-standee__stealth {
    position: absolute;
    top: -9px;
    z-index: 4;
    padding: 2px 6px;
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.06em;
  }

  .dm-standee__turn {
    left: 6px;
    background: var(--signal);
    color: var(--on-signal);
  }

  .dm-standee__stealth {
    right: 6px;
    background: var(--arcane);
    color: var(--on-arcane);
  }

  .dm-standee__art {
    width: 100%;
    height: 92px;
    overflow: hidden;
    background: var(--slab-2);
    border-bottom: 2px solid var(--ink-hard);
    display: grid;
    place-items: center;
  }

  .dm-standee__art :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }

  .dm-standee__img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 18%;
  }

  .dm-standee__crest {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
  }

  .dm-standee__plate {
    padding: 5px 6px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .dm-standee__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 4px;
  }

  .dm-standee__name {
    font: 900 11px/1.1 var(--font-d);
    font-stretch: 86%;
    text-transform: uppercase;
    letter-spacing: 0.01em;
    color: var(--cream);
    min-width: 0;
    overflow-wrap: normal;
    word-break: normal;
  }

  .dm-standee__ac {
    font: 900 11px/1.1 var(--font-m);
    color: var(--signal-hot, var(--signal));
    flex: none;
    padding-top: 1px;
  }

  .dm-standee__bar {
    width: 100%;
    height: 6px;
    background: var(--slab-3);
    border: 1px solid var(--ink-hard);
  }

  .dm-standee__fill {
    height: 100%;
    background: var(--heal);
  }

  .dm-standee__fill[data-band='bloodied'] {
    background: var(--offence);
  }

  .dm-standee__fill[data-band='down'] {
    background: var(--ink-hard);
  }

  .dm-standee__stats {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    font: 700 11px/1 var(--font-m);
  }

  .dm-standee__hp {
    color: var(--cream);
    font-variant-numeric: tabular-nums;
  }

  .dm-standee__vis {
    color: var(--cream-2);
  }

  .dm-standee__conds {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    margin-top: 2px;
  }

  .dm-standee__pop {
    position: absolute;
    top: -12px;
    left: 50%;
    transform: translateX(-50%) rotate(-8deg);
    padding: 2px 7px;
    background: var(--offence);
    color: var(--on-offence);
    border: 2px solid var(--ink-hard);
    font: 900 14px/1 var(--font-d);
    pointer-events: none;
  }

  @media (max-width: 960px) {
    .dm-stage {
      min-height: auto;
      padding: 10px 10px 16px;
    }

    .dm-stage__board {
      grid-template-columns: 1fr;
    }

    .dm-standee {
      width: calc(50% - 5px);
      min-width: 152px;
    }
  }
</style>
