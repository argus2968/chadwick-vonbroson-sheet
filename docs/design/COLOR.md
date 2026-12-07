# Colour system (Milestone 3)

Rewritten 2026-12-06. It replaces the four-ink "quiet at rest" document, which described a palette
Charlie rejected. Source of truth for values: `src/styles/tokens.css`. Where this file and the
stylesheet disagree, the stylesheet is right and this file is out of date.

Direction, not law (project `CLAUDE.md`, art direction): the references are inspirations, and a
deliberate, good exception beats obedience to any line here.

## 1. The idea

Charlie, 2026-12-06: "Right now 95% of the screen is just Red + Ochre + Black because Green and
Purple are trapped inside tiny marks."

The sheet prints in five inks. Each ink has one job, and it owns that job as area: plates, cards,
bands, meters and buttons, laid out as regions. Colour says what a thing does before it is read.
The frame he approved stays: charcoal mast, warm stock, vermilion disc.

| Territory | Ink | Means |
| --- | --- | --- |
| offence | vermilion | attacks and damage; danger when it escalates (low hit points, a miss, harm) |
| defence | cobalt | armor class, wards, abjuration, resistance, damage taken less, a saving throw |
| tempo | ochre | the turn, initiative and speed, advantage and rerolls, what is armed, selected or next |
| heal | emerald | hit points regained, temporary hit points, restoration, potions; a pass |
| arcane | amethyst | spell sources, concentration, attunement, teleports and planar magic, psychic and force |

## 2. What each territory owns, by surface

Styles: `src/styles/territory.css` (one file, in this order). Frames: `docs/design/shots/m3/colour/`.

**Offence (vermilion)**
- The sun at rest and after an attack or damage roll; the blade under it.
- The to-hit plate of every weapon attack; rider keys (Booming Blade's move trigger, the
  Green-Flame splash); the opportunity attack's tile and keys in the defend block.
- The Damage control under the hit points; the Take key of the defend block.
- Danger: the lost part of the hit point meter (a vermilion dot screen), the numeral and the meter
  at a quarter of hit points or less, the strike through a failed verdict, a suppressed Cloak.

**Defence (cobalt)**
- The armor class emblem: a lit shield plate with a cream keyline. The Shield spell lays a cream
  chief across it; cover darkens its foot. The Cloak of Displacement chip beside it.
- The defend block: its "Off your turn" label plate and the lead tile of every ward (Shield,
  Absorb Elements, Uncanny Dodge), the Use key, the concentration save key.
- The sun after a saving throw. Items that ward (a Death Ward tattoo): tile and Activate key.

**Tempo (ochre)**
- The ticket (initiative and every speed), the three turn tokens and New turn, the selected scene.
- Advantage: with it armed, every to-hit plate turns ochre and the rows carry an ochre band.
- The lead switches on the rail are keyed in ochre (the ones that harm, in vermilion). Rerolls:
  Lucky and Favored by the Gods (keys on the strip, pool bands, round pips). A bonus action that
  is only tempo (Cunning Action, Steady Aim) is a plain card with an ochre cost block, and turns
  ochre while pointed at.

**Heal (emerald)**
- The hit point meter: a 20 px band under the numeral. Healing that is sure is a solid band,
  healing that may come is dots, temporary hit points are a line screen.
- The Temp plate above the numeral; the Heal control (an idle plate until an amount is typed, then
  the full ink).
- A healing action's card (Second Wind is an emerald card); its pool band and pip; hit dice (band
  and stubs: healing held in reserve).
- Potions in items at hand: lead tile and Drink key, row after row, so the potions read as a block.
- The sun and the dice after healing. A pass: the verdict stamp of a hit, a pass or a save is a
  solid emerald plate (a critical hit keeps the ochre plate).

**Arcane (amethyst)**
- The to-hit or save plate of an attack whose first damage type is psychic or force (Mind
  Sliver), the rule over its row, the foot of its damage plate, its damage mark.
- Concentration, under the hit points that threaten it: an idle plate with a lit sigil; holding a
  spell lights the whole plate.
- Every spell source wherever it appears: the Slot, Ring and Scroll keys of a reaction.
- Spell pools: sorcerer slots, the Ring of Spell Storing (bands; uses are cut as gems). A planar
  action's card and pool (Blessing of the Raven Queen).
- Attunement in the inventory: gem pips, and an "attuned" chip on each attuned item.
- The sun after an arcane roll; the Cast row of the explore scene.

