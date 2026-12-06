# Colour system

Settled 2026-12-06. This file replaces the colour values in `src/styles/tokens.css` and the
"Colour grammar" list in `DESIGN.md` section 2. Where they disagree, this file wins. The values are
checked by `scripts/design/palette-check.mjs` (section 6).

## How colour carries information here

Four inks on paper and charcoal. Each property of an ink does one job.

- **Hue says what kind of news it is.** HARM (vermilion) and FAVOUR (petrol) sit opposite each
  other on the colour wheel (hue 36 against 207) because they mean opposite things. Warm against
  cool is also the difference that red-green colour-blind eyes keep. MAGIC (violet) sits off that
  line because it answers a different question: not "better or worse" but "is this magic".
- **Lightness says what job the ink does.** The three dark inks draw marks, shapes and large
  numerals. TOUCH (mustard) is the only light ink, so it can only be a field under type.
- **Strength says how urgent.** HARM is the strongest colour (chroma 0.18), then TOUCH (0.15),
  MAGIC (0.14), FAVOUR (0.07). Bad news is the loudest thing on the sheet; good news is calm.
- **How the ink is laid down says the state**: solid, outline, dots, punched (section 3).

A sheet with no ink on it means nothing is out of the ordinary.

## 1. Palette

Paste these over the colour tokens in `src/styles/tokens.css`. Delete `--danger-tint`,
`--buff-tint`, `--magic-tint` and `--control-tint` (section 8 says what each use becomes).
`--rule`, `--rule-strong`, the shadows, the grain and the wear mask stay as they are.

```css
/* Paper (default) */
:root {
  /* stock */
  --paper: #f6efdf;             /* the sheet */
  --paper-deep: #ece2cb;        /* a printed field: inputs, tracks, resting controls */
  --paper-deeper: #dfd3b7;      /* a pressed field; what shows through a punched hole */
  --paper-lift: #fbf6ea;        /* a sheet lying on the stock: tooltips, pickers, dragged cards */

  /* charcoal */
  --ink: #2b2926;
  --ink-soft: #5e5850;
  --ink-faint: #6b6458;         /* was #746c5f */

  /* spot inks */
  --spot-danger: #bc3301;       /* HARM    was #c43b15 */
  --spot-buff: #0c5a63;         /* FAVOUR  was #2f6f52 */
  --spot-magic: #422f87;        /* MAGIC   was #4c4496 */
  --spot-control: #e4ae2f;      /* TOUCH   unchanged */

  /* TOUCH states */
  --control-wash: #eccf9f;      /* hover: TOUCH at a 55% screen, laid flat because type sits on it */
  --control-deep: #cf9620;      /* pressed */

  /* halftone */
  --screen: 0.7;                /* ink coverage of the dots for HARM, FAVOUR and MAGIC */
  --screen-control: 0.55;       /* the coverage --control-wash stands for (read by the checker) */
  --danger-screen: #d09182;     /* flat stand-ins for the dots, only for shapes under 12px */
  --buff-screen: #909c97;
  --magic-screen: #9890a8;

  /* on ink */
  --on-spot: #f6efdf;           /* type knocked out of solid HARM, FAVOUR or MAGIC */
  --on-control: #2b2926;        /* type on solid TOUCH */
  --on-control-danger: #a82300; /* a HARM mark on solid TOUCH: overprinted */
  --on-control-buff: #0c5a63;   /* a FAVOUR mark on solid TOUCH: its own ink */
  --on-control-magic: #422f87;  /* a MAGIC mark on solid TOUCH: its own ink */
}
```

