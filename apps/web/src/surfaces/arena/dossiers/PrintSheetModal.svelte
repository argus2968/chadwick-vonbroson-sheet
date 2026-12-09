<script lang="ts">
  import { ABILITY_KEYS, SKILLS, derivedOf, signed } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const hd = $derived(hero ? derivedOf(hero) : null);

  let page = $state<1 | 2 | 3 | 4>(1);
  let copyNotice = $state<string | null>(null);

  function buildAiDmMarkdown(): string {
    if (!hero || !hd) return '';
    const abs = ABILITY_KEYS.map((ab) => `${ab} ${hd.abilities[ab].score} (${signed(hd.abilities[ab].mod)}, Save ${signed(hd.saves[ab].bonus.total)})`).join(' | ');
    const atks = hd.attacks.map((a) => `- **${a.name}**: ${a.hitLabel} · ${a.damageLabel}${a.note ? ` (${a.note})` : ''}`).join('\n');
    const gear = hero.items.filter((i) => i.kind !== 'coin').map((i) => `- ${i.name}${i.qty > 1 ? ` ×${i.qty}` : ''}${'slot' in i.loc ? ` [Equipped: ${i.loc.slot}]` : ''}${i.attunement?.attuned ? ' [Attuned]' : ''}`).join('\n');
    const spells = hero.spells.map((s) => `- **${s.name}** (${s.level === 0 ? 'Cantrip' : `Lv ${s.level}`}, ${s.castingTime}): ${s.brief || s.meta}`).join('\n');
    const feats = hero.features.map((f) => `- **${f.name}** (${f.source.label}): ${f.brief || f.detail}`).join('\n');
    return [
      `# ${hero.identity.name} — 2014 5e Character Sheet`,
      `**${hero.identity.classLabel}** · Level ${hero.level} ${hero.identity.race} · ${hero.identity.background} · ${hero.identity.alignment}`,
      '',
      `## Combat Vitals`,
      `- **HP:** ${hero.vitals.hp}/${hd.hp.effectiveMax}${hero.vitals.temp ? ` (+${hero.vitals.temp} temp)` : ''} · **Hit Dice:** ${hd.hitDice.currentText}`,
      `- **AC:** ${hd.ac.total.total} (${hd.ac.formula}) · **Initiative:** ${signed(hd.initiative.bonus.total)} · **Proficiency:** ${signed(hd.proficiencyBonus)}`,
      `- **Speed:** Walk ${hd.movement.walk} ft${hd.movement.fly ? ` / Fly ${hd.movement.fly} ft` : ''} · **Passives:** Perc ${hd.passives.perception.total}, Ins ${hd.passives.insight.total}, Inv ${hd.passives.investigation.total}`,
      `- **Abilities & Saves:** ${abs}`,
      '',
      `## Attacks & Actions`,
      atks || '- None',
      '',
      `## Spells (DC ${hd.spellcasting.saveDc.total} · ${signed(hd.spellcasting.attackBonus.total)})`,
      spells || '- None',
      '',
      `## Equipment (${hd.load.carried.toFixed(0)}/${hd.load.capacity} lb · Attuned ${hd.attunement.count}/3)`,
      gear || '- None',
      '',
      `## Features & Traits`,
      feats || '- None',
      hero.campaign.rulings.length ? `\n## DM Rulings\n${hero.campaign.rulings.map((r) => `- ${r}`).join('\n')}` : '',
    ].join('\n');
  }

  async function copyMarkdown(): Promise<void> {
    const md = buildAiDmMarkdown();
    if (!md) return;
    sfx('click');
    try {
      await navigator.clipboard.writeText(md);
      copyNotice = 'Copied complete AI-DM Markdown briefing!';
    } catch {
      copyNotice = 'Clipboard blocked — use Export JSON or Print/PDF.';
    }
    setTimeout(() => (copyNotice = null), 2600);
  }
</script>

