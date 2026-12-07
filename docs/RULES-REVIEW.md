# Rules review: the old sheet against the 2014 to 2023 books

Written 2026-12-06. Nothing in the code was changed. Line numbers are `legacy/index.html`.

**On the sheet (2026-12-06, fix pass).** Every item here is in panel J, Rulings, and nothing is applied until you press it:

- **Waiting for your sign-off** (top of the list): 15b, because your brief asks for "Pegasus card: saves w/ shared Bless" and the old sheet leaves Bless off the Pegasus's rolls. The Pegasus card and the Bless spell card carry the same switch. Then the data changes T4, T6, T12 and N2, each with "Apply the fix" and "Keep as it is" (command `setDataFix`; Z takes it back).
- **Switches** for every other item, 5b, 5c, N1, N3, N4, N5 and N6 included (switches `underwaterLongRangeOnlyDisadvantage`, `underwaterThrownDaggerExempt`, `passivesCountInspirationAndRollMode`, `longRestStoresReactionSpells`, `blindFightingIgnoresBlindedOnMelee`, `absorbElementsLastsUntilUsed`, `tattoosNeedNoComponents` in `src/engine/rulings.ts`).
- The list opens on the rulings that touch this character; "Show all" lists the rest.

**Verdicts**

- **FIX**: yes, the old sheet breaks the rule.
- **KEEP**: no, the old sheet is right and the map was wrong.
- **HOUSE RULE**: yours. Kept.
- **JUDGMENT**: the books can be read two ways. Both readings and my recommendation are given.

**Books**: PHB and DMG are the 2014 printings with errata. XGtE = Xanathar's Guide to Everything. TCoE = Tasha's Cauldron of Everything. MPMM = Monsters of the Multiverse. SCC = Strixhaven: A Curriculum of Chaos. BoMT = The Book of Many Things. No 2024 text was used.

**How it was checked**: every item was first confirmed in the old code. Rule wording was checked online on 2026-12-06 for: Rewarded, Masque Charm, Clockwork Amulet, Steady Aim, Freedom of Movement, underwater combat, ranged attacks in close combat, Cloak of Displacement, Rakish Audacity, Booming Blade, Blessing of the Raven Queen, Find Greater Steed, Ring of Spell Storing, silvered weapons, the Hit Die erratum, the Lucky ruling in Sage Advice, Spellwrought Tattoo and Absorb Elements. The other page numbers are the 2014 printings as I know them and were not re-checked online.

**Numbering**: 1 to 18 are section 7 of `docs/legacy-maps/rules-engine-and-glossary.md`. T2, T4, T6 and T12 are section 6 of `docs/legacy-maps/things-and-data-model.md`. N1 to N8 are other things I noticed. Where one numbered item holds claims with different answers it is split (5a, 5b, 5c).

## Table

| # | Item | Verdict | Confidence |
|---|---|---|---|
| 1 | Maximum hit die at every level | HOUSE RULE, kept | high |
| 2 | Steady Aim lasts until New Turn | FIX | high |
| 3 | Incapacitated sets speed to 0 | FIX | high |
| 4 | Oil of Slipperiness refuses every Paralyzed and Restrained | FIX | high |
| 5a | Underwater disadvantage on spell attacks | FIX | high |
| 5b | Underwater: no automatic miss beyond normal range | FIX | high |
| 5c | Underwater: thrown dagger has no penalty | JUDGMENT (recommend: disadvantage when thrown) | medium |
| 6 | Ranged attack at a prone target within 5 ft gets disadvantage | FIX | high |
| 7a | Grappled suppresses the Cloak of Displacement | JUDGMENT (recommend: keep) | medium |
| 7b | Death Ward stops the Cloak switching off on damage | FIX | high |
| 8 | Sneak Attack is not limited to once per turn | FIX | high |
| 9 | Rakish Audacity tied to "melee" and a manual chip | FIX | high |
| 10 | Opportunity attack always adds Booming Blade movement dice | FIX | high |
| 11 | One Resist switch for Raven Queen and Potion of Invulnerability | FIX | high |
| 12 | Lucky and Favored by the Gods do not change death save marks | FIX | high |
| 13 | Clockwork Amulet attack leaves Hidden and Inspiration in place | FIX | high |
| 14 | Ring of Spell Storing casts always cost 1 level | FIX | high |
| 15a | Pegasus gets your Shield spell when you are not mounted | FIX | high |
| 15b | Pegasus save leaves out Bless | FIX | high |
| 16a | Long Rest keeps temporary hit points | FIX | high |
| 16b | Long Rest keeps Death Ward | KEEP | medium |
| 16c | Long Rest keeps the antitoxin switch | FIX | high |
| 16d | Long Rest clears no conditions | KEEP | high |
| 16e | A Hit Die heals at least 1 | FIX | high |
| 17 | Inspiration is spent automatically | FIX | high |
| 18 | Blinded and Perception with Blind Fighting | FIX | medium |
| T2 | Clockwork Amulet and Masque Charm refill on Long Rest | FIX | high |
| T4 | "Silvered" written on the longbow | FIX | high |
| T6 | Component Pouch and Thieves' Tools weigh 2 lb together | FIX | high |
| T12 | Rewarded background: proficiencies and languages | FIX | high (page number not confirmed) |
| H | Shadow-Step Boots | HOUSE RULE, kept | high |
| N1 | Passive scores move with banked Inspiration and the manual roll mode | FIX | high |
| N2 | More skills, Expertise, languages and tools than the books give | FIX, unless your DM granted them | medium |
| N3 | Long Rest stores leftover slots in the Ring as reaction spells | JUDGMENT (recommend: record a DM ruling) | medium |
| N4 | Blinded melee attacks roll normally with Blind Fighting | JUDGMENT (recommend: keep) | medium |
| N5 | Absorb Elements +1d6 never expires | FIX | high |
| N6 | Tattoos described as needing no components | FIX | high |
| N7 | Pegasus Hooves critical hit does not double the dice | FIX | high |
| N8 | No limit of 3 attuned items | FIX | high |
| N9 | Finesse weapons always attack with DEX | FIX | high |