```css
/* Dark: black cover stock, opaque inks */
[data-theme='dark'] {
  /* stock */
  --paper: #262320;
  --paper-deep: #1d1b19;
  --paper-deeper: #151412;
  --paper-lift: #302c28;

  /* cream type */
  --ink: #eee5d2;
  --ink-soft: #b9b0a0;
  --ink-faint: #9c9486;         /* was #968e80 */

  /* spot inks */
  --spot-danger: #e5603a;       /* HARM    unchanged */
  --spot-buff: #7cc0c2;         /* FAVOUR  was #79b592 */
  --spot-magic: #9e95e8;        /* MAGIC   was #a99ee6 */
  --spot-control: #fac345;      /* TOUCH   was #e4b13a */

  /* TOUCH states */
  --control-wash: #463923;      /* hover: TOUCH at a 4.5% screen, dark enough that type stays cream */
  --control-deep: #e4ae2f;      /* pressed  was #f0c558 */

  /* halftone */
  --screen: 0.4;
  --screen-control: 0.045;
  --danger-screen: #9a432c;
  --buff-screen: #568182;
  --magic-screen: #6b659c;

  /* on ink: opaque inks do not overprint, so everything on solid TOUCH is the stock colour */
  --on-spot: #262320;           /* was #1d1b19: a knockout shows the stock, not a darker colour */
  --on-control: #262320;        /* was #1d1b19 */
  --on-control-danger: #262320;
  --on-control-buff: #262320;
  --on-control-magic: #262320;
}
```

Why each value:

| Ink | Paper | Dark | Why that value |
|---|---|---|---|
| HARM | `#bc3301` | `#e5603a` | Paper: the poster's vermilion at the same strength and within 1 degree of the hue of `#c43b15`, printed 2.6 L* heavier so that it reads 4.5:1 on the printed field (4.51; the old one was 4.09). Dark: unchanged, 4.51:1 on the stock; any lighter turns salmon. |
| FAVOUR | `#0c5a63` | `#7cc0c2` | Petrol. Paper: no FAVOUR hue greener than 204 keeps its dots apart from HARM's dots for red-blind eyes, and 207 has a tenth to spare; L* 34.6 is one grey step under HARM and one over MAGIC. Dark: a slightly greener petrol, because it sits 15.2 from MAGIC for green-blind eyes where the bluer `#7cc0c9` sits 13.3. |
| MAGIC | `#422f87` | `#9e95e8` | A printer's violet, not a screen indigo. Paper: the darkest ink (L* 26.6), so a caster's resting sheet stays calm; 28.6 from charcoal, 25.9 from FAVOUR. Dark: the same hue (288) one grey step above HARM. |
| TOUCH | `#e4ae2f` | `#fac345` | Paper: unchanged mustard, the only light ink (L* 74.2), 7.18:1 under charcoal type. Dark: an opaque yellow one grey step above FAVOUR (L* 81.7), 9.64:1 under stock-colour type. |
| Faint ink | `#6b6458` | `#9c9486` | Paper: 4.54:1 on the printed field (was 4.02). Dark: 4.61:1 on the lifted sheet (was 4.27). |

Paper stock, printed field, lifted sheet, charcoal and soft ink do not change in either theme.

## 2. What each ink means

Valence always means for you, the player's character. Base always means this character's own
resting sheet.

### HARM: worse for you, right now

1. Poisoned: a solid HARM stamp `POISONED ▼` in the status row and `●●▼` beside every attack and
   ability check. The modifiers stay charcoal, because their values did not change.
2. Grappled: Speed reads `0 ft` in HARM (the number changed) and the Cloak of Displacement line
   reads `SUPPRESSED ▼`.
3. Hit points at 17 of 70 or fewer: the hit point numeral is HARM. While you drag the scale left,
   the points about to go are HARM dots.

Also: exhaustion pips, failed death saves, FAIL and MISS on the slip, an enemy roll that hits you,
load over capacity, the field when you drop to 0.

Never: damage you deal (`1d8+5` is a base value, so charcoal), a critical hit you roll, a negative
modifier that is simply the base (`STR 8, -1` is charcoal), fire or any other damage type, a
delete button, an interface error.

### FAVOUR: better for you, right now

1. Target grants advantage, Steady Aim, Hidden: a solid FAVOUR stamp with `▲`, and `●●▲` (or the
   roll disc) on each attack it applies to.
2. Shield: Armor Class reads 26 in FAVOUR with `▲` until your next turn.
3. Temporary hit points: FAVOUR dots on the scale past your hit points. Pointing at a Potion of
   Healing: FAVOUR dots over the points it would restore.

Also: PASS and HIT on the slip, an enemy roll that misses you, death save successes, the field on
your natural 20, the pass of a rest.

Never: something the character always has (the standing advantage on Initiative and Perception is
`●●▲` in charcoal), proficiency or expertise, a confirm button, a thing that is merely magical.

