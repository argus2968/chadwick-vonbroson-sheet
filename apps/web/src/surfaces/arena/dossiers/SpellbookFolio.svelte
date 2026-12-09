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

  // Live 2014 Compendium Spell Library (558+ spells)
  let catalogOpen = $state(false);
  let catalogQuery = $state('');
  let catalogLevel = $state<'all' | string>('all');
  let catalogLoading = $state(false);
  interface CompendiumSpellHit {
    id: string;
    name: string;
    source: string;
    summary: string;
    spellLevel?: number;
    school?: string;
  }
  let catalogHits = $state<CompendiumSpellHit[]>([]);

  const FALLBACK_SPELLS: CompendiumSpellHit[] = [
    { id: 'fireball', name: 'Fireball', source: 'PHB', summary: '3rd-level evocation · 150 ft · 8d6 fire (DEX save half)', spellLevel: 3, school: 'evocation' },
    { id: 'misty-step', name: 'Misty Step', source: 'PHB', summary: '2nd-level conjuration · Bonus action · Teleport 30 ft', spellLevel: 2, school: 'conjuration' },
    { id: 'counterspell', name: 'Counterspell', source: 'PHB', summary: '3rd-level abjuration · Reaction · Interrupt creature casting ≤60 ft', spellLevel: 3, school: 'abjuration' },
    { id: 'silvery-barbs', name: 'Silvery Barbs', source: 'SCC', summary: '1st-level enchantment · Reaction · Force reroll & grant ally Adv', spellLevel: 1, school: 'enchantment' },
    { id: 'haste', name: 'Haste', source: 'PHB', summary: '3rd-level transmutation · Conc · Double speed, +2 AC, extra action', spellLevel: 3, school: 'transmutation' },
    { id: 'healing-word', name: 'Healing Word', source: 'PHB', summary: '1st-level evocation · Bonus action · 60 ft · 1d4+mod heal', spellLevel: 1, school: 'evocation' },
  ];

  async function runSpellCatalogSearch(): Promise<void> {
    catalogLoading = true;
    try {
      const params = new URLSearchParams({ kind: 'spell', limit: '24' });
      if (catalogQuery.trim()) params.set('q', catalogQuery.trim());
      if (catalogLevel !== 'all') params.set('level', catalogLevel);
      const res = await fetch(`/api/compendium/search?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { hits?: CompendiumSpellHit[]; items?: CompendiumSpellHit[] };
        const list = data.hits ?? data.items ?? [];
        if (list.length > 0 || catalogQuery.trim().length > 0) {
          catalogHits = list;
          return;
        }
      }
    } catch {
      /* offline fallback */
    } finally {
      catalogLoading = false;
    }
    const q = catalogQuery.trim().toLowerCase();
    catalogHits = FALLBACK_SPELLS.filter((s) => {
      if (catalogLevel !== 'all' && String(s.spellLevel ?? 0) !== catalogLevel) return false;
      return !q || s.name.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q);
    });
  }

  $effect(() => {
    if (!catalogOpen) return;
    void catalogQuery;
    void catalogLevel;
    const t = setTimeout(() => void runSpellCatalogSearch(), 140);
    return () => clearTimeout(t);
  });

  async function learnCompendiumSpell(hit: CompendiumSpellHit): Promise<void> {
    if (!hero) return;
    if (hero.spells.some((s) => s.name.toLowerCase() === hit.name.toLowerCase())) {
      castFeedback = `${hit.name} is already inscribed in ${hero.identity.name}'s folio.`;
      return;
    }
    sfx('page-turn');
    const summary = hit.summary || '';
    const castingTime: Spell['castingTime'] = /reaction/i.test(summary)
      ? 'reaction'
      : /bonus/i.test(summary)
        ? 'bonus'
        : 'action';
    const VALID_SCHOOLS = new Set([
      'abjuration',
      'conjuration',
      'divination',
      'enchantment',
      'evocation',
      'illusion',
      'necromancy',
      'transmutation',
    ]);
    const rawSchool = (hit.school ?? '').toLowerCase();
    const mappedSchool: Spell['school'] = VALID_SCHOOLS.has(rawSchool)
      ? (rawSchool as Spell['school'])
      : 'evocation';
    const sp: Spell = {
      id: hit.id.replace(/[^a-z0-9-]+/gi, '-').toLowerCase(),
      name: hit.name,
      level: typeof hit.spellLevel === 'number' ? hit.spellLevel : 1,
      school: mappedSchool,
      known: true,
      knownVia: `Compendium (${hit.source})`,
      castingTime,
      concentration: /conc/i.test(summary),
      components: { v: true, s: true, m: false, material: null },
      meta: `${hit.source} · ${castingTime}`,
      ck: null,
      detail: summary,
      brief: summary,
    };
    await client.updateActiveHero({ ...hero, spells: [...hero.spells, sp] });
    selectedSpellId = sp.id;
    castFeedback = `Inscribed ${sp.name} into Spellbook Folio.`;
  }

  async function forgetSpell(sp: Spell): Promise<void> {
    if (!hero) return;
    sfx('click');
    await client.updateActiveHero({ ...hero, spells: hero.spells.filter((s) => s.id !== sp.id) });
    castFeedback = `Removed ${sp.name} from Spellbook.`;
  }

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

  async function toggleSlotPool(pool: ResourcePool): Promise<void> {
    if (!hero) return;
    sfx('click');
    const mx = maxOfPool(pool);
    const nextCur = pool.cur > 0 ? pool.cur - 1 : mx;
    await client.updateActiveHero({
      ...hero,
      resources: hero.resources.map((r) => (r.id === pool.id ? { ...r, cur: nextCur } : r)),
    });
  }

  const ringItem = $derived(
    hero?.items.find((i) => /ring of spell storing/i.test(i.name) || Boolean(i.storage)) ?? null,
  );
  const ringPool = $derived(
    hero?.resources.find((r) => /ring/i.test(r.id) || /ring of spell storing/i.test(r.name)) ?? null,
  );
  const scrollItems = $derived((hero?.items ?? []).filter((i) => i.kind === 'scroll' && i.qty > 0));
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
    return owned.length > 0 ? owned : FALLBACK_RESERVE_SPELLS;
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
    baseSpells.find((s) => s.id === selectedSpellId) ?? filteredSpells[0] ?? baseSpells[0] ?? null,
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
      opts.push({ key: 'cantrip', label: 'Cantrip (At Will)', detail: '0 slots consumed', available: true, kind: 'cantrip' });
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
      opts.push({ key: 'slot-1', label: '1st-Lv Slot', detail: '0/0', available: false, slotLevel: 1, kind: 'slot' });
    }
    if ((hero?.spells?.length ?? 0) === 0) {
      opts.push({ key: 'scroll-reserve', label: 'Spell Scroll (Reserve)', detail: 'Party Scroll Ready', available: true, kind: 'scroll' });
    }
    if (ringItem || ringPool) {
      const storedLeft = ringPool?.cur ?? ringItem?.storage?.stored.length ?? 0;
      const storedMax = ringPool?.max ?? ringItem?.storage?.capacityLevels ?? 5;
      opts.push({ key: 'ring', label: 'Ring of Spell Storing', detail: `${storedLeft}/${storedMax} lvls · 0-Comp`, available: storedLeft > 0, kind: 'ring', itemId: ringItem?.id });
    }
    for (const sc of scrollItems) {
      opts.push({ key: `scroll-${sc.id}`, label: `Scroll: ${sc.name}`, detail: `${sc.qty} left`, available: sc.qty > 0, kind: 'scroll', itemId: sc.id });
    }
    if (opts.length === 0) {
      opts.push({ key: 'scroll-none', label: 'Spell Slot / Scroll', detail: 'None stocked', available: false, kind: 'slot' });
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

  const activeSource = $derived(castingSources.find((o) => o.key === selectedSourceKey) ?? castingSources[0] ?? null);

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

    const pt = standeeCenterOf(heroCombatant?.id) ?? centerOf('[data-testid="hero-standee"]') ?? { x: 400, y: 400 };
    const tgtPt = standeeCenterOf(client.targetedEnemyId) ?? centerOf('[data-standee-role="enemy"]') ?? pt;
    gpuBus.fireFx({ kind: 'arcane', from: pt, to: tgtPt, hitStopMs: 0 });
    sfx('flame-whoosh');

    let nextResources = hero.resources;
    let nextItems = hero.items;
    if (activeSource.kind === 'slot' && activeSource.slotLevel) {
      const targetPool = slotPools.find((s) => s.level === activeSource.slotLevel)?.pool;
      if (targetPool) {
        nextResources = hero.resources.map((r) => (r.id === targetPool.id ? { ...r, cur: Math.max(0, r.cur - 1) } : r));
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
      nextItems = hero.items.map((it) => (it.id === activeSource.itemId ? { ...it, qty: Math.max(0, it.qty - 1) } : it));
    }

    if (nextResources !== hero.resources || nextItems !== hero.items) {
      await client.updateActiveHero({ ...hero, resources: nextResources, items: nextItems });
    }
    if (selectedSpell.concentration) {
      await client.setHeroConcentration(selectedSpell.name);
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
  <!-- Glowing Faceted Crystal Slot Rack ABOVE 2-Page Illuminated Spread -->
  <div class="sfolio__rack" data-testid="spellbook-crystal-rack">
    <div class="sfolio__rack-stats">
      <span>DC <strong>{heroDerived?.spellcasting.saveDc.total ?? 13}</strong></span>
      <span>ATK <strong>{signed(heroDerived?.spellcasting.attackBonus.total ?? 5)}</strong></span>
      <span>CAST <strong>{heroDerived?.spellcasting.ability ?? 'CHA'}</strong></span>
    </div>

    <div class="sfolio__crystals">
      {#each slotPools as { level, pool } (pool.id)}
        {@const pMax = maxOfPool(pool)}
        <button
          type="button"
          class="scrystal"
          data-empty={pool.cur === 0 ? 'true' : 'false'}
          title={`Click to spend/restore Level ${level} slot`}
          onclick={() => void toggleSlotPool(pool)}
        >
          <span class="scrystal__lv">LV {level}</span>
          <div class="scrystal__pips" aria-label={`Level ${level}: ${pool.cur} of ${pMax}`}>
            {#each Array.from({ length: Math.max(pMax, 1) }, (_, i) => i) as idx (idx)}
              <i class="scrystal__pip" data-filled={idx < pool.cur ? 'true' : 'false'}></i>
            {/each}
          </div>
          <small>{pool.cur}/{pMax}</small>
        </button>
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

      <button
        type="button"
        class="btn"
        data-size="sm"
        data-tone={catalogOpen ? 'offence' : 'tempo'}
        data-testid="spellbook-open-compendium"
        onclick={() => {
          sfx('page-turn');
          catalogOpen = !catalogOpen;
        }}
      >
        {catalogOpen ? 'Close Library' : '+ Learn Spell'}
      </button>
    </div>
  </div>

  <!-- Live 2014 Compendium Spell Library (558+ Spells) -->
  {#if catalogOpen}
    <section class="scat" data-testid="spellbook-compendium-catalog" aria-label="Learn spells from 2014 Compendium">
      <div class="scat__bar">
        <input
          type="search"
          class="field scat__search"
          bind:value={catalogQuery}
          placeholder="Search 558+ 2014 spells (Fireball, Counterspell, Misty Step, Silvery Barbs)..."
          aria-label="Search compendium spells"
        />
        <select class="field scat__lv" bind:value={catalogLevel} aria-label="Filter compendium spell level">
          <option value="all">All Levels</option>
          <option value="0">Cantrip</option>
          {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as l (l)}
            <option value={l}>Level {l}</option>
          {/each}
        </select>
        <span class="scat__count">{catalogLoading ? 'Searching…' : `${catalogHits.length} hits`}</span>
      </div>

      <div class="scat__grid">
        {#each catalogHits.slice(0, 12) as hit (hit.id + hit.source)}
          <div class="scat__card">
            <div class="scat__info">
              <strong>{hit.name}</strong>
              <small>{hit.spellLevel === 0 ? 'Cantrip' : `Lv ${hit.spellLevel ?? '?'}`} · {hit.school ?? 'Arcane'} · {hit.source}</small>
              <p>{hit.summary}</p>
            </div>
            <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={() => void learnCompendiumSpell(hit)}>
              + Inscribe
            </button>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  <!-- Two-Page Illuminated Open Grimoire Spread -->
  <div class="sfolio__spread">
    <section class="sfolio__page sfolio__page--left" data-testid="spellbook-folio-left" aria-label="Prepared and Known Spells">
      <header class="sfolio__page-head">
        <h4>Grimoire Index ({filteredSpells.length})</h4>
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
        <p class="sfolio__empty">No matching spells inscribed — click "+ Learn Spell" to browse the 2014 Compendium.</p>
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
          <div class="sfolio__spell-top">
            <span class="sfolio__kicker">
              {selectedSpell.level === 0 ? 'Cantrip' : `Level ${selectedSpell.level}`}
              {#if selectedSpell.school} · {selectedSpell.school}{/if}
              {#if selectedSpell.knownVia} · {selectedSpell.knownVia}{/if}
            </span>
            {#if hero && hero.spells.some((s) => s.id === selectedSpell.id)}
              <button type="button" class="sfolio__forget" onclick={() => void forgetSpell(selectedSpell)}>Forget</button>
            {/if}
          </div>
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
          ✦ Cast {selectedSpell ? selectedSpell.name : 'Spell'}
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
    padding: 9px 12px;
    background: linear-gradient(180deg, var(--paper-2), var(--card));
    border: 2px solid var(--arcane);
    box-shadow: var(--shadow-hard-sm);
    color: var(--ink);
  }

  .sfolio__rack-stats {
    display: flex;
    gap: 12px;
    font: 800 12px/1 var(--font-m);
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
    padding: 5px 9px;
    background: var(--card);
    color: var(--on-card);
    border: 1.5px solid var(--arcane);
    font: 700 11px/1 var(--font-m);
    cursor: pointer;
    box-shadow: var(--shadow-hard-sm);
  }

  .scrystal[data-empty='true'] {
    border-color: var(--paper-3);
    opacity: 0.7;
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
    width: 9px;
    height: 12px;
    clip-path: polygon(50% 0, 100% 35%, 100% 65%, 50% 100%, 0 65%, 0 35%);
    background: var(--paper-3);
  }

  .scrystal__pip[data-filled='true'] {
    background: var(--arcane);
    filter: drop-shadow(0 0 4px var(--arcane-hot, var(--arcane)));
  }

  /* Compendium Spell Library */
  .scat {
    padding: 10px;
    background: var(--paper-2);
    border: 2px solid var(--arcane);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .scat__bar {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .scat__search {
    flex: 1 1 auto;
  }

  .scat__lv {
    width: 112px;
  }

  .scat__count {
    font: 800 11px/1 var(--font-m);
    color: var(--arcane-ink);
    white-space: nowrap;
  }

  .scat__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 6px;
    max-height: 210px;
    overflow-y: auto;
  }

  .scat__card {
    padding: 7px 9px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3.5px solid var(--arcane);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .scat__info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .scat__info strong {
    font: 900 12px/1.15 var(--font-d);
    color: var(--ink);
  }

  .scat__info small {
    font: 700 11px/1 var(--font-m);
    color: var(--arcane-ink);
  }

  .scat__info p {
    margin: 0;
    font: 500 11px/1.25 var(--font-b);
    color: var(--ink-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  /* Two-Page Open Book Spread with Spine Shadow */
  .sfolio__spread {
    display: grid;
    grid-template-columns: 1fr 1.18fr;
    gap: 0;
    align-items: stretch;
    border: 2.5px solid var(--frame-metal-hi, var(--frame-metal));
    box-shadow: var(--shadow-hard-lg);
  }

  .sfolio__page {
    padding: 14px 16px;
    background: var(--card);
    color: var(--on-card);
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
  }

  .sfolio__page--left {
    border-right: 2px solid color-mix(in srgb, var(--ink-hard) 36%, transparent);
    box-shadow: inset -14px 0 18px -12px rgba(0, 0, 0, 0.35);
  }

  .sfolio__page--right {
    box-shadow: inset 14px 0 18px -12px rgba(0, 0, 0, 0.35);
  }

  .sfolio__page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .sfolio__page-head h4 {
    margin: 0;
    font: 900 13.5px/1 var(--font-s);
    text-transform: uppercase;
    letter-spacing: 0.04em;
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
    padding: 3px 8px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    cursor: pointer;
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
    max-height: 320px;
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
    cursor: pointer;
  }

  .sfolio__row[data-selected='true'] {
    border-color: var(--arcane);
    background: color-mix(in srgb, var(--arcane) 16%, var(--card));
  }

  .sfolio__lvbadge {
    padding: 2px 6px;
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
    font: 800 12.5px/1.15 var(--font-d);
    color: var(--ink);
  }

  .sfolio__row-txt small {
    font: 600 11px/1.15 var(--font-m);
    color: var(--ink-2);
  }

  .sfolio__spell-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .sfolio__forget {
    padding: 2px 7px;
    border: 1px solid var(--offence);
    background: transparent;
    color: var(--verm-ink, var(--offence));
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .sfolio__kicker {
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--arcane-ink);
  }

  .sfolio__spell-head h3 {
    margin: 4px 0 0;
    font: 900 20px/1.1 var(--font-s);
    letter-spacing: 0.02em;
    color: var(--on-card);
  }

  .sfolio__meta {
    margin-top: 5px;
    padding-bottom: 6px;
    border-bottom: 1.5px solid var(--paper-3);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font: 600 11.5px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .sfolio__body {
    font: 500 13px/1.5 var(--font-b);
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
    cursor: pointer;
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
    min-height: 36px;
    width: 100%;
  }

  .sfolio__seal:disabled {
    background: var(--paper-3);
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
    .sfolio__page--left {
      border-right: none;
      border-bottom: 2px solid var(--paper-3);
      box-shadow: none;
    }
    .sfolio__page--right {
      box-shadow: none;
    }
  }
</style>
