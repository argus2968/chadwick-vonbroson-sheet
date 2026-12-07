# Architecture

## What this grows into (Charlie, 2026-12-06)

"Chadwick is ONLY the vertical-slice prototype." The product is "a complete, AAA GoTY-quality,
AI-native D&D 5e Character System": any player builds, levels (1 to 20), multiclasses, customises
and plays any character, with first-class homebrew, "zero paywalls, zero locked content". His full
message is the addendum in `docs/design/BRIEF-M3.md`. The slice has to grow into that "without a
rewrite", so these hold for every piece built now:

1. **Commands are the only way state changes, and they are a public surface.** Every mutation is a
   named command with schema-checked, JSON-serialisable arguments (`dispatch({ name, args })`). The
   UI and a remote caller use the same commands: "An AI DM will plug directly into this character
   system via a live command/state bridge (MCP / REST / WebSocket)", and an AI must be able to build
   a whole character from a description or an uploaded sheet with nothing but commands. A command
   result carries its receipt (the DM line) and any rule warnings. The command catalogue (names,
   argument schemas, descriptions) is data that a bridge can list.
2. **Content is data.** Classes, subclasses, races, backgrounds, feats, features, spells, items,
   attacks and pools are records with effects (`src/model`), never branches on an id in
   `src/engine` or `src/ui`. Homebrew is the same record types with a source tag. Level, class mix
   and spell lists are data too: nothing assumes one class split, level 7, or Chadwick's ids.
3. **Rulesets are configuration.** "Campaign rules and table rulings are configurable." The
   switches in `src/engine/rulings.ts` are the first ruleset: stored with the character (later a
   campaign), each with what the books say and what the table does.
4. **Guardrails warn, they never block.** "When a player or AI manually overrides a stat,
   proficiency, attunement cap, slot, or rule, it never blocks them — it allows the override and
   surfaces a clean, non-blocking rule warning explaining what bends RAW." Schema validation rejects
   malformed data only. Anything that is merely against the active ruleset is applied, and the
   engine reports a rule warning (what it bends, the source page, which record) that the UI shows
   without interrupting and that command results return to an AI caller.
5. **Editors are generated from field lists**, so the same editor works for any record of a type.
6. **Layout zones are elastic**: any number of attacks, pools, spells, classes and features.
7. **Theme tokens are semantic** (meaning, not colour names), so a theme is a token set.
8. **Feedback is event- and state-reactive.** Components and the adapter emit semantic play events
   (kind, outcome, 5e tags such as damage type) and publish play state (Hidden, low hit points,
   concentration); the effects layer and the audio engine subscribe. No component plays a sound
   directly. The audio engine is to have `Master`, `SFX & Foley` and `Adaptive Music Stems` buses,
   state-driven filters, pitch-climbing combo chains, damage-tag impact layers, and loadable sample
   packs with the synthesized cues as fallback. State on 2026-12-06: the bus (`src/ui/view/feedback.ts`)
   is live; `src/ui/audio/bridge.ts` maps play events to the synth's cues and the play state to a
   master low-pass (Hidden, low HP, 0 HP). Buses, stems and sample packs are not built yet. Some
   components still call `sfx('click')` on press; those calls predate the bus.

Scope now: finish 100% of the Chadwick slice in `docs/design/BRIEF-M3.md`. Do not build the level
1 to 20 builder or the bridge yet. "Zero Chadwick-only hacks that we'd have to rip out in Phase 2."

State on 2026-12-06 (Milestone 3, integration): the engine is ported and the play screen runs on the
real store through the adapter (`src/ui/view/adapter`, see `docs/ADAPTER.md`); the Milestone 2
stand-in controller is deleted. Panel C (classic sheet and exports) is wired; the other panels and
the new play widgets are still to be built. The old sheet is `legacy/index.html`, unchanged.

## Layout