**Deliberately not coloured.** Abilities, saves, passives, skills, tools and the features list are
reference text: they stay in the sheet's own ink, so the coloured regions stay regions. Rarity is
said in weight, not ink. A pool the view links to nothing that spends it is a plain plate
(section 9).

### Measured area

Share of a frame's pixels printed in each ink (saturated pixels binned by hue, so the dim idle
plates are mostly not counted; Paper; "before" is the layout pass's frame of the same view):

| Frame | vermilion | ochre | emerald | cobalt | amethyst |
| --- | --- | --- | --- | --- | --- |
| 1280 x 1300 at rest, before | 12.2% | 2.9% | 0.0% | 1.5% | 0.1% |
| 1280 x 1300 at rest | 12.2% | 3.0% | 0.7% | 1.4% | 1.1% |
| 1280 whole page at rest, before | 8.8% | 2.5% | 0.0% | 1.3% | 0.1% |
| 1280 whole page at rest | 9.1% | 3.1% | 1.6% | 1.1% | 1.9% |
| 1280 x 1300, the lower screen (rail, cards, pools) | 4.9% | 1.7% | 1.9% | 0.4% | 2.2% |
| 1280 x 1300 after a heal | 6.5% | 4.3% | 6.9% | 1.3% | 1.1% |
| 1280 x 1300, advantage armed | 8.1% | 9.7% | 0.7% | 1.7% | 1.1% |
| 960 x 1040 at rest | 11.1% | 5.1% | 0.5% | 2.2% | 1.6% |

After the turn was set beside the attacks and the weapon tiles stopped printing solid (proof
round; frames in `docs/design/shots/m3/proof/styles-fix/final/`, from the built single file):

| Frame | vermilion | ochre | emerald | cobalt | amethyst |
| --- | --- | --- | --- | --- | --- |
| 1280 x 1300 at rest, Paper | 8.2% | 4.3% | 1.9% | 1.3% | 2.5% |
| 1280 x 1300 at rest, Dark | 8.3% | 4.3% | 1.9% | 1.4% | 2.9% |
| 1280 x 1300 at rest, Grimoire (crimson, brass) | 4.1% | 7.4% | 1.7% | 0.6% | 2.5% |
| 1280 whole page at rest, Paper | 6.4% | 3.3% | 1.6% | 1.1% | 1.9% |
| 1920 x 1080 at rest, Paper | 7.3% | 3.4% | 1.6% | 1.3% | 2.0% |

The disc alone is 6.1 points of the vermilion on the first screen (measured on the frame: the
region of the disc holds 6.1% of the frame's pixels in vermilion, the main column under it 0.8%,
the side column 0.8%), so vermilion stays the largest single ink while the disc is the offence ink
at rest. Outside the disc the five inks are level: vermilion 1.9%, emerald 1.9%, amethyst 2.5%,
cobalt 1.3%, ochre 4.3%.
Emerald, amethyst and cobalt together went from 4.1% to 5.7% of that screen, and they now stand
as blocks beside the attacks (two cards, eight pool bands) instead of under the fold.

The earlier table (stage A):

Dark measures the same within 0.1 points. Emerald and amethyst now hold about as much of the page
as cobalt. Vermilion is still the largest ink, because the disc and the blade are the frame of the
composition. The first screen at 1280 x 1300 holds the mast, the attacks and the reference, which
are mostly offence and plain text; the emerald and amethyst cards and the pool bands start just
under it, so that screen is where the two new inks are thinnest. An event moves the balance: a
heal turns the sun emerald.

## 3. How a thing gets its territory

`src/ui/theme/territory.ts`, pure, tested in `territory.test.ts`. Nothing in it names a character.

`territoryOf(tags, fallback)` reads a record's universal tags in a fixed order; the first that
answers wins:

1. `territory` on the record: an explicit override, for what tags cannot decide. It is a field of
   the model (`RecordTerritory` on an item, a feature and a resource pool: src/model/types.ts),
   set through the same `update:*` commands as any field and offered in the item, feature and pool
   editors as "Prints in". The adapter carries it to the view record. A homebrew pool or feature
   whose effects say nothing prints in the ink it names.
2. It restores hit points (healing, temporary hit points, restoration): heal. A fire cantrip that
   heals is pressed for the healing.
3. It deals damage: offence, or arcane when its first damage type is psychic or force. A weapon
   delivery with no dice listed is still an attack.
4. The first effect tag that has a territory, in the order the record lists them (a teleport that
   also grants resistance is pressed for the teleport).
