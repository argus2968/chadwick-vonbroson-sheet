# CLAUDE.md — Chadwick VonBroson (solo D&D 5e character sheet)

Interactive character sheet, printable PDF and AI DM Markdown export for **Chadwick VonBroson**
(player: **Charlie**), who plays solo with an AI DM. Rebuild started 2026-12-06 on branch `rebuild`.
The old single-file sheet is `legacy/index.html` (unchanged; still what `main` serves on GitHub Pages
until Charlie switches).

**Milestone 3 is being built (started 2026-12-06, evening): read `docs/HANDOFF.md` first.** It has
the goal in Charlie's words, what is running, and what is left. The acceptance list is
`docs/design/BRIEF-M3.md`.

Read first: `docs/ARCHITECTURE.md` (model, store, engine contract, parity testing),
`docs/design/DESIGN.md` (visual language), `tests/oracle/README.md` (what the old sheet's recorded
outputs cover).

## Chadwick is the vertical slice, not the product (Charlie, 2026-12-06)

"Chadwick is ONLY the vertical-slice prototype. What we are actually building next is a complete,
AAA GoTY-quality, AI-native D&D 5e Character System — a full D&D Beyond killer with zero paywalls,
zero locked content, 100% free access to all books/content, and first-class homebrew." His full
message is the addendum in `docs/design/BRIEF-M3.md`; the design consequences are the first section
of `docs/ARCHITECTURE.md`. What the slice has to grow into "without a rewrite":

1. A universal level 1 to 20 builder and upkeep: any class, subclass, race, background, spell
   list, inventory, multiclass and homebrew.
2. A direct two-way AI DM link "via a live command/state bridge (MCP / REST / WebSocket)". A player
   uses the visual builder, describes the character to the AI, or uploads a sheet and the AI builds
   it; "both the AI DM and the player can adjust anything live during play."
3. Configurable rulesets with non-blocking guardrails: "when a player or AI manually overrides a
   stat, proficiency, attunement cap, slot, or rule, it never blocks them — it allows the override
   and surfaces a clean, non-blocking rule warning explaining what bends RAW."
4. A reactive audio engine: "a real event- and state-reactive audio system (ready for `Master` /
   `SFX & Foley` / `Adaptive Music Stems` buses, ElevenLabs foley packs, pitch-climbing combo
   chains, state-driven filters like `Hidden` / `Low HP`, and 5e damage-tag impact layers — not
   hardcoded UI component beeps)".

