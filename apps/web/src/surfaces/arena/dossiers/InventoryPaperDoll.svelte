<script lang="ts">
  import { derivedOf, type Character, type Item, type ItemKind, type Rarity, type SlotId } from '@chadwick/core';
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

  // Live 2014 Compendium Armorer / Item Shop state
  let shopOpen = $state(false);
  let shopQuery = $state('');
  let shopLoading = $state(false);
  interface CompendiumItemHit {
    id: string;
    name: string;
    source: string;
    summary: string;
    rarity?: string;
    category?: string;
    attunement?: boolean;
    weight?: number;
    costGp?: number;
  }
  let shopHits = $state<CompendiumItemHit[]>([]);
  let customName = $state('');
  let customKind = $state<ItemKind>('weapon');
  let customRarity = $state<Rarity>('uncommon');
  let customNote = $state('');
  let shopFeedback = $state<string | null>(null);

  const FALLBACK_SHOP_ITEMS: CompendiumItemHit[] = [
    { id: 'cloak-of-protection', name: 'Cloak of Protection', source: 'DMG', summary: '+1 AC and +1 all saving throws (Requires Attunement)', rarity: 'uncommon', category: 'wondrous', attunement: true, weight: 1 },
    { id: 'bag-of-holding', name: 'Bag of Holding', source: 'DMG', summary: 'Holds 500 lb (64 cu ft), always weighs 15 lb', rarity: 'uncommon', category: 'wondrous', attunement: false, weight: 15 },
    { id: 'potion-of-greater-healing', name: 'Potion of Greater Healing', source: 'DMG', summary: 'Regain 4d4 + 4 hit points as an action', rarity: 'uncommon', category: 'potion', attunement: false, weight: 0.5 },
    { id: 'rapier-plus-2', name: '+2 Rapier', source: 'DMG', summary: 'Finesse 1d8 piercing · +2 bonus to attack and damage rolls', rarity: 'rare', category: 'weapon', attunement: false, weight: 2 },
    { id: 'boots-of-elvenkind', name: 'Boots of Elvenkind', source: 'DMG', summary: 'Silent footsteps · Advantage on Dexterity (Stealth) checks', rarity: 'uncommon', category: 'wondrous', attunement: false, weight: 1 },
    { id: 'amulet-of-health', name: 'Amulet of Health', source: 'DMG', summary: 'Your Constitution score becomes 19 while attuned', rarity: 'rare', category: 'wondrous', attunement: true, weight: 1 },
  ];

  async function runItemShopSearch(): Promise<void> {
    shopLoading = true;
    try {
      const params = new URLSearchParams({ kind: 'item', limit: '24' });
      if (shopQuery.trim()) params.set('q', shopQuery.trim());
      const res = await fetch(`/api/compendium/search?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { hits?: CompendiumItemHit[]; items?: CompendiumItemHit[] };
        const list = data.hits ?? data.items ?? [];
        if (list.length > 0 || shopQuery.trim().length > 0) {
          shopHits = list;
          return;
        }
      }
    } catch {
      /* offline fallback below */
    } finally {
      shopLoading = false;
    }
    const q = shopQuery.trim().toLowerCase();
    shopHits = FALLBACK_SHOP_ITEMS.filter((it) => !q || it.name.toLowerCase().includes(q) || it.summary.toLowerCase().includes(q));
  }

  $effect(() => {
    if (!shopOpen) return;
    void shopQuery;
    const t = setTimeout(() => void runItemShopSearch(), 140);
    return () => clearTimeout(t);
  });

  function mapKind(category?: string, name?: string): ItemKind {
    const t = `${category ?? ''} ${name ?? ''}`.toLowerCase();
    if (/shield/.test(t)) return 'shield';
    if (/armor|mail|plate|leather|breastplate|scale/.test(t)) return 'armor';
    if (/sword|rapier|dagger|bow|crossbow|axe|mace|spear|staff|weapon/.test(t)) return 'weapon';
    if (/ring/.test(t)) return 'ring';
    if (/potion|elixir/.test(t)) return 'potion';
    if (/scroll/.test(t)) return 'scroll';
    if (/tool|kit/.test(t)) return 'tool';
    if (/rope|torch|pack|ration|gear/.test(t)) return 'gear';
    return 'wondrous';
  }

  function mapRarity(raw?: string): Rarity {
    const r = (raw ?? '').toLowerCase().replace(/\s+/g, '-');
    if (r === 'common' || r === 'uncommon' || r === 'rare' || r === 'very-rare' || r === 'legendary' || r === 'artifact') {
      return r;
    }
    return 'mundane';
  }

  async function addCompendiumItem(hit: CompendiumItemHit, equipNow = false): Promise<void> {
    if (!hero) return;
    sfx('coin');
    const kind = mapKind(hit.category, hit.name);
    const rarity = mapRarity(hit.rarity);
    const id = `item-${hit.id.replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
    const slot: SlotId | null = equipNow
      ? kind === 'armor'
        ? 'armor'
        : kind === 'shield'
          ? 'off-hand'
          : kind === 'ring'
            ? 'finger'
            : kind === 'weapon'
              ? 'main-hand'
              : /cloak|cape|mantle/i.test(hit.name)
                ? 'cloak'
                : /boots|greaves|shoes/i.test(hit.name)
                  ? 'feet'
                  : /belt|girdle/i.test(hit.name)
                    ? 'belt'
                    : /amulet|necklace|periapt/i.test(hit.name)
                      ? 'neck'
                      : 'worn'
      : null;

    const newItem: Item = {
      id,
      name: hit.name,
      kind,
      rarity,
      qty: 1,
      weight: typeof hit.weight === 'number' ? hit.weight : 1,
      weightSource: 'phb',
      ck: null,
      loc: slot ? { slot } : { carried: true },
      attunement: hit.attunement ? { required: true, attuned: false } : null,
      note: `${hit.summary} (${hit.source})`,
      effects: [],
      source: hit.source || 'Compendium',
    };
    await commitHero({ ...hero, items: [...hero.items, newItem] });
    selectedItemId = id;
    shopFeedback = `Added ${hit.name} to ${hero.identity.name}'s pack.`;
  }

  async function addCustomItem(): Promise<void> {
    if (!hero || !customName.trim()) return;
    sfx('coin');
    const id = `custom-${Date.now().toString(36)}`;
    const newItem: Item = {
      id,
      name: customName.trim(),
      kind: customKind,
      rarity: customRarity,
      qty: 1,
      weight: 1,
      weightSource: 'user',
      attunement: null,
      ck: null,
      loc: { carried: true },
      note: customNote.trim() || 'Custom tabletop item',
      effects: [],
      source: 'homebrew',
    };
    await commitHero({ ...hero, items: [...hero.items, newItem] });
    selectedItemId = id;
    shopFeedback = `Forged "${newItem.name}" into pack.`;
    customName = '';
    customNote = '';
  }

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
      case 'main-hand': return s === 'main-hand';
      case 'off-hand': return s === 'off-hand' && item.kind !== 'shield';
      case 'shield': return (s === 'off-hand' || s === 'worn') && item.kind === 'shield';
      case 'armor': return s === 'armor';
      case 'cloak': return s === 'cloak';
      case 'amulet':
      case 'neck': return s === 'neck';
      case 'belt': return s === 'belt';
      case 'feet': return s === 'feet';
      default: return false;
    }
  }

  function resolveSlotItem(uiSlot: string): Item | null {
    if (!hero) return null;
    if (uiSlot === 'ring-1' || uiSlot === 'ring-2') {
      const rings = hero.items.filter((i) => isEquippedSlot(i) === 'finger' || (isEquippedSlot(i) as string) === 'ring-1');
      return uiSlot === 'ring-1' ? (rings[0] ?? null) : (rings[1] ?? null);
    }
    const direct = hero.items.find((i) => itemBelongsToUiSlot(i, uiSlot));
    if (direct) return direct;
    if (uiSlot === 'belt') return hero.items.find((i) => /belt|girdle|sash/i.test(i.name)) ?? null;
    if (uiSlot === 'amulet' || uiSlot === 'neck') return hero.items.find((i) => /amulet|necklace|periapt|brooch|charm/i.test(i.name)) ?? null;
    if (uiSlot === 'cloak') return hero.items.find((i) => /cloak|mantle|cape/i.test(i.name)) ?? null;
    if (uiSlot === 'feet') return hero.items.find((i) => /boots|greaves|slippers|shoes/i.test(i.name)) ?? null;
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
      case 'armor': return hero.items.find((i) => i.kind === 'armor') ?? null;
      case 'shield': return hero.items.find((i) => i.kind === 'shield') ?? null;
      case 'main-hand': return hero.items.find((i) => i.kind === 'weapon') ?? null;
      case 'off-hand': return hero.items.find((i) => i.kind === 'weapon' && i.id !== resolveSlotItem('main-hand')?.id) ?? null;
      case 'cloak': return hero.items.find((i) => /cloak|mantle|cape/i.test(i.name)) ?? null;
      case 'amulet':
      case 'neck': return hero.items.find((i) => /amulet|necklace|periapt|brooch/i.test(i.name)) ?? null;
      case 'belt': return hero.items.find((i) => /belt|girdle|sash/i.test(i.name)) ?? null;
      case 'feet': return hero.items.find((i) => /boots|greaves|slippers|shoes/i.test(i.name)) ?? null;
      case 'ring-1':
      case 'ring-2': return hero.items.find((i) => i.kind === 'ring' && isEquippedSlot(i) !== 'finger') ?? null;
      default: return null;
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

  async function adjustItemQty(item: Item, delta: number): Promise<void> {
    if (!hero) return;
    sfx('click');
    const nextQty = item.qty + delta;
    const nextItems =
      nextQty <= 0
        ? hero.items.filter((i) => i.id !== item.id)
        : hero.items.map((i) => (i.id === item.id ? { ...i, qty: nextQty } : i));
    await commitHero({ ...hero, items: nextItems });
  }

  const rawAttunedCount = $derived(hero?.items.filter((i) => Boolean(i.attunement?.attuned)).length ?? 0);
  const attunedCount = $derived(Math.max(heroDerived?.attunement.count ?? 0, rawAttunedCount));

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

  async function adjustCoins(denom: 'pp' | 'gp' | 'ep' | 'sp' | 'cp', delta: number): Promise<void> {
    if (!hero) return;
    sfx('coin');
    const existing = hero.items.find((i) => i.kind === 'coin' && i.coin?.denomination === denom);
    if (existing) {
      const nextQty = Math.max(0, existing.qty + delta);
      await commitHero({
        ...hero,
        items: hero.items.map((i) => (i.id === existing.id ? { ...i, qty: nextQty } : i)),
      });
      return;
    }
    if (delta > 0) {
      await commitHero({
        ...hero,
        items: [
          ...hero.items,
          {
            id: `coin-${denom}`,
            name: `${denom.toUpperCase()} Coins`,
            kind: 'coin',
            rarity: 'mundane',
            qty: delta,
            weight: 0.02,
            weightSource: 'phb',
            attunement: null,
            ck: null,
            note: null,
            loc: { carried: true },
            coin: {
              denomination: denom,
              gpValue: denom === 'pp' ? 10 : denom === 'gp' ? 1 : denom === 'ep' ? 0.5 : denom === 'sp' ? 0.1 : 0.01,
            },
            effects: [],
            source: 'phb',
          },
        ],
      });
    }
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
    { id: 'main-hand', label: 'Main Hand', glyph: '⚔', paperSlot: 'main-hand' },
    { id: 'off-hand', label: 'Off-Hand', glyph: '🗡', paperSlot: 'off-hand' },
    { id: 'armor', label: 'Armor', glyph: '⛨', paperSlot: 'armor' },
    { id: 'shield', label: 'Shield', glyph: '◈', paperSlot: 'shield' },
    { id: 'cloak', label: 'Cloak', glyph: '❖', paperSlot: 'cloak' },
  ] as const;

  const rightSlots = [
    { id: 'amulet', label: 'Neck / Amulet', glyph: '✧', paperSlot: 'neck' },
    { id: 'ring-1', label: 'Ring I', glyph: '◎', paperSlot: 'ring-1' },
    { id: 'ring-2', label: 'Ring II', glyph: '◉', paperSlot: 'ring-2' },
    { id: 'belt', label: 'Belt', glyph: '▤', paperSlot: 'belt' },
    { id: 'feet', label: 'Boots / Feet', glyph: '⟁', paperSlot: 'feet' },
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
    hero?.items.find((i) => i.id === selectedItemId) ?? filteredItems[0] ?? null,
  );

  const coins = $derived.by(() => {
    const out = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
    for (const it of hero?.items ?? []) {
      if (it.kind === 'coin' && it.coin) out[it.coin.denomination] += it.qty;
    }
    return out;
  });
</script>

<div class="pdoll" data-testid="inventory-paper-doll">
  <!-- Attunement Gems, Load & Compendium Armorer Toggle -->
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
        <span>LOAD <strong>{heroDerived.load.carried.toFixed(0)}</strong>/{heroDerived.load.capacity} lb</span>
        <span>AC <strong>{heroDerived.ac.total.total}</strong></span>
        <span>VALUE <strong>{heroDerived.load.totalGp.toFixed(0)} gp</strong></span>
      </div>
    {/if}

    <button
      type="button"
      class="btn"
      data-size="sm"
      data-tone={shopOpen ? 'offence' : 'tempo'}
      data-testid="inventory-open-compendium"
      onclick={() => {
        sfx('click');
        shopOpen = !shopOpen;
      }}
    >
      {shopOpen ? 'Close Armorer' : '+ Compendium Gear'}
    </button>
  </div>

  <!-- Live 7,835-Entry 2014 Compendium Armorer & Homebrew Forger -->
  {#if shopOpen}
    <section class="ishop" data-testid="inventory-compendium-shop" aria-label="Add gear from 2014 Compendium">
      <div class="ishop__bar">
        <input
          type="search"
          class="field ishop__search"
          bind:value={shopQuery}
          placeholder="Search 1,900+ 2014 items (Flame Tongue, Bag of Holding, Boots of Speed)..."
          aria-label="Search compendium items"
        />
        <span class="ishop__stat">{shopLoading ? 'Searching…' : `${shopHits.length} hits`}</span>
      </div>

      {#if shopFeedback}
        <p class="ishop__msg">{shopFeedback}</p>
      {/if}

      <div class="ishop__results">
        {#each shopHits.slice(0, 12) as hit (hit.id + hit.source)}
          <div class="ishop__row" data-rarity={mapRarity(hit.rarity)}>
            <div class="ishop__info">
              <strong>{hit.name}</strong>
              <small>{hit.source}{hit.rarity ? ` · ${hit.rarity}` : ''}{hit.attunement ? ' · Attune' : ''}</small>
              <p>{hit.summary}</p>
            </div>
            <div class="ishop__acts">
              <button type="button" class="sitem__btn" onclick={() => void addCompendiumItem(hit, false)}>+ Pack</button>
              <button type="button" class="sitem__btn sitem__btn--att" onclick={() => void addCompendiumItem(hit, true)}>+ Equip</button>
            </div>
          </div>
        {/each}
      </div>

      <div class="ishop__custom">
        <input class="field" bind:value={customName} placeholder="Custom item name..." aria-label="Custom item name" />
        <select class="field" bind:value={customKind} aria-label="Custom item kind">
          <option value="weapon">Weapon</option>
          <option value="armor">Armor</option>
          <option value="shield">Shield</option>
          <option value="wondrous">Wondrous</option>
          <option value="ring">Ring</option>
          <option value="potion">Potion</option>
          <option value="scroll">Scroll</option>
        </select>
        <select class="field" bind:value={customRarity} aria-label="Custom item rarity">
          <option value="mundane">Mundane</option>
          <option value="uncommon">Uncommon</option>
          <option value="rare">Rare</option>
          <option value="very-rare">Very Rare</option>
          <option value="legendary">Legendary</option>
        </select>
        <input class="field" bind:value={customNote} placeholder="Rules / effect note..." aria-label="Custom item note" />
        <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={() => void addCustomItem()}>
          Forge Item
        </button>
      </div>
    </section>
  {/if}

  <!-- 3-Column BG3 Sculpted Paper-Doll Layout -->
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
          data-rarity={item?.rarity ?? 'mundane'}
          data-selected={item && selectedItem?.id === item.id ? 'true' : 'false'}
          onclick={() => toggleEquipSlot(slot.id)}
        >
          <span class="pslot__ico" aria-hidden="true">{slot.glyph}</span>
          <span class="pslot__txt">
            <span class="pslot__kicker">{slot.label}</span>
            <strong class="pslot__name">{item ? (equipped ? item.name : `${item.name} (Stowed)`) : 'Empty'}</strong>
          </span>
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
          data-rarity={item?.rarity ?? 'mundane'}
          data-selected={item && selectedItem?.id === item.id ? 'true' : 'false'}
          onclick={() => toggleEquipSlot(slot.id)}
        >
          <span class="pslot__ico" aria-hidden="true">{slot.glyph}</span>
          <span class="pslot__txt">
            <span class="pslot__kicker">{slot.label}</span>
            <strong class="pslot__name">{item ? (equipped ? item.name : `${item.name} (Stowed)`) : 'Empty'}</strong>
          </span>
        </button>
      {/each}
    </div>
  </div>

  <!-- Selected Item Detailed Inspector -->
  {#if selectedItem}
    <div class="pdoll__inspect" data-rarity={selectedItem.rarity ?? 'mundane'}>
      <div class="pdoll__inspect-info">
        <strong>{selectedItem.name}</strong>
        <span>
          {selectedItem.kind.toUpperCase()}
          {#if selectedItem.rarity && selectedItem.rarity !== 'mundane'} · {selectedItem.rarity.toUpperCase()}{/if}
          {#if selectedItem.weight !== null} · {(selectedItem.weight * selectedItem.qty).toFixed(1)} lb{/if}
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
        <button type="button" class="btn" data-size="sm" onclick={() => void adjustItemQty(selectedItem, 1)}>+1</button>
        <button type="button" class="btn" data-size="sm" data-tone="offence" onclick={() => void adjustItemQty(selectedItem, -1)}>−1</button>
      </div>
    </div>
  {/if}

  <!-- Interactive Coin Purse -->
  <div class="pdoll__coins" aria-label="Currency">
    {#each (['pp', 'gp', 'ep', 'sp', 'cp'] as const) as d (d)}
      <div class="pdoll__coin-cell">
        <span>{d.toUpperCase()} <b>{coins[d]}</b></span>
        <button type="button" class="coin-step" aria-label={`Add 10 ${d}`} onclick={() => void adjustCoins(d, d === 'gp' ? 10 : 1)}>+</button>
        <button type="button" class="coin-step" aria-label={`Subtract 10 ${d}`} onclick={() => void adjustCoins(d, d === 'gp' ? -10 : -1)}>−</button>
      </div>
    {/each}
  </div>

  <!-- Satchel Filter & Grid -->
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
        <div class="sitem" data-equipped={isEquippedSlot(item) !== null ? 'true' : 'false'} data-rarity={item.rarity ?? 'mundane'}>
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
              <button type="button" class="sitem__btn" onclick={() => claimStashItem(item)}>Claim</button>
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
    border: 2px solid var(--frame-metal, var(--paper-3));
    color: var(--ink);
  }

  .pdoll__attune {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .pdoll__top-lab {
    font: 900 11px/1 var(--font-m);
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

  /* Compendium Item Shop */
  .ishop {
    padding: 10px;
    background: var(--paper-2);
    border: 2px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .ishop__bar {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .ishop__search {
    flex: 1 1 auto;
  }

  .ishop__stat {
    font: 800 11px/1 var(--font-m);
    color: var(--signal-ink);
    white-space: nowrap;
  }

  .ishop__msg {
    margin: 0;
    font: 700 11.5px/1.2 var(--font-m);
    color: var(--heal-ink);
  }

  .ishop__results {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 6px;
    max-height: 210px;
    overflow-y: auto;
  }

  .ishop__row {
    padding: 7px 8px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 3.5px solid var(--paper-3);
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }

  .ishop__row[data-rarity='uncommon'],
  .pslot[data-rarity='uncommon'],
  .sitem[data-rarity='uncommon'] {
    border-left-color: var(--heal);
  }

  .ishop__row[data-rarity='rare'],
  .pslot[data-rarity='rare'],
  .sitem[data-rarity='rare'] {
    border-left-color: var(--defence);
  }

  .ishop__row[data-rarity='very-rare'],
  .pslot[data-rarity='very-rare'],
  .sitem[data-rarity='very-rare'] {
    border-left-color: var(--arcane);
  }

  .ishop__row[data-rarity='legendary'],
  .pslot[data-rarity='legendary'],
  .sitem[data-rarity='legendary'] {
    border-left-color: var(--signal);
  }

  .ishop__info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ishop__info strong {
    font: 900 12px/1.15 var(--font-d);
    color: var(--ink);
  }

  .ishop__info small {
    font: 700 11px/1 var(--font-m);
    color: var(--signal-ink);
  }

  .ishop__info p {
    margin: 0;
    font: 500 11px/1.25 var(--font-b);
    color: var(--ink-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .ishop__acts {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: none;
  }

  .ishop__custom {
    display: grid;
    grid-template-columns: 1.3fr 0.8fr 0.8fr 1.4fr auto;
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--paper-3);
  }

  /* 3-Column BG3 Paper-Doll */
  .pdoll__stage {
    display: grid;
    grid-template-columns: 1fr 164px 1fr;
    gap: 10px;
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
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 4px solid var(--paper-3);
    text-align: left;
    min-width: 0;
    cursor: pointer;
    box-shadow: var(--shadow-hard-sm);
  }

  .pslot[data-equipped='true'] {
    border-color: var(--frame-metal, var(--signal));
    background: color-mix(in srgb, var(--signal) 13%, var(--card));
  }

  .pslot[data-selected='true'] {
    box-shadow: 0 0 0 2px var(--arcane);
  }

  .pslot__ico {
    width: 28px;
    height: 28px;
    flex: none;
    display: grid;
    place-items: center;
    background: var(--paper-2);
    border: 1.5px solid var(--frame-metal, var(--paper-3));
    color: var(--signal-ink);
    font-size: 14px;
  }

  .pslot__txt {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .pslot__kicker {
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .pslot__name {
    font: 900 12px/1.15 var(--font-d);
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pdoll__center {
    display: flex;
    flex-direction: column;
    align-items: center;
    border: 3px solid var(--frame-metal-hi, var(--signal));
    outline: 2px solid var(--ink-hard);
    background: var(--card);
    box-shadow: var(--shadow-hard-lg);
    overflow: hidden;
  }

  .pdoll__img {
    width: 100%;
    height: 196px;
    object-fit: cover;
    object-position: 50% 15%;
    display: block;
  }

  .pdoll__crest {
    width: 100%;
    height: 184px;
    display: grid;
    place-items: center;
  }

  .pdoll__plate {
    width: 100%;
    padding: 6px;
    background: var(--slab);
    border-top: 2px solid var(--frame-metal-hi, var(--signal));
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .pdoll__plate strong {
    font: 900 12px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--cream);
  }

  .pdoll__plate span {
    font: 700 11px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .pdoll__inspect {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 11px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    border-left: 4px solid var(--signal);
  }

  .pdoll__inspect-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 200px;
  }

  .pdoll__inspect-info strong {
    font: 900 13.5px/1.15 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .pdoll__inspect-info span {
    font: 700 11px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .pdoll__inspect-info p {
    margin: 0;
    font: 500 12px/1.35 var(--font-b);
    color: var(--ink-2);
  }

  .pdoll__inspect-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .pdoll__coins {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 6px 10px;
    background: var(--paper-2);
    border: 1.5px solid var(--paper-3);
    font: 700 11.5px/1 var(--font-m);
    color: var(--ink-2);
  }

  .pdoll__coin-cell {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .pdoll__coins b {
    color: var(--signal-ink);
  }

  .coin-step {
    width: 20px;
    height: 20px;
    border: 1px solid var(--paper-3);
    background: var(--card);
    color: var(--ink);
    font: 800 12px/1 var(--font-m);
    cursor: pointer;
  }

  .pdoll__filters {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .pdoll__filter {
    padding: 4px 9px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .pdoll__filter[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .pdoll__satchel {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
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
    border-left: 3.5px solid var(--paper-3);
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
    cursor: pointer;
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
    cursor: pointer;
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
    color: var(--ink);
  }

  @media (max-width: 720px) {
    .ishop__custom {
      grid-template-columns: 1fr 1fr;
    }
    .pdoll__stage {
      grid-template-columns: 1fr 100px 1fr;
      gap: 5px;
    }
    .pdoll__img {
      height: 120px;
    }
    .pdoll__crest {
      height: 112px;
    }
    .pslot {
      padding: 4px 5px;
    }
    .pslot__ico {
      display: none;
    }
    .pdoll__satchel {
      grid-template-columns: 1fr;
    }
  }
</style>
