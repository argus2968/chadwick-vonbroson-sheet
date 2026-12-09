<script lang="ts">
  import {
    BUILDER_ABILITIES,
    derive,
    signed,
    validateBuilderDraft,
    type BuilderDraft,
    type Character,
  } from '@chadwick/core';
  import { defaultPortraitForClass, renderClassCrestSvg, sfx } from '@chadwick/graphics';
  import FootnoteTrigger from '../../components/FootnoteTrigger.svelte';
  import Term from '../../components/Term.svelte';

  interface Props {
    draft: BuilderDraft;
    forged: Character;
    forging?: boolean;
    onforge: () => void;
    onjumpstep?: (step: number) => void;
  }

  let { draft, forged, forging = false, onforge, onjumpstep }: Props = $props();

  let acExpanded = $state(true);

  const hd = $derived(derive(forged));
  const issues = $derived(validateBuilderDraft(draft));
  const missingCount = $derived(issues.filter((i) => i.severity === 'missing').length);
  const primaryClass = $derived(draft.classes[0]?.className ?? 'Fighter');
  const crestSvg = $derived(
    renderClassCrestSvg({
      classId: primaryClass.toLowerCase(),
      monogram: primaryClass.slice(0, 3),
      size: 64,
    }),
  );
  const portraitUrl = $derived(draft.portrait || defaultPortraitForClass(primaryClass));

  const profSkills = $derived(
    Object.entries(forged.proficiencies.skills)
      .filter(([, rank]) => rank > 0)
      .map(([key, rank]) => ({ key, rank })),
  );

  function abilityMod(score: number): string {
    return signed(Math.floor((score - 10) / 2));
  }
</script>