Totals: FIX 32, KEEP 2, HOUSE RULE 2, JUDGMENT 4.

## The 18 engine items

### 1. Maximum hit die at every level. HOUSE RULE, kept

- **Old sheet:** max HP counts the highest roll of every Hit Die: 70 at level 7 (lines 1622, 2018).
- **Rule:** PHB p. 12 gives the highest roll at 1st level only. PHB p. 15 has you roll or take the fixed average at each later level (51 at level 7).
- **Change in play:** none.

### 2. Steady Aim lasts until New Turn. FIX

- **Old sheet:** the Steady Aim chip gives advantage to every attack roll while it is on (line 1733). Rolling an attack removes Hidden but not Steady Aim (lines 2605 to 2609). It stays on until New Turn, Short Rest or Long Rest (lines 4428, 4522, 4536). An opportunity attack later in the round also rolls with advantage.
- **Rule:** TCoE p. 62. The bonus action gives advantage on your next attack roll on the current turn. Your speed is 0 until the end of that turn.
- **Change in play:** Steady Aim gives advantage to one attack roll on the turn you use it. A reaction attack later in the round rolls without it.

### 3. Incapacitated sets speed to 0. FIX

- **Old sheet:** Incapacitated is in the list that sets walking and flying speed to 0 (lines 1630 to 1633, 1662).
- **Rule:** PHB p. 290. An incapacitated creature can't take actions or reactions. It says nothing about speed. Incapacitated does end concentration (PHB p. 203) and suppress the Cloak (DMG p. 158); the old sheet does both correctly.
- **Change in play:** Incapacitated alone leaves your speed at 30 ft and your fly speed at 30 ft.

### 4. Oil of Slipperiness refuses every Paralyzed and Restrained. FIX

- **Old sheet:** with the Oil on, the sheet refuses to add Paralyzed or Restrained (line 2978) and ignores their penalties (lines 1631, 1751, 1766, 2557).
- **Rule:** DMG p. 184: the Oil gives the effect of Freedom of Movement for 8 hours. PHB p. 244: spells and other magical effects can't paralyze or restrain the target or reduce its speed. Nonmagical restraints and a grapple can be escaped by spending 5 ft of movement. Being underwater imposes no penalties on movement or attacks. A cause that is not magical still paralyzes or restrains you (a net, a giant spider's web, a poison).
- **Change in play:** the sheet lets you add Paralyzed or Restrained while oiled when the cause is not magical, with a reminder that 5 ft of movement ends a nonmagical restraint.
- Which monster effects count as magical is the DM's call. Confidence is high on the text.

### 5. Underwater. 5a FIX, 5b FIX, 5c JUDGMENT

