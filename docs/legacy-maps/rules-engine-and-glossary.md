# Engine map: `index.html` (Modules 2, 3, 4A/4B plus the handlers they depend on)

## 1. `computeDerived(s)` (1569–1707)

**Pure:** yes. It does no DOM access and does not write to `s`. It calls `evaluateRollMods` (also pure, 1712) and `inferGearCk`. It returns live references into state (`armorItem`, `attunedItems`, `conds`).

The helpers around it are not pure:
- `calcAtkAvg` and `getDynamicAtkNote` read the global `state` (1832, 1842–1850).
- `rollD20` and `rollAttackDamage` mutate state and call renderers (2571, 2610, 2684).
- `renderVitals` writes derived values back into state: `state.speed`, `state.details.weight`, `hitDiceTotal/Cur` (2795, 2800, 2823).

**Inputs:** `level`, `abilities`, `gear[]` (ck/name, attuned, equipped, acBase, dexCap, acBonus, wt), `luckstone`, `shieldHeld`, `styleMode`, `acMisc`, `maxHp`, `feats`, `coins`, `bodyWt`, `bootsMode`, `moveMode`, `supplies`, `skills`, `combat.{cover, shield, exhaustion, conditions, states, targetStates, cloakOn, conc, rollMode}`, `inspiration`.

**Outputs (1679–1706):**
- **Level and class:** `lv`, `pb` = ⌊(lv−1)/4⌋+2, `tier` (cantrip tier 1–4), `sorcLv` = 1, `ftrLv` (3 at lv≥11, 2 at lv 10, else 1), `rogLv` = lv − sorc − ftr (1570–1575). The split is a hard-coded formula.
- **Modifiers:** six ability mods; `stone` (+1 if the luckstone gear is attuned and the setting is on); `gift` = 1, constant (1582).
- **Attunement:** `attunedCount`, `attunedItems`. Counted only, no cap at 3.
- **AC (1587–1609):** armour is the first equipped gear with `acBase>0`, else 10. Add DEX (capped by `dexCap`), shield (`acBonus||2` while held), other gear `acBonus`, gift, Defense +1, cover, misc. Result is `baseAc`; `totalAc` adds +5 for the Shield spell; `acFormula` is the string.
- **HP:** `baseMaxHp` (stored `maxHp`), `effMaxHp` (halved at exhaustion 4), `maxHpRuleHp` (max die every level), `phbAvgHp` (1613–1623). Max HP itself is stored state, not derived.
- **Level flags:** `hasAlert` (lv≥14 or feat), `hasTough` (lv≥16 or feat), `hasEvasion` (9), `hasStudentOfWar` (11), `hasReliableTalent` (15), `hasElegantManeuver` (17).
- **Cloak:** `oilActive`, `cloakSuppressed`, `cloakSuppressReasons`, `cloakEffectiveOn` (1629–1638).
- **Carrying (1641–1660):** `coinCount`, `coinWt` (50 per lb), `totalGp`, `gearWt` (sum of `wt`, ignores qty), `bodyWt`, `effectiveBodyWt` (×10 petrified), `rawCarryWt`, `strCap` = STR×15, `bagEstWt`.
- **Movement (1650–1672):** `hasBoots`, `bootsMode`, `bootsFly` (alias `broomFly`), `walk` (30, 15 or 0), `fly`, `pegFly` (90), `moveMode`, `speedStr`, `immob`, `halved`.
- **Combat numbers:** `initBonus` = DEX + CHA + stone + 5 with Alert; `spellDc` = 8+PB+CHA; `spellAtk`.
- **Post-pass (1693–1705):** `initRm`, `percRm`, `passPerc/passIns/passInv` (10 + mod + rank×PB + stone ±5), `stealthBonus` (+10 with Pass without Trace).

**Not in `computeDerived`:** save totals, skill totals, attack bonuses and sneak dice. Each renderer and the glossary recompute them inline (3047, 3071, 3104, 1864–1872). `sneakDice` is stored state.

**`window.__CHADWICK_APP__` (4665–4671):** `getState()`, `computeDerived()`, `evaluateRollMods(ctx)`, `buildLiveLlmMarkdown()`, `buildDynamicGlossary()`. `scripts/verify_and_build.py` uses `buildDynamicGlossary` plus about 20 DOM ids (`svgAcNum`, `boxPassivePerc`, `lblInitMode`, `inpSpeed`, `inpMaxHp`, `.ck-tip.ck-locked`, `[data-cond=…]`, and others).

