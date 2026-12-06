# Chadwick sheet: owned things and data model (index.html)

Line numbers are `index.html` unless noted. "Inferred" marks my own reading or arithmetic.

## 1. State schema (`makeDefaultState()`, 1329–1404)

| Key | Shape | Line | Editor |
|---|---|---|---|
| `_schemaVersion`, `_updatedAt`, `theme` | scalars | 1331–1333 | — |
| `charName`, `classLevel`, `background`, `playerName`, `race`, `alignment`, `xp`, `spellClass` | strings | 1334–1341 | text inputs |
| `level`, `sneakDice`, `styleMode`, `acMisc`, `luckstone` | scalars | 1342 | settings modal |
| `bootsMode`, `moveMode`, `shieldHeld`, `speedOverride`, `bodyWt`, `inspiration` | scalars | 1343–1345 | toggles |
| `abilities`, `saveProf` | 6-key objects | 1346–1347 | inputs / bubbles |
| `skills` | `[{name, stat, rank}]` ×18 | 1348 (1155) | rank cycle only |
| `thievesRank`, `trance1`, `trance2`, `profLang`, `speed` | number, strings; `profLang` is one 4-line string | 1349–1353 | inputs |
| `hp`, `maxHp`, `temp`, `deathWard`, `hdMax`, `hdCur`, `hitDiceTotal`, `hitDiceCur`, `dsSuccess`, `dsFailure` | scalars / `{d8,d10,d6}` / bool[3] | 1354–1358 | inputs |
| `coins` | `{CP,SP,EP,GP,PP}` | 1359 | 5 number inputs |
| `attacks` | `[{id,name,stat,bonus,dmg,sneak,elven,kind,ck,note}]` | 1360 (1254) | **CRUD** (4038) |
| `combatNotes` | string | 1361 | textarea |
| `gear` | `[{id,qty,ck,name,wt,attuned,equipped,acBase,dexCap,acBonus,note}]` | 1362 (1263) | **CRUD** (4058; `dexCap` not editable; `ck` re-inferred from name, 4077) |
| `feats` | `[{id,ck,name,src,desc}]` | 1363 (1276) | **CRUD** (4083) |
| `consumables` | `[{id,ck,used,name,note}]` (no qty, weight or location) | 1364 (1284) | **CRUD** (4137) + used checkbox |
| `supplies` | `{healPot,antitoxin,silverArrows,holyWater,antitoxinOn}` | 1365 | buttons; also regex-parsed from bag text (3592) |
| `scrolls` | `{shield,absorb,bless}` | 1366 | cast/scribe buttons; parsed from text (3581) |
| `rodSegments`, `acqRole`, `acqHq` | int[7], strings | 1367–1369 | — |
| `bagHolding`, `ringSpells`, `scrollStock` | free-text strings | 1370–1372 | textareas |
| `personality`, `ideals`, `bonds`, `flaws`, `backstory`, `sessionNotes` | strings | 1373–1382 | textareas |
| `features` | `[{id,name,labelCk,src,ck,brief,raw}]` | 1377 (1295) | **CRUD** (4096; saving clears `labelCk`) |
| `cantrips` | `[{id,name,ck,meta,raw}]` | 1378 (1302) | **CRUD** (4110) |
| `spellsLv1` | `[{id,name,ck,meta,brief,raw}]` | 1379 (1309) | **CRUD** (4123) |
| `details` | `{age,height,weight,eyes,skin,hair}` | 1380 | inputs; `weight` overwritten each render (2800) |
| `pegasus` | `{hp,maxHp,open}` | 1383 | HP input only |
| `combat` | `{econ, conditions[], states[], targetStates[], cover, exhaustion, rollMode, conc, cloakOn, resist, shield, absorb, sneak, guidance, critNext, clockwork}` | 1384–1392 | chips |
| `trackers` | fixed-key object of `{label,ck,cur,max,rest}` | 1393–1402 | pips only, no CRUD; migration keeps only default keys plus `surge`/`bm` (1458–1468) |

## 2. Every physical item

"Worn" means a `state.gear` row with `equipped:true` under the card "Worn Magic Items" (724). No item has a body-slot field.

