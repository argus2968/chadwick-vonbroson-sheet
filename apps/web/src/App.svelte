<script lang="ts">
  import {
    derive,
    derivedOf,
    makeCampaignTermSource,
    makeDefaultCharacter,
    resolveTerm,
    signed,
    type Character,
    type TipEntry,
  } from '@chadwick/core';
  import TooltipHost from './components/TooltipHost.svelte';
  import { tableClient } from './lib/tableClient.svelte';
  import { configureTooltipSource } from './lib/tooltip.svelte';
  import PlayerArena from './surfaces/arena/PlayerArena.svelte';
  import DmWarTable from './surfaces/dm/DmWarTable.svelte';
  import LobbyScreen from './surfaces/lobby/LobbyScreen.svelte';

  const fallbackHero = makeDefaultCharacter();
  const fallbackDerived = derive(fallbackHero);
  const campaignTerms = makeCampaignTermSource(
    () => tableClient.campaignView ?? tableClient.rawCampaign,
    { activeHeroId: () => tableClient.activeHeroKey },
  );

  function heroFlags(hero: Character | null) {
    if (!hero) {
      return {
        isChadwick: false,
        hasRing: false,
        hasPegasus: false,
        hasWarCaster: false,
        hasShieldSpell: false,
        hasCloak: false,
      };
    }
    const isChadwick = tableClient.activeHeroKey === 'chadwick' || /\bchadwick\b/i.test(hero.identity.name);
    const hasRing = hero.items.some((i) => /ring of spell storing/i.test(i.name));
    const hasPegasus =
      isChadwick ||
      hero.features.some((f) => /find (greater )?steed|pegasus/i.test(f.name)) ||
      hero.spells.some((s) => /find (greater )?steed/i.test(s.name)) ||
      Boolean(hero.mount?.summoned && /pegasus/i.test(hero.mount.name));
    const hasWarCaster = hero.features.some((f) => /war caster/i.test(f.name));
    const hasShieldSpell = hero.spells.some((s) => /\bshield\b/i.test(s.name));
    const hasCloak =
      hero.items.some((i) => /cloak of displacement|displacement/i.test(i.name)) ||
      hero.features.some((f) => /displacement/i.test(f.name));
    return { isChadwick, hasRing, hasPegasus, hasWarCaster, hasShieldSpell, hasCloak };
  }

  function universalHeroTooltip(key: string, hero: Character | null): TipEntry | undefined {
    const f = heroFlags(hero);
    if (f.isChadwick) return undefined;

    const hd = hero ? derivedOf(hero) : null;
    const combatant = tableClient.activeHeroCombatant;
    const acVal = combatant?.ac?.total ?? hd?.ac.total.total ?? 16;
    const hpCur = combatant?.hpView.mode === 'exact' ? combatant.hpView.cur : hero?.vitals.hp ?? 10;
    const hpMax = combatant?.hpView.mode === 'exact' ? combatant.hpView.max : hero?.vitals.maxHp ?? 10;
    const tempHp = combatant?.hpView.mode === 'exact' ? combatant.hpView.temp : hero?.vitals.temp ?? 0;
    const initMod = combatant?.initiativeBonus?.total ?? hd?.initiative.bonus.total ?? 0;
    const conSave = combatant?.saves?.CON?.total ?? hd?.saves.CON.bonus.total ?? 2;
    const name = hero?.identity.name ?? 'Hero';

    switch (key) {
      case 'aegis-guard':
        if (f.hasShieldSpell) return universalHeroTooltip('shield-spell', hero);
        return {
          title: `Defensive Guard (AC ${acVal})`,
          tag: `${name} · Reaction · 2014 5e`,
          body: `Brace behind your weapon or shield as a {{turn-economy|Reaction}} when struck, contesting incoming attacks against your {{ac-shield|Armor Class (${acVal})}}.`,
          note: `Cannot use reactions while {{cond-incapacitated|Incapacitated}} or {{cond-surprised|Surprised}}.`,
        };
      case 'shield-spell':
        if (f.hasRing || f.hasPegasus) return undefined;
        return {
          title: `Shield (+5 AC → ${acVal + 5})`,
          tag: '1st-Lv Abjuration · Reaction (V, S) · PHB p. 275',
          body: `When hit by an attack or targeted by <em>Magic Missile</em>, use your {{turn-economy|Reaction}} to gain <strong>+5 {{ac-shield|AC}} (→ ${acVal + 5})</strong> until the start of your next turn and take 0 damage from <em>Magic Missile</em>.`,
          note: `${f.hasWarCaster ? 'War Caster lets you supply Somatic components with hands full. ' : 'Requires a free hand (or War Caster) and audible verbal component. '}Blocked while {{cond-incapacitated|Incapacitated}}.`,
        };
      case 'absorb-elements':
        if (f.hasRing || f.hasPegasus) return undefined;
        return {
          title: 'Absorb Elements',
          tag: '1st-Lv Abjuration · Reaction (S) · XGtE p. 150',
          body: 'When you take Acid, Cold, Fire, Lightning, or Thunder damage, gain <strong>Resistance</strong> to the triggering damage type until the start of your next turn and add <strong>+1d6</strong> on your next melee hit.',
          note: 'Somatic-only (S) — works inside Silence. Blocked while {{cond-incapacitated|Incapacitated}}.',
        };
      case 'bless':
        if (f.hasRing || f.hasPegasus) return undefined;
        return {
          title: 'Bless (+1d4 Attacks & Saves)',
          tag: '1st-Lv Enchantment · 1 Action · Conc · PHB p. 219',
          body: 'Bless up to three creatures within 30 ft for 1 minute: targets add <strong>+1d4</strong> to attack rolls and saving throws.',
          note: 'Requires {{concentration|Concentration}}.',
        };
      case 'death-ward':
        if (f.hasPegasus) return undefined;
        return {
          title: 'Death Ward',
          tag: '4th-Lv Abjuration · 8 Hours · No Conc · PHB p. 230',
          body: 'The first time you would drop to 0 HP within 8 hours, drop to <strong>1 HP instead</strong> (or negate an instant-death effect).',
          note: 'Does not require {{concentration|Concentration}}; see {{death-saves|Death Saves}}.',
        };
      case 'concentration':
        if (f.hasWarCaster) return undefined;
        return {
          title: 'Concentration',
          tag: 'PHB p. 203 · 2014 RAW',
          body: `Taking damage forces a <strong>CON saving throw</strong> (<code>${signed(conSave)}</code>) with <code>DC = max(10, floor(dmg / 2))</code>.`,
          note: 'Ended immediately if you become {{cond-incapacitated|Incapacitated}}, {{cond-unconscious|Unconscious}}, or cast another concentration spell.',
        };
      case 'opportunity-attack':
        if (f.hasWarCaster) return undefined;
        return {
          title: 'Opportunity Attack',
          tag: 'Reaction · PHB p. 195 · 2014 RAW',
          body: 'When a hostile creature you can see moves out of your reach without taking <strong>Disengage</strong>, spend your {{turn-economy|Reaction}} to make one melee attack against it.',
          note: 'Blocked while {{cond-incapacitated|Incapacitated}} or unable to see the target ({{cond-blinded|Blinded}}).',
        };
      case 'second-wind':
        return {
          title: 'Second Wind (1d10 + Fighter Lv)',
          tag: 'Fighter · Bonus Action · Short Rest · PHB p. 72',
          body: 'On your turn, spend a {{turn-economy|Bonus Action}} to regain <strong>1d10 + Fighter level HP</strong> toward your {{hp-breakdown|Hit Points}}.',
          note: 'Recharges after a Short or Long Rest. Blocked while {{cond-incapacitated|Incapacitated}}.',
        };
      case 'steady-aim':
        return {
          title: 'Tactical Aim / Advantage',
          tag: 'Combat Positioning · 2014 RAW',
          body: 'Grants {{adv-modes|Advantage}} (roll 2d20, take the higher die) on your next eligible attack roll.',
          note: 'Cancelled by any source of Disadvantage per PHB p. 173.',
        };
      case 'adv-modes':
        return {
          title: 'Advantage & Disadvantage',
          tag: 'PHB p. 173 · 2014 RAW',
          body: 'Roll <strong>2d20</strong> and take the higher result (Advantage) or lower result (Disadvantage). Any number of Advantage and Disadvantage sources cancel out to a single d20.',
          note: 'Natural 20 triggers a {{critical-hit|Critical Hit}} regardless of target {{ac-shield|AC}}.',
        };
      case 'death-saves':
        return {
          title: 'Death Saving Throws',
          tag: 'PHB p. 197 · 2014 RAW',
          body: 'At 0 HP, roll <strong>1d20</strong> at the start of each turn: <strong>10+</strong> is 1 success (3 = stable), <strong>&lt;10</strong> is 1 failure (3 = dead). <strong>Nat 20</strong> regains 1 HP; <strong>Nat 1</strong> adds 2 failures.',
          note: 'Taking damage at 0 HP adds 1 failure, or 2 failures on a melee {{critical-hit|Critical Hit}} within 5 ft.',
        };
      case 'critical-hit':
        return {
          title: 'Critical Hit',
          tag: 'PHB p. 196 · 2014 RAW',
          body: 'A natural <strong>20</strong> (or expanded crit range) automatically hits regardless of AC and doubles all attack damage dice before adding flat modifiers.',
          note: 'Melee hits within 5 ft against {{cond-paralyzed|Paralyzed}} or {{cond-unconscious|Unconscious}} targets automatically crit.',
        };
      case 'hp-breakdown':
        return {
          title: `Hit Points (${hpCur}/${hpMax}${tempHp > 0 ? ` +${tempHp} temp` : ''})`,
          tag: `${name} · PHB p. 196`,
          body: `Current HP <strong>${hpCur}</strong> of <strong>${hpMax}</strong> max${tempHp > 0 ? ` (+${tempHp} temporary HP)` : ''}. Drag the ruled bar left for damage or right to heal.`,
          note: 'Dropping to 0 HP triggers {{death-saves|Death Saving Throws}} and breaks {{concentration|Concentration}}.',
        };
      case 'ac-shield':
        return {
          title: `Armor Class (${acVal})`,
          tag: `${name} · PHB p. 14, 194`,
          body: hd
            ? `${hd.ac.total.parts.map((p) => `${p.label}: ${signed(p.value)}`).join(' · ')} = <strong>AC ${acVal}</strong>.`
            : `Attack rolls must meet or exceed <strong>AC ${acVal}</strong> to hit.`,
          note: `May be boosted by {{cover-rules|Cover}} (+2 Half / +5 Three-Quarters).${f.hasShieldSpell ? ' Reaction {{shield-spell|Shield}} grants +5 AC.' : ''}`,
        };
      case 'initiative-breakdown':
        return {
          title: `Initiative (${signed(initMod)})`,
          tag: `${name} · Turn Order · PHB p. 189`,
          body: hd
            ? `${hd.initiative.bonus.parts.map((p) => `${p.label}: ${signed(p.value)}`).join(' · ')} = <strong>${signed(initMod)}</strong>.`
            : `Roll <strong>1d20 ${signed(initMod)}</strong> at the start of combat.`,
          note: 'Determines your turn order in {{turn-economy|Combat Rounds}}. Click the Sunburst crest to roll Initiative!',
        };
      default:
        return undefined;
    }
  }

  configureTooltipSource((key) => {
    const activeHero = tableClient.activeHero;
    const universal = universalHeroTooltip(key, activeHero);
    if (universal) return universal;

    const hit = campaignTerms(key);
    if (hit) return hit;

    const hero = activeHero ?? fallbackHero;
    const hd = activeHero ? derive(activeHero) : fallbackDerived;
    const fb = resolveTerm(key, hero, hd);
    if (fb) {
      return {
        title: fb.title,
        tag: fb.tag,
        body: fb.plain,
        ...(fb.raw ? { note: fb.raw } : {}),
      };
    }
    return undefined;
  });

  $effect(() => {
    void tableClient.init();
  });

  let joinName = $state('Traveler');
  let joinHero = $state('');
  let joinImport = $state('');