## 2. Rules enforced

**Roll modes and dice pool**
1. Modes are `normal`, `adv2`, `adv`, `disadv` (HTML 338–341). A manual mode is one more adv/dis reason, not an override (1724–1725).
2. Any advantage plus any disadvantage cancels to 1d20 (1772–1779).
3. Elven Accuracy: 3d20 only when there is final advantage, `kind==='attack'`, the attack's `elven` flag is set, and mode is not `adv2` (2578). The editor sets `elven` when stat is not STR or SAVE (4052). Everything else rolls 2d20.
4. Inspiration: advantage on the next attack, skill or save, spent automatically on that roll (1726, 2601).
5. Attack nat 20 is a crit, nat 1 is tagged; DC pass/fail is tagged when a DC is supplied (2612–2620).
6. Reliable Talent (lv≥15): a kept die below 10 becomes 10 on proficient skills, thieves' tools and trance tools (2582, 4412).
7. Bless adds +1d4 to attacks, saves and death saves (2595, 2568, 4327). Guidance adds +1d4 to the next check, then clears itself and its concentration (2596–2600).

**Attack modifiers (1729–1754)**
8. Advantage from: Hidden (removed after the attack roll, 2606), Steady Aim, Invisible condition or Greater Invisibility concentration, Target Adv, Prone ≤5' (melee).
9. Disadvantage from: Prone ≤5' (ranged), Prone >5' (ranged), Long Range (ranged), Squeezing, Prone, Frightened, Poisoned, Restrained (unless oil), Blinded (unless Blind Fighting and melee), exhaustion ≥3.
10. Dark/Fog ≤10': advantage with Blind Fighting on melee, otherwise adv and dis cancel. Dark/Fog >10': always cancels (1742–1746).
11. Underwater: disadvantage on every attack except id `atk-dag`, unless oil is active (1753).

**Sneak Attack (`canSneakAttack`, 1783–1791)**
12. Needs `atk.sneak`, the `+SA` toggle on, and no final disadvantage. Then one of: final advantage; `ally-5ft`; or `kind==='melee'` without `crowded-melee` (Rakish Audacity). Ranged attacks therefore need advantage or an ally.
13. The dice are added on the damage roll and `econ.sneak` is marked (2678–2680). Once per turn is tracked, not blocked.

**Critical hits (`rollAttackDamage`, 2624–2687)**
14. A crit comes from the dock button after a nat 20, a paired last roll, or the `critNext` toggle (2636).
15. Doubled: weapon die, Booming Blade/Green-Flame Blade on-hit dice, Sneak Attack, superiority die, Absorb Elements 1d6, and all dice of a custom formula.
16. Never doubled: flat modifiers, Booming Blade movement dice (2656, 4476), Mind Sliver (2662), Green-Flame splash (4480).

**Named features and items**
17. War Caster OA (`atk-oa`): marks Reaction (2607, 3277). Damage is 1d8+DEX+bonus + (tier−1)d8 + tier d8 movement, always included (2652–2656).
18. Riposte/Brace (`atk-bm`, lv≥11): spends a superiority die, marks Reaction, adds +1d8 (3282–3286).
19. Lucky (4490–4509): spends a point and adds a d20 to the pool. If the roll had disadvantage it takes the best of all three dice; otherwise the best of new and old. Reliable Talent is re-applied; nat 20 becomes a crit. Not offered after Clockwork or on isolated rolls.
20. Favored by the Gods: +2d4 on the last attack, save or death save; 1 per short rest (4484–4489).
21. Clockwork Amulet: when armed with a charge, the next attack is a flat 10 + bonus (+Bless). Disadvantage is remembered so Sneak Attack stays blocked; no Lucky (2565–2573).
22. Cloak of Displacement:
    - Suppressed by grappled, restrained, incapacitated, paralyzed, petrified, stunned, unconscious (oil exempts paralyzed and restrained) or exhaustion ≥5 (1630–1638).
    - Adding any of those conditions sets `cloakOn=false` (2980).
    - Taking damage from the HP buttons sets it off (4270).
    - New Turn, Short Rest and Long Rest turn it back on if not suppressed (4429, 4523, 4542).