How he said to apply it now: "Stay focused on finishing 100% of the Chadwick vertical slice ...
(don't derail into building the full Lv 1–20 multi-class wizard UI yet), but make sure every store
command, schema, CRUD editor, rule-warning hook, elastic layout zone, theme token, and audio/FX
seam is built cleanly for that exact platform — zero Chadwick-only hacks that we'd have to rip out
in Phase 2."

## Hard rules (never violate)

1. **Rules scope: classic 5e, 2014 to 2023.** PHB/DMG/MM 2014 plus *Xanathar's*, *Tasha's*, *MPMM*,
   *Candlekeep*, *Book of Many Things*, *Strixhaven*, *Eberron*, *Acquisitions Incorporated* and
   official errata. **No 2024 / 5.5e rules** (no Weapon Mastery, no 2024 PHB changes, no 2024
   Surprise/Stealth/Grapple changes). Do not nerf valid supplement content. (Charlie, 2026-12-06:
   "I mean the full classic 5e era (2014–2023) ... just no 2024 / 5.5e rules.")
2. **Spoiler-free.** No campaign spoilers for *The Rod of Seven Parts*, *Acquisitions Incorporated*
   or *Orrery of the Wanderer* (never mention `Spyder-Fiend`, `Vaati`, or `2e dungeon traps`).
3. **Charlie's personal details never change in a refactor:**
   - Character name `Chadwick VonBroson`, player `Charlie`, alignment `Chaotic Good`
   - Age `38`, height `5'11"`, body weight `190` lb (`190 lb (266 lb w/ gear)` with the default
     gear), eyes `Green Hazel`, skin `Sun Kissed Bronze Tan`, hair `Dirty Blonde`
   - **Shadow-Step Boots** (2 lb, Uncommon, no attunement, flat 30 ft fly (hover) while load is
     within the normal STR capacity; a 1-for-1 trade from the DMG Broom of Flying)
   - House rule: **maximum hit die at every level** (70 HP at level 7). Keep it.
4. **Mechanics that must not regress** (tested against the old sheet's recorded outputs):
   - 3d20 Elven Accuracy only on DEX/INT/WIS/CHA attack rolls; skills, tools, saves, initiative
     and death saves use 2d20 advantage.
   - War Caster opportunity attack crit doubles weapon, Booming Blade hit and Sneak Attack dice,
     never the Booming Blade movement dice.
   - Clockwork Amulet (d20 = 10) keeps disadvantage, which still blocks Sneak Attack.
   - Longbow needs advantage or an ally within 5 ft for Sneak Attack (no Rakish Audacity at range).
   - Cloak of Displacement is suppressed by damage, and while grappled, restrained, incapacitated,
     paralyzed, petrified, stunned, unconscious or at exhaustion 5+.
   - Ring of Spell Storing spells use no V/S/M components.
   - Lucky uses the PHB p. 167 three-dice choice under disadvantage; Pegasus rolls are isolated
     from Chadwick's states and roll mode.
5. **Rules fixes go through Charlie.** The old engine has 18 flagged deviations
   (`docs/legacy-maps/rules-engine-and-glossary.md` section 7). The port reproduces the old
   behaviour first; each fix is a named switch, verified against the books, listed in
   `docs/RULES-REVIEW.md` and shown to Charlie before it ships. Charlie, 2026-12-06: "Don't strip
   any existing proficiencies/languages/tools (N2) or change gear weight (T6) without my explicit
   sign-off on RULES-REVIEW.md." No item on that list is applied until he signs it off.
6. **2014 natural 20 / natural 1.** Automatic hit or miss applies to attack rolls only (and the
   death save special cases). Ability checks and ordinary saves never auto-pass or auto-fail.

## Art direction (Charlie, 2026-12-06, after rejecting Milestone 1 as "safe, flat, and like a UI I've seen a million times")

- **Everything in this section is direction, not law.** Charlie, 2026-12-06: "nothing is sacred",
  "you arent limited to those colors either", and of an earlier wording of these points: "stated
  too absolutely". The three references "may potentially conflict (BUT NOT NECESSARILY)": they
  are inspirations, not boxes to tick. The intent behind the yes/no list is "no cheap generic
  slop, a printed graphic physical character"; a deliberate, good exception beats obedience.
  Do not turn any line here into a guardrail that caps the work.
- North star: **physical ink-print physics** pushed to the kinetic audacity of *Spider-Verse*
  (moving plate misregistration, halftone, stepped impact frames), *Persona 5* (asymmetric
  composition, heavy charcoal-black slabs with cream type, vermilion at rest, UI that performs)
  and *Hades II* (fast tactical readability with weighty, juicy feedback).
- YES: toothy stock, flat solid inks, Ben-Day halftones, misregistration, hard edges, comic impact
  frames, jagged flat-ink slashes, halftone shockwaves, plate splits, ink-splatter bursts, speed
  lines. NO: gaussian glows, glass, soft drop shadows, sparkles, glossy 3D, gradients.
- Not a dashboard: no three equal columns of beige lists, no checkbox forms, no shy beige
  buttons, no toast over the controls. Colour and mass are present at rest (charcoal, burnt
  vermilion, cobalt, signal ochre on warm paper) and escalate on events.
- All tabletop data stays visible, fast and zero-menu at 1280 px half-screen.
- Marks, VFX and reactive states are driven by universal 5e tags (action kind, damage type, spell
  school, condition, movement type), never by Chadwick-specific rules.
- Motion runs on transform / opacity / clip-path at the monitor's native refresh; impacts use
  deliberate stepped beats. Optional synthesized audio (Web Audio, no assets) behind a toggle.
- The first paper texture (uniform speckle) was rejected as ugly.
- `docs/design/DESIGN.md` and `docs/design/COLOR.md` as of 2026-12-06 describe the rejected
  restrained version ("quiet at rest"); treat them as superseded until rewritten. The contrast
  and colour-blind checker (`scripts/design/palette-check.mjs`) is still the tool for any palette.

## Working rules

- **Any 5e character later.** Nothing in `src/ui` or `src/engine` may hardcode Chadwick: character
  data lives in the model (`src/model`), the engine keys off ids, effect types and `special` keys.
- **One state/action layer.** Every change goes through a named store command (`dispatch`), every
  number comes from `derive`. This is the seam for the planned Cloudflare Worker + MCP/REST link,
  so commands stay serialisable (name + arguments).
- **AI-agnostic DM link.** Works with any chat (Claude, ChatGPT, Gemini, Antigravity) through the
  clipboard first.
- **Real data only.** What Charlie sees opens on his real character. Sample data is for tests.
- **Offline.** Fonts and libraries are bundled; no runtime requests to third-party hosts. (The old
  "single file, zero external URLs" rule was retired by Charlie on 2026-12-06.)
- **Portraits are not generated.** Portrait is a monogram frame with upload ("I'm very particular
  about portraits"); items use drawn category icons with optional per-item image upload. Other
  assets may be made when the work needs them. Charlie, 2026-12-06: "if you need to make more
  assets, do so. if you need to change stuff do so." (drawn SVG, ornaments, textures, fonts; all
  bundled offline).
- **Order of work he set (2026-12-06, evening):** "skip audio for now. start with the colors...
  then do the rest." Audio is on hold: leave the existing sound toggle and cues alone, build
  nothing new for sound until he asks. And: "no gamblers fallacy" (the lead's reading: do not
  repeat an approach that just failed and expect it to come out better; change the approach).
- **What "done" means to him:** "understand my intent, be smart, have taste, impress me. i should
  sit down and this be a joy to use, playing with, edit, etc..."
- Do not open a browser window or app on his screen **while he is at the PC** (he games on it):
  checks run headless. This rule is about not stealing focus mid-game, nothing more. Charlie,
  2026-12-07, after an overnight build that left nothing open for him: "i said i was going to bed
  your you're dumb ass still applied this?" and "LET ME ACCESS WHAT YOU MADE". So when he is
  away or asleep and work finishes, or whenever he asks to see it: build the single file, copy
  it to `preview/`, push, open it in his browser (`Start-Process` on the file) and send it with
  SendUserFile. Agents and checks still stay headless.
- Commits are credited to his GitHub (argus2968); no AI attribution lines.
- The project lives outside OneDrive on purpose (OneDrive corrupts `node_modules`).

## Commands

```
npm run dev          # dev server (does not open a browser)
npm run build        # site for GitHub Pages -> dist/
npm run build:single # one self-contained .html -> dist-single/
npm test             # vitest (unit + parity against tests/oracle/fixtures.json)
npm run typecheck
node scripts/oracle/generate.mjs   # re-record the old sheet's outputs (headless, ~55 s)
```
