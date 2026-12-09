<script lang="ts">
  import type {
    DamageType,
    Effect,
    Item,
    ItemKind,
    MonsterStatblock,
    Rarity,
  } from '@chadwick/core';
  import {
    estimateMonsterCr,
    formatCrLabel,
    HOMEBREW_PACK_FORMAT,
    HOMEBREW_PACK_SCHEMA_VERSION,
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

  type ForgeTab = 'monster' | 'item' | 'spell' | 'feature';
  type MonsterSize = MonsterStatblock['size'];

  let { client, onclose }: Props = $props();

  const view = $derived(client.campaignView);
  const heroEntries = $derived(
    Object.entries(view?.party ?? {}).map(([id, char]) => ({ id, char })),
  );
  const packId = $derived(view?.homebrewPackId ?? `hb-${view?.id ?? 'table'}`);

  let activeTab = $state<ForgeTab>('monster');
  let statusMsg = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);

  // --- Monster Forge State ---
  let monsterName = $state('Harbor Ash-Wraith');
  let monsterSize = $state<MonsterSize>('medium');
  let monsterType = $state('undead');
  let ac = $state(14);
  let hp = $state(45);
  let walkSpeed = $state(30);
  let flySpeed = $state(0);
  let attackName = $state('Ash-Claw');
  let attackBonus = $state(5);
  let damageFormula = $state('2d8+4');
  let damageType = $state<DamageType>('necrotic');
  let multiattackCount = $state(1);
  let saveDc = $state(0);
  let legendaryRes = $state(false);
  let selectedResistances = $state<DamageType[]>(['necrotic']);

  // --- Magic Item Forge State ---
  let itemName = $state('Lantern-Bearer Cloak');
  let itemKind = $state<ItemKind>('wondrous');
  let itemRarity = $state<Rarity>('uncommon');
  let itemAttune = $state(true);
  let itemDesc = $state('Woven from harbor tar-silk; wards against foul tides and ambush.');
  let itemTargetId = $state('party-stash');

  // --- Structured Effect[] Builder State (shared by Item & Feature) ---
  let effects = $state<Effect[]>([{ type: 'ac.bonus', value: 1 }]);
  let newEffType = $state<'ac.bonus' | 'save.bonus' | 'check.bonus' | 'resistance' | 'sense' | 'speed'>('save.bonus');
  let newEffNum = $state(1);
  let newEffDmg = $state<DamageType>('fire');
  let newEffSense = $state<'darkvision' | 'blindsight' | 'truesight' | 'tremorsense'>('darkvision');
  let newEffSpeedMode = $state<'walk' | 'fly' | 'swim' | 'climb'>('fly');

  // --- Spell Forge State ---
  let spellName = $state('Tidewall Surge');
  let spellLevel = $state(2);
  let spellSchool = $state('Evocation');
  let spellCastTime = $state('1 action');
  let spellRange = $state('60 feet');
  let spellDuration = $state('Instantaneous');
  let spellConc = $state(false);
  let spellRitual = $state(false);
  let spellClasses = $state('Sorcerer, Wizard, Druid');
  let spellDesc = $state('A cresting wall of harbor brine slams foes in a 20-foot line (3d8 bludgeoning, STR save or pushed 10 ft).');

  // --- Feature / Rule Forge State ---
  let featureName = $state('Dockside Footwork');
  let featureCategory = $state('Feat');
  let featureDesc = $state('Gain +10 ft walking speed while lightly armored and ignore difficult terrain on wet planks.');

  const builtStatblock = $derived.by<MonsterStatblock>(() => {
    const slug = monsterName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'homebrew-foe';
    const strikeAction = {
      id: 'hb-strike',
      name: attackName.trim() || 'Forged Strike',
      kind: 'melee' as const,
      toHit: attackBonus,
      reachFt: 5,
      damage: [{ formula: damageFormula.trim() || '1d8+3', damageType }],
      description: `${attackName.trim() || 'Strike'}: +${attackBonus} to hit, ${damageFormula} ${damageType}.`,
    };
    const actions: NonNullable<MonsterStatblock['actions']> = [strikeAction];
    if (multiattackCount > 1) {
      actions.unshift({
        id: 'hb-multiattack',
        name: 'Multiattack',
        kind: 'multiattack',
        multiattack: {
          text: `Makes ${multiattackCount} ${strikeAction.name} attacks.`,
          sequence: [{ actionId: 'hb-strike', count: multiattackCount }],
        },
        description: `Makes ${multiattackCount} ${strikeAction.name} attacks.`,
      });
    }
    if (saveDc > 0) {
      actions.push({
        id: 'hb-burst',
        name: 'Harbor Surge',
        kind: 'save',
        recharge: { min: 5, max: 6, ready: true },
        save: { ability: 'DEX', dc: saveDc, halfOnSuccess: true },
        damage: [{ formula: '3d6', damageType }],
        description: `Each creature within 15 feet makes a DC ${saveDc} DEX save.`,
      });
    }
    const traits: NonNullable<MonsterStatblock['traits']> = legendaryRes
      ? [{ id: 'hb-legendary-resistance', name: 'Legendary Resistance (3/Day)', text: 'If this creature fails a saving throw, it can choose to succeed instead.' }]
      : [];

    const draft: MonsterStatblock = {
      id: `hb-${slug}`,
      name: monsterName.trim() || 'Unnamed Foe',
      size: monsterSize,
      creatureType: monsterType,
      source: 'Homebrew Forge',
      cr: 1,
      xp: 200,
      ac: Math.max(1, ac),
      hp: Math.max(1, hp),
      speed: {
        walk: Math.max(0, walkSpeed),
        ...(flySpeed > 0 ? { fly: flySpeed } : {}),
      },
      abilities: { STR: 14, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 10 },
      ...(selectedResistances.length > 0
        ? { damageResistances: selectedResistances.map((type) => ({ type })) }
        : {}),
      ...(traits.length > 0 ? { traits } : {}),
      actions,
    };
    return draft;
  });

  const crEstimate = $derived(estimateMonsterCr(builtStatblock));
  const finalizedStatblock = $derived<MonsterStatblock>({
    ...builtStatblock,
    cr: crEstimate.cr,
    xp: crEstimate.xp,
  });

  function toggleResistance(dmg: DamageType): void {
    sfx('click');
    if (selectedResistances.includes(dmg)) {
      selectedResistances = selectedResistances.filter((d) => d !== dmg);
    } else {
      selectedResistances = [...selectedResistances, dmg];
    }
  }

  function addStructuredEffect(): void {
    sfx('click');
    if (newEffType === 'ac.bonus') {
      effects = [...effects, { type: 'ac.bonus', value: newEffNum || 1 }];
    } else if (newEffType === 'save.bonus') {
      effects = [...effects, { type: 'save.bonus', value: newEffNum || 1, deathSaves: true }];
    } else if (newEffType === 'check.bonus') {
      effects = [...effects, { type: 'check.bonus', value: newEffNum || 1 }];
    } else if (newEffType === 'resistance') {
      effects = [...effects, { type: 'resistance', damage: newEffDmg }];
    } else if (newEffType === 'sense') {
      effects = [...effects, { type: 'sense', sense: newEffSense, range: Math.max(10, newEffNum || 60) }];
    } else {
      effects = [...effects, { type: 'speed', mode: newEffSpeedMode, value: Math.max(5, newEffNum || 30) }];
    }
  }

  function removeEffect(idx: number): void {
    sfx('click');
    effects = effects.filter((_, i) => i !== idx);
  }

  function formatEffectChip(ef: Effect): string {
    if (ef.type === 'ac.bonus') return `AC +${ef.value}`;
    if (ef.type === 'save.bonus') return `Saves +${ef.value}`;
    if (ef.type === 'check.bonus') return `Checks +${ef.value}`;
    if (ef.type === 'resistance') return `Resist ${ef.damage}`;
    if (ef.type === 'sense') return `${ef.sense} ${ef.range} ft`;
    if (ef.type === 'speed') return `${ef.mode} ${ef.value} ft`;
    return ef.type;
  }

  async function persistHomebrewToCompendium(
    entryKind: 'monster' | 'item' | 'spell' | 'rule',
    entryId: string,
    entryName: string,
    entries: Record<string, unknown>,
  ): Promise<boolean> {
    const payload = {
      format: HOMEBREW_PACK_FORMAT,
      schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
      packId,
      name: `${view?.name ?? 'Table'} Homebrew`,
      exportedAt: Date.now(),
      entries,
    };

    await client.dispatch({
      type: 'homebrew:record_upsert',
      packId,
      entryKind,
      entryId,
      entryName,
    });

    try {
      const res = await fetch('/api/compendium/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: 'homebrew',
          packId,
          campaignId: view?.id ?? null,
          data: payload,
        }),
      });
      if (res.ok) return true;
    } catch {
      /* offline solo fallback succeeded via campaign dispatch */
    }
    return false;
  }

  async function forgeAndSpawnMonster(spawnToBoard: boolean): Promise<void> {
    errorMsg = null;
    statusMsg = null;
    if (!monsterName.trim() || ac < 1 || hp < 1) {
      errorMsg = 'Monster requires a valid name, AC >= 1, and HP >= 1.';
      return;
    }
    sfx('card-play');
    const savedServer = await persistHomebrewToCompendium('monster', finalizedStatblock.id, finalizedStatblock.name, {
      monsters: [finalizedStatblock],
    });
    if (spawnToBoard) {
      const defaultZone =
        client.activeScene?.spatial.mode === 'zones'
          ? Object.values(client.activeScene.spatial.zones)[0]?.id
          : undefined;
      await client.dispatch({
        type: 'encounter:spawn',
        statblock: finalizedStatblock,
        count: 1,
        ...(defaultZone ? { zoneId: defaultZone } : {}),
        rollInitiative: true,
      });
      statusMsg = `Forged & spawned ${finalizedStatblock.name} (CR ${crEstimate.crLabel}, ${xpForCr(crEstimate.cr)} XP).`;
      onclose();
    } else {
      statusMsg = `Saved ${finalizedStatblock.name} (CR ${crEstimate.crLabel}) to ${savedServer ? 'Compendium SQLite & Campaign' : 'Campaign Homebrew'}.`;
    }
  }

  async function forgeItem(grantNow: boolean): Promise<void> {
    errorMsg = null;
    statusMsg = null;
    if (!itemName.trim()) {
      errorMsg = 'Item requires a name.';
      return;
    }
    sfx('coin');
    const slug = itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'homebrew-item';
    const id = `hb-item-${slug}-${Date.now().toString(36).slice(-4)}`;
    const toStash = itemTargetId === 'party-stash' || heroEntries.length === 0;

    const item: Item = {
      id,
      name: itemName.trim(),
      kind: itemKind,
      qty: 1,
      weight: 1,
      weightSource: 'user',
      rarity: itemRarity,
      attunement: itemAttune ? { required: true, attuned: false } : null,
      ck: null,
      note: itemDesc.trim(),
      source: 'Homebrew Forge',
      loc: toStash ? { stash: 'party-stash' } : { carried: true },
      effects: [...effects],
      origin: 'homebrew',
    };

    const savedServer = await persistHomebrewToCompendium('item', id, item.name, {
      items: [
        {
          id,
          name: item.name,
          category: itemKind,
          rarity: itemRarity,
          attunement: itemAttune,
          description: itemDesc.trim() || item.name,
          source: 'Homebrew Forge',
          effects: [...effects],
        },
      ],
    });

    if (grantNow) {
      await client.dispatch({
        type: 'loot:grant',
        items: [item],
        ...(toStash ? { toPartyStash: true } : { targetHeroIds: [itemTargetId] }),
        note: `Forged Homebrew Item: ${item.name}`,
      });
      statusMsg = `Forged & granted ${item.name} (${effects.length} mechanical effects).`;
    } else {
      statusMsg = `Saved ${item.name} to ${savedServer ? 'Compendium SQLite' : 'Campaign Homebrew'}.`;
    }
  }

  async function forgeSpell(): Promise<void> {
    errorMsg = null;
    statusMsg = null;
    if (!spellName.trim() || !spellDesc.trim()) {
      errorMsg = 'Spell requires a name and rules description.';
      return;
    }
    sfx('scroll');
    const slug = spellName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'homebrew-spell';
    const id = `hb-spell-${slug}`;
    const savedServer = await persistHomebrewToCompendium('spell', id, spellName.trim(), {
      spells: [
        {
          id,
          name: spellName.trim(),
          level: Math.max(0, Math.min(9, spellLevel)),
          school: spellSchool,
          castingTime: spellCastTime.trim() || '1 action',
          range: spellRange.trim() || '60 feet',
          components: ['V', 'S'],
          duration: spellDuration.trim() || 'Instantaneous',
          concentration: spellConc,
          ritual: spellRitual,
          classes: spellClasses.split(',').map((s) => s.trim()).filter(Boolean),
          description: spellDesc.trim(),
          source: 'Homebrew Forge',
        },
      ],
    });
    statusMsg = `Forged spell "${spellName.trim()}" (${savedServer ? 'indexed in SQLite Compendium' : 'recorded in campaign'}).`;
  }

  async function forgeFeature(): Promise<void> {
    errorMsg = null;
    statusMsg = null;
    if (!featureName.trim() || !featureDesc.trim()) {
      errorMsg = 'Feature requires a name and description.';
      return;
    }
    sfx('scroll');
    const slug = featureName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'homebrew-feature';
    const id = `hb-rule-${slug}`;
    const effSummary = effects.length > 0 ? ` [Effects: ${effects.map(formatEffectChip).join(', ')}]` : '';
    const savedServer = await persistHomebrewToCompendium('rule', id, featureName.trim(), {
      rules: [
        {
          id,
          name: featureName.trim(),
          category: featureCategory,
          description: `${featureDesc.trim()}${effSummary}`,
          source: 'Homebrew Forge',
          effects: [...effects],
        },
      ],
    });
    statusMsg = `Forged ${featureCategory} "${featureName.trim()}" (${savedServer ? 'indexed in SQLite Compendium' : 'recorded in campaign'}).`;
  }
