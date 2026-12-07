# Design: the play screen (Milestone 2)

Built in `src/ui/**` and `src/styles/**`, driven by the view model and the controller, so it serves
any 5e character. Paper is the default theme; Dark is a nocturne print tuned ink by ink; Grimoire
has first-pass values (section 2, `docs/design/COLOR.md`). Frames:
`node scripts/shots.mjs` writes the Milestone 3 layout frames to `docs/design/shots/m3/layout/`;
`node scripts/shots-colour.mjs` writes the colour frames (every theme, every state) to
`docs/design/shots/m3/colour/`;
`node scripts/shots.mjs --m2` writes the Milestone 2 frames to `docs/design/shots/m2/` (headless, no
window).

## 1. Composition

Milestone 2 drew this composition at 1280 x 1300 and scaled it with CSS zoom. Since Milestone 3 it is
laid out for the width it gets: see section 10. The zones below are the standard band (1280 is its
centre).

| Zone | Where | What it holds |
| --- | --- | --- |
| Mast | top, charcoal slab cut on a diagonal | name, class line, your-move ticket (initiative, speed), hit points, armor class, this turn, tools |
| Sun | 430 px vermilion disc breaking out of the mast's left end | the outcome stage: what was rolled, the total, the verdict |
| Strip | right of the sun | dice, the math, why, follow-up keys (damage, boosts, copy, clear) |
| Blade | vermilion stem under the sun | the to-hit plates, one per attack row |
| Stage | left 800 px | attacks (or the explore / social scene), each with its damage type mark as a poster tile |
| Rail | charcoal slab across the stage | switches: YOU, TARGET, CONDITIONS |
| Below the rail | | bonus action cards, pools, the line for the DM and the log |
| Defend | right column, top | attack roll and damage in, every reaction with what it would do |
| Reference | right column | abilities, saves, passives, skills, tools, items at hand, features: dense and exact |
| Panel tabs | right edge | inventory and the other inserts |

### Why zoning B

Two zonings were drawn as grey boxes before any colour (`shots/m2/00-zoning-grey.png`).

- A: a full-width header band, a wide stage, a narrow right column. With the colour taken out it
  still reads as header + content + sidebar, which is what Milestone 1 was rejected for.
- B: a mast that ends in a diagonal cut, a disc that breaks out of the mast and overlaps the stage,
  a stem that runs down from the disc and carries the to-hit numbers, and a charcoal slab of
  switches across the middle of the page. In grey, the largest shapes are a circle and two
  diagonals. It does not read as header and sidebar.

B was chosen for that, and because it gives the result of a roll one fixed, large place (the disc)
that is never over a control, with the dice and the follow-up keys in a strip beside it.

## 2. Inks

Since Milestone 3 the sheet prints in five inks, each with a territory it owns as area (plates,
cards, bands, meters, buttons), in three themes. The full account, with values and measured
results, is `docs/design/COLOR.md`; the short form:

| Territory | Ink | Owns |
| --- | --- | --- |
| offence | vermilion | the sun at rest, the blade and its to-hit plates, riders, the damage control, harm, low hit points |
| defence | cobalt | the armor class emblem, the defend block and its reactions, wards, a saving throw on the sun |
| tempo | ochre | the ticket (initiative, speed), the turn tokens, advantage, what is armed, selected or next |
| heal | emerald | the hit point meter, temporary hit points, the heal control, potions, a healing action's card, hit dice, a pass |
| arcane | amethyst | a spell attack's plate, concentration, spell sources (slot, ring, scroll), spell pools, planar actions, attunement |

- A thing's territory comes from what it does in 5e (`src/ui/theme/territory.ts`, `territoryOf`),
  never from a character's ids. The component sets `data-territory`; `src/styles/territory.css`
  spends the ink.
- Raw colour values exist only in the theme blocks of `src/styles/tokens.css` (Paper, Dark,
  Grimoire). Component stylesheets use semantic tokens (`--heal`, `--arcane`, `--defence`,
  `--offence` / `--danger`, `--signal`, `--success`, `--plate`) and the territory variables
  (`--t`, `--on-t`, `--t-ink`, `--t-hot`, `--t-lit`).
- Spot inks `--cyan`, `--violet`, `--magenta`, `--green`, `--yellow` print only inside marks and
  impact motifs.
- Colour is never the only signal: each territory has its own mark (cross, spark, shield, blade,
  chevron), arcane uses are cut as gems, better and worse change form (solid / hollow and struck
  through, chevron up / down, dice count, line screen).
- Small type is 4.5:1 or better on every ground it prints on, in every theme
  (`node scripts/design/territory-check.mjs`; `node scripts/shots-colour.mjs` checks every state
  frame).

