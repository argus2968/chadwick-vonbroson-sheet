<script lang="ts">
  import { ABILITY_KEYS, SKILLS, derivedOf, previewRest, signed } from '@chadwick/core';
  import { sfx, type ArenaMatState } from '@chadwick/graphics';
  import ArenaMat from '../../components/ArenaMat.svelte';
  import CritSplash from '../../components/CritSplash.svelte';
  import FxLayer from '../../components/FxLayer.svelte';
  import SpotlightSearch from '../../components/SpotlightSearch.svelte';
  import type { CodexDrawerId, TableClient } from '../../lib/tableClient.svelte';
  import BoonHand from './BoonHand.svelte';
  import CommandMast from './CommandMast.svelte';
  import ConditionsModal from './ConditionsModal.svelte';
  import FeaturesDrawer from './dossiers/FeaturesDrawer.svelte';
  import InventoryPaperDoll from './dossiers/InventoryPaperDoll.svelte';
  import JournalDrawer from './dossiers/JournalDrawer.svelte';
  import LevelUpModal from './dossiers/LevelUpModal.svelte';
  import PrintSheetModal from './dossiers/PrintSheetModal.svelte';
  import SpellbookFolio from './dossiers/SpellbookFolio.svelte';
  import HadesCinema from './HadesCinema.svelte';
  import RollCeremony from './RollCeremony.svelte';
  import SettingsModal from './SettingsModal.svelte';
  import StageArena from './StageArena.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const mood = $derived(client.stageMoodFlags);
  const hero = $derived(client.activeHero);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  const matState = $derived<ArenaMatState>({
    active: true,
    unseen: mood.unseen,
    concentrating: mood.conc,
    danger: mood.low,
    advantage: mood.adv,
    sceneMood: mood.sceneMood,
    lightingTemp: mood.lightingTemp,
  });

  function isEditableTarget(el: EventTarget | null): boolean {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function toggleCodex(id: CodexDrawerId): void {
    client.activeCodex = client.activeCodex === id ? null : id;
  }

  let splitEditMode = $state(false);
  let editName = $state('');
  let editHp = $state(0);
  let editNotes = $state('');

  const shortRestPreview = $derived(hero ? previewRest(hero, 'short') : null);
  const longRestPreview = $derived(hero ? previewRest(hero, 'long') : null);

  function openSplitEdit(): void {
    if (!hero) return;
    editName = hero.identity.name;
    editHp = hero.vitals.hp;
    editNotes = hero.campaign.combatNotes ?? '';
    client.splitSheetOpen = true;
    splitEditMode = true;
  }

  async function saveSplitEdit(): Promise<void> {
    if (!hero) return;
    sfx('click');
    const maxHp = heroDerived?.hp.effectiveMax ?? hero.vitals.maxHp;
    const clampedHp = Math.max(0, Math.min(maxHp, Math.round(Number(editHp) || 0)));
    await client.updateActiveHero({
      ...hero,
      identity: { ...hero.identity, name: editName.trim() || hero.identity.name },
      vitals: { ...hero.vitals, hp: clampedHp },
      campaign: { ...hero.campaign, combatNotes: editNotes },
    });
    splitEditMode = false;
  }

  function onArenaKey(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      client.spotlightOpen = !client.spotlightOpen;
      return;
    }

    if (isEditableTarget(e.target)) return;
    if (e.key === 'Escape') {
      if (client.spotlightOpen) {
        client.spotlightOpen = false;
        return;
      }
      if (client.conditionsModalOpen) {
        client.conditionsModalOpen = false;
        return;
      }
      if (client.settingsModalOpen) {
        client.settingsModalOpen = false;
        return;
      }
      if (client.levelUpOpen) {
        client.levelUpOpen = false;
        return;
      }
      if (client.restOpen) {
        client.restOpen = false;
        return;
      }
      if (client.activeCodex) {
        client.activeCodex = null;
        return;
      }
      if (client.dicePadOpen) {
        client.dicePadOpen = false;
        return;
      }
      if (client.splitSheetOpen) {
        splitEditMode = false;
        client.splitSheetOpen = false;
        return;
      }
      return;
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'BracketRight' || e.key === ']')) {
      e.preventDefault();
      client.cycleActiveHero(1);
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'BracketLeft' || e.key === '[')) {
      e.preventDefault();
      client.cycleActiveHero(-1);
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'F2') {
      e.preventDefault();
      if (splitEditMode) {
        splitEditMode = false;
      } else {
        openSplitEdit();
      }
      return;
    }
    const k = e.key.toLowerCase();
    if (k === '/') {
      e.preventDefault();
      client.spotlightOpen = true;
    } else if (k === 'p') {
      e.preventDefault();
      client.dicePadOpen = !client.dicePadOpen;
    } else if (k === 'd') {
      e.preventDefault();
      void client.simulateIncomingAttack();
    } else if (k === 'i') {
      e.preventDefault();
      toggleCodex('inventory');
    } else if (k === 's') {
      e.preventDefault();
      toggleCodex('spellbook');
    } else if (k === 'k') {
      e.preventDefault();
      client.conditionsModalOpen = !client.conditionsModalOpen;
    } else if (k === 'u' && client.rollCeremony) {
      e.preventDefault();
      void client.applyLuckyToRoll();
    } else if (k === 'n') {
      e.preventDefault();
      sfx('turn-bell');
      void client.dispatch({ type: 'encounter:advance_turn' });
    } else if (k === 'f') {
      e.preventDefault();
      toggleCodex('features');
    } else if (k === 'j') {
      e.preventDefault();
      toggleCodex('journal');
    } else if (k === 'l') {
      e.preventDefault();
      toggleCodex('levels');
    } else if (k === 'c') {
      e.preventDefault();
      toggleCodex('sheet');
    } else if (e.key === '1') {
      client.arenaTab = 'combat';
    } else if (e.key === '2') {
      client.arenaTab = 'explore';
    } else if (e.key === '3') {
      client.arenaTab = 'social';
    } else if (e.key === "'") {
      e.preventDefault();
      client.splitSheetOpen = !client.splitSheetOpen;
    }
  }

  async function takeRest(kind: 'short' | 'long'): Promise<void> {
    const heroId = client.activeHeroKey;
    const cid = client.activeHeroCombatant?.id;
    sfx('heal-chime');
    if (heroId && client.isSoloMode) {
      await client.dispatch({
        type: 'party:character_command',
        heroId,
        commandName: kind === 'short' ? 'shortRest' : 'longRest',
      });
    } else if (cid) {
      await client.dispatch({
        type: 'combatant:mutate',
        combatantId: cid,
        rest: kind,
      });
    }
    client.restOpen = false;
  }

  async function spendHitDie(): Promise<void> {
    if (!hero || !heroDerived) return;
    const pool = heroDerived.hitDice.pools.find((p) => p.cur > 0);
    if (!pool) return;
    const roll = Math.floor(Math.random() * pool.sides) + 1;
    const con = heroDerived.abilities.CON.mod;
    const healAmt = Math.max(1, roll + con);
    sfx('heal-chime');
    const nextHd = { ...hero.vitals.hitDice, [pool.die]: Math.max(0, pool.cur - 1) };
    const nextHp = Math.min(heroDerived.hp.effectiveMax, hero.vitals.hp + healAmt);
    await client.updateActiveHero({
      ...hero,
      vitals: { ...hero.vitals, hp: nextHp, hitDice: nextHd },
    });
    client.rollManualDie(pool.sides, con, `Hit Die (d${pool.sides})`);
  }
