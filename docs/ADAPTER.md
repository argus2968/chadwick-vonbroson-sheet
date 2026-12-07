# The play screen's adapter (Milestone 3)

The play screen runs on the real store (`src/store`) and engine (`src/engine`). The adapter in
`src/ui/view/adapter/` builds the `PlayController` every component reads, from the Character in
the store and `derive()`. Every action is a store dispatch of a registered command, or an engine
roll that a command then commits. There is no second copy of character data: the view is rebuilt
from the store after every change.

The Milestone 2 stand-in (`src/ui/session/session.ts` with `src/ui/view/defaultView.ts`) is no
longer used by the app. It is left in place until the lead removes it; components still import
`describeWhere` and `signed` from `session/`, and the same helpers are in `src/ui/view/format.ts`.

## Reading state and acting

```tsx
import { usePlay } from '../view/PlayContext';

function Thing() {
  const { view, live, act, outlook, sneak, ac, speed, load, preview } = usePlay();
  // view: what the character is (attacks, skills, spells, items, mount ...), rebuilt from the store
  // live: what is true now (hit points, pools, states, the roll on the outcome strip ...)
  // act:  every action
}
```

`App.tsx` creates the controller with `usePlayController()` (`src/ui/view/adapter/index.ts`) and
hands it to `<PlayProvider>`. Outside React (tests, tools) use `createPlayAdapter({ store, uiStorage,
rng, clipboard, now })`: `adapter.getController()`, `adapter.actions`, `adapter.subscribe(fn)`.

Two stores hold everything:

| Store | What | Saved under |
|---|---|---|
| The sheet store (`src/store/store.ts`) | The Character: every number, pool, state, item. Undo and redo. | `localStorage['chadwick_vonbroson_v3']` |
| The UI store (`src/ui/view/adapter/ui.ts`) | Theme, tab, open panel, the roll on the outcome strip, its DM lines, the selected item, the preview, the last warnings | `localStorage['sheet.ui.v3']` |

A reload brings back both: the same character, the same roll and DM lines on the outcome strip,
the same theme and tab.

## The command surface

Every change goes through a command registered in `src/engine/registry.ts` with a name, a one-line
summary and a zod schema for its JSON arguments. `listCommands()` returns that catalogue as data
(name, summary, JSON Schema of the arguments), for the AI DM bridge to list; `run(name, args)` and
`runCall({ name, args })` call it. A component that needs a command the controller does not wrap
calls `act.command(name, args)`, which goes through the same path (warnings, refusals, the DM line,
undo of the outcome strip).

A command result is `{ ok: true, text, roll?, warnings? }` or `{ ok: false, error }`. `warnings` are
rule warnings (`RuleWarning { code, text, source?, recordId? }`, `src/store/commands.ts`): the change
was made anyway, because guardrails warn and never block. The adapter puts them on
`live.warnings`; a refusal (malformed or impossible: no uses left, no such item) is `live.refusal`.
`act.dismissWarnings()` clears both.

Commands added in Milestone 3 (all registered):

| Command | Arguments | What |
|---|---|---|
| `setRollBar` | `{ option: 'dis' \| 'normal' \| 'adv' \| 'clockwork' \| 'inspiration' }` | The roll mode bar, one value. Clockwork without a charge, or Inspiration he does not have, is still set, with a warning. |
| `setSneakAttackMode` | `{ mode: 'auto' \| 'apply' \| 'hold' }` | The Sneak Attack control. `apply` adds the dice to the next damage roll whatever the rules say (that roll reports `sneak-attack-not-eligible` and uses the setting up). `hold` keeps them for later. |
| `rechargeAt` | `{ when: 'dawn' \| 'dusk' }` | Refills the pools that recharge at dawn (Clockwork Amulet) or dusk (Masque Charm). |
| `recordRoll` | `{ roll: { title, total, detail, tag } }` | Logs a roll that changes nothing (dice pad, Booming Blade movement, Green-Flame splash). |
| `useFeature` | `{ featureId, option? }` | A feature with no dice: Steady Aim, Cunning Action (`option` Dash / Disengage / Hide). Marks the bonus action. |

## What each action does