## 3. Devices

- Print physics: flat solids, dot and line screens, knockouts, second plates out of register, hard
  offset shadows, a dry-roller texture on the big solids. No glow, no blur.
- Marks: the marks library (`src/ui/marks`, 79 marks keyed by universal 5e tags) through
  `src/ui/seams/marks.tsx`. Used at scale: attack tile 64 px in two plates, lead switches 34 px,
  reaction rows 27 px, damage types on the sun 30 px. Sheet of all of them: `#marks`.
- Controls are physical: keys are printed on the control that takes them, buttons travel when
  pressed, switch knobs slide across the tile, pips are punched one at a time.
- Outcome stage: dice land, the total slams into the sun, then the event. Each event is its own
  sequence of the effects library (`src/ui/fx`): a critical hit (lines, a slab across the page on
  the system angle, the burst with the total, a cut per damage type), an ordinary damage roll (one
  cut in the damage type's inks and a small burst), healing, and on the mast damage taken (the
  window's edges bite, a torn panel with the amount) and dropping to 0. A check or a save lands
  quietly with two rings. The verdict stamp is the sheet's own, the only lettering, and stays until
  the result is cleared. A result restored by undo or reload is printed still.
- Plates: while the Cloak of Displacement is active the armor class emblem prints as three plates
  out of register, drifting (`PlateSplit`); damage snaps them into one. The name and the attack
  tiles carry the same second plate in CSS.
- Hit points sit on a split-flap board (`SplitFlap`) that keeps up with a drag.
- Posture, as data attributes on `.sheet`: `data-unseen` (Hidden: the stage goes to night),
  `data-cloak` (`on`: plates sit out of register and drift; `snap`: they snap into register when
  damage suppresses the Cloak), `data-low` (a quarter of hit points or less: alarm frame),
  `data-adv` (advantage armed).
- Previews: pointing at Shield shows AC 26 and the pool it would spend; dragging hit points shows
  the concentration DC and the Cloak dropping; dragging an item shows the load.

## 4. Motion

Transform, opacity and clip-path only. Stepped timing (held poses at 24 a second), cause before
effect. The result is readable in the strip within about a third of a second; the big sequences
run on after that without blocking input. `prefers-reduced-motion` turns it off. Panels and
cards animate out as well as in.

## 5. Layout law

States and previews change ink, never layout: a switch thrown, a preview shown or a result printed
moves no box (`node scripts/shots.mjs --m2` records about 50 boxes across the rest, armed, hurt and
defend frames and fails if any differ; `--audit` and `--verify` as before). Content does change
layout: one more attack, pool, feature or class grows its zone and pushes what is below it down.

## 6. Behaviour

- Natural 20 and natural 1 decide only attack rolls and death saves.
- Enter after an attack roll rolls its damage; Enter never presses again a control the pointer
  just pressed.
- A pip press spends or restores exactly one. Undo also restores the outcome stage.
- Escape closes one layer per press: card, held item, panel, result.
- Search ranks whole words, then the start of the title, then word starts; the group holding the
  best match is listed first; scattered letters never match.
- Live state is saved in localStorage (`sheet.play.v2`) and survives a reload.
- No native `title` attributes: every explanation is a card.

## 7. Cards

Footnote cards nest four deep, pin when held or clicked, and show their lineage. Text comes through
`src/ui/tooltips/source.ts` (`configureTerms`), so the source can be swapped.

- `src/ui/tooltips/rules.ts` reads the 80 glossary entries, the sheet-row entries and the modifier
  breakdowns from `src/rules`, for the default character (`makeDefaultCharacter` + `derive`). Text
  is the old sheet's, word for word, except source lines and sentences that only say how to press
  the old sheet's controls. Numbers inside card text follow the default character, not live state.
- `src/ui/tooltips/dynamic.ts`: `roll:<id>` (a roll's bonus as a sum, the dice it uses right now),
  `card:<breakdown id>` (armor class, passives, spell DC, attack damage), `state:<id>`, `item:<id>`.

## 8. Seams

- `src/ui/seams/marks.tsx`: re-exports the marks library. Done.
- `src/ui/seams/fx.ts`: the effects library. `fx.play(name, { at, damageTypes, valence, text, label,
  condition })` is called for crit, hit, miss, damage-taken, heal, condition-on / off, arm, disarm,
  cloak-snap, drop-to-zero and rest; the sheet's zoom is passed as the scale. `<FxLayer />` is
  mounted once in `App` at z-index 28: over the mast and the sun, under the verdict stamp and the
  rule cards. It takes no pointer events. Also re-exports `PlateSplit`, `SplitFlap`, `punch`.
- `src/ui/seams/sound.ts`: the audio library's `sfx(cue)` and `setSound(on)`. Off by default. A
  sequence plays its own cues, so the call sites that fire one do not call `sfx`.

## 9. Not done

- No phone layout; no docked panel at wide widths (the sheet only scales).
- The line for the DM covers rolls, not state changes.
- The crit sequence covers the name and the hit point numeral for most of a second. The strip (dice, follow-up keys), the attack rows and the reactions stay clear throughout.
- The explore and social scenes use the same kit as combat but have less of their own drama.

## 10. Layout (Milestone 3)

The sheet is laid out, never scaled. Code: `src/styles/layout.css` (the grid and the bands),
`src/ui/play/Sheet.tsx` (the structure), `src/ui/panels/PanelHost.tsx` (panels).

- **Structure.** `.desk` holds `.sheet` and, from a 1900 px window, up to two panels beside it.
  `.sheet` is a size container; `.sheet__frame` is the grid: `[main]` the mast over the stage
  (name, ident, the ticket, hit points), the outcome (the sun and `.deck`: the strip and the scene
  tabs) and the stage (`.combat`: neck, blade and attacks; the rail; bonus actions; pools; the DM
  line); `[gut]` the gutter the bolt cuts across; `[side]` the mast over the reference (tools, armor
  class, this turn, in effect), the defend block and the reference; `[tabs]` the panel tabs.
- **Bands** (by the sheet's width, the window less any panels beside it):

  | Band | Width | What changes |
  | --- | --- | --- |
  | one column | up to 820 | play order: name, hit points, armor class and turn, outcome, attacks, reactions, states, bonus actions, pools, DM line, reference; panel tabs become a bar fixed to the bottom; every control 44 px or more |
  | compact | 821 to 1179 | side column 290 to 370 px, its mast stacked (armor class over this turn); attack columns narrower; the rail's two groups stacked; reference in one column |
  | standard | 1180 to 1699 | the Milestone 2 composition |
  | wide | 1700 and up | the side column holds the reference in two columns; damage plates wider |

- **Graphic anchors** are sized from the layout. `--k` is the sun's scale (430 px across at 1; 0.56
  to 1.1 by band) and `--u` one sun pixel. The sun, its dot shadow, the verdict stamp and the quiet
  impact are positioned in `--u` from the outcome strip, so the disc always crosses the mast's lower
  edge whatever the mast's height. The slabs are boxes cut with `clip-path` in percentages and px
  from their own edges: the main slab's bolt sits in the gutter, the side slab slopes up toward the
  page edge. Effects take their scale from the sun's drawn size (`src/ui/seams/fx.ts`).
- **Elastic zones.** Nothing has a fixed height. Attack rows, reactions, switches, tiles, pools,
  facts, skills (CSS columns), features (a long description wraps under its leader) and the bed of
  stamps all grow with their content; the class line wraps between classes; a long name wraps.
- **Type.** No text on the sheet or in a panel is set under 11 px at any width.
- **Panels.** Below 1900 px an insert comes over the sheet, fixed to the window's right edge, from
  under the outcome strip (or the window's top when the strip has scrolled away) to the bottom, and
  scrolls inside. From 1900 px the open panel is set beside the sheet; "Pin" keeps one there while
  others are opened (two side by side from 2400 px). The insert body is a size container, so a
  panel can fold its own columns (the inventory goes from three to two to one).
- **Room for what comes next.** A roll-mode bar goes in `.combat` as `.combat__bar` (a full-width
  row between the neck and the first attack, on the blade). The DM caption, copy button and dice pad
  go inside `.strip` (it grows and pushes the stage down), replacing `.strip__rest`.
- **Colour tokens.** See section 2 and `docs/design/COLOR.md`. A new surface (the roll-mode bar,
  the DM caption, the dice pad) takes its ink by setting `data-territory` on its element and
  reading `var(--t, <plain ink>)`; it needs no new colour.
- **Previews do not move boxes.** The "if set" notes a switch shows on the attack rows while it is
  pointed at are printed over the row's third line (`.atk__woulds`), so the rows keep their height
  and the switch stays under the pointer.
- **Panel tabs.** The tab strip has its own grid column (`--tabs-w`) with 8 px of clear space
  between it and the reference, at every band; the room comes out of the side column.
- **Check.** `node scripts/shots.mjs` frames 960 x 1040, 1280 x 1300, 1920 x 1080, 2560 x 1440,
  820 x 1180 and 390 x 844, a stress view (`?stress` on the dev server: three extra attacks, two
  extra pools, a longer feature list, one more class), dark, a roll, and panels; it fails on sideways
  page scroll, text wider than its box, text under 11 px, small text under 4.5:1 against the fill
  under it, and controls under 44 px at 820 and narrower.