23. Sentinel Shield: while `shieldHeld`, advantage on Initiative and Perception, +5 passive Perception, +2 AC (1693, 1697, 3072, 4389).
24. Shield doffing: toggle at 2722. The longbow only shows a reminder toast and is not blocked (3131).
25. Ring of Spell Storing: `spendAnySlot` spends the Ring first (1 level per cast), then a Sorcerer slot. In Silence, Sorcerer-slot spells other than Absorb Elements are refused (3263–3273). Mind Sliver is blocked in Silence (2661).
26. Raven Queen: spends a use, marks Bonus Action, sets Resist (4348). Second Wind: 1d10 + fighter level, marks Bonus Action (4288).
27. Oil of Slipperiness: ticking the consumable adds the `oil-fom` state (3823). It refuses adding Paralyzed or Restrained (2978) and removes their penalties and the underwater penalty.
28. Alert refuses the Surprised condition (2977).
29. Antitoxin on gives advantage on the Poison save button (4258). Fey Ancestry and War Caster buttons force advantage (4250–4256).

**Conditions (15 in the table, 1221–1237)**
30. Mechanical effects:

| Condition | Effect in engine |
|---|---|
| Prone, Frightened, Poisoned | Attack disadvantage; Frightened and Poisoned also give check disadvantage (1748–1750, 1760–1761) |
| Restrained | Attack and DEX-save disadvantage, speed 0, Cloak suppressed |
| Blinded | Attack disadvantage (unless Blind Fighting and melee); Perception disadvantage unless Blind Fighting (1752, 1758) |
| Invisible | Attack advantage |
| Grappled | Speed 0, Cloak suppressed |
| Incapacitated | Speed 0, Cloak suppressed, concentration dropped |
| Paralyzed, Stunned, Petrified, Unconscious | As Incapacitated, plus auto-fail STR/DEX saves (2556–2561) |
| Petrified | Also body weight ×10 and boots fly 0 (1648, 1655) |
| Surprised, Charmed, Deafened | Text only |

**Other states**
31. Exhaustion (1612, 1636, 1662–1663, 1754, 1762, 1767, 1769): 1 check disadvantage (including Initiative); 2 half speed; 3 attack, save and death-save disadvantage; 4 half max HP; 5 speed 0 and Cloak off; 6 label only.
32. Cover +2/+5 applies to AC and DEX saves (1595, 3046).
33. Dodging gives DEX-save advantage and marks Action. Squeezing gives DEX-save disadvantage. Light Obscurement gives Perception disadvantage. Mounted and Pegasus move mode are kept in sync (2946–2950, 4237).
34. Concentration options (HTML 636–643):
    - `bless`, `guidance`, `greater-invis` and `pass-without-trace` have mechanical effects; `wall-of-force` and `ring` are labels.
    - Damage prompts a save at DC max(10, ⌊dmg/2⌋) (4272–4276); the save rolls with advantage (4280).
    - Keep or drop is a manual button; incapacitating conditions drop it automatically (2981).
35. Damage buttons: ½ and ¼ floor at each step; temp HP is spent first; Death Ward turns 0 HP into 1 (4263–4270).
36. Pegasus: the save uses `isolated:true`, so no modes, conditions, Bless, Lucky or Favored (1713, 4462). Hooves is a plain d20+6 with 2d6+4 (4458). Its AC shows 17 whenever `combat.shield` is on (2920).
37. Death saves (4319–4346): bonus is stone + gift; 2 dice at most; nat 20 gives 1 HP and clears pips; nat 1 gives 2 failures; 10 or more is a success.
38. Hit dice: spend per die type, heal max(1, roll+CON) (4298–4313).
39. Short Rest: refills `rest:'short'` trackers and does a New-Turn reset (4519).
40. Long Rest (4528–4546):
    - Leftover Sorcerer slots go into the Ring.
    - Hit dice recover ⌊level/2⌋, largest first.
    - Exhaustion −1; HP full; death saves cleared.
    - All short and long trackers refill.
    - States cleared except oil; target states cleared; concentration, Shield, Resist and Absorb cleared.
41. Turn tracking: there is no round counter. `econ {action, ba, reaction, sneak}` chips are set automatically by rolls and casts and can be toggled by hand (4424). New Turn (4425–4432, key `N`) resets econ, Shield, Resist, Steady Aim, Dodging and `speedOverride`, and re-enables the Cloak.

## 3. Fragile couplings

