# Character Creator — Forensic Assessment, Critique & Competitive Research Report

> [!IMPORTANT]
> **Overall Grade: C+ / B− (Functional MVP, Not Yet Flagship).**
> The studio works end-to-end without crashing, ships broad multi-book catalogs offline, and outputs Zod-valid Schema-v3 heroes straight into the live Arena. However, a line-by-line code audit, screenshot inspection, and benchmark against D&D Beyond, Baldur’s Gate 3, Pathbuilder 2e, Dicecloud 2.0, MPMB, and Fast Character expose **real 5e rules bugs, leaky state, architectural fragmentation across three builders, step-order friction, and flat "dark admin form" visual craft**.

---

## 1. What Genuinely Works Well (Keep & Build On)

- **Zero-account, 100% offline multi-book scope:** 52+ species, 13 classes, 124+ subclasses, 34+ backgrounds, 48 feats, 55+ armory/magic items, and 56 core spells bundled into a single portable HTML file — directly beating D&D Beyond’s paywall and online-only lock-in.
- **Instant Arena handoff:** Forged heroes land directly in combat with clickable weapon/spell cards, hit dice, resource pools, and active inventory slots — no PDF export friction or VTT import dance.
- **Persistent Live Dossier rail:** Keeping Portrait, HP, AC, Init, PB, Speed, and the 6 abilities visible while building is the right structural instinct (once its math is fixed to stop lying).
- **4d6-drop-lowest die transparency:** Rendering all four individual dice with the dropped lowest die struck through (`gs_06_guided_step4_abilities.png`) communicates the roll clearly.
- **Non-blocking multiclass warnings:** Surfacing PHB p.165 prerequisites without hard-locking homebrew tables respects real tabletop play.

---

## 2. Critical Mechanical Bugs & Broken 5e Rules (P0)

Every issue below was verified directly in source code and confirmed in the captured Playwright screenshots.

