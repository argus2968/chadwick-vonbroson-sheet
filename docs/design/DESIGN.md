# Design system: the play screen

Milestone 1. Paper is the default theme; Dark is the same sheet on matte ink. Everything here is
built in `src/ui/**` and `src/styles/**` and is driven by the view model, so it serves any 5e
character. Screenshots: `node scripts/shots.mjs` writes `docs/design/shots/*.png` (headless).

## 1. What it is for

The sheet sits at half-screen (1280 wide) beside an AI DM chat. One thing is done on the sheet,
one line goes back to the chat, hundreds of times a session. So:

- Information is visible, typeset like a timetable. Nothing a fight needs is behind a menu.
- Positions never move. The left column and the right column are the same in every tab.
- A roll is readable in about a third of a second. No motion blocks the next input.
- Every frequent action has a key, printed beside its control.
- Each roll is copied for the DM as it is made (Auto-copy), and the exact line is shown.

## 2. Tokens (`src/styles/tokens.css`)

Never hardcode a colour. Both themes define the same names.

| Token | Paper | Dark | Use |
|---|---|---|---|
| `--paper` | `#f6efdf` | `#262320` | the stock |
| `--paper-deep` | `#ece2cb` | `#1d1b19` | a printed field: inputs, resting controls |
| `--paper-deeper` | `#dfd3b7` | `#151412` | what shows through a punched hole |
| `--paper-lift` | `#fbf6ea` | `#302c28` | a sheet above the page: slip, cards, inserts, search |
| `--ink` / `--ink-soft` / `--ink-faint` | `#2b2926` / `#5e5850` / `#746c5f` | `#eee5d2` / `#b9b0a0` / `#968e80` | charcoal, never pure black |
| `--rule` / `--rule-strong` | ink at 16% / 40% | cream at 15% / 38% | hairlines, leader dots |
| `--spot-danger` | `#c43b15` | `#e5603a` | HARM |
| `--spot-buff` | `#2f6f52` | `#79b592` | FAVOUR |
| `--spot-magic` | `#4c4496` | `#a99ee6` | MAGIC |
| `--spot-control` (+ `--control-deep`) | `#e4ae2f` | `#e4b13a` | TOUCH |
| `--danger-tint` `--buff-tint` `--magic-tint` `--control-tint` | | | the same inks at a light screen |
| `--lift`, `--lift-drag` | | | shadows, only for things above the page |
| `--grain`, `--mottle`, `--wear` | | | paper grain; uneven ink on large stamps |

Exact hex values are open to tuning; the names and meanings are not.

### Colour grammar

The sheet is charcoal on paper. Colour appears only where something is not at its normal value,
is magic, or is under the pointer. A page with no colour means nothing special is going on.

- HARM: damage, disadvantage, penalties, harmful conditions.
- FAVOUR: advantage, bonuses, healing, temporary hit points, helpful states.
- MAGIC: what a thing is (slots, stored spells, concentration, attunement, the Cloak), not whether it is good.
- TOUCH: hover, focus, the selected thing, the one primary action in a region. A field under charcoal text, never a text colour.
- How ink is laid down says the state: solid = true now, outline = available, halftone = provisional, punched out = spent.
- A coloured numeral means "not its base value right now". Base values are charcoal.
- Never colour static categories: abilities, item kinds, damage types, rarity (rarity is 1, 2 or 3 pips).
- Colour is never the only signal. A shape, a mark or a word always goes with it.

## 3. Type (`fonts.css`, `base.css`)

- **Archivo** variable (weight and width axes) for everything. Display and numerals: weight 800,
  width 76 to 86%, tracking tight (`.num`, `.display`). Text: weight 450 to 650 at width 100%.
- **IBM Plex Mono** 500/600 for dice formulas, weights, the DM line, key hints.
- Scale: hit points 156px, slip total 112px, armor class 70px, panel title 34px, tab words 26px,
  names of things you can do 19px, body 13px, small 11.5px, labels 10.5 to 11px caps.
- Labels are heavy small caps with wide tracking (`.caps`, section heads).

## 4. Print vocabulary

Each device means one thing. Use it for that and nothing else.

| Device | Means | Where |
|---|---|---|
| Misregistration (a second print out of register) | displaced | the armor class emblem while the Cloak of Displacement is active; suppressed, it is one print |
| Halftone | provisional, temporary, not yet real | temporary hit points, lost hit points, every preview, a die rolled but not kept, the pip a hovered action would spend |
| Overprint strip | a state changing a line | the tinted strip under an attack's dice line, in the ink of the stamp that caused it |
| Ink stamp | something that happened and is now true | conditions in the status row, CRITICAL HIT, PASS / FAIL / HIT / MISS, HITS AC 21, FLIGHT AVAILABLE |
| Punch | spent | pips: a disc is a use you have, a hole is one you spent |
| Tear-off stub | used up one at a time | hit dice; the actions along the foot of the result slip |
| Outline-only type | unseen | the name while Hidden or Invisible; the Hidden stamp |
| Crop marks, registration mark, colour bar | structure and legend | the portrait frame; the page margin: the colour bar is the key to the four inks |
| Leader dots | lookup | skills, passives, the armor class sum, features, inventory rows, search results |
| Split-flap numerals | a number changing or a die landing | hit points, armor class, load, speed, slip totals and dice |
| Instrument scale | a quantity against a limit | hit points, carried load, the Bag of Holding: fine ticks, bold ticks, one pointer |
| Squeegee pull | restored | New turn (a pass over the turn marks), short and long rest (a pass over the sheet) |
| Geometric marks | action economy | circle = action, triangle = bonus action, diamond = reaction, half disc = Sneak Attack; solid available, outline spent |
| Dice silhouette | the pool | one hexagon, two or three with an up mark (advantage), two with a down mark (disadvantage) |