- **Attack ids drive the maths.** `atk-bb`, `atk-gfb`, `atk-oa`, `atk-bm`, `atk-ms`, `atk-bow`, `atk-dag` are special-cased in 1817–1823, 1830–1836, 1844–1849, 2646–2670, 1753, 2570, 2607, 3131. For these the stored `dmg` string is ignored, so editing it changes nothing.
- **Attack array index.** `data-atk-hit/dmg/ed/del="${i}"` (3115–3118) and tooltip keys `atkh-i`/`atkd-i` (2330, 2345). Fallback `state.attacks[0]` (3238, 3281, 3285). Riposte is inserted with `splice(3,0,…)` (3708).
- **Gear by name substring.** `inferGearCk` (1406–1421) maps "ring", "stone", "cloak", "shield", "boot" to specific items, so an "Earring" becomes the Ring. Armour is the first item with `acBase>0`. Migration falls back to `DEFAULT_GEAR[idx]` (1482).
- **Ids elsewhere.** Consumables `cs-dw1/dw2/peg/inv/oil/sup` (3812–3827); features `f-sw`, `f-ftr` and seven auto ids (3716); feats `ft-alert`, `ft-tough`.
- **Names.** Skills by name (`Perception`, `Insight`, `Investigation`, `Stealth`, `Deception`) and rows by index. Spells by substring "shield"/"absorb"/"bless" (3549–3552, 3266, 4556). Tool ability by substring (1793).
- **Counts parsed from free text.** Scrolls (3584), bag supplies (3595), "Reserve Wealth:" line (3573), hit-dice strings (4181).
- **Fixed keys and sizes.** Tracker keys, with `data-trk` split on `-` (3172). Receipts hard-code `/5`, `/2`, `/3` (2504, 4374). `hdCur/hdMax` only hold d8/d10/d6. Death saves are arrays of 3.
- **Level-gated flags** ignore the feats list (1615–1620).
- **DOM ids used inside the engine:** `rollDock`, `rollTotal`, `rollTitle`, `rollDetail`, `rollTag`, `btnDockDmg`, `btnDockBbMove`, `btnDockGfbSplash`, `btnRollFavored`, `btnRollLucky`, `inpDmReceipt`, `rollLogPanel`, `ckTooltipLayer`, `concAlert`, `hpDelta`, `embedded-character-data`.
- `lastRoll` and `rollLog` are in memory only.

## 4. Level 7–17

- **Data:** `ROADMAP_LEVELS` (1315–1327), one row per level: `{lv, cls, hp, hd, hdMax{d8,d10,d6}, sa, dex, exp, desc}`.
- **Trigger:** the roadmap Apply button (3774) or the settings level field (4613). A level outside 7–17 only changes `level` and the Raven Queen maximum.
- **`applyLevelPreset` (3669–3749) sets:**
  - `level`, `classLevel`, `xp` label.
  - `maxHp` = row.hp + (CON mod − 2)×lv.
  - Hit-dice pools (reset to full), `sneakDice`.
  - DEX to 20 at lv≥12 and back to row.dex below that.
  - Thieves' tools and Deception expertise (`exp`).
  - Feats Alert (lv≥14) and Tough (lv≥16), inserted before the gift.
  - Raven Queen uses = PB; Second Wind label.
  - Trackers `surge` (lv≥10) and `bm` (lv≥11); the `atk-bm` attack is added or removed.
  - Seven auto features re-created: Evasion 9, Action Surge 10, Battle Master and Student of War 11, Panache 13, Reliable Talent 15, Elegant Maneuver 17. `f-sw` and `f-ftr` are relabelled.
- Going down a level works. Migration re-adds the `surge` and `bm` trackers by level (1463–1468).
- Row values:

| Lv | HP | Sneak dice | Note |
|---|---|---|---|
| 7 | 70 | 3 | |
| 8 | 80 | 3 | Expertise |
| 9 | 90 | 4 | |
| 10 | 102 | 4 | Fighter 2 |
| 11 | 114 | 4 | Fighter 3 |
| 12 | 124 | 4 | DEX 20 |
| 13 | 134 | 5 | |
| 14 | 144 | 5 | Alert |
| 15 | 154 | 6 | |
| 16 | 196 | 6 | Tough |
| 17 | 208 | 7 | |

## 5. Glossary (1858–2277)

**80 keys**, each `{title, tag, plain, raw}`. The whole object is rebuilt from `(state, derived)` on every tooltip open and every search (2295–2296, 4594).