</script>

<div class="dmd-backdrop" role="dialog" tabindex="-1" aria-modal="true" aria-label="Homebrew Forge" data-testid="dm-homebrew-forge-drawer">
  <button type="button" class="dmd-backdrop__hit" aria-label="Close Homebrew Forge Drawer" onclick={onclose}></button>
  <aside class="dmd-panel">
    <header class="dmd-head">
      <div>
        <h2 class="dmd-title">Homebrew Forge</h2>
        <p class="dmd-sub">Author Monsters, Items, Spells & Features · DMG CR Meter & Effect[] Builder</p>
      </div>
      <button type="button" class="btn" onclick={onclose}>Close</button>
    </header>

    <!-- Forge Tabs -->
    <div class="hb-tabs" role="tablist" aria-label="Homebrew asset type">
      {#each [
        { id: 'monster', label: 'Monster' },
        { id: 'item', label: 'Magic Item' },
        { id: 'spell', label: 'Spell' },
        { id: 'feature', label: 'Feature / Rule' },
      ] as tab (tab.id)}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          class="hb-tab"
          data-active={activeTab === tab.id}
          onclick={() => {
            sfx('click');
            activeTab = tab.id as ForgeTab;
            statusMsg = null;
            errorMsg = null;
          }}
        >
          {tab.label}
        </button>
      {/each}
    </div>

    <div class="hb-scroll">
      {#if activeTab === 'monster'}
        <!-- Live 2014 DMG Defensive & Offensive CR Meter -->
        <div class="hb-cr" data-testid="dm-homebrew-cr-meter" use:tipTrigger={{ key: 'dm-cr-difficulty', slow: true }}>
          <div class="hb-cr__top">
            <span class="hb-cr__label">2014 DMG CR METER</span>
            <strong class="hb-cr__val">CR {crEstimate.crLabel} ({crEstimate.xp.toLocaleString('en-US')} XP)</strong>
            <FootnoteTrigger k="dm-cr-difficulty" label="DMG CR estimation breakdown" />
          </div>
          <div class="hb-cr__sub">
            <span>Def CR: <strong>{formatCrLabel(crEstimate.defensiveCr)}</strong> (Eff HP {crEstimate.effectiveHp}, Eff AC {crEstimate.effectiveAc})</span>
            <span>Off CR: <strong>{formatCrLabel(crEstimate.offensiveCr)}</strong> (DPR {crEstimate.averageDpr.toFixed(1)}, +{crEstimate.attackBonus ?? 0})</span>
          </div>
          <div class="hb-cr__track" aria-hidden="true">
            <div class="hb-cr__fill" style:width={`${Math.min(100, Math.round((crEstimate.cr / 15) * 100))}%`}></div>
          </div>
        </div>

        <div class="hb-form">
          <div class="hb-row">
            <label class="hb-field hb-field--grow">
              Monster Name
              <input type="text" bind:value={monsterName} />
            </label>
            <label class="hb-field">
              Size
              <select bind:value={monsterSize}>
                <option value="tiny">Tiny</option>
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
                <option value="huge">Huge</option>
                <option value="gargantuan">Gargantuan</option>
              </select>
            </label>
            <label class="hb-field">
              Type
              <select bind:value={monsterType}>
                <option value="undead">Undead</option>
                <option value="humanoid">Humanoid</option>
                <option value="monstrosity">Monstrosity</option>
                <option value="fiend">Fiend</option>
                <option value="dragon">Dragon</option>
                <option value="construct">Construct</option>
                <option value="beast">Beast</option>
              </select>
            </label>
          </div>

          <div class="hb-grid4">
            <label class="hb-field">
              AC
              <input type="number" min="5" max="30" bind:value={ac} />
            </label>
            <label class="hb-field">
              HP
              <input type="number" min="1" max="999" bind:value={hp} />
            </label>
            <label class="hb-field">
              Walk (ft)
              <input type="number" min="0" max="120" step="5" bind:value={walkSpeed} />
            </label>
            <label class="hb-field">
              Fly (ft)
              <input type="number" min="0" max="120" step="5" bind:value={flySpeed} />
            </label>
          </div>

          <div class="hb-grid4">
            <label class="hb-field">
              Strike Name
              <input type="text" bind:value={attackName} />
            </label>
            <label class="hb-field">
              To Hit (+)
              <input type="number" min="0" max="20" bind:value={attackBonus} />
            </label>
            <label class="hb-field">
              Damage Dice
              <input type="text" bind:value={damageFormula} placeholder="2d8+4" />
            </label>
            <label class="hb-field">
              Multiattack
              <input type="number" min="1" max="5" bind:value={multiattackCount} />
            </label>
          </div>

          <div class="hb-row">
            <label class="hb-field">
              Damage Type
              <select bind:value={damageType}>
                <option value="slashing">Slashing</option>
                <option value="piercing">Piercing</option>
                <option value="bludgeoning">Bludgeoning</option>
                <option value="necrotic">Necrotic</option>
                <option value="fire">Fire</option>
                <option value="cold">Cold</option>
                <option value="lightning">Lightning</option>
                <option value="poison">Poison</option>
                <option value="psychic">Psychic</option>
              </select>
            </label>
            <label class="hb-field">
              Recharge AoE DC (0 = none)
              <input type="number" min="0" max="25" bind:value={saveDc} />
            </label>
            <div class="hb-field">
              <span>Traits</span>
              <button
                type="button"
                class="hb-toggle"
                data-active={legendaryRes}
                aria-pressed={legendaryRes}
                onclick={() => (legendaryRes = !legendaryRes)}
              >
                Legendary Res (3/d)
              </button>
            </div>
          </div>

          <div class="hb-res-row">
            <span class="hb-res-label">Resistances:</span>
            {#each ['fire', 'cold', 'necrotic', 'poison', 'lightning'] as dmg (dmg)}
              <button
                type="button"
                class="hb-chip"
                data-active={selectedResistances.includes(dmg as DamageType)}
                onclick={() => toggleResistance(dmg as DamageType)}
              >
                {dmg}
              </button>
            {/each}
          </div>

          <div class="hb-actions">
            <button type="button" class="btn" data-tone="arcane" onclick={() => void forgeAndSpawnMonster(false)}>
              Save to Compendium
            </button>
            <button type="button" class="btn" data-tone="heal" onclick={() => void forgeAndSpawnMonster(true)}>
              Forge & Spawn to Encounter
            </button>
          </div>
        </div>
      {:else if activeTab === 'item'}
        <div class="hb-form">
          <div class="hb-row">
            <label class="hb-field hb-field--grow">
              Item Name
              <input type="text" bind:value={itemName} />
            </label>
            <label class="hb-field">
              Kind
              <select bind:value={itemKind}>
                <option value="wondrous">Wondrous</option>
                <option value="weapon">Weapon</option>
                <option value="armor">Armor</option>
                <option value="shield">Shield</option>
                <option value="ring">Ring</option>
                <option value="potion">Potion</option>
                <option value="scroll">Scroll</option>
              </select>
            </label>
            <label class="hb-field">
              Rarity
              <select bind:value={itemRarity}>
                <option value="common">Common</option>
                <option value="uncommon">Uncommon</option>
                <option value="rare">Rare</option>
                <option value="very-rare">Very Rare</option>
                <option value="legendary">Legendary</option>
              </select>
            </label>
          </div>

          <div class="hb-row">
            <label class="hb-field hb-field--grow">
              Grant To
              <select bind:value={itemTargetId}>
                <option value="party-stash">Party Stash</option>
                {#each heroEntries as hero (hero.id)}
                  <option value={hero.id}>{hero.char.identity.name}</option>
                {/each}
              </select>
            </label>
            <div class="hb-field">
              <span>Attunement</span>
              <button
                type="button"
                class="hb-toggle"
                data-active={itemAttune}
                aria-pressed={itemAttune}
                onclick={() => (itemAttune = !itemAttune)}
              >
                {itemAttune ? 'Required' : 'No Attune'}
              </button>
            </div>
          </div>

          <label class="hb-field">
            Lore & Rules Text
            <textarea rows="2" bind:value={itemDesc}></textarea>
          </label>

          <!-- Structured @chadwick/core Effect[] Builder -->
          <div class="hb-eff-box">
            <strong>@chadwick/core Effect[] Builder</strong>
            <div class="hb-eff-controls">
              <select bind:value={newEffType} aria-label="Effect type">
                <option value="ac.bonus">AC Bonus (+N)</option>
                <option value="save.bonus">Save Bonus (+N)</option>
                <option value="check.bonus">Check Bonus (+N)</option>
                <option value="resistance">Damage Resistance</option>
                <option value="sense">Sense (ft)</option>
                <option value="speed">Speed (ft)</option>
              </select>

              {#if newEffType === 'resistance'}
                <select bind:value={newEffDmg} aria-label="Resistance damage type">
                  <option value="fire">Fire</option>
                  <option value="cold">Cold</option>
                  <option value="necrotic">Necrotic</option>
                  <option value="poison">Poison</option>
                  <option value="lightning">Lightning</option>
                  <option value="radiant">Radiant</option>
                </select>
              {:else}
                {#if newEffType === 'sense'}
                  <select bind:value={newEffSense} aria-label="Sense type">
                    <option value="darkvision">Darkvision</option>
                    <option value="blindsight">Blindsight</option>
                    <option value="truesight">Truesight</option>
                    <option value="tremorsense">Tremorsense</option>
                  </select>
                {:else if newEffType === 'speed'}
                  <select bind:value={newEffSpeedMode} aria-label="Speed mode">
                    <option value="walk">Walk</option>
                    <option value="fly">Fly</option>
                    <option value="swim">Swim</option>
                    <option value="climb">Climb</option>
                  </select>
                {/if}
                <input type="number" class="hb-eff-num" bind:value={newEffNum} aria-label="Effect value" />
              {/if}

              <button type="button" class="btn" onclick={addStructuredEffect}>+ Effect</button>
            </div>

            <div class="hb-eff-chips">
              {#each effects as ef, idx (idx)}
                <button type="button" class="hb-chip" data-active="true" onclick={() => removeEffect(idx)}>
                  {formatEffectChip(ef)} ×
                </button>
              {/each}
              {#if effects.length === 0}
                <span class="hb-muted">No mechanical modifiers attached yet.</span>
              {/if}
            </div>
          </div>

          <div class="hb-actions">
            <button type="button" class="btn" data-tone="arcane" onclick={() => void forgeItem(false)}>
              Save to Compendium
            </button>
            <button type="button" class="btn" data-tone="heal" onclick={() => void forgeItem(true)}>
              Forge & Grant Loot
            </button>
          </div>
        </div>
      {:else if activeTab === 'spell'}
        <div class="hb-form">
          <div class="hb-row">
            <label class="hb-field hb-field--grow">
              Spell Name
              <input type="text" bind:value={spellName} />
            </label>
            <label class="hb-field">
              Level (0–9)
              <input type="number" min="0" max="9" bind:value={spellLevel} />
            </label>
            <label class="hb-field">
              School
              <select bind:value={spellSchool}>
                <option value="Evocation">Evocation</option>
                <option value="Abjuration">Abjuration</option>
                <option value="Conjuration">Conjuration</option>
                <option value="Divination">Divination</option>
                <option value="Enchantment">Enchantment</option>
                <option value="Illusion">Illusion</option>
                <option value="Necromancy">Necromancy</option>
                <option value="Transmutation">Transmutation</option>
              </select>
            </label>
          </div>

          <div class="hb-grid3">
            <label class="hb-field">
              Casting Time
              <input type="text" bind:value={spellCastTime} />
            </label>
            <label class="hb-field">
              Range
              <input type="text" bind:value={spellRange} />
            </label>
            <label class="hb-field">
              Duration
              <input type="text" bind:value={spellDuration} />
            </label>
          </div>

          <div class="hb-row">
            <label class="hb-field hb-field--grow">
              Class Lists
              <input type="text" bind:value={spellClasses} />
            </label>
            <div class="hb-field">
              <span>Tags</span>
              <div class="hb-tags">
                <button type="button" class="hb-toggle" data-active={spellConc} onclick={() => (spellConc = !spellConc)}>Conc</button>
                <button type="button" class="hb-toggle" data-active={spellRitual} onclick={() => (spellRitual = !spellRitual)}>Ritual</button>
              </div>
            </div>
          </div>

          <label class="hb-field">
            Spell Description
            <textarea rows="3" bind:value={spellDesc}></textarea>
          </label>

          <div class="hb-actions">
            <button type="button" class="btn" data-tone="arcane" onclick={() => void forgeSpell()}>
              Forge Spell into Compendium
            </button>
          </div>
        </div>
      {:else}
        <div class="hb-form">
          <div class="hb-row">
            <label class="hb-field hb-field--grow">
              Feature / Rule Name
              <input type="text" bind:value={featureName} />
            </label>
            <label class="hb-field">
              Category
              <select bind:value={featureCategory}>
                <option value="Feat">Feat</option>
                <option value="Class Feature">Class Feature</option>
                <option value="Invocation">Invocation</option>
                <option value="House Rule">House Rule</option>
              </select>
            </label>
          </div>

          <label class="hb-field">
            Rules Summary
            <textarea rows="3" bind:value={featureDesc}></textarea>
          </label>

          <div class="hb-eff-box">
            <strong>Attached @chadwick/core Effects ({effects.length})</strong>
            <div class="hb-eff-controls">
              <select bind:value={newEffType} aria-label="Feature effect type">
                <option value="ac.bonus">AC Bonus (+N)</option>
                <option value="save.bonus">Save Bonus (+N)</option>
                <option value="check.bonus">Check Bonus (+N)</option>
                <option value="resistance">Damage Resistance</option>
                <option value="sense">Sense (ft)</option>
                <option value="speed">Speed (ft)</option>
              </select>
              <input type="number" class="hb-eff-num" bind:value={newEffNum} aria-label="Feature effect value" />
              <button type="button" class="btn" onclick={addStructuredEffect}>+ Effect</button>
            </div>
            <div class="hb-eff-chips">
              {#each effects as ef, idx (idx)}
                <button type="button" class="hb-chip" data-active="true" onclick={() => removeEffect(idx)}>
                  {formatEffectChip(ef)} ×
                </button>
              {/each}
            </div>
          </div>

          <div class="hb-actions">
            <button type="button" class="btn" data-tone="tempo" onclick={() => void forgeFeature()}>
              Forge Feature into Compendium
            </button>
          </div>
        </div>
      {/if}

      {#if statusMsg}
        <p class="hb-ok" role="status">{statusMsg}</p>
      {/if}
      {#if errorMsg}
        <p class="hb-err" role="alert">{errorMsg}</p>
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
    width: min(540px, 100vw);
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

  .hb-tabs {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }

  .hb-tab {
    min-height: 34px;
    padding: 4px 6px;
    border: 2px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1.15 var(--font-m);
    text-transform: uppercase;
    cursor: pointer;
  }

  .hb-tab[data-active='true'] {
    border-color: var(--signal-hot);
    background: var(--slab-3);
    color: var(--cream);
    box-shadow: 2px 2px 0 var(--ink-hard);
  }

  .hb-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-right: 2px;
  }

  .hb-cr {
    padding: 10px;
    background: var(--slab-2);
    border: 2px solid var(--frame-metal, var(--signal));
    display: flex;
    flex-direction: column;
    gap: 6px;
    cursor: help;
  }

  .hb-cr__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .hb-cr__label {
    font: 800 11px/1 var(--font-m);
    color: var(--cream-2);
    letter-spacing: 0.06em;
  }

  .hb-cr__val {
    font: 900 15px/1 var(--font-d);
    color: var(--signal-hot);
    margin-right: auto;
  }

  .hb-cr__sub {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
    font: 600 11px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  .hb-cr__track {
    height: 7px;
    background: var(--slab-3);
    border: 1px solid var(--ink-hard);
  }

  .hb-cr__fill {
    height: 100%;
    background: var(--signal-hot, var(--signal));
  }

  .hb-form {
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .hb-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .hb-grid3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  .hb-grid4 {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }

  .hb-field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .hb-field--grow {
    flex: 1;
    min-width: 150px;
  }

  .hb-field input,
  .hb-field select,
  .hb-field textarea {
    padding: 6px 8px;
    background: var(--slab-2);
    color: var(--cream);
    border: 1.5px solid var(--slab-3);
    font: 600 12.5px/1.25 var(--font-m);
  }

  .hb-toggle {
    padding: 6px 8px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-m);
    cursor: pointer;
  }

  .hb-toggle[data-active='true'] {
    border-color: var(--signal-hot);
    color: var(--signal-hot);
    background: var(--slab-3);
  }

  .hb-tags {
    display: flex;
    gap: 5px;
  }

  .hb-res-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }

  .hb-res-label {
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .hb-chip {
    padding: 3px 7px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 700 11px/1.15 var(--font-m);
    text-transform: uppercase;
    cursor: pointer;
  }

  .hb-chip[data-active='true'] {
    border-color: var(--signal-hot);
    color: var(--cream);
    background: var(--slab-3);
  }

  .hb-eff-box {
    padding: 9px;
    background: var(--slab-2);
    border: 2px solid var(--slab-3);
    display: flex;
    flex-direction: column;
    gap: 7px;
    font: 800 11.5px/1.2 var(--font-m);
  }

  .hb-eff-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .hb-eff-controls select,
  .hb-eff-num {
    padding: 5px 7px;
    background: var(--slab);
    color: var(--cream);
    border: 1.5px solid var(--slab-3);
    font: 600 12px/1.2 var(--font-m);
  }

  .hb-eff-num {
    width: 68px;
  }

  .hb-eff-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
  }

  .hb-muted {
    font: 500 11px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  .hb-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 2px;
  }

  .hb-ok {
    margin: 0;
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--heal, var(--signal));
    color: var(--heal, var(--signal-hot));
    font: 700 11.5px/1.25 var(--font-m);
  }

  .hb-err {
    margin: 0;
    padding: 6px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--offence, #ff6b6b);
    color: var(--offence, #ff6b6b);
    font: 700 11.5px/1.25 var(--font-m);
  }
</style>