### 2.1 Stale Class State Leaks Illegally Across Class Switches
- **Where:** [builderTypes.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/builderTypes.ts#L200-L202), [GuidedStepsA.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsA.tsx#L556-L569), [FreeformBuilder.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/FreeformBuilder.tsx#L256-L265)
- **What happens:** `createInitialDraft()` defaults to Fighter 1 with `fightingStyleIds: ['defense']` and Fighter skills (`athletics`, `perception`). Switching primary class only resets equipment packs and starting gold — it **never clears** `fightingStyleIds`, `pactBoonId`, `invocationIds`, `metamagicIds`, `infusionIds`, or stale class skills/spells.
- **Visual proof:** In `gs_08_guided_step8_review.png`, our own audited hero **Seraphina Voss (`Lv 4 Warlock 3 / Artificer 1`)** was forged carrying **`Fighting Style: Defense` (+1 AC)** — and because the Fighting Style card hides when no Fighting Style class is selected, **the user cannot even see or remove it**.

### 2.2 Live Dossier Rail Lies About AC (Contradicts Review & Arena)
- **Where:** [CharacterBuilder.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/CharacterBuilder.tsx#L73), [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L651-L659) vs [GuidedStepsB.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsB.tsx#L885)
- **What happens:** The right-hand Live Dossier uses `previewForgeMetrics()`’s hardcoded class guesses (`fighter => 18`, `warlock => 12 + DEX`) instead of running the actual engine (`derivedOf(forgeCharacter(spec))`).
- **Visual proof:** In `gs_08_guided_step8_review.png`, the Review panel computes **`AC 13`** (Leather Armor 11 + leaked Defense +1 + Cloak of Protection +1) while the Live Dossier right beside it displays **`AC 12`**.
- **Related AC engine omissions in `forgeCharacter()`** ([expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L1399-L1498)):
  - **Tortle Natural Armor (AC 17)** is only applied in the fallback `starterKit` branch — so any Tortle built in Guided Mode (`hasExplicitGear = true`) **loses its AC 17 shell**.
  - **Barbarian Unarmored Defense (`10 + DEX + CON`), Monk Unarmored Defense (`10 + DEX + WIS`), Draconic Bloodline (`13 + DEX`), Lizardfolk (`13 + DEX`), Autognome (`13 + DEX`), Thri-kreen (`13 + DEX`), and Loxodon (`12 + CON`)** are never wired as `ac.base` effects on forged characters.

### 2.3 Silent Feat Deletion in Freeform Mode
- **Where:** [FreeformBuilder.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/FreeformBuilder.tsx#L101-L112) vs [builderTypes.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/builderTypes.ts#L310-L314)
- **What happens:** Freeform lets you toggle any number of feats at Level 1–3 and highlights them as active. On Forge, `draftToForgeSpec()` runs `d.asiPicks.slice(0, asiSlots)`. Because `asiSlots === 0` below Level 4, **every feat you picked is silently deleted with zero warning**.

### 2.4 Variant Human, Custom Lineage & Origin-Feat Backgrounds Never Grant Their Level 1 Feat
- **Where:** [builder5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/builder5e.ts#L381-L389), [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L236-L237)
- **What happens:** `Human (Variant)`, `Custom Lineage`, and 8 origin-feat backgrounds (`Giant Foundling`, `Rune Carver`, `Knight of Solamnia`, `Strixhaven Student`, `Rewarded/Ruined`, etc.) explicitly advertise a Level 1 feat in their card descriptions, yet `countAsiMilestones()` only counts class ASI levels (`[4, 8, 12, 16, 19]`). A Lv 1 Variant Human gets **0 feat slots** in Guided Mode.

### 2.5 19+ Half-Feats Grant `+0` Ability Score & Have No Sub-Choices
- **Where:** [builderTypes.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/builderTypes.ts#L270-L278), [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L358-L416)
- **What happens:** Only `resilient-con`, `resilient-wis`, and `resilient-dex` are hardcoded to add `+1`. **Fey Touched, Shadow Touched, Telekinetic, Telepathic, Skill Expert, Elven Accuracy, Crusher, Piercer, Slasher, Observant, Heavy Armor Master, Gunner, Chef, Moderately Armored, Fade Away, Flames of Phlegethos, Orcish Fury, Gift of the Gem Dragon, and Revenant Blade** all promise `+1` to a chosen ability and grant **`+0`**.
- **Missing sub-choice pickers:** `Fey Touched` hardcodes `silvery-barbs` instead of letting you pick a 1st-level Divination/Enchantment spell; `Magic Initiate`, `Skill Expert`, `Prodigy`, `Fighting Initiate`, `Metamagic Adept`, `Eldritch Adept`, `Ritual Caster`, and `Spell Sniper` have no option pickers.

### 2.6 "Tasha’s Custom Origin" Toggle Is Mostly Theater
- **Where:** [builderTypes.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/builderTypes.ts#L239-L259), [GuidedStepsA.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsA.tsx#L455-L490)
- **What happens:** `RACE_CATALOG` stores **zero classic racial ability increases** (e.g. Elf `+2 DEX`, Mountain Dwarf `+2 STR/+2 CON`, Half-Elf `+2 CHA/+1/+1`). Turning Tasha’s OFF only special-cases `human` (`+1 all`, while still misleadingly rendering the `+2/+1` dropdowns in Step 2!) and leaves all other 51 species using the exact same free `+2/+1` pickers.

### 2.7 Unscoped Class Choices, Missing Quotas & Flavor-Only Effects
- **Fighting Styles** ([GuidedStepsA.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsA.tsx#L828)): Displays all 13 styles to every qualifying class, ignoring `rule.fightingStylePool` (which is already authored in `builder5e.ts`!), with no selection cap. A Fighter can check Paladin’s *Blessed Warrior*, Ranger’s *Druidic Warrior*, and all 11 others simultaneously.
- **Invocations, Metamagic, Infusions** ([GuidedStepsA.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsA.tsx#L874-L938)): No level-scaled pick quota and no prerequisite checks (e.g. a Lv 2 Tome Warlock can select *Thirsting Blade*, which requires Lv 5 + Pact of the Blade).
- **Empty `effects: []`:** *Archery* (`+2` ranged attack), *Dueling* (`+2` melee damage), *Agonizing Blast* (`+CHA` to Eldritch Blast), *Enhanced Defense*, and *Enhanced Weapon* are text-only features that do not actually modify rolls or AC.

### 2.8 High-Level Spells, Multiclass Casting, Skills, Proficiencies & Hit Dice Gaps
| Area | Exact Failure Mode | File Reference |
|---|---|---|
| **Spells Lv 6–9** | `EXPANDED_SPELLS` has 56 spells and **stops at Level 5**. Zero 6th–9th level spells or Warlock Mystic Arcanum exist in a "Lv 1–20" builder. | [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L439-L503) |
| **Third-Casters** | *Eldritch Knight* and *Arcane Trickster* see **0 spells** when "My Class Lists" is on because spells are tagged `'Wizard'`, not `'Fighter'`/`'Rogue'`. | [GuidedStepsB.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsB.tsx#L642) |
| **Multiclass Spells** | `StepSpells` unlocks spell picks up to combined multiclass `maxSlotLv`, violating PHB p.164 (a `Cleric 3 / Wizard 3` has 3rd-level slots, NOT 3rd-level spells). Cantrip/prepared counters sum globally across classes. | [GuidedStepsB.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsB.tsx#L622-L695) |
| **Skill Provenance & Wiping** | Picking a Background in Step 5 doesn’t show in Step 3; worse, if `draft.skillRanks[sk] === 0` (toggled on then off), `forgeCharacter()` **overwrites and deletes** the background skill back to `0`. Racial skills (Elf Perception, Tabaxi, Owlin, Half-Elf) are never auto-granted; PHB p.125 overlap swaps don’t exist. | [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L715-L725) |
| **Multiclass Proficiencies** | `forgeCharacter()` only reads `primaryRule.armorProfs / weaponProfs / toolProfs`. A `Sorcerer 1 / Fighter 1` gets **zero armor and zero martial weapon proficiencies** (PHB p.164 table ignored). | [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L1587-L1590) |
| **Missing Core Class Features** | `forgeCharacter()` omits **all** Ranger and Warlock core features, Fighter/Paladin/Barbarian Extra Attack, Paladin Aura of Protection, Rogue Evasion, Barbarian Reckless Attack/Danger Sense — even though [levelUp.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/engine/levelUp.ts#L127-L160) already defines a `milestoneFeaturesFor()` table it never shares! | [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L940-L1291) |
| **Starting Gold Formula** | `rollStartingGold()` always rolls `5d4` with a clamp instead of the class’s actual PHB formula (`3d4×10` Sorcerer, `4d4×10` Rogue/Warlock/Wizard, `5d4` Monk). | [GuidedStepsB.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsB.tsx#L335-L343) |
| **Sourcebook Filter** | Step 1 claims to filter species, subclasses, feats, and spells — but `draft.enabledBooks` is **ignored** in Backgrounds, Feats, Spells, Class Choices, and Freeform Mode. | [GuidedStepsA.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsA.tsx#L1036), [GuidedStepsB.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/GuidedStepsB.tsx#L73-L77) |
| **Barbarian Hit Dice** | Schema v3 `hitDice` only tracks `d6`/`d8`/`d10`, silently downgrading Barbarian `d12` hit dice to `d10`. | [expanded5e.ts](file:///home/antigravity/chadwick-vonbroson-sheet/src/model/catalog/expanded5e.ts#L702-L712) |

---

## 3. UX, Architecture & Visual Craft Critique (Screenshot-Backed)

````carousel
![Step 1 — All 6 checklist pills already show green checkmarks before any build choices are made; flat solid void backdrop reads as a dark form SaaS rather than an RPG studio](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1ea575a0-415e-46a6-818a-912eae5981b3/gs_04_guided_step1_rules.png)
<!-- slide -->
![Step 3 — Chicken-and-egg multiclass warning fires before Step 4 Abilities; 13 classes leave Wizard orphaned on row 3; Subclasses trapped inside plain native HTML selects](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1ea575a0-415e-46a6-818a-912eae5981b3/gs_05_guided_step3_class.png)
<!-- slide -->
![Step 6 — Sticky top bar slices the non-sticky stepper bar in half; nested 330px Armory scroll well clips rows mid-item](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1ea575a0-415e-46a6-818a-912eae5981b3/gs_07_guided_step6_equipment.png)
<!-- slide -->
![Step 8 — Clipped stepper, THREE simultaneous red Forge buttons, Live Dossier AC 12 contradicting Review AC 13, and leaked Fighting Style Defense on a Warlock/Artificer](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1ea575a0-415e-46a6-818a-912eae5981b3/gs_08_guided_step8_review.png)
<!-- slide -->
![Freeform Mode — Too verbose for a 15-second Quick Build, yet missing Point Buy, Origin ASI, Invocations/Metamagic/Infusions, Portrait, and Custom Gear; clicking presets ejects you to the Arena](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1ea575a0-415e-46a6-818a-912eae5981b3/gs_09_freeform_builder.png)
<!-- slide -->
![Mobile 390px — Clean zero-overflow stack, but the Live Dossier drops below the entire step with no sticky summary bar](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1ea575a0-415e-46a6-818a-912eae5981b3/gs_16_mobile_390_builder.png)
````

### Key UX & Structural Findings
1. **Three Fragmented Character Creators Exist in the App:**
   Besides `Guided Builder` and `Quick / Freeform` in the Studio, the older **Quick Forge** tab still lives inside [HeroesVaultModal.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/HeroesVaultModal.tsx#L207-L217) (~600 lines of duplicated creation code) with a *different* feature subset (Vault Forge has Point Buy & Custom Weapons; Studio Freeform does not!).
2. **Mode B ("Quick / Freeform") Has an Identity Crisis:**
   It is too cluttered (7 stacked panels) to deliver a D&D Beyond–style 15-second **Quick Build** (Species + Class + Level + Name → Done), yet too stripped-down (only 14 of 48 feats, 6 of 13 styles, no Point Buy, no Origin `+2/+1`, no class choices, no custom fields) to serve as an **Expert Single-Sheet Workbench**. Clicking a starter preset immediately **ejects the user into the Arena** instead of loading the preset into the workbench to tweak.
3. **Chicken-and-Egg Step Order in Guided Mode:**
   - Origin `+2/+1` sits at the bottom of Step 2 *before* you choose Class (Step 3) or Base Abilities (Step 4).
   - Multiclass prerequisites and ASI/Feats sit in Step 3 *before* you generate Ability Scores (Step 4), producing false warnings (`gs_05`) and forcing blind ASI choices.
   - Class skills sit in Step 3 *before* Background skills (Step 5), preventing overlap awareness.
4. **Fake Green Checklist & Zero Unfinished-Choice Guidance:**
   In [CharacterBuilder.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/builder/CharacterBuilder.tsx#L115-L122), `Abilities` is hardcoded `ok: true` and all 6 pills turn green immediately on Step 1 (`gs_04`). It never flags an unselected Subclass, unspent Point Buy points, unmet skill quotas, missing Pact Boon/Invocations, or missing Spells.
5. **Write-Only, Zero-Persistence Flow:**
   - No `localStorage` draft autosave or unsaved-changes guard — clicking `Title Menu` or refreshing silently destroys an entire Lv 1–20 build.
   - No **"Edit Character" / Respec** path to reopen an existing hero in the Studio.
6. **Layout & Control Friction:**
   - **Clipped Stepper Bar (`gs_07`, `gs_08`):** `.cb-top` is `position: sticky` while `.cb-stepper` scrolls underneath it ([game-suite.css](file:///home/antigravity/chadwick-vonbroson-sheet/src/styles/game-suite.css#L926-L1029)).
   - **Triple Forge CTA (`gs_08`):** Three identical red launch buttons appear on screen simultaneously on Step 8.
   - **Nested Scroll Traps (`gs_07`):** Fixed-height `410px` / `330px` inner scroll boxes trap mouse wheels and slice cards mid-row.
   - **Truncated Native `<select>` Pickers:** Subclasses and Feats (`{f.brief.slice(0, 52)}…`) are crammed into raw `<select>` elements instead of searchable inspectable cards or slide-out rule drawers.
   - **No Class Progression Preview:** Players cannot preview a class’s Level 1–20 feature roadmap before choosing it.
   - **Mobile Live Summary Missing (`gs_16`):** At `390px`, the Live Dossier drops below the entire form instead of pinning a compact `HP · AC · Lv · Class` footer/header bar.
7. **Visual Craft Gap vs. "One Artstyle, Four Themes":**
   The Start Menu and Arena feel like an authored tabletop game (WebGL2 mat, sculpted framing, tactile presence, theme switcher). The Character Creator feels like a **flat dark CRUD form** (`#111018` void + repeated `cb-box` rectangles, no surface texture/grain, no theme switcher in the header, no curated portrait/standee picker beyond monochrome crests or manual file upload).

---

## 4. Competitive Research Synthesis

| Platform | What Users Love Most (Steal This) | Where They Fail (Our Opportunity) |
|---|---|---|
| **D&D Beyond (2014 + 2024)** | **Missing-choice indicators** (clear badges showing exact unresolved picks per tab/feature), **2024 Class-first order** (Class → Origin → Abilities → Gear), collapsible level-by-level class features with inline dropdowns, **4 explicit creation modes** (Standard, Quick Build, Premade, Randomize), anytime **Edit Character**, hover rule tooltips. | Heavy paywalls & book-entitlement friction, always-online requirement, slow tab reloads, rigid homebrew, no offline portability. |
| **Baldur’s Gate 3** | **Emotional centerpiece presentation**, **Abilities + `+2/+1` unified on one screen** with 1-click **"Use Recommended"**, Origin premades vs Custom, instant hover previews of mechanical effects, fearless mid-campaign **Respec**. | Capped at Lv 12, limited subclasses/feats, departs from tabletop RAW. |
| **Pathbuilder 2e** | **Single-screen Level 1–20 Build Planner** with zero page loads, **strict eligibility filtering** (shows only options you qualify for, or flags unmet prereqs clearly), **Duplicate & Compare** build variants, instant PDF/JSON export. | Dense phone-first grid looks utilitarian on desktop; historically weak light-mode support (our 4 themes beat it). |
| **Dicecloud 2.0 & MPMB** | **Auditable transparent math** (click/hover AC, HP, or any stat to inspect its exact formula breakdown), automatic racial/feat/subclass spell injection, full offline ownership. | Steep learning curve (Dicecloud formula trees) or legacy Adobe Acrobat PDF UX (MPMB). |
| **Fast Character** | **True 10-second Quick Build**: pick only Class + Species + Level (+ optional Name); anything left blank auto-optimizes cleanly into a ready sheet. | Barebones 1990s HTML table aesthetic; not an interactive play environment. |

---

## 5. Prioritized Remediation Roadmap

### Phase 1 — P0: Rules Integrity & Single Source of Truth (Must Fix First)
1. **Unify live stats on the real engine:** Drive the Live Dossier rail from memoized `derivedOf(forgeCharacter(spec))` (retiring `previewForgeMetrics`’s fake `estAc`) and add click/hover **Dicecloud-style math tooltips** (`AC 13 = 11 Leather + 0 DEX + 1 Defense + 1 Cloak`).
2. **Eliminate state leaks & silent truncation:**
   - Auto-prune invalid `fightingStyleIds`, `pactBoonId`, `invocationIds`, `metamagicIds`, `infusionIds`, and out-of-class skills whenever classes/levels change.
   - Fix Freeform feats: store bonus/freeform feats separately from ASI slots (or allocate explicit slots) so chosen feats are **never silently dropped**.
3. **Complete core 5e creation rules:**
   - Add **Level 1 Bonus Feat slot** for Variant Human, Custom Lineage, and Origin-Feat backgrounds.
   - Add **+1 Ability pickers** for all 19+ half-feats and sub-choice pickers for *Fey/Shadow Touched, Magic Initiate, Skill Expert, Fighting Initiate, Metamagic Adept, Eldritch Adept*.
   - Add real **classic racial ASI data** to `RACE_CATALOG` so toggling Tasha’s Custom Origin ON/OFF works honestly (and optionally support a **2014 vs 2024 PHB** switch).
   - Scope Fighting Styles to `rule.fightingStylePool` with exact caps; enforce Invocation/Metamagic/Infusion quotas & prerequisites; wire real engine `Effect`s for Fighting Styles, Unarmored Defense, Natural Armor (including Tortle in pack mode), and Agonizing Blast.
   - Track **skill provenance** (`Race` / `Background` / `Class` / `Feat`), stop `0` from wiping background skills, auto-grant racial skills, support PHB p.125 overlap swaps, apply PHB p.164 multiclass armor/weapon/skill proficiencies, and add `d12` to `HitDieSize` so Barbarians aren’t downgraded.
   - Fix `rollStartingGold` to parse exact per-class dice formulas, wire `enabledBooks` across **all** catalogs, add **Levels 6–9 spells + Mystic Arcanum**, fix Eldritch Knight / Arcane Trickster spell filtering, enforce per-class spell level limits, and share `milestoneFeaturesFor()` so forged Lv 1–20 heroes get all core class features.

### Phase 2 — P1: UX Architecture, Flow & Dual-Mode Clarity
1. **Kill the 3rd builder:** Retire the duplicated `Quick Forge` tab inside [HeroesVaultModal.tsx](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/HeroesVaultModal.tsx) and route cleanly into the unified Studio.
2. **Make the two modes genuinely distinct and awesome:**
   - **Guided Builder (D&D Beyond + BG3 style):** Reorder to eliminate chicken-and-egg traps — **1. Concept & Rules → 2. Class & Level Roadmap → 3. Species → 4. Background & Story → 5. Abilities + Origin `+2/+1` (unified with "Use Recommended" + interactive roll-one-by-one 4d6 & click-to-assign!) → 6. Equipment & Armory → 7. Spells → 8. Review**.
   - **Quick / Expert Mode:** Split cleanly with a **15-Second Quick Build Hero Strip** at top (Name + Species + Class + Level + Subclass → Instant Auto-Built Preview, plus Starter Presets that *load into the workbench* for tweaking) above a complete single-screen power workbench that exposes every lever Guided Mode has.
3. **Honest Validation & Missing-Choice Badges:** Replace the fake all-green checklist with real per-step amber badges (`Subclass needed`, `2 skills left`, `11/27 pts left`, `1 feat unpicked`) that jump right to the field.
4. **Draft Autosave + "Edit / Respec Hero":** Persist `BuilderDraft` in `localStorage` with leave-confirmation, and allow reopening any Roster hero back into the Studio to edit/respec.
5. **Fix Layout Bugs:** Wrap `.cb-top` + `.cb-stepper` inside one sticky header container (zero clipping), remove nested scroll traps in favor of paginated/grouped grids, upgrade Subclass & Feat `<select>` boxes into searchable card/drawer pickers, remove duplicate Forge CTAs on Step 8, balance the 13-class grid, and add a sticky compact **Mobile Stat Bar** at `390px`.

### Phase 3 — P2: Authored Craft & Tabletop Delight
1. **Match "One Artstyle, Four Themes":** Bring the halftone/grain surface, sculpted headers, and a live 4-theme switcher into the Studio so it feels unmistakably like the same game as the Start Menu and Arena.
2. **Built-in Curated Portrait / Crest Picker:** Offer themed hero portraits/standees alongside custom upload so forged heroes don’t all default to plain wireframe icons.
3. **Interactive 4d6 Table Roll & Level 1–20 Build Planner:** Let players roll ability pools with tactile die-roll motion (or roll individually) and inspect a collapsible Lv 1–20 class progression preview before committing.
