# Chadwick sheet map: layout, exports, persistence, test contract

Read `index.html` lines 1–4678 in full (chunks 1–600, 600–1144, 1144–1563, 1564–1863, 1864–2193, 2194–2693, 2694–3113, 3114–3533, 3534–3913, 3914–4313, 4314–4678), plus `scripts/verify_and_build.py`, `CLAUDE.md` and `README.md`. Not opened: `chadwick_vonbroson_solo_llm.md` and the PDF.

## 1. Layout map

**Top bar** (`header.top-bar`, 314–355, sticky, `.no-print`)
- Tabs (318–321): "1: Core" = `data-page="p1"`, "2: Spells & Ring" = `p3`, "3: Loot & Lv 7–17" = `p2`, "All". Tab number and DOM id disagree for tabs 2 and 3.
- HUD strip (325–333, `.hide-sm`): `#hudHp`, `#hudAc` (a button; toggles Shield +5), `#hudCloak`, `#hudSlots` ("5R·2S").
- Roll mode group (337–342): `data-roll-mode` normal / adv2 / adv / disadv. Sticky; never auto-resets.
- Buttons (344–352): `#btnCopyStatus` (DM State), `#btnOpenDice`, `#btnOpenSearch`, `#btnShortRest`, `#btnLongRest`, `#btnPrintTop`, `#btnOpenExport`, `#btnTheme`, `#btnOpenSettings`.
- Keys (4644–4654): 1–4 pages, `/` search, D dice, N new turn, Esc closes tooltips, modals and the Roll Dock.

**Other chrome**
- `#concAlert` banner (358–370): Roll CON save / Kept / Dropped; shown after damage while concentrating.
- `#rollDock` (986–1033), fixed top-right:
  - Result: `#rollTotal`, `#rollTitle`, `#rollTag`, `#rollDetail`.
  - Contextual buttons: `#btnDockDmg`, `#btnDockBbMove`, `#btnDockGfbSplash`, `#btnRollFavored`, `#btnRollLucky`.
  - Always: `#btnCopyRollDm`, `#btnTogglePad`, `#btnToggleLog`, `#btnCloseRoll`, read-only `#inpDmReceipt`.
  - `#dicePadBar`: d4–d100, `#btnPadHd`, `#btnRollPotion`, `#btnRollSupPot`. `#rollLogPanel` holds 18 rolls, not persisted.
- `#statusToast` (1035): fixed top-left, 3 s. `#ckTooltipLayer` (1036): nested tooltips to depth 4; locks after 480 ms hover or on click (2405–2480).
- Modals: `#exportModal` (1039–1081), `#searchModal` (1084–1093, max 28 results), `#settingsModal` (1096–1129), `#editModal` / `#editForm` (1132–1140).
- Settings holds `#setLevel`, `#setSneak`, `#setAcMisc`, `#btnToggleStyle`, `#btnToggleBroomCap`, `#chkLuckstone`, `#lblStorageMode`, `#btnResetSheet`.
- The edit form is generic: attack, gear, feat, feature, cantrip, spell, consumable and scribe-scroll forms are injected at 4029–4147 and 4550.

**Page 1 `#page-p1` (376–805), in DOM order**

