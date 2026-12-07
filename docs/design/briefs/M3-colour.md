# Brief: colour territory, Paper and Dark (Milestone 3, first of two colour agents)

You are working in `C:\Users\charl\Documents\Projects\chadwick-vonbroson-sheet` (branch `rebuild`,
checked out; work in the folder directly). The project `CLAUDE.md` is in your context and its hard
rules apply. Dev-server port: 5210.

## Read first

1. `docs/design/BRIEF-M3.md`, section 3 (Charlie's words; your acceptance list) and the addendum.
2. `docs/ARCHITECTURE.md`, first section, point 7 (theme tokens are semantic).
3. `docs/design/DESIGN.md` and `docs/design/SYNTHESIS.md`: the visual language. Direction, not law.
4. Look at the frames: `docs/design/shots/m3/layout/1280x1300.png`, `960x1040.png` and
   `1280x1300-dark.png` (the build you start from), and `docs/design/shots/m2/01-rest.png`,
   `03c-impact-settled.png`, `11-dark-rest.png` (the direction he approved).
5. `src/styles/tokens.css` and the other stylesheets, `src/ui/marks/inks.ts`, `src/ui/marks/tags.ts`.

## What Charlie said

"Right now 95% of the screen is just Red + Ochre + Black because Green and Purple are trapped
inside tiny marks":

- "Give **Emerald Green** real UI territory: Healing, Temp HP, Second Wind, Potions, Restoration,
  Pass/Success."
- "Give **Arcane Amethyst / Violet** real UI territory: Sorcerer/Planar magic, Ring of Spell
  Storing, Raven Queen shadow-teleport, Psychic, Concentration, Attunement."
- "Keep **Cobalt** for Armor/Abjuration Defense (`AC`, `Shield`, `Absorb Elements`) and
  **Vermilion** for Offense/Damage/Danger."
- "Ship 3 complete themes in the theme switcher (`Paper` · `Dark` · `Grimoire`)": "`Paper`: Bold
  1970s/Constructivist/Spider-Verse graphic print on warm stock. `Dark`: Deep matte
  charcoal/obsidian nocturne print." (Grimoire is the next agent's.)

He also said, about this whole build: "understand my intent, be smart, have taste, impress me",
"if you need to make more assets, do so. if you need to change stuff do so", and "no gamblers
fallacy" (the lead's reading: when an approach to a surface does not work after one honest try,
change the approach; do not keep nudging values and hoping).

## The job

Colour on this sheet should tell him what a thing does before he reads it, the way each god in
Hades has a colour and a mark. Today it does that for offence (vermilion) and for the turn
(ochre) only. Give each meaning real area on the page, at rest:

| Territory | Means | Where it should own area (examples, not a full list) |
|---|---|---|
| Emerald | healing, restoration, success | the heal control and temp hit points, Second Wind, potions and their Drink buttons, restoring effects, a passed check or save |
| Amethyst | arcane and planar magic | sorcerer slots, the Ring of Spell Storing, the Raven Queen teleport, psychic damage and Mind Sliver, concentration, attunement |
| Cobalt | defence | armor class, Shield, Absorb Elements, abjuration, resistances |
| Vermilion | offence, damage, danger | attacks and damage, low hit points, failure, harmful conditions |
| Ochre | tempo | the turn (action, bonus, reaction), advantage, inspiration, what is selected or armed |

"Area" means plates, slabs, cards, buttons, meters and bands, not a 12 px mark and not a thin
outline. A card for Second Wind can be an emerald card. The reactions column is already a cobalt
region; do the same for the others. The composition he approved (charcoal mast, cream stock,
vermilion disc) stays the frame; inside it the page should now read as five inks with clear jobs.
It must still read in a split second: give each territory regions, and avoid sprinkling all five
everywhere. Where two meanings meet on one thing (a fire cantrip that heals), pick the one that
answers "what do I press this for".

Territory is decided by 5e meaning, never by Chadwick's ids:

- Write a small pure helper that maps a record's tags to a territory (damage types, spell school,
  effect types such as healing, temporary hit points, armor class bonus, resistance, a resource a
  spellcasting class owns, attunement, concentration; with an optional explicit override on a
  record for cases the tags cannot decide), with unit tests. Components set the territory as a
  data attribute and the stylesheets do the rest.
- Colour is never the only signal: a territory also differs by its mark, shape or pattern. Check
  the palette for colour-blind distinctness and small-text contrast
  (`scripts/design/palette-check.mjs`), in both themes.

Themes:

- **Paper** and **Dark** are both complete and get equal care. Dark is its own print ("deep matte
  charcoal/obsidian nocturne"), tuned ink by ink for a dark stock, not Paper with the values
  flipped.
- Every colour a component uses goes through a semantic token; raw colour values live only in the
  theme blocks. Sweep the stylesheets for raw colours and replace them. A theme is then a token
  set, and a fourth theme later costs one block.
- The theme switch in the top strip becomes a three-way control: Paper, Dark, Grimoire. A
  first-pass `grimoire` token block exists; keep it working (every surface legible), but its art
  direction belongs to the agent after you.
- The effects (`--fx-*`) and the marks (`--mark-*`) take their inks from the same tokens.

## Files

You own `src/styles/**` (except `print.css` and `edit.css`), `src/ui/play/**` (for attributes,
class names and small markup changes), `src/ui/marks/inks.ts`, `src/ui/primitives/kit.tsx`,
`src/ui/prefs.ts`, a new territory helper (suggest `src/ui/theme/`), `docs/design/DESIGN.md`
(colour section) and `docs/design/COLOR.md` (rewrite it: the old one describes the rejected
"quiet at rest" palette).

Other agents are working in this tree at the same time: the engine (`src/engine`, `src/store`,
`src/model`, `src/rules`, `src/ui/view`, `tests`), the exports and editing kit (`src/export`,
`src/ui/classic`, `src/ui/panels/ClassicPanel.tsx`, `src/ui/edit`, `print.css`, `edit.css`), and
near the end an integration agent that may make small wiring edits in `src/ui/play` and
`src/ui/panels/PanelHost.tsx`. Do not edit their files; if a record needs a tag the model does
not have, add it as a small additive change with a test and say so in your report. Read a shared
file again right before you edit it. A whole-repo typecheck may show errors in files another
agent is changing: judge your work by your own files. Do not touch `src/ui/dice3d`.

## Rules

- Never open a browser window or an app on screen (Charlie games on this PC): headless Playwright
  only (`scripts/shots.mjs` shows the pattern). Dev server: `npx vite --port 5210 --strictPort` in
  the background; stop it when you finish.
- Do not commit, push, stash or switch branches. Do not add npm packages.
- The app opens on his real character. No requests to outside hosts.
- Audio is on hold: build nothing for sound.
- Layout is elastic since the layout pass: do not reintroduce fixed heights or a zoom.

## Prove it

Frames into `docs/design/shots/m3/colour/`, in Paper and in Dark, at 1280 × 1300 and 960 × 1040:
at rest, with advantage armed, after a hit, after a heal, after taking damage, with the inventory
panel open; plus 390 × 844 at rest. Look at every frame yourself. Ask of each: can I name what
each coloured region is for without reading it? Is any territory still trapped in a mark? Is it
still unmistakably the sheet he approved, and bolder, not busier? Fix and look again.

Also run `npx tsc --noEmit` (your files clean), `npm run build`, and the palette check.

## Report

Your final message is data for the lead: what each territory now owns (by surface), what you
changed in the token system, the contrast and colour-blind results, what you did not get to, what
you did not verify, and anything in the frames you are not happy with yet.