| Item | Qty | Weight stated | Where it is | Stored as | Repeated at |
|---|---|---|---|---|---|
| Cloak of Displacement | 1 | 1 lb | worn, attuned | `gear` g-cloak (1264) | `combat.cloakOn` 1391; HUD 330; chip 645; armor card 2714; glossary 1931; combo 3345; export 3940, 3962 |
| Ring of Spell Storing | 1 | 0 lb | worn, attuned | `gear` g-ring (1265) | tracker `ring` 1395; `ringSpells` 1371; `spellClass` "+ Ring (5)" 1341; spell page 875; glossary 1936; "/5" literals 2504, 3264, 4547; export 3960 |
| Stone of Good Luck | 1 | 0 lb | on person, attuned | `gear` g-stone (1266) | `luckstone` flag 1342; settings 1117; glossary 1916; drawer 468 |
| Serpent Scale Armor | 1 | 45 lb | worn | `gear` g-armor, `acBase:14` (1267) | armor card 2706; glossary 1911 ("Weight: 45 lb" literal 1914); 1193; `sessionNotes` 1382 |
| Sentinel Shield | 1 | 6 lb | held (toggle) | `gear` g-shield, `acBonus:2` (1268) | `shieldHeld` 1344; armor card 2710; glossary 1941; export 3940 |
| +1 Rapier | 1 | 2 lb | held (inferred; row says equipped) | `gear` g-rapier (1269) | attack rows atk-bb, atk-gfb, atk-oa with `bonus:1` (1255–1257); cantrip meta "S,M (Rapier)" 1303–1304; glossary 1946; "+1" literals 1860, 1862, 2173, 2223, 3243, 3292 |
| Shadow-Step Boots | 1 | 2 lb | worn | `gear` g-boots (1270) | `bootsMode`/`moveMode` 1343; SVG 1239; flight card 675–693; glossary 1951 (tag "2 lb"); export 3941 ("2 lb" literal); `sessionNotes` 1382 |
| Bag of Holding (Campaign) | 1 | 15 lb | worn/carried | `gear` g-bag (1271) | `bagHolding` 1370; glossary 1956; gauge 702; label 949; export 3966 |
| Clockwork Amulet | 1 | not stated (shares 3 lb row) | worn | part of `gear` g-comm (1272) | tracker `clockwork` 1400; `combat.clockwork` 1391; button 658; glossary 2171 |
| Masque Charm | 1 | not stated (same row) | worn | part of g-comm | tracker `masque` 1401; glossary 1961 |
| Shiftweave | 1 | not stated (same row) | worn | part of g-comm | glossary 1966 |
| Component Pouch | 1 | not stated (shares 2 lb row; glossary says pouch alone is 2 lb, 1973) | belt | part of `gear` g-pouch (1273) | glossary 1971 |
| Thieves' Tools | 1 | not stated (same row) | belt | part of g-pouch | `thievesRank` 1349; row 498–502; `profLang` 1352 |
| Tattoo: Find Greater Steed | 1 | not stated | tattoo on skin (inferred from name) | `consumables` cs-peg (1285) | `pegasus` 1383; glossary 2176; opens Pegasus panel 3821 |
| Tattoo: Wall of Force | 1 | not stated | tattoo | cs-wof (1286) | conc option 640; glossary 2186; combo 3389 |
| Tattoo: Death Ward #1 | 1 | not stated | tattoo | cs-dw1 (1287) | `deathWard` 1354; chip 603; glossary 2181 |
| Tattoo: Death Ward #2 | 1 | not stated | tattoo | cs-dw2 (1288) | same |
| Tattoo: Greater Restoration | 1 | not stated | tattoo | cs-gr (1289) | glossary 2191; 1235, 1894 |
| Potion of Invulnerability | 1 | not stated | not stated | cs-inv (1290) | sets `combat.resist` 3822; glossary 2196 |
| Potion of Superior Healing | 1 | not stated | not stated | cs-sup (1291) | Drink button 3812; dice pad 1029; glossary 2201 |
| Oil of Slipperiness | 1 | not stated | not stated | cs-oil (1292) | state `oil-fom` 1209, 3823; glossary 2206 |
| Potion of Healing | 15 | not stated (0.5 each in formula 1660) | Bag | text in `bagHolding` + `supplies.healPot` | buttons 595, 3638; dice pad 1028 |
| Antitoxin | 10 | not stated (0.25 each, 1660) | Bag | text + `supplies.antitoxin` | button 3639; Poison save 461 |
| Holy Water | 6 | not stated (1 each, 1660) | Bag | text + `supplies.holyWater` | button 3640 |
| Longbow | 1 | not stated | Bag | text only | attack atk-bow "Longbow (Silvered, 150/600)" 1259; glossary 2141; combo 3323 |
| Silvered Arrows | 20 | not stated (0.05 each, 1660) | Bag | text + `supplies.silverArrows` | counter 3642–3645; not decremented by bow rolls |
| Arrows | 40 | not stated | Bag | text only | — |
| Silvered Dagger | 2 | not stated | Bag | text only | attack atk-dag (singular) 1260; glossary 2146; state 1208 |
| Disguise Kit | 1 | not stated | Bag | text only ("Disguise, Forgery, Herbalism & Poisoner's Kits") | `profLang` 1352 |
| Forgery Kit | 1 | not stated | Bag | text only | `profLang` 1352 |
| Herbalism Kit | 1 | not stated | Bag | text only | `trance1` 1350; preset 508 |
| Poisoner's Kit | 1 | not stated | Bag | text only | `trance2` 1351; preset 508 |
| Silk Rope 100' | 1 | not stated | Bag | text only | — |
| Grappling Hook, Crowbar, Steel Mirror, Ball Bearings, Fine Clothes | 1 each | not stated | Bag | text only, one line | — |
| Spell Scroll: Shield | 6 | not stated | "Bag of Holding" per header 887 | `scrolls.shield` + `scrollStock` 1372 | quick bar 3477; export 3961 |
| Spell Scroll: Absorb Elements | 4 | not stated | same | `scrolls.absorb` + text | same |
| Spell Scroll: Bless | 2 | not stated | same | `scrolls.bless` + text | same |
| Platinum | 150 | 3.5 lb for all 175 coins (computed) | Bag ("Reserve Wealth") | `coins.PP` 1359 + text in `bagHolding` line 5 | inputs 716–720; 710; export 3963 |
| Gold | 25 | (above) | Bag | `coins.GP` + same text | same |
| Riding Horse | 1 | n/a | stabled in Waterdeep | text inside `bagHolding` (1370); re-inserted by literal at 3574 | — |

