<script lang="ts">
  import { derivedOf, type Character, type Item, type SlotId } from '@chadwick/core';
  import { CLASS_CREST_IDS, renderClassCrestSvg, sfx } from '@chadwick/graphics';
  import chadwickPortrait from '../../../assets/chadwick-portrait.webp';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  let selectedItemId = $state<string | null>(null);
  let lastUnequippedBySlot = $state<Partial<Record<string, string>>>({});
  let satchelFilter = $state<'all' | 'equipped' | 'attunable' | 'consumables'>('all');

  const isChadwickHero = $derived(
    Boolean(hero && (client.activeHeroKey === 'chadwick' || /\bchadwick\b/i.test(hero.identity.name))),
  );
  const portraitSrc = $derived.by<string | null>(() => {
    const raw = hero?.identity.portrait?.trim();
    if (raw) return raw;
    const alt = (hero as unknown as { portraitUrl?: string | null } | null)?.portraitUrl?.trim();
    if (alt) return alt;
    return isChadwickHero ? chadwickPortrait : null;
  });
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
  const crestSvg = $derived(
    renderClassCrestSvg({ classId: heroClassId, monogram: heroInitials, size: 112, className: 'pdoll__crest-svg' }),
  );

  function isEquippedSlot(item: Item): SlotId | null {
    return 'slot' in item.loc ? item.loc.slot : null;
  }

  function itemBelongsToUiSlot(item: Item, uiSlot: string): boolean {
    const s = isEquippedSlot(item);
    switch (uiSlot) {
      case 'main-hand':
        return s === 'main-hand';
      case 'off-hand':
        return s === 'off-hand' && item.kind !== 'shield';
      case 'shield':
        return (s === 'off-hand' || s === 'worn') && item.kind === 'shield';
      case 'armor':
        return s === 'armor';
      case 'cloak':
        return s === 'cloak';
      case 'amulet':
      case 'neck':
        return s === 'neck';
      case 'belt':
        return s === 'belt';
      case 'feet':
        return s === 'feet';
      default:
        return false;
    }
  }

  function resolveSlotItem(uiSlot: string): Item | null {
    if (!hero) return null;
    if (uiSlot === 'ring-1' || uiSlot === 'ring-2') {
      const rings = hero.items.filter(
        (i) => isEquippedSlot(i) === 'finger' || (isEquippedSlot(i) as string) === 'ring-1',
      );
      return uiSlot === 'ring-1' ? (rings[0] ?? null) : (rings[1] ?? null);
    }
    const direct = hero.items.find((i) => itemBelongsToUiSlot(i, uiSlot));
    if (direct) return direct;

    // For inspector convenience (e.g. unattuned Belt sitting in satchel)
    if (uiSlot === 'belt') {
      return hero.items.find((i) => /belt|girdle|sash/i.test(i.name)) ?? null;
    }
    if (uiSlot === 'amulet' || uiSlot === 'neck') {
      return hero.items.find((i) => /amulet|necklace|periapt|brooch|charm/i.test(i.name)) ?? null;
    }
    if (uiSlot === 'cloak') {
      return hero.items.find((i) => /cloak|mantle|cape/i.test(i.name)) ?? null;
    }
    if (uiSlot === 'feet') {
      return hero.items.find((i) => /boots|greaves|slippers|shoes/i.test(i.name)) ?? null;
    }
    return null;
  }

  function slotCandidateToEquip(uiSlot: string): Item | null {
    if (!hero) return null;
    const remembered = lastUnequippedBySlot[uiSlot];
    if (remembered) {
      const hit = hero.items.find((i) => i.id === remembered);
      if (hit) return hit;
    }
    switch (uiSlot) {
      case 'armor':
        return hero.items.find((i) => i.kind === 'armor') ?? null;
      case 'shield':
        return hero.items.find((i) => i.kind === 'shield') ?? null;
      case 'main-hand':
        return hero.items.find((i) => i.kind === 'weapon') ?? null;
      case 'off-hand':
        return hero.items.find((i) => i.kind === 'weapon' && i.id !== resolveSlotItem('main-hand')?.id) ?? null;
      case 'cloak':
        return hero.items.find((i) => /cloak|mantle|cape/i.test(i.name)) ?? null;
      case 'amulet':
      case 'neck':
        return hero.items.find((i) => /amulet|necklace|periapt|brooch/i.test(i.name)) ?? null;
      case 'belt':
        return hero.items.find((i) => /belt|girdle|sash/i.test(i.name)) ?? null;
      case 'feet':
        return hero.items.find((i) => /boots|greaves|slippers|shoes/i.test(i.name)) ?? null;
      case 'ring-1':
      case 'ring-2':
        return hero.items.find((i) => i.kind === 'ring' && isEquippedSlot(i) !== 'finger') ?? null;
      default:
        return null;
    }
  }

  function coreSlotForUi(uiSlot: string): SlotId {
    if (uiSlot === 'shield') return 'off-hand';
    if (uiSlot === 'amulet') return 'neck';
    if (uiSlot === 'ring-1' || uiSlot === 'ring-2') return 'finger';
    return uiSlot as SlotId;
  }

  async function commitHero(nextChar: Character): Promise<void> {
    const heroId = client.activeHeroKey;
    if (!heroId) return;
    await client.updateActiveHero(nextChar);
  }

  async function toggleEquipSlot(uiSlot: string): Promise<void> {
    if (!hero) return;
    const equipped =
      uiSlot === 'ring-1' || uiSlot === 'ring-2'
        ? resolveSlotItem(uiSlot)
        : hero.items.find((i) => itemBelongsToUiSlot(i, uiSlot)) ?? null;

    if (equipped) {
      selectedItemId = equipped.id;
      // Armor, shield, and cloak toggle directly on click (T1-I6 & T2-I6)
      if (uiSlot === 'armor' || uiSlot === 'shield' || uiSlot === 'cloak') {
        sfx('click');
        lastUnequippedBySlot = { ...lastUnequippedBySlot, [uiSlot]: equipped.id };
        const nextItems = hero.items.map((it) =>
          it.id === equipped.id ? { ...it, loc: { carried: true } as const } : it,
        );
        await commitHero({ ...hero, items: nextItems });
        return;
      }
      sfx('click');
      return;
    }

    const candidate = slotCandidateToEquip(uiSlot);
    if (!candidate) return;
    selectedItemId = candidate.id;
    if (uiSlot === 'armor' || uiSlot === 'shield' || uiSlot === 'cloak') {
      sfx('click');
      const targetSlot = coreSlotForUi(uiSlot);
      const nextItems = hero.items.map((it) =>
        it.id === candidate.id ? { ...it, loc: { slot: targetSlot } as const } : it,
      );
      await commitHero({ ...hero, items: nextItems });
    } else {
      sfx('click');
    }
  }

  async function toggleItemEquip(item: Item): Promise<void> {
    if (!hero) return;
    sfx('click');
    selectedItemId = item.id;
    const currentlyEquipped = isEquippedSlot(item) !== null;
    if (currentlyEquipped) {
      const nextItems = hero.items.map((it) =>
        it.id === item.id ? { ...it, loc: { carried: true } as const } : it,
      );
      await commitHero({ ...hero, items: nextItems });
      return;
    }
    const slot: SlotId =
      item.kind === 'armor'
        ? 'armor'
        : item.kind === 'shield'
          ? 'off-hand'
          : item.kind === 'ring'
            ? 'finger'
            : /cloak|mantle|cape/i.test(item.name)
              ? 'cloak'
              : /boots|greaves|slippers|shoes/i.test(item.name)
                ? 'feet'
                : /belt|girdle|sash/i.test(item.name)
                  ? 'belt'
                  : /amulet|necklace|periapt|brooch|charm/i.test(item.name)
                    ? 'neck'
                    : item.kind === 'weapon'
                      ? 'main-hand'
                      : 'worn';
    const nextItems = hero.items.map((it) =>
      it.id === item.id ? { ...it, loc: { slot } as const } : it,
    );
    await commitHero({ ...hero, items: nextItems });
  }

  const rawAttunedCount = $derived(
    hero?.items.filter((i) => Boolean(i.attunement?.attuned)).length ?? 0,
  );
  const attunedCount = $derived(
    Math.max(heroDerived?.attunement.count ?? 0, rawAttunedCount),
  );

  async function toggleAttunement(item: Item): Promise<void> {
    if (!hero || !item.attunement?.required) return;
    selectedItemId = item.id;
    const currentlyAttuned = item.attunement.attuned;
    if (!currentlyAttuned && attunedCount >= 3) {
      sfx('click');
      client.pushWarning({
        code: 'attunement-limit',
        text: `Attunement limit reached (3/3 attuned) — unattune an item before attuning ${item.name}.`,
        severity: 'warning',
      });
      return;
    }
    sfx('coin');
    const nextItems = hero.items.map((it) =>
      it.id === item.id && it.attunement
        ? { ...it, attunement: { ...it.attunement, attuned: !currentlyAttuned } }
        : it,
    );
    await commitHero({ ...hero, items: nextItems });
  }

  async function useConsumableItem(item: Item): Promise<void> {
    const heroId = client.activeHeroKey;
    if (!hero || !heroId) return;
    sfx('heal-chime');
    await client.dispatch({
      type: 'party:character_command',
      heroId,
      commandName: 'useItem',
      args: { itemId: item.id },
    });
  }

  const stashItems = $derived(client.campaignView?.partyStash?.items ?? []);

  async function claimStashItem(item: Item): Promise<void> {
    const heroId = client.activeHeroKey;
    if (!heroId) return;
    sfx('coin');
    await client.dispatch({
      type: 'loot:transfer',
      from: 'party_stash',
      to: heroId,
      itemId: item.id,
      qty: item.qty,
    });
  }

  const leftSlots = [
    { id: 'main-hand', label: 'Main Hand', paperSlot: 'main-hand' },
    { id: 'off-hand', label: 'Off-Hand', paperSlot: 'off-hand' },
    { id: 'armor', label: 'Armor', paperSlot: 'armor' },
    { id: 'shield', label: 'Shield', paperSlot: 'shield' },
    { id: 'cloak', label: 'Cloak', paperSlot: 'cloak' },
  ] as const;

  const rightSlots = [
    { id: 'amulet', label: 'Neck / Amulet', paperSlot: 'neck' },
    { id: 'ring-1', label: 'Ring I', paperSlot: 'ring-1' },
    { id: 'ring-2', label: 'Ring II', paperSlot: 'ring-2' },
    { id: 'belt', label: 'Belt', paperSlot: 'belt' },
    { id: 'feet', label: 'Boots / Feet', paperSlot: 'feet' },
  ] as const;

  const filteredItems = $derived.by(() => {
    const list = hero?.items ?? [];
    return list.filter((it) => {
      if (it.kind === 'coin') return false;
      if (satchelFilter === 'equipped') return isEquippedSlot(it) !== null;
      if (satchelFilter === 'attunable') return Boolean(it.attunement?.required);
      if (satchelFilter === 'consumables') {
        return it.kind === 'potion' || it.kind === 'scroll' || it.kind === 'tattoo' || it.kind === 'ammo';
      }
      return true;
    });
  });

  const selectedItem = $derived(
    hero?.items.find((i) => i.id === selectedItemId) ??
      filteredItems[0] ??
      null,
  );

  const coins = $derived.by(() => {
    const out = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
    for (const it of hero?.items ?? []) {
      if (it.kind === 'coin' && it.coin) {
        out[it.coin.denomination] += it.qty;
      }
    }
    return out;
  });