### MAGIC: live magic, a thing that is magic and can be spent, lost or dispelled

1. Sorcerer slots and the Ring of Spell Storing: solid MAGIC pips, and the slot and ring pips
   beside Shield and Absorb Elements.
2. Concentration: `✦` and the spell's name while you are concentrating.
3. The Cloak of Displacement while it works: the second, out-of-register print behind the Armor
   Class emblem. Attunement: one MAGIC pip per attuned item, an outline for a free place.

Also: the charges of a magic item, a ward's pool, `✦` on the stamp of an active spell effect.

Never: type or numerals at any size, good or bad (Bless is a FAVOUR stamp with `✦`, Bane is a HARM
stamp with `✦`), the name of a spell or a magic item, rarity, spell school, a row that is in a list
only because it is a spell.

### TOUCH: the interface, where the pointer is, what is selected, the one thing to press next

1. The Combat tab while it is selected: a solid TOUCH bar under the word.
2. The pointer over an attack row or a control, or a dragged card over a container: the TOUCH wash
   under it.
3. `Roll critical damage  Enter` on the result slip: the one solid TOUCH control there.

Never: type, a line, a focus ring (it is 1.76:1 on paper; keyboard focus is the charcoal ring), a
control at rest, a game state that is switched on (Hidden and Dodging are solid charcoal or a
valence ink), anything in print.

## 3. How ink is laid down

| Laid down | Looks like | Means | Example |
|---|---|---|---|
| Solid | flat ink at 100% | true now; you have it | an unspent slot pip, the POISONED stamp, the hit point numeral at a quarter |
| Outline | a 2 px line in the thing's ink, stock inside | an empty place: it could be on or held, and is not | a free attunement place, Inspiration not held, a condition in the picker that is off |
| Halftone | dots of a spot ink | temporary or previewed: it will go by itself, or it has not happened yet | temporary hit points, the points a potion would restore, the slot a hovered spell would spend |
| Hatch | 45 degree charcoal lines, 1 px every 3 px | the same meaning, for charcoal | the pip of a non-magic pool that a hovered action would spend |
| Wash | `--control-wash`, flat, under type | under the pointer | a hovered row, a drop target |
| Punched | a hole: `--paper-deeper` with a 1 px `--ink-faint` edge, no spot ink | spent; it comes back on a rest or a new turn | a used slot, a used reaction |
| Knockout | the stock colour inside solid ink, or a 1 px stock gap between two inks | type on ink; two inks side by side | the word on a stamp, `✦` beside a HARM stamp |
| Overprint | one ink printed over another | this thing is selected and has that state | `▼` on a selected attack row |

**Halftone.** Dots on a 4 px grid at 45 degrees, hard-edged, in the full ink. Paper is a 70%
screen: solid ink with 2.5 px stock pinholes. Dark is a 40% screen: 2.9 px ink dots on the stock.
The coverage differs because that is what measures apart: on Paper, 40% screens of the three dark
inks come out as one pale pastel (L* 78 to 80; HARM against FAVOUR measures 3.4 for red-blind eyes
where 8 is needed), and at 65% they still fail (7.6). Do not go under 70% on Paper. `--danger-screen`,
`--buff-screen` and `--magic-screen` are the flat equivalents, for shapes too small to hold dots
(under 12 px). Type never sits on dots or on those flats.

**Charcoal is never dotted.** A charcoal screen cannot be told from a FAVOUR screen (8.3 apart at
70%, where 12 is needed). Something provisional in charcoal is hatched. A die that was rolled and
not kept is an outline. Hit points you have lost are bare track.

**Hit point scale, all states together.** Hit points you have: solid charcoal, solid HARM at a
quarter or less. Temporary hit points: FAVOUR dots. A heal you are pointing at: FAVOUR dots.
Damage you are dragging: HARM dots. Lost: bare track.

**Overprint and knockout.**

- Allowed: charcoal over any ink or field. HARM over solid TOUCH on Paper, which prints brick red
  `#a82300`: the same hue as HARM, 3.58:1 on the mustard (plain HARM on mustard is 2.88:1).
