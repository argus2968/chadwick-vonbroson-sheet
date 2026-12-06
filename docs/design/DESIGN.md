# Design: the play screen (Milestone 2)

Built in `src/ui/**` and `src/styles/**`, driven by the view model and the controller, so it serves
any 5e character. Paper is the default theme; Dark is the same sheet on dark stock. Frames:
`node scripts/shots.mjs` writes `docs/design/shots/m2/*.png` (headless, no window).

## 1. Composition

One fixed sheet, 1280 x 1300, every zone placed by coordinate (`.sheet`). It is scaled as one piece
with CSS zoom (0.6 to 1.6), so nothing reflows and no box moves when state changes.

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

Listed with their roles at the top of `src/styles/tokens.css`, for both themes. Paper stock,
charcoal (`--ink`, `--slab`), vermilion (offence, the stage, harm), cobalt (magic, defence, the
Cloak's second plate), ochre (armed, advantage, your move). Spot inks `--cyan`, `--violet`,
`--magenta`, `--green` print only inside marks. Better and worse never rest on ink alone: a form
changes too (solid / hollow, chevron up / down, dice count, line screen). Small type on the slab and
on the stock is 4.5:1 or better.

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

`scripts/shots.mjs` records about 50 boxes (attack rows, abilities, pools, defend, reference) in the
rest, armed, hurt and defend frames and fails if any differ. `--audit` lists type that is cut off
and regions whose content leaves its box; `--verify` runs the behaviour checks below.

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
