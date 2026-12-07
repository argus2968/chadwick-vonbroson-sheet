# Brief: the Grimoire theme (Milestone 3, second of two colour agents)

You are working in `C:\Users\charl\Documents\Projects\chadwick-vonbroson-sheet` (branch `rebuild`,
checked out; work in the folder directly). The project `CLAUDE.md` is in your context and its hard
rules apply. Dev-server port: 5211.

## Read first

1. `docs/design/BRIEF-M3.md`, section 3 (Charlie's words) and the addendum.
2. `docs/design/briefs/M3-colour.md` and the colour section of `docs/design/DESIGN.md`: the agent
   before you gave five inks their territories and made every colour a semantic token. Paper and
   Dark are complete. You build the third theme on that system.
3. `docs/design/SYNTHESIS.md`.
4. Look at the frames in `docs/design/shots/m3/colour/` (Paper and Dark as they are now).
5. `src/styles/tokens.css` (the first-pass `grimoire` block), `src/styles/fonts.css`,
   `src/ui/fx/fx.css` and `src/ui/marks/inks.ts` (effects and marks take their inks from tokens).

## What Charlie said

"`Grimoire` (Traditional D&D Fantasy): Illuminated warm aged vellum, deep dragon-crimson, forest
emerald, arcane amethyst, burnished antique brass/gold accents, classic display-serif headers
(bundled offline), and engraved rule framing — zero cheesy AI slop, genuine high-craft tabletop
book feel."

About the whole build: "understand my intent, be smart, have taste, impress me. i should sit down
and this be a joy to use". "if you need to make more assets, do so. if you need to change stuff
do so." "no gamblers fallacy" (the lead's reading: if an approach does not work after one honest
try, change the approach).

## The job

A third complete theme that a person who loves the printed rulebooks would want to play in. The
same sheet, the same layout, the same information and controls in the same places as Paper and
Dark, so that switching theme never moves anything he has learned. What changes is the material:

- **Page:** warm aged vellum with real character (slight mottling, fibre, a little toning toward
  the edges). Charlie called the first paper texture on this project (a uniform speckle) "fucking
  ugly", so a flat noise fill will not do. It has to look like a material and stay quiet under
  small text.
- **Inks:** deep dragon crimson (offence), forest emerald (healing), arcane amethyst (magic), a
  deep blue for defence that sits with them, burnished antique brass or gold as the accent and
  for tempo. The five territories keep their meanings.
- **Type:** classic display-serif headers, bundled offline. Dense data (numbers, skill rows) must
  stay as fast to read as in Paper: tabular figures, clear weights. Choose the families for craft
  and legibility and say why. You may add font packages (`@fontsource/...`) for this.
- **Framing:** engraved rules, the kind of ruled and cornered framing a well-made book uses for
  stat blocks and sidebars. Section heads, cards and tooltips get it; the controls stay chunky and
  obviously pressable.
- **The big shapes:** decide what the charcoal mast, the disc (the outcome stage), the to-hit
  plates and the slab of switches become in a book: for example a roundel or medallion with a
  brass ring for the disc, a deep cloth or crimson header band with a gilt rule for the mast. They
  keep their size, position and job.
- **Effects and marks:** the print effects and the tag marks re-inked for this theme through
  their tokens (a critical hit in crimson and gold on vellum should feel as strong as the
  vermilion one on paper).

"Zero cheesy AI slop" in practice, as strong defaults: no scorched or torn parchment edges, no
glowing runes, no clip-art dragons, no faux leather with stitching, no gold gradients, no novelty
fantasy fonts. The quality bar is typographic and engraved: the theme should look like it was
printed by people who care about books.

## Assets

Draw ornaments as SVG (rules, corners, a frame for the monogram, an initial for the name plate if
it earns its place). For the vellum, try a drawn or procedural texture first; if it does not hold
up next to the rest, make a raster one. The Higgsfield CLI is installed and signed in on this PC:
`higgsfield generate create gpt_image_2_6 --prompt "..." --resolution 2k --aspect_ratio 1:1 --wait --json`,
then download the result URL with `curl --ssl-no-revoke`. Use it for textures and ornament plates
only (no people, no portraits, no characters), a handful of images at most, pick the best, make
it tile, and compress it (WebP, small). Keep everything you add to the bundle under about 600 KB
in total: the app ships as one offline file (`npm run build:single`), and nothing may be fetched
at runtime.

## Files

You own `src/styles/theme-grimoire.css` (new), the `grimoire` block in `src/styles/tokens.css`,
`src/styles/fonts.css`, `src/assets/grimoire/**` (new), font packages in `package.json`, and the
Grimoire section of `docs/design/DESIGN.md`. Prefer theme-scoped rules
(`[data-theme='grimoire'] ...`) in your own stylesheet over edits to shared stylesheets; where a
component needs a hook (an attribute or a wrapper for an ornament), add it as a small change.

Other agents are building screens in this tree at the same time (the play screen in
`src/ui/play`, the panels in `src/ui/panels`, tooltips, search, and the engine). Do not restyle
their work in their files. Read a shared file again right before you edit it. A whole-repo
typecheck may show errors in files another agent is changing: judge your work by your own files.
New surfaces they add use the same semantic tokens, so they will pick up the theme; a later pass
checks them. Do not touch `src/ui/dice3d`.

## Rules

- Never open a browser window or an app on screen (Charlie games on this PC): headless Playwright
  only. Dev server: `npx vite --port 5211 --strictPort` in the background; stop it when you finish.
- Do not commit, push, stash or switch branches.
- The app opens on his real character. Audio is on hold. Layout stays elastic.

## Prove it

Frames into `docs/design/shots/m3/grimoire/` at 1280 × 1300, 960 × 1040 and 390 × 844: at rest,
with advantage armed, a critical hit mid-sequence and settled, after taking damage, a tooltip
card open and nested, the inventory panel, the classic sheet panel. Look at every frame yourself
next to the same frame in Paper. Ask: is this a book I would want to own? Is every number as fast
to read as in Paper? Does anything look like a web template with a parchment background? Fix and
look again. Check small-text contrast and the colour-blind distinctness of the five territories
(`scripts/design/palette-check.mjs`).

Also run `npx tsc --noEmit` (your files clean), `npm run build` and `npm run build:single`, and
report the size of `dist-single/index.html` before and after.

## Report

Your final message is data for the lead: the type choices and why, what each big shape became,
the assets you made and how, the checks, what you did not get to, what you did not verify, and
anything in the frames you are not happy with yet.