- Not allowed, so these knock out and print in their own colour: FAVOUR on TOUCH (overprinted it
  turns bottle green `#0b3d12`, a different hue; plain it is 3.91:1) and MAGIC on TOUCH
  (overprinted it turns brown `#3b2019` and the violet is lost; plain it is 5.23:1).
- Never: any two of HARM, FAVOUR and MAGIC over each other. Every pair prints near black (L* 5 to
  8, about 1.3:1 against charcoal). Where two inks meet, leave a 1 px gap of stock.
- Dark: the inks are opaque, so nothing overprints. On solid TOUCH none of the three inks reaches
  3:1 (2.14, 1.27, 1.64), so a mark there prints in the stock colour and its shape carries it.

**Outline-only type** (the name while Hidden) is a separate device in `DESIGN.md` and is always
charcoal.

## 4. Rules

Each one can be checked on a screenshot.

1. **A resting screen is paper, charcoal and violet.** With full hit points, no effect on, nothing
   under the pointer and no slip, there is no HARM and no FAVOUR anywhere outside the colour bar.
   The only inks are MAGIC (magic pools, attunement, live magic) and solid TOUCH on the selected
   tab. Pushed together, all the ink fits in a 130 px square on a 1280 x 1300 screenshot (1%).
2. **Type is charcoal.** Type under 19 px bold (24 px regular) is `--ink`, `--ink-soft` or
   `--ink-faint` and nothing else. HARM and FAVOUR appear as shapes (marks, pips, meters, stamps,
   fields) and on numerals and stamp words of 19 px bold and up. MAGIC and TOUCH are never type. A
   stamp under 19 px is a solid block with its word in `--on-spot`.
3. **Every ink comes with a mark.** HARM has `▼` or a word that says it (FAIL, MISS, POISONED).
   FAVOUR has `▲` or a word (PASS, HIT). MAGIC has `✦` or the printed name of its pool. `▲` and `▼`
   mean better and worse for you, not higher and lower. Test: turn the screenshot grey. Every
   state must still be readable. Print uses the Paper values, keeps the three dark inks and drops
   TOUCH.
4. **Ink goes on what changed, and only on that.** A numeral is inked only if its value differs
   from base. A dice mark or roll disc is inked only if the dice are not the normal dice. Nothing
   fixed is inked: abilities, skills, proficiency, item kinds, rarity (1 to 3 pips), damage types
   (a word), spell schools, anything the character always has. A magic item or a magic weapon in a
   list gets `✦` in charcoal.
5. **Cause and effect match.** The stamp of an active effect is in the ink of what it does to you,
   with the same mark as the things it changes; an effect that cuts both ways or neither is
   charcoal. If the effect is magic the stamp also carries `✦` in MAGIC. When advantage and
   disadvantage meet on one roll, that roll's dice mark is charcoal with `▲` and `▼` both struck,
   and the two stamps keep their inks.
6. **Pools.** A solid pip is a use you have; a punched pip is one you spent. Counting solid pips
   gives what is left. Magic pools are MAGIC, every other pool is charcoal, and a spent pip has no
   ink.
7. **A value is charcoal or it is inked, never in between.** The hit point numeral turns HARM at a
   quarter or less; load turns HARM over capacity. Pick any coloured pixel away from an edge and
   the paper grain: it matches a token in section 1. Anything else is a gradient or a blend, and
   is a bug.
8. **TOUCH.** No control is mustard at rest: a resting control is a printed-field shape. Hover and
   drop target are the wash. Selected, and the one primary action of a surface, are solid and also
   carry a charcoal form (a 2 px bar, heavier type or a key). There is at most one solid primary
   action per surface (header, centre column, right column, insert, slip). Keyboard focus is the
   charcoal ring. Type on the wash is `--ink`; type on solid TOUCH is `--on-control`; never soft or
   faint ink on either.
9. **Screens and overlaps.** Dots are a spot ink that is temporary or previewed, and nothing else.
   No type on dots. The only flat tint under type is the TOUCH wash. Two inks never overlap or
   blend, except HARM on solid TOUCH on Paper.
10. **Large fields are for rare events.** No HARM, FAVOUR or MAGIC fill is larger than a stamp
    (160 x 40 px) except in three events, one at a time: your natural 20 (FAVOUR), dropping to 0
    hit points (HARM), a rest (FAVOUR). In ordinary play all the ink on a 1280 x 1300 screenshot
    stays under 3%; during a rare event, under 6%.