- **Old sheet:** Underwater puts disadvantage on every attack roll except the dagger row (line 1753). That includes the Spell Attack button on the spell page (line 4548) and any custom attack. None of the six default attack rows is a spell attack roll, so the map overstates this one. Long Range underwater is only disadvantage (line 1741). The dagger row is a thrown attack (line 1260) and is exempt.
- **Rule:** PHB p. 198. A melee weapon attack by a creature without a swimming speed has disadvantage unless the weapon is a dagger, javelin, shortsword, spear or trident. A ranged weapon attack automatically misses beyond normal range, and within normal range has disadvantage unless the weapon is a crossbow, a net, or a weapon thrown like a javelin (spear, trident and dart are named). Spell attacks are not mentioned.
- **5a, change in play:** the Spell Attack button rolls normally underwater.
- **5b, change in play:** underwater, a longbow shot beyond 150 ft or a thrown dagger beyond 20 ft is an automatic miss.
- **5c, reading A:** a thrown dagger is a ranged weapon attack and the dagger is not in the list of thrown exceptions, so it has disadvantage. A dagger used in melee is exempt for certain.
- **5c, reading B:** a dagger is thrown point first like a javelin, so it is exempt. This is the old sheet.
- **5c, recommendation:** A. The melee list names the dagger and the thrown list does not. A thrown dagger underwater would roll with disadvantage; a dagger stab would not. I found no official ruling.

### 6. Ranged attack at a prone target within 5 ft gets disadvantage. FIX

- **Old sheet:** with "Prone ≤5'" on, a ranged attack gets disadvantage (lines 1736 to 1739). There is no switch for shooting with a hostile creature next to you.
- **Rule:** PHB p. 292: an attack against a prone creature has advantage if the attacker is within 5 ft, otherwise disadvantage. PHB p. 195: a ranged attack has disadvantage if you are within 5 ft of a hostile creature that can see you and isn't incapacitated. Together that is advantage and disadvantage, which cancel (PHB p. 173).
- **Change in play:** a longbow shot or thrown dagger at a prone enemy within 5 ft is a straight roll, not disadvantage, so it no longer blocks Sneak Attack.

### 7. Cloak of Displacement. 7a JUDGMENT, 7b FIX

- **Old sheet, 7a:** Grappled suppresses the Cloak (lines 1630 to 1638). Steady Aim, which also sets speed to 0, does not. Adding one of the listed conditions also switches the Cloak off until New Turn (line 2980), even if the condition ends sooner.
- **Rule:** DMG p. 158. The property is suppressed while you are incapacitated, restrained, or otherwise unable to move.
- **7a, reading A:** speed 0 means unable to move, so Grappled suppresses it. This is the old sheet.
- **7a, reading B:** only the named conditions and the ones that say "can't move" (paralyzed, petrified, stunned, unconscious). A grappled creature keeps the Cloak.
- **7a, recommendation:** A, keep. Restrained, a speed 0 condition, is named in the item. By the same reading Steady Aim would suppress the Cloak until the end of that turn, which almost never matters. I found no official ruling and forum answers disagree.
- **Old sheet, 7b:** when Death Ward turns 0 HP into 1, the branch that switches the Cloak off is skipped (lines 4269 to 4270).
- **Rule, 7b:** DMG p. 158: if you take damage, the property stops working until the start of your next turn. Death Ward (PHB p. 230) does not change that.
- **7b, change in play:** the hit that triggers Death Ward also switches the Cloak off until your next turn.

### 8. Sneak Attack is not limited to once per turn. FIX

- **Old sheet:** Sneak Attack dice are added to every damage roll that qualifies. The "used this turn" chip is set but never checked (lines 1783 to 1791, 2678 to 2680).
- **Rule:** PHB p. 96. Once per turn. A reaction attack on another creature's turn is a different turn and can have its own Sneak Attack.
- **Change in play:** a second qualifying hit on the same turn (Action Surge, from level 10) adds no Sneak Attack dice. Reaction attacks on other turns still do.

### 9. Rakish Audacity tied to "melee" and a manual chip. FIX

- **Old sheet:** the solo rule applies when the attack row is "melee" and the "2+ Foes 5'" chip is off (line 1789). The chip is manual and its name says foes (line 1217; the glossary also says "2+ foes", line 2093). The dagger exists only as a ranged row (line 1260), although the Prone tooltip mentions a melee dagger (line 1214). Mounted does not affect it.
- **Rule:** XGtE p. 47. You don't need advantage if you are within 5 ft of the target, no other creatures are within 5 ft of you, and you don't have disadvantage. It says creatures, not enemies, and it does not say melee. PHB p. 96: the ordinary rule works when another enemy of the target is within 5 ft of it and isn't incapacitated.
- **Change in play:** a dagger stab at 5 ft can use the solo rule. Any other creature next to you switches it off, including an ally and the Pegasus while you ride it. The Pegasus next to your target gives Sneak Attack by the ordinary rule instead.