<aside class="dossier" data-testid="studio-live-dossier" aria-label="Live Hero Dossier">
  <header class="dossier__head">
    <div class="dossier__portrait-wrap">
      {#if portraitUrl}
        <img class="dossier__portrait" src={portraitUrl} alt={forged.identity.name} />
      {:else}
        <div class="dossier__crest-fallback">{@html crestSvg}</div>
      {/if}
      <div class="dossier__crest-badge" aria-hidden="true">{@html crestSvg}</div>
    </div>
    <div class="dossier__id">
      <strong class="dossier__name">{forged.identity.name || 'Unnamed Adventurer'}</strong>
      <span class="dossier__sub">{forged.identity.race} · {forged.identity.background}</span>
      <span class="dossier__class">{forged.identity.classLabel}</span>
    </div>
  </header>

  <div class="dossier__vitals" role="group" aria-label="Core combat vitals">
    <div class="vital-tile" data-tone="defence">
      <span class="vital-tile__k">AC</span>
      <strong class="vital-tile__v">{hd.ac.total.total}</strong>
    </div>
    <div class="vital-tile" data-tone="heal">
      <span class="vital-tile__k">HP</span>
      <strong class="vital-tile__v">{forged.vitals.maxHp}</strong>
    </div>
    <div class="vital-tile" data-tone="tempo">
      <span class="vital-tile__k">INIT</span>
      <strong class="vital-tile__v">{signed(hd.initiative.bonus.total)}</strong>
    </div>
    <div class="vital-tile" data-tone="arcane">
      <span class="vital-tile__k">PROF</span>
      <strong class="vital-tile__v">+{hd.proficiencyBonus}</strong>
    </div>
  </div>

  <section class="dossier__box" data-testid="studio-ac-formula">
    <div class="dossier__box-head">
      <div class="dossier__box-title">
        <Term k="ac-shield">AC Formula</Term>
        <FootnoteTrigger k="ac-shield" label="Armor Class formula rules" />
      </div>
      <button
        type="button"
        class="dossier__toggle"
        aria-expanded={acExpanded}
        onclick={() => {
          sfx('click');
          acExpanded = !acExpanded;
        }}
      >
        {acExpanded ? 'Hide' : 'Show'} ({hd.ac.total.total})
      </button>
    </div>
    {#if acExpanded}
      <ul class="formula-parts">
        {#each hd.ac.total.parts as part, idx (`${part.label}-${idx}`)}
          <li>
            <span>{part.label}</span>
            <b>{idx === 0 ? part.value : signed(part.value)}</b>
          </li>
        {/each}
        <li class="formula-parts__total">
          <span>Total Armor Class</span>
          <b>AC {hd.ac.total.total}</b>
        </li>
      </ul>
    {/if}
    <div class="dossier__meta-row">
      <span>Speed {hd.movement.walk} ft</span>
      {#if hd.spellcasting.saveDc.total > 0 && forged.identity.spellcastingLabel !== 'None'}
        <span>Spell DC {hd.spellcasting.saveDc.total} ({signed(hd.spellcasting.attackBonus.total)})</span>
      {/if}
    </div>
  </section>

  <section class="dossier__box" aria-label="Ability scores">
    <div class="dossier__box-head">
      <div class="dossier__box-title">
        <Term k="ability-scores">Ability Scores</Term>
      </div>
      <span class="dossier__hint">{draft.abilityMethod.toUpperCase()}</span>
    </div>
    <div class="ab-grid">
      {#each BUILDER_ABILITIES as ab (ab)}
        {@const score = forged.abilities[ab] ?? 10}
        <div class="ab-cell">
          <span class="ab-cell__k">{ab}</span>
          <strong class="ab-cell__mod">{abilityMod(score)}</strong>
          <small class="ab-cell__raw">{score}</small>
        </div>
      {/each}
    </div>
  </section>

  <section class="dossier__box" aria-label="Saving throws and skills">
    <div class="dossier__box-head">
      <div class="dossier__box-title">
        <Term k="skills">Saves &amp; Skills</Term>
      </div>
      <span class="dossier__hint">{profSkills.length} proficient</span>
    </div>
    <div class="pill-wrap">
      {#each forged.proficiencies.saves as sv (sv)}
        <span class="mini-pill mini-pill--save">{sv} Save</span>
      {/each}
      {#each profSkills as sk (sk.key)}
        <span class="mini-pill" data-exp={sk.rank === 2 ? 'true' : 'false'}>
          {sk.key.replace('-', ' ')}{sk.rank === 2 ? ' 2×' : ''}
        </span>
      {/each}
    </div>
  </section>

  <section class="dossier__box" data-testid="studio-build-audit" aria-label="Build rules audit">
    <div class="dossier__box-head">
      <div class="dossier__box-title">
        <Term k="multiclassing">Build Audit</Term>
      </div>
      <span class="audit-badge" data-ready={missingCount === 0 ? 'true' : 'false'}>
        {missingCount === 0 ? 'Rules Ready' : `${missingCount} Missing`}
      </span>
    </div>
    {#if issues.length === 0}
      <p class="audit-clean">
        All 2014 5e requirements satisfied across <Term k="ability-scores">Abilities</Term>, Skills, and Class choices.
      </p>
    {:else}
      <ul class="audit-list">
        {#each issues.slice(0, 6) as issue, idx (`${issue.step}-${idx}`)}
          <li>
            <button
              type="button"
              class="audit-item"
              data-severity={issue.severity}
              onclick={() => {
                sfx('click');
                onjumpstep?.(issue.step);
              }}
            >
              <span class="audit-item__tag">Step {issue.step}</span>
              <span class="audit-item__msg">{issue.label}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <div class="dossier__forge-desktop">
    <button
      type="button"
      class="forge-cta"
      data-testid="studio-forge-cta"
      disabled={forging}
      onclick={() => {
        sfx('turn-bell');
        onforge();
      }}
    >
      {forging ? 'Forging Hero…' : draft.editingHeroId ? 'Save & Enter Arena' : 'Forge & Enter Arena'}
    </button>
  </div>
</aside>

<div class="mstatbar" data-testid="studio-mobile-statbar" role="region" aria-label="Hero summary and forge action">
  <div class="mstatbar__stats">
    <strong>{forged.identity.name || 'Hero'}</strong>
    <span>AC {hd.ac.total.total} · HP {forged.vitals.maxHp} · INIT {signed(hd.initiative.bonus.total)}</span>
  </div>
  <button
    type="button"
    class="forge-cta forge-cta--mobile"
    data-testid="studio-forge-cta"
    disabled={forging}
    onclick={() => {
      sfx('turn-bell');
      onforge();
    }}
  >
    {forging ? 'Forging…' : 'Forge & Play'}
  </button>
</div>

<style>
  .dossier {
    position: sticky;
    top: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--ink-hard, #07080e);
    box-shadow: var(--shadow-hard-md);
  }

  .dossier__head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-bottom: 10px;
    border-bottom: 1.5px solid color-mix(in srgb, var(--frame-metal, var(--cream-2)) 35%, transparent);
  }

  .dossier__portrait-wrap {
    position: relative;
    width: 68px;
    height: 68px;
    flex: none;
    border: 2px solid var(--frame-metal-hi, var(--cream));
    background: var(--slab-2);
    box-shadow: 3px 3px 0 var(--ink-hard, #07080e);
  }

  .dossier__portrait {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
    display: block;
  }

  .dossier__crest-fallback {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
  }

  .dossier__crest-badge {
    position: absolute;
    right: -10px;
    bottom: -10px;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    background: var(--slab);
    border-radius: 50%;
    border: 1.5px solid var(--ink-hard, #07080e);
  }

  .dossier__crest-badge :global(svg) {
    width: 28px;
    height: 28px;
  }

  .dossier__id {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .dossier__name {
    font: 900 17px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--cream);
    overflow-wrap: anywhere;
  }

  .dossier__sub {
    font: 600 12px/1.2 var(--font-b);
    color: var(--cream-2);
  }

  .dossier__class {
    font: 800 11.5px/1.2 var(--font-m);
    color: var(--ochre-hot, var(--signal-hot));
  }

  .dossier__vitals {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }

  .vital-tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 7px 4px;
    background: var(--slab-2);
    border: 1.5px solid var(--ink-hard, #07080e);
    box-shadow: 2px 2px 0 var(--ink-hard, #07080e);
  }

  .vital-tile__k {
    font: 800 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .vital-tile__v {
    font: 900 18px/1.15 var(--font-d);
    color: var(--t-hot, var(--cream));
    font-variant-numeric: tabular-nums;
  }

  .dossier__box {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 9px 10px;
    background: var(--slab-2);
    border: 1.5px solid color-mix(in srgb, var(--ink-hard, #07080e) 85%, var(--frame-metal) 15%);
  }

  .dossier__box-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .dossier__box-title {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: 900 12px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--cream);
  }

  .dossier__toggle {
    padding: 4px 8px;
    min-height: 28px;
    border: 1.5px solid var(--ink-hard, #07080e);
    background: var(--slab-3);
    color: var(--cream);
    font: 700 11px/1 var(--font-m);
    cursor: pointer;
  }

  .dossier__hint {
    font: 700 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .formula-parts {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 600 12px/1.25 var(--font-b);
  }

  .formula-parts li {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    color: var(--cream-2);
  }

  .formula-parts li b {
    font-family: var(--font-m);
    color: var(--cream);
  }

  .formula-parts__total {
    padding-top: 4px;
    border-top: 1px dashed color-mix(in srgb, var(--cream-3) 40%, transparent);
    color: var(--cream);
    font-weight: 800;
  }

  .dossier__meta-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    font: 700 11.5px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  .ab-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .ab-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 5px 4px;
    background: var(--slab);
    border: 1.5px solid var(--ink-hard, #07080e);
  }

  .ab-cell__k {
    font: 800 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .ab-cell__mod {
    font: 900 16px/1.15 var(--font-d);
    color: var(--cream);
  }

  .ab-cell__raw {
    font: 700 11px/1 var(--font-m);
    color: var(--cream-3);
  }

  .pill-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .mini-pill {
    padding: 2px 6px;
    border: 1px solid var(--ink-hard, #07080e);
    background: var(--slab);
    color: var(--cream-2);
    font: 700 11px/1.15 var(--font-m);
    text-transform: capitalize;
  }

  .mini-pill--save {
    border-color: var(--cobalt-hot, #7396f3);
    color: var(--cream);
  }

  .mini-pill[data-exp='true'] {
    border-color: var(--ochre-hot, var(--signal-hot));
    color: var(--ochre-hot, var(--signal-hot));
  }

  .audit-badge {
    padding: 2px 7px;
    font: 800 11px/1.1 var(--font-m);
    border: 1px solid var(--ink-hard, #07080e);
    background: var(--vermilion);
    color: var(--cream);
  }

  .audit-badge[data-ready='true'] {
    background: var(--emerald);
    color: var(--cream);
  }

  .audit-clean {
    margin: 0;
    font: 600 12px/1.35 var(--font-b);
    color: var(--cream-2);
  }

  .audit-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .audit-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 7px;
    text-align: left;
    border: 1.5px solid var(--ink-hard, #07080e);
    background: var(--slab);
    color: var(--cream);
    font: 600 11.5px/1.25 var(--font-b);
    cursor: pointer;
  }

  .audit-item[data-severity='missing'] {
    border-left: 4px solid var(--verm-hot, var(--vermilion));
  }

  .audit-item[data-severity='warning'] {
    border-left: 4px solid var(--ochre-hot, var(--ochre));
  }

  .audit-item__tag {
    flex: none;
    font: 800 11px/1 var(--font-m);
    color: var(--ochre-hot, var(--signal-hot));
  }

  .forge-cta {
    width: 100%;
    min-height: 46px;
    padding: 10px 16px;
    border: 2.5px solid var(--ink-hard, #07080e);
    background: var(--vermilion);
    color: var(--cream);
    font: 900 14px/1 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    box-shadow: 4px 4px 0 var(--ink-hard, #07080e);
    cursor: pointer;
    transition: transform 80ms var(--ease);
  }

  .forge-cta:hover:not(:disabled) {
    transform: translate(-1px, -2px);
  }

  .forge-cta:disabled {
    opacity: 0.65;
    cursor: wait;
  }

  .mstatbar {
    display: none;
  }

  @media (max-width: 960px) {
    .dossier {
      position: static;
    }

    .dossier__forge-desktop {
      display: none;
    }

    .mstatbar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 35;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-height: 58px;
      padding: 7px 12px;
      background: var(--slab);
      color: var(--cream);
      border-top: 2.5px solid var(--frame-metal-hi, var(--ink-hard));
      box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.45);
    }

    .mstatbar__stats {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .mstatbar__stats strong {
      font: 900 13px/1.1 var(--font-d);
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mstatbar__stats span {
      font: 700 11px/1.1 var(--font-m);
      color: var(--cream-2);
    }

    .forge-cta--mobile {
      width: auto;
      flex: none;
      min-width: 132px;
      min-height: 44px;
      padding: 8px 14px;
      font-size: 13px;
    }
  }
</style>