Measured on the screenshots of 2026-12-06 (pixels within 34 RGB units of a solid ink): resting
0.43%, Poisoned and Grappled 0.83%, an attack roll with its slip 1.8%, a critical hit 2.4%.

## 5. Decisions

The designer's open questions:

1. **Green or petrol for FAVOUR:** petrol. Green's dots sit 3.5 from HARM's for red-blind eyes
   (threshold 8) and green is 3.4 L* from HARM in grey; petrol measures 8.8 and 8.3.
2. **Mustard too close to vermilion:** not as solids (39.5 apart, 25.0 in the worst colour-blind
   case, 31 L* apart). Yes as pale tints, so the only mustard tint is the hover wash and HARM's
   dots are 70%.
3. **Merge MAGIC and FAVOUR:** no. Bane is magic and bad, Rage is good and not magic; one ink
   cannot say both.
4. **Damage dealt and damage taken:** one ink, and it means taken. Damage you deal is charcoal and
   your critical hit is FAVOUR, because a +2 damage bonus cannot be both HARM and FAVOUR, and a
   fifth hue would leave 6.6 L* between inks in grey.
5. **Hue for damage types or rarity:** no. A damage type is a word and rarity is 1 to 3 pips;
   other games' rarity colours are green, blue, purple and orange, which here already mean
   something else.
6. **Controls mustard at rest:** no. Nearly everything on this sheet can be pressed, so mustard at
   rest would cover the page; only the one primary action of a surface is solid at rest.
7. **Dark theme values:** the block in section 1. HARM stays; FAVOUR, MAGIC and TOUCH move so the
   four inks are 8 L* apart in grey (FAVOUR and MAGIC were 0.4 apart).

Raised by the specialists:

8. **Hit point threshold:** a quarter, as proposed. The app uses the 2014 books, which have no
   Bloodied state, so half would turn the largest numeral on the sheet vermilion for half of every
   fight with no rule behind it.
9. **Pips:** solid is left, punched is spent, outline is an empty place. "Outline = available" made
   a full pool look empty.
10. **Stamp ink, good or bad against magic or not:** good or bad. "What is hurting or helping me"
    is the first question in play and gets the ink; "is it magic" is the second and gets `✦`.
11. **Something the character always has:** charcoal. Ink means changed from this character's
    resting sheet, so a standing advantage is `●●▲` in charcoal.
12. **Small coloured type:** none. Violet type is 1.37:1 from charcoal and petrol 1.84:1, so small
    coloured words read as charcoal; the ink goes on a mark instead.
13. **Black-and-white print by lightness alone:** not possible for lone numerals, kept for fills.
    The marks carry print; the grey order (charcoal 16.7, MAGIC 26.6, FAVOUR 34.6, HARM 42.9,
    TOUCH 74.2, paper 94.6) keeps touching fills apart.
14. **Hover in the dark theme:** a wash dark enough that type stays cream (`#463923`, 8.99:1), so
    text does not flip colour under the pointer; a 40% mustard holds neither cream nor dark type
    at 4.5:1.
15. **Hatch or line screens for damage types:** no. Hatch now has one meaning, provisional
    charcoal.
16. **A setting to remap the inks:** no. The marks and the colour-blind thresholds in the checker
    do that job without a setting.
17. **Period-true values against measured ones** (vermilion `#c43b15`, Pantone 3155 petrol
    `#1b6875`, violet `#553f8f`, dark mustard `#e4b13a`): the measured ones, in the same hue
    families, because each period value fails contrast on the field or the grey order.

## 6. Validation

Re-run:

```
node scripts/design/palette-check.mjs final            the values in this file
node scripts/design/palette-check.mjs final --vienot   the same under the second colour-blindness model
node scripts/design/palette-check.mjs                  the live src/styles/tokens.css
node scripts/design/palette-check.mjs --selftest       the colour maths against published values
```

Exit code 1 means a threshold failed. `final` passes under both models. The live `tokens.css`
fails 8 checks today and will pass once the blocks in section 1 are pasted; it reads `--screen`
and `--screen-control` from each theme block.