### 10. Opportunity attack always adds Booming Blade movement dice. FIX

- **Old sheet:** the War Caster opportunity attack always rolls the movement dice with the hit, labelled `BB Move (no crit)` (lines 2652 to 2656). The average on the row includes them (line 1845).
- **Rule:** TCoE p. 106. The extra thunder damage happens only if the target willingly moves 5 ft or more before the start of your next turn. PHB p. 195: an opportunity attack happens right before the creature leaves your reach, so when you hit it has not moved yet and can choose to stop.
- **Change in play:** the opportunity attack rolls hit damage only. The 2d8 (at level 7) is rolled with the separate "Moved" button if the target keeps going. A critical hit still never doubles it.

### 11. One Resist switch for Raven Queen and Potion of Invulnerability. FIX

- **Old sheet:** Raven Queen and the Potion set the same Resist switch (lines 4350, 3822). New Turn and Short Rest clear it (lines 4427, 4521).
- **Rule:** MPMM p. 31: the Raven Queen resistance lasts until the start of your next turn. DMG p. 188: the Potion gives resistance to all damage for 1 minute.
- **Change in play:** Resist from the Potion stays on for 10 rounds. Raven Queen's still ends at your next turn.

### 12. Lucky and Favored by the Gods do not change death save marks. FIX

- **Old sheet:** a death save marks its success or failure at once (lines 4330 to 4343). Favored by the Gods and Lucky afterwards change the total shown but not the marks (lines 4484 to 4509). A Lucky 20 does not give 1 HP.
- **Rule:** XGtE p. 50: the 2d4 is added to the total and can change the outcome. PHB p. 167: you choose which d20 is used. PHB p. 197: a death save is a saving throw; 10 or higher succeeds, a 1 counts as two failures, a 20 gives 1 HP.
- **Change in play:** when Lucky or Favored turns a failed death save into a success, the failure mark comes off and a success mark goes on.

### 13. Clockwork Amulet attack leaves Hidden and Inspiration in place. FIX

- **Old sheet:** the Clockwork branch returns before the code that removes Hidden and spends Inspiration (lines 2565 to 2573 against 2601 to 2609). Both still count as advantage for that attack (lines 1726, 1732), so Sneak Attack is allowed, and both are still there for the next attack.
- **Rule:** PHB p. 195: if you are hidden when you make an attack, you give away your location when the attack hits or misses. PHB p. 125: Inspiration is expended when you use it. XGtE p. 137: the amulet only replaces the d20 with a 10.
- **Change in play:** a Clockwork attack ends Hidden, and Inspiration is either spent on it or not counted for it.

### 14. Ring of Spell Storing casts always cost 1 level. FIX

- **Old sheet:** any cast from the Ring takes 1 level off the counter (line 3264). The counter is not tied to the list of stored spells (line 1371), so any of your spells can come out of the Ring while levels remain.
- **Rule:** DMG p. 192. The Ring holds specific spells, up to 5 levels in total. A spell takes space equal to the slot level used to store it and frees that space when cast. You can cast only the spells stored in it.
- **Change in play:** none with today's five 1st-level spells. A stored 4th-level spell would take and free 4 levels, and a fourth Shield could not come out of a Ring holding three.
- The Clockwork Amulet and Masque Charm part of this item is T2.

### 15. Pegasus. 15a FIX, 15b FIX

- **Old sheet, 15a:** the Pegasus shows AC 17 whenever your Shield spell is on, mounted or not (lines 2177, 2920 to 2922).
- **Rule, 15a:** XGtE p. 156. While mounted on it, a spell you cast that targets only you can also target the mount.
- **15a, change in play:** the Pegasus shows AC 17 only when Mounted is on.
- **Old sheet, 15b:** the Pegasus save button skips Bless (line 4462 with line 2595), although the tooltips say Bless covers the Pegasus (lines 1312, 2163).
- **Rule, 15b:** PHB p. 219. Each creature Bless targets adds 1d4 to its attack rolls and saving throws.
- **15b, change in play:** the Pegasus save and Hooves attack add 1d4 when Bless is on the Pegasus.

### 16. Long Rest. 16a FIX, 16b KEEP, 16c FIX, 16d KEEP, 16e FIX