| Action | Command or roll |
|---|---|
| `roll(spec)` | `planRoll` (engine) for the context named by `spec.id`, `rollD20`, then `commitRoll { roll }` (which spends Inspiration, ends Hidden, marks the action, disarms the Clockwork Amulet, marks death save pips, as the result lists) |
| `rollDamage(attackId)` | `planDamage` with the last d20 roll as `afterRoll` (so a crit doubles and Sneak Attack follows the roll that was made), `rollDamage`, then `commitRoll { damage }` |
| `rollRider(attackId, key)` / `rollFollowUp` | `rollFollowUp` (engine), then `recordRoll` |
| `boostRoll('lucky' \| 'favored')` | `applyLucky` / `applyFavored` on the last d20 roll (death saves too), then `commitRoll` |
| `rollDice(sides, count)` | the dice pad: `rollQuickDie` x count, then `recordRoll` |
| `rollDeathSave()` | `roll(view.deathSave)`: the bonuses from derive, a natural 20 regains 1 hit point, a natural 1 counts as two failures |
| `setDeathSaves(s, f)` | `setDeathSaves` |
| `rollMount('attack' \| 'save', ability?)` | `roll` of the mount's specs: contexts `mount-attack` / `mount-save`, isolated from his states, Bless and roll mode |
| `setMountHp(hp)` | `setMountHp` |
| `damage(n)` / `heal(n)` / `setTempHp(n)` | `applyDamage` / `heal` / `setTempHp` |
| `toggleState(group, id)` | `toggleCondition` / `toggleSelfState` / `toggleTargetState` |
| `setRollBar(o)` / `setRollMode(m)` | `setRollBar` |
| `setSneakMode(m)` | `setSneakAttackMode` |
| `rest('short' \| 'long')` / `rechargeAt(when)` | `shortRest` / `longRest` / `rechargeAt` |
| `rollHitDie(die)` | `spendHitDie` (rolls die + CON in the command) |
| `setHitDie(die, n)` | `setField` on `vitals.hitDice.<die>.cur` |
| `setPool(id, n)` | `setResource`; for the spell-storing item's id, a cast from it or a reload |
| `castSpell(spellId, sourceId)` | `castSpell` with the source named by `sourceId` (see Spells below) |
| `castReaction(id, sourceId?)` | a reaction spell: `castSpell` (no source = the old one-click order); Uncanny Dodge: `uncannyDodge`; an attack row: `roll` of its to-hit |
| `resolveDefense(option, source, damage)` | Shield: cast it; Uncanny Dodge: `uncannyDodge` then `applyDamage` half (quarter with resistance to all); none: `applyDamage` (half with resistance) |
| `storeSpellInRing(spell, level, fromSlot)` / `setRingStored(i, b)` | `storeSpellInRing` / a cast from the item or `reloadRing` |
| `scribeScroll(spell)` | `scribeScroll` |
| `useItem(id)` | `useItem` (potions roll in the command) |
| `useBonusAction(id, option)` | `secondWind`, `ravenQueenStep`, or `useFeature` |
| `moveItem(id, where)` | `moveItem` with the view location turned into the model location |
| `toggleEconomy`, `newTurn`, `setCover`, `setExhaustion`, `setConcentration`, `toggleInspiration`, `setMoveMode`, `toggleShieldSpell`, `answerConcentration` | the command of that name (`toggleEffect { key: 'shield-spell' }`, `keepConcentration` / `dropConcentration`) |
| `undo()` / `redo()` | the store's undo and redo. The outcome strip (roll, DM lines) goes back and forward with the change it belongs to. |
| `command(name, args)` | any registered command |
| UI-only: `setTheme` ('paper' \| 'dark' \| 'grimoire'), `setTab`, `togglePanel`, `openPanel`, `closePanel`, `setPinned`, `setPickerOpen`, `setSearchOpen`, `setPreview`, `selectItem`, `dismissRoll`, `toggleAutoCopy`, `copyLastRoll`, `dismissWarnings` | the UI store |

## Fields added to the contract (`src/ui/view/controller.ts`, `types.ts`)

Nothing was renamed or reshaped; these are additions.

`live`:

| Field | What |
|---|---|
| `redoDepth` | how many undone changes Redo can bring back |
| `rollBar` | `{ value, options: { id, label, available, reason?, note? }[] }`; `id` is `'dis' \| 'normal' \| 'adv' \| 'clockwork' \| 'inspiration'` |
| `sneakMode` | `'auto' \| 'apply' \| 'hold'` |
| `deathSaves` | `{ successes, failures }` |
| `atZero` | at 0 hit points (show the death save widget) |
| `mountHp`, `mountSummoned` | the mount now |
| `ringSpells` | stored spells of the spell-storing item, in order; each takes `level` pips of its pool |
| `active` | active conditions, states, target states, timed effects and concentration: `{ id, group, name, tag, term? }` |
| `warnings`, `refusal` | the last action's rule warnings and refusal |
| `playState` | see Feedback |
| `clockworkArmed` | the Clockwork Amulet is armed |