Thresholds:

- Type 4.5:1 on the stock and on the printed field (WCAG 1.4.3): HARM, FAVOUR, MAGIC, soft and
  faint ink, the stock colour on each solid ink, dark type on TOUCH.
- A 2 px rule or mark 3:1 (WCAG 1.4.11).
- Solid inks: CIEDE2000 of 20 between any two inks, each ink and charcoal, each ink and the stock;
  12 under each simulated colour-blindness (Machado 2009; Vienot 1999 as the second model).
- Screens: 12 (8 colour-blind) between any two inks' screens and between a screen and its own
  solid; 8 between a screen and the bare stock.
- Grey: 8 L* between neighbours in the order charcoal, inks, stock.
- Lifted sheet: type, soft and faint ink 4.5:1 on `--paper-lift`; each ink 3:1 (rule 2 keeps ink
  off small type, so there it only carries a mark or a large numeral).
- TOUCH wash: type 4.5:1 on it, each ink 3:1 on it, and the wash 8 from the printed field and from
  the lifted sheet under every vision.

Added to the checker with this file: the `final` palette, the lifted-sheet and TOUCH wash checks,
and reading the screen coverage per theme. If an ink or a coverage changes, copy the new
`--danger-screen`, `--buff-screen`, `--magic-screen` and `--control-wash` from the column "screen
as a flat colour".

Output of `node scripts/design/palette-check.mjs final` on 2026-12-06 (`*` fails, `~` is under its
threshold but not enforced: charcoal screens, which rule 9 replaces with hatch, and ink type on
solid TOUCH, which rule 8 and section 3 replace with `--on-control` tokens):

