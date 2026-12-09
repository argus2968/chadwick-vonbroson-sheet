<script lang="ts">
  import {
    ALIGNMENTS,
    ALL_BOOKS,
    ARTIFICER_INFUSIONS,
    BACKGROUND_CATALOG,
    BUILDER_ABILITIES,
    CLASS_CATALOG,
    ELDRITCH_INVOCATIONS,
    EXPANDED_SPELLS,
    EXTRA_LANGUAGES,
    FEAT_CATALOG,
    FIGHTING_STYLES,
    METAMAGIC_OPTIONS,
    PACT_BOONS,
    RACE_CATALOG,
    SHOP_CATALOG,
    SRD_SKILLS,
    STANDARD_ARRAY,
    STARTING_EQUIP_GROUPS,
    SUBCLASS_CATALOG,
    classRuleFor,
    computeFinalAbilities,
    computeGoldSpent,
    computeSkillState,
    countAsiMilestones,
    countLevel1BonusFeats,
    defaultPackChoicesFor,
    getClassChoiceQuotas,
    getSpellcastingSummary,
    pointBuySpent,
    pruneDraftForClasses,
    roll4d6Pool,
    signed,
    type AbilityKey,
    type AbilityMethod,
    type AsiSlotPick,
    type BookCode,
    type BuilderDraft,
    type SkillKey,
  } from '@chadwick/core';
  import { CURATED_PORTRAITS, renderClassCrestSvg, sfx } from '@chadwick/graphics';
  import chadwickPortrait from '../../assets/chadwick-portrait.webp';
  import Term from '../../components/Term.svelte';

  interface Props {
    draft: BuilderDraft;
    mode: 'guided' | 'expert';
    activeStep: number;
    onchange: (next: BuilderDraft) => void;
    onstepchange?: (step: number) => void;
  }

  let { draft, mode, activeStep, onchange, onstepchange }: Props = $props();

  let spellFilter = $state('');
  let shopFilter = $state<'all' | 'weapon' | 'armor' | 'gear' | 'potion' | 'magic'>('all');
  let customSpellName = $state('');
  let customSpellLevel = $state(1);

  const bookSet = $derived(new Set<BookCode>(draft.enabledBooks));
  const primaryClass = $derived(draft.classes[0]?.className ?? 'Fighter');
  const primaryRule = $derived(classRuleFor(primaryClass));
  const selectedRace = $derived(RACE_CATALOG.find((r) => r.id === draft.raceId));
  const selectedBg = $derived(BACKGROUND_CATALOG.find((b) => b.id === draft.backgroundId));
  const finalAbilities = $derived(computeFinalAbilities(draft));
  const skillState = $derived(computeSkillState(draft));
  const quotas = $derived(getClassChoiceQuotas(draft.classes));
  const castSummary = $derived(getSpellcastingSummary(draft.classes, finalAbilities));
  const asiSlotCount = $derived(countAsiMilestones(draft.classes));
  const lv1FeatCount = $derived(countLevel1BonusFeats(draft));
  const ptSpent = $derived(pointBuySpent(draft.baseAbilities));
  const goldSpent = $derived(computeGoldSpent(draft.shopItemIds));

  const visibleRaces = $derived(
    RACE_CATALOG.filter((r) => bookSet.has(r.book) || r.id === draft.raceId),
  );
  const visibleBackgrounds = $derived(
    BACKGROUND_CATALOG.filter((b) => bookSet.has(b.book) || b.id === draft.backgroundId),
  );
  const visibleFeats = $derived(
    FEAT_CATALOG.filter((f) => bookSet.has(f.book)),
  );
  const eligibleSpells = $derived.by(() => {
    const q = spellFilter.trim().toLowerCase();
    return EXPANDED_SPELLS.filter((sp) => {
      if (!bookSet.has(sp.book) && !draft.spellIds.includes(sp.id)) return false;
      const onList = sp.classes.some((cn) => {
        const cap = castSummary.maxByList[cn];
        return cap !== undefined && sp.level <= cap;
      });
      if (!onList && !draft.spellIds.includes(sp.id)) return false;
      if (q && !sp.name.toLowerCase().includes(q) && !sp.school.toLowerCase().includes(q)) return false;
      return true;
    }).slice(0, 60);
  });
  const shopItems = $derived(
    SHOP_CATALOG.filter((item) => shopFilter === 'all' || item.category === shopFilter).slice(0, 48),
  );

  function showStep(step: number): boolean {
    return mode === 'expert' || activeStep === step;
  }

  function update(patch: Partial<BuilderDraft>): void {
    onchange(pruneDraftForClasses({ ...draft, ...patch }));
  }

  function setPrimaryClass(className: string): void {
    const subs = SUBCLASS_CATALOG[className] ?? [];
    const curLvl = draft.classes[0]?.level ?? 1;
    const rule = classRuleFor(className);
    const sub = rule && curLvl >= rule.subclassLevel && subs[0] ? subs[0].name : '';
    const rest = draft.classes.slice(1);
    update({
      classes: [{ className, subclass: sub, level: curLvl }, ...rest],
      packChoices: defaultPackChoicesFor(className),
    });
  }

  function setClassSlice(idx: number, patch: Partial<{ className: string; subclass: string; level: number }>): void {
    const next = draft.classes.map((sl, i) => {
      if (i !== idx) return sl;
      const merged = { ...sl, ...patch };
      if (patch.className && patch.className !== sl.className) {
        const subs = SUBCLASS_CATALOG[patch.className] ?? [];
        const rule = classRuleFor(patch.className);
        merged.subclass = rule && merged.level >= rule.subclassLevel && subs[0] ? subs[0].name : '';
      }
      return merged;
    });
    update({ classes: next });
  }

  function addMulticlass(): void {
    const used = new Set(draft.classes.map((c) => c.className));
    const candidate = CLASS_CATALOG.find((c) => !used.has(c.name))?.name ?? 'Rogue';
    update({ classes: [...draft.classes, { className: candidate, subclass: '', level: 1 }] });
  }

  function removeClassSlice(idx: number): void {
    if (draft.classes.length <= 1) return;
    update({ classes: draft.classes.filter((_, i) => i !== idx) });
  }

  function toggleStringIn(list: readonly string[], item: string, maxCap?: number): string[] {
    if (list.includes(item)) return list.filter((x) => x !== item);
    if (maxCap !== undefined && list.length >= maxCap) {
      return [...list.slice(1), item];
    }
    return [...list, item];
  }

  function toggleSkill(sk: SkillKey): void {
    if (skillState.lockedAll.has(sk)) return;
    const inClass = draft.classSkills.includes(sk);
    const inBonus = draft.bonusSkills.includes(sk);
    if (inClass) {
      update({ classSkills: draft.classSkills.filter((x) => x !== sk) });
    } else if (inBonus) {
      update({ bonusSkills: draft.bonusSkills.filter((x) => x !== sk) });
    } else if (skillState.classPool.includes(sk) && draft.classSkills.length < skillState.classQuota) {
      update({ classSkills: [...draft.classSkills, sk] });
    } else if (draft.bonusSkills.length < skillState.bonusQuota) {
      update({ bonusSkills: [...draft.bonusSkills, sk] });
    } else if (skillState.classPool.includes(sk) && skillState.classQuota > 0) {
      update({ classSkills: [...draft.classSkills.slice(1), sk] });
    }
  }

  function toggleExpertise(sk: SkillKey): void {
    if ((skillState.finalRanks[sk] ?? 0) < 1) return;
    if (draft.expertiseSkills.includes(sk)) {
      update({ expertiseSkills: draft.expertiseSkills.filter((x) => x !== sk) });
    } else if (skillState.expertiseQuota > 0) {
      const next =
        draft.expertiseSkills.length >= skillState.expertiseQuota
          ? [...draft.expertiseSkills.slice(1), sk]
          : [...draft.expertiseSkills, sk];
      update({ expertiseSkills: next });
    }
  }

  function setAbilityMethod(method: AbilityMethod): void {
    if (method === 'standard') {
      const stats = primaryRule?.primaryStats ?? ['STR', 'CON', 'DEX', 'WIS', 'INT', 'CHA'];
      const order: AbilityKey[] = [...new Set([...stats, ...BUILDER_ABILITIES])];
      const base = { ...draft.baseAbilities };
      order.forEach((ab, i) => {
        base[ab] = STANDARD_ARRAY[i] ?? 10;
      });
      update({ abilityMethod: method, baseAbilities: base });
    } else if (method === 'pointbuy') {
      const clamped = { ...draft.baseAbilities };
      for (const ab of BUILDER_ABILITIES) {
        clamped[ab] = Math.max(8, Math.min(15, clamped[ab] ?? 10));
      }
      update({ abilityMethod: method, baseAbilities: clamped });
    } else if (method === 'rolled') {
      const pools = draft.rolledPools.length === 6 ? draft.rolledPools : Array.from({ length: 6 }, (_, i) => roll4d6Pool(`p-${i}`));
      const sorted = [...pools].sort((a, b) => b.total - a.total);
      const order: AbilityKey[] = [...new Set([...(primaryRule?.primaryStats ?? []), ...BUILDER_ABILITIES])];
      const assign: Partial<Record<AbilityKey, string>> = {};
      const base = { ...draft.baseAbilities };
      order.forEach((ab, i) => {
        const p = sorted[i];
        if (p) {
          assign[ab] = p.id;
          base[ab] = p.total;
        }
      });
      update({ abilityMethod: method, rolledPools: pools, rolledAssign: assign, baseAbilities: base });
    } else {
      update({ abilityMethod: method });
    }
  }

  function reroll4d6(): void {
    const pools = Array.from({ length: 6 }, (_, i) => roll4d6Pool(`p-${Date.now()}-${i}`));
    const sorted = [...pools].sort((a, b) => b.total - a.total);
    const order: AbilityKey[] = [...new Set([...(primaryRule?.primaryStats ?? []), ...BUILDER_ABILITIES])];
    const assign: Partial<Record<AbilityKey, string>> = {};
    const base = { ...draft.baseAbilities };
    order.forEach((ab, i) => {
      const p = sorted[i];
      if (p) {
        assign[ab] = p.id;
        base[ab] = p.total;
      }
    });
    update({ abilityMethod: 'rolled', rolledPools: pools, rolledAssign: assign, baseAbilities: base });
  }

  function adjustAbility(ab: AbilityKey, delta: number): void {
    const cur = draft.baseAbilities[ab] ?? 10;
    const min = draft.abilityMethod === 'pointbuy' ? 8 : 3;
    const max = draft.abilityMethod === 'pointbuy' ? 15 : 20;
    const nextVal = Math.max(min, Math.min(max, cur + delta));
    if (nextVal === cur) return;
    const nextBase = { ...draft.baseAbilities, [ab]: nextVal };
    if (draft.abilityMethod === 'pointbuy' && delta > 0 && pointBuySpent(nextBase) > 27) {
      return;
    }
    update({ baseAbilities: nextBase });
  }

  function updateAsiPick(idx: number, pick: AsiSlotPick, isBonus = false): void {
    if (isBonus) {
      const next = [...draft.bonusFeatPicks];
      next[idx] = pick;
      update({ bonusFeatPicks: next });
    } else {
      const next = [...draft.asiPicks];
      next[idx] = pick;
      update({ asiPicks: next });
    }
  }

  async function onPortraitFile(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        update({ portrait: reader.result });
      }
    };
    reader.readAsDataURL(file);
  }

  function addCustomSpell(): void {
    const clean = customSpellName.trim();
    if (!clean) return;
    update({
      customSpells: [...draft.customSpells, { name: clean, level: customSpellLevel, brief: 'Custom studio spell.' }],
    });
    customSpellName = '';
  }