Proficiencies with no owned item: Gaming Set (1352) and the trance presets Navigator's, Tinker's, Calligrapher's, Cartographer's, Carpenter's, Smith's (508–511).

## 3. Bundled entries

- Gear `'Clockwork Amulet + Masque + Shiftweave'` (1272): three common magic items.
- Gear `"Component Pouch + Thieves' Tools"` (1273): two items.
- `bagHolding` (1370): about 20 item types, coins and the horse in five bullet lines, e.g. `"• 6× Holy Water · Longbow + 20 Silvered Arrows + 40 Arrows"`.
- `scrollStock` (1372) and `ringSpells` (1371). The latter also holds a plan, not contents: `"[Waterdeep Upgrade Slot: Greater Invisibility (4th) + Shield (1st)]"`.
- Feature `'Divine Magic (Law) & Favored by Gods'` (1296): Divine Magic bonus spell (Bless), Sorcerer CON/CHA save proficiencies, Favored by the Gods.
- Feature `"Blind Fighting (10') & Second Wind"` (1297): fighting style and Second Wind.
- Feature `'Swashbuckler 5 (SA 3d6, Footwork, Uncanny)'` (1298): Sneak Attack, Cunning Action, Steady Aim, Fancy Footwork, Rakish Audacity, Uncanny Dodge. Expertise and Thieves' Cant have no row.
- Feature `'Shadar-kai: Raven Queen & 4-hr Trance'` (1299): Blessing of the Raven Queen, Necrotic Resistance, Fey Ancestry, Trance. Darkvision and Perception proficiency appear only in glossary 1988.
- Feat names carrying extras: `'Elven Accuracy (+1 DEX)'`, `'Resilient: Wisdom (+1 WIS)'`, `'Lucky (3 / Long Rest)'` (1277–1279). `'Blessing of Protection'` (a gift) sits in `feats` (1281).
- Header strings: `background: 'Rewarded (Lucky)'`, `xp: 'Lv 7 · Blessing of Protection'`, `spellClass: 'Divine Soul Sorcerer 1 (Law) + Ring (5)'` (1336–1341).
- Attack names: `'+1 Rapier + Boom. Blade'`, `'+1 Rapier + Green-Flame'`, `'War Caster OA (Boom. Blade)'`, `'Longbow (Silvered, 150/600)'`, `"Mind Sliver (V-only, 60')"` (1255–1260): weapon plus cantrip, feat, ammunition or range.
- Tracker labels embed size and recharge: `"Raven Queen (30' + Resist · LR)"`, `'Second Wind (1d10+1 · SR)'`, `'Ring Spell Levels (5 Max)'` (1394–1401).
- Spell `'Bless (Law Free)'` (1312); consumable `'Spellwrought Tattoo: Wall of Force (Rare, 5th-lv)'` (1286); Death Ward as two rows instead of qty 2.
- `profLang` (1352): armor, weapons, tools, senses and languages in one string.
- `sessionNotes` (1382): six DM rulings in one string.