`RollOutlook.flat10`: the Clockwork Amulet is armed and charged (no die, the d20 counts as 10;
disadvantage still blocks Sneak Attack).

`view`:

| Field | What |
|---|---|
| `spells` | `SpellView[]`: id, name, level, known, castingTime, concentration, components text, school, brief, term, `sources` |
| `ring` | `RingView \| null`: the spell-storing item, its capacity and the spells that can be stored |
| `mount` | `MountView \| null`: name, hpMax, ac, acWithShield, speed, attack (`toHit` RollSpec, damage), saves (RollSpecs), sharedSpells |
| `deathSave` | the death save RollSpec |
| `terms` | tooltip keys of the derived numbers: `ac`, `acBase`, `initiative`, `passivePerception`, `passiveInsight`, `passiveInvestigation`, `spellSaveDc`, `spellAttack`, `load`, `speed`, `fly`, `maxHp`, `proficiencyBonus`, `deathSave`, `concentrationSave` |
| `dicePad` | die sizes of the quick dice pad: 4, 6, 8, 10, 12, 20, 100 |

On entities: `AttackView.modeLabel` ('Melee' / 'Thrown' when one weapon has a row for each),
`ready`, `readiness`, `hitLabel`, `average`, `recordId`; `RollSpec.term`; `term` on skills, saves,
tools, abilities, states, hit dice; `ToolView.id`, `rank`; `FeatureLine.id`; `BonusActionView.featureId`;
`SpellSource.itemId`, `blockedBy`; `Pool.kind` ('pool' / 'slots' / 'storage'), `die`.

### Tooltip keys (`term`)

