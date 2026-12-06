# CLAUDE.md — Chadwick VonBroson (solo D&D 5e character sheet)

Interactive character sheet, printable PDF and AI DM Markdown export for **Chadwick VonBroson**
(player: **Charlie**), who plays solo with an AI DM. Rebuild started 2026-12-06 on branch `rebuild`.
The old single-file sheet is `legacy/index.html` (unchanged; still what `main` serves on GitHub Pages
until Charlie switches).

Read first: `docs/ARCHITECTURE.md` (model, store, engine contract, parity testing),
`docs/design/DESIGN.md` (visual language), `tests/oracle/README.md` (what the old sheet's recorded
outputs cover).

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
   `docs/RULES-REVIEW.md` and shown to Charlie before it ships.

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
- **No generated art.** Portrait is a monogram frame with upload; items use drawn category icons
  with optional per-item image upload.
- Never open a browser window or app on his screen (he games on this PC): headless only.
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