## 4. Weight and capacity

- **Worn weight 76**: computed as the sum of `gear[].wt` (1645). It ignores `qty` and `equipped`. Shown at 2751, 2762, 2803, 1953, 1958, 2301, 3309, 3962.
- **Cap 120**: computed, `STR × 15` (1649).
- **"266 lb w/ gear"**: computed, `bodyWt + gearWt` (1653), and written into `state.details.weight` on every render (2800). Literal copies: default 1380, placeholder 928, CLAUDE.md line 12, test assert `verify_and_build.py` line 75.
- **Coin weight 3.5**: computed, coin count ÷ 50 (1642–1643).
- **Bag ~65.5 / 500**: semi-computed (1660): `45 + healPot×0.5 + antitoxin×0.25 + holyWater×1 + silverArrows×0.05 + coinWt` = 45 + 7.5 + 2.5 + 6 + 1 + 3.5. The `45` is a hardcoded lump for every other bag item.
- Static HTML defaults at 682, 698–703, 709–710 are overwritten on render.

Numbers that will not update if an item moves or changes:
- The `45` lump: adding, removing or moving bow, arrows, daggers, kits, rope and the rest changes nothing.
- Bag cap `500` (1957, 2760, 2765, 3966, 949) and "15 lb" (1958, 2301, 3966, 949, note 1271).
- Per-unit weights 0.5 / 0.25 / 1 / 0.05 (1660).
- Glossary weights "45 lb" (1914), "2 lb" (1949, 1952, 1973) and export "2 lb" (3941).
- Scrolls and the 8 consumables have no weight anywhere.
- Coins always count toward the Bag, never toward worn weight, though the coin inputs sit in the worn card.
- The coin line in `bagHolding` is rewritten by regex only on coin edit or scribe (3573–3574, 4198, 4560). Editing that text does not update `coins`, and deleting "Reserve Wealth:" stops the sync silently.
- Pegasus 59 HP (1285, 761, 2178, 4457) while `pegasus.maxHp` exists.
- Tracker maxima as literals: "/5" (2504, 3264, 4547), "/2" (2504, 3270), "/3" (4374, 4504), "/1" (2077, 4374).

## 5. Non-physical things

**Feats** (`state.feats`, 1277–1281)
- Elven Accuracy (+1 DEX): Free Feat 1.
- Resilient: Wisdom (+1 WIS): Free Feat 2.
- Lucky: Rewarded background.
- War Caster: Rogue 4 ASI.
- Auto-added by `applyLevelPreset`: Alert at Lv 14, Tough at Lv 16 (3694–3695).

**Gift and background**
- Blessing of Protection: `feats` ft-gift, `xp` string, and hardcoded `gift = 1` (1582).
- Rewarded: `background` string; glossary 1981.

**Class features** (`state.features`, 1296–1298)
- Divine Soul 1: Divine Magic (Law), Favored by the Gods.
- Fighter 1: Blind Fighting, Second Wind.
- Rogue 5: Sneak Attack 3d6 (also `sneakDice` 1342), Cunning Action, Steady Aim, Fancy Footwork, Rakish Audacity, Uncanny Dodge.
- Auto-added later (3737–3745): Evasion, Action Surge, Battle Master, Student of War, Panache, Reliable Talent, Elegant Maneuver.

**Racial traits** (Shadar-kai, MPMM p. 31; `features` f-sk 1299 and glossary 1986–1990, 2111–2120)
- Blessing of the Raven Queen, Necrotic Resistance, Fey Ancestry, 4-hr Trance with 2 floating proficiencies (`trance1`/`trance2`), Darkvision 60', Perception proficiency.

**Cantrips** (`state.cantrips`, 1303–1306): Booming Blade, Green-Flame Blade, Guidance, Mind Sliver.

**Levelled spells** (`state.spellsLv1`, 1310–1312): Shield, Absorb Elements, Bless. No list exists for other levels.

**Ring of Spell Storing contents** (`ringSpells` free text, 1371): 3× Shield, 1× Absorb Elements, 1× Bless = 5 levels. Not linked to the `ring` tracker.

**Trackers** (1394–1401)