<div class="psheet">
  <header class="psheet__bar">
    <div class="psheet__pages" role="tablist" aria-label="4-page official 5e sheet">
      {#each [[1, 'P1 · Combat & Skills'], [2, 'P2 · Features & Traits'], [3, 'P3 · Gear & Load'], [4, 'P4 · Spells & Lore']] as [p, lab] (p)}
        <button
          type="button"
          role="tab"
          class="psheet__tab"
          aria-selected={page === p}
          onclick={() => {
            sfx('page-turn');
            page = p as 1 | 2 | 3 | 4;
          }}
        >
          {lab}
        </button>
      {/each}
    </div>

    <div class="psheet__acts">
      <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={() => void copyMarkdown()}>
        Copy AI-DM Markdown
      </button>
      <button type="button" class="btn" data-size="sm" onclick={() => window.print()}>Print / PDF</button>
      <button type="button" class="btn" data-size="sm" data-tone="tempo" onclick={() => client.exportCampaignJson()}>
        Export JSON
      </button>
    </div>
  </header>

  {#if copyNotice}
    <p class="psheet__notice" role="status">{copyNotice}</p>
  {/if}

  {#if hero && hd}
    <!-- Classic WotC Folio Header Banner -->
    <div class="folio-head">
      <div class="folio-head__name">
        <strong>{hero.identity.name}</strong>
        <span>{hero.identity.classLabel}</span>
      </div>
      <div class="folio-head__meta">
        <span><b>RACE</b> {hero.identity.race}</span>
        <span><b>BACKGROUND</b> {hero.identity.background}</span>
        <span><b>ALIGNMENT</b> {hero.identity.alignment}</span>
        <span><b>PLAYER</b> {hero.identity.player || 'Table Hero'}</span>
      </div>
    </div>

    {#if page === 1}
      <div class="p1-grid">
        <!-- Column 1: Abilities, Saves & Skills -->
        <div class="p1-col">
          <div class="wotc-abs">
            {#each ABILITY_KEYS as ab (ab)}
              {@const a = hd.abilities[ab]}
              {@const s = hd.saves[ab]}
              <div class="wotc-ab">
                <span class="wotc-ab__key">{ab}</span>
                <strong class="wotc-ab__mod">{signed(a.mod)}</strong>
                <span class="wotc-ab__score">{a.score}</span>
                <span class="wotc-ab__save" data-prof={s.proficient ? 'true' : undefined}>
                  {s.proficient ? '●' : '○'} Sv {signed(s.bonus.total)}
                </span>
              </div>
            {/each}
          </div>

          <div class="wotc-box">
            <h4>SKILLS (PB {signed(hd.proficiencyBonus)})</h4>
            <div class="wotc-skills">
              {#each SKILLS as sk (sk.key)}
                {@const row = hd.skills[sk.key]}
                <div class="wotc-sk" data-rank={row.rank}>
                  <span class="wotc-sk__pip">{row.rank === 2 ? '◆' : row.rank === 1 ? '●' : '○'}</span>
                  <span class="wotc-sk__name">{sk.name} <em>({sk.ability})</em></span>
                  <b>{signed(row.bonus.total)}</b>
                </div>
              {/each}
            </div>
          </div>
        </div>

        <!-- Column 2: Combat Vitals, Attacks, Passives & Resources -->
        <div class="p1-col">
          <div class="wotc-vitals">
            <div class="wv-tile wv-tile--ac"><span>AC</span><strong>{hd.ac.total.total}</strong><small>{hd.ac.formula}</small></div>
            <div class="wv-tile"><span>INIT</span><strong>{signed(hd.initiative.bonus.total)}</strong><small>DEX {signed(hd.abilities.DEX.mod)}</small></div>
            <div class="wv-tile"><span>SPEED</span><strong>{hd.movement.walk} ft</strong><small>{hd.movement.fly ? `Fly ${hd.movement.fly} ft` : 'On foot'}</small></div>
            <div class="wv-tile wv-tile--hp"><span>HIT POINTS</span><strong>{hero.vitals.hp}/{hd.hp.effectiveMax}</strong><small>HD {hd.hitDice.currentText}</small></div>
          </div>

          <div class="wotc-box">
            <h4>ATTACKS &amp; SPELLCASTING</h4>
            <table class="wotc-tbl">
              <thead>
                <tr><th>Name</th><th>Hit / DC</th><th>Damage</th></tr>
              </thead>
              <tbody>
                {#each hd.attacks as atk (atk.id)}
                  <tr>
                    <td><b>{atk.name}</b></td>
                    <td>{atk.hitLabel}</td>
                    <td>{atk.damageLabel}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          <div class="wotc-box">
            <h4>PASSIVE SENSES &amp; RESOURCES</h4>
            <div class="wotc-passives">
              <span>Passive Perception <b>{hd.passives.perception.total}</b></span>
              <span>Passive Insight <b>{hd.passives.insight.total}</b></span>
              <span>Passive Investigation <b>{hd.passives.investigation.total}</b></span>
            </div>
            <div class="wotc-res">
              {#each hero.resources as r (r.id)}
                <span>{r.name}: <b>{r.cur}/{r.max === 'pb' ? hd.proficiencyBonus : r.max}</b></span>
              {/each}
            </div>
          </div>
        </div>
      </div>
    {:else if page === 2}
      <div class="p2-grid">
        <div class="wotc-box">
          <h4>FEATURES &amp; TRAITS ({hero.features.length})</h4>
          <div class="wotc-feats">
            {#each hero.features as feat (feat.id)}
              <article class="wotc-feat">
                <header><strong>{feat.name}</strong><span>{feat.source.label}</span></header>
                <p>{feat.detail || feat.brief}</p>
              </article>
            {/each}
          </div>
        </div>
        <div class="wotc-box">
          <h4>PROFICIENCIES, TOOLS &amp; LANGUAGES</h4>
          <p><b>Armor:</b> {hero.proficiencies.armor.join(', ') || 'None'}</p>
          <p><b>Weapons:</b> {hero.proficiencies.weapons.join(', ') || 'None'}</p>
          <p><b>Tools:</b> {hd.tools.map((t) => `${t.name} (${signed(t.bonus.total)})`).join(', ') || 'None'}</p>
          <p><b>Languages:</b> {hero.proficiencies.languages.join(', ') || 'Common'}</p>
          {#if hero.mount}
            <hr />
            <h4>MOUNT · {hero.mount.name.toUpperCase()}</h4>
            <p>HP {hero.mount.hp}/{hero.mount.maxHp} · AC {hero.mount.ac} · Walk {hero.mount.speed.walk} ft / Fly {hero.mount.speed.fly} ft · {hero.mount.attack.name} ({signed(hero.mount.attack.toHit)})</p>
          {/if}
        </div>
      </div>
    {:else if page === 3}
      <div class="wotc-box">
        <h4>EQUIPMENT, ATTUNEMENT ({hd.attunement.count}/3) &amp; LOAD ({hd.load.carried.toFixed(0)}/{hd.load.capacity} lb · {hd.load.totalGp.toFixed(0)} gp)</h4>
        <table class="wotc-tbl">
          <thead>
            <tr><th>Item</th><th>Qty</th><th>Status</th><th>Weight</th><th>Notes</th></tr>
          </thead>
          <tbody>
            {#each hero.items.filter((i) => i.kind !== 'coin') as item (item.id)}
              <tr>
                <td><b>{item.name}</b>{item.attunement?.attuned ? ' ★' : ''}</td>
                <td>{item.qty}</td>
                <td>{'slot' in item.loc ? `Equipped (${item.loc.slot})` : 'Pack'}</td>
                <td>{item.weight !== null ? `${(item.weight * item.qty).toFixed(1)} lb` : '—'}</td>
                <td>{item.note || item.rarity}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <div class="p2-grid">
        <div class="wotc-box">
          <h4>SPELLCASTING (DC {hd.spellcasting.saveDc.total} · ATK {signed(hd.spellcasting.attackBonus.total)} · {hd.spellcasting.ability})</h4>
          <table class="wotc-tbl">
            <thead>
              <tr><th>Spell</th><th>Lv</th><th>Time</th><th>Summary</th></tr>
            </thead>
            <tbody>
              {#each hero.spells as sp (sp.id)}
                <tr>
                  <td><b>{sp.name}</b></td>
                  <td>{sp.level === 0 ? 'Can' : `Lv ${sp.level}`}</td>
                  <td>{sp.castingTime}</td>
                  <td>{sp.brief || sp.meta}</td>
                </tr>
              {/each}
              {#if hero.spells.length === 0}
                <tr><td colspan="4">No spells prepared.</td></tr>
              {/if}
            </tbody>
          </table>
        </div>
        <div class="wotc-box">
          <h4>ROLEPLAY, APPEARANCE &amp; DM RULINGS</h4>
          <p><b>Personality:</b> {hero.identity.roleplay?.personality || '—'}</p>
          <p><b>Ideals:</b> {hero.identity.roleplay?.ideals || '—'}</p>
          <p><b>Bonds:</b> {hero.identity.roleplay?.bonds || '—'}</p>
          <p><b>Flaws:</b> {hero.identity.roleplay?.flaws || '—'}</p>
          {#if hero.campaign.rulings.length > 0}
            <hr />
            <h4>ACTIVE TABLE RULINGS</h4>
            <ul class="wotc-rulings">
              {#each hero.campaign.rulings as r (r)}
                <li>{r}</li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .psheet {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .psheet__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .psheet__pages,
  .psheet__acts {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .psheet__tab {
    padding: 5px 10px;
    border: 1.5px solid var(--paper-3);
    background: var(--paper-2);
    color: var(--ink);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .psheet__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .psheet__notice {
    margin: 0;
    padding: 6px 10px;
    background: color-mix(in srgb, var(--heal) 20%, var(--card));
    border-left: 3px solid var(--heal);
    font: 700 12px/1.2 var(--font-m);
    color: var(--ink);
  }

  /* Official WotC-Style Print Header */
  .folio-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal-hi, var(--signal));
  }

  .folio-head__name {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .folio-head__name strong {
    font: 900 18px/1.05 var(--font-s);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .folio-head__name span {
    font: 700 11.5px/1.1 var(--font-m);
    color: var(--signal-hot, var(--signal));
  }

  .folio-head__meta {
    display: grid;
    grid-template-columns: repeat(2, auto);
    gap: 4px 14px;
    font: 600 11.5px/1.2 var(--font-b);
    color: var(--cream-2);
  }

  .folio-head__meta b {
    font: 800 11px/1 var(--font-m);
    color: var(--cream);
    margin-right: 4px;
  }

  .p1-grid {
    display: grid;
    grid-template-columns: 1.05fr 1fr;
    gap: 10px;
  }

  .p1-col,
  .p2-grid {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .wotc-abs {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 5px;
  }

  .wotc-ab {
    padding: 6px 4px;
    background: var(--card);
    border: 2px solid var(--frame-metal, var(--paper-3));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    color: var(--ink);
  }

  .wotc-ab__key {
    font: 800 11px/1 var(--font-m);
    color: var(--signal-ink);
  }

  .wotc-ab__mod {
    font: 900 17px/1 var(--font-d);
  }

  .wotc-ab__score {
    padding: 1px 6px;
    background: var(--paper-2);
    border: 1px solid var(--paper-3);
    font: 800 11px/1 var(--font-m);
  }

  .wotc-ab__save {
    font: 700 11px/1.1 var(--font-m);
    color: var(--ink-2);
  }

  .wotc-ab__save[data-prof='true'] {
    color: var(--heal-ink);
  }

  .wotc-vitals {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  .wv-tile {
    padding: 7px 6px;
    background: var(--card);
    border: 2px solid var(--frame-metal, var(--paper-3));
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 2px;
  }

  .wv-tile--ac {
    border-color: var(--defence);
  }

  .wv-tile--hp {
    border-color: var(--heal);
  }

  .wv-tile span {
    font: 800 11px/1 var(--font-m);
    color: var(--ink-2);
  }

  .wv-tile strong {
    font: 900 17px/1.05 var(--font-d);
    color: var(--ink);
  }

  .wv-tile small {
    font: 600 11px/1.1 var(--font-m);
    color: var(--ink-2);
  }

  .wotc-box {
    padding: 10px 12px;
    background: var(--card);
    border: 1.5px solid var(--frame-metal, var(--paper-3));
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .wotc-box h4 {
    margin: 0;
    padding-bottom: 4px;
    border-bottom: 1.5px solid var(--paper-3);
    font: 900 12px/1 var(--font-d);
    letter-spacing: 0.06em;
    color: var(--signal-ink);
  }

  .wotc-box p {
    margin: 0;
    font: 500 12px/1.4 var(--font-b);
    color: var(--ink-2);
  }

  .wotc-skills {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 3px 10px;
  }

  .wotc-sk {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 0;
    border-bottom: 1px dotted var(--paper-3);
    font: 600 11.5px/1.2 var(--font-b);
    color: var(--ink);
  }

  .wotc-sk__pip {
    color: var(--signal-ink);
    font-size: 11px;
  }

  .wotc-sk__name {
    margin-right: auto;
  }

  .wotc-sk__name em {
    font-style: normal;
    color: var(--ink-2);
    font-size: 11px;
  }

  .wotc-tbl {
    width: 100%;
    border-collapse: collapse;
    font: 500 11.5px/1.3 var(--font-b);
  }

  .wotc-tbl th {
    text-align: left;
    padding: 4px 6px;
    background: var(--paper-2);
    border-bottom: 1.5px solid var(--paper-3);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .wotc-tbl td {
    padding: 5px 6px;
    border-bottom: 1px solid var(--paper-3);
    color: var(--ink);
  }

  .wotc-passives,
  .wotc-res {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    font: 700 11.5px/1.25 var(--font-m);
    color: var(--ink-2);
  }

  .wotc-passives b,
  .wotc-res b {
    color: var(--ink);
  }

  .wotc-feats {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 8px;
  }

  .wotc-feat {
    padding: 8px;
    background: var(--paper-2);
    border-left: 3px solid var(--signal);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .wotc-feat header {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    font: 800 11.5px/1.15 var(--font-d);
    color: var(--ink);
  }

  .wotc-feat header span {
    font: 700 11px/1 var(--font-m);
    color: var(--signal-ink);
  }

  .wotc-rulings {
    margin: 0;
    padding-left: 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 500 12px/1.35 var(--font-b);
    color: var(--ink-2);
  }

  @media (max-width: 820px) {
    .p1-grid {
      grid-template-columns: 1fr;
    }
    .wotc-abs {
      grid-template-columns: repeat(3, 1fr);
    }
    .wotc-vitals {
      grid-template-columns: repeat(2, 1fr);
    }
    .wotc-skills {
      grid-template-columns: 1fr;
    }
  }
</style>
