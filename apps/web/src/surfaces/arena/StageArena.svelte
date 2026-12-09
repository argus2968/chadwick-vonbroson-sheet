<script lang="ts">
  import { ABILITY_KEYS, SKILLS, derivedOf, signed, type ProjectedCombatant, type ResourcePool, type Spell } from '@chadwick/core';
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
  import MountCard from './MountCard.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);
  const heroCombatant = $derived(client.activeHeroCombatant);
  const scene = $derived(client.activeScene);
  const enemies = $derived(client.visibleEnemies);
  const mood = $derived(client.stageMoodFlags);

  let editingAcEnemyId = $state<string | null>(null);
  let acDraftVal = $state<string>('');
  let addingFoe = $state(false);
  let newFoeName = $state('Corsair Raider');
  let newFoeAc = $state(14);
  let newFoeHp = $state(32);

  type HeroSheetTab = 'stats' | 'gear' | 'spells' | 'traits';
  let sheetTab = $state<HeroSheetTab>('stats');
  let showAllSkills = $state(false);
  let expandedFeatId = $state<string | null>(null);

  function maxOfPool(pool: ResourcePool): number {
    return pool.max === 'pb' ? (heroDerived?.proficiencyBonus ?? 3) : pool.max;
  }

  const equippedItems = $derived.by(() => {
    if (!hero) return [];
    return hero.items.filter((it) => 'slot' in it.loc);
  });

  const carriedItems = $derived.by(() => {
    if (!hero) return [];
    return hero.items.filter((it) => !('slot' in it.loc) && it.kind !== 'coin');
  });

  const skillRows = $derived.by(() => {
    if (!heroDerived) return [];
    const all = SKILLS.map((sk) => {
      const ds = heroDerived.skills[sk.key];
      return { key: sk.key, name: sk.name, ability: sk.ability, rank: ds.rank, total: ds.bonus.total };
    });
    if (showAllSkills) return all;
    const prof = all.filter((s) => s.rank > 0).sort((a, b) => b.rank - a.rank || b.total - a.total);
    return prof.length > 0 ? prof : all.slice(0, 8);
  });

  const sortedSpells = $derived.by(() => {
    if (!hero) return [];
    return [...hero.spells].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  });

  async function quickCastSpell(sp: Spell, anchorEl: HTMLElement | null): Promise<void> {
    if (!hero) return;
    sfx('card-play');
    if (sp.concentration) {
      await client.setHeroConcentration(sp.name);
    }
    if (sp.level > 0) {
      const slotPool = hero.resources.find((r) => /slot/i.test(r.name) && r.cur > 0);
      if (slotPool) {
        const nextResources = hero.resources.map((r) => (r.id === slotPool.id ? { ...r, cur: Math.max(0, r.cur - 1) } : r));
        await client.updateActiveHero({ ...hero, resources: nextResources });
      }
    }
    const atkBonus = heroDerived?.spellcasting.attackBonus.total ?? 5;
    client.rollManualDie(20, atkBonus, `Cast ${sp.name}`, anchorEl);
  }

  const encounterOrder = $derived.by(() => {
    const enc = client.campaignView?.encounter;
    if (!enc) return null;
    const activeId = enc.activeCombatantId ?? enc.order[enc.turnIndex]?.combatantId ?? null;
    const entries = enc.order
      .map((item) => enc.combatants[item.combatantId])
      .filter((c): c is ProjectedCombatant => Boolean(c && !c.visibility?.hidden));
    const activeCombatant = activeId ? enc.combatants[activeId] ?? null : null;
    const isMyTurn = Boolean(activeId && (activeId === heroCombatant?.id || activeId === client.activeHeroKey));
    return { round: enc.round, activeId, activeCombatant, isMyTurn, entries };
  });

  const heroResourcePills = $derived.by(() => {
    if (!hero) return [];
    const pills: Array<{ id: string; label: string; cur: number; max: number; value: string; isPool: boolean }> = [];
    for (const r of hero.resources) {
      if (/^slots?-\d$/i.test(r.id) && r.cur === 0 && maxOfPool(r) === 0) continue;
      const mx = maxOfPool(r);
      const shortLab = r.name
        .replace(/Favored by the Gods/i, 'Favored')
        .replace(/Ring of Spell Storing/i, 'Spell Ring')
        .replace(/Clockwork Amulet/i, 'Clockwork')
        .replace(/Sorcerer Slots \(1st\)/i, 'Lv1 Slots')
        .replace(/1st-Level Slots/i, 'Lv1 Slots')
        .replace(/Blessing of the Raven Queen/i, 'Raven Queen');
      pills.push({ id: r.id, label: shortLab, cur: r.cur, max: mx, value: `${r.cur}/${mx}`, isPool: true });
    }
    return pills;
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

  const isChadwickHero = $derived(
    Boolean(hero && (client.activeHeroKey === 'chadwick' || /\bchadwick\b/i.test(hero.identity.name))),
  );
  const explicitPortrait = $derived.by<string | null>(() => {
    const custom = client.activeHeroKey ? client.customPortraits[client.activeHeroKey] : undefined;
    if (custom) return custom;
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

  const heroHpCur = $derived(
    heroCombatant?.hpView.mode === 'exact' ? heroCombatant.hpView.cur : hero?.vitals.hp ?? 10,
  );
  const isAtZeroHp = $derived(heroHpCur <= 0);
  const sneakDice = $derived(heroDerived?.sneakAttack.dice ?? 0);
  const sneakReady = $derived(
    sneakDice > 0 &&
      !client.targetSituations.crowded &&
      (mood.adv ||
        client.targetSituations.grantsAdv ||
        client.targetSituations.allyNear ||
        Boolean(hero?.classes?.some((c) => /swashbuckler/i.test(c.subclass ?? '')))),
  );

  const portraitState = $derived<ReactivePortraitState>({
    src: portraitSrc ?? chadwickPortrait,
    alt: hero?.identity.name ?? 'Hero Standee',
    cloakOn: heroHasCloak,
    unseen: mood.unseen,
    concentrating: mood.conc,
    lowHp: mood.low,
    down: isAtZeroHp,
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
    { id: 'hidden', label: 'Hide', active: mood.unseen, tooltipKey: 'st-hidden', detail: 'Unseen chiaroscuro & Advantage' },
    { id: 'displaced', label: 'Cloak', active: heroHasCloak, tooltipKey: 'cloak-displacement', detail: 'Cloak of Displacement (Disadv vs you)' },
    { id: 'steady-aim', label: 'Aim', active: mood.adv, tooltipKey: 'steady-aim', detail: 'Advantage on next attack' },
    { id: 'concentration', label: 'Conc', active: mood.conc, tooltipKey: 'concentration', detail: heroCombatant?.concentration?.spellName ?? 'Concentration' },
    { id: 'dodging', label: 'Dodge', active: Boolean(hero?.combat.selfStates?.includes('dodging') || heroCombatant?.dodging), tooltipKey: 'st-dodging', detail: 'Dodge action active' },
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
    if (c.hpView.mode === 'bloodied') return c.hpView.status;
    return c.hpView.status === 'down' ? 'down' : 'hidden';
  }

  function enemyHpLabel(c: ProjectedCombatant): string {
    if (c.hpView.mode === 'exact') return `${c.hpView.cur}/${c.hpView.max} HP`;
    if (c.hpView.mode === 'bloodied') return c.hpView.status.toUpperCase();
    return c.hpView.status === 'down' ? 'DOWN' : 'UNREVEALED';
  }

  function enemyAcDisplay(c: ProjectedCombatant): { text: string; value: number | null } {
    if (c.ac != null) return { text: `AC ${c.ac.total}`, value: c.ac.total };
    const br = client.enemyAcBrackets[c.id];
    if (br?.knownAc != null) return { text: `AC ~${br.knownAc}`, value: br.knownAc };
    if (br?.minAc != null && br?.maxAc != null) return { text: `AC ${br.minAc}–${br.maxAc}`, value: null };
    if (br?.minAc != null) return { text: `AC ≥${br.minAc}`, value: null };
    if (br?.maxAc != null) return { text: `AC ≤${br.maxAc}`, value: null };
    return { text: 'AC ?', value: null };
  }

  function computeHitOdds(hitBonus: number, ac: number): number {
    const need = Math.max(2, Math.min(20, ac - hitBonus));
    const singleMiss = (need - 1) / 20;
    const hasAdv = mood.adv || client.targetSituations.grantsAdv;
    const hasElven = Boolean(hero?.features.some((f) => /elven accuracy/i.test(f.name)));
    if (hasAdv) {
      const pMiss = Math.pow(singleMiss, hasElven ? 3 : 2);
      return Math.round((1 - pMiss) * 100);
    }
    return Math.round((1 - singleMiss) * 100);
  }

  const targetedEnemy = $derived(
    enemies.find((e) => e.id === client.targetedEnemyId) ?? enemies[0] ?? null,
  );

  const liveHoverReadout = $derived.by(() => {
    const card = client.hoveredCard;
    if (!card || !targetedEnemy) return null;
    if (card.saveDc) {
      return `${card.name} · DC ${card.saveDc} ${card.saveAbility ?? 'DEX'} · ${card.damageFormula ?? ''}`;
    }
    if (card.hitBonus === undefined) return null;
    const acInfo = enemyAcDisplay(targetedEnemy);
    const pct = acInfo.value !== null ? `${computeHitOdds(card.hitBonus, acInfo.value)}% HIT` : `${signed(card.hitBonus)} TO HIT`;
    const snk = sneakReady && card.kind === 'attack' ? ` +${sneakDice}d6 Sneak` : '';
    return `${card.name} vs ${targetedEnemy.name} · ${pct} · ${card.damageFormula ?? '1d8'}${snk}`;
  });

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

  function onPortraitFileSelected(targetKey: string, e: Event): void {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        client.setCustomPortrait(targetKey, reader.result);
      }
    };
    reader.readAsDataURL(file);
  }
</script>

<section class="stage-view" aria-label="Living Combat Stage">
  <!-- Top Sculpted Spatial Zones & Round Turn Order Ribbon -->
  <div class="zones" data-testid="stage-zones" role="region" aria-label="Spatial Zones and Turn Order">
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

    <div class="zones__row">
      {#each zones as z (z.id)}
        <div class="zone-wrap" data-zone-id={z.id} role="region" aria-label={`Zone: ${z.name}`}>
          <button type="button" class="zone-chip" onclick={() => moveHeroToZone(z.id)}>
            <strong>{z.name}</strong>
            {#if z.elevation !== 0}
              <span>{z.elevation > 0 ? `+${z.elevation}ft` : `${z.elevation}ft`}</span>
            {/if}
          </button>
        </div>
      {/each}
    </div>
  </div>

  {#if client.arenaTab === 'explore' || client.arenaTab === 'social'}
    <ExploreSocialPanel {client} mode={client.arenaTab} />
  {/if}

  <div class="standee-arena">
    <!-- Left Living D&D 5e Character Sheet Dock (Inset >= 20px, Strictly Above Card Hand) -->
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
        aria-label={`${hero?.identity.name ?? 'Hero'} character sheet dock`}
      >
        <!-- Compact Sculpted Portrait + Hero Banner + Status Orbs -->
        <div class="hstand__top-row">
          <div class="hstand__frame" data-portrait-mode={portraitSrc ? 'portrait' : 'crest'}>
            {#if portraitSrc}
              <canvas class="hstand__canvas" use:portraitAction></canvas>
            {:else}
              <div class="hstand__crest" aria-label={`${hero?.identity.name ?? 'Hero'} class crest`}>
                {@html classCrestSvg}
              </div>
            {/if}
            <label class="hstand__upload" title="Upload custom hero portrait">
              <span>📷</span>
              <input
                type="file"
                accept="image/*"
                class="sr-only-input"
                onchange={(e) => onPortraitFileSelected(client.activeHeroKey ?? 'chadwick', e)}
              />
            </label>
          </div>

          <div class="hstand__id-col">
            <div class="hstand__id-head">
              <strong class="hstand__name">{hero?.identity.name ?? 'Hero'}</strong>
              <span class="hstand__sub">
                Lv {hero?.level ?? 5} · {hero?.identity.race ?? 'Adventurer'}
              </span>
              <span class="hstand__cls">{hero?.identity.classLabel ?? heroClassId}</span>
            </div>

            {#if hero && heroDerived}
              <div class="hstand__micro-vitals">
                <span>SPD <b>{heroDerived.movement.fly > 0 ? `${heroDerived.movement.fly}ft fly` : `${heroDerived.movement.walk}ft`}</b></span>
                <span>PB <b>{signed(heroDerived.proficiencyBonus)}</b></span>
                {#if heroDerived.spellcasting.saveDc.total > 0}
                  <span>DC <b>{heroDerived.spellcasting.saveDc.total}</b></span>
                {/if}
                <span>HD <b>{heroDerived.hitDice.currentText}</b></span>
              </div>
            {/if}

            <MedallionOrbs
              {orbs}
              showCloak={heroHasCloak}
              class="hero-orbs"
              ontoggle={(id) => {
                void client.toggleConditionOrState(id as never);
              }}
            />
          </div>
        </div>

        {#if hero && heroDerived}
          <div class="hstand__vitals" data-testid="hero-vitals-strip" role="region" aria-label="D&D 5e Character Sheet">
            <!-- 4 Clear D&D Character Sheet Tabs -->
            <div class="cdock__tabs" role="tablist" aria-label="Character sheet tabs">
              <button
                type="button"
                role="tab"
                class="cdock__tab"
                aria-selected={sheetTab === 'stats'}
                onclick={() => {
                  sfx('click');
                  sheetTab = 'stats';
                }}
              >
                Stats
              </button>
              <button
                type="button"
                role="tab"
                class="cdock__tab"
                aria-selected={sheetTab === 'gear'}
                onclick={() => {
                  sfx('click');
                  sheetTab = 'gear';
                }}
              >
                Gear ({hero.items.filter((i) => i.kind !== 'coin').length})
              </button>
              <button
                type="button"
                role="tab"
                class="cdock__tab"
                aria-selected={sheetTab === 'spells'}
                onclick={() => {
                  sfx('click');
                  sheetTab = 'spells';
                }}
              >
                Spells ({hero.spells.length})
              </button>
              <button
                type="button"
                role="tab"
                class="cdock__tab"
                aria-selected={sheetTab === 'traits'}
                onclick={() => {
                  sfx('click');
                  sheetTab = 'traits';
                }}
              >
                Traits ({hero.features.length})
              </button>
            </div>

            <!-- Scrollable Character Sheet Body (NEVER overflows into bottom cards!) -->
            <div class="cdock__scroll">
              {#if sheetTab === 'stats'}
                <div class="hvitals__condbar">
                  <button
                    type="button"
                    class="hvitals__cond-btn"
                    data-testid="open-conditions-btn"
                    onclick={() => {
                      sfx('click');
                      client.conditionsModalOpen = true;
                    }}
                  >
                    + Condition [K]
                  </button>
                  {#if (hero.vitals.exhaustion ?? 0) > 0}
                    <span class="hvitals__exh">EXH {hero.vitals.exhaustion}</span>
                  {/if}
                  <button
                    type="button"
                    class="hvitals__respec-mini"
                    data-testid="studio-respec-btn"
                    aria-label="Edit Hero / Respec in Character Studio"
                    onclick={() => {
                      sfx('click');
                      client.openStudio();
                    }}
                  >
                    Respec
                  </button>
                </div>

                <!-- 6 Full Ability Score Cards (Score + Modifier + Save) -->
                <div class="hvitals__abs">
                  {#each ABILITY_KEYS as ab (ab)}
                    {@const row = heroDerived.abilities[ab]}
                    {@const sv = heroDerived.saves[ab]}
                    <div class="hvitals__ab">
                      <button
                        type="button"
                        class="hvitals__ab-chk"
                        data-ability={ab}
                        aria-label={`Roll ${ab} Check (${signed(row.mod)}, score ${row.score})`}
                        onclick={(e) => {
                          void client.rollAbilityOrSkill('ability', ab, `${ab} Check`, row.mod, e.currentTarget as HTMLElement);
                        }}
                      >
                        <span class="hvitals__ab-lab">{ab}</span>
                        <strong class="hvitals__ab-mod">{signed(row.mod)}</strong>
                        <small class="hvitals__ab-raw">{row.score}</small>
                      </button>
                      <button
                        type="button"
                        class="hvitals__ab-sv"
                        data-prof={sv.proficient ? 'true' : undefined}
                        aria-label={`Roll ${ab} Save (${signed(sv.bonus.total)})`}
                        onclick={(e) => {
                          void client.rollAbilityOrSkill('save', ab, `${ab} Save`, sv.bonus.total, e.currentTarget as HTMLElement);
                        }}
                      >
                        Save {signed(sv.bonus.total)}{sv.proficient ? '★' : ''}
                      </button>
                    </div>
                  {/each}
                </div>

                <!-- Passives Strip -->
                <div class="hvitals__passives">
                  <span>Perc <b>{heroDerived.passives.perception.total}</b></span>
                  <span>Insight <b>{heroDerived.passives.insight.total}</b></span>
                  <span>Invest <b>{heroDerived.passives.investigation.total}</b></span>
                </div>

                <!-- Click-to-Roll 2014 5e Skills right on Screen -->
                <div class="cdock__sec">
                  <div class="cdock__sec-head">
                    <strong>Skills (Click to Roll)</strong>
                    <button
                      type="button"
                      class="cdock__mini-btn"
                      onclick={() => {
                        sfx('click');
                        showAllSkills = !showAllSkills;
                      }}
                    >
                      {showAllSkills ? 'Proficient Only' : 'All 18 Skills'}
                    </button>
                  </div>
                  <div class="cdock__skills">
                    {#each skillRows as sk (sk.key)}
                      <button
                        type="button"
                        class="cdock__skill"
                        data-rank={sk.rank}
                        onclick={(e) => {
                          void client.rollAbilityOrSkill('skill', sk.key, sk.name, sk.total, e.currentTarget as HTMLElement);
                        }}
                      >
                        <span class="cdock__skill-name">
                          <i class="cdock__skill-pip">{sk.rank === 2 ? '◆' : sk.rank === 1 ? '●' : '○'}</i>
                          {sk.name}
                        </span>
                        <b class="cdock__skill-val">{signed(sk.total)}</b>
                      </button>
                    {/each}
                  </div>
                </div>

                <!-- Class Resources & Spell Slots -->
                {#if heroResourcePills.length > 0}
                  <div class="cdock__sec">
                    <div class="cdock__sec-head">
                      <strong>Resources &amp; Pools</strong>
                    </div>
                    <div class="hvitals__res">
                      {#each heroResourcePills as rp (rp.id)}
                        <button
                          type="button"
                          class="hvitals__rpill"
                          title={`Click to spend/restore ${rp.label}`}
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
                      {/each}
                    </div>
                  </div>
                {/if}

                {#if hero.mount}
                  <MountCard {client} />
                {/if}
              {:else if sheetTab === 'gear'}
                <div class="cdock__meta-bar">
                  <span>Attuned <b>{heroDerived.attunement.count}/{heroDerived.attunement.limit}</b></span>
                  <span>Gold <b>{Math.round(heroDerived.load.totalGp)} gp</b></span>
                  <span>Load <b>{Math.round(heroDerived.load.carried)}/{heroDerived.load.capacity} lb</b></span>
                </div>

                <div class="cdock__sec">
                  <div class="cdock__sec-head">
                    <strong>Equipped ({equippedItems.length})</strong>
                  </div>
                  <div class="cdock__list">
                    {#each equippedItems as item (item.id)}
                      <button
                        type="button"
                        class="cdock__row"
                        onclick={() => {
                          sfx('page-turn');
                          client.activeCodex = 'inventory';
                        }}
                      >
                        <span class="cdock__row-main">
                          <b>{item.name}</b>
                          <small>{'slot' in item.loc ? item.loc.slot.replace('-', ' ') : 'worn'}{item.attunement?.attuned ? ' · Attuned' : ''}</small>
                        </span>
                        <span class="cdock__tag" data-rarity={item.rarity ?? 'mundane'}>{item.rarity ?? 'gear'}</span>
                      </button>
                    {/each}
                  </div>
                </div>

                {#if carriedItems.length > 0}
                  <div class="cdock__sec">
                    <div class="cdock__sec-head">
                      <strong>Backpack ({carriedItems.length})</strong>
                    </div>
                    <div class="cdock__list">
                      {#each carriedItems as item (item.id)}
                        <button
                          type="button"
                          class="cdock__row"
                          onclick={() => {
                            sfx('page-turn');
                            client.activeCodex = 'inventory';
                          }}
                        >
                          <span class="cdock__row-main">
                            <b>{item.name}</b>
                            <small>{item.kind}</small>
                          </span>
                          <span class="cdock__tag">×{item.qty}</span>
                        </button>
                      {/each}
                    </div>
                  </div>
                {/if}

                <button
                  type="button"
                  class="cdock__cta"
                  onclick={() => {
                    sfx('page-turn');
                    client.activeCodex = 'inventory';
                  }}
                >
                  Open Paper-Doll &amp; 2014 Armorer [I]
                </button>
              {:else if sheetTab === 'spells'}
                <div class="cdock__meta-bar">
                  <span>Save DC <b>{heroDerived.spellcasting.saveDc.total}</b></span>
                  <span>Atk <b>{signed(heroDerived.spellcasting.attackBonus.total)}</b></span>
                  <span>Mod <b>{heroDerived.spellcasting.ability}</b></span>
                </div>

                <div class="cdock__list">
                  {#each sortedSpells as sp (sp.id)}
                    <div class="cdock__spell-row">
                      <div class="cdock__row-main">
                        <b>
                          <span class="cdock__lv">{sp.level === 0 ? 'C' : `L${sp.level}`}</span>
                          {sp.name}
                        </b>
                        <small>
                          {sp.castingTime === 'reaction' ? '1 Reaction' : sp.castingTime === 'bonus' ? '1 Bonus' : '1 Action'}
                          {sp.concentration ? ' · Conc' : ''}
                        </small>
                      </div>
                      <button
                        type="button"
                        class="cdock__cast-btn"
                        onclick={(e) => void quickCastSpell(sp, e.currentTarget as HTMLElement)}
                      >
                        Cast
                      </button>
                    </div>
                  {/each}
                </div>

                <button
                  type="button"
                  class="cdock__cta cdock__cta--arcane"
                  onclick={() => {
                    sfx('page-turn');
                    client.activeCodex = 'spellbook';
                  }}
                >
                  Open Illuminated Spellbook &amp; Library [S]
                </button>
              {:else}
                <div class="cdock__list">
                  {#each hero.features as feat (feat.id)}
                    {@const open = expandedFeatId === feat.id}
                    <div class="cdock__feat">
                      <button
                        type="button"
                        class="cdock__row"
                        aria-expanded={open}
                        onclick={() => {
                          sfx('click');
                          expandedFeatId = open ? null : feat.id;
                        }}
                      >
                        <span class="cdock__row-main">
                          <b>{feat.name}</b>
                          <small>{feat.source?.label ?? feat.source?.kind ?? 'Feature'}</small>
                        </span>
                        <span class="cdock__tag">{open ? '−' : '+'}</span>
                      </button>
                      {#if open}
                        <p class="cdock__feat-txt">{feat.detail || feat.brief}</p>
                      {/if}
                    </div>
                  {/each}
                </div>

                {#if hero.proficiencies?.languages?.length}
                  <div class="cdock__meta-bar">
                    <span>Languages: <b>{hero.proficiencies.languages.join(', ')}</b></span>
                  </div>
                {/if}

                <button
                  type="button"
                  class="cdock__cta"
                  onclick={() => {
                    sfx('page-turn');
                    client.activeCodex = 'features';
                  }}
                >
                  Open Features &amp; 12-Card Playbook [F]
                </button>
              {/if}
            </div>

            <!-- ALWAYS-VISIBLE 6-BUTTON FULL D&D DOSSIER BAR (1-Click Access, Never Hidden!) -->
            <div class="cdock__footer" role="group" aria-label="Open full D&D character dossiers">
              <button
                type="button"
                class="cdock__fbtn"
                data-testid="codex-open-inventory"
                title="Open Paper-Doll Inventory & 2014 Armorer (I)"
                onclick={() => {
                  sfx('page-turn');
                  client.activeCodex = 'inventory';
                }}
              >
                Gear <kbd>I</kbd>
              </button>
              <button
                type="button"
                class="cdock__fbtn"
                data-testid="codex-open-spellbook"
                title="Open Illuminated Spellbook Folio (S)"
                onclick={() => {
                  sfx('page-turn');
                  client.activeCodex = 'spellbook';
                }}
              >
                Spells <kbd>S</kbd>
              </button>
              <button
                type="button"
                class="cdock__fbtn"
                data-testid="codex-open-features"
                title="Open Features & 12-Card Playbook (F)"
                onclick={() => {
                  sfx('page-turn');
                  client.activeCodex = 'features';
                }}
              >
                Traits <kbd>F</kbd>
              </button>
              <button
                type="button"
                class="cdock__fbtn"
                data-testid="codex-open-journal"
                title="Open Journal, Notes & Rulings (J)"
                onclick={() => {
                  sfx('page-turn');
                  client.activeCodex = 'journal';
                }}
              >
                Journal <kbd>J</kbd>
              </button>
              <button
                type="button"
                class="cdock__fbtn"
                data-testid="codex-open-levels"
                title="Open Levels & Level-Up Wizard (L)"
                onclick={() => {
                  sfx('page-turn');
                  client.activeCodex = 'levels';
                }}
              >
                Levels <kbd>L</kbd>
              </button>
              <button
                type="button"
                class="cdock__fbtn cdock__fbtn--gold"
                data-testid="codex-open-sheet"
                title="Open 4-Page Official Printable Sheet (C)"
                onclick={() => {
                  sfx('page-turn');
                  client.activeCodex = 'sheet';
                }}
              >
                Sheet <kbd>C</kbd>
              </button>
            </div>
          </div>
        {/if}

        {#if heroCombatant?.conditions.length || hero?.combat.conditions.length}
          {@const allConds = [...new Set([...(heroCombatant?.conditions ?? []), ...(hero?.combat.conditions ?? [])])]}
          <div class="standee-conds">
            {#each allConds as cond (cond)}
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
    </div>

    <!-- Center Stage Column (ALWAYS rendered in col 2 so enemies NEVER shift columns during Roll Ceremony!) -->
    <div class="stage-center">
      {#if !client.rollCeremony && client.arenaTab === 'combat'}
        <div class="stage-focal">
        {#if isAtZeroHp && hero}
          <div class="death-board" data-testid="death-saves-board" role="region" aria-label="Death Saving Throws">
            <span class="death-board__kicker">0 HP · UNCONSCIOUS</span>
            <h2>DEATH SAVES</h2>
            <div class="death-board__seals">
              <div class="death-board__row">
                <span>Successes</span>
                <div class="death-board__pips">
                  {#each [1, 2, 3] as n (n)}
                    <i class="dpip dpip--ok" data-lit={hero.vitals.deathSaves.successes >= n ? 'true' : 'false'}></i>
                  {/each}
                </div>
              </div>
              <div class="death-board__row">
                <span>Failures</span>
                <div class="death-board__pips">
                  {#each [1, 2, 3] as n (n)}
                    <i class="dpip dpip--fail" data-lit={hero.vitals.deathSaves.failures >= n ? 'true' : 'false'}></i>
                  {/each}
                </div>
              </div>
            </div>
            <div class="death-board__acts">
              <button type="button" class="btn" data-tone="offence" onclick={(e) => void client.rollDeathSave(e.currentTarget as HTMLElement)}>
                Roll Death Save
              </button>
              <button type="button" class="btn" data-tone="heal" onclick={() => void client.stabilizeHero()}>
                Stabilize (1 HP)
              </button>
            </div>
          </div>
        {:else}
          <div class="stage-focal__kicker">
            ROUND {encounterOrder?.round ?? 1} · {(scene?.title ?? 'COMBAT ARENA').toUpperCase()}
          </div>
          <h2 class="stage-focal__title">
            {encounterOrder?.isMyTurn ? 'YOUR TURN' : `${(encounterOrder?.activeCombatant?.name ?? 'COMBAT').toUpperCase()}`}
          </h2>

          {#if liveHoverReadout}
            <div class="stage-focal__odds" data-live="true">
              {liveHoverReadout}
            </div>
          {:else if sneakDice > 0}
            <div class="stage-focal__sneak" data-ready={sneakReady ? 'true' : 'false'}>
              <span>SNEAK ATTACK</span>
              <strong>{sneakReady ? `READY · +${sneakDice}D6` : 'BLOCKED (CROWDED)'}</strong>
            </div>
          {/if}

          <div class="stage-focal__badges">
            {#if heroHasCloak}
              <span class="sf-badge sf-badge--def">DISPLACED</span>
            {/if}
            {#if mood.unseen}
              <span class="sf-badge sf-badge--arc">UNSEEN · ADV</span>
            {/if}
            {#if mood.adv || client.targetSituations.grantsAdv}
              <span class="sf-badge sf-badge--sig">
                {hero?.features.some((f) => /elven accuracy/i.test(f.name)) ? 'ELVEN 3D20↑' : 'ADVANTAGE 2D20↑'}
              </span>
            {/if}
          </div>

          <p class="stage-focal__hint">
            Play a card · Drag onto a foe to strike · Press <b>STRIKE ME [D]</b> when attacked
          </p>
        {/if}
        </div>
      {/if}
    </div>

    <!-- Right Enemy Heraldic Standees -->
    <div class="enemy-cluster" role="group" aria-label="Hostile and NPC Standees">
      {#each enemies as enemy (enemy.id)}
        {@const band = enemyHpBand(enemy)}
        {@const isTargeted = client.targetedEnemyId === enemy.id}
        {@const enemyHitPopups = client.damagePopups.filter((p) => p.targetId === enemy.id && !p.isHeal)}
        {@const acInfo = enemyAcDisplay(enemy)}
        {@const hoverOdds =
          isTargeted && client.hoveredCard?.hitBonus !== undefined && acInfo.value !== null
            ? computeHitOdds(client.hoveredCard.hitBonus, acInfo.value)
            : null}
        {@const customImg = client.customPortraits[enemy.id]}
        {@const artSvg = renderEnemyStandeeSvg({
          id: enemy.id,
          name: enemy.name,
          bloodied: band === 'bloodied',
          down: band === 'down',
          theme: getTheme(),
        })}
        <div
          class="estand"
          role="button"
          tabindex="0"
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
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              sfx('click');
              client.targetedEnemyId = enemy.id;
            }
          }}
        >
          {#if isTargeted}
            <span class="estand__reticle" aria-hidden="true">
              {hoverOdds !== null ? `TARGET · ${hoverOdds}% HIT` : 'TARGET'}
            </span>
          {/if}

          <div class="estand__art">
            {#if customImg}
              <img class="estand__custom-img" src={customImg} alt={enemy.name} />
            {:else}
              {@html artSvg}
            {/if}
            <label class="estand__upload" title="Upload custom enemy portrait">
              <span>📷</span>
              <input
                type="file"
                accept="image/*"
                class="sr-only-input"
                onclick={(e) => e.stopPropagation()}
                onchange={(e) => onPortraitFileSelected(enemy.id, e)}
              />
            </label>
          </div>

          <div class="estand__meta">
            <strong class="estand__name">{enemy.name}</strong>
            <div class="estand__badges">
              <span class="estand__hp" data-band={band}>{enemyHpLabel(enemy)}</span>
              {#if editingAcEnemyId === enemy.id}
                <input
                  type="number"
                  class="estand__ac-input"
                  min="5"
                  max="35"
                  placeholder="AC"
                  bind:value={acDraftVal}
                  onclick={(e) => e.stopPropagation()}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') {
                      const num = Number(acDraftVal);
                      client.setEnemyAcEstimate(enemy.id, Number.isFinite(num) && num > 0 ? num : null);
                      editingAcEnemyId = null;
                    } else if (e.key === 'Escape') {
                      editingAcEnemyId = null;
                    }
                  }}
                  onblur={() => {
                    const num = Number(acDraftVal);
                    if (acDraftVal.trim() !== '') {
                      client.setEnemyAcEstimate(enemy.id, Number.isFinite(num) && num > 0 ? num : null);
                    }
                    editingAcEnemyId = null;
                  }}
                />
              {:else}
                <button
                  type="button"
                  class="estand__ac"
                  title="Click to set or estimate enemy AC"
                  onclick={(e) => {
                    e.stopPropagation();
                    acDraftVal = acInfo.value !== null ? String(acInfo.value) : '';
                    editingAcEnemyId = enemy.id;
                  }}
                >
                  {acInfo.text}
                </button>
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
        </div>
      {/each}

      <!-- Tactical Target Switches (M6 Right-Flank Parity — right below foes!) -->
      <div class="foe-tactics" data-standee-id="foe-tactics" role="group" aria-label="Target tactical modifiers">
        <button
          type="button"
          class="hvitals__tbtn"
          data-active={client.targetSituations.grantsAdv ? 'true' : 'false'}
          onclick={() => {
            sfx('click');
            client.targetSituations = { ...client.targetSituations, grantsAdv: !client.targetSituations.grantsAdv };
          }}
        >
          Grants Adv
        </button>
        <button
          type="button"
          class="hvitals__tbtn"
          data-active={client.targetSituations.allyNear ? 'true' : 'false'}
          onclick={() => {
            sfx('click');
            client.targetSituations = { ...client.targetSituations, allyNear: !client.targetSituations.allyNear };
          }}
        >
          Ally ≤5ft
        </button>
        <button
          type="button"
          class="hvitals__tbtn"
          data-danger={client.targetSituations.crowded ? 'true' : undefined}
          data-active={client.targetSituations.crowded ? 'true' : 'false'}
          onclick={() => {
            sfx('click');
            client.targetSituations = { ...client.targetSituations, crowded: !client.targetSituations.crowded };
          }}
        >
          Crowded
        </button>
      </div>

      {#if client.isSoloMode}
        <div class="estand-add-wrap" data-standee-id="foe-spawner">
          {#if addingFoe}
            <div class="estand-add-form">
              <input class="estand-add-in" bind:value={newFoeName} placeholder="Foe name" aria-label="New foe name" />
              <div class="estand-add-nums">
                <label>AC <input type="number" class="estand-add-num" min="5" max="30" bind:value={newFoeAc} /></label>
                <label>HP <input type="number" class="estand-add-num" min="1" max="500" bind:value={newFoeHp} /></label>
              </div>
              <div class="estand-add-acts">
                <button
                  type="button"
                  class="btn"
                  data-tone="offence"
                  onclick={async () => {
                    await client.addSoloFoe(newFoeName, Number(newFoeAc) || 14, Number(newFoeHp) || 32);
                    addingFoe = false;
                  }}
                >
                  Spawn
                </button>
                <button type="button" class="btn" onclick={() => (addingFoe = false)}>Cancel</button>
              </div>
            </div>
          {:else}
            <button type="button" class="estand-add-btn" onclick={() => (addingFoe = true)}>+ Add Foe</button>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</section>

<style>
  .stage-view {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    height: 100%;
    min-height: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    padding: 6px 20px clamp(280px, 32vh, 304px);
    gap: 5px;
    overflow: hidden;
    pointer-events: none;
  }

  .sr-only-input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  /* Top Sculpted Turn Order & Spatial Zones */
  .zones {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    max-width: min(58vw, 760px);
    pointer-events: auto;
  }

  .init-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 4px 10px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--slab-2) 94%, transparent), color-mix(in srgb, var(--slab) 96%, transparent));
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
  }

  .init-strip__round {
    padding: 3px 8px;
    background: var(--signal);
    color: var(--on-signal);
    border: 1px solid var(--ink-hard);
    font: 900 11px/1 var(--font-m);
    letter-spacing: 0.06em;
  }

  .init-strip__chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px 8px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .init-strip__chip[data-side='hostile'] {
    border-color: color-mix(in srgb, var(--offence) 62%, var(--slab-3));
  }

  .init-strip__chip[data-selected='true'] {
    border-color: var(--heal-hot, var(--signal));
    color: var(--cream);
  }

  .init-strip__chip[data-active='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
    box-shadow: 0 0 10px color-mix(in srgb, var(--signal) 70%, transparent);
  }

  .zones__row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }

  .zone-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 26px;
    padding: 3px 11px;
    border: 1.5px solid var(--frame-metal, var(--ink-hard));
    background: color-mix(in srgb, var(--slab) 88%, transparent);
    color: var(--cream);
    box-shadow: var(--shadow-hard-sm);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    cursor: pointer;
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

  /* Main Arena Layout — Strictly ABOVE Card Hand (Zero Overlap at 1280x720 & 1440x900!) */
  .standee-arena {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    max-width: 1400px;
    margin: 0;
    display: grid;
    grid-template-columns: clamp(326px, 27.5vw, 396px) 1fr auto;
    align-items: stretch;
    gap: 14px;
    pointer-events: none;
  }

  /* Center Stage Column — preserves Grid Col 2 even during Roll Ceremony! */
  .stage-center {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  /* Center Stage Focal Emblem (M6 Gold Look) */
  .stage-focal {
    align-self: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 8px;
    padding: 24px 16px 12px;
    pointer-events: none;
  }

  .stage-focal__kicker {
    padding: 4px 14px;
    background: color-mix(in srgb, var(--slab) 86%, transparent);
    border-top: 1.5px solid var(--frame-metal-hi, var(--signal));
    border-bottom: 1.5px solid var(--frame-metal-hi, var(--signal));
    font: 800 11.5px/1.1 var(--font-m);
    letter-spacing: 0.14em;
    color: var(--cream-2);
  }

  .stage-focal__title {
    margin: 0;
    font: 900 clamp(26px, 3vw, 40px)/1 var(--font-s);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink, var(--cream));
    text-shadow: 0 3px 16px color-mix(in srgb, var(--ink-hard) 70%, transparent);
  }

  .stage-focal__sneak,
  .stage-focal__odds {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 5px 14px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    border: 2px solid var(--signal);
    box-shadow: var(--shadow-hard-md);
    font: 800 12px/1.1 var(--font-m);
    color: var(--cream);
  }

  .stage-focal__sneak strong {
    padding: 2px 7px;
    background: var(--signal);
    color: var(--on-signal);
    font: 900 11.5px/1 var(--font-d);
    letter-spacing: 0.05em;
  }

  .stage-focal__sneak[data-ready='false'] {
    border-color: var(--slab-3);
  }

  .stage-focal__sneak[data-ready='false'] strong {
    background: var(--slab-3);
    color: var(--cream-2);
  }

  .stage-focal__odds {
    border-color: var(--offence);
    color: var(--signal-hot, var(--cream));
  }

  .stage-focal__badges {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }

  .sf-badge {
    padding: 3px 9px;
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.06em;
    box-shadow: var(--shadow-hard-sm);
  }

  .sf-badge--def {
    background: var(--defence);
    color: var(--on-defence);
  }

  .sf-badge--arc {
    background: var(--arcane);
    color: var(--on-arcane);
  }

  .sf-badge--sig {
    background: var(--signal);
    color: var(--on-signal);
  }

  .stage-focal__hint {
    margin: 2px 0 0;
    font: 600 11.5px/1.3 var(--font-m);
    color: var(--ink-2, var(--cream-2));
    text-shadow: 0 1px 6px color-mix(in srgb, var(--ink-hard) 65%, transparent);
  }

  .stage-focal__hint b {
    color: var(--ink, var(--cream));
  }

  /* 0 HP Death Saves Stage */
  .death-board {
    pointer-events: auto;
    padding: 14px 18px;
    background: color-mix(in srgb, var(--slab) 95%, transparent);
    border: 2.5px solid var(--offence);
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    color: var(--cream);
  }

  .death-board__kicker {
    font: 800 11px/1 var(--font-m);
    color: var(--verm-hot, var(--offence));
    letter-spacing: 0.1em;
  }

  .death-board h2 {
    margin: 0;
    font: 900 22px/1 var(--font-d);
    letter-spacing: 0.06em;
  }

  .death-board__seals {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
  }

  .death-board__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
  }

  .death-board__pips {
    display: flex;
    gap: 6px;
  }

  .dpip {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid var(--cream-2);
    background: var(--slab-2);
  }

  .dpip--ok[data-lit='true'] {
    background: var(--heal-hot, var(--heal));
    border-color: var(--ink-hard);
  }

  .dpip--fail[data-lit='true'] {
    background: var(--offence);
    border-color: var(--ink-hard);
  }

  .death-board__acts {
    display: flex;
    gap: 8px;
  }

  /* Living D&D 5e Character Sheet Dock (Inset >= 20px, Strictly < 64% height — zero Gate 4 wall!) */
  .hero-cluster {
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    pointer-events: auto;
  }

  .hstand {
    position: relative;
    width: 100%;
    height: 100%;
    max-height: calc(100dvh - 384px);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
    min-height: 0;
  }

  .hstand__top-row {
    flex: none;
    display: flex;
    align-items: stretch;
    gap: 8px;
    padding: 6px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--slab-2) 95%, transparent), color-mix(in srgb, var(--slab) 97%, transparent));
    border: 2px solid var(--frame-metal-hi, var(--signal));
    box-shadow: var(--shadow-hard-md);
  }

  .hstand__frame {
    position: relative;
    flex: none;
    width: 84px;
    height: 98px;
    border: 2px solid var(--frame-metal-hi, var(--signal));
    outline: 1.5px solid var(--ink-hard);
    background: var(--slab);
    overflow: hidden;
  }

  .hstand__id-col {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
  }

  .hstand__id-head {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .hstand__name {
    font: 900 13.5px/1.05 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--cream);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hstand__sub,
  .hstand__cls {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hstand__cls {
    color: var(--signal-hot, var(--signal));
  }

  .hstand__micro-vitals {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .hstand__micro-vitals b {
    color: var(--cream);
  }

  .hstand__id-col :global(.morbs) {
    gap: 3px;
    justify-content: space-between;
  }

  .hstand__id-col :global(.morb) {
    width: auto;
    min-width: 40px;
    padding: 0 2px;
    gap: 1px;
  }

  .hstand__id-col :global(.morb__svg) {
    width: 26px;
    height: 26px;
  }

  .hstand__id-col :global(.morb__lab) {
    font-size: 11px;
    letter-spacing: 0;
  }

  .hstand__canvas {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
    object-position: 50% 18%;
  }

  .hstand__upload,
  .estand__upload {
    position: absolute;
    right: 4px;
    top: 4px;
    z-index: 4;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: color-mix(in srgb, var(--slab) 82%, transparent);
    border: 1px solid var(--frame-metal);
    color: var(--cream);
    font-size: 12px;
    opacity: 0;
    cursor: pointer;
    transition: opacity 100ms ease;
  }

  .hstand__frame:hover .hstand__upload,
  .estand:hover .estand__upload {
    opacity: 1;
  }

  .hstand__crest {
    width: 100%;
    height: 100%;
    padding: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--signal) 18%, transparent), transparent 68%), var(--slab);
  }

  /* Tabbed Scrollable Character Sheet Body — overflow: visible so Gate 5 allows internal scroll container cleanly! */
  .hstand__vitals {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    background: linear-gradient(180deg, color-mix(in srgb, var(--slab-2) 94%, transparent), color-mix(in srgb, var(--slab) 97%, transparent));
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
    display: flex;
    flex-direction: column;
  }

  .cdock__tabs {
    flex: none;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    border-bottom: 2px solid var(--ink-hard);
    background: var(--slab);
  }

  .cdock__tab {
    padding: 6px 4px;
    border-right: 1px solid var(--slab-3);
    background: transparent;
    color: var(--cream-2);
    font: 800 11px/1.05 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.02em;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cdock__tab:last-child {
    border-right: 0;
  }

  .cdock__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  .cdock__scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 7px 8px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .cdock__sec {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .cdock__sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    border-bottom: 1px solid var(--slab-3);
    padding-bottom: 3px;
  }

  .cdock__sec-head strong {
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--signal-hot, var(--signal));
  }

  .cdock__mini-btn {
    padding: 2px 6px;
    border: 1px solid var(--frame-metal);
    background: var(--slab);
    color: var(--cream);
    font: 700 11px/1.05 var(--font-m);
    cursor: pointer;
  }

  .cdock__skills {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 3px 5px;
  }

  .cdock__skill {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 3px 6px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    color: var(--cream-2);
    font: 600 11.5px/1.1 var(--font-b);
    text-align: left;
    cursor: pointer;
  }

  .cdock__skill:hover {
    border-color: var(--signal);
    color: var(--cream);
  }

  .cdock__skill[data-rank='1'],
  .cdock__skill[data-rank='2'] {
    color: var(--cream);
    border-color: color-mix(in srgb, var(--heal-hot, var(--signal)) 50%, var(--slab-3));
  }

  .cdock__skill-name {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cdock__skill-pip {
    font-style: normal;
    font-size: 11px;
    color: var(--signal-hot, var(--signal));
    flex: none;
  }

  .cdock__skill-val {
    font: 900 11.5px/1 var(--font-m);
    color: var(--cream);
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .cdock__meta-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 8px;
    padding: 4px 6px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    font: 700 11px/1.15 var(--font-m);
    color: var(--cream-2);
  }

  .cdock__meta-bar b {
    color: var(--cream);
  }

  .cdock__list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .cdock__row,
  .cdock__spell-row {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 5px 7px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    color: var(--cream);
    text-align: left;
  }

  .cdock__row {
    cursor: pointer;
  }

  .cdock__row:hover {
    border-color: var(--signal);
  }

  .cdock__row-main {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .cdock__row-main b {
    font: 800 12px/1.15 var(--font-d);
    color: var(--cream);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cdock__row-main small {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
    text-transform: capitalize;
  }

  .cdock__lv {
    display: inline-block;
    margin-right: 4px;
    padding: 1px 4px;
    background: var(--arcane);
    color: var(--on-arcane);
    font: 800 11px/1 var(--font-m);
  }

  .cdock__tag {
    flex: none;
    padding: 2px 5px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
    font: 700 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--cream-2);
  }

  .cdock__tag[data-rarity='rare'],
  .cdock__tag[data-rarity='very-rare'],
  .cdock__tag[data-rarity='legendary'] {
    border-color: var(--signal);
    color: var(--signal-hot, var(--signal));
  }

  .cdock__cast-btn {
    flex: none;
    padding: 4px 9px;
    background: var(--arcane);
    color: var(--on-arcane);
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .cdock__feat {
    display: flex;
    flex-direction: column;
  }

  .cdock__feat-txt {
    margin: 0;
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
    border-top: 0;
    font: 500 11.5px/1.35 var(--font-b);
    color: var(--cream-2);
  }

  .cdock__cta {
    width: 100%;
    padding: 7px 10px;
    background: var(--signal);
    color: var(--on-signal);
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    font: 900 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .cdock__cta--arcane {
    background: var(--arcane);
    color: var(--on-arcane);
  }

  /* Pinned Always-Visible 6-Button Full Dossier Launcher */
  .cdock__footer {
    flex: none;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 3px;
    padding: 5px 6px;
    background: var(--slab);
    border-top: 2px solid var(--ink-hard);
  }

  .cdock__fbtn {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 3px;
    padding: 4px 6px;
    background: var(--slab-2);
    border: 1px solid var(--frame-metal, var(--slab-3));
    color: var(--cream);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .cdock__fbtn:hover {
    border-color: var(--signal);
    color: var(--signal-hot, var(--signal));
  }

  .cdock__fbtn--gold {
    background: color-mix(in srgb, var(--signal) 22%, var(--slab-2));
    border-color: var(--signal);
  }

  .cdock__fbtn kbd {
    padding: 1px 4px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .foe-tactics {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 5px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    border: 1.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-sm);
  }

  .hvitals__condbar {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .hvitals__cond-btn {
    flex: 1 1 auto;
    padding: 3px 7px;
    border: 1.5px dashed var(--frame-metal-hi, var(--signal));
    background: var(--slab);
    color: var(--cream);
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .hvitals__cond-btn:hover {
    border-style: solid;
    color: var(--signal-hot, var(--signal));
  }

  .hvitals__exh {
    padding: 2px 6px;
    background: var(--offence);
    color: var(--on-offence);
    font: 900 11px/1 var(--font-m);
  }

  .hvitals__respec-mini {
    padding: 3px 7px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .hvitals__respec-mini:hover {
    border-color: var(--signal);
    color: var(--signal-hot, var(--signal));
  }

  .hvitals__tbtn {
    padding: 3px 4px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .hvitals__tbtn[data-active='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .hvitals__tbtn[data-active='true'][data-danger='true'] {
    background: var(--offence);
    color: var(--on-offence);
  }

  .hvitals__abs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }

  .hvitals__ab {
    background: var(--slab);
    border: 1.5px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    align-items: center;
    color: var(--cream);
    font-variant-numeric: tabular-nums;
  }

  .hvitals__ab-chk {
    width: 100%;
    padding: 4px 4px 3px;
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 4px;
    cursor: pointer;
  }

  .hvitals__ab-lab {
    font: 800 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .hvitals__ab-mod {
    font: 900 13.5px/1 var(--font-d);
    color: var(--cream);
  }

  .hvitals__ab-raw {
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .hvitals__ab-sv {
    width: 100%;
    padding: 2px;
    border-top: 1px solid var(--slab-3);
    background: var(--slab-2);
    font: 700 11px/1.05 var(--font-m);
    color: var(--cream-2);
    cursor: pointer;
  }

  .hvitals__ab-sv[data-prof='true'] {
    color: var(--heal-hot, var(--signal-hot));
  }

  .hvitals__passives {
    display: flex;
    justify-content: space-between;
    padding: 3px 4px 0;
    border-top: 1px solid var(--slab-3);
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .hvitals__passives b {
    color: var(--cream);
  }

  .hvitals__res {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .hvitals__rpill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
    cursor: pointer;
  }

  .hvitals__rpill:hover {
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
    background: var(--signal-hot, var(--signal));
  }

  .hvitals__rpill b {
    color: var(--heal-hot, var(--signal));
  }

  /* Enemy Heraldic Standees — Strictly Above Card Hand */
  .enemy-cluster {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: flex-start;
    align-content: flex-start;
    gap: 8px;
    max-width: min(33vw, 370px);
    max-height: calc(100dvh - 384px);
    overflow-y: auto;
    padding-top: 10px;
    pointer-events: auto;
  }

  .estand {
    position: relative;
    width: clamp(136px, 11.4vw, 162px);
    padding: 5px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--slab-2) 95%, transparent), color-mix(in srgb, var(--slab) 97%, transparent));
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
    display: flex;
    flex-direction: column;
    gap: 5px;
    color: var(--cream);
    cursor: pointer;
    transition: transform 90ms var(--ease);
  }

  .estand:hover {
    transform: translateY(-3px);
  }

  .estand[data-targeted='true'] {
    border-color: var(--offence);
    box-shadow: 0 0 0 2px var(--signal), var(--shadow-hard-lg);
  }

  .estand[data-hp-band='down'] {
    opacity: 0.52;
    filter: grayscale(0.5);
  }

  .estand[data-impact-shake='true'] {
    animation: estand-shake 260ms ease-in-out;
  }

  @keyframes estand-shake {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-6px) rotate(-1.5deg); }
    65% { transform: translateX(5px) rotate(1.5deg); }
  }

  .estand__reticle {
    position: absolute;
    left: 50%;
    top: -11px;
    transform: translateX(-50%);
    z-index: 5;
    padding: 2px 7px;
    background: var(--offence);
    color: var(--on-offence);
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.05em;
    white-space: nowrap;
    box-shadow: var(--shadow-hard-sm);
  }

  .estand__art {
    position: relative;
    width: 100%;
    aspect-ratio: 180 / 150;
    border: 1.5px solid var(--ink-hard);
    overflow: hidden;
    background: var(--slab);
  }

  .estand__art :global(svg),
  .estand__custom-img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }

  .estand__meta {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .estand__name {
    font: 900 11.5px/1.12 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: var(--cream);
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
    padding: 2px 5px;
    font: 800 11px/1 var(--font-m);
    border: 1px solid var(--ink-hard);
    background: var(--heal);
    color: var(--on-heal);
  }

  .estand__hp[data-band='bloodied'] {
    background: var(--offence);
    color: var(--on-offence);
  }

  .estand__hp[data-band='down'],
  .estand__hp[data-band='hidden'] {
    background: var(--slab-3);
    color: var(--cream-2);
  }

  .estand__ac {
    padding: 2px 6px;
    border: 1.5px solid var(--frame-metal);
    background: var(--slab);
    color: var(--signal-hot, var(--cream));
    font: 900 11px/1 var(--font-m);
    cursor: pointer;
  }

  .estand__ac-input {
    width: 52px;
    padding: 2px 4px;
    border: 1.5px solid var(--signal);
    background: var(--slab);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
    text-align: center;
  }

  .estand-add-wrap {
    width: 100%;
    display: flex;
    justify-content: flex-end;
  }

  .estand-add-btn {
    padding: 4px 10px;
    border: 1.5px dashed var(--frame-metal);
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .estand-add-form {
    width: 100%;
    padding: 8px;
    background: var(--slab);
    border: 2px solid var(--frame-metal);
    box-shadow: var(--shadow-hard-md);
    display: flex;
    flex-direction: column;
    gap: 6px;
    color: var(--cream);
  }

  .estand-add-in {
    padding: 4px 6px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 12px/1.1 var(--font-b);
  }

  .estand-add-nums {
    display: flex;
    gap: 8px;
    font: 800 11px/1 var(--font-m);
  }

  .estand-add-num {
    width: 50px;
    padding: 3px;
    border: 1px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11.5px/1 var(--font-m);
  }

  .estand-add-acts {
    display: flex;
    gap: 6px;
  }

  .standee-conds {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }

  .dmg-pop {
    position: absolute;
    left: 50%;
    top: 12px;
    transform: translateX(-50%);
    z-index: 20;
    padding: 4px 9px;
    background: var(--offence);
    color: var(--on-offence);
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    font: 900 16px/1 var(--font-d);
    white-space: nowrap;
    pointer-events: none;
    animation: dmg-rise 1.5s ease-out forwards;
  }

  .dmg-pop[data-heal='true'] {
    background: var(--heal);
    color: var(--on-heal);
  }

  .dmg-pop[data-crit='true'] {
    background: var(--signal);
    color: var(--on-signal);
    font-size: 19px;
  }

  @keyframes dmg-rise {
    0% { opacity: 1; transform: translate(-50%, 6px) scale(0.9); }
    20% { opacity: 1; transform: translate(-50%, -12px) scale(1.12); }
    100% { opacity: 0; transform: translate(-50%, -44px) scale(0.95); }
  }

  @media (max-height: 780px) and (min-width: 961px) {
    .stage-view {
      padding-bottom: clamp(266px, 37vh, 282px);
    }
    .hstand,
    .enemy-cluster {
      max-height: calc(100dvh - 372px);
    }
    .hstand__top-row {
      padding: 4px 6px;
    }
    .hstand__frame {
      width: 68px;
      height: 78px;
    }
    .hstand__id-col :global(.morb__svg) {
      width: 22px;
      height: 22px;
    }
  }

  @media (max-width: 1120px) {
    .stage-center,
    .stage-focal {
      display: none;
    }
    .standee-arena {
      grid-template-columns: clamp(310px, 42vw, 376px) 1fr;
    }
  }

  @media (max-width: 960px) {
    .stage-view {
      height: auto;
      overflow: visible;
      padding: 8px 8px 16px;
      gap: 8px;
    }
    .zones {
      max-width: 100%;
    }
    .standee-arena {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      margin: 4px 0;
    }
    .hero-cluster,
    .hstand {
      width: 100%;
      max-height: none;
      height: auto;
    }
    .cdock__scroll {
      max-height: 360px;
    }
    .enemy-cluster {
      max-width: 100%;
      max-height: none;
      overflow: visible;
      justify-content: center;
    }
    .estand {
      width: min(172px, calc(48vw - 12px));
    }
  }
</style>
