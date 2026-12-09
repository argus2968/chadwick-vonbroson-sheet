<script lang="ts">
  import type { Item, ItemKind, MonsterStatblock, Rarity } from '@chadwick/core';
  import type {
    EncounterMonsterInput,
    CompendiumSourceTier,
    EncounterDifficulty,
  } from '@chadwick/compendium';
  import {
    evaluateEncounterDifficulty,
    formatCrLabel,
    xpForCr,
  } from '@chadwick/compendium';
  import { sfx } from '@chadwick/graphics';
  import FootnoteTrigger from '../../../components/FootnoteTrigger.svelte';
  import type { TableClient } from '../../../lib/tableClient.svelte';
  import { tipTrigger } from '../../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
    onclose: () => void;
  }

  type CompendiumTab = 'monsters' | 'spells-features' | 'loot';

  interface CompendiumHit {
    kind: string;
    id: string;
    packId?: string;
    name: string;
    source: string;
    summary: string;
    cr?: number;
    creatureType?: string;
    environment?: string[];
    spellLevel?: number;
    school?: string;
    rarity?: string;
    category?: string;
    attunement?: boolean;
    costGp?: number;
    weight?: number;
    sourceTier?: number;
    canonicalSlug?: string;
    reprintSources?: string[];
    data?: Record<string, unknown>;
  }

  let { client, onclose }: Props = $props();

  let activeTab = $state<CompendiumTab>('monsters');
  let query = $state('');
  let enabledTiers = $state<Set<CompendiumSourceTier>>(new Set([0, 1, 2, 3]));
  let collapseReprints = $state(true);

  // Monster filters
  let crBand = $state<'all' | '0-1' | '2-4' | '5-10' | '11+'>('all');
  let creatureTypeFilter = $state('all');
  let envFilter = $state('all');
  let spawnZoneId = $state('');
  let spawnCount = $state(1);

  // Spell/Feature filters
  let sfKind = $state<'all' | 'spell' | 'invocation' | 'metamagic' | 'infusion' | 'fighting_style' | 'feat'>('all');
  let spellLevelFilter = $state('all');

  // Loot filters & grant controls
  let lootRarity = $state('all');
  let lootCategory = $state('all');
  let lootAttunement = $state<'all' | 'required' | 'none'>('all');
  let lootTargetId = $state('party-stash');
  let awardXp = $state(100);
  let awardGp = $state(25);

  // Search & edition preview state
  let hits = $state<CompendiumHit[]>([]);
  let loading = $state(false);
  let selectedEditionByHit = $state<Record<string, CompendiumHit>>({});
  let hoveredCr = $state<number | null>(null);
  let actionBanner = $state<string | null>(null);

  // 5etools / Homebrew Import Dropzone state
  let dragOver = $state(false);
  let importStatus = $state<string | null>(null);
  let importError = $state<string | null>(null);
  let importJson = $state('');
  let showJsonPaste = $state(false);
  let fileInputEl = $state<HTMLInputElement | null>(null);

  const view = $derived(client.campaignView);
  const activeScene = $derived(client.activeScene);
  const zones = $derived(activeScene?.spatial.mode === 'zones' ? Object.values(activeScene.spatial.zones) : []);
  const partyEntries = $derived(
    Object.entries(view?.party ?? {}).map(([id, char]) => ({ id, char })),
  );

  $effect(() => {
    if (!spawnZoneId && zones.length > 0) {
      spawnZoneId = zones[0]!.id;
    }
  });

  const partyLevels = $derived.by(() => {
    const lvls = partyEntries.map((h) =>
      Math.max(1, (h.char.classes ?? []).reduce((sum, c) => sum + (c.level ?? 0), 0)),
    );
    return lvls.length > 0 ? lvls : [3, 3, 3];
  });

  const currentEnemies = $derived.by<EncounterMonsterInput[]>(() => {
    const enc = view?.encounter;
    if (!enc) return [];
    const list: EncounterMonsterInput[] = [];
    for (const c of Object.values(enc.combatants)) {
      if (c.side === 'hostile') {
        list.push({ cr: typeof c.cr === 'number' ? c.cr : 0.25 });
      }
    }
    return list;
  });

  const currentDifficulty = $derived(evaluateEncounterDifficulty(partyLevels, currentEnemies));
  const projectedDifficulty = $derived.by(() => {
    if (hoveredCr === null) return currentDifficulty;
    return evaluateEncounterDifficulty(partyLevels, [
      ...currentEnemies,
      { cr: hoveredCr, count: Math.max(1, spawnCount) },
    ]);
  });

  const LOCAL_FALLBACK_MONSTERS: CompendiumHit[] = [
    {
      kind: 'monster',
      id: 'goblin',
      name: 'Goblin',
      source: 'MM',
      summary: 'CR 1/4 · Small humanoid · AC 15 · HP 7 · Nimble Escape',
      cr: 0.25,
      creatureType: 'humanoid',
      environment: ['forest', 'underdark', 'dungeon', 'urban'],
      sourceTier: 1,
      reprintSources: ['MM', 'SRD'],
    },
    {
      kind: 'monster',
      id: 'bandit',
      name: 'Bandit',
      source: 'MM',
      summary: 'CR 1/8 · Medium humanoid · AC 12 · HP 11 · Scimitar & Light Crossbow',
      cr: 0.125,
      creatureType: 'humanoid',
      environment: ['urban', 'coastal', 'forest'],
      sourceTier: 1,
      reprintSources: ['MM', 'SRD'],
    },
    {
      kind: 'monster',
      id: 'bandit-captain',
      name: 'Bandit Captain',
      source: 'MM',
      summary: 'CR 2 · Medium humanoid · AC 15 · HP 65 · Multiattack (3)',
      cr: 2,
      creatureType: 'humanoid',
      environment: ['urban', 'coastal'],
      sourceTier: 1,
      reprintSources: ['MM', 'SRD'],
    },
    {
      kind: 'monster',
      id: 'wolf',
      name: 'Wolf',
      source: 'MM',
      summary: 'CR 1/4 · Medium beast · AC 13 · HP 11 · Pack Tactics',
      cr: 0.25,
      creatureType: 'beast',
      environment: ['forest', 'mountain'],
      sourceTier: 1,
      reprintSources: ['MM', 'SRD'],
    },
    {
      kind: 'monster',
      id: 'bugbear',
      name: 'Bugbear',
      source: 'MM',
      summary: 'CR 1 · Medium humanoid · AC 16 · HP 27 · Brute & Surprise Attack',
      cr: 1,
      creatureType: 'humanoid',
      environment: ['dungeon', 'forest', 'underdark'],
      sourceTier: 1,
      reprintSources: ['MM', 'MPMM'],
    },
    {
      kind: 'monster',
      id: 'cult-fanatic',
      name: 'Cult Fanatic',
      source: 'MM',
      summary: 'CR 2 · Medium humanoid · AC 13 · HP 33 · Dark Devotion & Spellcasting',
      cr: 2,
      creatureType: 'humanoid',
      environment: ['urban', 'dungeon'],
      sourceTier: 1,
      reprintSources: ['MM'],
    },
    {
      kind: 'monster',
      id: 'ogre',
      name: 'Ogre',
      source: 'MM',
      summary: 'CR 2 · Large giant · AC 11 · HP 59 · Greatclub 2d8+4',
      cr: 2,
      creatureType: 'giant',
      environment: ['mountain', 'forest', 'underdark'],
      sourceTier: 1,
      reprintSources: ['MM', 'SRD'],
    },
    {
      kind: 'monster',
      id: 'shadow-mastiff',
      name: 'Shadow Mastiff',
      source: 'VGM',
      summary: 'CR 2 · Medium monstrosity · AC 12 · HP 33 · Shadow Blend',
      cr: 2,
      creatureType: 'monstrosity',
      environment: ['underdark', 'urban'],
      sourceTier: 2,
      reprintSources: ['VGM', 'MPMM'],
    },
  ];

  const LOCAL_FALLBACK_SF: CompendiumHit[] = [
    {
      kind: 'spell',
      id: 'fireball',
      name: 'Fireball',
      source: 'PHB',
      summary: '3rd-level evocation · 150 ft · 8d6 fire (DEX save half)',
      spellLevel: 3,
      school: 'evocation',
      sourceTier: 1,
      reprintSources: ['PHB', 'SRD'],
    },
    {
      kind: 'spell',
      id: 'counterspell',
      name: 'Counterspell',
      source: 'PHB',
      summary: '3rd-level abjuration · Reaction · Interrupt hostile spellcasting',
      spellLevel: 3,
      school: 'abjuration',
      sourceTier: 1,
      reprintSources: ['PHB'],
    },
    {
      kind: 'spell',
      id: 'silvery-barbs',
      name: 'Silvery Barbs',
      source: 'SCC',
      summary: '1st-level enchantment · Reaction · Force reroll & grant advantage',
      spellLevel: 1,
      school: 'enchantment',
      sourceTier: 3,
      reprintSources: ['SCC'],
    },
    {
      kind: 'invocation',
      id: 'agonizing-blast',
      name: 'Agonizing Blast',
      source: 'PHB',
      summary: 'Eldritch Invocation · Add CHA modifier to Eldritch Blast damage',
      sourceTier: 1,
      reprintSources: ['PHB'],
    },
    {
      kind: 'metamagic',
      id: 'quickened-spell',
      name: 'Quickened Spell',
      source: 'PHB',
      summary: 'Metamagic · 2 Sorcery Points · Cast 1-action spell as bonus action',
      sourceTier: 1,
      reprintSources: ['PHB'],
    },
    {
      kind: 'infusion',
      id: 'enhanced-defense',
      name: 'Enhanced Defense',
      source: 'TCE',
      summary: 'Artificer Infusion · +1 AC (+2 at 10th level) to armor or shield',
      sourceTier: 2,
      reprintSources: ['ERLW', 'TCE'],
    },
  ];

  const LOCAL_FALLBACK_LOOT: CompendiumHit[] = [
    {
      kind: 'item',
      id: 'potion-of-healing',
      name: 'Potion of Healing',
      source: 'DMG',
      summary: 'Common potion · Regain 2d4 + 2 hit points as an action',
      rarity: 'common',
      category: 'potion',
      attunement: false,
      costGp: 50,
      weight: 0.5,
      sourceTier: 1,
      reprintSources: ['PHB', 'DMG'],
    },
    {
      kind: 'item',
      id: 'cloak-of-protection',
      name: 'Cloak of Protection',
      source: 'DMG',
      summary: 'Uncommon wondrous · Attunement · +1 AC and +1 all saving throws',
      rarity: 'uncommon',
      category: 'wondrous',
      attunement: true,
      costGp: 3500,
      weight: 1,
      sourceTier: 1,
      reprintSources: ['DMG', 'SRD'],
    },
    {
      kind: 'item',
      id: 'bag-of-holding',
      name: 'Bag of Holding',
      source: 'DMG',
      summary: 'Uncommon wondrous · Holds 500 lb (64 cu ft), always weighs 15 lb',
      rarity: 'uncommon',
      category: 'wondrous',
      attunement: false,
      costGp: 4000,
      weight: 15,
      sourceTier: 1,
      reprintSources: ['DMG', 'SRD'],
    },
    {
      kind: 'item',
      id: 'longsword-plus-1',
      name: '+1 Longsword',
      source: 'DMG',
      summary: 'Uncommon weapon · +1 bonus to attack & damage rolls (1d8/1d10 slashing)',
      rarity: 'uncommon',
      category: 'weapon',
      attunement: false,
      costGp: 1000,
      weight: 3,
      sourceTier: 1,
      reprintSources: ['DMG'],
    },
    {
      kind: 'item',
      id: 'ring-of-spell-storing',
      name: 'Ring of Spell Storing',
      source: 'DMG',
      summary: 'Rare ring · Attunement · Stores up to 5 levels of cast spells',
      rarity: 'rare',
      category: 'ring',
      attunement: true,
      costGp: 24000,
      weight: 0,
      sourceTier: 1,
      reprintSources: ['DMG', 'SRD'],
    },
    {
      kind: 'item',
      id: 'shield-sentinel',
      name: 'Sentinel Shield',
      source: 'DMG',
      summary: 'Uncommon shield · Advantage on initiative & Wisdom (Perception) checks',
      rarity: 'uncommon',
      category: 'shield',
      attunement: false,
      costGp: 2500,
      weight: 6,
      sourceTier: 1,
      reprintSources: ['DMG'],
    },
  ];

  function toggleTier(tier: CompendiumSourceTier): void {
    sfx('click');
    const next = new Set(enabledTiers);
    if (next.has(tier) && next.size > 1) {
      next.delete(tier);
    } else {
      next.add(tier);
    }
    enabledTiers = next;
  }

  function resolveCrRange(): { crMin?: string; crMax?: string } {
    if (crBand === '0-1') return { crMin: '0', crMax: '1' };
    if (crBand === '2-4') return { crMin: '2', crMax: '4' };
    if (crBand === '5-10') return { crMin: '5', crMax: '10' };
    if (crBand === '11+') return { crMin: '11', crMax: '30' };
    return {};
  }

  function applyClientFilters(list: CompendiumHit[]): CompendiumHit[] {
    const q = query.trim().toLowerCase();
    return list.filter((h) => {
      if (h.sourceTier !== undefined && !enabledTiers.has(h.sourceTier as CompendiumSourceTier)) {
        return false;
      }
      if (q && !h.name.toLowerCase().includes(q) && !h.summary.toLowerCase().includes(q)) {
        return false;
      }
      if (activeTab === 'monsters') {
        if (creatureTypeFilter !== 'all') {
          const ct = (h.creatureType ?? h.summary).toLowerCase();
          if (!ct.includes(creatureTypeFilter)) return false;
        }
        if (envFilter !== 'all') {
          const envs = (h.environment ?? []).map((e) => e.toLowerCase());
          const inSummary = h.summary.toLowerCase().includes(envFilter);
          if (envs.length > 0 ? !envs.includes(envFilter) : !inSummary) return false;
        }
        if (crBand !== 'all' && typeof h.cr === 'number') {
          if (crBand === '0-1' && h.cr > 1) return false;
          if (crBand === '2-4' && (h.cr < 2 || h.cr > 4)) return false;
          if (crBand === '5-10' && (h.cr < 5 || h.cr > 10)) return false;
          if (crBand === '11+' && h.cr < 11) return false;
        }
      } else if (activeTab === 'spells-features') {
        if (sfKind !== 'all' && h.kind !== sfKind) return false;
        if (spellLevelFilter !== 'all' && h.kind === 'spell') {
          if (String(h.spellLevel ?? '') !== spellLevelFilter) return false;
        }
      } else if (activeTab === 'loot') {
        if (lootRarity !== 'all') {
          const r = (h.rarity ?? h.summary).toLowerCase();
          if (!r.includes(lootRarity)) return false;
        }
        if (lootCategory !== 'all') {
          const c = (h.category ?? h.summary).toLowerCase();
          if (!c.includes(lootCategory)) return false;
        }
        if (lootAttunement !== 'all') {
          const needs = h.attunement ?? /attunement/i.test(h.summary);
          if (lootAttunement === 'required' && !needs) return false;
          if (lootAttunement === 'none' && needs) return false;
        }
      }
      return true;
    });
  }

  async function runSearch(): Promise<void> {
    loading = true;
    try {
      if (typeof fetch !== 'undefined') {
        const params = new URLSearchParams({ limit: '48' });
        if (query.trim()) params.set('q', query.trim());
        if (!collapseReprints) params.set('collapseReprints', 'false');

        if (activeTab === 'monsters') {
          params.set('kind', 'monster');
          const { crMin, crMax } = resolveCrRange();
          if (crMin) params.set('crMin', crMin);
          if (crMax) params.set('crMax', crMax);
          if (creatureTypeFilter !== 'all') params.set('creatureType', creatureTypeFilter);
        } else if (activeTab === 'spells-features') {
          if (sfKind !== 'all') params.set('kind', sfKind);
          if (spellLevelFilter !== 'all') params.set('level', spellLevelFilter);
        } else {
          params.set('kind', 'item');
        }

        const res = await fetch(`/api/compendium/search?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { hits?: CompendiumHit[]; items?: CompendiumHit[] };
          const list = data.hits ?? data.items ?? [];
          const filtered = applyClientFilters(list);
          if (filtered.length > 0 || query.trim().length > 0) {
            hits = filtered;
            return;
          }
        }
      }
    } catch {
      /* fallback below */
    } finally {
      loading = false;
    }

    const baseFallback =
      activeTab === 'monsters'
        ? LOCAL_FALLBACK_MONSTERS
        : activeTab === 'spells-features'
          ? LOCAL_FALLBACK_SF
          : LOCAL_FALLBACK_LOOT;
    hits = applyClientFilters(baseFallback);
  }

  $effect(() => {
    void activeTab;
    void query;
    void collapseReprints;
    void enabledTiers;
    void crBand;
    void creatureTypeFilter;
    void envFilter;
    void sfKind;
    void spellLevelFilter;
    void lootRarity;
    void lootCategory;
    void lootAttunement;
    void runSearch();
  });

  async function selectEdition(parentHit: CompendiumHit, sourceCode: string): Promise<void> {
    sfx('click');
    if (sourceCode === parentHit.source) {
      const next = { ...selectedEditionByHit };
      delete next[parentHit.id];
      selectedEditionByHit = next;
      return;
    }
    try {
      const params = new URLSearchParams({
        q: parentHit.name,
        kind: parentHit.kind,
        source: sourceCode,
        collapseReprints: 'false',
        limit: '5',
      });
      const res = await fetch(`/api/compendium/search?${params.toString()}`);
      if (res.ok) {
        const payload = (await res.json()) as { hits?: CompendiumHit[]; items?: CompendiumHit[] };
        const list = payload.hits ?? payload.items ?? [];
        const exact = list.find((h) => h.source.toUpperCase() === sourceCode.toUpperCase()) ?? list[0];
        if (exact) {
          selectedEditionByHit = { ...selectedEditionByHit, [parentHit.id]: exact };
          return;
        }
      }
    } catch {
      /* fallback inline badge switch */
    }
    selectedEditionByHit = {
      ...selectedEditionByHit,
      [parentHit.id]: { ...parentHit, source: sourceCode },
    };
  }

  function buildFallbackStatblock(hit: CompendiumHit): MonsterStatblock {
    const cr = hit.cr ?? 0.25;
    const isBoss = cr >= 2;
    return {
      id: hit.id,
      name: hit.name,
      size: cr >= 2 && hit.creatureType === 'giant' ? 'large' : 'medium',
      creatureType: hit.creatureType ?? 'humanoid',
      source: hit.source,
      cr,
      xp: xpForCr(cr),
      ac: isBoss ? 15 : 13,
      hp: isBoss ? 48 : 11,
      speed: { walk: 30 },
      abilities: { STR: 12, DEX: 14, CON: 12, INT: 10, WIS: 10, CHA: 9 },
      actions: [
        {
          id: `${hit.id}-strike`,
          name: isBoss ? 'Multiattack / Strike' : 'Strike',
          kind: 'melee',
          toHit: isBoss ? 5 : 4,
          reachFt: 5,
          damage: [{ formula: isBoss ? '2d6+3' : '1d6+2', damageType: 'slashing' }],
          description: hit.summary,
        },
      ],
    };
  }

  async function spawnMonster(hit: CompendiumHit): Promise<void> {
    sfx('card-play');
    let statblock: MonsterStatblock | null = null;
    try {
      const res = await fetch(`/api/compendium/monster/${encodeURIComponent(hit.id)}`);
      if (res.ok) {
        const body = (await res.json()) as { entry?: { data?: MonsterStatblock } };
        if (body.entry?.data && typeof body.entry.data.hp === 'number') {
          statblock = body.entry.data;
        }
      }
    } catch {
      /* fallback */
    }

    const chosen = statblock ?? buildFallbackStatblock(hit);
    const zoneId = spawnZoneId || zones[0]?.id;
    const count = Math.max(1, Math.min(6, spawnCount));
    await client.dispatch({
      type: 'encounter:spawn',
      statblock: chosen,
      count,
      ...(zoneId ? { zoneId } : {}),
      rollInitiative: true,
    });
    actionBanner = `Spawned ${count}× ${chosen.name} (${chosen.source})${zoneId ? ` into ${zoneId}` : ''}.`;
  }

  function mapItemKind(raw?: string): ItemKind {
    const k = (raw ?? '').toLowerCase();
    if (k === 'weapon' || k === 'armor' || k === 'shield' || k === 'wondrous' || k === 'ring' || k === 'potion' || k === 'scroll') {
      return k;
    }
    return 'wondrous';
  }

  function mapRarity(raw?: string): Rarity {
    const r = (raw ?? 'uncommon').toLowerCase().replace(/\s+/g, '-');
    if (r === 'mundane' || r === 'common' || r === 'uncommon' || r === 'rare' || r === 'very-rare' || r === 'legendary' || r === 'artifact') {
      return r;
    }
    return 'uncommon';
  }

  async function grantLootItem(hit: CompendiumHit): Promise<void> {
    sfx('coin');
    const toStash = lootTargetId === 'party-stash' || partyEntries.length === 0;
    const needsAttune = hit.attunement ?? /attunement/i.test(hit.summary);
    const item: Item = {
      id: `loot-${hit.id}-${Date.now().toString(36).slice(-4)}`,
      name: hit.name,
      kind: mapItemKind(hit.category),
      qty: 1,
      weight: typeof hit.weight === 'number' ? hit.weight : 1,
      weightSource: 'phb',
      rarity: mapRarity(hit.rarity),
      attunement: needsAttune ? { required: true, attuned: false } : null,
      ck: null,
      note: hit.summary,
      source: hit.source,
      loc: toStash ? { stash: 'party-stash' } : { carried: true },
      effects: [],
    };
    await client.dispatch({
      type: 'loot:grant',
      items: [item],
      ...(toStash ? { toPartyStash: true } : { targetHeroIds: [lootTargetId] }),
      note: `Granted ${hit.name} (${hit.source})`,
    });
    const targetName = toStash ? 'Party Stash' : (partyEntries.find((h) => h.id === lootTargetId)?.char.identity.name ?? 'Hero');
    actionBanner = `Granted ${hit.name} to ${targetName}.`;
  }

  async function grantXpAndCoins(): Promise<void> {
    sfx('coin');
    const toStash = lootTargetId === 'party-stash' || partyEntries.length === 0;
    await client.dispatch({
      type: 'loot:grant',
      ...(awardXp > 0 ? { xp: awardXp } : {}),
      ...(awardGp > 0 ? { coins: { gp: awardGp } } : {}),
      ...(toStash ? { toPartyStash: true } : { targetHeroIds: [lootTargetId] }),
      note: `Awarded ${awardXp} XP & ${awardGp} gp`,
    });
    actionBanner = `Awarded ${awardXp} XP and ${awardGp} gp.`;
  }

  async function importPackPayload(rawText: string, fileName?: string): Promise<void> {
    importError = null;
    importStatus = null;
    if (!rawText.trim()) {
      importError = 'Drop a 5etools or Chadwick Homebrew JSON file first.';
      return;
    }
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const isFiveETools =
        Array.isArray(parsed.monster) ||
        Array.isArray(parsed.spell) ||
        Array.isArray(parsed.item) ||
        Array.isArray(parsed.feat);
      const res = await fetch('/api/compendium/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: isFiveETools ? '5etools' : 'homebrew',
          packName: fileName?.replace(/\.json$/i, '') ?? 'DM Dropzone Pack',
          campaignId: view?.id ?? null,
          data: parsed,
        }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        packId?: string;
        importedCount?: number;
        warnings?: string[];
        error?: string;
      };
      if (!res.ok || !body.ok) {
        importError = body.error ?? 'Pack import rejected.';
        return;
      }
      sfx('scroll');
      const warnSuffix = body.warnings?.length ? ` (${body.warnings.length} notes)` : '';
      importStatus = `Imported ${body.importedCount ?? 0} entries into ${body.packId ?? 'pack'}${warnSuffix}.`;
      importJson = '';
      showJsonPaste = false;
      void runSearch();
    } catch (err) {
      importError = err instanceof Error ? err.message : 'Invalid JSON payload.';
    }
  }

  async function handleFileDrop(e: DragEvent): Promise<void> {
    e.preventDefault();
    dragOver = false;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const text = await file.text();
    await importPackPayload(text, file.name);
  }

  async function handleFilePick(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    await importPackPayload(text, file.name);
    input.value = '';
  }

  function diffTone(diff: EncounterDifficulty): string {
    if (diff === 'deadly') return 'offence';
    if (diff === 'hard') return 'tempo';
    if (diff === 'medium') return 'arcane';
    return 'heal';
  }
</script>

<div class="dmd-backdrop" role="dialog" tabindex="-1" aria-modal="true" aria-label="Compendium Quick-Spawn & Loot" data-testid="dm-compendium-drawer">
  <button type="button" class="dmd-backdrop__hit" aria-label="Close Compendium Drawer" onclick={onclose}></button>
  <aside class="dmd-panel">
    <header class="dmd-head">
      <div>
        <h2 class="dmd-title">Compendium Quick-Spawn & Loot</h2>
        <p class="dmd-sub">Context-scoped 5e index · collapsed reprints · 5etools JSON dropzone</p>
      </div>
      <button type="button" class="btn" onclick={onclose}>Close</button>
    </header>

    <!-- Primary Drawer Tabs -->
    <div class="dmd-tabs" role="tablist" aria-label="Compendium sections">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'monsters'}
        class="dmd-tab"
        data-active={activeTab === 'monsters'}
        onclick={() => {
          sfx('click');
          activeTab = 'monsters';
        }}
      >
        Monsters (Spawn)
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'spells-features'}
        class="dmd-tab"
        data-active={activeTab === 'spells-features'}
        onclick={() => {
          sfx('click');
          activeTab = 'spells-features';
        }}
      >
        Spells & Features
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'loot'}
        class="dmd-tab"
        data-active={activeTab === 'loot'}
        onclick={() => {
          sfx('click');
          activeTab = 'loot';
        }}
      >
        Loot & Rewards
      </button>
    </div>

    <!-- Search + 3-Bucket Book Toggles + Collapse Reprints -->
    <div class="dmd-controls">
      <input
        type="search"
        class="dmd-search"
        data-testid="dm-compendium-search"
        placeholder={activeTab === 'monsters'
          ? 'Search monsters (Goblin, Bandit, Wolf...)'
          : activeTab === 'spells-features'
            ? 'Search spells, invocations, infusions...'
            : 'Search magic items, potions, weapons...'}
        bind:value={query}
      />

      <div class="dmd-buckets" aria-label="Book scope toggles">
        <button
          type="button"
          class="dmd-pill"
          data-active={enabledTiers.has(1)}
          aria-pressed={enabledTiers.has(1)}
          onclick={() => toggleTier(1)}
          use:tipTrigger={{ key: 'dm-compendium-buckets', slow: true }}
        >
          Core (PHB/MM/DMG)
        </button>
        <button
          type="button"
          class="dmd-pill"
          data-active={enabledTiers.has(2)}
          aria-pressed={enabledTiers.has(2)}
          onclick={() => toggleTier(2)}
        >
          Expanded (XGE/TCE/MPMM)
        </button>
        <button
          type="button"
          class="dmd-pill"
          data-active={enabledTiers.has(3)}
          aria-pressed={enabledTiers.has(3)}
          onclick={() => toggleTier(3)}
        >
          Settings (ERLW/VRGR/SCC)
        </button>
        <button
          type="button"
          class="dmd-pill"
          data-active={enabledTiers.has(0)}
          aria-pressed={enabledTiers.has(0)}
          onclick={() => toggleTier(0)}
        >
          Homebrew
        </button>
        <button
          type="button"
          class="dmd-pill"
          data-active={collapseReprints}
          aria-pressed={collapseReprints}
          onclick={() => {
            sfx('click');
            collapseReprints = !collapseReprints;
          }}
        >
          {collapseReprints ? 'Reprints Collapsed' : 'All Editions'}
        </button>
      </div>

      <!-- Context-specific filter row -->
      {#if activeTab === 'monsters'}
        <div class="dmd-filter-row">
          <label class="dmd-mini">
            CR
            <select bind:value={crBand}>
              <option value="all">All CR</option>
              <option value="0-1">CR 0 – 1</option>
              <option value="2-4">CR 2 – 4</option>
              <option value="5-10">CR 5 – 10</option>
              <option value="11+">CR 11+</option>
            </select>
          </label>
          <label class="dmd-mini">
            Type
            <select bind:value={creatureTypeFilter}>
              <option value="all">All Types</option>
              <option value="humanoid">Humanoid</option>
              <option value="beast">Beast</option>
              <option value="undead">Undead</option>
              <option value="fiend">Fiend</option>
              <option value="dragon">Dragon</option>
              <option value="monstrosity">Monstrosity</option>
              <option value="giant">Giant</option>
            </select>
          </label>
          <label class="dmd-mini">
            Env
            <select bind:value={envFilter}>
              <option value="all">Any</option>
              <option value="urban">Urban</option>
              <option value="forest">Forest</option>
              <option value="dungeon">Dungeon</option>
              <option value="coastal">Coastal</option>
              <option value="underdark">Underdark</option>
              <option value="mountain">Mountain</option>
            </select>
          </label>
          <label class="dmd-mini">
            Zone
            <select bind:value={spawnZoneId}>
              {#each zones as z (z.id)}
                <option value={z.id}>{z.name}</option>
              {/each}
              {#if zones.length === 0}
                <option value="">Stage Center</option>
              {/if}
            </select>
          </label>
          <label class="dmd-mini dmd-mini--num">
            Qty
            <input type="number" min="1" max="6" bind:value={spawnCount} />
          </label>
        </div>

        <!-- Live Party Difficulty Banner -->
        <div class="dmd-diff-bar" data-territory={diffTone(projectedDifficulty.difficulty)}>
          <span class="dmd-diff-badge">{projectedDifficulty.difficulty.toUpperCase()}</span>
          <span class="dmd-diff-meta">
            Party ({partyLevels.join('/')}) · {projectedDifficulty.adjustedXp.toLocaleString('en-US')} adj XP
            {#if hoveredCr !== null && projectedDifficulty.difficulty !== currentDifficulty.difficulty}
              (from {currentDifficulty.difficulty})
            {/if}
          </span>
          <FootnoteTrigger k="dm-cr-difficulty" label="Encounter Difficulty thresholds" />
        </div>
      {:else if activeTab === 'spells-features'}
        <div class="dmd-filter-row">
          <label class="dmd-mini">
            Kind
            <select bind:value={sfKind}>
              <option value="all">All</option>
              <option value="spell">Spells</option>
              <option value="invocation">Invocations</option>
              <option value="metamagic">Metamagic</option>
              <option value="infusion">Infusions</option>
              <option value="fighting_style">Fighting Styles</option>
              <option value="feat">Feats</option>
            </select>
          </label>
          <label class="dmd-mini">
            Level
            <select bind:value={spellLevelFilter}>
              <option value="all">Any</option>
              <option value="0">Cantrip</option>
              <option value="1">1st</option>
              <option value="2">2nd</option>
              <option value="3">3rd</option>
              <option value="4">4th</option>
              <option value="5">5th</option>
              <option value="6">6th+</option>
            </select>
          </label>
        </div>
      {:else}
        <div class="dmd-filter-row">
          <label class="dmd-mini">
            Rarity
            <select bind:value={lootRarity}>
              <option value="all">All</option>
              <option value="common">Common</option>
              <option value="uncommon">Uncommon</option>
              <option value="rare">Rare</option>
              <option value="very-rare">Very Rare</option>
              <option value="legendary">Legendary</option>
            </select>
          </label>
          <label class="dmd-mini">
            Slot
            <select bind:value={lootCategory}>
              <option value="all">All</option>
              <option value="weapon">Weapon</option>
              <option value="armor">Armor</option>
              <option value="shield">Shield</option>
              <option value="wondrous">Wondrous</option>
              <option value="ring">Ring</option>
              <option value="potion">Potion</option>
              <option value="scroll">Scroll</option>
            </select>
          </label>
          <label class="dmd-mini">
            Attune
            <select bind:value={lootAttunement}>
              <option value="all">Any</option>
              <option value="required">Attunement</option>
              <option value="none">No Attune</option>
            </select>
          </label>
          <label class="dmd-mini">
            Recipient
            <select bind:value={lootTargetId}>
              <option value="party-stash">Party Stash</option>
              {#each partyEntries as hero (hero.id)}
                <option value={hero.id}>{hero.char.identity.name}</option>
              {/each}
            </select>
          </label>
        </div>

        <div class="dmd-xp-strip">
          <label class="dmd-mini dmd-mini--num">
            XP
            <input type="number" min="0" step="25" bind:value={awardXp} />
          </label>
          <label class="dmd-mini dmd-mini--num">
            GP
            <input type="number" min="0" step="5" bind:value={awardGp} />
          </label>
          <button type="button" class="btn" data-tone="tempo" onclick={grantXpAndCoins}>
            Award XP / Coins
          </button>
        </div>
      {/if}
    </div>

    {#if actionBanner}
      <div class="dmd-banner" role="status">{actionBanner}</div>
    {/if}

    <!-- Results List (Sculpted Cards, Zero HTML Tables) -->
    <div class="dmd-list">
      {#if loading}
        <p class="dmd-status">Searching index...</p>
      {:else if hits.length === 0}
        <p class="dmd-status">No entries match the current book buckets & filters.</p>
      {/if}

      {#each hits as rawHit (rawHit.id)}
        {@const hit = selectedEditionByHit[rawHit.id] ?? rawHit}
        {@const editions = rawHit.reprintSources && rawHit.reprintSources.length > 0 ? rawHit.reprintSources : [rawHit.source]}
        <div class="dmd-card">
          <div class="dmd-card__info">
            <div class="dmd-card__head">
              <strong>{hit.name}</strong>
              <span class="dmd-kind-tag">{hit.kind}</span>
              {#if typeof hit.cr === 'number'}
                <span class="dmd-cr-tag">CR {formatCrLabel(hit.cr)}</span>
              {/if}
              {#if hit.rarity}
                <span class="dmd-cr-tag">{hit.rarity}</span>
              {/if}
            </div>
            <p class="dmd-card__summary">{hit.summary}</p>
            <div class="dmd-editions" aria-label="Reprint editions">
              {#each editions as src (src)}
                <button
                  type="button"
                  class="dmd-edition-pill"
                  data-active={hit.source === src}
                  onclick={() => void selectEdition(rawHit, src)}
                >
                  {src}
                </button>
              {/each}
            </div>
          </div>

          <div class="dmd-card__cta">
            {#if activeTab === 'monsters'}
              <button
                type="button"
                class="btn"
                data-tone="offence"
                data-testid="dm-compendium-spawn"
                onmouseenter={() => {
                  if (typeof hit.cr === 'number') hoveredCr = hit.cr;
                }}
                onmouseleave={() => {
                  hoveredCr = null;
                }}
                onfocus={() => {
                  if (typeof hit.cr === 'number') hoveredCr = hit.cr;
                }}
                onblur={() => {
                  hoveredCr = null;
                }}
                onclick={() => void spawnMonster(hit)}
              >
                Spawn{spawnCount > 1 ? ` ×${spawnCount}` : ''}
              </button>
            {:else if activeTab === 'loot'}
              <button
                type="button"
                class="btn"
                data-tone="heal"
                onclick={() => void grantLootItem(hit)}
              >
                Grant Loot
              </button>
            {:else}
              <button
                type="button"
                class="btn"
                data-tone="arcane"
                use:tipTrigger={{ key: 'dm-cr-difficulty', slow: true }}
                onclick={() => {
                  sfx('page-turn');
                  actionBanner = `${hit.name} (${hit.source}): ${hit.summary}`;
                }}
              >
                Inspect
              </button>
            {/if}
          </div>
        </div>
      {/each}
    </div>

    <!-- 5etools / Homebrew JSON Dropzone -->
    <div
      class="dmd-dropzone"
      data-testid="dm-5etools-dropzone"
      data-dragover={dragOver}
      ondragover={(e) => {
        e.preventDefault();
        dragOver = true;
      }}
      ondragleave={() => {
        dragOver = false;
      }}
      ondrop={(e) => void handleFileDrop(e)}
      role="region"
      aria-label="5etools and Homebrew JSON Pack Dropzone"
    >
      <div class="dmd-dropzone__head">
        <div class="dmd-dropzone__title">
          <strong>5etools / Homebrew JSON Dropzone</strong>
          <FootnoteTrigger k="dm-5etools-import" label="5etools import rules" />
        </div>
        <div class="dmd-dropzone__btns">
          <input
            bind:this={fileInputEl}
            type="file"
            accept=".json,application/json"
            class="dmd-file-hidden"
            onchange={(e) => void handleFilePick(e)}
          />
          <button
            type="button"
            class="btn"
            onclick={() => fileInputEl?.click()}
          >
            Choose JSON File
          </button>
          <button
            type="button"
            class="btn"
            onclick={() => (showJsonPaste = !showJsonPaste)}
          >
            {showJsonPaste ? 'Hide Paste' : 'Paste JSON'}
          </button>
        </div>
      </div>
      <p class="dmd-dropzone__hint">
        Drag & drop any <code>.json</code> pack (<code>{`{"monster": [...]}`}</code>, spells, items, or <code>chadwick.homebrew</code>) — stored in SQLite with SHA-256 deduplication.
      </p>

      {#if showJsonPaste}
        <textarea
          rows="3"
          bind:value={importJson}
          placeholder={`{"monster": [{"name": "Dockside Bruiser", "cr": "1", "hp": {"average": 26}, "ac": [14]}]}`}
        ></textarea>
        <div class="dmd-dropzone__foot">
          <button type="button" class="btn" data-tone="arcane" onclick={() => void importPackPayload(importJson)}>
            Import Pack
          </button>
        </div>
      {/if}

      {#if importStatus}
        <p class="dmd-import-ok" role="status">{importStatus}</p>
      {/if}
      {#if importError}
        <p class="dmd-import-err" role="alert">{importError}</p>
      {/if}
    </div>
  </aside>
</div>

<style>
  .dmd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(8, 7, 10, 0.72);
    display: flex;
    justify-content: flex-end;
  }

  .dmd-backdrop__hit {
    flex: 1;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .dmd-panel {
    width: min(560px, 100vw);
    height: 100%;
    background: var(--slab);
    color: var(--cream);
    border-left: 3px solid var(--frame-metal, var(--ink-hard));
    box-shadow: -8px 0 0 var(--ink-hard);
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: hidden;
  }

  .dmd-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  .dmd-title {
    margin: 0;
    font: 900 17px/1.15 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dmd-sub {
    margin: 3px 0 0;
    font: 500 11.5px/1.3 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .dmd-tab {
    min-height: 36px;
    padding: 4px 8px;
    border: 2px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1.2 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    cursor: pointer;
  }

  .dmd-tab[data-active='true'] {
    border-color: var(--signal-hot);
    background: var(--slab-3);
    color: var(--cream);
    box-shadow: 2px 2px 0 var(--ink-hard);
  }

  .dmd-controls {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dmd-search {
    width: 100%;
    padding: 8px 10px;
    background: var(--slab-2);
    color: var(--cream);
    border: 2px solid var(--slab-3);
    font: 600 13px/1.2 var(--font-m);
  }

  .dmd-buckets {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .dmd-pill {
    padding: 4px 8px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 700 11px/1.15 var(--font-m);
    cursor: pointer;
  }

  .dmd-pill[data-active='true'] {
    border-color: var(--signal-hot);
    color: var(--cream);
    background: var(--slab-3);
  }

  .dmd-filter-row,
  .dmd-xp-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 6px;
  }

  .dmd-mini {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-mini select,
  .dmd-mini input {
    padding: 4px 6px;
    background: var(--slab-2);
    color: var(--cream);
    border: 1.5px solid var(--slab-3);
    font: 600 11.5px/1.2 var(--font-m);
  }

  .dmd-mini--num input {
    width: 68px;
  }

  .dmd-diff-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--t, var(--frame-metal));
    font: 700 11.5px/1.2 var(--font-m);
  }

  .dmd-diff-badge {
    padding: 2px 6px;
    background: var(--t, var(--signal));
    color: var(--ink-hard);
    font-weight: 900;
    letter-spacing: 0.05em;
  }

  .dmd-diff-meta {
    flex: 1;
    color: var(--cream);
  }

  .dmd-banner {
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--heal, var(--signal));
    color: var(--cream);
    font: 700 11.5px/1.25 var(--font-m);
  }

  .dmd-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-right: 2px;
  }

  .dmd-status {
    margin: 12px 0;
    text-align: center;
    font: 600 12px/1.3 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    background: var(--slab-2);
    border: 2px solid var(--slab-3);
    box-shadow: 2px 2px 0 var(--ink-hard);
  }

  .dmd-card__info {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }

  .dmd-card__head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font: 800 13px/1.15 var(--font-d);
    color: var(--cream);
  }

  .dmd-kind-tag,
  .dmd-cr-tag {
    padding: 1px 5px;
    border: 1px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 700 11px/1.1 var(--font-m);
    text-transform: uppercase;
  }

  .dmd-card__summary {
    margin: 0;
    font: 500 11.5px/1.25 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-editions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 2px;
  }

  .dmd-edition-pill {
    padding: 1px 6px;
    border: 1px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-m);
    cursor: pointer;
  }

  .dmd-edition-pill[data-active='true'] {
    border-color: var(--signal-hot);
    color: var(--signal-hot);
  }

  .dmd-card__cta {
    flex: none;
  }

  .dmd-dropzone {
    border: 2px dashed var(--frame-metal, var(--slab-3));
    background: var(--slab-2);
    padding: 9px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .dmd-dropzone[data-dragover='true'] {
    border-color: var(--signal-hot);
    background: var(--slab-3);
  }

  .dmd-dropzone__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    font: 800 12px/1.2 var(--font-m);
  }

  .dmd-dropzone__title {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dmd-dropzone__btns {
    display: flex;
    gap: 6px;
  }

  .dmd-file-hidden {
    display: none;
  }

  .dmd-dropzone__hint {
    margin: 0;
    font: 500 11px/1.3 var(--font-m);
    color: var(--cream-2);
  }

  .dmd-dropzone textarea {
    width: 100%;
    padding: 6px 8px;
    background: var(--slab);
    color: var(--cream);
    border: 1.5px solid var(--slab-3);
    font: 500 11.5px/1.3 var(--font-m);
  }

  .dmd-dropzone__foot {
    display: flex;
    justify-content: flex-end;
  }

  .dmd-import-ok {
    margin: 0;
    font: 700 11.5px/1.25 var(--font-m);
    color: var(--heal, var(--signal-hot));
  }

  .dmd-import-err {
    margin: 0;
    font: 700 11.5px/1.25 var(--font-m);
    color: var(--offence, #ff6b6b);
  }
</style>