5. School of magic: abjuration is defence, evocation offence, any other school arcane.
6. A spell resource (slots, a spell-storing item) or concentration: arcane.
7. Item kind: potion heal; armor and shield defence; weapon and ammunition offence.
8. Attunement, an item that is magic by kind, or a spell with nothing else known: arcane.
9. The caller's fallback for its region, else none: the thing prints in the sheet's own ink.

Tags come from the record:

- `attackTags`, `reactionTags`, `bonusTags`, `itemTags` read view records; `territoryOfPool` gives
  a pool the territory of what it pays for; `territoryOfRoll` gives a result its ink on the sun.
- `tagsOfEffects` reads a model record's effects (armor class bonus, resistance, cast, attack,
  advantage, speed, a healing consumable).
- `tagsOfUse` reads what using an item does, for a thing that is used up or cast from: the named
  effect of its consumable (an antitoxin is a save bonus, an oil that wards is a ward: defence)
  and the spell it casts when the school does not say (`SPELL_EFFECTS`: restoration is heal). The
  adapter puts the answer on the item's view record as `tags`, so it comes before the item's kind.
- `EFFECT_TERRITORY` is the vocabulary (healing, temp-hp, ac, resistance, ward, teleport,
  spell-storage, advantage, reroll, movement and so on).
- `BEHAVIOUR_EFFECTS` says what the engine's named behaviours do (the `special` effect keys:
  second-wind heals, uncanny-dodge reduces damage, lucky rerolls). The model has no effect type
  for these, so the catalogue is the bridge. A record can carry `territory` or `tags` itself
  (`Tagged`) and then needs no catalogue entry.

A component sets the answer as `data-territory` on its element. The attribute defines `--t` (the
fill), `--on-t` (type on the fill), `--t-ink` (text on the stock), `--t-hot` (text and marks on a
slab) and `--t-lit` (a fill on a slab). A style reads `var(--t, <the plain ink>)`, so a thing with
no territory prints plain. A new surface (a roll-mode bar, a caption, a dice pad) needs only the
attribute.

## 4. Tokens

Three layers, all in `src/styles/tokens.css`:

1. **Theme blocks** (`:root, [data-theme='paper']`, `[data-theme='dark']`,
   `[data-theme='grimoire']`). The only place a raw colour is written. A fourth theme is one more
   block. Paper is also the default, and its block is written so that an element carrying
   `data-theme` prints in that theme's inks (the chips of the theme switch do).
2. **Semantic layer.** What a surface means: `--heal`, `--arcane`, `--defence`, `--offence`,
   `--signal`, each with `-ink`, `-hot`, `-lit` and `--on-*`; `--success` (the heal ink),
   `--danger` (the offence ink); `--plate-1` / `--plate-2` (the under-plates of the print).
3. **Territory attribute.** `[data-territory='heal' | 'arcane' | 'defence' | 'offence' | 'tempo']`
   maps the semantic set onto `--t`, `--on-t`, `--t-ink`, `--t-hot`, `--t-lit`.

The forms of an ink:

| Form | Used for | Must hold |
| --- | --- | --- |
| solid (`--emerald`) | a fill on the stock that carries type | type on it 4.5:1; seen against the stock 3:1 |
| `-ink` | small text on the stock | 4.5:1 on `--paper` and `--paper-2` |
| `-hot` | small text and marks on a slab | 4.5:1 on `--slab` and `--slab-2` |
| `-lit` | a fill on a slab that carries type | type on it 4.5:1; seen against the slab 3:1 |
| `--on-*` | the type printed on the solid and on the lit fill | as above |

Stock, type and masses: `--paper` / `-2` / `-3`; `--ink` / `-2` / `-3`; `--slab` / `-2` / `-3`
with `--cream` / `-2` / `-3` / `-4` as the type on it; `--plate` with `--on-plate` / `--on-plate-2`
for a heavy plate standing on the stock (damage plate, mark tile, die, keycap, panel head).
Print details: `--edge`, `--lip`, `--well`, `--cast`, `--hatch-on-signal`, `--rule-on-signal`,
`--hatch-on-slab`, `--veil-1` / `-2`, `--opaque`. The stage at night (the character is unseen)
takes `--night*` values from the theme and re-points the stock and the text inks on `.stage`.

The marks (`--mark-<kind>-<tag>-key` / `-spot`, `src/ui/marks`) and the effects
(`--fx-<sequence>-key` / `-spot`, `src/ui/fx`) read the same tokens: psychic, force, charmed and
the mind-bending schools print in amethyst, the healing sequence in emerald. `--cyan`, `--violet`,
`--magenta`, `--green`, `--yellow` are spot inks for the second plate of a mark only.