- **Items (15):** serpent-scale, stone-good-luck, cloak-displacement, ring-spell-storing, sentinel-shield, rapier-plus-1, shadow-step-boots, bag-of-holding, masque-charm, shiftweave, pouch-thieves, clockwork-amulet, longbow-steady, silvered-dagger, spell-scrolls.
- **Consumables and summons (7):** pegasus-steed, death-ward, wall-of-force, greater-restoration-tat, potion-invulnerability, potion-superior-healing, oil-slipperiness.
- **Features, feats, race (28):** blessing-protection, rewarded-bg, shadar-kai-race, multiclass-breakdown, blind-fighting, second-wind, war-caster, elven-accuracy, resilient-wis, lucky-feat, favored-by-gods, sorc-slots, sneak-attack, fancy-footwork, steady-aim, uncanny-dodge, raven-queen, fey-ancestry, trance, evasion, action-surge, battle-master, student-of-war, panache, alert-feat, reliable-talent, tough-feat, elegant-maneuver.
- **Spells (7):** booming-blade, green-flame-blade, guidance-cantrip, mind-sliver, shield-spell, absorb-elements, bless.
- **Rules (19):** adv-modes, cover-rules, exhaustion-rules, save-stack, ac-shield, attunement-3, inspiration-rule, prof-bonus, passive-senses, initiative-breakdown, hp-breakdown, quarter-damage, hit-dice, death-saves, turn-economy, spellcasting-stats, concentration, opportunity-attack, critical-hit.
- **Other (4):** alignment-law, ck-help, prof-lang, dm-state-help.
- **Conditions:** none among the 80. The 15 conditions, 12 self states and 6 target states are separate tables (1198–1237).

**Entries built outside the glossary** (`resolveCk`, 2294–2385): abilities, saves, skills and thieves' tools, attack hit, attack damage, conditions and states. Keys are `ab-`, `cond-`, `st-`, `tst-`, `atkh-i`, `atkd-i`, or the skill/save name (2284–2292).

**`{{key|label}}`:** `parseCk` (1556) turns it into `<span class="ck-term" tabindex="0" data-ck="key">label</span>`. Keys match `[a-z0-9-]`; labels cannot contain `}`. It is used in glossary text, gear notes, feature `labelCk`, combos and the roadmap. Tooltip `title` and `tag` are inserted unescaped (2422).

**Nesting:** a term inside `.ck-tip` opens at parent depth +1, capped at depth 3 (four levels) (2450). `ckStack` is indexed by depth; opening at depth d closes d and deeper (2415). Depth 0 sits below the trigger, deeper tips to the right, clamped to the viewport (2431–2437).

**Hover, lock, close:**
- Opens after 140 ms, or 320 ms on selects, skill and save rows and attack buttons (2453).
- Locks after 480 ms, on Pin, or on clicking a `span.ck-term` (2438–2439, 2478).
- An unlocked tip closes 280 ms after the pointer leaves it or its trigger (2442, 2461).
- Hover never replaces a locked tip at the same depth (2407, 2451).
- Mousedown or click outside, or a select change, closes all (2463–2480). × closes that depth and deeper.
- Escape closes tips, modals and the roll dock (4645).
- Keyboard focus on a term opens it (2470).

**Touch:** there are no touch or pointer handlers. Tapping a `span.ck-term` opens it locked through the click handler. Tooltips on buttons, chips and rows have only `mouseover`; a tap also fires the control's action (inferred).

## 6. Roll dock (HTML 990–1032; `showRoll`, 2515–2552)

**Shows:** total, title, coloured tag, detail (kept die in brackets, discarded dice struck through, each bonus part).

**Contextual buttons:**
- Roll Damage, or "Roll CRIT 2× Dmg!" after an attack.
- "+Nd8 Moved!" after Booming Blade damage.
- Splash after Green-Flame Blade damage.
- "+2d4 Favored" and "Lucky d20", shown only if a charge is left and the roll is eligible.

**Also:** dice pad (d4 to d100, hit die, two potions); log of the last 18 rolls; a read-only "DM Paste" field refreshed on every roll.

**Copy for DM** (`buildRollReceipt`, 2500–2508) produces one line with HTML stripped:
- Normal roll: `[ROLL] <title>: <total> (<detail> · <tag>) [HP x/y+thp · AC n (+cov) Cloak ON/OFF · Exh n · Ring n/5 · Sorc n/2]`.
- Damage paired with its attack roll: `[ROLL] <attack>: N to hit (…) -> X dmg (…) [status]`.
- Copying uses `execCommand('copy')` first, then `navigator.clipboard` (3992–4003).
- "DM State" is a separate `[STATE]` line (4359–4378).