</script>

<svelte:window onkeydown={onArenaKey} />

<main
  class="sheet arena-root"
  data-testid="player-arena"
  data-unseen={mood.unseen ? 'true' : 'false'}
  data-low={mood.low ? 'true' : 'false'}
  data-adv={mood.adv ? 'true' : 'false'}
  data-cloak={mood.cloak ? 'true' : 'false'}
>
  <!-- Layer 0: Full-bleed WebGL2 ArenaMat -->
  <ArenaMat state={matState} getPrefs={() => client.graphicsPrefs} />

  <!-- Layer 3 Top: Single Sculpted Command Mast -->
  <CommandMast {client} />

  <!-- Layer 1: Living Stage & Standees -->
  <div class="stage">
    <StageArena {client} />
  </div>

  <!-- Layer 2: Transparent WebGL2 / 2D-over-3D FX + Oversized 3D Dice -->
  <FxLayer getPrefs={() => client.graphicsPrefs} />
  <RollCeremony {client} />

  <!-- Layer 3 Bottom: Physical Economy Tokens & Hearthstone Poster Hand -->
  <BoonHand {client} />

  <!-- Layer 4: Hades Cinema, Scene Banners, Whispers & Cooperative Reaction Surge -->
  <HadesCinema {client} />
  <CritSplash
    active={client.critSplash.active}
    title={client.critSplash.title}
    subtitle={client.critSplash.subtitle}
  />

  <!-- Layer 5: Split Sheet, Codex Dossiers, Rest, Level-Up & Spotlight Search -->
  {#if client.splitSheetOpen && hero && heroDerived}
    <div class="cdrawer cdrawer--split" role="dialog" tabindex="-1" aria-label="Quick Character Sheet">
      <header class="cdrawer__head">
        <h3>{hero.identity.name} · Quick Sheet</h3>
        <div class="cdrawer__head-acts">
          <button type="button" class="btn" data-size="sm" onclick={() => (splitEditMode ? (splitEditMode = false) : openSplitEdit())}>
            {splitEditMode ? 'Cancel' : 'Edit [F2]'}
          </button>
          <button type="button" class="cdrawer__close" onclick={() => { splitEditMode = false; client.splitSheetOpen = false; }}>×</button>
        </div>
      </header>
      <div class="cdrawer__body">
        {#if splitEditMode}
          <label class="qedit__field">
            <span>Hero Name</span>
            <input class="field" bind:value={editName} />
          </label>
          <label class="qedit__field">
            <span>Current HP (Max {heroDerived.hp.effectiveMax})</span>
            <input class="field" type="number" min="0" max={heroDerived.hp.effectiveMax} bind:value={editHp} />
          </label>
          <label class="qedit__field">
            <span>Combat Notes</span>
            <textarea class="field qedit__ta" rows="3" bind:value={editNotes}></textarea>
          </label>
          <button type="button" class="btn" data-tone="heal" onclick={saveSplitEdit}>Save Changes</button>
        {:else}
          <div class="stat-pills">
            {#each ABILITY_KEYS as ab (ab)}
              {@const row = heroDerived.abilities[ab]}
              {@const sv = heroDerived.saves[ab]}
              <div class="stat-pill">
                <button
                  type="button"
                  class="stat-pill__roll"
                  onclick={(e) => {
                    void client.rollAbilityOrSkill('ability', ab, `${ab} Check`, row.mod, e.currentTarget as HTMLElement);
                  }}
                >
                  <span>{ab}</span>
                  <strong>{row.score} ({signed(row.mod)})</strong>
                </button>
                <button
                  type="button"
                  class="stat-pill__save"
                  onclick={(e) => {
                    void client.rollAbilityOrSkill('save', ab, `${ab} Save`, sv.bonus.total, e.currentTarget as HTMLElement);
                  }}
                >
                  Save {signed(sv.bonus.total)}{sv.proficient ? ' ★' : ''}
                </button>
              </div>
            {/each}
          </div>

          <p class="cdrawer__note">
            AC {heroDerived.ac.total.total} · PB {signed(heroDerived.proficiencyBonus)} · Speed {heroDerived.movement.walk} ft · PP {heroDerived.passives.perception.total} · PI {heroDerived.passives.insight.total} · PInv {heroDerived.passives.investigation.total}
          </p>

          {#if heroDerived.attacks.length > 0}
            <div class="qsec">
              <strong class="qsec__title">Weapons &amp; Attacks</strong>
              <ul class="qsec__atks">
                {#each heroDerived.attacks as atk (atk.id)}
                  {@const dmgTxt = atk.damage.terms.map((t) => `${t.dice.count}d${t.dice.sides}`).join('+') + (atk.damage.flat.total ? signed(atk.damage.flat.total) : '')}
                  <li>
                    <span>{atk.name}</span>
                    <b>{atk.toHit ? `${signed(atk.toHit.total)} to hit` : 'Save'} · {dmgTxt}</b>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          <div class="qsec">
            <strong class="qsec__title">All 18 Skills (Click to Roll)</strong>
            <div class="qsec__skills">
              {#each SKILLS as sk (sk.key)}
                {@const ds = heroDerived.skills[sk.key]}
                <button
                  type="button"
                  class="qskill"
                  data-prof={ds.rank > 0 ? 'true' : 'false'}
                  onclick={(e) => {
                    void client.rollAbilityOrSkill('skill', sk.key, sk.name, ds.bonus.total, e.currentTarget as HTMLElement);
                  }}
                >
                  <span>{sk.name}{ds.rank === 2 ? ' ◆' : ds.rank === 1 ? ' •' : ''}</span>
                  <b>{signed(ds.bonus.total)}</b>
                </button>
              {/each}
            </div>
          </div>

          {#if hero.resources.length > 0}
            <div class="qsec">
              <strong class="qsec__title">Class Resources</strong>
              <div class="qsec__res">
                {#each hero.resources as r (r.id)}
                  <span>{r.name}: <b>{r.cur}/{r.max === 'pb' ? heroDerived.proficiencyBonus : r.max}</b></span>
                {/each}
              </div>
            </div>
          {/if}

          {#if hero.proficiencies?.languages?.length}
            <p class="cdrawer__note">
              Languages: {hero.proficiencies.languages.join(', ')}
            </p>
          {/if}
        {/if}
      </div>
    </div>
  {/if}

  {#if client.activeCodex}
    <div
      class="cdrawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) client.activeCodex = null;
      }}
    >
      <div
        class="cdrawer"
        class:cdrawer--wide={client.activeCodex === 'inventory' || client.activeCodex === 'spellbook' || client.activeCodex === 'sheet'}
        data-testid={`codex-drawer-${client.activeCodex}`}
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label={`${client.activeCodex} codex drawer`}
      >
        <header class="cdrawer__head">
          <h3>{client.activeCodex.toUpperCase()} CODEX</h3>
          <button type="button" class="cdrawer__close" onclick={() => (client.activeCodex = null)}>×</button>
        </header>
        <div class="cdrawer__body">
          {#if client.activeCodex === 'inventory'}
            <InventoryPaperDoll {client} />
          {:else if client.activeCodex === 'spellbook'}
            <SpellbookFolio {client} />
          {:else if client.activeCodex === 'features'}
            <FeaturesDrawer {client} />
          {:else if client.activeCodex === 'journal'}
            <JournalDrawer {client} />
          {:else if client.activeCodex === 'sheet'}
            <PrintSheetModal {client} />
          {:else if client.activeCodex === 'levels'}
            <p class="cdrawer__note">{hero?.identity.classLabel ?? 'Hero'} · Lv {heroDerived?.level ?? 1} · Milestone / XP Progression</p>
            <button
              type="button"
              class="btn"
              data-tone="tempo"
              data-testid="open-level-up-btn"
              onclick={() => {
                client.activeCodex = null;
                client.levelUpOpen = true;
              }}
            >
              Open Level-Up Wizard
            </button>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if client.restOpen}
    <div
      class="cdrawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) client.restOpen = false;
      }}
    >
      <div
        class="cdrawer"
        data-testid="rest-ceremony"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label="Short and Long Rest Ceremony"
      >
        <header class="cdrawer__head">
          <h3>Rest Ceremony</h3>
          <button type="button" class="cdrawer__close" onclick={() => (client.restOpen = false)}>×</button>
        </header>
        <div class="cdrawer__body">
          {#if hero && heroDerived}
            <div class="rest-box">
              <strong>Hit Dice: {heroDerived.hitDice.currentText}</strong>
              <button type="button" class="btn" data-size="sm" data-tone="heal" onclick={spendHitDie}>
                Spend &amp; Roll Hit Die
              </button>
            </div>
            {#if shortRestPreview}
              <p class="cdrawer__note">
                <strong>Short Rest:</strong> {shortRestPreview.pools.length} short-rest pool(s) restore{shortRestPreview.ends.length ? `; ends ${shortRestPreview.ends.join(', ')}` : ''}.
              </p>
            {/if}
            {#if longRestPreview}
              <p class="cdrawer__note">
                <strong>Long Rest:</strong> HP {longRestPreview.hp.from} → {longRestPreview.hp.to}/{longRestPreview.hp.max}; {longRestPreview.pools.length} pool(s) restore.
              </p>
            {/if}
          {:else}
            <p class="cdrawer__note">Recover Hit Points, Hit Dice, and Short/Long Rest pools.</p>
          {/if}
          <div class="cdrawer__actions">
            <button type="button" class="btn" data-tone="heal" onclick={() => takeRest('short')}>Short Rest (1 hr)</button>
            <button type="button" class="btn" data-tone="arcane" onclick={() => takeRest('long')}>Long Rest (8 hr)</button>
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if client.levelUpOpen}
    <div
      class="cdrawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) client.levelUpOpen = false;
      }}
    >
      <div
        class="cdrawer cdrawer--wide"
        data-testid="level-up-wizard"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-label="Level-Up Wizard"
      >
        <header class="cdrawer__head">
          <h3>Level-Up Wizard</h3>
          <button type="button" class="cdrawer__close" onclick={() => (client.levelUpOpen = false)}>×</button>
        </header>
        <div class="cdrawer__body">
          <LevelUpModal {client} onclose={() => (client.levelUpOpen = false)} />
        </div>
      </div>
    </div>
  {/if}

  <ConditionsModal {client} />
  <SettingsModal {client} />
  <SpotlightSearch open={client.spotlightOpen} onclose={() => (client.spotlightOpen = false)} />
</main>

<style>
  .arena-root {
    position: relative;
    width: 100%;
    height: 100dvh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  @media (max-width: 960px) {
    .arena-root {
      height: auto;
      min-height: 100dvh;
      overflow-x: clip;
      overflow-y: visible;
    }
  }

  .stage {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  @media (max-width: 640px) {
    .stage {
      overflow-y: auto;
      overflow-x: hidden;
      padding-bottom: 6px;
    }
  }

  .cdrawer-backdrop {
    position: fixed;
    top: 62px;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 54;
    background: var(--veil-1);
    display: grid;
    place-items: start center;
    padding: 12px 16px 16px;
  }

  .cdrawer {
    width: min(560px, 100%);
    max-height: calc(100dvh - 92px);
    overflow-y: auto;
    background: var(--paper);
    color: var(--ink);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .cdrawer--wide {
    width: min(820px, 100%);
  }

  .cdrawer--split {
    position: fixed;
    top: 72px;
    left: 16px;
    z-index: 53;
    width: min(360px, calc(100vw - 32px));
  }

  .cdrawer__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1.5px solid var(--paper-3);
    padding-bottom: 8px;
  }

  .cdrawer__head-acts {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .cdrawer__head h3 {
    font: 900 15px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--ink);
  }

  .cdrawer__close {
    width: 28px;
    height: 28px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 700 16px/1 var(--font-m);
  }

  .cdrawer__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .cdrawer__note {
    font: 500 13px/1.4 var(--font-b);
    color: var(--ink-2);
  }

  .cdrawer__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .stat-pills {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .stat-pill {
    padding: 4px 6px;
    background: var(--card);
    border: 1.5px solid var(--paper-3);
    display: flex;
    flex-direction: column;
    gap: 3px;
    font: 700 12px/1.2 var(--font-m);
    color: var(--on-card);
  }

  .stat-pill__roll,
  .stat-pill__save {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    cursor: pointer;
  }

  .stat-pill__roll span {
    font-size: 11px;
    color: var(--signal-ink);
  }

  .stat-pill__save {
    padding-top: 2px;
    border-top: 1px solid var(--paper-3);
    font-size: 11px;
    color: var(--ink-2);
  }

  .stat-pill__roll:hover,
  .stat-pill__save:hover {
    color: var(--signal-ink);
  }

  .qsec {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .qsec__title {
    font: 900 11px/1 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--signal-ink);
  }

  .qsec__atks {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .qsec__atks li {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 6px;
    background: var(--card);
    border: 1px solid var(--paper-3);
    font: 600 11.5px/1.2 var(--font-m);
  }

  .qsec__skills {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }

  .qskill {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 4px 6px;
    background: var(--card);
    border: 1px solid var(--paper-3);
    font: 600 11px/1.15 var(--font-m);
    color: var(--ink-2);
    text-align: left;
    cursor: pointer;
  }

  .qskill[data-prof='true'] {
    border-color: var(--signal);
    color: var(--ink);
  }

  .qskill:hover {
    border-color: var(--signal);
  }

  .qskill b {
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  .qsec__res {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    padding: 5px 7px;
    background: var(--card);
    border: 1px solid var(--paper-3);
    font: 600 11px/1.25 var(--font-m);
    color: var(--ink-2);
  }

  .qsec__res b {
    color: var(--ink);
  }

  .qedit__field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 700 11px/1.2 var(--font-m);
    color: var(--ink-2);
  }

  .qedit__ta {
    height: auto;
    padding: 6px;
  }

  .rest-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
    font: 700 12px/1.2 var(--font-m);
  }
</style>