Rules for all of them: halftone and grain never sit under small text; a stamp's tilt is under 2.5
degrees and its text stays legible; rotated type is only for the folder tabs and the colour bar.

## 5. Layout

`PlayScreen` = colour bar (left margin), the scrolling page, folder tabs (right edge), the insert,
the result slip.

1. **Header** (`Hud.tsx`, sticky). Top line: last result and the sheet-wide tools (Search, Undo,
   rests, Auto-copy, theme). Then identity and portrait, hit points, armor class with its sum,
   this turn (economy marks, initiative, speed). Then the status row: concentration, inspiration,
   cover, exhaustion, every active state as a stamp, Conditions. As the page scrolls the header
   condenses in one motion (`--k` from 0 to 1); a spacer takes the height it gives up so nothing
   below jumps.
2. **Resources**: every pool as punch pips (magic pools in the magic ink), hit dice as stubs.
3. **Three columns** (276 / flexible / 312 at 1280):
   - Left, reference: abilities with checks and saves, passives and senses, all 18 skills, tools.
   - Centre, the scene tabs (keys 1 2 3). Combat: the situation matrix, attacks as timetable
     rows (disc with bonus and dice, name, damage with riders, the dice line and its reason,
     Sneak Attack yes or no and why, notes), bonus actions. Explore and Social use the same parts.
   - Right, never changes: off your turn (the two numbers the DM gives, each reaction with its
     outcome and its sources as pips), items at hand, the feature index, the log.
4. Panels are inserts: folder tabs along the right edge (keys I S F J L C), the insert slides out
   over the centre and right columns and leaves the reference column visible. At 2100px and wider
   it can be pinned beside the play screen.
5. Phone (760px and under): one column at a time from a bar at the foot; the header scrolls away.

## 6. Interaction

- **Rolls**: press any disc, row or number. The result issues as a slip in the bottom right
  corner: split-flap dice (kept solid, dropped halftone), the total at poster scale, the reason for
  the dice, a DC or AC field (key V) that stamps PASS / FAIL / HIT / MISS, tear-off actions
  (Roll damage on Enter, Lucky and Favored by the Gods when they apply, Copy for DM on M), and the
  exact line for the DM. It stays until the next roll or Esc. A critical hit raises the sun behind
  the number and marks which dice doubled.
- **Previews** (`act.setPreview`): pointing shows the consequence where it lands, before anything
  changes. A state: every roll it would change wears a ring, the dice line restates itself, speed
  and the Cloak show their new state. A reaction source: the emblem shows the new armor class and
  the pip that would be spent goes halftone. A potion: its range appears on the hit point scale.
  A dragged item: load, flight and the container scale show the result of dropping it there.
- **Hit points**: take hold of the scale and pull (left damage, right healing), or type an amount
  (key H). Arrow keys then Enter on the focused scale. Esc cancels.
- **Inventory**: every item is a card. Drag it between On character, Carried, a container, a
  stash and Not placed yet (`@dnd-kit/react`); press it to open its detail; the mark travels from
  card to detail.
- **Tooltips** are footnote cards: the term gets the card's number, the rule under the term and
  along the card's top fills in 480 ms and the card pins; cards nest four deep (1, 1.1, 1.1.1).
- **Search** (`/` or Ctrl+K): type, Enter acts on the row. Values are in the row, so "where is the
  rope, what does it weigh" is answered without opening anything.
- **Undo**: Z or Ctrl+Z takes back the last change to the character.
- Motion is weighted and short (springs, 90 to 200 ms presses); long choreography is kept for a
  critical hit and a rest. `prefers-reduced-motion` removes flights, flaps and passes.

Keys: `/` search · `1 2 3` tabs · `I S F J L C` panels · `N` new turn · `Z` undo · `M` copy for
DM · `K` conditions · `H` hit point amount · `D` incoming attack · `V` DC on the slip ·
`Enter` roll damage · `U` `G` roll boosts · `Esc` put away the top-most thing.

## 7. Primitives (`src/ui/primitives`, `primitives.css`)

`Button` (.btn), `Chip` (.chip), `.tool` (quiet text control), `Pips` / `LetteredPips` (.pip),
`.stub`, `Scale` (.scale), `Flap` / `FlapCounter` (.flap), `Stamp` (.stamp), `Section` (.sec),
`Tabs` (.tab), `Pool` and `DamageLine` (.pool, .dmg), `RollDisc` (.disc, in `play/`),
`ItemCard` / `ItemFace` / `ItemMark` (.item), `Flight` (a mark travelling to where its result
lands), `Term` / `Rich` / `TipProvider` (tooltips), `.lrow` + `.lead` (leader rows), `.field`,
`.select`, `.seg`, `.rank`, `.rarity`, `Icon` and `Shape` (`icons.tsx`).

## 8. Do and do not

Do: separate with whitespace, alignment, a 2px rule above a section and hairlines between rows;
keep resting surfaces flat; set values in tabular figures at the right edge; print the key on the
control; show the cause next to the effect.

Do not: draw boxes or card borders, round corners (only discs and pips are round), use gradients,
glows or resting shadows, colour a static category, hide information to look minimal, rotate or
crop type that carries a value, add a device that does not mean something.

## 9. Where things come from

Components read only `usePlay()` (`src/ui/view/PlayContext.tsx`), which returns a
`PlayController` (`src/ui/view/controller.ts`): the view model (`view/types.ts`), live state,
actions, and derived values (roll outlooks, load, defence outcomes, previews, the DM line).
`session/session.ts` implements it today on `view/defaultView.ts`; the adapter from the real
store and rules engine replaces those two files and nothing else. Pictures the player adds
(portrait, item pictures) are kept in the browser's local storage (`session/images.ts`).