- **Old sheet:** Long Rest (lines 4528 to 4546) does not touch temporary hit points, Death Ward, the antitoxin switch or conditions. A Hit Die heals at least 1 (line 4309).
- **16a, rule:** PHB p. 198. Temporary hit points last until they are depleted or you finish a long rest, unless their source gives a duration. **Change in play:** Long Rest sets temporary hit points to 0.
- **16b, rule:** PHB p. 230: Death Ward lasts 8 hours. Your long rest is a 4 hour trance (MPMM p. 31), so a ward can outlast it. The sheet cannot know when it was cast. The map was wrong to list this.
- **16c, rule:** PHB p. 151. Antitoxin lasts 1 hour. **Change in play:** Long Rest clears the antitoxin switch.
- **16d, rule:** PHB p. 186 lists what a long rest restores (hit points and Hit Dice) and PHB p. 291 adds one level of exhaustion. No rule ends other conditions. The map was wrong to list this.
- **16e, rule:** PHB p. 186 with errata. The Hit Die total has a minimum of 0. **Change in play:** none while your Constitution modifier is +2 (the lowest possible total is 3).

### 17. Inspiration is spent automatically. FIX

- **Old sheet:** with Inspiration on, the next attack, ability check (Initiative included) or save gets advantage and Inspiration is spent, even when the roll already had advantage (lines 1726, 2601 to 2604). Death saves never use it.
- **Rule:** PHB p. 125. You can expend Inspiration when you make an attack roll, saving throw or ability check. It is your choice on each roll. A death save is a saving throw (PHB p. 197).
- **Change in play:** Inspiration is spent only on the roll you pick, death saves included.

### 18. Blinded and Perception with Blind Fighting. FIX

- **Old sheet:** Blinded gives disadvantage on Perception, and nothing at all when the Blind Fighting style is on (line 1758).
- **Rule:** PHB p. 290. A blinded creature can't see and automatically fails any ability check that requires sight. It gives no disadvantage on other checks. TCoE p. 41: Blind Fighting gives blindsight to 10 ft, so within 10 ft you can see even when blinded.
- **Change in play:** while Blinded, a Perception roll carries a note: sight within 10 ft works, sight beyond 10 ft fails automatically, hearing rolls normally.
- Medium confidence because the DM decides which checks require sight.

## Items from the things map

### T2. Clockwork Amulet and Masque Charm refill on Long Rest. FIX

- **Old sheet:** both trackers are set to refill on a long rest (lines 1400 to 1401, 4540). The labels are right: "1/Dawn" is on the Clockwork Amulet (line 2172) and "1/Sunset" is on the Masque Charm (lines 1401, 1962). The map reads the two labels as a mismatch; they belong to two different items.
- **Rule:** XGtE p. 137: the Clockwork Amulet can't be used again until the next dawn. SCC p. 39: the Masque Charm can't cast again until the next sunset. The charm also lets you pick a 6 hour disguise, and then it becomes nonmagical when the spell ends.
- **Change in play:** Long Rest no longer refills either one. The Amulet returns at dawn and the Charm at sunset. With a 4 hour trance this matters when you rest before dawn.
- The Masque Charm text is confirmed. Its page number is the one the sheet cites; I could not open the book to confirm it.

### T4. "Silvered" written on the longbow. FIX

- **Old sheet:** the attack row is "Longbow (Silvered, 150/600)" (line 1259) and the glossary title is "Silvered Longbow" (line 2142). The Bag holds a plain longbow, 20 silvered arrows and 40 plain arrows (line 1370). Bow rolls do not use up arrows.
- **Rule:** PHB p. 148. You silver one weapon or ten pieces of ammunition for 100 gp. Nothing makes arrows silvered because the bow is.
- **Change in play:** the row reads "Longbow (silvered arrows)". Only shots with the 20 silvered arrows count as silvered.

### T6. Component Pouch and Thieves' Tools weigh 2 lb together. FIX

- **Old sheet:** one gear row, "Component Pouch + Thieves' Tools", 2 lb (line 1273). The glossary gives the pouch alone 2 lb (line 1973).
- **Rule:** PHB p. 150: component pouch 2 lb. PHB p. 154: thieves' tools 1 lb.
- **Change in play:** the row weighs 3 lb, worn weight is 77 of 120 lb, and the weight line reads "190 lb (267 lb w/ gear)". No speed changes.
- 266 is written in CLAUDE.md hard rule 3 and in the old test, so this one needs your yes.

### T12. Rewarded background. FIX