| # | Block (heading) | Id | Controls |
|---|---|---|---|
| 1 | Name banner, "Lv 7 · Attune 3/3" | `#inpCharName`, `#hdrLevelBadge`, `#hdrAttuneBadge` | 1 input, 4 `data-jump` pills |
| 2 | Class & Level / Background / Player / Race / Alignment / Experience | `#inpClassLevel` … `#inpXp` (396–403) | 6 inputs |
| 3 | Turn well (407–437) | `data-econ`×4, `#btnNewTurn`, `#selCover`, `#selExhaustion`, `#stateBar`, `#targetBar`, `#condBar` | 5 buttons, 2 selects, 11 + 6 + 15 chips |
| – | Active effect text | `#activeCondAlerts` (438) | none |
| 4 | Abilities | `#abilityCol` | 6 roll buttons, 6 score inputs |
| 5–6 | Inspiration; Proficiency Bonus | `#btnInspiration`, `#boxProfBonus` | 1 toggle |
| 7 | Saving Throws | `#savingThrowsList`, `#btnSaveConc`, `#btnSaveCharm`, `#btnSavePoison` | 6 bubbles, 6 rolls, 3 buttons, RAW drawer |
| 8 | Skills | `#skillsList`, `#btnGuidanceSkill`, `#lblShldPerc` | 18 bubbles, 18 rolls, 1 chip |
| 9 | Passive senses | `#boxPassivePerc`, `#valPassIns`, `#valPassInv` | none |
| 10 | Thieves' Tools, Trance tools, Other Proficiencies & Languages (496–527) | `#btnThievesBubble`, `#btnRollThieves`, `data-trance-pre`×4, `#inpTrance1/2`, `#btnRollTrance1/2`, `#inpProfLang` | 11 |
| 11 | Off-Turn Reactions | `#p1ReactionsList` | 4 "Use" (5 at Lv 11+) |
| 12–14 | AC shield / Initiative / Speed (543–565) | `#btnAcShield`, `#svgAcNum`, `#btnRollInit`, `#lblInitMode`, `#inpSpeed` | 2 buttons, 1 input |
| 15 | Equipped Armor & Defense | `#armorLoadoutCard`, `#armorAcFormula`, `#togShieldHeld`, `#btnArmorCloak`, `#btnArmorStyle` | 3 buttons |
| 16 | Current Hit Points | `#inpMaxHp`, `#inpCurHp`, `#valEffHp`, `#hpDelta`, `#btnDmg1`, `#btnDmgHalf`, `#btnDmgQtr`, `#btnHeal`, `#btnQuickPot` | 3 inputs, 5 buttons |
| 17 | Temp HP & Wards | `#btnDeathWardChip`, `#inpTempHp`, `#btnSecondWind` | 3 |
| 18 | Hit Dice | `#btnRollHd`, `#btnRollHd10`, `#btnRollHd6`, `#inpHitDiceTotal`, `#inpHitDiceCur` | 5 |
| 19 | Death Saves | `#dsSuccess`, `#dsFailure`, `#btnRollDeathSave` | 7 |
| 20 | Combat toggles row (635–650, unboxed) | `#selConc`, `#togCloak`, `#btnRavenTele`, `#togResist`, `#togAbsorb`, `#togSneak` | 6 |
| 21 | Attacks & Spellcasting | `#attacksTable`, `#btnClockwork`, `#btnCritMode`, `#btnAddAttack`, `#inpCombatNotes`, `#atkBoxDc` | 3 + 4 per attack (hit, dmg, ✎, ×) + textarea |
| 22 | Boots / load / coins / Worn Magic Items | `#flightLoadCard`, `data-move-mode`×3, `#btnAddGear`, `#broomStatusBadge`, load bars, `#inpBodyWt`, `#coinCP…PP`, `#equipmentList` | 30 |
| 23 | Resource Trackers | `#resourceCheckboxes` | 17 pips |
| 24 | Feats & Supernatural Gift | `#featsCard`, `#featsBoxList`, `#btnAddFeat` | 11 |
| 25 | Pegasus Steed (collapsed) | `#btnTogglePegasus`, `#pegasusPanel`, `#inpPegHp`, `#btnPegReset`, `#btnPegHooves`, `#btnPegDexSave` | 1 (5 open) |
| 26 | Class & Racial Features | `#featuresList`, `#btnAddFeature` | 13 |
| 27–30 | Personality / Ideals / Bonds / Flaws | `#inpPersonality` … | 4 textareas |
| 31 | Solo Combat & Intrigue Playbook | `#playbookCard`, `#p1CombosList`, `data-combo-cat`×4 | 4 filters, 12 RAW toggles |

Blocks 23–26 share one outer box (730–776). Blocks 1–2 are the header row, 3 is full width, 4–11 are column 1, 12–22 column 2, 23–30 column 3, 31 full width.

**Tab 2 `#page-p3` (808–914)**
- Banner `#inpSpellClass`; stats `#spChaMod`, `#spSaveDc`, `#btnRollSpellAtk`.
- Sorcerer Cantrips: `#cantripsList`, `#btnAddCantrip`; RAW / ✎ / × per row.
- Level 1: `#spLv1Total`, `#spLv1Boxes` (ring and sorc pips), `#btnAddSpell`, `#lv1SpellsList` (Cast / RAW / ✎ / ×).
- Ring of Spell Storing: `#btnRefillRing`, free-text `#inpRingSpells`.
- Scribed Scrolls: `#btnScribeScroll`, `#scrollQuickBar` (3 cast buttons), `#inpScrollStock`.
- "Sword + Shield Casting Rules": static prose (898–905).
- Off-Turn Reactions: `#spellPageReactions`, the same HTML as page 1 (3257).