**Damage parsing** (`parseCustomDmgFormula`, 1801–1813), used only for attacks without a built-in id:
- Every `[±]N d M` becomes a dice term.
- Remaining signed integers sum to the flat bonus.
- Words such as "Fire" are ignored.
- No dice found: defaults to 1d8.
- The ability modifier is added only when the formula has neither dice nor a signed flat.
- An unsigned bare number is ignored.

**Custom attacks** (editor 4038–4056): name, stat, kind, magic bonus, formula, note, sneak flag.
- To hit is ability mod + PB + bonus, always proficient (3132).
- Stat `SAVE` skips the d20 and rolls damage (3130).
- All parsed dice double on a crit; Sneak Attack and Absorb Elements follow the normal rules.

## 7. Not strict 2014 rules, or internally inconsistent

1. **Max HP uses the maximum hit die at every level** (70 at lv 7; fixed-average would be 51). PHB p.15 gives the maximum at 1st level only. It is labelled "Solo Max-HP" (2018). High confidence that this is a house rule.
2. **Steady Aim persists until New Turn**, so it gives advantage on every attack, including an off-turn OA (1733, 4428). TCoE p.62: next attack roll on the current turn. High.
3. **Incapacitated sets speed 0** (1632, 1662). PHB p.290: only actions and reactions are lost. High.
4. **Oil blocks all Paralyzed and Restrained** (2978). Freedom of Movement (PHB p.244) covers spells and magical effects, and nonmagical restraints cost 5 ft of movement to escape. Medium-high.
5. **Underwater disadvantage hits spell attacks** (`!atkRef`, 1753). PHB p.198 covers weapon attacks only. The automatic miss beyond normal range is absent. Medium-high.
6. **Ranged attack at a prone target within 5 ft gets flat disadvantage** (1738). By PHB p.292 and p.195 that is advantage (attacker within 5 ft) against disadvantage (ranged in melee), which cancels. The ranged-in-melee rule itself is not modelled. Medium-high.
7. **The Cloak "speed 0" rule is uneven.** Grappled suppresses it; Steady Aim (also speed 0) does not. DMG p.158 says "incapacitated, restrained, or otherwise unable to move", so grappled is an interpretation. Death Ward triggering skips the Cloak-off-on-damage step (`else if`, 4269–4270). Medium.
8. **Sneak Attack is not limited to once per turn**; the chip is only set (2680). PHB p.96. High that it is unenforced.
9. **Rakish Audacity uses `kind==='melee'` and a manual chip.** XGtE p.47 says "no other creatures within 5 feet of you", which would include the Pegasus when mounted; the engine does not link them. The dagger exists only as `kind:'ranged'`, so a melee dagger stab cannot use solo Sneak Attack, although the tooltip at 1214 lists "Dagger melee". Medium.
10. **OA damage always includes the Booming Blade movement dice** (2656). TCoE p.106 applies them only if the target then willingly moves 5 ft or more. Medium.
11. **One `combat.resist` flag serves Raven Queen (one turn) and Potion of Invulnerability (one minute).** New Turn clears both (4427, 3822). High.
12. **Lucky and Favored on a death save change the total but not the pips** already marked (4335–4345, 4484–4509). High.
13. **Clockwork attack path returns early**: Hidden is not removed and Inspiration is not spent (2565–2573). High.
14. **Ring casts always cost 1 level** (3264), so a stored 4th-level spell is under-charged. The Clockwork and Masque trackers recharge on Long Rest, not dawn or sunset. Medium.
15. **The Pegasus shares Shield without being mounted** (2920); Find Greater Steed (XGtE p.156) requires being mounted. The isolated Pegasus save ignores Bless, although the Bless tooltip says it is covered (2163). Medium.
16. **Long Rest keeps temp HP, Death Ward and antitoxin and clears no conditions.** PHB p.198: temp HP end on a long rest. The hit-die minimum heal is 1 where PHB p.186 says 0. Low-medium.
17. **Inspiration is spent automatically** even when the roll already has advantage (PHB p.125 makes it a choice). It does not apply to death saves. Low.
18. **Blind Fighting removes every Blinded penalty on Perception** at any range (1758). TCoE p.41 gives 10 ft of blindsight. Medium.

**Lines read:** 990–1049 and 1140–4678 in full. Lines 1–989 and 1050–1139 (CSS and page markup) were searched by pattern only, not read end to end.