</script>

{#if tableClient.surface === 'arena'}
  <PlayerArena client={tableClient} />
{:else if tableClient.surface === 'dm'}
  <DmWarTable client={tableClient} />
{:else if tableClient.surface === 'studio'}
  <main class="placeholder-surface" data-testid="character-studio">
    <header class="placeholder-mast">
      <strong>Character Studio</strong>
      <button type="button" class="btn" onclick={() => tableClient.openLobby()}>Back to Lobby</button>
    </header>
    <div class="placeholder-body">
      <p>Dual-Mode 5e Character Studio ready for M6 expansion.</p>
      <button
        type="button"
        class="btn"
        data-tone="offence"
        data-testid="studio-forge-cta"
        onclick={() => tableClient.launchTavernAmbush()}
      >
        Forge &amp; Enter Arena
      </button>
    </div>
    <footer class="placeholder-statbar" data-testid="studio-mobile-statbar">
      <span>AC 18 · HP 44 · INIT +4</span>
    </footer>
  </main>
{:else if tableClient.surface === 'join'}
  <main class="placeholder-surface" data-testid="join-room-screen">
    <header class="placeholder-mast">
      <strong>Join Room {tableClient.roomCode ?? ''}</strong>
      <button type="button" class="btn" onclick={() => tableClient.openLobby()}>Back to Lobby</button>
    </header>
    <section class="join-card">
      {#if tableClient.joinRoomInfo}
        <h2>{tableClient.joinRoomInfo.campaignName ?? `Room ${tableClient.roomCode}`}</h2>
        <label class="join-field">
          <span>Your Name</span>
          <input class="field" bind:value={joinName} />
        </label>
        {#if tableClient.joinRoomInfo.party?.length}
          <label class="join-field">
            <span>Select Hero</span>
            <select class="field" bind:value={joinHero}>
              {#each tableClient.joinRoomInfo.party as p (p.id)}
                <option value={p.id}>{p.name} ({p.classLabel})</option>
              {/each}
            </select>
          </label>
        {/if}
        <label class="join-field">
          <span>Or Import Hero JSON</span>
          <textarea class="join-textarea" rows="3" bind:value={joinImport}></textarea>
        </label>
        <button
          type="button"
          class="btn"
          data-tone="offence"
          onclick={() =>
            tableClient.joinRoom({
              roomCode: tableClient.roomCode ?? '',
              playerName: joinName,
              heroId: joinHero || tableClient.joinRoomInfo?.party?.[0]?.id,
              importRawText: joinImport.trim() || undefined,
            })
          }
        >
          Join Table
        </button>
      {:else}
        <h2>Room Not Found</h2>
        <p>Room "{tableClient.roomCode}" could not be located on this host.</p>
        <button type="button" class="btn" onclick={() => tableClient.openLobby()}>Return to Title Lobby</button>
      {/if}
    </section>
  </main>
{:else}
  <LobbyScreen client={tableClient} />
{/if}

<TooltipHost />

<style>
  .placeholder-surface {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    background: var(--paper);
    color: var(--ink);
  }

  .placeholder-mast {
    height: 56px;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--slab);
    color: var(--cream);
    border-bottom: 2px solid var(--frame-metal, var(--ink-hard));
  }

  .placeholder-body {
    flex: 1 1 auto;
    display: grid;
    place-content: center;
    gap: 12px;
    padding: 24px;
    text-align: center;
  }

  .placeholder-statbar {
    padding: 10px 16px;
    background: var(--slab);
    color: var(--cream);
    border-top: 2px solid var(--frame-metal, var(--ink-hard));
    font: 800 12px/1.2 var(--font-m);
    text-align: center;
  }

  .join-card {
    margin: auto;
    width: min(460px, calc(100vw - 32px));
    padding: 20px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .join-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 700 11.5px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .join-textarea {
    width: 100%;
    padding: 6px 8px;
    background: var(--paper);
    color: var(--ink);
    border: 1.5px solid var(--ink-hard);
    font: 600 12px/1.3 var(--font-m);
  }
</style>