Every entity the view hands out carries a stable key. It is the record's glossary key when it has
rules text, else a computed key: `roll:<roll id>`, `card:<breakdown id>` (src/rules/breakdown.ts:
`card:ac`, `card:skill-stealth`, `card:attack-hit-atk-bb`, ...), `state:<id>`, `item:<id>`,
`feature:<id>`, `pool:<id>`, `spell:<id>`. Every key has a card (src/ui/tooltips/dynamic.ts): the
`feature:`, `pool:` and `spell:` kinds use the record's glossary entry when it has one, else a card
generated from the record's own fields, so a record he makes himself has a card too; the mount's
rolls and `proficiency-bonus` have cards. `tests/unit/tooltips.coverage.test.ts` walks every key
the adapter hands out for the real character and fails on a key without a card or a link inside a
card that leads nowhere. Cards read the character from `setTermsCharacter` (src/ui/tooltips/rules.ts;
default: the app's sheet store, the store the adapter runs on).

### Roll ids

`spec.id` names the roll and picks the engine context (`src/ui/view/adapter/context.ts`):
`check:STR`, `save:DEX`, `skill:<Skill Name>`, `tool:<tool id>`, `attack:<attack id>`,
`initiative`, `save:concentration`, `death-save`, `spell-attack`, `mount:attack`, `mount:save:DEX`.

### Spells and sources

A source id is `<kind>:<id>`: `slot:<slot pool id>`, `ring:<item id>`, `scroll:<item id>`,
`item:<item id>` (a tattoo, the Masque Charm), `at-will:` (a cantrip; casting a concentration
cantrip from it starts concentration). `castSpell(spellId, sourceId)` spends exactly that source.
`blockedBy` says when the cast would be refused now (a verbal spell inside Silence); `caveat`
says when it costs something to get (a scroll in the Bag of Holding: 1 action to retrieve).

### Attacks

Rows come from `character.attacks`. The plain +1 Rapier (`atk-rapier`) and the melee Silvered
Dagger (`atk-dag-melee`) are default rows now; a save made before Milestone 3 gains them once at
load (`src/model/upgrade.ts`, `settings.upgrades`), so a row Charlie deletes stays deleted. The
name is the spell's when a spell rides on the attack, else the weapon's; `weapon` is the weapon,
'Cantrip', or the mode ('Melee', 'Thrown') when one weapon has both rows. `riders` are the
follow-ups (Booming Blade movement, Green-Flame splash), rolled with `rollRider`.

### The DM line

Every DM line comes from the engine's receipts (`src/engine/receipts.ts`): `rollReceipt` for rolls
(an attack and the damage rolled after it make one paired line), `actionReceipt` for game events
that are not rolls (damage taken, healing, a spell cast, an item used, a rest, a condition, a
concentration change): `[ACTION] <log line> [status]`. `live.dmLines` holds the lines of the last
action; `dmText` is them joined. Screen toggles (roll bar, Sneak Attack control, cover, target
states) write no DM line. Auto copy copies a new roll as it is made.

## Feedback: play events and play state

`src/ui/view/feedback.ts`. The effects layer and the audio engine subscribe here; nothing plays a
sound for a game reason directly.

```ts
import { onPlayEvent, onPlayState, getPlayState } from '../view/feedback';
const stop = onPlayEvent((e) => { /* e.kind, e.tags, e.amount, e.sourceId, e.text */ });
const stop2 = onPlayState((state, previous) => { /* state.hidden, state.lowHp ... */ });
```

Events (`PlayEvent.kind`): `roll` (tags: `roll` kind, `mode` incl. `flat10`, `natural` 20 / 1,
`crit`), `critical-hit`, `attack-miss` (natural 1), `attack-hit` (damage rolled after an attack roll
of the same row: the player says it hit by rolling damage; tags `damageTypes`, `school`,
`delivery`, `crit`), `damage-dealt` (`damageTypes`, `crit`, `delivery`), `damage-taken` (`amount`),
`healing`, `temp-hp`, `condition-gained` / `condition-lost` (`condition`: the 5e id),
`state-gained` / `state-lost` (Hidden, Mounted ...), `pool-spent` / `pool-restored` (`pool`, also
the spell-storing item), `spell-cast`, `item-used`, `rest` (`rest`: short / long / dawn / dusk),
`new-turn`, `dropped-to-zero`, `revived`, `death-save` (`deathSave`: success / failure /
two-failures), `undo`, `redo`.

Character changes are found by comparing the Character before and after each change in the store
(`src/ui/view/adapter/events.ts`), so they fire whoever made the change: a click, undo, a panel
that dispatches directly, a remote caller. Roll events come from the adapter's rolls. `damage-taken`
has no damage type yet (the damage box takes a number only).

Play state (`PlayState`): `hidden`, `lowHp` (at or below a quarter of the maximum, above 0),
`hpFraction`, `concentrating`, `mounted`, `atZero`, `conditions`, `states`. Also on `live.playState`.

The direct effect calls components make today (`src/ui/seams/fx.ts`, `sound.ts`) keep working.

Sound follows the bus: `connectAudio()` (`src/ui/audio/bridge.ts`, started once in `App.tsx`) maps
each play event kind to synth cues and the play state to a master low-pass. Event kinds whose effect
sequence already plays cues (critical hit, hit, miss, damage taken, drop to 0, rest, conditions, a
rolled heal) and HP changes (the split-flap numeral) map to nothing there, so nothing sounds twice.
It also listens to the editing kit's `sheet:edit` events.

## Rule switches

The switches of `src/engine/rulings.ts` are stored with the character (`settings.rulings`, only the
ones that differ from the default). `rulingsOf(character)` gives the rulings a character plays
under; `derive`, the roll engine, the receipts, the rules texts and every registered command use it
by default, so a switch flipped with `setRuling` takes effect on the next command and the next
view. The default of every switch is the old sheet's behaviour; nothing from docs/RULES-REVIEW.md
is applied until Charlie flips it. See "Editing commands" below.

## Tests

`tests/unit/adapter.test.ts` drives the adapter with a memory store and chosen dice: the view from
the Character, every action, undo and redo, reload, the roll bar, the Sneak Attack control, the
dice pad, Lucky and Favored, death saves, the Pegasus, rests, spells and the Ring, previews, the
command catalogue, the play events and state, and the one-time upgrade of older saves.

## Editing commands (Milestone 3, engine part 2)

Every edit a player or an AI DM makes is a registered command: name, one-line summary, zod schema
of its JSON arguments, undo, a log line. `listCommands()` lists them with JSON Schemas. Call them
from a component with `act.command(name, args)`; from outside with `run(name, args)` /
`runCall({ name, args })` (`src/engine/registry.ts`).

### Guardrails warn, they never block

An edit that only bends the rules is applied. Every registered command returns the rule warnings
it introduced in `DispatchResult.warnings` (the adapter puts them on `live.warnings`). The schemas
reject malformed data only. A refusal (`ok: false`) means malformed or impossible: no such record,
no uses left, a file that is not a character.

`ruleWarnings(character)` (`src/engine/warnings.ts`) lists everything that is bent now, for any
character. Each entry: `{ id, code, text, source?, recordId?, severity }`; `id` is stable
(`<code>` or `<code>:<record id>`), `severity` is `'warning'` (bends a rule) or `'info'` (a
hand-set number that differs from the rules). The default character has none.

| code | when | source |
|---|---|---|
| `ability-above-20` | an ability score above 20 (`recordId` the ability) | PHB p. 173 |
| `expertise-not-granted` | Expertise in a skill or tool that no `proficiency` effect with rank 2 grants (`recordId` `skill:<key>` / `tool:<id>`) | PHB p. 96 |
| `save-proficiency-not-granted` | a save proficiency no `proficiency` effect grants (`save:<ability>`) | PHB p. 179 |
| `attunement-limit` | more than 3 attuned items (`recordId` the first one over) | DMG p. 138 |
| `pool-above-max` | a pool's uses above its maximum | |
| `hit-dice-above-max` | hit dice left above the total (`hit-dice:<die>`) | PHB p. 186 |
| `storage-over-capacity`, `storage-holds-cantrip`, `storage-below-spell-level` | a spell-storing item over its levels, holding a cantrip, or a spell below its level | DMG p. 192 |
| `load-over-capacity` | carried load above STR × 15 | PHB p. 176 |
| `max-hp-override` (info) | max HP differs from what the active rule gives | PHB p. 15 when the house rule is off |
| `spell-not-known` (command only) | a slot cast of a spell he does not know | PHB p. 201 |
| `verbal-in-silence` (command only) | a verbal spell cast from a slot (or a scroll under the strict ruling) inside Silence | PHB p. 275 |
| `condition-immune` (command only) | a condition put on while he is immune to it: Surprised with Alert, Paralyzed or Restrained under the Oil of Slipperiness | PHB p. 165 / DMG p. 184 |

Plain skill and tool proficiencies are not checked: a class's skill picks are not recorded as
effects, so an unsourced proficiency cannot be told from a pick.

Changed from refusing to applying with a warning: `setResource` above the maximum,
`storeSpellInRing` / `reloadRing` beyond capacity, a cantrip, or a spell below its level, and
`castSpell` from a slot of a spell he does not know, and (stage B) `castSpell` of a verbal spell
from a slot, or a scroll under the strict scroll ruling, inside Silence (`verbal-in-silence`, PHB
p. 275; the parity tests list it as an explained difference, tests/oracle/README.md), and (stage
B, combat track) `toggleCondition` of a condition he is immune to: Surprised while he has Alert,
Paralyzed or Restrained under the Oil with the ruling `oilNegatesParalyzedAndRestrained` on
(`condition-immune`, PHB p. 165 / DMG p. 184; explained differences in tests/oracle/README.md), and (stage B, integration) `act.rollDamage` of a verbal save cantrip (Mind Sliver) inside Silence: the engine's damage plan still carries `blockedBy`, but the adapter rolls it and sets the warning `verbal-in-silence`. Still clamped: `setHp` to 0 ...
effective maximum, `restoreResource` to the maximum.

### Commands

Character

| Command | Arguments | What |
|---|---|---|
| `setAbilityScore` | `{ ability: 'STR'..'CHA', score: 1..30 }` | above 20 warns; CON moves max HP |
| `setMaxHp` | `{ maxHp: number >= 1 }` | a hand-set max HP (info warning when it differs from the rule) |
| `resetMaxHp` | none | max HP back to the active rule's figure |
| `setHouseRule` | `{ id: 'maxHpPerLevel', on: boolean }` | the house rule; max HP follows when it was the old rule's figure |
| `setSpeed` | `{ walk?: number \| null, bonus?: integer, text?: string }` | `walk` replaces the features' base walk (null = features), `bonus` adds feet, `text` shown instead of the computed speed |
| `setAcModifier` | `{ value: integer }` | the manual AC correction |
| `setSkillRank` | `{ skill, rank?: 0 \| 1 \| 2 }` | without rank it cycles |
| `setToolRank` | `{ toolId, rank?: 0 \| 1 \| 2 }` | |
| `addTool` / `removeTool` / `renameTool` | `{ name, rank? }` / `{ toolId }` / `{ toolId, name }` | tool list |
| `setSaveProficiency` | `{ ability, proficient? }` | |
| `addProficiency` / `removeProficiency` | `{ list: 'languages' \| 'armor' \| 'weapons', value }` | |
| `setProficiencyList` | `{ list, values: string[] }` | replaces the list |
| `updateIdentity` | `{ patch: { name?, player?, alignment?, race?, background?, classLabel?, experienceLabel?, spellcastingLabel?, details?: { age?, height?, eyes?, skin?, hair?, bodyWeightLb? }, roleplay?: { personality?, ideals?, bonds?, flaws? } } }` | only the fields given change |
| `setBodyWeight`, `setFightingStyle`, `setSneakDice`, `setTranceTools` | as before | |

Records (each also has the schema of its record type in `src/model/schema.ts`)

| Command | Arguments |
|---|---|
| `add:attacks` / `update:attacks` / `remove:attacks` | `{ value: AttackEntry, index? }` / `{ id, patch }` / `{ id }` |
| `add:spells` / `update:spells` / `remove:spells` | same shape |
| `add:features` / `update:features` / `remove:features` | same shape (class, subclass, race, feat, background, gift, custom: `source.kind`) |
| `add:resources` / `update:resources` / `remove:resources` | same shape; removing drops the `resource` effects that point at it |
| `add:playbook` / `update:playbook` / `remove:playbook` | `PlaybookCard` |
| `add:journal` / `update:journal` / `remove:journal` | `JournalEntry { id, at, title, text }` |
| `add:places` / `update:places` / `remove:places` | `Place { id, name, note }`; removing leaves what was there unplaced |
| `addItem` / `updateItem` / `removeItem` / `moveItem` / `setItemQty` / `setAttuned` | as before; `updateItem` takes `image` (data: URL or null) and `origin` too |
| `setItemCharges` | `{ itemId, max: number \| null, cur?, recharge?: 'short' \| 'long' \| 'dawn' \| 'dusk' \| 'manual' }`: charges are a pool the item owns (`chargesPoolOf(c, itemId)`); `max: null` removes it |
| `setCoins` / `addCoins` | `{ denomination, qty }` |
| `setResource` | `{ id, cur }` (above the maximum warns) |

Records added in this pass (all optional fields, so older saves validate unchanged):

- `origin?: 'official' | 'homebrew'` on items, features, spells, attacks, pools and play guide cards:
  the source tag. A homebrew record is the same type and the rules treat it the same.
- `Item.image?: string | null`.
- `AttackEntry.custom` is now `CustomAttack { stat: ability \| 'SAVE' \| 'none', bonus, damage,
  proficient?, damageTypes?, range?, properties?, riders?: { id, name, dice, damageType?, note? }[],
  saveAbility? }`. `stat: 'none'` = only `bonus` (plus the proficiency bonus unless
  `proficient: false`). `damageTypes` are given to the dice in order. Riders show on the attack
  view as `riders` with id `custom:<rider id>` and roll with `act.rollRider(attackId, id)`
  (`rollAttackRider` in `src/engine/rolls/pad.ts`).
- `Settings.manual.walkSpeed?`, `Settings.manual.speedBonus?`, `Settings.rulings?`.
- `Character.playbook?: PlaybookCard[]` (older saves gain the 12 default cards once: upgrade
  `m3-playbook`).

Rulings

| Command | Arguments | What |
|---|---|---|
| `setRuling` | `{ id: <switch id>, value: boolean }` | true = the old sheet's behaviour (default), false = the books |
| `resetRulings` | none | every switch back to the default |
| `setBootsMode` | `{ mode?: 'standard' \| 'sprint50' \| 'raw-broom' }` | the Shadow-Step Boots house rule |

Levels: `applyLevel { level }` applies any level of the plan in one command.

Campaign

| Command | Arguments |
|---|---|
| `setRodSegment` | `{ index: 0..6, state?: 0 \| 1 \| 2 }` (without state it cycles) |
| `setCampaignText` | `{ field: 'acqRole' \| 'acqHq' \| 'ledger' \| 'sessionNotes' \| 'combatNotes', text }` |
| `setDmRulings` | `{ rulings: string[] }` |

The whole sheet

| Command / function | What |
|---|---|
| `importCharacter { data }` | `data` is JSON text or an object: this app's export or the old sheet's save. A bad file is refused and nothing changes (`error` says why). Undoable. |
| `resetCharacter` | back to `makeDefaultCharacter()`. Undoable. (The 2-click safety is the UI's.) |
| `exportJson(character)` | `src/store/persistence.ts`: pretty JSON for download and copy. |

### Panel data (pure functions, any character; all exported from `src/engine`)

| Function | Returns |
|---|---|
| `ruleWarnings(c)` | the rule warnings above |
| `listRulings(c)` | 30 `RulingView { id, title, oldSheet, books, source, review, verdict, value, defaultValue, followsBooks, command }` in the order of `rulings.ts`; texts from docs/RULES-REVIEW.md |
| `listHouseRules(c)` | `HouseRuleView[]`: `maxHpPerLevel` (toggle, `setHouseRule`) and, when he has an item with the boots' behaviour, `shadowStepBoots` (value = `movement.bootsMode`, `options`, `setBootsMode`) |
| `previewLevel(c, level)` | `LevelPreview`: class label, max HP, HP, proficiency bonus, Sneak Attack dice, hit dice, ability scores, skill and tool ranks, features / pools / attacks added and removed, new rule warnings, the log line. Runs `applyLevel` on a copy, so it matches Apply. |
| `levelRoadmap(c)` | the plan's rows (level, class label, max HP for his CON, Sneak Attack dice, hit dice, description with `{{key\|label}}` links, `current`, the `applyLevel` call) |
| `playbookView(c)` | `{ categories: [{ id: 'all' \| category, label, count }], cards: PlaybookCardView[] }`: texts with live numbers filled in, `{{key\|label}}` links and the old HTML emphasis kept for the rich text renderer, `record` for the editor |
| `renderPlaybookText(text, playbookValues(c))` | fills `{=expression\|format}` placeholders (names listed in `src/engine/playbook.ts`) |
| `campaignView(c)` | tracker (`badge` "0 / 7 Secured", segments with name, state, label, symbol), the text fields with the old labels, DM rulings, journal |
| `featureGroups(c)` | features grouped: class, subclass, race, feat, background, gift, other |
| `poolViews(c)` | every pool with its current maximum, owner name, `over` |
| `chargesPoolOf(c, itemId)` | the pool that holds an item's charges |
| `previewCommand(c, name, args)` | runs any rules command on a copy (no store, no log, no undo step) and returns `{ ok, character, text, warnings }` or `{ ok: false, error }`: what a press would change, before the press (src/engine/preview.ts) |

Labels as data: `src/model/catalog/campaign.ts` (tracker, campaign fields, details, roleplay),
`src/model/catalog/playbook.ts` (`PLAYBOOK_CATEGORIES`, `PLAYBOOK_TITLE`, `DEFAULT_PLAYBOOK`).

The search index (`src/rules/search.ts`) also holds attacks, pools, play guide cards, rulings and
house rules (`SearchKind` gained `attack`, `pool`, `playbook`, `ruling`, `house-rule`).

## The table (docs/design/briefs/M3-table.md)

The play screen's middle is `src/ui/table`: a stage, a rail and a hand of cards on the same
controller. What it needed from the contract (`src/ui/view/controller.ts`), all screen state in the
UI store (`sheet.ui.v3`) except where a command is named:

| Member | What it is |
| --- | --- |
| `live.turn` | `{ phase: 'mine' \| 'theirs', lines, text }`. `lines`: one entry per thing done this turn, without the status block (an attack roll and the damage rolled after it are one entry). `text`: the line End turn writes. Entries are added by the adapter's `dispatch` and `commitD20` while `phase` is `'mine'`; `newTurn`, the rests and `rechargeAt` are not entries. Undo puts the entries back with the outcome. |
| `live.target` | `{ ac, hitAt, missAt }`: the target's armor class when he typed it, else the lowest total known to hit and the highest known to miss. When they meet (`hitAt === missAt + 1`) `ac` is pinned. |
| `live.verdict` | `{ result: 'hit' \| 'miss', by: 'dice' \| 'ac' \| 'answer' }` for the attack roll on the stage, or null while nobody knows. Order: a natural 20 or 1, then his answer, then the armor class or its bounds. |
| `act.judge(result)` | His answer for the attack roll on the stage. Updates the target's bounds, stores the verdict for that roll, writes `-> MISS` on the turn's entry for a miss, publishes `attack-hit` / `attack-miss`. No command: nothing of the character changes. |
| `act.setTargetAc(ac \| null)` | The armor class the DM gave; null forgets it. |
| `act.newTarget()` | Forgets the armor class and its bounds and switches off every target state (`toggleTargetState` per state that is on). |
| `act.endTurn()` | Writes `turnReceipt(character, lines)` as the DM line, copies it (whatever Auto-copy says), clears the turn's entries and the stage (`lastRoll`), sets `phase: 'theirs'`. Resolves to whether the text reached the clipboard. No command. |
| `act.startTurn()` | The `newTurn` command without a DM line (`{ dm: false }`), then `phase: 'mine'` and a clear stage. |
| `facts(attackId)` | The self and target states that are on, and the ones that would change this attack's dice or Sneak Attack if they were the other way, each with the outlook it would give. Worked out with `toggleSelfState` / `toggleTargetState` on a copy; cached per character. |
| `after(name, args)` | A registered command run on a copy (`runOn`, no store, no log, no undo step): `{ controller, text, warnings }`, or null when it would be refused. The slips read "what would change" from it (`src/ui/table/changes.ts` compares two controllers). Cached per character. |

Engine: `turnReceipt(character, lines, rulings?)` and `receiptBody(line)` in `src/engine/receipts.ts`
(exported from `src/engine/rolls.ts`): `[TURN] a | b | c [HP ... ]`, or `[TURN] No action taken. [...]`.

Tokens: the engine marks the action, bonus action and reaction for the commands that have always
marked them (attack rolls, `useFeature`, `secondWind`, `ravenQueenStep`, `castSpell` by casting
time, the Dodge state). For the rest (`useItem`, a save cantrip) the table spends the token with
`toggleEconomy` after the card resolves (`src/ui/table/play.ts`, `spendToken`), so every card costs
what its lane says.

The table's own screen state (which card is on the stage, the question the stage is asking, the
open slip, the attack the DM rolled) is `src/ui/table/store.ts`; it holds no character data.

### Added in round 1 of the table's review (2026-12-07)

| Member | What it is |
| --- | --- |
| `stagePlan` | For the attack roll on the stage: `{ attackId, crit, terms, flat, sneak, asks }`, worked out by `planDamage(c, attackId, { afterRoll })` for the roll as it was made, so the dice printed on Hit are the dice the damage rolls. `sneak` is `{ applies, reason, dice, usedThisTurn }`. `asks` are the target states whose toggle would make Sneak Attack apply to that very roll (never a state that would have changed its dice). Null when the stage holds no attack roll. |
| `live.fate` | `{ kind: 'dead', by: 'saves' \| 'massive', left?, max? }`, `{ kind: 'stable' }`, or null. The table locks the hand and the tokens on `dead`. |
| `live.rules` | `{ luckyLeavesDeathMarks, sneakEveryAttack, zeroHpKeepsConcentration }`: the three unsigned rulings the table has to be honest about (RULES-REVIEW #12, #8, M3-Z1). Read-only. |
| `act.note(text)` | Adds one entry to the turn's lines without a command (an attack on him typed during their turn: "Attacked: 23 vs AC 21, 18 dmg · Shield (reaction)"). |
| `act.revive()` | "The DM brought me back": `setDeathSaves { 0, 0 }`, then `setHp 1` (two commands, two undo steps), with a note on the turn's lines. |
| `act.damage` / `resolveDefense` | Go through `takeDamage`: `applyDamage`, then, on massive damage (PHB p. 197), `setDeathSaves { 0, 3 }` as a second command (RULES-REVIEW M3-Z3). |
| `act.rollDeathSave` | Refused at three failures or three successes (RULES-REVIEW M3-Z2). |
| `act.endTurn` / `act.startTurn` | Entries are collected in both phases. `startTurn` writes what happened on their turn as `[THEIR TURN] a \| b [HP ...]` and copies it. Undo right after End turn takes End turn back (the stage, the turn's entries, the DM line). |

Engine: the command `changeGear { moves: [{ id, to, qty? }], spend?: 'action' \| 'bonus' }`
(`src/engine/commands/items.ts`, registered in `src/engine/registry.ts`) runs each move as `moveItem`
does and marks the action or bonus action, as one undo step. The table uses it for "Switch to the
Longbow: +1 Rapier away, Sentinel Shield off" and for donning or doffing a shield (PHB p. 146: one
action). Test: `tests/unit/engine/commands.registry.test.ts`.

Layout rule the checks hold: the stage (`.ev`) keeps one height through a turn, so the hand under it
never moves when a roll lands. `node scripts/checks/table/r1-turn.mjs [--w --h --theme --out]` plays
one full turn by pointer and prints "the hand stayed N px under the stage's top" or where it moved;
`node scripts/checks/table/r1-cases.mjs` plays the rules cases (longbow from hiding, 0 hit points,
dead, massive damage, Booming Blade's rider, the Cloak). Both need the dev server on port 5270
(`TABLE_URL` to change it). Pass absolute paths to `scripts/checks/table/look.mjs`: a relative
output path is written under `docs/design/shots/m3/table/`.