| Path | What it is |
|---|---|
| `src/model/types.ts` | The Character, schema version 3. One record per thing. |
| `src/model/schema.ts` | zod schema for the same shape (a compile-time check keeps the two in step). `parseCharacter(data)`. |
| `src/model/templates.ts` | The known items, features, spells, attacks, pools and the Pegasus, with their effects. |
| `src/model/seed.ts` | `makeDefaultCharacter()`: Chadwick's real defaults. |
| `src/model/inventory.ts` | Pure helpers: load, capacity, container contents, coins, location labels. |
| `src/model/catalog/` | Rule tables: abilities, skills, the 15 conditions, 11 self states, 6 target states, concentration options, trance presets, PHB weights, the level 7 to 17 roadmap and what each level adds. Texts come verbatim from the old sheet through `legacy-catalog.json` (written by `scripts/oracle/extract-legacy-data.mjs`). |
| `src/legacy/` | `migrateLegacyState(raw)`: any old save to a Character. `defaults.ts` ports the old sheet's own load-time repair. `parse.ts` reads its free-text boxes. |
| `src/store/` | zustand store, commands, undo/redo, log, persistence, JSON import/export. |
| `src/engine/types.ts` | The engine contract (types only). |
| `scripts/oracle/generate.mjs`, `tests/oracle/` | Records the old sheet's outputs into `fixtures.json`; `load.ts` reads them. See `tests/oracle/README.md`. |
| `tests/unit/` | 70 tests: seed invariants, migration (every recorded old state converts and validates), parsers, store, fixtures. |

## The model

- **Items.** `Item` has `qty`, unit `weight`, `weightSource`, `rarity`, `attunement`, `ck` (key of its
  rules text), `effects` and `loc`.
- **Locations.** `loc` is exactly one of `{slot}`, `{carried}`, `{container: itemId}`, `{stash: placeId}`,
  `{unplaced}`. Slots: main-hand, off-hand, armor, cloak, neck, finger, feet, belt, pocket, worn, skin.
  Containers are items with a `container` block (Bag of Holding: 500 lb, contents do not count toward
  load, 1 action to retrieve). Stashes are `places` (seed: Waterdeep stable).
- **Load** = everything in a slot or carried (`carriedLoadLb`), 76 lb by default; capacity = STR x 15.
- **Territory.** An item, a feature and a resource pool may carry `territory` (`RecordTerritory`:
  heal, arcane, defence, offence, tempo; null or absent = decided by what the record does). It is
  the record's own say over the ink it prints in, for homebrew whose effects tell nothing; it is
  set by `update:items`, `update:features` and `update:resources` like any other field.
- **Features.** One record each (25 by default), with `source {kind, label, level}`. A pick among
  options is `choice` (Fighting Style).
- **Spells.** One record per spell. Where a spell can be cast from is data elsewhere: the Sorcerer
  slot pool, the ring's `storage.stored` list, scroll items and tattoo items with a `cast` effect.
- **Attacks.** Rows point at a weapon item and/or a spell; `builtin` names the engine behaviour.
  Rows Charlie adds carry `custom {stat, bonus, damage}`. Ids are the old sheet's (`atk-bb` ...).
- **Resources.** One pool per limited-use thing, owned by a feature or item, `max` a number or `'pb'`.
- **Live state.** `vitals`, `combat` (conditions, self states, target states, cover, concentration,
  turn economy, roll mode, timed `effects`), `movement`, `mount`.