**Tab 3 `#page-p2` (917–982)**
- `#p2NameMirror`; `#detAge`, `#detHeight`, `#detWeight`, `#detEyes`, `#detSkin`, `#detHair`.
- Starting Consumables: `#consumablesList` (checkbox, ✎, ×; "Drink" only on `cs-sup`), `#btnAddConsumable`.
- Bag of Holding: `#bagQuickSupplies` (`#btnBagPot`, `#btnBagAnti`, `#btnBagHoly`, `#btnSilvDec/Inc`), free-text `#inpBagHolding`.
- `#inpBackstory`, `#inpSessionNotes`.
- Level 7 → 17 Auto-Leveler: `#roadmapList`, `data-apply-lv`.
- Rod tracker: `#rodSegmentsGrid` (7 tri-state), `#rodProgressBadge`, `#inpAcqRole`, `#inpAcqHq`.

## 2. Count and density

Page 1 has 31 labelled blocks plus 12 combo cards. By my count at Lv 7 defaults it has about 286 interactive controls, plus 18 in the top bar, not counting about 100 hover/click glossary terms.

Facts shown in more than one place:
- **AC:** `#hudAc`, `#svgAcNum`, `#armorAcFormula`, reaction rows, combo text.
- **HP:** `#hudHp`, `#inpCurHp`, `#hpBarFill`, `#valEffHp`.
- **Cloak state:** `#hudCloak`, `#togCloak`, `#btnArmorCloak`.
- **Shield spell on:** `#hudAc`, `#btnAcShield`, reaction "Use", tab 2 "Cast", scroll button. Five entry points; only three spend anything.
- **Ring / Sorc slots:** `#hudSlots`, tracker pips, `#spLv1Boxes`, `#spLv1Total`.
- **Spell DC / attack:** `#atkBoxDc`, `#spSaveDc`, Mind Sliver hit button.
- **Fighting style:** `#btnArmorStyle`, `#lblPassSenses`, Settings `#btnToggleStyle`, feature row, `profLang` text.
- **Level:** `#hdrLevelBadge`, `#inpClassLevel`, `#inpXp` ("Lv 7 · …"), `#setLevel`, roadmap "Active".
- **Attunement:** header badge, `#lblAttuneFooter`, per-item tags, `#chkLuckstone`.
- **Worn weight "76/120":** `#broomStatusBadge`, `#valStrLoadTxt`, `#valGearWt`.
- **Body weight:** `#inpBodyWt` (page 1), `#detWeight` (tab 3).
- **Coins:** coin inputs, `#valTotalGp`, the "Reserve Wealth" line in the bag text.
- **Healing potion count:** `#btnQuickPot`, `#btnBagPot`, bag text.
- **Others:** Second Wind (pip, button, feature); Raven Queen (pips, button count, `#togResist`); Guidance (`#btnGuidanceSkill`, `#selConc`); Sneak Attack (`#togSneak`, econ chip, dmg labels, `#setSneak`); Pegasus/mounted (move mode, "Mounted" chip); reactions list (two pages); character name (three places).

## 3. Play flows