```
thresholds: text 4.5:1 (WCAG 1.4.3), 2 px rule 3:1 (WCAG 1.4.11), CIEDE2000 solid 20 normal / 12 dichromat, screen 12 / 8, screen on stock 8, grey gap 8 L*.
simulation: Machado, Oliveira, Fernandes 2009, severity 1.0. * fails. ~ is under its threshold but not enforced (see the header of palette-check.mjs).
TOUCH is a field under dark text (COLOR.md rule 8), so its text and rule columns are not enforced.

== final / paper ==   paper #f6efdf  field #ece2cb  charcoal #2b2926  screen 70%, TOUCH 55%
  ink     hex      L*    okC    okH  on paper on field  text   rule   fill + paper text  fill + dark text  screen as a flat colour
  HARM    #bc3301  42.9  0.180   36     5.07     4.51  ok     ok     5.07 ok            2.49 info         #d09182
  FAVOUR  #0c5a63  34.6  0.070  207     6.90     6.13  ok     ok     6.90 ok            1.84 info         #909c97
  MAGIC   #422f87  26.6  0.140  288     9.22     8.20  ok     ok     9.22 ok            1.37 info         #9890a8
  TOUCH   #e4ae2f  74.2  0.147   84     1.76     1.57  n/a    n/a    1.76 n/a           7.18 ok           #eccf9f
  soft    #5e5850  37.7  0.015   75     6.14     5.46  ok     ok
  faint   #6b6458  42.7  0.020   81     5.11     4.54  ok     ok
  ink type on a TOUCH field (info, wants 4.5): HARM 2.88~, FAVOUR 3.91~, MAGIC 5.23
  on the lifted sheet #fbf6ea (type wants 4.5, an ink 3): type 13.45, soft 6.52, faint 5.43, HARM 5.39, FAVOUR 7.33, MAGIC 9.79
  TOUCH wash #eccf9f (type wants 4.5, an ink 3): type 9.65, HARM 3.87, FAVOUR 5.25, MAGIC 7.02
  TOUCH wash against the field (dE00, wants 8): normal deutan protan tritan     9.4    8.7    8.9   10.0
  TOUCH wash against the lift  (dE00, wants 8): normal deutan protan tritan    14.8   14.2   14.7   15.1
  pair (dE00)          solid: normal deutan protan tritan       screen: normal deutan protan tritan
  HARM-FAVOUR                   45.9   39.4   30.7   54.2                  28.2   13.9    8.8   32.3
  HARM-MAGIC                    44.9   56.9   50.9   43.6                  21.5   25.1   21.5   21.8
  HARM-TOUCH                    39.5   25.0   36.4   29.4                  22.1   13.3   16.4   15.5
  FAVOUR-MAGIC                  25.9   13.4   17.1   17.5                  17.5    9.9   11.9    9.6
  FAVOUR-TOUCH                  54.4   57.2   49.3   57.0                  24.9   23.6   21.0   30.6
  MAGIC-TOUCH                   75.1   75.6   71.9   57.3                  33.5   33.5   32.8   23.2
  HARM-charcoal                 34.1   33.1   24.2   34.5                  20.3   11.2   6.4~   20.0
  FAVOUR-charcoal               23.2   17.9   17.7   27.2                  8.3~   5.5~   5.0~   12.2
  MAGIC-charcoal                28.6   27.2   27.3   15.8                  17.3   15.1   15.6   4.3~
  TOUCH-charcoal                60.4   62.6   57.0   58.2                  16.2   16.3   15.2   16.3
  HARM-paper                    49.1   40.9   51.8   47.3                  28.0   19.8   22.2   26.7
  FAVOUR-paper                  54.1   54.8   49.5   55.9                  23.7   23.4   22.1   25.9
  MAGIC-paper                   68.8   67.9   65.5   60.7                  30.7   29.4   29.4   24.1
  TOUCH-paper                   25.9   24.8   27.3   22.7                  12.8   12.2   12.6   13.1
  HARM screen-solid                -      -      -      -                  26.5   22.5   30.9   25.0
  FAVOUR screen-solid              -      -      -      -                  31.5   31.5   28.5   30.7
  MAGIC screen-solid               -      -      -      -                  36.2   35.1   33.7   33.9
  TOUCH screen-solid               -      -      -      -                  14.7   13.9   16.2   10.8
  grey L*:  charcoal 16.7 -9.9- MAGIC 26.6 -8.0- FAVOUR 34.6 -8.3- HARM 42.9 -31.3- TOUCH 74.2 -20.4- paper 94.6
  screen L* (info): charcoal 59.5, MAGIC 61.2, FAVOUR 63.2, HARM 65.9, TOUCH 84.4, paper 94.6
  PASS

== final / dark ==   paper #262320  field #1d1b19  charcoal #eee5d2  screen 40%, TOUCH 4.5%
  ink     hex      L*    okC    okH  on paper on field  text   rule   fill + paper text  fill + dark text  screen as a flat colour
  HARM    #e5603a  57.4  0.174   37     4.51     4.96  ok     ok     4.51 ok            4.51 info         #9a432c
  FAVOUR  #7cc0c2  73.5  0.069  198     7.57     8.32  ok     ok     7.57 ok            7.57 info         #568182
  MAGIC   #9e95e8  65.4  0.120  288     5.89     6.47  ok     ok     5.89 ok            5.89 info         #6b659c
  TOUCH   #fac345  81.7  0.150   84     9.64    10.59  n/a    n/a    9.64 n/a           9.64 ok           #463923
  soft    #b9b0a0  72.2  0.025   82     7.28     8.00  ok     ok
  faint   #9c9486  61.6  0.022   82     5.20     5.72  ok     ok
  ink type on a TOUCH field (info, wants 4.5): HARM 2.14~, FAVOUR 1.27~, MAGIC 1.64~
  on the lifted sheet #302c28 (type wants 4.5, an ink 3): type 11.06, soft 6.45, faint 4.61, HARM 4.00, FAVOUR 6.71, MAGIC 5.22
  TOUCH wash #463923 (type wants 4.5, an ink 3): type 8.99, HARM 3.25, FAVOUR 5.45, MAGIC 4.24
  TOUCH wash against the field (dE00, wants 8): normal deutan protan tritan    14.4   14.6   13.9   13.6
  TOUCH wash against the lift  (dE00, wants 8): normal deutan protan tritan    10.1   10.2    9.9    8.8
  pair (dE00)          solid: normal deutan protan tritan       screen: normal deutan protan tritan
  HARM-FAVOUR                   47.8   35.1   33.5   60.5                  39.8   27.8   25.5   49.1
  HARM-MAGIC                    41.1   50.8   48.9   41.5                  33.9   40.8   38.2   33.6
  HARM-TOUCH                    34.6   17.2   25.4   22.2                  23.1   16.5    9.7   21.3
  FAVOUR-MAGIC                  27.8   15.2   19.4   18.2                  25.2   13.3   16.8   16.1
  FAVOUR-TOUCH                  37.9   38.0   32.6   45.0                  32.3   28.4   28.9   40.6
  MAGIC-TOUCH                   56.2   56.0   55.6   34.6                  36.3   36.2   36.9   26.7
  HARM-charcoal                 36.2   27.4   33.9   35.0                  32.7   24.8   30.2   32.2
  FAVOUR-charcoal               25.2   22.2   16.5   34.0                  21.3   18.4   13.7   29.1
  MAGIC-charcoal                38.2   37.4   36.4   25.8                  32.6   31.8   30.8   21.8
  TOUCH-charcoal                21.9   21.1   22.8   16.9                  8.7~    8.5    8.6    8.2
  HARM-paper                    44.4   46.0   34.3   44.7                  29.7   27.8   20.7   30.2
  FAVOUR-paper                  58.9   54.5   58.6   61.5                  34.2   29.9   31.6   37.7
  MAGIC-paper                   51.8   51.0   52.4   47.9                  32.7   31.9   32.5   27.0
  TOUCH-paper                   71.5   73.6   67.6   66.4                  12.2   12.4   11.8   11.2
  HARM screen-solid                -      -      -      -                  18.4   19.4   14.9   18.3
  FAVOUR screen-solid              -      -      -      -                  19.5   19.1   19.2   19.6
  MAGIC screen-solid               -      -      -      -                  19.4   19.3   19.4   19.0
  TOUCH screen-solid               -      -      -      -                  58.2   58.4   57.6   55.4
  grey L*:  paper 13.9 -43.5- HARM 57.4 -8.0- MAGIC 65.4 -8.0- FAVOUR 73.5 -8.3- TOUCH 81.7 -9.5- charcoal 91.2
  screen L* (info): TOUCH 24.7, HARM 39.9, MAGIC 45.5, FAVOUR 51.1, charcoal 63.8, paper 13.9
  PASS

All checks passed.
```