</script>

<div class="pdoll" data-testid="inventory-paper-doll">
  <!-- Attunement & Encumbrance Strip -->
  <div class="pdoll__top">
    <div class="pdoll__attune" data-testid="attunement-gems" aria-label={`Attunement ${attunedCount} of 3`}>
      <span class="pdoll__top-lab">ATTUNEMENT {attunedCount}/3</span>
      <div class="pdoll__gems">
        {#each [0, 1, 2] as idx (idx)}
          <span
            class="pdoll__gem"
            data-testid="attunement-gem"
            data-attuned={idx < attunedCount ? 'true' : 'false'}
            aria-label={idx < attunedCount ? 'Attuned slot occupied' : 'Attuned slot empty'}
          ></span>
        {/each}
      </div>
    </div>

    {#if heroDerived}
      <div class="pdoll__load">
        <span>LOAD: <strong>{heroDerived.load.carried.toFixed(0)}</strong> / {heroDerived.load.capacity} lb</span>
        <span>AC: <strong>{heroDerived.ac.total.total}</strong></span>
        <span>GP EQ: <strong>{heroDerived.load.totalGp.toFixed(0)}</strong></span>
      </div>
    {/if}
  </div>

  <!-- 3-Column BG3 Paper-Doll Layout -->
  <div class="pdoll__stage">
    <div class="pdoll__col pdoll__col--left">
      {#each leftSlots as slot (slot.id)}
        {@const item = resolveSlotItem(slot.id)}
        {@const equipped = item ? isEquippedSlot(item) !== null : false}
        <button
          type="button"
          class="pslot"
          data-testid={`paper-doll-slot-${slot.id}`}
          data-paper-doll-slot={slot.paperSlot}
          data-equipped={equipped ? 'true' : 'false'}
          data-selected={item && selectedItem?.id === item.id ? 'true' : 'false'}
          onclick={() => toggleEquipSlot(slot.id)}
        >
          <span class="pslot__kicker">{slot.label}</span>
          <strong class="pslot__name">{item ? (equipped ? item.name : `${item.name} (Stowed)`) : 'Empty'}</strong>
        </button>
      {/each}
    </div>

    <div class="pdoll__center" data-testid="paper-doll-portrait">
      {#if portraitSrc}
        <img class="pdoll__img" src={portraitSrc} alt={`${hero?.identity.name ?? 'Hero'} portrait`} />
      {:else}
        <div class="pdoll__crest">{@html crestSvg}</div>
      {/if}
      <div class="pdoll__plate">
        <strong>{hero?.identity.name ?? 'Hero'}</strong>
        <span>{heroDerived?.ac.formula ?? `AC ${heroDerived?.ac.total.total ?? 10}`}</span>
      </div>
    </div>

    <div class="pdoll__col pdoll__col--right">
      {#each rightSlots as slot (slot.id)}
        {@const item = resolveSlotItem(slot.id)}
        {@const equipped = item ? isEquippedSlot(item) !== null : false}
        <button
          type="button"
          class="pslot"
          data-testid={`paper-doll-slot-${slot.id}`}
          data-paper-doll-slot={slot.paperSlot}
          data-equipped={equipped ? 'true' : 'false'}
          data-selected={item && selectedItem?.id === item.id ? 'true' : 'false'}
          onclick={() => toggleEquipSlot(slot.id)}
        >
          <span class="pslot__kicker">{slot.label}</span>
          <strong class="pslot__name">{item ? (equipped ? item.name : `${item.name} (Stowed)`) : 'Empty'}</strong>
        </button>
      {/each}
    </div>
  </div>

  <!-- Selected Item Quick Inspector -->
  {#if selectedItem}
    <div class="pdoll__inspect">
      <div class="pdoll__inspect-info">
        <strong>{selectedItem.name}</strong>
        <span>
          {selectedItem.kind.toUpperCase()}
          {#if selectedItem.rarity && selectedItem.rarity !== 'mundane'} · {selectedItem.rarity}{/if}
          {#if selectedItem.weight !== null} · {selectedItem.weight * selectedItem.qty} lb{/if}
        </span>
        {#if selectedItem.note}
          <p>{selectedItem.note}</p>
        {/if}
      </div>
      <div class="pdoll__inspect-btns">
        <button type="button" class="btn" data-size="sm" onclick={() => toggleItemEquip(selectedItem)}>
          {isEquippedSlot(selectedItem) !== null ? 'Unequip' : 'Equip'}
        </button>
        {#if selectedItem.attunement?.required}
          <button
            type="button"
            class="btn"
            data-size="sm"
            data-tone="arcane"
            data-testid="item-attune-toggle"
            onclick={() => toggleAttunement(selectedItem)}
          >
            {selectedItem.attunement.attuned ? 'Unattune' : 'Attune'}
          </button>
        {/if}
        {#if selectedItem.kind === 'potion' || selectedItem.kind === 'scroll' || selectedItem.effects.some((e) => e.type === 'consumable')}
          <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={() => useConsumableItem(selectedItem)}>
            Use
          </button>
        {/if}
      </div>
    </div>
  {/if}

  <!-- Currency Purse -->
  <div class="pdoll__coins" aria-label="Currency">
    <span>PP <b>{coins.pp}</b></span>
    <span>GP <b>{coins.gp}</b></span>
    <span>EP <b>{coins.ep}</b></span>
    <span>SP <b>{coins.sp}</b></span>
    <span>CP <b>{coins.cp}</b></span>
  </div>

  <!-- Satchel Grid -->
  <div class="pdoll__satchel-head">
    <div class="pdoll__filters" role="group" aria-label="Satchel filter">
      {#each [['all', 'All'], ['equipped', 'Equipped'], ['attunable', 'Attunable'], ['consumables', 'Consumables']] as [fid, flab] (fid)}
        <button
          type="button"
          class="pdoll__filter"
          aria-pressed={satchelFilter === fid}
          onclick={() => (satchelFilter = fid as typeof satchelFilter)}
        >
          {flab}
        </button>
      {/each}
    </div>
  </div>

  <div class="pdoll__satchel" data-testid="inventory-satchel-grid">
    {#if filteredItems.length === 0}
      <p class="pdoll__satchel-empty">No matching pack items in this filter.</p>
    {:else}
      {#each filteredItems as item (item.id)}
        <div class="sitem" data-equipped={isEquippedSlot(item) !== null ? 'true' : 'false'}>
          <button
            type="button"
            class="sitem__main"
            onclick={() => {
              sfx('click');
              selectedItemId = item.id;
            }}
          >
            <strong>{item.name}{item.qty > 1 ? ` ×${item.qty}` : ''}</strong>
            <small>
              {isEquippedSlot(item) ? `Equipped (${isEquippedSlot(item)})` : 'In Pack'}
              {#if item.attunement?.required}
                · {item.attunement.attuned ? 'Attuned' : 'Requires Attunement'}
              {/if}
            </small>
          </button>
          <div class="sitem__acts">
            <button type="button" class="sitem__btn" onclick={() => toggleItemEquip(item)}>
              {isEquippedSlot(item) ? 'Stow' : 'Equip'}
            </button>
            {#if item.attunement?.required}
              <button
                type="button"
                class="sitem__btn sitem__btn--att"
                data-testid={`attune-toggle-${item.id}`}
                onclick={() => toggleAttunement(item)}
              >
                {item.attunement.attuned ? 'Unattune' : 'Attune'}
              </button>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>

  {#if stashItems.length > 0}
    <section class="pdoll__stash" data-testid="inventory-party-stash" aria-label="Party Stash">
      <header class="pdoll__stash-head">
        <strong>Party Stash ({stashItems.length})</strong>
      </header>
      <div class="pdoll__satchel">
        {#each stashItems as item (item.id)}
          <div class="sitem">
            <div class="sitem__main">
              <strong>{item.name}{item.qty > 1 ? ` ×${item.qty}` : ''}</strong>
              <small>Shared Party Loot</small>
            </div>
            <div class="sitem__acts">
              <button type="button" class="sitem__btn" onclick={() => claimStashItem(item)}>
                Claim
              </button>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .pdoll {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .pdoll__top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    background: var(--paper-2);
    border: 1.5px solid var(--paper-3);
    color: var(--ink);
  }

  .pdoll__attune {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .pdoll__top-lab {
    font: 800 11px/1 var(--font-m);
    color: var(--arcane-ink);
  }

  .pdoll__gems {
    display: inline-flex;
    gap: 6px;
  }

  .pdoll__gem {
    width: 14px;
    height: 14px;
    transform: rotate(45deg);
    border: 2px solid var(--ink-hard);
    background: var(--paper-3);
  }

  .pdoll__gem[data-attuned='true'] {
    background: var(--arcane);
    box-shadow: 0 0 8px color-mix(in srgb, var(--arcane) 55%, transparent);
  }

  .pdoll__load {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    font: 700 11.5px/1 var(--font-m);
    color: var(--ink-2);
  }

  .pdoll__load strong {
    color: var(--ink);
  }

  .pdoll__stage {
    display: grid;
    grid-template-columns: 1fr 146px 1fr;
    gap: 8px;
    align-items: center;
  }

  .pdoll__col {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .pslot {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 8px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    text-align: left;
    min-width: 0;
  }

  .pslot[data-equipped='true'] {
    border-color: var(--signal);
    background: color-mix(in srgb, var(--signal) 15%, var(--card));
  }

  .pslot[data-selected='true'] {
    box-shadow: 0 0 0 2px var(--arcane);
  }

  .pslot__kicker {
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .pslot__name {
    font: 800 11.5px/1.15 var(--font-d);
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pdoll__center {
    display: flex;
    flex-direction: column;
    align-items: center;
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    background: var(--card);
    box-shadow: var(--shadow-hard-md);
    overflow: hidden;
  }

  .pdoll__img {
    width: 100%;
    height: 176px;
    object-fit: cover;
    object-position: 50% 15%;
    display: block;
  }

  .pdoll__crest {
    width: 100%;
    height: 164px;
    display: grid;
    place-items: center;
  }

  .pdoll__plate {
    width: 100%;
    padding: 5px 6px;
    background: var(--paper-2);
    border-top: 2px solid var(--frame-metal);
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .pdoll__plate strong {
    font: 900 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .pdoll__plate span {
    font: 700 11px/1 var(--font-m);
    color: var(--signal-ink);
  }

  .pdoll__inspect {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3px solid var(--signal);
  }

  .pdoll__inspect-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 200px;
  }

  .pdoll__inspect-info strong {
    font: 900 13px/1.15 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .pdoll__inspect-info span {
    font: 700 11px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .pdoll__inspect-info p {
    font: 500 11.5px/1.3 var(--font-b);
    color: var(--ink-2);
  }

  .pdoll__inspect-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .pdoll__coins {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding: 6px 10px;
    background: var(--paper-2);
    border: 1px solid var(--paper-3);
    font: 700 11.5px/1 var(--font-m);
    color: var(--ink-2);
  }

  .pdoll__coins b {
    color: var(--signal-ink);
  }

  .pdoll__filters {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .pdoll__filter {
    padding: 4px 8px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .pdoll__filter[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .pdoll__satchel {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 6px;
    min-height: 56px;
  }

  .pdoll__satchel-empty {
    grid-column: 1 / -1;
    padding: 14px 10px;
    background: var(--paper-2);
    border: 1.5px dashed var(--paper-3);
    font: 600 12px/1.3 var(--font-b);
    color: var(--ink-2);
    text-align: center;
  }

  .sitem {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 8px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
  }

  .sitem[data-equipped='true'] {
    border-color: var(--heal);
  }

  .sitem__main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: left;
  }

  .sitem__main strong {
    font: 800 12px/1.15 var(--font-d);
    color: var(--ink);
  }

  .sitem__main small {
    font: 600 11px/1.15 var(--font-m);
    color: var(--ink-2);
  }

  .sitem__acts {
    display: flex;
    gap: 4px;
    flex: none;
  }

  .sitem__btn {
    min-height: 26px;
    padding: 0 7px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .sitem__btn--att {
    border-color: var(--arcane);
    color: var(--arcane-ink);
  }

  .pdoll__stash {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 6px;
    border-top: 1.5px solid var(--paper-3);
  }

  .pdoll__stash-head strong {
    font: 800 11.5px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--ink);
  }

  @media (max-width: 640px) {
    .pdoll__stage {
      grid-template-columns: 1fr 94px 1fr;
      gap: 5px;
    }
    .pdoll__img {
      height: 112px;
    }
    .pdoll__crest {
      height: 108px;
    }
    .pslot {
      padding: 4px 5px;
    }
    .pdoll__satchel {
      grid-template-columns: 1fr;
    }
  }
</style>