- **Old sheet:** the glossary says Rewarded gives Persuasion and Deception, one gaming set and 2 languages, Abyssal and Celestial (line 1983). The skill list has Insight, Persuasion and Deception all proficient (lines 1160 to 1169).
- **Rule:** BoMT. Skills: Insight and Persuasion. Tools: one gaming set. Languages: one of your choice. Feat: Lucky, Magic Initiate or Skilled. Three separate sources give this same text.
- **Change in play:** the tooltip names Insight and Persuasion and one language. Deception and the second language need another source (see N2).
- **Page number:** the sheet says p. 34. I could not confirm it. One third-party table says p. 57.

### H. Shadow-Step Boots. HOUSE RULE, kept

- **Old sheet:** lines 1270, 1650 to 1658, 1951 to 1955. Not in any book; your trade from the Broom of Flying (DMG p. 156).
- **Change in play:** none.

## Other things noticed

### N1. Passive scores move with banked Inspiration and the manual roll mode. FIX

- **Old sheet:** passive Perception, Insight and Investigation are worked out with the same code as a roll (lines 1697 to 1704), which counts banked Inspiration and the manual Advantage or Disadvantage mode (lines 1724 to 1726). Banking Inspiration raises passive Insight and Investigation by 5.
- **Rule:** PHB p. 175. Add 5 to a passive score only when you have advantage on that check, and subtract 5 for disadvantage.
- **Change in play:** Inspiration and the manual mode no longer move the passive scores.

### N2. More skills, Expertise, languages and tools than the books give. FIX, unless your DM granted them

- **Old sheet:** 8 skills (lines 1156 to 1172), Expertise in 3 of them (Perception, Persuasion, Stealth), 7 languages and 4 tools (line 1352).
- **Rule:** Sorcerer as first class gives 2 skills (PHB, Sorcerer, Proficiencies). Rewarded gives Insight and Persuasion. Shadar-kai gives Perception (MPMM p. 31). Joining Rogue by multiclassing gives 1 skill and thieves' tools; joining Fighter gives no skill (PHB p. 164). That is 6 skills. A Rogue has Expertise in 2 at 1st level and 2 more at 6th (PHB p. 96): 2 now and 4 at Rogue 6, where the roadmap gives 5. Languages: Common and one other (MPMM), Thieves' Cant, one from Rewarded. That is 4. Tools: thieves' tools and one gaming set. I found no source for Disguise Kit or Forgery Kit.
- Sorcerer was the first class because the save proficiencies are Constitution and Charisma (line 1347; Wisdom is from Resilient).
- **Change in play:** if your DM granted the extras, or you trained them in downtime (XGtE p. 134 covers languages and tools), write them into the DM rulings note (line 1382). Otherwise the sheet loses 2 skills, 1 Expertise, 3 languages and 2 tools.

### N3. Long Rest stores leftover slots in the Ring as reaction spells. JUDGMENT

- **Old sheet:** Long Rest adds each unused Sorcerer slot to the Ring as one level (lines 4529 to 4530). The Ring list is three Shield, one Absorb Elements and one Bless (line 1371).
- **Rule:** DMG p. 192: you store a spell by casting it into the Ring. Shield is cast as a reaction when you are hit by an attack or targeted by Magic Missile (PHB p. 275). Absorb Elements is cast when you take acid, cold, fire, lightning or thunder damage (XGtE p. 150).
- **Reading A:** no trigger, no cast. At rest time only Bless (1 action) can go in.
- **Reading B:** the DM lets you store reaction spells without the trigger. This is the old sheet.
- **Recommendation:** keep the button and add this to the DM rulings note at line 1382, where it is missing. If the DM says no, leftover slots store Bless. I found no official ruling.

### N4. Blinded melee attacks roll normally with Blind Fighting. JUDGMENT

- **Old sheet:** Blinded gives no attack disadvantage on melee attacks when Blind Fighting is on (line 1752).
- **Reading A:** the Blinded condition (PHB p. 290) says your attack rolls have disadvantage and makes no exception for other senses.
- **Reading B:** Blind Fighting (TCoE p. 41) lets you see within 10 ft even when blinded, so the penalty does not apply there. This is the old sheet.
- **Recommendation:** B, keep. It is what the fighting style is for.

### N5. Absorb Elements +1d6 never expires. FIX

- **Old sheet:** the +1d6 switch stays on until a melee damage roll or a Long Rest (lines 2682, 4541). New Turn does not clear it (line 4427).
- **Rule:** XGtE p. 150. The extra 1d6 applies to the first melee hit on your next turn only.
- **Change in play:** the +1d6 goes away at the end of your next turn if you have not hit.

### N6. Tattoos described as needing no components. FIX