## 7. What changed from the proposal

1. Values: HARM is darker, FAVOUR is petrol instead of green, MAGIC is darker, faint ink is darker,
   and dark FAVOUR, MAGIC and TOUCH move. Reason: 4.5:1 on the printed field and an 8 L* grey order.
2. HARM means harm to you only. Damage you deal is charcoal and your critical hit is a FAVOUR
   field. Reason: "damage dealt" made a damage bonus both HARM and FAVOUR.
3. Small type is never inked, and ink goes only on what changed (the number or the dice) measured
   against this character's resting sheet. Reason: the three text inks cannot be told apart by
   lightness, and violet or petrol type under 19 px reads as charcoal.
4. Laying down: pips are solid, punched or outline with one meaning each; dots are 70% on Paper
   and never charcoal; the flat tint tokens are gone except the hover wash. Reason: 40% tints of
   the three dark inks measure as one pastel.
5. MAGIC is narrowed to live magic, stamps take the ink of what they do to you with `✦` if magic,
   and TOUCH is never on a resting control. Reason: violet covered half a caster's sheet and
   mustard would cover every control.

## 8. Work this creates

- `tokens.css`: paste section 1. Each use of a `--*-tint` token becomes dots (a temporary or
  previewed state), the TOUCH wash (hover), or goes.
- Stamps under 19 px: solid blocks with `--on-spot` type, each with `▲`, `▼` or neither, and `✦`
  if magic.
- The strip under an attack's dice line goes: type may not sit on a screen. The line carries the
  mark of the state that changed it.
- Numbers whose value did not change go back to charcoal: under Poisoned only the `●●▼` marks are
  HARM.
- Initiative and Perception on the resting sheet: `●●▲` in charcoal.
- Action marks: a used action is punched, not an outline.
- Critical hit: the field behind the total and the stamp are FAVOUR. The first label on the colour
  bar becomes "Harm, disadvantage".
- Hover is `--control-wash` everywhere; solid TOUCH is only the selected thing and one primary
  action per surface.