- **Classes** (fix pass, 2026-12-06). `classes: {id, name, subclass?, level, hitDie, spellcasting,
  saves}[]` is the truth for class levels, hit points per level, the spellcasting ability and the
  first class's saving throws (`src/model/catalog/classes.ts` fills a record from a class name).
  An older save without the list gets it once at load (upgrade `m3-class-list`: from its label when
  every part is a known class, else the old sheet's split). Commands: `addClass`, `updateClass`,
  `setClassLevel`, `removeClass`; editing the class label moves the list; `applyLevel` keeps it in
  step. **Mount** is nullable (`addMount`, `updateMount`, `removeMount`); riding is movement mode
  `mount`. **Features** may carry `activation {cost, pool?, heal?, roll?, options?}`: bonus-action
  and reaction cards are built from it and `useFeature` carries it out for any character. **Pools**
  may state `slotLevel` (spell slots named any way). `setField` checks the whole Character against
  the schema and refuses a value of the wrong shape; a failure inside any command is a refusal,
  never a throw; a save with a bad field is mended field by field at load and the screen says which.
- **Campaign, progression, settings, log, migrationNotes.**

### Effect vocabulary

`ac.base`, `ac.bonus`, `save.bonus`, `check.bonus`, `initiative.bonus`, `advantage`, `speed`, `sense`,
`resistance`, `resource`, `attack`, `cast`, `consumable`, `special {key}`, and two provenance-only
types, `proficiency` and `ability.increase`.

**When effects apply.** A feature's effects always apply. An item's effects apply while the item is
in a slot and, if it needs attunement, attuned. An effect's own `when` adds requirements: `held`,
`attuned`, `armored`, `load-within-capacity`. Rules key off ids, effect types and `special` keys,
never off names or list positions.

**Single sources of truth.** `proficiencies` and `abilities` hold the totals; `proficiency` and
`ability.increase` effects only say where they came from and are never added again. The ring's
stored spells are the truth for its levels (there is no ring pool). An item's attunement and
location replace the old `luckstone` and `shieldHeld` flags.

## Store

`dispatch(command)` runs a named function on an immer draft. The store keeps the patches (undo and
redo, 200 steps, memory only), appends one readable `LogEntry` (400 kept, saved with the game) and
saves to `localStorage['chadwick_vonbroson_v3']`. A command refuses by throwing `CommandError`; a
command that changes nothing logs nothing. Undo removes the log line with the change.

Load order: this app's save, else the old sheet's save (`chadwick_vonbroson_solo_v1`, read only,
never written or removed) migrated, else the seed. A v3 save that fails validation is copied to
`chadwick_vonbroson_v3_rejected` and reported in `problems`.

Generic commands exist now: `moveItem` (whole stack or part, merge, single-occupancy slots swap to
carried), `setItemQty`, `addItem`, `updateItem`, `removeItem`, `setAttuned`, add/update/remove for
features, spells and attacks, `spendResource`, `restoreResource`, `setResource`, `setField`.
Rules commands (`RulesCommands` in `src/engine/types.ts`) are built with the same `defineCommand`
and receive `ctx.now` and `ctx.rng`; all dice must come from `ctx.rng`.

Every command is registered in `src/engine/registry.ts` with a summary and a zod schema for its
JSON arguments; `listCommands()` returns the catalogue as JSON Schema (the seam for the AI DM
bridge) and `run(name, args)` dispatches one call. The rulings switches are stored with the
character (`settings.rulings`); `rulingsOf(character)` is the default for derive, rolls, receipts,
rules texts and every registered rules command, so `setRuling` takes effect on the next command.
The registry wraps every command so its result carries the rule warnings it introduced
(`ruleWarnings(character)` in `src/engine/warnings.ts`); bending a rule is applied and warned, never
refused. Import and reset are the undoable commands `importCharacter` and `resetCharacter`;
`replace()` (which clears the history) is no longer used by the screens.

## Engine contract

- `derive(character): Derived`. Every number is `{ total, parts: [{ label, value, sourceId }] }`.
  `Derived` lists what the screens need; `LegacyDerivedView` lists every old field name the port
  must reproduce.
- `RollEngine`: `evaluateRoll` (advantage, disadvantage, reasons), `planRoll`, `rollD20`,
  `planDamage`, `rollDamage`, `applyLucky`, `applyFavored`, `rollReceipt`, `stateSnapshot`.
- `RulesCommands`: damage, healing, casting from a chosen source, rests, new turn, conditions,
  level-up and the rest.

## How parity is tested

1. For each oracle case: `c = migrateLegacyState(case.state)`, `d = derive(c)`, then compare
   `toLegacyDerivedView(d, c)` with `case.derived` field by field, the roll verdicts with
   `case.rollMods`, and the rendered values with `case.dom` (save and skill rows, attack hit and
   damage labels, notes and averages, speed, AC formula, the `[STATE]` line).
2. For each oracle transition: run the matching command on `migrateLegacyState(before.state)` with
   `ctx.rng` fed from `randoms`, and compare with `migrateLegacyState(after.state)` and with `dock`.
3. Port first, fix second. `docs/legacy-maps/rules-engine-and-glossary.md` section 7 lists 18 places
   where the old sheet is not strict 2014 rules or contradicts itself. The port reproduces the old
   behaviour; each fix is a named switch, verified against the books and shown to Charlie before
   it is turned on.

## Decisions, and where the new model differs from the old sheet on purpose

1. **Bag of Holding weight is the sum of its items: 67.0 lb.** The old sheet showed about 65.5 from
   a typed-in 45 lb lump plus four counters and coins. Do not compare `bagEstWt` in parity tests.
2. **Weights.** A number the old sheet states is kept (including 0.5 potion, 0.25 antitoxin, 1 holy
   water, 0.05 silvered arrow, 50 coins per lb). Items it gave no weight get the 2014 PHB table
   weight (`weightSource: 'phb'`). The row "Clockwork Amulet + Masque + Shiftweave" (3 lb) is split
   1/1/1 and "Component Pouch + Thieves' Tools" (2 lb) 1/1 (`'split'`), so the load stays 76 lb and
   "190 lb (266 lb w/ gear)" holds. The PHB lists the pouch at 2 lb and the tools at 1 lb; the old
   row's total was kept.
3. **No invented numbers.** Weight is `null` (counts as 0, flagged in `Derived.load.unknownWeightIds`)
   for the Potion of Invulnerability, Potion of Superior Healing, Oil of Slipperiness and the 12
   scrolls. The Pegasus has only the stats the old sheet states. Bless has no material text.
4. **Locations as the old sheet states them.** Longbow, arrows, daggers, kits and coins are in the
   Bag (the old attack rows treated bow and dagger as ready; `DerivedAttack.readiness` reports the
   truth). The 12 scrolls are in the Bag (old header "Scribed Scrolls (Bag of Holding)"; its
   glossary suggests keeping one or two on the belt). The three loose consumables are `unplaced`.
5. **Death Ward tattoos** are one record with `qty: 2`. A used consumable keeps its record at `qty: 0`.
6. **Coins are items** (one per denomination) so they can be moved and split like anything else.
7. **Recharge.** Clockwork Amulet `recharge: 'dawn'` (old glossary tag "1/Dawn") and Masque Charm
   `'dusk'` (old label "1/Sunset"), but the old sheet refilled both on a Long Rest: `legacyRest:
   'long'` records that for parity. Which one the rest command follows is a rules-review item.
8. **Timed effects have their own durations.** The old flags `combat.shield`, `resist`, `absorb`,
   `deathWard` and `supplies.antitoxinOn` become entries in `combat.effects`. The old sheet used one
   `resist` flag for Raven Queen (one turn) and the Potion of Invulnerability (one minute); a
   migrated `resist` becomes `potion-of-invulnerability` if that potion's row was ticked, else
   `resistance-all-unknown`.
9. **Derived, no longer stored:** speed text, "w/ gear" text, hit dice strings, Sneak Attack dice
   (from the roadmap or Rogue level; `settings.manual.sneakDiceOverride` only when the save
   differed). Petrified body weight x10 is an engine rule.
10. **Fighting Style** is `features[fighting-style].choice` ('blind-fighting' or 'defense').
11. **Session notes** starting with "DM Rulings Check:" become `campaign.rulings`, one per entry.
    The old `backstory` box (labelled as the Waterdeep / Acq Inc / Rod ledger) is `campaign.ledger`.
12. **Theme is not migrated.** The new default is dark; Paper is the other theme.
13. **Spells reachable only through items** have records with `known: false` (Find Greater Steed,
    Wall of Force, Death Ward, Greater Restoration, Disguise Self) so items can point at them.
14. **Old-save text is never dropped.** Anything the parsers cannot turn into a record goes to
    `migrationNotes` verbatim; custom rows become records without effects (gear rows keep the AC
    numbers they carried). A gear row is matched to a known item by its `ck` and its name together,
    so a "Ring of Protection" no longer becomes the Ring of Spell Storing.
15. **Rewarded background text** is the old sheet's ("Persuasion & Deception, 1 gaming set, 2
    languages"); one of the readers doubts it matches the book. Rules-review item, not changed here.

## Not sourced (left null or absent)

- Weights: the three loose consumables, the 12 spell scrolls.
- Pegasus ability scores other than INT 10; its senses and languages.
- Material component text for Bless; components of the item-only spells.
- A Gaming Set item (he is proficient; the old sheet lists none among his things).
