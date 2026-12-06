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