</script>

<div class="sections">
  {#if showStep(1)}
    <section class="scard" aria-label="Step 1: Lineage and Origin">
      <header class="scard__head">
        <span class="scard__step">Step 1</span>
        <h3>Lineage / Species &amp; Origin</h3>
        <Term k="ability-scores">Origin ASI</Term>
      </header>

      <div class="field-row">
        <label class="fcontrol">
          <span>Lineage / Race</span>
          <select
            value={draft.raceId}
            onchange={(e) => update({ raceId: (e.currentTarget as HTMLSelectElement).value })}
          >
            {#each visibleRaces as r (r.id)}
              <option value={r.id}>{r.name} ({r.book})</option>
            {/each}
            <option value="custom">Custom Lineage / Homebrew</option>
          </select>
        </label>

        {#if draft.raceId === 'custom'}
          <label class="fcontrol">
            <span>Custom Species Name</span>
            <input
              type="text"
              value={draft.customRace}
              oninput={(e) => update({ customRace: (e.currentTarget as HTMLInputElement).value })}
              placeholder="e.g. Astral Kitsune"
            />
          </label>
        {/if}

        <label class="fcontrol">
          <span>ASI Rule</span>
          <button
            type="button"
            class="pill-btn"
            aria-pressed={draft.useTashaOrigin}
            onclick={() => {
              sfx('click');
              update({ useTashaOrigin: !draft.useTashaOrigin });
            }}
          >
            {draft.useTashaOrigin ? "Tasha's Flexible (+2/+1 or +1×3)" : 'Classic PHB Racial ASI'}
          </button>
        </label>
      </div>

      {#if draft.useTashaOrigin || selectedRace?.flexibleByDefault}
        <div class="field-row">
          <label class="fcontrol">
            <span>Spread</span>
            <select
              value={draft.originSpread}
              onchange={(e) =>
                update({ originSpread: (e.currentTarget as HTMLSelectElement).value as '2-1' | '1-1-1' })
              }
            >
              <option value="2-1">+2 / +1</option>
              <option value="1-1-1">+1 / +1 / +1</option>
            </select>
          </label>
          {#if draft.originSpread === '2-1'}
            <label class="fcontrol">
              <span>+2 Ability</span>
              <select
                value={draft.originPlus2}
                onchange={(e) => update({ originPlus2: (e.currentTarget as HTMLSelectElement).value as AbilityKey })}
              >
                {#each BUILDER_ABILITIES as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
            </label>
            <label class="fcontrol">
              <span>+1 Ability</span>
              <select
                value={draft.originPlus1A}
                onchange={(e) => update({ originPlus1A: (e.currentTarget as HTMLSelectElement).value as AbilityKey })}
              >
                {#each BUILDER_ABILITIES as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
            </label>
          {:else}
            <label class="fcontrol">
              <span>+1 First</span>
              <select
                value={draft.originPlus1A}
                onchange={(e) => update({ originPlus1A: (e.currentTarget as HTMLSelectElement).value as AbilityKey })}
              >
                {#each BUILDER_ABILITIES as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
            </label>
            <label class="fcontrol">
              <span>+1 Second</span>
              <select
                value={draft.originPlus1B}
                onchange={(e) => update({ originPlus1B: (e.currentTarget as HTMLSelectElement).value as AbilityKey })}
              >
                {#each BUILDER_ABILITIES as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
            </label>
            <label class="fcontrol">
              <span>+1 Third</span>
              <select
                value={draft.originPlus1C}
                onchange={(e) => update({ originPlus1C: (e.currentTarget as HTMLSelectElement).value as AbilityKey })}
              >
                {#each BUILDER_ABILITIES as ab (ab)}
                  <option value={ab}>{ab}</option>
                {/each}
              </select>
            </label>
          {/if}
        </div>
      {/if}

      {#if selectedRace}
        <p class="trait-note">
          <strong>{selectedRace.walkSpeed} ft</strong>{selectedRace.darkvision ? ` · Darkvision ${selectedRace.darkvision} ft` : ''} ·
          {selectedRace.traits.join(' ')}
        </p>
      {/if}

      <div class="chip-group">
        <span class="chip-group__label">Extra Languages:</span>
        {#each EXTRA_LANGUAGES.slice(0, 10) as lang (lang)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={draft.extraLanguages.includes(lang)}
            onclick={() => {
              sfx('click');
              update({ extraLanguages: toggleStringIn(draft.extraLanguages, lang) });
            }}
          >
            {lang}
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if showStep(2)}
    <section class="scard" aria-label="Step 2: Class and Subclass">
      <header class="scard__head">
        <span class="scard__step">Step 2</span>
        <h3>Class, Subclass &amp; Multiclass</h3>
        <Term k="multiclassing">2014 Multiclassing</Term>
      </header>

      <div class="class-cards">
        {#each CLASS_CATALOG as cls (cls.name)}
          {@const active = primaryClass === cls.name}
          <button
            type="button"
            class="class-pill"
            data-active={active ? 'true' : 'false'}
            onclick={() => {
              sfx('click');
              setPrimaryClass(cls.name);
            }}
          >
            <span class="class-pill__crest" aria-hidden="true">
              {@html renderClassCrestSvg({ classId: cls.name.toLowerCase(), size: 28 })}
            </span>
            <span>{cls.name}</span>
          </button>
        {/each}
      </div>

      <div class="slice-list">
        {#each draft.classes as slice, idx (`slice-${idx}`)}
          {@const subs = SUBCLASS_CATALOG[slice.className] ?? []}
          {@const rule = classRuleFor(slice.className)}
          <div class="slice-row">
            <label class="fcontrol">
              <span>{idx === 0 ? 'Primary Class' : `Multiclass #${idx + 1}`}</span>
              <select
                value={slice.className}
                onchange={(e) => setClassSlice(idx, { className: (e.currentTarget as HTMLSelectElement).value })}
              >
                {#each CLASS_CATALOG as c (c.name)}
                  <option value={c.name}>{c.name}</option>
                {/each}
              </select>
            </label>

            <label class="fcontrol">
              <span>Level (1–20)</span>
              <input
                type="number"
                min="1"
                max="20"
                value={slice.level}
                onchange={(e) =>
                  setClassSlice(idx, {
                    level: Math.max(1, Math.min(20, Number((e.currentTarget as HTMLInputElement).value) || 1)),
                  })
                }
              />
            </label>

            <label class="fcontrol">
              <span>Subclass (Lv {rule?.subclassLevel ?? 3}+)</span>
              <select
                value={slice.subclass}
                disabled={slice.level < (rule?.subclassLevel ?? 3)}
                onchange={(e) => setClassSlice(idx, { subclass: (e.currentTarget as HTMLSelectElement).value })}
              >
                <option value="">None / Unchosen</option>
                {#each subs as sub (sub.name)}
                  <option value={sub.name}>{sub.name} ({sub.book})</option>
                {/each}
              </select>
            </label>

            {#if idx > 0}
              <button type="button" class="pill-btn" onclick={() => removeClassSlice(idx)}>Remove</button>
            {/if}
          </div>
        {/each}
      </div>

      <div class="field-row">
        <button type="button" class="pill-btn" onclick={addMulticlass}>+ Add Multiclass</button>
      </div>

      {#if quotas.fightingStyleCap > 0}
        <div class="chip-group">
          <span class="chip-group__label">Fighting Style ({draft.fightingStyleIds.length}/{quotas.fightingStyleCap}):</span>
          {#each FIGHTING_STYLES.filter((fs) => quotas.fightingStylePool.includes(fs.id)) as fs (fs.id)}
            <button
              type="button"
              class="chip-btn"
              aria-pressed={draft.fightingStyleIds.includes(fs.id)}
              onclick={() => {
                sfx('click');
                update({ fightingStyleIds: toggleStringIn(draft.fightingStyleIds, fs.id, quotas.fightingStyleCap) });
              }}
            >
              {fs.name}
            </button>
          {/each}
        </div>
      {/if}

      {#if quotas.hasPactBoon}
        <div class="chip-group">
          <span class="chip-group__label">Pact Boon:</span>
          {#each PACT_BOONS as pb (pb.id)}
            <button
              type="button"
              class="chip-btn"
              aria-pressed={draft.pactBoonId === pb.id}
              onclick={() => update({ pactBoonId: pb.id })}
            >
              {pb.name}
            </button>
          {/each}
        </div>
      {/if}

      {#if quotas.invocationCap > 0}
        <div class="chip-group">
          <span class="chip-group__label">Invocations ({draft.invocationIds.length}/{quotas.invocationCap}):</span>
          {#each ELDRITCH_INVOCATIONS.slice(0, 12) as inv (inv.id)}
            <button
              type="button"
              class="chip-btn"
              aria-pressed={draft.invocationIds.includes(inv.id)}
              onclick={() => update({ invocationIds: toggleStringIn(draft.invocationIds, inv.id, quotas.invocationCap) })}
            >
              {inv.name}
            </button>
          {/each}
        </div>
      {/if}

      {#if quotas.metamagicCap > 0}
        <div class="chip-group">
          <span class="chip-group__label">Metamagic ({draft.metamagicIds.length}/{quotas.metamagicCap}):</span>
          {#each METAMAGIC_OPTIONS as mm (mm.id)}
            <button
              type="button"
              class="chip-btn"
              aria-pressed={draft.metamagicIds.includes(mm.id)}
              onclick={() => update({ metamagicIds: toggleStringIn(draft.metamagicIds, mm.id, quotas.metamagicCap) })}
            >
              {mm.name}
            </button>
          {/each}
        </div>
      {/if}

      {#if quotas.infusionCap > 0}
        <div class="chip-group">
          <span class="chip-group__label">Infusions ({draft.infusionIds.length}/{quotas.infusionCap}):</span>
          {#each ARTIFICER_INFUSIONS as inf (inf.id)}
            <button
              type="button"
              class="chip-btn"
              aria-pressed={draft.infusionIds.includes(inf.id)}
              onclick={() => update({ infusionIds: toggleStringIn(draft.infusionIds, inf.id, quotas.infusionCap) })}
            >
              {inf.name}
            </button>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if showStep(3)}
    <section class="scard" aria-label="Step 3: Background and Skills">
      <header class="scard__head">
        <span class="scard__step">Step 3</span>
        <h3>Background &amp; Skill Provenance</h3>
        <Term k="skills">Proficiency &amp; Expertise</Term>
      </header>

      <div class="field-row">
        <label class="fcontrol">
          <span>Background</span>
          <select
            value={draft.backgroundId}
            onchange={(e) => update({ backgroundId: (e.currentTarget as HTMLSelectElement).value })}
          >
            {#each visibleBackgrounds as bg (bg.id)}
              <option value={bg.id}>{bg.name} ({bg.book})</option>
            {/each}
            <option value="custom">Custom Background</option>
          </select>
        </label>
        {#if draft.backgroundId === 'custom'}
          <label class="fcontrol">
            <span>Custom Background Name</span>
            <input
              type="text"
              value={draft.customBackground}
              oninput={(e) => update({ customBackground: (e.currentTarget as HTMLInputElement).value })}
            />
          </label>
        {/if}
      </div>

      {#if selectedBg}
        <p class="trait-note"><strong>{selectedBg.name}:</strong> {selectedBg.brief}</p>
      {/if}

      <div class="skill-quotas">
        <span>Class Picks: {skillState.classPicked.length}/{skillState.classQuota}</span>
        {#if skillState.bonusQuota > 0}
          <span>Bonus Picks: {skillState.bonusPicked.length}/{skillState.bonusQuota}</span>
        {/if}
        {#if skillState.expertiseQuota > 0}
          <span>Expertise (2×): {skillState.expertisePicked.length}/{skillState.expertiseQuota}</span>
        {/if}
      </div>

      <div class="skill-grid">
        {#each SRD_SKILLS as sk (sk.key)}
          {@const rank = skillState.finalRanks[sk.key] ?? 0}
          {@const src = skillState.sourceOf[sk.key]}
          {@const locked = skillState.lockedAll.has(sk.key)}
          <div class="skill-row" data-prof={rank > 0 ? 'true' : 'false'}>
            <button
              type="button"
              class="skill-row__pick"
              disabled={locked}
              aria-pressed={rank > 0}
              onclick={() => {
                sfx('click');
                toggleSkill(sk.key);
              }}
            >
              <span>{sk.name} <small>({sk.ability})</small></span>
              {#if src !== 'none'}
                <em class="skill-tag">{src}</em>
              {/if}
            </button>
            {#if skillState.expertiseQuota > 0 && rank > 0}
              <button
                type="button"
                class="skill-row__exp"
                aria-pressed={rank === 2}
                onclick={() => {
                  sfx('click');
                  toggleExpertise(sk.key);
                }}
              >
                {rank === 2 ? '2×' : '1×'}
              </button>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if showStep(4)}
    <section class="scard" aria-label="Step 4: Abilities and Feats">
      <header class="scard__head">
        <span class="scard__step">Step 4</span>
        <h3>Abilities, Point Buy &amp; Feats</h3>
        <Term k="ability-scores">Ability Modifiers</Term>
      </header>

      <div class="chip-group">
        {#each (['pointbuy', 'standard', 'rolled', 'manual'] as const) as m (m)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={draft.abilityMethod === m}
            onclick={() => {
              sfx('click');
              setAbilityMethod(m);
            }}
          >
            {m === 'pointbuy' ? 'Point Buy (27)' : m === 'standard' ? 'Standard Array' : m === 'rolled' ? '4d6 Drop Low' : 'Manual'}
          </button>
        {/each}
        {#if draft.abilityMethod === 'pointbuy'}
          <span class="pt-budget">{ptSpent} / 27 pts spent</span>
        {/if}
        {#if draft.abilityMethod === 'rolled'}
          <button type="button" class="pill-btn" onclick={reroll4d6}>Roll 4d6 Pool</button>
        {/if}
      </div>

      <div class="ab-editor-grid">
        {#each BUILDER_ABILITIES as ab (ab)}
          {@const base = draft.baseAbilities[ab] ?? 10}
          {@const tot = finalAbilities[ab] ?? base}
          <div class="ab-ed-card">
            <strong>{ab}</strong>
            <div class="ab-ed-card__btns">
              <button type="button" class="step-btn" aria-label={`Decrease ${ab}`} onclick={() => adjustAbility(ab, -1)}>-</button>
              <span class="ab-ed-card__val">{base}</span>
              <button type="button" class="step-btn" aria-label={`Increase ${ab}`} onclick={() => adjustAbility(ab, 1)}>+</button>
            </div>
            <small>Final {tot} ({signed(Math.floor((tot - 10) / 2))})</small>
          </div>
        {/each}
      </div>

      {#if lv1FeatCount > 0}
        <div class="asi-block">
          <h4>Level 1 Bonus Feat ({lv1FeatCount})</h4>
          {#each Array.from({ length: lv1FeatCount }, (_, i) => i) as idx (idx)}
            {@const pick = draft.bonusFeatPicks[idx] ?? { kind: 'feat', bonuses: {}, featId: visibleFeats[0]?.id ?? 'war-caster' }}
            <label class="fcontrol">
              <span>Bonus Feat #{idx + 1}</span>
              <select
                value={pick.featId}
                onchange={(e) =>
                  updateAsiPick(idx, { kind: 'feat', bonuses: {}, featId: (e.currentTarget as HTMLSelectElement).value }, true)
                }
              >
                <option value="">Select Feat…</option>
                {#each visibleFeats as f (f.id)}
                  <option value={f.id}>{f.name} ({f.book})</option>
                {/each}
              </select>
            </label>
          {/each}
        </div>
      {/if}

      {#if asiSlotCount > 0}
        <div class="asi-block">
          <h4>Class ASI / Feat Milestones ({asiSlotCount})</h4>
          {#each Array.from({ length: asiSlotCount }, (_, i) => i) as idx (idx)}
            {@const pick = draft.asiPicks[idx] ?? { kind: 'asi', bonuses: { [primaryRule?.primaryStats[0] ?? 'STR']: 2 }, featId: '' }}
            <div class="asi-row">
              <span>Slot #{idx + 1}</span>
              <select
                value={pick.kind}
                onchange={(e) => {
                  const k = (e.currentTarget as HTMLSelectElement).value as 'asi' | 'feat';
                  updateAsiPick(
                    idx,
                    k === 'feat'
                      ? { kind: 'feat', bonuses: {}, featId: visibleFeats[0]?.id ?? 'war-caster' }
                      : { kind: 'asi', bonuses: { [primaryRule?.primaryStats[0] ?? 'STR']: 2 }, featId: '' },
                  );
                }}
              >
                <option value="asi">+2 Ability Score</option>
                <option value="feat">Feat</option>
              </select>
              {#if pick.kind === 'asi'}
                <select
                  value={Object.keys(pick.bonuses)[0] ?? 'STR'}
                  onchange={(e) =>
                    updateAsiPick(idx, {
                      kind: 'asi',
                      bonuses: { [(e.currentTarget as HTMLSelectElement).value as AbilityKey]: 2 },
                      featId: '',
                    })
                  }
                >
                  {#each BUILDER_ABILITIES as ab (ab)}
                    <option value={ab}>+2 {ab}</option>
                  {/each}
                </select>
              {:else}
                <select
                  value={pick.featId}
                  onchange={(e) =>
                    updateAsiPick(idx, { kind: 'feat', bonuses: {}, featId: (e.currentTarget as HTMLSelectElement).value })
                  }
                >
                  <option value="">Select Feat…</option>
                  {#each visibleFeats as f (f.id)}
                    <option value={f.id}>{f.name} ({f.book})</option>
                  {/each}
                </select>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if showStep(5)}
    <section class="scard" aria-label="Step 5: Spells and Features">
      <header class="scard__head">
        <span class="scard__step">Step 5</span>
        <h3>Spells &amp; Arcane Preparation</h3>
        <Term k="concentration">Concentration</Term>
      </header>

      {#if !castSummary.isCaster}
        <p class="trait-note">
          Selected classes are currently non-spellcasters (racial/feat innate spells still forge automatically).
        </p>
      {:else}
        <div class="field-row">
          <input
            type="search"
            class="finput"
            bind:value={spellFilter}
            placeholder="Search eligible spells by name or school…"
            aria-label="Filter spells"
          />
          <span class="pt-budget">
            Max Lv {castSummary.maxSpellLevel} · {draft.spellIds.length} picked
          </span>
        </div>

        <div class="spell-grid">
          {#each eligibleSpells as sp (sp.id)}
            <button
              type="button"
              class="chip-btn"
              aria-pressed={draft.spellIds.includes(sp.id)}
              onclick={() => {
                sfx('click');
                update({ spellIds: toggleStringIn(draft.spellIds, sp.id) });
              }}
            >
              {sp.level === 0 ? 'Cantrip' : `Lv${sp.level}`} · {sp.name}
            </button>
          {/each}
        </div>
      {/if}

      <div class="field-row">
        <input
          type="text"
          class="finput"
          bind:value={customSpellName}
          placeholder="Add custom / homebrew spell…"
          aria-label="Custom spell name"
        />
        <select bind:value={customSpellLevel} aria-label="Custom spell level">
          {#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as lv (lv)}
            <option value={lv}>{lv === 0 ? 'Cantrip' : `Level ${lv}`}</option>
          {/each}
        </select>
        <button type="button" class="pill-btn" onclick={addCustomSpell}>+ Add Spell</button>
      </div>
    </section>
  {/if}

  {#if showStep(6)}
    <section class="scard" aria-label="Step 6: Equipment and Starting Pack">
      <header class="scard__head">
        <span class="scard__step">Step 6</span>
        <h3>Equipment &amp; Starting Loadout</h3>
        <Term k="ac-shield">Armor &amp; Shield</Term>
      </header>

      <div class="chip-group">
        <button
          type="button"
          class="chip-btn"
          aria-pressed={draft.equipmentMode === 'packs'}
          onclick={() => update({ equipmentMode: 'packs' })}
        >
          Class Starting Packs
        </button>
        <button
          type="button"
          class="chip-btn"
          aria-pressed={draft.equipmentMode === 'gold'}
          onclick={() => update({ equipmentMode: 'gold' })}
        >
          Buy With Gold ({Math.max(0, draft.startingGoldBudget - goldSpent)} gp left)
        </button>
      </div>

      {#if draft.equipmentMode === 'packs'}
        <div class="field-row">
          {#each STARTING_EQUIP_GROUPS[primaryClass] ?? [] as grp (grp.id)}
            <label class="fcontrol">
              <span>{grp.label}</span>
              <select
                value={draft.packChoices[grp.id] ?? grp.options[0]?.id ?? ''}
                onchange={(e) =>
                  update({
                    packChoices: { ...draft.packChoices, [grp.id]: (e.currentTarget as HTMLSelectElement).value },
                  })
                }
              >
                {#each grp.options as opt (opt.id)}
                  <option value={opt.id}>{opt.label}</option>
                {/each}
              </select>
            </label>
          {/each}
        </div>
      {/if}

      <div class="chip-group">
        {#each (['all', 'weapon', 'armor', 'gear', 'potion', 'magic'] as const) as cat (cat)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={shopFilter === cat}
            onclick={() => (shopFilter = cat)}
          >
            {cat}
          </button>
        {/each}
      </div>

      <div class="spell-grid">
        {#each shopItems as item (item.id)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={draft.shopItemIds.includes(item.id)}
            onclick={() => {
              sfx('click');
              update({ shopItemIds: toggleStringIn(draft.shopItemIds, item.id) });
            }}
          >
            {item.name} ({item.costGp} gp)
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if showStep(7)}
    <section class="scard" aria-label="Step 7: Identity and Portrait">
      <header class="scard__head">
        <span class="scard__step">Step 7</span>
        <h3>Identity, Portrait &amp; Roleplay</h3>
      </header>

      <div class="field-row">
        <label class="fcontrol">
          <span>Hero Name</span>
          <input
            type="text"
            value={draft.name}
            oninput={(e) => update({ name: (e.currentTarget as HTMLInputElement).value })}
            placeholder="Hero Name"
          />
        </label>
        <label class="fcontrol">
          <span>Player Name</span>
          <input
            type="text"
            value={draft.player}
            oninput={(e) => update({ player: (e.currentTarget as HTMLInputElement).value })}
            placeholder="Optional player name"
          />
        </label>
        <label class="fcontrol">
          <span>Alignment</span>
          <select
            value={draft.alignment}
            onchange={(e) => update({ alignment: (e.currentTarget as HTMLSelectElement).value })}
          >
            {#each ALIGNMENTS as al (al)}
              <option value={al}>{al}</option>
            {/each}
          </select>
        </label>
      </div>

      <div class="field-row">
        <label class="upload-btn">
          <span>Upload Portrait Image</span>
          <input type="file" accept="image/*" onchange={onPortraitFile} />
        </label>
        <button
          type="button"
          class="pill-btn"
          onclick={() => update({ portrait: chadwickPortrait })}
        >
          Chadwick Classic
        </button>
      </div>

      <div class="portrait-strip">
        {#each CURATED_PORTRAITS.slice(0, 8) as cp (cp.id)}
          <button
            type="button"
            class="portrait-thumb"
            aria-pressed={draft.portrait === cp.dataUrl}
            aria-label={`Use ${cp.label} portrait`}
            onclick={() => {
              sfx('click');
              update({ portrait: cp.dataUrl });
            }}
          >
            <img src={cp.dataUrl} alt={cp.label} />
          </button>
        {/each}
      </div>

      <div class="field-row">
        <label class="fcontrol fcontrol--wide">
          <span>Backstory &amp; Bonds</span>
          <textarea
            rows="3"
            value={draft.backstory}
            oninput={(e) => update({ backstory: (e.currentTarget as HTMLTextAreaElement).value })}
            placeholder="Motivations, oath, guild affiliation, or tavern rumor…"
          ></textarea>
        </label>
      </div>
    </section>
  {/if}

  {#if showStep(8)}
    <section class="scard" aria-label="Step 8: Rules and Review">
      <header class="scard__head">
        <span class="scard__step">Step 8</span>
        <h3>Rules, Books &amp; Final Review</h3>
      </header>

      <div class="field-row">
        <label class="fcontrol">
          <span>HP Progression</span>
          <select
            value={draft.hpMethod}
            onchange={(e) => update({ hpMethod: (e.currentTarget as HTMLSelectElement).value as 'average' | 'max' })}
          >
            <option value="average">Fixed Average (RAW)</option>
            <option value="max">Max Die Every Level</option>
          </select>
        </label>
        <label class="fcontrol">
          <span>Advancement</span>
          <select
            value={draft.advancement}
            onchange={(e) => update({ advancement: (e.currentTarget as HTMLSelectElement).value as 'milestone' | 'xp' })}
          >
            <option value="milestone">Milestone</option>
            <option value="xp">Experience Points (XP)</option>
          </select>
        </label>
      </div>

      <div class="chip-group">
        <span class="chip-group__label">Enabled Source Books:</span>
        {#each ALL_BOOKS as book (book)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={draft.enabledBooks.includes(book)}
            onclick={() =>
              update({ enabledBooks: toggleStringIn(draft.enabledBooks, book) as BookCode[] })
            }
          >
            {book}
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if mode === 'guided'}
    <nav class="step-nav" aria-label="Step navigation">
      <button
        type="button"
        class="step-nav__btn"
        disabled={activeStep <= 1}
        onclick={() => {
          sfx('click');
          onstepchange?.(Math.max(1, activeStep - 1));
        }}
      >
        ← Previous Step
      </button>
      <span class="step-nav__idx">Step {activeStep} of 8</span>
      <button
        type="button"
        class="step-nav__btn step-nav__btn--next"
        disabled={activeStep >= 8}
        onclick={() => {
          sfx('click');
          onstepchange?.(Math.min(8, activeStep + 1));
        }}
      >
        Next Step →
      </button>
    </nav>
  {/if}
</div>

<style>
  .sections {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .scard {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    background: var(--paper-2);
    color: var(--ink);
    border: 2.5px solid var(--ink-hard, var(--ink));
    box-shadow: var(--shadow-hard-sm);
  }

  .scard__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding-bottom: 8px;
    border-bottom: 1.5px solid color-mix(in srgb, var(--ink) 22%, transparent);
  }

  .scard__head h3 {
    margin: 0;
    flex: 1 1 auto;
    font: 900 16px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .scard__step {
    padding: 3px 8px;
    background: var(--slab);
    color: var(--cream);
    border: 1.5px solid var(--ink-hard, #07080e);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
  }

  .field-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: flex-end;
  }

  .fcontrol {
    flex: 1 1 170px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .fcontrol--wide {
    flex: 1 1 100%;
  }

  .fcontrol > span {
    font: 800 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .fcontrol input,
  .fcontrol select,
  .fcontrol textarea,
  .finput {
    width: 100%;
    min-width: 0;
    min-height: 38px;
    padding: 6px 9px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--paper);
    color: var(--ink);
    font: 600 13px/1.3 var(--font-b);
  }

  .finput {
    flex: 1 1 200px;
  }

  .trait-note {
    margin: 0;
    padding: 8px 10px;
    background: var(--paper);
    border-left: 4px solid var(--cobalt);
    font: 600 12.5px/1.35 var(--font-b);
    color: var(--ink-2);
  }

  .class-cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(126px, 1fr));
    gap: 6px;
  }

  .class-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 5px 8px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--paper);
    color: var(--ink);
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .class-pill[data-active='true'] {
    background: var(--slab);
    color: var(--cream);
    box-shadow: 3px 3px 0 var(--ink-hard, #07080e);
  }

  .class-pill__crest {
    display: inline-grid;
    place-items: center;
    flex: none;
  }

  .slice-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .slice-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: flex-end;
    padding: 8px;
    background: var(--paper);
    border: 1.5px solid var(--ink-hard, var(--ink));
  }

  .chip-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .chip-group__label {
    font: 800 11.5px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .chip-btn,
  .pill-btn {
    min-height: 34px;
    padding: 5px 10px;
    border: 1.5px solid var(--ink-hard, var(--ink));
    background: var(--paper);
    color: var(--ink);
    font: 700 11.5px/1.1 var(--font-b);
    cursor: pointer;
  }

  .chip-btn[aria-pressed='true'],
  .pill-btn[aria-pressed='true'] {
    background: var(--cobalt);
    color: var(--cream);
    border-color: var(--ink-hard, #07080e);
  }

  .pt-budget {
    padding: 4px 8px;
    background: var(--slab);
    color: var(--ochre-hot, var(--cream));
    font: 800 11.5px/1 var(--font-m);
  }

  .skill-quotas {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    font: 800 12px/1.1 var(--font-m);
    color: var(--ink);
  }

  .skill-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
    gap: 6px;
  }

  .skill-row {
    display: flex;
    align-items: stretch;
    border: 1.5px solid var(--ink-hard, var(--ink));
    background: var(--paper);
  }

  .skill-row[data-prof='true'] {
    background: color-mix(in srgb, var(--emerald) 18%, var(--paper));
  }

  .skill-row__pick {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 36px;
    padding: 4px 8px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: 700 12px/1.1 var(--font-b);
    text-align: left;
    cursor: pointer;
  }

  .skill-row__pick small {
    font: 700 11px/1 var(--font-m);
    color: var(--ink-2);
  }

  .skill-tag {
    font-style: normal;
    padding: 2px 5px;
    background: var(--slab);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
  }

  .skill-row__exp {
    width: 36px;
    border: 0;
    border-left: 1.5px solid var(--ink-hard, var(--ink));
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
    cursor: pointer;
  }

  .skill-row__exp[aria-pressed='true'] {
    background: var(--ochre);
    color: var(--on-ochre, #191715);
  }

  .ab-editor-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 8px;
  }

  .ab-ed-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    padding: 8px 6px;
    background: var(--paper);
    border: 2px solid var(--ink-hard, var(--ink));
  }

  .ab-ed-card strong {
    font: 900 12px/1 var(--font-m);
  }

  .ab-ed-card__btns {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .step-btn {
    width: 32px;
    height: 32px;
    border: 1.5px solid var(--ink-hard, var(--ink));
    background: var(--slab);
    color: var(--cream);
    font: 900 15px/1 var(--font-d);
    cursor: pointer;
  }

  .ab-ed-card__val {
    min-width: 24px;
    text-align: center;
    font: 900 17px/1 var(--font-d);
  }

  .ab-ed-card small {
    font: 700 11px/1 var(--font-m);
    color: var(--ink-2);
  }

  .asi-block {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .asi-block h4 {
    margin: 0;
    font: 800 12.5px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .asi-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .asi-row span {
    font: 800 11.5px/1 var(--font-m);
  }

  .asi-row select {
    min-height: 36px;
    padding: 5px 8px;
    border: 1.5px solid var(--ink-hard, var(--ink));
    background: var(--paper);
    color: var(--ink);
    font: 600 12px/1.2 var(--font-b);
  }

  .spell-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 220px;
    overflow-y: auto;
    padding: 4px 0;
  }

  .upload-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 38px;
    padding: 6px 12px;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--slab);
    color: var(--cream);
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .upload-btn input[type='file'] {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .portrait-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .portrait-thumb {
    width: 52px;
    height: 52px;
    padding: 0;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--slab);
    cursor: pointer;
  }

  .portrait-thumb[aria-pressed='true'] {
    border-color: var(--vermilion);
    box-shadow: 0 0 0 2px var(--ochre-hot, var(--ochre));
  }

  .portrait-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .step-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--ink-hard, #07080e);
  }

  .step-nav__btn {
    min-height: 44px;
    padding: 8px 14px;
    border: 2px solid var(--ink-hard, #07080e);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 12px/1 var(--font-d);
    text-transform: uppercase;
    cursor: pointer;
  }

  .step-nav__btn--next {
    background: var(--cobalt);
  }

  .step-nav__btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .step-nav__idx {
    font: 800 12px/1 var(--font-m);
  }

  @media (max-width: 640px) {
    .scard {
      padding: 12px;
    }
    .chip-btn,
    .pill-btn,
    .step-btn {
      min-height: 44px;
    }
  }
</style>