- **(a) Booming Blade with advantage, then damage: 3 clicks, page 1.**
  1. Top bar "3d20" (or a state chip such as Hidden or Steady Aim).
  2. Attacks row 0 hit button; dock shows `3d20↑`.
  3. Dock "Roll Damage" (or the row's dmg button). Optional 4th: "+2d8 Moved!".
  - Action and Sneak chips mark themselves. Roll mode stays on 3d20 until clicked back.
- **(b) Take damage, Shield from Ring: 2 clicks plus typing, two cards in different columns.**
  1. Type the amount in `#hpDelta`, click "-N" (HP card, column 2). Cloak turns off; no undo.
  2. Off-Turn Reactions (bottom of column 1): "Use" on Shield. `spendAnySlot` (3263) takes Ring first, then a Sorc slot.
  - The source cannot be chosen. The stored-spell text in `#inpRingSpells` is not decremented. The AC shield and HUD AC toggles give +5 with no cost.
- **(c) Potion of Healing from the Bag: 1 click.** "Pot (15)" on the HP card (or `#btnBagPot` on tab 3) rolls 2d4+2, heals, decrements and rewrites the bag text (3619). No action is marked. The dice-pad "Heal 2d4+2" only rolls.
- **(d) Item weight, and move Bag to carried: not possible.**
  - Worn items show "N lb" per row. Bag contents are one textarea with no item weights.
  - Bag weight is a formula: 45 + four counted supplies + coins (1660); it ignores the text.
  - Manual workaround: edit the text on tab 3, then page 1 "+ Item" form. About 4 clicks plus retyping, across two pages.
- **(e) Stealth check: 1 click.** Page 1 Skills, Stealth row. Optional "+1d4 Guidance" chip first, or `#selConc` Pass w/o Trace for +10.
- **(f) Short rest: 1 click.** Top bar "Short Rest": no confirm, no undo, restores short-rest trackers (4519). Hit Dice are separate, one click per die in the Hit Dice card, with no prompt.

## 4. Exports

**Modal options (1046–1078)**
1. **Print/PDF:** `#btnModalPrintPdf` and `#btnPrintTop` call `triggerCleanPrintPdf` (3973): close overlays, `autoFitTextareas`, `window.print()` after 60 ms.
2. **AI DM Markdown:** `#txtLlmPreview` is filled on open (4574). `#btnCopyLlmMd` uses `copySafe` (`execCommand`, then the clipboard API, 3992). `#btnDownloadLlmMd` saves `Chadwick_VonBroson_Solo_LLM.md`.
3. **Portable HTML:** `#btnSaveHtmlModal`, see section 5.
4. **JSON:** `#btnCopyJson`, `#btnExportJson` (`Chadwick_VonBroson_Solo.json`), `#inpImportJson` (file), `#txtPasteJson` + `#btnLoadPastedJson` (strips ``` fences). All imports go through `migrateAndMergeState`.

Outside the modal: `#btnCopyStatus` copies a one-line `[STATE]` snapshot (4359); the dock copies a `[ROLL]` receipt (2500).

**Markdown builder** (`buildLiveLlmMarkdown`, 3910–3971): one template literal, an H1 then a flat bullet list. Order:
1. Ruleset / Player, Alignment, Details, Build / Race / Background / Gift.
2. HP / Hit Dice, Armor & AC, Initiative / Speed / Flight Gear, Senses and active states.
3. Abilities, Saving Throws, Resistances & Immunities, Expertise / Proficient, Proficiencies / Trance / Languages.
4. Feats & Gift, Class & Racial Features, Trackers, Pegasus, Attacks.
5. Spellcasting (cantrips, 1st level, Ring, Scrolls), Attuned & worn gear, Coins / Acq Inc / Rod.
6. Unused consumables, Bag, Roleplay, Roadmap, Notes.

Values come from state and `computeDerived`. Hardcoded prose: the ruleset line, alignment note, "Blessing of Protection", boots description, resistances line, dice-pool rule, Pegasus stats, Ring rule and "2 Sorc + 5 Ring". Attack lines append "+ Nd6 SA" to every sneak-flagged attack regardless of eligibility (3956).

**Print** (`@page` 242, `@media print` 243–305)
- Hides `.no-print`, dock, toast, modals, tooltips and RAW drawers; forces a white page and a 9 px root font.
- Every `.sheet-page` is forced to `display:block` with a page break, so all three sections print whatever tab is active.
- `.playbook-print-break` (290) starts a new page before the Playbook. Result: page 1 is the core sheet (three columns at `zoom:0.82`, 293), page 2 the Playbook, page 3 `#page-p3`, page 4 `#page-p2`.
- Textareas and text `.u-field` inputs are hidden; sibling `.print-mirror` divs made by `autoFitTextareas` (3853–3877) replace them. That function is the `beforeprint` handler (3978).
- `#pegasusPanel` is forced open.
- Inferred: the Playbook prints only the cards of the current filter.

## 5. Persistence

- **Key:** `chadwick_vonbroson_solo_v1` (1146); probe key `__chadwick_probe__`. `save()` (1547) stamps `_updatedAt = Date.now()` and writes the whole state on every change. A failed write silently switches to "sandbox" mode, shown only in Settings.
- **Shape** (`makeDefaultState`, 1329–1404):
  - Meta: `_schemaVersion`, `_updatedAt`, `theme`.
  - Identity strings: `charName`, `classLevel`, `background`, `playerName`, `race`, `alignment`, `xp`, `spellClass`, `details{}`.
  - Build: `level`, `sneakDice`, `styleMode`, `acMisc`, `luckstone`, `abilities{}`, `saveProf{}`, `skills[]`, `thievesRank`, `trance1/2`, `profLang`.
  - Movement and load: `bootsMode`, `moveMode`, `shieldHeld`, `speedOverride`, `speed`, `bodyWt`.
  - Vitals: `hp`, `maxHp`, `temp`, `deathWard`, `inspiration`, `hdMax{}`, `hdCur{}`, `hitDiceTotal/Cur`, `dsSuccess[]`, `dsFailure[]`.
  - Lists: `attacks[]`, `gear[]`, `feats[]`, `features[]`, `cantrips[]`, `spellsLv1[]`, `consumables[]`.
  - Stock: `coins{}`, `supplies{}`, `scrolls{}`, `bagHolding`, `ringSpells`, `scrollStock`.
  - Campaign and notes: `rodSegments[7]`, `acqRole`, `acqHq`, `combatNotes`, personality fields, `backstory`, `sessionNotes`.
  - Play state: `pegasus{hp,maxHp,open}`, `combat{econ, conditions, states, targetStates, cover, exhaustion, rollMode, conc, cloakOn, resist, shield, absorb, sneak, guidance, critNext, clockwork}`, `trackers{}`.
- **Not saved:** active page, combo filter, roll log, last roll (1544).
- **Migration** (1423–1505): `CHARACTER_SCHEMA_VERSION = 2` is written but never compared. Migration is a merge over defaults plus fix-ups: Broom to Boots, missing `ck` keys, removed feature ids, tracker creation by level. It also force-rewrites old placeholders (alignment "Lawful Neutral" to "Chaotic Good", `bodyWt` 120 to 190, 1449–1456), so those values cannot be entered.
- **Load** (1522): parses `#embedded-character-data` and localStorage; with both present the higher `_updatedAt` wins, and a tie goes to localStorage.
- **Reset** (4635): two clicks within 4 s; removes the key and saves defaults. Theme resets too.
- **Portable HTML** (4014): strips print mirrors, stamps `_updatedAt`, serialises `document.documentElement.outerHTML`, swaps the JSON into the `embedded-character-data` script (escaping `</script`), and downloads `Chadwick_VonBroson_Solo_2014_Sheet.html`. Inferred: the rendered DOM is frozen into the file and re-rendered on load.

## 6. Themes and responsive

- **Fonts:** body `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif` (12). `.font-wotc`: `Georgia, 'Palatino Linotype', 'Book Antiqua', Palatino, serif` (43). `.font-num`: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` (44). Root 14 px; most text 11–13 px.
- **Light tokens** (16–28): bg `#f4f1ea`, content `#eeeae0`, card `#fff`, border `#d5cec0`, frame `#6a6257`, fg `#1c1917`, muted `#57534e`, primary `#8b2635`, gold `#9a6700`, success `#15803d`, warning `#b45309`, error `#b91c1c`, accent2 `#1d4ed8`.
- **Dark tokens** (29–41): bg `#141312`, content `#1c1b19`, card `#22201e`, border `#3a3530`, fg `#f2ede4`, muted `#b5afa5`, primary `#e08262`, gold `#eab308`, success `#4ade80`, warning `#fbbf24`, error `#f87171`, accent2 `#60a5fa`.
- The theme is a `body` class from `state.theme`; the button reads "☾ Dark" / "☀ Paper".
- **Breakpoints:** 980 px (header, three-column body and tab 3 split go to one column; combos to two columns); 620 px (meta grid and combos to one column, `.hide-sm` hides the HUD, page padding 12 px).
- **At 390 px:**
  - The HUD strip is gone.
  - Inferred: the top bar wraps to several rows (4 tabs, 4 mode chips, 9 buttons); `--topbar-offset` follows it (4656).
  - Inferred: page 1 is one column in DOM order, so HP and attacks sit below abilities, 18 skills, tools and reactions.
  - Inner grids do not collapse: abilities beside saves/skills (4/8), AC / Init / Speed, coins beside gear (3/9), the 7-column Rod grid.
  - The dock is `max-width: calc(100vw - 24px)` and overlays content.
  - Inferred: tooltips on non-`span` `data-ck` elements open only on mouseover, so they are unreachable by touch.

## 7. Verification contract (`scripts/verify_and_build.py`)

- **Static (18–27):** no `http(s)://` except `w3.org/2000/svg`; none of "Spyder-Fiend", "Vaati", "2e dungeon traps", "Weapon Mastery", "2024 PHB".
- **Glossary (41–48):** `window.__CHADWICK_APP__.buildDynamicGlossary()` keys must cover every `{{key|` in the source and every `[data-ck]` in the DOM.
- **Identity (51–82):**
  - `#inpCharName` "Chadwick VonBroson", `#inpPlayerName` "Charlie", `#inpAlignment` "Chaotic Good", `#inpBodyWt` "190".
  - `#detWeight` value "190 lb (266 lb w/ gear)", placeholder containing "190".
  - `#detAge` 38, `#detHeight` 5'11", `#detEyes` "Green Hazel", `#detSkin` "Sun Kissed Bronze Tan", `#detHair` "Dirty Blonde".
  - `#inpSpeed` "30' · Fly 30'", `#svgAcNum` 21, `#hdrAttuneBadge` "3/3", `#boxPassivePerc` 24, `#valTotalGp` "1,525", `#valCoinWt` "3.5".
  - `.top-bar` height ≤ 46 px at 1440 wide.
- **Cards and movement (86–96):** `#armorLoadoutCard` and `#featsCard` visible; `#flightLoadCard svg`; text "Shadow-Step Boots". `[data-move-mode="foot"]` gives "On Foot", `pegasus` gives "Pegasus Fly 90'", `boots` gives exactly "30' · Fly 30'".
- **Tooltip (100–108):** clicking `#armorLoadoutCard span.ck-term[data-ck="serpent-scale"]` gives one `.ck-tip.ck-locked` whose first `.font-wotc` contains "Serpent Scale". Hovering `[data-ck="cloak-displacement"]` for 350 ms does not replace it. Escape removes every `.ck-tip`.
- **Shield (112–118):** `#togShieldHeld` gives AC 19, passive 19, `#lblInitMode` "1d20 NORM"; a second click restores 21 / 24.
- **Levelling (122–146):**
  - `[data-page="p2"]`, `[data-apply-lv="N"]`. Lv 11: "Student of War" in `#featuresList`. Lv 13: passive 28. Lv 14: "Alert" in `#featsBoxList`. Lv 15: glossary `reliable-talent.raw` contains "24 Deception". Lv 17: `#inpMaxHp` 208 and "Elegant Maneuver".
  - At Lv 17, `[data-cond="surprised"]` stays `aria-pressed="false"`.
  - Back at Lv 7: `[data-inp-ab="CON"]` 16 plus `change` gives max HP 77 and `#btnPadHd` "HD d8+3"; 14 gives 70.
- **CRUD (150–166):**
  - `#btnAddFeat`, `#editForm [name="name"]`, `[name="desc"]`, `[type="submit"]`, `[data-del-feat]` (last).
  - `#btnAddAttack`, `[name="dmg"]` "1d8+4 + 2d6"; clicking the last `[data-atk-dmg]` puts "1d8[", "2d6[" and "+ 4" in `#rollDetail`; `[data-del-atk]`.
- **Rules matrix (170–227).** Attack indexes are fixed: 0 BB, 2 OA, 4 Longbow, 5 Dagger; skill index 0.
  - `[data-tstate-toggle="ally-5ft"]` adds "+3d6" to `[data-atk-dmg="4"]`.
  - `#btnCritMode` then `[data-atk-dmg="2"]`: "2d8", "6d6", "BB Move (no crit)", and no "4d8[".
  - `[data-cond="poisoned"]`, `#btnClockwork`, `[data-atk-hit="0"]`: "Disadv: SA blocked"; then `#btnDockDmg`: no "SA".
  - `[data-cond="grappled"]`: `#hudCloak` "Cloak OFF"; ungrapple and `#btnNewTurn`: "Cloak ON".
  - `[data-cond="petrified"]`: "PETRIFIED" in `#broomStatusBadge`.
  - `[data-state-toggle="underwater"]`: "▼" on hit 0, not on hit 5. `oil-fom` removes it and blocks `restrained` (`aria-pressed` stays false).
  - `#selConc` = `pass-without-trace`: "+21" in `[data-ck-skill="Stealth"]`.
  - `[data-roll-mode="adv"]`: hit 0 shows "3d20↑"; `[data-roll-sk="0"]` shows "2d20↑"; `#btnTogglePegasus` then `#btnPegDexSave` shows "1d20".
  - `[data-roll-mode="disadv"]`, hit 0, `#btnRollLucky`: "3-Die Lucky Choice".
- **Reset (231–236):** `#btnOpenSettings`, `#btnResetSheet` twice, `#statusToast.hidden`, `#rollDock`, `#btnCloseRoll`.
- **Contrast (239–245):** `#btnTheme`; the computed colour of `[data-roll-ab="STR|CON|INT|WIS"]` has red > 200 in dark, and STR has red < 60 in light, with no transition delay.
- **Overflow (249–252):** no horizontal scroll at 1440 and at 390 × 844.
- **Markdown (255–264):** `#btnOpenExport`, `#txtLlmPreview.value`, `#btnCloseExport`. Must contain "Charlie", "Chaotic Good", "Shadow-Step Boots", "Elven Accuracy", "War Caster", "Necrotic Resistance", "0 V/S/M components", "Controlled Mount", "Lv 17".
- **PDF (267–278):** a `beforeprint` event, then Letter with 0.22 in margins and backgrounds; 4–5 pages.
- **Global (280–281):** zero console errors, page errors or failed requests.

## 8. Structural UX problems

- **Page 1 is overloaded:** about 286 controls, 32 state chips above the fold, and 12 prose combo cards at the bottom.
- **Inventory is split five ways:** worn gear (page 1), counted supplies and bag free text (tab 3), consumables list (tab 3), scrolls (tab 2), potion button (page 1). Bag counts are regex-parsed from the textarea (3592–3617), so rewording a line breaks the sync.
- **The Ring's contents are free text,** unrelated to its 5 pips. "Reload 5/5" is free. Long Rest adds leftover Sorc slots to the Ring and then refills them (4529, 4540).
- **Shield and Uncanny Dodge are inconsistent.** AC and HUD clicks give +5 without spending anything. Uncanny Dodge "Use" only shows a toast; the player must also press "½".
- **Editing default attacks is a dead end:** ids `atk-bb/gfb/oa/ms/bow/dag/bm` ignore the `dmg` field (1817–1823, 2646–2670).
- **The gear editor re-infers item identity from the name** (4077, 1406–1421). "Ring of Protection" becomes Ring of Spell Storing; any "shield" becomes the Sentinel Shield (AC, initiative and perception advantage).
- **Armor card rows are hardcoded** to Serpent Scale / Sentinel Shield / Cloak tooltips (2706–2718).
- **Several values cannot be edited:**
  - Blessing +1 (1582), which persists even if the feat is deleted.
  - Pegasus stats and its 59 HP reset (4457).
  - Tracker labels and maxima; no custom trackers.
  - Receipts hardcode "/5", "/2", "/3" (2504, 4374).
  - The class split assumes Sorc 1 and derives the rest (1573–1575).
  - Level 1 is the only spell level.
- **Feature and feat edits lose function.** Editing a feature clears `labelCk` and strips RAW HTML (4102–4104). Custom feats have no mechanical effect.
- **Rendering writes into state:** `speed`, `details.weight`, `hitDiceTotal/Cur` (2795–2824). `#detWeight` is overwritten on every render. The `#inpSpeed` override is cleared by about ten unrelated actions.
- **No undo or confirm** on damage, Short Rest, Long Rest, row deletes or Apply level.
- **Level-up lives on the "Loot" tab** and again in Settings. Outside 7–17, Settings changes only the proficiency bonus (4613–4617).
- **Using a consumable is one-way.** Unchecking does not revert Death Ward or Invulnerability (3818–3828).
- **Export labels are hardcoded:** modal title and filenames carry the character name (1042, 4024, 4583, 4586).