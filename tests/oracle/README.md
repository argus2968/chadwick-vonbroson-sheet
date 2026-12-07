# Oracle fixtures

`fixtures.json` holds what the old sheet (`legacy/index.html`) computes, recorded by driving it in
headless Chromium. The new engine is tested against this file, so a rewrite cannot change a number
or a rule without a test saying so.

Regenerate (about 55 seconds, no window is shown):

```
node scripts/oracle/generate.mjs
```

The output is identical on every run: dice come from a seeded generator and the save timestamp is
zeroed. `tests/unit/oracle.test.ts` fails if `legacy/index.html` changes without a regeneration.

Read the file through `tests/oracle/load.ts` (`loadFixtures()`, `oracleCase(name)`,
`oracleTransition(name)`). Everything except the default case is stored as a diff against the
default case; the loader rebuilds the full objects.

## Cases (161): a state, and everything the old sheet shows for it

Each case has:

| Field | What it is |
|---|---|
| `steps` | The clicks that produced the state, from a fresh default sheet |
| `state` | The old sheet's whole saved state (`__CHADWICK_APP__.getState()`) |
| `derived` | `computeDerived()`; item objects replaced by their ids |
| `rollMods` | `evaluateRollMods` for every attack, the plain spell attack, six saves, 18 skills, initiative, thieves' tools, the concentration save and the death save: advantage, disadvantage, cancelled, and the reasons in order |
| `dom` | Values the old sheet computes only while rendering: save and skill rows, each attack's hit button, damage label, note and average, reactions list, tracker rows with pip counts, feats list, scroll and bag quick bars, and about 70 elements by id (speed, AC, AC formula, HUD, passives, HP, load, coins, hit dice, level and attunement badges, spell DC, toggle labels) |
| `dmState` | The `[STATE] ...` line of the DM State button |
| `markdownHash`, `glossaryHash` | Hashes of the AI DM Markdown and of the 80-entry glossary |
| `markdown`, `glossary` | The full texts, on 24 cases (default, every level 8 to 17, shield doffed, cover 5, exhaustion 4, Bless, Pass without Trace, Pegasus, CON 16, Shield spell, Defense style, luckstone off, and three combined cases) |

The matrix: the default state; every level 8 to 17; each of the 15 conditions, 11 self states and
6 target states alone; shield doffed; the three roll modes; cover 2 and 5; exhaustion 1 to 6; the six
concentration options; foot and Pegasus movement; ability changes (CON 16, DEX 20, STR 4, STR 10,
WIS 8); inspiration, guidance, cloak off, sneak attack off, crit next, clockwork armed, resist,
absorb, Shield spell, death ward; Defense style, luckstone off, the two other boots rulings, AC
misc, sneak dice override; thieves' tools expertise, a save and a skill proficiency change,
antitoxin, trance tools, temp HP, coins; ten combined cases written by hand; 60 combined cases drawn
by a fixed seed (a level change in about half of them, then 2 to 5 toggles).

## Transitions (136): before, an action, after

Each transition has `setup` steps, `action` steps, the old state `before` and `after` (with
`after.changed` listing exactly what the action changed), `after.dom`, the roll dock (`dock`: title,
total, tag, breakdown text, the `[ROLL]` receipt, which follow-up buttons were offered, the toast
and the concentration alert) and `randoms`: every `Math.random()` value the old sheet consumed
during the action, in order. A die of n sides is `floor(value * n) + 1` (`dieFrom` in `load.ts`), so
the new dice code can be fed the same values and must produce the same totals and breakdowns.