The older names (`--verm`, `--cobalt`, `--ochre`, `--on-ochre`, `--on-ink-2`) stay defined for
stylesheets other agents own (`print.css`, `edit.css`).

## 5. Values

| | Paper | Dark | Grimoire (first pass) |
| --- | --- | --- | --- |
| stock `--paper` / `-2` / `-3` | `#efe5cf` `#e2d4b5` `#cfbf9c` | `#1c1a17` `#292622` `#3b3630` | `#f1e4c3` `#e5d3a8` `#d2bc8a` |
| type `--ink` / `-2` / `-3` | `#191715` `#463f36` `#5c5346` | `#f3ead6` `#cfc5ad` `#a59b86` | `#24140f` `#4d3a2a` `#624c39` |
| slab `--slab` / `-2` / `-3` | `#191715` `#25211d` `#39332c` | `#0b0a09` `#161412` `#2b2722` | `#24140f` `#33201a` `#4a3128` |
| plate `--plate` | `#191715` | `#37322c` | `#24140f` |
| vermilion solid / ink / hot / lit | `#c43614` `#a52b0d` `#f06038` `#c43614` | `#c63916` `#f0683f` `#f0683f` `#c63916` | `#8e1b1b` `#7d1414` `#ea6a5f` `#c03030` |
| cobalt | `#1d42a6` `#1d3f9e` `#7396f3` `#3363d8` | `#3363d8` `#8aa7f7` `#8aa7f7` `#3363d8` | `#1f3f7a` `#1f3f7a` `#8fa8e6` `#3766c6` |
| ochre | `#e6a516` `#7a5200` `#e6a516` `#e6a516` | `#e6a516` `#e6a516` `#e6a516` `#e6a516` | `#b8892b` `#6f5110` `#d3a23c` `#c9972f` |
| emerald | `#137a58` `#0e6548` `#45bb86` `#137a58` | `#117a58` `#4fcf96` `#4fcf96` `#117a58` | `#1f5f3a` `#1f5f3a` `#55c489` `#23744a` |
| amethyst | `#8f43ba` `#76309f` `#c39cf2` `#9447c8` | `#9447c8` `#c8a4f4` `#c8a4f4` `#9447c8` | `#5b2d8a` `#5b2d8a` `#c3a2ef` `#864bc2` |

- **Paper.** Charcoal masses on warm stock. Cobalt is deep on the stock (it has to stay apart from
  amethyst) and lifted where it stands on the slab (the armor class emblem).
- **Dark** is its own print, tuned ink by ink: matte charcoal stock, an obsidian slab under it, and
  graphite plates (`#37322c`) in place of Paper's charcoal ones, so the heavy masses recede and the
  five inks carry the page. Every ink is lifted until it reads on the dark stock and still carries
  cream type; text on the stock uses the `-hot` values.
- **Grimoire** has first-pass values (vellum, crimson, forest emerald, amethyst, brass). Every
  surface is legible and every pairing passes; its art direction is the next pass.

## 6. Never colour alone

- **Territory marks.** `TerritoryMark` (`src/ui/theme/TerritoryMark.tsx`): a cross (heal), a
  four-point spark (arcane), a heater shield (defence), a blade (offence), a double chevron
  (tempo). On the Temp plate and the Heal control, in the cost block of a bonus action card, on a
  pool's band and on the defend label, wherever the thing has a territory.
- **Shape.** Arcane uses are cut as gems (hexagonal pips, hollow when spent); other pools keep
  round pips; hit dice are stubs.
- **Each tag's own mark** (the marks library) on attack tiles, reactions, items and dice.
- **Words.** Every coloured control carries its label.
- **State by form.** Better is a solid plate, worse is hollow and struck through; chevrons point up
  or down; spent is a line screen in the thing's own ink; a control that is waiting is an idle
  plate (the ink at part strength), lit when it can be pressed.

## 7. Measured

`node scripts/design/territory-check.mjs` (every theme; exits non-zero on a failure). The colour
maths (WCAG contrast, CIEDE2000, the Machado 2009 colour-vision simulation) is
`scripts/design/palette-check.mjs`'s, imported unchanged; its `--selftest` reproduces the
published values.

Enforced, and passing in Paper, Dark and Grimoire:

- type on a solid and on a lit fill 4.5:1; `-ink` on the stock and the field 4.5:1; `-hot` on the
  slab and slab-2 4.5:1; neutral type 4.5:1; the same inks on the stage at night 4.5:1
- a fill is seen against its ground 3:1 (the ochre plate on a light stock is exempt: no ochre
  reaches 3:1 on paper and still carries charcoal type, so it is always edged or carries dark type)
- any two solids at least 15 apart (CIEDE2000) in normal vision

Smallest contrast per theme (text): Paper 4.59 (type on the lit amethyst), Dark 4.59 (type on
amethyst and on vermilion), Grimoire 4.57 (type on the lit cobalt).

Solids apart, CIEDE2000 (normal / deuteranopia / protanopia / tritanopia). Under 12 is weak:

| Pair | Paper | Dark |
| --- | --- | --- |
| heal, arcane | 44 / 32 / 40 / 43 | 45 / 33 / 41 / 42 |
| heal, defence | 43 / 37 / 41 / 16 | 42 / 36 / 41 / 13 |
| heal, offence | 57 / 20 / 15 / 60 | 57 / 20 / 14 / 60 |
| heal, tempo | 45 / 35 / 27 / 55 | 45 / 35 / 27 / 55 |
| arcane, defence | 19 / **11.8** / **6.4** / 40 | 19 / **3.6** / **3.9** / 42 |
| arcane, offence | 41 / 54 / 52 / 25 | 42 / 55 / 53 / 26 |
| arcane, tempo | 67 / 63 / 64 / 30 | 67 / 64 / 65 / 29 |
| defence, offence | 46 / 61 / 52 / 58 | 47 / 60 / 55 / 65 |
| defence, tempo | 71 / 76 / 69 / 60 | 64 / 70 / 64 / 58 |
| offence, tempo | 37 / 22 / 33 / 26 | 36 / 21 / 32 / 25 |

**The weak pair is cobalt and amethyst for red-green colour-blind eyes**, worst in Dark, where both
must be light enough to read on dark stock and dark enough to carry cream type. No blue and violet
in that lightness band stay 12 apart for a protanope. That pair is therefore the one that leans
hardest on form: defence is a shield tile and a shield mark, arcane is a spark and gem-cut pips,
and where they sit side by side (a reaction's row) the cobalt tile leads and the amethyst keys say
"Slot", "Ring", "Scroll". Vermilion and emerald are 14 to 15 apart for a protanope: distinct, and
carried by the cross and the blade as well.

In the page: `node scripts/shots-colour.mjs` renders every theme and state headless and runs
`scripts/sheet-check.mjs` on each frame (no sideways scroll, no text wider than its box, no text
under 11 px, small text at 4.5:1 against the fill under it). Every frame passes.

## 8. Rules for new work

1. No raw colour outside the theme blocks. No `[data-theme]` selector in a component stylesheet:
   if a surface needs to differ by theme, it needs a token.
2. Pick the ink by meaning: set `data-territory` from `territoryOf`, read `var(--t, plain)`.
3. Regions, not sprinkles. A territory's surfaces sit together; a list of mixed things is sorted by
   territory (`territoryRank`) so neighbours of one ink read as one block.
4. On the stock use the solid and `-ink`; on a slab use `-lit` and `-hot`.
5. A coloured plate carries a mark, a shape or a word as well.
6. Ochre is a field under dark type, never small text on the stock (use `--signal-ink` for that).
7. Run `node scripts/design/territory-check.mjs` after changing a value and
   `node scripts/shots-colour.mjs --check-only` after changing a surface.

## 9. Known limits

- The cobalt and amethyst pair under protanopia and deuteranopia (section 7).
- `BEHAVIOUR_EFFECTS` is a catalogue keyed by engine behaviour keys. A behaviour that is not listed
  prints plain until it is added there or the record carries `tags` / `territory`.
- A pool gets its territory from its kind (slots, storage) or from the bonus action, roll boost or
  reaction source that spends it. The view gives a pool no other link, so a pool spent some other
  way (an item's charges) prints as a plain plate until the adapter puts `tags` or `territory` on
  it; the helper already reads both.
- The inventory panel's rows and its Use key are not coloured by territory yet (only attunement
  is); `InventoryPanel.tsx` and `ItemCard.tsx` belong to another agent.
- Grimoire is legible, not designed.
- `scripts/design/palette-check.mjs` run with no arguments still looks for the Milestone 1 token
  names and stops; it is kept for its maths. The palette check is `territory-check.mjs`.