- **Old sheet:** the Greater Restoration tattoo is labelled "0-component" (lines 1289, 2192).
- **Rule:** TCoE p. 135. A Spellwrought Tattoo's spell needs no material components. Verbal and somatic components still apply.
- **Change in play:** the tattoos cannot be used inside Silence.

### N7. Pegasus Hooves critical hit does not double the dice. FIX

- **Old sheet:** Hooves shows "CRIT!" on a 20 but rolls 2d6+4 once (line 4460).
- **Rule:** PHB p. 196. On a critical hit, roll the attack's damage dice twice.
- **Change in play:** a Hooves critical hit rolls 4d6+4.
- Also PHB p. 198: a mount you control can only Dash, Disengage or Dodge. Hooves is for turns when the Pegasus acts on its own.

### N8. No limit of 3 attuned items. FIX

- **Old sheet:** attuned items are counted with no limit (lines 1583 to 1584).
- **Rule:** DMG p. 138. No more than three at a time. You have exactly three now (Cloak, Ring, Stone).
- **Change in play:** a fourth attuned item is refused or flagged.

### N9. Finesse weapons always attack with DEX. FIX

- **Old sheet:** every built-in weapon row adds the DEX modifier to hit and to damage, a finesse weapon included (lines 1860 to 1861, 3281, 3286). Found during the engine port (2026-12-06); switch `weaponRowsAlwaysUseDex` in `src/engine/rulings.ts`.
- **Rule:** PHB p. 147. With a finesse weapon you choose STR or DEX, the same one for the attack and the damage.
- **Change in play:** none for Chadwick today (STR 8, DEX 18: DEX is the better one). It matters for another character, or if his STR ever passes his DEX: the rapier and dagger rows would then use the higher of the two.

### M3-Z1. Concentration survives dropping to 0 hit points. FIX

- **Old sheet:** taking damage to 0 only checks Death Ward (lines 4245 to 4260); concentration keeps running, the concentration save is still asked for, and Bless adds its 1d4 to every death save. Found in the Milestone 3 review (2026-12-06); switch `zeroHpKeepsConcentration` in `src/engine/rulings.ts`, on by default (the old behaviour) until you sign it off.
- **Rule:** PHB p. 292: at 0 hit points you fall unconscious. PHB p. 203: you lose concentration if you are incapacitated (unconscious includes it, PHB p. 292). The spell ends, so Bless no longer adds to the death saves.
- **Change in play:** with the switch off, dropping to 0 ends whatever he concentrates on and clears the pending concentration save; the DM line says so.
- **On the table until you sign it (2026-12-07):** the switch is unchanged. At 0 hit points the table no longer asks for a concentration save (he is unconscious); it shows what he still concentrates on with one press, "End Bless", and a second, "Keep it". The Cloak of Displacement reads "Suppressed: you are down" and the action, bonus action and reaction cannot be spent.

### M3-Z2. Death saves can still be rolled after three failures. FIX, applied on the table

- **Old sheet:** the death save button keeps rolling after the third failure or the third success.
- **Rule:** PHB p. 197: on the third failure you die; on the third success you are stable. No further death saves.
- **On the table (2026-12-07, not an engine switch):** the adapter refuses `rollDeathSave` at three failures or three successes, the stage says "Dead" or "Stable", and the hand is face down. "The DM brought me back" (`act.revive`) clears the marks and sets 1 hit point (two commands, so two presses of Undo take it back). The engine commands themselves are unchanged, so the old sheet's recorded outputs still match. Say if you want it in the engine as a named switch instead.

### M3-Z3. Massive damage. FIX, applied on the table

- **Old sheet:** damage that leaves as much or more than his hit point maximum after reaching 0 only puts him at 0.
- **Rule:** PHB p. 197 (Instant Death): when damage reduces you to 0 hit points and the damage remaining equals or exceeds your hit point maximum, you die.
- **On the table (2026-12-07, not an engine switch):** when damage typed on the table or the mast takes him to 0 with that much left over, the adapter sets three failed death saves right after the damage (its own Undo step: the first Undo takes the marks back, the second the damage) and the DM line reads "KILLED OUTRIGHT: N dmg left over at 0 HP, HP max M (massive damage, PHB p. 197)". `applyDamage` itself is unchanged. With the Max-HP house rule his maximum is 70, so this needs 70 damage beyond what takes him to 0.

### Not signed, shown honestly on the table (2026-12-07)

- **#8, Sneak Attack more than once a turn:** when Sneak Attack was already dealt this turn, the roll on the stage says so and offers "hold it back" in one press. The default still adds it (old behaviour).
- **#12, Lucky and Favored by the Gods on death saves:** while the switch is unsigned the table does not offer them on a death save, because the mark of the first roll would stay. If one is spent on a death save anyway, the stage says the total changed and the mark of the first roll stayed.