Covered: damage (full, half, quarter, with temp HP, to 0 with and without Death Ward, while
concentrating); healing and its cap; Potion of Healing, Superior Healing, Second Wind (and when
spent), hit dice of each size; the reactions (Shield until the ring and slots run out, Shield in
Silence, Absorb Elements, Uncanny Dodge, War Caster attack, Riposte at level 11); casting from the
spell list, from scrolls, ring reload; Raven Queen (and when spent); antitoxin, holy water,
silvered arrows; New Turn; Short Rest; Long Rest (including unused slots going into the ring);
each of the 8 consumables ticked; conditions with side effects and the refused ones (Surprised
with Alert, Paralyzed with the oil); movement mode and Mounted; exhaustion 4 capping HP; CON
raising max HP; applying each level 8 to 17, back down to 7, and while damaged; and 62 rolls
(attacks in every mode, Hidden, cancelled advantage, Bless, inspiration, damage, crits, the War
Caster crit rule, Booming Blade move, Green-Flame splash, Mind Sliver, longbow and dagger cases,
Clockwork Amulet, Lucky, Favored by the Gods, all six saves, auto-fail, the three situational
saves, skills incl. Reliable Talent and Guidance, tools, initiative, spell attack, death saves,
and the Pegasus' isolated rolls).

## Not covered

- The edit forms (add/edit attack, gear, feat, feature, spell, consumable, scribe scroll) and the
  custom damage formula parser. `tests/unit/migrate.test.ts` covers the custom rows on the
  migration side; the formula parser needs unit tests of its own in the engine stage
  (legacy 1801-1813).
- Death save outcomes other than the two recorded seeds (nat 20, nat 1 branches are luck of the
  seed). The engine stage should unit-test those branches directly with chosen dice.
- Lucky and Favored on saves and skills (recorded on attacks only), Lucky on death saves.
- The Playbook combo cards, the tooltip texts built outside the glossary (abilities, saves, skills,
  attack hit and damage, conditions, states), search, print layout and the portable HTML export.
- Settings level field outside 7 to 17, and trackers changed by hand beyond the pips used here.
- Free-text edits of the bag, scroll and ring boxes (the old sheet re-parses them with regexes);
  the migration tests cover the conversion of edited text.

## verify-1: explained differences (2026-12-06)

`fixtures-verify-1.json` is a second recording the engine was not written against
(`tests/unit/engine/verify-1.parity.test.ts`). It found 57 failing comparisons. One was a real port
bug and is fixed; the rest are intended differences, each listed in the test's
`EXPECTED_DIFFERENCES` (one entry per case and section, with patterns for the exact mismatch lines
it lets through). The test fails if an entry is never met, so a difference that goes away cannot
leave a stale allowance behind.

**Fixed (port bug).** The migration dropped a counted supply or scroll whose counter was 0, so the
next use answered "No item with id ..." instead of "none left" (`scroll-bless-none-left`,
`scroll-shield-seventh-none-left`, `holy-water-seventh-refused`). docs/ARCHITECTURE.md decision 5
says a used consumable keeps its record at qty 0; `src/legacy/migrate.ts` now does that, and
`tests/unit/migrate.test.ts` checks it.

**Intended**, by reason:

| Reason | Cases |
|---|---|
| Level rules keyed on the level number. The old settings level field, and its feat and feature rows, disagree: the level number alone switched Alert, Tough, Evasion, Reliable Talent, Student of War, Elegant Maneuver, the Gift's +1 and Blind Fighting on, whatever rows were deleted, and the field added the level's trackers but not its features. The model keys rules off feature records ("Content is data"); `applyLevel` adds a level's records. | `x-settings-level-18`, `x-settings-level-20`, `x-level-17-then-settings-level-6`, `x-feat-removed-alert-level-14`, `x-feat-removed-tough-level-16`, `x-feat-removed-gift`, `x-feature-removed-evasion-level-9`, `x-feature-removed-fighter`, `settings-level-18`, `roll-bb-attack-level-18-from-settings` |
| Item rules keyed on fixed numbers: with the gear row deleted the old sheet still added the Rapier's +1 and still listed the Ring tracker, the Cloak line and the doffed-shield line. The model reads item records. | `x-gear-removed-rapier`, `x-gear-removed-ring`, `x-gear-removed-cloak`, `x-gear-removed-shield` |
| The old page did not redraw an input after its handler changed the state: it showed the typed value (999, -3) or the value from before (current HP 102 after max HP 33 clamped it; skill rows after the attack roll spent Inspiration). The saved state holds the clamped value. | `mix-L10-081`, `mix-L10-136`, `mix-L12-138`, `current-hp-typed-above-max`, `temp-hp-typed-negative`, `roll-oa-crit-damage-bless-inspiration` |
| The old load-time repair turns a body weight of exactly 120 into 190 (legacy 1451, ported in `src/legacy/defaults.ts`), so its saved state and screen disagree until a reload. | `x-raw-broom-body-120`, `body-weight-120-strict-broom` |
| An incapacitating condition dropped concentration but left the old separate Guidance flag on (its +1d4 kept applying). The model has one concentration field; the migration reads the leftover flag as concentration on Guidance. | `x-guidance-chip-then-stunned`, `condition-stunned-drops-guidance-concentration`, `roll-skill-guidance-flag-survives-stun` |
| The old Ring was a counter: any spell took a level from it. The model stores which spells are in it ("Single sources of truth"), so a Ring with no Absorb Elements cannot cast it and the slot is used. | `ring-reload-level-11-empty` |
| The old sheet marked the reaction before refusing a Riposte with no superiority dice. A refused command changes nothing (Store). | `reaction-riposte-no-dice-left` |
| Healing 0 changes nothing, and a command that changes nothing logs nothing (Store). The old sheet toasted "Healed +0 HP". | `heal-0-after-10` |
| Refusal wording: the engine words it for any item ("No <item> left!", "No <spell> scrolls left — scribe more (25 gp)!"); the old toasts named a container per item ("flasks") and a button the new screen does not have. | `scroll-bless-none-left`, `scroll-shield-seventh-none-left`, `holy-water-seventh-refused` (after the fix above, only the toast text differs) |
| Three transitions repeat the clicks of a first-recording transition with other dice (a discarded 20, a natural 1, a disadvantage roll of two 20s); the test checks that the dice differ. | `roll-death-save-exhaustion-3-discards-a-20`, `roll-attack-nat-1`, `roll-attack-disadvantage-both-20` |
| A verbal spell from a spell slot (or a scroll under the strict scroll ruling) inside Silence. The old sheet refused it (legacy 3266); guardrails warn and never block (Charlie, 2026-12-06: nothing blocks), so the engine casts it, spends the slot and reports the rule warning `verbal-in-silence` (PHB p. 275). | `cast-bless-in-silence-ring-empty-refused` (verify-1); in the first recording `reaction-shield-in-silence-ring-empty` is checked as carried out with the warning (`WARNS_NOW` in `tests/unit/engine/commands.parity.test.ts`) |
| A condition he is immune to: Surprised while he has Alert, Paralyzed or Restrained under the Oil of Slipperiness (with the ruling `oilNegatesParalyzedAndRestrained` on). The old sheet refused the chip (legacy 2973-2989); guardrails warn and never block (Charlie, 2026-12-06: nothing blocks), so the engine puts the condition on and reports the rule warning `condition-immune` (PHB p. 165 for Alert, DMG p. 184 for the oil). Combat track, stage B. | `condition-surprised-refused-level-14`, `condition-paralyzed-refused-with-oil` (first recording; checked as carried out with the warning, `WARNS_NOW` in `tests/unit/engine/commands.parity.test.ts`) |
| A save cantrip with a verbal component (Mind Sliver) rolled for damage inside Silence. The old sheet refused the roll (legacy 2660-2666). The engine's damage plan still carries `blockedBy` and `rollDamage` still throws on it (so the engine and its recorded outputs are unchanged), but the play adapter (`src/ui/view/adapter/adapter.ts`, `rollDamage`) now rolls it and reports the rule warning `verbal-in-silence` (PHB p. 275): guardrails warn and never block (Charlie, 2026-12-06). Integration, stage B. | engine: `tests/unit/engine/rolls.test.ts` (unchanged); adapter behaviour only |
| Scribing a scroll the old sheet refused: short of 25 gp ("Need 25 gp to scribe!"), or a spell above 1st level ("Only 1st-level scrolls ..."). The engine scribes any level at the cost and time of the XGtE p. 133 table (cantrip 15 gp to 9th 250,000 gp), pays in gold or in platinum with change, and short of coin adds the scroll, takes nothing and reports `scroll-cost-not-paid`: guardrails warn and never block (Charlie, 2026-12-06). A 1st-level scroll paid in gold still logs exactly "Scribed <spell> scroll (-25 gp)". Fix pass, 2026-12-06. | `tests/unit/engine/commands.test.ts` ("scribing a scroll ...", "scrolls of every level ..."); no recorded transition refuses a scroll |
| Elven Accuracy on an attack row. The old sheet read a per-row flag; the engine gives three dice when the character has the feat and the row rolls with DEX, INT, WIS or CHA (XGtE p. 74), so a custom DEX row gets it and a STR row does not. The row's flag only forces it on, with the rule warning `elven-accuracy-override` where the feat would not reach. Chadwick's built-in rows are unchanged. Fix pass, 2026-12-06. | none (every recorded row with the flag is a DEX row) |
| The movement mode for riding is stored as `mount`, not the old sheet's `pegasus` (a save with `pegasus` loads as `mount`; the legacy view still says `pegasus`). The mount itself can be removed (`removeMount`). Fix pass, 2026-12-06. | none (naming only) |
| The plan's Rogue 6 Expertise (Deception, Thieves' Tools) counts as a grant in the rule warnings from the level whose plan row sets it, so applying level 8 or above no longer reports `expertise-not-granted`. Data and outputs are unchanged. Fix pass, 2026-12-06. | none (warnings only) |
| Deleting a feature (`remove:features`) also removes the pools it owns, in the same undo step (deleting the Lucky feat takes the Lucky points with it). The old sheet had no feature deletion. Fix pass, 2026-12-06. | none (new command behaviour) |
| `applyLevel` for a level outside the plan: a character with one kind of hit die in use (or a call that names `hitDie`) gains or loses those hit dice and max HP by the class table (the die's maximum under the max-HP house rule, else its fixed average, plus the CON modifier). Chadwick uses three kinds, so for him a level outside the plan still only sets the level and proficiency bonus, as the old sheet did. A plan row he writes (`setPlanRow`) applies its own class label, hit points and hit dice; the shipped plan's features, pools, attacks, DEX and Expertise belong to the shipped rows only. Fix pass, 2026-12-06. | `tests/unit/engine/commands.test.ts` ("a level that is not in the plan ...", unchanged) |
| "All back to the old sheet" (`resetRulings`) also turns the max-HP house rule back on and sets the boots to the standard flight, in one step. Fix pass, 2026-12-06. | none (new command behaviour) |
| Seven new ruling switches (review 5b, 5c, N1, N3, N4, N5, N6), each named after the old sheet's behaviour and on by default, so nothing changes until Charlie flips one. Fix pass, 2026-12-06. | `tests/unit/engine/rollmods.test.ts` (all switches on by default) |
