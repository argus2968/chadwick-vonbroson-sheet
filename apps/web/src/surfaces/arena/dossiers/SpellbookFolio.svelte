<script lang="ts">
  import { derivedOf, signed, type ResourcePool, type Spell } from '@chadwick/core';
  import { gpuBus, sfx, standeeCenterOf, centerOf } from '@chadwick/graphics';
  import Term from '../../../components/Term.svelte';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroCombatant = $derived(client.activeHeroCombatant);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  let search = $state('');
  let levelFilter = $state<number | 'all'>('all');
  let selectedSpellId = $state<string | null>(null);
  let selectedSourceKey = $state<string>('slot-auto');
  let castFeedback = $state<string | null>(null);

  function maxOfPool(pool: ResourcePool): number {
    return pool.max === 'pb' ? (heroDerived?.proficiencyBonus ?? 3) : pool.max;
  }

  function parseSlotLevel(pool: ResourcePool): number | null {
    const m = /^slots?-(\d)$/i.exec(pool.id) ?? /(\d)(?:st|nd|rd|th)[- ]level\s+slots?/i.exec(pool.name);
    if (!m) return null;
    const lv = Number(m[1]);
    return lv >= 1 && lv <= 9 ? lv : null;
  }

  const slotPools = $derived.by(() => {
    const out: Array<{ level: number; pool: ResourcePool }> = [];
    for (const r of hero?.resources ?? []) {
      const lv = parseSlotLevel(r);
      if (lv !== null) out.push({ level: lv, pool: r });
    }
    return out.sort((a, b) => a.level - b.level);
  });

  const ringItem = $derived(
    hero?.items.find((i) => /ring of spell storing/i.test(i.name) || Boolean(i.storage)) ?? null,
  );
  const ringPool = $derived(
    hero?.resources.find((r) => /ring/i.test(r.id) || /ring of spell storing/i.test(r.name)) ?? null,
  );
  const scrollItems = $derived(
    (hero?.items ?? []).filter((i) => i.kind === 'scroll' && i.qty > 0),
  );

  const isWizard = $derived(
    Boolean(hero?.classes?.some((c) => /wizard/i.test(c.name) || /wizard/i.test(c.id)) || /wizard|bladesinger/i.test(hero?.identity.classLabel ?? '')),
  );

  const FALLBACK_RESERVE_SPELLS: Spell[] = [
    {
      id: 'scroll-magic-missile',
      name: 'Magic Missile (Scroll)',
      level: 1,
      school: 'evocation',
      known: false,
      knownVia: 'Party Scroll Reserve',
      castingTime: 'action',
      concentration: false,
      components: { v: true, s: true, m: false, material: null },
      meta: '120 ft · V, S',
      ck: null,
      detail: 'You unleash three glowing darts of magical force from the party scroll reserve. Each dart hits a visible creature for 1d4+1 force damage.',
      brief: '3 darts · automatic hit · 1d4+1 force each.',
    },
  ];

  const baseSpells = $derived.by<Spell[]>(() => {
    const owned = hero?.spells ?? [];
    if (owned.length > 0) return owned;
    return FALLBACK_RESERVE_SPELLS;
  });

  const filteredSpells = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return baseSpells.filter((sp) => {
      if (levelFilter !== 'all' && sp.level !== levelFilter) return false;
      if (q && !sp.name.toLowerCase().includes(q) && !(sp.school ?? '').toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const selectedSpell = $derived<Spell | null>(
    baseSpells.find((s) => s.id === selectedSpellId) ??
      filteredSpells[0] ??
      baseSpells[0] ??
      null,
  );

  interface CastingSourceOption {
    key: string;
    label: string;
    detail: string;
    available: boolean;
    slotLevel?: number;
    kind: 'cantrip' | 'slot' | 'ring' | 'scroll';
    itemId?: string;
  }

  const castingSources = $derived.by<CastingSourceOption[]>(() => {
    const sp = selectedSpell;
    const minLv = sp?.level ?? 1;
    const opts: CastingSourceOption[] = [];

    if (sp && sp.level === 0) {
      opts.push({
        key: 'cantrip',
        label: 'Cantrip (At Will)',
        detail: '0 slots consumed',
        available: true,
        kind: 'cantrip',
      });
    }

    const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
    for (const { level, pool } of slotPools) {
      if (sp && sp.level > 0 && level < minLv) continue;
      const isUpcast = Boolean(sp && sp.level > 0 && level > sp.level);
      const poolMax = maxOfPool(pool);
      opts.push({
        key: `slot-${level}`,
        label: `${ordinal(level)}-Lv Slot${isUpcast ? ' (Upcast)' : ''}`,
        detail: `${pool.cur}/${poolMax} left`,
        available: pool.cur > 0,
        slotLevel: level,
        kind: 'slot',
      });
    }

    if (slotPools.length === 0 && (!sp || sp.level > 0) && (hero?.spells?.length ?? 0) > 0) {
      opts.push({
        key: 'slot-1',
        label: '1st-Lv Slot',
        detail: '0/0',
        available: false,
        slotLevel: 1,
        kind: 'slot',
      });
    }

    if ((hero?.spells?.length ?? 0) === 0) {
      opts.push({
        key: 'scroll-reserve',
        label: 'Spell Scroll (Reserve)',
        detail: 'Party Scroll Ready',
        available: true,
        kind: 'scroll',
      });
    }

    if (ringItem || ringPool) {
      const storedLeft = ringPool?.cur ?? ringItem?.storage?.stored.length ?? 0;
      const storedMax = ringPool?.max ?? ringItem?.storage?.capacityLevels ?? 5;
      opts.push({
        key: 'ring',
        label: 'Ring of Spell Storing',
        detail: `${storedLeft}/${storedMax} lvls · 0-Comp`,
        available: storedLeft > 0,
        kind: 'ring',
        itemId: ringItem?.id,
      });
    }

    for (const sc of scrollItems) {
      opts.push({
        key: `scroll-${sc.id}`,
        label: `Scroll: ${sc.name}`,
        detail: `${sc.qty} left`,
        available: sc.qty > 0,
        kind: 'scroll',
        itemId: sc.id,
      });
    }

    if (opts.length === 0) {
      opts.push({
        key: 'scroll-none',
        label: 'Spell Slot / Scroll',
        detail: 'None stocked',
        available: false,
        kind: 'slot',
      });
    }
    return opts;
  });

  $effect(() => {
    const valid = castingSources.some((o) => o.key === selectedSourceKey);
    if (!valid) {
      const firstAvail = castingSources.find((o) => o.available) ?? castingSources[0];
      if (firstAvail) selectedSourceKey = firstAvail.key;
    }
  });

  const activeSource = $derived(
    castingSources.find((o) => o.key === selectedSourceKey) ?? castingSources[0] ?? null,
  );

  async function castSelectedSpell(): Promise<void> {
    if (!hero || !selectedSpell || !activeSource) return;
    if (!activeSource.available) {
      sfx('click');
      client.pushWarning({
        code: 'no-spell-source',
        text: `No charges left in ${activeSource.label} — choose an Upcast Slot, Ring, or Scroll.`,
        severity: 'warning',
      });
      return;
    }

    const pt =
      standeeCenterOf(heroCombatant?.id) ??
      centerOf('[data-testid="hero-standee"]') ?? { x: 400, y: 400 };
    const tgtPt =
      standeeCenterOf(client.targetedEnemyId) ??
      centerOf('[data-standee-role="enemy"]') ??
      pt;
    gpuBus.fireFx({ kind: 'arcane', from: pt, to: tgtPt, hitStopMs: 0 });
    sfx('flame-whoosh');

    let nextResources = hero.resources;
    let nextItems = hero.items;
    if (activeSource.kind === 'slot' && activeSource.slotLevel) {
      const targetPool = slotPools.find((s) => s.level === activeSource.slotLevel)?.pool;
      if (targetPool) {
        nextResources = hero.resources.map((r) =>
          r.id === targetPool.id ? { ...r, cur: Math.max(0, r.cur - 1) } : r,
        );
      }
    } else if (activeSource.kind === 'ring') {
      if (ringPool) {
        nextResources = hero.resources.map((r) =>
          r.id === ringPool.id ? { ...r, cur: Math.max(0, r.cur - Math.max(1, selectedSpell.level)) } : r,
        );
      }
      if (ringItem?.storage) {
        const idx = ringItem.storage.stored.findIndex((st) => st.spell === selectedSpell.id);
        if (idx >= 0) {
          nextItems = hero.items.map((it) =>
            it.id === ringItem.id && it.storage
              ? { ...it, storage: { ...it.storage, stored: it.storage.stored.filter((_, i) => i !== idx) } }
              : it,
          );
        }
      }
    } else if (activeSource.kind === 'scroll' && activeSource.itemId) {
      nextItems = hero.items.map((it) =>
        it.id === activeSource.itemId ? { ...it, qty: Math.max(0, it.qty - 1) } : it,
      );
    }

    if (nextResources !== hero.resources || nextItems !== hero.items) {
      await client.updateActiveHero({ ...hero, resources: nextResources, items: nextItems });
    }
    castFeedback = `Cast ${selectedSpell.name} via ${activeSource.label}`;
  }

  async function runArcaneRecovery(): Promise<void> {
    if (!hero || slotPools.length === 0) return;
    const spent = slotPools.find((s) => s.pool.cur < maxOfPool(s.pool));
    if (!spent) {
      castFeedback = 'All spell slots are already full.';
      return;
    }
    sfx('heal-chime');
    const spentMax = maxOfPool(spent.pool);
    const nextResources = hero.resources.map((r) =>
      r.id === spent.pool.id ? { ...r, cur: Math.min(spentMax, r.cur + 1) } : r,
    );
    await client.updateActiveHero({ ...hero, resources: nextResources });
    castFeedback = `Arcane Recovery restored 1 ${spent.pool.name}.`;
  }
</script>

<div class="sfolio" data-testid="spellbook-folio">
  <!-- Crystal Slot Rack ABOVE 2-Page Spread -->
  <div class="sfolio__rack" data-testid="spellbook-crystal-rack">
    <div class="sfolio__rack-stats">
      <span>DC <strong>{heroDerived?.spellcasting.saveDc.total ?? 13}</strong></span>
      <span>ATK <strong>{signed(heroDerived?.spellcasting.attackBonus.total ?? 5)}</strong></span>
      <span>AB <strong>{heroDerived?.spellcasting.ability ?? 'INT'}</strong></span>
    </div>

    <div class="sfolio__crystals">
      {#each slotPools as { level, pool } (pool.id)}
        {@const pMax = maxOfPool(pool)}
        <div class="scrystal" data-empty={pool.cur === 0 ? 'true' : 'false'}>
          <span class="scrystal__lv">LV {level}</span>
          <div class="scrystal__pips" aria-label={`Level ${level}: ${pool.cur} of ${pMax}`}>
            {#each Array.from({ length: Math.max(pMax, 1) }, (_, i) => i) as idx (idx)}
              <i class="scrystal__pip" data-filled={idx < pool.cur ? 'true' : 'false'}></i>
            {/each}
          </div>
          <small>{pool.cur}/{pMax}</small>
        </div>
      {/each}

      {#if ringPool || ringItem}
        <div class="scrystal scrystal--ring">
          <span class="scrystal__lv">RING</span>
          <strong>{ringPool?.cur ?? ringItem?.storage?.stored.length ?? 0}/{ringPool?.max ?? ringItem?.storage?.capacityLevels ?? 5}</strong>
        </div>
      {/if}

      {#if isWizard}
        <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={runArcaneRecovery}>
          Arcane Recovery
        </button>
      {/if}
    </div>
  </div>

  <!-- Two-Page Open Folio Spread -->
  <div class="sfolio__spread">
    <section class="sfolio__page sfolio__page--left" data-testid="spellbook-folio-left" aria-label="Prepared and Known Spells">
      <header class="sfolio__page-head">
        <h4>Spell Index ({filteredSpells.length})</h4>
        <input
          type="search"
          class="field sfolio__search"
          bind:value={search}
          placeholder="Filter spells..."
          aria-label="Filter known spells"
        />
      </header>

      <div class="sfolio__tabs" role="group" aria-label="Spell level filter">
        <button type="button" class="sfolio__tab" aria-pressed={levelFilter === 'all'} onclick={() => (levelFilter = 'all')}>All</button>
        {#each [0, 1, 2, 3, 4, 5] as lv (lv)}
          <button type="button" class="sfolio__tab" aria-pressed={levelFilter === lv} onclick={() => (levelFilter = lv)}>
            {lv === 0 ? 'Can' : `L${lv}`}
          </button>
        {/each}
      </div>

      {#if filteredSpells.length === 0}
        <p class="sfolio__empty">No matching spells known/prepared on this hero.</p>
      {:else}
        <ul class="sfolio__list">
          {#each filteredSpells as sp (sp.id)}
            <li>
              <button
                type="button"
                class="sfolio__row"
                data-selected={selectedSpell?.id === sp.id ? 'true' : 'false'}
                onclick={() => {
                  sfx('page-turn');
                  selectedSpellId = sp.id;
                  castFeedback = null;
                }}
              >
                <span class="sfolio__lvbadge">{sp.level === 0 ? 'CAN' : `LV${sp.level}`}</span>
                <div class="sfolio__row-txt">
                  <strong>{sp.name}</strong>
                  <small>
                    {sp.castingTime}
                    {#if sp.school} · {sp.school}{/if}
                    {#if sp.concentration} · Conc{/if}
                    {#if /ritual/i.test(sp.meta ?? '')} · Ritual{/if}
                  </small>
                </div>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="sfolio__page sfolio__page--right" data-testid="spellbook-folio-right" aria-label="Selected Spell Folio">
      {#if selectedSpell}
        <header class="sfolio__spell-head">
          <span class="sfolio__kicker">
            {selectedSpell.level === 0 ? 'Cantrip' : `Level ${selectedSpell.level}`}
            {#if selectedSpell.school} · {selectedSpell.school}{/if}
          </span>
          <h3>{selectedSpell.name}</h3>
          <div class="sfolio__meta">
            <span>{selectedSpell.castingTime}</span>
            <span>{selectedSpell.meta}</span>
            {#if selectedSpell.concentration}
              <Term k="concentration">Concentration</Term>
            {/if}
          </div>
        </header>

        <div class="sfolio__body">
          <p>{selectedSpell.detail || selectedSpell.brief || `${selectedSpell.name} (${selectedSpell.meta}).`}</p>
          {#if selectedSpell.level > 0 && activeSource?.slotLevel && activeSource.slotLevel > selectedSpell.level}
            <p class="sfolio__upcast">
              Upcasting at <strong>Level {activeSource.slotLevel}</strong> (+{activeSource.slotLevel - selectedSpell.level} slot tier above base).
            </p>
          {/if}
        </div>
      {:else}
        <header class="sfolio__spell-head">
          <span class="sfolio__kicker">ARCANE &amp; SCROLL FOLIO</span>
          <h3>No Prepared Spells</h3>
        </header>
        <p class="sfolio__empty">Martial heroes can cast stored magic via scrolls or Ring of Spell Storing when carried.</p>
      {/if}

      <div class="sfolio__cast-box">
        <span class="sfolio__kicker">CASTING SOURCE</span>
        <div
          class="sfolio__sources"
          data-testid="spellbook-source-select"
          role="radiogroup"
          aria-label="Casting source"
        >
          {#each castingSources as opt (opt.key)}
            <button
              type="button"
              role="radio"
              class="sfolio__src"
              aria-checked={activeSource?.key === opt.key}
              data-available={opt.available ? 'true' : 'false'}
              onclick={() => {
                sfx('click');
                selectedSourceKey = opt.key;
              }}
            >
              <strong>{opt.label}</strong>
              <small>{opt.detail}</small>
            </button>
          {/each}
        </div>

        <button
          type="button"
          class="btn sfolio__seal"
          data-tone="arcane"
          data-testid="spellbook-cast-seal"
          disabled={!selectedSpell}
          onclick={castSelectedSpell}
        >
          Cast {selectedSpell ? selectedSpell.name : 'Spell'}
        </button>

        {#if castFeedback}
          <p class="sfolio__feedback" role="status">{castFeedback}</p>
        {/if}
      </div>
    </section>
  </div>
</div>

<style>
  .sfolio {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .sfolio__rack {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    background: var(--paper-2);
    border: 2px solid var(--arcane);
    box-shadow: var(--shadow-hard-sm);
    color: var(--ink);
  }

  .sfolio__rack-stats {
    display: flex;
    gap: 10px;
    font: 700 12px/1 var(--font-m);
    color: var(--ink-2);
  }

  .sfolio__rack-stats strong {
    color: var(--arcane-ink);
  }

  .sfolio__crystals {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .scrystal {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    background: var(--card);
    color: var(--on-card);
    border: 1.5px solid var(--arcane);
    font: 700 11px/1 var(--font-m);
  }

  .scrystal[data-empty='true'] {
    border-color: var(--paper-3);
    opacity: 0.72;
  }

  .scrystal__lv {
    color: var(--arcane-ink);
    font-weight: 800;
  }

  .scrystal__pips {
    display: inline-flex;
    gap: 3px;
  }

  .scrystal__pip {
    width: 8px;
    height: 11px;
    clip-path: polygon(50% 0, 100% 35%, 100% 65%, 50% 100%, 0 65%, 0 35%);
    background: var(--paper-3);
  }

  .scrystal__pip[data-filled='true'] {
    background: var(--arcane);
  }

  .sfolio__spread {
    display: grid;
    grid-template-columns: 1fr 1.15fr;
    gap: 12px;
    align-items: stretch;
  }

  .sfolio__page {
    padding: 12px;
    background: var(--card);
    color: var(--on-card);
    border: 2px solid var(--frame-metal, var(--paper-3));
    box-shadow: var(--shadow-hard-sm);
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .sfolio__page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .sfolio__page-head h4 {
    font: 900 13px/1 var(--font-d);
    text-transform: uppercase;
    color: var(--on-card);
  }

  .sfolio__search {
    max-width: 170px;
  }

  .sfolio__tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .sfolio__tab {
    padding: 3px 7px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
  }

  .sfolio__tab[aria-pressed='true'] {
    background: var(--arcane);
    color: var(--on-arcane);
    border-color: var(--ink-hard);
  }

  .sfolio__list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 300px;
    overflow-y: auto;
  }

  .sfolio__row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    background: var(--paper-2);
    border: 1.5px solid var(--paper-3);
    text-align: left;
  }

  .sfolio__row[data-selected='true'] {
    border-color: var(--arcane);
    background: color-mix(in srgb, var(--arcane) 14%, var(--card));
  }

  .sfolio__lvbadge {
    padding: 2px 5px;
    background: var(--arcane);
    color: var(--on-arcane);
    font: 800 11px/1 var(--font-m);
    flex: none;
  }

  .sfolio__row-txt {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .sfolio__row-txt strong {
    font: 800 12px/1.15 var(--font-d);
    color: var(--ink);
  }

  .sfolio__row-txt small {
    font: 600 11px/1.15 var(--font-m);
    color: var(--ink-2);
  }

  .sfolio__kicker {
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--arcane-ink);
  }

  .sfolio__spell-head h3 {
    margin-top: 3px;
    font: 900 18px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--on-card);
  }

  .sfolio__meta {
    margin-top: 4px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font: 600 11px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .sfolio__body {
    font: 500 12.5px/1.45 var(--font-b);
    color: var(--on-card);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sfolio__upcast {
    padding: 6px 8px;
    background: color-mix(in srgb, var(--arcane) 12%, var(--paper-2));
    border-left: 3px solid var(--arcane);
    font-size: 11.5px;
    color: var(--ink);
  }

  .sfolio__cast-box {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1.5px solid var(--paper-3);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sfolio__sources {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sfolio__src {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 8px;
    background: var(--paper-2);
    border: 1.5px solid var(--paper-3);
    text-align: left;
  }

  .sfolio__src[aria-checked='true'] {
    border-color: var(--signal);
    background: color-mix(in srgb, var(--signal) 18%, var(--card));
  }

  .sfolio__src[data-available='false'] {
    opacity: 0.65;
  }

  .sfolio__src strong {
    font: 800 11.5px/1.1 var(--font-d);
    color: var(--ink);
  }

  .sfolio__src small {
    font: 600 11px/1.1 var(--font-m);
    color: var(--ink-2);
  }

  .sfolio__seal {
    min-height: 34px;
    width: 100%;
  }

  .sfolio__seal:disabled {
    background: var(--paper-3);
    background-image: none;
    color: var(--ink-2);
    border: 1.5px solid var(--ink-3);
    box-shadow: none;
    transform: none;
    opacity: 1;
  }

  .sfolio__feedback {
    font: 700 11.5px/1.3 var(--font-m);
    color: var(--heal-ink);
  }

  .sfolio__empty {
    font: 500 12px/1.4 var(--font-b);
    color: var(--ink-2);
    padding: 8px 0;
  }

  @media (max-width: 899px) {
    .sfolio__spread {
      grid-template-columns: 1fr;
    }
  }
</style>