| Name | Max | `rest` |
|---|---|---|
| Sorc Slots (1st) | 2 | long |
| Ring Spell Levels | 5 | manual |
| Lucky | 3 | long |
| Raven Queen | 3 (= PB) | long |
| Favored by Gods | 1 | short |
| Second Wind | 1 | short |
| Clockwork Amulet | 1 | long |
| Masque Charm | 1 | long |
| Action Surge (Lv 10+) | 1 | short (1464) |
| Superiority Dice (Lv 11+) | 4 | short (1467) |

**Pegasus**
- State is only `{hp:59, maxHp:59, open}` (1383).
- Everything else is literal text: AC 12 / 17 with shared Shield, Walk 60' / Fly 90', INT 10, saves DEX +4, WIS +4, CHA +3, telepathy (2178); Hooves +6, 2d6+4 (764, 4458–4460); one "DEX/WIS Save +4" button (765).
- Source is the Find Greater Steed tattoo (cs-peg). The move chip (688) and the "Mounted" state work whether or not the tattoo is used.

## 6. Wrong, inconsistent or duplicated

1. **Swashbuckler row disagrees with itself** (1298): `name: 'Swashbuckler 5 (SA 3d6, Footwork, Uncanny)'` vs `labelCk: '…({{sneak-attack|SA 3d6}}, {{steady-aim|Steady Aim}}, {{uncanny-dodge|Uncanny}})'`.
2. **Recharge mismatch**: `'Masque Charm (1/Sunset)'` and glossary `'Common · 1/Dawn'` (2172) both have `rest: 'long'` (1400–1401), so the Long Rest button refills them (4540).
3. **Weapons are in the Bag but used as ready**: bag text `"Longbow + 20 Silvered Arrows … 2× Silvered Daggers"` (1370) and glossary `'Retrieving an item costs 1 Action'` (1959), vs dagger `'Draw & throw 1-handed while keeping Sentinel Shield strapped!'` (2148).
4. **"Silvered" attached to the wrong thing**: `'Longbow (Silvered, 150/600)'` (1259) and `'Silvered Longbow'` (2142), vs the bag where only the arrows are silvered.
5. **Scroll location**: header `'Scribed Scrolls (Bag of Holding)'` (887) vs `'Keep 1–2 scrolls on your belt pouch'` (2169). Scrolls are absent from `bagHolding` and from bag weight.
6. **Pouch weight**: gear row `"Component Pouch + Thieves' Tools"` = 2 lb (1273) vs glossary `'Component Pouch (2 lb)'` (1973), leaving 0 lb for the tools.
7. **Duplicated flags**:
   - `luckstone` (1342) vs `gear.attuned` on the stone; synced one way only (4628–4632).
   - `shieldHeld` (1344) vs `gear.equipped` on the shield.
   - `deathWard` vs two tattoo rows.
   - `coins` vs the coin text in `bagHolding`.
   - `supplies` and `scrolls` counters vs their text, kept in step by regex (3581–3617).
8. **Feat and gift rows are decorative**:
   - `gift = 1` is a constant (1582) and export hardcodes "Gift: Blessing of Protection" (3938), so deleting the row changes nothing.
   - The ability bonuses in the Elven Accuracy and Resilient names are not linked to `abilities`.
   - The rapier's +1 lives in three attack rows and in literals, not on the gear row.
9. **Ring contents never change**: `spendAnySlot` spends a ring level for any spell (3264) and Long Rest adds leftover Sorc slots (4529–4530), but `ringSpells` text stays `"3× Shield · 1× Absorb Elements · 1× Bless"`.
10. **Item-linked trackers survive item deletion**: `clockwork` and `masque` trackers and the `d20=10` button exist independently of the g-comm row.
11. **Static tracker label**: `'Second Wind (1d10+1 · SR)'` updates only inside `applyLevelPreset` (3701).
12. **Rewarded background (inferred from the book as I remember it; verify)**: glossary says `'Persuasion & Deception proficiencies, 1 gaming set, and 2 languages'` (1983); I recall BoMT giving Insight and Persuasion.
13. **Weight ignores `qty`** (1645): a gear row with qty 2 counts once.

## Line ranges read

- `index.html` 308–4678: read in full.
- `index.html` 1–307 (head and CSS): not read line by line; grep for item, weight and coin text found only CSS selectors.
- `CLAUDE.md` and `chadwick_vonbroson_solo_llm.md`: read in full.
- `scripts/verify_and_build.py`: grep only (weight asserts at 68–81).
- `README.md`: not read.