### How the table shows an unsigned ruling since round 2 of the table review (2026-12-07)

The rule is the same for every item below: the engine default stays the old sheet's behaviour until you sign it. Where that behaviour differs from the book and it matters to the roll in front of you, the stage prints one sentence tagged "Your table" with one press that plays it by the book. That press is yours: it flips the named switch (`setRuling`, one Undo step) or does the by-the-book thing by hand. Nothing flips on its own. The words "ruling N" and "not signed off" no longer appear on the play surface.

- **L1, new. Lucky or Favored by the Gods on an attack with advantage removes its Sneak Attack. FIX.** Old sheet: once Lucky or Favored is spent on a roll, the roll is stored as a normal roll, so Sneak Attack that depended on the advantage is gone (a longbow from hiding loses 3d6). Rule: Lucky (PHB p. 167) and Favored by the Gods (XGE p. 50) change the die or the total; neither removes advantage, and Sneak Attack (PHB p. 96) asks only that you have advantage on the attack roll. Switch `luckyFavoredForgetAdvantage` in `src/engine/rulings.ts`, on by default (the old behaviour). On the table: before the press the stage says "Lucky or Favored here drops this roll's Sneak Attack (3d6)" with "Keep it: by the book"; after the press it says "No Sneak Attack: Lucky or Favored was spent, so the advantage no longer counts. By the book it does." with "Count the advantage". Either press turns the switch off, and a switch turned off after the luck was spent still counts for the damage of that roll. Checked headless with a longbow from hiding: 8 damage as the old sheet plays it, 17 with either press.
- **#8, Sneak Attack more than once a turn:** unchanged default (it is added again). The sentence now reads "Sneak Attack is added a second time this turn. By the book it is once a turn." with "Hold it back". It is shown on your own turn only; off your turn (an opportunity attack) Sneak Attack is allowed again by the book and nothing is said.
- **#10, Booming Blade movement dice on an opportunity attack:** unchanged default. The follow-up on the target plate names the attack and reads "It moved: 2d8", so it is rolled only when you press it.
- **#12, Lucky and Favored by the Gods on death saves:** unchanged default (the mark of the first roll stays). Changed on the table: both are offered on a failed death save again, because hiding them took away a real choice. When the new total passes, the stage asks "Count it as a pass (by the book)" or "Keep the failure (the old sheet)"; the first moves the mark by hand (`setDeathSaves`, one Undo step), the second leaves it. The switch itself is not touched by either.
- **#17, Inspiration is spent automatically:** unchanged default. The Inspiration chip's slip has "Let me choose which roll gets it", which turns `inspirationAppliesAutomatically` off; after that a click on the chip arms it for the next roll and a second click disarms it.
- **M3-Z1, concentration at 0 hit points:** unchanged. The sentence reads "Bless is still running: concentration survives falling to 0 here. By the book it ends." with "End Bless".
- **Healing and the death save marks (switch `healingKeepsDeathSavePips`):** old sheet: healing from 0 leaves the passed and failed marks where they were. Rule: PHB p. 197, the count of successes and failures resets when you regain any hit points. Unchanged default. When he is healed from 0 with marks standing, the stage says "The death save marks stay (N passed, N failed). By the book any healing clears them." with "Clear the marks" (`setDeathSaves(0, 0)`).
- **#7, the Cloak of Displacement after a condition ends:** old sheet: a condition that suppresses the cloak (grappled, restrained and so on) leaves it off until New Turn even after the condition is gone. Rule: DMG p. 158 names damage as the thing that lasts "until the start of your next turn"; a suppressing condition suppresses only while it lasts. Unchanged default. The cloak's slip now gives the true reason it is off (your own hand, damage, or the named condition and whether it has ended) and, when the condition has ended, the press "Switch it back on now".
- **M3-Z2 and M3-Z3** are still applied in the adapter, not as engine switches (see above). Not changed in this round.

## Where I could not find a reliable source

- **BoMT page for Rewarded.** The text is confirmed. The page is not: the sheet says p. 34, one third-party table says p. 57.
- **SCC page for the Masque Charm.** The text is confirmed. The page (p. 39) is the sheet's own citation.
- **7a, Cloak and Grappled.** No official ruling found. Forum answers disagree.
- **5c, thrown dagger underwater.** No official ruling found.
- **N3, reaction spells into the Ring.** No official ruling found. Answers agree on the strict reading and disagree on whether a DM should waive it.
